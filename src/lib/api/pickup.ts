import { getDb } from "../db/storage";
import type { Database } from "../db/schema";
import { ApiError, mutate, request, requireUser } from "./core";
import { buildOrderView } from "./orders";
import { addDays, isSameDay } from "../utils";

function myPoint(d: Database) {
  const u = requireUser(d, ["pickup"]);
  const pp = d.pickupPoints.find((p) => p.id === u.pickupPointId);
  if (!pp) throw new ApiError("Пункт выдачи не назначен", "forbidden");
  return { u, pp };
}

function incomingRows(d: Database, ppId: string) {
  return d.fulfillments
    .filter((f) => f.status === "shipped" && d.orders.find((o) => o.id === f.orderId)?.pickupPointId === ppId)
    .map((f) => {
      const o = d.orders.find((x) => x.id === f.orderId)!;
      const items = d.orderItems.filter((i) => i.fulfillmentId === f.id);
      return {
        fulfillmentId: f.id, orderId: o.id, number: o.number, trackingNumber: f.trackingNumber, shippedAt: f.shippedAt ?? f.updatedAt,
        sellerName: d.sellers.find((s) => s.id === f.sellerId)?.name ?? "", customerName: d.users.find((u) => u.id === o.customerId)?.name ?? "",
        itemsCount: items.reduce((a, i) => a + i.qty, 0), items: items.map((i) => ({ title: i.title, image: i.image, qty: i.qty, variantLabel: i.variantLabel })),
        parcelsInOrder: d.fulfillments.filter((x) => x.orderId === o.id && x.status !== "cancelled").length,
      };
    })
    .sort((a, b) => a.shippedAt.localeCompare(b.shippedAt));
}

function awaitingRows(d: Database, ppId: string, storageDays: number) {
  return d.orders
    .filter((o) => o.pickupPointId === ppId && o.status === "ready")
    .map((o) => {
      const until = addDays(new Date(o.readyAt ?? o.updatedAt), storageDays);
      return {
        orderId: o.id, number: o.number, customerName: d.users.find((u) => u.id === o.customerId)?.name ?? "", itemsCount: o.itemsCount,
        readyAt: o.readyAt ?? o.updatedAt, storageUntil: until.toISOString(), overdue: until.getTime() < Date.now(),
        cell: `${String.fromCharCode(65 + (parseInt(o.number.slice(-3)) % 6))}-${(parseInt(o.number.slice(-2)) % 24) + 1}`,
      };
    })
    .sort((a, b) => a.readyAt.localeCompare(b.readyAt));
}

export const pickupApi = {
  point: () => request(() => myPoint(getDb()).pp, { fast: true }),

  dashboard: () => request(() => {
    const d = getDb();
    const { pp } = myPoint(d);
    const incoming = incomingRows(d, pp.id);
    const awaiting = awaitingRows(d, pp.id, pp.storageDays);
    const today = new Date();
    const ops = d.pickupOperations.filter((o) => o.pickupPointId === pp.id);
    const collectedToday = new Set(ops.filter((o) => o.type === "collected" && isSameDay(new Date(o.createdAt), today)).map((o) => o.orderId)).size;
    const receivedToday = ops.filter((o) => o.type === "received" && isSameDay(new Date(o.createdAt), today)).length;
    const pendingReturns = d.returns.filter((r) => r.pickupPointId === pp.id && (r.status === "requested" || r.status === "accepted")).length;
    const recent = ops.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
    // 7-day throughput
    const week = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(today, i - 6);
      return {
        label: day.toLocaleDateString("ru-RU", { weekday: "short" }),
        received: ops.filter((o) => o.type === "received" && isSameDay(new Date(o.createdAt), day)).length,
        collected: new Set(ops.filter((o) => o.type === "collected" && isSameDay(new Date(o.createdAt), day)).map((o) => o.orderId)).size,
      };
    });
    return {
      point: pp, expected: incoming.length, awaiting: awaiting.length, collectedToday, receivedToday, pendingReturns,
      overdue: awaiting.filter((a) => a.overdue).length, recent, week, incomingPreview: incoming.slice(0, 5), overdueList: awaiting.filter((a) => a.overdue),
    };
  }),

  incoming: () => request(() => {
    const d = getDb();
    const { pp } = myPoint(d);
    return incomingRows(d, pp.id);
  }),

  awaiting: () => request(() => {
    const d = getDb();
    const { pp } = myPoint(d);
    return awaitingRows(d, pp.id, pp.storageDays);
  }),

  /** Look up an order by six-digit pickup code or order number. */
  lookup: (query: string) => request(() => {
    const d = getDb();
    const { pp } = myPoint(d);
    const q = query.trim().toUpperCase();
    if (!q) throw new ApiError("Введите код получения");
    const isCode = /^\d{6}$/.test(q);
    // Codes can be reused after an order is collected, so prefer the order still waiting
    const candidates = d.orders.filter((o) => (isCode ? o.pickupCode === q : o.number === q || o.number === `PL-${q}`));
    if (!candidates.length) throw new ApiError(isCode ? "Нет заказа с таким кодом" : "Нет заказа с таким номером", "not_found");
    const here = candidates.filter((o) => o.pickupPointId === pp.id);
    if (!here.length) throw new ApiError("Этот заказ закреплён за другим пунктом выдачи", "forbidden");
    const o = here.find((x) => x.status === "ready") ?? here.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return buildOrderView(d, o);
  }),

  returns: () => request(() => {
    const d = getDb();
    const { pp } = myPoint(d);
    return d.returns.filter((r) => r.pickupPointId === pp.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => {
      const o = d.orders.find((x) => x.id === r.orderId)!;
      return {
        ...r, item: d.orderItems.find((i) => i.id === r.orderItemId)!, orderNumber: o.number, orderCollectedAt: o.collectedAt,
        customerName: d.users.find((u) => u.id === r.customerId)?.name ?? "", customerPhone: d.users.find((u) => u.id === r.customerId)?.phone ?? "",
        sellerName: d.sellers.find((s) => s.id === r.sellerId)?.name ?? "", paymentMethod: d.payments.find((p) => p.id === o.paymentId)?.methodLabel ?? "",
      };
    });
  }),

  history: () => request(() => {
    const d = getDb();
    const { pp } = myPoint(d);
    return d.pickupOperations
      .filter((o) => o.pickupPointId === pp.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((o) => ({ ...o, operatorName: d.users.find((u) => u.id === o.operatorId)?.name ?? "Оператор смены", customerName: d.users.find((u) => u.id === d.orders.find((x) => x.id === o.orderId)?.customerId)?.name ?? "" }));
  }),

  /** Record that a customer refused / an order was cancelled at the counter (cancelled operation). */
  logCancelledOperation: (orderId: string, note: string) =>
    mutate((d) => {
      const { u, pp } = myPoint(d);
      const o = d.orders.find((x) => x.id === orderId && x.pickupPointId === pp.id);
      if (!o) throw new ApiError("Заказ не найден", "not_found");
      d.pickupOperations.push({ id: `op_${Date.now().toString(36)}`, pickupPointId: pp.id, type: "cancelled", orderId: o.id, orderNumber: o.number, operatorId: u.id, note: note || "Выдача отменена на стойке", createdAt: new Date().toISOString() });
    }),
};

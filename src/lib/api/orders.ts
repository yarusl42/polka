import { getDb } from "../db/storage";
import type { Database, Fulfillment, Order, OrderEvent, OrderItem, ReturnRequest, User } from "../db/schema";
import {
  ApiError, addEvent, availableFor, mutate, notify, now, pickupUserIds, recomputeOrder, request, requireUser, sellerUserIds,
} from "./core";
import { assertTransition, RETURN_WINDOW_DAYS, type FulfillmentAction } from "../orderLogic";
import { addDays, money, uid } from "../utils";
import { variantImage } from "./account";

export interface OrderView extends Order {
  items: OrderItem[];
  fulfillments: (Fulfillment & { sellerName: string; items: OrderItem[] })[];
  events: OrderEvent[];
  pickupPoint: { id: string; name: string; address: string; hours: string; storageDays: number };
  customer: { id: string; name: string; phone: string; email: string };
  payment: { methodLabel: string; amount: number; status: string; refundedAmount: number };
  returns: ReturnRequest[];
  storageUntil?: string;
  overdue: boolean;
}

export function buildOrderView(d: Database, o: Order, opts: { sellerId?: string } = {}): OrderView {
  let items = d.orderItems.filter((i) => i.orderId === o.id);
  let fs = d.fulfillments.filter((f) => f.orderId === o.id);
  if (opts.sellerId) {
    items = items.filter((i) => i.sellerId === opts.sellerId);
    fs = fs.filter((f) => f.sellerId === opts.sellerId);
  }
  const pp = d.pickupPoints.find((p) => p.id === o.pickupPointId)!;
  const cu = d.users.find((u) => u.id === o.customerId)!;
  const pay = d.payments.find((p) => p.id === o.paymentId);
  const storageUntil = o.readyAt ? addDays(new Date(o.readyAt), pp.storageDays).toISOString() : undefined;
  return {
    ...o,
    items,
    fulfillments: fs.map((f) => ({ ...f, sellerName: d.sellers.find((s) => s.id === f.sellerId)?.name ?? "", items: items.filter((i) => i.fulfillmentId === f.id) })),
    events: d.orderEvents
      .filter((e) => e.orderId === o.id && (!opts.sellerId || !e.fulfillmentId || fs.some((f) => f.id === e.fulfillmentId)))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    pickupPoint: { id: pp.id, name: pp.name, address: pp.address, hours: pp.hours, storageDays: pp.storageDays },
    customer: { id: cu.id, name: cu.name, phone: cu.phone, email: cu.email },
    payment: { methodLabel: pay?.methodLabel ?? "", amount: pay?.amount ?? o.total, status: pay?.status ?? "paid", refundedAmount: pay?.refundedAmount ?? 0 },
    returns: d.returns.filter((r) => r.orderId === o.id && (!opts.sellerId || r.sellerId === opts.sellerId)),
    storageUntil,
    overdue: o.status === "ready" && !!storageUntil && new Date(storageUntil).getTime() < Date.now(),
  };
}

function genCode(d: Database) {
  const used = new Set(d.orders.filter((o) => o.status !== "collected").map((o) => o.pickupCode));
  let code: string;
  do code = String(Math.floor(100000 + Math.random() * 900000));
  while (used.has(code));
  return code;
}

function checkLowStock(d: Database, variantId: string) {
  const inv = d.inventory.find((r) => r.variantId === variantId);
  if (!inv) return;
  const avail = inv.stock - inv.reserved;
  if (avail <= (inv.lowStockThreshold ?? d.settings.lowStockThreshold)) {
    const p = d.products.find((x) => x.id === inv.productId)!;
    const v = d.variants.find((x) => x.id === variantId)!;
    const label = Object.values(v.options).join(" · ");
    notify(d, sellerUserIds(d, p.sellerId), {
      type: "low_stock",
      title: avail <= 0 ? "Товар закончился" : "Заканчивается товар",
      body: `${p.title}${label ? ` (${label})` : ""}: доступно ${Math.max(0, avail)} шт.`,
      link: `/seller/products/${p.id}`,
    });
  }
}

/** Apply a fulfilment transition with all side effects (inventory, finance, notifications, events). */
function applyFulfillmentAction(d: Database, f: Fulfillment, action: FulfillmentAction, actor: User, note?: string) {
  const to = assertTransition(action, f.status, actor.role);
  const order = d.orders.find((o) => o.id === f.orderId)!;
  const items = d.orderItems.filter((i) => i.fulfillmentId === f.id);
  const seller = d.sellers.find((s) => s.id === f.sellerId)!;
  const multi = d.fulfillments.filter((x) => x.orderId === order.id).length > 1;
  const suffix = multi ? ` (${seller.name})` : "";
  f.status = to;
  f.updatedAt = now();

  const text: Record<FulfillmentAction, string> = {
    confirm: "Продавец подтвердил заказ",
    pack: "Заказ упакован",
    ship: "Отправлен в пункт выдачи",
    receive: "Прибыл в пункт выдачи",
    collect: "Получен покупателем",
    cancel: `Заказ отменён${note ? `: ${note}` : ""}`,
  };
  addEvent(d, { orderId: order.id, fulfillmentId: f.id, status: to, action: text[action] + suffix }, actor);

  if (action === "ship") f.shippedAt = now();
  if (action === "receive") {
    f.receivedAt = now();
    d.pickupOperations.push({ id: uid("op"), pickupPointId: order.pickupPointId, type: "received", orderId: order.id, orderNumber: order.number, fulfillmentId: f.id, operatorId: actor.id, note: `Принята посылка ${f.trackingNumber}`, createdAt: now() });
  }
  if (action === "collect") {
    f.collectedAt = now();
    for (const it of items) {
      const inv = d.inventory.find((r) => r.variantId === it.variantId);
      if (inv) {
        inv.reserved = Math.max(0, inv.reserved - it.qty);
        inv.stock = Math.max(0, inv.stock - it.qty);
      }
    }
    const rate = d.settings.commissionRate;
    d.transactions.push({ id: uid("tx"), sellerId: f.sellerId, type: "sale", amount: f.subtotal, orderId: order.id, fulfillmentId: f.id, description: `Продажа ${order.number}`, status: "pending", createdAt: now() });
    d.transactions.push({ id: uid("tx"), sellerId: f.sellerId, type: "commission", amount: -+(f.subtotal * rate).toFixed(2), orderId: order.id, fulfillmentId: f.id, description: `Комиссия маркетплейса ${Math.round(rate * 100)}% · ${order.number}`, status: "pending", createdAt: now() });
  }
  if (action === "cancel") {
    for (const it of items) {
      const inv = d.inventory.find((r) => r.variantId === it.variantId);
      if (inv) inv.reserved = Math.max(0, inv.reserved - it.qty);
    }
    const pay = d.payments.find((p) => p.id === order.paymentId);
    if (pay) {
      pay.refundedAmount = Math.min(pay.amount, pay.refundedAmount + f.subtotal);
      pay.status = pay.refundedAmount >= pay.amount ? "refunded" : "partially_refunded";
    }
  }

  const { prev, status } = recomputeOrder(d, order);
  if (status === "cancelled") order.cancelReason = note;

  // Notifications
  const link = `/account/orders/${order.id}`;
  if (action === "confirm") notify(d, [order.customerId], { type: "order_confirmed", title: "Заказ подтверждён", body: `${seller.name} подтвердил заказ ${order.number} и собирает его.`, link });
  if (action === "pack") notify(d, [order.customerId], { type: "order_packed", title: "Заказ упакован", body: `Заказ ${order.number} упакован и скоро будет отправлен.`, link });
  if (action === "ship") {
    notify(d, [order.customerId], { type: "order_shipped", title: "Заказ отправлен", body: `Заказ ${order.number} едет в ваш пункт выдачи.`, link });
    notify(d, pickupUserIds(d, order.pickupPointId), { type: "order_shipped", title: "Посылка в пути", body: `Заказ ${order.number} от ${seller.name} едет к вам. Трек-номер ${f.trackingNumber}.`, link: `/pickup/incoming` });
  }
  if (status === "ready" && prev !== "ready") {
    notify(d, [order.customerId], { type: "order_ready", title: "Готов к выдаче", body: `Заказ ${order.number} ждёт вас. Назовите код получения ${order.pickupCode} на стойке.`, link });
  }
  if (action === "collect") {
    notify(d, sellerUserIds(d, f.sellerId), { type: "order_collected", title: "Заказ завершён", body: `Покупатель получил заказ ${order.number}. Продажа зачислена на баланс.`, link: `/seller/orders/${order.id}` });
    if (status === "collected" && prev !== "collected")
      notify(d, [order.customerId], { type: "order_collected", title: "Заказ получен", body: `Спасибо, что забрали заказ ${order.number}. Поделитесь впечатлениями: оставьте отзыв.`, link });
  }
  if (action === "cancel") {
    if (actor.role === "customer") notify(d, sellerUserIds(d, f.sellerId), { type: "order_cancelled", title: "Заказ отменён", body: `Покупатель отменил заказ ${order.number}. Резерв товара снят.`, link: `/seller/orders/${order.id}` });
    else notify(d, [order.customerId], { type: "order_cancelled", title: "Продавец отменил заказ", body: `${seller.name} отменил заказ ${order.number}${note ? `: ${note}` : ""}. Деньги возвращены.`, link });
  }
  return order;
}

export interface CheckoutInput {
  lineIds?: string[]; // cart lines to buy
  buyNow?: { productId: string; variantId: string; qty: number };
  pickupPointId: string;
  paymentMethodLabel: string;
}

export const ordersApi = {
  /** Places and pays for an order. Reserves stock and splits fulfilment per seller. */
  checkout: (input: CheckoutInput) =>
    mutate((d) => {
      const u = requireUser(d, ["customer"]);
      const pp = d.pickupPoints.find((p) => p.id === input.pickupPointId);
      if (!pp) throw new ApiError("Выберите пункт выдачи");
      if (!input.paymentMethodLabel) throw new ApiError("Выберите способ оплаты");
      const cart = d.carts.find((c) => c.userId === u.id);
      const lines = input.buyNow
        ? [{ id: "buy_now", ...input.buyNow }]
        : (cart?.items ?? []).filter((i) => input.lineIds?.includes(i.id)).map((i) => ({ id: i.id, productId: i.productId, variantId: i.variantId, qty: i.qty }));
      if (!lines.length) throw new ApiError("Нечего заказывать");

      // Validate stock for every line before touching anything
      for (const l of lines) {
        const p = d.products.find((x) => x.id === l.productId);
        if (!p || p.status !== "published") throw new ApiError(`Товар «${p?.title ?? "без названия"}» больше недоступен`);
        const avail = availableFor(d, l.variantId);
        if (l.qty > avail) throw new ApiError(avail === 0 ? `Товар «${p.title}» закончился` : `Товара «${p.title}» доступно только ${avail} шт.`, "conflict");
      }

      const orderId = uid("o");
      const number = `PL-${++d.counters.order}`;
      const paymentId = uid("pay");
      const bySeller = new Map<string, typeof lines>();
      for (const l of lines) {
        const sid = d.products.find((x) => x.id === l.productId)!.sellerId;
        bySeller.set(sid, [...(bySeller.get(sid) ?? []), l]);
      }
      let subtotal = 0, total = 0, count = 0;
      for (const [sellerId, ls] of bySeller) {
        const fid = uid("f");
        let fSub = 0;
        for (const l of ls) {
          const p = d.products.find((x) => x.id === l.productId)!;
          const v = d.variants.find((x) => x.id === l.variantId)!;
          const unit = p.price + v.priceDelta;
          const orig = Math.max(unit, p.originalPrice + v.priceDelta);
          fSub += unit * l.qty;
          subtotal += orig * l.qty;
          total += unit * l.qty;
          count += l.qty;
          d.orderItems.push({ id: uid("oi"), orderId, fulfillmentId: fid, sellerId, productId: p.id, variantId: v.id, title: p.title, variantLabel: Object.values(v.options).join(" · "), image: variantImage(p.images[0], v.colorHex), qty: l.qty, unitPrice: unit, unitOriginalPrice: orig, reviewed: false });
          const inv = d.inventory.find((r) => r.variantId === v.id)!;
          inv.reserved += l.qty;
          p.baseSold += l.qty;
        }
        d.fulfillments.push({ id: uid("f"), orderId, sellerId, status: "placed", trackingNumber: `PLK${Math.floor(10000000 + Math.random() * 89999999)}`, subtotal: fSub, createdAt: now(), updatedAt: now() });
        // keep id consistent with items
        d.fulfillments[d.fulfillments.length - 1].id = fid;
        notify(d, sellerUserIds(d, sellerId), { type: "order_new", title: "Новый заказ", body: `${number} · ${ls.reduce((a, l) => a + l.qty, 0)} шт. · ${money(fSub)}`, link: `/seller/orders/${orderId}` });
        ls.forEach((l) => checkLowStock(d, l.variantId));
      }
      const order: Order = {
        id: orderId, number, customerId: u.id, pickupPointId: pp.id, pickupCode: genCode(d), status: "placed", paymentId,
        subtotal, discount: subtotal - total, total, itemsCount: count,
        estimatedDelivery: addDays(new Date(), pp.deliveryDays + 1).toISOString(), createdAt: now(), updatedAt: now(),
      };
      d.orders.push(order);
      d.payments.push({ id: paymentId, orderId, userId: u.id, methodLabel: input.paymentMethodLabel, amount: total, status: "paid", refundedAmount: 0, createdAt: now() });
      addEvent(d, { orderId, status: "placed", action: `Заказ оформлен и оплачен: ${input.paymentMethodLabel}` }, u);
      if (cart && !input.buyNow) cart.items = cart.items.filter((i) => !input.lineIds?.includes(i.id));
      if (!u.savedPickupPointIds.includes(pp.id)) u.savedPickupPointIds.push(pp.id);
      return { id: orderId, number };
    }),

  mine: () => request(() => {
    const d = getDb();
    const u = requireUser(d, ["customer"]);
    return d.orders.filter((o) => o.customerId === u.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((o) => buildOrderView(d, o));
  }),

  /** Role-aware order lookup: customers see their own, sellers see their part, operators see orders at their point. */
  get: (id: string) => request(() => {
    const d = getDb();
    const u = requireUser(d);
    const o = d.orders.find((x) => x.id === id);
    if (!o) throw new ApiError("Заказ не найден", "not_found");
    if (u.role === "customer" && o.customerId !== u.id) throw new ApiError("Заказ не найден", "not_found");
    if (u.role === "pickup" && o.pickupPointId !== u.pickupPointId) throw new ApiError("Этот заказ закреплён за другим пунктом выдачи", "forbidden");
    if (u.role === "seller") {
      if (!d.orderItems.some((i) => i.orderId === o.id && i.sellerId === u.sellerId)) throw new ApiError("Заказ не найден", "not_found");
      return buildOrderView(d, o, { sellerId: u.sellerId });
    }
    return buildOrderView(d, o);
  }),

  cancel: (orderId: string, reason: string) =>
    mutate((d) => {
      const u = requireUser(d, ["customer"]);
      const o = d.orders.find((x) => x.id === orderId && x.customerId === u.id);
      if (!o) throw new ApiError("Заказ не найден", "not_found");
      const fs = d.fulfillments.filter((f) => f.orderId === o.id && f.status !== "cancelled");
      if (fs.some((f) => !["placed", "confirmed", "packed"].includes(f.status))) throw new ApiError("Заказ уже отправлен, отменить его нельзя");
      fs.forEach((f) => applyFulfillmentAction(d, f, "cancel", u, reason));
    }),

  /** Seller (confirm/pack/ship/cancel) or pickup (receive/collect) action on one fulfilment. */
  fulfillmentAction: (fulfillmentId: string, action: FulfillmentAction, note?: string) =>
    mutate((d) => {
      const u = requireUser(d);
      const f = d.fulfillments.find((x) => x.id === fulfillmentId);
      if (!f) throw new ApiError("Отправление не найдено", "not_found");
      if (u.role === "seller" && f.sellerId !== u.sellerId) throw new ApiError("Это отправление принадлежит другому продавцу", "forbidden");
      const o = d.orders.find((x) => x.id === f.orderId)!;
      if (u.role === "pickup" && o.pickupPointId !== u.pickupPointId) throw new ApiError("Эта посылка закреплена за другим пунктом выдачи", "forbidden");
      applyFulfillmentAction(d, f, action, u, note);
      return { status: f.status, orderStatus: o.status };
    }),

  /** Pickup point: confirm receipt of many parcels at once. */
  receiveMany: (fulfillmentIds: string[]) =>
    mutate((d) => {
      const u = requireUser(d, ["pickup"]);
      let n = 0;
      for (const fid of fulfillmentIds) {
        const f = d.fulfillments.find((x) => x.id === fid);
        if (!f || f.status !== "shipped") continue;
        const o = d.orders.find((x) => x.id === f.orderId)!;
        if (o.pickupPointId !== u.pickupPointId) continue;
        applyFulfillmentAction(d, f, "receive", u);
        n++;
      }
      if (!n) throw new ApiError("Ни одну из выбранных посылок нельзя принять");
      return n;
    }),

  /** Pickup point: issue the whole order to the customer. */
  collect: (orderId: string) =>
    mutate((d) => {
      const u = requireUser(d, ["pickup"]);
      const o = d.orders.find((x) => x.id === orderId);
      if (!o || o.pickupPointId !== u.pickupPointId) throw new ApiError("Заказ не найден в этом пункте выдачи", "not_found");
      if (o.collectedAt || o.status === "collected") throw new ApiError("Этот заказ уже выдан покупателю", "conflict");
      const fs = d.fulfillments.filter((f) => f.orderId === o.id && f.status !== "cancelled");
      if (fs.some((f) => f.status !== "ready")) throw new ApiError("Ещё не все посылки этого заказа прибыли", "conflict");
      fs.forEach((f) => applyFulfillmentAction(d, f, "collect", u));
      d.pickupOperations.push({ id: uid("op"), pickupPointId: o.pickupPointId, type: "collected", orderId: o.id, orderNumber: o.number, operatorId: u.id, note: `Выдано ${o.itemsCount} шт.: ${d.users.find((x) => x.id === o.customerId)?.name}`, createdAt: now() });
      return o.number;
    }),

  requestReturn: (input: { orderItemId: string; qty: number; reason: string; comment: string }) =>
    mutate((d) => {
      const u = requireUser(d, ["customer"]);
      const it = d.orderItems.find((i) => i.id === input.orderItemId);
      const o = it && d.orders.find((x) => x.id === it.orderId && x.customerId === u.id);
      if (!it || !o) throw new ApiError("Товар не найден", "not_found");
      const f = d.fulfillments.find((x) => x.id === it.fulfillmentId)!;
      if (f.status !== "collected") throw new ApiError("Вернуть можно только полученный товар");
      if (f.collectedAt && Date.now() - new Date(f.collectedAt).getTime() > RETURN_WINDOW_DAYS * 86400000) throw new ApiError(`Срок возврата (${RETURN_WINDOW_DAYS} дней) истёк`);
      if (d.returns.some((r) => r.orderItemId === it.id && r.status !== "rejected")) throw new ApiError("Возврат по этому товару уже оформлен", "conflict");
      if (!input.reason) throw new ApiError("Выберите причину");
      const qty = Math.min(Math.max(1, input.qty), it.qty);
      const r: ReturnRequest = {
        id: uid("ret"), number: `RT-${++d.counters.returnReq}`, orderId: o.id, orderItemId: it.id, customerId: u.id, sellerId: it.sellerId, pickupPointId: o.pickupPointId,
        qty, amount: it.unitPrice * qty, reason: input.reason, comment: input.comment.trim(), status: "requested", createdAt: now(), updatedAt: now(),
      };
      d.returns.push(r);
      addEvent(d, { orderId: o.id, status: "return_requested", action: `Запрошен возврат ${r.number}: ${r.reason}` }, u);
      recomputeOrder(d, o);
      notify(d, [u.id], { type: "return_requested", title: "Заявка на возврат принята", body: `Принесите «${it.title}» на проверку в ${d.pickupPoints.find((p) => p.id === o.pickupPointId)?.name}.`, link: "/account/returns" });
      notify(d, sellerUserIds(d, it.sellerId), { type: "return_requested", title: "Запрошен возврат", body: `${r.number} по заказу ${o.number}: ${r.reason}.`, link: "/seller/returns" });
      notify(d, pickupUserIds(d, o.pickupPointId), { type: "return_requested", title: "Новый возврат на проверку", body: `${r.number} · ${it.title}. Покупатель: ${u.name}.`, link: "/pickup/returns" });
      return r;
    }),

  myReturns: () => request(() => {
    const d = getDb();
    const u = requireUser(d, ["customer"]);
    return d.returns.filter((r) => r.customerId === u.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => ({
      ...r,
      item: d.orderItems.find((i) => i.id === r.orderItemId)!,
      orderNumber: d.orders.find((o) => o.id === r.orderId)!.number,
    }));
  }),

  /** Pickup operator decides on a return; accepting moves to accepted, refund is a separate step. */
  processReturn: (returnId: string, decision: "accept" | "reject" | "refund", note: string) =>
    mutate((d) => {
      const u = requireUser(d, ["pickup"]);
      const r = d.returns.find((x) => x.id === returnId);
      if (!r || r.pickupPointId !== u.pickupPointId) throw new ApiError("Возврат не найден в этом пункте выдачи", "not_found");
      const o = d.orders.find((x) => x.id === r.orderId)!;
      const it = d.orderItems.find((i) => i.id === r.orderItemId)!;
      if (decision === "accept" || decision === "reject") {
        if (r.status !== "requested") throw new ApiError("Этот возврат уже обработан", "conflict");
        if (decision === "reject" && !note.trim()) throw new ApiError("Укажите причину отказа");
        r.status = decision === "accept" ? "accepted" : "rejected";
      } else {
        if (r.status !== "accepted") throw new ApiError("Сначала примите возврат, затем верните деньги", "conflict");
        r.status = "refunded";
        const pay = d.payments.find((p) => p.id === o.paymentId);
        if (pay) {
          pay.refundedAmount = Math.min(pay.amount, pay.refundedAmount + r.amount);
          pay.status = pay.refundedAmount >= pay.amount ? "refunded" : "partially_refunded";
        }
        const inv = d.inventory.find((x) => x.variantId === it.variantId);
        if (inv) inv.stock += r.qty; // restock returned units
        const rate = d.settings.commissionRate;
        d.transactions.push({ id: uid("tx"), sellerId: r.sellerId, type: "refund", amount: -r.amount, orderId: o.id, returnId: r.id, description: `Возмещение ${r.number} по заказу ${o.number}`, status: "pending", createdAt: now() });
        d.transactions.push({ id: uid("tx"), sellerId: r.sellerId, type: "commission_refund", amount: +(r.amount * rate).toFixed(2), orderId: o.id, returnId: r.id, description: `Возврат комиссии по ${r.number}`, status: "pending", createdAt: now() });
      }
      if (note.trim()) r.decisionNote = note.trim();
      r.updatedAt = now();
      r.processedBy = u.id;
      const label = { accept: "Возврат принят в пункте выдачи", reject: `Возврат отклонён: ${note.trim()}`, refund: `Возвращено ${money(r.amount)} на ${d.payments.find((p) => p.id === o.paymentId)?.methodLabel ?? "исходный способ оплаты"}` }[decision];
      addEvent(d, { orderId: o.id, status: decision === "accept" ? "return_accepted" : decision === "reject" ? "return_rejected" : "refunded", action: `${r.number}: ${label}` }, u);
      {
        d.pickupOperations.push({ id: uid("op"), pickupPointId: o.pickupPointId, type: decision === "reject" ? "return_rejected" : "return_accepted", orderId: o.id, orderNumber: o.number, returnId: r.id, operatorId: u.id, note: `${r.number}: ${decision === "refund" ? "деньги возвращены" : decision === "accept" ? "товар принят" : note.trim()}`, createdAt: now() });
      }
      recomputeOrder(d, o);
      const body = decision === "accept" ? `Возврат ${r.number} принят. Деньги скоро поступят.` : decision === "reject" ? `Возврат ${r.number} отклонён: ${note.trim()}` : `По возврату ${r.number} возвращено ${money(r.amount)}.`;
      notify(d, [r.customerId], { type: "return_processed", title: decision === "reject" ? "Возврат отклонён" : decision === "accept" ? "Возврат принят" : "Деньги возвращены", body, link: "/account/returns" });
      notify(d, sellerUserIds(d, r.sellerId), { type: "return_processed", title: decision === "reject" ? "Возврат отклонён" : decision === "accept" ? "Возврат принят" : "Деньги по возврату выплачены", body: `${r.number} по заказу ${o.number} · ${it.title}`, link: "/seller/returns" });
      return r.status;
    }),

  addReview: (input: { orderItemId: string; rating: number; text: string }) =>
    mutate((d) => {
      const u = requireUser(d, ["customer"]);
      const it = d.orderItems.find((i) => i.id === input.orderItemId);
      const o = it && d.orders.find((x) => x.id === it.orderId && x.customerId === u.id);
      if (!it || !o) throw new ApiError("Товар не найден", "not_found");
      const f = d.fulfillments.find((x) => x.id === it.fulfillmentId)!;
      if (f.status !== "collected") throw new ApiError("Отзыв можно оставить после получения товара");
      if (it.reviewed) throw new ApiError("Вы уже оставили отзыв на этот товар", "conflict");
      if (input.rating < 1 || input.rating > 5) throw new ApiError("Поставьте оценку от 1 до 5");
      if (input.text.trim().length < 10) throw new ApiError("Напишите не меньше 10 символов");
      it.reviewed = true;
      const [first, last] = u.name.split(" ");
      d.reviews.push({ id: uid("rv"), productId: it.productId, userId: u.id, authorName: `${first} ${last ? last[0] + "." : ""}`.trim(), orderItemId: it.id, rating: input.rating, text: input.text.trim(), variantLabel: it.variantLabel || undefined, createdAt: now() });
    }),

  reviewables: () => request(() => {
    const d = getDb();
    const u = requireUser(d, ["customer"]);
    const myOrders = new Set(d.orders.filter((o) => o.customerId === u.id).map((o) => o.id));
    return d.orderItems.filter((i) => myOrders.has(i.orderId) && !i.reviewed && d.fulfillments.find((f) => f.id === i.fulfillmentId)?.status === "collected");
  }),
};

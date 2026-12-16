import { getDb } from "../db/storage";
import type { Database, FulfillmentStatus, Product, ProductSpec } from "../db/schema";
import { ApiError, mutate, now, request, requireUser } from "./core";
import { buildOrderView } from "./orders";
import { toCard } from "./catalog";
import { OPEN_STATUSES } from "../orderLogic";
import { addDays, dayKey, money, uid } from "../utils";

function mySeller(d: Database) {
  const u = requireUser(d, ["seller"]);
  const s = d.sellers.find((x) => x.id === u.sellerId);
  if (!s) throw new ApiError("Профиль продавца не найден", "forbidden");
  return { u, s };
}

export interface SellerProductRow {
  id: string;
  title: string;
  brand: string;
  image: string;
  categoryId: string;
  categoryName: string;
  price: number;
  originalPrice: number;
  status: Product["status"];
  stock: number;
  reserved: number;
  available: number;
  lowStock: boolean;
  variantsCount: number;
  sold: number;
  rating: number;
  updatedAt: string;
}

export interface VariantInput {
  id?: string;
  options: Record<string, string>;
  priceDelta: number;
  stock: number;
  colorHex?: string;
}

export interface ProductInput {
  id?: string;
  title: string;
  brand: string;
  categoryId: string;
  description: string;
  specs: ProductSpec[];
  images: string[];
  price: number;
  originalPrice: number;
  status: Product["status"];
  tags: string[];
  variantAxes: string[];
  variants: VariantInput[];
}

export type Range = "7d" | "30d" | "90d" | "all";
const rangeDays: Record<Range, number> = { "7d": 7, "30d": 30, "90d": 90, all: 3650 };

export const sellerApi = {
  profile: () => request(() => mySeller(getDb()).s, { fast: true }),

  products: () => request(() => {
    const d = getDb();
    const { s } = mySeller(d);
    return d.products
      .filter((p) => p.sellerId === s.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((p): SellerProductRow => {
        const inv = d.inventory.filter((i) => i.productId === p.id);
        const stock = inv.reduce((a, i) => a + i.stock, 0);
        const reserved = inv.reduce((a, i) => a + i.reserved, 0);
        const card = toCard(d, p);
        return {
          id: p.id, title: p.title, brand: p.brand, image: p.images[0] ?? "", categoryId: p.categoryId,
          categoryName: d.categories.find((c) => c.id === p.categoryId)?.name ?? "", price: p.price, originalPrice: p.originalPrice,
          status: p.status, stock, reserved, available: stock - reserved,
          lowStock: inv.some((i) => i.stock - i.reserved <= i.lowStockThreshold), variantsCount: inv.length, sold: p.baseSold, rating: card.rating, updatedAt: p.updatedAt,
        };
      });
  }),

  product: (id: string) => request(() => {
    const d = getDb();
    const { s } = mySeller(d);
    const p = d.products.find((x) => x.id === id && x.sellerId === s.id);
    if (!p) throw new ApiError("Товар не найден", "not_found");
    const variants: VariantInput[] = d.variants.filter((v) => v.productId === p.id).map((v) => {
      const inv = d.inventory.find((i) => i.variantId === v.id);
      return { id: v.id, options: v.options, priceDelta: v.priceDelta, stock: inv?.stock ?? 0, colorHex: v.colorHex };
    });
    const reserved = Object.fromEntries(d.inventory.filter((i) => i.productId === p.id).map((i) => [i.variantId, i.reserved]));
    return { product: p, variants, reserved };
  }),

  saveProduct: (input: ProductInput) =>
    mutate((d) => {
      const { s } = mySeller(d);
      const errors: string[] = [];
      if (input.title.trim().length < 3) errors.push("Название должно быть не короче 3 символов");
      if (!d.categories.some((c) => c.id === input.categoryId)) errors.push("Выберите категорию");
      if (!(input.price > 0)) errors.push("Цена должна быть больше 0");
      if (input.originalPrice && input.originalPrice < input.price) errors.push("Цена до скидки не может быть ниже цены");
      if (!input.variants.length) errors.push("Добавьте хотя бы один вариант");
      if (input.variants.some((v) => v.stock < 0 || !Number.isFinite(v.stock))) errors.push("Остаток не может быть отрицательным");
      if (errors.length) throw new ApiError(errors.join(". "));
      const ts = now();
      let p = input.id ? d.products.find((x) => x.id === input.id && x.sellerId === s.id) : undefined;
      if (input.id && !p) throw new ApiError("Товар не найден", "not_found");
      const fields = {
        title: input.title.trim(), brand: input.brand.trim() || s.name, categoryId: input.categoryId, description: input.description.trim(),
        specs: input.specs.filter((x) => x.label.trim() && x.value.trim()), images: input.images.length ? input.images : [`art:blocks:#9CA3AF:#E5E7EB:0`],
        price: +input.price, originalPrice: +(input.originalPrice || input.price), status: input.status, tags: input.tags, variantAxes: input.variantAxes, updatedAt: ts,
      };
      if (!p) {
        p = { id: uid("p"), sellerId: s.id, baseSold: 0, createdAt: ts, ...fields };
        d.products.push(p);
      } else Object.assign(p, fields);
      const pid = p.id;
      // Sync variants + inventory
      const keepIds = new Set(input.variants.filter((v) => v.id).map((v) => v.id!));
      const removed = d.variants.filter((v) => v.productId === pid && !keepIds.has(v.id));
      for (const v of removed) {
        const inv = d.inventory.find((i) => i.variantId === v.id);
        if (inv && inv.reserved > 0) throw new ApiError(`Вариант ${Object.values(v.options).join(" · ")} есть в открытых заказах, удалить его нельзя`);
      }
      d.variants = d.variants.filter((v) => !removed.includes(v));
      d.inventory = d.inventory.filter((i) => !removed.some((v) => v.id === i.variantId));
      input.variants.forEach((vi, idx) => {
        let v = vi.id ? d.variants.find((x) => x.id === vi.id) : undefined;
        if (!v) {
          v = { id: uid("v"), productId: pid, sku: `${s.name.slice(0, 3).toUpperCase()}-${pid.slice(-4)}-${idx + 1}`, options: vi.options, priceDelta: vi.priceDelta || 0, colorHex: vi.colorHex };
          d.variants.push(v);
          d.inventory.push({ variantId: v.id, productId: pid, stock: Math.max(0, Math.floor(vi.stock)), reserved: 0, lowStockThreshold: d.settings.lowStockThreshold });
        } else {
          Object.assign(v, { options: vi.options, priceDelta: vi.priceDelta || 0, colorHex: vi.colorHex });
          const inv = d.inventory.find((i) => i.variantId === v!.id)!;
          const stock = Math.max(0, Math.floor(vi.stock));
          if (stock < inv.reserved) throw new ApiError(`Остаток для ${Object.values(v.options).join(" · ") || "этого варианта"} не может быть меньше ${inv.reserved} шт. в резерве открытых заказов`);
          inv.stock = stock;
        }
      });
      return pid;
    }),

  setStatus: (ids: string[], status: Product["status"]) =>
    mutate((d) => {
      const { s } = mySeller(d);
      for (const id of ids) {
        const p = d.products.find((x) => x.id === id && x.sellerId === s.id);
        if (!p) continue;
        p.status = status;
        p.updatedAt = now();
      }
      // archived/unpublished products disappear from carts as unavailable lines; they stay in favorites
    }),

  adjustStock: (variantId: string, stock: number) =>
    mutate((d) => {
      const { s } = mySeller(d);
      const inv = d.inventory.find((i) => i.variantId === variantId);
      const p = inv && d.products.find((x) => x.id === inv.productId && x.sellerId === s.id);
      if (!inv || !p) throw new ApiError("Вариант не найден", "not_found");
      if (stock < inv.reserved) throw new ApiError(`Нельзя меньше ${inv.reserved} шт. в резерве`);
      inv.stock = Math.floor(stock);
      p.updatedAt = now();
    }),

  orders: () => request(() => {
    const d = getDb();
    const { s } = mySeller(d);
    const fs = d.fulfillments.filter((f) => f.sellerId === s.id);
    return fs
      .map((f) => {
        const o = d.orders.find((x) => x.id === f.orderId)!;
        const items = d.orderItems.filter((i) => i.fulfillmentId === f.id);
        return {
          fulfillmentId: f.id, orderId: o.id, number: o.number, status: f.status, orderStatus: o.status, createdAt: o.createdAt, updatedAt: f.updatedAt,
          customerName: d.users.find((u) => u.id === o.customerId)?.name ?? "", pickupPointName: d.pickupPoints.find((p) => p.id === o.pickupPointId)?.name ?? "",
          total: f.subtotal, itemsCount: items.reduce((a, i) => a + i.qty, 0), items: items.map((i) => ({ title: i.title, image: i.image, qty: i.qty, variantLabel: i.variantLabel })),
          hasReturn: d.returns.some((r) => r.orderId === o.id && r.sellerId === s.id),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }),

  order: (orderId: string) => request(() => {
    const d = getDb();
    const { s } = mySeller(d);
    const o = d.orders.find((x) => x.id === orderId);
    if (!o || !d.fulfillments.some((f) => f.orderId === o.id && f.sellerId === s.id)) throw new ApiError("Заказ не найден", "not_found");
    return buildOrderView(d, o, { sellerId: s.id });
  }),

  returns: () => request(() => {
    const d = getDb();
    const { s } = mySeller(d);
    return d.returns.filter((r) => r.sellerId === s.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => ({
      ...r,
      item: d.orderItems.find((i) => i.id === r.orderItemId)!,
      orderNumber: d.orders.find((o) => o.id === r.orderId)!.number,
      customerName: d.users.find((u) => u.id === r.customerId)?.name ?? "",
      pickupPointName: d.pickupPoints.find((p) => p.id === r.pickupPointId)?.name ?? "",
    }));
  }),

  dashboard: (range: Range) => request(() => {
    const d = getDb();
    const { s } = mySeller(d);
    const days = rangeDays[range];
    const from = addDays(new Date(), -days + 1);
    from.setHours(0, 0, 0, 0);
    const prevFrom = addDays(from, -days);
    const fsAll = d.fulfillments.filter((f) => f.sellerId === s.id);
    const inRange = (iso: string, a: Date, b?: Date) => new Date(iso) >= a && (!b || new Date(iso) < b);
    const fs = fsAll.filter((f) => inRange(f.createdAt, from));
    const prev = fsAll.filter((f) => inRange(f.createdAt, prevFrom, from));
    const valid = fs.filter((f) => f.status !== "cancelled");
    const prevValid = prev.filter((f) => f.status !== "cancelled");
    const refunds = d.transactions.filter((t) => t.sellerId === s.id && t.type === "refund" && inRange(t.createdAt, from)).reduce((a, t) => a + t.amount, 0);
    const revenue = valid.reduce((a, f) => a + f.subtotal, 0) + refunds;
    const prevRevenue = prevValid.reduce((a, f) => a + f.subtotal, 0);
    const completed = valid.filter((f) => f.status === "collected").length;
    const pending = valid.filter((f) => OPEN_STATUSES.includes(f.status)).length;
    const cancelled = fs.length - valid.length;
    // Daily series
    const series: { date: string; label: string; revenue: number; orders: number; units: number }[] = [];
    const spanDays = range === "all" ? Math.ceil((Date.now() - Math.min(...fsAll.map((f) => new Date(f.createdAt).getTime()), Date.now())) / 86400000) + 1 : days;
    const start = addDays(new Date(), -spanDays + 1);
    const idx = new Map<string, number>();
    for (let i = 0; i < spanDays; i++) {
      const dt = addDays(start, i);
      idx.set(dayKey(dt), series.length);
      series.push({ date: dayKey(dt), label: dt.toLocaleDateString("ru-RU", { month: "short", day: "numeric" }), revenue: 0, orders: 0, units: 0 });
    }
    const itemsByF = new Map<string, number>();
    for (const i of d.orderItems) if (i.sellerId === s.id) itemsByF.set(i.fulfillmentId, (itemsByF.get(i.fulfillmentId) ?? 0) + i.qty);
    for (const f of fsAll) {
      if (f.status === "cancelled") continue;
      const k = idx.get(dayKey(new Date(f.createdAt)));
      if (k == null) continue;
      series[k].revenue += f.subtotal;
      series[k].orders += 1;
      series[k].units += itemsByF.get(f.id) ?? 0;
    }
    // Weekly buckets for long ranges
    let chart = series;
    if (spanDays > 45) {
      chart = [];
      for (let i = 0; i < series.length; i += 7) {
        const slice = series.slice(i, i + 7);
        chart.push({ date: slice[0].date, label: slice[0].label, revenue: slice.reduce((a, x) => a + x.revenue, 0), orders: slice.reduce((a, x) => a + x.orders, 0), units: slice.reduce((a, x) => a + x.units, 0) });
      }
    }
    // Best sellers
    const validIds = new Set(valid.map((f) => f.id));
    const best = new Map<string, { units: number; revenue: number }>();
    for (const i of d.orderItems) {
      if (!validIds.has(i.fulfillmentId)) continue;
      const b = best.get(i.productId) ?? { units: 0, revenue: 0 };
      b.units += i.qty;
      b.revenue += i.qty * i.unitPrice;
      best.set(i.productId, b);
    }
    const bestSellers = [...best.entries()].sort((a, b) => b[1].revenue - a[1].revenue).slice(0, 5).map(([pid, v]) => {
      const p = d.products.find((x) => x.id === pid)!;
      return { id: pid, title: p.title, image: p.images[0], ...v };
    });
    const lowStock = d.inventory
      .filter((i) => d.products.find((p) => p.id === i.productId)?.sellerId === s.id && d.products.find((p) => p.id === i.productId)?.status !== "archived" && i.stock - i.reserved <= i.lowStockThreshold)
      .map((i) => {
        const p = d.products.find((x) => x.id === i.productId)!;
        const v = d.variants.find((x) => x.id === i.variantId)!;
        return { productId: p.id, variantId: v.id, title: p.title, image: p.images[0], variant: Object.values(v.options).join(" · ") || "Стандарт", available: i.stock - i.reserved, stock: i.stock };
      })
      .sort((a, b) => a.available - b.available)
      .slice(0, 8);
    const statusCounts: Record<FulfillmentStatus, number> = { placed: 0, confirmed: 0, packed: 0, shipped: 0, ready: 0, collected: 0, cancelled: 0 };
    fsAll.forEach((f) => statusCounts[f.status]++);
    const recent = fsAll.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6).map((f) => {
      const o = d.orders.find((x) => x.id === f.orderId)!;
      return { orderId: o.id, number: o.number, status: f.status, total: f.subtotal, createdAt: f.createdAt, customerName: d.users.find((u) => u.id === o.customerId)?.name ?? "" };
    });
    return {
      revenue, prevRevenue, orders: valid.length, prevOrders: prevValid.length, completed, pending, cancelled,
      aov: valid.length ? revenue / valid.length : 0, prevAov: prevValid.length ? prevRevenue / prevValid.length : 0,
      chart, bestSellers, lowStock, statusCounts, recent, needsAction: statusCounts.placed + statusCounts.confirmed + statusCounts.packed,
    };
  }),

  finance: () => request(() => {
    const d = getDb();
    const { s } = mySeller(d);
    const txs = d.transactions.filter((t) => t.sellerId === s.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const sum = (f: (t: (typeof txs)[number]) => boolean) => txs.filter(f).reduce((a, t) => a + t.amount, 0);
    const gross = sum((t) => t.type === "sale");
    const commission = -sum((t) => t.type === "commission" || t.type === "commission_refund");
    const refunds = -sum((t) => t.type === "refund");
    const net = gross - commission - refunds;
    const pending = sum((t) => t.status === "pending" && t.type !== "payout");
    const paidOut = -sum((t) => t.type === "payout");
    // monthly series
    const months = new Map<string, { month: string; gross: number; commission: number; net: number }>();
    for (const t of [...txs].reverse()) {
      const dt = new Date(t.createdAt);
      const k = `${dt.getFullYear()}-${dt.getMonth()}`;
      const m = months.get(k) ?? { month: dt.toLocaleDateString("ru-RU", { month: "short" }), gross: 0, commission: 0, net: 0 };
      if (t.type === "sale") m.gross += t.amount;
      if (t.type === "commission" || t.type === "commission_refund") m.commission -= t.amount;
      if (t.type !== "payout") m.net += t.amount;
      months.set(k, m);
    }
    return { gross, commission, refunds, net, pending, paidOut, commissionRate: d.settings.commissionRate, transactions: txs, monthly: [...months.values()].slice(-6) };
  }),

  requestPayout: () =>
    mutate((d) => {
      const { s, u } = mySeller(d);
      const pendingTx = d.transactions.filter((t) => t.sellerId === s.id && t.status === "pending" && t.type !== "payout");
      const amount = pendingTx.reduce((a, t) => a + t.amount, 0);
      if (amount <= 0) throw new ApiError("Нет доступного баланса для выплаты");
      pendingTx.forEach((t) => (t.status = "completed"));
      d.transactions.push({ id: uid("tx"), sellerId: s.id, type: "payout", amount: -+amount.toFixed(2), description: "Выплата на банковский счёт •••• 7731", status: "completed", createdAt: now() });
      d.notifications.push({ id: uid("n"), userId: u.id, type: "payout", title: "Выплата отправлена", body: `${money(amount)} отправлено на счёт, оканчивающийся на 7731.`, link: "/seller/finance", read: false, createdAt: now() });
      return amount;
    }),

  setCommission: (rate: number) =>
    mutate((d) => {
      requireUser(d);
      if (!(rate >= 0 && rate <= 0.5)) throw new ApiError("Комиссия должна быть от 0% до 50%");
      d.settings.commissionRate = rate;
    }),

  categories: () => request(() => getDb().categories, { fast: true }),
};

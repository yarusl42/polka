import { all, dec, getSetting, insert, one, run, update } from "./db.js";
import { ApiError, forbidden } from "./errors.js";
import type { UserRow } from "./auth.js";
import { searchProducts } from "./search.js";
import { addDays, now, uid } from "./util.js";

// ---------------- Order state machine ----------------
export type Actor = "customer" | "seller" | "pickup";
export type FulfillmentStatus = "placed" | "confirmed" | "packed" | "shipped" | "ready" | "collected" | "cancelled";
export type OrderStatus = FulfillmentStatus | "return_requested" | "return_accepted" | "return_rejected" | "refunded";
export type FulfillmentAction = "confirm" | "pack" | "ship" | "receive" | "collect" | "cancel";

export const FLOW: FulfillmentStatus[] = ["placed", "confirmed", "packed", "shipped", "ready", "collected"];
export const RANK: Record<FulfillmentStatus, number> = { placed: 0, confirmed: 1, packed: 2, shipped: 3, ready: 4, collected: 5, cancelled: -1 };
export const OPEN_STATUSES: FulfillmentStatus[] = ["placed", "confirmed", "packed", "shipped", "ready"];
export const RETURN_WINDOW_DAYS = 14;
export const RETURN_REASONS = ["size", "damaged", "not_as_described", "wrong_item", "changed_mind"] as const;
export const CANCEL_REASONS = ["changed_mind", "better_price", "mistake", "too_long", "out_of_stock", "damaged_in_warehouse", "cannot_ship", "fraud"] as const;

export const TRANSITIONS: Record<FulfillmentAction, { from: FulfillmentStatus[]; to: FulfillmentStatus; actors: Actor[] }> = {
  confirm: { from: ["placed"], to: "confirmed", actors: ["seller"] },
  pack: { from: ["confirmed"], to: "packed", actors: ["seller"] },
  ship: { from: ["packed"], to: "shipped", actors: ["seller"] },
  receive: { from: ["shipped"], to: "ready", actors: ["pickup"] },
  collect: { from: ["ready"], to: "collected", actors: ["pickup"] },
  cancel: { from: ["placed", "confirmed", "packed"], to: "cancelled", actors: ["customer", "seller"] },
};

export function assertTransition(action: FulfillmentAction, from: FulfillmentStatus, actor: Actor) {
  const t = TRANSITIONS[action];
  if (!t.actors.includes(actor)) throw forbidden("transition_role");
  if (!t.from.includes(from)) throw new ApiError("transition_invalid", 409, { action, status: from });
  return t.to;
}

export function aggregateStatus(fs: { status: FulfillmentStatus }[]): OrderStatus {
  const active = fs.filter((f) => f.status !== "cancelled");
  if (!active.length) return "cancelled";
  let min = active[0].status;
  for (const f of active) if (RANK[f.status] < RANK[min]) min = f.status;
  return min;
}

// ---------------- Shared helpers ----------------
/** The marketplace commission; a store can have its own rate set by an admin. */
export const commissionRate = (sellerId?: string) => {
  const own = sellerId ? one<{ commissionRate: number | null }>("SELECT commissionRate FROM sellers WHERE id = ?", sellerId)?.commissionRate : null;
  return own ?? Number(getSetting("commissionRate") ?? 0.1);
};
/** Conditions for products shoppers can see (alias p = products, s = sellers). */
export const VISIBLE = "p.status = 'published' AND p.blockedAt IS NULL AND s.status = 'active'";
export const lowStockThreshold = () => Number(getSetting("lowStockThreshold") ?? 5);

export function sellerUserIds(sellerId: string) {
  return all<{ userId: string }>("SELECT userId FROM seller_members WHERE sellerId = ?", sellerId).map((r) => r.userId);
}
export function pickupUserIds(pickupPointId: string) {
  return all<{ userId: string }>("SELECT userId FROM pickup_members WHERE pickupPointId = ?", pickupPointId).map((r) => r.userId);
}

export function adminUserIds() {
  return all<{ id: string }>("SELECT id FROM users WHERE isAdmin = 1 AND blockedAt IS NULL").map((r) => r.id);
}

/** Notifications are stored as a type + params and rendered in the reader's language. */
export function notify(userIds: (string | undefined | null)[], type: string, params: Record<string, unknown>, link?: string) {
  const at = now();
  for (const userId of new Set(userIds.filter(Boolean) as string[])) {
    insert("notifications", { id: uid("n"), userId, type, params, link, read: 0, createdAt: at });
  }
}

export function addEvent(e: { orderId: string; fulfillmentId?: string; status: string; kind: string; params?: Record<string, unknown> }, actor: { user: UserRow; role: Actor; orgName?: string } | "system") {
  insert("order_events", {
    id: uid("ev"), orderId: e.orderId, fulfillmentId: e.fulfillmentId, status: e.status, kind: e.kind, params: e.params ?? {},
    actorId: actor === "system" ? "system" : actor.user.id,
    actorRole: actor === "system" ? "system" : actor.role,
    actorName: actor === "system" ? "Polka" : actor.orgName ? `${actor.user.name} · ${actor.orgName}` : actor.user.name,
    createdAt: now(),
  });
}

/** Recompute an order's overall status from its fulfilments and returns. */
export function recomputeOrder(orderId: string) {
  const o = one<any>("SELECT * FROM orders WHERE id = ?", orderId)!;
  const fs = all<{ status: FulfillmentStatus }>("SELECT status FROM fulfillments WHERE orderId = ?", orderId);
  let status = aggregateStatus(fs);
  const rets = all<{ status: string; updatedAt: string }>("SELECT status, updatedAt FROM returns WHERE orderId = ? ORDER BY updatedAt DESC", orderId);
  if (status === "collected" && rets.length) {
    if (rets.some((r) => r.status === "requested")) status = "return_requested";
    else if (rets.some((r) => r.status === "accepted")) status = "return_accepted";
    else status = rets[0].status === "refunded" ? "refunded" : "return_rejected";
  }
  const ts = now();
  update("orders", orderId, {
    status,
    updatedAt: ts,
    readyAt: status === "ready" && o.status !== "ready" ? ts : undefined,
    collectedAt: status === "collected" && !o.collectedAt ? ts : undefined,
    cancelledAt: status === "cancelled" && !o.cancelledAt ? ts : undefined,
  });
  return { prev: o.status as OrderStatus, status };
}

export function available(variantId: string) {
  const v = one<{ stock: number; reserved: number }>("SELECT stock, reserved FROM variants WHERE id = ?", variantId);
  return v ? Math.max(0, v.stock - v.reserved) : 0;
}

export function variantImage(image: string, colorHex?: string | null) {
  if (!colorHex || !image.startsWith("art:")) return image;
  return image.replace(/^art:([a-z]+):#[0-9A-Fa-f]{6}/, `art:$1:${colorHex}`);
}

export const variantLabel = (options: Record<string, string>) => Object.values(options).join(" · ");

// ---------------- Catalog cards ----------------
export interface ProductCard {
  id: string; title: string; brand: string; image: string; price: number; originalPrice: number; rating: number; reviewCount: number;
  available: number; sold: number; sellerId: string; sellerName: string; categoryId: string; createdAt: string; tags: string[]; status: string;
}

const CARD_SQL = `
SELECT p.id, p.title, p.brand, p.images, p.price, p.originalPrice, p.sold, p.sellerId, s.name AS sellerName, p.categoryId, p.createdAt, p.tags, p.status, p.description,
  COALESCE((SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.productId = p.id), 0) AS rating,
  (SELECT COUNT(*) FROM reviews r WHERE r.productId = p.id) AS reviewCount,
  COALESCE((SELECT SUM(MAX(v.stock - v.reserved, 0)) FROM variants v WHERE v.productId = p.id), 0) AS available
FROM products p JOIN sellers s ON s.id = p.sellerId`;

function toCard(r: any): ProductCard {
  const images = JSON.parse(r.images) as string[];
  return {
    id: r.id, title: r.title, brand: r.brand, image: images[0] ?? "", price: r.price, originalPrice: r.originalPrice, rating: r.rating, reviewCount: r.reviewCount,
    available: r.available, sold: r.sold, sellerId: r.sellerId, sellerName: r.sellerName, categoryId: r.categoryId, createdAt: r.createdAt, tags: JSON.parse(r.tags), status: r.status,
  };
}

export function cardsWhere(where: string, ...params: unknown[]) {
  return all<any>(`${CARD_SQL} WHERE ${where}`, ...params).map(toCard);
}

export type SortKey = "relevance" | "popular" | "price_asc" | "price_desc" | "rating" | "newest" | "discount";
export interface ProductQuery {
  q?: string; category?: string; minPrice?: number; maxPrice?: number; minRating?: number; inStock?: boolean; brands?: string[];
  sort?: SortKey; tag?: string; sellerId?: string; onSale?: boolean; limit?: number; offset?: number;
}

export function queryProducts(query: ProductQuery) {
  const conds = [VISIBLE];
  const params: unknown[] = [];
  const search = query.q?.trim() ? searchProducts(query.q) : null;
  if (search) (conds.push("p.id IN (SELECT value FROM json_each(?))"), params.push(JSON.stringify(search.ids)));
  const cat = query.category ? one<any>("SELECT * FROM categories WHERE slug = ?", query.category) : undefined;
  if (cat) (conds.push("p.categoryId = ?"), params.push(cat.id));
  if (query.sellerId) (conds.push("p.sellerId = ?"), params.push(query.sellerId));
  if (query.tag) (conds.push("p.tags LIKE ?"), params.push(`%"${query.tag}"%`));
  let cards = all<any>(`${CARD_SQL} WHERE ${conds.join(" AND ")}`, ...params).map(toCard);
  const brands = [...new Set(cards.map((c) => c.brand).filter(Boolean))].sort();
  const priceBounds = cards.length ? [Math.min(...cards.map((c) => c.price)), Math.max(...cards.map((c) => c.price))] : [0, 0];
  if (query.brands?.length) cards = cards.filter((c) => query.brands!.includes(c.brand));
  if (query.minPrice != null) cards = cards.filter((c) => c.price >= query.minPrice!);
  if (query.maxPrice != null) cards = cards.filter((c) => c.price <= query.maxPrice!);
  if (query.minRating) cards = cards.filter((c) => c.rating >= query.minRating!);
  if (query.inStock) cards = cards.filter((c) => c.available > 0);
  if (query.onSale) cards = cards.filter((c) => c.originalPrice > c.price);
  const rank = new Map(search?.ids.map((id, i) => [id, i]));
  const sorters: Record<SortKey, (a: ProductCard, b: ProductCard) => number> = {
    relevance: (a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0) || b.sold - a.sold,
    popular: (a, b) => b.sold - a.sold || b.createdAt.localeCompare(a.createdAt),
    price_asc: (a, b) => a.price - b.price,
    price_desc: (a, b) => b.price - a.price,
    rating: (a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount,
    newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
    discount: (a, b) => b.originalPrice / b.price - a.originalPrice / a.price,
  };
  const sort = query.sort === "relevance" && !search ? "popular" : query.sort ?? (search ? "relevance" : "popular");
  cards.sort(sorters[sort] ?? sorters.popular);
  const total = cards.length;
  const offset = query.offset ?? 0;
  cards = cards.slice(offset, query.limit ? offset + query.limit : undefined);
  return { items: cards, total, brands, priceBounds, category: cat ?? null, fuzzy: !!search?.fuzzy };
}

// ---------------- Order view ----------------
export function buildOrderView(orderId: string, opts: { sellerId?: string } = {}) {
  const o = one<any>("SELECT * FROM orders WHERE id = ?", orderId);
  if (!o) throw new ApiError("order_not_found", 404);
  let items = all<any>("SELECT * FROM order_items WHERE orderId = ?", orderId).map((i) => dec.bool(i, "reviewed"));
  let fs = all<any>("SELECT f.*, s.name AS sellerName FROM fulfillments f JOIN sellers s ON s.id = f.sellerId WHERE f.orderId = ? ORDER BY f.createdAt", orderId);
  if (opts.sellerId) {
    items = items.filter((i) => i.sellerId === opts.sellerId);
    fs = fs.filter((f) => f.sellerId === opts.sellerId);
  }
  const pp = dec.point(one<any>("SELECT * FROM pickup_points WHERE id = ?", o.pickupPointId))!;
  const cu = one<any>("SELECT id, name, phone, email FROM users WHERE id = ?", o.customerId)!;
  const pay = one<any>("SELECT * FROM payments WHERE orderId = ?", orderId);
  const storageUntil = o.readyAt ? addDays(new Date(o.readyAt), pp.storageDays).toISOString() : undefined;
  const fIds = new Set(fs.map((f) => f.id));
  const events = all<any>("SELECT * FROM order_events WHERE orderId = ? ORDER BY createdAt", orderId)
    .map(dec.withParams)
    .filter((e) => !opts.sellerId || !e.fulfillmentId || fIds.has(e.fulfillmentId));
  const returns = all<any>("SELECT * FROM returns WHERE orderId = ?", orderId).filter((r) => !opts.sellerId || r.sellerId === opts.sellerId);
  return {
    ...o,
    items,
    fulfillments: fs.map((f) => ({ ...f, items: items.filter((i) => i.fulfillmentId === f.id) })),
    events,
    pickupPoint: { id: pp.id, name: pp.name, address: pp.address, city: pp.city, hours: pp.hours, storageDays: pp.storageDays, phone: pp.phone },
    customer: cu,
    payment: { methodLabel: pay?.methodLabel ?? "", amount: pay?.amount ?? o.total, status: pay?.status ?? "paid", refundedAmount: pay?.refundedAmount ?? 0 },
    returns,
    storageUntil,
    overdue: o.status === "ready" && !!storageUntil && new Date(storageUntil).getTime() < Date.now(),
  };
}

export function checkLowStock(variantId: string) {
  const v = dec.variant(one<any>("SELECT * FROM variants WHERE id = ?", variantId));
  if (!v) return;
  const avail = v.stock - v.reserved;
  if (avail > v.lowStockThreshold) return;
  const p = one<any>("SELECT id, title, sellerId FROM products WHERE id = ?", v.productId)!;
  notify(sellerUserIds(p.sellerId), avail <= 0 ? "out_of_stock" : "low_stock", { title: p.title, variant: variantLabel(v.options), available: Math.max(0, avail) }, `/seller/products/${p.id}`);
}

/** Apply a fulfilment transition with every side effect (inventory, finance, notifications, events). */
export function applyFulfillmentAction(fId: string, action: FulfillmentAction, actor: { user: UserRow; role: Actor; orgName?: string }, reason?: string) {
  const f = one<any>("SELECT * FROM fulfillments WHERE id = ?", fId)!;
  const to = assertTransition(action, f.status, actor.role);
  const order = one<any>("SELECT * FROM orders WHERE id = ?", f.orderId)!;
  const items = all<any>("SELECT * FROM order_items WHERE fulfillmentId = ?", f.id);
  const seller = one<any>("SELECT id, name FROM sellers WHERE id = ?", f.sellerId)!;
  const multi = (one<{ n: number }>("SELECT COUNT(*) n FROM fulfillments WHERE orderId = ?", order.id)!.n) > 1;
  const ts = now();
  update("fulfillments", f.id, {
    status: to, updatedAt: ts,
    shippedAt: action === "ship" ? ts : undefined, receivedAt: action === "receive" ? ts : undefined, collectedAt: action === "collect" ? ts : undefined,
  });
  addEvent({ orderId: order.id, fulfillmentId: f.id, status: to, kind: action, params: { seller: multi ? seller.name : undefined, reason } }, actor);

  if (action === "receive") {
    insert("pickup_operations", { id: uid("op"), pickupPointId: order.pickupPointId, type: "received", orderId: order.id, orderNumber: order.number, fulfillmentId: f.id, operatorId: actor.user.id, params: { tracking: f.trackingNumber }, createdAt: ts });
  }
  if (action === "collect") {
    for (const it of items) run("UPDATE variants SET reserved = MAX(0, reserved - ?), stock = MAX(0, stock - ?) WHERE id = ?", it.qty, it.qty, it.variantId);
    const rate = commissionRate(f.sellerId);
    insert("transactions", { id: uid("tx"), sellerId: f.sellerId, type: "sale", amount: f.subtotal, orderId: order.id, orderNumber: order.number, fulfillmentId: f.id, status: "pending", createdAt: ts });
    insert("transactions", { id: uid("tx"), sellerId: f.sellerId, type: "commission", amount: -Math.round(f.subtotal * rate * 100) / 100, rate, orderId: order.id, orderNumber: order.number, fulfillmentId: f.id, status: "pending", createdAt: ts });
  }
  if (action === "cancel") {
    for (const it of items) {
      run("UPDATE variants SET reserved = MAX(0, reserved - ?) WHERE id = ?", it.qty, it.variantId);
      run("UPDATE products SET sold = MAX(0, sold - ?) WHERE id = ?", it.qty, it.productId);
    }
    const pay = one<any>("SELECT * FROM payments WHERE orderId = ?", order.id);
    if (pay) {
      const refunded = Math.min(pay.amount, pay.refundedAmount + f.subtotal);
      update("payments", pay.id, { refundedAmount: refunded, status: refunded >= pay.amount ? "refunded" : "partially_refunded" });
    }
  }

  const { status } = recomputeOrder(order.id);
  if (status === "cancelled") update("orders", order.id, { cancelReason: reason ?? null });

  const link = `/account/orders/${order.id}`;
  const p = { number: order.number, seller: seller.name, code: order.pickupCode, tracking: f.trackingNumber, reason };
  if (action === "confirm") notify([order.customerId], "order_confirmed", p, link);
  if (action === "pack") notify([order.customerId], "order_packed", p, link);
  if (action === "ship") {
    notify([order.customerId], "order_shipped", p, link);
    notify(pickupUserIds(order.pickupPointId), "parcel_incoming", p, "/pickup/incoming");
  }
  if (action === "receive" && status === "ready") notify([order.customerId], "order_ready", p, link);
  if (action === "collect") {
    notify(sellerUserIds(f.sellerId), "order_completed", p, `/seller/orders/${order.id}`);
    if (status === "collected") notify([order.customerId], "order_collected", p, link);
  }
  if (action === "cancel") {
    if (actor.role === "customer") notify(sellerUserIds(f.sellerId), "order_cancelled_by_customer", p, `/seller/orders/${order.id}`);
    else notify([order.customerId], "order_cancelled_by_seller", p, link);
  }
}

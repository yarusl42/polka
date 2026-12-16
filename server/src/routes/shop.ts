import { Router } from "express";
import { z } from "zod";
import { requireAuth, publicUser, loadUser } from "../auth.js";
import { all, dec, insert, nextCounter, one, run, tx, update } from "../db.js";
import {
  addEvent, applyFulfillmentAction, VISIBLE, available, buildOrderView, CANCEL_REASONS, cardsWhere, checkLowStock, notify, pickupUserIds, queryProducts,
  recomputeOrder, RETURN_REASONS, RETURN_WINDOW_DAYS, sellerUserIds, variantImage, variantLabel, type ProductQuery, type SortKey,
} from "../domain.js";
import { ApiError, invalid, notFound } from "../errors.js";
import { h } from "../http.js";
import { CURRENCIES } from "../rates.js";
import { addDays, now, randomDigits, uid } from "../util.js";

export const shop = Router();

const num = (v: unknown) => (v === undefined || v === "" ? undefined : Number(v));

// ---------------- Catalog (public) ----------------
shop.get("/catalog/categories", h(() => all("SELECT id, slug, icon, color FROM categories ORDER BY sort")));

shop.get("/catalog/products", h((req) => {
  const q = req.query;
  const query: ProductQuery = {
    q: q.q ? String(q.q) : undefined,
    category: q.category ? String(q.category) : undefined,
    minPrice: num(q.min), maxPrice: num(q.max), minRating: num(q.rating),
    inStock: q.stock === "1", onSale: q.onSale === "1",
    brands: q.brand ? String(q.brand).split(",").filter(Boolean) : undefined,
    sort: (q.sort as SortKey) || undefined,
    tag: q.tag ? String(q.tag) : undefined,
    sellerId: q.seller ? String(q.seller) : undefined,
    limit: Math.min(num(q.limit) ?? 60, 200), offset: num(q.offset) ?? 0,
  };
  return queryProducts(query);
}));

shop.get("/catalog/home", h((req) => {
  const featured = queryProducts({ tag: "featured", sort: "newest", limit: 12 }).items;
  const popular = queryProducts({ sort: "popular", limit: 12 }).items;
  const deals = queryProducts({ sort: "discount", onSale: true, limit: 12 }).items;
  const fresh = queryProducts({ sort: "newest", limit: 12 }).items;
  let recommended = queryProducts({ sort: "rating", limit: 40 }).items;
  if (req.user) {
    const bought = new Set(all<{ productId: string }>("SELECT DISTINCT i.productId FROM order_items i JOIN orders o ON o.id = i.orderId WHERE o.customerId = ?", req.user.id).map((r) => r.productId));
    const cats = new Set(all<{ categoryId: string }>(
      "SELECT DISTINCT p.categoryId FROM products p WHERE p.id IN (SELECT productId FROM favorites WHERE userId = ?) OR p.id IN (SELECT i.productId FROM order_items i JOIN orders o ON o.id = i.orderId WHERE o.customerId = ?)",
      req.user.id, req.user.id,
    ).map((r) => r.categoryId));
    const r = recommended.filter((c) => cats.has(c.categoryId) && !bought.has(c.id));
    if (r.length >= 4) recommended = r;
  }
  const counts = Object.fromEntries(all<{ categoryId: string; n: number }>(
    `SELECT p.categoryId, COUNT(*) n FROM products p JOIN sellers s ON s.id = p.sellerId WHERE ${VISIBLE} GROUP BY p.categoryId`,
  ).map((r) => [r.categoryId, r.n]));
  const stats = {
    products: one<{ n: number }>(`SELECT COUNT(*) n FROM products p JOIN sellers s ON s.id = p.sellerId WHERE ${VISIBLE}`)!.n,
    stores: one<{ n: number }>("SELECT COUNT(*) n FROM sellers WHERE status = 'active'")!.n,
    pickupPoints: one<{ n: number }>("SELECT COUNT(*) n FROM pickup_points WHERE status = 'active'")!.n,
  };
  return { featured, popular, deals, fresh, recommended: recommended.slice(0, 15), categories: all("SELECT id, slug, icon, color FROM categories ORDER BY sort"), categoryCounts: counts, stats };
}));

function defaultPoint(userId?: string) {
  const u = userId ? loadUser(userId) : undefined;
  const pp = (u?.defaultPickupPointId && one<any>("SELECT * FROM pickup_points WHERE id = ? AND status = 'active'", u.defaultPickupPointId)) || one<any>("SELECT * FROM pickup_points WHERE status = 'active' ORDER BY activatedAt LIMIT 1");
  return pp as { deliveryDays: number } | undefined;
}

shop.get("/catalog/products/:id", h((req) => {
  const p = dec.product(one("SELECT * FROM products WHERE id = ?", req.params.id));
  const mySellerId = req.user ? one<{ sellerId: string }>("SELECT sellerId FROM seller_members WHERE userId = ?", req.user.id)?.sellerId : undefined;
  const seller = p && dec.seller(one("SELECT * FROM sellers WHERE id = ?", p.sellerId));
  const isOwner = !!p && mySellerId === p.sellerId;
  const visible = !!p && p.status === "published" && !p.blockedAt && seller.status === "active";
  if (!p || (!visible && !isOwner)) throw notFound("product_not_found");
  const [card] = cardsWhere("p.id = ?", p.id);
  const category = one<any>("SELECT id, slug FROM categories WHERE id = ?", p.categoryId);
  const reviews = all<any>("SELECT * FROM reviews WHERE productId = ? ORDER BY createdAt DESC LIMIT 100", p.id);
  const ratingBreakdown = [1, 2, 3, 4, 5].map((n) => reviews.filter((r) => r.rating === n).length);
  const variants = all<any>("SELECT * FROM variants WHERE productId = ? ORDER BY sort", p.id).map(dec.variant).map((v: any) => ({
    id: v.id, productId: v.productId, sku: v.sku, options: v.options, priceDelta: v.priceDelta, colorHex: v.colorHex,
    available: Math.max(0, v.stock - v.reserved), price: p.price + v.priceDelta, originalPrice: p.originalPrice + v.priceDelta,
  }));
  const sellerRating = one<{ r: number | null }>("SELECT ROUND(AVG(r.rating), 1) r FROM reviews r JOIN products p ON p.id = r.productId WHERE p.sellerId = ?", seller.id)?.r ?? 0;
  const pp = defaultPoint(req.user?.id);
  return {
    ...card,
    product: p,
    variants,
    seller: {
      id: seller.id, name: seller.name, rating: sellerRating, city: seller.city, since: seller.activatedAt ?? seller.createdAt, description: seller.description, color: seller.color,
      productCount: one<{ n: number }>("SELECT COUNT(*) n FROM products WHERE sellerId = ? AND status = 'published' AND blockedAt IS NULL", seller.id)!.n,
    },
    category,
    reviews,
    ratingBreakdown,
    estimatedDelivery: addDays(new Date(), (pp?.deliveryDays ?? 2) + seller.handlingDays).toISOString(),
    isOwnerPreview: isOwner && !visible,
  };
}));

shop.get("/catalog/products/:id/similar", h((req) => {
  const p = one<any>("SELECT id, categoryId FROM products WHERE id = ?", req.params.id);
  if (!p) return [];
  return cardsWhere(`${VISIBLE} AND p.categoryId = ? AND p.id != ? ORDER BY p.sold DESC LIMIT 8`, p.categoryId, p.id);
}));

shop.get("/catalog/suggestions", h((req) => {
  const q = String(req.query.q ?? "").trim();
  if (!q) return [];
  return queryProducts({ q, limit: 6 }).items.map((c) => ({ id: c.id, title: c.title, image: c.image, price: c.price }));
}));

shop.get("/catalog/pickup-points", h(() =>
  all<any>("SELECT id, name, city, address, directions, phone, hours, storageDays, deliveryDays, acceptsReturns FROM pickup_points WHERE status = 'active' ORDER BY city, name").map(dec.point),
));

shop.get("/catalog/stores/:id", h((req) => {
  const s = one<any>("SELECT id, name, description, city, color, activatedAt, createdAt FROM sellers WHERE id = ? AND status = 'active'", req.params.id);
  if (!s) throw notFound("store_not_found");
  return {
    id: s.id, name: s.name, description: s.description, city: s.city, color: s.color, since: s.activatedAt ?? s.createdAt,
    rating: one<{ r: number | null }>("SELECT ROUND(AVG(r.rating), 1) r FROM reviews r JOIN products p ON p.id = r.productId WHERE p.sellerId = ?", s.id)?.r ?? 0,
    productCount: one<{ n: number }>("SELECT COUNT(*) n FROM products WHERE sellerId = ? AND status = 'published' AND blockedAt IS NULL", s.id)!.n,
  };
}));

// ---------------- Profile ----------------
shop.patch("/me", h((req) => {
  const u = requireAuth(req);
  const input = z.object({
    name: z.string().trim().min(2, "name_required").max(100).optional(),
    phone: z.string().trim().max(30).refine((p) => !p || /^[+\d][\d\s()-]{6,}$/.test(p), "invalid_phone").optional(),
    email: z.string().trim().toLowerCase().email("invalid_email").optional(),
    locale: z.enum(["ru", "en", "he"]).optional(),
    currency: z.enum(CURRENCIES).optional(),
  }).parse(req.body);
  if (input.email && input.email !== u.email && one("SELECT 1 FROM users WHERE email = ? AND id != ?", input.email, u.id)) throw new ApiError("email_taken", 409);
  update("users", u.id, { ...input, updatedAt: now() });
  return publicUser(loadUser(u.id)!);
}));

shop.put("/me/pickup-points", h((req) => {
  const u = requireAuth(req);
  const { saved, defaultId } = z.object({ saved: z.array(z.string()).max(20), defaultId: z.string().optional() }).parse(req.body);
  const valid = new Set(all<{ id: string }>("SELECT id FROM pickup_points WHERE status = 'active'").map((r) => r.id));
  const list = [...new Set(saved.filter((id) => valid.has(id)))];
  const def = defaultId && valid.has(defaultId) ? defaultId : u.defaultPickupPointId && list.includes(u.defaultPickupPointId) ? u.defaultPickupPointId : list[0] ?? null;
  if (def && !list.includes(def)) list.push(def);
  update("users", u.id, { savedPickupPointIds: list, defaultPickupPointId: def, updatedAt: now() });
  return publicUser(loadUser(u.id)!);
}));

// ---------------- Payment methods (tokenised: only brand and last 4 digits are stored) ----------------
shop.get("/me/payment-methods", h((req) => {
  const u = requireAuth(req);
  return all<any>("SELECT id, kind, brand, last4, expiry, holder, isDefault FROM payment_methods WHERE userId = ? ORDER BY createdAt", u.id)
    .map((p) => ({ ...p, isDefault: !!p.isDefault, label: `${p.brand} •••• ${p.last4}` }));
}));

function luhn(num: string) {
  let sum = 0;
  for (let i = 0; i < num.length; i++) {
    let d = Number(num[num.length - 1 - i]);
    if (i % 2) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return sum % 10 === 0;
}

shop.post("/me/payment-methods", h((req) => {
  const u = requireAuth(req);
  const { number, name, expiry } = z.object({
    number: z.string().transform((s) => s.replace(/\D/g, "")).refine((s) => s.length >= 13 && s.length <= 19 && luhn(s), "invalid_card"),
    name: z.string().trim().min(2, "card_name_required").max(80),
    expiry: z.string().regex(/^(0[1-9]|1[0-2])\/\d{2}$/, "invalid_expiry"),
  }).parse(req.body);
  const [mm, yy] = expiry.split("/").map(Number);
  if (new Date(2000 + yy, mm, 1) <= new Date()) throw invalid("card_expired");
  const brand = number.startsWith("4") ? "Visa" : /^5[1-5]|^2[2-7]/.test(number) ? "Mastercard" : /^3[47]/.test(number) ? "Amex" : "Card";
  const id = uid("pm");
  const first = !one("SELECT 1 FROM payment_methods WHERE userId = ?", u.id);
  insert("payment_methods", { id, userId: u.id, kind: "card", brand, last4: number.slice(-4), expiry, holder: name, isDefault: first, createdAt: now() });
  return { id, label: `${brand} •••• ${number.slice(-4)}` };
}));

shop.delete("/me/payment-methods/:id", h((req) => {
  const u = requireAuth(req);
  const pm = one<any>("SELECT * FROM payment_methods WHERE id = ? AND userId = ?", req.params.id, u.id);
  if (!pm) throw notFound("payment_method_not_found");
  tx(() => {
    run("DELETE FROM payment_methods WHERE id = ?", pm.id);
    if (pm.isDefault) run("UPDATE payment_methods SET isDefault = 1 WHERE id = (SELECT id FROM payment_methods WHERE userId = ? ORDER BY createdAt LIMIT 1)", u.id);
  });
}));

shop.put("/me/payment-methods/:id/default", h((req) => {
  const u = requireAuth(req);
  if (!one("SELECT 1 FROM payment_methods WHERE id = ? AND userId = ?", req.params.id, u.id)) throw notFound("payment_method_not_found");
  run("UPDATE payment_methods SET isDefault = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE userId = ?", req.params.id, u.id);
}));

// ---------------- Favorites ----------------
shop.get("/me/favorites/ids", h((req) => (req.user ? all<{ productId: string }>("SELECT productId FROM favorites WHERE userId = ?", req.user.id).map((r) => r.productId) : [])));
shop.get("/me/favorites", h((req) => {
  const u = requireAuth(req);
  return cardsWhere("p.id IN (SELECT productId FROM favorites WHERE userId = ?) AND p.status != 'archived' ORDER BY (SELECT addedAt FROM favorites f WHERE f.productId = p.id AND f.userId = ?) DESC", u.id, u.id);
}));
shop.post("/me/favorites/:productId", h((req) => {
  const u = requireAuth(req);
  const pid = req.params.productId;
  if (!one("SELECT 1 FROM products WHERE id = ?", pid)) throw notFound("product_not_found");
  if (one("SELECT 1 FROM favorites WHERE userId = ? AND productId = ?", u.id, pid)) {
    run("DELETE FROM favorites WHERE userId = ? AND productId = ?", u.id, pid);
    return { favorite: false };
  }
  insert("favorites", { userId: u.id, productId: pid, addedAt: now() });
  return { favorite: true };
}));

// ---------------- Cart ----------------
shop.get("/me/cart/count", h((req) => (req.user ? one<{ n: number }>("SELECT COALESCE(SUM(qty), 0) n FROM cart_items WHERE userId = ?", req.user.id)!.n : 0)));

shop.get("/me/cart", h((req) => {
  const u = requireAuth(req);
  const items = all<any>("SELECT * FROM cart_items WHERE userId = ? ORDER BY addedAt DESC", u.id);
  return items.map((it) => {
    const p = dec.product(one("SELECT * FROM products WHERE id = ?", it.productId));
    const v = dec.variant(one("SELECT * FROM variants WHERE id = ?", it.variantId));
    const s = one<any>("SELECT id, name, status FROM sellers WHERE id = ?", p.sellerId)!;
    const avail = Math.max(0, v.stock - v.reserved);
    const choices = all<any>("SELECT * FROM variants WHERE productId = ? ORDER BY sort", p.id).map(dec.variant);
    return {
      id: it.id, productId: p.id, variantId: v.id, qty: it.qty, selected: !!it.selected, title: p.title, image: variantImage(p.images[0] ?? "", v.colorHex),
      sellerName: s.name, sellerId: s.id, price: p.price + v.priceDelta, originalPrice: p.originalPrice + v.priceDelta, available: avail,
      variantLabel: variantLabel(v.options), options: v.options,
      variantChoices: choices.map((x: any) => ({ id: x.id, label: variantLabel(x.options), available: Math.max(0, x.stock - x.reserved) })),
      unavailable: p.status !== "published" || !!p.blockedAt || s.status !== "active" || avail === 0,
    };
  });
}));

shop.post("/me/cart", h((req) => {
  const u = requireAuth(req);
  const { productId, variantId, qty } = z.object({ productId: z.string(), variantId: z.string(), qty: z.number().int().min(1).max(99).default(1) }).parse(req.body);
  const p = one<any>("SELECT p.status, p.blockedAt, s.status AS sellerStatus FROM products p JOIN sellers s ON s.id = p.sellerId WHERE p.id = ?", productId);
  if (!p || p.status !== "published" || p.blockedAt || p.sellerStatus !== "active") throw invalid("product_unavailable");
  if (!one("SELECT 1 FROM variants WHERE id = ? AND productId = ?", variantId, productId)) throw notFound("variant_not_found");
  const avail = available(variantId);
  const existing = one<any>("SELECT * FROM cart_items WHERE userId = ? AND variantId = ?", u.id, variantId);
  const next = (existing?.qty ?? 0) + qty;
  if (avail <= 0) throw invalid("variant_out_of_stock");
  if (next > avail) throw invalid("only_left", { n: avail });
  if (existing) {
    update("cart_items", existing.id, { qty: next, selected: true });
    return { id: existing.id };
  }
  const id = uid("ci");
  insert("cart_items", { id, userId: u.id, productId, variantId, qty, selected: true, addedAt: now() });
  return { id };
}));

shop.patch("/me/cart/:lineId", h((req) => {
  const u = requireAuth(req);
  const it = one<any>("SELECT * FROM cart_items WHERE id = ? AND userId = ?", req.params.lineId, u.id);
  if (!it) throw notFound("item_not_found");
  const input = z.object({ qty: z.number().int().optional(), variantId: z.string().optional() }).parse(req.body);
  if (input.qty != null) {
    if (input.qty < 1) throw invalid("qty_min");
    const avail = available(it.variantId);
    if (input.qty > avail) throw invalid("only_available", { n: avail });
    update("cart_items", it.id, { qty: input.qty });
  }
  if (input.variantId) {
    if (!one("SELECT 1 FROM variants WHERE id = ? AND productId = ?", input.variantId, it.productId)) throw notFound("variant_not_found");
    const avail = available(input.variantId);
    if (avail <= 0) throw invalid("variant_out_of_stock");
    const dup = one<any>("SELECT * FROM cart_items WHERE userId = ? AND variantId = ? AND id != ?", u.id, input.variantId, it.id);
    tx(() => {
      if (dup) {
        update("cart_items", dup.id, { qty: Math.min(avail, dup.qty + it.qty) });
        run("DELETE FROM cart_items WHERE id = ?", it.id);
      } else update("cart_items", it.id, { variantId: input.variantId, qty: Math.min(it.qty, avail) });
    });
  }
}));

shop.post("/me/cart/remove", h((req) => {
  const u = requireAuth(req);
  const { ids } = z.object({ ids: z.array(z.string()).max(200) }).parse(req.body);
  tx(() => ids.forEach((id) => run("DELETE FROM cart_items WHERE id = ? AND userId = ?", id, u.id)));
}));

shop.post("/me/cart/select", h((req) => {
  const u = requireAuth(req);
  const { ids, selected } = z.object({ ids: z.array(z.string()).max(200), selected: z.boolean() }).parse(req.body);
  tx(() => ids.forEach((id) => run("UPDATE cart_items SET selected = ? WHERE id = ? AND userId = ?", selected ? 1 : 0, id, u.id)));
}));

// ---------------- Orders ----------------
function genPickupCode() {
  for (let i = 0; i < 50; i++) {
    const code = randomDigits(6);
    if (code[0] !== "0" && !one("SELECT 1 FROM orders WHERE pickupCode = ? AND collectedAt IS NULL AND status != 'cancelled'", code)) return code;
  }
  throw new ApiError("server_error", 500);
}

shop.post("/orders/checkout", h((req) => {
  const u = requireAuth(req);
  const input = z.object({
    lineIds: z.array(z.string()).optional(),
    buyNow: z.object({ productId: z.string(), variantId: z.string(), qty: z.number().int().min(1).max(99) }).optional(),
    pickupPointId: z.string({ message: "choose_pickup_point" }).min(1, "choose_pickup_point"),
    paymentMethodId: z.string().optional(),
    newCard: z.object({ number: z.string(), name: z.string(), expiry: z.string(), cvc: z.string() }).optional(),
  }).parse(req.body);
  const pp = dec.point(one("SELECT * FROM pickup_points WHERE id = ? AND status = 'active'", input.pickupPointId));
  if (!pp) throw invalid("choose_pickup_point");

  // Payment is simulated: we only validate the method and record its masked label.
  let methodLabel = "";
  if (input.paymentMethodId) {
    const pm = one<any>("SELECT * FROM payment_methods WHERE id = ? AND userId = ?", input.paymentMethodId, u.id);
    if (!pm) throw invalid("choose_payment_method");
    methodLabel = `${pm.brand} •••• ${pm.last4}`;
  } else if (input.newCard) {
    const digits = input.newCard.number.replace(/\D/g, "");
    if (digits.length < 13 || digits.length > 19 || !luhn(digits)) throw invalid("invalid_card");
    if (!/^\d{3,4}$/.test(input.newCard.cvc)) throw invalid("invalid_cvc");
    methodLabel = `${digits.startsWith("4") ? "Visa" : digits.startsWith("5") ? "Mastercard" : "Card"} •••• ${digits.slice(-4)}`;
  } else throw invalid("choose_payment_method");

  return tx(() => {
    const lines = input.buyNow
      ? [{ id: null as string | null, ...input.buyNow }]
      : input.lineIds
        ? all<any>(`SELECT id, productId, variantId, qty FROM cart_items WHERE userId = ? AND id IN (${input.lineIds.map(() => "?").join(",") || "''"})`, u.id, ...input.lineIds)
        : all<any>("SELECT id, productId, variantId, qty FROM cart_items WHERE userId = ? AND selected = 1", u.id);
    if (!lines.length) throw invalid("nothing_to_order");

    for (const l of lines) {
      const p = one<any>("SELECT p.*, s.status AS sellerStatus FROM products p JOIN sellers s ON s.id = p.sellerId WHERE p.id = ?", l.productId);
      if (!p || p.status !== "published" || p.blockedAt || p.sellerStatus !== "active") throw invalid("product_gone", { title: p?.title ?? "" });
      if (!one("SELECT 1 FROM variants WHERE id = ? AND productId = ?", l.variantId, l.productId)) throw notFound("variant_not_found");
      const avail = available(l.variantId);
      if (l.qty > avail) throw new ApiError(avail === 0 ? "product_sold_out" : "product_only", 409, { title: p.title, n: avail });
    }

    const orderId = uid("o");
    const number = `PL-${nextCounter("order")}`;
    const ts = now();
    const bySeller = new Map<string, typeof lines>();
    for (const l of lines) {
      const sid = one<{ sellerId: string }>("SELECT sellerId FROM products WHERE id = ?", l.productId)!.sellerId;
      bySeller.set(sid, [...(bySeller.get(sid) ?? []), l]);
    }
    let maxHandling = 1;
    for (const sid of bySeller.keys()) maxHandling = Math.max(maxHandling, one<{ handlingDays: number }>("SELECT handlingDays FROM sellers WHERE id = ?", sid)!.handlingDays);
    insert("orders", {
      id: orderId, number, customerId: u.id, pickupPointId: pp.id, pickupCode: genPickupCode(), status: "placed",
      subtotal: 0, discount: 0, total: 0, itemsCount: 0, estimatedDelivery: addDays(new Date(), pp.deliveryDays + maxHandling).toISOString(), createdAt: ts, updatedAt: ts,
    });
    let subtotal = 0, total = 0, count = 0;
    for (const [sellerId, ls] of bySeller) {
      const fid = uid("f");
      insert("fulfillments", { id: fid, orderId, sellerId, status: "placed", trackingNumber: `PLK${randomDigits(8)}`, subtotal: 0, createdAt: ts, updatedAt: ts });
      let fSub = 0;
      for (const l of ls) {
        const p = dec.product(one("SELECT * FROM products WHERE id = ?", l.productId));
        const v = dec.variant(one("SELECT * FROM variants WHERE id = ?", l.variantId));
        const unit = p.price + v.priceDelta;
        const orig = Math.max(unit, p.originalPrice + v.priceDelta);
        fSub += unit * l.qty;
        subtotal += orig * l.qty;
        total += unit * l.qty;
        count += l.qty;
        insert("order_items", {
          id: uid("oi"), orderId, fulfillmentId: fid, sellerId, productId: p.id, variantId: v.id, title: p.title, variantLabel: variantLabel(v.options),
          image: variantImage(p.images[0] ?? "", v.colorHex), qty: l.qty, unitPrice: unit, unitOriginalPrice: orig, reviewed: 0,
        });
        run("UPDATE variants SET reserved = reserved + ? WHERE id = ?", l.qty, v.id);
        run("UPDATE products SET sold = sold + ? WHERE id = ?", l.qty, p.id);
      }
      update("fulfillments", fid, { subtotal: fSub });
      notify(sellerUserIds(sellerId), "order_new", { number, count: ls.reduce((a, l) => a + l.qty, 0), amount: fSub }, `/seller/orders/${orderId}`);
      ls.forEach((l) => checkLowStock(l.variantId));
    }
    update("orders", orderId, { subtotal, discount: subtotal - total, total, itemsCount: count });
    insert("payments", { id: uid("pay"), orderId, userId: u.id, methodLabel, amount: total, status: "paid", refundedAmount: 0, createdAt: ts });
    addEvent({ orderId, status: "placed", kind: "placed", params: { method: methodLabel } }, { user: u, role: "customer" });
    if (!input.buyNow) run(`DELETE FROM cart_items WHERE userId = ? AND id IN (${lines.map(() => "?").join(",")})`, u.id, ...lines.map((l) => l.id));
    const saved = new Set(u.savedPickupPointIds);
    saved.add(pp.id);
    update("users", u.id, { savedPickupPointIds: [...saved], defaultPickupPointId: u.defaultPickupPointId ?? pp.id });
    return { id: orderId, number };
  });
}));

shop.get("/orders/mine", h((req) => {
  const u = requireAuth(req);
  return all<{ id: string }>("SELECT id FROM orders WHERE customerId = ? ORDER BY createdAt DESC LIMIT 200", u.id).map((o) => buildOrderView(o.id));
}));

shop.get("/orders/:id", h((req) => {
  const u = requireAuth(req);
  const o = one<any>("SELECT id, customerId FROM orders WHERE id = ?", req.params.id);
  if (!o || o.customerId !== u.id) throw notFound("order_not_found");
  return buildOrderView(o.id);
}));

shop.post("/orders/:id/cancel", h((req) => {
  const u = requireAuth(req);
  const { reason } = z.object({ reason: z.enum(CANCEL_REASONS) }).parse(req.body);
  const o = one<any>("SELECT * FROM orders WHERE id = ? AND customerId = ?", req.params.id, u.id);
  if (!o) throw notFound("order_not_found");
  tx(() => {
    const fs = all<any>("SELECT * FROM fulfillments WHERE orderId = ? AND status != 'cancelled'", o.id);
    if (!fs.length) throw new ApiError("transition_invalid", 409, { action: "cancel", status: "cancelled" });
    if (fs.some((f) => !["placed", "confirmed", "packed"].includes(f.status))) throw invalid("already_shipped");
    fs.forEach((f) => applyFulfillmentAction(f.id, "cancel", { user: u, role: "customer" }, reason));
  });
}));

shop.post("/returns", h((req) => {
  const u = requireAuth(req);
  const input = z.object({ orderItemId: z.string(), qty: z.number().int().min(1), reason: z.enum(RETURN_REASONS, { message: "choose_reason" }), comment: z.string().max(1000).default("") }).parse(req.body);
  return tx(() => {
    const it = one<any>("SELECT * FROM order_items WHERE id = ?", input.orderItemId);
    const o = it && one<any>("SELECT * FROM orders WHERE id = ? AND customerId = ?", it.orderId, u.id);
    if (!it || !o) throw notFound("item_not_found");
    const f = one<any>("SELECT * FROM fulfillments WHERE id = ?", it.fulfillmentId)!;
    if (f.status !== "collected") throw invalid("return_not_collected");
    if (f.collectedAt && Date.now() - new Date(f.collectedAt).getTime() > RETURN_WINDOW_DAYS * 86400000) throw invalid("return_window_passed", { days: RETURN_WINDOW_DAYS });
    if (one("SELECT 1 FROM returns WHERE orderItemId = ? AND status != 'rejected'", it.id)) throw new ApiError("return_exists", 409);
    const pp = one<any>("SELECT name, acceptsReturns FROM pickup_points WHERE id = ?", o.pickupPointId)!;
    const qty = Math.min(input.qty, it.qty);
    const ts = now();
    const r = {
      id: uid("ret"), number: `RT-${nextCounter("return")}`, orderId: o.id, orderItemId: it.id, customerId: u.id, sellerId: it.sellerId, pickupPointId: o.pickupPointId,
      qty, amount: it.unitPrice * qty, reason: input.reason, comment: input.comment.trim(), status: "requested", createdAt: ts, updatedAt: ts,
    };
    insert("returns", r);
    addEvent({ orderId: o.id, status: "return_requested", kind: "return_requested", params: { number: r.number, reason: r.reason } }, { user: u, role: "customer" });
    recomputeOrder(o.id);
    notify([u.id], "return_received", { title: it.title, point: pp.name, number: r.number }, "/account/returns");
    notify(sellerUserIds(it.sellerId), "return_requested_seller", { number: r.number, order: o.number, reason: r.reason }, "/seller/returns");
    notify(pickupUserIds(o.pickupPointId), "return_to_inspect", { number: r.number, title: it.title, customer: u.name }, "/pickup/returns");
    return r;
  });
}));

shop.get("/returns/mine", h((req) => {
  const u = requireAuth(req);
  return all<any>("SELECT r.*, o.number AS orderNumber FROM returns r JOIN orders o ON o.id = r.orderId WHERE r.customerId = ? ORDER BY r.createdAt DESC", u.id)
    .map((r) => ({ ...r, item: dec.bool(one<any>("SELECT * FROM order_items WHERE id = ?", r.orderItemId), "reviewed") }));
}));

shop.post("/reviews", h((req) => {
  const u = requireAuth(req);
  const input = z.object({ orderItemId: z.string(), rating: z.number().int().min(1, "choose_rating").max(5, "choose_rating"), text: z.string().trim().min(10, "review_too_short").max(3000) }).parse(req.body);
  tx(() => {
    const it = one<any>("SELECT * FROM order_items WHERE id = ?", input.orderItemId);
    const o = it && one<any>("SELECT * FROM orders WHERE id = ? AND customerId = ?", it.orderId, u.id);
    if (!it || !o) throw notFound("item_not_found");
    const f = one<any>("SELECT status FROM fulfillments WHERE id = ?", it.fulfillmentId)!;
    if (f.status !== "collected") throw invalid("review_not_collected");
    if (it.reviewed) throw new ApiError("already_reviewed", 409);
    update("order_items", it.id, { reviewed: 1 });
    const [first, last] = u.name.split(/\s+/);
    insert("reviews", { id: uid("rv"), productId: it.productId, userId: u.id, authorName: `${first} ${last ? last[0] + "." : ""}`.trim(), orderItemId: it.id, rating: input.rating, text: input.text, variantLabel: it.variantLabel || null, createdAt: now() });
  });
}));

shop.get("/reviews/pending", h((req) => {
  const u = requireAuth(req);
  return all<any>(
    "SELECT i.* FROM order_items i JOIN orders o ON o.id = i.orderId JOIN fulfillments f ON f.id = i.fulfillmentId WHERE o.customerId = ? AND i.reviewed = 0 AND f.status = 'collected'",
    u.id,
  );
}));

import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireSeller } from "../auth.js";
import { assertOwnDocuments, documentsOf } from "../documents.js";
import { indexProduct } from "../search.js";
import { all, dec, insert, one, run, tx, update } from "../db.js";
import { adminUserIds, applyFulfillmentAction, buildOrderView, CANCEL_REASONS, cardsWhere, commissionRate, lowStockThreshold, notify, OPEN_STATUSES, type FulfillmentStatus } from "../domain.js";
import { conflict, forbidden, invalid, notFound } from "../errors.js";
import { h } from "../http.js";
import { addDays, dayKey, now, randomToken, round2, slugify, uid } from "../util.js";

export const seller = Router();

// ---------------- Shared validation ----------------
export const phoneSchema = z.string().trim().regex(/^\+?[\d\s\-()]{7,20}$/, "invalid_phone");
const text = (min: number, max: number, code: string) => z.string().trim().min(min, code).max(max, code);
const STORE_COLORS = ["#E8452C", "#2B59C3", "#1B998B", "#7B5EA7", "#F4A300", "#C2185B", "#3D405B", "#16A34A"];

const storeStep = z.object({
  name: text(2, 60, "store_name_invalid"),
  description: z.string().trim().max(600).default(""),
  categoryIds: z.array(z.string()).min(1, "choose_categories").max(10),
  city: text(2, 60, "city_required"),
  contactEmail: z.string().trim().toLowerCase().email("invalid_email"),
  contactPhone: phoneSchema,
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default(STORE_COLORS[0]),
});
export const businessStep = z.object({
  businessType: z.enum(["individual", "company"]),
  legalName: text(2, 120, "legal_name_required"),
  taxId: z.string().trim().regex(/^\d{5,15}$/, "invalid_tax_id"),
  legalAddress: text(5, 200, "address_required"),
  documentIds: z.array(z.string()).max(5).default([]),
});
const shippingStep = z.object({
  warehouseAddress: text(5, 200, "address_required"),
  handlingDays: z.number().int().min(1, "handling_days_range").max(5, "handling_days_range"),
});
export const payoutStep = z.object({
  holder: text(2, 120, "payout_holder_required"),
  bank: text(2, 80, "bank_required"),
  // Left empty when an account is already on file: the saved one is kept
  account: z.string().trim().regex(/^([\d\s-]{6,34})?$/, "invalid_account").default(""),
});
/** Last four digits of a newly entered account number, or the ones already on file when none was entered. */
export function accountLast4(account: string, existing: string | null | undefined) {
  if (account) return account.replace(/\D/g, "").slice(-4);
  if (existing) return existing;
  throw invalid("invalid_account");
}
export const termsSchema = z.object({ acceptTerms: z.literal(true, { message: "terms_required" }) });

const STORE_STEPS = ["store", "business", "shipping", "payouts"] as const;

function myStoreRow(userId: string) {
  return dec.seller(one(`SELECT s.*, m.role AS memberRole FROM seller_members m JOIN sellers s ON s.id = m.sellerId WHERE m.userId = ? LIMIT 1`, userId));
}

export const newInviteCode = () => randomToken(6).replace(/[^A-Za-z0-9]/g, "").slice(0, 8).toUpperCase().padEnd(8, "X");

/** Staff see the shop front details; legal, payout and team settings stay with the owner. */
function storeView(s: any) {
  if (!s) return null;
  const owner = s.memberRole === "owner";
  const own = <T>(v: T) => (owner ? v : undefined);
  return {
    id: s.id, status: s.status, onboardingStep: s.onboardingStep, name: s.name, slug: s.slug, description: s.description, categoryIds: s.categoryIds,
    color: s.color, contactEmail: s.contactEmail, contactPhone: s.contactPhone, city: s.city, businessType: own(s.businessType), legalName: own(s.legalName),
    taxId: own(s.taxId), legalAddress: own(s.legalAddress), warehouseAddress: s.warehouseAddress, handlingDays: s.handlingDays, payoutHolder: own(s.payoutHolder),
    payoutBank: own(s.payoutBank), payoutAccountLast4: own(s.payoutAccountLast4), documents: owner ? documentsOf(s.documentIds) : [],
    termsAcceptedAt: s.termsAcceptedAt, createdAt: s.createdAt, activatedAt: s.activatedAt, submittedAt: s.submittedAt, reviewNote: s.reviewNote,
    inviteCode: owner && s.status === "active" ? s.inviteCode : undefined, role: s.memberRole, commissionRate: commissionRate(s.id),
  };
}

function uniqueSlug(name: string, selfId?: string) {
  const base = slugify(name);
  let slug = base;
  for (let i = 2; one<{ id: string }>("SELECT id FROM sellers WHERE slug = ? AND id != ?", slug, selfId ?? ""); i++) slug = `${base}-${i}`;
  return slug;
}

// ---------------- Onboarding & settings ----------------
seller.get("/seller/store", h((req) => storeView(myStoreRow(requireAuth(req).id))));

/** Save one onboarding/settings section. Sections must be completed in order while onboarding. */
seller.put("/seller/store/:section", h((req) => {
  const u = requireAuth(req);
  const section = req.params.section as (typeof STORE_STEPS)[number];
  const stepIndex = STORE_STEPS.indexOf(section);
  if (stepIndex < 0) throw notFound();
  return tx(() => {
    let s = myStoreRow(u.id);
    if (s && s.memberRole !== "owner") throw forbidden("owner_only");
    if (!s && section !== "store") throw invalid("onboarding_order");
    if (s && s.status === "onboarding" && stepIndex > s.onboardingStep) throw invalid("onboarding_order");
    const nextStep = s ? Math.max(s.onboardingStep, s.status === "onboarding" ? stepIndex + 1 : s.onboardingStep) : 1;
    if (section === "store") {
      const d = storeStep.parse(req.body);
      const valid = new Set(all<{ id: string }>("SELECT id FROM categories").map((c) => c.id));
      if (d.categoryIds.some((c) => !valid.has(c))) throw invalid("choose_categories");
      const dup = one<{ id: string }>("SELECT id FROM sellers WHERE LOWER(name) = LOWER(?) AND id != ?", d.name, s?.id ?? "");
      if (dup) throw conflict("store_name_taken");
      if (!s) {
        const id = uid("s");
        const ts = now();
        insert("sellers", { id, ownerId: u.id, status: "onboarding", onboardingStep: 1, slug: uniqueSlug(d.name), createdAt: ts, ...d });
        insert("seller_members", { sellerId: id, userId: u.id, role: "owner", createdAt: ts });
      } else update("sellers", s.id, { ...d, slug: uniqueSlug(d.name, s.id), onboardingStep: nextStep });
    } else if (section === "business") {
      const d = businessStep.parse(req.body);
      update("sellers", s!.id, { ...d, documentIds: assertOwnDocuments(u.id, d.documentIds), onboardingStep: nextStep });
    }
    else if (section === "shipping") update("sellers", s!.id, { ...shippingStep.parse(req.body), onboardingStep: nextStep });
    else {
      const d = payoutStep.parse(req.body);
      // Only the last four digits are kept; real payouts would go through a payment provider.
      update("sellers", s!.id, { payoutHolder: d.holder, payoutBank: d.bank, payoutAccountLast4: accountLast4(d.account, s!.payoutAccountLast4), onboardingStep: nextStep });
    }
    return storeView(myStoreRow(u.id));
  });
}));

seller.post("/seller/store/submit", h((req) => {
  const u = requireAuth(req);
  termsSchema.parse(req.body);
  return tx(() => {
    const s = myStoreRow(u.id);
    if (!s) throw invalid("onboarding_order");
    if (s.memberRole !== "owner") throw forbidden("owner_only");
    if (s.status !== "onboarding") throw conflict("already_submitted");
    if (s.onboardingStep < STORE_STEPS.length) throw invalid("onboarding_incomplete");
    if (!s.documentIds.length) throw invalid("documents_required");
    // The application waits for a marketplace admin to check the documents
    const ts = now();
    update("sellers", s.id, { status: "pending_review", termsAcceptedAt: ts, submittedAt: ts, onboardingStep: STORE_STEPS.length + 1 });
    notify(adminUserIds(), "store_submitted", { name: s.name }, `/admin/stores/${s.id}`);
    return storeView(myStoreRow(u.id));
  });
}));

/** Abandon an unfinished application. */
seller.delete("/seller/store", h((req) => {
  const u = requireAuth(req);
  const s = myStoreRow(u.id);
  if (!s) throw notFound();
  if (!["onboarding", "pending_review"].includes(s.status) || s.memberRole !== "owner" || s.activatedAt) throw conflict("cannot_delete_active");
  tx(() => {
    run("DELETE FROM seller_members WHERE sellerId = ?", s.id);
    run("DELETE FROM sellers WHERE id = ?", s.id);
  });
}));

// ---------------- Products ----------------
seller.get("/seller/products", h((req) => {
  const { s } = requireSeller(req);
  const rows = all<any>(
    `SELECT p.*, COALESCE(SUM(v.stock), 0) AS stock, COALESCE(SUM(v.reserved), 0) AS reserved, COUNT(v.id) AS variantsCount,
       MAX(CASE WHEN v.stock - v.reserved <= v.lowStockThreshold THEN 1 ELSE 0 END) AS lowStock
     FROM products p LEFT JOIN variants v ON v.productId = p.id WHERE p.sellerId = ? GROUP BY p.id ORDER BY p.updatedAt DESC`,
    s.id,
  );
  const ratings = new Map(cardsWhere("p.sellerId = ?", s.id).map((c) => [c.id, c.rating]));
  return rows.map((r) => {
    const p = dec.product(r);
    return {
      id: p.id, title: p.title, brand: p.brand, image: p.images[0] ?? "", categoryId: p.categoryId, price: p.price, originalPrice: p.originalPrice,
      status: p.status, stock: r.stock, reserved: r.reserved, available: r.stock - r.reserved, lowStock: !!r.lowStock, variantsCount: r.variantsCount,
      sold: p.sold, rating: ratings.get(p.id) ?? 0, updatedAt: p.updatedAt, blockedAt: p.blockedAt ?? undefined, blockReason: p.blockReason ?? undefined,
    };
  });
}));

seller.get("/seller/products/:id", h((req) => {
  const { s } = requireSeller(req);
  const p = dec.product(one("SELECT * FROM products WHERE id = ? AND sellerId = ?", req.params.id, s.id));
  if (!p) throw notFound("product_not_found");
  const vs = all<any>("SELECT * FROM variants WHERE productId = ? ORDER BY sort", p.id).map(dec.variant);
  return {
    product: p,
    variants: vs.map((v: any) => ({ id: v.id, options: v.options, priceDelta: v.priceDelta, stock: v.stock, colorHex: v.colorHex })),
    reserved: Object.fromEntries(vs.map((v: any) => [v.id, v.reserved])),
  };
}));

const imageRef = z.string().max(300).refine((s) => s.startsWith("/uploads/") || /^art:[a-z]+:#[0-9A-Fa-f]{6}:#[0-9A-Fa-f]{6}:\d$/.test(s), "invalid_image");
const productInput = z.object({
  id: z.string().optional(),
  title: text(3, 140, "title_too_short"),
  brand: z.string().trim().max(60).default(""),
  categoryId: z.string({ message: "choose_category" }).min(1, "choose_category"),
  description: z.string().trim().max(5000).default(""),
  specs: z.array(z.object({ label: z.string().trim().max(60), value: z.string().trim().max(200) })).max(30).default([]),
  images: z.array(imageRef).max(8).default([]),
  price: z.number().positive("price_positive").max(1_000_000),
  originalPrice: z.number().min(0).max(1_000_000).default(0),
  status: z.enum(["published", "draft", "archived"]),
  tags: z.array(z.string().trim().max(30)).max(10).default([]),
  variantAxes: z.array(z.string().trim().min(1).max(30)).max(3).default([]),
  variants: z.array(z.object({
    id: z.string().optional(),
    options: z.record(z.string(), z.string().trim().max(40)),
    priceDelta: z.number().min(-1_000_000).max(1_000_000).default(0),
    stock: z.number().int("stock_negative").min(0, "stock_negative").max(1_000_000),
    colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  })).min(1, "add_variant").max(100),
});

seller.post("/seller/products", h((req) => {
  const { s } = requireSeller(req);
  const input = productInput.parse(req.body);
  if (!one("SELECT 1 FROM categories WHERE id = ?", input.categoryId)) throw invalid("choose_category");
  if (input.originalPrice && input.originalPrice < input.price) throw invalid("original_below_price");
  if (input.variants.some((v) => input.price + v.priceDelta <= 0)) throw invalid("price_positive");
  // Tags that only the marketplace sets are dropped
  const tags = input.tags.filter((t) => t !== "featured");
  return tx(() => {
    const ts = now();
    let pid = input.id;
    const fields = {
      title: input.title, brand: input.brand || s.name, categoryId: input.categoryId, description: input.description,
      specs: input.specs.filter((x) => x.label && x.value), images: input.images.length ? input.images : ["art:blocks:#9CA3AF:#E5E7EB:0"],
      price: input.price, originalPrice: input.originalPrice || input.price, status: input.status, tags, variantAxes: input.variantAxes, updatedAt: ts,
    };
    if (pid) {
      if (!one("SELECT 1 FROM products WHERE id = ? AND sellerId = ?", pid, s.id)) throw notFound("product_not_found");
      update("products", pid, fields);
    } else {
      pid = uid("p");
      insert("products", { id: pid, sellerId: s.id, sold: 0, createdAt: ts, ...fields });
    }
    const existing = all<any>("SELECT * FROM variants WHERE productId = ?", pid).map(dec.variant);
    const keep = new Set(input.variants.map((v) => v.id).filter(Boolean));
    for (const v of existing) {
      if (keep.has(v.id)) continue;
      if (v.reserved > 0) throw conflict("variant_in_open_orders", { variant: Object.values(v.options).join(" · ") });
      // Cart lines pointing at a removed variant go too (FK cascade)
      run("DELETE FROM variants WHERE id = ?", v.id);
    }
    const prefix = (slugify(s.name).replace(/-/g, "").slice(0, 3) || "plk").toUpperCase();
    input.variants.forEach((vi, idx) => {
      const cur = vi.id ? existing.find((x: any) => x.id === vi.id) : undefined;
      if (vi.id && !cur) throw notFound("variant_not_found");
      if (cur) {
        if (vi.stock < cur.reserved) throw conflict("stock_below_reserved", { variant: Object.values(vi.options).join(" · "), reserved: cur.reserved });
        update("variants", cur.id, { options: vi.options, priceDelta: vi.priceDelta, colorHex: vi.colorHex ?? null, stock: vi.stock, sort: idx });
      } else {
        insert("variants", {
          id: uid("v"), productId: pid, sku: `${prefix}-${pid!.slice(-4).toUpperCase()}-${idx + 1}`, options: vi.options, priceDelta: vi.priceDelta,
          colorHex: vi.colorHex, stock: vi.stock, reserved: 0, lowStockThreshold: lowStockThreshold(), sort: idx,
        });
      }
    });
    indexProduct(pid!);
    return pid;
  });
}));

seller.post("/seller/products/status", h((req) => {
  const { s } = requireSeller(req);
  const { ids, status } = z.object({ ids: z.array(z.string()).max(500), status: z.enum(["published", "draft", "archived"]) }).parse(req.body);
  tx(() => ids.forEach((id) => run("UPDATE products SET status = ?, updatedAt = ? WHERE id = ? AND sellerId = ?", status, now(), id, s.id)));
}));

seller.put("/seller/variants/:id/stock", h((req) => {
  const { s } = requireSeller(req);
  const { stock } = z.object({ stock: z.number().int().min(0, "stock_negative").max(1_000_000) }).parse(req.body);
  const v = one<any>("SELECT v.*, p.sellerId FROM variants v JOIN products p ON p.id = v.productId WHERE v.id = ?", req.params.id);
  if (!v || v.sellerId !== s.id) throw notFound("variant_not_found");
  if (stock < v.reserved) throw conflict("stock_below_reserved", { variant: "", reserved: v.reserved });
  update("variants", v.id, { stock });
  update("products", v.productId, { updatedAt: now() });
}));

// ---------------- Orders & returns ----------------
seller.get("/seller/orders", h((req) => {
  const { s } = requireSeller(req);
  const fs = all<any>(
    `SELECT f.*, o.number, o.status AS orderStatus, o.createdAt AS orderCreatedAt, u.name AS customerName, pp.name AS pickupPointName,
       EXISTS (SELECT 1 FROM returns r WHERE r.orderId = o.id AND r.sellerId = f.sellerId) AS hasReturn
     FROM fulfillments f JOIN orders o ON o.id = f.orderId JOIN users u ON u.id = o.customerId JOIN pickup_points pp ON pp.id = o.pickupPointId
     WHERE f.sellerId = ? ORDER BY o.createdAt DESC`,
    s.id,
  );
  return fs.map((f) => {
    const items = all<any>("SELECT title, image, qty, variantLabel FROM order_items WHERE fulfillmentId = ?", f.id);
    return {
      fulfillmentId: f.id, orderId: f.orderId, number: f.number, status: f.status, orderStatus: f.orderStatus, createdAt: f.orderCreatedAt, updatedAt: f.updatedAt,
      customerName: f.customerName, pickupPointName: f.pickupPointName, total: f.subtotal, itemsCount: items.reduce((a, i) => a + i.qty, 0), items, hasReturn: !!f.hasReturn,
    };
  });
}));

seller.get("/seller/orders/:id", h((req) => {
  const { s } = requireSeller(req);
  if (!one("SELECT 1 FROM fulfillments WHERE orderId = ? AND sellerId = ?", req.params.id, s.id)) throw notFound("order_not_found");
  return buildOrderView(req.params.id, { sellerId: s.id });
}));

seller.post("/seller/fulfillments/:id/:action", h((req) => {
  const { u, s } = requireSeller(req);
  const action = z.enum(["confirm", "pack", "ship", "cancel"]).parse(req.params.action);
  const { reason } = z.object({ reason: z.enum(CANCEL_REASONS, { message: "choose_reason" }).optional() }).parse(req.body ?? {});
  if (action === "cancel" && !reason) throw invalid("choose_reason");
  return tx(() => {
    const f = one<any>("SELECT * FROM fulfillments WHERE id = ?", req.params.id);
    if (!f || f.sellerId !== s.id) throw notFound("fulfillment_not_found");
    applyFulfillmentAction(f.id, action, { user: u, role: "seller", orgName: s.name }, reason);
    const after = one<any>("SELECT f.status, o.status AS orderStatus FROM fulfillments f JOIN orders o ON o.id = f.orderId WHERE f.id = ?", f.id)!;
    return { status: after.status, orderStatus: after.orderStatus };
  });
}));

seller.get("/seller/returns", h((req) => {
  const { s } = requireSeller(req);
  return all<any>(
    `SELECT r.*, o.number AS orderNumber, u.name AS customerName, pp.name AS pickupPointName FROM returns r
     JOIN orders o ON o.id = r.orderId JOIN users u ON u.id = r.customerId JOIN pickup_points pp ON pp.id = r.pickupPointId
     WHERE r.sellerId = ? ORDER BY r.createdAt DESC`,
    s.id,
  ).map((r) => ({ ...r, item: dec.bool(one<any>("SELECT * FROM order_items WHERE id = ?", r.orderItemId), "reviewed") }));
}));

// ---------------- Dashboard ----------------
const RANGE_DAYS = { "7d": 7, "30d": 30, "90d": 90, all: 3650 } as const;

seller.get("/seller/dashboard", h((req) => {
  const { s } = requireSeller(req);
  const range = z.enum(["7d", "30d", "90d", "all"]).catch("30d").parse(req.query.range);
  const days = RANGE_DAYS[range];
  const from = addDays(new Date(), -days + 1);
  from.setHours(0, 0, 0, 0);
  const prevFrom = addDays(from, -days);
  const fsAll = all<any>("SELECT f.*, o.number, u.name AS customerName FROM fulfillments f JOIN orders o ON o.id = f.orderId JOIN users u ON u.id = o.customerId WHERE f.sellerId = ? ORDER BY f.createdAt DESC", s.id);
  const inRange = (iso: string, a: Date, b?: Date) => new Date(iso) >= a && (!b || new Date(iso) < b);
  const fs = fsAll.filter((f) => inRange(f.createdAt, from));
  const prev = fsAll.filter((f) => inRange(f.createdAt, prevFrom, from));
  const valid = fs.filter((f) => f.status !== "cancelled");
  const prevValid = prev.filter((f) => f.status !== "cancelled");
  const refunds = one<{ n: number }>("SELECT COALESCE(SUM(amount), 0) n FROM transactions WHERE sellerId = ? AND type IN ('refund', 'dispute_refund') AND createdAt >= ?", s.id, from.toISOString())!.n;
  const revenue = round2(valid.reduce((a, f) => a + f.subtotal, 0) + refunds);
  const prevRevenue = round2(prevValid.reduce((a, f) => a + f.subtotal, 0));
  const unitsByF = new Map(all<{ fulfillmentId: string; n: number }>("SELECT fulfillmentId, SUM(qty) n FROM order_items WHERE sellerId = ? GROUP BY fulfillmentId", s.id).map((r) => [r.fulfillmentId, r.n]));

  const oldest = fsAll.length ? Math.min(...fsAll.map((f) => new Date(f.createdAt).getTime())) : Date.now();
  const spanDays = range === "all" ? Math.max(7, Math.ceil((Date.now() - oldest) / 86400000) + 1) : days;
  const start = addDays(new Date(), -spanDays + 1);
  const series: { date: string; revenue: number; orders: number; units: number }[] = [];
  const idx = new Map<string, number>();
  for (let i = 0; i < spanDays; i++) {
    const k = dayKey(addDays(start, i));
    idx.set(k, series.length);
    series.push({ date: k, revenue: 0, orders: 0, units: 0 });
  }
  for (const f of fsAll) {
    if (f.status === "cancelled") continue;
    const k = idx.get(dayKey(new Date(f.createdAt)));
    if (k == null) continue;
    series[k].revenue = round2(series[k].revenue + f.subtotal);
    series[k].orders += 1;
    series[k].units += unitsByF.get(f.id) ?? 0;
  }
  let chart = series;
  if (spanDays > 45) {
    chart = [];
    for (let i = 0; i < series.length; i += 7) {
      const slice = series.slice(i, i + 7);
      chart.push({ date: slice[0].date, revenue: round2(slice.reduce((a, x) => a + x.revenue, 0)), orders: slice.reduce((a, x) => a + x.orders, 0), units: slice.reduce((a, x) => a + x.units, 0) });
    }
  }
  const validIds = valid.map((f) => f.id);
  const bestSellers = validIds.length
    ? all<any>(
        `SELECT i.productId AS id, p.title, p.images, SUM(i.qty) AS units, SUM(i.qty * i.unitPrice) AS revenue FROM order_items i JOIN products p ON p.id = i.productId
         WHERE i.fulfillmentId IN (${validIds.map(() => "?").join(",")}) GROUP BY i.productId ORDER BY revenue DESC LIMIT 5`,
        ...validIds,
      ).map((r) => ({ id: r.id, title: r.title, image: JSON.parse(r.images)[0] ?? "", units: r.units, revenue: round2(r.revenue) }))
    : [];
  const lowStock = all<any>(
    `SELECT p.id AS productId, v.id AS variantId, p.title, p.images, v.options, v.stock, v.stock - v.reserved AS available FROM variants v JOIN products p ON p.id = v.productId
     WHERE p.sellerId = ? AND p.status != 'archived' AND v.stock - v.reserved <= v.lowStockThreshold ORDER BY available LIMIT 8`,
    s.id,
  ).map((r) => ({ productId: r.productId, variantId: r.variantId, title: r.title, image: JSON.parse(r.images)[0] ?? "", variant: Object.values(JSON.parse(r.options)).join(" · "), available: r.available, stock: r.stock }));
  const statusCounts: Record<FulfillmentStatus, number> = { placed: 0, confirmed: 0, packed: 0, shipped: 0, ready: 0, collected: 0, cancelled: 0 };
  fsAll.forEach((f) => statusCounts[f.status as FulfillmentStatus]++);
  const recent = fsAll.slice(0, 6).map((f) => ({ orderId: f.orderId, number: f.number, status: f.status, total: f.subtotal, createdAt: f.createdAt, customerName: f.customerName }));
  const products = one<{ n: number }>("SELECT COUNT(*) n FROM products WHERE sellerId = ?", s.id)!.n;
  return {
    revenue, prevRevenue, orders: valid.length, prevOrders: prevValid.length,
    completed: valid.filter((f) => f.status === "collected").length, pending: valid.filter((f) => OPEN_STATUSES.includes(f.status)).length, cancelled: fs.length - valid.length,
    aov: valid.length ? round2(revenue / valid.length) : 0, prevAov: prevValid.length ? round2(prevRevenue / prevValid.length) : 0,
    chart, bestSellers, lowStock, statusCounts, recent, needsAction: statusCounts.placed + statusCounts.confirmed + statusCounts.packed, products,
  };
}));

// ---------------- Finance ----------------
seller.get("/seller/finance", h((req) => {
  const { s } = requireSeller(req, { ownerOnly: true });
  const txs = all<any>("SELECT * FROM transactions WHERE sellerId = ? ORDER BY createdAt DESC", s.id);
  const sum = (f: (t: any) => boolean) => round2(txs.filter(f).reduce((a, t) => a + t.amount, 0));
  const gross = sum((t) => t.type === "sale");
  const commission = -sum((t) => t.type === "commission" || t.type === "commission_refund");
  const refunds = -sum((t) => t.type === "refund" || t.type === "dispute_refund");
  const months = new Map<string, { month: string; gross: number; commission: number; net: number }>();
  for (const t of [...txs].reverse()) {
    const k = t.createdAt.slice(0, 7);
    const m = months.get(k) ?? { month: k, gross: 0, commission: 0, net: 0 };
    if (t.type === "sale") m.gross = round2(m.gross + t.amount);
    if (t.type === "commission" || t.type === "commission_refund") m.commission = round2(m.commission - t.amount);
    if (t.type !== "payout") m.net = round2(m.net + t.amount);
    months.set(k, m);
  }
  return {
    gross, commission, refunds, net: round2(gross - commission - refunds), pending: sum((t) => t.status === "pending" && t.type !== "payout"),
    paidOut: -sum((t) => t.type === "payout"), commissionRate: commissionRate(s.id), payoutAccountLast4: s.payoutAccountLast4, payoutBank: s.payoutBank,
    transactions: txs, monthly: [...months.values()].slice(-6),
  };
}));

seller.post("/seller/payouts", h((req) => {
  const { u, s } = requireSeller(req, { ownerOnly: true });
  return tx(() => {
    const pending = all<any>("SELECT * FROM transactions WHERE sellerId = ? AND status = 'pending' AND type != 'payout'", s.id);
    const amount = round2(pending.reduce((a, t) => a + t.amount, 0));
    if (amount <= 0) throw invalid("no_balance");
    run("UPDATE transactions SET status = 'completed' WHERE sellerId = ? AND status = 'pending' AND type != 'payout'", s.id);
    insert("transactions", { id: uid("tx"), sellerId: s.id, type: "payout", amount: -amount, status: "completed", createdAt: now() });
    notify([u.id], "payout_sent", { amount, last4: s.payoutAccountLast4 }, "/seller/finance");
    return amount;
  });
}));


// ---------------- Team ----------------
/** A shopper joins a store's team with the invite code the owner shares. */
seller.post("/seller/join", h((req) => {
  const u = requireAuth(req);
  const { code } = z.object({ code: z.string().trim().toUpperCase().min(4, "invalid_invite") }).parse(req.body);
  return tx(() => {
    if (myStoreRow(u.id)) throw conflict("already_member");
    const s = one<any>("SELECT * FROM sellers WHERE inviteCode = ? AND status = 'active'", code);
    if (!s) throw notFound("invalid_invite");
    insert("seller_members", { sellerId: s.id, userId: u.id, role: "staff", createdAt: now() });
    notify([s.ownerId], "staff_joined", { name: u.name, store: s.name }, "/seller/team");
    return storeView(myStoreRow(u.id));
  });
}));

seller.get("/seller/members", h((req) => {
  const { s } = requireSeller(req);
  return all("SELECT u.id, u.name, u.email, u.avatarColor, m.role, m.createdAt FROM seller_members m JOIN users u ON u.id = m.userId WHERE m.sellerId = ? ORDER BY m.createdAt", s.id);
}));

seller.delete("/seller/members/:userId", h((req) => {
  const { u, s } = requireSeller(req, { ownerOnly: true });
  if (req.params.userId === u.id) throw conflict("owner_cannot_leave");
  const removed = run("DELETE FROM seller_members WHERE sellerId = ? AND userId = ? AND role = 'staff'", s.id, req.params.userId).changes;
  if (removed) notify([req.params.userId], "staff_removed", { store: s.name });
}));

seller.post("/seller/leave", h((req) => {
  const { u, s } = requireSeller(req, { allowOnboarding: true });
  if (s.memberRole === "owner") throw conflict("owner_cannot_leave");
  run("DELETE FROM seller_members WHERE sellerId = ? AND userId = ?", s.id, u.id);
}));

/** A new code stops the old one from working (for example after it was shared by mistake). */
seller.post("/seller/invite-code", h((req) => {
  const { s } = requireSeller(req, { ownerOnly: true });
  const code = newInviteCode();
  update("sellers", s.id, { inviteCode: code });
  return { inviteCode: code };
}));

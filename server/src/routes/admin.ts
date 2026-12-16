import { Router } from "express";
import { z } from "zod";
import { requireAdmin } from "../auth.js";
import { all, dec, insert, one, run, tx, update } from "../db.js";
import { documentsOf } from "../documents.js";
import { commissionRate, notify, pickupUserIds, sellerUserIds, VISIBLE } from "../domain.js";
import { conflict, invalid, notFound } from "../errors.js";
import { h } from "../http.js";
import { round2, now, uid } from "../util.js";
import { postMessage } from "./messages.js";
import { newInviteCode } from "./seller.js";

/** Marketplace administration. Every route requires an admin account (ADMIN_EMAILS or `npm run make-admin`). */
export const admin = Router();

const note = z.string({ message: "note_required" }).trim().min(3, "note_required").max(1000, "note_required");
const like = (q: unknown) => `%${String(q ?? "").trim().toLowerCase()}%`;

// ---------------- Overview ----------------
admin.get("/admin/overview", h((req) => {
  requireAdmin(req);
  const n = (sql: string, ...p: unknown[]) => one<{ n: number }>(sql, ...p)!.n;
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  return {
    pendingStores: n("SELECT COUNT(*) n FROM sellers WHERE status = 'pending_review'"),
    pendingPoints: n("SELECT COUNT(*) n FROM pickup_points WHERE status = 'pending_review'"),
    openDisputes: n("SELECT COUNT(*) n FROM conversations WHERE kind = 'dispute' AND status = 'open'"),
    openReports: n("SELECT COUNT(*) n FROM reports WHERE status = 'open'"),
    openSupport: n("SELECT COUNT(*) n FROM conversations WHERE kind = 'support' AND status = 'open'"),
    users: n("SELECT COUNT(*) n FROM users"),
    activeStores: n("SELECT COUNT(*) n FROM sellers WHERE status = 'active'"),
    activePoints: n("SELECT COUNT(*) n FROM pickup_points WHERE status IN ('active', 'paused')"),
    liveProducts: n(`SELECT COUNT(*) n FROM products p JOIN sellers s ON s.id = p.sellerId WHERE ${VISIBLE}`),
    blockedProducts: n("SELECT COUNT(*) n FROM products WHERE blockedAt IS NOT NULL"),
    orders30d: n("SELECT COUNT(*) n FROM orders WHERE createdAt >= ?", since),
    gmv30d: round2(one<{ n: number }>("SELECT COALESCE(SUM(total), 0) n FROM orders WHERE createdAt >= ? AND status != 'cancelled'", since)!.n),
    commission30d: round2(-one<{ n: number }>("SELECT COALESCE(SUM(amount), 0) n FROM transactions WHERE type IN ('commission', 'commission_refund') AND createdAt >= ?", since)!.n),
    commissionRate: commissionRate(),
  };
}));

// ---------------- Stores ----------------
const storeStatus = z.enum(["onboarding", "pending_review", "active", "suspended"]).optional().catch(undefined);

admin.get("/admin/stores", h((req) => {
  requireAdmin(req);
  const status = storeStatus.parse(req.query.status);
  return all<any>(
    `SELECT s.id, s.name, s.status, s.city, s.color, s.legalName, s.businessType, s.createdAt, s.submittedAt, s.activatedAt, s.commissionRate, s.onboardingStep,
       u.name AS ownerName, u.email AS ownerEmail,
       (SELECT COUNT(*) FROM products p WHERE p.sellerId = s.id) AS products,
       (SELECT COUNT(*) FROM fulfillments f WHERE f.sellerId = s.id) AS orders
     FROM sellers s JOIN users u ON u.id = s.ownerId
     WHERE (? IS NULL OR s.status = ?) AND (LOWER(s.name) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(s.legalName) LIKE ?)
     ORDER BY CASE s.status WHEN 'pending_review' THEN 0 ELSE 1 END, COALESCE(s.submittedAt, s.createdAt) DESC LIMIT 300`,
    status ?? null, status ?? null, like(req.query.q), like(req.query.q), like(req.query.q),
  );
}));

admin.get("/admin/stores/:id", h((req) => {
  requireAdmin(req);
  const s = dec.seller(one("SELECT * FROM sellers WHERE id = ?", req.params.id));
  if (!s) throw notFound("store_not_found");
  const owner = one<any>("SELECT id, name, email, phone, createdAt, blockedAt FROM users WHERE id = ?", s.ownerId);
  const members = all("SELECT u.id, u.name, u.email, m.role, m.createdAt FROM seller_members m JOIN users u ON u.id = m.userId WHERE m.sellerId = ? ORDER BY m.createdAt", s.id);
  const stats = one<any>(
    `SELECT (SELECT COUNT(*) FROM products WHERE sellerId = ?) AS products, (SELECT COUNT(*) FROM fulfillments WHERE sellerId = ?) AS orders,
       (SELECT COALESCE(SUM(subtotal), 0) FROM fulfillments WHERE sellerId = ? AND status = 'collected') AS revenue,
       (SELECT COUNT(*) FROM conversations WHERE sellerId = ? AND kind = 'dispute') AS disputes`,
    s.id, s.id, s.id, s.id,
  );
  return {
    ...s, documents: documentsOf(s.documentIds), owner, members, stats,
    commissionOverride: s.commissionRate ?? null, commissionRate: commissionRate(s.id), defaultCommissionRate: commissionRate(),
  };
}));

function setStoreStatus(id: string, action: "approve" | "reject" | "suspend" | "reactivate", reason?: string) {
  return tx(() => {
    const s = one<any>("SELECT * FROM sellers WHERE id = ?", id);
    if (!s) throw notFound("store_not_found");
    const ts = now();
    const team = sellerUserIds(s.id);
    if (action === "approve" || action === "reject") {
      if (s.status !== "pending_review") throw conflict("not_pending_review");
      if (action === "approve") {
        update("sellers", s.id, { status: "active", activatedAt: s.activatedAt ?? ts, reviewedAt: ts, reviewNote: null, inviteCode: s.inviteCode ?? newInviteCode() });
        notify(team, "store_activated", { name: s.name }, "/seller/products/new");
      } else {
        // Back to the application form with the admin's note; the owner fixes it and submits again
        update("sellers", s.id, { status: "onboarding", reviewedAt: ts, reviewNote: reason, onboardingStep: 4 });
        notify(team, "store_rejected", { name: s.name, note: reason }, "/seller/onboarding");
      }
    } else if (action === "suspend") {
      if (s.status !== "active") throw conflict("not_active");
      update("sellers", s.id, { status: "suspended", reviewedAt: ts, reviewNote: reason });
      notify(team, "store_suspended", { name: s.name, note: reason }, "/seller");
    } else {
      if (s.status !== "suspended") throw conflict("not_suspended");
      update("sellers", s.id, { status: "active", reviewedAt: ts, reviewNote: null, inviteCode: s.inviteCode ?? newInviteCode() });
      notify(team, "store_reactivated", { name: s.name }, "/seller");
    }
    return { status: one<{ status: string }>("SELECT status FROM sellers WHERE id = ?", s.id)!.status };
  });
}

admin.post("/admin/stores/:id/:action", h((req) => {
  requireAdmin(req);
  const action = z.enum(["approve", "reject", "suspend", "reactivate"]).parse(req.params.action);
  const reason = action === "reject" || action === "suspend" ? z.object({ note }).parse(req.body).note : undefined;
  return setStoreStatus(req.params.id, action, reason);
}));

/** A store's own commission (null = the marketplace default). */
admin.put("/admin/stores/:id/commission", h((req) => {
  requireAdmin(req);
  const { rate } = z.object({ rate: z.number().min(0, "commission_range").max(0.5, "commission_range").nullable() }).parse(req.body);
  const s = one<any>("SELECT id, name, ownerId FROM sellers WHERE id = ?", req.params.id);
  if (!s) throw notFound("store_not_found");
  update("sellers", s.id, { commissionRate: rate });
  notify([s.ownerId], "commission_changed", { rate: commissionRate(s.id) }, "/seller/finance");
  return { commissionRate: commissionRate(s.id) };
}));

// ---------------- Pickup points ----------------
const pointStatus = z.enum(["onboarding", "pending_review", "active", "paused", "suspended"]).optional().catch(undefined);

admin.get("/admin/points", h((req) => {
  requireAdmin(req);
  const status = pointStatus.parse(req.query.status);
  return all<any>(
    `SELECT p.id, p.name, p.status, p.city, p.address, p.legalName, p.createdAt, p.submittedAt, p.activatedAt, p.capacity, p.onboardingStep,
       u.name AS ownerName, u.email AS ownerEmail,
       (SELECT COUNT(*) FROM orders o WHERE o.pickupPointId = p.id) AS orders
     FROM pickup_points p JOIN users u ON u.id = p.ownerId
     WHERE (? IS NULL OR p.status = ?) AND (LOWER(p.name) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(p.city) LIKE ? OR LOWER(p.address) LIKE ?)
     ORDER BY CASE p.status WHEN 'pending_review' THEN 0 ELSE 1 END, COALESCE(p.submittedAt, p.createdAt) DESC LIMIT 300`,
    status ?? null, status ?? null, like(req.query.q), like(req.query.q), like(req.query.q), like(req.query.q),
  );
}));

admin.get("/admin/points/:id", h((req) => {
  requireAdmin(req);
  const p = dec.point(one("SELECT * FROM pickup_points WHERE id = ?", req.params.id));
  if (!p) throw notFound("point_not_found");
  const owner = one<any>("SELECT id, name, email, phone, createdAt, blockedAt FROM users WHERE id = ?", p.ownerId);
  const members = all("SELECT u.id, u.name, u.email, m.role, m.createdAt FROM pickup_members m JOIN users u ON u.id = m.userId WHERE m.pickupPointId = ? ORDER BY m.createdAt", p.id);
  const stats = one<any>(
    "SELECT COUNT(*) AS orders, SUM(CASE WHEN status = 'ready' THEN 1 ELSE 0 END) AS waiting FROM orders WHERE pickupPointId = ?",
    p.id,
  );
  const { inviteCode: _code, ...rest } = p;
  return { ...rest, documents: documentsOf(p.documentIds), owner, members, stats };
}));

admin.post("/admin/points/:id/:action", h((req) => {
  requireAdmin(req);
  const action = z.enum(["approve", "reject", "suspend", "reactivate"]).parse(req.params.action);
  const reason = action === "reject" || action === "suspend" ? z.object({ note }).parse(req.body).note : undefined;
  return tx(() => {
    const p = one<any>("SELECT * FROM pickup_points WHERE id = ?", req.params.id);
    if (!p) throw notFound("point_not_found");
    const ts = now();
    const team = pickupUserIds(p.id);
    if (action === "approve" || action === "reject") {
      if (p.status !== "pending_review") throw conflict("not_pending_review");
      if (action === "approve") {
        update("pickup_points", p.id, { status: "active", activatedAt: p.activatedAt ?? ts, reviewedAt: ts, reviewNote: null });
        notify(team, "point_activated", { name: p.name }, "/pickup");
      } else {
        update("pickup_points", p.id, { status: "onboarding", reviewedAt: ts, reviewNote: reason, onboardingStep: 3 });
        notify(team, "point_rejected", { name: p.name, note: reason }, "/pickup/onboarding");
      }
    } else if (action === "suspend") {
      if (!["active", "paused"].includes(p.status)) throw conflict("not_active");
      update("pickup_points", p.id, { status: "suspended", reviewedAt: ts, reviewNote: reason });
      notify(team, "point_suspended", { name: p.name, note: reason }, "/pickup");
    } else {
      if (p.status !== "suspended") throw conflict("not_suspended");
      update("pickup_points", p.id, { status: "active", reviewedAt: ts, reviewNote: null });
      notify(team, "point_reactivated", { name: p.name }, "/pickup");
    }
    return { status: one<{ status: string }>("SELECT status FROM pickup_points WHERE id = ?", p.id)!.status };
  });
}));

// ---------------- Products ----------------
admin.get("/admin/products", h((req) => {
  requireAdmin(req);
  const filter = z.enum(["all", "blocked", "reported"]).catch("all").parse(req.query.filter);
  const conds = ["(LOWER(p.title) LIKE ? OR LOWER(p.brand) LIKE ? OR LOWER(s.name) LIKE ? OR p.id = ?)"];
  const q = String(req.query.q ?? "").trim();
  if (filter === "blocked") conds.push("p.blockedAt IS NOT NULL");
  if (filter === "reported") conds.push("EXISTS (SELECT 1 FROM reports r WHERE r.targetType = 'product' AND r.targetId = p.id AND r.status = 'open')");
  return all<any>(
    `SELECT p.id, p.title, p.brand, p.images, p.price, p.status, p.blockedAt, p.blockReason, p.createdAt, s.id AS sellerId, s.name AS sellerName,
       (SELECT COUNT(*) FROM reports r WHERE r.targetType = 'product' AND r.targetId = p.id AND r.status = 'open') AS openReports
     FROM products p JOIN sellers s ON s.id = p.sellerId WHERE ${conds.join(" AND ")}
     ORDER BY openReports DESC, p.updatedAt DESC LIMIT 200`,
    like(q), like(q), like(q), q,
  ).map((p) => ({ ...p, image: JSON.parse(p.images)[0] ?? "", images: undefined }));
}));

admin.post("/admin/products/:id/block", h((req) => {
  const u = requireAdmin(req);
  const { note: reason } = z.object({ note }).parse(req.body);
  tx(() => {
    const p = one<any>("SELECT id, title, sellerId FROM products WHERE id = ?", req.params.id);
    if (!p) throw notFound("product_not_found");
    update("products", p.id, { blockedAt: now(), blockReason: reason });
    // Shoppers can no longer buy it; lines already in carts show as unavailable
    run("UPDATE reports SET status = 'resolved', resolvedAt = ?, resolvedBy = ? WHERE targetType = 'product' AND targetId = ? AND status = 'open'", now(), u.id, p.id);
    notify(sellerUserIds(p.sellerId), "product_blocked", { title: p.title, note: reason }, `/seller/products/${p.id}`);
  });
}));

admin.post("/admin/products/:id/unblock", h((req) => {
  requireAdmin(req);
  const p = one<any>("SELECT id, title, sellerId FROM products WHERE id = ?", req.params.id);
  if (!p) throw notFound("product_not_found");
  update("products", p.id, { blockedAt: null, blockReason: null });
  notify(sellerUserIds(p.sellerId), "product_unblocked", { title: p.title }, `/seller/products/${p.id}`);
}));

// ---------------- Reviews ----------------
admin.get("/admin/reviews", h((req) => {
  requireAdmin(req);
  const filter = z.enum(["all", "reported"]).catch("all").parse(req.query.filter);
  const q = String(req.query.q ?? "").trim();
  return all<any>(
    `SELECT r.*, p.title AS productTitle,
       (SELECT COUNT(*) FROM reports x WHERE x.targetType = 'review' AND x.targetId = r.id AND x.status = 'open') AS openReports
     FROM reviews r JOIN products p ON p.id = r.productId
     WHERE (LOWER(r.text) LIKE ? OR LOWER(p.title) LIKE ? OR LOWER(r.authorName) LIKE ?) ${filter === "reported" ? "AND EXISTS (SELECT 1 FROM reports x WHERE x.targetType = 'review' AND x.targetId = r.id AND x.status = 'open')" : ""}
     ORDER BY openReports DESC, r.createdAt DESC LIMIT 200`,
    like(q), like(q), like(q),
  );
}));

/** Removes a review; the author may write a new one for the same purchase. */
admin.delete("/admin/reviews/:id", h((req) => {
  const u = requireAdmin(req);
  const { note: reason } = z.object({ note }).parse(req.body ?? {});
  tx(() => {
    const r = one<any>("SELECT r.*, p.title FROM reviews r JOIN products p ON p.id = r.productId WHERE r.id = ?", req.params.id);
    if (!r) throw notFound("review_not_found");
    run("DELETE FROM reviews WHERE id = ?", r.id);
    if (r.orderItemId) update("order_items", r.orderItemId, { reviewed: 0 });
    run("UPDATE reports SET status = 'resolved', resolvedAt = ?, resolvedBy = ? WHERE targetType = 'review' AND targetId = ? AND status = 'open'", now(), u.id, r.id);
    notify([r.userId], "review_removed", { title: r.title, note: reason }, `/product/${r.productId}`);
  });
}));

// ---------------- Reports ----------------
admin.get("/admin/reports", h((req) => {
  requireAdmin(req);
  const status = z.enum(["open", "resolved", "dismissed"]).catch("open").parse(req.query.status);
  return all<any>(
    `SELECT x.*, u.name AS reporterName,
       CASE x.targetType WHEN 'product' THEN (SELECT title FROM products WHERE id = x.targetId) ELSE (SELECT text FROM reviews WHERE id = x.targetId) END AS targetText,
       CASE x.targetType WHEN 'review' THEN (SELECT productId FROM reviews WHERE id = x.targetId) ELSE x.targetId END AS productId
     FROM reports x JOIN users u ON u.id = x.reporterId WHERE x.status = ? ORDER BY x.createdAt DESC LIMIT 300`,
    status,
  );
}));

admin.post("/admin/reports/:id/dismiss", h((req) => {
  const u = requireAdmin(req);
  const changed = run("UPDATE reports SET status = 'dismissed', resolvedAt = ?, resolvedBy = ? WHERE id = ? AND status = 'open'", now(), u.id, req.params.id).changes;
  if (!changed) throw notFound("report_not_found");
}));

// ---------------- Disputes ----------------
/** Resolve a dispute: refund the shopper (charged to the store) or reject it. Either way the thread is closed with an explanation. */
admin.post("/admin/disputes/:id/resolve", h((req) => {
  const u = requireAdmin(req);
  const input = z.object({ decision: z.enum(["refund", "reject"]), amount: z.number().positive("refund_amount_invalid").optional(), note }).parse(req.body);
  return tx(() => {
    const c = one<any>("SELECT * FROM conversations WHERE id = ? AND kind = 'dispute'", req.params.id);
    if (!c) throw notFound("conversation_not_found");
    if (c.status !== "open") throw conflict("dispute_not_open");
    const o = one<any>("SELECT * FROM orders WHERE id = ?", c.orderId)!;
    const ts = now();
    let amount = 0;
    if (input.decision === "refund") {
      if (!input.amount) throw invalid("refund_amount_invalid");
      const pay = one<any>("SELECT * FROM payments WHERE orderId = ?", o.id);
      const sellerTotal = one<{ n: number }>("SELECT COALESCE(SUM(subtotal), 0) n FROM fulfillments WHERE orderId = ? AND sellerId = ? AND status != 'cancelled'", o.id, c.sellerId)!.n;
      const max = round2(Math.min(sellerTotal, (pay?.amount ?? 0) - (pay?.refundedAmount ?? 0)));
      amount = round2(input.amount);
      if (amount > max) throw invalid("refund_too_large", { max });
      const refunded = round2(pay.refundedAmount + amount);
      update("payments", pay.id, { refundedAmount: refunded, status: refunded >= pay.amount ? "refunded" : "partially_refunded" });
      const rate = commissionRate(c.sellerId);
      insert("transactions", { id: uid("tx"), sellerId: c.sellerId, type: "dispute_refund", amount: -amount, orderId: o.id, orderNumber: o.number, returnNumber: c.number, status: "pending", createdAt: ts });
      // Commission is returned only on money the store had actually received
      const collected = one("SELECT 1 FROM fulfillments WHERE orderId = ? AND sellerId = ? AND status = 'collected'", o.id, c.sellerId);
      if (collected) insert("transactions", { id: uid("tx"), sellerId: c.sellerId, type: "commission_refund", amount: round2(amount * rate), rate, orderId: o.id, orderNumber: o.number, returnNumber: c.number, status: "pending", createdAt: ts });
    }
    update("conversations", c.id, { status: "resolved", resolution: input.decision, refundAmount: amount || null, resolutionNote: input.note, updatedAt: ts });
    const after = one<any>("SELECT * FROM conversations WHERE id = ?", c.id);
    postMessage(after, u, "admin", input.note, { notify: input.decision === "refund" ? "dispute_refunded" : "dispute_rejected" });
    return { status: "resolved", resolution: input.decision, refundAmount: amount };
  });
}));

// ---------------- Users ----------------
admin.get("/admin/users", h((req) => {
  requireAdmin(req);
  const q = String(req.query.q ?? "").trim();
  return all<any>(
    `SELECT u.id, u.name, u.email, u.isAdmin, u.blockedAt, u.blockReason, u.createdAt,
       (SELECT s.name FROM seller_members m JOIN sellers s ON s.id = m.sellerId WHERE m.userId = u.id) AS storeName,
       (SELECT p.name FROM pickup_members m JOIN pickup_points p ON p.id = m.pickupPointId WHERE m.userId = u.id) AS pointName,
       (SELECT COUNT(*) FROM orders o WHERE o.customerId = u.id) AS orders
     FROM users u WHERE LOWER(u.name) LIKE ? OR LOWER(u.email) LIKE ? ORDER BY u.createdAt DESC LIMIT 200`,
    like(q), like(q),
  ).map((u) => ({ ...u, isAdmin: !!u.isAdmin }));
}));

admin.post("/admin/users/:id/block", h((req) => {
  const me = requireAdmin(req);
  const { note: reason } = z.object({ note }).parse(req.body);
  const u = one<any>("SELECT * FROM users WHERE id = ?", req.params.id);
  if (!u) throw notFound("user_not_found");
  if (u.id === me.id || u.isAdmin) throw conflict("cannot_block_admin");
  tx(() => {
    update("users", u.id, { blockedAt: now(), blockReason: reason });
    run("DELETE FROM sessions WHERE userId = ?", u.id); // signed out everywhere
  });
}));

admin.post("/admin/users/:id/unblock", h((req) => {
  requireAdmin(req);
  if (!run("UPDATE users SET blockedAt = NULL, blockReason = NULL, failedLogins = 0, lockedUntil = NULL WHERE id = ?", req.params.id).changes) throw notFound("user_not_found");
}));

// ---------------- Settings ----------------
admin.get("/admin/settings", h((req) => {
  requireAdmin(req);
  return { commissionRate: commissionRate(), lowStockThreshold: Number(one<{ value: string }>("SELECT value FROM settings WHERE key = 'lowStockThreshold'")?.value ?? 5) };
}));

admin.put("/admin/settings", h((req) => {
  requireAdmin(req);
  const input = z.object({
    commissionRate: z.number().min(0, "commission_range").max(0.5, "commission_range"),
    lowStockThreshold: z.number().int().min(0, "threshold_range").max(1000, "threshold_range"),
  }).parse(req.body);
  tx(() => {
    run("INSERT INTO settings (key, value) VALUES ('commissionRate', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", String(input.commissionRate));
    run("INSERT INTO settings (key, value) VALUES ('lowStockThreshold', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", String(input.lowStockThreshold));
  });
  return input;
}));

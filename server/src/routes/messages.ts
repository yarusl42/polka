import { Router } from "express";
import { z } from "zod";
import { requireAuth, type UserRow } from "../auth.js";
import { all, insert, nextCounter, one, run, tx, update } from "../db.js";
import { adminUserIds, notify, sellerUserIds } from "../domain.js";
import { conflict, forbidden, invalid, notFound } from "../errors.js";
import { h } from "../http.js";
import { now, uid } from "../util.js";

/**
 * Conversations
 * - store:   a shopper and a store's team (owner + staff). One open thread per shopper and store.
 * - support: any user and the marketplace team.
 * - dispute: a shopper, a store and the marketplace team about one order; an admin resolves it (refund or reject).
 */
export const messages = Router();

export type Side = "customer" | "seller" | "admin";
export const DISPUTE_REASONS = ["not_received", "not_as_described", "damaged", "wrong_item", "refund_missing", "other"] as const;

const body = z.string().trim().min(1, "message_empty").max(4000, "message_too_long");

function storeIdOf(userId: string) {
  return one<{ sellerId: string }>("SELECT sellerId FROM seller_members WHERE userId = ?", userId)?.sellerId;
}

/** Which side of the conversation the user is on, or null when they may not see it. */
export function sideOf(c: any, u: UserRow): Side | null {
  if (c.customerId === u.id) return "customer";
  if (c.sellerId && c.kind !== "support" && storeIdOf(u.id) === c.sellerId) return "seller";
  if (u.isAdmin && c.kind !== "store") return "admin";
  return null;
}

function load(id: string, u: UserRow) {
  const c = one<any>("SELECT * FROM conversations WHERE id = ?", id);
  const side = c && sideOf(c, u);
  if (!c || !side) throw notFound("conversation_not_found");
  return { c, side };
}

function participants(c: any) {
  return {
    customer: [c.customerId] as string[],
    seller: c.sellerId && c.kind !== "support" ? sellerUserIds(c.sellerId) : [],
    admin: c.kind !== "store" ? adminUserIds() : [],
  };
}

function linkFor(c: any, side: Side) {
  return side === "admin" ? `/admin/messages/${c.id}` : side === "seller" ? `/seller/messages/${c.id}` : `/account/messages/${c.id}`;
}

/** Adds a message and tells everyone else in the conversation. */
export function postMessage(c: any, u: UserRow | null, side: Side | "system", text: string, opts: { notify?: string } = {}) {
  const notifyType = opts.notify ?? "new_message";
  const ts = now();
  const store = c.sellerId ? one<{ name: string }>("SELECT name FROM sellers WHERE id = ?", c.sellerId)?.name : undefined;
  const senderName = side === "seller" ? store ?? u!.name : side === "admin" || side === "system" ? "Polka" : u!.name;
  insert("messages", { id: uid("m"), conversationId: c.id, senderId: u?.id ?? "system", senderRole: side, senderName, body: text, createdAt: ts });
  update("conversations", c.id, { lastMessageAt: ts, updatedAt: ts });
  if (u) run("INSERT INTO conversation_reads (conversationId, userId, readAt) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET readAt = excluded.readAt", c.id, u.id, ts);
  const who = participants(c);
  const params = { from: senderName, subject: c.subject, number: c.number ?? "", kind: c.kind };
  for (const s of ["customer", "seller", "admin"] as Side[]) {
    if (s === side && notifyType === "new_message") continue;
    notify(who[s].filter((id) => id !== u?.id), notifyType, params, linkFor(c, s));
  }
}

function summary(c: any, u: UserRow, side: Side) {
  const last = one<any>("SELECT body, senderRole, senderName, createdAt FROM messages WHERE conversationId = ? ORDER BY createdAt DESC, rowid DESC LIMIT 1", c.id);
  const readAt = one<{ readAt: string }>("SELECT readAt FROM conversation_reads WHERE conversationId = ? AND userId = ?", c.id, u.id)?.readAt ?? "";
  const unread = one<{ n: number }>("SELECT COUNT(*) n FROM messages WHERE conversationId = ? AND createdAt > ? AND senderId != ?", c.id, readAt, u.id)!.n;
  const store = c.sellerId ? one<any>("SELECT id, name, color FROM sellers WHERE id = ?", c.sellerId) : null;
  const customer = one<any>("SELECT id, name, avatarColor FROM users WHERE id = ?", c.customerId);
  const order = c.orderId ? one<any>("SELECT id, number FROM orders WHERE id = ?", c.orderId) : null;
  const product = c.productId ? one<any>("SELECT id, title, images FROM products WHERE id = ?", c.productId) : null;
  return {
    id: c.id, kind: c.kind, status: c.status, subject: c.subject, number: c.number ?? undefined, side,
    store, customer: { id: customer?.id, name: customer?.name ?? "", avatarColor: customer?.avatarColor },
    order: order ?? undefined, product: product ? { id: product.id, title: product.title, image: JSON.parse(product.images)[0] ?? "" } : undefined,
    disputeReason: c.disputeReason ?? undefined, resolution: c.resolution ?? undefined, refundAmount: c.refundAmount ?? undefined, resolutionNote: c.resolutionNote ?? undefined,
    lastMessage: last ?? undefined, unread, createdAt: c.createdAt, lastMessageAt: c.lastMessageAt,
  };
}

/** Conversations the user takes part in from one side: their own (customer), their store's (seller) or the marketplace inbox (admin). */
function listFor(u: UserRow, scope: Side, filter: { kind?: string; status?: string } = {}) {
  let rows: any[];
  if (scope === "customer") rows = all("SELECT * FROM conversations WHERE customerId = ? ORDER BY lastMessageAt DESC LIMIT 200", u.id);
  else if (scope === "seller") {
    const sid = storeIdOf(u.id);
    rows = sid ? all("SELECT * FROM conversations WHERE sellerId = ? AND kind != 'support' ORDER BY lastMessageAt DESC LIMIT 200", sid) : [];
  } else {
    if (!u.isAdmin) throw forbidden("admin_only");
    rows = all("SELECT * FROM conversations WHERE kind != 'store' ORDER BY lastMessageAt DESC LIMIT 500");
  }
  return rows
    .filter((c) => (!filter.kind || c.kind === filter.kind) && (!filter.status || c.status === filter.status))
    .map((c) => summary(c, u, scope))
    .filter((c) => c.side === scope || scope === "admin");
}

const scopeSchema = z.enum(["customer", "seller", "admin"]).catch("customer");

messages.get("/conversations", h((req) => {
  const u = requireAuth(req);
  const scope = scopeSchema.parse(req.query.scope);
  return listFor(u, scope, { kind: req.query.kind ? String(req.query.kind) : undefined, status: req.query.status ? String(req.query.status) : undefined });
}));

/** Unread conversation counts for the badges in each workspace. */
messages.get("/conversations/unread", h((req) => {
  if (!req.user) return { customer: 0, seller: 0, admin: 0 };
  const u = req.user;
  const count = (scope: Side) => listFor(u, scope).filter((c) => c.unread > 0).length;
  return { customer: count("customer"), seller: storeIdOf(u.id) ? count("seller") : 0, admin: u.isAdmin ? count("admin") : 0 };
}));

messages.get("/conversations/:id", h((req) => {
  const u = requireAuth(req);
  const { c, side } = load(req.params.id, u);
  const view = summary(c, u, side);
  const list = all<any>("SELECT id, senderId, senderRole, senderName, body, createdAt FROM messages WHERE conversationId = ? ORDER BY createdAt, rowid", c.id);
  run("INSERT INTO conversation_reads (conversationId, userId, readAt) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET readAt = excluded.readAt", c.id, u.id, now());
  // Admin view of a dispute includes what is needed to decide it
  let refundable: number | undefined;
  if (c.kind === "dispute" && side === "admin") {
    const pay = one<any>("SELECT amount, refundedAmount FROM payments WHERE orderId = ?", c.orderId);
    const f = one<{ subtotal: number }>("SELECT COALESCE(SUM(subtotal), 0) subtotal FROM fulfillments WHERE orderId = ? AND sellerId = ? AND status != 'cancelled'", c.orderId, c.sellerId);
    refundable = Math.max(0, Math.min(f?.subtotal ?? 0, (pay?.amount ?? 0) - (pay?.refundedAmount ?? 0)));
  }
  return { ...view, unread: 0, refundable, messages: list.map((m) => ({ ...m, mine: m.senderId === u.id })) };
}));

messages.post("/conversations/:id/messages", h((req) => {
  const u = requireAuth(req);
  const { body: text } = z.object({ body }).parse(req.body);
  return tx(() => {
    const { c, side } = load(req.params.id, u);
    if (c.status !== "open") throw conflict("conversation_closed");
    postMessage(c, u, side, text);
    return { ok: true };
  });
}));

/** Start a conversation with a store (about a product or an order) or with marketplace support. */
messages.post("/conversations", h((req) => {
  const u = requireAuth(req);
  const input = z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("store"), sellerId: z.string().min(1), productId: z.string().optional(), orderId: z.string().optional(), body }),
    z.object({ kind: z.literal("support"), subject: z.string().trim().min(3, "subject_required").max(140, "subject_required"), orderId: z.string().optional(), body }),
  ]).parse(req.body);
  return tx(() => {
    const ts = now();
    const orderId = input.orderId && one("SELECT 1 FROM orders WHERE id = ? AND customerId = ?", input.orderId, u.id) ? input.orderId : null;
    if (input.kind === "store") {
      const s = one<any>("SELECT id, name FROM sellers WHERE id = ? AND status = 'active'", input.sellerId);
      if (!s) throw notFound("store_not_found");
      if (storeIdOf(u.id) === s.id) throw invalid("cannot_message_self");
      const product = input.productId ? one<any>("SELECT id, title FROM products WHERE id = ? AND sellerId = ?", input.productId, s.id) : null;
      let c = one<any>("SELECT * FROM conversations WHERE kind = 'store' AND customerId = ? AND sellerId = ? AND status = 'open'", u.id, s.id);
      if (!c) {
        const id = uid("cv");
        insert("conversations", { id, kind: "store", customerId: u.id, sellerId: s.id, orderId, productId: product?.id ?? null, subject: product?.title ?? s.name, status: "open", createdAt: ts, updatedAt: ts, lastMessageAt: ts });
        c = one("SELECT * FROM conversations WHERE id = ?", id);
      } else if (product && c.productId !== product.id) update("conversations", c.id, { productId: product.id, subject: product.title });
      postMessage(one("SELECT * FROM conversations WHERE id = ?", c.id), u, "customer", input.body);
      return { id: c.id };
    }
    const id = uid("cv");
    insert("conversations", { id, kind: "support", customerId: u.id, orderId, subject: input.subject, status: "open", createdAt: ts, updatedAt: ts, lastMessageAt: ts });
    postMessage(one("SELECT * FROM conversations WHERE id = ?", id), u, "customer", input.body);
    return { id };
  });
}));

/** The shopper (or support) closes a store or support thread; disputes are closed by resolving them. */
messages.post("/conversations/:id/close", h((req) => {
  const u = requireAuth(req);
  tx(() => {
    const { c, side } = load(req.params.id, u);
    if (c.kind === "dispute") throw invalid("dispute_resolve_required");
    if (side === "seller") throw forbidden();
    if (c.status === "open") update("conversations", c.id, { status: "closed", updatedAt: now() });
  });
}));

/** A shopper opens a dispute about one store's part of an order. */
messages.post("/orders/:id/disputes", h((req) => {
  const u = requireAuth(req);
  const input = z.object({ sellerId: z.string().optional(), reason: z.enum(DISPUTE_REASONS, { message: "choose_reason" }), body: body.pipe(z.string().min(10, "dispute_too_short")) }).parse(req.body);
  return tx(() => {
    const o = one<any>("SELECT * FROM orders WHERE id = ? AND customerId = ?", req.params.id, u.id);
    if (!o) throw notFound("order_not_found");
    const fs = all<any>("SELECT f.sellerId, s.name FROM fulfillments f JOIN sellers s ON s.id = f.sellerId WHERE f.orderId = ? AND f.status != 'cancelled'", o.id);
    const f = input.sellerId ? fs.find((x) => x.sellerId === input.sellerId) : fs.length === 1 ? fs[0] : undefined;
    if (!f) throw invalid(fs.length ? "choose_store" : "order_not_disputable");
    if (one("SELECT 1 FROM conversations WHERE kind = 'dispute' AND orderId = ? AND sellerId = ? AND status = 'open'", o.id, f.sellerId)) throw conflict("dispute_exists");
    const ts = now();
    const id = uid("cv");
    const number = `D-${nextCounter("dispute")}`;
    insert("conversations", { id, kind: "dispute", customerId: u.id, sellerId: f.sellerId, orderId: o.id, subject: o.number, number, status: "open", disputeReason: input.reason, createdAt: ts, updatedAt: ts, lastMessageAt: ts });
    const c = one<any>("SELECT * FROM conversations WHERE id = ?", id);
    postMessage(c, u, "customer", input.body, { notify: "dispute_opened" });
    return { id, number };
  });
}));

import { Router } from "express";
import { z } from "zod";
import { requireAuth, requirePickup } from "../auth.js";
import { all, dec, insert, one, run, tx, update } from "../db.js";
import { assertOwnDocuments, documentsOf } from "../documents.js";
import { addEvent, adminUserIds, applyFulfillmentAction, buildOrderView, commissionRate, notify, recomputeOrder, sellerUserIds } from "../domain.js";
import { conflict, forbidden, invalid, notFound } from "../errors.js";
import { h } from "../http.js";
import { addDays, isSameDay, now, randomToken, round2, uid } from "../util.js";
import { accountLast4, businessStep, newInviteCode, payoutStep, phoneSchema, termsSchema } from "./seller.js";

export const pickup = Router();

const text = (min: number, max: number, code: string) => z.string().trim().min(min, code).max(max, code);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "invalid_time");

const locationStep = z.object({
  name: text(3, 80, "point_name_invalid"),
  city: text(2, 60, "city_required"),
  address: text(5, 200, "address_required"),
  directions: z.string().trim().max(500).default(""),
  phone: phoneSchema,
});
const hoursStep = z.object({
  hours: z.array(z.object({ open: z.boolean(), from: time, to: time })).length(7),
  storageDays: z.number().int().min(3, "storage_days_range").max(14, "storage_days_range"),
  capacity: z.number().int().min(10, "capacity_range").max(5000, "capacity_range"),
  acceptsReturns: z.boolean(),
}).superRefine((d, ctx) => {
  if (!d.hours.some((x) => x.open)) ctx.addIssue({ code: "custom", message: "hours_required", path: ["hours"] });
  d.hours.forEach((x, i) => x.open && x.from >= x.to && ctx.addIssue({ code: "custom", message: "hours_order", path: ["hours", i] }));
});
const legalStep = businessStep.pick({ legalName: true, taxId: true, documentIds: true }).merge(payoutStep);

const POINT_STEPS = ["location", "hours", "business"] as const;

function myPointRow(userId: string) {
  return dec.point(one(`SELECT p.*, m.role AS memberRole FROM pickup_members m JOIN pickup_points p ON p.id = m.pickupPointId WHERE m.userId = ? LIMIT 1`, userId));
}

function pointView(p: any) {
  if (!p) return null;
  const owner = p.memberRole === "owner";
  return {
    id: p.id, status: p.status, onboardingStep: p.onboardingStep, name: p.name, city: p.city, address: p.address, directions: p.directions, phone: p.phone,
    hours: p.hours, storageDays: p.storageDays, deliveryDays: p.deliveryDays, capacity: p.capacity, acceptsReturns: p.acceptsReturns,
    legalName: owner ? p.legalName : undefined, taxId: owner ? p.taxId : undefined, payoutHolder: owner ? p.payoutHolder : undefined,
    payoutBank: owner ? p.payoutBank : undefined, payoutAccountLast4: owner ? p.payoutAccountLast4 : undefined, documents: owner ? documentsOf(p.documentIds) : [],
    inviteCode: owner && ["active", "paused"].includes(p.status) ? p.inviteCode : undefined, role: p.memberRole, createdAt: p.createdAt, activatedAt: p.activatedAt,
    submittedAt: p.submittedAt, reviewNote: p.reviewNote,
  };
}

// ---------------- Onboarding, joining & settings ----------------
pickup.get("/pickup/point", h((req) => pointView(myPointRow(requireAuth(req).id))));

pickup.put("/pickup/point/:section", h((req) => {
  const u = requireAuth(req);
  const section = req.params.section as (typeof POINT_STEPS)[number];
  const stepIndex = POINT_STEPS.indexOf(section);
  if (stepIndex < 0) throw notFound();
  return tx(() => {
    const p = myPointRow(u.id);
    if (p && p.memberRole !== "owner") throw forbidden("owner_only");
    if (!p && section !== "location") throw invalid("onboarding_order");
    if (p && p.status === "onboarding" && stepIndex > p.onboardingStep) throw invalid("onboarding_order");
    const nextStep = p ? Math.max(p.onboardingStep, p.status === "onboarding" ? stepIndex + 1 : p.onboardingStep) : 1;
    if (section === "location") {
      const d = locationStep.parse(req.body);
      if (!p) {
        const id = uid("pp");
        const ts = now();
        const hours = Array.from({ length: 7 }, (_, i) => ({ open: i !== 6, from: "09:00", to: "21:00" }));
        insert("pickup_points", { id, ownerId: u.id, status: "onboarding", onboardingStep: 1, hours, inviteCode: newInviteCode(), createdAt: ts, ...d });
        insert("pickup_members", { pickupPointId: id, userId: u.id, role: "owner", createdAt: ts });
      } else update("pickup_points", p.id, { ...d, onboardingStep: nextStep });
    } else if (section === "hours") update("pickup_points", p!.id, { ...hoursStep.parse(req.body), onboardingStep: nextStep });
    else {
      const d = legalStep.parse(req.body);
      update("pickup_points", p!.id, {
        legalName: d.legalName, taxId: d.taxId, documentIds: assertOwnDocuments(u.id, d.documentIds), payoutHolder: d.holder, payoutBank: d.bank, payoutAccountLast4: accountLast4(d.account, p!.payoutAccountLast4), onboardingStep: nextStep,
      });
    }
    return pointView(myPointRow(u.id));
  });
}));

pickup.post("/pickup/point/submit", h((req) => {
  const u = requireAuth(req);
  termsSchema.parse(req.body);
  return tx(() => {
    const p = myPointRow(u.id);
    if (!p) throw invalid("onboarding_order");
    if (p.memberRole !== "owner") throw forbidden("owner_only");
    if (p.status !== "onboarding") throw conflict("already_submitted");
    if (p.onboardingStep < POINT_STEPS.length) throw invalid("onboarding_incomplete");
    if (!p.documentIds.length) throw invalid("documents_required");
    const ts = now();
    update("pickup_points", p.id, { status: "pending_review", termsAcceptedAt: ts, submittedAt: ts, onboardingStep: POINT_STEPS.length + 1 });
    notify(adminUserIds(), "point_submitted", { name: p.name }, `/admin/points/${p.id}`);
    return pointView(myPointRow(u.id));
  });
}));

pickup.delete("/pickup/point", h((req) => {
  const u = requireAuth(req);
  const p = myPointRow(u.id);
  if (!p) throw notFound();
  if (!["onboarding", "pending_review"].includes(p.status) || p.memberRole !== "owner" || p.activatedAt) throw conflict("cannot_delete_active");
  tx(() => {
    run("DELETE FROM pickup_members WHERE pickupPointId = ?", p.id);
    run("DELETE FROM pickup_points WHERE id = ?", p.id);
  });
}));

/** Owner pauses (hidden from checkout, keeps serving existing orders) or resumes the point. */
pickup.put("/pickup/point-status", h((req) => {
  const { pp } = requirePickup(req, { ownerOnly: true });
  const { status } = z.object({ status: z.enum(["active", "paused"]) }).parse(req.body);
  update("pickup_points", pp.id, { status });
  return pointView(myPointRow(req.user!.id));
}));

pickup.post("/pickup/join", h((req) => {
  const u = requireAuth(req);
  const { code } = z.object({ code: z.string().trim().toUpperCase().min(4, "invalid_invite") }).parse(req.body);
  return tx(() => {
    if (myPointRow(u.id)) throw conflict("already_member");
    const p = one<any>("SELECT * FROM pickup_points WHERE inviteCode = ? AND status IN ('active', 'paused')", code);
    if (!p) throw notFound("invalid_invite");
    insert("pickup_members", { pickupPointId: p.id, userId: u.id, role: "operator", createdAt: now() });
    notify(all<{ userId: string }>("SELECT userId FROM pickup_members WHERE pickupPointId = ? AND role = 'owner'", p.id).map((r) => r.userId), "operator_joined", { name: u.name, point: p.name }, "/pickup/settings");
    return pointView(myPointRow(u.id));
  });
}));

pickup.post("/pickup/leave", h((req) => {
  const { u, pp } = requirePickup(req);
  if (pp.memberRole === "owner") throw conflict("owner_cannot_leave");
  run("DELETE FROM pickup_members WHERE pickupPointId = ? AND userId = ?", pp.id, u.id);
}));

pickup.get("/pickup/members", h((req) => {
  const { pp } = requirePickup(req);
  return all("SELECT u.id, u.name, u.email, u.avatarColor, m.role, m.createdAt FROM pickup_members m JOIN users u ON u.id = m.userId WHERE m.pickupPointId = ? ORDER BY m.createdAt", pp.id);
}));

pickup.delete("/pickup/members/:userId", h((req) => {
  const { u, pp } = requirePickup(req, { ownerOnly: true });
  if (req.params.userId === u.id) throw conflict("owner_cannot_leave");
  run("DELETE FROM pickup_members WHERE pickupPointId = ? AND userId = ? AND role = 'operator'", pp.id, req.params.userId);
}));

pickup.post("/pickup/invite-code", h((req) => {
  const { pp } = requirePickup(req, { ownerOnly: true });
  const code = newInviteCode();
  update("pickup_points", pp.id, { inviteCode: code });
  return code;
}));

// ---------------- Operations ----------------
function incomingRows(ppId: string) {
  return all<any>(
    `SELECT f.id AS fulfillmentId, f.orderId, o.number, f.trackingNumber, COALESCE(f.shippedAt, f.updatedAt) AS shippedAt, s.name AS sellerName, u.name AS customerName,
       (SELECT COUNT(*) FROM fulfillments x WHERE x.orderId = o.id AND x.status != 'cancelled') AS parcelsInOrder
     FROM fulfillments f JOIN orders o ON o.id = f.orderId JOIN sellers s ON s.id = f.sellerId JOIN users u ON u.id = o.customerId
     WHERE f.status = 'shipped' AND o.pickupPointId = ? ORDER BY shippedAt`,
    ppId,
  ).map((r) => {
    const items = all<any>("SELECT title, image, qty, variantLabel FROM order_items WHERE fulfillmentId = ?", r.fulfillmentId);
    return { ...r, itemsCount: items.reduce((a, i) => a + i.qty, 0), items };
  });
}

const cellFor = (number: string) => `${String.fromCharCode(65 + (parseInt(number.slice(-3)) % 6))}-${(parseInt(number.slice(-2)) % 24) + 1}`;

function awaitingRows(ppId: string, storageDays: number) {
  return all<any>(
    "SELECT o.id AS orderId, o.number, o.itemsCount, COALESCE(o.readyAt, o.updatedAt) AS readyAt, u.name AS customerName FROM orders o JOIN users u ON u.id = o.customerId WHERE o.pickupPointId = ? AND o.status = 'ready' ORDER BY readyAt",
    ppId,
  ).map((r) => {
    const until = addDays(new Date(r.readyAt), storageDays);
    return { ...r, storageUntil: until.toISOString(), overdue: until.getTime() < Date.now(), cell: cellFor(r.number) };
  });
}

pickup.get("/pickup/dashboard", h((req) => {
  const { pp } = requirePickup(req);
  const incoming = incomingRows(pp.id);
  const awaiting = awaitingRows(pp.id, pp.storageDays);
  const today = new Date();
  const ops = all<any>("SELECT * FROM pickup_operations WHERE pickupPointId = ? AND createdAt >= ? ORDER BY createdAt DESC", pp.id, addDays(today, -8).toISOString()).map(dec.withParams);
  const day = (o: any, d: Date) => isSameDay(new Date(o.createdAt), d);
  const pendingReturns = one<{ n: number }>("SELECT COUNT(*) n FROM returns WHERE pickupPointId = ? AND status IN ('requested','accepted')", pp.id)!.n;
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    return { date: d.toISOString(), received: ops.filter((o) => o.type === "received" && day(o, d)).length, collected: ops.filter((o) => o.type === "collected" && day(o, d)).length };
  });
  return {
    point: pointView(myPointRow(req.user!.id)), expected: incoming.length, awaiting: awaiting.length,
    collectedToday: ops.filter((o) => o.type === "collected" && day(o, today)).length, receivedToday: ops.filter((o) => o.type === "received" && day(o, today)).length,
    pendingReturns, overdue: awaiting.filter((a) => a.overdue).length, recent: ops.slice(0, 8), week, incomingPreview: incoming.slice(0, 5),
    overdueList: awaiting.filter((a) => a.overdue), capacity: pp.capacity,
  };
}));

pickup.get("/pickup/incoming", h((req) => incomingRows(requirePickup(req).pp.id)));
pickup.get("/pickup/awaiting", h((req) => {
  const { pp } = requirePickup(req);
  return awaitingRows(pp.id, pp.storageDays);
}));

pickup.get("/pickup/lookup", h((req) => {
  const { pp } = requirePickup(req);
  const q = String(req.query.q ?? "").trim().toUpperCase();
  if (!q) throw invalid("enter_code");
  const isCode = /^\d{6}$/.test(q);
  const byNumber = () => all<any>("SELECT * FROM orders WHERE number = ? OR number = ?", q, `PL-${q}`);
  // Six digits are a pickup code first; order numbers without the "PL-" prefix can also be six digits
  let candidates = isCode ? all<any>("SELECT * FROM orders WHERE pickupCode = ? ORDER BY createdAt DESC", q) : byNumber();
  if (isCode && !candidates.length) candidates = byNumber();
  if (!candidates.length) throw notFound(isCode ? "code_not_found" : "number_not_found");
  const here = candidates.filter((o) => o.pickupPointId === pp.id);
  if (!here.length) throw forbidden("other_pickup_point");
  const o = here.find((x) => x.status === "ready") ?? here[0];
  return { ...buildOrderView(o.id), cell: cellFor(o.number) };
}));

pickup.post("/pickup/receive", h((req) => {
  const { u, pp } = requirePickup(req);
  const { ids } = z.object({ ids: z.array(z.string()).min(1).max(500) }).parse(req.body);
  return tx(() => {
    let n = 0;
    for (const id of ids) {
      const f = one<any>("SELECT f.id, f.status, o.pickupPointId FROM fulfillments f JOIN orders o ON o.id = f.orderId WHERE f.id = ?", id);
      if (!f || f.status !== "shipped" || f.pickupPointId !== pp.id) continue;
      applyFulfillmentAction(f.id, "receive", { user: u, role: "pickup", orgName: pp.name });
      n++;
    }
    if (!n) throw invalid("nothing_to_receive");
    return n;
  });
}));

pickup.post("/pickup/orders/:id/collect", h((req) => {
  const { u, pp } = requirePickup(req);
  return tx(() => {
    const o = one<any>("SELECT * FROM orders WHERE id = ? AND pickupPointId = ?", req.params.id, pp.id);
    if (!o) throw notFound("order_not_found");
    if (o.collectedAt || o.status === "collected") throw conflict("already_collected");
    const fs = all<any>("SELECT * FROM fulfillments WHERE orderId = ? AND status != 'cancelled'", o.id);
    if (fs.some((f) => f.status !== "ready")) throw conflict("parcels_missing");
    fs.forEach((f) => applyFulfillmentAction(f.id, "collect", { user: u, role: "pickup", orgName: pp.name }));
    const cu = one<any>("SELECT name FROM users WHERE id = ?", o.customerId)!;
    insert("pickup_operations", { id: uid("op"), pickupPointId: pp.id, type: "collected", orderId: o.id, orderNumber: o.number, operatorId: u.id, params: { items: o.itemsCount, customer: cu.name }, createdAt: now() });
    return o.number;
  });
}));

pickup.post("/pickup/orders/:id/refused", h((req) => {
  const { u, pp } = requirePickup(req);
  const { note } = z.object({ note: z.string().trim().max(300).default("") }).parse(req.body ?? {});
  const o = one<any>("SELECT * FROM orders WHERE id = ? AND pickupPointId = ?", req.params.id, pp.id);
  if (!o) throw notFound("order_not_found");
  insert("pickup_operations", { id: uid("op"), pickupPointId: pp.id, type: "cancelled", orderId: o.id, orderNumber: o.number, operatorId: u.id, params: { note }, createdAt: now() });
}));

pickup.get("/pickup/returns", h((req) => {
  const { pp } = requirePickup(req);
  return all<any>(
    `SELECT r.*, o.number AS orderNumber, o.collectedAt AS orderCollectedAt, u.name AS customerName, u.phone AS customerPhone, s.name AS sellerName,
       (SELECT methodLabel FROM payments WHERE orderId = o.id) AS paymentMethod
     FROM returns r JOIN orders o ON o.id = r.orderId JOIN users u ON u.id = r.customerId JOIN sellers s ON s.id = r.sellerId
     WHERE r.pickupPointId = ? ORDER BY r.createdAt DESC`,
    pp.id,
  ).map((r) => ({ ...r, item: dec.bool(one<any>("SELECT * FROM order_items WHERE id = ?", r.orderItemId), "reviewed") }));
}));

pickup.post("/pickup/returns/:id/:decision", h((req) => {
  const { u, pp } = requirePickup(req);
  const decision = z.enum(["accept", "reject", "refund"]).parse(req.params.decision);
  const { note } = z.object({ note: z.string().trim().max(500).default("") }).parse(req.body ?? {});
  return tx(() => {
    const r = one<any>("SELECT * FROM returns WHERE id = ? AND pickupPointId = ?", req.params.id, pp.id);
    if (!r) throw notFound("return_not_found");
    const o = one<any>("SELECT * FROM orders WHERE id = ?", r.orderId)!;
    const it = one<any>("SELECT * FROM order_items WHERE id = ?", r.orderItemId)!;
    const ts = now();
    let status: string;
    if (decision === "accept" || decision === "reject") {
      if (r.status !== "requested") throw conflict("return_processed_already");
      if (decision === "reject" && !note) throw invalid("reject_reason_required");
      status = decision === "accept" ? "accepted" : "rejected";
    } else {
      if (r.status !== "accepted") throw conflict("accept_before_refund");
      status = "refunded";
      const pay = one<any>("SELECT * FROM payments WHERE orderId = ?", o.id);
      if (pay) {
        const refunded = Math.min(pay.amount, round2(pay.refundedAmount + r.amount));
        update("payments", pay.id, { refundedAmount: refunded, status: refunded >= pay.amount ? "refunded" : "partially_refunded" });
      }
      run("UPDATE variants SET stock = stock + ? WHERE id = ?", r.qty, it.variantId); // returned units go back to stock
      const rate = commissionRate(r.sellerId);
      insert("transactions", { id: uid("tx"), sellerId: r.sellerId, type: "refund", amount: -r.amount, orderId: o.id, orderNumber: o.number, returnId: r.id, returnNumber: r.number, status: "pending", createdAt: ts });
      insert("transactions", { id: uid("tx"), sellerId: r.sellerId, type: "commission_refund", amount: round2(r.amount * rate), rate, orderId: o.id, orderNumber: o.number, returnId: r.id, returnNumber: r.number, status: "pending", createdAt: ts });
    }
    update("returns", r.id, { status, decisionNote: note || r.decisionNote, processedBy: u.id, updatedAt: ts });
    const eventStatus = { accept: "return_accepted", reject: "return_rejected", refund: "refunded" }[decision];
    addEvent({ orderId: o.id, status: eventStatus, kind: eventStatus, params: { number: r.number, note, amount: r.amount } }, { user: u, role: "pickup", orgName: pp.name });
    insert("pickup_operations", { id: uid("op"), pickupPointId: pp.id, type: decision === "reject" ? "return_rejected" : decision === "accept" ? "return_accepted" : "refunded", orderId: o.id, orderNumber: o.number, returnId: r.id, operatorId: u.id, params: { number: r.number, note, amount: r.amount }, createdAt: ts });
    recomputeOrder(o.id);
    const p = { number: r.number, order: o.number, title: it.title, amount: r.amount, note };
    notify([r.customerId], `return_${status}`, p, "/account/returns");
    notify(sellerUserIds(r.sellerId), `return_${status}_seller`, p, "/seller/returns");
    return status;
  });
}));

pickup.get("/pickup/history", h((req) => {
  const { pp } = requirePickup(req);
  return all<any>(
    `SELECT op.*, u.name AS operatorName, c.name AS customerName FROM pickup_operations op LEFT JOIN users u ON u.id = op.operatorId
     LEFT JOIN orders o ON o.id = op.orderId LEFT JOIN users c ON c.id = o.customerId WHERE op.pickupPointId = ? ORDER BY op.createdAt DESC LIMIT 1000`,
    pp.id,
  ).map(dec.withParams);
}));

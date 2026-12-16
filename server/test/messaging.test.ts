import { describe, expect, it } from "vitest";
import { admin, buy, client, createProduct, deliver, notificationTypes, openPoint, openStore, signUp } from "./helpers.js";

describe("shopper ↔ store messages", () => {
  it("a shopper asks about a product, the store's team answers, unread counts follow", async () => {
    const s = await openStore();
    const staff = await signUp("Sam Staff");
    await staff.post("/seller/join", { code: s.store.inviteCode });
    const p = await createProduct(s, { title: "Ceramic vase" });
    const c = await signUp("Kate Customer");

    await c.fails("post", "/conversations", { kind: "store", sellerId: s.store.id, body: "" }, "message_empty");
    await c.fails("post", "/conversations", { kind: "store", sellerId: "s_missing", body: "Hi" }, "store_not_found", 404);
    await s.fails("post", "/conversations", { kind: "store", sellerId: s.store.id, body: "Hi me" }, "cannot_message_self");
    const { id } = await c.post("/conversations", { kind: "store", sellerId: s.store.id, productId: p.id, body: "Is the vase waterproof?" });

    // Both the owner and the staff member see it in the store inbox
    for (const member of [s, staff]) {
      const inbox = await member.get("/conversations?scope=seller");
      expect(inbox).toEqual([expect.objectContaining({ id, kind: "store", subject: "Ceramic vase", unread: 1, customer: expect.objectContaining({ name: "Kate Customer" }) })]);
      expect(await notificationTypes(member)).toContain("new_message");
    }
    expect(await s.get("/conversations/unread")).toMatchObject({ seller: 1 });
    const thread = await staff.get(`/conversations/${id}`);
    expect(thread).toMatchObject({ side: "seller", product: { id: p.id, title: "Ceramic vase" } });
    expect(thread.messages).toEqual([expect.objectContaining({ body: "Is the vase waterproof?", senderRole: "customer", senderName: "Kate Customer", mine: false })]);
    expect((await staff.get("/conversations/unread")).seller).toBe(0);

    await staff.post(`/conversations/${id}/messages`, { body: "Yes, it is glazed inside." });
    const n = (await c.get("/notifications")).find((x: any) => x.type === "new_message");
    expect(n).toMatchObject({ params: { from: s.store.name, subject: "Ceramic vase" }, link: `/account/messages/${id}` });
    expect(await c.get("/conversations/unread")).toMatchObject({ customer: 1 });
    const mine = await c.get(`/conversations/${id}`);
    expect(mine.messages.map((m: any) => [m.senderRole, m.senderName])).toEqual([["customer", "Kate Customer"], ["seller", s.store.name]]);

    // Writing again to the same store continues the same thread
    const again = await c.post("/conversations", { kind: "store", sellerId: s.store.id, body: "Thanks!" });
    expect(again.id).toBe(id);

    // Outsiders and admins cannot read store threads
    await (await signUp()).fails("get", `/conversations/${id}`, undefined, "conversation_not_found", 404);
    await (await admin()).fails("get", `/conversations/${id}`, undefined, "conversation_not_found", 404);

    await s.fails("post", `/conversations/${id}/close`, {}, "forbidden", 403);
    await c.post(`/conversations/${id}/close`);
    await c.fails("post", `/conversations/${id}/messages`, { body: "Hello?" }, "conversation_closed", 409);
  });
});

describe("support", () => {
  it("any user writes to support and admins answer", async () => {
    const a = await admin();
    const u = await signUp("Una User");
    await u.fails("post", "/conversations", { kind: "support", subject: "", body: "Help" }, "subject_required");
    const { id } = await u.post("/conversations", { kind: "support", subject: "Cannot change my email", body: "Where is the setting?" });
    expect(await notificationTypes(a)).toContain("new_message");
    const inbox = await a.get("/conversations?scope=admin&kind=support");
    expect(inbox.find((x: any) => x.id === id)).toMatchObject({ subject: "Cannot change my email", unread: 1, side: "admin" });
    await a.post(`/conversations/${id}/messages`, { body: "Write to us here and we will change it." });
    const t = await u.get(`/conversations/${id}`);
    expect(t.messages[1]).toMatchObject({ senderRole: "admin", senderName: "Polka" });
    await a.post(`/conversations/${id}/close`);
    expect((await u.get(`/conversations/${id}`)).status).toBe("closed");
  });
});

describe("disputes", () => {
  async function world() {
    const a = await admin();
    const s = await openStore();
    const pt = await openPoint();
    const p = await createProduct(s, { price: 150, originalPrice: 0 });
    const c = await signUp("Dana Disputer");
    const order = await buy(c, pt.point.id, [{ productId: p.id, variantId: p.variants[0].id, qty: 1 }]);
    await deliver([s], pt, order.id, { collect: true });
    return { a, s, pt, p, c, order };
  }

  it("the shopper opens a dispute, everyone talks, the admin refunds part of the order at the store's expense", async () => {
    const { a, s, c, order } = await world();
    await c.fails("post", `/orders/${order.id}/disputes`, { reason: "bogus", body: "The lamp arrived broken." }, "choose_reason");
    await c.fails("post", `/orders/${order.id}/disputes`, { reason: "damaged", body: "Broken" }, "dispute_too_short");
    await (await signUp()).fails("post", `/orders/${order.id}/disputes`, { reason: "damaged", body: "The lamp arrived broken." }, "order_not_found", 404);
    const d = await c.post(`/orders/${order.id}/disputes`, { reason: "damaged", body: "The lamp arrived broken." });
    expect(d.number).toMatch(/^D-\d+$/);
    await c.fails("post", `/orders/${order.id}/disputes`, { reason: "damaged", body: "The lamp arrived broken again." }, "dispute_exists", 409);
    expect(await notificationTypes(s)).toContain("dispute_opened");
    expect(await notificationTypes(a)).toContain("dispute_opened");

    // The store sees and answers it; the admin sees how much can be refunded
    expect((await s.get("/conversations?scope=seller")).find((x: any) => x.id === d.id)).toMatchObject({ kind: "dispute", number: d.number, disputeReason: "damaged", order: { number: order.number } });
    await s.post(`/conversations/${d.id}/messages`, { body: "Please send a photo." });
    const view = await a.get(`/conversations/${d.id}`);
    expect(view).toMatchObject({ side: "admin", refundable: 150, status: "open" });
    await c.fails("post", `/conversations/${d.id}/close`, {}, "dispute_resolve_required");

    await a.fails("post", `/admin/disputes/${d.id}/resolve`, { decision: "refund", amount: 500, note: "Refunding the broken lamp" }, "refund_too_large");
    const err = await a.fails("post", `/admin/disputes/${d.id}/resolve`, { decision: "refund", amount: 500, note: "Refunding the broken lamp" }, "refund_too_large");
    expect(err.params).toEqual({ max: 150 });
    await a.fails("post", `/admin/disputes/${d.id}/resolve`, { decision: "refund", note: "Refunding" }, "refund_amount_invalid");
    expect(await a.post(`/admin/disputes/${d.id}/resolve`, { decision: "refund", amount: 100, note: "Refunding the broken lamp" })).toEqual({ status: "resolved", resolution: "refund", refundAmount: 100 });

    const ov = await c.get(`/orders/${order.id}`);
    expect(ov.payment).toMatchObject({ refundedAmount: 100, status: "partially_refunded" });
    const fin = await s.get("/seller/finance");
    expect(fin.transactions.find((t: any) => t.type === "dispute_refund")).toMatchObject({ amount: -100, orderNumber: order.number, returnNumber: d.number });
    expect(fin.transactions.find((t: any) => t.type === "commission_refund")).toMatchObject({ amount: 10 });
    expect(fin.refunds).toBe(100);
    const n = (await c.get("/notifications")).find((x: any) => x.type === "dispute_refunded");
    expect(n.params).toMatchObject({ number: d.number });
    const closed = await c.get(`/conversations/${d.id}`);
    expect(closed).toMatchObject({ status: "resolved", resolution: "refund", refundAmount: 100, resolutionNote: "Refunding the broken lamp" });
    expect(closed.messages.at(-1)).toMatchObject({ senderRole: "admin", body: "Refunding the broken lamp" });
    await c.fails("post", `/conversations/${d.id}/messages`, { body: "Thanks" }, "conversation_closed", 409);
    await a.fails("post", `/admin/disputes/${d.id}/resolve`, { decision: "reject", note: "Changed my mind" }, "dispute_not_open", 409);

    // A new dispute on the same order is possible after the first one is resolved
    const d2 = await c.post(`/orders/${order.id}/disputes`, { reason: "refund_missing", body: "Where is the rest of the money?" });
    await a.post(`/admin/disputes/${d2.id}/resolve`, { decision: "reject", note: "The rest was not part of the damage." });
    expect(await notificationTypes(s)).toContain("dispute_rejected");
    expect((await a.get("/conversations?scope=admin&kind=dispute")).filter((x: any) => x.order?.id === order.id).map((x: any) => x.status)).toEqual(["resolved", "resolved"]);
  });
});

describe("unread badge", () => {
  it("is zero for signed-out visitors", async () => {
    expect(await client().get("/conversations/unread")).toEqual({ customer: 0, seller: 0, admin: 0 });
  });
});

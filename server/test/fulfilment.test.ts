import { describe, expect, it } from "vitest";
import { run } from "../src/db.js";
import { buy, createProduct, deliver, notificationTypes, openPoint, openStore, signUp } from "./helpers.js";

async function world() {
  const seller = await openStore();
  const owner = await openPoint();
  const operator = await signUp("Olga Operator");
  await operator.post("/pickup/join", { code: owner.point.inviteCode });
  const customer = await signUp("Kate Customer");
  const product = await createProduct(seller, { price: 100, originalPrice: 0 });
  return { seller, owner, operator, customer, product, variant: product.variants[0] };
}

describe("order lifecycle", () => {
  it("seller → pickup point → customer, with status, events and notifications at each step", async () => {
    const { seller, owner, operator, customer, product, variant } = await world();
    const order = await buy(customer, owner.point.id, [{ productId: product.id, variantId: variant.id, qty: 2 }]);
    const [f] = await seller.get("/seller/orders");
    expect(f).toMatchObject({ number: order.number, status: "placed", customerName: "Kate Customer", pickupPointName: owner.point.name, total: 200, itemsCount: 2 });
    const fid = f.fulfillmentId;

    // Steps must go in order and only the seller can do them
    await seller.fails("post", `/seller/fulfillments/${fid}/ship`, {}, "transition_invalid", 409);
    await seller.fails("post", `/seller/fulfillments/${fid}/teleport`, {}, "invalid_input", 400);
    await (await openStore()).fails("post", `/seller/fulfillments/${fid}/confirm`, {}, "fulfillment_not_found", 404);

    expect(await seller.post(`/seller/fulfillments/${fid}/confirm`)).toEqual({ status: "confirmed", orderStatus: "confirmed" });
    await seller.post(`/seller/fulfillments/${fid}/pack`);
    expect(await operator.get("/pickup/incoming")).toEqual([]);
    await seller.post(`/seller/fulfillments/${fid}/ship`);
    expect(await notificationTypes(customer)).toEqual(expect.arrayContaining(["order_confirmed", "order_packed", "order_shipped"]));
    expect(await notificationTypes(operator)).toContain("parcel_incoming");
    const so = await seller.get(`/seller/orders/${order.id}`);
    expect(so.events.map((e: any) => e.kind)).toEqual(["placed", "confirm", "pack", "ship"]);

    // Pickup point receives the parcel
    const incoming = await operator.get("/pickup/incoming");
    expect(incoming[0]).toMatchObject({ fulfillmentId: fid, number: order.number, sellerName: seller.store.name, customerName: "Kate Customer", itemsCount: 2, parcelsInOrder: 1 });
    const dash1 = await owner.get("/pickup/dashboard");
    expect(dash1).toMatchObject({ expected: 1, awaiting: 0 });
    await operator.fails("post", "/pickup/receive", { ids: ["f_missing"] }, "nothing_to_receive");
    expect(await operator.post("/pickup/receive", { ids: [fid] })).toBe(1);
    await operator.fails("post", "/pickup/receive", { ids: [fid] }, "nothing_to_receive");

    const ready = await customer.get(`/orders/${order.id}`);
    expect(ready.status).toBe("ready");
    const readyN = (await customer.get("/notifications")).find((n: any) => n.type === "order_ready");
    expect(readyN.params).toMatchObject({ number: order.number, code: ready.pickupCode });

    const awaiting = await operator.get("/pickup/awaiting");
    expect(awaiting[0]).toMatchObject({ orderId: order.id, overdue: false, cell: expect.stringMatching(/^[A-F]-\d+$/) });
    expect(JSON.stringify(awaiting)).not.toContain(ready.pickupCode); // operators never see codes

    // Look-up by code and by number
    await operator.fails("get", "/pickup/lookup?q=", undefined, "enter_code", 400);
    await operator.fails("get", "/pickup/lookup?q=000000", undefined, "code_not_found", 404);
    await operator.fails("get", "/pickup/lookup?q=PL-999999", undefined, "number_not_found", 404);
    expect((await operator.get(`/pickup/lookup?q=${ready.pickupCode}`)).id).toBe(order.id);
    expect((await operator.get(`/pickup/lookup?q=${order.number.toLowerCase()}`)).id).toBe(order.id);
    expect((await operator.get(`/pickup/lookup?q=${order.number.replace("PL-", "")}`)).id).toBe(order.id);
    const elsewhere = await openPoint();
    await elsewhere.fails("get", `/pickup/lookup?q=${ready.pickupCode}`, undefined, "other_pickup_point", 403);
    await elsewhere.fails("post", `/pickup/orders/${order.id}/collect`, {}, "order_not_found", 404);

    // A refused handover is logged but the order stays in storage
    await operator.post(`/pickup/orders/${order.id}/refused`, { note: "Customer forgot ID" });
    expect((await customer.get(`/orders/${order.id}`)).status).toBe("ready");

    // Handover
    expect(await operator.post(`/pickup/orders/${order.id}/collect`)).toBe(order.number);
    await operator.fails("post", `/pickup/orders/${order.id}/collect`, {}, "already_collected", 409);
    const done = await customer.get(`/orders/${order.id}`);
    expect(done.status).toBe("collected");
    expect(await notificationTypes(customer)).toContain("order_collected");
    expect(await notificationTypes(seller)).toContain("order_completed");

    // Stock leaves the warehouse on handover
    const sp = await seller.get(`/seller/products/${product.id}`);
    expect(sp.variants[0].stock).toBe(8);
    expect(sp.reserved[variant.id]).toBe(0);

    const history = await owner.get("/pickup/history");
    expect(history.map((h: any) => h.type)).toEqual(["collected", "cancelled", "received"]);
    expect(history[0]).toMatchObject({ operatorName: "Olga Operator", customerName: "Kate Customer", params: { items: 2, customer: "Kate Customer" } });
    expect(history[1].params).toEqual({ note: "Customer forgot ID" });
    const dash2 = await owner.get("/pickup/dashboard");
    expect(dash2).toMatchObject({ collectedToday: 1, receivedToday: 1, awaiting: 0, capacity: 200 });
    expect(dash2.week.at(-1)).toMatchObject({ received: 1, collected: 1 });
  });

  it("waits for every parcel of a multi-store order before handover", async () => {
    const { seller, owner, operator, customer, product, variant } = await world();
    const other = await openStore();
    const p2 = await createProduct(other);
    const order = await buy(customer, owner.point.id, [{ productId: product.id, variantId: variant.id, qty: 1 }, { productId: p2.id, variantId: p2.variants[0].id, qty: 1 }]);
    await deliver([seller], operator, order.id);
    const partial = await customer.get(`/orders/${order.id}`);
    expect(partial.status).toBe("placed"); // the slowest parcel defines the order status
    await operator.fails("post", `/pickup/orders/${order.id}/collect`, {}, "parcels_missing", 409);
    await deliver([other], operator, order.id, { collect: true });
    expect((await customer.get(`/orders/${order.id}`)).status).toBe("collected");
  });

  it("marks orders overdue after the storage period", async () => {
    const { seller, owner, operator, customer, product, variant } = await world();
    const order = await buy(customer, owner.point.id, [{ productId: product.id, variantId: variant.id, qty: 1 }]);
    await deliver([seller], operator, order.id);
    run("UPDATE orders SET readyAt = ? WHERE id = ?", new Date(Date.now() - 9 * 86400000).toISOString(), order.id);
    const [row] = await operator.get("/pickup/awaiting");
    expect(row.overdue).toBe(true);
    expect((await owner.get("/pickup/dashboard")).overdue).toBe(1);
  });

  it("keeps stock edits above what open orders reserve", async () => {
    const { seller, owner, customer, product, variant } = await world();
    await buy(customer, owner.point.id, [{ productId: product.id, variantId: variant.id, qty: 4 }]);
    const err = await seller.fails("put", `/seller/variants/${variant.id}/stock`, { stock: 3 }, "stock_below_reserved", 409);
    expect(err.params.reserved).toBe(4);
    await seller.fails("post", "/seller/products", { ...(await seller.get(`/seller/products/${product.id}`)).product, id: product.id, variants: [{ options: { color: "Other" }, stock: 1 }] }, "variant_in_open_orders", 409);
  });
});

describe("returns and reviews", () => {
  async function collected() {
    const w = await world();
    const order = await buy(w.customer, w.owner.point.id, [{ productId: w.product.id, variantId: w.variant.id, qty: 2 }]);
    const before = await w.customer.get(`/orders/${order.id}`);
    await w.customer.fails("post", "/reviews", { orderItemId: before.items[0].id, rating: 5, text: "Great lamp, works well" }, "review_not_collected");
    await w.customer.fails("post", "/returns", { orderItemId: before.items[0].id, qty: 1, reason: "size" }, "return_not_collected");
    await deliver([w.seller], w.operator, order.id, { collect: true });
    const view = await w.customer.get(`/orders/${order.id}`);
    return { ...w, order, item: view.items[0] };
  }

  it("reviews once per purchased item and updates the rating", async () => {
    const { customer, product, item } = await collected();
    expect((await customer.get("/reviews/pending")).map((i: any) => i.id)).toEqual([item.id]);
    await customer.fails("post", "/reviews", { orderItemId: item.id, rating: 0, text: "Great lamp, works well" }, "choose_rating");
    await customer.fails("post", "/reviews", { orderItemId: item.id, rating: 5, text: "short" }, "review_too_short");
    await (await signUp()).fails("post", "/reviews", { orderItemId: item.id, rating: 5, text: "Not my purchase at all" }, "item_not_found", 404);
    await customer.post("/reviews", { orderItemId: item.id, rating: 4, text: "Great lamp, works well" });
    await customer.fails("post", "/reviews", { orderItemId: item.id, rating: 5, text: "Great lamp, works well" }, "already_reviewed", 409);
    expect(await customer.get("/reviews/pending")).toEqual([]);
    const p = await customer.get(`/catalog/products/${product.id}`);
    expect(p.reviews[0]).toMatchObject({ rating: 4, authorName: "Kate C.", text: "Great lamp, works well" });
    expect(p.ratingBreakdown).toEqual([0, 0, 0, 1, 0]);
    expect(p.seller.rating).toBe(4);
  });

  it("accept → refund: money back, stock back, commission returned, everyone notified", async () => {
    const { seller, owner, operator, customer, order, item, product, variant } = await collected();
    await customer.fails("post", "/returns", { orderItemId: item.id, qty: 1, reason: "dunno" }, "choose_reason");
    const ret = await customer.post("/returns", { orderItemId: item.id, qty: 5, reason: "damaged", comment: "Cracked shade" });
    expect(ret).toMatchObject({ number: expect.stringMatching(/^RT-\d+$/), qty: 2, amount: 200, status: "requested" });
    await customer.fails("post", "/returns", { orderItemId: item.id, qty: 1, reason: "size" }, "return_exists", 409);
    expect((await customer.get(`/orders/${order.id}`)).status).toBe("return_requested");
    expect((await customer.get("/returns/mine"))[0]).toMatchObject({ id: ret.id, orderNumber: order.number });
    expect((await seller.get("/seller/returns"))[0]).toMatchObject({ id: ret.id, customerName: "Kate Customer" });
    expect(await notificationTypes(customer)).toContain("return_received");
    expect((await seller.get("/notifications")).find((n: any) => n.type === "return_requested_seller").params).toMatchObject({ number: ret.number, reason: "damaged" });
    expect(await notificationTypes(operator)).toContain("return_to_inspect");

    const list = await operator.get("/pickup/returns");
    expect(list[0]).toMatchObject({ id: ret.id, paymentMethod: "Visa •••• 4242", sellerName: seller.store.name });
    expect((await owner.get("/pickup/dashboard")).pendingReturns).toBe(1);

    await operator.fails("post", `/pickup/returns/${ret.id}/refund`, {}, "accept_before_refund", 409);
    expect(await operator.post(`/pickup/returns/${ret.id}/accept`, { note: "Packaging intact" })).toBe("accepted");
    await operator.fails("post", `/pickup/returns/${ret.id}/accept`, {}, "return_processed_already", 409);
    expect(await notificationTypes(customer)).toContain("return_accepted");
    expect(await notificationTypes(seller)).toContain("return_accepted_seller");

    expect(await operator.post(`/pickup/returns/${ret.id}/refund`)).toBe("refunded");
    const view = await customer.get(`/orders/${order.id}`);
    expect(view.status).toBe("refunded");
    expect(view.payment).toMatchObject({ status: "refunded", refundedAmount: 200 });
    expect((await customer.get("/notifications")).find((n: any) => n.type === "return_refunded").params).toMatchObject({ number: ret.number, amount: 200 });
    expect(await notificationTypes(seller)).toContain("return_refunded_seller");
    expect((await seller.get(`/seller/products/${product.id}`)).variants.find((v: any) => v.id === variant.id).stock).toBe(10);

    const fin = await seller.get("/seller/finance");
    expect(fin).toMatchObject({ gross: 200, commission: 0, refunds: 200, net: 0, pending: 0 });
    expect(fin.transactions.map((t: any) => t.type).sort()).toEqual(["commission", "commission_refund", "refund", "sale"]);
    expect((await owner.get("/pickup/history")).map((h: any) => h.type).slice(0, 2)).toEqual(["refunded", "return_accepted"]);
    await (await openPoint()).fails("post", `/pickup/returns/${ret.id}/accept`, {}, "return_not_found", 404);
  });

  it("reject needs a reason and lets the customer try again", async () => {
    const { seller, operator, customer, item } = await collected();
    const ret = await customer.post("/returns", { orderItemId: item.id, qty: 1, reason: "changed_mind" });
    await operator.fails("post", `/pickup/returns/${ret.id}/reject`, {}, "reject_reason_required");
    expect(await operator.post(`/pickup/returns/${ret.id}/reject`, { note: "Signs of use" })).toBe("rejected");
    expect((await customer.get("/notifications")).find((n: any) => n.type === "return_rejected").params.note).toBe("Signs of use");
    expect(await notificationTypes(seller)).toContain("return_rejected_seller");
    expect((await customer.get("/returns/mine"))[0]).toMatchObject({ status: "rejected", decisionNote: "Signs of use" });
    await customer.post("/returns", { orderItemId: item.id, qty: 1, reason: "size" }); // a rejected return does not block a new one
  });

  it("closes the return window after 14 days", async () => {
    const { customer, item } = await collected();
    run("UPDATE fulfillments SET collectedAt = ?", new Date(Date.now() - 15 * 86400000).toISOString());
    const err = await customer.fails("post", "/returns", { orderItemId: item.id, qty: 1, reason: "size" }, "return_window_passed");
    expect(err.params.days).toBe(14);
  });
});

describe("seller dashboard, finance and payouts", () => {
  it("reports real numbers and pays out the balance", async () => {
    const { seller, owner, operator, customer, product, variant } = await world();
    await seller.fails("post", "/seller/payouts", {}, "no_balance");
    const a = await buy(customer, owner.point.id, [{ productId: product.id, variantId: variant.id, qty: 3 }]);
    const b = await buy(customer, owner.point.id, [{ productId: product.id, variantId: variant.id, qty: 1 }]);
    await deliver([seller], operator, a.id, { collect: true });

    const d = await seller.get("/seller/dashboard?range=7d");
    expect(d).toMatchObject({ revenue: 400, orders: 2, completed: 1, pending: 1, needsAction: 1, aov: 200, products: 1 });
    expect(d.statusCounts).toMatchObject({ collected: 1, placed: 1 });
    expect(d.chart).toHaveLength(7);
    expect(d.chart.at(-1)).toMatchObject({ revenue: 400, orders: 2, units: 4 });
    expect(d.bestSellers[0]).toMatchObject({ id: product.id, units: 4, revenue: 400 });
    expect(d.recent.map((r: any) => r.orderId).sort()).toEqual([a.id, b.id].sort());
    expect((await seller.get("/seller/dashboard?range=all")).chart.length).toBeGreaterThanOrEqual(7);
    expect((await seller.get("/seller/dashboard?range=bogus")).chart).toHaveLength(30);

    // Only collected orders reach the ledger
    let fin = await seller.get("/seller/finance");
    expect(fin).toMatchObject({ gross: 300, commission: 30, refunds: 0, net: 270, pending: 270, paidOut: 0, commissionRate: 0.1, payoutBank: "Leumi", payoutAccountLast4: "1234" });
    expect(fin.monthly).toHaveLength(1);
    expect(fin.transactions.find((t: any) => t.type === "commission")).toMatchObject({ amount: -30, rate: 0.1, orderNumber: a.number });

    expect(await seller.post("/seller/payouts")).toBe(270);
    expect((await seller.get("/notifications")).find((n: any) => n.type === "payout_sent").params).toEqual({ amount: 270, last4: "1234" });
    fin = await seller.get("/seller/finance");
    expect(fin).toMatchObject({ pending: 0, paidOut: 270 });
    await seller.fails("post", "/seller/payouts", {}, "no_balance");
  });
});

describe("notifications", () => {
  it("lists, marks read and marks all read for the owner only", async () => {
    const u = await signUp();
    const other = await signUp();
    const [welcome] = await u.get("/notifications");
    await other.post(`/notifications/${welcome.id}/read`); // no effect on someone else's
    expect((await u.get("/notifications"))[0].read).toBe(false);
    await u.post(`/notifications/${welcome.id}/read`);
    expect((await u.get("/notifications"))[0].read).toBe(true);
    await openStore(u);
    expect((await u.get("/notifications")).filter((n: any) => !n.read).length).toBe(1);
    await u.post("/notifications/read-all");
    expect((await u.get("/notifications")).every((n: any) => n.read)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { CARD, buy, client, createProduct, notificationTypes, openPoint, openStore, signUp } from "./helpers.js";

async function world() {
  const seller = await openStore();
  const owner = await openPoint();
  const customer = await signUp("Kate Customer");
  const product = await createProduct(seller, { price: 100, originalPrice: 120 });
  return { seller, owner, customer, product, white: product.variants[0], black: product.variants[1] };
}

describe("cart", () => {
  it("adds, merges, changes and removes lines with stock limits", async () => {
    const { customer: c, product, white, black } = await world();
    await c.fails("post", "/me/cart", { productId: product.id, variantId: white.id, qty: 11 }, "only_left", 400);
    const { id: line } = await c.post("/me/cart", { productId: product.id, variantId: white.id, qty: 2 });
    const again = await c.post("/me/cart", { productId: product.id, variantId: white.id, qty: 3 });
    expect(again.id).toBe(line);
    expect(await c.get("/me/cart/count")).toBe(5);
    const err = await c.fails("post", "/me/cart", { productId: product.id, variantId: white.id, qty: 6 }, "only_left");
    expect(err.params.n).toBe(10);

    let cart = await c.get("/me/cart");
    expect(cart[0]).toMatchObject({ qty: 5, price: 100, originalPrice: 120, available: 10, variantLabel: "White", unavailable: false });
    expect(cart[0].variantChoices).toHaveLength(2);

    await c.fails("patch", `/me/cart/${line}`, { qty: 0 }, "qty_min");
    expect((await c.fails("patch", `/me/cart/${line}`, { qty: 50 }, "only_available")).params.n).toBe(10);
    await c.patch(`/me/cart/${line}`, { qty: 1 });
    // Switching variant clamps to its stock
    await c.patch(`/me/cart/${line}`, { variantId: black.id });
    cart = await c.get("/me/cart");
    expect(cart[0]).toMatchObject({ variantId: black.id, price: 120 });
    await c.fails("patch", `/me/cart/${line}`, { variantId: "v_missing" }, "variant_not_found", 404);

    await c.post("/me/cart/select", { ids: [line], selected: false });
    expect((await c.get("/me/cart"))[0].selected).toBe(false);
    await c.post("/me/cart/remove", { ids: [line] });
    expect(await c.get("/me/cart")).toEqual([]);
    await c.fails("patch", `/me/cart/${line}`, { qty: 1 }, "item_not_found", 404);
    expect(await client().get("/me/cart/count")).toBe(0);
  });

  it("refuses products that cannot be bought", async () => {
    const { seller, customer: c, product, white } = await world();
    await c.fails("post", "/me/cart", { productId: product.id, variantId: "v_missing" }, "variant_not_found");
    await c.fails("post", "/me/cart", { productId: "p_missing", variantId: white.id }, "product_unavailable");
    const empty = await createProduct(seller, { variants: [{ options: {}, stock: 0 }] });
    await c.fails("post", "/me/cart", { productId: empty.id, variantId: empty.variants[0].id }, "variant_out_of_stock");
    await seller.post("/seller/products/status", { ids: [product.id], status: "draft" });
    await c.fails("post", "/me/cart", { productId: product.id, variantId: white.id }, "product_unavailable");
  });

  it("flags cart lines that became unavailable", async () => {
    const { seller, customer: c, product, white } = await world();
    await c.post("/me/cart", { productId: product.id, variantId: white.id, qty: 1 });
    await seller.post("/seller/products/status", { ids: [product.id], status: "archived" });
    expect((await c.get("/me/cart"))[0].unavailable).toBe(true);
  });
});

describe("payment methods", () => {
  it("validates and stores only masked cards", async () => {
    const c = await signUp();
    await c.fails("post", "/me/payment-methods", { ...CARD, number: "4242 4242 4242 4241" }, "invalid_card");
    await c.fails("post", "/me/payment-methods", { ...CARD, name: "" }, "card_name_required");
    await c.fails("post", "/me/payment-methods", { ...CARD, expiry: "13/30" }, "invalid_expiry");
    await c.fails("post", "/me/payment-methods", { ...CARD, expiry: "01/20" }, "card_expired");
    const visa = await c.post("/me/payment-methods", CARD);
    expect(visa.label).toBe("Visa •••• 4242");
    const mc = await c.post("/me/payment-methods", { ...CARD, number: "5555 5555 5555 4444" });
    let list = await c.get("/me/payment-methods");
    expect(list.map((p: any) => [p.brand, p.isDefault])).toEqual([["Visa", true], ["Mastercard", false]]);
    expect(JSON.stringify(list)).not.toContain("4242424242424242");
    await c.put(`/me/payment-methods/${mc.id}/default`);
    list = await c.get("/me/payment-methods");
    expect(list.find((p: any) => p.id === mc.id).isDefault).toBe(true);
    await c.del(`/me/payment-methods/${mc.id}`);
    list = await c.get("/me/payment-methods");
    expect(list).toHaveLength(1);
    expect(list[0].isDefault).toBe(true); // default moves to the remaining card
    await c.fails("delete", `/me/payment-methods/${mc.id}`, undefined, "payment_method_not_found", 404);
    await (await signUp()).fails("put", `/me/payment-methods/${visa.id}/default`, {}, "payment_method_not_found", 404);
  });

  it("saves pickup points and a default", async () => {
    const a = await openPoint();
    const b = await openPoint();
    const c = await signUp();
    const me = await c.put("/me/pickup-points", { saved: [a.point.id, "pp_missing"], defaultId: b.point.id });
    expect(me.savedPickupPointIds.sort()).toEqual([a.point.id, b.point.id].sort());
    expect(me.defaultPickupPointId).toBe(b.point.id);
  });
});

describe("checkout", () => {
  it("places an order, reserves stock, charges the card and notifies the seller", async () => {
    const { seller, owner, customer: c, product, white } = await world();
    await c.post("/me/cart", { productId: product.id, variantId: white.id, qty: 2 });
    const order = await c.post("/orders/checkout", { pickupPointId: owner.point.id, newCard: CARD });
    expect(order.number).toMatch(/^PL-\d+$/);

    const view = await c.get(`/orders/${order.id}`);
    expect(view).toMatchObject({ status: "placed", total: 200, subtotal: 240, discount: 40, itemsCount: 2 });
    expect(view.pickupCode).toMatch(/^[1-9]\d{5}$/);
    expect(view.payment).toMatchObject({ amount: 200, status: "paid", methodLabel: "Visa •••• 4242" });
    expect(view.events[0]).toMatchObject({ kind: "placed", params: { method: "Visa •••• 4242" } });
    expect(await c.get("/me/cart")).toEqual([]);
    expect((await c.get("/orders/mine")).map((o: any) => o.id)).toEqual([order.id]);
    expect((await c.get("/auth/me")).defaultPickupPointId).toBe(owner.point.id);

    const sp = await seller.get(`/seller/products/${product.id}`);
    expect(sp.reserved[white.id]).toBe(2);
    expect((await client().get(`/catalog/products/${product.id}`)).variants[0].available).toBe(8);
    const n = (await seller.get("/notifications")).find((x: any) => x.type === "order_new");
    expect(n.params).toMatchObject({ number: order.number, count: 2, amount: 200 });

    // Other people cannot see the order
    await (await signUp()).fails("get", `/orders/${order.id}`, undefined, "order_not_found", 404);
  });

  it("splits a multi-store order into one parcel per store", async () => {
    const { seller, owner, customer: c, product, white } = await world();
    const other = await openStore();
    const p2 = await createProduct(other, { price: 50, originalPrice: 0 });
    const order = await buy(c, owner.point.id, [{ productId: product.id, variantId: white.id, qty: 1 }, { productId: p2.id, variantId: p2.variants[0].id, qty: 3 }]);
    const view = await c.get(`/orders/${order.id}`);
    expect(view.fulfillments).toHaveLength(2);
    expect(view.total).toBe(250);
    // Each store sees only its own parcel
    const mine = await seller.get(`/seller/orders/${order.id}`);
    expect(mine.items.every((i: any) => i.productId === product.id)).toBe(true);
    expect((await other.get("/seller/orders"))[0]).toMatchObject({ total: 150, itemsCount: 3 });
  });

  it("supports buy-now, saved cards and ordering only selected lines", async () => {
    const { owner, customer: c, product, white, black } = await world();
    const pm = await c.post("/me/payment-methods", CARD);
    const a = await c.post("/me/cart", { productId: product.id, variantId: white.id, qty: 1 });
    await c.post("/me/cart", { productId: product.id, variantId: black.id, qty: 1 });
    await c.post("/orders/checkout", { pickupPointId: owner.point.id, paymentMethodId: pm.id, lineIds: [a.id] });
    expect((await c.get("/me/cart")).map((l: any) => l.variantId)).toEqual([black.id]);
    const bn = await c.post("/orders/checkout", { pickupPointId: owner.point.id, paymentMethodId: pm.id, buyNow: { productId: product.id, variantId: white.id, qty: 1 } });
    expect((await c.get(`/orders/${bn.id}`)).itemsCount).toBe(1);
    expect(await c.get("/me/cart")).toHaveLength(1); // buy-now leaves the cart alone
  });

  it("validates checkout input", async () => {
    const { seller, owner, customer: c, product, white } = await world();
    const line = await c.post("/me/cart", { productId: product.id, variantId: white.id, qty: 1 });
    await c.fails("post", "/orders/checkout", { newCard: CARD }, "choose_pickup_point");
    await c.fails("post", "/orders/checkout", { pickupPointId: "pp_missing", newCard: CARD }, "choose_pickup_point");
    await c.fails("post", "/orders/checkout", { pickupPointId: owner.point.id }, "choose_payment_method");
    await c.fails("post", "/orders/checkout", { pickupPointId: owner.point.id, paymentMethodId: "pm_other" }, "choose_payment_method");
    await c.fails("post", "/orders/checkout", { pickupPointId: owner.point.id, newCard: { ...CARD, number: "1234" } }, "invalid_card");
    await c.fails("post", "/orders/checkout", { pickupPointId: owner.point.id, newCard: { ...CARD, cvc: "1" } }, "invalid_cvc");
    await c.fails("post", "/orders/checkout", { pickupPointId: owner.point.id, newCard: CARD, lineIds: ["ci_other"] }, "nothing_to_order");

    await owner.put("/pickup/point-status", { status: "paused" });
    await c.fails("post", "/orders/checkout", { pickupPointId: owner.point.id, newCard: CARD }, "choose_pickup_point");
    await owner.put("/pickup/point-status", { status: "active" });

    await seller.post("/seller/products/status", { ids: [product.id], status: "draft" });
    const gone = await c.fails("post", "/orders/checkout", { pickupPointId: owner.point.id, newCard: CARD }, "product_gone");
    expect(gone.params.title).toBeTruthy();
    await seller.post("/seller/products/status", { ids: [product.id], status: "published" });

    // Someone else buys the stock first
    await c.patch(`/me/cart/${line.id}`, { qty: 10 });
    const rival = await signUp();
    await buy(rival, owner.point.id, [{ productId: product.id, variantId: white.id, qty: 4 }]);
    const short = await c.fails("post", "/orders/checkout", { pickupPointId: owner.point.id, newCard: CARD }, "product_only", 409);
    expect(short.params).toMatchObject({ n: 6 });
    await buy(rival, owner.point.id, [{ productId: product.id, variantId: white.id, qty: 6 }]);
    await c.fails("post", "/orders/checkout", { pickupPointId: owner.point.id, newCard: CARD }, "product_sold_out", 409);
  });

  it("warns the seller when stock runs low or out", async () => {
    const { seller, owner, customer: c, product, black } = await world();
    await buy(c, owner.point.id, [{ productId: product.id, variantId: black.id, qty: 1 }]);
    const low = (await seller.get("/notifications")).find((n: any) => n.type === "low_stock");
    expect(low.params).toMatchObject({ title: expect.any(String), variant: "Black", available: 2 });
    await buy(c, owner.point.id, [{ productId: product.id, variantId: black.id, qty: 2 }]);
    expect(await notificationTypes(seller)).toContain("out_of_stock");
    expect((await seller.get("/seller/dashboard")).lowStock[0]).toMatchObject({ variant: "Black", available: 0 });
  });
});

describe("cancellation", () => {
  it("customer cancels before shipping: stock released, money refunded, seller notified", async () => {
    const { seller, owner, customer: c, product, white } = await world();
    const order = await buy(c, owner.point.id, [{ productId: product.id, variantId: white.id, qty: 3 }]);
    await c.fails("post", `/orders/${order.id}/cancel`, { reason: "bored" }, "invalid_input");
    await c.post(`/orders/${order.id}/cancel`, { reason: "changed_mind" });
    const view = await c.get(`/orders/${order.id}`);
    expect(view).toMatchObject({ status: "cancelled", cancelReason: "changed_mind" });
    expect(view.payment).toMatchObject({ status: "refunded", refundedAmount: 300 });
    expect((await seller.get(`/seller/products/${product.id}`)).reserved[white.id]).toBe(0);
    const n = (await seller.get("/notifications")).find((x: any) => x.type === "order_cancelled_by_customer");
    expect(n.params).toMatchObject({ number: order.number, reason: "changed_mind" });
    await c.fails("post", `/orders/${order.id}/cancel`, { reason: "changed_mind" }, "transition_invalid", 409);
  });

  it("cannot cancel after the parcel was shipped", async () => {
    const { seller, owner, customer: c, product, white } = await world();
    const order = await buy(c, owner.point.id, [{ productId: product.id, variantId: white.id, qty: 1 }]);
    const [f] = await seller.get("/seller/orders");
    for (const a of ["confirm", "pack", "ship"]) await seller.post(`/seller/fulfillments/${f.fulfillmentId}/${a}`);
    await c.fails("post", `/orders/${order.id}/cancel`, { reason: "changed_mind" }, "already_shipped");
  });

  it("seller cancels with a reason and the customer is refunded", async () => {
    const { seller, owner, customer: c, product, white } = await world();
    const order = await buy(c, owner.point.id, [{ productId: product.id, variantId: white.id, qty: 1 }]);
    const [f] = await seller.get("/seller/orders");
    await seller.fails("post", `/seller/fulfillments/${f.fulfillmentId}/cancel`, {}, "choose_reason");
    expect(await seller.post(`/seller/fulfillments/${f.fulfillmentId}/cancel`, { reason: "cannot_ship" })).toEqual({ status: "cancelled", orderStatus: "cancelled" });
    const n = (await c.get("/notifications")).find((x: any) => x.type === "order_cancelled_by_seller");
    expect(n.params).toMatchObject({ number: order.number, reason: "cannot_ship", seller: seller.store.name });
    expect((await c.get(`/orders/${order.id}`)).payment.status).toBe("refunded");
  });
});

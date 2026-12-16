import { expect, test } from "@playwright/test";
import { L, admin, expectNoErrors, lf, newActor, pointViaApi, uniq } from "./support";

/**
 * The main path through the marketplace: a store applies with documents, the admin reviews and approves it,
 * the store lists a product, a shopper finds it (even with a typo) and buys it, and it reaches the pickup point.
 */
test("store applies, admin approves, shopper buys", async ({ browser }) => {
  const owner = await newActor(browser, "Anna Nordman");
  const boss = await admin(browser);
  const S = owner.page;

  await test.step("store owner fills in the application with a document", async () => {
    await S.goto("/seller/onboarding");
    await S.getByRole("button", { name: L["onboarding.storeOnboarding.startRegistration"] }).click();
    const storeName = uniq("Studio Nord ");
    await S.fill("#s-name", storeName);
    await S.fill("#s-desc", "Lamps and decor for the home");
    await S.getByRole("button", { name: L["categories.homeInterior"] }).click();
    await S.fill("#s-city", "Tel Aviv");
    await S.fill("#s-email", "hello@nord.test");
    await S.fill("#s-phone", "+972 50 123 4567");
    await S.getByRole("button", { name: L["onboarding.storeOnboarding.saveContinue"] }).click();

    await S.fill("#b-legal", "Anna Nordman");
    await S.fill("#b-tax", "123456789");
    await S.fill("#b-addr", "Allenby 10, Tel Aviv");
    // Documents are required for review
    await S.getByRole("button", { name: L["onboarding.storeOnboarding.saveContinue"] }).click();
    await expect(S.getByText(L["errors.documents_required"])).toBeVisible();
    await S.setInputFiles("#docs-input", { name: "registration.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% e2e\n") });
    await expect(S.getByText("registration.pdf")).toBeVisible();
    await S.getByRole("button", { name: L["onboarding.storeOnboarding.saveContinue"] }).click();

    await S.fill("#sh-addr", "Herzl 5, Tel Aviv");
    await S.getByRole("button", { name: L["onboarding.storeOnboarding.saveContinue"] }).click();
    await S.fill("#p-holder", "Anna Nordman");
    await S.fill("#p-bank", "Leumi");
    await S.fill("#p-acc", "12-345-67891234");
    await S.getByRole("button", { name: L["onboarding.storeOnboarding.saveContinue"] }).click();

    await S.locator("main button[role=checkbox]").click();
    await S.getByRole("button", { name: L["review.submitForReview"] }).click();
    await expect(S.getByText(L["review.sentTitle"])).toBeVisible();
    // Not live yet: the seller dashboard sends them back to the application
    await S.goto("/seller");
    await expect(S).toHaveURL(/\/seller\/onboarding/);
  });

  const store = await owner.api.get("/seller/store");
  expect(store.status).toBe("pending_review");

  await test.step("admin asks for changes, the store fixes and resubmits", async () => {
    const A = boss.page;
    await A.goto("/admin/stores");
    await A.getByRole("link", { name: store.name }).click();
    await expect(A.getByText("registration.pdf")).toBeVisible();
    await A.getByRole("button", { name: L["admin.requestChanges"] }).click();
    await A.getByRole("dialog").locator("textarea").fill("Please upload a clearer scan of the registration");
    await A.getByRole("dialog").getByRole("button", { name: L["admin.sendBack"] }).click();
    await expect(A.getByText(L["admin.sentBack"])).toBeVisible();

    await S.goto("/seller/onboarding");
    await expect(S.getByText("Please upload a clearer scan of the registration")).toBeVisible();
    // Back to the business step from the step list
    await S.getByRole("button", { name: L["onboarding.storeOnboarding.business"] }).click();
    await S.setInputFiles("#docs-input", { name: "registration-clear.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% clearer\n") });
    await expect(S.getByText("registration-clear.pdf")).toBeVisible();
    const next = () => S.getByRole("button", { name: L["onboarding.storeOnboarding.saveContinue"] }).click();
    await next();
    await expect(S.locator("#sh-addr")).toBeVisible();
    await next();
    await expect(S.locator("#p-holder")).toBeVisible();
    await next();
    await S.locator("main button[role=checkbox]").click();
    await S.getByRole("button", { name: L["review.submitForReview"] }).click();
    await expect(S.getByText(L["review.sentTitle"])).toBeVisible();
  });

  await test.step("admin approves the store", async () => {
    const A = boss.page;
    await A.goto(`/admin/stores/${store.id}`);
    await A.getByRole("button", { name: L["admin.approve"] }).click();
    await expect(A.getByText(L["admin.approved"])).toBeVisible();
    await S.goto("/seller");
    await expect(S).toHaveURL(/\/seller$/);
  });

  const title = uniq("Nimbus desk lamp ");
  await test.step("store lists a product", async () => {
    await S.goto("/seller/products/new");
    await S.fill("#t", title);
    await S.fill("#d", "A desk lamp with wireless charging and a dimmer.");
    await S.fill("#pr", "79");
    await S.fill("#op", "99");
    await S.getByRole("button", { name: L["seller.productEditor.publishProduct"] }).first().click();
    await expect(S).toHaveURL(/\/seller\/products(\?|$)/);
  });

  const pointOwner = await newActor(browser, "Petr Point");
  const point = await pointViaApi(pointOwner, boss);
  const shopper = await newActor(browser, "Katya Shopper");
  const C = shopper.page;

  await test.step("shopper finds it with a typo and buys it", async () => {
    await C.goto(`/catalog?q=${encodeURIComponent("nimbsu lamp")}`);
    await expect(C.getByText(lf("customer.catalog.fuzzyNotice", { q: "nimbsu lamp" }))).toBeVisible();
    await C.getByRole("link", { name: title }).first().click();
    await expect(C.getByRole("heading", { name: title })).toBeVisible();
    await expect(C).toHaveTitle(new RegExp(title));
    await C.getByRole("button", { name: L["customer.product.addCart"] }).first().click();
    await C.goto("/cart");
    await C.getByRole("button", { name: L["customer.cart.proceedCheckout"] }).click();
    await C.getByText(point.name).first().click();
    await C.getByRole("radio", { name: L["customer.checkout.newCard"] }).click().catch(() => {});
    await C.fill("#cn", "4242 4242 4242 4242");
    await C.fill("#nm", "KATYA S");
    await C.fill("#ex", "1230");
    await C.fill("#cv", "123");
    await C.getByRole("button", { name: /^Pay / }).click();
    await expect(C).toHaveURL(/order-success/);
  });

  const orderId = C.url().split("/").pop()!;
  await test.step("store ships, pickup point receives, shopper sees the pickup code", async () => {
    await S.goto(`/seller/orders/${orderId}`);
    await S.getByRole("button", { name: L["seller.actions.confirmOrder"] }).click();
    await S.getByRole("button", { name: L["seller.actions.markPacked"] }).click();
    await S.getByRole("button", { name: L["seller.actions.shipPickupPoint"] }).first().click();
    await expect(S.getByRole("button", { name: L["seller.actions.shipPickupPoint"] })).toHaveCount(0);
    const incoming = (await pointOwner.api.get("/pickup/incoming")).filter((r: { orderId: string }) => r.orderId === orderId);
    await pointOwner.api.post("/pickup/receive", { ids: incoming.map((r: { fulfillmentId: string }) => r.fulfillmentId) });
    await C.goto(`/account/orders/${orderId}`);
    await expect(C.locator("p.font-mono").first()).toHaveText(/\d{4,}/);
  });

  expectNoErrors(owner, boss, shopper);
});

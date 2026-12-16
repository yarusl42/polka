import { expect, test } from "@playwright/test";
import { L, admin, expectNoErrors, newActor, orderViaApi, productViaApi, storeViaApi, uniq } from "./support";

/** A pickup point applies with documents, is approved, adds an operator, receives a parcel and hands it over. */
test("pickup point applies, is approved and hands over an order", async ({ browser }) => {
  const boss = await admin(browser);
  const owner = await newActor(browser, "Petr Point");
  const P = owner.page;
  const pointName = uniq("Dizengoff ");

  await test.step("owner fills in the application with a document", async () => {
    await P.goto("/pickup/onboarding");
    await P.getByRole("button", { name: L["onboarding.pointOnboarding.startRegistration"] }).click();
    await P.fill("#l-name", pointName);
    await P.fill("#l-city", "Tel Aviv");
    await P.fill("#l-addr", "Dizengoff 100");
    await P.fill("#l-phone", "+972 3 555 1234");
    await P.getByRole("button", { name: L["onboarding.pointOnboarding.saveContinue"] }).click();
    await expect(P.locator("#l-name")).toHaveCount(0); // on to opening hours
    await P.getByRole("button", { name: L["onboarding.pointOnboarding.saveContinue"] }).click();
    await P.fill("#p-legal", "Petr Ltd");
    await P.fill("#p-tax", "515123456");
    await P.setInputFiles("#docs-input", { name: "lease.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% lease\n") });
    await expect(P.getByText("lease.pdf")).toBeVisible();
    await P.fill("#p-holder", "Petr Ltd");
    await P.fill("#p-bank", "Hapoalim");
    await P.fill("#p-acc", "123456789");
    await P.getByRole("button", { name: L["onboarding.pointOnboarding.saveContinue"] }).click();
    await P.locator("main button[role=checkbox]").click();
    await P.getByRole("button", { name: L["review.submitForReview"] }).click();
    await expect(P.getByText(L["review.sentTitle"])).toBeVisible();
  });

  await test.step("admin approves the point", async () => {
    const A = boss.page;
    await A.goto("/admin/points");
    await A.getByRole("link", { name: pointName }).click();
    await expect(A.getByText("lease.pdf")).toBeVisible();
    await A.getByRole("button", { name: L["admin.approve"] }).click();
    await expect(A.getByText(L["admin.approved"])).toBeVisible();
  });

  const { id: pointId, inviteCode } = await owner.api.get("/pickup/point");
  const operator = await newActor(browser, "Olya Operator");
  const O = operator.page;
  await test.step("an operator joins with the invite code", async () => {
    await O.goto("/pickup/join");
    await O.fill("#code", inviteCode);
    await O.getByRole("button", { name: L["onboarding.pointOnboarding.join"] }).click();
    await expect(O).toHaveURL(/\/pickup$/);
  });

  const seller = await newActor(browser, "Sid Seller");
  await storeViaApi(seller, { approveWith: boss });
  const product = await productViaApi(seller);
  const shopper = await newActor(browser, "Kim Shopper");
  const order = await orderViaApi(shopper, pointId, product);
  const parcels = (await seller.api.get("/seller/orders")).filter((f: { orderId: string }) => f.orderId === order.id);
  for (const f of parcels) for (const step of ["confirm", "pack", "ship"]) await seller.api.post(`/seller/fulfillments/${f.fulfillmentId}/${step}`);

  await test.step("operator receives the parcel and hands it over with the shopper's code", async () => {
    await O.goto("/pickup/incoming");
    await O.getByRole("button", { name: L["pickup.incoming.receive"], exact: true }).first().click();
    await shopper.page.goto(`/account/orders/${order.id}`);
    const code = (await shopper.page.locator("p.font-mono").first().textContent())!.trim();
    await O.goto("/pickup/issue");
    await O.fill("#code", code);
    await O.getByRole("button", { name: L["pickup.issue.confirmHandover"] }).first().click();
    await O.getByRole("alertdialog").getByRole("button", { name: L["pickup.issue.confirmHandover"] }).click();
    await expect.poll(async () => (await shopper.api.get(`/orders/${order.id}`)).status).toBe("collected");
  });

  expectNoErrors(owner, boss, operator, shopper);
});

import { expect, test } from "@playwright/test";
import { L, admin, expectNoErrors, newActor, productViaApi, storeViaApi } from "./support";
import { PASSWORD } from "./constants";

/** Shoppers report listings; the admin hides products, blocks accounts and changes the commission. */
test("admin acts on a report, blocks a user and sets a store's commission", async ({ browser }) => {
  const boss = await admin(browser);
  const seller = await newActor(browser, "Mia Seller");
  const store = await storeViaApi(seller, { approveWith: boss });
  const product = await productViaApi(seller, { title: `Replica watch ${Date.now().toString(36)}` });
  const shopper = await newActor(browser, "Rita Reporter");
  const A = boss.page;
  const C = shopper.page;

  await test.step("shopper reports the product", async () => {
    await C.goto(`/product/${product.id}`);
    await C.getByRole("button", { name: L["report.reportProduct"] }).click();
    const dialog = C.getByRole("dialog");
    await dialog.locator("#report-reason").click();
    await C.getByRole("option", { name: L["report.reason.counterfeit"] }).click();
    await dialog.locator("#report-comment").fill("Looks like a fake brand.");
    await dialog.getByRole("button", { name: L["report.send"] }).click();
    await expect(C.getByText(L["report.thanks"])).toBeVisible();
  });

  await test.step("admin hides the product from the report", async () => {
    await A.goto("/admin/moderation");
    const report = A.getByRole("listitem").filter({ hasText: product.title });
    await expect(report.getByText("Looks like a fake brand.")).toBeVisible();
    await report.getByRole("button", { name: L["admin.blockProduct"] }).click();
    await A.getByRole("dialog").locator("#admin-note").fill("Counterfeit branded goods are not allowed.");
    await A.getByRole("dialog").getByRole("button", { name: L["admin.block"] }).click();
    await expect(A.getByText(L["admin.productBlocked"])).toBeVisible();
  });

  await test.step("the product leaves the catalog and the seller sees why", async () => {
    await C.goto(`/catalog?q=${encodeURIComponent(product.title)}`);
    await expect(C.getByRole("link", { name: product.title })).toHaveCount(0);
    await seller.page.goto(`/seller/products/${product.id}`);
    await expect(seller.page.getByText(L["moderation.blockedByPolka"])).toBeVisible();
    await expect(seller.page.getByText("Counterfeit branded goods are not allowed.")).toBeVisible();
  });

  await test.step("admin sets a custom commission for the store", async () => {
    await A.goto(`/admin/stores/${store.id}`);
    await A.locator("#store-commission").fill("7.5");
    await A.getByRole("button", { name: L["admin.save"] }).click();
    await expect(A.getByText(L["admin.commissionSaved"])).toBeVisible();
    expect((await seller.api.get("/seller/store")).commissionRate).toBeCloseTo(0.075, 5);
  });

  await test.step("admin blocks the shopper, who is signed out and can't sign in", async () => {
    await A.goto("/admin/users");
    await A.getByRole("searchbox").or(A.getByLabel(L["admin.searchUsers"])).first().fill(shopper.email);
    const row = A.getByRole("row").filter({ hasText: shopper.email });
    await row.getByRole("button", { name: L["admin.block"] }).click();
    await A.getByRole("dialog").locator("#admin-note").fill("Repeated abusive messages.");
    await A.getByRole("dialog").getByRole("button", { name: L["admin.block"] }).click();
    await expect(A.getByText(L["admin.userBlocked"])).toBeVisible();

    await C.goto("/account/orders");
    await expect(C).toHaveURL(/\/login/);
    await C.locator("#email").fill(shopper.email);
    await C.locator("#password").fill(PASSWORD);
    await C.locator("form button[type=submit]").click();
    await expect(C.getByText(L["errors.account_blocked"].split("{")[0].trim().slice(0, 30))).toBeVisible();
  });

  expectNoErrors(seller, boss);
});

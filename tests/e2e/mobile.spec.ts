import { expect, test } from "@playwright/test";
import { L, admin, expectNoErrors, newActor, productViaApi, storeViaApi } from "./support";

/** The shopper path on a phone-sized screen. */
test("shopper browses, searches and adds to cart on a phone", async ({ browser }) => {
  const boss = await admin(browser);
  const seller = await newActor(browser, "Noa Seller");
  await storeViaApi(seller, { approveWith: boss });
  const product = await productViaApi(seller, { title: `Ceramic mug ${Date.now().toString(36)}` });

  const shopper = await newActor(browser, "Phone Shopper");
  const P = shopper.page;
  await P.goto("/");
  await P.goto(`/catalog?q=${encodeURIComponent("ceramik mug")}`);
  await expect(P.getByRole("link", { name: product.title }).first()).toBeVisible();
  await P.getByRole("button", { name: L["customer.catalog.filters"] }).click();
  await expect(P.getByRole("dialog")).toBeVisible();
  await P.keyboard.press("Escape");

  await P.getByRole("link", { name: product.title }).first().click();
  await P.getByRole("button", { name: L["customer.product.addCart"] }).first().click();
  await P.goto("/cart");
  await expect(P.getByText(product.title).first()).toBeVisible();

  await P.goto("/account/messages");
  await expect(P.getByText(L["msg.emptyCustomer"])).toBeVisible();
  expectNoErrors(shopper);
});

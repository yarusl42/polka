import { expect, test } from "@playwright/test";
import { L, admin, deliverViaApi, expectNoErrors, newActor, orderViaApi, pointViaApi, productViaApi, storeViaApi } from "./support";

/** Shoppers talk to stores, open disputes that the admin resolves with a refund, and reach support. */
test("shopper asks a store, opens a dispute and gets a refund", async ({ browser }) => {
  const boss = await admin(browser);
  const seller = await newActor(browser, "Sam Seller");
  await storeViaApi(seller, { approveWith: boss });
  const product = await productViaApi(seller, { price: 150 });
  const pointOwner = await newActor(browser, "Pia Point");
  const point = await pointViaApi(pointOwner, boss);
  const shopper = await newActor(browser, "Dana Shopper");
  const C = shopper.page;
  const S = seller.page;
  const A = boss.page;

  await test.step("shopper asks the store from the product page", async () => {
    await C.goto(`/product/${product.id}`);
    await C.getByRole("button", { name: L["msg.askStore"] }).click();
    await C.getByRole("dialog").locator("#contact-body").fill("Does it come with a warm white bulb?");
    await C.getByRole("dialog").getByRole("button", { name: L["msg.send"] }).click();
    await expect(C).toHaveURL(/\/account\/messages\/.+/);
    await expect(C.getByText("Does it come with a warm white bulb?", { exact: true })).toBeVisible();
  });

  await test.step("store replies from its inbox", async () => {
    await S.goto("/seller/messages");
    await S.getByRole("link", { name: new RegExp(product.title) }).click();
    await expect(S.getByText("Does it come with a warm white bulb?", { exact: true })).toBeVisible();
    await S.locator("#msg-body").fill("Yes, 2700K warm white is included.");
    await S.getByRole("button", { name: L["msg.send"] }).click();
    await expect(S.getByText("Yes, 2700K warm white is included.", { exact: true })).toBeVisible();
  });

  await test.step("shopper sees the reply", async () => {
    await C.reload();
    await expect(C.getByText("Yes, 2700K warm white is included.", { exact: true })).toBeVisible();
  });

  const order = await orderViaApi(shopper, point.id, product);
  await deliverViaApi(seller, pointOwner, order.id, { collect: true });

  await test.step("shopper opens a dispute on the order", async () => {
    await C.goto(`/account/orders/${order.id}`);
    await C.getByRole("button", { name: L["msg.openDispute"] }).click();
    const dialog = C.getByRole("dialog");
    await dialog.locator("#dispute-reason").click();
    await C.getByRole("option", { name: L["msg.reason.damaged"] }).click();
    await dialog.locator("#dispute-body").fill("The lamp arrived with a cracked base.");
    await dialog.getByRole("button", { name: L["msg.openDispute"] }).click();
    await expect(C).toHaveURL(/\/account\/messages\/.+/);
    await expect(C.getByText("The lamp arrived with a cracked base.", { exact: true })).toBeVisible();
  });

  await test.step("admin refunds part of the order", async () => {
    await A.goto("/admin/disputes");
    await A.getByRole("link", { name: new RegExp(order.number) }).first().click();
    await expect(A.getByText("The lamp arrived with a cracked base.", { exact: true })).toBeVisible();
    await A.locator("#refund-amount").fill("50");
    await A.locator("#resolve-note").fill("Partial refund for the cracked base.");
    await A.getByRole("button", { name: L["msg.saveDecision"] }).click();
    await expect(A.getByText(L["msg.disputeResolved"])).toBeVisible();
  });

  await test.step("shopper sees the decision and the refund", async () => {
    await C.reload();
    await expect(C.getByText("Partial refund for the cracked base.", { exact: true }).first()).toBeVisible();
    const orderView = await shopper.api.get(`/orders/${order.id}`);
    expect(JSON.stringify(orderView)).toContain("50");
    await C.getByRole("button", { name: /Notifications/ }).click();
    await expect(C.getByText(new RegExp(L["notify.disputeRefunded"].replace("{number}", ".+")))).toBeVisible();
  });

  await test.step("seller sees the refund in finance", async () => {
    await S.goto("/seller/finance");
    await expect(S.getByText(L["seller.finance.disputeRefund"]).first()).toBeVisible();
  });

  await test.step("shopper writes to support and the admin answers", async () => {
    await C.goto("/account/messages");
    await C.getByRole("button", { name: L["msg.writeSupport"] }).click();
    await C.locator("#support-subject").fill("Change my email");
    await C.locator("#support-body").fill("Please change the email on my account.");
    await C.getByRole("dialog").getByRole("button", { name: L["msg.send"] }).click();
    await expect(C.getByText("Please change the email on my account.", { exact: true })).toBeVisible();
    await A.goto("/admin/support");
    await A.getByRole("link", { name: /Change my email/ }).click();
    await A.locator("#msg-body").fill("Done, check your inbox.");
    await A.getByRole("button", { name: L["msg.send"] }).click();
    await C.reload();
    await expect(C.getByText("Done, check your inbox.", { exact: true })).toBeVisible();
  });

  expectNoErrors(shopper, seller, boss);
});

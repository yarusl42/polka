import { expect, test } from "@playwright/test";
import { L, admin, expectNoErrors, lf, newActor, storeViaApi } from "./support";

/** A store owner invites staff with a code; staff work in the store without finance access; the owner removes them. */
test("store owner adds and removes staff", async ({ browser }) => {
  const boss = await admin(browser);
  const owner = await newActor(browser, "Olga Owner");
  const store = await storeViaApi(owner, { approveWith: boss });
  const staff = await newActor(browser, "Tom Staff");
  const O = owner.page;
  const T = staff.page;

  const { inviteCode } = await owner.api.get("/seller/store");
  await test.step("owner sees the invite code on the team page", async () => {
    await O.goto("/seller/team");
    await expect(O.getByText(inviteCode).first()).toBeVisible();
  });

  await test.step("staff joins with the code", async () => {
    await T.goto("/seller/join");
    await T.locator("#store-code").fill("WRONG1");
    await T.getByRole("button", { name: L["team.join"] }).click();
    await expect(T.getByText(L["errors.invalid_invite"]).first()).toBeVisible();
    await T.locator("#store-code").fill(inviteCode);
    await T.getByRole("button", { name: L["team.join"] }).click();
    await expect(T).toHaveURL(/\/seller$/);
    await expect(T.getByText(lf("team.joined", { name: store.name }))).toBeVisible();
  });

  await test.step("staff can work with products and messages but not finance", async () => {
    const nav = T.getByRole("navigation", { name: /Seller/ });
    await expect(nav.getByRole("link", { name: L["layouts.sellerLayout.products"] })).toBeVisible();
    await expect(nav.getByRole("link", { name: L["msg.messages"] })).toBeVisible();
    await expect(nav.getByRole("link", { name: L["layouts.sellerLayout.finance"] })).toHaveCount(0);
    const r = await staff.context.request.get("/api/seller/finance", { headers: { "x-requested-with": "polka" } });
    expect(r.status()).toBe(403);
  });

  await test.step("owner removes the staff member", async () => {
    await O.reload();
    await expect(O.getByText(staff.name)).toBeVisible();
    await O.getByRole("button", { name: lf("team.remove", { name: staff.name }) }).click();
    await O.getByRole("alertdialog").getByRole("button", { name: L["team.removeConfirm"] }).click();
    await expect(O.getByText(lf("team.removed", { name: staff.name }))).toBeVisible();
    await T.goto("/seller");
    await expect(T).not.toHaveURL(/\/seller$/);
  });

  expectNoErrors(owner, staff);
});

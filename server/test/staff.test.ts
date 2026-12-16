import { describe, expect, it } from "vitest";
import { BUSINESS, PAYOUTS, STORE, buy, createProduct, deliver, notificationTypes, openPoint, openStore, signUp } from "./helpers.js";

describe("store staff", () => {
  it("joins with the owner's invite code, works on products and orders, but not on settings or money", async () => {
    const owner = await openStore();
    expect(owner.store.inviteCode).toMatch(/^[A-Z0-9]{8}$/);
    const staff = await signUp("Sam Staff");
    await staff.fails("post", "/seller/join", { code: "NOPE1234" }, "invalid_invite", 404);
    const joined = await staff.post("/seller/join", { code: owner.store.inviteCode.toLowerCase() });
    expect(joined).toMatchObject({ id: owner.store.id, role: "staff", status: "active" });
    // Staff do not see legal, payout or invite details
    for (const k of ["taxId", "legalName", "payoutAccountLast4", "inviteCode"]) expect(joined[k]).toBeUndefined();
    expect(joined.documents).toEqual([]);
    expect((await staff.get("/auth/me")).store).toMatchObject({ id: owner.store.id, role: "staff" });
    const n = (await owner.get("/notifications")).find((x: any) => x.type === "staff_joined");
    expect(n.params).toMatchObject({ name: "Sam Staff", store: owner.store.name });
    await staff.fails("post", "/seller/join", { code: owner.store.inviteCode }, "already_member", 409);

    // Products and orders
    const p = await createProduct(staff, { price: 80, originalPrice: 0 });
    expect((await owner.get("/seller/products")).map((x: any) => x.id)).toContain(p.id);
    const pt = await openPoint();
    const c = await signUp();
    const order = await buy(c, pt.point.id, [{ productId: p.id, variantId: p.variants[0].id, qty: 1 }]);
    await deliver([staff], pt, order.id);
    expect((await owner.get(`/seller/orders/${order.id}`)).status).toBe("ready");

    // Owner-only areas
    await staff.fails("put", "/seller/store/store", STORE(), "owner_only", 403);
    await staff.fails("put", "/seller/store/business", BUSINESS, "owner_only", 403);
    await staff.fails("put", "/seller/store/payouts", PAYOUTS, "owner_only", 403);
    await staff.fails("get", "/seller/finance", undefined, "owner_only", 403);
    await staff.fails("post", "/seller/payouts", {}, "owner_only", 403);
    await staff.fails("post", "/seller/invite-code", {}, "owner_only", 403);
    await staff.fails("delete", `/seller/members/${owner.user.id}`, undefined, "owner_only", 403);
    await staff.fails("delete", "/seller/store", undefined, "cannot_delete_active", 409);

    // Team list and rotation of the code
    const members = await staff.get("/seller/members");
    expect(members.map((m: any) => [m.name, m.role])).toEqual([["Seller Person", "owner"], ["Sam Staff", "staff"]]);
    const { inviteCode } = await owner.post("/seller/invite-code");
    expect(inviteCode).not.toBe(owner.store.inviteCode);
    await (await signUp()).fails("post", "/seller/join", { code: owner.store.inviteCode }, "invalid_invite", 404);

    // Leaving and removal
    await owner.fails("post", "/seller/leave", {}, "owner_cannot_leave", 409);
    await owner.fails("delete", `/seller/members/${owner.user.id}`, undefined, "owner_cannot_leave", 409);
    await owner.del(`/seller/members/${staff.user.id}`);
    expect(await notificationTypes(staff)).toContain("staff_removed");
    await staff.fails("get", "/seller/products", undefined, "no_store", 403);
    const second = await signUp();
    await second.post("/seller/join", { code: inviteCode });
    await second.post("/seller/leave");
    expect(await second.get("/seller/store")).toBeNull();
  });

  it("cannot join a store that is not live yet", async () => {
    const pending = await openStore(undefined, { approve: false });
    expect(pending.store.inviteCode).toBeUndefined();
    await (await signUp()).fails("post", "/seller/join", { code: "ANYCODE1" }, "invalid_invite", 404);
  });
});

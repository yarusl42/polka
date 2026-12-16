import { describe, expect, it } from "vitest";
import { BUSINESS, HOURS, LOCATION, PAYOUTS, POINT_BUSINESS, SHIPPING, STORE, admin, client, notificationTypes, openPoint, openStore, signUp, uploadDoc } from "./helpers.js";

describe("store onboarding", () => {
  it("walks through all steps in order, waits for review and is activated by an admin", async () => {
    const a = await admin();
    const s = await signUp("Seller");
    expect(await s.get("/seller/store")).toBeNull();
    await s.fails("put", "/seller/store/business", BUSINESS, "onboarding_order", 400);
    await s.fails("post", "/seller/store/submit", { acceptTerms: true }, "onboarding_order");

    let st = await s.put("/seller/store/store", STORE("Studio Nord"));
    expect(st).toMatchObject({ status: "onboarding", onboardingStep: 1, name: "Studio Nord", slug: "studio-nord", categoryIds: ["c_home"] });
    expect((await s.get("/auth/me")).store).toMatchObject({ name: "Studio Nord", status: "onboarding", role: "owner" });
    await s.fails("put", "/seller/store/shipping", SHIPPING, "onboarding_order");
    await s.fails("get", "/seller/products", undefined, "store_not_active", 403);

    await s.fails("put", "/seller/store/business", BUSINESS, "documents_required");
    const doc = await uploadDoc(s, "registration.pdf");
    st = await s.put("/seller/store/business", { ...BUSINESS, documentIds: [doc] });
    expect(st.onboardingStep).toBe(2);
    expect(st.documents).toEqual([expect.objectContaining({ id: doc, fileName: "registration.pdf", mime: "application/pdf" })]);
    st = await s.put("/seller/store/shipping", SHIPPING);
    expect(st.onboardingStep).toBe(3);
    await s.fails("post", "/seller/store/submit", { acceptTerms: true }, "onboarding_incomplete");
    st = await s.put("/seller/store/payouts", PAYOUTS);
    expect(st).toMatchObject({ onboardingStep: 4, payoutAccountLast4: "1234", payoutBank: "Leumi" });
    expect(JSON.stringify(st)).not.toContain("67891234");

    await s.fails("post", "/seller/store/submit", {}, "terms_required");
    st = await s.post("/seller/store/submit", { acceptTerms: true });
    expect(st).toMatchObject({ status: "pending_review", submittedAt: expect.any(String) });
    await s.fails("post", "/seller/store/submit", { acceptTerms: true }, "already_submitted", 409);
    await s.fails("get", "/seller/products", undefined, "store_not_active", 403);
    await client().fails("get", `/catalog/stores/${st.id}`, undefined, "store_not_found", 404);

    expect(await notificationTypes(a)).toContain("store_submitted");
    expect((await a.get("/admin/stores?status=pending_review")).map((x: any) => x.id)).toContain(st.id);
    const detail = await a.get(`/admin/stores/${st.id}`);
    expect(detail).toMatchObject({ status: "pending_review", taxId: "515123456", documents: [expect.objectContaining({ id: doc })] });
    await a.post(`/admin/stores/${st.id}/approve`);
    st = await s.get("/seller/store");
    expect(st).toMatchObject({ status: "active", inviteCode: expect.stringMatching(/^[A-Z0-9]{8}$/) });
    expect(await notificationTypes(s)).toContain("store_activated");
    await s.fails("delete", "/seller/store", undefined, "cannot_delete_active", 409);
    expect(await s.get("/seller/products")).toEqual([]);
    // Active stores are public
    const pub = await client().get(`/catalog/stores/${st.id}`);
    expect(pub).toMatchObject({ name: "Studio Nord", productCount: 0, rating: 0 });
  });

  it("validates each step", async () => {
    const s = await signUp();
    await s.fails("put", "/seller/store/store", { ...STORE(), name: "A" }, "store_name_invalid");
    await s.fails("put", "/seller/store/store", { ...STORE(), categoryIds: [] }, "choose_categories");
    await s.fails("put", "/seller/store/store", { ...STORE(), categoryIds: ["c_nope"] }, "choose_categories");
    await s.fails("put", "/seller/store/store", { ...STORE(), city: "" }, "city_required");
    await s.fails("put", "/seller/store/store", { ...STORE(), contactEmail: "x" }, "invalid_email");
    await s.fails("put", "/seller/store/store", { ...STORE(), contactPhone: "call me" }, "invalid_phone");
    await s.put("/seller/store/store", STORE());
    await s.fails("put", "/seller/store/business", { ...BUSINESS, legalName: "" }, "legal_name_required");
    await s.fails("put", "/seller/store/business", { ...BUSINESS, taxId: "12a4" }, "invalid_tax_id");
    await s.fails("put", "/seller/store/business", { ...BUSINESS, legalAddress: "x" }, "address_required");
    await s.fails("put", "/seller/store/business", { ...BUSINESS, documentIds: ["doc_missing"] }, "document_not_found");
    await s.put("/seller/store/business", { ...BUSINESS, documentIds: [await uploadDoc(s)] });
    await s.fails("put", "/seller/store/shipping", { ...SHIPPING, handlingDays: 9 }, "handling_days_range");
    await s.fails("put", "/seller/store/shipping", { ...SHIPPING, warehouseAddress: "" }, "address_required");
    await s.put("/seller/store/shipping", SHIPPING);
    await s.fails("put", "/seller/store/payouts", { ...PAYOUTS, holder: "" }, "payout_holder_required");
    await s.fails("put", "/seller/store/payouts", { ...PAYOUTS, bank: "" }, "bank_required");
    await s.fails("put", "/seller/store/payouts", { ...PAYOUTS, account: "12" }, "invalid_account");
    // An account number is needed the first time; afterwards an empty one keeps the account on file
    await s.fails("put", "/seller/store/payouts", { ...PAYOUTS, account: "" }, "invalid_account");
    await s.put("/seller/store/payouts", PAYOUTS);
    await s.put("/seller/store/payouts", { ...PAYOUTS, bank: "Discount", account: "" });
    expect(await s.get("/seller/store")).toMatchObject({ payoutBank: "Discount", payoutAccountLast4: "1234" });
    await s.fails("put", "/seller/store/nonsense", {}, "not_found", 404);
  });

  it("keeps store names unique", async () => {
    await (await signUp()).put("/seller/store/store", STORE("Unique Shop"));
    await (await signUp()).fails("put", "/seller/store/store", STORE("unique shop"), "store_name_taken", 409);
  });

  it("lets the owner edit settings after activation and abandon an unfinished application", async () => {
    const s = await openStore();
    const st = await s.put("/seller/store/shipping", { ...SHIPPING, handlingDays: 4 });
    expect(st).toMatchObject({ status: "active", handlingDays: 4 });

    const draft = await signUp();
    await draft.put("/seller/store/store", STORE());
    await draft.del("/seller/store");
    expect(await draft.get("/seller/store")).toBeNull();
    expect((await draft.get("/auth/me")).store).toBeNull();
  });
});

describe("pickup point onboarding", () => {
  it("walks through all steps and is activated after review", async () => {
    const a = await admin();
    const p = await signUp("Point Owner");
    await p.fails("put", "/pickup/point/hours", HOURS, "onboarding_order");
    let pt = await p.put("/pickup/point/location", LOCATION("Polka · Dizengoff"));
    expect(pt).toMatchObject({ status: "onboarding", onboardingStep: 1, role: "owner" });
    expect(pt.inviteCode).toBeUndefined();
    await p.fails("put", "/pickup/point/business", POINT_BUSINESS, "onboarding_order");
    await p.fails("get", "/pickup/dashboard", undefined, "pickup_not_active", 403);
    pt = await p.put("/pickup/point/hours", HOURS);
    expect(pt).toMatchObject({ onboardingStep: 2, storageDays: 7, capacity: 200, acceptsReturns: true });
    await p.fails("post", "/pickup/point/submit", { acceptTerms: true }, "onboarding_incomplete");
    await p.fails("put", "/pickup/point/business", POINT_BUSINESS, "documents_required");
    pt = await p.put("/pickup/point/business", { ...POINT_BUSINESS, documentIds: [await uploadDoc(p, "lease.pdf")] });
    expect(pt).toMatchObject({ onboardingStep: 3, payoutAccountLast4: "6789", documents: [expect.objectContaining({ fileName: "lease.pdf" })] });
    expect((await client().get("/catalog/pickup-points")).some((x: any) => x.id === pt.id)).toBe(false);
    await p.fails("post", "/pickup/point/submit", { acceptTerms: false }, "terms_required");
    pt = await p.post("/pickup/point/submit", { acceptTerms: true });
    expect(pt.status).toBe("pending_review");
    expect(pt.inviteCode).toBeUndefined();
    await p.fails("get", "/pickup/dashboard", undefined, "pickup_not_active", 403);
    expect((await client().get("/catalog/pickup-points")).some((x: any) => x.id === pt.id)).toBe(false);
    await p.fails("post", "/pickup/point/submit", { acceptTerms: true }, "already_submitted", 409);
    expect(await notificationTypes(a)).toContain("point_submitted");
    await a.post(`/admin/points/${pt.id}/approve`);
    pt = await p.get("/pickup/point");
    expect(pt.status).toBe("active");
    expect(pt.inviteCode).toMatch(/^[A-Z0-9]{8}$/);
    expect(await notificationTypes(p)).toContain("point_activated");
    const list = await client().get("/catalog/pickup-points");
    expect(list.find((x: any) => x.id === pt.id)).toMatchObject({ name: "Polka · Dizengoff", storageDays: 7 });
    await p.fails("post", "/pickup/point/submit", { acceptTerms: true }, "already_submitted", 409);
    await p.fails("delete", "/pickup/point", undefined, "cannot_delete_active", 409);
  });

  it("validates location, hours and business details", async () => {
    const p = await signUp();
    await p.fails("put", "/pickup/point/location", { ...LOCATION(), name: "AB" }, "point_name_invalid");
    await p.fails("put", "/pickup/point/location", { ...LOCATION(), address: "x" }, "address_required");
    await p.fails("put", "/pickup/point/location", { ...LOCATION(), phone: "no" }, "invalid_phone");
    await p.put("/pickup/point/location", LOCATION());
    const closed = HOURS.hours.map((h) => ({ ...h, open: false }));
    await p.fails("put", "/pickup/point/hours", { ...HOURS, hours: closed }, "hours_required");
    await p.fails("put", "/pickup/point/hours", { ...HOURS, hours: HOURS.hours.map((h) => ({ ...h, from: "22:00" })) }, "hours_order");
    await p.fails("put", "/pickup/point/hours", { ...HOURS, hours: HOURS.hours.map((h) => ({ ...h, from: "9am" })) }, "invalid_time");
    await p.fails("put", "/pickup/point/hours", { ...HOURS, storageDays: 30 }, "storage_days_range");
    await p.fails("put", "/pickup/point/hours", { ...HOURS, capacity: 5 }, "capacity_range");
    await p.put("/pickup/point/hours", HOURS);
    await p.fails("put", "/pickup/point/business", { ...POINT_BUSINESS, taxId: "1" }, "invalid_tax_id");
    await p.fails("put", "/pickup/point/business", { ...POINT_BUSINESS, account: "1" }, "invalid_account");
  });

  it("abandons an unfinished application", async () => {
    const p = await signUp();
    await p.put("/pickup/point/location", LOCATION());
    await p.del("/pickup/point");
    expect(await p.get("/pickup/point")).toBeNull();
  });
});

describe("pickup point team", () => {
  it("lets staff join by invite code and manages the team", async () => {
    const owner = await openPoint();
    const op = await signUp("Olga Operator");
    await op.fails("post", "/pickup/join", { code: "ZZZZZZZZ" }, "invalid_invite", 404);
    const joined = await op.post("/pickup/join", { code: owner.point.inviteCode.toLowerCase() });
    expect(joined).toMatchObject({ id: owner.point.id, role: "operator" });
    expect(joined.inviteCode).toBeUndefined(); // only owners see the code
    expect(joined.payoutAccountLast4).toBeUndefined();
    const n = (await owner.get("/notifications")).find((x: any) => x.type === "operator_joined");
    expect(n.params).toMatchObject({ name: "Olga Operator", point: owner.point.name });
    await op.fails("post", "/pickup/join", { code: owner.point.inviteCode }, "already_member", 409);

    // Operators work the counter but cannot change settings
    await op.get("/pickup/dashboard");
    await op.fails("put", "/pickup/point/hours", HOURS, "owner_only", 403);
    await op.fails("put", "/pickup/point-status", { status: "paused" }, "owner_only", 403);
    await op.fails("post", "/pickup/invite-code", {}, "owner_only", 403);

    const members = await owner.get("/pickup/members");
    expect(members.map((m: any) => m.role).sort()).toEqual(["operator", "owner"]);
    await owner.fails("delete", `/pickup/members/${owner.user.id}`, undefined, "owner_cannot_leave", 409);
    await owner.fails("post", "/pickup/leave", {}, "owner_cannot_leave", 409);

    // Rotating the code invalidates the old one
    const code = await owner.post("/pickup/invite-code");
    expect(code).not.toBe(owner.point.inviteCode);
    await (await signUp()).fails("post", "/pickup/join", { code: owner.point.inviteCode }, "invalid_invite");

    await op.post("/pickup/leave");
    expect(await op.get("/pickup/point")).toBeNull();
    const op2 = await signUp();
    await op2.post("/pickup/join", { code });
    await owner.del(`/pickup/members/${op2.user.id}`);
    await op2.fails("get", "/pickup/dashboard", undefined, "no_pickup_point", 403);
  });

  it("cannot join a point that is still onboarding", async () => {
    const p = await signUp();
    const pt = await p.put("/pickup/point/location", LOCATION());
    expect(pt.inviteCode).toBeUndefined();
    await (await signUp()).fails("post", "/pickup/join", { code: "ANYCODE1" }, "invalid_invite");
  });

  it("pausing hides the point from checkout and resuming shows it again", async () => {
    const owner = await openPoint();
    const paused = await owner.put("/pickup/point-status", { status: "paused" });
    expect(paused.status).toBe("paused");
    expect((await client().get("/catalog/pickup-points")).some((x: any) => x.id === owner.point.id)).toBe(false);
    await owner.get("/pickup/dashboard"); // still works for existing orders
    await owner.put("/pickup/point-status", { status: "active" });
    expect((await client().get("/catalog/pickup-points")).some((x: any) => x.id === owner.point.id)).toBe(true);
  });

  it("one account can own a store and work at a pickup point at the same time", async () => {
    const u = await openStore();
    await openPoint(u);
    const me = await u.get("/auth/me");
    expect(me.store.status).toBe("active");
    expect(me.pickupPoint.status).toBe("active");
  });
});

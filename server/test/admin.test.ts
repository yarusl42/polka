import { describe, expect, it } from "vitest";
import { BUSINESS, admin, buy, client, createProduct, deliver, notificationTypes, openPoint, openStore, signUp, uploadDoc } from "./helpers.js";

describe("admin access", () => {
  it("only admins can use the admin API; ADMIN_EMAILS accounts are admins", async () => {
    const a = await admin();
    expect(a.user.isAdmin).toBe(true);
    const u = await signUp();
    expect(u.user.isAdmin).toBe(false);
    for (const path of ["/admin/overview", "/admin/stores", "/admin/points", "/admin/products", "/admin/reviews", "/admin/reports", "/admin/users", "/admin/settings", "/conversations?scope=admin"]) {
      await u.fails("get", path, undefined, "admin_only", 403);
    }
    await client().fails("get", "/admin/overview", undefined, "unauthorized", 401);
    await u.fails("put", "/admin/settings", { commissionRate: 0, lowStockThreshold: 1 }, "admin_only", 403);
  });

  it("overview counts the review queues", async () => {
    const a = await admin();
    await openStore(undefined, { approve: false });
    await openPoint(undefined, { approve: false });
    const o = await a.get("/admin/overview");
    expect(o.pendingStores).toBeGreaterThanOrEqual(1);
    expect(o.pendingPoints).toBeGreaterThanOrEqual(1);
    expect(o).toMatchObject({ commissionRate: 0.1, users: expect.any(Number), openDisputes: expect.any(Number), openReports: expect.any(Number) });
  });
});

describe("store review", () => {
  it("rejects with a note, the owner fixes and resubmits, then approval opens the store", async () => {
    const a = await admin();
    const s = await openStore(undefined, { approve: false });
    await a.fails("post", `/admin/stores/${s.store.id}/reject`, { note: "" }, "note_required");
    await a.post(`/admin/stores/${s.store.id}/reject`, { note: "The registration document is unreadable" });
    let st = await s.get("/seller/store");
    expect(st).toMatchObject({ status: "onboarding", reviewNote: "The registration document is unreadable", onboardingStep: 4 });
    const n = (await s.get("/notifications")).find((x: any) => x.type === "store_rejected");
    expect(n).toMatchObject({ params: { name: s.store.name, note: "The registration document is unreadable" }, link: "/seller/onboarding" });
    await a.fails("post", `/admin/stores/${s.store.id}/approve`, {}, "not_pending_review", 409);

    await s.put("/seller/store/business", { ...BUSINESS, documentIds: [await uploadDoc(s, "clear-scan.pdf")] });
    st = await s.post("/seller/store/submit", { acceptTerms: true });
    expect(st.status).toBe("pending_review");
    await a.post(`/admin/stores/${s.store.id}/approve`);
    st = await s.get("/seller/store");
    expect(st).toMatchObject({ status: "active", reviewNote: null });
  });

  it("suspension hides the store and its products and locks the workspace until reactivated", async () => {
    const a = await admin();
    const s = await openStore();
    const p = await createProduct(s);
    expect((await client().get(`/catalog/products?seller=${s.store.id}`)).total).toBe(1);
    await a.fails("post", `/admin/stores/${s.store.id}/suspend`, {}, "note_required");
    await a.post(`/admin/stores/${s.store.id}/suspend`, { note: "Counterfeit goods" });
    expect((await client().get(`/catalog/products?seller=${s.store.id}`)).total).toBe(0);
    await client().fails("get", `/catalog/products/${p.id}`, undefined, "product_not_found", 404);
    await s.fails("get", "/seller/products", undefined, "store_not_active", 403);
    expect((await s.get("/seller/store")).status).toBe("suspended");
    expect(await notificationTypes(s)).toContain("store_suspended");
    await a.fails("post", `/admin/stores/${s.store.id}/suspend`, { note: "Again" }, "not_active", 409);
    await a.post(`/admin/stores/${s.store.id}/reactivate`);
    expect((await client().get(`/catalog/products?seller=${s.store.id}`)).total).toBe(1);
    expect(await notificationTypes(s)).toContain("store_reactivated");
    await a.fails("post", `/admin/stores/${s.store.id}/reactivate`, {}, "not_suspended", 409);
  });

  it("admins see the application in full, including documents; others cannot open the documents", async () => {
    const a = await admin();
    const s = await openStore(undefined, { approve: false });
    const detail = await a.get(`/admin/stores/${s.store.id}`);
    expect(detail.owner).toMatchObject({ id: s.user.id, email: s.email });
    expect(detail.members).toHaveLength(1);
    const doc = detail.documents[0];
    const asAdmin = await a.agent.get(doc.url);
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.headers["content-type"]).toContain("application/pdf");
    expect(asAdmin.headers["content-disposition"]).toContain("license.pdf");
    expect((await s.agent.get(doc.url)).status).toBe(200);
    expect((await (await signUp()).agent.get(doc.url)).status).toBe(404);
    expect((await client().agent.get(doc.url)).status).toBe(401);
    // Documents are not reachable through the public uploads folder
    expect(JSON.stringify(detail.documents)).not.toContain("/uploads/");
    expect((await a.get("/admin/stores?q=" + encodeURIComponent(s.email))).map((x: any) => x.id)).toEqual([s.store.id]);
  });

  it("rejects files that are not PDF, JPEG or PNG", async () => {
    const u = await signUp();
    const r = await u.agent.post("/api/documents").set("x-requested-with", "polka").attach("file", Buffer.from("MZ not a document"), "doc.pdf");
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("unsupported_document");
  });
});

describe("pickup point review", () => {
  it("reject, approve, suspend and reactivate", async () => {
    const a = await admin();
    const p = await openPoint(undefined, { approve: false });
    await a.post(`/admin/points/${p.point.id}/reject`, { note: "Please add the lease agreement" });
    expect(await p.get("/pickup/point")).toMatchObject({ status: "onboarding", reviewNote: "Please add the lease agreement" });
    expect(await notificationTypes(p)).toContain("point_rejected");
    await p.post("/pickup/point/submit", { acceptTerms: true });
    await a.post(`/admin/points/${p.point.id}/approve`);
    expect((await client().get("/catalog/pickup-points")).some((x: any) => x.id === p.point.id)).toBe(true);
    const detail = await a.get(`/admin/points/${p.point.id}`);
    expect(detail.inviteCode).toBeUndefined();
    expect(detail.documents).toHaveLength(1);

    await a.post(`/admin/points/${p.point.id}/suspend`, { note: "Closed for inspection" });
    expect((await client().get("/catalog/pickup-points")).some((x: any) => x.id === p.point.id)).toBe(false);
    await p.fails("get", "/pickup/dashboard", undefined, "pickup_not_active", 403);
    expect(await notificationTypes(p)).toContain("point_suspended");
    await a.post(`/admin/points/${p.point.id}/reactivate`);
    await p.get("/pickup/dashboard");
  });
});

describe("moderation", () => {
  it("blocks a reported product, hiding it from the catalog and carts, and unblocks it", async () => {
    const a = await admin();
    const s = await openStore();
    const p = await createProduct(s, { title: "Suspicious designer bag" });
    const shopper = await signUp();
    await shopper.post("/me/cart", { productId: p.id, variantId: p.variants[0].id, qty: 1 });
    await shopper.fails("post", "/reports", { targetType: "product", targetId: p.id, reason: "nonsense" }, "choose_reason");
    await shopper.post("/reports", { targetType: "product", targetId: p.id, reason: "counterfeit", comment: "Fake logo" });
    await shopper.fails("post", "/reports", { targetType: "product", targetId: p.id, reason: "counterfeit" }, "already_reported", 409);
    await shopper.fails("post", "/reports", { targetType: "product", targetId: "p_missing", reason: "spam" }, "product_not_found", 404);
    expect(await notificationTypes(a)).toContain("report_received");

    const reported = await a.get("/admin/products?filter=reported");
    expect(reported.find((x: any) => x.id === p.id)).toMatchObject({ openReports: 1, sellerName: s.store.name });
    const reports = await a.get("/admin/reports");
    expect(reports.find((r: any) => r.targetId === p.id)).toMatchObject({ reason: "counterfeit", comment: "Fake logo", targetText: "Suspicious designer bag" });

    await a.post(`/admin/products/${p.id}/block`, { note: "Counterfeit brand" });
    expect((await client().get("/catalog/products?q=designer")).total).toBe(0);
    await client().fails("get", `/catalog/products/${p.id}`, undefined, "product_not_found", 404);
    expect((await shopper.get("/me/cart"))[0].unavailable).toBe(true);
    await shopper.fails("post", "/me/cart", { productId: p.id, variantId: p.variants[0].id, qty: 1 }, "product_unavailable");
    const mine = (await s.get("/seller/products")).find((x: any) => x.id === p.id);
    expect(mine).toMatchObject({ blockReason: "Counterfeit brand", blockedAt: expect.any(String) });
    expect((await s.get(`/catalog/products/${p.id}`)).isOwnerPreview).toBe(true);
    const n = (await s.get("/notifications")).find((x: any) => x.type === "product_blocked");
    expect(n.params).toMatchObject({ title: "Suspicious designer bag", note: "Counterfeit brand" });
    expect((await a.get("/admin/reports")).some((r: any) => r.targetId === p.id)).toBe(false); // resolved by the block
    expect((await a.get("/admin/products?filter=blocked")).map((x: any) => x.id)).toContain(p.id);

    await a.post(`/admin/products/${p.id}/unblock`);
    expect((await client().get("/catalog/products?q=designer")).total).toBe(1);
    expect(await notificationTypes(s)).toContain("product_unblocked");
  });

  it("removes a review and lets the author write a new one", async () => {
    const a = await admin();
    const s = await openStore();
    const pt = await openPoint();
    const p = await createProduct(s);
    const c = await signUp("Rita Reviewer");
    const order = await buy(c, pt.point.id, [{ productId: p.id, variantId: p.variants[0].id, qty: 1 }]);
    await deliver([s], pt, order.id, { collect: true });
    const [item] = await c.get("/reviews/pending");
    await c.post("/reviews", { orderItemId: item.id, rating: 1, text: "Rude words that break the rules" });
    const review = (await client().get(`/catalog/products/${p.id}`)).reviews[0];
    const other = await signUp();
    await other.post("/reports", { targetType: "review", targetId: review.id, reason: "offensive" });
    const listed = await a.get("/admin/reviews?filter=reported");
    expect(listed.find((r: any) => r.id === review.id)).toMatchObject({ openReports: 1, productTitle: expect.any(String) });
    await a.fails("delete", `/admin/reviews/${review.id}`, {}, "note_required");
    await a.raw("delete", `/admin/reviews/${review.id}`, { note: "Offensive language" });
    expect((await client().get(`/catalog/products/${p.id}`)).reviews).toEqual([]);
    expect(await notificationTypes(c)).toContain("review_removed");
    expect((await c.get("/reviews/pending")).map((x: any) => x.id)).toContain(item.id);
    await a.fails("delete", `/admin/reviews/${review.id}`, { note: "Again please" }, "review_not_found", 404);
  });

  it("dismisses a report without action", async () => {
    const a = await admin();
    const s = await openStore();
    const p = await createProduct(s);
    await (await signUp()).post("/reports", { targetType: "product", targetId: p.id, reason: "other", comment: "Not sure" });
    const r = (await a.get("/admin/reports")).find((x: any) => x.targetId === p.id);
    await a.post(`/admin/reports/${r.id}/dismiss`);
    expect((await a.get("/admin/reports?status=dismissed")).map((x: any) => x.id)).toContain(r.id);
    await a.fails("post", `/admin/reports/${r.id}/dismiss`, {}, "report_not_found", 404);
  });
});

describe("commission", () => {
  it("changes the marketplace rate and a store's own rate without touching the database", async () => {
    const a = await admin();
    await a.fails("put", "/admin/settings", { commissionRate: 0.9, lowStockThreshold: 5 }, "commission_range");
    expect(await a.put("/admin/settings", { commissionRate: 0.12, lowStockThreshold: 3 })).toEqual({ commissionRate: 0.12, lowStockThreshold: 3 });
    expect(await a.get("/admin/settings")).toEqual({ commissionRate: 0.12, lowStockThreshold: 3 });

    const s = await openStore();
    expect(s.store.commissionRate).toBe(0.12);
    expect(await a.put(`/admin/stores/${s.store.id}/commission`, { rate: 0.05 })).toEqual({ commissionRate: 0.05 });
    expect((await s.get("/seller/store")).commissionRate).toBe(0.05);
    expect(await notificationTypes(s)).toContain("commission_changed");

    // The store's own rate is charged on its sales
    const pt = await openPoint();
    const p = await createProduct(s, { price: 200, originalPrice: 0 });
    const c = await signUp();
    const order = await buy(c, pt.point.id, [{ productId: p.id, variantId: p.variants[0].id, qty: 1 }]);
    await deliver([s], pt, order.id, { collect: true });
    const fin = await s.get("/seller/finance");
    expect(fin.commission).toBe(10);
    expect(fin.commissionRate).toBe(0.05);

    // Back to the marketplace default
    expect(await a.put(`/admin/stores/${s.store.id}/commission`, { rate: null })).toEqual({ commissionRate: 0.12 });
    await a.put("/admin/settings", { commissionRate: 0.1, lowStockThreshold: 5 });
  });
});

describe("users", () => {
  it("blocking signs the user out everywhere and stops sign-in until unblocked", async () => {
    const a = await admin();
    const u = await signUp("Bad Actor");
    const found = await a.get(`/admin/users?q=${encodeURIComponent(u.email)}`);
    expect(found).toEqual([expect.objectContaining({ id: u.user.id, name: "Bad Actor", isAdmin: false, blockedAt: null })]);
    await a.fails("post", `/admin/users/${u.user.id}/block`, {}, "note_required");
    await a.post(`/admin/users/${u.user.id}/block`, { note: "Fraudulent orders" });
    expect(await u.get("/auth/me")).toBeNull();
    await client().fails("post", "/auth/login", { email: u.email, password: u.password }, "account_blocked", 403);
    await a.fails("post", `/admin/users/${a.user.id}/block`, { note: "Myself" }, "cannot_block_admin", 409);
    await a.post(`/admin/users/${u.user.id}/unblock`);
    const again = client();
    await again.post("/auth/login", { email: u.email, password: u.password });
  });
});

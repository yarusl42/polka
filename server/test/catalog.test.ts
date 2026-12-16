import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { client, createProduct, openStore, productInput, signUp } from "./helpers.js";

describe("categories and empty catalog", () => {
  it("starts with categories and no products", async () => {
    const c = client();
    const cats = await c.get("/catalog/categories");
    expect(cats.map((x: any) => x.slug)).toEqual(expect.arrayContaining(["electronics", "clothing", "home", "books", "grocery"]));
    const home = await c.get("/catalog/home");
    expect(home.stats).toEqual({ products: 0, stores: 0, pickupPoints: 0 });
    expect((await c.get("/catalog/products")).total).toBe(0);
  });
});

describe("seller products", () => {
  it("creates, edits, publishes and archives products", async () => {
    const s = await openStore();
    const { id, variants } = await createProduct(s, { title: "Arc lamp", brand: "" });
    expect(variants).toHaveLength(2);
    const mine = await s.get("/seller/products");
    expect(mine[0]).toMatchObject({ id, title: "Arc lamp", brand: s.store.name, status: "published", stock: 13, available: 13, variantsCount: 2 });

    // Edit: rename, change a variant's stock, drop the other variant
    await s.post("/seller/products", productInput({ id, title: "Arc lamp v2", variants: [{ id: variants[0].id, options: { color: "White" }, stock: 4 }] }));
    const edited = await s.get(`/seller/products/${id}`);
    expect(edited.product.title).toBe("Arc lamp v2");
    expect(edited.variants).toHaveLength(1);
    expect(edited.variants[0].stock).toBe(4);

    await s.put(`/seller/variants/${variants[0].id}/stock`, { stock: 9 });
    expect((await s.get(`/seller/products/${id}`)).variants[0].stock).toBe(9);
    await s.fails("put", `/seller/variants/${variants[0].id}/stock`, { stock: -1 }, "stock_negative");

    await s.post("/seller/products/status", { ids: [id], status: "draft" });
    await client().fails("get", `/catalog/products/${id}`, undefined, "product_not_found", 404);
    const preview = await s.get(`/catalog/products/${id}`);
    expect(preview.isOwnerPreview).toBe(true);
    await s.post("/seller/products/status", { ids: [id], status: "archived" });
    expect((await client().get("/catalog/products")).total).toBe(0);
  });

  it("validates product input", async () => {
    const s = await openStore();
    await s.fails("post", "/seller/products", productInput({ title: "ab" }), "title_too_short");
    await s.fails("post", "/seller/products", productInput({ categoryId: "" }), "choose_category");
    await s.fails("post", "/seller/products", productInput({ categoryId: "c_missing" }), "choose_category");
    await s.fails("post", "/seller/products", productInput({ price: 0 }), "price_positive");
    await s.fails("post", "/seller/products", productInput({ price: 10, variants: [{ options: {}, stock: 1, priceDelta: -10 }] }), "price_positive");
    await s.fails("post", "/seller/products", productInput({ price: 100, originalPrice: 90 }), "original_below_price");
    await s.fails("post", "/seller/products", productInput({ variants: [] }), "add_variant");
    await s.fails("post", "/seller/products", productInput({ variants: [{ options: {}, stock: -2 }] }), "stock_negative");
    await s.fails("post", "/seller/products", productInput({ images: ["https://evil.example/x.png"] }), "invalid_image");
    await s.fails("post", "/seller/products", productInput({ id: "p_missing" }), "product_not_found", 404);
  });

  it("drops marketplace-only tags and isolates stores from each other", async () => {
    const a = await openStore();
    const b = await openStore();
    const { id } = await createProduct(a, { tags: ["featured", "lamp"] });
    expect((await a.get(`/seller/products/${id}`)).product.tags).toEqual(["lamp"]);
    await b.fails("get", `/seller/products/${id}`, undefined, "product_not_found", 404);
    await b.fails("post", "/seller/products", productInput({ id }), "product_not_found");
    await b.post("/seller/products/status", { ids: [id], status: "archived" }); // silently ignored
    expect((await a.get(`/seller/products/${id}`)).product.status).toBe("published");
  });

  it("customers without a store cannot use the seller API", async () => {
    const c = await signUp();
    await c.fails("get", "/seller/products", undefined, "no_store", 403);
    await c.fails("get", "/seller/dashboard", undefined, "no_store", 403);
  });
});

describe("public catalog", () => {
  it("lists, filters, sorts and searches published products", async () => {
    const s = await openStore();
    const cheap = await createProduct(s, { title: "Budget phone", categoryId: "c_electronics", price: 50, originalPrice: 0, brand: "Aero" });
    const pricey = await createProduct(s, { title: "Flagship phone", categoryId: "c_electronics", price: 900, originalPrice: 1200, brand: "Nimbus" });
    await createProduct(s, { title: "Wool sweater", categoryId: "c_clothing", price: 200, originalPrice: 0, variants: [{ options: { size: "M" }, stock: 0 }] });
    const c = client();
    // Scope every query to this store: other tests in the file share the database
    const ids = (q: string) => c.get(`/catalog/products${q}${q ? "&" : "?"}seller=${s.store.id}`).then((r: any) => r.items.map((x: any) => x.id));
    expect(await ids("")).toHaveLength(3);
    expect(await ids("?category=electronics")).toHaveLength(2);
    expect(await ids("?q=phone&sort=price_asc")).toEqual([cheap.id, pricey.id]);
    expect(await ids("?q=phone&sort=price_desc")).toEqual([pricey.id, cheap.id]);
    expect(await ids("?onSale=1")).toEqual([pricey.id]);
    expect(await ids("?min=100&max=1000&category=electronics")).toEqual([pricey.id]);
    expect(await ids("?brand=Aero")).toEqual([cheap.id]);
    expect(await ids("?stock=1&category=clothing")).toEqual([]);
    expect(await ids("?limit=1")).toHaveLength(1);

    const sugg = await c.get("/catalog/suggestions?q=flag");
    expect(sugg[0]).toMatchObject({ id: pricey.id, title: "Flagship phone" });
    expect(await c.get("/catalog/suggestions?q=")).toEqual([]);

    const detail = await c.get(`/catalog/products/${pricey.id}`);
    expect(detail.variants[1]).toMatchObject({ price: 920, originalPrice: 1220, available: 3 });
    expect(detail.seller).toMatchObject({ id: s.store.id, productCount: 3 });
    expect(new Date(detail.estimatedDelivery).getTime()).toBeGreaterThan(Date.now());
    expect((await c.get(`/catalog/products/${pricey.id}/similar`)).map((x: any) => x.id)).toEqual([cheap.id]);

    const home = await c.get("/catalog/home");
    expect(home.stats.products).toBeGreaterThanOrEqual(3);
    expect(home.stats.stores).toBeGreaterThanOrEqual(1);
    expect(home.categoryCounts.c_electronics).toBe(2);
    expect(home.deals.map((x: any) => x.id)).toContain(pricey.id);
  });

  it("hides products of stores that are not active", async () => {
    const draftStore = await signUp();
    await draftStore.put("/seller/store/store", {
      name: "Hidden shop", description: "", categoryIds: ["c_home"], city: "Haifa", contactEmail: "a@b.co", contactPhone: "+972 50 000 0000",
    });
    await draftStore.fails("post", "/seller/products", productInput(), "store_not_active", 403);
    await client().fails("get", "/catalog/stores/s_missing", undefined, "store_not_found", 404);
  });
});

describe("favorites", () => {
  it("toggles favorites", async () => {
    const s = await openStore();
    const { id } = await createProduct(s);
    const c = await signUp();
    expect(await client().get("/me/favorites/ids")).toEqual([]);
    expect(await c.post(`/me/favorites/${id}`)).toEqual({ favorite: true });
    expect(await c.get("/me/favorites/ids")).toEqual([id]);
    expect((await c.get("/me/favorites"))[0].id).toBe(id);
    expect(await c.post(`/me/favorites/${id}`)).toEqual({ favorite: false });
    await c.fails("post", "/me/favorites/p_missing", {}, "product_not_found", 404);
  });
});

describe("image uploads", () => {
  const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");

  it("stores real images and serves them", async () => {
    const c = await signUp();
    const r = await c.agent.post("/api/uploads").set("x-requested-with", "polka").attach("file", PNG, "a.png");
    expect(r.status).toBe(200);
    expect(r.body.url).toMatch(/^\/uploads\/[a-f0-9]{24}\.png$/);
    expect(fs.existsSync(path.join("/tmp/polka-test-uploads", path.basename(r.body.url)))).toBe(true);
    const served = await c.agent.get(r.body.url);
    expect(served.status).toBe(200);
    // The uploaded URL is accepted as a product image
    const s = await openStore(c);
    await s.post("/seller/products", productInput({ images: [r.body.url] }));
  });

  it("rejects missing files, fake images, oversized files and anonymous uploads", async () => {
    const c = await signUp();
    const post = () => c.agent.post("/api/uploads").set("x-requested-with", "polka");
    expect((await post()).body.error.code).toBe("file_required");
    expect((await post().attach("file", Buffer.from("<script>alert(1)</script>"), "x.png")).body.error.code).toBe("unsupported_image");
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024 + 10)]);
    const r = await post().attach("file", big, "big.png");
    expect(r.status).toBe(413);
    expect(r.body.error.code).toBe("file_too_large");
    const anon = await client().agent.post("/api/uploads").set("x-requested-with", "polka").attach("file", PNG, "a.png");
    expect(anon.body.error.code).toBe("unauthorized");
  });
});

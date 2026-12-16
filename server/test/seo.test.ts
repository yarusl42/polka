import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../src/index.js";
import { admin, createProduct, openStore } from "./helpers.js";

const page = (path: string, lang?: string) => {
  const r = request(app).get(path);
  return (lang ? r.set("Accept-Language", lang) : r).then((res) => ({ status: res.status, html: res.text }));
};
const jsonLd = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

describe("SEO", () => {
  it("product pages carry their own title, description, canonical, hreflang, Open Graph and Product data", async () => {
    const s = await openStore();
    const p = await createProduct(s, { title: "Linen shirt <b>", price: 149, originalPrice: 0, categoryId: "c_clothing", description: "Breathable linen" });
    const { status, html } = await page(`/product/${p.id}`);
    expect(status).toBe(200);
    expect(html).toContain('<html lang="ru" dir="ltr">');
    expect(html).toMatch(/<title>Купить Linen shirt &lt;b&gt; — 149 ₪ \| Polka<\/title>/);
    expect(html).toContain(`<meta name="description" content="Linen shirt &lt;b&gt; от магазина ${s.store.name}. Breathable linen" />`);
    expect(html).toContain(`<link rel="canonical" href="http://localhost:5173/product/${p.id}" />`);
    expect(html).toContain(`hreflang="he" href="http://localhost:5173/product/${p.id}?lang=he"`);
    expect(html).toContain('<meta property="og:type" content="product" />');
    expect(html.match(/<meta name="description"/g)).toHaveLength(1);
    const product = jsonLd(html).find((o) => o["@type"] === "Product");
    expect(product).toMatchObject({ name: "Linen shirt <b>", category: "Одежда", offers: { price: "149.00", priceCurrency: "ILS", availability: "https://schema.org/InStock" } });
    expect(jsonLd(html).find((o) => o["@type"] === "BreadcrumbList").itemListElement).toHaveLength(3);
    // Readable content for crawlers, escaped
    expect(html).toContain("<h1>Linen shirt &lt;b&gt;</h1>");
    expect(html).not.toContain("<b></h1>");

    const he = await page(`/product/${p.id}?lang=he`);
    expect(he.html).toContain('<html lang="he" dir="rtl">');
    expect(he.html).toContain("<title>לקנות Linen shirt &lt;b&gt;, 149 ₪ | Polka</title>");
    expect(jsonLd(he.html).find((o) => o["@type"] === "Product").category).toBe("ביגוד");
    const en = await page(`/product/${p.id}`, "en-US,en;q=0.9");
    expect(en.html).toContain("<title>Buy Linen shirt &lt;b&gt;, 149 ₪ | Polka</title>");
  });

  it("hidden or missing products answer 404 and are not indexed", async () => {
    const s = await openStore();
    const p = await createProduct(s, { status: "draft" });
    const draft = await page(`/product/${p.id}`);
    expect(draft.status).toBe(404);
    expect(draft.html).toContain('<meta name="robots" content="noindex, follow" />');
    expect((await page("/product/p_nope")).status).toBe(404);
    const blocked = await createProduct(s);
    await (await admin()).post(`/admin/products/${blocked.id}/block`, { note: "Not allowed here" });
    expect((await page(`/product/${blocked.id}`)).status).toBe(404);
  });

  it("catalog, category and home pages list products; search and private pages are noindex", async () => {
    const s = await openStore();
    const p = await createProduct(s, { title: "Running shoes Pegasus", categoryId: "c_shoes" });
    const cat = await page("/catalog?category=shoes&lang=en");
    expect(cat.html).toContain("<title>Shoes | Polka</title>");
    expect(cat.html).toContain('<link rel="canonical" href="http://localhost:5173/catalog?category=shoes&amp;lang=en" />');
    expect(cat.html).toContain(`/product/${p.id}?lang=en`);
    expect(jsonLd(cat.html).find((o) => o["@type"] === "ItemList").itemListElement.some((i: any) => i.name === "Running shoes Pegasus")).toBe(true);
    const search = await page("/catalog?q=pegasus");
    expect(search.html).toContain("noindex");
    expect(search.html).toContain("Running shoes Pegasus");
    const home = await page("/");
    expect(jsonLd(home.html).find((o) => o["@type"] === "WebSite").potentialAction["@type"]).toBe("SearchAction");
    for (const path of ["/account/orders", "/seller", "/admin", "/checkout"]) {
      const r = await page(path);
      expect(r.status).toBe(200);
      expect(r.html).toContain("noindex");
    }
  });

  it("sitemap lists live products in every language; robots.txt points to it", async () => {
    const s = await openStore();
    const live = await createProduct(s);
    const draft = await createProduct(s, { status: "draft" });
    const r = await request(app).get("/sitemap.xml");
    expect(r.headers["content-type"]).toContain("application/xml");
    expect(r.text).toContain(`<loc>http://localhost:5173/product/${live.id}</loc>`);
    expect(r.text).toContain(`<loc>http://localhost:5173/product/${live.id}?lang=he</loc>`);
    expect(r.text).toContain(`hreflang="en" href="http://localhost:5173/catalog?category=shoes&amp;lang=en"`);
    expect(r.text).not.toContain(draft.id);
    const robots = await request(app).get("/robots.txt");
    expect(robots.text).toContain("Disallow: /admin");
    expect(robots.text).toContain("Sitemap: http://localhost:5173/sitemap.xml");
  });
});

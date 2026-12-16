import fs from "node:fs";
import path from "node:path";
import type { Request, Response, Router } from "express";
import { config } from "./config.js";
import { all, dec, one } from "./db.js";
import { cardsWhere, queryProducts, VISIBLE } from "./domain.js";
import { CATEGORY_NAMES } from "./search.js";

/**
 * Search engine support for the single-page app:
 * - every public page is served with its own <title>, description, canonical URL, hreflang alternates,
 *   Open Graph tags and JSON-LD (Product, ItemList, BreadcrumbList, WebSite with a search box);
 * - the page body carries a plain HTML version of the content (replaced by the app when it starts);
 * - /sitemap.xml lists the home page, catalog, categories and every live product in all three languages;
 * - /robots.txt keeps crawlers out of accounts, workspaces and the API.
 */

type Lang = "ru" | "en" | "he";
const LANGS: Lang[] = ["ru", "en", "he"];

const T: Record<Lang, Record<string, string>> = {
  ru: {
    tagline: "маркетплейс с выдачей в пунктах Polka",
    homeTitle: "Polka — маркетплейс: товары магазинов с выдачей в пунктах",
    homeDesc: "Товары независимых магазинов Израиля с доставкой в ближайший пункт выдачи. Электроника, одежда, дом, красота и многое другое — цены в шекелях.",
    catalog: "Каталог",
    catalogDesc: "Все товары магазинов Polka: фильтры по цене, бренду и рейтингу, выдача в пунктах.",
    search: "Поиск",
    searchDesc: "Результаты поиска «{q}» на Polka.",
    buy: "Купить {title} — {price} ₪",
    from: "от магазина {store}",
    reviews: "отзывов",
    home: "Главная",
    inStock: "В наличии",
  },
  en: {
    tagline: "marketplace with pickup at Polka points",
    homeTitle: "Polka marketplace: products from local stores with pickup points",
    homeDesc: "Products from independent Israeli stores delivered to a pickup point near you. Electronics, clothing, home, beauty and more, priced in shekels.",
    catalog: "Catalog",
    catalogDesc: "Every product from Polka stores, with filters by price, brand and rating and pickup at Polka points.",
    search: "Search",
    searchDesc: "Search results for “{q}” on Polka.",
    buy: "Buy {title}, {price} ₪",
    from: "from {store}",
    reviews: "reviews",
    home: "Home",
    inStock: "In stock",
  },
  he: {
    tagline: "מרקטפלייס עם איסוף מנקודות Polka",
    homeTitle: "Polka מרקטפלייס: מוצרים מחנויות מקומיות עם נקודות איסוף",
    homeDesc: "מוצרים מחנויות עצמאיות בישראל עם משלוח לנקודת איסוף קרובה. אלקטרוניקה, ביגוד, בית, טיפוח ועוד, במחירים בשקלים.",
    catalog: "קטלוג",
    catalogDesc: "כל המוצרים מחנויות Polka, עם סינון לפי מחיר, מותג ודירוג ואיסוף מנקודות Polka.",
    search: "חיפוש",
    searchDesc: "תוצאות חיפוש עבור „{q}” ב-Polka.",
    buy: "לקנות {title}, {price} ₪",
    from: "מהחנות {store}",
    reviews: "ביקורות",
    home: "דף הבית",
    inStock: "במלאי",
  },
};

const fill = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? ""));
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** JSON for a <script> block; "<" is escaped so content cannot close the tag. */
const ldJson = (o: unknown) => JSON.stringify(o).replace(/</g, "\\u003c");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const base = () => config.appUrl.replace(/\/$/, "");

export function pickLang(req: Request): Lang {
  const q = String(req.query.lang ?? "");
  if ((LANGS as string[]).includes(q)) return q as Lang;
  const accept = String(req.headers["accept-language"] ?? "").toLowerCase();
  for (const part of accept.split(",")) {
    const code = part.trim().slice(0, 2);
    if (code === "iw") return "he";
    if ((LANGS as string[]).includes(code)) return code as Lang;
  }
  return "ru";
}

/** Absolute URL of a path in a language (ru is the default and has no parameter). */
function urlFor(pathname: string, lang: Lang, params: Record<string, string> = {}) {
  const u = new URL(pathname, base() + "/");
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  if (lang !== "ru") u.searchParams.set("lang", lang);
  return u.toString();
}

function imageUrl(image: string) {
  return image.startsWith("/uploads/") ? base() + image : undefined;
}

interface Page {
  status: number;
  title: string;
  description: string;
  pathname: string;
  params?: Record<string, string>;
  image?: string;
  type?: string;
  jsonLd: unknown[];
  body: string;
  noindex?: boolean;
}

function productPage(id: string, lang: Lang): Page | null {
  const p = dec.product(one(`SELECT p.* FROM products p JOIN sellers s ON s.id = p.sellerId WHERE p.id = ? AND ${VISIBLE}`, id));
  if (!p) return null;
  const [card] = cardsWhere("p.id = ?", p.id);
  const cat = one<{ slug: string }>("SELECT slug FROM categories WHERE id = ?", p.categoryId)!;
  const catName = CATEGORY_NAMES[cat.slug]?.[lang] ?? cat.slug;
  const reviews = all<any>("SELECT authorName, rating, text, createdAt FROM reviews WHERE productId = ? ORDER BY createdAt DESC LIMIT 5", p.id);
  const t = T[lang];
  const desc = clip(`${p.title} ${fill(t.from, { store: card.sellerName })}. ${p.description}`.replace(/\s+/g, " "), 160);
  const img = imageUrl(card.image);
  const pathname = `/product/${p.id}`;
  return {
    status: 200,
    title: `${fill(t.buy, { title: p.title, price: card.price })} | Polka`,
    description: desc,
    pathname,
    image: img,
    type: "product",
    jsonLd: [
      {
        "@context": "https://schema.org", "@type": "Product", name: p.title, description: clip(p.description || p.title, 500), sku: p.id,
        brand: { "@type": "Brand", name: p.brand || card.sellerName }, category: catName, image: img ? [img] : undefined, url: urlFor(pathname, lang),
        offers: {
          "@type": "Offer", price: card.price.toFixed(2), priceCurrency: "ILS", url: urlFor(pathname, lang),
          availability: card.available > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
          seller: { "@type": "Organization", name: card.sellerName },
        },
        aggregateRating: card.reviewCount ? { "@type": "AggregateRating", ratingValue: card.rating, reviewCount: card.reviewCount } : undefined,
        review: reviews.length
          ? reviews.map((r) => ({ "@type": "Review", author: { "@type": "Person", name: r.authorName }, datePublished: r.createdAt.slice(0, 10), reviewBody: r.text, reviewRating: { "@type": "Rating", ratingValue: r.rating } }))
          : undefined,
      },
      breadcrumbs(lang, [[t.home, "/"], [catName, "/catalog", { category: cat.slug }], [p.title, pathname]]),
    ],
    body: `<nav><a href="${esc(urlFor("/", lang))}">${esc(t.home)}</a> › <a href="${esc(urlFor("/catalog", lang, { category: cat.slug }))}">${esc(catName)}</a></nav>
<article><h1>${esc(p.title)}</h1><p>${esc(card.price)} ₪ · ${esc(fill(t.from, { store: card.sellerName }))}${card.available > 0 ? ` · ${esc(t.inStock)}` : ""}</p>
${card.reviewCount ? `<p>★ ${card.rating} (${card.reviewCount} ${esc(t.reviews)})</p>` : ""}<p>${esc(p.description)}</p>
${p.specs.length ? `<dl>${p.specs.map((s: { label: string; value: string }) => `<dt>${esc(s.label)}</dt><dd>${esc(s.value)}</dd>`).join("")}</dl>` : ""}</article>`,
  };
}

function breadcrumbs(lang: Lang, items: [string, string, Record<string, string>?][]) {
  return {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: items.map(([name, p, params], i) => ({ "@type": "ListItem", position: i + 1, name, item: urlFor(p, lang, params) })),
  };
}

function listBody(lang: Lang, h1: string, items: { id: string; title: string; price: number }[]) {
  return `<h1>${esc(h1)}</h1><ul>${items.map((c) => `<li><a href="${esc(urlFor(`/product/${c.id}`, lang))}">${esc(c.title)}</a> · ${esc(c.price)} ₪</li>`).join("")}</ul>`;
}

function itemList(lang: Lang, items: { id: string; title: string }[]) {
  return {
    "@context": "https://schema.org", "@type": "ItemList",
    itemListElement: items.map((c, i) => ({ "@type": "ListItem", position: i + 1, url: urlFor(`/product/${c.id}`, lang), name: c.title })),
  };
}

function catalogPage(req: Request, lang: Lang): Page {
  const t = T[lang];
  const slug = typeof req.query.category === "string" ? req.query.category : "";
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const cat = slug && CATEGORY_NAMES[slug] ? slug : "";
  const res = queryProducts({ category: cat || undefined, q: q || undefined, limit: 48 });
  const name = cat ? CATEGORY_NAMES[cat][lang] : q ? `${t.search}: ${q}` : t.catalog;
  const params: Record<string, string> = cat ? { category: cat } : {};
  return {
    status: 200,
    title: `${name} | Polka`,
    description: q ? fill(t.searchDesc, { q }) : cat ? `${name}: ${t.catalogDesc}` : t.catalogDesc,
    pathname: "/catalog",
    params,
    // Search result pages are useful to people, not to the index
    noindex: !!q,
    jsonLd: [itemList(lang, res.items), breadcrumbs(lang, cat ? [[t.home, "/"], [t.catalog, "/catalog"], [name, "/catalog", params]] : [[t.home, "/"], [t.catalog, "/catalog"]])],
    body: listBody(lang, name, res.items),
  };
}

function homePage(lang: Lang): Page {
  const t = T[lang];
  const items = queryProducts({ sort: "popular", limit: 24 }).items;
  return {
    status: 200,
    title: t.homeTitle,
    description: t.homeDesc,
    pathname: "/",
    jsonLd: [
      {
        "@context": "https://schema.org", "@type": "WebSite", name: "Polka", url: urlFor("/", lang), inLanguage: lang,
        potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${base()}/catalog?q={search_term_string}` }, "query-input": "required name=search_term_string" },
      },
      { "@context": "https://schema.org", "@type": "Organization", name: "Polka", url: base() },
      itemList(lang, items),
    ],
    body: `${listBody(lang, t.homeTitle, items)}<nav>${Object.entries(CATEGORY_NAMES).map(([slug, n]) => `<a href="${esc(urlFor("/catalog", lang, { category: slug }))}">${esc(n[lang])}</a>`).join(" · ")}</nav>`,
  };
}

/** Private and transactional pages: a generic title and no indexing. */
function privatePage(pathname: string, lang: Lang): Page {
  return { status: 200, title: `Polka — ${T[lang].tagline}`, description: T[lang].homeDesc, pathname, jsonLd: [], body: "", noindex: true };
}

function pageFor(req: Request, lang: Lang): Page {
  const pathname = req.path;
  const product = pathname.match(/^\/product\/([^/]+)\/?$/);
  if (product) {
    return productPage(product[1], lang) ?? { ...privatePage(pathname, lang), status: 404 };
  }
  if (pathname === "/catalog") return catalogPage(req, lang);
  if (pathname === "/") return homePage(lang);
  return privatePage(pathname, lang);
}

function head(page: Page, lang: Lang) {
  const canonical = urlFor(page.pathname, lang, page.params);
  const alternates = LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${esc(urlFor(page.pathname, l, page.params))}" />`).join("\n    ");
  const og = { "og:site_name": "Polka", "og:type": page.type ?? "website", "og:title": page.title, "og:description": page.description, "og:url": canonical, "og:image": page.image, "og:locale": { ru: "ru_RU", en: "en_IL", he: "he_IL" }[lang] };
  return [
    `<title>${esc(page.title)}</title>`,
    `<meta name="description" content="${esc(page.description)}" />`,
    page.noindex ? `<meta name="robots" content="noindex, follow" />` : `<link rel="canonical" href="${esc(canonical)}" />`,
    page.noindex ? "" : alternates,
    page.noindex ? "" : `<link rel="alternate" hreflang="x-default" href="${esc(urlFor(page.pathname, "ru", page.params))}" />`,
    ...Object.entries(og).filter(([, v]) => v).map(([k, v]) => `<meta property="${k}" content="${esc(v)}" />`),
    `<meta name="twitter:card" content="${page.image ? "summary_large_image" : "summary"}" />`,
    ...page.jsonLd.map((o) => `<script type="application/ld+json">${ldJson(o)}</script>`),
  ].filter(Boolean).join("\n    ");
}

let template: string | undefined;
function readTemplate() {
  // Re-read in development so a rebuilt client is picked up; cached in production
  if (!template || !config.isProd) template = fs.readFileSync(path.join(config.clientDir, "index.html"), "utf8");
  return template;
}

/** Serves index.html with the page's metadata and content filled in. */
export function renderApp(req: Request, res: Response) {
  const lang = pickLang(req);
  const page = pageFor(req, lang);
  const html = readTemplate()
    .replace(/<html[^>]*>/, `<html lang="${lang}" dir="${lang === "he" ? "rtl" : "ltr"}">`)
    .replace(/\s*<meta name="description"[^>]*>/, "")
    .replace(/<title>[\s\S]*?<\/title>/, () => head(page, lang))
    .replace(/<div id="root"><\/div>/, () => `<div id="root">${page.body}</div>`);
  res.status(page.status).setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Vary", "Accept-Language");
  res.send(html);
}

export function sitemap(_req: Request, res: Response) {
  const entry = (pathname: string, params: Record<string, string> = {}, lastmod?: string) =>
    LANGS.map((lang) => `<url><loc>${esc(urlFor(pathname, lang, params))}</loc>${lastmod ? `<lastmod>${lastmod.slice(0, 10)}</lastmod>` : ""}${LANGS.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${esc(urlFor(pathname, l, params))}"/>`).join("")}</url>`).join("");
  const products = all<{ id: string; updatedAt: string }>(`SELECT p.id, p.updatedAt FROM products p JOIN sellers s ON s.id = p.sellerId WHERE ${VISIBLE} ORDER BY p.updatedAt DESC LIMIT 15000`);
  const body = [entry("/"), entry("/catalog"), ...Object.keys(CATEGORY_NAMES).map((slug) => entry("/catalog", { category: slug })), ...products.map((p) => entry(`/product/${p.id}`, {}, p.updatedAt))].join("\n");
  res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${body}\n</urlset>\n`);
}

export function robots(_req: Request, res: Response) {
  res.type("text/plain").send(
    ["User-agent: *", "Allow: /", ...["/api/", "/account", "/seller", "/pickup", "/admin", "/cart", "/checkout", "/order-success", "/favorites", "/login", "/register", "/forgot-password", "/reset-password"].map((p) => `Disallow: ${p}`), "", `Sitemap: ${base()}/sitemap.xml`, ""].join("\n"),
  );
}

export function mountSeo(app: Router) {
  app.get("/sitemap.xml", sitemap);
  app.get("/robots.txt", robots);
}

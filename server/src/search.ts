import { all, db, one, run } from "./db.js";

/**
 * Product search over an FTS5 trigram index.
 *
 * - Substring matching in any script (Latin, Cyrillic, Hebrew), so "кросс" finds "Кроссовки" and "phone" finds "Smartphone".
 * - Category names in all three languages are indexed with each product, so "обувь", "shoes" and "הנעלה" find the same items.
 * - Results are ranked with BM25 (title counts most, then brand, then description, tags and category).
 * - When nothing matches exactly, a typo-tolerant pass compares trigrams word by word ("iphnoe" still finds "iPhone").
 */

/** Category names as shoppers type them, in every supported language, plus a few common synonyms. */
export const CATEGORY_NAMES: Record<string, { ru: string; en: string; he: string; extra?: string }> = {
  electronics: { ru: "Электроника", en: "Electronics", he: "אלקטרוניקה", extra: "гаджеты gadgets tech техника" },
  clothing: { ru: "Одежда", en: "Clothing", he: "ביגוד", extra: "clothes apparel בגדים" },
  shoes: { ru: "Обувь", en: "Shoes", he: "הנעלה", extra: "footwear נעליים" },
  home: { ru: "Дом и интерьер", en: "Home and interior", he: "בית ועיצוב", extra: "furniture мебель" },
  beauty: { ru: "Красота", en: "Beauty", he: "טיפוח ויופי", extra: "cosmetics косметика קוסמטיקה" },
  sports: { ru: "Спорт и отдых", en: "Sports and outdoors", he: "ספורט ופנאי", extra: "fitness фитнес" },
  accessories: { ru: "Аксессуары", en: "Accessories", he: "אקססוריז" },
  toys: { ru: "Игрушки", en: "Toys", he: "צעצועים", extra: "games игры משחקים" },
  grocery: { ru: "Продукты", en: "Groceries", he: "מזון", extra: "food еда" },
  books: { ru: "Книги", en: "Books", he: "ספרים" },
};

const FINAL_HEBREW: Record<string, string> = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };

/** Lower case, ё → е, Hebrew final letters → regular forms, accents and niqqud removed. Applied to both the index and queries. */
export function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-֑ͯ-ׇ]/g, "")
    .replace(/ё/g, "е")
    .replace(/[ךםןףץ]/g, (c) => FINAL_HEBREW[c])
    .normalize("NFC");
}

const words = (s: string) => normalize(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

export function indexProduct(productId: string) {
  run("DELETE FROM products_fts WHERE productId = ?", productId);
  const p = one<any>("SELECT p.id, p.title, p.brand, p.description, p.tags, p.specs, c.slug FROM products p JOIN categories c ON c.id = p.categoryId WHERE p.id = ?", productId);
  if (!p) return;
  const cat = CATEGORY_NAMES[p.slug];
  const tags = (JSON.parse(p.tags) as string[]).join(" ");
  const specs = (JSON.parse(p.specs) as { label: string; value: string }[]).map((s) => s.value).join(" ");
  const body = [p.description, tags, specs, cat ? `${cat.ru} ${cat.en} ${cat.he} ${cat.extra ?? ""}` : ""].join(" ");
  run("INSERT INTO products_fts (productId, title, brand, body) VALUES (?, ?, ?, ?)", p.id, normalize(p.title), normalize(p.brand), normalize(body));
}

/** Builds the index for databases created before search existed (or after a restore). Cheap when it is already complete. */
export function ensureSearchIndex() {
  const indexed = one<{ n: number }>("SELECT COUNT(*) n FROM products_fts")!.n;
  const products = one<{ n: number }>("SELECT COUNT(*) n FROM products")!.n;
  if (indexed === products) return;
  db.transaction(() => {
    run("DELETE FROM products_fts");
    for (const { id } of all<{ id: string }>("SELECT id FROM products")) indexProduct(id);
  })();
}

const phrase = (t: string) => `"${t.replace(/"/g, '""')}"`;

function trigrams(word: string) {
  const s = ` ${word} `;
  const out = new Set<string>();
  for (let i = 0; i + 3 <= s.length; i++) out.add(s.slice(i, i + 3));
  return out;
}

/** Damerau-Levenshtein distance (optimal string alignment), so swapped letters count as one typo. */
export function editDistance(a: string, b: string) {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

const allowedTypos = (len: number) => (len <= 4 ? 1 : len <= 7 ? 2 : 3);

/** 1 for an exact prefix, less for each typo, 0 when the word is too different. Also compares against the word's beginning, so short queries match long words. */
function closeness(token: string, word: string) {
  if (word.startsWith(token)) return 1;
  const whole = editDistance(token, word);
  const prefix = word.length > token.length ? editDistance(token, word.slice(0, token.length)) : whole;
  const dist = Math.min(whole, prefix);
  return dist <= allowedTypos(token.length) ? 1 - dist / (token.length + 1) : 0;
}

export interface SearchResult {
  /** Product ids, best match first */
  ids: string[];
  /** True when nothing matched exactly and these are close spellings */
  fuzzy: boolean;
}

export function searchProducts(q: string): SearchResult {
  const tokens = words(q).slice(0, 8);
  if (!tokens.length) return { ids: [], fuzzy: false };
  const long = tokens.filter((t) => t.length >= 3);
  const short = tokens.filter((t) => t.length < 3);
  const containsShort = (r: { title: string; brand: string; body: string }) => short.every((t) => words(`${r.title} ${r.brand} ${r.body}`).some((w) => w.startsWith(t)));

  if (long.length) {
    const rows = all<{ productId: string; title: string; brand: string; body: string }>(
      "SELECT productId, title, brand, body FROM products_fts WHERE products_fts MATCH ? ORDER BY bm25(products_fts, 0, 10, 5, 1) LIMIT 1000",
      long.map(phrase).join(" AND "),
    );
    const exact = rows.filter(containsShort).map((r) => r.productId);
    if (exact.length) return { ids: exact, fuzzy: false };
    return { ids: fuzzySearch(long, containsShort), fuzzy: true };
  }
  // Only one- and two-letter words: prefix match on words
  const rows = all<{ productId: string; title: string; brand: string; body: string }>("SELECT productId, title, brand, body FROM products_fts");
  const scored = rows
    .filter(containsShort)
    .map((r) => ({ id: r.productId, score: short.every((t) => words(`${r.title} ${r.brand}`).some((w) => w.startsWith(t))) ? 1 : 0 }));
  return { ids: scored.sort((a, b) => b.score - a.score).map((r) => r.id), fuzzy: false };
}

function fuzzySearch(tokens: string[], extra: (r: { title: string; brand: string; body: string }) => boolean) {
  const inner = [...new Set(tokens.flatMap((t) => [...trigrams(t)].filter((g) => !g.includes(" "))))];
  if (!inner.length) return [];
  const rows = all<{ productId: string; title: string; brand: string; body: string }>(
    "SELECT productId, title, brand, body FROM products_fts WHERE products_fts MATCH ? LIMIT 2000",
    inner.map(phrase).join(" OR "),
  );
  const out: { id: string; score: number }[] = [];
  for (const r of rows) {
    if (!extra(r)) continue;
    const head = new Set(words(`${r.title} ${r.brand}`));
    const candidates = [...new Set([...head, ...words(r.body)])];
    let score = 0;
    for (const t of tokens) {
      let best = 0;
      for (const w of candidates) {
        if (Math.abs(w.length - t.length) > 3 && !w.startsWith(t.slice(0, 2))) continue;
        const c = closeness(t, w) * (head.has(w) ? 1.2 : 1);
        if (c > best) best = c;
      }
      if (!best) {
        score = 0;
        break;
      }
      score += best;
    }
    if (score > 0) out.push({ id: r.productId, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 200).map((r) => r.id);
}

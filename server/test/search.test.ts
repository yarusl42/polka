import { describe, expect, it } from "vitest";
import { editDistance, normalize } from "../src/search.js";
import { client, createProduct, openStore } from "./helpers.js";

/** Search over one store's products, so other test data cannot interfere. */
async function setup() {
  const s = await openStore();
  const add = (title: string, over: Record<string, unknown> = {}) => createProduct(s, { title, ...over }).then((p) => p.id);
  const ids = {
    iphone: await add("Apple iPhone 15 Pro smartphone", { categoryId: "c_electronics", brand: "Apple", description: "Titanium body, 256 GB" }),
    sneakers: await add("Кроссовки беговые Nike Air Zoom", { categoryId: "c_shoes", brand: "Nike", description: "Лёгкие кроссовки для бега" }),
    lamp: await add("מנורת שולחן LED", { categoryId: "c_home", brand: "Lumi", description: "מנורה עם טעינה אלחוטית" }),
    kettle: await add("Electric kettle 1.7 L", { categoryId: "c_home", brand: "Bosch", description: "Fast boil, steel body", tags: ["kitchen"] }),
    case: await add("Phone case for iPhone 15", { categoryId: "c_accessories", brand: "Spigen", description: "Clear case" }),
  };
  const search = async (q: string, extra = "") => (await client().get(`/catalog/products?seller=${s.store.id}&q=${encodeURIComponent(q)}${extra}`)) as { items: { id: string }[]; total: number; fuzzy: boolean };
  return { s, ids, search };
}

describe("search", () => {
  it("matches parts of words in any language and ranks title matches first", async () => {
    const { ids, search } = await setup();
    expect((await search("iphone")).items.map((i) => i.id).sort()).toEqual([ids.iphone, ids.case].sort());
    expect((await search("titanium smartphone")).items.map((i) => i.id)).toEqual([ids.iphone]);
    expect((await search("кросс")).items.map((i) => i.id)).toEqual([ids.sneakers]);
    expect((await search("кроссовки ")).fuzzy).toBe(false);
    expect((await search("מנורה")).items.map((i) => i.id)).toEqual([ids.lamp]);
    expect((await search("kettle bosch")).items.map((i) => i.id)).toEqual([ids.kettle]);
    // Words must all match
    expect((await search("kettle nike")).total).toBe(0);
  });

  it("ranks a title match above a description match", async () => {
    const { s, search } = await setup();
    const table = (await createProduct(s, { title: "Oak table", description: "Looks great with a wooden chair next to it" })).id;
    const chair = (await createProduct(s, { title: "Wooden chair" })).id;
    expect((await search("wooden chair")).items.map((i) => i.id)).toEqual([chair, table]);
  });

  it("finds products by category name in Russian, English and Hebrew, and by tags", async () => {
    const { ids, search } = await setup();
    for (const q of ["обувь", "shoes", "הנעלה"]) expect((await search(q)).items.map((i) => i.id)).toEqual([ids.sneakers]);
    for (const q of ["электроника", "electronics", "אלקטרוניקה"]) expect((await search(q)).items.map((i) => i.id)).toContain(ids.iphone);
    expect((await search("kitchen")).items.map((i) => i.id)).toEqual([ids.kettle]);
  });

  it("tolerates typos, swapped letters, ё/е and Hebrew final letters", async () => {
    const { ids, search } = await setup();
    const typo = await search("iphnoe");
    expect(typo.fuzzy).toBe(true);
    expect(typo.items[0].id).toBe(ids.iphone);
    expect((await search("кросовки")).items.map((i) => i.id)).toEqual([ids.sneakers]);
    expect((await search("ketle")).items.map((i) => i.id)).toEqual([ids.kettle]);
    expect((await search("лёгкие")).items.map((i) => i.id)).toEqual([ids.sneakers]);
    expect((await search("מנורת")).items.map((i) => i.id)).toEqual([ids.lamp]);
    expect((await search("zzzzqqq")).total).toBe(0);
  });

  it("handles short words and combines search with filters and sorting", async () => {
    const { ids, search } = await setup();
    expect((await search("15")).items.map((i) => i.id).sort()).toEqual([ids.iphone, ids.case].sort());
    expect((await search("iphone", "&sort=price_asc")).total).toBe(2);
    expect((await search("iphone", "&brand=Spigen")).items.map((i) => i.id)).toEqual([ids.case]);
  });

  it("reindexes a product when it is edited", async () => {
    const { s, ids, search } = await setup();
    const detail = await s.get(`/seller/products/${ids.kettle}`);
    await s.post("/seller/products", { ...detail.product, id: ids.kettle, title: "Glass teapot", variants: detail.variants.map((v: any) => ({ id: v.id, options: v.options, stock: v.stock, priceDelta: v.priceDelta })) });
    expect((await search("teapot")).items.map((i) => i.id)).toEqual([ids.kettle]);
    expect((await search("kettle")).total).toBe(0);
  });

  it("normalizes text and measures edit distance with transpositions", () => {
    expect(normalize("Ёлка ПРИВЕТ")).toBe("елка привет");
    expect(normalize("שלום")).toBe("שלומ");
    expect(normalize("Café")).toBe("cafe");
    expect(editDistance("iphnoe", "iphone")).toBe(1);
    expect(editDistance("kettle", "ketle")).toBe(1);
    expect(editDistance("abc", "xyz")).toBe(3);
  });
});

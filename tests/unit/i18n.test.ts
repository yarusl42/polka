import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Loads a fresh copy of the i18n module, as a page load would, with the given URL and saved language. */
async function load(opts: { url?: string; saved?: string; navigator?: string } = {}) {
  vi.resetModules();
  localStorage.clear();
  if (opts.saved) localStorage.setItem("polka.locale", opts.saved);
  window.history.replaceState(null, "", opts.url ?? "/");
  if (opts.navigator) vi.spyOn(navigator, "language", "get").mockReturnValue(opts.navigator);
  return import("@/i18n");
}

beforeEach(() => vi.restoreAllMocks());
afterEach(() => window.history.replaceState(null, "", "/"));

describe("language detection", () => {
  it("uses ?lang= from the URL and remembers it", async () => {
    const i18n = await load({ url: "/catalog?lang=he", saved: "en" });
    expect(i18n.getLocale()).toBe("he");
    expect(i18n.isRtl()).toBe(true);
    expect(localStorage.getItem("polka.locale")).toBe("he");
  });

  it("ignores an unknown ?lang= and falls back to the saved choice", async () => {
    const i18n = await load({ url: "/?lang=xx", saved: "en" });
    expect(i18n.getLocale()).toBe("en");
  });

  it("falls back to the browser language, then Russian", async () => {
    expect((await load({ navigator: "he-IL" })).getLocale()).toBe("he");
    expect((await load({ navigator: "en-US" })).getLocale()).toBe("en");
    expect((await load({ navigator: "fr-FR" })).getLocale()).toBe("ru");
  });

  it("sets lang and dir on the document", async () => {
    const i18n = await load({ saved: "he" });
    i18n.applyDocumentLocale();
    expect(document.documentElement.lang).toBe("he");
    expect(document.documentElement.dir).toBe("rtl");
  });
});

describe("t()", () => {
  it("fills placeholders", async () => {
    const { t } = await load({ saved: "en" });
    expect(t("customer.catalog.results", { q: "lamp" })).toBe("Results for “lamp”");
  });

  it("picks Russian plural forms", async () => {
    const { t } = await load({ saved: "ru" });
    expect(t("customer.catalog.other", { count: 1 })).toBe("1 товар");
    expect(t("customer.catalog.other", { count: 3 })).toBe("3 товара");
    expect(t("customer.catalog.other", { count: 5 })).toBe("5 товаров");
    expect(t("customer.catalog.other", { count: 21 })).toBe("21 товар");
  });

  it("picks English and Hebrew plural forms", async () => {
    expect((await load({ saved: "en" })).t("customer.catalog.other", { count: 1 })).toBe("1 item");
    expect((await load({ saved: "en" })).t("customer.catalog.other", { count: 2 })).toBe("2 items");
    const he = await load({ saved: "he" });
    expect(he.t("customer.catalog.other", { count: 1 })).toBe("פריט אחד");
    expect(he.t("customer.catalog.other", { count: 7 })).toBe("7 פריטים");
  });

  it("formats the number inside plurals for the language", async () => {
    const { t } = await load({ saved: "en" });
    expect(t("customer.catalog.other", { count: 1200 })).toBe("1,200 items");
  });

  it("returns the key for an unknown string and reports server codes it knows", async () => {
    const { t, has } = await load({ saved: "en" });
    expect(t("no.such.key")).toBe("no.such.key");
    expect(has("errors.not_found")).toBe(true);
    expect(has("errors.made_up_code")).toBe(false);
  });

  it("switches language without reloading when asked", async () => {
    const i18n = await load({ saved: "ru" });
    i18n.setLocale("en", { reload: false });
    expect(i18n.getLocale()).toBe("en");
    expect(localStorage.getItem("polka.locale")).toBe("en");
  });
});

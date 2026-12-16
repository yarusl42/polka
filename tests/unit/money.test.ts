import { beforeEach, describe, expect, it, vi } from "vitest";

const RATES = { ILS: 1, USD: 0.27, EUR: 0.25, RUB: 25 };

/** Fresh modules with the given language, chosen currency and page. Rates come from a stubbed GET /api/rates. */
async function load(opts: { locale?: string; currency?: string; path?: string } = {}) {
  vi.resetModules();
  localStorage.clear();
  localStorage.setItem("polka.locale", opts.locale ?? "en");
  if (opts.currency) localStorage.setItem("polka.currency", JSON.stringify(opts.currency));
  window.history.replaceState(null, "", opts.path ?? "/");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ rates: RATES }), { status: 200 })));
  const currency = await import("@/lib/currency");
  const utils = await import("@/lib/utils");
  await currency.loadRates();
  return { ...currency, ...utils };
}

const plain = (s: string) => s.replace(/[\u200e\u200f]/g, "").replace(/[\u00a0\u202f]/g, " ").trim();

beforeEach(() => vi.unstubAllGlobals());

describe("money()", () => {
  it("shows shekels by default and drops whole cents", async () => {
    const { money } = await load();
    expect(plain(money(1299))).toBe("₪1,299");
    expect(plain(money(19.9))).toBe("₪19.90");
  });

  it("formats for the language", async () => {
    expect(plain((await load({ locale: "ru" })).money(1299))).toBe("1 299 ₪");
    expect(plain((await load({ locale: "he" })).money(1299))).toMatch(/1,299 ₪/);
  });

  it("converts into the chosen display currency", async () => {
    const m = await load({ currency: "USD" });
    expect(m.displayCurrency()).toBe("USD");
    expect(plain(m.money(1000))).toBe("$270");
    expect(m.currencySymbol()).toBe("$");
    // Forced shekels, e.g. for amounts that were charged
    expect(plain(m.money(1000, { currency: "ILS" }))).toBe("₪1,000");
  });

  it("round-trips prices typed in the display currency back to shekels", async () => {
    const m = await load({ currency: "EUR" });
    expect(m.fromDisplay(m.convert(400))).toBeCloseTo(400, 6);
    expect(m.fromDisplay(25)).toBeCloseTo(100, 6);
  });

  it("keeps seller and pickup workspaces in shekels", async () => {
    const m = await load({ currency: "USD", path: "/seller/finance" });
    expect(m.displayCurrency()).toBe("ILS");
    expect(plain(m.money(1000))).toBe("₪1,000");
  });

  it("shows shekels until a rate is known", async () => {
    vi.resetModules();
    localStorage.clear();
    localStorage.setItem("polka.currency", JSON.stringify("EUR"));
    const c = await import("@/lib/currency");
    expect(c.displayCurrency()).toBe("ILS");
  });

  it("notifies subscribers when the currency changes", async () => {
    const m = await load();
    const fn = vi.fn();
    const off = m.subscribeCurrency(fn);
    m.setCurrency("RUB");
    m.setCurrency("not-a-currency");
    off();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(m.selectedCurrency()).toBe("RUB");
    expect(JSON.parse(localStorage.getItem("polka.currency")!)).toBe("RUB");
  });
});

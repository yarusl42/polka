/**
 * Display currency. Prices are stored and charged in shekels (ILS); other currencies are converted for display
 * using rates from the server (`GET /api/rates`). The choice is kept in localStorage and on the account.
 */
export const CURRENCIES = [
  { code: "ILS", symbol: "₪" },
  { code: "USD", symbol: "$" },
  { code: "EUR", symbol: "€" },
  { code: "RUB", symbol: "₽" },
] as const;
export type CurrencyCode = (typeof CURRENCIES)[number]["code"];

const KEY = "polka.currency";
const RATES_KEY = "polka.rates";
const isCode = (c: unknown): c is CurrencyCode => CURRENCIES.some((x) => x.code === c);

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

let currency: CurrencyCode = (() => {
  const saved = load<string>(KEY, "ILS");
  return isCode(saved) ? saved : "ILS";
})();
let rates: Partial<Record<CurrencyCode, number>> = load(RATES_KEY, { ILS: 1 });
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version++;
  listeners.forEach((l) => l());
};

export const subscribeCurrency = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const getCurrencyVersion = () => version;

/** Seller and pickup point workspaces always work in shekels, the currency orders are settled in. */
const inBusinessWorkspace = () => typeof window !== "undefined" && /^\/(seller|pickup)(\/|$)/.test(window.location.pathname);

/** The currency prices are shown in. Falls back to shekels until a rate is known. */
export function displayCurrency(): CurrencyCode {
  if (currency === "ILS" || inBusinessWorkspace() || !rates[currency]) return "ILS";
  return currency;
}
/** Whether the user picked a currency on this device (otherwise the account's choice is used). */
export const hasLocalCurrency = () => {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
};
export const selectedCurrency = () => currency;

/** Converts an amount in shekels into the display currency. */
export function convert(ils: number): number {
  const c = displayCurrency();
  return c === "ILS" ? ils : ils * (rates[c] ?? 1);
}

export function setCurrency(code: string) {
  if (!isCode(code) || code === currency) return;
  currency = code;
  try {
    localStorage.setItem(KEY, JSON.stringify(code));
  } catch {
    /* ignore */
  }
  emit();
}

export async function loadRates() {
  try {
    const res = await fetch("/api/rates", { credentials: "same-origin" });
    if (!res.ok) return;
    const data = (await res.json()) as { rates: Partial<Record<CurrencyCode, number>> };
    const changed = JSON.stringify(data.rates) !== JSON.stringify(rates);
    rates = data.rates;
    try {
      localStorage.setItem(RATES_KEY, JSON.stringify(rates));
    } catch {
      /* ignore */
    }
    if (changed) emit();
  } catch {
    /* offline: keep cached rates */
  }
}

/** Converts an amount typed in the display currency back to shekels. */
export function fromDisplay(v: number): number {
  const c = displayCurrency();
  return c === "ILS" ? v : v / (rates[c] ?? 1);
}

export const currencySymbol = () => CURRENCIES.find((c) => c.code === displayCurrency())!.symbol;

import { Router } from "express";
import { h } from "./http.js";

/**
 * Exchange rates for showing prices in other currencies. Everything is priced and charged in shekels (ILS);
 * other currencies are for display only.
 *
 * Rates come from RATES_URL (default: open.er-api.com, free, no key) and are cached for RATES_TTL_HOURS.
 * If the source cannot be reached the server falls back to RATES_FALLBACK (JSON) or the built-in values below.
 */
export const CURRENCIES = ["ILS", "USD", "EUR", "RUB"] as const;
export type Currency = (typeof CURRENCIES)[number];
type Rates = Record<Currency, number>;

const BUILT_IN: Rates = { ILS: 1, USD: 0.27, EUR: 0.25, RUB: 24 };
const TTL = Number(process.env.RATES_TTL_HOURS ?? 12) * 3600_000;
const URL_ = process.env.RATES_URL ?? "https://open.er-api.com/v6/latest/ILS";
const ONLINE = process.env.RATES_OFFLINE !== "true" && process.env.NODE_ENV !== "test";

function fallback(): Rates {
  try {
    const custom = process.env.RATES_FALLBACK ? JSON.parse(process.env.RATES_FALLBACK) : {};
    return { ...BUILT_IN, ...pick(custom), ILS: 1 };
  } catch {
    return BUILT_IN;
  }
}

function pick(src: Record<string, unknown>): Partial<Rates> {
  const out: Partial<Rates> = {};
  for (const c of CURRENCIES) {
    const v = Number(src[c]);
    if (Number.isFinite(v) && v > 0) out[c] = v;
  }
  return out;
}

let cache: { rates: Rates; updatedAt: string; source: "live" | "fallback"; fetchedAt: number } | null = null;
let inflight: Promise<void> | null = null;

async function refresh() {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(URL_, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`rates HTTP ${res.status}`);
    const data = (await res.json()) as { rates?: Record<string, unknown>; time_last_update_unix?: number };
    const live = pick(data.rates ?? {});
    if (Object.keys(live).length < CURRENCIES.length) throw new Error("rates incomplete");
    cache = { rates: { ...(live as Rates), ILS: 1 }, updatedAt: new Date((data.time_last_update_unix ?? Date.now() / 1000) * 1000).toISOString(), source: "live", fetchedAt: Date.now() };
  } catch (e) {
    console.warn(`[rates] using fallback rates: ${(e as Error).message}`);
    // Retry sooner than the normal TTL
    cache = { rates: fallback(), updatedAt: new Date().toISOString(), source: "fallback", fetchedAt: Date.now() - TTL + 10 * 60_000 };
  }
}

export async function getRates() {
  if (!ONLINE) return { base: "ILS", currencies: CURRENCIES, rates: fallback(), updatedAt: new Date().toISOString(), source: "fallback" as const };
  if (!cache || Date.now() - cache.fetchedAt > TTL) {
    inflight ??= refresh().finally(() => (inflight = null));
    await inflight;
  }
  return { base: "ILS", currencies: CURRENCIES, rates: cache!.rates, updatedAt: cache!.updatedAt, source: cache!.source };
}

export const rates = Router();
rates.get("/rates", h(() => getRates()));

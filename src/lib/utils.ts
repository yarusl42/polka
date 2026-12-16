import { intlLocale } from "@/i18n";
import { convert, displayCurrency } from "./currency";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function uid(prefix = "id") {
  const rnd = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${rnd}`;
}

/**
 * Formats an amount given in shekels, in the chosen display currency and the current language:
 * "1 299 ₪", "$347", "‏1,299 ₪". Whole amounts drop the cents. Pass `currency: "ILS"` to always show shekels.
 */
export function money(ils: number, opts: { cents?: boolean; currency?: "ILS" } = {}) {
  const currency = opts.currency ?? displayCurrency();
  const n = currency === "ILS" ? ils : convert(ils);
  // Converted prices are rounded to whole units unless they are small
  const whole = Math.abs(Math.abs(n) - Math.round(Math.abs(n))) < 0.005;
  const cents = opts.cents ?? (!whole && (currency === "ILS" || Math.abs(n) < 100));
  return new Intl.NumberFormat(intlLocale(), {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(n);
}

export function compactMoney(ils: number) {
  const n = convert(ils);
  return new Intl.NumberFormat(intlLocale(), { style: "currency", currency: displayCurrency(), currencyDisplay: "narrowSymbol", notation: "compact", maximumFractionDigits: Math.abs(n) >= 10000 ? 0 : 1 }).format(n);
}

export function num(n: number) {
  return n.toLocaleString(intlLocale());
}

export function pct(n: number, digits = 0) {
  return new Intl.NumberFormat(intlLocale(), { style: "percent", maximumFractionDigits: digits }).format(n);
}

export function discountPct(price: number, original: number) {
  if (!original || original <= price) return 0;
  return Math.round((1 - price / original) * 100);
}

export function fmtDate(iso: string, withTime = false) {
  const d = new Date(iso);
  return d.toLocaleString(intlLocale(), {
    month: "short",
    day: "numeric",
    year: d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function fmtDay(iso: string) {
  return new Date(iso).toLocaleDateString(intlLocale(), { weekday: "short", month: "short", day: "numeric" });
}

/** Short axis label for a day key or ISO date ("12 дек.", "Dec 12"). */
export function fmtShortDay(iso: string) {
  return new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(intlLocale(), { month: "short", day: "numeric" });
}

export function fmtWeekday(iso: string) {
  return new Date(iso).toLocaleDateString(intlLocale(), { weekday: "short" });
}

export function fmtMonth(key: string) {
  return new Date(`${key}-15T12:00:00`).toLocaleDateString(intlLocale(), { month: "short" });
}

export function relTime(iso: string) {
  const rtf = new Intl.RelativeTimeFormat(intlLocale(), { numeric: "auto" });
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const m = Math.round(diff / 60);
  if (Math.abs(m) < 1) return rtf.format(0, "second");
  if (Math.abs(m) < 60) return rtf.format(m, "minute");
  const h = Math.round(m / 60);
  if (Math.abs(h) < 24) return rtf.format(h, "hour");
  const d = Math.round(h / 24);
  if (Math.abs(d) < 30) return rtf.format(d, "day");
  return fmtDate(iso);
}

export function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function addDays(d: Date, days: number) {
  const r = new Date(d);
  r.setDate(r.getDate() + days);
  return r;
}

export function dayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

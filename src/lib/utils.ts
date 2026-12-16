import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function uid(prefix = "id") {
  const rnd = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${rnd}`;
}

let currencySymbol = "₪";
export function setCurrency(sym: string) {
  currencySymbol = sym;
}

const NBSP = "\u00A0";

/** Formats an amount in shekels, Russian style: "1 299 ₪", "84,50 ₪". Whole amounts drop the agorot. */
export function money(n: number, opts: { cents?: boolean } = {}) {
  const v = Math.abs(n);
  const whole = Math.abs(v - Math.round(v)) < 0.005;
  const cents = opts.cents ?? !whole;
  const s = v.toLocaleString("ru-RU", {
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  });
  return `${n < 0 ? "−" : ""}${s}${NBSP}${currencySymbol}`;
}

export function compactMoney(n: number) {
  if (Math.abs(n) >= 1000) return `${(n / 1000).toLocaleString("ru-RU", { maximumFractionDigits: n >= 10000 ? 0 : 1 })}${NBSP}тыс.${NBSP}${currencySymbol}`;
  return `${Math.round(n)}${NBSP}${currencySymbol}`;
}

export function num(n: number) {
  return n.toLocaleString("ru-RU");
}

export function discountPct(price: number, original: number) {
  if (!original || original <= price) return 0;
  return Math.round((1 - price / original) * 100);
}

export function fmtDate(iso: string, withTime = false) {
  const d = new Date(iso);
  return d.toLocaleString("ru-RU", {
    month: "short",
    day: "numeric",
    year: d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function fmtDay(iso: string) {
  return new Date(iso).toLocaleDateString("ru-RU", { weekday: "short", month: "short", day: "numeric" });
}

export function relTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.round(diff / 60000);
  if (m < 1) return "только что";
  if (m < 60) return `${m} мин назад`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} ч назад`;
  const d = Math.round(h / 24);
  if (d < 30) return `${plural(d, "день", "дня", "дней")} назад`;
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

/** Russian plural: plural(5, "товар", "товара", "товаров") → "5 товаров". */
export function plural(n: number, one: string, few: string, many: string) {
  return `${num(n)} ${pluralWord(n, one, few, many)}`;
}

export function pluralWord(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}

/** Deterministic PRNG for seed data. */
export function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

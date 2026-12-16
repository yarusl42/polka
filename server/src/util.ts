import crypto from "node:crypto";

export function uid(prefix: string) {
  return `${prefix}_${crypto.randomBytes(9).toString("base64url")}`;
}

export function now() {
  return new Date().toISOString();
}

export function addDays(d: Date, days: number) {
  const r = new Date(d);
  r.setDate(r.getDate() + days);
  return r;
}

export function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function dayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function sha256(s: string) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function randomDigits(n: number) {
  let s = "";
  while (s.length < n) s += crypto.randomInt(0, 10).toString();
  return s;
}

export function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "store";
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { AppNotification, Transaction } from "@/lib/types";

const SRC = fs.readFileSync(path.resolve(__dirname, "../../src/lib/messages.ts"), "utf8");
const section = (fn: string) => SRC.slice(SRC.indexOf(`export function ${fn}`), SRC.indexOf("\n}\n", SRC.indexOf(`export function ${fn}`)));
const cases = (fn: string) => [...section(fn).matchAll(/case "([a-z_]+)"/g)].map((m) => m[1]);

/** Typical parameters the server sends with notifications, enough for every template. */
const PARAMS = {
  name: "Studio Nord", number: "P-1001", count: 2, amount: 120, seller: "Studio Nord", tracking: "TRK1", code: "1234",
  title: "Lamp", note: "Blurry photos", rate: 0.12, store: "Studio Nord", from: "Dana", subject: "Late", kind: "store",
  type: "product", reason: "damaged", point: "Center", product: "Lamp", stock: 1, threshold: 5, days: 3, rating: 5,
  orderNumber: "P-1001", returnNumber: "R-1", date: "2026-12-01",
};

async function load(locale: string) {
  vi.resetModules();
  localStorage.setItem("polka.locale", locale);
  return import("@/lib/messages");
}

describe.each(["ru", "en", "he"])("notification texts in %s", (locale) => {
  it("every notification type renders a real title and body", async () => {
    const { notificationText } = await load(locale);
    const types = cases("notificationText");
    expect(types.length).toBeGreaterThan(40);
    for (const type of types) {
      const n = { id: "n", type, params: PARAMS, link: null, readAt: null, createdAt: new Date().toISOString() } as unknown as AppNotification;
      const { title, body } = notificationText(n);
      expect(title, type).toBeTruthy();
      expect(`${title} ${body}`, type).not.toMatch(/\b(messages|notify)\.[a-zA-Z]/); // no raw keys
      expect(`${title} ${body}`, type).not.toMatch(/[{}]/); // no unfilled placeholders
    }
  });

  it("every ledger entry type has a description", async () => {
    const { transactionText } = await load(locale);
    for (const type of cases("transactionText")) {
      const text = transactionText({ type, orderNumber: "P-1", returnNumber: "D-2001" } as unknown as Transaction);
      expect(text, type).toBeTruthy();
      expect(text, type).not.toMatch(/[{}]|\b(messages|notify)\./);
    }
  });

  it("shows dispute refunds with their dispute and order numbers", async () => {
    const { transactionText } = await load(locale);
    const text = transactionText({ type: "dispute_refund", orderNumber: "P-1001", returnNumber: "D-2001" } as unknown as Transaction);
    expect(text).toContain("D-2001");
    expect(text).toContain("P-1001");
  });
});

describe("conversation labels", () => {
  it("label every dispute and report reason the server accepts", async () => {
    const server = (f: string) => fs.readFileSync(path.resolve(__dirname, "../../server/src/routes", f), "utf8");
    const list = (src: string, name: string) => [...src.match(new RegExp(`${name}\\s*=\\s*\\[([^\\]]*)\\]`))![1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    vi.resetModules();
    localStorage.setItem("polka.locale", "en");
    const labels = await import("@/lib/conversations");
    for (const r of list(server("messages.ts"), "DISPUTE_REASONS")) expect(labels.DISPUTE_REASON_LABEL[r], r).toBeTruthy();
    for (const r of list(server("misc.ts"), "REPORT_REASONS")) expect(labels.REPORT_REASON_LABEL[r], r).toBeTruthy();
  });
});

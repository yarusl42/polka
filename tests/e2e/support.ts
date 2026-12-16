import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import en from "../../src/i18n/en";
import { ADMIN_EMAIL, API_PORT, PASSWORD } from "./constants";

/**
 * Helpers for the browser tests. Screens are driven by their visible English labels, taken from the
 * app's own dictionary (`L.key`), so a copy change doesn't break the tests but a missing button does.
 * Setup that isn't the subject of a test goes through the API with the same cookies as the page.
 */
export const L = en as Record<string, string>;
/** A label with placeholders filled in, e.g. lf("customer.checkout.pay2", { total: "₪100" }). */
export const lf = (key: string, params: Record<string, string | number>) => L[key].replace(/\{(\w+)\}/g, (_, k) => String(params[k]));
export const API = `http://localhost:${API_PORT}`;

let seq = 0;
export const uniq = (s: string) => `${s}${++seq}${Date.now().toString(36).slice(-4)}`;

export interface Actor {
  context: BrowserContext;
  page: Page;
  email: string;
  name: string;
  /** JSON API calls with this actor's session. */
  api: ReturnType<typeof apiOf>;
}

function apiOf(request: APIRequestContext) {
  const send = async (method: string, path: string, data?: unknown) => {
    const r = await request.fetch(`/api${path}`, { method, data, headers: { "x-requested-with": "polka" } });
    const body = r.status() === 204 ? null : await r.json().catch(() => null);
    if (!r.ok()) throw new Error(`${method} ${path} -> ${r.status()} ${JSON.stringify(body)}`);
    return body;
  };
  return {
    get: (p: string) => send("GET", p),
    post: (p: string, d: unknown = {}) => send("POST", p, d),
    put: (p: string, d: unknown = {}) => send("PUT", p, d),
    del: (p: string) => send("DELETE", p),
    /** Uploads a small PDF as a business document. */
    uploadDoc: async (name = "license.pdf") => {
      const r = await request.post("/api/documents", {
        headers: { "x-requested-with": "polka" },
        multipart: { file: { name, mimeType: "application/pdf", buffer: PDF } },
      });
      expect(r.ok(), await r.text()).toBe(true);
      return (await r.json()).id as string;
    },
  };
}

export const PDF = Buffer.from("%PDF-1.4\n% Polka test document\n");

/** A fresh browser session in English that collects page errors (checked by expectNoErrors). */
export async function newActor(browser: Browser, name: string, opts: { locale?: "en" | "ru" | "he"; email?: string; signUp?: boolean } = {}): Promise<Actor> {
  const context = await browser.newContext();
  await context.addInitScript((l) => localStorage.getItem("polka.locale") || localStorage.setItem("polka.locale", l), opts.locale ?? "en");
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  (page as Page & { errors: string[] }).errors = errors;
  const email = opts.email ?? `${uniq(name.split(" ")[0].toLowerCase())}@e2e.test`;
  const actor: Actor = { context, page, email, name, api: apiOf(context.request) };
  if (opts.signUp !== false) {
    const r = await context.request.post("/api/auth/register", { headers: { "x-requested-with": "polka" }, data: { name, email, password: PASSWORD, acceptTerms: true } });
    if (r.status() === 409) await actor.api.post("/auth/login", { email, password: PASSWORD });
    else expect(r.ok(), await r.text()).toBe(true);
  }
  return actor;
}

export function expectNoErrors(...actors: Actor[]) {
  for (const a of actors) expect((a.page as Page & { errors: string[] }).errors, `${a.name}: uncaught errors in the page`).toEqual([]);
}

/** The marketplace admin (signs up the first time, signs in afterwards). */
export const admin = (browser: Browser) => newActor(browser, "Admin Person", { email: ADMIN_EMAIL });

// ---------- Fixtures through the API ----------

export async function storeViaApi(a: Actor, opts: { approveWith?: Actor } = {}) {
  const name = uniq("Studio ");
  await a.api.put("/seller/store/store", { name, description: "Lamps and decor", categoryIds: ["c_home"], city: "Tel Aviv", contactEmail: "hi@store.test", contactPhone: "+972 50 123 4567", color: "#2B59C3" });
  await a.api.put("/seller/store/business", { businessType: "company", legalName: "Store Ltd", taxId: "515123456", legalAddress: "Allenby 1, Tel Aviv", documentIds: [await a.api.uploadDoc()] });
  await a.api.put("/seller/store/shipping", { warehouseAddress: "Herzl 10, Tel Aviv", handlingDays: 2 });
  await a.api.put("/seller/store/payouts", { holder: "Store Ltd", bank: "Leumi", account: "12-345-67891234" });
  const store = await a.api.post("/seller/store/submit", { acceptTerms: true });
  if (opts.approveWith) await opts.approveWith.api.post(`/admin/stores/${store.id}/approve`);
  return { id: store.id as string, name };
}

export async function pointViaApi(a: Actor, approveWith: Actor) {
  const name = uniq("Pickup ");
  await a.api.put("/pickup/point/location", { name, city: "Tel Aviv", address: "Dizengoff 100", directions: "Next to the cafe", phone: "+972 3 555 1234" });
  await a.api.put("/pickup/point/hours", { hours: Array.from({ length: 7 }, () => ({ open: true, from: "08:00", to: "22:00" })), storageDays: 7, capacity: 200, acceptsReturns: true });
  await a.api.put("/pickup/point/business", { legalName: "Point Ltd", taxId: "123456789", holder: "Point Ltd", bank: "Hapoalim", account: "123456789", documentIds: [await a.api.uploadDoc()] });
  const point = await a.api.post("/pickup/point/submit", { acceptTerms: true });
  await approveWith.api.post(`/admin/points/${point.id}/approve`);
  return { id: point.id as string, name };
}

export async function productViaApi(seller: Actor, over: Record<string, unknown> = {}) {
  const title = (over.title as string) ?? uniq("Desk lamp ");
  const id: string = await seller.api.post("/seller/products", {
    title, categoryId: "c_home", description: "A desk lamp with wireless charging and a dimmer", price: 100, status: "published",
    variantAxes: [], variants: [{ options: {}, stock: 10 }], ...over,
  });
  const detail = await seller.api.get(`/seller/products/${id}`);
  return { id, title, variantId: detail.variants[0].id as string };
}

export async function orderViaApi(customer: Actor, pointId: string, product: { id: string; variantId: string }) {
  await customer.api.post("/me/cart", { productId: product.id, variantId: product.variantId, qty: 1 });
  return (await customer.api.post("/orders/checkout", { pickupPointId: pointId, newCard: { number: "4242 4242 4242 4242", name: "TEST USER", expiry: "12/39", cvc: "123" } })) as { id: string; number: string };
}

/** Seller confirms, packs and ships; the pickup point receives; optionally the customer collects. */
export async function deliverViaApi(seller: Actor, point: Actor, orderId: string, opts: { collect?: boolean } = {}) {
  const fs = (await seller.api.get("/seller/orders")).filter((f: { orderId: string }) => f.orderId === orderId);
  for (const f of fs) for (const step of ["confirm", "pack", "ship"]) await seller.api.post(`/seller/fulfillments/${f.fulfillmentId}/${step}`);
  const incoming = (await point.api.get("/pickup/incoming")).filter((r: { orderId: string }) => r.orderId === orderId);
  await point.api.post("/pickup/receive", { ids: incoming.map((r: { fulfillmentId: string }) => r.fulfillmentId) });
  if (opts.collect) await point.api.post(`/pickup/orders/${orderId}/collect`);
}

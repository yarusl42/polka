import request from "supertest";
import { expect } from "vitest";
import { app } from "../src/index.js";

export type Body = Record<string, unknown> | unknown[] | undefined;
export interface Res { status: number; body: any; headers: Record<string, any> }

/** A browser-like API client with its own cookie jar. */
export function client() {
  const agent = request.agent(app);
  const send = (method: "get" | "post" | "put" | "patch" | "delete", path: string, body?: Body, opts: { csrf?: boolean } = {}) => {
    let r = agent[method](`/api${path}`);
    if (opts.csrf !== false) r = r.set("x-requested-with", "polka");
    return (body === undefined ? r : r.send(body as object)) as unknown as Promise<Res>;
  };
  return {
    agent,
    raw: send,
    get: (p: string) => ok(send("get", p)),
    post: (p: string, b: Body = {}) => ok(send("post", p, b)),
    put: (p: string, b: Body = {}) => ok(send("put", p, b)),
    patch: (p: string, b: Body = {}) => ok(send("patch", p, b)),
    del: (p: string) => ok(send("delete", p)),
    /** Expects the request to fail with this error code (and status when given). Returns the error body. */
    fails: async (method: "get" | "post" | "put" | "patch" | "delete", p: string, b: Body, code: string, status?: number) => {
      const r = await send(method, p, method === "get" ? undefined : b ?? {});
      expect(r.body?.error?.code, `${method.toUpperCase()} ${p} -> ${r.status} ${JSON.stringify(r.body)}`).toBe(code);
      if (status) expect(r.status).toBe(status);
      return r.body.error as { code: string; params: Record<string, unknown>; field?: string };
    },
  };
}
export type Client = ReturnType<typeof client>;

async function ok(p: Promise<Res>) {
  const r = await p;
  if (r.status >= 400) throw new Error(`HTTP ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body;
}

let seq = 0;
export const uniq = (s: string) => `${s}${++seq}${Date.now().toString(36)}`;

export async function signUp(name = "Test User", extra: Record<string, unknown> = {}) {
  const c = client();
  const email = `${uniq("u")}@test.dev`;
  const user = await c.post("/auth/register", { name, email, password: "secret123", acceptTerms: true, ...extra });
  return Object.assign(c, { user, email, password: "secret123" });
}

/** Uploads a small PDF as a business document and returns its id. */
export async function uploadDoc(c: Client, name = "license.pdf") {
  const r = await c.agent.post("/api/documents").set("x-requested-with", "polka").attach("file", Buffer.from("%PDF-1.4\n% test document\n"), name);
  if (r.status >= 400) throw new Error(`HTTP ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body.id as string;
}

let adminClient: Promise<Client & { user: any; email: string; password: string }> | undefined;
/** The marketplace admin (admin@test.dev is listed in ADMIN_EMAILS for tests). One per test file. */
export function admin() {
  adminClient ??= (async () => {
    const c = client();
    const user = await c.post("/auth/register", { name: "Admin Person", email: "admin@test.dev", password: "secret123", acceptTerms: true });
    return Object.assign(c, { user, email: "admin@test.dev", password: "secret123" });
  })();
  return adminClient;
}

export const STORE = (name = uniq("Store ")) => ({ name, description: "Lamps and decor", categoryIds: ["c_home"], city: "Tel Aviv", contactEmail: "hi@store.test", contactPhone: "+972 50 123 4567", color: "#2B59C3" });
export const BUSINESS = { businessType: "company", legalName: "Store Ltd", taxId: "515123456", legalAddress: "Allenby 1, Tel Aviv" };
export const SHIPPING = { warehouseAddress: "Herzl 10, Tel Aviv", handlingDays: 2 };
export const PAYOUTS = { holder: "Store Ltd", bank: "Leumi", account: "12-345-67891234" };

/** Signs up (unless given a client), completes the store application and, unless approve is false, has the admin approve it. */
export async function openStore(c?: Client & { user: any }, opts: { approve?: boolean } = {}) {
  const s = c ?? (await signUp("Seller Person"));
  await s.put("/seller/store/store", STORE());
  await s.put("/seller/store/business", { ...BUSINESS, documentIds: [await uploadDoc(s)] });
  await s.put("/seller/store/shipping", SHIPPING);
  await s.put("/seller/store/payouts", PAYOUTS);
  let store = await s.post("/seller/store/submit", { acceptTerms: true });
  if (opts.approve !== false) {
    await (await admin()).post(`/admin/stores/${store.id}/approve`);
    store = await s.get("/seller/store");
  }
  return Object.assign(s, { store });
}

export const LOCATION = (name = uniq("Polka · Point ")) => ({ name, city: "Tel Aviv", address: "Dizengoff 100", directions: "Next to the cafe", phone: "+972 3 555 1234" });
export const HOURS = { hours: Array.from({ length: 7 }, (_, i) => ({ open: i !== 6, from: "09:00", to: "21:00" })), storageDays: 7, capacity: 200, acceptsReturns: true };
export const POINT_BUSINESS = { legalName: "Point Ltd", taxId: "123456789", holder: "Point Ltd", bank: "Hapoalim", account: "123456789" };

export async function openPoint(c?: Client & { user: any }, opts: { approve?: boolean } = {}) {
  const p = c ?? (await signUp("Point Owner"));
  await p.put("/pickup/point/location", LOCATION());
  await p.put("/pickup/point/hours", HOURS);
  await p.put("/pickup/point/business", { ...POINT_BUSINESS, documentIds: [await uploadDoc(p)] });
  let point = await p.post("/pickup/point/submit", { acceptTerms: true });
  if (opts.approve !== false) {
    await (await admin()).post(`/admin/points/${point.id}/approve`);
    point = await p.get("/pickup/point");
  }
  return Object.assign(p, { point });
}

export function productInput(over: Record<string, unknown> = {}) {
  return {
    title: uniq("Desk lamp "), categoryId: "c_home", description: "A lamp with wireless charging", price: 100, originalPrice: 120, status: "published",
    variantAxes: ["color"], variants: [{ options: { color: "White" }, stock: 10 }, { options: { color: "Black" }, stock: 3, priceDelta: 20 }],
    ...over,
  };
}

export async function createProduct(seller: Client, over: Record<string, unknown> = {}) {
  const id: string = await seller.post("/seller/products", productInput(over));
  const detail = await seller.get(`/seller/products/${id}`);
  return { id, variants: detail.variants as { id: string; options: Record<string, string>; stock: number }[] };
}

export const CARD = { number: "4242 4242 4242 4242", name: "TEST USER", expiry: "12/39", cvc: "123" };

/** Adds items to the cart and checks out with a new card. */
export async function buy(customer: Client, pointId: string, lines: { productId: string; variantId: string; qty: number }[]) {
  for (const l of lines) await customer.post("/me/cart", l);
  return (await customer.post("/orders/checkout", { pickupPointId: pointId, newCard: CARD })) as { id: string; number: string };
}

/** Moves every parcel of an order through seller and pickup steps until it is ready (and optionally collected). */
export async function deliver(sellers: Client[], operator: Client, orderId: string, opts: { collect?: boolean } = {}) {
  for (const s of sellers) {
    const fs = (await s.get("/seller/orders")).filter((f: any) => f.orderId === orderId);
    for (const f of fs) for (const a of ["confirm", "pack", "ship"]) await s.post(`/seller/fulfillments/${f.fulfillmentId}/${a}`);
  }
  const incoming = (await operator.get("/pickup/incoming")).filter((r: any) => r.orderId === orderId);
  await operator.post("/pickup/receive", { ids: incoming.map((r: any) => r.fulfillmentId) });
  if (opts.collect) await operator.post(`/pickup/orders/${orderId}/collect`);
}

export async function notificationTypes(c: Client) {
  return (await c.get("/notifications")).map((n: any) => n.type) as string[];
}

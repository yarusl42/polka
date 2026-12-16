import { commit, getDb } from "../db/storage";
import type { AppNotification, Database, Order, OrderEvent, Role, User } from "../db/schema";
import { aggregateStatus } from "../orderLogic";
import { sleep, uid } from "../utils";

export class ApiError extends Error {
  constructor(message: string, public code: "unauthorized" | "forbidden" | "not_found" | "invalid" | "conflict" = "invalid") {
    super(message);
  }
}

/** Simulated network round trip. Returns a deep copy so UI code can never mutate the database. */
export async function request<T>(fn: () => T, opts: { fast?: boolean } = {}): Promise<T> {
  const base = getDb().settings.networkDelayMs;
  await sleep(opts.fast ? Math.min(80, base) : base * (0.6 + Math.random() * 0.8));
  const result = fn();
  return result === undefined ? result : (structuredClone(result) as T);
}

/** Run a write inside a transaction-like commit after a simulated delay. */
export async function mutate<T>(fn: (d: Database) => T): Promise<T> {
  await sleep(getDb().settings.networkDelayMs * (0.8 + Math.random() * 0.8));
  const result = commit(fn);
  return result === undefined ? result : (structuredClone(result) as T);
}

export function currentUser(d: Database = getDb()): User | null {
  return d.users.find((u) => u.id === d.session.userId) ?? null;
}

export function requireUser(d: Database, roles?: Role[]): User {
  const u = currentUser(d);
  if (!u) throw new ApiError("Войдите, чтобы продолжить", "unauthorized");
  if (roles && !roles.includes(u.role)) throw new ApiError("Это действие недоступно для вашей учётной записи", "forbidden");
  return u;
}

export function now() {
  return new Date().toISOString();
}

export function notify(d: Database, userIds: (string | undefined)[], n: Omit<AppNotification, "id" | "userId" | "read" | "createdAt">) {
  const at = now();
  for (const userId of new Set(userIds.filter(Boolean) as string[])) {
    d.notifications.push({ ...n, id: uid("n"), userId, read: false, createdAt: at });
  }
}

export function sellerUserIds(d: Database, sellerId: string) {
  return d.users.filter((u) => u.sellerId === sellerId).map((u) => u.id);
}

export function pickupUserIds(d: Database, pickupPointId: string) {
  return d.users.filter((u) => u.pickupPointId === pickupPointId).map((u) => u.id);
}

export function addEvent(d: Database, e: Omit<OrderEvent, "id" | "createdAt" | "actorId" | "actorRole" | "actorName">, actor: User | "system") {
  const pp = actor !== "system" && actor.pickupPointId ? d.pickupPoints.find((p) => p.id === actor.pickupPointId) : undefined;
  const seller = actor !== "system" && actor.sellerId ? d.sellers.find((s) => s.id === actor.sellerId) : undefined;
  d.orderEvents.push({
    ...e,
    id: uid("ev"),
    createdAt: now(),
    actorId: actor === "system" ? "system" : actor.id,
    actorRole: actor === "system" ? "system" : actor.role,
    actorName: actor === "system" ? "Polka" : pp ? `${actor.name} · ${pp.name}` : seller ? `${actor.name} · ${seller.name}` : actor.name,
  });
}

/** Recompute an order's overall status from its fulfilments and returns. */
export function recomputeOrder(d: Database, order: Order) {
  const fs = d.fulfillments.filter((f) => f.orderId === order.id);
  let status = aggregateStatus(fs);
  const rets = d.returns.filter((r) => r.orderId === order.id);
  if (status === "collected" && rets.length) {
    if (rets.some((r) => r.status === "requested")) status = "return_requested";
    else if (rets.some((r) => r.status === "accepted")) status = "return_accepted";
    else {
      const latest = [...rets].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      status = latest.status === "refunded" ? "refunded" : "return_rejected";
    }
  }
  const prev = order.status;
  order.status = status;
  order.updatedAt = now();
  if (status === "ready" && prev !== "ready") order.readyAt = now();
  if (status === "collected" && !order.collectedAt) order.collectedAt = now();
  if (status === "cancelled" && !order.cancelledAt) order.cancelledAt = now();
  return { prev, status };
}

export function availableFor(d: Database, variantId: string) {
  const inv = d.inventory.find((r) => r.variantId === variantId);
  return inv ? Math.max(0, inv.stock - inv.reserved) : 0;
}

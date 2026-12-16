import type { Fulfillment, FulfillmentStatus, OrderStatus, ReturnStatus, Role } from "./db/schema";

/** Shared order state machine. Used by the seed generator and the mock API. */

export const FLOW: FulfillmentStatus[] = ["placed", "confirmed", "packed", "shipped", "ready", "collected"];

export const RANK: Record<FulfillmentStatus, number> = {
  placed: 0,
  confirmed: 1,
  packed: 2,
  shipped: 3,
  ready: 4,
  collected: 5,
  cancelled: -1,
};

export type FulfillmentAction = "confirm" | "pack" | "ship" | "receive" | "collect" | "cancel";

export const TRANSITIONS: Record<FulfillmentAction, { from: FulfillmentStatus[]; to: FulfillmentStatus; roles: Role[] }> = {
  confirm: { from: ["placed"], to: "confirmed", roles: ["seller"] },
  pack: { from: ["confirmed"], to: "packed", roles: ["seller"] },
  ship: { from: ["packed"], to: "shipped", roles: ["seller"] },
  receive: { from: ["shipped"], to: "ready", roles: ["pickup"] },
  collect: { from: ["ready"], to: "collected", roles: ["pickup"] },
  cancel: { from: ["placed", "confirmed", "packed"], to: "cancelled", roles: ["customer", "seller"] },
};

export const ACTION_LABEL: Record<FulfillmentAction, string> = {
  confirm: "подтвердить",
  pack: "упаковать",
  ship: "отправить",
  receive: "принять",
  collect: "выдать",
  cancel: "отменить",
};

export const ROLE_LABEL: Record<Role, string> = {
  customer: "покупатель",
  seller: "продавец",
  pickup: "пункт выдачи",
};

export function canTransition(action: FulfillmentAction, from: FulfillmentStatus, role: Role) {
  const t = TRANSITIONS[action];
  return t.from.includes(from) && t.roles.includes(role);
}

export class TransitionError extends Error {}

export function assertTransition(action: FulfillmentAction, from: FulfillmentStatus, role: Role) {
  const t = TRANSITIONS[action];
  if (!t.roles.includes(role)) throw new TransitionError(`Действие «${ACTION_LABEL[action]}» доступно только для ролей: ${t.roles.map((r) => ROLE_LABEL[r]).join(", ")}`);
  if (!t.from.includes(from))
    throw new TransitionError(`Нельзя выполнить «${ACTION_LABEL[action]}»: статус заказа «${STATUS_LABEL[from]}»`);
  return t.to;
}

/** Order status derived from its per-seller fulfilments (slowest one wins). */
export function aggregateStatus(fs: Pick<Fulfillment, "status">[]): OrderStatus {
  const active = fs.filter((f) => f.status !== "cancelled");
  if (active.length === 0) return "cancelled";
  let min = active[0].status;
  for (const f of active) if (RANK[f.status] < RANK[min]) min = f.status;
  return min;
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  placed: "Оформлен",
  confirmed: "Подтверждён",
  packed: "Упакован",
  shipped: "В пути",
  ready: "Готов к выдаче",
  collected: "Получен",
  cancelled: "Отменён",
  return_requested: "Запрошен возврат",
  return_accepted: "Возврат принят",
  return_rejected: "Возврат отклонён",
  refunded: "Деньги возвращены",
};

export const RETURN_LABEL: Record<ReturnStatus, string> = {
  requested: "На рассмотрении",
  accepted: "Принят",
  rejected: "Отклонён",
  refunded: "Деньги возвращены",
};

export type Tone = "neutral" | "info" | "progress" | "success" | "warning" | "danger" | "brand";

export const STATUS_TONE: Record<OrderStatus, Tone> = {
  placed: "info",
  confirmed: "info",
  packed: "progress",
  shipped: "progress",
  ready: "brand",
  collected: "success",
  cancelled: "neutral",
  return_requested: "warning",
  return_accepted: "warning",
  return_rejected: "danger",
  refunded: "neutral",
};

export const RETURN_TONE: Record<ReturnStatus, Tone> = {
  requested: "warning",
  accepted: "info",
  rejected: "danger",
  refunded: "success",
};

export const OPEN_STATUSES: FulfillmentStatus[] = ["placed", "confirmed", "packed", "shipped", "ready"];

export const RETURN_WINDOW_DAYS = 14;
export const RETURN_REASONS = [
  "Не подошёл размер",
  "Товар повреждён или с браком",
  "Не соответствует описанию",
  "Прислали не тот товар",
  "Передумал",
];

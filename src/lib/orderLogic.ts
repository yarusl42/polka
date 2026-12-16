import type { FulfillmentStatus, OrderStatus, ReturnStatus } from "./types";
import { t } from "@/i18n";

/** Order status metadata shared by the customer, seller and pickup views. */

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

export const STATUS_LABEL: Record<OrderStatus, string> = {
  placed: t("orderLogic.placed"),
  confirmed: t("orderLogic.confirmed"),
  packed: t("orderLogic.packed"),
  shipped: t("orderLogic.transit"),
  ready: t("orderLogic.readyPickup"),
  collected: t("orderLogic.received"),
  cancelled: t("orderLogic.cancelled"),
  return_requested: t("orderLogic.returnRequested"),
  return_accepted: t("orderLogic.returnAccepted"),
  return_rejected: t("orderLogic.returnRejected"),
  refunded: t("orderLogic.moneyRefunded"),
};

export const RETURN_LABEL: Record<ReturnStatus, string> = {
  requested: t("orderLogic.underReview"),
  accepted: t("orderLogic.accepted"),
  rejected: t("orderLogic.rejected"),
  refunded: t("orderLogic.moneyRefunded"),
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
export const RETURN_REASONS = ["size", "damaged", "not_as_described", "wrong_item", "changed_mind"] as const;
export const RETURN_REASON_LABEL: Record<string, string> = {
  size: t("orderLogic.wrongSize"),
  damaged: t("orderLogic.itemDamagedDefective"),
  not_as_described: t("orderLogic.notDescribed"),
  wrong_item: t("orderLogic.receivedWrongItem"),
  changed_mind: t("orderLogic.changedMyMind"),
};

export const CUSTOMER_CANCEL_REASONS = ["changed_mind", "better_price", "mistake", "too_long"] as const;
export const SELLER_CANCEL_REASONS = ["out_of_stock", "damaged_in_warehouse", "cannot_ship", "fraud"] as const;
export const CANCEL_REASON_LABEL: Record<string, string> = {
  changed_mind: t("orderLogic.changedMyMind2"),
  better_price: t("orderLogic.foundCheaper"),
  mistake: t("orderLogic.orderedMistake"),
  too_long: t("orderLogic.deliveryTakesTooLong"),
  out_of_stock: t("orderLogic.productSoldOut"),
  damaged_in_warehouse: t("orderLogic.itemDamagedWarehouse"),
  cannot_ship: t("orderLogic.tShipTime"),
  fraud: t("orderLogic.suspectedFraud"),
};

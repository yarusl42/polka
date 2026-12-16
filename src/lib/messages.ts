import type { AppNotification, OrderEvent, PickupOperation, Transaction } from "./types";
import { CANCEL_REASON_LABEL, RETURN_REASON_LABEL } from "./orderLogic";
import { money } from "./utils";
import { t } from "@/i18n";

type P = Record<string, any>;
const reasonText = (r: unknown) => (typeof r === "string" ? CANCEL_REASON_LABEL[r] ?? RETURN_REASON_LABEL[r] ?? r : "");

export function notificationText(n: AppNotification): { title: string; body: string } {
  const p = n.params as P;
  switch (n.type) {
    case "welcome": return { title: t("messages.welcome", { name: p.name }), body: t("messages.shopIndependentStoresPick") };
    case "order_new": return { title: t("messages.newOrder"), body: t("messages.orderPcsConfirmStart", { number: p.number, count: p.count, amount: money(p.amount) }) };
    case "order_confirmed": return { title: t("messages.orderConfirmed"), body: t("messages.confirmedOrderPreparing", { seller: p.seller, number: p.number }) };
    case "order_packed": return { title: t("messages.orderPacked"), body: t("messages.packedOrderSoonSent", { seller: p.seller, number: p.number }) };
    case "order_shipped": return { title: t("messages.orderShipped"), body: t("messages.orderWasSentPickup", { number: p.number, tracking: p.tracking }) };
    case "parcel_incoming": return { title: t("messages.parcelItsWay"), body: t("messages.orderItsWayTracking", { number: p.number, seller: p.seller, tracking: p.tracking }) };
    case "order_ready": return { title: t("messages.readyPickup"), body: t("messages.orderWaitingGivePickup", { number: p.number, code: p.code }) };
    case "order_collected": return { title: t("messages.orderReceived"), body: t("messages.thankPurchaseRateItems", { number: p.number }) };
    case "order_completed": return { title: t("messages.orderHandedCustomer"), body: t("messages.orderWasReceivedMoney", { number: p.number }) };
    case "order_cancelled_by_customer": return { title: t("messages.customerCancelledOrder"), body: t("messages.orderStockReservationWas", { number: p.number, reasonText: reasonText(p.reason) }) };
    case "order_cancelled_by_seller": return { title: t("messages.sellerCancelledOrder"), body: t("messages.cancelledOrderMoneyRefunded", { seller: p.seller, number: p.number, reasonText: reasonText(p.reason) }) };
    case "low_stock": return { title: t("messages.productRunningLow"), body: t("messages.left", { title: p.title, value: p.variant || t("messages.standard"), available: p.available }) };
    case "out_of_stock": return { title: t("messages.productSoldOut"), body: t("messages.noLongerBoughtRestock", { title: p.title, value: p.variant || t("messages.standard") }) };
    case "return_received": return { title: t("messages.returnRequestAccepted"), body: t("messages.bringInspectionReturnNumber", { title: p.title, point: p.point, number: p.number }) };
    case "return_requested_seller": return { title: t("messages.returnRequested"), body: t("messages.order", { number: p.number, order: p.order, reasonText: reasonText(p.reason) }) };
    case "return_to_inspect": return { title: t("messages.newReturnInspect"), body: t("messages.customer", { number: p.number, title: p.title, customer: p.customer }) };
    case "return_accepted": return { title: t("messages.returnAccepted"), body: t("messages.returnWasAcceptedMoney", { number: p.number }) };
    case "return_rejected": return { title: t("messages.returnRejected"), body: t("messages.returnWasRejected", { number: p.number, note: p.note }) };
    case "return_refunded": return { title: t("messages.moneyRefunded"), body: t("messages.refundedReturn", { number: p.number, amount: money(p.amount) }) };
    case "return_accepted_seller": return { title: t("messages.returnAccepted"), body: t("messages.order2", { number: p.number, order: p.order, title: p.title }) };
    case "return_rejected_seller": return { title: t("messages.returnRejected"), body: t("messages.order2", { number: p.number, order: p.order, title: p.title }) };
    case "return_refunded_seller": return { title: t("messages.returnRefundPaidOut"), body: t("messages.orderDeductedBalance", { number: p.number, order: p.order, amount: money(p.amount) }) };
    case "payout_sent": return { title: t("messages.payoutSent"), body: t("messages.sentAccountEnding", { amount: money(p.amount), last4: p.last4 }) };
    case "store_activated": return { title: t("messages.storeOpened"), body: t("messages.registeredAddFirstProduct", { name: p.name }) };
    case "point_activated": return { title: t("messages.pickupPointOpened"), body: t("messages.nowAppearsListPoints", { name: p.name }) };
    case "operator_joined": return { title: t("messages.newOperator"), body: t("messages.joinedPoint", { name: p.name, point: p.point }) };
    // Review of applications and moderation
    case "store_submitted": return { title: t("notify.storeSubmitted"), body: t("notify.storeSubmittedBody", { name: p.name }) };
    case "point_submitted": return { title: t("notify.pointSubmitted"), body: t("notify.pointSubmittedBody", { name: p.name }) };
    case "store_rejected": return { title: t("notify.storeRejected"), body: t("notify.changesRequested", { name: p.name, note: p.note }) };
    case "point_rejected": return { title: t("notify.pointRejected"), body: t("notify.changesRequested", { name: p.name, note: p.note }) };
    case "store_suspended": return { title: t("notify.storeSuspended"), body: t("notify.suspendedBody", { name: p.name, note: p.note }) };
    case "point_suspended": return { title: t("notify.pointSuspended"), body: t("notify.suspendedBody", { name: p.name, note: p.note }) };
    case "store_reactivated": return { title: t("notify.storeReactivated"), body: t("notify.reactivatedBody", { name: p.name }) };
    case "point_reactivated": return { title: t("notify.pointReactivated"), body: t("notify.reactivatedBody", { name: p.name }) };
    case "product_blocked": return { title: t("notify.productBlocked"), body: t("notify.productBlockedBody", { title: p.title, note: p.note }) };
    case "product_unblocked": return { title: t("notify.productUnblocked"), body: t("notify.productUnblockedBody", { title: p.title }) };
    case "review_removed": return { title: t("notify.reviewRemoved"), body: t("notify.reviewRemovedBody", { title: p.title, note: p.note }) };
    case "report_received": return { title: t("notify.reportReceived"), body: p.type === "review" ? t("notify.reportReview") : t("notify.reportProduct") };
    case "commission_changed": return { title: t("notify.commissionChanged"), body: t("notify.commissionChangedBody", { rate: Math.round((p.rate ?? 0) * 1000) / 10 }) };
    // Team
    case "staff_joined": return { title: t("notify.staffJoined"), body: t("notify.staffJoinedBody", { name: p.name, store: p.store }) };
    case "staff_removed": return { title: t("notify.staffRemoved"), body: t("notify.staffRemovedBody", { store: p.store }) };
    // Messages and disputes
    case "new_message": return { title: t("notify.newMessage", { from: p.from }), body: p.kind === "dispute" ? t("notify.inDispute", { number: p.number }) : p.subject };
    case "dispute_opened": return { title: t("notify.disputeOpened", { number: p.number }), body: t("notify.disputeOpenedBody", { from: p.from, subject: p.subject }) };
    case "dispute_refunded": return { title: t("notify.disputeRefunded", { number: p.number }), body: t("notify.disputeRefundedBody", { subject: p.subject }) };
    case "dispute_rejected": return { title: t("notify.disputeRejected", { number: p.number }), body: t("notify.disputeRejectedBody", { subject: p.subject }) };
    default: return { title: t("messages.notification"), body: "" };
  }
}

export function eventText(e: OrderEvent): string {
  const p = e.params as P;
  const seller = p.seller ? ` (${p.seller})` : "";
  switch (e.kind) {
    case "placed": return t("messages.orderPlacedPaid", { method: p.method });
    case "confirm": return t("messages.sellerConfirmedOrder", { seller });
    case "pack": return t("messages.orderPacked2", { seller });
    case "ship": return t("messages.handedOverDelivery", { seller });
    case "receive": return t("messages.parcelReceivedPickupPoint", { seller });
    case "collect": return t("messages.handedCustomer", { seller });
    case "cancel": return t("messages.cancelled", { seller, reasonText: reasonText(p.reason) });
    case "return_requested": return t("messages.returnRequested2", { number: p.number, reasonText: reasonText(p.reason) });
    case "return_accepted": return t("messages.returnAcceptedPickupPoint", { number: p.number });
    case "return_rejected": return t("messages.returnRejected2", { number: p.number, note: p.note });
    case "refunded": return t("messages.refunded", { number: p.number, amount: money(p.amount) });
    default: return e.kind;
  }
}

export function operationText(op: PickupOperation): string {
  const p = op.params as P;
  switch (op.type) {
    case "received": return t("messages.parcelReceived", { tracking: p.tracking });
    case "collected": return t("messages.handedOverPcs", { items: p.items, customer: p.customer });
    case "return_accepted": return t("messages.itemAccepted", { number: p.number });
    case "return_rejected": return t("messages.returnRejected2", { number: p.number, note: p.note });
    case "refunded": return t("messages.refunded", { number: p.number, amount: money(p.amount) });
    case "cancelled": return p.note || t("messages.handoverCancelledCounter");
    default: return "";
  }
}

export function transactionText(tx: Transaction): string {
  switch (tx.type) {
    case "sale": return t("messages.saleOrder", { orderNumber: tx.orderNumber });
    case "commission": return t("messages.commissionOrder", { round: Math.round((tx.rate ?? 0) * 100), orderNumber: tx.orderNumber });
    case "refund": return t("messages.refundOrder", { returnNumber: tx.returnNumber, orderNumber: tx.orderNumber });
    case "commission_refund": return t("messages.commissionRefund", { returnNumber: tx.returnNumber });
    case "payout": return t("messages.payoutBankAccount");
    case "dispute_refund": return t("notify.disputeRefundTx", { number: tx.returnNumber, orderNumber: tx.orderNumber });
    default: return "";
  }
}

export { reasonText };

import type { DayHours, Fulfillment, Order, OrderEvent, OrderItem, ReturnRequest } from "../types";
import { http } from "./http";

export interface OrderView extends Order {
  items: OrderItem[];
  fulfillments: (Fulfillment & { items: OrderItem[] })[];
  events: OrderEvent[];
  pickupPoint: { id: string; name: string; address: string; city: string; hours: DayHours[]; storageDays: number; phone: string };
  customer: { id: string; name: string; phone: string; email: string };
  payment: { methodLabel: string; amount: number; status: string; refundedAmount: number };
  returns: ReturnRequest[];
  storageUntil?: string;
  overdue: boolean;
  cell?: string;
}

export interface CheckoutInput {
  lineIds?: string[];
  buyNow?: { productId: string; variantId: string; qty: number };
  pickupPointId: string;
  paymentMethodId?: string;
  newCard?: { number: string; name: string; expiry: string; cvc: string };
}

export type ReturnRow = ReturnRequest & { item: OrderItem; orderNumber: string };

export const ordersApi = {
  checkout: (input: CheckoutInput) => http.post<{ id: string; number: string }>("/orders/checkout", input),
  mine: () => http.get<OrderView[]>("/orders/mine"),
  get: (id: string) => http.get<OrderView>(`/orders/${id}`),
  cancel: (id: string, reason: string) => http.post(`/orders/${id}/cancel`, { reason }),
  requestReturn: (input: { orderItemId: string; qty: number; reason: string; comment: string }) => http.post<ReturnRequest>("/returns", input),
  myReturns: () => http.get<ReturnRow[]>("/returns/mine"),
  addReview: (input: { orderItemId: string; rating: number; text: string }) => http.post("/reviews", input),
  reviewables: () => http.get<OrderItem[]>("/reviews/pending"),
};

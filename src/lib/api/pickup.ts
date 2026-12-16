import type { OrderItem, PickupOperation, PointProfile, ReturnRequest } from "../types";
import type { OrderView } from "./orders";
import { http } from "./http";

export interface IncomingRow {
  fulfillmentId: string; orderId: string; number: string; trackingNumber: string; shippedAt: string; sellerName: string; customerName: string;
  itemsCount: number; items: { title: string; image: string; qty: number; variantLabel: string }[]; parcelsInOrder: number;
}
export interface AwaitingRow {
  orderId: string; number: string; customerName: string; itemsCount: number; readyAt: string; storageUntil: string; overdue: boolean; cell: string;
}
export interface PickupReturnRow extends ReturnRequest {
  item: OrderItem; orderNumber: string; orderCollectedAt?: string; customerName: string; customerPhone: string; sellerName: string; paymentMethod: string;
}
export interface PickupMember { id: string; name: string; email: string; avatarColor: string; role: "owner" | "operator"; createdAt: string }

export type PointSection = "location" | "hours" | "business";

export const pickupApi = {
  point: () => http.get<PointProfile | null>("/pickup/point"),
  saveSection: (section: PointSection, data: unknown) => http.put<PointProfile>(`/pickup/point/${section}`, data),
  submit: () => http.post<PointProfile>("/pickup/point/submit", { acceptTerms: true }),
  abandon: () => http.del("/pickup/point"),
  setStatus: (status: "active" | "paused") => http.put<PointProfile>("/pickup/point-status", { status }),
  join: (code: string) => http.post<PointProfile>("/pickup/join", { code }),
  leave: () => http.post("/pickup/leave"),
  members: () => http.get<PickupMember[]>("/pickup/members"),
  removeMember: (userId: string) => http.del(`/pickup/members/${userId}`),
  regenerateInvite: () => http.post<string>("/pickup/invite-code"),

  dashboard: () =>
    http.get<{
      point: PointProfile; expected: number; awaiting: number; collectedToday: number; receivedToday: number; pendingReturns: number; overdue: number;
      recent: PickupOperation[]; week: { date: string; received: number; collected: number }[]; incomingPreview: IncomingRow[]; overdueList: AwaitingRow[]; capacity: number;
    }>("/pickup/dashboard"),
  incoming: () => http.get<IncomingRow[]>("/pickup/incoming"),
  awaiting: () => http.get<AwaitingRow[]>("/pickup/awaiting"),
  lookup: (q: string) => http.get<OrderView>("/pickup/lookup", { q }),
  receiveMany: (ids: string[]) => http.post<number>("/pickup/receive", { ids }),
  collect: (orderId: string) => http.post<string>(`/pickup/orders/${orderId}/collect`),
  logCancelledOperation: (orderId: string, note: string) => http.post(`/pickup/orders/${orderId}/refused`, { note }),
  returns: () => http.get<PickupReturnRow[]>("/pickup/returns"),
  processReturn: (id: string, decision: "accept" | "reject" | "refund", note: string) => http.post<string>(`/pickup/returns/${id}/${decision}`, { note }),
  history: () => http.get<PickupOperation[]>("/pickup/history"),
};

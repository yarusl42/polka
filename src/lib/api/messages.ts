import type { ConversationDetail, ConversationSide, ConversationSummary } from "../types";
import { http } from "./http";

export const messagesApi = {
  list: (scope: ConversationSide, filter: { kind?: string; status?: string } = {}) => http.get<ConversationSummary[]>("/conversations", { scope, ...filter }),
  unread: () => http.get<Record<ConversationSide, number>>("/conversations/unread"),
  get: (id: string) => http.get<ConversationDetail>(`/conversations/${encodeURIComponent(id)}`),
  send: (id: string, body: string) => http.post(`/conversations/${encodeURIComponent(id)}/messages`, { body }),
  close: (id: string) => http.post(`/conversations/${encodeURIComponent(id)}/close`),
  contactStore: (input: { sellerId: string; productId?: string; orderId?: string; body: string }) => http.post<{ id: string }>("/conversations", { kind: "store", ...input }),
  contactSupport: (input: { subject: string; body: string; orderId?: string }) => http.post<{ id: string }>("/conversations", { kind: "support", ...input }),
  openDispute: (orderId: string, input: { sellerId?: string; reason: string; body: string }) => http.post<{ id: string; number: string }>(`/orders/${encodeURIComponent(orderId)}/disputes`, input),
  report: (input: { targetType: "product" | "review"; targetId: string; reason: string; comment?: string }) => http.post("/reports", input),
};

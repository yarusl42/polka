import type { AppDocument, Review } from "../types";
import { http } from "./http";

export interface AdminOverview {
  pendingStores: number; pendingPoints: number; openDisputes: number; openReports: number; openSupport: number;
  users: number; activeStores: number; activePoints: number; liveProducts: number; blockedProducts: number;
  orders30d: number; gmv30d: number; commission30d: number; commissionRate: number;
}

export interface AdminStoreRow {
  id: string; name: string; status: string; city: string; color: string; legalName: string; businessType: string; createdAt: string;
  submittedAt?: string; activatedAt?: string; commissionRate: number | null; onboardingStep: number; ownerName: string; ownerEmail: string; products: number; orders: number;
}

interface Person { id: string; name: string; email: string; phone?: string; createdAt: string; blockedAt?: string | null }
interface Member { id: string; name: string; email: string; role: string; createdAt: string }

export interface AdminStoreDetail {
  id: string; name: string; status: string; slug: string; description: string; categoryIds: string[]; color: string; contactEmail: string; contactPhone: string; city: string;
  businessType: string; legalName: string; taxId: string; legalAddress: string; warehouseAddress: string; handlingDays: number;
  payoutHolder: string; payoutBank: string; payoutAccountLast4: string; createdAt: string; submittedAt?: string; activatedAt?: string; reviewedAt?: string; reviewNote?: string | null;
  documents: AppDocument[]; owner: Person; members: Member[]; stats: { products: number; orders: number; revenue: number; disputes: number };
  commissionOverride: number | null; commissionRate: number; defaultCommissionRate: number;
}

export interface AdminPointRow {
  id: string; name: string; status: string; city: string; address: string; legalName: string; createdAt: string; submittedAt?: string; activatedAt?: string;
  capacity: number; onboardingStep: number; ownerName: string; ownerEmail: string; orders: number;
}

export interface AdminPointDetail {
  id: string; name: string; status: string; city: string; address: string; directions: string; phone: string; hours: { open: boolean; from: string; to: string }[];
  storageDays: number; capacity: number; acceptsReturns: boolean; legalName: string; taxId: string; payoutHolder: string; payoutBank: string; payoutAccountLast4: string;
  createdAt: string; submittedAt?: string; activatedAt?: string; reviewNote?: string | null; documents: AppDocument[]; owner: Person; members: Member[];
  stats: { orders: number; waiting: number };
}

export interface AdminProductRow {
  id: string; title: string; brand: string; image: string; price: number; status: string; blockedAt?: string | null; blockReason?: string | null;
  createdAt: string; sellerId: string; sellerName: string; openReports: number;
}

export type AdminReviewRow = Review & { productTitle: string; openReports: number; userId: string };

export interface AdminReport {
  id: string; targetType: "product" | "review"; targetId: string; reporterId: string; reporterName: string; reason: string; comment: string;
  status: "open" | "resolved" | "dismissed"; createdAt: string; targetText: string | null; productId: string | null;
}

export interface AdminUserRow {
  id: string; name: string; email: string; isAdmin: boolean; blockedAt: string | null; blockReason: string | null; createdAt: string;
  storeName: string | null; pointName: string | null; orders: number;
}

export type ReviewAction = "approve" | "reject" | "suspend" | "reactivate";

export const adminApi = {
  overview: () => http.get<AdminOverview>("/admin/overview"),
  stores: (q: { status?: string; q?: string } = {}) => http.get<AdminStoreRow[]>("/admin/stores", q),
  store: (id: string) => http.get<AdminStoreDetail>(`/admin/stores/${id}`),
  storeAction: (id: string, action: ReviewAction, note?: string) => http.post<{ status: string }>(`/admin/stores/${id}/${action}`, { note }),
  setStoreCommission: (id: string, rate: number | null) => http.put<{ commissionRate: number }>(`/admin/stores/${id}/commission`, { rate }),
  points: (q: { status?: string; q?: string } = {}) => http.get<AdminPointRow[]>("/admin/points", q),
  point: (id: string) => http.get<AdminPointDetail>(`/admin/points/${id}`),
  pointAction: (id: string, action: ReviewAction, note?: string) => http.post<{ status: string }>(`/admin/points/${id}/${action}`, { note }),
  products: (q: { filter?: string; q?: string } = {}) => http.get<AdminProductRow[]>("/admin/products", q),
  blockProduct: (id: string, note: string) => http.post(`/admin/products/${id}/block`, { note }),
  unblockProduct: (id: string) => http.post(`/admin/products/${id}/unblock`),
  reviews: (q: { filter?: string; q?: string } = {}) => http.get<AdminReviewRow[]>("/admin/reviews", q),
  removeReview: (id: string, note: string) => http.del(`/admin/reviews/${id}`, { note }),
  reports: (status = "open") => http.get<AdminReport[]>("/admin/reports", { status }),
  dismissReport: (id: string) => http.post(`/admin/reports/${id}/dismiss`),
  resolveDispute: (id: string, input: { decision: "refund" | "reject"; amount?: number; note: string }) => http.post(`/admin/disputes/${id}/resolve`, input),
  users: (q = "") => http.get<AdminUserRow[]>("/admin/users", { q }),
  blockUser: (id: string, note: string) => http.post(`/admin/users/${id}/block`, { note }),
  unblockUser: (id: string) => http.post(`/admin/users/${id}/unblock`),
  settings: () => http.get<{ commissionRate: number; lowStockThreshold: number }>("/admin/settings"),
  saveSettings: (s: { commissionRate: number; lowStockThreshold: number }) => http.put("/admin/settings", s),
};

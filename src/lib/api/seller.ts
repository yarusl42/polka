import type { FulfillmentStatus, OrderItem, Product, ProductSpec, ReturnRequest, StoreProfile, Transaction } from "../types";
import type { OrderView } from "./orders";
import { http } from "./http";

export interface SellerProductRow {
  id: string;
  title: string;
  brand: string;
  image: string;
  categoryId: string;
  price: number;
  originalPrice: number;
  status: Product["status"];
  stock: number;
  reserved: number;
  available: number;
  lowStock: boolean;
  variantsCount: number;
  sold: number;
  rating: number;
  updatedAt: string;
  blockedAt?: string;
  blockReason?: string;
}

export interface VariantInput {
  id?: string;
  options: Record<string, string>;
  priceDelta: number;
  stock: number;
  colorHex?: string;
}

export interface ProductInput {
  id?: string;
  title: string;
  brand: string;
  categoryId: string;
  description: string;
  specs: ProductSpec[];
  images: string[];
  price: number;
  originalPrice: number;
  status: Product["status"];
  tags: string[];
  variantAxes: string[];
  variants: VariantInput[];
}

export type Range = "7d" | "30d" | "90d" | "all";

export interface SellerOrderRow {
  fulfillmentId: string;
  orderId: string;
  number: string;
  status: FulfillmentStatus;
  orderStatus: string;
  createdAt: string;
  updatedAt: string;
  customerName: string;
  pickupPointName: string;
  total: number;
  itemsCount: number;
  items: { title: string; image: string; qty: number; variantLabel: string }[];
  hasReturn: boolean;
}

export interface SellerDashboard {
  revenue: number; prevRevenue: number; orders: number; prevOrders: number; completed: number; pending: number; cancelled: number; aov: number; prevAov: number;
  chart: { date: string; revenue: number; orders: number; units: number }[];
  bestSellers: { id: string; title: string; image: string; units: number; revenue: number }[];
  lowStock: { productId: string; variantId: string; title: string; image: string; variant: string; available: number; stock: number }[];
  statusCounts: Record<FulfillmentStatus, number>;
  recent: { orderId: string; number: string; status: FulfillmentStatus; total: number; createdAt: string; customerName: string }[];
  needsAction: number;
  products: number;
}

export interface SellerFinance {
  gross: number; commission: number; refunds: number; net: number; pending: number; paidOut: number; commissionRate: number;
  payoutAccountLast4: string; payoutBank: string; transactions: Transaction[]; monthly: { month: string; gross: number; commission: number; net: number }[];
}

export type StoreSection = "store" | "business" | "shipping" | "payouts";

export const sellerApi = {
  store: () => http.get<StoreProfile | null>("/seller/store"),
  saveSection: (section: StoreSection, data: unknown) => http.put<StoreProfile>(`/seller/store/${section}`, data),
  submit: () => http.post<StoreProfile>("/seller/store/submit", { acceptTerms: true }),
  abandon: () => http.del("/seller/store"),

  products: () => http.get<SellerProductRow[]>("/seller/products"),
  product: (id: string) => http.get<{ product: Product; variants: VariantInput[]; reserved: Record<string, number> }>(`/seller/products/${id}`),
  saveProduct: (input: ProductInput) => http.post<string>("/seller/products", input),
  setStatus: (ids: string[], status: Product["status"]) => http.post("/seller/products/status", { ids, status }),
  adjustStock: (variantId: string, stock: number) => http.put(`/seller/variants/${variantId}/stock`, { stock }),

  orders: () => http.get<SellerOrderRow[]>("/seller/orders"),
  order: (id: string) => http.get<OrderView>(`/seller/orders/${id}`),
  fulfillmentAction: (fulfillmentId: string, action: "confirm" | "pack" | "ship" | "cancel", reason?: string) =>
    http.post<{ status: FulfillmentStatus; orderStatus: string }>(`/seller/fulfillments/${fulfillmentId}/${action}`, { reason }),
  returns: () => http.get<(ReturnRequest & { item: OrderItem; orderNumber: string; customerName: string; pickupPointName: string })[]>("/seller/returns"),

  dashboard: (range: Range) => http.get<SellerDashboard>("/seller/dashboard", { range }),
  finance: () => http.get<SellerFinance>("/seller/finance"),
  requestPayout: () => http.post<number>("/seller/payouts"),

  join: (code: string) => http.post<StoreProfile>("/seller/join", { code }),
  members: () => http.get<StoreMember[]>("/seller/members"),
  removeMember: (userId: string) => http.del(`/seller/members/${userId}`),
  leave: () => http.post("/seller/leave"),
  newInviteCode: () => http.post<{ inviteCode: string }>("/seller/invite-code"),
};

export interface StoreMember {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  role: "owner" | "staff";
  createdAt: string;
}

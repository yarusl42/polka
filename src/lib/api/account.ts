import type { AppDocument, PaymentMethod, PublicUser } from "../types";
import type { ProductCardData } from "./catalog";
import { http } from "./http";

export type { PublicUser };

export const authApi = {
  me: () => http.get<PublicUser | null>("/auth/me"),
  login: (email: string, password: string) => http.post<PublicUser>("/auth/login", { email, password }),
  register: (input: { name: string; email: string; password: string; acceptTerms: boolean; locale: string }) => http.post<PublicUser>("/auth/register", input),
  logout: () => http.post("/auth/logout"),
  forgot: (email: string) => http.post("/auth/forgot", { email }),
  reset: (token: string, password: string) => http.post<PublicUser>("/auth/reset", { token, password }),
  changePassword: (current: string, password: string) => http.post("/auth/password", { current, password }),
  sessions: () => http.get<{ id: string; userAgent: string; ip: string; createdAt: string; lastSeenAt: string; current: boolean }[]>("/auth/sessions"),
  revokeOtherSessions: () => http.post("/auth/sessions/revoke-others"),
};

export const profileApi = {
  update: (patch: { name?: string; phone?: string; email?: string; locale?: string; currency?: string }) => http.patch<PublicUser>("/me", patch),
  setPickupPoints: (saved: string[], defaultId?: string) => http.put<PublicUser>("/me/pickup-points", { saved, defaultId }),
  paymentMethods: () => http.get<PaymentMethod[]>("/me/payment-methods"),
  addCard: (card: { number: string; name: string; expiry: string }) => http.post<{ id: string; label: string }>("/me/payment-methods", card),
  removePaymentMethod: (id: string) => http.del(`/me/payment-methods/${id}`),
  setDefaultPaymentMethod: (id: string) => http.put(`/me/payment-methods/${id}/default`),
};

export const favoritesApi = {
  ids: () => http.get<string[]>("/me/favorites/ids"),
  list: () => http.get<ProductCardData[]>("/me/favorites"),
  toggle: (productId: string) => http.post<{ favorite: boolean }>(`/me/favorites/${productId}`).then((r) => r.favorite),
};

export interface CartLine {
  id: string;
  productId: string;
  variantId: string;
  qty: number;
  selected: boolean;
  title: string;
  image: string;
  sellerName: string;
  sellerId: string;
  price: number;
  originalPrice: number;
  available: number;
  variantLabel: string;
  options: Record<string, string>;
  variantChoices: { id: string; label: string; available: number }[];
  unavailable: boolean;
}

export const cartApi = {
  get: () => http.get<CartLine[]>("/me/cart"),
  count: () => http.get<number>("/me/cart/count"),
  add: (productId: string, variantId: string, qty = 1) => http.post<{ id: string }>("/me/cart", { productId, variantId, qty }).then((r) => r.id),
  setQty: (lineId: string, qty: number) => http.patch(`/me/cart/${lineId}`, { qty }),
  setVariant: (lineId: string, variantId: string) => http.patch(`/me/cart/${lineId}`, { variantId }),
  remove: (ids: string[]) => http.post("/me/cart/remove", { ids }),
  setSelected: (ids: string[], selected: boolean) => http.post("/me/cart/select", { ids, selected }),
};

export const uploadApi = {
  image: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return http.post<{ url: string }>("/uploads", fd).then((r) => r.url);
  },
  /** A private business document (PDF, JPG or PNG up to 10 MB) for a store or pickup point application. */
  document: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return http.post<AppDocument>("/documents", fd);
  },
};

export function variantImage(image: string, colorHex?: string) {
  if (!colorHex || !image.startsWith("art:")) return image;
  return image.replace(/^art:([a-z]+):#[0-9A-Fa-f]{6}/, `art:$1:${colorHex}`);
}

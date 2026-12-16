import type { Category, PickupPoint, Product, ProductVariant, Review } from "../types";
import { http } from "./http";

export interface ProductCardData {
  id: string;
  title: string;
  brand: string;
  image: string;
  price: number;
  originalPrice: number;
  rating: number;
  reviewCount: number;
  available: number;
  sold: number;
  sellerId: string;
  sellerName: string;
  categoryId: string;
  createdAt: string;
  tags: string[];
  status: Product["status"];
}

export interface VariantWithStock extends ProductVariant {
  available: number;
  price: number;
  originalPrice: number;
}

export interface ProductDetail extends ProductCardData {
  product: Product;
  variants: VariantWithStock[];
  seller: { id: string; name: string; rating: number; city: string; since: string; description: string; color: string; productCount: number };
  category: { id: string; slug: string };
  reviews: Review[];
  ratingBreakdown: number[]; // index 0 -> 1 star
  estimatedDelivery: string;
  isOwnerPreview: boolean;
}

export type SortKey = "relevance" | "popular" | "price_asc" | "price_desc" | "rating" | "newest" | "discount";

export interface ProductQuery {
  q?: string;
  category?: string; // slug
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  inStock?: boolean;
  brands?: string[];
  sort?: SortKey;
  tag?: string;
  sellerId?: string;
  onSale?: boolean;
  limit?: number;
  offset?: number;
}

export interface ProductList {
  items: ProductCardData[];
  total: number;
  brands: string[];
  priceBounds: [number, number];
  category: Category | null;
  /** Nothing matched exactly; these are close spellings */
  fuzzy: boolean;
}

export interface HomeData {
  featured: ProductCardData[];
  popular: ProductCardData[];
  deals: ProductCardData[];
  fresh: ProductCardData[];
  recommended: ProductCardData[];
  categories: Category[];
  categoryCounts: Record<string, number>;
  stats: { products: number; stores: number; pickupPoints: number };
}

export interface StorePublic {
  id: string;
  name: string;
  description: string;
  city: string;
  color: string;
  since: string;
  rating: number;
  productCount: number;
}

export const catalogApi = {
  categories: () => http.get<Category[]>("/catalog/categories"),
  list: (q: ProductQuery) =>
    http.get<ProductList>("/catalog/products", {
      q: q.q, category: q.category, min: q.minPrice, max: q.maxPrice, rating: q.minRating, stock: q.inStock, onSale: q.onSale,
      brand: q.brands?.join(","), sort: q.sort, tag: q.tag, seller: q.sellerId, limit: q.limit, offset: q.offset,
    }),
  home: () => http.get<HomeData>("/catalog/home"),
  product: (id: string) => http.get<ProductDetail>(`/catalog/products/${encodeURIComponent(id)}`),
  similar: (id: string) => http.get<ProductCardData[]>(`/catalog/products/${encodeURIComponent(id)}/similar`),
  suggestions: (q: string) => (q.trim() ? http.get<{ id: string; title: string; image: string; price: number }[]>("/catalog/suggestions", { q }) : Promise.resolve([])),
  pickupPoints: () => http.get<PickupPoint[]>("/catalog/pickup-points"),
  store: (id: string) => http.get<StorePublic>(`/catalog/stores/${encodeURIComponent(id)}`),
};

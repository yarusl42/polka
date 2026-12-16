import { getDb, getRevision } from "../db/storage";
import type { Database, Product, ProductVariant, Review } from "../db/schema";
import { ApiError, availableFor, request } from "./core";
import { addDays } from "../utils";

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
  category: { id: string; name: string; slug: string };
  reviews: Review[];
  ratingBreakdown: number[]; // index 0 -> 1 star
  estimatedDelivery: string;
}

let statsCache: { rev: number; rating: Map<string, { sum: number; n: number }>; sold: Map<string, number> } | null = null;

function stats(d: Database) {
  const rev = getRevision();
  if (statsCache && statsCache.rev === rev) return statsCache;
  const rating = new Map<string, { sum: number; n: number }>();
  for (const r of d.reviews) {
    const s = rating.get(r.productId) ?? { sum: 0, n: 0 };
    s.sum += r.rating;
    s.n++;
    rating.set(r.productId, s);
  }
  const sold = new Map<string, number>();
  statsCache = { rev, rating, sold };
  return statsCache;
}

export function toCard(d: Database, p: Product): ProductCardData {
  const st = stats(d);
  const r = st.rating.get(p.id);
  const available = d.inventory.filter((i) => i.productId === p.id).reduce((a, i) => a + Math.max(0, i.stock - i.reserved), 0);
  const seller = d.sellers.find((s) => s.id === p.sellerId);
  return {
    id: p.id,
    title: p.title,
    brand: p.brand,
    image: p.images[0] ?? "",
    price: p.price,
    originalPrice: p.originalPrice,
    rating: r ? Math.round((r.sum / r.n) * 10) / 10 : 0,
    reviewCount: r?.n ?? 0,
    available,
    sold: p.baseSold,
    sellerId: p.sellerId,
    sellerName: seller?.name ?? "",
    categoryId: p.categoryId,
    createdAt: p.createdAt,
    tags: p.tags,
    status: p.status,
  };
}

export type SortKey = "popular" | "price_asc" | "price_desc" | "rating" | "newest" | "discount";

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
}

function matches(p: Product, q: string) {
  const s = q.toLowerCase().trim();
  if (!s) return true;
  const hay = `${p.title} ${p.brand} ${p.description}`.toLowerCase();
  return s.split(/\s+/).every((w) => hay.includes(w));
}

export function queryProducts(d: Database, query: ProductQuery) {
  const cat = query.category ? d.categories.find((c) => c.slug === query.category) : undefined;
  let list = d.products.filter((p) => p.status === "published");
  if (cat) list = list.filter((p) => p.categoryId === cat.id);
  if (query.q) list = list.filter((p) => matches(p, query.q!));
  if (query.sellerId) list = list.filter((p) => p.sellerId === query.sellerId);
  if (query.tag) list = list.filter((p) => p.tags.includes(query.tag!));
  const brandsAvailable = [...new Set(list.map((p) => p.brand))].sort();
  let cards = list.map((p) => toCard(d, p));
  const priceBounds = cards.length ? [Math.min(...cards.map((c) => c.price)), Math.max(...cards.map((c) => c.price))] : [0, 0];
  if (query.brands?.length) cards = cards.filter((c) => query.brands!.includes(c.brand));
  if (query.minPrice != null) cards = cards.filter((c) => c.price >= query.minPrice!);
  if (query.maxPrice != null) cards = cards.filter((c) => c.price <= query.maxPrice!);
  if (query.minRating) cards = cards.filter((c) => c.rating >= query.minRating!);
  if (query.inStock) cards = cards.filter((c) => c.available > 0);
  if (query.onSale) cards = cards.filter((c) => c.originalPrice > c.price);
  const sort = query.sort ?? "popular";
  const sorters: Record<SortKey, (a: ProductCardData, b: ProductCardData) => number> = {
    popular: (a, b) => b.sold - a.sold,
    price_asc: (a, b) => a.price - b.price,
    price_desc: (a, b) => b.price - a.price,
    rating: (a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount,
    newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
    discount: (a, b) => b.originalPrice / b.price - a.originalPrice / a.price,
  };
  cards.sort(sorters[sort]);
  const total = cards.length;
  if (query.limit) cards = cards.slice(0, query.limit);
  return { items: cards, total, brands: brandsAvailable, priceBounds, category: cat ?? null };
}

export const catalogApi = {
  categories: () => request(() => getDb().categories, { fast: true }),

  list: (query: ProductQuery) => request(() => queryProducts(getDb(), query)),

  home: () =>
    request(() => {
      const d = getDb();
      const featured = queryProducts(d, { tag: "featured", sort: "rating", limit: 10 }).items;
      const popular = queryProducts(d, { sort: "popular", limit: 10 }).items;
      const deals = queryProducts(d, { sort: "discount", onSale: true, limit: 10 }).items;
      const fresh = queryProducts(d, { sort: "newest", limit: 10 }).items;
      // "Recommended": categories the customer bought or favourited, otherwise top rated
      const me = d.users.find((u) => u.id === d.session.userId);
      let recommended = queryProducts(d, { sort: "rating" }).items;
      if (me) {
        const myOrderIds = new Set(d.orders.filter((o) => o.customerId === me.id).map((o) => o.id));
        const boughtIds = new Set(d.orderItems.filter((i) => myOrderIds.has(i.orderId)).map((i) => i.productId));
        const favIds = new Set(d.favorites.filter((f) => f.userId === me.id).map((f) => f.productId));
        const cats = new Set(d.products.filter((p) => boughtIds.has(p.id) || favIds.has(p.id)).map((p) => p.categoryId));
        const r = recommended.filter((c) => cats.has(c.categoryId) && !boughtIds.has(c.id));
        if (r.length >= 6) recommended = r;
      }
      return { featured, popular, deals, fresh, recommended: recommended.slice(0, 15), categories: d.categories };
    }),

  product: (id: string) =>
    request((): ProductDetail => {
      const d = getDb();
      const p = d.products.find((x) => x.id === id);
      const me = d.users.find((u) => u.id === d.session.userId);
      if (!p || (p.status !== "published" && me?.sellerId !== p.sellerId)) throw new ApiError("Этот товар больше недоступен", "not_found");
      const card = toCard(d, p);
      const seller = d.sellers.find((s) => s.id === p.sellerId)!;
      const category = d.categories.find((c) => c.id === p.categoryId)!;
      const reviews = d.reviews.filter((r) => r.productId === p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const ratingBreakdown = [1, 2, 3, 4, 5].map((n) => reviews.filter((r) => r.rating === n).length);
      const variants = d.variants
        .filter((v) => v.productId === p.id)
        .map((v) => ({ ...v, available: availableFor(d, v.id), price: p.price + v.priceDelta, originalPrice: p.originalPrice + v.priceDelta }));
      const ppId = me?.defaultPickupPointId ?? d.pickupPoints[0].id;
      const pp = d.pickupPoints.find((x) => x.id === ppId) ?? d.pickupPoints[0];
      return {
        ...card,
        product: p,
        variants,
        seller: {
          id: seller.id, name: seller.name, rating: seller.rating, city: seller.city, since: seller.since, description: seller.description, color: seller.color,
          productCount: d.products.filter((x) => x.sellerId === seller.id && x.status === "published").length,
        },
        category: { id: category.id, name: category.name, slug: category.slug },
        reviews,
        ratingBreakdown,
        estimatedDelivery: addDays(new Date(), pp.deliveryDays + 1).toISOString(),
      };
    }),

  similar: (id: string) =>
    request(() => {
      const d = getDb();
      const p = d.products.find((x) => x.id === id);
      if (!p) return [];
      return d.products
        .filter((x) => x.status === "published" && x.id !== id && x.categoryId === p.categoryId)
        .map((x) => toCard(d, x))
        .slice(0, 8);
    }),

  suggestions: (q: string) =>
    request(() => {
      const d = getDb();
      if (!q.trim()) return [];
      return d.products.filter((p) => p.status === "published" && matches(p, q)).slice(0, 6).map((p) => ({ id: p.id, title: p.title, image: p.images[0], price: p.price }));
    }, { fast: true }),
};

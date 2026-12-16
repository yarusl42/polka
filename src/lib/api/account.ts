import { commit, getDb, resetDb } from "../db/storage";
import type { PaymentMethod, Role, User } from "../db/schema";
import { ApiError, availableFor, mutate, request, requireUser } from "./core";
import { toCard } from "./catalog";
import { sleep, uid } from "../utils";

export type PublicUser = Omit<User, "password">;
const strip = ({ password: _pw, ...u }: User): PublicUser => u;

export const DEMO_ACCOUNTS: { role: Role; email: string; password: string; title: string; subtitle: string }[] = [
  { role: "customer", email: "customer@demo.com", password: "demo123", title: "Покупатель", subtitle: "Выбирает, оплачивает и получает заказы" },
  { role: "seller", email: "seller@demo.com", password: "demo123", title: "Продавец", subtitle: "Кабинет магазина Urban Nest" },
  { role: "pickup", email: "pickup@demo.com", password: "demo123", title: "Пункт выдачи", subtitle: "Оператор пункта «Центральный рынок»" },
];

export const authApi = {
  me: () => request(() => {
    const d = getDb();
    const u = d.users.find((x) => x.id === d.session.userId);
    return u ? strip(u) : null;
  }, { fast: true }),

  login: (email: string, password: string) =>
    mutate((d) => {
      const u = d.users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
      if (!u || !u.password || u.password !== password) throw new ApiError("Неверный email или пароль", "unauthorized");
      d.session.userId = u.id;
      return strip(u);
    }),

  switchRole: (role: Role) =>
    mutate((d) => {
      const acc = DEMO_ACCOUNTS.find((a) => a.role === role)!;
      const u = d.users.find((x) => x.email === acc.email)!;
      d.session.userId = u.id;
      return strip(u);
    }),

  logout: () => mutate((d) => { d.session.userId = null; }),

  resetDemo: async () => {
    await sleep(500);
    resetDb();
  },
};

export const profileApi = {
  update: (patch: { name: string; phone: string; email: string }) =>
    mutate((d) => {
      const u = requireUser(d);
      if (!patch.name.trim()) throw new ApiError("Укажите имя");
      if (!/^\S+@\S+\.\S+$/.test(patch.email)) throw new ApiError("Введите корректный email");
      if (d.users.some((x) => x.id !== u.id && x.email.toLowerCase() === patch.email.toLowerCase())) throw new ApiError("Этот email уже используется");
      Object.assign(u, { name: patch.name.trim(), phone: patch.phone.trim(), email: patch.email.trim() });
      return strip(u);
    }),

  pickupPoints: () => request(() => getDb().pickupPoints, { fast: true }),

  setPickupPoints: (saved: string[], def?: string) =>
    mutate((d) => {
      const u = requireUser(d, ["customer"]);
      u.savedPickupPointIds = saved;
      if (def) u.defaultPickupPointId = def;
      if (u.defaultPickupPointId && !saved.includes(u.defaultPickupPointId)) u.savedPickupPointIds.push(u.defaultPickupPointId);
    }),

  paymentMethods: () => request(() => {
    const d = getDb();
    const u = requireUser(d);
    return d.paymentMethods.filter((p) => p.userId === u.id);
  }),

  addCard: (card: { number: string; name: string; expiry: string }) =>
    mutate((d) => {
      const u = requireUser(d, ["customer"]);
      const digits = card.number.replace(/\D/g, "");
      if (digits.length < 12) throw new ApiError("Номер карты слишком короткий");
      const brand = digits.startsWith("4") ? "Visa" : digits.startsWith("5") ? "Mastercard" : digits.startsWith("3") ? "Amex" : "Карта";
      const pm: PaymentMethod = { id: uid("pm"), userId: u.id, kind: "card", brand, last4: digits.slice(-4), label: `${brand} •••• ${digits.slice(-4)}`, isDefault: !d.paymentMethods.some((p) => p.userId === u.id) };
      d.paymentMethods.push(pm);
      return pm;
    }),

  removePaymentMethod: (id: string) =>
    mutate((d) => {
      const u = requireUser(d);
      const pm = d.paymentMethods.find((p) => p.id === id && p.userId === u.id);
      if (!pm) throw new ApiError("Способ оплаты не найден", "not_found");
      d.paymentMethods = d.paymentMethods.filter((p) => p.id !== id);
      if (pm.isDefault) {
        const next = d.paymentMethods.find((p) => p.userId === u.id);
        if (next) next.isDefault = true;
      }
    }),

  setDefaultPaymentMethod: (id: string) =>
    mutate((d) => {
      const u = requireUser(d);
      d.paymentMethods.filter((p) => p.userId === u.id).forEach((p) => (p.isDefault = p.id === id));
    }),

  settings: () => request(() => getDb().settings, { fast: true }),
};

// ---------------- Favorites ----------------
export const favoritesApi = {
  ids: () => request(() => {
    const d = getDb();
    const u = d.users.find((x) => x.id === d.session.userId);
    return u ? d.favorites.filter((f) => f.userId === u.id).map((f) => f.productId) : [];
  }, { fast: true }),

  list: () => request(() => {
    const d = getDb();
    const u = requireUser(d);
    return d.favorites
      .filter((f) => f.userId === u.id)
      .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
      .map((f) => d.products.find((p) => p.id === f.productId))
      .filter((p): p is NonNullable<typeof p> => !!p && p.status !== "archived")
      .map((p) => toCard(d, p));
  }),

  toggle: (productId: string) =>
    mutate((d) => {
      const u = requireUser(d, ["customer"]);
      const i = d.favorites.findIndex((f) => f.userId === u.id && f.productId === productId);
      if (i >= 0) {
        d.favorites.splice(i, 1);
        return false;
      }
      d.favorites.push({ userId: u.id, productId, addedAt: new Date().toISOString() });
      return true;
    }),
};

// ---------------- Cart ----------------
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

function cartOf(userId: string) {
  const d = getDb();
  let c = d.carts.find((x) => x.userId === userId);
  if (!c) {
    c = { userId, items: [] };
    d.carts.push(c);
  }
  return c;
}

export function variantImage(image: string, colorHex?: string) {
  if (!colorHex || !image.startsWith("art:")) return image;
  return image.replace(/^art:([a-z]+):#[0-9A-Fa-f]{6}/, `art:$1:${colorHex}`);
}

export const cartApi = {
  get: () => request(() => {
    const d = getDb();
    const u = requireUser(d);
    const cart = d.carts.find((c) => c.userId === u.id) ?? { userId: u.id, items: [] };
    const lines: CartLine[] = cart.items.map((it) => {
      const p = d.products.find((x) => x.id === it.productId)!;
      const v = d.variants.find((x) => x.id === it.variantId)!;
      const s = d.sellers.find((x) => x.id === p.sellerId)!;
      const available = availableFor(d, v.id);
      return {
        id: it.id, productId: p.id, variantId: v.id, qty: it.qty, selected: it.selected,
        title: p.title, image: variantImage(p.images[0], v.colorHex), sellerName: s.name, sellerId: s.id,
        price: p.price + v.priceDelta, originalPrice: p.originalPrice + v.priceDelta, available,
        variantLabel: Object.values(v.options).join(" · "), options: v.options,
        variantChoices: d.variants.filter((x) => x.productId === p.id).map((x) => ({ id: x.id, label: Object.values(x.options).join(" · ") || "Стандарт", available: availableFor(d, x.id) })),
        unavailable: p.status !== "published" || available === 0,
      };
    });
    return lines;
  }, { fast: true }),

  count: () => request(() => {
    const d = getDb();
    const u = d.users.find((x) => x.id === d.session.userId);
    if (!u) return 0;
    return (d.carts.find((c) => c.userId === u.id)?.items ?? []).reduce((a, i) => a + i.qty, 0);
  }, { fast: true }),

  add: (productId: string, variantId: string, qty = 1) =>
    mutate((d) => {
      const u = requireUser(d, ["customer"]);
      const p = d.products.find((x) => x.id === productId);
      if (!p || p.status !== "published") throw new ApiError("Этот товар недоступен");
      const available = availableFor(d, variantId);
      const cart = cartOf(u.id);
      const existing = cart.items.find((i) => i.variantId === variantId);
      const nextQty = (existing?.qty ?? 0) + qty;
      if (available <= 0) throw new ApiError("Этот вариант закончился");
      if (nextQty > available) throw new ApiError(`В наличии осталось только ${available} шт.`);
      if (existing) {
        existing.qty = nextQty;
        existing.selected = true;
        return existing.id;
      }
      const id = uid("ci");
      cart.items.unshift({ id, productId, variantId, qty, selected: true, addedAt: new Date().toISOString() });
      return id;
    }),

  setQty: (lineId: string, qty: number) =>
    mutate((d) => {
      const u = requireUser(d);
      const it = cartOf(u.id).items.find((i) => i.id === lineId);
      if (!it) throw new ApiError("Товар не найден", "not_found");
      const available = availableFor(d, it.variantId);
      if (qty < 1) throw new ApiError("Количество должно быть не меньше 1");
      if (qty > available) throw new ApiError(`Доступно только ${available} шт.`);
      it.qty = qty;
    }),

  setVariant: (lineId: string, variantId: string) =>
    mutate((d) => {
      const u = requireUser(d);
      const cart = cartOf(u.id);
      const it = cart.items.find((i) => i.id === lineId);
      if (!it) throw new ApiError("Товар не найден", "not_found");
      const available = availableFor(d, variantId);
      if (available <= 0) throw new ApiError("Этот вариант закончился");
      const dup = cart.items.find((i) => i.variantId === variantId && i.id !== lineId);
      if (dup) {
        dup.qty = Math.min(available, dup.qty + it.qty);
        cart.items = cart.items.filter((i) => i.id !== lineId);
        return;
      }
      it.variantId = variantId;
      it.qty = Math.min(it.qty, available);
    }),

  remove: (lineIds: string[]) =>
    mutate((d) => {
      const u = requireUser(d);
      const cart = cartOf(u.id);
      cart.items = cart.items.filter((i) => !lineIds.includes(i.id));
    }),

  setSelected: (lineIds: string[], selected: boolean) =>
    mutate((d) => {
      const u = requireUser(d);
      cartOf(u.id).items.forEach((i) => {
        if (lineIds.includes(i.id)) i.selected = selected;
      });
    }),
};

export function touch() {
  commit(() => undefined);
}

export const guideApi = {
  set: (patch: { step?: number; open?: boolean }) =>
    mutate((d) => {
      if (patch.step != null) d.session.demoGuideStep = patch.step;
      if (patch.open != null) d.session.demoGuideOpen = patch.open;
    }),
  get: () => request(() => getDb().session, { fast: true }),

  /** Derives progress of the investor demo scenario from real data. */
  progress: () => request(() => {
    const d = getDb();
    const seller = d.users.find((u) => u.email === "seller@demo.com")!;
    const customer = d.users.find((u) => u.email === "customer@demo.com")!;
    const me = d.users.find((u) => u.id === d.session.userId);
    const created = d.products.filter((p) => p.sellerId === seller.sellerId && p.createdAt > d.seededAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const product = created.find((p) => p.status === "published") ?? created[0];
    const inCart = !!product && !!d.carts.find((c) => c.userId === customer.id)?.items.some((i) => i.productId === product.id);
    const item = product && [...d.orderItems].reverse().find((i) => i.productId === product.id && d.orders.find((o) => o.id === i.orderId)?.customerId === customer.id);
    const f = item && d.fulfillments.find((x) => x.id === item.fulfillmentId);
    const order = item && d.orders.find((o) => o.id === item.orderId);
    const rank = f ? ["placed", "confirmed", "packed", "shipped", "ready", "collected"].indexOf(f.status) : -1;
    return {
      role: me?.role ?? null,
      productId: product?.id ?? null,
      productTitle: product?.title ?? null,
      productPublished: product?.status === "published",
      inCart,
      orderId: order?.id ?? null,
      orderNumber: order?.number ?? null,
      pickupCode: order?.pickupCode ?? null,
      stage: rank,
      reviewed: !!item?.reviewed,
      step: d.session.demoGuideStep,
      open: d.session.demoGuideOpen,
    };
  }, { fast: true }),
};

export const settingsApi = {
  get: () => request(() => getDb().settings, { fast: true }),
  update: (patch: { commissionRate?: number; networkDelayMs?: number }) =>
    mutate((d) => {
      if (patch.commissionRate != null) {
        if (!(patch.commissionRate >= 0 && patch.commissionRate <= 0.5)) throw new ApiError("Комиссия должна быть от 0% до 50%");
        d.settings.commissionRate = patch.commissionRate;
      }
      if (patch.networkDelayMs != null) d.settings.networkDelayMs = Math.max(0, Math.min(2000, patch.networkDelayMs));
    }),
};

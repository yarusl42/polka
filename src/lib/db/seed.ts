import type {
  AppNotification, Category, Database, Fulfillment, FulfillmentStatus, InventoryRecord, Order, OrderEvent, OrderItem,
  OrderStatus, Payment, PaymentMethod, PickupOperation, PickupPoint, Product, ProductVariant, ReturnRequest, Review,
  Seller, Transaction, User,
} from "./schema";
import { AXIS, CATEGORY_DEFS, PRODUCT_DEFS, SELLER_DEFS } from "./catalogData";
import { aggregateStatus, FLOW, RANK, RETURN_REASONS } from "../orderLogic";
import { money, mulberry32 } from "../utils";

const FIRST = ["Анна", "Михаил", "Ольга", "Дмитрий", "Екатерина", "Сергей", "Мария", "Алексей", "Юлия", "Игорь", "Наталья", "Даниэль", "Ирина", "Роман", "Елена", "Лев", "Татьяна", "Адам", "Светлана", "Борис", "Яна", "Виктор", "Полина", "Марк"];
const LAST = ["К.", "П.", "М.", "Р.", "С.", "Т.", "Д.", "В.", "Л.", "Б.", "Г.", "Х."];

const FULL_NAMES = ["Анна Коваленко", "Михаил Левин", "Ольга Романова", "Дмитрий Шапиро", "Екатерина Белова", "Сергей Кац", "Мария Орлова", "Алексей Гринберг", "Юлия Соколова", "Игорь Мельник", "Наталья Фельдман", "Даниэль Коэн", "Ирина Волкова", "Роман Бергман", "Елена Зайцева", "Лев Ройтман", "Татьяна Морозова", "Адам Ферштейн"];

const REVIEW_TEXT: Record<string, string[]> = {
  good: [
    "Всё как в описании, пришло на два дня раньше. Очень довольна.",
    "Отличное качество за свои деньги. Буду ещё заказывать у этого продавца.",
    "Аккуратно упаковано, вживую выглядит даже лучше. Рекомендую.",
    "Пользуюсь каждый день уже несколько недель, никаких нареканий.",
    "Забрал в пункте выдачи по дороге домой, заняло минуту. Товар отличный.",
    "Брала в подарок, очень понравилось. И упаковка приятная.",
  ],
  ok: [
    "В целом хорошо, но цвет немного отличается от фото.",
    "Свою задачу выполняет. Доставка заняла на день дольше обещанного.",
    "Нормально за эти деньги. Инструкция могла бы быть понятнее.",
  ],
  bad: ["Не подошло, размер маломерит. Вернул без проблем."],
};

export function createSeedDatabase(version: number): Database {
  const rnd = mulberry32(20261216);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const int = (min: number, max: number) => Math.floor(rnd() * (max - min + 1)) + min;
  let idc = 0;
  const id = (p: string) => `${p}_${(++idc).toString(36).padStart(4, "0")}`;
  const now = new Date();
  const ago = (days: number, hours = 0) => new Date(now.getTime() - days * 86400000 - hours * 3600000);
  const iso = (d: Date) => d.toISOString();

  // ---------- Pickup points ----------
  const pickupPoints: PickupPoint[] = [
    { id: "pp_central", name: "Пункт Polka · Центральный рынок", address: "ул. Алленби, 120, офис 4", city: "Тель-Авив", hours: "Ежедневно 9:00–21:00", storageDays: 7, deliveryDays: 2 },
    { id: "pp_riverside", name: "Пункт Polka · Набережная", address: "ул. Ха-Яркон, 48", city: "Тель-Авив", hours: "Ежедневно 10:00–22:00", storageDays: 7, deliveryDays: 2 },
    { id: "pp_northgate", name: "Пункт Polka · ТЦ «Северный»", address: "ул. Дизенгоф, 210, 1-й этаж", city: "Тель-Авив", hours: "Вс–Чт 9:00–20:00", storageDays: 5, deliveryDays: 3 },
    { id: "pp_eastside", name: "Пункт Polka · Восточный", address: "ул. Ибн Гвироль, 7", city: "Тель-Авив", hours: "Ежедневно 8:00–20:00", storageDays: 7, deliveryDays: 3 },
  ];

  // ---------- Users ----------
  const created = iso(ago(400));
  const customer: User = { id: "u_customer", email: "customer@demo.com", password: "demo123", role: "customer", name: "Александра Морозова", phone: "+972 52 555 0142", avatarColor: "#E8452C", createdAt: created, savedPickupPointIds: ["pp_central", "pp_riverside"], defaultPickupPointId: "pp_central" };
  const sellerUser: User = { id: "u_seller", email: "seller@demo.com", password: "demo123", role: "seller", name: "Илья Левин", phone: "+972 54 555 0188", avatarColor: "#2B59C3", sellerId: "s_urban", createdAt: created, savedPickupPointIds: [] };
  const pickupUser: User = { id: "u_pickup", email: "pickup@demo.com", password: "demo123", role: "pickup", name: "Марина Кравец", phone: "+972 50 555 0110", avatarColor: "#1B998B", pickupPointId: "pp_central", createdAt: created, savedPickupPointIds: [] };
  const otherCustomers: User[] = Array.from({ length: 18 }, (_, i) => ({
    id: `u_c${i + 1}`,
    email: `shopper${i + 1}@example.com`,
    password: "",
    role: "customer" as const,
    name: FULL_NAMES[i],
    phone: `+972 52 555 ${String(1000 + i * 37).slice(-4)}`,
    avatarColor: pick(["#E8452C", "#2B59C3", "#1B998B", "#7B5EA7", "#F4A300"]),
    createdAt: created,
    savedPickupPointIds: [],
    defaultPickupPointId: pick(pickupPoints).id,
  }));
  const users: User[] = [customer, sellerUser, pickupUser, ...otherCustomers];

  // ---------- Sellers ----------
  const sellers: Seller[] = SELLER_DEFS.map((s, i) => ({
    id: `s_${s.key}`,
    name: s.name,
    legalName: s.legal,
    description: s.desc,
    rating: s.rating,
    since: iso(ago(900 - i * 90)),
    city: s.city,
    color: s.color,
    userId: s.key === "urban" ? "u_seller" : undefined,
  }));

  // ---------- Categories ----------
  const categories: Category[] = CATEGORY_DEFS.map((c) => ({ id: `c_${c.slug}`, ...c }));

  // ---------- Products, variants, inventory ----------
  const products: Product[] = [];
  const variants: ProductVariant[] = [];
  const inventory: InventoryRecord[] = [];
  PRODUCT_DEFS.forEach((def, i) => {
    const pid = `p_${String(i + 1).padStart(3, "0")}`;
    const createdAt = iso(ago(int(20, 300)));
    const axes: string[] = [];
    if (def.colorsV) axes.push(AXIS.color);
    if (def.sizes) axes.push(AXIS.size);
    if (def.storage) axes.push(AXIS.storage);
    const img = (c1: string, n: number) => `art:${def.kind}:${c1}:${def.colors[1]}:${n}`;
    const images = [img(def.colorsV?.[0][1] ?? def.colors[0], 0), img(def.colorsV?.[0][1] ?? def.colors[0], 1), img(def.colorsV?.[0][1] ?? def.colors[0], 2)];
    products.push({
      id: pid,
      sellerId: `s_${def.seller}`,
      categoryId: `c_${def.cat}`,
      title: def.title,
      brand: def.brand,
      description: def.desc,
      specs: def.specs.map(([label, value]) => ({ label, value })),
      images,
      price: def.price,
      originalPrice: def.original,
      status: "published",
      tags: def.tags ?? [],
      variantAxes: axes,
      baseSold: def.sold,
      createdAt,
      updatedAt: createdAt,
    });
    const colors = def.colorsV ?? [[null, null]];
    const sizes = def.sizes ?? [null];
    const storage = def.storage ?? [[null, 0]];
    let vi = 0;
    for (const [cName, cHex] of colors as [string | null, string | null][]) {
      for (const size of sizes) {
        for (const [st, delta] of storage as [string | null, number][]) {
          const options: Record<string, string> = {};
          if (cName) options[AXIS.color] = cName;
          if (size) options[AXIS.size] = size;
          if (st) options[AXIS.storage] = st;
          const vid = `${pid}_v${++vi}`;
          variants.push({ id: vid, productId: pid, sku: `${def.brand.slice(0, 3).toUpperCase()}-${i + 1}-${vi}`, options, priceDelta: delta, colorHex: cHex ?? undefined });
          const big = !def.sizes;
          inventory.push({ variantId: vid, productId: pid, stock: big ? int(18, 120) : int(4, 30), reserved: 0, lowStockThreshold: 5 });
        }
      }
    }
  });
  // A few deliberately low / empty stock items for the demo seller
  const lowIdx = [4, 6, 27];
  lowIdx.forEach((n, k) => {
    const pid = `p_${String(n).padStart(3, "0")}`;
    inventory.filter((r) => r.productId === pid).forEach((r, j) => (r.stock = k === 2 && j === 0 ? 0 : int(1, 4)));
  });

  const productById = new Map(products.map((p) => [p.id, p]));
  const variantsByProduct = new Map<string, ProductVariant[]>();
  variants.forEach((v) => variantsByProduct.set(v.productId, [...(variantsByProduct.get(v.productId) ?? []), v]));

  // ---------- Payment methods ----------
  const paymentMethods: PaymentMethod[] = [
    { id: "pm_1", userId: "u_customer", kind: "card", label: "Visa •••• 4242", brand: "Visa", last4: "4242", isDefault: true },
    { id: "pm_2", userId: "u_customer", kind: "card", label: "Mastercard •••• 5510", brand: "Mastercard", last4: "5510", isDefault: false },
    { id: "pm_3", userId: "u_customer", kind: "wallet", label: "Кошелёк Polka", isDefault: false },
  ];

  // ---------- Orders ----------
  const orders: Order[] = [];
  const fulfillments: Fulfillment[] = [];
  const orderItems: OrderItem[] = [];
  const orderEvents: OrderEvent[] = [];
  const payments: Payment[] = [];
  const pickupOperations: PickupOperation[] = [];
  const usedCodes = new Set<string>();
  let orderCounter = 104200;

  const actorFor = (status: FulfillmentStatus, sellerId: string, ppId: string, customerId: string) => {
    if (status === "placed" || status === "cancelled") {
      const u = users.find((x) => x.id === customerId)!;
      return { actorId: u.id, actorRole: "customer" as const, actorName: u.name };
    }
    if (status === "ready" || status === "collected") {
      const pp = pickupPoints.find((p) => p.id === ppId)!;
      return ppId === "pp_central"
        ? { actorId: pickupUser.id, actorRole: "pickup" as const, actorName: `${pickupUser.name} · ${pp.name}` }
        : { actorId: `op_${ppId}`, actorRole: "pickup" as const, actorName: pp.name };
    }
    const s = sellers.find((x) => x.id === sellerId)!;
    return { actorId: s.userId ?? s.id, actorRole: "seller" as const, actorName: s.name };
  };

  const ACTION_TEXT: Record<FulfillmentStatus, string> = {
    placed: "Заказ оформлен и оплачен",
    confirmed: "Продавец подтвердил заказ",
    packed: "Заказ упакован",
    shipped: "Отправлен в пункт выдачи",
    ready: "Прибыл в пункт выдачи",
    collected: "Получен покупателем",
    cancelled: "Заказ отменён",
  };

  interface Line { productId: string; variantId?: string; qty: number }

  function makeOrder(opts: {
    customerId: string;
    ppId: string;
    lines: Line[];
    placedAt: Date;
    target: FulfillmentStatus | ((sellerId: string, idx: number) => FulfillmentStatus);
    method?: string;
  }) {
    const oid = id("o");
    let code: string;
    do code = String(int(100000, 999999)); while (usedCodes.has(code));
    usedCodes.add(code);
    const pp = pickupPoints.find((p) => p.id === opts.ppId)!;
    const bySeller = new Map<string, Line[]>();
    for (const l of opts.lines) {
      const p = productById.get(l.productId)!;
      bySeller.set(p.sellerId, [...(bySeller.get(p.sellerId) ?? []), l]);
    }
    let subtotal = 0, total = 0, count = 0;
    const fs: Fulfillment[] = [];
    let sIdx = 0;
    const placed = opts.placedAt;
    for (const [sellerId, lines] of bySeller) {
      const target = typeof opts.target === "function" ? opts.target(sellerId, sIdx++) : opts.target;
      const fid = id("f");
      let fSub = 0;
      for (const l of lines) {
        const p = productById.get(l.productId)!;
        const vs = variantsByProduct.get(p.id)!;
        const v = l.variantId ? vs.find((x) => x.id === l.variantId)! : pick(vs);
        const unit = p.price + v.priceDelta;
        const unitOrig = p.originalPrice + v.priceDelta;
        fSub += unit * l.qty;
        subtotal += unitOrig * l.qty;
        total += unit * l.qty;
        count += l.qty;
        p.baseSold += 0;
        orderItems.push({
          id: id("oi"), orderId: oid, fulfillmentId: fid, sellerId, productId: p.id, variantId: v.id, title: p.title,
          variantLabel: Object.values(v.options).join(" · "),
          image: v.colorHex ? p.images[0].replace(/^art:([a-z]+):#[0-9A-Fa-f]{6}/, `art:$1:${v.colorHex}`) : p.images[0],
          qty: l.qty, unitPrice: unit, unitOriginalPrice: unitOrig, reviewed: false,
        });
      }
      // Timeline
      const times: Partial<Record<FulfillmentStatus, Date>> = { placed };
      let t = placed.getTime();
      const steps: [FulfillmentStatus, number][] = [["confirmed", 1.5 + rnd() * 3], ["packed", 2 + rnd() * 5], ["shipped", 3 + rnd() * 8], ["ready", pp.deliveryDays * 24 - 10 + rnd() * 10], ["collected", 4 + rnd() * 50]];
      const final: FulfillmentStatus = target;
      if (final === "cancelled") {
        times.cancelled = new Date(t + 3600000 * (1 + rnd() * 5));
      } else {
        for (const [st, h] of steps) {
          if (RANK[st] > RANK[final]) break;
          t += h * 3600000;
          times[st] = new Date(Math.min(t, now.getTime() - 60000 * (6 - RANK[st])));
        }
      }
      const f: Fulfillment = {
        id: fid, orderId: oid, sellerId, status: final,
        trackingNumber: `PLK${int(10000000, 99999999)}`,
        subtotal: fSub, createdAt: iso(placed), updatedAt: iso(times[final] ?? placed),
        shippedAt: times.shipped && iso(times.shipped), receivedAt: times.ready && iso(times.ready), collectedAt: times.collected && iso(times.collected),
      };
      fs.push(f);
      fulfillments.push(f);
      for (const st of [...FLOW, "cancelled" as const]) {
        const at = times[st];
        if (!at || (st === "placed" && sIdx > 1)) continue;
        orderEvents.push({ id: id("ev"), orderId: oid, fulfillmentId: st === "placed" ? undefined : fid, status: st, action: st === "placed" ? "Заказ оформлен и оплачен" : `${ACTION_TEXT[st]}${bySeller.size > 1 ? ` (${sellers.find((s) => s.id === sellerId)!.name})` : ""}`, createdAt: iso(at), ...actorFor(st, sellerId, opts.ppId, opts.customerId) });
        if ((st === "ready" || st === "collected") ) {
          pickupOperations.push({ id: id("op"), pickupPointId: opts.ppId, type: st === "ready" ? "received" : "collected", orderId: oid, orderNumber: `PL-${orderCounter + 1}`, fulfillmentId: fid, operatorId: st === "ready" ? actorFor(st, sellerId, opts.ppId, opts.customerId).actorId : actorFor(st, sellerId, opts.ppId, opts.customerId).actorId, note: st === "ready" ? `Принята посылка ${f.trackingNumber}` : "Выдан покупателю", createdAt: iso(at) });
        }
      }
    }
    const status = aggregateStatus(fs);
    const payId = id("pay");
    const number = `PL-${++orderCounter}`;
    const est = new Date(placed.getTime() + (pp.deliveryDays + 1) * 86400000);
    const order: Order = {
      id: oid, number, customerId: opts.customerId, pickupPointId: opts.ppId, pickupCode: code, status, paymentId: payId,
      subtotal, discount: subtotal - total, total, itemsCount: count, estimatedDelivery: iso(est),
      createdAt: iso(placed), updatedAt: iso(new Date(Math.max(...fs.map((f) => new Date(f.updatedAt).getTime())))),
      readyAt: status === "ready" || status === "collected" ? fs.map((f) => f.receivedAt!).sort().pop() : undefined,
      collectedAt: status === "collected" ? fs.map((f) => f.collectedAt!).sort().pop() : undefined,
      cancelledAt: status === "cancelled" ? iso(new Date(placed.getTime() + 3 * 3600000)) : undefined,
      cancelReason: status === "cancelled" ? pick(["Передумал", "Нашёл вариант получше", "Заказал по ошибке"]) : undefined,
    };
    orders.push(order);
    payments.push({ id: payId, orderId: oid, userId: opts.customerId, methodLabel: opts.method ?? pick(["Visa •••• 4242", "Mastercard •••• 8812", "Кошелёк Polka", "Apple Pay"]), amount: total, status: status === "cancelled" ? "refunded" : "paid", refundedAmount: status === "cancelled" ? total : 0, createdAt: iso(placed) });
    return order;
  }

  const pubProducts = products;
  const urbanProducts = products.filter((p) => p.sellerId === "s_urban");
  const randomLines = (n: number, pool = pubProducts): Line[] => {
    const set = new Set<string>();
    while (set.size < n) set.add(pick(pool).id);
    return [...set].map((productId) => ({ productId, qty: rnd() < 0.85 ? 1 : 2 }));
  };

  // Historical orders over the last 120 days with an upward trend.
  for (let d = 120; d >= 1; d--) {
    const base = 1 + Math.floor((120 - d) / 30);
    const n = base + (rnd() < 0.5 ? 1 : 0) + (d % 7 === 5 || d % 7 === 6 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const placedAt = ago(d, int(0, 12));
      const cust = pick(otherCustomers);
      const pp = rnd() < 0.45 ? "pp_central" : pick(pickupPoints).id;
      let target: FulfillmentStatus;
      if (d > 8) target = rnd() < 0.06 ? "cancelled" : "collected";
      else if (d > 4) target = rnd() < 0.7 ? "collected" : "ready";
      else if (d > 2) target = pick(["shipped", "ready", "ready", "collected"] as FulfillmentStatus[]);
      else target = pick(["confirmed", "packed", "shipped"] as FulfillmentStatus[]);
      const pool = rnd() < 0.5 ? urbanProducts : pubProducts;
      makeOrder({ customerId: cust.id, ppId: pp, lines: randomLines(rnd() < 0.8 ? 1 : 2, pool), placedAt, target });
    }
  }

  // Fresh orders for the demo seller to process
  makeOrder({ customerId: "u_c3", ppId: "pp_central", lines: [{ productId: "p_002", qty: 1 }], placedAt: ago(0, 3), target: "placed" });
  makeOrder({ customerId: "u_c7", ppId: "pp_riverside", lines: [{ productId: "p_041", qty: 1 }, { productId: "p_022", qty: 2 }], placedAt: ago(0, 5), target: "placed" });
  makeOrder({ customerId: "u_c9", ppId: "pp_central", lines: [{ productId: "p_006", qty: 1 }], placedAt: ago(0, 9), target: "confirmed" });
  makeOrder({ customerId: "u_c11", ppId: "pp_northgate", lines: [{ productId: "p_021", qty: 1 }], placedAt: ago(1, 2), target: "packed" });

  // Parcels on the way to / waiting at the demo pickup point
  makeOrder({ customerId: "u_c2", ppId: "pp_central", lines: [{ productId: "p_016", qty: 1 }], placedAt: ago(2, 4), target: "shipped" });
  makeOrder({ customerId: "u_c5", ppId: "pp_central", lines: [{ productId: "p_030", qty: 1 }, { productId: "p_043", qty: 1 }], placedAt: ago(2, 9), target: "shipped" });
  makeOrder({ customerId: "u_c8", ppId: "pp_central", lines: [{ productId: "p_036", qty: 1 }], placedAt: ago(3, 1), target: "shipped" });
  makeOrder({ customerId: "u_c4", ppId: "pp_central", lines: [{ productId: "p_009", qty: 2 }], placedAt: ago(4, 2), target: "ready" });
  makeOrder({ customerId: "u_c6", ppId: "pp_central", lines: [{ productId: "p_044", qty: 1 }], placedAt: ago(12, 2), target: "ready" }); // overdue
  makeOrder({ customerId: "u_c10", ppId: "pp_central", lines: [{ productId: "p_033", qty: 1 }], placedAt: ago(11, 6), target: "ready" }); // overdue
  const todayA = makeOrder({ customerId: "u_c12", ppId: "pp_central", lines: [{ productId: "p_025", qty: 1 }], placedAt: ago(3, 3), target: "collected" });
  const todayB = makeOrder({ customerId: "u_c13", ppId: "pp_central", lines: [{ productId: "p_038", qty: 1 }], placedAt: ago(3, 7), target: "collected" });
  // force these two to be collected today
  for (const o of [todayA, todayB]) {
    const t = iso(ago(0, int(1, 3)));
    o.collectedAt = t;
    o.updatedAt = t;
    fulfillments.filter((f) => f.orderId === o.id).forEach((f) => (f.collectedAt = t, f.updatedAt = t));
    orderEvents.filter((e) => e.orderId === o.id && e.status === "collected").forEach((e) => (e.createdAt = t));
    pickupOperations.filter((p) => p.orderId === o.id && p.type === "collected").forEach((p) => (p.createdAt = t));
  }

  // Demo customer's own history
  const c = "u_customer";
  const cDone1 = makeOrder({ customerId: c, ppId: "pp_central", lines: [{ productId: "p_009", variantId: "p_009_v8", qty: 1 }, { productId: "p_016", qty: 1 }], placedAt: ago(34, 2), target: "collected", method: "Visa •••• 4242" });
  const cDone2 = makeOrder({ customerId: c, ppId: "pp_central", lines: [{ productId: "p_030", qty: 1 }], placedAt: ago(6, 5), target: "collected", method: "Visa •••• 4242" });
  const cDone3 = makeOrder({ customerId: c, ppId: "pp_riverside", lines: [{ productId: "p_013", qty: 1 }], placedAt: ago(9, 1), target: "collected", method: "Mastercard •••• 5510" });
  makeOrder({ customerId: c, ppId: "pp_central", lines: [{ productId: "p_003", qty: 1 }], placedAt: ago(3, 6), target: "ready", method: "Visa •••• 4242" });
  makeOrder({ customerId: c, ppId: "pp_central", lines: [{ productId: "p_039", qty: 1 }, { productId: "p_028", qty: 1 }], placedAt: ago(1, 3), target: (sid) => (sid === "s_urban" ? "shipped" : "packed"), method: "Кошелёк Polka" });
  makeOrder({ customerId: c, ppId: "pp_central", lines: [{ productId: "p_045", qty: 1 }], placedAt: ago(0, 2), target: "placed", method: "Visa •••• 4242" });
  makeOrder({ customerId: c, ppId: "pp_riverside", lines: [{ productId: "p_035", qty: 1 }], placedAt: ago(20, 2), target: "cancelled", method: "Visa •••• 4242" });

  // Mark some of the demo customer's collected items as already reviewed
  orderItems.filter((oi) => oi.orderId === cDone1.id).forEach((oi) => (oi.reviewed = true));

  // ---------- Returns ----------
  const returns: ReturnRequest[] = [];
  let retCounter = 5100;
  const transactionsExtra: Transaction[] = [];
  function addReturn(order: Order, status: ReturnRequest["status"], reason: string, comment: string, daysAgo: number) {
    const item = orderItems.find((oi) => oi.orderId === order.id)!;
    const created = ago(daysAgo, 2);
    const r: ReturnRequest = {
      id: id("ret"), number: `RT-${++retCounter}`, orderId: order.id, orderItemId: item.id, customerId: order.customerId, sellerId: item.sellerId,
      pickupPointId: order.pickupPointId, qty: item.qty, amount: item.unitPrice * item.qty, reason, comment, status,
      createdAt: iso(created), updatedAt: iso(status === "requested" ? created : ago(Math.max(0, daysAgo - 1))),
      decisionNote: status === "rejected" ? "Есть следы носки, бирки сняты." : status === "refunded" ? "Товар проверен, состояние исходное." : undefined,
      processedBy: status === "requested" ? undefined : order.pickupPointId === "pp_central" ? "u_pickup" : `op_${order.pickupPointId}`,
    };
    returns.push(r);
    order.status = status === "requested" ? "return_requested" : status === "rejected" ? "return_rejected" : status === "accepted" ? "return_accepted" : "refunded";
    const cu = users.find((u) => u.id === order.customerId)!;
    orderEvents.push({ id: id("ev"), orderId: order.id, status: "return_requested", action: `Запрошен возврат: ${reason}`, actorId: cu.id, actorRole: "customer", actorName: cu.name, createdAt: r.createdAt });
    if (status !== "requested") {
      const opName = order.pickupPointId === "pp_central" ? pickupUser.name : pickupPoints.find((p) => p.id === order.pickupPointId)!.name;
      orderEvents.push({ id: id("ev"), orderId: order.id, status: status === "rejected" ? "return_rejected" : "refunded", action: status === "rejected" ? "Возврат отклонён в пункте выдачи" : `Возврат принят, оформлено возмещение ${money(r.amount)}`, actorId: r.processedBy!, actorRole: "pickup", actorName: opName, createdAt: r.updatedAt });
      pickupOperations.push({ id: id("op"), pickupPointId: order.pickupPointId, type: status === "rejected" ? "return_rejected" : "return_accepted", orderId: order.id, orderNumber: order.number, returnId: r.id, operatorId: r.processedBy!, note: `${r.number}: ${reason}`, createdAt: r.updatedAt });
      if (status === "refunded") {
        const pay = payments.find((p) => p.orderId === order.id)!;
        pay.refundedAmount += r.amount;
        pay.status = pay.refundedAmount >= pay.amount ? "refunded" : "partially_refunded";
        transactionsExtra.push({ id: id("tx"), sellerId: r.sellerId, type: "refund", amount: -r.amount, orderId: order.id, returnId: r.id, description: `Возмещение ${r.number} по заказу ${order.number}`, status: "pending", createdAt: r.updatedAt });
        transactionsExtra.push({ id: id("tx"), sellerId: r.sellerId, type: "commission_refund", amount: +(r.amount * 0.1).toFixed(2), orderId: order.id, returnId: r.id, description: `Возврат комиссии по ${r.number}`, status: "pending", createdAt: r.updatedAt });
      }
    }
  }
  addReturn(cDone2, "requested", "Не подошёл размер", "Куртка немного узковата в плечах, хочу вернуть.", 1);
  addReturn(cDone3, "refunded", "Не соответствует описанию", "Цвет заметно отличается от фотографий.", 5);
  const collectedOthers = orders.filter((o) => o.status === "collected" && o.customerId !== c && o.pickupPointId === "pp_central");
  if (collectedOthers[collectedOthers.length - 3]) addReturn(collectedOthers[collectedOthers.length - 3], "requested", "Товар повреждён или с браком", "Одна из кнопок не работает.", 0);
  if (collectedOthers[collectedOthers.length - 6]) addReturn(collectedOthers[collectedOthers.length - 6], "rejected", "Передумал", "", 4);
  const collectedElsewhere = orders.filter((o) => o.status === "collected" && o.pickupPointId !== "pp_central");
  if (collectedElsewhere[3]) addReturn(collectedElsewhere[3], "refunded", pick(RETURN_REASONS), "", 30);
  if (collectedElsewhere[10]) addReturn(collectedElsewhere[10], "refunded", pick(RETURN_REASONS), "", 50);

  // ---------- Inventory reservations ----------
  const activeF = new Set(fulfillments.filter((f) => RANK[f.status] >= 0 && RANK[f.status] < RANK.collected).map((f) => f.id));
  for (const oi of orderItems) {
    if (!activeF.has(oi.fulfillmentId)) continue;
    const inv = inventory.find((r) => r.variantId === oi.variantId)!;
    inv.reserved += oi.qty;
    if (inv.stock < inv.reserved) inv.stock = inv.reserved + (lowIdx.some((n) => oi.productId === `p_${String(n).padStart(3, "0")}`) ? 1 : int(3, 15));
  }

  // ---------- Transactions & payouts ----------
  const rate = 0.1;
  const transactions: Transaction[] = [];
  for (const f of fulfillments) {
    if (f.status !== "collected" || !f.collectedAt) continue;
    const o = orders.find((x) => x.id === f.orderId)!;
    transactions.push({ id: id("tx"), sellerId: f.sellerId, type: "sale", amount: f.subtotal, orderId: o.id, fulfillmentId: f.id, description: `Продажа ${o.number}`, status: "pending", createdAt: f.collectedAt });
    transactions.push({ id: id("tx"), sellerId: f.sellerId, type: "commission", amount: -+(f.subtotal * rate).toFixed(2), orderId: o.id, fulfillmentId: f.id, description: `Комиссия маркетплейса 10% · ${o.number}`, status: "pending", createdAt: f.collectedAt });
  }
  transactions.push(...transactionsExtra);
  // Weekly payouts for everything older than 7 days
  const cutoff = ago(7).getTime();
  for (const s of sellers) {
    const txs = transactions.filter((t) => t.sellerId === s.id && t.type !== "payout" && new Date(t.createdAt).getTime() < cutoff).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const weeks = new Map<number, Transaction[]>();
    for (const t of txs) {
      const w = Math.floor((now.getTime() - new Date(t.createdAt).getTime()) / (7 * 86400000));
      weeks.set(w, [...(weeks.get(w) ?? []), t]);
    }
    for (const [w, list] of weeks) {
      const sum = list.reduce((a, t) => a + t.amount, 0);
      list.forEach((t) => (t.status = "completed"));
      if (sum > 0) transactions.push({ id: id("tx"), sellerId: s.id, type: "payout", amount: -+sum.toFixed(2), description: `Выплата на банковский счёт •••• ${s.id === "s_urban" ? "7731" : "0042"}`, status: "completed", createdAt: iso(ago(w * 7 - 1 < 1 ? 1 : w * 7 - 1)) });
    }
  }

  // ---------- Reviews ----------
  const reviews: Review[] = [];
  for (const p of products) {
    const n = int(3, 8);
    for (let k = 0; k < n; k++) {
      const r = rnd();
      const rating = r < 0.62 ? 5 : r < 0.88 ? 4 : r < 0.96 ? 3 : 2;
      const text = rating >= 4 ? pick(REVIEW_TEXT.good) : rating === 3 ? pick(REVIEW_TEXT.ok) : pick(REVIEW_TEXT.bad);
      const vs = variantsByProduct.get(p.id)!;
      reviews.push({ id: id("rv"), productId: p.id, userId: pick(otherCustomers).id, authorName: `${pick(FIRST)} ${pick(LAST)}`, rating, text, variantLabel: Object.values(pick(vs).options).join(" · ") || undefined, createdAt: iso(ago(int(2, 200))) });
    }
  }
  // Existing review by demo customer
  const rvItem = orderItems.find((oi) => oi.orderId === cDone1.id)!;
  reviews.push({ id: id("rv"), productId: rvItem.productId, userId: c, authorName: "Александра М.", orderItemId: rvItem.id, rating: 5, text: "Сидит идеально, ткань ощущается премиально. Уже заказала второй цвет.", variantLabel: rvItem.variantLabel, createdAt: iso(ago(28)) });

  // ---------- Notifications ----------
  const notifications: AppNotification[] = [];
  const note = (userId: string, type: AppNotification["type"], title: string, body: string, link: string, hoursAgo: number, read: boolean) =>
    notifications.push({ id: id("n"), userId, type, title, body, link, read, createdAt: iso(ago(0, hoursAgo)) });
  const readyOrder = orders.find((o) => o.customerId === c && o.status === "ready")!;
  note(c, "order_ready", "Заказ готов к выдаче", `${readyOrder.number} ждёт вас в пункте Polka · Центральный рынок. Код получения ${readyOrder.pickupCode}.`, `/account/orders/${readyOrder.id}`, 20, false);
  note(c, "order_shipped", "Заказ отправлен", "Одна посылка из вашего недавнего заказа едет в пункт выдачи.", `/account/orders`, 9, false);
  note(c, "info", "Зимняя распродажа", "Скидки до 40% на верхнюю одежду и обувь до воскресенья.", `/catalog?category=clothing`, 30, true);
  note(c, "return_requested", "Заявка на возврат принята", `Мы получили заявку на возврат по заказу ${cDone2.number}. Принесите товар в пункт выдачи.`, `/account/returns`, 26, true);
  const newOrders = orders.filter((o) => o.status === "placed" && o.customerId !== c);
  newOrders.forEach((o, i) => note("u_seller", "order_new", "Новый заказ", `${o.number} · ${o.itemsCount} шт. · ${money(o.total)}`, `/seller/orders/${o.id}`, 3 + i * 2, false));
  note("u_seller", "low_stock", "Заканчивается товар", "Беззеркальной камеры Lumen осталось меньше 5 шт.", `/seller/products`, 14, false);
  note("u_seller", "return_requested", "Запрошен возврат", "Покупатель оформил возврат. Товар проверят в пункте выдачи.", `/seller/returns`, 22, true);
  note("u_seller", "payout", "Выплата отправлена", "Еженедельная выплата отправлена на счёт, оканчивающийся на 7731.", `/seller/finance`, 40, true);
  const incoming = fulfillments.filter((f) => f.status === "shipped" && orders.find((o) => o.id === f.orderId)!.pickupPointId === "pp_central");
  note("u_pickup", "order_shipped", "Посылки в пути", `Сегодня ожидается посылок: ${incoming.length}.`, `/pickup/incoming`, 4, false);
  note("u_pickup", "return_requested", "Новый возврат на проверку", "Покупатель принесёт возврат в ваш пункт.", `/pickup/returns`, 18, false);

  // Seller notifications should only be for its own orders (newOrders may include other sellers)
  // -> keep those whose order contains an urban item
  const urbanOrderIds = new Set(orderItems.filter((oi) => oi.sellerId === "s_urban").map((oi) => oi.orderId));
  const filteredNotifications = notifications.filter((n) => !(n.userId === "u_seller" && n.type === "order_new" && !urbanOrderIds.has(n.link!.split("/").pop()!)));

  // sold counters include seeded orders
  for (const oi of orderItems) {
    const p = productById.get(oi.productId)!;
    p.baseSold += oi.qty;
  }

  return {
    version,
    seededAt: iso(now),
    counters: { order: orderCounter, returnReq: retCounter },
    users, sellers, pickupPoints, categories, products, variants, inventory,
    carts: [{ userId: c, items: [] }],
    favorites: [
      { userId: c, productId: "p_011", addedAt: iso(ago(10)) },
      { userId: c, productId: "p_032", addedAt: iso(ago(8)) },
      { userId: c, productId: "p_041", addedAt: iso(ago(2)) },
    ],
    orders, fulfillments, orderItems, orderEvents, paymentMethods, payments, returns, reviews,
    notifications: filteredNotifications,
    transactions,
    pickupOperations,
    settings: { commissionRate: rate, currency: "₪", lowStockThreshold: 5, networkDelayMs: 250, marketplaceName: "Polka" },
    session: { userId: null, demoGuideStep: 0, demoGuideOpen: false },
  };
}

export type { OrderStatus };

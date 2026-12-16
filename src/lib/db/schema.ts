// Entity definitions for the simulated marketplace database.
// Every entity has a stable string id and references others by id.

export type ID = string;
export type ISODate = string;

export type Role = "customer" | "seller" | "pickup";

export interface User {
  id: ID;
  email: string;
  password: string;
  role: Role;
  name: string;
  phone: string;
  avatarColor: string;
  sellerId?: ID; // for seller users
  pickupPointId?: ID; // for pickup operators
  createdAt: ISODate;
  savedPickupPointIds: ID[];
  defaultPickupPointId?: ID;
}

export interface Seller {
  id: ID;
  name: string;
  legalName: string;
  description: string;
  rating: number;
  since: ISODate;
  city: string;
  color: string;
  userId?: ID;
}

export interface PickupPoint {
  id: ID;
  name: string;
  address: string;
  city: string;
  hours: string;
  storageDays: number;
  deliveryDays: number; // typical days from dispatch to arrival
}

export interface Category {
  id: ID;
  slug: string;
  name: string;
  icon: string; // lucide icon name key
  color: string;
}

export type ArtKind =
  | "phone" | "laptop" | "headphones" | "earbuds" | "smartwatch" | "tablet" | "speaker" | "camera" | "keyboard"
  | "tshirt" | "hoodie" | "jacket" | "dress" | "jeans" | "sweater"
  | "sneaker" | "boot" | "sandal" | "runner"
  | "lamp" | "mug" | "pillow" | "plant" | "chair" | "candle" | "towel" | "kettle"
  | "lipstick" | "serum" | "cream" | "perfume" | "palette"
  | "dumbbell" | "ball" | "yogamat" | "bottle" | "racket"
  | "backpack" | "handbag" | "sunglasses" | "wallet" | "cap" | "watch"
  | "teddy" | "blocks" | "car" | "puzzle" | "rocket";

export interface ProductSpec { label: string; value: string }

export interface Product {
  id: ID;
  sellerId: ID;
  categoryId: ID;
  title: string;
  brand: string;
  description: string;
  specs: ProductSpec[];
  /** "art:<kind>:<hex>:<hex2>" for built-in illustrations or a data: URL for uploaded images */
  images: string[];
  price: number; // current price for the base variant
  originalPrice: number; // before discount
  status: "published" | "draft" | "archived";
  tags: string[]; // featured, popular, new
  variantAxes: string[]; // e.g. ["Size","Color"]
  baseSold: number; // historical units sold before demo period
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface ProductVariant {
  id: ID;
  productId: ID;
  sku: string;
  options: Record<string, string>; // { Size: "M", Color: "Black" }
  priceDelta: number;
  colorHex?: string;
}

export interface InventoryRecord {
  variantId: ID;
  productId: ID;
  stock: number; // physical units in seller warehouse
  reserved: number; // units reserved by open orders
  lowStockThreshold: number;
}

export interface CartItem {
  id: ID;
  productId: ID;
  variantId: ID;
  qty: number;
  selected: boolean;
  addedAt: ISODate;
}

export interface Cart { userId: ID; items: CartItem[] }

export interface Favorite { userId: ID; productId: ID; addedAt: ISODate }

export type OrderStatus =
  | "placed" | "confirmed" | "packed" | "shipped" | "ready" | "collected"
  | "cancelled" | "return_requested" | "return_accepted" | "return_rejected" | "refunded";

/** A per-seller part of an order. Each seller fulfils its own shipment. */
export type FulfillmentStatus = "placed" | "confirmed" | "packed" | "shipped" | "ready" | "collected" | "cancelled";

export interface Fulfillment {
  id: ID;
  orderId: ID;
  sellerId: ID;
  status: FulfillmentStatus;
  trackingNumber: string;
  subtotal: number;
  createdAt: ISODate;
  updatedAt: ISODate;
  shippedAt?: ISODate;
  receivedAt?: ISODate;
  collectedAt?: ISODate;
}

export interface Order {
  id: ID;
  number: string; // human readable, e.g. PL-104233
  customerId: ID;
  pickupPointId: ID;
  pickupCode: string; // six digits
  status: OrderStatus;
  paymentId: ID;
  subtotal: number; // sum of original prices
  discount: number;
  total: number;
  itemsCount: number;
  estimatedDelivery: ISODate;
  createdAt: ISODate;
  updatedAt: ISODate;
  readyAt?: ISODate;
  collectedAt?: ISODate;
  cancelledAt?: ISODate;
  cancelReason?: string;
}

export interface OrderItem {
  id: ID;
  orderId: ID;
  fulfillmentId: ID;
  sellerId: ID;
  productId: ID;
  variantId: ID;
  title: string;
  variantLabel: string;
  image: string;
  qty: number;
  unitPrice: number;
  unitOriginalPrice: number;
  reviewed: boolean;
}

export interface OrderEvent {
  id: ID;
  orderId: ID;
  fulfillmentId?: ID;
  status: OrderStatus | FulfillmentStatus | "return_processed" | "note";
  action: string;
  actorId: ID;
  actorRole: Role | "system";
  actorName: string;
  createdAt: ISODate;
}

export interface PaymentMethod {
  id: ID;
  userId: ID;
  kind: "card" | "wallet" | "cash";
  label: string;
  last4?: string;
  brand?: string;
  isDefault: boolean;
}

export interface Payment {
  id: ID;
  orderId: ID;
  userId: ID;
  methodLabel: string;
  amount: number;
  status: "paid" | "refunded" | "partially_refunded";
  refundedAmount: number;
  createdAt: ISODate;
}

export type ReturnStatus = "requested" | "accepted" | "rejected" | "refunded";

export interface ReturnRequest {
  id: ID;
  number: string;
  orderId: ID;
  orderItemId: ID;
  customerId: ID;
  sellerId: ID;
  pickupPointId: ID;
  qty: number;
  amount: number;
  reason: string;
  comment: string;
  status: ReturnStatus;
  decisionNote?: string;
  createdAt: ISODate;
  updatedAt: ISODate;
  processedBy?: ID;
}

export interface Review {
  id: ID;
  productId: ID;
  userId: ID;
  authorName: string;
  orderItemId?: ID;
  rating: number;
  text: string;
  variantLabel?: string;
  createdAt: ISODate;
}

export type NotificationType =
  | "order_new" | "order_confirmed" | "order_packed" | "order_shipped" | "order_ready" | "order_collected"
  | "order_cancelled" | "return_requested" | "return_processed" | "low_stock" | "payout" | "info";

export interface AppNotification {
  id: ID;
  userId: ID;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  read: boolean;
  createdAt: ISODate;
}

export type TransactionType = "sale" | "commission" | "refund" | "commission_refund" | "payout";

export interface Transaction {
  id: ID;
  sellerId: ID;
  type: TransactionType;
  amount: number; // signed, from the seller balance point of view
  orderId?: ID;
  fulfillmentId?: ID;
  returnId?: ID;
  description: string;
  status: "pending" | "completed";
  createdAt: ISODate;
}

export type PickupOperationType = "received" | "collected" | "return_accepted" | "return_rejected" | "cancelled";

export interface PickupOperation {
  id: ID;
  pickupPointId: ID;
  type: PickupOperationType;
  orderId: ID;
  orderNumber: string;
  fulfillmentId?: ID;
  returnId?: ID;
  operatorId: ID;
  note: string;
  createdAt: ISODate;
}

export interface AppSettings {
  commissionRate: number; // 0.10
  currency: string;
  lowStockThreshold: number;
  networkDelayMs: number;
  marketplaceName: string;
}

export interface Session { userId: ID | null; demoGuideStep: number; demoGuideOpen: boolean }

export interface Database {
  version: number;
  seededAt: ISODate;
  counters: { order: number; returnReq: number };
  users: User[];
  sellers: Seller[];
  pickupPoints: PickupPoint[];
  categories: Category[];
  products: Product[];
  variants: ProductVariant[];
  inventory: InventoryRecord[];
  carts: Cart[];
  favorites: Favorite[];
  orders: Order[];
  fulfillments: Fulfillment[];
  orderItems: OrderItem[];
  orderEvents: OrderEvent[];
  paymentMethods: PaymentMethod[];
  payments: Payment[];
  returns: ReturnRequest[];
  reviews: Review[];
  notifications: AppNotification[];
  transactions: Transaction[];
  pickupOperations: PickupOperation[];
  settings: AppSettings;
  session: Session;
}

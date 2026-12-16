// Shapes returned by the Polka API.

export type ID = string;
export type ISODate = string;

export type Workspace = "customer" | "seller" | "pickup";

export interface WorkspaceRef {
  id: ID;
  name: string;
  status: string;
  onboardingStep: number;
  role: string;
}

export interface PublicUser {
  id: ID;
  email: string;
  name: string;
  phone: string;
  avatarColor: string;
  locale: string;
  currency: string;
  defaultPickupPointId?: ID;
  savedPickupPointIds: ID[];
  createdAt: ISODate;
  isAdmin: boolean;
  store: WorkspaceRef | null;
  pickupPoint: WorkspaceRef | null;
}

export interface DayHours {
  open: boolean;
  from: string;
  to: string;
}

export interface PickupPoint {
  id: ID;
  name: string;
  address: string;
  city: string;
  directions?: string;
  phone?: string;
  hours: DayHours[];
  storageDays: number;
  deliveryDays: number;
  acceptsReturns?: boolean;
}

export interface Category {
  id: ID;
  slug: string;
  icon: string;
  color: string;
}

export interface ProductSpec {
  label: string;
  value: string;
}

export interface Product {
  id: ID;
  sellerId: ID;
  categoryId: ID;
  title: string;
  brand: string;
  description: string;
  specs: ProductSpec[];
  /** "art:<kind>:<hex>:<hex2>:<view>" for built-in illustrations, or "/uploads/<file>" for uploaded photos */
  images: string[];
  price: number;
  originalPrice: number;
  status: "published" | "draft" | "archived";
  tags: string[];
  variantAxes: string[];
  sold: number;
  createdAt: ISODate;
  updatedAt: ISODate;
  /** Set when a marketplace admin has hidden the product */
  blockedAt?: ISODate | null;
  blockReason?: string | null;
}

export interface ProductVariant {
  id: ID;
  productId: ID;
  sku: string;
  options: Record<string, string>;
  priceDelta: number;
  colorHex?: string;
}

export type OrderStatus =
  | "placed" | "confirmed" | "packed" | "shipped" | "ready" | "collected"
  | "cancelled" | "return_requested" | "return_accepted" | "return_rejected" | "refunded";

export type FulfillmentStatus = "placed" | "confirmed" | "packed" | "shipped" | "ready" | "collected" | "cancelled";

export interface Fulfillment {
  id: ID;
  orderId: ID;
  sellerId: ID;
  sellerName: string;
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
  number: string;
  customerId: ID;
  pickupPointId: ID;
  pickupCode: string;
  status: OrderStatus;
  subtotal: number;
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
  status: string;
  kind: string;
  params: Record<string, unknown>;
  actorId: ID;
  actorRole: Workspace | "system";
  actorName: string;
  createdAt: ISODate;
}

export interface PaymentMethod {
  id: ID;
  kind: "card";
  brand: string;
  last4: string;
  expiry: string;
  holder: string;
  label: string;
  isDefault: boolean;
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

export interface AppNotification {
  id: ID;
  type: string;
  params: Record<string, unknown>;
  link?: string;
  read: boolean;
  createdAt: ISODate;
}

export type TransactionType = "sale" | "commission" | "refund" | "commission_refund" | "payout" | "dispute_refund";

export interface Transaction {
  id: ID;
  sellerId: ID;
  type: TransactionType;
  amount: number;
  orderId?: ID;
  orderNumber?: string;
  returnId?: ID;
  returnNumber?: string;
  rate?: number;
  status: "pending" | "completed";
  createdAt: ISODate;
}

export type PickupOperationType = "received" | "collected" | "return_accepted" | "return_rejected" | "refunded" | "cancelled";

export interface PickupOperation {
  id: ID;
  pickupPointId: ID;
  type: PickupOperationType;
  orderId: ID;
  orderNumber: string;
  fulfillmentId?: ID;
  returnId?: ID;
  operatorId: ID;
  operatorName?: string;
  customerName?: string;
  params: Record<string, unknown>;
  createdAt: ISODate;
}

/** A business document uploaded with a store or pickup point application (visible to the owner and admins only). */
export interface AppDocument {
  id: ID;
  fileName: string;
  mime: string;
  size: number;
  url: string;
  createdAt?: ISODate;
}

export interface StoreProfile {
  id: ID;
  status: "onboarding" | "pending_review" | "active" | "suspended";
  onboardingStep: number;
  name: string;
  slug: string;
  description: string;
  categoryIds: ID[];
  color: string;
  contactEmail: string;
  contactPhone: string;
  city: string;
  businessType: "individual" | "company";
  legalName: string;
  taxId: string;
  legalAddress: string;
  warehouseAddress: string;
  handlingDays: number;
  payoutHolder: string;
  payoutBank: string;
  payoutAccountLast4: string;
  termsAcceptedAt?: ISODate;
  createdAt: ISODate;
  activatedAt?: ISODate;
  submittedAt?: ISODate;
  reviewNote?: string | null;
  documents: AppDocument[];
  inviteCode?: string;
  role: "owner" | "staff";
  commissionRate: number;
}

export interface PointProfile {
  id: ID;
  status: "onboarding" | "pending_review" | "active" | "paused" | "suspended";
  onboardingStep: number;
  name: string;
  city: string;
  address: string;
  directions: string;
  phone: string;
  hours: DayHours[];
  storageDays: number;
  deliveryDays: number;
  capacity: number;
  acceptsReturns: boolean;
  legalName?: string;
  taxId?: string;
  payoutHolder?: string;
  payoutBank?: string;
  payoutAccountLast4?: string;
  inviteCode?: string;
  role: "owner" | "operator";
  createdAt: ISODate;
  activatedAt?: ISODate;
  submittedAt?: ISODate;
  reviewNote?: string | null;
  documents: AppDocument[];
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

// ---------------- Messages ----------------
export type ConversationKind = "store" | "support" | "dispute";
export type ConversationSide = "customer" | "seller" | "admin";

export interface ConversationSummary {
  id: ID;
  kind: ConversationKind;
  status: "open" | "closed" | "resolved";
  subject: string;
  number?: string;
  side: ConversationSide;
  store: { id: ID; name: string; color: string } | null;
  customer: { id: ID; name: string; avatarColor?: string };
  order?: { id: ID; number: string };
  product?: { id: ID; title: string; image: string };
  disputeReason?: string;
  resolution?: "refund" | "reject";
  refundAmount?: number;
  resolutionNote?: string;
  lastMessage?: { body: string; senderRole: string; senderName: string; createdAt: ISODate };
  unread: number;
  createdAt: ISODate;
  lastMessageAt: ISODate;
}

export interface ChatMessage {
  id: ID;
  senderId: ID;
  senderRole: "customer" | "seller" | "admin" | "system";
  senderName: string;
  body: string;
  createdAt: ISODate;
  mine: boolean;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ChatMessage[];
  /** Admin view of a dispute: the most that can still be refunded */
  refundable?: number;
}

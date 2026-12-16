import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

/**
 * SQLite through better-sqlite3. Writes run inside `tx()` so every request is atomic.
 * Column names are camelCase so rows map directly to API objects.
 */

const MIGRATIONS: { id: number; sql: string }[] = [
  {
    id: 1,
    sql: `
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  passwordHash TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  avatarColor TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'ru',
  defaultPickupPointId TEXT,
  savedPickupPointIds TEXT NOT NULL DEFAULT '[]',
  failedLogins INTEGER NOT NULL DEFAULT 0,
  lockedUntil TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,            -- sha256 of the cookie token
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  userAgent TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL,
  lastSeenAt TEXT NOT NULL,
  expiresAt TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(userId);

CREATE TABLE password_resets (
  id TEXT PRIMARY KEY,            -- sha256 of the emailed token
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  createdAt TEXT NOT NULL,
  expiresAt TEXT NOT NULL,
  usedAt TEXT
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE counters (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

CREATE TABLE sellers (
  id TEXT PRIMARY KEY,
  ownerId TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('onboarding','active','suspended')),
  onboardingStep INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  categoryIds TEXT NOT NULL DEFAULT '[]',
  color TEXT NOT NULL,
  contactEmail TEXT NOT NULL DEFAULT '',
  contactPhone TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  businessType TEXT NOT NULL DEFAULT 'individual',
  legalName TEXT NOT NULL DEFAULT '',
  taxId TEXT NOT NULL DEFAULT '',
  legalAddress TEXT NOT NULL DEFAULT '',
  warehouseAddress TEXT NOT NULL DEFAULT '',
  handlingDays INTEGER NOT NULL DEFAULT 1,
  payoutHolder TEXT NOT NULL DEFAULT '',
  payoutBank TEXT NOT NULL DEFAULT '',
  payoutAccountLast4 TEXT NOT NULL DEFAULT '',
  termsAcceptedAt TEXT,
  createdAt TEXT NOT NULL,
  activatedAt TEXT
);

CREATE TABLE seller_members (
  sellerId TEXT NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner','staff')),
  createdAt TEXT NOT NULL,
  PRIMARY KEY (sellerId, userId)
);

CREATE TABLE pickup_points (
  id TEXT PRIMARY KEY,
  ownerId TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('onboarding','active','paused')),
  onboardingStep INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  directions TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  hours TEXT NOT NULL DEFAULT '[]',     -- 7 entries, Sunday first: {open, from, to}
  storageDays INTEGER NOT NULL DEFAULT 7,
  deliveryDays INTEGER NOT NULL DEFAULT 2,
  capacity INTEGER NOT NULL DEFAULT 100,
  acceptsReturns INTEGER NOT NULL DEFAULT 1,
  legalName TEXT NOT NULL DEFAULT '',
  taxId TEXT NOT NULL DEFAULT '',
  payoutHolder TEXT NOT NULL DEFAULT '',
  payoutBank TEXT NOT NULL DEFAULT '',
  payoutAccountLast4 TEXT NOT NULL DEFAULT '',
  inviteCode TEXT NOT NULL UNIQUE,
  termsAcceptedAt TEXT,
  createdAt TEXT NOT NULL,
  activatedAt TEXT
);

CREATE TABLE pickup_members (
  pickupPointId TEXT NOT NULL REFERENCES pickup_points(id) ON DELETE CASCADE,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner','operator')),
  createdAt TEXT NOT NULL,
  PRIMARY KEY (pickupPointId, userId)
);

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  sellerId TEXT NOT NULL REFERENCES sellers(id),
  categoryId TEXT NOT NULL REFERENCES categories(id),
  title TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  specs TEXT NOT NULL DEFAULT '[]',
  images TEXT NOT NULL DEFAULT '[]',
  price REAL NOT NULL CHECK (price > 0),
  originalPrice REAL NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('published','draft','archived')),
  tags TEXT NOT NULL DEFAULT '[]',
  variantAxes TEXT NOT NULL DEFAULT '[]',
  sold INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE INDEX products_seller ON products(sellerId);
CREATE INDEX products_category ON products(categoryId, status);

CREATE TABLE variants (
  id TEXT PRIMARY KEY,
  productId TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  options TEXT NOT NULL DEFAULT '{}',
  priceDelta REAL NOT NULL DEFAULT 0,
  colorHex TEXT,
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  reserved INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  lowStockThreshold INTEGER NOT NULL DEFAULT 5,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX variants_product ON variants(productId);

CREATE TABLE cart_items (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  productId TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variantId TEXT NOT NULL REFERENCES variants(id) ON DELETE CASCADE,
  qty INTEGER NOT NULL CHECK (qty > 0),
  selected INTEGER NOT NULL DEFAULT 1,
  addedAt TEXT NOT NULL
);
CREATE INDEX cart_user ON cart_items(userId);

CREATE TABLE favorites (
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  productId TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  addedAt TEXT NOT NULL,
  PRIMARY KEY (userId, productId)
);

CREATE TABLE payment_methods (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  brand TEXT NOT NULL,
  last4 TEXT NOT NULL,
  expiry TEXT NOT NULL DEFAULT '',
  holder TEXT NOT NULL DEFAULT '',
  isDefault INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL
);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  customerId TEXT NOT NULL REFERENCES users(id),
  pickupPointId TEXT NOT NULL REFERENCES pickup_points(id),
  pickupCode TEXT NOT NULL,
  status TEXT NOT NULL,
  subtotal REAL NOT NULL,
  discount REAL NOT NULL,
  total REAL NOT NULL,
  itemsCount INTEGER NOT NULL,
  estimatedDelivery TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  readyAt TEXT,
  collectedAt TEXT,
  cancelledAt TEXT,
  cancelReason TEXT
);
CREATE INDEX orders_customer ON orders(customerId);
CREATE INDEX orders_point ON orders(pickupPointId, status);
CREATE INDEX orders_code ON orders(pickupCode);

CREATE TABLE fulfillments (
  id TEXT PRIMARY KEY,
  orderId TEXT NOT NULL REFERENCES orders(id),
  sellerId TEXT NOT NULL REFERENCES sellers(id),
  status TEXT NOT NULL,
  trackingNumber TEXT NOT NULL,
  subtotal REAL NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  shippedAt TEXT,
  receivedAt TEXT,
  collectedAt TEXT
);
CREATE INDEX fulfillments_order ON fulfillments(orderId);
CREATE INDEX fulfillments_seller ON fulfillments(sellerId, status);

CREATE TABLE order_items (
  id TEXT PRIMARY KEY,
  orderId TEXT NOT NULL REFERENCES orders(id),
  fulfillmentId TEXT NOT NULL REFERENCES fulfillments(id),
  sellerId TEXT NOT NULL,
  productId TEXT NOT NULL,
  variantId TEXT NOT NULL,
  title TEXT NOT NULL,
  variantLabel TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  qty INTEGER NOT NULL,
  unitPrice REAL NOT NULL,
  unitOriginalPrice REAL NOT NULL,
  reviewed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX order_items_order ON order_items(orderId);
CREATE INDEX order_items_f ON order_items(fulfillmentId);

CREATE TABLE order_events (
  id TEXT PRIMARY KEY,
  orderId TEXT NOT NULL REFERENCES orders(id),
  fulfillmentId TEXT,
  status TEXT NOT NULL,
  kind TEXT NOT NULL,              -- translated on the client: events.<kind>
  params TEXT NOT NULL DEFAULT '{}',
  actorId TEXT NOT NULL,
  actorRole TEXT NOT NULL,
  actorName TEXT NOT NULL,
  createdAt TEXT NOT NULL
);
CREATE INDEX order_events_order ON order_events(orderId);

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  orderId TEXT NOT NULL REFERENCES orders(id),
  userId TEXT NOT NULL,
  methodLabel TEXT NOT NULL,
  amount REAL NOT NULL,
  status TEXT NOT NULL,
  refundedAmount REAL NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL
);
CREATE INDEX payments_order ON payments(orderId);

CREATE TABLE returns (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  orderId TEXT NOT NULL REFERENCES orders(id),
  orderItemId TEXT NOT NULL REFERENCES order_items(id),
  customerId TEXT NOT NULL,
  sellerId TEXT NOT NULL,
  pickupPointId TEXT NOT NULL,
  qty INTEGER NOT NULL,
  amount REAL NOT NULL,
  reason TEXT NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  decisionNote TEXT,
  processedBy TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE INDEX returns_point ON returns(pickupPointId);
CREATE INDEX returns_seller ON returns(sellerId);

CREATE TABLE reviews (
  id TEXT PRIMARY KEY,
  productId TEXT NOT NULL REFERENCES products(id),
  userId TEXT NOT NULL,
  authorName TEXT NOT NULL,
  orderItemId TEXT,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  text TEXT NOT NULL,
  variantLabel TEXT,
  createdAt TEXT NOT NULL
);
CREATE INDEX reviews_product ON reviews(productId);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,              -- translated on the client: notifications.<type>
  params TEXT NOT NULL DEFAULT '{}',
  link TEXT,
  read INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL
);
CREATE INDEX notifications_user ON notifications(userId, createdAt);

CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  sellerId TEXT NOT NULL,
  type TEXT NOT NULL,
  amount REAL NOT NULL,
  orderId TEXT,
  orderNumber TEXT,
  fulfillmentId TEXT,
  returnId TEXT,
  returnNumber TEXT,
  rate REAL,
  status TEXT NOT NULL,
  createdAt TEXT NOT NULL
);
CREATE INDEX transactions_seller ON transactions(sellerId, createdAt);

CREATE TABLE pickup_operations (
  id TEXT PRIMARY KEY,
  pickupPointId TEXT NOT NULL,
  type TEXT NOT NULL,
  orderId TEXT NOT NULL,
  orderNumber TEXT NOT NULL,
  fulfillmentId TEXT,
  returnId TEXT,
  operatorId TEXT NOT NULL,
  params TEXT NOT NULL DEFAULT '{}',
  createdAt TEXT NOT NULL
);
CREATE INDEX pickup_ops_point ON pickup_operations(pickupPointId, createdAt);
`,
  },
  {
    id: 2,
    sql: `ALTER TABLE users ADD COLUMN currency TEXT NOT NULL DEFAULT 'ILS';`,
  },
  {
    id: 3,
    // Marketplace admin (review of stores and pickup points, moderation, disputes), messaging, store staff and full-text search.
    // SQLite cannot change a CHECK constraint in place, so sellers and pickup_points are rebuilt (foreign keys are off while migrating).
    sql: `
ALTER TABLE users ADD COLUMN isAdmin INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN blockedAt TEXT;
ALTER TABLE users ADD COLUMN blockReason TEXT;

CREATE TABLE sellers_new (
  id TEXT PRIMARY KEY,
  ownerId TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('onboarding','pending_review','active','suspended')),
  onboardingStep INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  categoryIds TEXT NOT NULL DEFAULT '[]',
  color TEXT NOT NULL,
  contactEmail TEXT NOT NULL DEFAULT '',
  contactPhone TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  businessType TEXT NOT NULL DEFAULT 'individual',
  legalName TEXT NOT NULL DEFAULT '',
  taxId TEXT NOT NULL DEFAULT '',
  legalAddress TEXT NOT NULL DEFAULT '',
  warehouseAddress TEXT NOT NULL DEFAULT '',
  handlingDays INTEGER NOT NULL DEFAULT 1,
  payoutHolder TEXT NOT NULL DEFAULT '',
  payoutBank TEXT NOT NULL DEFAULT '',
  payoutAccountLast4 TEXT NOT NULL DEFAULT '',
  termsAcceptedAt TEXT,
  createdAt TEXT NOT NULL,
  activatedAt TEXT,
  documentIds TEXT NOT NULL DEFAULT '[]',
  submittedAt TEXT,
  reviewedAt TEXT,
  reviewNote TEXT,
  inviteCode TEXT UNIQUE,
  commissionRate REAL
);
INSERT INTO sellers_new (id, ownerId, status, onboardingStep, name, slug, description, categoryIds, color, contactEmail, contactPhone, city, businessType, legalName, taxId, legalAddress, warehouseAddress, handlingDays, payoutHolder, payoutBank, payoutAccountLast4, termsAcceptedAt, createdAt, activatedAt) SELECT id, ownerId, status, onboardingStep, name, slug, description, categoryIds, color, contactEmail, contactPhone, city, businessType, legalName, taxId, legalAddress, warehouseAddress, handlingDays, payoutHolder, payoutBank, payoutAccountLast4, termsAcceptedAt, createdAt, activatedAt FROM sellers;
DROP TABLE sellers;
ALTER TABLE sellers_new RENAME TO sellers;

CREATE TABLE pickup_points_new (
  id TEXT PRIMARY KEY,
  ownerId TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('onboarding','pending_review','active','paused','suspended')),
  onboardingStep INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  directions TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  hours TEXT NOT NULL DEFAULT '[]',
  storageDays INTEGER NOT NULL DEFAULT 7,
  deliveryDays INTEGER NOT NULL DEFAULT 2,
  capacity INTEGER NOT NULL DEFAULT 100,
  acceptsReturns INTEGER NOT NULL DEFAULT 1,
  legalName TEXT NOT NULL DEFAULT '',
  taxId TEXT NOT NULL DEFAULT '',
  payoutHolder TEXT NOT NULL DEFAULT '',
  payoutBank TEXT NOT NULL DEFAULT '',
  payoutAccountLast4 TEXT NOT NULL DEFAULT '',
  inviteCode TEXT NOT NULL UNIQUE,
  termsAcceptedAt TEXT,
  createdAt TEXT NOT NULL,
  activatedAt TEXT,
  documentIds TEXT NOT NULL DEFAULT '[]',
  submittedAt TEXT,
  reviewedAt TEXT,
  reviewNote TEXT
);
INSERT INTO pickup_points_new (id, ownerId, status, onboardingStep, name, city, address, directions, phone, hours, storageDays, deliveryDays, capacity, acceptsReturns, legalName, taxId, payoutHolder, payoutBank, payoutAccountLast4, inviteCode, termsAcceptedAt, createdAt, activatedAt) SELECT id, ownerId, status, onboardingStep, name, city, address, directions, phone, hours, storageDays, deliveryDays, capacity, acceptsReturns, legalName, taxId, payoutHolder, payoutBank, payoutAccountLast4, inviteCode, termsAcceptedAt, createdAt, activatedAt FROM pickup_points;
DROP TABLE pickup_points;
ALTER TABLE pickup_points_new RENAME TO pickup_points;

ALTER TABLE products ADD COLUMN blockedAt TEXT;
ALTER TABLE products ADD COLUMN blockReason TEXT;

-- Private files (business documents). Never served statically: only to the uploader and admins.
CREATE TABLE documents (
  id TEXT PRIMARY KEY,
  ownerId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fileName TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  storedName TEXT NOT NULL,
  createdAt TEXT NOT NULL
);

-- Shopper reports of products and reviews, reviewed by admins
CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  targetType TEXT NOT NULL CHECK (targetType IN ('product','review')),
  targetId TEXT NOT NULL,
  reporterId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('open','resolved','dismissed')),
  createdAt TEXT NOT NULL,
  resolvedAt TEXT,
  resolvedBy TEXT
);
CREATE INDEX reports_status ON reports(status, createdAt);
CREATE INDEX reports_target ON reports(targetType, targetId);

-- Conversations: shopper <-> store, support (user <-> marketplace) and order disputes (shopper, store and marketplace)
CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('store','support','dispute')),
  customerId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sellerId TEXT REFERENCES sellers(id),
  orderId TEXT REFERENCES orders(id),
  productId TEXT,
  subject TEXT NOT NULL DEFAULT '',
  number TEXT UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('open','closed','resolved')),
  disputeReason TEXT,
  resolution TEXT,
  refundAmount REAL,
  resolutionNote TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  lastMessageAt TEXT NOT NULL
);
CREATE INDEX conversations_customer ON conversations(customerId, lastMessageAt);
CREATE INDEX conversations_seller ON conversations(sellerId, lastMessageAt);
CREATE INDEX conversations_kind ON conversations(kind, status);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversationId TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  senderId TEXT NOT NULL,
  senderRole TEXT NOT NULL CHECK (senderRole IN ('customer','seller','admin','system')),
  senderName TEXT NOT NULL,
  body TEXT NOT NULL,
  createdAt TEXT NOT NULL
);
CREATE INDEX messages_conversation ON messages(conversationId, createdAt);

CREATE TABLE conversation_reads (
  conversationId TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  userId TEXT NOT NULL,
  readAt TEXT NOT NULL,
  PRIMARY KEY (conversationId, userId)
);

-- Full-text index over products (trigram: substring and typo-tolerant matching in any script)
CREATE VIRTUAL TABLE products_fts USING fts5(productId UNINDEXED, title, brand, body, tokenize = 'trigram remove_diacritics 1');
`,
  },
];

/** Reference data the marketplace cannot run without (not demo content). */
const CATEGORIES = [
  ["electronics", "Smartphone", "#2B59C3"],
  ["clothing", "Shirt", "#E8452C"],
  ["shoes", "Footprints", "#1B998B"],
  ["home", "Sofa", "#B5651D"],
  ["beauty", "Sparkles", "#C2185B"],
  ["sports", "Dumbbell", "#F4A300"],
  ["accessories", "Watch", "#3D405B"],
  ["toys", "Puzzle", "#7B5EA7"],
  ["grocery", "Apple", "#16A34A"],
  ["books", "BookOpen", "#7C2D12"],
] as const;

function open() {
  if (config.dbFile !== ":memory:") fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
  const db = new Database(config.dbFile);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.exec("CREATE TABLE IF NOT EXISTS _migrations (id INTEGER PRIMARY KEY, appliedAt TEXT NOT NULL)");
  const applied = new Set(db.prepare("SELECT id FROM _migrations").all().map((r) => (r as { id: number }).id));
  const pending = MIGRATIONS.filter((m) => !applied.has(m.id));
  if (pending.length) {
    // Table rebuilds need foreign keys off (the pragma is a no-op inside a transaction); integrity is checked afterwards.
    db.pragma("foreign_keys = OFF");
    for (const m of pending) {
      db.transaction(() => {
        db.exec(m.sql);
        db.prepare("INSERT INTO _migrations (id, appliedAt) VALUES (?, ?)").run(m.id, new Date().toISOString());
      })();
    }
    db.pragma("foreign_keys = ON");
    const broken = db.pragma("foreign_key_check") as unknown[];
    if (broken.length) throw new Error(`Database migration left ${broken.length} broken references`);
  }
  const insCat = db.prepare("INSERT OR IGNORE INTO categories (id, slug, icon, color, sort) VALUES (?, ?, ?, ?, ?)");
  CATEGORIES.forEach(([slug, icon, color], i) => insCat.run(`c_${slug}`, slug, icon, color, i));
  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('commissionRate', ?)").run(String(config.defaultCommission));
  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('lowStockThreshold', '5')").run();
  db.prepare("INSERT OR IGNORE INTO counters (name, value) VALUES ('order', 100000), ('return', 5000), ('dispute', 2000)").run();
  return db;
}

export const db = open();

type Params = unknown[];
export const one = <T = Record<string, unknown>>(sql: string, ...p: Params) => db.prepare(sql).get(...p) as T | undefined;
export const all = <T = Record<string, unknown>>(sql: string, ...p: Params) => db.prepare(sql).all(...p) as T[];
export const run = (sql: string, ...p: Params) => db.prepare(sql).run(...p);
export const tx = <T>(fn: () => T): T => db.transaction(fn)();

/** Insert an object; keys are column names. Arrays/objects are stored as JSON, booleans as 0/1. */
export function insert(table: string, row: Record<string, unknown>) {
  const keys = Object.keys(row).filter((k) => row[k] !== undefined);
  const vals = keys.map((k) => enc(row[k]));
  run(`INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`, ...vals);
}

export function update(table: string, id: string, patch: Record<string, unknown>, idCol = "id") {
  const keys = Object.keys(patch).filter((k) => patch[k] !== undefined);
  if (!keys.length) return;
  run(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE ${idCol} = ?`, ...keys.map((k) => enc(patch[k])), id);
}

function enc(v: unknown) {
  if (v === null) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "object") return JSON.stringify(v);
  return v;
}

export function nextCounter(name: "order" | "return" | "dispute") {
  run("UPDATE counters SET value = value + 1 WHERE name = ?", name);
  return one<{ value: number }>("SELECT value FROM counters WHERE name = ?", name)!.value;
}

export function getSetting(key: string): string | undefined {
  return one<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)?.value;
}

// ---------- Row decoders ----------
const json = <T>(s: unknown, fallback: T): T => {
  if (typeof s !== "string") return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
};

export const dec = {
  product: (r: any) => r && { ...r, specs: json(r.specs, []), images: json(r.images, []), tags: json(r.tags, []), variantAxes: json(r.variantAxes, []) },
  variant: (r: any) => r && { ...r, options: json(r.options, {}), colorHex: r.colorHex ?? undefined },
  seller: (r: any) => r && { ...r, categoryIds: json(r.categoryIds, []), documentIds: json(r.documentIds, []) },
  point: (r: any) => r && { ...r, hours: json(r.hours, []), acceptsReturns: !!r.acceptsReturns, documentIds: json(r.documentIds, []) },
  user: (r: any) => r && { ...r, savedPickupPointIds: json(r.savedPickupPointIds, []), isAdmin: !!r.isAdmin },
  withParams: (r: any) => r && { ...r, params: json(r.params, {}) },
  bool: <T extends Record<string, any>>(r: T, ...keys: string[]) => {
    if (!r) return r;
    const o: any = { ...r };
    keys.forEach((k) => (o[k] = !!o[k]));
    return o as T;
  },
};

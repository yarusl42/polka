import type { Database } from "./schema";
import { createSeedDatabase } from "./seed";

/**
 * Versioned persistence for the simulated database.
 * The only module in the app that touches localStorage.
 * Falls back to in-memory storage when localStorage is unavailable
 * (e.g. strict sandboxed iframes), so the app keeps working.
 */
export const DB_VERSION = 4;
const KEY = "polka.db";
const LEGACY_KEYS = ["polka.db.v1", "polka.db.v2"];

let memoryFallback: string | null = null;
let storageAvailable = (() => {
  try {
    const k = "__polka_probe__";
    window.localStorage.setItem(k, "1");
    window.localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
})();

function readRaw(): string | null {
  if (!storageAvailable) return memoryFallback;
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    storageAvailable = false;
    return memoryFallback;
  }
}

function writeRaw(value: string) {
  memoryFallback = value;
  if (!storageAvailable) return;
  try {
    window.localStorage.setItem(KEY, value);
  } catch {
    // Quota or access error: keep working in memory.
    storageAvailable = false;
  }
}

export function isPersistent() {
  return storageAvailable;
}

let db: Database | null = null;
type Listener = () => void;
const listeners = new Set<Listener>();
let revision = 0;

function migrate(data: Database): Database | null {
  if (!data || typeof data !== "object") return null;
  if (data.version === DB_VERSION) return data;
  // Older or unknown schema: start fresh with seed data.
  return null;
}

export function getDb(): Database {
  if (db) return db;
  const raw = readRaw();
  if (raw) {
    try {
      const parsed = migrate(JSON.parse(raw));
      if (parsed) {
        db = parsed;
        return db;
      }
    } catch {
      /* corrupted, reseed */
    }
  }
  db = createSeedDatabase(DB_VERSION);
  persist();
  try {
    LEGACY_KEYS.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
  return db;
}

function persist() {
  if (!db) return;
  writeRaw(JSON.stringify(db));
}

/** Apply a mutation, persist and notify subscribers. */
export function commit<T>(mutator: (d: Database) => T): T {
  const d = getDb();
  const result = mutator(d);
  persist();
  revision++;
  listeners.forEach((l) => l());
  return result;
}

export function resetDb() {
  const session = getDb().session;
  db = createSeedDatabase(DB_VERSION);
  db.session = { ...session };
  persist();
  revision++;
  listeners.forEach((l) => l());
}

export function subscribe(l: Listener) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function getRevision() {
  return revision;
}

// Keep several open tabs in sync.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY || !e.newValue) return;
    try {
      const parsed = migrate(JSON.parse(e.newValue));
      if (parsed) {
        db = parsed;
        revision++;
        listeners.forEach((l) => l());
      }
    } catch {
      /* ignore */
    }
  });
}

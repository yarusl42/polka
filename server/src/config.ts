import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const config = {
  port: Number(process.env.PORT ?? 3001),
  isProd: process.env.NODE_ENV === "production",
  /** SQLite database file. Use ":memory:" for throwaway test runs. */
  dbFile: process.env.DATABASE_FILE ?? path.join(root, "data", "polka.db"),
  uploadDir: process.env.UPLOAD_DIR ?? path.join(root, "uploads"),
  /** Business documents from store and pickup point applications. Never served statically. */
  privateDir: process.env.PRIVATE_DIR ?? `${process.env.UPLOAD_DIR ?? path.join(root, "uploads")}-private`,
  /** Accounts with these emails become marketplace admins when they sign up or sign in. */
  adminEmails: (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean),
  /** Built frontend served by the API in production (npm run build at the repo root). */
  clientDir: process.env.CLIENT_DIR ?? path.join(root, "..", "dist"),
  /** Public URL of the app, used in emails (password reset links). */
  appUrl: process.env.APP_URL ?? "http://localhost:5173",
  sessionDays: Number(process.env.SESSION_DAYS ?? 30),
  /** Secure cookies need HTTPS. On by default when the public URL is https. */
  cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "true" : (process.env.APP_URL ?? "").startsWith("https://"),
  /** Default marketplace commission for new installations; stored in the settings table afterwards. */
  defaultCommission: Number(process.env.DEFAULT_COMMISSION ?? 0.1),
  smtp: process.env.SMTP_HOST
    ? { host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT ?? 587), user: process.env.SMTP_USER ?? "", pass: process.env.SMTP_PASS ?? "", from: process.env.SMTP_FROM ?? "Polka <no-reply@polka.local>" }
    : null,
};

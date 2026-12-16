import bcrypt from "bcryptjs";
import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { config } from "./config.js";
import { all, dec, insert, one, run, tx, update } from "./db.js";
import { ApiError, forbidden } from "./errors.js";
import { CURRENCIES } from "./rates.js";
import { sendMail } from "./mailer.js";
import { addDays, now, randomToken, sha256, uid } from "./util.js";

export const COOKIE = "polka_session";
const LOCALES = ["ru", "en", "he"] as const;
export type Locale = (typeof LOCALES)[number];

export interface UserRow {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  phone: string;
  avatarColor: string;
  locale: Locale;
  currency: string;
  defaultPickupPointId: string | null;
  savedPickupPointIds: string[];
  failedLogins: number;
  lockedUntil: string | null;
  isAdmin: boolean;
  blockedAt: string | null;
  blockReason: string | null;
  createdAt: string;
  updatedAt: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserRow;
      sessionId?: string;
    }
  }
}

const COLORS = ["#E8452C", "#2B59C3", "#1B998B", "#7B5EA7", "#F4A300", "#C2185B"];

export const passwordSchema = z.string().min(8, "password_too_short").max(200).refine((p) => /[A-Za-zА-Яа-яא-ת]/.test(p) && /\d/.test(p), "password_too_weak");
const emailSchema = z.string().trim().toLowerCase().email("invalid_email").max(200);

/** Public shape of the signed-in user, including the store / pickup point workspaces they belong to. */
export function publicUser(u: UserRow) {
  const store = one<any>(
    `SELECT s.id, s.name, s.status, s.onboardingStep, m.role FROM seller_members m JOIN sellers s ON s.id = m.sellerId WHERE m.userId = ? ORDER BY m.createdAt LIMIT 1`,
    u.id,
  );
  const point = one<any>(
    `SELECT p.id, p.name, p.status, p.onboardingStep, m.role FROM pickup_members m JOIN pickup_points p ON p.id = m.pickupPointId WHERE m.userId = ? ORDER BY m.createdAt LIMIT 1`,
    u.id,
  );
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    phone: u.phone,
    avatarColor: u.avatarColor,
    locale: u.locale,
    currency: u.currency,
    defaultPickupPointId: u.defaultPickupPointId ?? undefined,
    savedPickupPointIds: u.savedPickupPointIds,
    createdAt: u.createdAt,
    isAdmin: u.isAdmin,
    store: store ?? null,
    pickupPoint: point ?? null,
  };
}

export function loadUser(id: string): UserRow | undefined {
  return dec.user(one("SELECT * FROM users WHERE id = ?", id));
}

function createSession(res: Response, req: Request, userId: string) {
  const token = randomToken();
  const ts = now();
  insert("sessions", {
    id: sha256(token), userId, userAgent: String(req.headers["user-agent"] ?? "").slice(0, 200), ip: req.ip ?? "",
    createdAt: ts, lastSeenAt: ts, expiresAt: addDays(new Date(), config.sessionDays).toISOString(),
  });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: config.cookieSecure, maxAge: config.sessionDays * 86400000, path: "/" });
}

/** Reads the session cookie and attaches req.user. Never fails; use requireAuth to enforce. */
export function sessionMiddleware(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (typeof token === "string" && token.length > 20) {
    const sid = sha256(token);
    const s = one<{ userId: string; expiresAt: string; lastSeenAt: string }>("SELECT userId, expiresAt, lastSeenAt FROM sessions WHERE id = ?", sid);
    const user = s && s.expiresAt > now() ? loadUser(s.userId) : undefined;
    if (s && user?.blockedAt) run("DELETE FROM sessions WHERE userId = ?", s.userId);
    else if (s && user) {
      req.user = user;
      req.sessionId = sid;
      // Touch at most once a minute
      if (Date.now() - new Date(s.lastSeenAt).getTime() > 60000) run("UPDATE sessions SET lastSeenAt = ? WHERE id = ?", now(), sid);
    } else if (s) run("DELETE FROM sessions WHERE id = ?", sid);
  }
  next();
}

export function requireAuth(req: Request): UserRow {
  if (!req.user) throw new ApiError("unauthorized", 401);
  return req.user;
}

/** The active store the signed-in user works for (as its owner or a staff member). */
export function requireSeller(req: Request, opts: { allowOnboarding?: boolean; ownerOnly?: boolean } = {}) {
  const u = requireAuth(req);
  const s = dec.seller(one(`SELECT s.*, m.role AS memberRole FROM seller_members m JOIN sellers s ON s.id = m.sellerId WHERE m.userId = ? LIMIT 1`, u.id));
  if (!s) throw forbidden("no_store");
  if (!opts.allowOnboarding && s.status !== "active") throw forbidden("store_not_active");
  if (opts.ownerOnly && s.memberRole !== "owner") throw forbidden("owner_only");
  return { u, s };
}

/** Marketplace staff only. */
export function requireAdmin(req: Request) {
  const u = requireAuth(req);
  if (!u.isAdmin) throw forbidden("admin_only");
  return u;
}

/** Accounts listed in ADMIN_EMAILS are admins; called at start-up and on sign-up / sign-in. */
export function promoteConfiguredAdmins(email?: string) {
  const emails = email ? config.adminEmails.filter((e) => e === email.toLowerCase()) : config.adminEmails;
  for (const e of emails) run("UPDATE users SET isAdmin = 1 WHERE email = ?", e);
}
promoteConfiguredAdmins();

/** The pickup point the signed-in user operates. */
export function requirePickup(req: Request, opts: { allowOnboarding?: boolean; ownerOnly?: boolean } = {}) {
  const u = requireAuth(req);
  const row = one<any>(`SELECT p.*, m.role AS memberRole FROM pickup_members m JOIN pickup_points p ON p.id = m.pickupPointId WHERE m.userId = ? LIMIT 1`, u.id);
  if (!row) throw forbidden("no_pickup_point");
  const pp = dec.point(row);
  if (!opts.allowOnboarding && !["active", "paused"].includes(pp.status)) throw forbidden("pickup_not_active");
  if (opts.ownerOnly && pp.memberRole !== "owner") throw forbidden("owner_only");
  return { u, pp };
}

// ---------------- Handlers ----------------
const registerSchema = z.object({
  name: z.string().trim().min(2, "name_required").max(100),
  email: emailSchema,
  password: passwordSchema,
  locale: z.enum(LOCALES).optional(),
  currency: z.enum(CURRENCIES).optional(),
  acceptTerms: z.literal(true, { message: "terms_required" }),
});

export function register(req: Request, res: Response) {
  const input = registerSchema.parse(req.body);
  if (one("SELECT 1 FROM users WHERE email = ?", input.email)) throw new ApiError("email_taken", 409);
  const ts = now();
  const id = uid("u");
  insert("users", {
    id, email: input.email, passwordHash: bcrypt.hashSync(input.password, BCRYPT_ROUNDS), name: input.name, phone: "",
    avatarColor: COLORS[Math.floor(Math.random() * COLORS.length)], locale: input.locale ?? "ru", currency: input.currency ?? "ILS", savedPickupPointIds: [], createdAt: ts, updatedAt: ts,
  });
  promoteConfiguredAdmins(input.email);
  createSession(res, req, id);
  insert("notifications", { id: uid("n"), userId: id, type: "welcome", params: { name: input.name }, link: "/", read: 0, createdAt: ts });
  res.status(201).json(publicUser(loadUser(id)!));
}

const loginSchema = z.object({ email: emailSchema, password: z.string().min(1, "password_required") });
/** bcrypt cost; lowered only by the test suite to keep it fast. */
const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS ?? 11);
const MAX_FAILED = 8;
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS);

export function login(req: Request, res: Response) {
  const input = loginSchema.parse(req.body);
  const u = dec.user(one("SELECT * FROM users WHERE email = ?", input.email)) as UserRow | undefined;
  if (u?.lockedUntil && u.lockedUntil > now()) throw new ApiError("account_locked", 429, { minutes: Math.ceil((new Date(u.lockedUntil).getTime() - Date.now()) / 60000) });
  // Compare against a dummy hash when the user does not exist to keep timing similar
  const ok = bcrypt.compareSync(input.password, u?.passwordHash ?? DUMMY_HASH);
  if (!u || !ok) {
    if (u) {
      const failed = u.failedLogins + 1;
      update("users", u.id, { failedLogins: failed, lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + 15 * 60000).toISOString() : null });
    }
    throw new ApiError("invalid_credentials", 401);
  }
  if (u.blockedAt) throw new ApiError("account_blocked", 403);
  update("users", u.id, { failedLogins: 0, lockedUntil: null });
  promoteConfiguredAdmins(u.email);
  createSession(res, req, u.id);
  res.json(publicUser(loadUser(u.id)!));
}

export function logout(req: Request, res: Response) {
  if (req.sessionId) run("DELETE FROM sessions WHERE id = ?", req.sessionId);
  res.clearCookie(COOKIE, { path: "/" });
  res.json({ ok: true });
}

export function me(req: Request, res: Response) {
  res.json(req.user ? publicUser(req.user) : null);
}

export async function forgotPassword(req: Request, res: Response) {
  const { email } = z.object({ email: emailSchema }).parse(req.body);
  const u = dec.user(one("SELECT * FROM users WHERE email = ?", email)) as UserRow | undefined;
  // Always answer the same way so the endpoint cannot be used to discover accounts
  if (u) {
    const token = randomToken();
    insert("password_resets", { id: sha256(token), userId: u.id, createdAt: now(), expiresAt: new Date(Date.now() + 60 * 60000).toISOString() });
    const link = `${config.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
    const text: Record<Locale, string> = {
      ru: `Здравствуйте, ${u.name}!\n\nЧтобы задать новый пароль для Polka, перейдите по ссылке (действует 1 час):\n${link}\n\nЕсли вы не запрашивали сброс, просто проигнорируйте это письмо.`,
      en: `Hi ${u.name},\n\nTo set a new Polka password, open this link (valid for 1 hour):\n${link}\n\nIf you did not ask for a reset, ignore this email.`,
      he: `שלום ${u.name},\n\nכדי להגדיר סיסמה חדשה ל-Polka, פתחו את הקישור (בתוקף לשעה):\n${link}\n\nאם לא ביקשתם איפוס, אפשר להתעלם מההודעה.`,
    };
    const subject: Record<Locale, string> = { ru: "Сброс пароля Polka", en: "Reset your Polka password", he: "איפוס סיסמה ל-Polka" };
    await sendMail(u.email, subject[u.locale] ?? subject.en, text[u.locale] ?? text.en);
  }
  res.json({ ok: true });
}

export function resetPassword(req: Request, res: Response) {
  const { token, password } = z.object({ token: z.string().min(10), password: passwordSchema }).parse(req.body);
  const r = one<{ id: string; userId: string; expiresAt: string; usedAt: string | null }>("SELECT * FROM password_resets WHERE id = ?", sha256(token));
  if (!r || r.usedAt || r.expiresAt < now()) throw new ApiError("reset_link_invalid", 400);
  if (loadUser(r.userId)?.blockedAt) throw new ApiError("account_blocked", 403);
  tx(() => {
    update("password_resets", r.id, { usedAt: now() });
    update("users", r.userId, { passwordHash: bcrypt.hashSync(password, BCRYPT_ROUNDS), failedLogins: 0, lockedUntil: null, updatedAt: now() });
    run("DELETE FROM sessions WHERE userId = ?", r.userId); // sign out everywhere
  });
  createSession(res, req, r.userId);
  res.json(publicUser(loadUser(r.userId)!));
}

export function changePassword(req: Request, res: Response) {
  const u = requireAuth(req);
  const { current, password } = z.object({ current: z.string().min(1, "password_required"), password: passwordSchema }).parse(req.body);
  if (!bcrypt.compareSync(current, u.passwordHash)) throw new ApiError("wrong_password", 400);
  update("users", u.id, { passwordHash: bcrypt.hashSync(password, BCRYPT_ROUNDS), updatedAt: now() });
  run("DELETE FROM sessions WHERE userId = ? AND id != ?", u.id, req.sessionId); // keep this device signed in
  res.json({ ok: true });
}

export function listSessions(req: Request, res: Response) {
  const u = requireAuth(req);
  const rows = all<any>("SELECT id, userAgent, ip, createdAt, lastSeenAt FROM sessions WHERE userId = ? AND expiresAt > ? ORDER BY lastSeenAt DESC", u.id, now());
  res.json(rows.map((r) => ({ id: r.id.slice(0, 16), userAgent: r.userAgent, ip: r.ip, createdAt: r.createdAt, lastSeenAt: r.lastSeenAt, current: r.id === req.sessionId })));
}

export function revokeOtherSessions(req: Request, res: Response) {
  const u = requireAuth(req);
  run("DELETE FROM sessions WHERE userId = ? AND id != ?", u.id, req.sessionId);
  res.json({ ok: true });
}

import { describe, expect, it } from "vitest";
import { testOutbox } from "../src/mailer.js";
import { run } from "../src/db.js";
import { client, signUp, uniq } from "./helpers.js";

const reg = (over: Record<string, unknown> = {}) => ({ name: "Anna Test", email: `${uniq("a")}@test.dev`, password: "secret123", acceptTerms: true, ...over });

describe("registration", () => {
  it("creates an account, signs in and sends a welcome notification", async () => {
    const c = client();
    const body = reg({ locale: "he" });
    const r = await c.raw("post", "/auth/register", body);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ email: body.email, name: "Anna Test", locale: "he", store: null, pickupPoint: null });
    expect(r.headers["set-cookie"][0]).toMatch(/polka_session=.*HttpOnly/i);
    expect((await c.get("/auth/me")).email).toBe(body.email);
    const n = await c.get("/notifications");
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ type: "welcome", params: { name: "Anna Test" }, read: false });
  });

  it("defaults the language to Russian", async () => {
    expect((await client().post("/auth/register", reg())).locale).toBe("ru");
  });

  it("validates every field", async () => {
    const c = client();
    await c.fails("post", "/auth/register", reg({ name: "A" }), "name_required", 400);
    await c.fails("post", "/auth/register", reg({ email: "not-an-email" }), "invalid_email", 400);
    await c.fails("post", "/auth/register", reg({ password: "abc12" }), "password_too_short", 400);
    await c.fails("post", "/auth/register", reg({ password: "onlyletters" }), "password_too_weak", 400);
    await c.fails("post", "/auth/register", reg({ password: "12345678" }), "password_too_weak", 400);
    await c.fails("post", "/auth/register", reg({ acceptTerms: false }), "terms_required", 400);
    await c.fails("post", "/auth/register", reg({ locale: "de" }), "invalid_input", 400);
  });

  it("accepts Cyrillic and Hebrew letters in passwords", async () => {
    await client().post("/auth/register", reg({ password: "пароль123" }));
    await client().post("/auth/register", reg({ password: "סיסמה1234" }));
  });

  it("rejects a duplicate email regardless of case", async () => {
    const body = reg();
    await client().post("/auth/register", body);
    await client().fails("post", "/auth/register", { ...body, email: body.email.toUpperCase() }, "email_taken", 409);
  });
});

describe("login and sessions", () => {
  it("logs in with the right password only", async () => {
    const u = await signUp();
    const c = client();
    await c.fails("post", "/auth/login", { email: u.email, password: "wrong1234" }, "invalid_credentials", 401);
    await c.fails("post", "/auth/login", { email: "nobody@test.dev", password: "secret123" }, "invalid_credentials", 401);
    await c.fails("post", "/auth/login", { email: u.email, password: "" }, "password_required", 400);
    const me = await c.post("/auth/login", { email: u.email.toUpperCase(), password: u.password });
    expect(me.id).toBe(u.user.id);
  });

  it("locks the account after 8 failed attempts", async () => {
    const u = await signUp();
    const c = client();
    for (let i = 0; i < 8; i++) await c.fails("post", "/auth/login", { email: u.email, password: "wrong1234" }, "invalid_credentials");
    const err = await c.fails("post", "/auth/login", { email: u.email, password: u.password }, "account_locked", 429);
    expect(err.params.minutes).toBeGreaterThan(0);
    // After the lock expires the right password works and the counter resets
    run("UPDATE users SET lockedUntil = ? WHERE id = ?", new Date(Date.now() - 1000).toISOString(), u.user.id);
    await c.post("/auth/login", { email: u.email, password: u.password });
  });

  it("logout ends the session", async () => {
    const u = await signUp();
    await u.post("/auth/logout");
    expect(await u.get("/auth/me")).toBeNull();
    await u.fails("get", "/me/cart", undefined, "unauthorized", 401);
  });

  it("lists sessions and revokes the others", async () => {
    const u = await signUp();
    const second = client();
    await second.post("/auth/login", { email: u.email, password: u.password });
    const list = await u.get("/auth/sessions");
    expect(list).toHaveLength(2);
    expect(list.filter((s: any) => s.current)).toHaveLength(1);
    await u.post("/auth/sessions/revoke-others");
    expect(await second.get("/auth/me")).toBeNull();
    expect(await u.get("/auth/sessions")).toHaveLength(1);
  });

  it("ignores forged session cookies", async () => {
    const r = await client().agent.get("/api/auth/me").set("cookie", "polka_session=forged");
    expect(r.body).toBeNull();
  });
});

describe("password change and reset", () => {
  it("changes the password and signs out other devices", async () => {
    const u = await signUp();
    const other = client();
    await other.post("/auth/login", { email: u.email, password: u.password });
    await u.fails("post", "/auth/password", { current: "wrong1234", password: "newpass123" }, "wrong_password", 400);
    await u.fails("post", "/auth/password", { current: u.password, password: "short1" }, "password_too_short", 400);
    await u.post("/auth/password", { current: u.password, password: "newpass123" });
    expect((await u.get("/auth/me")).id).toBe(u.user.id);
    expect(await other.get("/auth/me")).toBeNull();
    await client().fails("post", "/auth/login", { email: u.email, password: u.password }, "invalid_credentials");
    await client().post("/auth/login", { email: u.email, password: "newpass123" });
  });

  it("emails a one-time reset link in the user's language", async () => {
    for (const [locale, subject] of [["ru", "Сброс пароля Polka"], ["en", "Reset your Polka password"], ["he", "איפוס סיסמה ל-Polka"]] as const) {
      const u = await signUp("Reset Me", { locale });
      testOutbox.length = 0;
      await client().post("/auth/forgot", { email: u.email });
      expect(testOutbox).toHaveLength(1);
      expect(testOutbox[0]).toMatchObject({ to: u.email, subject });
      expect(testOutbox[0].text).toContain("Reset Me");
      expect(testOutbox[0].text).toMatch(/http:\/\/localhost:5173\/reset-password\?token=/);
    }
  });

  it("does not reveal whether an account exists", async () => {
    testOutbox.length = 0;
    expect(await client().post("/auth/forgot", { email: "nobody@test.dev" })).toEqual({ ok: true });
    expect(testOutbox).toHaveLength(0);
  });

  it("resets the password once and signs out everywhere", async () => {
    const u = await signUp();
    testOutbox.length = 0;
    await client().post("/auth/forgot", { email: u.email });
    const token = decodeURIComponent(testOutbox[0].text.match(/token=([^\s]+)/)![1]);
    const c = client();
    await c.fails("post", "/auth/reset", { token, password: "weak" }, "password_too_short");
    await c.fails("post", "/auth/reset", { token: "x".repeat(40), password: "fresh1234" }, "reset_link_invalid", 400);
    const me = await c.post("/auth/reset", { token, password: "fresh1234" });
    expect(me.id).toBe(u.user.id);
    expect(await u.get("/auth/me")).toBeNull();
    await client().fails("post", "/auth/reset", { token, password: "again1234" }, "reset_link_invalid");
    await client().post("/auth/login", { email: u.email, password: "fresh1234" });
  });

  it("rejects expired reset links", async () => {
    const u = await signUp();
    testOutbox.length = 0;
    await client().post("/auth/forgot", { email: u.email });
    const token = decodeURIComponent(testOutbox[0].text.match(/token=([^\s]+)/)![1]);
    run("UPDATE password_resets SET expiresAt = ?", new Date(Date.now() - 1000).toISOString());
    await client().fails("post", "/auth/reset", { token, password: "fresh1234" }, "reset_link_invalid");
  });
});

describe("profile", () => {
  it("updates name, phone, email and language", async () => {
    const u = await signUp();
    const other = await signUp();
    await u.fails("patch", "/me", { name: "X" }, "name_required");
    await u.fails("patch", "/me", { phone: "abc" }, "invalid_phone");
    await u.fails("patch", "/me", { email: "bad" }, "invalid_email");
    await u.fails("patch", "/me", { email: other.email }, "email_taken", 409);
    const me = await u.patch("/me", { name: "New Name", phone: "+972 50 111 2233", locale: "en", email: "NEW@test.dev" });
    expect(me).toMatchObject({ name: "New Name", phone: "+972 50 111 2233", locale: "en", email: "new@test.dev" });
  });
});

describe("request protection", () => {
  it("rejects writes without the same-origin header", async () => {
    const r = await client().raw("post", "/auth/register", reg(), { csrf: false });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe("csrf");
  });

  it("allows reads without the header and answers unknown routes with JSON 404", async () => {
    const c = client();
    expect((await c.raw("get", "/health", undefined, { csrf: false })).body).toEqual({ ok: true });
    const r = await c.raw("get", "/does-not-exist");
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe("not_found");
  });

  it("requires sign-in for personal endpoints", async () => {
    const c = client();
    for (const p of ["/me/cart", "/me/favorites", "/orders/mine", "/notifications", "/seller/store", "/pickup/point", "/auth/sessions"]) {
      await c.fails("get", p, undefined, "unauthorized", 401);
    }
  });

  it("rejects oversized JSON bodies", async () => {
    const r = await client().raw("post", "/auth/login", { email: "a@b.c", password: "x".repeat(300_000) });
    expect(r.status).toBe(413);
    expect(r.body.error.code).toBe("payload_too_large");
  });
});

describe("display currency", () => {
  it("stores the preferred currency on the account", async () => {
    const c = client();
    const me = await c.post("/auth/register", reg({ currency: "USD" }));
    expect(me.currency).toBe("USD");
    expect((await client().post("/auth/register", reg())).currency).toBe("ILS");
    await c.fails("patch", "/me", { currency: "BTC" }, "invalid_input");
    expect((await c.patch("/me", { currency: "EUR" })).currency).toBe("EUR");
  });

  it("serves exchange rates with shekels as the base", async () => {
    const r = await client().get("/rates");
    expect(r).toMatchObject({ base: "ILS", currencies: ["ILS", "USD", "EUR", "RUB"], source: "fallback" });
    expect(r.rates.ILS).toBe(1);
    for (const c of ["USD", "EUR", "RUB"]) expect(r.rates[c]).toBeGreaterThan(0);
  });
});

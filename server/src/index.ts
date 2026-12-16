import fs from "node:fs";
import path from "node:path";
import cookieParser from "cookie-parser";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { changePassword, forgotPassword, listSessions, login, logout, me, register, resetPassword, revokeOtherSessions, sessionMiddleware } from "./auth.js";
import { config } from "./config.js";
import { errorHandler, h } from "./http.js";
import { admin } from "./routes/admin.js";
import { messages } from "./routes/messages.js";
import { misc } from "./routes/misc.js";
import { ensureSearchIndex } from "./search.js";
import { mountSeo, renderApp } from "./seo.js";
import { rates } from "./rates.js";
import { pickup } from "./routes/pickup.js";
import { seller } from "./routes/seller.js";
import { shop } from "./routes/shop.js";

ensureSearchIndex();

export const app = express();
app.set("trust proxy", process.env.TRUST_PROXY === "true" ? 1 : false);
app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false, strictTransportSecurity: config.cookieSecure }));
app.use(express.json({ limit: "200kb" }));
app.use(cookieParser());

const rateLimitFactor = Math.max(1, Number(process.env.RATE_LIMIT_FACTOR) || 1);
const limited = (max: number, windowMin = 15) =>
  rateLimit({ windowMs: windowMin * 60000, limit: max * rateLimitFactor, standardHeaders: true, legacyHeaders: false, message: { error: { code: "too_many_requests", params: {} } } });

const api = express.Router();
api.use(sessionMiddleware);
// Cross-site request protection: state-changing requests must come from our own pages (JSON or multipart via fetch)
api.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (req.get("x-requested-with") !== "polka") return res.status(403).json({ error: { code: "csrf", params: {} } });
  next();
});
api.get("/health", (_req, res) => res.json({ ok: true }));
api.post("/auth/register", limited(20, 60), h(register));
api.post("/auth/login", limited(30), h(login));
api.post("/auth/logout", h(logout));
api.get("/auth/me", h(me));
api.post("/auth/forgot", limited(5, 15), h(forgotPassword));
api.post("/auth/reset", limited(20), h(resetPassword));
api.post("/auth/password", limited(20), h(changePassword));
api.get("/auth/sessions", h(listSessions));
api.post("/auth/sessions/revoke-others", h(revokeOtherSessions));
api.use(shop, seller, pickup, messages, admin, misc, rates);
api.use((_req, res) => res.status(404).json({ error: { code: "not_found", params: {} } }));
app.use("/api", limited(3000), api);

app.use("/uploads", express.static(config.uploadDir, { maxAge: "30d", immutable: true, fallthrough: false }));

mountSeo(app);
if (fs.existsSync(path.join(config.clientDir, "index.html"))) {
  app.use(express.static(config.clientDir, { index: false, maxAge: "1h" }));
  // Every app route gets index.html with its own title, description, structured data and readable content
  app.get("*", renderApp);
}

app.use(errorHandler);

if (process.env.NODE_ENV !== "test") {
  app.listen(config.port, () => console.log(`Polka API listening on http://localhost:${config.port}`));
}

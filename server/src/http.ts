import type { NextFunction, Request, Response, RequestHandler } from "express";
import { ZodError } from "zod";
import { ApiError } from "./errors.js";

/** Wraps a handler so thrown errors (sync or async) reach the error middleware. Return values are sent as JSON. */
export const h =
  (fn: (req: Request, res: Response) => unknown): RequestHandler =>
  async (req, res, next) => {
    try {
      const out = await fn(req, res);
      if (!res.headersSent) res.json(out === undefined ? { ok: true } : out);
    } catch (e) {
      next(e);
    }
  };

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    const issue = err.issues[0];
    const code = issue.message && /^[a-z_]+$/.test(issue.message) ? issue.message : "invalid_input";
    return res.status(400).json({ error: { code, field: issue.path.join("."), params: {} } });
  }
  if (err instanceof ApiError) return res.status(err.status).json({ error: { code: err.code, params: err.params } });
  if ((err as { type?: string })?.type === "entity.too.large") return res.status(413).json({ error: { code: "payload_too_large", params: {} } });
  if ((err as { code?: string })?.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: { code: "file_too_large", params: {} } });
  console.error(`[error] ${req.method} ${req.path}`, err);
  res.status(500).json({ error: { code: "server_error", params: {} } });
}

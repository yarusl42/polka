import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { all, dec, insert, one, run } from "../db.js";
import { config } from "../config.js";
import { adminUserIds, notify } from "../domain.js";
import { conflict, invalid, notFound } from "../errors.js";
import { now, uid } from "../util.js";
import { h } from "../http.js";

export const misc = Router();

// ---------------- Notifications ----------------
misc.get("/notifications", h((req) => {
  const u = requireAuth(req);
  return all<any>("SELECT * FROM notifications WHERE userId = ? ORDER BY createdAt DESC LIMIT 100", u.id).map((n) => ({ ...dec.withParams(n), read: !!n.read }));
}));
misc.post("/notifications/:id/read", h((req) => {
  const u = requireAuth(req);
  run("UPDATE notifications SET read = 1 WHERE id = ? AND userId = ?", req.params.id, u.id);
}));
misc.post("/notifications/read-all", h((req) => {
  const u = requireAuth(req);
  run("UPDATE notifications SET read = 1 WHERE userId = ?", u.id);
}));

// ---------------- Image uploads ----------------
fs.mkdirSync(config.uploadDir, { recursive: true });
const TYPES: Record<string, string> = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif" };
// Magic bytes, so a renamed file cannot pass as an image
const SIGNATURES: [string, (b: Buffer) => boolean][] = [
  ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/png", (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ["image/gif", (b) => b.subarray(0, 4).toString("ascii") === "GIF8"],
  ["image/webp", (b) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP"],
];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

misc.post("/uploads", upload.single("file"), h((req) => {
  requireAuth(req);
  const file = req.file;
  if (!file) throw invalid("file_required");
  const type = SIGNATURES.find(([, test]) => test(file.buffer))?.[0];
  if (!type) throw invalid("unsupported_image");
  const name = `${crypto.randomBytes(12).toString("hex")}${TYPES[type]}`;
  fs.writeFileSync(path.join(config.uploadDir, name), file.buffer);
  return { url: `/uploads/${name}` };
}));

// ---------------- Business documents (private) ----------------
fs.mkdirSync(config.privateDir, { recursive: true });
const DOC_TYPES: [string, string, (b: Buffer) => boolean][] = [
  ["application/pdf", ".pdf", (b) => b.subarray(0, 5).toString("ascii") === "%PDF-"],
  ["image/jpeg", ".jpg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/png", ".png", (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
];
const docUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

misc.post("/documents", docUpload.single("file"), h((req) => {
  const u = requireAuth(req);
  const file = req.file;
  if (!file) throw invalid("file_required");
  const type = DOC_TYPES.find(([, , test]) => test(file.buffer));
  if (!type) throw invalid("unsupported_document");
  const id = uid("doc");
  const storedName = `${crypto.randomBytes(16).toString("hex")}${type[1]}`;
  fs.writeFileSync(path.join(config.privateDir, storedName), file.buffer);
  // Browsers send the name as latin1; keep it readable and safe for a header
  const fileName = (Buffer.from(file.originalname, "latin1").toString("utf8") || `document${type[1]}`).replace(/[\r\n"\\/]/g, "_").slice(0, 120);
  insert("documents", { id, ownerId: u.id, fileName, mime: type[0], size: file.size, storedName, createdAt: now() });
  return { id, fileName, mime: type[0], size: file.size, url: `/api/documents/${id}` };
}));

/** Only the uploader and marketplace admins can open a document. */
misc.get("/documents/:id", h((req, res) => {
  const u = requireAuth(req);
  const d = one<any>("SELECT * FROM documents WHERE id = ?", req.params.id);
  if (!d || (d.ownerId !== u.id && !u.isAdmin)) throw notFound("document_not_found");
  res.setHeader("Content-Type", d.mime);
  res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(d.fileName)}`);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(fs.readFileSync(path.join(config.privateDir, d.storedName)));
}));

// ---------------- Reports of products and reviews ----------------
export const REPORT_REASONS = ["counterfeit", "prohibited", "misleading", "offensive", "spam", "other"] as const;

misc.post("/reports", h((req) => {
  const u = requireAuth(req);
  const input = z.object({
    targetType: z.enum(["product", "review"]),
    targetId: z.string().min(1),
    reason: z.enum(REPORT_REASONS, { message: "choose_reason" }),
    comment: z.string().trim().max(1000).default(""),
  }).parse(req.body);
  const exists = input.targetType === "product" ? one("SELECT 1 FROM products WHERE id = ?", input.targetId) : one("SELECT 1 FROM reviews WHERE id = ?", input.targetId);
  if (!exists) throw input.targetType === "product" ? notFound("product_not_found") : notFound("review_not_found");
  if (one("SELECT 1 FROM reports WHERE reporterId = ? AND targetType = ? AND targetId = ? AND status = 'open'", u.id, input.targetType, input.targetId)) throw conflict("already_reported");
  insert("reports", { id: uid("rp"), ...input, reporterId: u.id, status: "open", createdAt: now() });
  notify(adminUserIds(), "report_received", { type: input.targetType }, "/admin/moderation");
}));

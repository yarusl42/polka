import { all } from "./db.js";
import { invalid } from "./errors.js";

/** Business documents attached to a store or pickup point application. */
export function documentsOf(ids: string[]) {
  if (!ids.length) return [];
  const rows = all<{ id: string; fileName: string; mime: string; size: number; createdAt: string }>(
    "SELECT id, fileName, mime, size, createdAt FROM documents WHERE id IN (SELECT value FROM json_each(?))",
    JSON.stringify(ids),
  );
  return ids.map((id) => rows.find((r) => r.id === id)).filter(Boolean).map((r) => ({ ...r!, url: `/api/documents/${r!.id}` }));
}

/** Documents must have been uploaded by the applicant; at least one is required. */
export function assertOwnDocuments(userId: string, ids: string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) throw invalid("documents_required");
  const own = all<{ id: string }>("SELECT id FROM documents WHERE ownerId = ? AND id IN (SELECT value FROM json_each(?))", userId, JSON.stringify(unique));
  if (own.length !== unique.length) throw invalid("document_not_found");
  return unique;
}

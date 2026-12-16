/**
 * Errors carry a machine-readable code (translated on the client) plus optional params.
 * `message` is an English fallback for logs and API consumers.
 */
export class ApiError extends Error {
  constructor(public code: string, public status = 400, public params: Record<string, unknown> = {}, message?: string) {
    super(message ?? code);
  }
}

export const notFound = (what = "not_found") => new ApiError(what, 404);
export const forbidden = (code = "forbidden") => new ApiError(code, 403);
export const conflict = (code: string, params: Record<string, unknown> = {}) => new ApiError(code, 409, params);
export const invalid = (code: string, params: Record<string, unknown> = {}) => new ApiError(code, 400, params);

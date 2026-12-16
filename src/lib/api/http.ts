import { has, t } from "@/i18n";

/** Error returned by the API. `message` is already translated into the current language. */
export class ApiError extends Error {
  constructor(public code: string, public status: number, public params: Record<string, unknown> = {}, public field?: string) {
    super(has(`errors.${code}`) ? t(`errors.${code}`, params) : t("errors.server_error"));
  }
}

// ---------- Change tracking: every successful write bumps the revision so mounted queries refetch ----------
let revision = 0;
const listeners = new Set<() => void>();
export const getRevision = () => revision;
export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function invalidate() {
  revision++;
  listeners.forEach((l) => l());
}

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => (onUnauthorized = fn);

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: { "x-requested-with": "polka", ...(body && !isForm ? { "content-type": "application/json" } : {}) },
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("network", 0);
  }
  const data = res.status === 204 ? undefined : await res.json().catch(() => undefined);
  if (!res.ok) {
    const e = (data as { error?: { code: string; params?: Record<string, unknown>; field?: string } })?.error;
    if (res.status === 401 && method !== "GET" && onUnauthorized) onUnauthorized();
    throw new ApiError(e?.code ?? "server_error", res.status, e?.params ?? {}, e?.field);
  }
  if (method !== "GET") invalidate();
  return data as T;
}

export const http = {
  get: <T>(path: string, query?: Record<string, string | number | boolean | undefined | null>) => {
    const qs = query
      ? Object.entries(query)
          .filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== false)
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v === true ? "1" : String(v))}`)
          .join("&")
      : "";
    return call<T>("GET", qs ? `${path}?${qs}` : path);
  },
  post: <T = { ok: true }>(path: string, body: unknown = {}) => call<T>("POST", path, body),
  put: <T = { ok: true }>(path: string, body: unknown = {}) => call<T>("PUT", path, body),
  patch: <T = { ok: true }>(path: string, body: unknown = {}) => call<T>("PATCH", path, body),
  del: <T = { ok: true }>(path: string, body?: unknown) => call<T>("DELETE", path, body),
};

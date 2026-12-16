import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { getRevision, invalidate, subscribe } from "@/lib/api/http";
import { t } from "@/i18n";

/** Bumps whenever data may have changed: after any write, every 20 s, and when the tab regains focus. */
export function useDbRevision() {
  return useSyncExternalStore(subscribe, getRevision);
}

let pollingStarted = false;
function startPolling() {
  if (pollingStarted || typeof window === "undefined") return;
  pollingStarted = true;
  window.setInterval(() => document.visibilityState === "visible" && invalidate(), 20000);
  window.addEventListener("focus", () => invalidate());
}

export interface QueryState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | null;
  refetch: () => void;
}

/**
 * Loads data from the API and refreshes it when anything changes.
 * Shows a loading state only for the first load of a given key (stale-while-revalidate).
 */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[] = []): QueryState<T> {
  startPolling();
  const rev = useDbRevision();
  const key = JSON.stringify(deps);
  const [state, setState] = useState<{ data: T | undefined; loading: boolean; error: Error | null; key: string }>({ data: undefined, loading: true, error: null, key });
  const [nonce, setNonce] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    let alive = true;
    setState((s) => (s.key !== key ? { data: undefined, loading: true, error: null, key } : s.error ? { ...s, loading: true } : s));
    fnRef.current().then(
      (data) => alive && setState({ data, loading: false, error: null, key }),
      (error: Error) => alive && setState((s) => ({ data: s.key === key ? s.data : undefined, loading: false, error, key })),
    );
    return () => {
      alive = false;
    };
  }, [key, rev, nonce]);

  const refetch = useCallback(() => setNonce((n) => n + 1), []);
  const stale = state.key !== key;
  return { data: stale ? undefined : state.data, loading: stale || state.loading, error: stale ? null : state.error, refetch };
}

/** Wraps a mutation with pending state and toast feedback. */
export function useAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>, opts: { success?: string | ((r: R) => string); error?: string } = {}) {
  const [pending, setPending] = useState(false);
  const run = useCallback(
    async (...args: A): Promise<R | undefined> => {
      setPending(true);
      try {
        const r = await fn(...args);
        if (opts.success) toast.success(typeof opts.success === "function" ? opts.success(r) : opts.success);
        return r;
      } catch (e) {
        toast.error((e as Error).message || opts.error || t("errors.server_error"));
        return undefined;
      } finally {
        setPending(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fn],
  );
  return { run, pending };
}

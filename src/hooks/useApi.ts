import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { getRevision, subscribe } from "@/lib/db/storage";

/** Revision of the shared database; changes on every write so views refresh in every role. */
export function useDbRevision() {
  return useSyncExternalStore(subscribe, getRevision);
}

export interface QueryState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | null;
  refetch: () => void;
}

/**
 * Loads data from the mock API and re-runs whenever the database changes.
 * Shows a loading state only for the first load of a given key (stale-while-revalidate).
 */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[] = []): QueryState<T> {
  const rev = useDbRevision();
  const key = JSON.stringify(deps);
  const [state, setState] = useState<{ data: T | undefined; loading: boolean; error: Error | null; key: string }>({ data: undefined, loading: true, error: null, key });
  const [nonce, setNonce] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    let alive = true;
    setState((s) => (s.key !== key ? { data: undefined, loading: true, error: null, key } : s.error ? { ...s, loading: true, error: null } : s));
    fnRef.current().then(
      (data) => alive && setState({ data, loading: false, error: null, key }),
      (error: Error) => alive && setState((s) => ({ data: s.key === key ? s.data : undefined, loading: false, error, key }))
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
        toast.error((e as Error).message || opts.error || "Что-то пошло не так");
        return undefined;
      } finally {
        setPending(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fn]
  );
  return { run, pending };
}

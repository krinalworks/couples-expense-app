"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { api } from "./index";
import { DataError } from "./types";

// A counter that goes up whenever data changes in this tab or another one.
// In the Supabase version this is fed by the realtime channel couple:{id}.
let version = 0;
const subs = new Set<() => void>();
let wired = false;
function subscribe(fn: () => void) {
  if (!wired) {
    wired = true;
    api.subscribe(() => { version++; subs.forEach((s) => s()); });
  }
  subs.add(fn);
  return () => void subs.delete(fn);
}
export const useDataVersion = () => useSyncExternalStore(subscribe, () => version, () => 0);

/** Run a read, and run it again whenever anything changes. */
export function useLive<T>(read: () => Promise<T>, deps: unknown[] = []) {
  const v = useDataVersion();
  const [state, setState] = useState<{ data?: T; error?: DataError | Error; loading: boolean }>({ loading: true });
  useEffect(() => {
    let live = true;
    read().then(
      (data) => live && setState({ data, loading: false }),
      (error) => live && setState({ error, loading: false }),
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, ...deps]);
  return state;
}

export function useCouple() {
  return useLive(() => api.myCouple());
}

/** True once mounted in the browser (data lives in browser storage). */
export function useMounted() {
  return useSyncExternalStore(() => () => {}, () => true, () => false);
}

/** Wraps an async action with a pending flag and a friendly error. */
export function useAction<A extends unknown[], R>(fn: (...a: A) => Promise<R>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (...a: A): Promise<R | undefined> => {
    setPending(true);
    setError(null);
    try {
      return await fn(...a);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
      return undefined;
    } finally {
      setPending(false);
    }
  }, [fn]);
  return { run, pending, error, setError };
}

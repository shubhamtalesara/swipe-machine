"use client";
import { useCallback, useEffect, useState } from "react";
import { api, ClientApiError } from "./api";

interface State<T> {
  path: string | null;
  data: T | null;
  error: ClientApiError | null;
}

const toError = (e: unknown) => (e instanceof ClientApiError ? e : new ClientApiError(String(e), 0));

/** Minimal data hook: fetch on path change, expose reload + local setter. */
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<State<T>>({ path: null, data: null, error: null });
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    api<T>(path).then(
      (data) => !cancelled && setState({ path, data, error: null }),
      (e) => !cancelled && setState((s) => ({ path, data: s.data, error: toError(e) })),
    );
    return () => {
      cancelled = true;
    };
  }, [path]);

  const reload = useCallback(async () => {
    if (!path) return;
    setReloading(true);
    try {
      const data = await api<T>(path);
      setState({ path, data, error: null });
    } catch (e) {
      setState((s) => ({ ...s, error: toError(e) }));
    } finally {
      setReloading(false);
    }
  }, [path]);

  const setData = useCallback((updater: T | ((prev: T | null) => T | null)) => {
    setState((s) => ({ ...s, data: typeof updater === "function" ? (updater as (p: T | null) => T | null)(s.data) : updater }));
  }, []);

  return {
    data: state.data,
    error: state.error,
    loading: Boolean(path) && (state.path !== path || reloading),
    reload,
    setData,
  };
}

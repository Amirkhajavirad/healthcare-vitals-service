import { useCallback, useEffect, useState } from "react";

interface ApiState<T> {
  data: T | null;
  error: Error | null;
  loading: boolean;
}

/**
 * Run an API call when the component appears (and again on reload()).
 *
 * `fetcher` must be a STABLE function (a module-level function, or wrapped in
 * useCallback), otherwise the effect would run on every render.
 *
 * When the component goes away or the fetcher changes, the in-flight request is
 * aborted and its late answer is ignored, so an old response can never
 * overwrite a newer one.
 */
export function useApi<T>(fetcher: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<ApiState<T>>({ data: null, error: null, loading: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // Keep the previous data while reloading, so the screen does not flash empty.
    setState((previous) => ({ ...previous, loading: true, error: null }));
    fetcher(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          setState({ data, error: null, loading: false });
        }
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          const failure = error instanceof Error ? error : new Error("Unexpected error");
          setState({ data: null, error: failure, loading: false });
        }
      },
    );
    return () => controller.abort();
  }, [fetcher, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
}

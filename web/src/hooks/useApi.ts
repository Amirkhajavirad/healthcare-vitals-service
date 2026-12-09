import { useCallback, useEffect, useState } from "react";

interface ApiState<T> {
  data: T | null;
  error: Error | null;
  loading: boolean;
  /** Wall-clock time (ms) of the last successful response, or null. */
  updatedAt: number | null;
}

export interface UseApiOptions {
  /**
   * Refresh by POLLING every `refreshMs` milliseconds (null/undefined = load once).
   * The next request is only scheduled after the previous one finished, so requests
   * never overlap. Polling pauses while the browser tab is hidden and refreshes once
   * when it becomes visible again.
   */
  refreshMs?: number | null;
}

/**
 * Run an API call when the component appears (and again on reload()), optionally
 * polling it.
 *
 * `fetcher` must be a STABLE function (a module-level function, or wrapped in
 * useCallback), otherwise the effect would run on every render.
 *
 * When the component goes away or the fetcher changes, the in-flight request is
 * aborted and its late answer is ignored, so an old response can never
 * overwrite a newer one. A failed background refresh keeps the last good data
 * on screen and reports the error next to it.
 */
export function useApi<T>(fetcher: (signal: AbortSignal) => Promise<T>, options: UseApiOptions = {}) {
  const { refreshMs = null } = options;
  const [state, setState] = useState<ApiState<T>>({ data: null, error: null, loading: true, updatedAt: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let disposed = false;
    let controller: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const polling = refreshMs !== null && refreshMs > 0;

    function schedule() {
      clearTimeout(timer);
      if (!disposed && polling && document.visibilityState !== "hidden") {
        timer = setTimeout(() => load(true), refreshMs ?? undefined);
      }
    }

    function load(isRefresh: boolean) {
      if (controller !== null) return; // a request is still running: never overlap
      const current = new AbortController();
      controller = current;
      if (!isRefresh) {
        // Keep the previous data while reloading, so the screen does not flash empty.
        setState((previous) => ({ ...previous, loading: true, error: null }));
      }
      fetcher(current.signal)
        .then(
          (data) => {
            if (!current.signal.aborted) {
              setState({ data, error: null, loading: false, updatedAt: Date.now() });
            }
          },
          (error: unknown) => {
            if (!current.signal.aborted) {
              const failure = error instanceof Error ? error : new Error("Unexpected error");
              setState((previous) =>
                isRefresh
                  ? { ...previous, error: failure, loading: false }
                  : { data: null, error: failure, loading: false, updatedAt: previous.updatedAt },
              );
            }
          },
        )
        .finally(() => {
          if (controller === current) controller = null;
          schedule();
        });
    }

    function onVisibilityChange() {
      if (!polling) return;
      if (document.visibilityState === "hidden") {
        clearTimeout(timer);
      } else if (controller === null) {
        load(true); // catch up at once, then continue on the normal interval
      }
    }

    load(false);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      disposed = true;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [fetcher, attempt, refreshMs]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
}

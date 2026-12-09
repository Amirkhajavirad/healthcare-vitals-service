import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { formatClock } from "../lib/format";

/** How often pages poll the API while live mode is on. */
export const LIVE_REFRESH_MS = 5000;

interface LiveState {
  live: boolean;
  setLive: (live: boolean) => void;
}

// Default (no provider, e.g. in page tests): live mode off.
const LiveContext = createContext<LiveState>({ live: false, setLive: () => {} });

export function LiveProvider({ children }: { children: ReactNode }) {
  const [live, setLive] = useState(false);
  const value = useMemo(() => ({ live, setLive }), [live]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive(): LiveState {
  return useContext(LiveContext);
}

/** Poll interval for useApi: LIVE_REFRESH_MS while live mode is on, otherwise no polling. */
export function useLiveRefreshMs(): number | null {
  return useLive().live ? LIVE_REFRESH_MS : null;
}

/**
 * Turns live mode (polling the API every few seconds) on and off. The state is shown as
 * text ("Live" / "Paused") and a symbol, not by colour alone.
 */
export function LiveToggle() {
  const { live, setLive } = useLive();
  return (
    <div className="live">
      <button
        type="button"
        className="button-ghost live-toggle"
        aria-pressed={live}
        onClick={() => setLive(!live)}
      >
        Live updates
      </button>
      <span className={`live-indicator ${live ? "is-live" : "is-paused"}`} role="status">
        <span className="live-symbol" aria-hidden="true">
          {live ? "●" : "❚❚"}
        </span>
        {live ? `Live (every ${LIVE_REFRESH_MS / 1000} s)` : "Paused"}
      </span>
    </div>
  );
}

/**
 * "Last fetched 12:00:05 UTC": the real (wall-clock) time the dashboard last got an answer
 * from the API. Not the time of the readings: those are synthetic data times, shown
 * elsewhere as "newest reading", and move 2 hours per simulator step.
 */
export function UpdatedAt({ time }: { time: number | null }) {
  if (time === null) return null;
  return <p className="updated-at">Last fetched {formatClock(time)}</p>;
}

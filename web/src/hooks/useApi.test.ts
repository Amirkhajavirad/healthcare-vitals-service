import { act, renderHook } from "@testing-library/react";
import { useApi } from "./useApi";

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

/** Let pending promise callbacks run, and move fake time forward. */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-09T12:00:00Z"));
  setVisibility("visible");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useApi without polling", () => {
  it("loads once and records when the data arrived", async () => {
    const fetcher = vi.fn().mockResolvedValue("a");
    const { result } = renderHook(() => useApi(fetcher));
    await advance(0);
    expect(result.current.data).toBe("a");
    expect(result.current.updatedAt).toBe(Date.parse("2026-12-09T12:00:00Z"));
    await advance(60_000);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("useApi polling", () => {
  it("refreshes every refreshMs and updates the data and the time", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce("first").mockResolvedValue("second");
    const { result } = renderHook(() => useApi(fetcher, { refreshMs: 5000 }));
    await advance(0);
    expect(result.current.data).toBe("first");

    await advance(4999);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(result.current.data).toBe("second");
    expect(result.current.updatedAt).toBe(Date.parse("2026-12-09T12:00:05Z"));
    expect(result.current.loading).toBe(false);
  });

  it("never overlaps requests: the next one waits until the slow one finished", async () => {
    let finish: (value: string) => void = () => {};
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce("first")
      .mockImplementationOnce(() => new Promise<string>((resolve) => (finish = resolve)))
      .mockResolvedValue("third");
    renderHook(() => useApi(fetcher, { refreshMs: 5000 }));
    await advance(5000); // second request starts and hangs
    expect(fetcher).toHaveBeenCalledTimes(2);

    await advance(30_000); // no new request while it is running
    expect(fetcher).toHaveBeenCalledTimes(2);

    await act(async () => finish("second"));
    await advance(5000); // the interval restarts after the slow answer
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("pauses while the tab is hidden and refreshes at once when it is visible again", async () => {
    const fetcher = vi.fn().mockResolvedValue("x");
    renderHook(() => useApi(fetcher, { refreshMs: 5000 }));
    await advance(0);
    act(() => setVisibility("hidden"));
    await advance(60_000);
    expect(fetcher).toHaveBeenCalledTimes(1);

    act(() => setVisibility("visible"));
    await advance(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await advance(5000);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("keeps the last good data when a refresh fails, and recovers on the next one", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce("good")
      .mockRejectedValueOnce(new Error("Cannot reach the server"))
      .mockResolvedValue("better");
    const { result } = renderHook(() => useApi(fetcher, { refreshMs: 5000 }));
    await advance(0);
    await advance(5000);
    expect(result.current.data).toBe("good");
    expect(result.current.error?.message).toBe("Cannot reach the server");

    await advance(5000);
    expect(result.current.data).toBe("better");
    expect(result.current.error).toBeNull();
  });

  it("aborts the request and stops polling on unmount", async () => {
    const signals: AbortSignal[] = [];
    const fetcher = vi.fn((signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<string>(() => {}); // never answers
    });
    const { unmount } = renderHook(() => useApi(fetcher, { refreshMs: 5000 }));
    unmount();
    expect(signals[0].aborted).toBe(true);
    await advance(60_000);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("stops polling when refreshMs is switched off", async () => {
    const fetcher = vi.fn().mockResolvedValue("x");
    const { rerender } = renderHook(({ ms }: { ms: number | null }) => useApi(fetcher, { refreshMs: ms }), {
      initialProps: { ms: 5000 as number | null },
    });
    await advance(5000);
    const calls = fetcher.mock.calls.length;
    rerender({ ms: null });
    await advance(0); // switching reloads once, keeping the data on screen
    await advance(60_000);
    expect(fetcher).toHaveBeenCalledTimes(calls + 1);
  });
});

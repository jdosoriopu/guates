import { useEffect, useRef, useState } from "react";
import { ApiError } from "./api.js";

const isFatal = (err) => err instanceof ApiError && (err.status === 401 || err.status === 404);

// Polls only while the tab is visible, catches up at once when it comes back, and gives up for good on 401/404.
export function usePolling(fetcher, { intervalMs = 2000 } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    let stopped = false;
    let timer = null;
    let inFlight = false;
    let version;

    const schedule = () => {
      clearTimeout(timer);
      if (!stopped && document.visibilityState === "visible") timer = setTimeout(tick, intervalMs);
    };
    async function tick() {
      if (stopped || inFlight) return;
      inFlight = true;
      try {
        const next = await fetcherRef.current(version);
        if (stopped) return;
        if (next !== null) {
          version = next.version;
          setData(next);
        }
      } catch (err) {
        if (stopped) return;
        if (isFatal(err)) {
          stopped = true;
          setError(err);
          return;
        }
      } finally {
        inFlight = false;
      }
      schedule();
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        tick();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    if (document.visibilityState === "visible") tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [intervalMs]);

  return { data, error };
}

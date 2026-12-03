import { useEffect, useRef, useState } from "react";
import { createPoller } from "./poller.js";

export function usePolling(fetcher, { intervalMs = 2000 } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    const poller = createPoller({ fetcher: (v) => fetcherRef.current(v), intervalMs, onData: setData, onFatal: setError });
    poller.start();
    return poller.stop;
  }, [intervalMs]);

  return { data, error };
}

import { useEffect, useRef, useState } from "react";
import { createPoller } from "./poller.js";

export function usePolling(fetcher, { intervalMs = 2000 } = {}) {
  const [{ data, missed }, setFeed] = useState({ data: null, missed: false });
  const [error, setError] = useState(null);
  const [offline, setOffline] = useState(false);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    const poller = createPoller({ fetcher: (v, opts) => fetcherRef.current(v, opts), intervalMs, onData: (next, meta) => setFeed({ data: next, missed: Boolean(meta?.missed) }), onFatal: setError, onTrouble: setOffline });
    poller.start();
    return poller.stop;
  }, [intervalMs]);

  return { data, missed, error, offline };
}

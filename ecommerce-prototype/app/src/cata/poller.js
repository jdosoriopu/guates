import { ApiError } from "./api.js";

const isFatal = (err) => err instanceof ApiError && (err.status === 401 || err.status === 404);

// Polls only while the tab is visible: hiding clears the pending timer, showing polls at once. 401/404 stop it for good.
export function createPoller({ fetcher, intervalMs, onData, onFatal, doc = document, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let running = false;
  let timer = null;
  let inFlight = false;
  let version;

  const visible = () => doc.visibilityState === "visible";
  const cancel = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };
  const schedule = () => {
    cancel();
    if (running && visible()) timer = setTimer(tick, intervalMs);
  };
  const stop = () => {
    running = false;
    cancel();
    doc.removeEventListener("visibilitychange", onVisibility);
  };

  async function tick() {
    timer = null;
    if (!running || inFlight || !visible()) return;
    inFlight = true;
    try {
      const next = await fetcher(version);
      if (running && next !== null) {
        version = next.version;
        onData(next);
      }
    } catch (err) {
      if (running && isFatal(err)) {
        stop();
        onFatal(err);
      }
    } finally {
      inFlight = false;
    }
    schedule();
  }

  function onVisibility() {
    cancel();
    if (visible()) tick();
  }

  return {
    start() {
      if (running) return;
      running = true;
      doc.addEventListener("visibilitychange", onVisibility);
      tick();
    },
    stop,
  };
}

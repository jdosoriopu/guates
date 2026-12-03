import { ApiError } from "./api.js";

const isFatal = (err) => err instanceof ApiError && (err.status === 401 || err.status === 404);

const TROUBLE_AFTER = 3;

// Polls only while the tab is visible: hiding clears the pending timer, showing polls at once. 401/404 stop it for good.
// onTrouble(true) after a few failed polls in a row, onTrouble(false) on the next one that is answered.
export function createPoller({ fetcher, intervalMs, onData, onFatal, onTrouble = () => {}, doc = document, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let running = false;
  let timer = null;
  let inFlight = null;
  let version;
  let failures = 0;
  let troubled = false;

  const trouble = (flag) => {
    if (flag === troubled) return;
    troubled = flag;
    onTrouble(flag);
  };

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
    inFlight?.abort();
    doc.removeEventListener("visibilitychange", onVisibility);
  };

  async function tick() {
    timer = null;
    if (!running || inFlight || !visible()) return;
    inFlight = new AbortController();
    try {
      const next = await fetcher(version, { signal: inFlight.signal });
      failures = 0;
      if (running) trouble(false);
      if (running && next !== null) {
        version = next.version;
        onData(next);
      }
    } catch (err) {
      if (running && isFatal(err)) {
        stop();
        onFatal(err);
      } else if (running && ++failures >= TROUBLE_AFTER) {
        trouble(true);
      }
    } finally {
      inFlight = null;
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

const DELAY_MS = 600;
const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000];

const MESSAGES = {
  offline: "Sin conexión, lo guardamos en tu teléfono",
  retrying: "No pudimos guardar todavía. Lo intentamos de nuevo en un momento.",
  error: "No pudimos guardar tus respuestas. Revísalas e intenta de nuevo.",
};

const transient = (err) => err?.status === 0 || err?.status === 429 || err?.status >= 500;

// One save at a time; a send asked for during a save runs after it. The draft is never dropped here:
// transient failures retry with backoff while the coffee is open, other refusals wait for a new edit.
export function createSaveQueue({ drafts, save, isOpen, onStatus, onRemoved, onSettled = () => {}, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let inFlight = null;
  const queued = new Set();
  const refused = new Map();
  const locked = new Set();
  const timers = { debounce: null, retry: null };
  let attempt = 0;
  let stopped = false;

  const sendable = (position) => {
    const answers = drafts.get(position);
    return (
      !answers.missed &&
      !locked.has(position) &&
      drafts.dirty().includes(position) &&
      isOpen(position) &&
      refused.get(position) !== JSON.stringify(answers)
    );
  };
  const cancel = (name) => {
    if (timers[name] !== null) clearTimer(timers[name]);
    timers[name] = null;
  };

  async function run(position) {
    cancel("retry");
    inFlight = position;
    const answers = drafts.get(position);
    const json = JSON.stringify(answers);
    onStatus({ status: "saving", message: null });
    let outcome;
    try {
      await save(position, answers);
      drafts.markSaved(position, json);
      attempt = 0;
      outcome = { status: "saved", message: null };
    } catch (err) {
      outcome = failure(position, err, json);
    }
    inFlight = null;
    if (stopped || outcome === null) return;

    const next = [...queued].find(sendable);
    queued.clear();
    if (next !== undefined) return run(next);
    // An edit made during the save is still waiting for its debounce, so it is not saved yet.
    if (!(outcome.status === "saved" && timers.debounce !== null)) onStatus(outcome);
    // A coffee revealed while this save was in flight is decided now, against the latest state.
    onSettled();
  }

  function failure(position, err, json) {
    if (err?.status === 401) {
      stop();
      onRemoved();
      return null;
    }
    if (transient(err)) {
      const delay = BACKOFF_MS[Math.min(attempt++, BACKOFF_MS.length - 1)];
      timers.retry = setTimer(() => {
        timers.retry = null;
        send(position, { now: true });
      }, delay);
      const status = err.status === 0 ? "offline" : "retrying";
      return { status, message: MESSAGES[status] };
    }
    // A revealed coffee is settled by reconcile from the server's state; other refusals wait for a new edit.
    if (err?.code === "locked") {
      locked.add(position);
      return { status: null, message: null };
    }
    refused.set(position, json);
    return { status: "error", message: err?.message || MESSAGES.error };
  }

  // While a retry is pending, only that retry or a new edit sends; a settle or a poll waits for it.
  function send(position, { now = false } = {}) {
    if (stopped || (timers.retry !== null && !now)) return;
    if (inFlight !== null) {
      queued.add(position);
      return;
    }
    if (sendable(position)) run(position);
  }

  function change(position) {
    if (stopped) return;
    cancel("debounce");
    onStatus({ status: "saving", message: null });
    timers.debounce = setTimer(() => {
      timers.debounce = null;
      send(position, { now: true });
    }, DELAY_MS);
  }

  function stop() {
    stopped = true;
    cancel("debounce");
    cancel("retry");
  }

  return { send, change, stop, busy: (position) => inFlight === position };
}

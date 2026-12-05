const DELAY_MS = 600;
const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000];

const MESSAGES = {
  offline: "Sin conexión, lo guardamos en tu teléfono",
  offlineUnkept: "Sin conexión. Deja esta página abierta para no perder tus respuestas.",
  retrying: "No pudimos guardar todavía. Lo intentamos de nuevo en un momento.",
  error: "No pudimos guardar tus respuestas. Revísalas e intenta de nuevo.",
};
const SAVING = { status: "saving", message: null };
const SAVED = { status: "saved", message: null };
const NONE = { status: null, message: null };

const transient = (err) => err?.status === 0 || err?.status === 429 || err?.status >= 500;

// One save at a time; a send asked for during a save runs after it. The draft is never dropped here:
// transient failures retry with backoff while the coffee is open, other refusals wait for a new edit.
// `waitFor(key)` names the drafts that must be saved before `key` may be sent; until then `key` is held.
export function createSaveQueue({ drafts, save, isOpen, onStatus, onRemoved, onSettled = () => {}, waitFor = () => [], persistent = () => true, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let inFlight = null;
  let request = null;
  const queued = new Set();
  const held = new Set();
  const refused = new Map();
  const locked = new Set();
  const timers = { debounce: null, retry: null };
  let retryStatus = NONE;
  let attempt = 0;
  let stopped = false;
  let shown = NONE;

  const snapshot = (position) => JSON.stringify(drafts.get(position));
  const isRefused = (position) => refused.get(position)?.json === snapshot(position);
  const unsaved = (position) => !drafts.get(position).missed && !locked.has(position) && drafts.dirty().includes(position);
  const ahead = (position) => waitFor(position).filter(unsaved);
  const sendable = (position) => unsaved(position) && isOpen(position) && !isRefused(position) && ahead(position).length === 0;
  // What to run on behalf of `position`: itself, or the first draft it waits for. A retry pending for that draft
  // keeps its backoff, and a refused one keeps `position` held until a new edit.
  function resolve(position) {
    if (!unsaved(position)) {
      held.delete(position);
      return undefined;
    }
    const first = ahead(position);
    if (first.length === 0) return sendable(position) ? position : undefined;
    held.add(position);
    return timers.retry === null ? first.find(sendable) : undefined;
  }
  const cancel = (name) => {
    if (timers[name] !== null) clearTimer(timers[name]);
    timers[name] = null;
  };
  const publish = (status) => {
    shown = status;
    onStatus(status);
  };

  // The one place the status line is decided, in this order of precedence:
  // in flight → saving; retry pending → its failure line; an edit waiting for its debounce → saving;
  // a refused snapshot → its error; a locked or closed draft → nothing; no dirty draft → saved.
  function status() {
    if (inFlight !== null) return SAVING;
    if (timers.retry !== null) return retryStatus;
    const dirty = drafts.dirty();
    if (dirty.length === 0) return shown === NONE ? NONE : SAVED;
    if (timers.debounce !== null && dirty.some(sendable)) return SAVING;
    const refusedAt = dirty.find(isRefused);
    if (refusedAt !== undefined) return { status: "error", message: refused.get(refusedAt).message };
    return NONE;
  }

  // Nothing in flight: send what is still sendable, otherwise publish what is true now.
  function settle() {
    if (inFlight === null && timers.retry === null && timers.debounce === null) {
      const next = drafts.dirty().find(sendable);
      if (next !== undefined) return run(next);
    }
    publish(status());
  }

  async function run(position) {
    cancel("retry");
    held.delete(position);
    inFlight = position;
    const answers = drafts.get(position);
    const json = JSON.stringify(answers);
    publish(SAVING);
    let removed = false;
    request = new AbortController();
    try {
      await save(position, answers, { signal: request.signal });
      drafts.markSaved(position, json);
      attempt = 0;
    } catch (err) {
      if (!stopped) removed = failure(position, err, json);
    }
    inFlight = null;
    if (stopped || removed) return;

    // After a transient failure the pending retry is this position's next attempt, not a send queued meanwhile.
    if (timers.retry !== null) queued.delete(position);
    const waiting = [...queued, ...held];
    queued.clear();
    const next = waiting.map(resolve).find((k) => k !== undefined);
    if (next !== undefined) return run(next);
    publish(status());
    // A coffee revealed while this save was in flight is decided now, against the latest state.
    onSettled();
  }

  function failure(position, err, json) {
    if (err?.status === 401) {
      stop();
      onRemoved();
      return true;
    }
    if (transient(err)) {
      const delay = BACKOFF_MS[Math.min(attempt++, BACKOFF_MS.length - 1)];
      timers.retry = setTimer(() => {
        timers.retry = null;
        send(position, { now: true });
      }, delay);
      const kind = err.status === 0 ? "offline" : "retrying";
      retryStatus = { status: kind, message: kind === "offline" && !persistent() ? MESSAGES.offlineUnkept : MESSAGES[kind] };
    } else if (err?.code === "locked" || err?.code === "finished") {
      // A revealed coffee, or one left open when the cata ended, is settled by reconcile from the server's state.
      locked.add(position);
    } else {
      refused.set(position, { json, message: err?.message || MESSAGES.error });
    }
    return false;
  }

  // While a retry is pending, only that retry or a new edit sends; a settle or a poll waits for it.
  function send(position, { now = false } = {}) {
    if (stopped || (timers.retry !== null && !now)) return;
    if (inFlight !== null) {
      queued.add(position);
      return;
    }
    const next = resolve(position);
    if (next !== undefined) run(next);
    else settle();
  }

  function change(position) {
    if (stopped) return;
    cancel("debounce");
    timers.debounce = setTimer(() => {
      timers.debounce = null;
      send(position, { now: true });
    }, DELAY_MS);
    publish(status());
  }

  function stop() {
    stopped = true;
    request?.abort();
    cancel("debounce");
    cancel("retry");
  }

  return { send, change, stop, busy: (position) => inFlight === position };
}

export function guestScreen(state, hasToken) {
  const { status } = state.session;
  if (!hasToken) return status === "borrador" ? "not_started" : status === "terminada" ? "over" : "join";
  if (status === "terminada") return "summary";
  const current = state.coffees?.find((c) => c.position === state.current);
  if (!current) return "waiting";
  return current.state === "revelado" ? "reveal" : "sheet";
}

// The server is the truth for a coffee that is no longer open: its answers there are what reached the group.
// A draft whose save is still in flight is left alone until that save settles. Returns the open positions to send.
export function reconcile(drafts, state, busy = () => false) {
  const byPosition = new Map((state.coffees ?? []).map((c) => [c.position, c]));
  const dirty = new Set(drafts.dirty());
  const pending = [];
  for (const [key, draft] of Object.entries(drafts.all())) {
    const position = Number(key);
    const coffee = byPosition.get(position);
    if (!coffee || !(dirty.has(position) || draft.missed)) continue;
    if (coffee.state === "abierto") {
      if (dirty.has(position)) pending.push(position);
    } else if (coffee.state === "revelado" && !busy(position)) {
      if (coffee.answers) drafts.adopt(position, coffee.answers);
      else if (!draft.missed) drafts.markMissed(position);
    }
  }
  return pending;
}

export const decimal = (n) => n.toFixed(1).replace(".", ",");
export function nameStore(storage, code) {
  const key = `guates.cata.${code}.nombre`;
  return {
    get: () => storage.getItem(key),
    set: (name) => (name ? storage.setItem(key, name) : storage.removeItem(key)),
  };
}

// A removed guest's answers must not follow whoever enters next on this phone.
export function leaveCata({ drafts, names }) {
  drafts.clear();
  names.set(null);
}

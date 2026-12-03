export function guestScreen(state, hasToken) {
  const { status } = state.session;
  if (!hasToken) return status === "borrador" ? "not_started" : status === "terminada" ? "over" : "join";
  if (status === "terminada") return "summary";
  const current = state.coffees?.find((c) => c.position === state.current);
  if (!current) return "waiting";
  return current.state === "revelado" ? "reveal" : "sheet";
}

// A dirty draft whose coffee is already revealed can never reach the group; the rest are still worth sending.
export function reconcile(drafts, state) {
  const byPosition = new Map((state.coffees ?? []).map((c) => [c.position, c]));
  const pending = [];
  for (const position of drafts.dirty()) {
    const coffee = byPosition.get(position);
    if (coffee?.state === "revelado") drafts.markMissed(position);
    else if (coffee?.state === "abierto") pending.push(position);
  }
  return pending;
}

export const decimal = (n) => n.toFixed(1).replace(".", ",");

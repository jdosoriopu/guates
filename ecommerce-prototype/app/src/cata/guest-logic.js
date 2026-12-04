import { sameAnswers } from "./drafts.js";
import { momentScreen } from "./moment-logic.js";

export function guestScreen(state, hasToken) {
  const { status } = state.session;
  if (!hasToken) return status === "borrador" ? "not_started" : status === "terminada" ? "over" : "join";
  if (status === "terminada") return "summary";
  if (state.session.format === "momentos") return momentScreen(state);
  const current = state.coffees?.find((c) => c.position === state.current);
  if (!current) return "waiting";
  if (current.state === "recuento") return "count";
  return current.state === "revelado" ? "reveal" : "sheet";
}

export const coffeeLocked = (coffee) => coffee.state === "recuento" || coffee.state === "revelado";

export const coffeeOpen = (state, position) =>
  state?.session?.status === "abierta" && state.coffees?.find((c) => c.position === position)?.state === "abierto";

// Once a coffee is locked (in the count or revealed), the server's answers are what counted for the group; the phone's
// draft is still the guest's own latest version and is never replaced. Equal: counted. Different: both are kept. Nothing on the server: missed.
// A draft whose save is still in flight is left alone until that save settles. A cata that ended reveals nothing more,
// so a coffee left open or pending keeps its draft untouched. Returns the open positions to send.
export function reconcile(drafts, state, busy = () => false) {
  const byPosition = new Map((state.coffees ?? []).map((c) => [c.position, c]));
  const dirty = new Set(drafts.dirty());
  const pending = [];
  for (const [key, draft] of Object.entries(drafts.all())) {
    const position = Number(key);
    const coffee = byPosition.get(position);
    if (!coffee || !(dirty.has(position) || draft.missed)) continue;
    if (coffeeOpen(state, position)) {
      if (dirty.has(position)) pending.push(position);
    } else if (coffeeLocked(coffee) && !busy(position)) {
      if (!coffee.answers) {
        if (!draft.missed) drafts.markMissed(position);
      } else if (sameAnswers(draft.answers, coffee.answers)) {
        drafts.markCounted(position);
      } else {
        drafts.markPartly(position, coffee.answers);
      }
    }
  }
  return pending;
}

const MISSED = "No alcanzó a entrar en el resultado del grupo.";
const PARTLY = "Tus últimos cambios no alcanzaron a entrar en el resultado del grupo.";

export const ownNote = (own) => (own?.missed ? MISSED : own?.counted ? PARTLY : null);

const countedWords = (own) => own.countedPicks ?? (own.missed ? [] : (own.counted ?? own).words);

// A word is shared when someone else in the group chose it too, so the guest's own counted copy is taken out first.
export function sharedWith(own, group) {
  const counted = countedWords(own);
  return (word) => (group?.words.find((w) => w.word === word)?.count ?? 0) > (counted.includes(word) ? 1 : 0);
}

export const onlyYours = (own, group) => countedWords(own).filter((word) => group.surprises.includes(word));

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

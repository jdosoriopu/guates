import { MOMENTS, stageIndex } from "../../generated/cata-stages.js";
import { ENTRIES } from "../../generated/cata-wheel.js";
import { EMPTY, sameAnswers } from "./drafts.js";

export const draftKey = (position, moment = null) => (moment ? `${position}:${moment}` : position);

export const listoKey = (stage) => `listo:${stage}`;

export function parseKey(key) {
  const [head, tail] = String(key).split(":");
  if (head === "listo") return { listo: tail };
  return { position: Number(head), moment: tail ?? null };
}

export function stageOfKey(key) {
  const parsed = parseKey(key);
  return parsed.listo ?? parsed.moment ?? "cierre";
}

export const keyOpen = (state, key) => state.session.status === "abierta" && stageOfKey(key) === state.session.stage;

export const keyLocked = (state, key) =>
  state.session.status === "terminada" || stageIndex(stageOfKey(key)) < stageIndex(state.session.stage);

export function momentScreen(state) {
  const current = state.coffees?.find((c) => c.position === state.current);
  if (current?.state === "recuento") return "count";
  if (current?.state === "revelado") return "reveal";
  const { stage } = state.session;
  if (stage === null || stage === undefined) return "waiting";
  if (stage === "resultados") return "results";
  return stage === "cierre" ? "cierre" : "moment";
}

const sameWords = (a, b) => JSON.stringify([...new Set(a)].sort()) === JSON.stringify([...new Set(b)].sort());

// Same contract as reconcile in guest-logic.js, by stage instead of by coffee: a locked moment is compared with the
// guest's picks the server holds for it, the cierre with its answer row, and a Listo needs no comparison.
export function reconcileMoments(drafts, state, busy = () => false) {
  const byPosition = new Map((state.coffees ?? []).map((c) => [c.position, c]));
  const dirty = new Set(drafts.dirty());
  const pending = [];
  for (const [stored, draft] of Object.entries(drafts.all())) {
    const key = /^\d+$/.test(stored) ? Number(stored) : stored;
    if (!(dirty.has(key) || draft.missed)) continue;
    if (keyOpen(state, key)) {
      if (dirty.has(key)) pending.push(key);
      continue;
    }
    if (!keyLocked(state, key) || busy(key)) continue;
    const { listo, position, moment } = parseKey(key);
    if (listo) {
      drafts.markCounted(key);
      continue;
    }
    const coffee = byPosition.get(position);
    if (!coffee) continue;
    const server = moment ? coffee.moments?.[moment] : coffee.answers;
    if (!server) {
      if (!draft.missed) drafts.markMissed(key);
    } else if (moment ? sameWords(draft.answers.words ?? [], server) : sameAnswers(draft.answers, server)) {
      drafts.markCounted(key);
    } else {
      drafts.markPartly(key, moment ? { words: server } : server);
    }
  }
  return pending;
}

// A Listo said with done: true publishes readiness, so it goes after every unsaved answer of its stage.
export function listoWaitsFor(drafts, key) {
  const { listo } = parseKey(key);
  if (!listo || !drafts.get(key).done) return [];
  return drafts.dirty().filter((k) => k !== key && stageOfKey(k) === listo);
}

// A moment's picks from the phone's draft when it has one, even an empty one, else from the server.
export function tabCups(coffees, drafts, moment) {
  const all = drafts.all();
  const picksOf = ({ position, moments }, m) => {
    const key = draftKey(position, m);
    return all[key] ? drafts.get(key).words : (moments?.[m] ?? []);
  };
  return coffees.map((coffee) => ({
    position: coffee.position,
    picks: moment ? picksOf(coffee, moment) : [...new Set(MOMENTS.flatMap((m) => picksOf(coffee, m)))],
  }));
}

export function stripSegments(layer, { limit = 4, hidden = [] } = {}) {
  if (!layer || layer.people === 0) return [];
  const hide = new Set(hidden);
  const shown = layer.families.filter((f) => ENTRIES.has(f.id)).slice(0, limit);
  const total = shown.reduce((sum, f) => sum + f.count, 0);
  return shown.map((f) => ({
    id: f.id,
    count: f.count,
    share: f.count / total,
    word: f.words.find((w) => ENTRIES.has(w.id) && !hide.has(w.id))?.id ?? null,
  }));
}

const union = (lists) => [...new Set(lists.flat())];

// The guest's own view of a coffee in a cata by moments: the cierre and each moment from the phone's draft when it
// has one, else from the server. `words` is everything the guest picked; `countedPicks` is what reached the group.
export function momentOwn(coffee, drafts) {
  const all = drafts.all();
  const base = all[coffee.position] ? drafts.get(coffee.position) : { ...EMPTY, ...coffee.answers };
  const moments = Object.fromEntries(
    MOMENTS.map((m) => {
      const key = draftKey(coffee.position, m);
      return [m, all[key] ? drafts.get(key) : { ...EMPTY, words: coffee.moments?.[m] ?? [] }];
    }),
  );
  const picks = Object.values(moments);
  return {
    ...base,
    words: union(picks.map((p) => p.words)),
    countedPicks: union(picks.map((p) => (p.missed ? [] : (p.counted ?? p).words))),
    moments,
  };
}

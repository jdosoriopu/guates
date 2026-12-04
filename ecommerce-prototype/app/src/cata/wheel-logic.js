import { ENTRIES, byWheelOrder, mostPrecise, inkOn } from "../../generated/cata-wheel.js";

export const entryOf = (id) => ENTRIES.get(id) ?? null;

export const labelOf = (id) => entryOf(id)?.name.toLowerCase() ?? null;

export function fillOf(id) {
  const entry = entryOf(id);
  return entry && { background: entry.color, color: inkOn(entry.color) };
}

export const known = (ids) => ids.filter((id) => ENTRIES.has(id));

export function cupWedges(ids) {
  const picks = mostPrecise(ids);
  return picks.map((id, i) => ({ id, color: ENTRIES.get(id).color, from: i / picks.length, to: (i + 1) / picks.length }));
}

export function cupText(ids) {
  const picks = mostPrecise(ids);
  return picks.length ? `Tu taza: ${picks.map(labelOf).join(", ")}` : "Tu taza, vacía";
}

const knownWords = (words) => words.filter((w) => ENTRIES.has(w.id));
const knownFamilies = (families) => families.filter((f) => ENTRIES.has(f.id)).map((f) => ({ ...f, words: knownWords(f.words) }));

// A phone or room that has not reloaded since a deploy can hear of entries its copy of the wheel lacks: they are
// left out and the rest is drawn. A known family keeps its count even when one of its words is dropped.
export function knownGroup(group) {
  if (group?.vocabulary !== "rueda") return group;
  const kept = {
    ...group,
    families: knownFamilies(group.families),
    words: group.words.filter((w) => ENTRIES.has(w.word)),
    surprises: known(group.surprises),
  };
  if (group.moments) kept.moments = group.moments.map((layer) => ({ ...layer, families: knownFamilies(layer.families) }));
  if (group.surpriseMoments) {
    kept.surpriseMoments = Object.fromEntries(Object.entries(group.surpriseMoments).filter(([id]) => ENTRIES.has(id)));
  }
  return kept;
}

export function knownFinale(finale) {
  if (!finale || !("family" in finale)) return finale;
  const { family } = finale;
  return {
    ...finale,
    family: family && ENTRIES.has(family.id) ? { ...family, word: ENTRIES.has(family.word) ? family.word : null } : null,
    surprises: known(finale.surprises),
  };
}

export function familyBars(group, { limit = 6, words = 2, hideSurprises = false } = {}) {
  const hidden = new Set(hideSurprises ? group.surprises ?? [] : []);
  const families = group.families.filter((f) => ENTRIES.has(f.id));
  const shown = families.slice(0, limit).map((f) => ({
    id: f.id,
    count: f.count,
    words: knownWords(f.words).filter((w) => !hidden.has(w.id)).slice(0, words),
  }));
  return { shown, more: Math.max(0, families.length - limit) };
}

export function saidWords(group, limit = 4) {
  return group.families
    .flatMap((f) => f.words)
    .filter((w) => ENTRIES.has(w.id) && ENTRIES.get(w.id).depth !== "family")
    .sort((a, b) => b.count - a.count || byWheelOrder(a.id, b.id))
    .slice(0, limit);
}

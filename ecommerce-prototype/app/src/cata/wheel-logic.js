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

export function familyBars(group, { limit = 6, words = 2, hideSurprises = false } = {}) {
  const hidden = new Set(hideSurprises ? group.surprises ?? [] : []);
  const shown = group.families.slice(0, limit).map((f) => ({
    id: f.id,
    count: f.count,
    words: f.words.filter((w) => !hidden.has(w.id)).slice(0, words),
  }));
  return { shown, more: Math.max(0, group.families.length - limit) };
}

export function saidWords(group, limit = 4) {
  return group.families
    .flatMap((f) => f.words)
    .filter((w) => ENTRIES.has(w.id) && ENTRIES.get(w.id).depth !== "family")
    .sort((a, b) => b.count - a.count || byWheelOrder(a.id, b.id))
    .slice(0, limit);
}

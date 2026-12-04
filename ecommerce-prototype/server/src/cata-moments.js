import { wheelWords } from "./cata-wheel-counts.js";
import { MOMENTS } from "./cata-stages.js";

const byMoment = (a, b) => MOMENTS.indexOf(a.moment) - MOMENTS.indexOf(b.moment);

export function mergedRows(picks, closing) {
  const rows = new Map();
  const rowOf = (guestId) => {
    if (!rows.has(guestId)) rows.set(guestId, { words: new Set(), sweetness: null, acidity: null, body: null, liking: null, text: "" });
    return rows.get(guestId);
  };
  for (const p of [...picks].sort(byMoment)) for (const id of p.words) rowOf(p.guestId).words.add(id);
  for (const { guestId, sweetness, acidity, body, liking, text } of closing) Object.assign(rowOf(guestId), { sweetness, acidity, body, liking, text });
  return [...rows.values()].map((r) => ({ ...r, words: [...r.words] }));
}

export function momentLayers(picks) {
  return MOMENTS.map((moment) => {
    const rows = picks.filter((p) => p.moment === moment && p.words.length > 0);
    return { moment, people: new Set(rows.map((p) => p.guestId)).size, families: wheelWords(rows).families };
  });
}

export function surpriseMoments(picks, surprises) {
  const sorted = [...picks].sort(byMoment);
  return Object.fromEntries(surprises.map((id) => [id, sorted.find((p) => p.words.includes(id))?.moment ?? null]));
}

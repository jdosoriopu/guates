import { WHEEL, ENTRIES, byWheelOrder } from "./cata-wheel.js";

const byCount = (a, b) => b.count - a.count || byWheelOrder(a.id, b.id);

export function wheelWords(answered) {
  const picks = answered.map((r) => new Set(r.words.filter((id) => ENTRIES.has(id))));
  const guestsOf = (test) => picks.filter((p) => [...p].some(test)).length;

  const counts = new Map();
  for (const p of picks) for (const id of p) counts.set(id, (counts.get(id) ?? 0) + 1);
  const counted = [...counts].map(([id, count]) => ({ id, count })).sort(byCount);

  const families = WHEEL.map((f) => ({
    id: f.id,
    count: guestsOf((id) => ENTRIES.get(id).family === f.id),
    words: counted.filter((e) => ENTRIES.get(e.id).family === f.id && ENTRIES.get(e.id).depth !== "family"),
  }))
    .filter((f) => f.count > 0)
    .sort(byCount);

  // A group or word picked by one guest only, with no other guest anywhere in its group (a family pick never counts).
  const surprises =
    answered.length >= 3
      ? counted
          .filter(({ id, count }) => {
            const { group } = ENTRIES.get(id);
            return group && count === 1 && guestsOf((other) => ENTRIES.get(other).group === group) === 1;
          })
          .map((e) => e.id)
          .sort(byWheelOrder)
          .slice(0, 3)
      : [];

  return { families, words: counted.map(({ id, count }) => ({ word: id, count })), surprises };
}

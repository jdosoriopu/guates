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

// The night over the revealed coffees: the family with the most summed picks and, under it, the entry with the most
// summed picks (ties in wheel order); every coffee's surprises once, in wheel order.
export function wheelNight(coffees) {
  const sum = (pairs) => {
    const totals = new Map();
    for (const { id, count } of pairs) totals.set(id, (totals.get(id) ?? 0) + count);
    return [...totals].map(([id, count]) => ({ id, count })).sort(byCount)[0] ?? null;
  };
  const families = coffees.flatMap((c) => c.group.families);
  const top = sum(families);
  const family = top && { ...top, word: sum(families.filter((f) => f.id === top.id).flatMap((f) => f.words))?.id ?? null };
  const surprises = [...new Set(coffees.flatMap((c) => c.group.surprises))].sort(byWheelOrder);
  return { family, surprises };
}

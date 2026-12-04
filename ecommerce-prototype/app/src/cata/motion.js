import { useEffect, useState } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

export const reducedMotion = (win = globalThis.window) => Boolean(win?.matchMedia?.(QUERY).matches);

export function watchReducedMotion(onChange, win = globalThis.window) {
  const list = win?.matchMedia?.(QUERY);
  if (!list?.addEventListener) return () => {};
  const listener = (event) => onChange(event.matches);
  list.addEventListener("change", listener);
  onChange(list.matches);
  return () => list.removeEventListener("change", listener);
}

export function runBeats({ count, gap, play, reduced, onBeat, setTimer = setTimeout, clearTimer = clearTimeout }) {
  if (!play || reduced || count < 1) {
    onBeat(count);
    return () => {};
  }
  let pending = null;
  const beat = (n) => {
    pending = null;
    onBeat(n);
    if (n < count) pending = setTimer(() => beat(n + 1), gap);
  };
  beat(1);
  return () => {
    if (pending !== null) clearTimer(pending);
    pending = null;
  };
}

// The stored beat only counts for the run it came from; until the effect starts a new run, a playing hook shows 0.
export function shownBeat({ count, play, reduced, beat }) {
  if (!play || reduced) return count;
  return beat.count === count && beat.play === play ? beat.n : 0;
}

export function useBeats(count, { play, gap }) {
  const [reduced, setReduced] = useState(() => reducedMotion());
  const [beat, setBeat] = useState({ count, play, n: 0 });
  useEffect(() => watchReducedMotion(setReduced), []);
  useEffect(
    () => runBeats({ count, gap, play, reduced, onBeat: (n) => setBeat({ count, play, n }) }),
    [count, play, gap, reduced],
  );
  return shownBeat({ count, play, reduced, beat });
}

export const beatClass = (n, reached) => (n <= reached ? "cata-beat is-in" : "cata-beat");

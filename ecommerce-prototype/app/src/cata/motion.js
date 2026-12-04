import { useEffect, useState } from "react";

export const reducedMotion = (win = globalThis.window) => Boolean(win?.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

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

export function useBeats(count, { play, gap }) {
  const [beats, setBeats] = useState(() => (play && !reducedMotion() ? 0 : count));
  useEffect(() => runBeats({ count, gap, play, reduced: reducedMotion(), onBeat: setBeats }), [count, play, gap]);
  return beats;
}

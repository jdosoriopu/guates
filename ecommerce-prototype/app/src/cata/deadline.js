// Mutable so tests can shorten it.
export const timing = { requestMs: 8000 };

// Runs fn(signal) and gives up once the time is over or the caller's own signal aborts, aborting the request either way.
// The whole of fn is bounded, so a response whose body never finishes arriving is given up too.
export function withDeadline(fn, { signal, timeoutMs = timing.requestMs } = {}) {
  const controller = new AbortController();
  return new Promise((resolve, reject) => {
    const giveUp = () => {
      controller.abort();
      reject(new Error("deadline"));
    };
    if (signal?.aborted) return giveUp();
    const timer = setTimeout(giveUp, timeoutMs);
    signal?.addEventListener("abort", giveUp, { once: true });
    Promise.resolve()
      .then(() => fn(controller.signal))
      .then(resolve, reject)
      .finally(() => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", giveUp);
      });
  });
}

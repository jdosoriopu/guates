export const EMPTY = { words: [], sweetness: null, acidity: null, body: null, liking: null, text: "", done: false };

export const hasContent = (a) =>
  a.words.length > 0 || [a.sweetness, a.acidity, a.body, a.liking].some((v) => v != null) || a.text.trim() !== "";

// Every call re-reads storage, so two tabs on the same code each write their own coffee without clobbering the other's.
export function createDrafts({ storage, code }) {
  const key = `guates.cata.${code}`;
  const read = () => {
    try {
      const saved = JSON.parse(storage.getItem(key) ?? "null");
      return { token: saved?.token ?? null, drafts: saved?.drafts ?? {} };
    } catch {
      return { token: null, drafts: {} };
    }
  };
  const write = (state) => storage.setItem(key, JSON.stringify(state));
  const update = (position, fn) => {
    const state = read();
    state.drafts[position] = fn(state.drafts[position] ?? { answers: EMPTY });
    write(state);
  };

  return {
    token: () => read().token,
    setToken(token) {
      write({ ...read(), token });
    },
    clear() {
      storage.removeItem(key);
    },
    get(position) {
      const d = read().drafts[position];
      if (!d) return { ...EMPTY };
      return d.missed ? { ...EMPTY, ...d.answers, missed: true } : { ...EMPTY, ...d.answers };
    },
    set(position, patch) {
      update(position, (d) => ({ answers: { ...EMPTY, ...d.answers, ...patch }, dirty: true }));
    },
    markSaved(position, sentJson) {
      update(position, (d) => (JSON.stringify({ ...EMPTY, ...d.answers }) === sentJson ? { ...d, dirty: false } : d));
    },
    adopt(position, answers) {
      update(position, () => ({ answers: { ...EMPTY, ...answers }, dirty: false }));
    },
    markMissed(position) {
      update(position, (d) => ({ ...d, dirty: false, missed: true }));
    },
    dirty: () =>
      Object.entries(read().drafts)
        .filter(([, d]) => d.dirty)
        .map(([p]) => Number(p)),
    all: () => read().drafts,
  };
}

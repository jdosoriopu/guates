export const EMPTY = { words: [], sweetness: null, acidity: null, body: null, liking: null, text: "", done: false };

export const hasContent = (a) =>
  a.words.length > 0 || [a.sweetness, a.acidity, a.body, a.liking].some((v) => v != null) || a.text.trim() !== "";

const sorted = (words) => [...new Set(words)].sort();

// What the group picture and the guest's own view are made of; "Listo" and stray spaces change neither.
export const sameAnswers = (a, b) =>
  JSON.stringify(sorted(a.words ?? [])) === JSON.stringify(sorted(b.words ?? [])) &&
  ["sweetness", "acidity", "body", "liking"].every((k) => (a[k] ?? null) === (b[k] ?? null)) &&
  (a.text ?? "").trim() === (b.text ?? "").trim();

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
      const answers = { ...EMPTY, ...d.answers };
      if (d.missed) answers.missed = true;
      if (d.counted) answers.counted = d.counted;
      return answers;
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
      update(position, (d) => ({ answers: d.answers, dirty: false, missed: true }));
    },
    // The coffee closed with exactly these answers on the server.
    markCounted(position) {
      update(position, (d) => ({ answers: d.answers, dirty: false }));
    },
    // The coffee closed with an older version on the server: the phone keeps the guest's latest beside what counted.
    markPartly(position, counted) {
      update(position, (d) => ({ answers: d.answers, dirty: false, counted: { ...EMPTY, ...counted } }));
    },
    dirty: () =>
      Object.entries(read().drafts)
        .filter(([, d]) => d.dirty)
        .map(([key]) => (/^\d+$/.test(key) ? Number(key) : key)),
    all: () => read().drafts,
  };
}

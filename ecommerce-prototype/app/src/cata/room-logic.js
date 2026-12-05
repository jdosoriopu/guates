export function roomScreen(state) {
  if (state.session.status === "terminada") return "over";
  if (state.session.format === "momentos") {
    if (state.count) return "count";
    if (state.current?.state === "revelado" && state.reveal) return "reveal";
    if (state.session.stage === "resultados") return "results";
    return state.session.stage ? "stage" : "waiting";
  }
  if (!state.current) return "waiting";
  if (state.count) return "count";
  return state.current.state === "revelado" && state.reveal ? "reveal" : "tasting";
}

// The surprises get their own beat on the room screen, so the bars leave them out. Array.prototype.sort is stable,
// so words with the same count keep the server's order.
export function barsFor(group, limit = 6) {
  const ranked = group.words.filter((w) => !group.surprises.includes(w.word)).sort((a, b) => b.count - a.count);
  return { shown: ranked.slice(0, limit), more: Math.max(0, ranked.length - limit) };
}

// What the screen is showing, and of which coffee: a change of key is something the room saw happen.
export function roomKeyOf(state) {
  const screen = roomScreen(state);
  if (screen === "stage") return `stage:${state.session.stage}`;
  return `${screen}:${state.count?.position ?? state.reveal?.position ?? state.current?.position ?? ""}`;
}

// The first state a screen loads has no previous key: a reload shows the final frame instead of replaying.
export const sawTheChange = (previousKey, key) => previousKey != null && previousKey !== key;

export const beansFor = (average) => Math.round(average);

const folded = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function echoedInNotes(word, notes) {
  if (!notes) return false;
  return folded(notes).includes(folded(word));
}

export const peopleInside = (n) => `${n} ${n === 1 ? "persona" : "personas"} dentro`;

export const coffeeRange = (total) => (total > 1 ? `Café 1 a ${total}` : "Café 1");

export const readyCount = (done, of) => `${done} de ${of} listos`;

// For a coffee the guests only wrote about in their own words, which stay on their phones.
export const answeredBy = (n) => `${n} ${n === 1 ? "persona anotó" : "personas anotaron"} este café.`;

// A key in the address wins; without one, this tab's last key for the same code lets a reload keep working.
export function roomKey({ storage, code, fromUrl }) {
  const slot = `guates-cata-room:${code}`;
  try {
    if (fromUrl) {
      storage?.setItem(slot, fromUrl);
      return fromUrl;
    }
    return storage?.getItem(slot) ?? "";
  } catch {
    return fromUrl ?? "";
  }
}

export function finaleParts(finale) {
  const parts = [];
  if (finale?.favourite?.length) parts.push("favourite");
  if (finale?.word || finale?.family) parts.push("word");
  if (finale?.surprises?.length) parts.push("surprises");
  return [...parts, "thanks"];
}

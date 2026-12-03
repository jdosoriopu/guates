export function roomScreen(state) {
  if (state.session.status === "terminada") return "over";
  if (!state.current) return "waiting";
  return state.current.state === "revelado" && state.reveal ? "reveal" : "tasting";
}

export const peopleInside = (n) => `${n} ${n === 1 ? "persona" : "personas"} dentro`;

export const readyCount = (done, of) => `${done} de ${of} listos`;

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

// The room key rides in the fragment, which browsers never send to a server, so no access log can record it.
export const roomLink = (origin, code, key) => `${origin}/cata/${code}/pantalla#k=${encodeURIComponent(key)}`;

export function routeFor(pathname, hash) {
  const m = /^\/cata\/([^/]+)(\/pantalla)?\/?$/.exec(pathname);
  if (!m) return { name: "missing" };
  let code;
  try {
    code = decodeURIComponent(m[1]).toUpperCase();
  } catch {
    return { name: "missing" };
  }
  if (!m[2]) return { name: "guest", code };
  return { name: "room", code, key: new URLSearchParams((hash ?? "").replace(/^#/, "")).get("k") ?? "" };
}

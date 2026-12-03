export function routeFor(pathname, search) {
  const m = /^\/cata\/([^/]+)(\/pantalla)?\/?$/.exec(pathname);
  if (!m) return { name: "missing" };
  const code = decodeURIComponent(m[1]).toUpperCase();
  if (!m[2]) return { name: "guest", code };
  return { name: "room", code, key: new URLSearchParams(search).get("k") ?? "" };
}

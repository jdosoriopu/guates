export const LOGIN = "/equipo/entrar";

export function routeFor(pathname) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === LOGIN) return { name: "login", title: "Entrar" };
  if (path === "/equipo/ajustes") return { name: "settings", title: "Ajustes" };
  if (path === "/equipo/catas") return { name: "catas", title: "Catas" };
  const cata = path.match(/^\/equipo\/catas\/(\d+)(\/qr)?$/);
  if (cata) return cata[2] ? { name: "cata-qr", id: Number(cata[1]), title: "Código QR" } : { name: "cata", id: Number(cata[1]), title: "Cata" };
  const m = path.match(/^\/equipo\/pedidos\/([^/]+)$/);
  if (m) return { name: "order", no: decodeURIComponent(m[1]), title: `Pedido ${decodeURIComponent(m[1])}` };
  return { name: "orders", title: "Pedidos" };
}

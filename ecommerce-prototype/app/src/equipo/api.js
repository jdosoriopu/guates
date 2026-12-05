import { withDeadline } from "../cata/deadline.js";

const FALLBACK = "No pudimos conectarnos con el servidor. Revisa tu conexión e intenta de nuevo.";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn;
};

// Only the live view's poll carries a deadline: a save can wait on Pulso, a poll must never hold up the next one.
async function request(path, { method = "GET", body, poll } = {}) {
  const send = async (signal) => {
    const res = await fetch(`/api/equipo${path}`, {
      method,
      headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
    return [res, res.status === 204 ? null : await res.json().catch(() => null)];
  };
  let res, json;
  try {
    [res, json] = await (poll ? withDeadline(send, { signal: poll.signal }) : send());
  } catch {
    throw new ApiError(0, FALLBACK);
  }
  if (res.status === 401 && path !== "/login") onUnauthorized();
  if (!res.ok) throw new ApiError(res.status, json?.error || FALLBACK);
  return json;
}

const post = (path, body = {}) => request(path, { method: "POST", body });
const order = (no) => `/orders/${encodeURIComponent(no)}`;
const cata = (id) => `/catas/${encodeURIComponent(id)}`;

export const api = {
  login: (email, password) => post("/login", { email, password }),
  logout: () => post("/logout"),
  orders: (status) => request(status ? `/orders?status=${encodeURIComponent(status)}` : "/orders"),
  mode: () => request("/mode"),
  order: (no) => request(order(no)),
  despachar: (no, tracking) => post(`${order(no)}/despachar`, { tracking }),
  entregar: (no) => post(`${order(no)}/entregar`),
  anular: (no, reason) => post(`${order(no)}/anular`, { reason }),
  reintentar: (no) => post(`${order(no)}/reintentar-pulso`),
  settings: () => request("/settings"),
  saveSettings: (s) => request("/settings", { method: "PUT", body: s }),
  categories: () => request("/categories"),
  setAlias: (key, contentKey) => request(`/aliases/${encodeURIComponent(key)}`, { method: "PUT", body: { contentKey } }),
  pushKey: () => request("/push/key"),
  subscribe: (sub) => post("/push/subscribe", sub),
  catas: () => request("/catas"),
  createCata: (body) => post("/catas", body),
  cata: (id, v) => request(v === undefined ? cata(id) : `${cata(id)}?v=${encodeURIComponent(v)}`),
  pollCata: (id, v, { signal } = {}) => request(v === undefined ? cata(id) : `${cata(id)}?v=${encodeURIComponent(v)}`, { poll: { signal } }),
  saveCata: (id, body) => request(cata(id), { method: "PUT", body }),
  duplicateCata: (id) => post(`${cata(id)}/duplicar`),
  deleteCata: (id) => request(cata(id), { method: "DELETE" }),
  cataOptions: () => request("/catas/opciones"),
  openCata: (id) => post(`${cata(id)}/abrir`),
  enterStage: (id, stage) => post(`${cata(id)}/etapas/${encodeURIComponent(stage)}`),
  openCoffee: (id, p) => post(`${cata(id)}/cafes/${encodeURIComponent(p)}/abrir`),
  countCoffee: (id, p) => post(`${cata(id)}/cafes/${encodeURIComponent(p)}/recuento`),
  revealCoffee: (id, p) => post(`${cata(id)}/cafes/${encodeURIComponent(p)}/revelar`),
  finishCata: (id) => post(`${cata(id)}/terminar`),
  removeGuest: (id, guestId) => request(`${cata(id)}/invitados/${encodeURIComponent(guestId)}`, { method: "DELETE" }),
  places: async () => {
    const res = await fetch("/api/places");
    if (!res.ok) throw new ApiError(res.status, FALLBACK);
    return res.json();
  },
};

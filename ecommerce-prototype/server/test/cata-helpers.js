import assert from "node:assert/strict";
import { makeDeps } from "./helpers.js";
import { buildApp } from "../src/app.js";
import { setOwner } from "../src/auth.js";

export const ELEGANTE = "a305c9a3-d55b-48ee-b741-4f6f2f9e8d32";
const EMAIL = "duena@correo.com";
const PASSWORD = "una-clave-larga-123";
export const WORDS = ["chocolate", "panela", "miel", "flores", "nueces", "vino"];
export const NOTES = "Jazmín y durazno en almíbar";

export async function evening({ coffees = 2, vocabulary = "lista", format = "cafes" } = {}) {
  const deps = makeDeps();
  const app = buildApp({ ...deps, orders: { list: () => [], detail: () => null }, now: deps.clock.now });
  setOwner(deps.db, EMAIL, PASSWORD);
  const login = await app.inject({ method: "POST", url: "/api/equipo/login", payload: { email: EMAIL, password: PASSWORD } });
  const cookie = `${login.cookies[0].name}=${login.cookies[0].value}`;
  const api = (method, url, payload) => app.inject({ method, url: `/api/equipo${url}`, payload, headers: { cookie } });

  const { id } = (await api("POST", "/catas", { name: "Cata de diciembre", vocabulary, format })).json();
  const all = [
    { source: "catalogo", variantId: ELEGANTE, name: "Geisha Feria", guatesNotes: NOTES },
    { source: "otro", name: "Lote de prueba", contentKey: "perezoso" },
  ];
  const saved = (await api("PUT", `/catas/${id}`, { name: "Cata de diciembre", words: WORDS, coffees: all.slice(0, coffees) })).json();

  const join = (name, { code = saved.code, ip = "10.0.0.1" } = {}) =>
    app.inject({ method: "POST", url: `/api/cata/${code}/join`, payload: { name }, remoteAddress: ip });
  const state = (token, v, { code = saved.code, ip = "10.0.0.1" } = {}) =>
    app.inject({
      method: "GET",
      url: `/api/cata/${code}/state${v === undefined ? "" : `?v=${v}`}`,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      remoteAddress: ip,
    });
  const answer = (token, position, payload) =>
    app.inject({ method: "PUT", url: `/api/cata/${saved.code}/answers/${position}`, payload, headers: { authorization: `Bearer ${token}` } });
  return { ...deps, app, api, id, code: saved.code, roomKey: saved.roomKey, join, state, answer };
}

export const opened = async (opts) => {
  const e = await evening(opts);
  assert.equal((await e.api("POST", `/catas/${e.id}/abrir`)).statusCode, 200);
  return e;
};

export const night = async (opts) => {
  const e = await opened({ vocabulary: "rueda", format: "momentos", ...opts });
  const stage = (name) => e.api("POST", `/catas/${e.id}/etapas/${name}`);
  const guestPut = (token, url, payload) =>
    e.app.inject({ method: "PUT", url: `/api/cata/${e.code}${url}`, payload, headers: { authorization: `Bearer ${token}` } });
  const picks = (token, stage, position, words) => guestPut(token, `/momentos/${stage}/${position}`, { words });
  const listo = (token, stage, done = true) => guestPut(token, `/listo/${stage}`, { done });
  return { ...e, stage, picks, listo };
};

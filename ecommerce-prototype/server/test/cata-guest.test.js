import { test } from "node:test";
import assert from "node:assert/strict";
import { makeDeps } from "./helpers.js";
import { buildApp } from "../src/app.js";
import { setOwner } from "../src/auth.js";

const ELEGANTE = "a305c9a3-d55b-48ee-b741-4f6f2f9e8d32";
const EMAIL = "duena@correo.com";
const PASSWORD = "una-clave-larga-123";
const WORDS = ["chocolate", "panela", "miel", "flores", "nueces", "vino"];
const NOTES = "Jazmín y durazno en almíbar";

async function evening({ coffees = 2 } = {}) {
  const deps = makeDeps();
  const app = buildApp({ ...deps, orders: { list: () => [], detail: () => null }, now: deps.clock.now });
  setOwner(deps.db, EMAIL, PASSWORD);
  const login = await app.inject({ method: "POST", url: "/api/equipo/login", payload: { email: EMAIL, password: PASSWORD } });
  const cookie = `${login.cookies[0].name}=${login.cookies[0].value}`;
  const api = (method, url, payload) => app.inject({ method, url: `/api/equipo${url}`, payload, headers: { cookie } });

  const { id } = (await api("POST", "/catas", { name: "Cata de diciembre" })).json();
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
  return { ...deps, app, api, id, code: saved.code, roomKey: saved.roomKey, join, state };
}

const opened = async (opts) => {
  const e = await evening(opts);
  assert.equal((await e.api("POST", `/catas/${e.id}/abrir`)).statusCode, 200);
  return e;
};

test("a draft or unknown code cannot be joined", async () => {
  const e = await evening();
  const early = await e.join("Ana");
  assert.equal(early.statusCode, 409);
  assert.equal(early.json().code, "not_started");
  assert.equal(early.json().error, "Esta cata todavía no empieza.");

  const unknown = await e.join("Ana", { code: "ZZZZZZ" });
  assert.equal(unknown.statusCode, 404);
  assert.equal(unknown.json().code, "not_found");

  const empty = await evening({ coffees: 0 });
  const res = await empty.api("POST", `/catas/${empty.id}/abrir`);
  assert.equal(res.statusCode, 422);
  assert.equal(res.json().code, "no_coffees");
  assert.equal((await empty.api("GET", `/catas/${empty.id}`)).json().status, "borrador");
});

test("opening a cata bumps its version once and locks the draft", async () => {
  const e = await evening();
  const before = (await e.api("GET", `/catas/${e.id}`)).json();
  const res = await e.api("POST", `/catas/${e.id}/abrir`);
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().status, "abierta");
  assert.equal(res.json().version, before.version + 1);

  const again = await e.api("POST", `/catas/${e.id}/abrir`);
  assert.equal(again.statusCode, 200);
  assert.equal(again.json().version, before.version + 1);

  const edit = await e.api("PUT", `/catas/${e.id}`, { name: "Otra", words: WORDS, coffees: [] });
  assert.equal(edit.statusCode, 409);
  assert.equal((await e.api("POST", "/catas/999/abrir")).statusCode, 404);
});

test("joining gives a token and the code is case-insensitive", async () => {
  const e = await opened();
  const res = await e.join("  Ana  ", { code: e.code.toLowerCase() });
  assert.equal(res.statusCode, 201);
  const { token } = res.json();
  assert.ok(token.length >= 32);
  assert.deepEqual(Object.keys(res.json()), ["token"]);

  const { guests } = (await e.api("GET", `/catas/${e.id}`)).json();
  assert.equal(guests.length, 1);
  assert.deepEqual(guests[0], { id: guests[0].id, name: "Ana", done: false });
  const { token_hash } = e.db.prepare("SELECT token_hash FROM cata_guests").get();
  assert.notEqual(token_hash, token);

  for (const name of ["", "   ", "x".repeat(41), 42]) {
    const bad = await e.join(name);
    assert.equal(bad.statusCode, 422, JSON.stringify(name));
    assert.equal(bad.json().code, "invalid_name");
    assert.equal(bad.json().error, "Escribe tu nombre para entrar.");
  }
  assert.equal((await e.join("x".repeat(40))).statusCode, 201);
});

test("state without a token shows only the name and status", async () => {
  const e = await opened();
  const res = await e.state();
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.deepEqual(Object.keys(body).sort(), ["session", "version"]);
  assert.deepEqual(body.session, { name: "Cata de diciembre", status: "abierta" });

  const draft = await evening();
  const early = await draft.state();
  assert.equal(early.statusCode, 200);
  assert.deepEqual(Object.keys(early.json()).sort(), ["session", "version"]);
  assert.deepEqual(early.json().session, { name: "Cata de diciembre", status: "borrador" });
  const unchanged = await draft.state(null, early.json().version);
  assert.equal(unchanged.statusCode, 204);
});

test("an unrevealed coffee has no identity", async () => {
  const e = await opened();
  const { token } = (await e.join("Ana")).json();
  const res = await e.state(token);
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.deepEqual(body.session, { name: "Cata de diciembre", status: "abierta", total: 2, words: WORDS });
  assert.equal(body.current, null);
  assert.equal(body.coffees.length, 2);
  for (const [i, coffee] of body.coffees.entries()) {
    assert.deepEqual(Object.keys(coffee).sort(), ["answers", "position", "state"]);
    assert.deepEqual(coffee, { position: i + 1, state: "pendiente", answers: null });
  }
  const raw = JSON.stringify(body);
  for (const secret of ["Geisha", "el_elegante", ELEGANTE, "Natural", "NATURAL", NOTES, "Lote de prueba", "perezoso"]) {
    assert.ok(!raw.includes(secret), secret);
  }
});

test("an unchanged version answers 204", async () => {
  const e = await opened();
  const { token } = (await e.join("Ana")).json();
  const { version } = (await e.state(token)).json();
  const same = await e.state(token, version);
  assert.equal(same.statusCode, 204);
  assert.equal(same.body, "");

  await e.join("Beto");
  const changed = await e.state(token, version);
  assert.equal(changed.statusCode, 200);
  assert.ok(changed.json().version > version);
});

test("sixty guests from one address can join and the 61st is told it is full", async () => {
  const e = await opened();
  const tokens = [];
  for (let i = 1; i <= 60; i++) {
    const res = await e.join(`Invitado ${i}`);
    assert.equal(res.statusCode, 201);
    tokens.push(res.json().token);
  }
  const full = await e.join("Invitado 61");
  assert.equal(full.statusCode, 409);
  assert.equal(full.json().code, "full");
  assert.equal(full.json().error, "Esta cata ya está llena.");

  // One venue address carries every phone, so polling the state is never rate limited.
  const { version } = (await e.state()).json();
  for (let i = 0; i < 200; i++) {
    const res = await e.state(tokens[i % 60], i % 2 ? version : undefined);
    assert.ok([200, 204].includes(res.statusCode), String(res.statusCode));
  }
});

test("joins are rate limited per address", async () => {
  const e = await opened();
  for (let i = 0; i < 120; i++) await e.join("", { ip: "10.0.0.9" });
  const limited = await e.join("Ana", { ip: "10.0.0.9" });
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.json().code, "rate_limited");
  assert.equal((await e.join("Ana", { ip: "10.0.0.8" })).statusCode, 201);
  e.clock.advance(60_000);
  assert.equal((await e.join("Ana", { ip: "10.0.0.9" })).statusCode, 201);
});

test("a removed guest is told so", async () => {
  const e = await opened();
  const ana = (await e.join("Ana")).json().token;
  const beto = (await e.join("Beto")).json().token;
  const { guests } = (await e.api("GET", `/catas/${e.id}`)).json();
  const anaId = guests.find((g) => g.name === "Ana").id;

  assert.equal((await e.api("DELETE", `/catas/${e.id}/invitados/${anaId}`)).statusCode, 204);
  const gone = await e.state(ana);
  assert.equal(gone.statusCode, 401);
  assert.equal(gone.json().code, "unknown_guest");
  assert.equal(gone.json().error, "Ya no estás en esta cata.");
  assert.equal((await e.state(beto)).statusCode, 200);
  assert.deepEqual((await e.api("GET", `/catas/${e.id}`)).json().guests.map((g) => g.name), ["Beto"]);
  assert.equal((await e.api("DELETE", `/catas/${e.id}/invitados/${anaId}`)).statusCode, 404);
  assert.equal((await e.api("DELETE", `/catas/${e.id}/invitados/abc`)).statusCode, 404);

  assert.equal((await e.state("no-es-un-token")).statusCode, 401);
  const other = await opened();
  assert.equal((await other.state(beto, undefined, { code: other.code })).statusCode, 401);
});

test("a malformed join body answers with a code", async () => {
  const e = await opened();
  const res = await e.app.inject({
    method: "POST",
    url: `/api/cata/${e.code}/join`,
    payload: "{ no es json",
    headers: { "content-type": "application/json" },
  });
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.json(), { error: "La solicitud no es válida.", code: "bad_request" });
});

test("a deleted session answers 404 to its guests", async () => {
  const e = await opened();
  const { token } = (await e.join("Ana")).json();
  assert.equal((await e.api("DELETE", `/catas/${e.id}`)).statusCode, 204);
  const res = await e.state(token);
  assert.equal(res.statusCode, 404);
  assert.equal(res.json().code, "not_found");
});

test("a finished cata takes no new guests and names its coffees", async () => {
  const e = await opened();
  const { token } = (await e.join("Ana")).json();
  e.db.prepare("UPDATE cata_sessions SET status = 'terminada' WHERE id = ?").run(e.id);

  const late = await e.join("Beto");
  assert.equal(late.statusCode, 409);
  assert.equal(late.json().code, "finished");
  const body = (await e.state(token)).json();
  assert.deepEqual(body.coffees[0], {
    position: 1,
    state: "pendiente",
    answers: null,
    identity: { name: "Geisha Feria", contentKey: "el_elegante", process: "Natural", guatesNotes: NOTES },
  });
});

test("current follows the open coffee, then the last revealed one", async () => {
  const e = await opened();
  const { token } = (await e.join("Ana")).json();
  const setState = (position, state) => e.db.prepare("UPDATE cata_coffees SET state = ? WHERE position = ?").run(state, position);

  setState(1, "abierto");
  assert.equal((await e.state(token)).json().current, 1);
  setState(1, "revelado");
  const body = (await e.state(token)).json();
  assert.equal(body.current, 1);
  assert.deepEqual(Object.keys(body.coffees[0]).sort(), ["answers", "group", "identity", "position", "state"]);
  assert.deepEqual(Object.keys(body.coffees[1]).sort(), ["answers", "position", "state"]);
  setState(2, "abierto");
  assert.equal((await e.state(token)).json().current, 2);
});

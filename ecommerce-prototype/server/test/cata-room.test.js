import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeDeps } from "./helpers.js";
import { buildApp, redactUrl } from "../src/app.js";
import { opened } from "./cata-helpers.js";

const NAME = "Ana Lucía";
const TEXT = "Me recuerda a la finca de mi abuela";

const room = (e, { key = e.roomKey, v, code = e.code } = {}) =>
  e.app.inject({
    url: `/api/cata/${code}/room${v === undefined ? "" : `?v=${v}`}`,
    headers: key === null ? {} : { authorization: `Bearer ${key}` },
  });

async function tasting() {
  const e = await opened();
  const { token } = (await e.join(NAME)).json();
  assert.equal((await e.api("POST", `/catas/${e.id}/cafes/1/abrir`)).statusCode, 200);
  const saved = await e.answer(token, 1, { words: ["chocolate"], sweetness: 4, text: TEXT, done: true });
  assert.equal(saved.statusCode, 200);
  return e;
}

const assertHides = (body, secrets) => {
  for (const secret of secrets) assert.ok(!body.includes(secret), secret);
};

test("the room screen needs its key", async () => {
  const e = await opened();
  const unknown = await room(e, { code: "ZZZZZZ" });
  assert.equal(unknown.statusCode, 404);

  const missing = await room(e, { key: null });
  const wrong = await room(e, { key: "otra-clave" });
  for (const res of [missing, wrong]) {
    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.json(), unknown.json());
  }
  assert.equal(unknown.json().code, "not_found");

  const ok = await room(e);
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(ok.json().session, { name: "Cata de diciembre", status: "abierta", total: 2, code: e.code, format: "cafes", stage: null });
  assert.equal(ok.json().current, null);
  assert.equal((await room(e, { v: ok.json().version })).statusCode, 204);
});

test("the room key only opens the feed from the Authorization header", async () => {
  const e = await opened();
  const inQuery = await e.app.inject(`/api/cata/${e.code}/room?k=${encodeURIComponent(e.roomKey)}`);
  assert.equal(inQuery.statusCode, 404);
  assert.deepEqual(inQuery.json(), (await room(e, { key: "otra-clave" })).json());
  assert.equal((await room(e)).statusCode, 200);
});

test("the room never learns an unrevealed coffee", async () => {
  const e = await tasting();
  const res = await room(e);
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.deepEqual(body.current, { position: 1, state: "abierto", done: 1 });
  assert.equal(body.reveal, null);
  assert.equal(body.guests, 1);
  assertHides(res.body, ["Geisha", "el_elegante", NAME, TEXT]);
});

test("after the reveal the room gets identity and group, no names", async () => {
  const e = await tasting();
  assert.equal((await e.api("POST", `/catas/${e.id}/cafes/1/revelar`)).statusCode, 200);
  const res = await room(e);
  const { current, reveal } = res.json();
  assert.equal(current.state, "revelado");
  assert.equal(reveal.position, 1);
  assert.equal(reveal.identity.name, "Geisha Feria");
  assert.equal(reveal.group.people, 1);
  assertHides(res.body, [NAME, TEXT]);

  assert.equal((await e.api("POST", `/catas/${e.id}/cafes/2/abrir`)).statusCode, 200);
  const next = (await room(e)).json();
  assert.deepEqual(next.current, { position: 2, state: "abierto", done: 0 });
  assert.equal(next.reveal, null);
});

test("during the pause the room gets the group and still no identity", async () => {
  const e = await tasting();
  assert.equal((await e.api("POST", `/catas/${e.id}/cafes/1/recuento`)).statusCode, 200);
  const res = await room(e);
  const body = res.json();
  assert.equal(body.current.state, "recuento");
  assert.equal(body.count.position, 1);
  assert.equal(body.count.group.people, 1);
  assert.equal(body.reveal, null);
  assertHides(res.body, ["Geisha", "el_elegante", NAME, TEXT]);

  assert.equal((await e.api("POST", `/catas/${e.id}/cafes/1/revelar`)).statusCode, 200);
  const after = (await room(e)).json();
  assert.equal(after.count, null);
  assert.equal(after.reveal.identity.name, "Geisha Feria");
});

test("a finished cata sends its finale to guests and to the room", async () => {
  const e = await tasting();
  const { token } = (await e.join("Beto")).json();
  assert.equal("finale" in (await room(e)).json(), false);
  assert.equal("finale" in (await e.state(token)).json(), false);
  assert.equal((await e.answer(token, 1, { liking: 5 })).statusCode, 200);

  assert.equal((await e.api("POST", `/catas/${e.id}/cafes/1/revelar`)).statusCode, 200);
  assert.equal((await e.api("POST", `/catas/${e.id}/terminar`)).statusCode, 200);
  const res = await room(e);
  for (const body of [res.json(), (await e.state(token)).json()]) {
    assert.equal(body.finale.favourite.length, 1);
    assert.equal(body.finale.favourite[0].identity.name, "Geisha Feria");
    assert.deepEqual(body.finale.word, { word: "chocolate", count: 1 });
  }
  assertHides(res.body, [NAME, TEXT]);
});

test("the room's feed for a cata finished before any reveal has an empty finale and no identity", async () => {
  const e = await tasting();
  assert.equal((await e.api("POST", `/catas/${e.id}/terminar`)).statusCode, 200);
  const res = await room(e);
  const body = res.json();
  assert.equal(body.session.status, "terminada");
  assert.deepEqual(body.finale, { favourite: [], word: null, surprises: [] });
  assert.equal(body.reveal, null);
  assertHides(res.body, [NAME, TEXT]);
});

test("a deleted session answers 404 to the room", async () => {
  const e = await opened();
  assert.equal((await room(e)).statusCode, 200);
  assert.equal((await e.api("DELETE", `/catas/${e.id}`)).statusCode, 204);
  const res = await room(e);
  assert.equal(res.statusCode, 404);
  assert.equal(res.json().code, "not_found");
});

test("the key is kept out of the access log", () => {
  assert.equal(redactUrl("/api/cata/ABC234/room?k=secret&v=3"), "/api/cata/ABC234/room?k=[oculto]&v=3");
  assert.equal(redactUrl("/api/orders/WEB-1001?t=abc123"), "/api/orders/WEB-1001?t=[oculto]");
});

test("an encoded parameter name does not slip the key or token into the log", () => {
  const room = redactUrl("/api/cata/ABC234/room?%6b=secret&v=3");
  assert.ok(!room.includes("secret"), room);
  assert.ok(room.includes("v=3"), room);
  assert.ok(!redactUrl("/pedido/confirmacion?%74=tok&x=1").includes("tok"));
  let malformed;
  assert.doesNotThrow(() => (malformed = redactUrl("/x?%zz=1&k=secret")));
  assert.ok(!malformed.includes("secret"), malformed);
});

test("the cata page is served for guests and the room, noindex", async () => {
  const dist = mkdtempSync(join(tmpdir(), "guates-cata-"));
  const html = "<!doctype html><title>Cata</title>";
  writeFileSync(join(dist, "index.html"), "<!doctype html><title>Guates</title>");
  writeFileSync(join(dist, "cata.html"), html);
  const app = buildApp(makeDeps({ config: { distDir: dist } }));
  try {
    for (const url of ["/cata", "/cata/ABC234", "/cata/ABC234/pantalla"]) {
      const res = await app.inject(url);
      assert.equal(res.statusCode, 200, url);
      assert.equal(res.body, html, url);
      assert.equal(res.headers["x-robots-tag"], "noindex", url);
    }
    assert.equal((await app.inject("/cata.html")).headers["x-robots-tag"], "noindex");
  } finally {
    await app.close();
    rmSync(dist, { recursive: true, force: true });
  }

  const bare = buildApp(makeDeps({ config: { distDir: "/nonexistent-dist" } }));
  assert.equal((await bare.inject("/cata/ABC234")).statusCode, 404);
  await bare.close();
});

test("polls stay out of the request log; other cata requests are still logged", async () => {
  const lines = [];
  const deps = makeDeps();
  const app = buildApp({ ...deps, orders: { list: () => [], detail: () => null }, now: deps.clock.now, logger: { level: "info", stream: { write: (line) => lines.push(JSON.parse(line)) } } });
  await app.inject("/api/cata/ZZZZZZ/state");
  await app.inject("/api/cata/ZZZZZZ/room");
  await app.inject("/api/equipo/catas/1");
  assert.deepEqual(lines.filter((l) => l.msg === "incoming request"), []);
  await app.inject({ method: "POST", url: "/api/cata/ZZZZZZ/join", payload: { name: "Ana" } });
  assert.equal(lines.filter((l) => l.msg === "incoming request").length, 1);
});

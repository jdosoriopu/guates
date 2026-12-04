import { test } from "node:test";
import assert from "node:assert/strict";
import { createCata } from "../src/cata.js";
import { evening, opened, night } from "./cata-helpers.js";
import { makeDeps } from "./helpers.js";

const STAGES = ["fragancia", "aroma", "caliente", "tibio", "frio", "cierre", "resultados"];
const detailOf = async (e) => (await e.api("GET", `/catas/${e.id}`)).json();
const room = (e) => e.app.inject({ url: `/api/cata/${e.code}/room`, headers: { authorization: `Bearer ${e.roomKey}` } });

test("a new cata runs by moments; a test server can still ask for the old format", async () => {
  const n = await night();
  const fresh = await detailOf(n);
  assert.equal(fresh.format, "momentos");
  assert.equal(fresh.stage, null);
  assert.equal(fresh.vocabulary, "rueda");

  const e = await evening();
  assert.equal((await detailOf(e)).format, "cafes");

  const { db, catalog, clock } = makeDeps();
  const cata = createCata({ db, catalog, now: clock.now });
  assert.equal(cata.create({ name: "x", format: "cafes" }).format, "momentos");

  const copy = await e.api("POST", `/catas/${e.id}/duplicar`);
  assert.equal(copy.statusCode, 201);
  assert.equal(copy.json().format, "momentos");
});

test("stages advance one at a time and a repeated tap does nothing", async () => {
  const n = await night();
  const early = await n.stage("aroma");
  assert.equal(early.statusCode, 409);
  assert.equal(early.json().code, "out_of_order");

  const before = (await detailOf(n)).version;
  const first = await n.stage("fragancia");
  assert.equal(first.statusCode, 200);
  assert.equal(first.json().stage, "fragancia");
  assert.equal(first.json().version, before + 1);

  const again = await n.stage("fragancia");
  assert.equal(again.statusCode, 200);
  assert.equal(again.json().stage, "fragancia");
  assert.equal(again.json().version, before + 1);

  for (const name of STAGES.slice(1)) {
    const res = await n.stage(name);
    assert.equal(res.statusCode, 200, name);
    assert.equal(res.json().stage, name);
    if (name === "aroma") {
      const back = await n.stage("fragancia");
      assert.equal(back.statusCode, 409);
      assert.equal(back.json().code, "out_of_order");
    }
  }
  assert.equal((await detailOf(n)).stage, "resultados");

  const unknown = await n.stage("merienda");
  assert.equal(unknown.statusCode, 404);
  assert.equal(unknown.json().code, "not_found");
});

test("a draft or finished cata has no stages, and an old-format cata refuses them", async () => {
  const draft = await evening({ vocabulary: "rueda", format: "momentos" });
  const toStage = (e) => e.api("POST", `/catas/${e.id}/etapas/fragancia`);
  const d = await toStage(draft);
  assert.equal(d.statusCode, 409);
  assert.equal(d.json().code, "not_started");

  const done = await night();
  assert.equal((await done.api("POST", `/catas/${done.id}/terminar`)).statusCode, 200);
  const f = await done.stage("fragancia");
  assert.equal(f.statusCode, 409);
  assert.equal(f.json().code, "finished");

  const old = await opened();
  const w = await toStage(old);
  assert.equal(w.statusCode, 409);
  assert.equal(w.json().code, "wrong_format");
});

test("a cata by moments never opens a single coffee", async () => {
  const n = await night();
  const res = await n.api("POST", `/catas/${n.id}/cafes/1/abrir`);
  assert.equal(res.statusCode, 409);
  assert.equal(res.json().code, "wrong_format");
});

test("guest and room state carry the format and the stage", async () => {
  const n = await night();
  const { token } = (await n.join("Ana")).json();
  assert.equal((await n.stage("fragancia")).statusCode, 200);

  const guest = (await n.state(token)).json();
  assert.equal(guest.session.format, "momentos");
  assert.equal(guest.session.stage, "fragancia");

  const r = (await room(n)).json();
  assert.equal(r.session.format, "momentos");
  assert.equal(r.session.stage, "fragancia");
  assert.equal(r.current, null);
});

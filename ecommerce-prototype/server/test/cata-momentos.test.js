import { test } from "node:test";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { createCata, groupPicture } from "../src/cata.js";
import { mergedRows, momentLayers, surpriseMoments } from "../src/cata-moments.js";
import { evening, opened, night } from "./cata-helpers.js";
import { makeDeps } from "./helpers.js";
import { openDb } from "../src/db.js";

const STAGES = ["fragancia", "aroma", "caliente", "frio", "cierre", "resultados"];
const MOMENTS = ["fragancia", "aroma", "caliente", "frio"];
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

const MORA = "afrutado/bayas/mora";
const NAMES = ["Geisha Feria", "Lote de prueba"];
const versionOf = async (e) => (await detailOf(e)).version;
const throughTo = async (e, last) => {
  for (const name of STAGES.slice(0, STAGES.indexOf(last) + 1)) assert.equal((await e.stage(name)).statusCode, 200, name);
};
const refused = (res, status, code) => {
  assert.equal(res.statusCode, status);
  assert.equal(res.json().code, code);
};

test("picks are saved for the current moment only", async () => {
  const n = await night();
  const { token } = (await n.join("Ana")).json();
  refused(await n.picks(token, "fragancia", 1, [MORA]), 409, "not_open");

  await n.stage("fragancia");
  const ok = await n.picks(token, "fragancia", 1, [MORA]);
  assert.equal(ok.statusCode, 200);
  assert.equal(typeof ok.json().savedAt, "string");
  refused(await n.picks(token, "aroma", 1, [MORA]), 409, "not_open");

  await n.stage("aroma");
  refused(await n.picks(token, "fragancia", 1, [MORA]), 409, "locked");
  refused(await n.picks(token, "cierre", 1, [MORA]), 404, "not_found");
  refused(await n.picks(token, "merienda", 1, [MORA]), 404, "not_found");
  refused(await n.picks(token, "aroma", 9, [MORA]), 404, "not_found");
});

test("picks must be wheel ids, at most 40, and replace what was there", async () => {
  const n = await night();
  const { token } = (await n.join("Ana")).json();
  await n.stage("fragancia");
  refused(await n.picks(token, "fragancia", 1, ["chocolate"]), 422, "invalid_answers");
  const { ENTRIES } = await import("../src/cata-wheel.js");
  const ids = [...ENTRIES.keys()];
  refused(await n.picks(token, "fragancia", 1, ids.slice(0, 41)), 422, "invalid_answers");

  assert.equal((await n.picks(token, "fragancia", 1, [MORA, MORA, "afrutado"])).statusCode, 200);
  assert.deepEqual((await n.state(token)).json().coffees[0].moments, { fragancia: [MORA, "afrutado"] });

  assert.equal((await n.picks(token, "fragancia", 1, [])).statusCode, 200);
  assert.deepEqual((await n.state(token)).json().coffees[0].moments.fragancia, []);
});

test("the cierre takes the scales, the liking and the text, and nothing before it", async () => {
  const n = await night();
  const { token } = (await n.join("Ana")).json();
  await throughTo(n, "frio");
  refused(await n.answer(token, 1, { liking: 4 }), 409, "not_open");

  await n.stage("cierre");
  const ok = await n.answer(token, 1, { liking: 4, sweetness: 3, text: "Suave", words: [MORA], done: true });
  assert.equal(ok.statusCode, 200);
  const answers = (await n.state(token)).json().coffees[0].answers;
  assert.deepEqual(answers.words, []);
  assert.equal(answers.liking, 4);
  assert.equal(answers.sweetness, 3);
  assert.equal(answers.text, "Suave");
  assert.equal(answers.done, false);

  for (const ignored of [{ words: ["chocolate"] }, { words: "mora" }, { done: "yes" }]) {
    const res = await n.answer(token, 2, { liking: 2, ...ignored });
    assert.equal(res.statusCode, 200, JSON.stringify(ignored));
    const saved = (await n.state(token)).json().coffees[1].answers;
    assert.equal(saved.liking, 2);
    assert.deepEqual(saved.words, []);
    assert.equal(saved.done, false);
  }

  await n.stage("resultados");
  refused(await n.answer(token, 1, { liking: 5 }), 409, "locked");
});

test("listo is per guest and stage and moves the version", async () => {
  const n = await night();
  const { token } = (await n.join("Ana")).json();
  await n.stage("fragancia");
  refused(await n.listo(token, "aroma"), 409, "not_open");

  const v0 = await versionOf(n);
  const first = await n.listo(token, "fragancia");
  assert.equal(first.statusCode, 200);
  assert.deepEqual(first.json(), { done: true });
  assert.equal(await versionOf(n), v0 + 1);
  assert.equal((await room(n)).json().stageDone, 1);
  const marked = await detailOf(n);
  assert.equal(marked.stageDone, 1);
  assert.equal(marked.guests[0].done, true);
  assert.deepEqual((await n.state(token)).json().done, ["fragancia"]);

  assert.equal((await n.listo(token, "fragancia")).statusCode, 200);
  assert.equal(await versionOf(n), v0 + 1);

  const undo = await n.listo(token, "fragancia", false);
  assert.deepEqual(undo.json(), { done: false });
  assert.equal(await versionOf(n), v0 + 2);
  assert.equal((await room(n)).json().stageDone, 0);
  assert.equal((await detailOf(n)).guests[0].done, false);

  await n.listo(token, "fragancia");
  await n.stage("aroma");
  assert.equal((await room(n)).json().stageDone, 0);
  assert.equal((await detailOf(n)).stageDone, 0);
  assert.equal((await detailOf(n)).guests[0].done, false);
});

test("a guest reads back their own picks and nobody else's", async () => {
  const n = await night();
  const ana = (await n.join("Ana")).json().token;
  const beto = (await n.join("Beto")).json().token;
  await n.stage("fragancia");
  await n.picks(ana, "fragancia", 1, [MORA]);
  await n.picks(beto, "fragancia", 1, ["floral"]);
  await n.listo(ana, "fragancia");

  const a = (await n.state(ana)).json();
  const b = (await n.state(beto)).json();
  assert.deepEqual(a.coffees[0].moments, { fragancia: [MORA] });
  assert.deepEqual(b.coffees[0].moments, { fragancia: ["floral"] });
  assert.deepEqual(a.coffees[1].moments, {});
  assert.deepEqual(a.done, ["fragancia"]);
  assert.deepEqual(b.done, []);
});

test("a late guest starts at the current stage with nothing behind them", async () => {
  const n = await night();
  const early = (await n.join("Ana")).json().token;
  await n.stage("fragancia");
  await n.picks(early, "fragancia", 1, [MORA]);
  await n.listo(early, "fragancia");
  await throughTo(n, "cierre");

  const late = (await n.join("Carla")).json().token;
  const s = (await n.state(late)).json();
  assert.equal(s.session.stage, "cierre");
  for (const c of s.coffees) {
    assert.deepEqual(c.moments, {});
    assert.equal(c.answers, null);
  }
  assert.deepEqual(s.done, []);
  assert.equal((await n.answer(late, 1, { liking: 3 })).statusCode, 200);
});

test("removing a guest removes their picks and their listo", async () => {
  const n = await night();
  const { token } = (await n.join("Ana")).json();
  await n.stage("fragancia");
  await n.picks(token, "fragancia", 1, [MORA]);
  await n.listo(token, "fragancia");
  assert.equal((await room(n)).json().stageDone, 1);

  const guestId = (await detailOf(n)).guests[0].id;
  assert.equal((await n.api("DELETE", `/catas/${n.id}/invitados/${guestId}`)).statusCode, 204);
  assert.equal(n.db.prepare("SELECT count(*) AS n FROM cata_moment_answers").get().n, 0);
  assert.equal(n.db.prepare("SELECT count(*) AS n FROM cata_stage_done").get().n, 0);
  assert.equal((await room(n)).json().stageDone, 0);
});

test("no word reaches a phone or the room during the stages", async () => {
  const n = await night();
  const { token } = (await n.join("Ana")).json();
  for (const name of STAGES) {
    assert.equal((await n.stage(name)).statusCode, 200, name);
    if (name !== "cierre" && name !== "resultados") {
      assert.equal((await n.picks(token, name, 1, [MORA, "floral"])).statusCode, 200);
      assert.equal((await n.picks(token, name, 2, ["dulce"])).statusCode, 200);
    }
    if (name === "cierre") assert.equal((await n.answer(token, 1, { liking: 4, text: "Rico" })).statusCode, 200);

    for (const c of (await n.state(token)).json().coffees) {
      assert.equal("group" in c, false, name);
      assert.equal("identity" in c, false, name);
    }
    const r = await room(n);
    assert.equal(r.json().count, null, name);
    assert.equal(r.json().reveal, null, name);
    for (const leak of [MORA, "floral", "dulce", ...NAMES]) assert.equal(r.body.includes(leak), false, `${name}: ${leak}`);
  }
});

const FRESA = "afrutado/bayas/fresa";
const FRAMBUESA = "afrutado/bayas/frambuesa";
const MIEL = "dulce/azucar-morena/miel";
const ZORRILLO = "otros/quimico/zorrillo";
const pick = (guestId, moment, ...words) => ({ guestId, moment, words });
const closingRow = (guestId, scales = {}) => ({ guestId, words: [], sweetness: null, acidity: null, body: null, liking: null, text: "", done: false, ...scales });
const recount = (e, position) => e.api("POST", `/catas/${e.id}/cafes/${position}/recuento`);
const revealAt = (e, position) => e.api("POST", `/catas/${e.id}/cafes/${position}/revelar`);
const guests = async (e, count) => {
  const tokens = [];
  for (let i = 0; i < count; i++) tokens.push((await e.join(`Invitado ${i + 1}`)).json().token);
  return tokens;
};
// Walks every stage, letting `during(stage)` save what each stage takes.
const runStages = async (e, during = async () => {}, last = "resultados") => {
  for (const name of STAGES.slice(0, STAGES.indexOf(last) + 1)) {
    assert.equal((await e.stage(name)).statusCode, 200, name);
    await during(name);
  }
};

test("a word picked in three moments counts once for the coffee", () => {
  const picks = [pick(1, "fragancia", MORA), pick(1, "caliente", MORA), pick(1, "frio", MORA), pick(2, "aroma", MORA)];
  const rows = mergedRows(picks, []);
  assert.equal(rows.length, 2);
  const picture = groupPicture(rows, [], "rueda");
  assert.deepEqual(picture.words.find((w) => w.word === MORA), { word: MORA, count: 2 });
});

test("each moment counts a guest once per family and ranks its words", () => {
  const layers = momentLayers([pick(1, "caliente", MORA, FRESA), pick(2, "caliente", MORA), pick(3, "caliente", MIEL)]);
  assert.deepEqual(layers.map((l) => l.moment), MOMENTS);
  const caliente = layers.find((l) => l.moment === "caliente");
  assert.equal(caliente.people, 3);
  assert.equal(caliente.families[0].id, "afrutado");
  assert.equal(caliente.families[0].count, 2);
  assert.deepEqual(caliente.families[0].words[0], { id: MORA, count: 2 });
  assert.equal(caliente.families[1].id, "dulce");
  assert.equal(caliente.families[1].count, 1);
  assert.deepEqual(layers.find((l) => l.moment === "aroma"), { moment: "aroma", people: 0, families: [] });
});

test("a guest who only answered the cierre still counts as a person", () => {
  const rows = mergedRows([], [closingRow(7, { liking: 4 })]);
  assert.equal(rows.length, 1);
  const picture = groupPicture(rows, [], "rueda");
  assert.equal(picture.people, 1);
  assert.equal(picture.liking, 4);
});

test("a surprise carries the first moment it appeared in", async () => {
  const n = await night();
  const [a, b, c] = await guests(n, 3);
  await runStages(n, async (stage) => {
    if (stage === "fragancia") {
      await n.picks(a, stage, 1, [MORA]);
      await n.picks(b, stage, 1, [MORA]);
    }
    if (stage === "caliente" || stage === "frio") await n.picks(c, stage, 1, [ZORRILLO]);
  });
  assert.equal((await recount(n, 1)).statusCode, 200);
  const { group } = (await detailOf(n)).coffees[0];
  assert.ok(group.surprises.includes(ZORRILLO));
  assert.equal(group.surpriseMoments[ZORRILLO], "caliente");
  assert.deepEqual(surpriseMoments([pick(3, "frio", ZORRILLO), pick(3, "caliente", ZORRILLO)], [ZORRILLO]), { [ZORRILLO]: "caliente" });
});

test("one mora among frambuesas is not a surprise even across moments", () => {
  const picture = groupPicture(mergedRows([pick(1, "fragancia", MORA), pick(2, "frio", FRAMBUESA), pick(3, "frio", FRAMBUESA)], []), [], "rueda");
  assert.equal(picture.surprises.includes(MORA), false);
});

test("results come one coffee at a time, in order, and only at resultados", async () => {
  const n = await night();
  await runStages(n, async () => {}, "cierre");
  refused(await recount(n, 1), 409, "not_open");

  await n.stage("resultados");
  refused(await recount(n, 2), 409, "out_of_order");
  assert.equal((await recount(n, 1)).statusCode, 200);
  refused(await revealAt(n, 2), 409, "not_open");
  assert.equal((await revealAt(n, 1)).statusCode, 200);
  assert.equal((await recount(n, 2)).statusCode, 200);
});

test("the recount shows the picture without the identity, the reveal adds it", async () => {
  const n = await night();
  const [token] = await guests(n, 1);
  await runStages(n, async (stage) => {
    if (stage === "fragancia") await n.picks(token, stage, 1, [MORA]);
  });
  assert.equal((await recount(n, 1)).statusCode, 200);

  const [first, second] = (await n.state(token)).json().coffees;
  assert.equal(first.group.moments.length, MOMENTS.length);
  assert.equal("identity" in first, false);
  assert.equal("group" in second, false);
  assert.equal("identity" in second, false);
  const counted = (await room(n)).json();
  assert.equal(counted.count.group.moments.length, MOMENTS.length);

  assert.equal((await revealAt(n, 1)).statusCode, 200);
  assert.equal((await n.state(token)).json().coffees[0].identity.name, NAMES[0]);
  assert.equal((await room(n)).json().reveal.identity.name, NAMES[0]);
});

test("a coffee nobody noted and a room of two", async () => {
  const n = await night();
  await runStages(n);
  assert.equal((await recount(n, 1)).statusCode, 200);
  const empty = (await detailOf(n)).coffees[0].group;
  assert.equal(empty.people, 0);
  for (const layer of empty.moments) assert.equal(layer.people, 0, layer.moment);
  assert.deepEqual(empty.surprises, []);

  const two = await night();
  const [a, b] = await guests(two, 2);
  await runStages(two, async (stage) => {
    if (stage === "fragancia") {
      await two.picks(a, stage, 1, [MORA]);
      await two.picks(b, stage, 1, [ZORRILLO]);
    }
  });
  assert.equal((await recount(two, 1)).statusCode, 200);
  assert.deepEqual((await detailOf(two)).coffees[0].group.surprises, []);
});

test("finishing before the results keeps every coffee without a group picture", async () => {
  const n = await night();
  const [token] = await guests(n, 1);
  await runStages(n, async (stage) => {
    if (stage === "fragancia") await n.picks(token, stage, 1, [MORA]);
  }, "frio");
  const done = await n.api("POST", `/catas/${n.id}/terminar`);
  assert.equal(done.json().status, "terminada");

  const s = (await n.state(token)).json();
  for (const c of s.coffees) {
    assert.ok(c.identity, `${c.position} identity`);
    assert.equal("group" in c, false);
  }
  assert.deepEqual(s.coffees[0].moments, { fragancia: [MORA] });
  assert.deepEqual(s.finale.favourite, []);
});

test("the night's favourite comes from the cierre", async () => {
  const n = await night();
  const [token] = await guests(n, 1);
  await runStages(n, async (stage) => {
    if (stage === "cierre") {
      await n.answer(token, 1, { liking: 5 });
      await n.answer(token, 2, { liking: 3 });
    }
  });
  for (const position of [1, 2]) {
    assert.equal((await recount(n, position)).statusCode, 200);
    assert.equal((await revealAt(n, position)).statusCode, 200);
  }
  assert.equal((await n.api("POST", `/catas/${n.id}/terminar`)).statusCode, 200);
  const { finale } = (await n.state(token)).json();
  assert.equal(finale.favourite[0].position, 1);
});

const ROASTED = "tostado";
const NUTTY = "nueces-y-cacao/cacao/chocolate";
test("one host and three guests through a whole night by moments", async () => {
  const { ENTRIES } = await import("../src/cata-wheel.js");
  const quotedIds = [...ENTRIES.keys()].map((id) => `"${id}"`);
  const n = await night();
  const [a, b] = await guests(n, 2);
  const tokens = [a, b];
  const blind = async (when) => {
    for (const token of tokens) {
      for (const c of (await n.state(token)).json().coffees) {
        assert.equal("group" in c, false, `${when}: group`);
        assert.equal("identity" in c, false, `${when}: identity`);
      }
    }
    const r = await room(n);
    assert.equal(r.statusCode, 200, when);
    assert.equal(r.json().count, null, when);
    assert.equal(r.json().reveal, null, when);
    for (const leak of [...quotedIds, ...NAMES]) assert.equal(r.body.includes(leak), false, `${when}: ${leak}`);
  };

  // Café 1 gathers mora from everyone, a family per moment, and one zorrillo from the guest who came late.
  const plan = {
    fragancia: { [a]: [[1, [MIEL]], [2, [NUTTY]]], [b]: [[1, [MIEL, MORA]]] },
    aroma: { [a]: [[1, [FRESA]]], [b]: [[1, [MORA]], [2, [NUTTY]]] },
    caliente: { [a]: [[1, [MORA]]], [b]: [[1, [MORA, ROASTED]]], late: [[1, [MORA]], [2, [ROASTED]]] },
    frio: { [a]: [[1, [MORA]]], [b]: [[1, [MORA]]], late: [[1, [ZORRILLO, MORA]]] },
  };
  await blind("open, no stage");
  for (const stage of STAGES) {
    assert.equal((await n.stage(stage)).statusCode, 200, stage);
    await blind(`${stage} entered`);
    if (stage === "caliente") {
      const late = (await n.join("Carla")).json().token;
      tokens.push(late);
      for (const key of ["caliente", "frio"]) {
        plan[key][late] = plan[key].late;
        delete plan[key].late;
      }
      await blind("late join");
    }
    if (plan[stage]) {
      for (const [token, saves] of Object.entries(plan[stage])) {
        for (const [position, words] of saves) assert.equal((await n.picks(token, stage, position, words)).statusCode, 200, `${stage} ${position}`);
      }
    }
    if (stage === "cierre") {
      const scores = [
        [5, 2],
        [4, 3],
        [5, 1],
      ];
      for (const [i, token] of tokens.entries()) {
        assert.equal((await n.answer(token, 1, { liking: scores[i][0], sweetness: 4 })).statusCode, 200);
        assert.equal((await n.answer(token, 2, { liking: scores[i][1], acidity: 2 })).statusCode, 200);
      }
    }
    if (stage !== "resultados") {
      for (const token of tokens) assert.equal((await n.listo(token, stage)).statusCode, 200, `${stage} listo`);
      assert.equal((await room(n)).json().stageDone, tokens.length, stage);
    }
    await blind(`${stage} noted`);
  }

  assert.equal((await recount(n, 1)).statusCode, 200);
  const counted = (await n.state(a)).json().coffees;
  assert.equal("identity" in counted[0], false);
  assert.equal("group" in counted[1], false);
  const group = counted[0].group;
  assert.deepEqual(group.moments.map((l) => l.people), [2, 2, 3, 3]);
  assert.equal(group.people, 3);
  assert.deepEqual(group.words.find((w) => w.word === MORA), { word: MORA, count: 3 });
  assert.ok(group.surprises.includes(ZORRILLO));
  assert.equal(group.surpriseMoments[ZORRILLO], "frio");
  assert.equal((await room(n)).json().count.group.moments.length, MOMENTS.length);
  assert.equal((await room(n)).body.includes(NAMES[0]), false);

  assert.equal((await revealAt(n, 1)).statusCode, 200);
  assert.equal((await n.state(b)).json().coffees[0].identity.name, NAMES[0]);
  assert.equal("identity" in (await n.state(b)).json().coffees[1], false);
  assert.equal((await recount(n, 2)).statusCode, 200);
  assert.deepEqual((await detailOf(n)).coffees[1].group.moments.map((l) => l.people), [1, 1, 1, 0]);
  assert.equal((await revealAt(n, 2)).statusCode, 200);
  assert.equal((await n.api("POST", `/catas/${n.id}/terminar`)).json().status, "terminada");

  for (const body of [(await n.state(tokens[2])).json(), (await room(n)).json()]) {
    const { finale } = body;
    assert.deepEqual(
      finale.favourite.map((f) => [f.position, f.identity.name]),
      [[1, NAMES[0]]],
    );
    assert.equal(finale.family.id, "afrutado");
    assert.equal(finale.family.word, MORA);
    assert.ok(finale.surprises.includes(ZORRILLO));
  }
});

test("an old-format evening still runs end to end", async () => {
  const e = await opened();
  const tokens = [(await e.join("Ana")).json().token, (await e.join("Beto")).json().token];
  for (const position of [1, 2]) {
    assert.equal((await e.api("POST", `/catas/${e.id}/cafes/${position}/abrir`)).statusCode, 200);
    for (const [i, token] of tokens.entries()) {
      const liking = position === 1 ? 5 - i : 2;
      assert.equal((await e.answer(token, position, { words: ["chocolate"], liking, done: true })).statusCode, 200);
    }
    assert.equal((await recount(e, position)).statusCode, 200);
    assert.equal((await e.state(tokens[0])).json().coffees[position - 1].group.people, 2);
    assert.equal((await revealAt(e, position)).statusCode, 200);
  }
  assert.equal((await e.api("POST", `/catas/${e.id}/terminar`)).statusCode, 200);
  const { finale, session } = (await e.state(tokens[1])).json();
  assert.equal(session.format, "cafes");
  assert.equal(finale.favourite[0].identity.name, NAMES[0]);
  assert.deepEqual(finale.word, { word: "chocolate", count: 4 });
});

test("tibio is no longer a stage", async () => {
  const n = await night();
  const [a] = await guests(n, 1);
  for (const stage of ["fragancia", "aroma", "caliente"]) assert.equal((await n.stage(stage)).statusCode, 200);
  assert.equal((await n.stage("tibio")).statusCode, (await n.stage("nada")).statusCode);
  assert.equal((await n.picks(a, "tibio", 1, [MORA])).statusCode, (await n.picks(a, "nada", 1, [MORA])).statusCode);
  assert.equal((await n.listo(a, "tibio")).statusCode, (await n.listo(a, "nada")).statusCode);
  assert.equal((await n.stage("frio")).statusCode, 200);
  assert.equal((await n.stage("cierre")).statusCode, 200);
});

test("stored tibio data is folded into frío when the database opens", () => {
  const dir = mkdtempSync(join(tmpdir(), "guates-tibio-"));
  const path = join(dir, "test.db");
  try {
    let db = openDb(path);
    const at = "2026-12-04T20:00:00.000Z";
    const sessionId = db
      .prepare(
        `INSERT INTO cata_sessions (code, room_key, name, status, words, version, created_at, updated_at, vocabulary, format, stage)
         VALUES ('TIBIO1', 'llave', 'Cata vieja', 'abierta', '[]', 1, ?, ?, 'rueda', 'momentos', 'tibio')`,
      )
      .run(at, at).lastInsertRowid;
    const coffeeId = db
      .prepare("INSERT INTO cata_coffees (session_id, position, source, name, state) VALUES (?, 1, 'otro', 'Lote', 'cerrado')")
      .run(sessionId).lastInsertRowid;
    const guest = (name) =>
      db.prepare("INSERT INTO cata_guests (session_id, name, token_hash, joined_at) VALUES (?, ?, ?, ?)").run(sessionId, name, `hash-${name}`, at).lastInsertRowid;
    const A = guest("Ana");
    const B = guest("Beto");
    const save = (guestId, moment, words) =>
      db
        .prepare("INSERT INTO cata_moment_answers (guest_id, coffee_id, moment, words, updated_at) VALUES (?, ?, ?, ?, ?)")
        .run(guestId, coffeeId, moment, JSON.stringify(words), at);
    save(A, "tibio", [MORA, FRESA]);
    save(A, "frio", [MORA, MIEL]);
    save(B, "tibio", [ZORRILLO]);
    db.prepare("INSERT INTO cata_stage_done (guest_id, stage) VALUES (?, 'tibio')").run(A);
    const version = db.prepare("PRAGMA user_version").get().user_version;
    const versionOf = (id) => db.prepare("SELECT version FROM cata_sessions WHERE id = ?").get(id).version;
    const parked = (code, stage, v) =>
      db
        .prepare(
          `INSERT INTO cata_sessions (code, room_key, name, status, words, version, created_at, updated_at, vocabulary, format, stage)
           VALUES (?, 'llave', 'Cata', 'abierta', '[]', ?, ?, ?, 'rueda', 'momentos', ?)`,
        )
        .run(code, v, at, at, stage).lastInsertRowid;
    const answersOnly = parked("TIBIO2", "frio", 4);
    const answersOnlyGuest = db
      .prepare("INSERT INTO cata_guests (session_id, name, token_hash, joined_at) VALUES (?, 'Caro', 'hash-caro', ?)")
      .run(answersOnly, at).lastInsertRowid;
    const answersOnlyCoffee = db
      .prepare("INSERT INTO cata_coffees (session_id, position, source, name, state) VALUES (?, 1, 'otro', 'Lote', 'cerrado')")
      .run(answersOnly).lastInsertRowid;
    db.prepare("INSERT INTO cata_moment_answers (guest_id, coffee_id, moment, words, updated_at) VALUES (?, ?, 'tibio', ?, ?)").run(
      answersOnlyGuest,
      answersOnlyCoffee,
      JSON.stringify([MIEL]),
      at,
    );
    const doneOnly = parked("TIBIO3", "caliente", 6);
    const doneOnlyGuest = db
      .prepare("INSERT INTO cata_guests (session_id, name, token_hash, joined_at) VALUES (?, 'Dani', 'hash-dani', ?)")
      .run(doneOnly, at).lastInsertRowid;
    db.prepare("INSERT INTO cata_stage_done (guest_id, stage) VALUES (?, 'tibio')").run(doneOnlyGuest);
    const untouched = parked("SINTIB", "frio", 5);
    const before = { tibio: versionOf(sessionId), answersOnly: versionOf(answersOnly), doneOnly: versionOf(doneOnly), untouched: versionOf(untouched) };
    db.exec(`PRAGMA user_version = ${version - 1}`);
    db.close();

    const check = () => {
      const session = db.prepare("SELECT stage FROM cata_sessions WHERE id = ?").get(sessionId);
      const wordsOf = (guestId, moment) =>
        JSON.parse(db.prepare("SELECT words FROM cata_moment_answers WHERE guest_id = ? AND moment = ?").get(guestId, moment).words);
      const count = (sql) => db.prepare(sql).get().n;
      assert.equal(session.stage, "frio");
      assert.deepEqual([...wordsOf(A, "frio")].sort(), [FRESA, MIEL, MORA].sort());
      assert.deepEqual(wordsOf(B, "frio"), [ZORRILLO]);
      assert.equal(count("SELECT count(*) n FROM cata_moment_answers WHERE moment = 'tibio'"), 0);
      assert.equal(count("SELECT count(*) n FROM cata_stage_done WHERE stage = 'tibio'"), 0);
      assert.deepEqual(wordsOf(answersOnlyGuest, "frio"), [MIEL]);
      assert.equal(count("SELECT count(*) n FROM cata_moment_answers"), 3);
      assert.equal(db.prepare("PRAGMA user_version").get().user_version, version);
      assert.equal(versionOf(sessionId), before.tibio + 1);
      assert.equal(versionOf(answersOnly), before.answersOnly + 1);
      assert.equal(versionOf(doneOnly), before.doneOnly + 1);
      assert.equal(versionOf(untouched), before.untouched);
    };
    db = openDb(path);
    check();
    db.close();

    db = openDb(path);
    check();
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("polls left open on a stored tibio cata see frío after the database opens", () => {
  const dir = mkdtempSync(join(tmpdir(), "guates-tibio-poll-"));
  const path = join(dir, "test.db");
  try {
    let db = openDb(path);
    const at = "2026-12-04T20:00:00.000Z";
    const sessionId = db
      .prepare(
        `INSERT INTO cata_sessions (code, room_key, name, status, words, version, created_at, updated_at, vocabulary, format, stage)
         VALUES ('TIBIOP', 'llave', 'Cata vieja', 'abierta', '[]', 7, ?, ?, 'rueda', 'momentos', 'tibio')`,
      )
      .run(at, at).lastInsertRowid;
    db.prepare("INSERT INTO cata_coffees (session_id, position, source, name, state) VALUES (?, 1, 'otro', 'Lote', 'cerrado')").run(sessionId);
    const token = "token-de-ana";
    db.prepare("INSERT INTO cata_guests (session_id, name, token_hash, joined_at) VALUES (?, 'Ana', ?, ?)").run(
      sessionId,
      createHash("sha256").update(token).digest("hex"),
      at,
    );
    const version = db.prepare("PRAGMA user_version").get().user_version;
    db.exec(`PRAGMA user_version = ${version - 1}`);
    db.close();

    db = openDb(path);
    const { catalog, clock } = makeDeps();
    const cata = createCata({ db, catalog, now: clock.now });
    const guest = cata.guestState("TIBIOP", token, "7");
    assert.equal(guest.session.stage, "frio");
    assert.equal(guest.version, 8);
    const roomView = cata.roomState("TIBIOP", "llave", "7");
    assert.equal(roomView.session.stage, "frio");
    assert.equal(roomView.version, 8);
    assert.equal(cata.guestState("TIBIOP", token, "8"), null);
    assert.equal(cata.roomState("TIBIOP", "llave", "8"), null);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

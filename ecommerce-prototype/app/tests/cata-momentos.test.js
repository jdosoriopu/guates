import React from "react";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createDrafts, EMPTY } from "../src/cata/drafts.js";
import { guestScreen, onlyYours } from "../src/cata/guest-logic.js";
import { STAGE_COPY, listoLabel } from "../src/cata/stages.js";
import { MOMENTS } from "../generated/cata-stages.js";
import { knownGroup } from "../src/cata/wheel-logic.js";
import { roomKeyOf, roomScreen } from "../src/cata/room-logic.js";
import {
  draftKey, listoKey, parseKey, stageOfKey, keyOpen, keyLocked, momentScreen, reconcileMoments, tabCups, stripSegments, momentOwn, listoWaitsFor,
} from "../src/cata/moment-logic.js";
import { createSaveQueue } from "../src/cata/save-queue.js";
import { ApiError } from "../src/cata/api.js";

const fakeStorage = () => {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
};
const newDrafts = () => createDrafts({ storage: fakeStorage(), code: "ABC234" });

const MORA = "afrutado/bayas/mora";
const FRESA = "afrutado/bayas/fresa";
const MIEL = "dulce/azucar-morena/miel";
const ROSA = "floral/flores/rosa";

const at = (stage, { status = "abierta", current = null, coffees = [{ position: 1, state: "pendiente", moments: {}, answers: null }] } = {}) => ({
  session: { status, format: "momentos", stage },
  current,
  coffees,
  done: [],
});

test("the copy of each stage is the spec's", () => {
  assert.equal(STAGE_COPY.fragancia.name, "Fragancia");
  assert.equal(STAGE_COPY.fragancia.gloss, "en seco");
  assert.equal(STAGE_COPY.fragancia.hand, "primero, la nariz");
  assert.equal(STAGE_COPY.fragancia.question(2), "¿A qué huele el café 2?");
  assert.equal(STAGE_COPY.aroma.question(3), "¿A qué huele ahora el café 3?");
  assert.equal(STAGE_COPY.aroma.note, "La costra es la capa de café que queda flotando.");
  assert.equal(STAGE_COPY.caliente.question(1), "¿A qué sabe el café 1?");
  assert.equal(STAGE_COPY.frio.name, "Frío");
  assert.equal(STAGE_COPY.frio.question(2), "Ya frío, ¿a qué sabe el café 2?");
  assert.deepEqual(STAGE_COPY.cierre, { name: "Cierre", gloss: "" });
  assert.deepEqual(
    ["fragancia", "aroma", "caliente", "frio", "cierre"].map(listoLabel),
    ["Listo con la fragancia", "Listo con el aroma", "Listo con el café caliente", "Listo con el café frío", "Listo"],
  );
});

test("the night has four moments and five parts", () => {
  assert.deepEqual(MOMENTS, ["fragancia", "aroma", "caliente", "frio"]);
  assert.equal("tibio" in STAGE_COPY, false);
  assert.equal(listoLabel("tibio"), "Listo");
});

test("draft keys round-trip", () => {
  assert.equal(draftKey(2), 2);
  assert.equal(draftKey(2, "aroma"), "2:aroma");
  assert.equal(listoKey("aroma"), "listo:aroma");
  assert.deepEqual(parseKey(draftKey(2)), { position: 2, moment: null });
  assert.deepEqual(parseKey(draftKey(2, "aroma")), { position: 2, moment: "aroma" });
  assert.deepEqual(parseKey(listoKey("frio")), { listo: "frio" });
  assert.equal(stageOfKey(2), "cierre");
  assert.equal(stageOfKey("2:caliente"), "caliente");
  assert.equal(stageOfKey("listo:frio"), "frio");
});

test("drafts report moment keys as strings and coffee keys as numbers", () => {
  const drafts = newDrafts();
  drafts.set(2, { liking: 4 });
  drafts.set("2:aroma", { words: [MORA] });
  assert.deepEqual(drafts.dirty().sort(), [2, "2:aroma"].sort());
  assert.deepEqual(drafts.get("2:aroma").words, [MORA]);
});

test("the screen follows the stage, then the coffee being shown", () => {
  assert.equal(momentScreen(at(null)), "waiting");
  assert.equal(momentScreen(at("caliente")), "moment");
  assert.equal(momentScreen(at("cierre")), "cierre");
  assert.equal(momentScreen(at("resultados")), "results");
  const shown = (state) => at("resultados", { current: 1, coffees: [{ position: 1, state }] });
  assert.equal(momentScreen(shown("recuento")), "count");
  assert.equal(momentScreen(shown("revelado")), "reveal");

  assert.equal(guestScreen(at("caliente"), true), "moment");
  assert.equal(guestScreen(shown("recuento"), true), "count");
  assert.equal(guestScreen(at("frio", { status: "terminada" }), true), "summary");
  assert.equal(guestScreen(at("frio"), false), "join");

  const cafes = { session: { status: "abierta", format: "cafes", stage: null }, current: 1, coffees: [{ position: 1, state: "abierto" }] };
  assert.equal(guestScreen(cafes, true), "sheet");
});

test("only the current stage is open, and earlier ones are locked", () => {
  const state = at("aroma");
  assert.equal(keyOpen(state, "1:aroma"), true);
  assert.equal(keyLocked(state, "1:aroma"), false);
  assert.equal(keyOpen(state, "1:fragancia"), false);
  assert.equal(keyLocked(state, "1:fragancia"), true);
  assert.equal(keyOpen(state, "1:caliente"), false);
  assert.equal(keyLocked(state, "1:caliente"), false);
  assert.equal(keyOpen(state, 1), false);
  assert.equal(keyLocked(state, 1), false);
  assert.equal(keyOpen(state, "listo:aroma"), true);

  const over = at("aroma", { status: "terminada" });
  assert.equal(keyOpen(over, "1:aroma"), false);
  assert.equal(keyLocked(over, "1:aroma"), true);
});

test("a phone that slept through two stages marks what it never sent as missed", () => {
  const drafts = newDrafts();
  drafts.set("1:fragancia", { words: [MORA] });
  drafts.set("1:aroma", { words: [MIEL] });
  assert.deepEqual(reconcileMoments(drafts, at("caliente")), []);
  assert.equal(drafts.get("1:fragancia").missed, true);
  assert.equal(drafts.get("1:aroma").missed, true);
  assert.deepEqual(drafts.get("1:aroma").words, [MIEL]);
  assert.deepEqual(drafts.dirty(), []);
});

test("the open stage's drafts are sent, and a locked Listo is simply counted", () => {
  const drafts = newDrafts();
  drafts.set("1:caliente", { words: [ROSA] });
  drafts.set(listoKey("aroma"), { done: true });
  drafts.set(listoKey("caliente"), { done: true });
  drafts.set(1, { liking: 3 });
  assert.deepEqual(reconcileMoments(drafts, at("caliente")).sort(), ["1:caliente", "listo:caliente"].sort());
  assert.deepEqual(drafts.dirty().sort(), [1, "1:caliente", "listo:caliente"].sort());
  assert.equal(drafts.get("listo:aroma").missed, undefined);
});

test("a draft the server already has is counted; an older server copy is kept beside it", () => {
  const same = newDrafts();
  same.set("1:fragancia", { words: [MORA] });
  reconcileMoments(same, at("aroma", { coffees: [{ position: 1, state: "pendiente", moments: { fragancia: [MORA] }, answers: null }] }));
  assert.deepEqual(same.dirty(), []);
  assert.equal(same.get("1:fragancia").counted, undefined);
  assert.equal(same.get("1:fragancia").missed, undefined);

  const older = newDrafts();
  older.set("1:fragancia", { words: [MORA] });
  reconcileMoments(older, at("aroma", { coffees: [{ position: 1, state: "pendiente", moments: { fragancia: [FRESA] }, answers: null }] }));
  assert.deepEqual(older.dirty(), []);
  assert.deepEqual(older.get("1:fragancia").counted.words, [FRESA]);
  assert.deepEqual(older.get("1:fragancia").words, [MORA]);

  const cierre = newDrafts();
  cierre.set(1, { liking: 4, text: "Rico" });
  const server = { ...EMPTY, liking: 4, text: "Rico" };
  reconcileMoments(cierre, at("resultados", { coffees: [{ position: 1, state: "pendiente", moments: {}, answers: server }] }));
  assert.deepEqual(cierre.dirty(), []);
  assert.equal(cierre.get(1).counted, undefined);
});

test("a draft whose save is in flight when its stage locks is left alone until it settles", () => {
  const drafts = newDrafts();
  drafts.set("1:fragancia", { words: [MORA] });
  const state = at("aroma");
  assert.deepEqual(reconcileMoments(drafts, state, (key) => key === "1:fragancia"), []);
  assert.deepEqual(drafts.dirty(), ["1:fragancia"]);
  assert.equal(drafts.get("1:fragancia").missed, undefined);
  reconcileMoments(drafts, state, () => false);
  assert.deepEqual(drafts.dirty(), []);
  assert.equal(drafts.get("1:fragancia").missed, true);
});

test("the tab cups show the moment's picks, and at the cierre everything picked", () => {
  const drafts = newDrafts();
  drafts.set("1:fragancia", { words: [MORA] });
  drafts.set("1:aroma", { words: [MORA, MIEL] });
  drafts.set("2:aroma", { words: [ROSA] });
  const coffees = [{ position: 1 }, { position: 2 }, { position: 3 }];
  assert.deepEqual(tabCups(coffees, drafts, "aroma"), [
    { position: 1, picks: [MORA, MIEL] },
    { position: 2, picks: [ROSA] },
    { position: 3, picks: [] },
  ]);
  assert.deepEqual(tabCups(coffees, drafts, null), [
    { position: 1, picks: [MORA, MIEL] },
    { position: 2, picks: [ROSA] },
    { position: 3, picks: [] },
  ]);
});

test("restored tab cups fall back to the server's moments, and an empty local draft still wins", () => {
  const drafts = newDrafts();
  const coffees = [
    { position: 1, moments: { fragancia: [MORA], aroma: [MIEL] } },
    { position: 2, moments: { aroma: [ROSA] } },
  ];
  // A second phone opened at the cierre: no drafts at all, only what the server holds.
  assert.deepEqual(tabCups(coffees, drafts, null), [
    { position: 1, picks: [MORA, MIEL] },
    { position: 2, picks: [ROSA] },
  ]);
  assert.deepEqual(tabCups(coffees, drafts, "aroma"), [
    { position: 1, picks: [MIEL] },
    { position: 2, picks: [ROSA] },
  ]);
  // Restored during aroma, then on to the cierre: aroma is local, fragancia comes from the server.
  drafts.adopt("1:aroma", { words: [MIEL, FRESA] });
  drafts.set("2:aroma", { words: [] });
  assert.deepEqual(tabCups(coffees, drafts, null), [
    { position: 1, picks: [MORA, MIEL, FRESA] },
    { position: 2, picks: [] },
  ]);
});

// The guest's save path in Guest.jsx, with a fake server that records what the host could see after each request.
function phoneAndServer({ fail = () => null } = {}) {
  const pending = new Map();
  let next = 1;
  const timers = {
    setTimer: (fn, ms) => (pending.set(next, { fn, ms }), next++),
    clearTimer: (id) => pending.delete(id),
    async fire() {
      const [[id, t]] = [...pending];
      pending.delete(id);
      t.fn();
      await flush();
    },
    count: () => pending.size,
  };
  const server = { moments: {}, done: [] };
  const seen = [];
  const drafts = newDrafts();
  const save = async (key, answers) => {
    await Promise.resolve();
    const err = fail(key);
    if (err) throw err;
    const { listo, position, moment } = parseKey(key);
    if (listo) {
      server.done = answers.done ? [...new Set([...server.done, listo])] : server.done.filter((s) => s !== listo);
      // What the host sees the moment this guest turns up as listo.
      if (answers.done) seen.push(structuredClone(server.moments));
    } else server.moments[`${position}:${moment ?? "cierre"}`] = moment ? answers.words : answers.liking;
    return { savedAt: "x" };
  };
  const queue = createSaveQueue({
    drafts,
    save,
    isOpen: () => true,
    waitFor: (key) => listoWaitsFor(drafts, key),
    onStatus() {},
    onRemoved() {},
    // As Guest.jsx does after each save: every open dirty draft is offered again.
    onSettled: () => {
      for (const key of drafts.dirty()) queue.send(key);
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  const change = (key, patch) => {
    drafts.set(key, patch);
    queue.change(key);
  };
  return { drafts, queue, timers, server, seen, change };
}
const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
};

test("Listo waits for the stage's dirty picks: a quick last pick reaches the server first", async () => {
  const p = phoneAndServer();
  p.change("1:fragancia", { words: [MORA] });
  p.change(listoKey("fragancia"), { done: true });
  await p.timers.fire();
  assert.deepEqual(p.seen, [{ "1:fragancia": [MORA] }]);
  assert.deepEqual(p.server.done, ["fragancia"]);
  assert.deepEqual(p.drafts.dirty(), []);
});

test("Listo waits for every coffee's picks, and for an edit made while a pick was saving", async () => {
  const p = phoneAndServer();
  p.change("1:fragancia", { words: [MORA] });
  p.change("2:fragancia", { words: [ROSA] });
  await p.timers.fire();
  p.change("2:fragancia", { words: [ROSA, MIEL] });
  p.change(listoKey("fragancia"), { done: true });
  await p.timers.fire();
  assert.deepEqual(p.seen, [{ "1:fragancia": [MORA], "2:fragancia": [ROSA, MIEL] }]);
  assert.deepEqual(p.drafts.dirty(), []);
});

test("Listo waits through a pick's retry, and is never sent while that pick keeps failing", async () => {
  let failures = 1;
  const p = phoneAndServer({ fail: (key) => (key === "1:fragancia" && failures-- > 0 ? new ApiError(503, "server_error", "x") : null) });
  p.change("1:fragancia", { words: [MORA] });
  p.change(listoKey("fragancia"), { done: true });
  await p.timers.fire();
  assert.deepEqual(p.server.done, []);
  assert.equal(p.timers.count(), 1);
  await p.timers.fire();
  assert.deepEqual(p.seen, [{ "1:fragancia": [MORA] }]);

  const refused = phoneAndServer({ fail: (key) => (key === "1:fragancia" ? new ApiError(400, "invalid", "x") : null) });
  refused.change("1:fragancia", { words: [MORA] });
  refused.change(listoKey("fragancia"), { done: true });
  await refused.timers.fire();
  assert.deepEqual(refused.server.done, []);
  assert.deepEqual(refused.drafts.dirty().sort(), ["1:fragancia", "listo:fragancia"]);
});

test("the cierre's Listo waits for its answer rows; taking Listo back and other stages wait for nothing", async () => {
  const drafts = newDrafts();
  drafts.set(1, { liking: 4 });
  drafts.set("1:frio", { words: [MORA] });
  drafts.set(listoKey("cierre"), { done: true });
  assert.deepEqual(listoWaitsFor(drafts, listoKey("cierre")), [1]);
  drafts.set(listoKey("cierre"), { done: false });
  assert.deepEqual(listoWaitsFor(drafts, listoKey("cierre")), []);
  assert.deepEqual(listoWaitsFor(drafts, 1), []);
  assert.deepEqual(listoWaitsFor(drafts, "1:frio"), []);

  const p = phoneAndServer();
  p.change(1, { liking: 4 });
  p.change(listoKey("cierre"), { done: true });
  await p.timers.fire();
  assert.deepEqual(p.seen, [{ "1:cierre": 4 }]);
});

test("a strip keeps four families, shares add to one, and a surprise is not its word", () => {
  const layer = {
    moment: "aroma",
    people: 4,
    families: [
      { id: "afrutado", count: 4, words: [{ id: MORA, count: 3 }, { id: FRESA, count: 1 }] },
      { id: "dulce", count: 3, words: [{ id: MIEL, count: 1 }] },
      { id: "floral", count: 2, words: [] },
      { id: "no-en-esta-rueda", count: 2, words: [] },
      { id: "especias", count: 1, words: [] },
      { id: "tostado", count: 1, words: [] },
    ],
  };
  const strip = stripSegments(layer, { hidden: [MORA, MIEL] });
  assert.deepEqual(strip.map((s) => s.id), ["afrutado", "dulce", "floral", "especias"]);
  assert.ok(Math.abs(strip.reduce((sum, s) => sum + s.share, 0) - 1) < 1e-9);
  assert.equal(strip[0].share, 4 / 10);
  assert.equal(strip[0].count, 4);
  assert.equal(strip[0].word, FRESA);
  assert.equal(strip[1].word, null);
  assert.equal(strip[2].word, null);
  assert.equal(stripSegments(layer, {})[0].word, MORA);
  assert.equal(stripSegments(layer, { limit: 2 }).length, 2);
  assert.deepEqual(stripSegments({ moment: "frio", people: 0, families: [] }, {}), []);
});

test("a stale wheel drops unknown families from the strips and unknown surprises from their moments", () => {
  const group = {
    vocabulary: "rueda",
    people: 2,
    families: [],
    words: [],
    surprises: [ROSA, "no/en/esta-rueda"],
    moments: [
      {
        moment: "caliente",
        people: 2,
        families: [
          { id: "afrutado", count: 2, words: [{ id: MORA, count: 2 }, { id: "afrutado/no-esta", count: 1 }] },
          { id: "no-en-esta-rueda", count: 1, words: [] },
        ],
      },
      { moment: "frio", people: 0, families: [] },
    ],
    surpriseMoments: { [ROSA]: "frio", "no/en/esta-rueda": "caliente" },
  };
  const known = knownGroup(group);
  assert.deepEqual(known.moments[0].families, [{ id: "afrutado", count: 2, words: [{ id: MORA, count: 2 }] }]);
  assert.deepEqual(known.moments[1], { moment: "frio", people: 0, families: [] });
  assert.deepEqual(known.surpriseMoments, { [ROSA]: "frio" });
  assert.deepEqual(known.surprises, [ROSA]);
  assert.equal(knownGroup({ ...group, moments: undefined, surpriseMoments: undefined }).moments, undefined);
});

test("the guest's own moments come from the drafts, else from the server, and only counted picks are theirs alone", () => {
  const drafts = newDrafts();
  drafts.adopt("1:fragancia", { words: [MORA] });
  drafts.set("1:frio", { words: [ROSA, MIEL] });
  drafts.markPartly("1:frio", { words: [ROSA] });
  drafts.set("1:caliente", { words: [FRESA] });
  drafts.markMissed("1:caliente");
  const coffee = { position: 1, answers: { ...EMPTY, liking: 4 }, moments: { fragancia: [FRESA], aroma: [MIEL] } };
  const own = momentOwn(coffee, drafts);
  assert.deepEqual(own.moments.fragancia.words, [MORA]);
  assert.deepEqual(own.moments.aroma.words, [MIEL]);
  assert.equal(own.moments.caliente.missed, true);
  assert.deepEqual(own.moments.frio.counted.words, [ROSA]);
  assert.equal(own.liking, 4);
  assert.deepEqual(own.words.sort(), [MORA, MIEL, FRESA, ROSA].sort());
  assert.deepEqual(own.countedPicks.sort(), [MORA, MIEL, ROSA].sort());
  assert.deepEqual(onlyYours(own, { surprises: [FRESA, ROSA] }), [ROSA]);

  const late = momentOwn({ position: 2, answers: null, moments: {} }, drafts);
  assert.deepEqual(Object.keys(late.moments), ["fragancia", "aroma", "caliente", "frio"]);
  assert.deepEqual(late.words, []);
});

test("the room follows the stage and then the coffee being shown", () => {
  const room = (stage, extra = {}) => ({ session: { status: "abierta", format: "momentos", stage }, current: null, count: null, reveal: null, ...extra });
  assert.equal(roomScreen(room(null)), "waiting");
  assert.equal(roomScreen(room("fragancia")), "stage");
  assert.equal(roomScreen(room("caliente")), "stage");
  assert.equal(roomKeyOf(room("caliente")), "stage:caliente");
  assert.equal(roomKeyOf(room("aroma")), "stage:aroma");
  assert.equal(roomScreen(room("cierre")), "stage");
  assert.equal(roomScreen(room("resultados")), "results");
  const counted = room("resultados", { current: { position: 1, state: "recuento" }, count: { position: 1, group: {} } });
  assert.equal(roomScreen(counted), "count");
  assert.equal(roomKeyOf(counted), "count:1");
  const revealed = room("resultados", { current: { position: 1, state: "revelado" }, reveal: { position: 1, identity: {}, group: {} } });
  assert.equal(roomScreen(revealed), "reveal");
  assert.equal(roomScreen({ ...room("frio"), session: { status: "terminada", format: "momentos", stage: "frio" } }), "over");

  const cafes = { session: { status: "abierta", format: "cafes", stage: null }, current: { position: 2, state: "abierto" }, count: null, reveal: null };
  assert.equal(roomScreen(cafes), "tasting");
  assert.equal(roomKeyOf(cafes), "tasting:2");
  assert.equal(roomScreen({ ...cafes, current: null }), "waiting");
});

let vite;
after(() => vite?.close());
const render = async (path, name, props) => {
  if (!vite) {
    const { createServer } = await import("vite");
    vite = await createServer({ configFile: false, root: new URL("..", import.meta.url).pathname, logLevel: "silent", server: { middlewareMode: true, hmr: false }, appType: "custom" });
  }
  const { renderToStaticMarkup } = await import("react-dom/server");
  return renderToStaticMarkup(React.createElement((await vite.ssrLoadModule(path))[name], props));
};

test("own moments take each moment's picks as an array, with notes and shared marks beside them", async () => {
  const html = await render("/src/cata/RevealCard.jsx", "OwnMoments", {
    own: { caliente: [MORA], frio: [ROSA] },
    notes: { frio: "No alcanzó a entrar en el resultado del grupo." },
    shared: (id) => id === MORA,
  });
  assert.equal(html.match(/<svg /g).length, 4);
  assert.equal(html.match(/aria-label="Tu taza, vacía"/g).length, 2);
  assert.match(html, /aria-label="Tu taza: mora"/);
  assert.match(html, /<li class="cata-flavour is-shared"[^>]*>mora<span class="cata-sr"> \(también lo encontró el grupo\)<\/span><\/li>/);
  assert.match(html, /<li class="cata-flavour"[^>]*>rosa<\/li>/);
  assert.equal(html.match(/No alcanzó a entrar en el resultado del grupo\./g).length, 1);
  const bare = await render("/src/cata/RevealCard.jsx", "OwnMoments", { own: {} });
  assert.equal(bare.match(/aria-label="Tu taza, vacía"/g).length, 4);
});

test("the progress mark has five parts, the cierre last", async () => {
  const frio = await render("/src/cata/MomentSheet.jsx", "StageMark", { stage: "frio" });
  assert.equal(frio.match(/class="cata-moment-part[" ]/g).length, 5);
  assert.equal(frio.match(/is-on/g).length, 4);
  assert.match(frio, />4 de 5</);
  const cierre = await render("/src/cata/MomentSheet.jsx", "StageMark", { stage: "cierre" });
  assert.match(cierre, />5 de 5</);
});

test("the summary keeps four empty cups for a coffee skipped by moments, and the cafes summary is unchanged", async () => {
  const drafts = newDrafts();
  drafts.set("1:fragancia", { words: [MORA] });
  const skipped = { position: 2, state: "pendiente", identity: { name: "Lote 2" }, group: null, answers: null, moments: {} };
  const noted = { position: 1, state: "pendiente", identity: { name: "Lote 1" }, group: null, answers: null, moments: {} };
  const html = await render("/src/cata/Summary.jsx", "Summary", {
    name: "Cata que termina temprano",
    vocabulary: "rueda",
    coffees: [noted, skipped],
    ownFor: (c) => momentOwn(c, drafts),
    finale: null,
  });
  const cards = html.split("<article").slice(1);
  assert.equal(cards.length, 2);
  assert.equal(cards[1].match(/aria-label="Tu taza, vacía"/g)?.length, 4);
  assert.doesNotMatch(cards[1], /No alcanzaste a probarlo/);
  assert.match(cards[0], /aria-label="Tu taza: mora"/);

  const cafes = await render("/src/cata/Summary.jsx", "Summary", {
    name: "Cata de siempre",
    vocabulary: "rueda",
    coffees: [{ position: 1, state: "abierto", identity: { name: "Lote 1" }, group: null, answers: null }],
    ownFor: () => ({ ...EMPTY }),
    finale: null,
  });
  assert.doesNotMatch(cafes, /Lo que encontraste tú|No alcanzaste a probarlo|Tu taza/);
});

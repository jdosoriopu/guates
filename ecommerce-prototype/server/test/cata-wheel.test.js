import { test } from "node:test";
import assert from "node:assert/strict";
import { WHEEL, ENTRIES, byWheelOrder, mostPrecise, inkOn, MAX_PICKS } from "../src/cata-wheel.js";
import { createCata, groupPicture, nightFinale } from "../src/cata.js";
import { evening, opened } from "./cata-helpers.js";
import { makeDeps } from "./helpers.js";
import { buildApp } from "../src/app.js";

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const NOTED = [
  "especias/acre",
  "tostado/quemado/acre",
  "verde-y-vegetal/crudo",
  "verde-y-vegetal/leguminoso",
  "verde-y-vegetal/verde/vaina",
  "acido-y-fermentado/alcohol-y-fermentado/avinado",
  "acido-y-fermentado/alcohol-y-fermentado/sobre-maduro",
  "acido-y-fermentado/acido/aromaticos-acidos",
  "acido-y-fermentado/acido/acido-acetico",
  "acido-y-fermentado/acido/acido-butirico",
  "acido-y-fermentado/acido/acido-isovalerico",
  "acido-y-fermentado/acido/acido-citrico",
  "acido-y-fermentado/acido/acido-malico",
  "otros/papel-y-humedad/fenolico",
  "otros/quimico/medicinal",
  "dulce/aromaticos-dulces",
];

test("the wheel has 9 families, 27 groups and 73 outer words, each id once", () => {
  const depth = (d) => [...ENTRIES.values()].filter((e) => e.depth === d).length;
  assert.deepEqual([depth("family"), depth("group"), depth("word")], [9, 27, 73]);
  assert.equal(ENTRIES.size, 109);
  assert.deepEqual(WHEEL.map((f) => f.name), ["Afrutado", "Floral", "Dulce", "Nueces y cacao", "Especias", "Tostado", "Verde y vegetal", "Ácido y fermentado", "Otros"]);
});

test("ids are slug paths and repeated names stay apart", () => {
  assert.equal(ENTRIES.get("afrutado/bayas/mora").color, "#0a0919");
  assert.equal(ENTRIES.get("especias/acre").color, "#724763");
  assert.equal(ENTRIES.get("tostado/quemado/acre").color, "#afa068");
  assert.equal(ENTRIES.has("dulce/dulce-general"), false);
  for (const id of ENTRIES.keys()) assert.match(id, /^[a-z-]+(\/[a-z-]+){0,2}$/);
});

test("the brief's example ids exist", () => {
  for (const id of ["afrutado", "afrutado/bayas", "nueces-y-cacao/cacao/chocolate-amargo", "floral/flores/jazmin", "otros/quimico/zorrillo"]) {
    assert.ok(ENTRIES.has(id), id);
  }
});

test("entries carry their depth, family, group and wheel index", () => {
  assert.deepEqual(ENTRIES.get("afrutado"), { id: "afrutado", name: "Afrutado", color: "#ed1c24", note: null, depth: "family", family: "afrutado", group: null, index: 0 });
  assert.deepEqual(ENTRIES.get("afrutado/bayas"), { id: "afrutado/bayas", name: "Bayas", color: "#ee2e4a", note: null, depth: "group", family: "afrutado", group: "afrutado/bayas", index: 1 });
  assert.equal(ENTRIES.get("afrutado/bayas/mora").index, 2);
  assert.equal(ENTRIES.get("afrutado/bayas/mora").group, "afrutado/bayas");
  assert.equal(ENTRIES.get("otros/quimico/goma").index, 108);
  for (const e of ENTRIES.values()) assert.match(e.color, /^#[0-9a-f]{6}$/);
});

test("every fill reaches 4.5:1 with its ink", () => {
  for (const e of ENTRIES.values()) assert.ok(contrast(e.color, inkOn(e.color)) >= 4.5, e.id);
  assert.equal(inkOn("#0a0919"), "#ffffff");
  assert.equal(inkOn("#ffffff"), "#000000");
});

test("byWheelOrder sorts ids in the wheel's depth-first order", () => {
  assert.deepEqual(["otros", "dulce/vainilla", "afrutado/bayas/mora", "afrutado"].sort(byWheelOrder), ["afrutado", "afrutado/bayas/mora", "dulce/vainilla", "otros"]);
});

test("mostPrecise drops a pick that has a more precise one, keeps wheel order and unknown ids out", () => {
  assert.deepEqual(mostPrecise(["dulce", "afrutado/bayas/mora", "afrutado", "afrutado/bayas", "no/existe"]), ["afrutado/bayas/mora", "dulce"]);
  assert.deepEqual(mostPrecise(["afrutado", "afrutado/citricos"]), ["afrutado/citricos"]);
  assert.deepEqual(mostPrecise(["afrutado"]), ["afrutado"]);
  assert.deepEqual(mostPrecise(["especias/acre", "tostado/quemado/acre", "especias/acre"]), ["especias/acre", "tostado/quemado/acre"]);
});

test("technical words carry an explanation", () => {
  for (const id of NOTED) assert.ok(ENTRIES.get(id).note, id);
  assert.equal(ENTRIES.get("afrutado/bayas/mora").note, null);
});

test("a guest may pick up to 40 words per coffee", () => {
  assert.equal(MAX_PICKS, 40);
});

test("a new cata uses the wheel, and so does a copy of an old one", async () => {
  const e = await evening({ vocabulary: "rueda" });
  const d = (await e.api("GET", `/catas/${e.id}`)).json();
  assert.equal(d.vocabulary, "rueda");
  assert.deepEqual(d.words, []);
  const old = await evening();
  assert.equal((await old.api("GET", `/catas/${old.id}`)).json().vocabulary, "lista");
  const res = await old.api("POST", `/catas/${old.id}/duplicar`);
  assert.equal(res.statusCode, 201);
  const copy = res.json();
  assert.equal(copy.vocabulary, "rueda");
  assert.deepEqual(copy.words, []);
});

test("production ignores a requested vocabulary", () => {
  const { db, catalog, clock } = makeDeps();
  const cata = createCata({ db, catalog, now: clock.now });
  const made = cata.create({ name: "x", vocabulary: "lista" });
  assert.equal(made.vocabulary, "rueda");
  assert.deepEqual(made.words, []);
});

test("only a test server honours a requested vocabulary", () => {
  for (const [env, expected] of [["production", "rueda"], ["development", "rueda"], ["test", "lista"]]) {
    const deps = makeDeps({ config: { env } });
    const app = buildApp({ ...deps, orders: { list: () => [], detail: () => null }, now: deps.clock.now });
    assert.equal(app.deps.cata.create({ name: "x", vocabulary: "lista" }).vocabulary, expected, env);
  }
});

test("a wheel draft saves with or without a words list and stays on the wheel", async () => {
  const e = await evening({ vocabulary: "rueda" });
  const coffees = [{ source: "otro", name: "Lote de prueba", contentKey: "perezoso" }];
  const withWords = await e.api("PUT", `/catas/${e.id}`, { name: "Cata", words: ["chocolate"], coffees });
  assert.equal(withWords.statusCode, 200);
  assert.equal(withWords.json().vocabulary, "rueda");
  assert.deepEqual(withWords.json().words, []);
  const without = await e.api("PUT", `/catas/${e.id}`, { name: "Cata", coffees });
  assert.equal(without.statusCode, 200);
  assert.equal(without.json().vocabulary, "rueda");
  assert.deepEqual(without.json().words, []);
});

const tasting = async (vocabulary) => {
  const e = await opened({ vocabulary });
  const { token } = (await e.join("Ana")).json();
  assert.equal((await e.api("POST", `/catas/${e.id}/cafes/1/abrir`)).statusCode, 200);
  const words = async () => (await e.state(token)).json().coffees[0].answers?.words;
  return { e, token, words };
};

test("wheel answers accept ids at any depth and refuse anything else", async () => {
  const { e, token, words } = await tasting("rueda");
  const ok = ["afrutado", "afrutado/bayas", "afrutado/bayas/mora"];
  assert.equal((await e.answer(token, 1, { words: ok })).statusCode, 200);
  assert.deepEqual(await words(), ok);

  for (const bad of [["mora"], ["dulce/dulce-general"], ["chocolate"], [7]]) {
    const res = await e.answer(token, 1, { words: bad });
    assert.equal(res.statusCode, 422, JSON.stringify(bad));
    assert.equal(res.json().code, "invalid_answers");
  }
  assert.deepEqual(await words(), ok);

  const ids = [...ENTRIES.keys()];
  assert.equal((await e.answer(token, 1, { words: ids.slice(0, MAX_PICKS) })).statusCode, 200);
  assert.deepEqual(await words(), ids.slice(0, MAX_PICKS));
  const tooMany = await e.answer(token, 1, { words: ids.slice(0, MAX_PICKS + 1) });
  assert.equal(tooMany.statusCode, 422);
  assert.equal(tooMany.json().code, "invalid_answers");

  assert.equal((await e.answer(token, 1, { words: ["afrutado", "afrutado"] })).statusCode, 200);
  assert.deepEqual(await words(), ["afrutado"]);
});

test("a list cata still refuses a wheel id", async () => {
  const { e, token, words } = await tasting("lista");
  const res = await e.answer(token, 1, { words: ["afrutado"] });
  assert.equal(res.statusCode, 422);
  assert.equal(res.json().code, "invalid_answers");
  assert.equal((await e.answer(token, 1, { words: ["chocolate"] })).statusCode, 200);
  assert.deepEqual(await words(), ["chocolate"]);
});

const guest = (...words) => ({ words, sweetness: null, acidity: null, body: null, liking: null, text: "" });

test("a family counts each guest once, whatever depth they picked", () => {
  const g = groupPicture([guest("afrutado"), guest("afrutado/bayas", "afrutado/bayas/mora"), guest("afrutado/bayas/mora", "dulce")], [], "rueda");
  assert.equal(g.vocabulary, "rueda");
  assert.equal(g.people, 3);
  assert.deepEqual(g.families, [
    { id: "afrutado", count: 3, words: [{ id: "afrutado/bayas/mora", count: 2 }, { id: "afrutado/bayas", count: 1 }] },
    { id: "dulce", count: 1, words: [] },
  ]);
  assert.deepEqual(g.words, [
    { word: "afrutado/bayas/mora", count: 2 },
    { word: "afrutado", count: 1 },
    { word: "afrutado/bayas", count: 1 },
    { word: "dulce", count: 1 },
  ]);
});

test("a single pick is a surprise only when nobody else is in its group", () => {
  const rows = [guest("afrutado/bayas/mora"), guest("afrutado/bayas/fresa"), guest("otros/quimico/zorrillo"), guest("afrutado")];
  assert.deepEqual(groupPicture(rows, [], "rueda").surprises, ["otros/quimico/zorrillo"]);
});

test("a group picked in general blocks its words from being surprises, a family pick does not", () => {
  assert.deepEqual(groupPicture([guest("afrutado/bayas"), guest("afrutado/bayas/mora"), guest("afrutado")], [], "rueda").surprises, []);
  assert.deepEqual(groupPicture([guest("floral"), guest("floral/te-negro"), guest("dulce")], [], "rueda").surprises, ["floral/te-negro"]);
});

test("surprises need three guests and stop at three, in wheel order", () => {
  assert.deepEqual(groupPicture([guest("otros/quimico/goma"), guest("dulce")], [], "rueda").surprises, []);
  const five = groupPicture([guest("otros/quimico/goma"), guest("tostado/tabaco"), guest("floral/te-negro"), guest("afrutado/citricos/lima"), guest()], [], "rueda");
  assert.equal(five.people, 4);
  assert.deepEqual(five.surprises, ["afrutado/citricos/lima", "floral/te-negro", "tostado/tabaco"]);
});

test("an old cata's picture is what it was", () => {
  const g = groupPicture([guest("miel")], ["miel"]);
  assert.equal("families" in g, false);
  assert.equal("vocabulary" in g, false);
  assert.deepEqual(g.words, [{ word: "miel", count: 1 }]);
});

test("a wheel cata's revealed coffee is counted by family for the host, the guest and the room", async () => {
  const { e, token } = await tasting("rueda");
  assert.equal((await e.answer(token, 1, { words: ["afrutado/bayas/mora"], done: true })).statusCode, 200);
  assert.equal((await e.api("POST", `/catas/${e.id}/cafes/1/revelar`)).statusCode, 200);
  const families = [{ id: "afrutado", count: 1, words: [{ id: "afrutado/bayas/mora", count: 1 }] }];
  assert.deepEqual((await e.api("GET", `/catas/${e.id}`)).json().coffees[0].group.families, families);
  assert.deepEqual((await e.state(token)).json().coffees[0].group.families, families);
  const room = await e.app.inject({ url: `/api/cata/${e.code}/room`, headers: { authorization: `Bearer ${e.roomKey}` } });
  assert.deepEqual(room.json().reveal.group.families, families);
});

const coffee = (position, ...rows) => ({ position, identity: { name: `C${position}` }, group: groupPicture(rows, [], "rueda") });

test("the night names the family most people found and its word", () => {
  const f = nightFinale([coffee(1, guest("afrutado/bayas/mora"), guest("afrutado")), coffee(2, guest("afrutado/bayas/mora"), guest("dulce"), guest("dulce"))], [], "rueda");
  assert.deepEqual(f.family, { id: "afrutado", count: 3, word: "afrutado/bayas/mora" });
  assert.equal(f.word, null);
});

test("a family nobody went deeper into stands alone, and a tie goes to wheel order", () => {
  const f = nightFinale([coffee(1, guest("dulce"), guest("afrutado"))], [], "rueda");
  assert.deepEqual(f.family, { id: "afrutado", count: 1, word: null });
});

test("the family's word sums its counts over the coffees, and a tie goes to wheel order", () => {
  const lima = guest("afrutado/citricos/lima");
  const mora = guest("afrutado/bayas/mora");
  const summed = nightFinale([coffee(1, lima, lima), coffee(2, mora), coffee(3, mora), coffee(4, mora)], [], "rueda");
  assert.deepEqual(summed.family, { id: "afrutado", count: 5, word: "afrutado/bayas/mora" });
  const tied = nightFinale([coffee(1, lima), coffee(2, guest("afrutado/bayas"))], [], "rueda");
  assert.deepEqual(tied.family, { id: "afrutado", count: 2, word: "afrutado/bayas" });
});

test("no picks, no family", () => {
  const f = nightFinale([coffee(1, { ...guest(), liking: 4 })], [], "rueda");
  assert.equal(f.family, null);
  assert.equal(f.word, null);
  assert.deepEqual(f.surprises, []);
  assert.deepEqual(f.favourite, [{ position: 1, identity: { name: "C1" }, liking: 4 }]);
  assert.deepEqual(nightFinale([], [], "rueda"), { favourite: [], word: null, family: null, surprises: [] });
});

test("the night's surprises are every coffee's surprises once, in wheel order", () => {
  const f = nightFinale(
    [
      coffee(1, guest("tostado/tabaco"), guest("dulce"), guest("dulce")),
      coffee(2, guest("tostado/tabaco"), guest("afrutado/citricos/lima"), guest("dulce")),
    ],
    [],
    "rueda",
  );
  assert.deepEqual(f.surprises, ["afrutado/citricos/lima", "tostado/tabaco"]);
});

test("an old cata's finale has no family", () => {
  const old = { position: 1, identity: { name: "C1" }, group: groupPicture([guest("miel")], ["miel"]) };
  assert.deepEqual(nightFinale([old], ["miel"]), { favourite: [], word: { word: "miel", count: 1 }, surprises: [] });
});

test("a finished wheel cata sends the night's family", async () => {
  const { e, token } = await tasting("rueda");
  assert.equal((await e.answer(token, 1, { words: ["afrutado/bayas/mora"], liking: 5, done: true })).statusCode, 200);
  assert.equal((await e.api("POST", `/catas/${e.id}/cafes/1/revelar`)).statusCode, 200);
  assert.equal((await e.api("POST", `/catas/${e.id}/terminar`)).statusCode, 200);
  const { finale } = (await e.state(token)).json();
  assert.equal(finale.word, null);
  assert.deepEqual(finale.family, { id: "afrutado", count: 1, word: "afrutado/bayas/mora" });
  assert.deepEqual(finale.surprises, []);
  assert.equal(finale.favourite.length, 1);
});

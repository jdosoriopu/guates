import { test } from "node:test";
import assert from "node:assert/strict";
import { WHEEL, ENTRIES, byWheelOrder, mostPrecise, inkOn, MAX_PICKS } from "../src/cata-wheel.js";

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

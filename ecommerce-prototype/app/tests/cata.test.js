import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import content from "../generated/cata-content.js";
import { coffeeLook, NEUTRAL } from "../src/cata/coffees.js";
import { createDrafts, EMPTY, hasContent } from "../src/cata/drafts.js";
import { routeFor } from "../src/cata/routes.js";

const KEYS = ["chiguiro", "nutria", "colibri", "perezoso", "el_elegante"];
const ILLUSTRATIONS = readdirSync(new URL("../../../guates-design-system/assets/Illustrations/", import.meta.url))
  .filter((f) => f.endsWith(".svg"))
  .map((f) => f.replace(/^ilustracion-|\.svg$/g, ""));

const fakeStorage = () => {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
};

test("routes: guest, room and nothing", () => {
  assert.deepEqual(routeFor("/cata/abc234", ""), { name: "guest", code: "ABC234" });
  assert.deepEqual(routeFor("/cata/ABC234/pantalla", "?k=KEY"), { name: "room", code: "ABC234", key: "KEY" });
  assert.deepEqual(routeFor("/cata", ""), { name: "missing" });
});

test("every content key has a look and unknown keys are neutral", () => {
  assert.equal(ILLUSTRATIONS.length, 10);
  for (const k of KEYS) {
    assert.equal(coffeeLook(k).name, content[k].name);
    assert.ok(ILLUSTRATIONS.includes(coffeeLook(k).art), `${k} art ${coffeeLook(k).art}`);
  }
  assert.deepEqual(coffeeLook(null), NEUTRAL);
  assert.deepEqual(coffeeLook("gato"), NEUTRAL);
});

test("coffee colours are approved pairs", async () => {
  globalThis.window = globalThis;
  globalThis.React = (await import("react")).default;
  await import("../../../guates-design-system/components/bundle.js");
  for (const look of [...KEYS.map(coffeeLook), NEUTRAL]) {
    const pairs = window.Guates.textPairs[look.tone];
    assert.ok(pairs.some((p) => p.ink === look.ink), `${look.tone} / ${look.ink}`);
    assert.ok(pairs.some((p) => p.ink === look.artInk), `${look.tone} / ${look.artInk}`);
  }
});

test("drafts keep answers per coffee and survive a reload", () => {
  const storage = fakeStorage();
  createDrafts({ storage, code: "ABC234" }).set(1, { words: ["miel"] });
  const again = createDrafts({ storage, code: "ABC234" });
  assert.deepEqual(again.get(1), { ...EMPTY, words: ["miel"] });
  assert.deepEqual(again.dirty(), [1]);
  assert.deepEqual(createDrafts({ storage, code: "XYZ789" }).get(1), EMPTY);
  assert.deepEqual(createDrafts({ storage, code: "XYZ789" }).dirty(), []);
});

test("a save only clears the dirty mark if nothing changed meanwhile", () => {
  const drafts = createDrafts({ storage: fakeStorage(), code: "ABC234" });
  drafts.set(1, { words: ["miel"] });
  const sent = JSON.stringify(drafts.get(1));
  drafts.set(1, { liking: 4 });
  drafts.markSaved(1, sent);
  assert.deepEqual(drafts.dirty(), [1]);
  drafts.markSaved(1, JSON.stringify(drafts.get(1)));
  assert.deepEqual(drafts.dirty(), []);
});

test("missed answers are kept and flagged", () => {
  const drafts = createDrafts({ storage: fakeStorage(), code: "ABC234" });
  drafts.set(1, { words: ["miel"], liking: 3 });
  drafts.markMissed(1);
  assert.equal(drafts.get(1).missed, true);
  assert.deepEqual(drafts.dirty(), []);
  assert.deepEqual(drafts.get(1).words, ["miel"]);
  assert.equal(drafts.get(1).liking, 3);
});

test("the token is kept per code and clear forgets everything", () => {
  const storage = fakeStorage();
  const drafts = createDrafts({ storage, code: "ABC234" });
  assert.equal(drafts.token(), null);
  drafts.setToken("t1");
  drafts.set(2, { text: "rico" });
  assert.equal(createDrafts({ storage, code: "ABC234" }).token(), "t1");
  assert.deepEqual(Object.keys(drafts.all()), ["2"]);
  drafts.clear();
  assert.equal(drafts.token(), null);
  assert.deepEqual(drafts.all(), {});
});

test("hasContent", () => {
  assert.equal(hasContent(EMPTY), false);
  assert.equal(hasContent({ ...EMPTY, text: "  " }), false);
  assert.equal(hasContent({ ...EMPTY, liking: 3 }), true);
});

import React from "react";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import content from "../generated/cata-content.js";
import { coffeeLook, NEUTRAL, BODY } from "../src/cata/coffees.js";
import { createDrafts, EMPTY, hasContent } from "../src/cata/drafts.js";
import { safeStorage } from "../src/cata/storage.js";
import { timing } from "../src/cata/deadline.js";
import { processLine, processNote } from "../src/cata/process.js";
import { api as hostApi } from "../src/equipo/api.js";
import { roomLink, routeFor } from "../src/cata/routes.js";
import { createPoller } from "../src/cata/poller.js";
import { ApiError, cataApi } from "../src/cata/api.js";
import { coffeeLocked, coffeeOpen, guestScreen, onlyYours, ownNote, reconcile, leaveCata, nameStore, sharedWith } from "../src/cata/guest-logic.js";
import { createSaveQueue } from "../src/cata/save-queue.js";
import { answeredBy, barsFor, beansFor, echoedInNotes, finaleParts, roomKeyOf, roomScreen, roomKey, peopleInside, readyCount, sawTheChange } from "../src/cata/room-logic.js";
import { qrModules } from "../src/cata/qr.js";
import { STEPS, DONE, firstStep, stepsFor } from "../src/cata/sheet-steps.js";
import { runBeats, shownBeat, watchReducedMotion } from "../src/cata/motion.js";
import { nightLines } from "../src/cata/night.js";
import { entryOf, labelOf, fillOf, known, cupWedges, cupText, familyBars, saidWords, knownGroup, knownFinale } from "../src/cata/wheel-logic.js";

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
  assert.deepEqual(routeFor("/cata/ABC234/pantalla", "#k=KEY"), { name: "room", code: "ABC234", key: "KEY" });
  assert.deepEqual(routeFor("/cata/ABC234/pantalla", ""), { name: "room", code: "ABC234", key: "" });
  assert.deepEqual(routeFor("/cata", ""), { name: "missing" });
});

test("the room link carries its key in the fragment, never in the query", () => {
  const link = roomLink("https://guates.test", "ABC234", "a+b/c=");
  assert.equal(link, "https://guates.test/cata/ABC234/pantalla#k=a%2Bb%2Fc%3D");
  const url = new URL(link);
  assert.equal(url.search, "");
  assert.deepEqual(routeFor(url.pathname, url.hash), { name: "room", code: "ABC234", key: "a+b/c=" });
});

test("malformed codes are missing, not a crash", () => {
  assert.deepEqual(routeFor("/cata/%", ""), { name: "missing" });
  assert.deepEqual(routeFor("/cata/%E0", ""), { name: "missing" });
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

test("a guest who is done comes back to the done screen", () => {
  assert.equal(firstStep({ ...EMPTY, done: true }), "done");
  assert.equal(firstStep(EMPTY), 0);
});

test("the wheel step sits on cream, the others keep their ground", () => {
  assert.deepEqual([stepsFor("rueda")[0].ground, stepsFor("rueda")[0].ink], ["crema-de-papel", "cafe-de-origen"]);
  assert.deepEqual(stepsFor("lista"), STEPS);
  assert.deepEqual(stepsFor("rueda").slice(1), STEPS.slice(1));
});

test("step colours are approved pairs", async () => {
  globalThis.window = globalThis;
  globalThis.React = (await import("react")).default;
  await import("../../../guates-design-system/components/bundle.js");
  const approved = (ground, ink) => window.Guates.textPairs[ground].some((p) => p.ink === ink);
  for (const step of [...STEPS, ...stepsFor("rueda")]) assert.ok(approved(step.ground, step.ink), `${step.key}: ${step.ground} / ${step.ink}`);
  assert.ok(approved(DONE.ground, DONE.ink), `done: ${DONE.ground} / ${DONE.ink}`);
  assert.ok(approved(DONE.ground, DONE.accent), `done: ${DONE.ground} / ${DONE.accent}`);
});

test("reveal band meets large text and the body meets body text", async () => {
  globalThis.window = globalThis;
  globalThis.React = (await import("react")).default;
  await import("../../../guates-design-system/components/bundle.js");
  const ratio = (ground, ink) => window.Guates.textPairs[ground].find((p) => p.ink === ink)?.ratio ?? 0;
  for (const look of [...KEYS.map(coffeeLook), NEUTRAL]) {
    assert.ok(ratio(look.tone, look.ink) >= 3, `band ${look.tone} / ${look.ink}`);
  }
  assert.ok(ratio(BODY.ground, BODY.ink) >= 4.5, `body ${BODY.ground} / ${BODY.ink}`);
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

const flush = () => new Promise((resolve) => setImmediate(resolve));

function fakeEnv(visibilityState = "visible") {
  const listeners = new Set();
  const timers = new Map();
  let nextId = 1;
  const doc = {
    visibilityState,
    addEventListener: (type, fn) => type === "visibilitychange" && listeners.add(fn),
    removeEventListener: (type, fn) => type === "visibilitychange" && listeners.delete(fn),
  };
  return {
    doc,
    timers,
    setTimer: (fn, ms) => {
      timers.set(nextId, { fn, ms });
      return nextId++;
    },
    clearTimer: (id) => timers.delete(id),
    setVisibility(state) {
      doc.visibilityState = state;
      for (const fn of listeners) fn();
    },
    async expire() {
      const [[id, { fn }]] = timers;
      timers.delete(id);
      fn();
      await flush();
    },
  };
}

test("the poller pauses while hidden and catches up when visible again", async () => {
  const env = fakeEnv();
  const calls = [];
  const poller = createPoller({ fetcher: async (v) => (calls.push(v), { version: 1 }), intervalMs: 2000, onData() {}, onFatal() {}, ...env });
  poller.start();
  await flush();
  assert.equal(calls.length, 1);
  assert.equal(env.timers.size, 1);
  const [[armedId, armed]] = env.timers;
  env.setVisibility("hidden");
  assert.equal(env.timers.size, 0);
  armed.fn();
  await flush();
  assert.equal(calls.length, 1, "a timer armed while visible starts no request once hidden");
  assert.ok(armedId);
  env.setVisibility("visible");
  await flush();
  assert.equal(calls.length, 2);
  poller.stop();
});

test("the poller does not start while hidden", async () => {
  const env = fakeEnv("hidden");
  const calls = [];
  const poller = createPoller({ fetcher: async () => (calls.push(1), null), intervalMs: 2000, onData() {}, onFatal() {}, ...env });
  poller.start();
  await flush();
  assert.equal(calls.length, 0);
  assert.equal(env.timers.size, 0);
  poller.stop();
});

test("unchanged answers call no onData and keep polling", async () => {
  const env = fakeEnv();
  const seen = [];
  const poller = createPoller({ fetcher: async () => null, intervalMs: 2000, onData: (d) => seen.push(d), onFatal() {}, ...env });
  poller.start();
  await flush();
  assert.deepEqual(seen, []);
  assert.equal([...env.timers.values()][0].ms, 2000);
  poller.stop();
});

test("401 and 404 stop the poller for good; other failures keep the interval", async () => {
  for (const status of [401, 404]) {
    const env = fakeEnv();
    const fatal = [];
    const poller = createPoller({ fetcher: async () => { throw new ApiError(status, "x", "x"); }, intervalMs: 2000, onData() {}, onFatal: (e) => fatal.push(e.status), ...env });
    poller.start();
    await flush();
    assert.deepEqual(fatal, [status]);
    assert.equal(env.timers.size, 0);
    env.setVisibility("hidden");
    env.setVisibility("visible");
    await flush();
    assert.deepEqual(fatal, [status]);
  }
  for (const status of [0, 500]) {
    const env = fakeEnv();
    let calls = 0;
    const poller = createPoller({ fetcher: async () => { calls++; throw new ApiError(status, "x", "x"); }, intervalMs: 2000, onData() {}, onFatal: () => assert.fail("not fatal"), ...env });
    poller.start();
    await flush();
    assert.equal([...env.timers.values()][0].ms, 2000);
    await env.expire();
    assert.equal(calls, 2);
    assert.equal(env.timers.size, 1);
    poller.stop();
  }
});

test("each poll sends the last version seen", async () => {
  const env = fakeEnv();
  const calls = [];
  const answers = [{ version: 3 }, null, { version: 5 }];
  const poller = createPoller({ fetcher: async (v) => (calls.push(v), answers.shift() ?? null), intervalMs: 2000, onData() {}, onFatal() {}, ...env });
  poller.start();
  await flush();
  await env.expire();
  await env.expire();
  await env.expire();
  assert.deepEqual(calls, [undefined, 3, 3, 5]);
  poller.stop();
});

test("an answer to a poll that was out while the tab was hidden arrives marked as missed", async () => {
  const env = fakeEnv();
  const seen = [];
  let answer;
  const fetcher = () => new Promise((resolve) => (answer = resolve));
  const poller = createPoller({ fetcher, intervalMs: 2000, onData: (d, mark) => seen.push(mark), onFatal() {}, ...env });
  poller.start();
  env.setVisibility("hidden");
  env.setVisibility("visible");
  answer({ version: 2 });
  await flush();
  assert.deepEqual(seen, [{ missed: true }]);
  poller.stop();
});

async function withFetch(response, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => response;
  try {
    await fn();
  } finally {
    globalThis.fetch = original;
  }
}

test("api: 204 is unchanged, an unreadable 2xx is an error, a 409 keeps its code", async () => {
  await withFetch({ ok: true, status: 204, json: async () => assert.fail("no body") }, async () => {
    assert.equal(await cataApi.state("ABC234", "t", 3), null);
  });
  await withFetch({ ok: true, status: 200, json: async () => { throw new SyntaxError("bad"); } }, async () => {
    await assert.rejects(cataApi.state("ABC234", "t", 3), (e) => e instanceof ApiError && e.status === 0 && e.code === "bad_response" && e.message === "No pudimos leer la respuesta. Intenta de nuevo.");
  });
  await withFetch({ ok: true, status: 200, json: async () => null }, async () => {
    await assert.rejects(cataApi.state("ABC234", "t", 3), (e) => e instanceof ApiError && e.status === 0 && e.code === "bad_response");
  });
  await withFetch({ ok: false, status: 409, json: async () => ({ error: "Este café ya se reveló.", code: "locked" }) }, async () => {
    await assert.rejects(cataApi.save("ABC234", "t", 1, {}), (e) => e instanceof ApiError && e.status === 409 && e.code === "locked" && e.message === "Este café ya se reveló.");
  });
});

test("api: the room feed sends its key in a header, not in the address", async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => (calls.push({ url, init }), { ok: true, status: 204 });
  try {
    await cataApi.room("ABC234", "KEY", 3);
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(calls[0].url, "/api/cata/ABC234/room?v=3");
  assert.equal(calls[0].init.headers.Authorization, "Bearer KEY");
});

test("guestScreen follows the session", () => {
  const coffee = (position, state) => ({ position, state, answers: null });
  const withToken = (status, current, coffees = []) => ({ version: 1, session: { name: "C", status, total: 2, words: [] }, current, coffees });
  assert.equal(guestScreen({ version: 1, session: { name: "C", status: "abierta" } }, false), "join");
  assert.equal(guestScreen({ version: 1, session: { name: "C", status: "borrador" } }, false), "not_started");
  assert.equal(guestScreen({ version: 1, session: { name: "C", status: "terminada" } }, false), "over");
  assert.equal(guestScreen(withToken("abierta", null, [coffee(1, "pendiente")]), true), "waiting");
  assert.equal(guestScreen(withToken("abierta", 1, [coffee(1, "abierto")]), true), "sheet");
  assert.equal(guestScreen(withToken("abierta", 1, [coffee(1, "revelado"), coffee(2, "pendiente")]), true), "reveal");
  assert.equal(guestScreen(withToken("terminada", 2, [coffee(1, "revelado"), coffee(2, "revelado")]), true), "summary");
});

test("reconcile flags drafts that missed the reveal", () => {
  const drafts = createDrafts({ storage: fakeStorage(), code: "ABC234" });
  drafts.set(1, { words: ["miel"] });
  drafts.set(2, { liking: 4 });
  const state = { session: { status: "abierta" }, coffees: [{ position: 1, state: "revelado" }, { position: 2, state: "abierto" }] };
  assert.deepEqual(reconcile(drafts, state), [2]);
  assert.equal(drafts.get(1).missed, true);
  assert.deepEqual(drafts.get(1).words, ["miel"]);
  assert.equal(drafts.get(2).missed, undefined);
});

const revealedWith = (answers) => ({ session: { status: "abierta" }, coffees: [{ position: 1, state: "revelado", answers }] });

test("a reveal never erases what the guest wrote after their last save", () => {
  const server = { ...EMPTY, words: ["miel"], sweetness: 2, text: "Primera nota", done: true };
  const drafts = createDrafts({ storage: fakeStorage(), code: "ABC234" });
  drafts.adopt(1, server);
  drafts.set(1, { words: ["miel", "panela"], sweetness: 4, text: "Nueva nota sin señal" });

  assert.deepEqual(reconcile(drafts, revealedWith(server)), []);
  const own = drafts.get(1);
  assert.deepEqual(own.words, ["miel", "panela"]);
  assert.equal(own.sweetness, 4);
  assert.equal(own.text, "Nueva nota sin señal");
  assert.deepEqual(own.counted, server);
  assert.equal(own.missed, undefined);
  assert.deepEqual(drafts.dirty(), []);
  assert.equal(ownNote(own), "Tus últimos cambios no alcanzaron a entrar en el resultado del grupo.");

  // The marks come from the copy that counted: miel is in the group's 2 with this guest, panela's 1 is someone else.
  const group = { people: 2, words: [{ word: "miel", count: 2 }, { word: "panela", count: 1 }] };
  const shared = sharedWith(own, group);
  assert.equal(shared("miel"), true);
  assert.equal(shared("panela"), true);
  const alone = sharedWith(own, { people: 1, words: [{ word: "miel", count: 1 }] });
  assert.equal(alone("miel"), false);
  assert.equal(alone("panela"), false);

  // A reload or a later poll changes nothing.
  const again = createDrafts({ storage: fakeStorage(), code: "ABC234" });
  again.adopt(1, server);
  again.set(1, { text: "Otra" });
  reconcile(again, revealedWith(server));
  reconcile(again, revealedWith(server));
  assert.equal(again.get(1).text, "Otra");
  assert.deepEqual(again.get(1).counted, server);
});

test("a draft that matches what the server counted is simply clean, whatever the order or the spaces", () => {
  const server = { ...EMPTY, words: ["miel", "panela"], liking: 4, text: "Rico" };
  const drafts = createDrafts({ storage: fakeStorage(), code: "ABC234" });
  drafts.set(1, { words: ["panela", "miel"], liking: 4, text: "Rico  ", done: true });
  reconcile(drafts, revealedWith(server));
  const own = drafts.get(1);
  assert.equal(own.counted, undefined);
  assert.equal(own.missed, undefined);
  assert.deepEqual(drafts.dirty(), []);
  assert.equal(ownNote(own), null);
  assert.equal(sharedWith(own, { people: 2, words: [{ word: "miel", count: 2 }, { word: "panela", count: 1 }] })("miel"), true);
  assert.equal(sharedWith(own, { people: 2, words: [{ word: "miel", count: 2 }, { word: "panela", count: 1 }] })("panela"), false);
});

test("a draft the server never got is kept and marked as missed; a counted guest is never told so", () => {
  const server = { ...EMPTY, words: ["miel"], liking: 4 };
  const lost = createDrafts({ storage: fakeStorage(), code: "ABC234" });
  lost.set(1, { words: ["miel"] });
  reconcile(lost, revealedWith(null));
  assert.equal(lost.get(1).missed, true);
  assert.deepEqual(lost.get(1).words, ["miel"]);
  assert.equal(ownNote(lost.get(1)), "No alcanzó a entrar en el resultado del grupo.");
  assert.equal(sharedWith(lost.get(1), { people: 1, words: [{ word: "miel", count: 1 }] })("miel"), true);

  // The server shows it did count after all: no longer missed, and the phone's own version stays.
  reconcile(lost, revealedWith(server));
  assert.equal(lost.get(1).missed, undefined);
  assert.deepEqual(lost.get(1).words, ["miel"]);
  assert.deepEqual(lost.get(1).counted, server);

  const same = createDrafts({ storage: fakeStorage(), code: "ABC234" });
  same.set(1, { words: ["miel"], liking: 4 });
  same.markMissed(1);
  reconcile(same, revealedWith(server));
  assert.equal(same.get(1).missed, undefined);
  assert.equal(same.get(1).counted, undefined);
});

test("a save the server took but whose answer never arrived counts once the reveal shows it", async () => {
  const lostReply = deferred();
  const q = queueFor({ save: () => lostReply.promise });
  q.drafts.set(1, { words: ["miel"], text: "Dulce" });
  q.queue.send(1);
  const state = revealedWith({ ...EMPTY, words: ["miel"], text: "Dulce" });
  reconcile(q.drafts, state, q.queue.busy);
  assert.deepEqual(q.drafts.dirty(), [1], "undecided while the save is in flight");
  lostReply.reject(new ApiError(0, "network", "x"));
  await settle();
  reconcile(q.drafts, state, q.queue.busy);
  const own = q.drafts.get(1);
  assert.equal(own.missed, undefined);
  assert.equal(own.counted, undefined);
  assert.deepEqual(q.drafts.dirty(), []);
});

test("a finished cata sends nothing more and leaves an unrevealed coffee's notes alone", () => {
  const drafts = createDrafts({ storage: fakeStorage(), code: "ABC234" });
  drafts.set(1, { words: ["miel"] });
  drafts.set(2, { liking: 4 });
  const state = { session: { status: "terminada" }, coffees: [{ position: 1, state: "revelado", answers: null }, { position: 2, state: "abierto", answers: null }] };
  assert.deepEqual(reconcile(drafts, state), []);
  assert.equal(drafts.get(1).missed, true);
  assert.deepEqual(drafts.get(2), { ...EMPTY, liking: 4 });
  assert.equal(coffeeOpen(state, 2), false);
  assert.equal(coffeeOpen({ ...state, session: { status: "abierta" } }, 2), true);
  assert.equal(coffeeOpen({ ...state, session: { status: "abierta" } }, 1), false);
  assert.equal(coffeeOpen(null, 1), false);
});

test("a save refused because the cata ended is not retried and shows no error", async () => {
  let n = 0;
  const q = queueFor({ save: async () => (n++, Promise.reject(new ApiError(409, "finished", "Esta cata ya terminó."))) });
  q.drafts.set(1, { liking: 3 });
  q.queue.send(1);
  await settle();
  q.queue.send(1);
  await settle();
  assert.equal(n, 1);
  assert.equal(q.timers.pending().length, 0);
  assert.equal(q.statuses.at(-1).status, null);
});

const brokenStores = {
  denied: () => {
    throw new DOMException("denied", "SecurityError");
  },
  unreadable: () => ({
    getItem: () => {
      throw new Error("no read");
    },
    setItem: () => {
      throw new Error("no write");
    },
    removeItem: () => {
      throw new Error("no remove");
    },
  }),
};

test("storage: a blocked or unreadable store falls back to memory for the life of the page", () => {
  for (const [name, getStore] of Object.entries(brokenStores)) {
    const storage = safeStorage(getStore);
    assert.equal(storage.getItem("a"), null, name);
    storage.setItem("a", "1");
    assert.equal(storage.getItem("a"), "1", name);
    storage.removeItem("a");
    assert.equal(storage.getItem("a"), null, name);
    assert.equal(storage.persistent(), false, name);
  }
  const fine = safeStorage(fakeStorage);
  fine.setItem("a", "1");
  assert.equal(fine.getItem("a"), "1");
  assert.equal(fine.persistent(), true);
});

test("storage: a full store keeps the newer value in memory and forgets what is removed", () => {
  const real = fakeStorage();
  real.setItem("a", "viejo");
  let full = false;
  const storage = safeStorage(() => ({
    getItem: real.getItem,
    setItem: (k, v) => {
      if (full) throw new DOMException("full", "QuotaExceededError");
      real.setItem(k, v);
    },
    removeItem: () => {
      throw new Error("no remove");
    },
  }));
  assert.equal(storage.getItem("a"), "viejo");
  assert.equal(storage.persistent(), true);
  full = true;
  storage.setItem("a", "nuevo");
  assert.equal(storage.getItem("a"), "nuevo");
  assert.equal(storage.persistent(), false);
  storage.removeItem("a");
  assert.equal(storage.getItem("a"), null, "the stale stored copy must not come back");
  full = false;
  storage.setItem("a", "otro");
  assert.equal(storage.getItem("a"), "otro");
  assert.equal(real.getItem("a"), "otro");
  assert.equal(storage.persistent(), true);
});

test("a join whose token cannot be stored still works, and so do drafts, names and leaving", () => {
  for (const getStore of Object.values(brokenStores)) {
    const storage = safeStorage(getStore);
    const drafts = createDrafts({ storage, code: "ABC234" });
    const names = nameStore(storage, "ABC234");
    assert.equal(drafts.token(), null);
    assert.equal(names.get(), null);
    drafts.setToken("t1");
    names.set("Ana");
    drafts.set(1, { words: ["miel"] });
    assert.equal(drafts.token(), "t1");
    assert.equal(names.get(), "Ana");
    assert.deepEqual(drafts.dirty(), [1]);
    assert.equal(roomKey({ storage, code: "ABC234", fromUrl: "KEY" }), "KEY");
    assert.equal(roomKey({ storage, code: "ABC234", fromUrl: "" }), "KEY");
    leaveCata({ drafts, names });
    assert.equal(drafts.token(), null);
    assert.equal(names.get(), null);
  }
});

test("the offline line only promises the phone keeps the answers when it really can", async () => {
  for (const [persistent, line] of [
    [true, "Sin conexión, lo guardamos en tu teléfono"],
    [false, "Sin conexión. Deja esta página abierta para no perder tus respuestas."],
  ]) {
    const q = queueFor({ persistent: () => persistent, save: async () => Promise.reject(new ApiError(0, "network", "x")) });
    q.drafts.set(1, { liking: 3 });
    q.queue.send(1);
    await settle();
    assert.deepEqual(q.statuses.at(-1), { status: "offline", message: line });
  }
});

const never = () => new Promise(() => {});

async function withStalledFetch(fetchImpl, fn) {
  const original = globalThis.fetch;
  const before = timing.requestMs;
  globalThis.fetch = fetchImpl;
  timing.requestMs = 20;
  try {
    await fn();
  } finally {
    globalThis.fetch = original;
    timing.requestMs = before;
  }
}

test("api: a request that stalls, or whose body never arrives, ends as a network error and is aborted", async () => {
  const signals = [];
  await withStalledFetch((url, init) => (signals.push(init.signal), never()), async () => {
    await assert.rejects(cataApi.state("ABC234", "t", 3), (e) => e instanceof ApiError && e.status === 0);
    assert.equal(signals[0].aborted, true);
    await assert.rejects(hostApi.pollCata(7, 3), (e) => e.status === 0);
    assert.equal(signals[1].aborted, true);
  });
  await withStalledFetch(async () => ({ ok: true, status: 200, json: never }), async () => {
    await assert.rejects(cataApi.save("ABC234", "t", 1, {}), (e) => e instanceof ApiError && e.status === 0);
  });
});

test("api: stopping aborts the request in flight", async () => {
  const signals = [];
  const stop = new AbortController();
  await withStalledFetch((url, init) => (signals.push(init.signal), never()), async () => {
    timing.requestMs = 60_000;
    const pending = cataApi.state("ABC234", "t", 3, { signal: stop.signal });
    stop.abort();
    await assert.rejects(pending, (e) => e.status === 0);
    assert.equal(signals[0].aborted, true);
  });
});

test("a stalled poll recovers on the next tick, and stopping aborts the one in flight", async () => {
  const env = fakeEnv();
  const seen = [];
  const signals = [];
  let n = 0;
  await withStalledFetch(
    (url, init) => (signals.push(init.signal), ++n === 1 ? never() : Promise.resolve({ ok: true, status: 200, json: async () => ({ version: n }) })),
    async () => {
      const poller = createPoller({ fetcher: (v, opts) => cataApi.state("ABC234", "t", v, opts), intervalMs: 2000, onData: (d) => seen.push(d.version), onFatal() {}, ...env });
      poller.start();
      await new Promise((r) => setTimeout(r, 60));
      assert.deepEqual(seen, []);
      assert.equal(env.timers.size, 1, "the stalled poll was given up and the next one is scheduled");
      await env.expire();
      assert.deepEqual(seen, [2]);

      timing.requestMs = 60_000;
      n = 0;
      await env.expire();
      assert.equal(signals.at(-1).aborted, false);
      poller.stop();
      assert.equal(signals.at(-1).aborted, true);
    },
  );
});

test("after three failed polls in a row the poller says so, and takes it back on the next answer", async () => {
  const env = fakeEnv();
  const trouble = [];
  const answers = ["fail", "fail", "ok", "fail", "fail", "fail", "fail", "unchanged"];
  const poller = createPoller({
    fetcher: async () => {
      const next = answers.shift();
      if (next === "fail") throw new ApiError(0, "network", "x");
      return next === "ok" ? { version: 1 } : null;
    },
    intervalMs: 2000,
    onData() {},
    onFatal() {},
    onTrouble: (flag) => trouble.push(flag),
    ...env,
  });
  poller.start();
  await flush();
  for (let i = 0; i < 4; i++) await env.expire();
  assert.deepEqual(trouble, []);
  await env.expire();
  assert.deepEqual(trouble, [true]);
  await env.expire();
  assert.deepEqual(trouble, [true]);
  await env.expire();
  assert.deepEqual(trouble, [true, false]);
  poller.stop();
});

test("a stalled save is retried, and the next coffee is not held back by it", async () => {
  const calls = [];
  let open = 1;
  await withStalledFetch(
    (url) => (calls.push(url), calls.length === 1 ? never() : Promise.resolve({ ok: true, status: 200, json: async () => ({ savedAt: "x" }) })),
    async () => {
      const q = queueFor({ open: (p) => p === open, save: (p, a, opts) => cataApi.save("ABC234", "t", p, a, opts) });
      q.drafts.set(1, { words: ["miel"] });
      q.queue.send(1);
      assert.equal(q.statuses.at(-1).status, "saving");
      await new Promise((r) => setTimeout(r, 60));
      assert.equal(q.statuses.at(-1).status, "offline");
      assert.equal(q.timers.pending().length, 1, "a retry is waiting");

      // The host reveals coffee 1 and opens coffee 2 while that save never got through.
      open = 2;
      const state = { session: { status: "abierta" }, coffees: [{ position: 1, state: "revelado", answers: null }, { position: 2, state: "abierto", answers: null }] };
      assert.deepEqual(reconcile(q.drafts, state, q.queue.busy), []);
      assert.equal(q.drafts.get(1).missed, true);
      q.drafts.set(2, { liking: 5 });
      q.queue.change(2);
      q.timers.pending().find((t) => t.ms === 600).fn();
      await settle();
      assert.deepEqual(calls, ["/api/cata/ABC234/answers/1", "/api/cata/ABC234/answers/2"]);
      assert.deepEqual(q.drafts.dirty(), []);
      assert.deepEqual(q.drafts.get(1).words, ["miel"]);
      assert.equal(q.statuses.at(-1).status, "saved");
    },
  );
});

test("a stalled save for an open coffee goes out again when its retry fires", async () => {
  let n = 0;
  await withStalledFetch(
    () => (++n === 1 ? never() : Promise.resolve({ ok: true, status: 200, json: async () => ({ savedAt: "x" }) })),
    async () => {
      const q = queueFor({ save: (p, a, opts) => cataApi.save("ABC234", "t", p, a, opts) });
      q.drafts.set(1, { words: ["miel"] });
      q.queue.send(1);
      await new Promise((r) => setTimeout(r, 60));
      await q.timers.fire();
      assert.equal(n, 2);
      assert.deepEqual(q.drafts.dirty(), []);
      assert.equal(q.statuses.at(-1).status, "saved");
    },
  );
});

test("stopping the queue aborts the save in flight and schedules nothing", async () => {
  const signals = [];
  await withStalledFetch((url, init) => (signals.push(init.signal), never()), async () => {
    timing.requestMs = 60_000;
    const q = queueFor({ save: (p, a, opts) => cataApi.save("ABC234", "t", p, a, opts) });
    q.drafts.set(1, { words: ["miel"] });
    q.queue.send(1);
    q.queue.stop();
    await settle();
    assert.equal(signals[0].aborted, true);
    assert.equal(q.timers.pending().length, 0);
    assert.deepEqual(q.drafts.dirty(), [1]);
  });
});

test("every known process has one plain line and anything else gets the general one", () => {
  const lines = ["Natural", "natural", "LAVADO", "Honey"].map(processNote);
  for (const line of lines) {
    assert.match(line, /^[A-ZÁÉÍÓÚ].*\.$/);
    assert.ok(line.length <= 140, line);
    assert.doesNotMatch(line, /[!¡]/);
  }
  assert.equal(lines[0], lines[1]);
  assert.equal(new Set(lines).size, 3);
  assert.match(processNote("Natural"), /fruta/);
  assert.match(processNote("Lavado"), /agua/);
  assert.match(processNote("Honey"), /miel/);
  const general = processNote("Anaeróbico 72 horas");
  assert.ok(!lines.includes(general));
  assert.match(general, /proceso/i);
  assert.equal(processNote("  "), null);
  assert.equal(processNote(null), null);
  assert.equal(processLine("Natural"), "proceso natural");
  assert.equal(processLine(null), null);
});

test("leaving a cata forgets the token, the name and every draft", () => {
  const storage = fakeStorage();
  const drafts = createDrafts({ storage, code: "ABC234" });
  const names = nameStore(storage, "ABC234");
  drafts.setToken("t1");
  names.set("Ana");
  drafts.set(1, { words: ["miel"], text: "dulce" });
  leaveCata({ drafts, names });
  const again = createDrafts({ storage, code: "ABC234" });
  assert.equal(again.token(), null);
  assert.equal(names.get(), null);
  assert.deepEqual(again.all(), {});
  assert.deepEqual(again.get(1), EMPTY);
});

function fakeTimers() {
  const pending = new Map();
  let next = 1;
  return {
    setTimer: (fn, ms) => (pending.set(next, { fn, ms }), next++),
    clearTimer: (id) => pending.delete(id),
    pending: () => [...pending.values()],
    async fire() {
      const [[id, t]] = [...pending];
      pending.delete(id);
      t.fn();
      await settle();
    },
  };
}
const settle = () => new Promise((r) => setImmediate(r));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
};

function queueFor({ save, open = () => true, persistent, drafts = createDrafts({ storage: fakeStorage(), code: "ABC234" }) } = {}) {
  const timers = fakeTimers();
  const statuses = [];
  let removed = 0;
  let settled = 0;
  const queue = createSaveQueue({
    drafts,
    save,
    isOpen: open,
    persistent,
    onStatus: (s) => statuses.push(s),
    onRemoved: () => removed++,
    onSettled: () => settled++,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  return { queue, drafts, timers, statuses, removed: () => removed, settled: () => settled };
}

test("a send that arrives during a save never leaves the status at saving", async () => {
  const first = deferred();
  const calls = [];
  const q = queueFor({ save: (p, a) => (calls.push(a), first.promise) });
  q.drafts.set(1, { words: ["miel"] });
  q.queue.send(1);
  q.queue.send(1);
  assert.equal(q.statuses.at(-1).status, "saving");
  first.resolve({ savedAt: "x" });
  await settle();
  assert.equal(calls.length, 1);
  assert.deepEqual(q.drafts.dirty(), []);
  assert.equal(q.statuses.at(-1).status, "saved");
});

test("a 503 shows a message and retries until it saves", async () => {
  let n = 0;
  const q = queueFor({ save: async () => (++n === 1 ? Promise.reject(new ApiError(503, "server_error", "x")) : { savedAt: "x" }) });
  q.drafts.set(1, { liking: 3 });
  q.queue.send(1);
  await settle();
  assert.equal(q.statuses.at(-1).status, "retrying");
  assert.match(q.statuses.at(-1).message, /intentamos de nuevo/);
  assert.equal(q.timers.pending().length, 1);
  await q.timers.fire();
  assert.equal(n, 2);
  assert.equal(q.statuses.at(-1).status, "saved");
  assert.deepEqual(q.drafts.dirty(), []);
});

test("retries stop once the coffee is no longer open", async () => {
  let open = true;
  let n = 0;
  const q = queueFor({ open: () => open, save: async () => (n++, Promise.reject(new ApiError(0, "network", "x"))) });
  q.drafts.set(1, { liking: 3 });
  q.queue.send(1);
  await settle();
  assert.equal(q.statuses.at(-1).status, "offline");
  open = false;
  await q.timers.fire();
  assert.equal(n, 1);
  assert.equal(q.timers.pending().length, 0);
  assert.deepEqual(q.drafts.dirty(), [1]);
  assert.equal(q.statuses.at(-1).status, null);
});

test("a 400 shows the server's message once and does not loop", async () => {
  let n = 0;
  const q = queueFor({ save: async () => (n++, Promise.reject(new ApiError(400, "invalid_answers", "Revisa tus respuestas."))) });
  q.drafts.set(1, { liking: 3 });
  q.queue.send(1);
  await settle();
  assert.deepEqual(q.statuses.at(-1), { status: "error", message: "Revisa tus respuestas." });
  assert.equal(q.timers.pending().length, 0);
  q.queue.send(1);
  await settle();
  assert.equal(n, 1);
  assert.deepEqual(q.drafts.dirty(), [1]);
});

test("a 401 while saving goes through the removed flow", async () => {
  const q = queueFor({ save: async () => Promise.reject(new ApiError(401, "unknown_guest", "Ya no estás en esta cata.")) });
  q.drafts.set(1, { liking: 3 });
  q.queue.send(1);
  await settle();
  assert.equal(q.removed(), 1);
});

test("a reveal during a save waits for it, and the acknowledged answers are not missed", async () => {
  const inFlight = deferred();
  const q = queueFor({ save: () => inFlight.promise });
  q.drafts.set(1, { words: ["miel"] });
  q.queue.send(1);
  const answers = q.drafts.get(1);
  const state = { session: { status: "abierta" }, coffees: [{ position: 1, state: "revelado", answers }] };
  assert.deepEqual(reconcile(q.drafts, state, q.queue.busy), []);
  assert.equal(q.drafts.get(1).missed, undefined);
  inFlight.resolve({ savedAt: "x" });
  await settle();
  assert.equal(q.settled(), 1);
  reconcile(q.drafts, state, q.queue.busy);
  assert.equal(q.drafts.get(1).missed, undefined);
  assert.deepEqual(q.drafts.dirty(), []);
});

test("a locked reply leaves the decision to the revealed state", async () => {
  const q = queueFor({ save: async () => Promise.reject(new ApiError(409, "locked", "Este café ya se reveló.")) });
  q.drafts.set(1, { words: ["miel"] });
  q.queue.send(1);
  await settle();
  assert.equal(q.settled(), 1);
  assert.equal(q.statuses.at(-1).status, null);
  reconcile(q.drafts, { session: { status: "abierta" }, coffees: [{ position: 1, state: "revelado", answers: null }] }, q.queue.busy);
  assert.equal(q.drafts.get(1).missed, true);
});

test("settling never resends at once: a failure waits for its retry and a locked coffee is not sent again", async () => {
  let n = 0;
  let fail = new ApiError(0, "network", "x");
  const q = queueFor({ save: async () => (n++, Promise.reject(fail)) });
  q.drafts.set(1, { words: ["miel"] });
  q.queue.send(1);
  await settle();
  q.queue.send(1);
  await settle();
  assert.equal(n, 1);
  assert.equal(q.statuses.at(-1).status, "offline");

  fail = new ApiError(409, "locked", "Este café ya se reveló.");
  await q.timers.fire();
  assert.equal(n, 2);
  q.queue.send(1);
  q.queue.change(1);
  await q.timers.fire();
  assert.equal(n, 2);
});

test("a debounce that expires after its draft was already saved still settles the status", async () => {
  const q = queueFor({ save: async () => ({ savedAt: "x" }) });
  q.drafts.set(1, { words: ["miel"] });
  q.queue.change(1);
  q.queue.send(1);
  await settle();
  assert.deepEqual(q.drafts.dirty(), []);
  await q.timers.fire();
  assert.equal(q.timers.pending().length, 0);
  assert.equal(q.statuses.at(-1).status, "saved");
});

test("a send queued during a failing save waits for the backoff and the failure line is shown", async () => {
  const first = deferred();
  let n = 0;
  const q = queueFor({ save: () => (++n === 1 ? first.promise : Promise.resolve({ savedAt: "x" })) });
  q.drafts.set(1, { liking: 3 });
  q.queue.send(1);
  q.queue.send(1);
  first.reject(new ApiError(503, "server_error", "x"));
  await settle();
  assert.equal(n, 1);
  assert.equal(q.statuses.at(-1).status, "retrying");
  assert.equal(q.timers.pending().length, 1);
  assert.equal(q.settled(), 1);
  await q.timers.fire();
  assert.equal(n, 2);
  assert.equal(q.statuses.at(-1).status, "saved");
});

test("an edit reverted to a refused answer keeps the error, never saved", async () => {
  let n = 0;
  const q = queueFor({ save: async () => (n++, Promise.reject(new ApiError(400, "invalid_answers", "Revisa tus respuestas."))) });
  q.drafts.set(1, { liking: 3 });
  q.queue.send(1);
  await settle();
  q.drafts.set(1, { liking: 4 });
  q.queue.change(1);
  assert.equal(q.statuses.at(-1).status, "saving");
  q.drafts.set(1, { liking: 3 });
  q.queue.change(1);
  assert.equal(q.statuses.at(-1).status, "error");
  await q.timers.fire();
  assert.equal(n, 1);
  assert.deepEqual(q.drafts.dirty(), [1]);
  assert.deepEqual(q.statuses.at(-1), { status: "error", message: "Revisa tus respuestas." });
});

test("a locked dirty draft never settles to saved", async () => {
  let n = 0;
  const q = queueFor({ save: async () => (n++, Promise.reject(new ApiError(409, "locked", "Este café ya se reveló."))) });
  q.drafts.set(1, { liking: 3 });
  q.queue.send(1);
  await settle();
  q.drafts.set(1, { liking: 4 });
  q.queue.change(1);
  await q.timers.fire();
  q.queue.send(1);
  await settle();
  assert.equal(n, 1);
  assert.deepEqual(q.drafts.dirty(), [1]);
  assert.ok(q.statuses.every((s, i) => i === 0 || s.status !== "saved"));
  assert.equal(q.statuses.at(-1).status, null);
});

test("an edit during a pending retry keeps the retry's line until the edit goes out", async () => {
  let n = 0;
  const q = queueFor({ save: async () => (n++, Promise.reject(new ApiError(0, "network", "x"))) });
  q.drafts.set(1, { liking: 3 });
  q.queue.send(1);
  await settle();
  q.drafts.set(1, { liking: 4 });
  q.queue.change(1);
  assert.equal(q.statuses.at(-1).status, "offline");
  q.queue.send(1);
  assert.equal(n, 1);
  assert.equal(q.statuses.at(-1).status, "offline");
  const debounce = q.timers.pending().find((t) => t.ms === 600);
  debounce.fn();
  assert.equal(q.statuses.at(-1).status, "saving");
  await settle();
  assert.equal(n, 2);
  assert.equal(q.statuses.at(-1).status, "offline");
});

test("with nothing in flight or scheduled, a dirty open draft is sent and a clean queue says nothing", async () => {
  let n = 0;
  const q = queueFor({ save: async () => (n++, { savedAt: "x" }) });
  q.queue.send(1);
  assert.deepEqual(q.statuses, [{ status: null, message: null }]);
  q.drafts.set(1, { liking: 3 });
  q.queue.send(2);
  await settle();
  assert.equal(n, 1);
  assert.equal(q.statuses.at(-1).status, "saved");
});

const roomState = (over = {}) => ({ session: { status: "abierta", total: 2, code: "ABC234", name: "Cata" }, guests: 0, current: null, reveal: null, ...over });

test("the room screen picks its view from the room state", () => {
  assert.equal(roomScreen(roomState({ session: { status: "borrador" } })), "waiting");
  assert.equal(roomScreen(roomState()), "waiting");
  assert.equal(roomScreen(roomState({ current: { position: 1, state: "abierto", done: 0 } })), "tasting");
  assert.equal(roomScreen(roomState({ current: { position: 1, state: "revelado", done: 0 }, reveal: { position: 1 } })), "reveal");
  assert.equal(roomScreen(roomState({ session: { status: "terminada" }, current: { position: 2, state: "revelado" }, reveal: { position: 2 } })), "over");
});

test("a coffee answered only in the guests' own words still says how many answered", () => {
  assert.equal(answeredBy(1), "1 persona anotó este café.");
  assert.equal(answeredBy(4), "4 personas anotaron este café.");
});

test("the room counts read in Spanish", () => {
  assert.equal(peopleInside(0), "0 personas dentro");
  assert.equal(peopleInside(1), "1 persona dentro");
  assert.equal(peopleInside(12), "12 personas dentro");
  assert.equal(readyCount(0, 1), "0 de 1 listos");
  assert.equal(readyCount(3, 7), "3 de 7 listos");
});

test("the room key is read once from the address and then kept for this tab", () => {
  const storage = fakeStorage();
  assert.equal(roomKey({ storage, code: "ABC234", fromUrl: "KEY" }), "KEY");
  assert.equal(roomKey({ storage, code: "ABC234", fromUrl: "" }), "KEY");
  assert.equal(roomKey({ storage, code: "XYZ789", fromUrl: "" }), "");
  assert.equal(roomKey({ storage, code: "ABC234", fromUrl: "OTRA" }), "OTRA");
  assert.equal(roomKey({ storage: null, code: "ABC234", fromUrl: "" }), "");
});

test("the QR has a four-module quiet zone around a readable code", () => {
  const { size, dark } = qrModules("http://127.0.0.1:4174/cata/ABC234");
  const inner = size - 8;
  assert.ok(inner >= 21 && (inner - 17) % 4 === 0, `inner size ${inner}`);
  for (let i = 0; i < size; i++) {
    for (const j of [0, 1, 2, 3, size - 4, size - 3, size - 2, size - 1]) {
      assert.equal(dark(i, j), false);
      assert.equal(dark(j, i), false);
    }
  }
  // The finder pattern's corner module sits just inside the quiet zone.
  assert.equal(dark(4, 4), true);
  assert.equal(dark(4, size - 5), true);
});

const counted = (pairs) => pairs.map(([word, count]) => ({ word, count }));

test("guestScreen and roomScreen know the pause", () => {
  const state = { version: 1, session: { name: "C", status: "abierta", total: 2, words: [] }, current: 1, coffees: [{ position: 1, state: "recuento", answers: null, group: { people: 0, words: [], surprises: [] } }] };
  assert.equal(guestScreen(state, true), "count");
  const count = { position: 1, group: { people: 0, words: [], surprises: [] } };
  assert.equal(roomScreen(roomState({ current: { position: 1, state: "recuento", done: 0 }, count })), "count");
});

test("a draft that missed the first tap is flagged at the count, not erased", () => {
  const atCount = (answers) => ({ session: { status: "abierta" }, coffees: [{ position: 1, state: "recuento", answers }] });
  assert.equal(coffeeLocked({ state: "recuento" }), true);
  assert.equal(coffeeLocked({ state: "revelado" }), true);
  assert.equal(coffeeLocked({ state: "abierto" }), false);

  const lost = createDrafts({ storage: fakeStorage(), code: "ABC234" });
  lost.set(1, { words: ["miel"] });
  assert.deepEqual(reconcile(lost, atCount(null)), []);
  assert.equal(lost.get(1).missed, true);
  assert.deepEqual(lost.get(1).words, ["miel"]);

  const server = { ...EMPTY, words: ["miel"] };
  const partly = createDrafts({ storage: fakeStorage(), code: "ABC234" });
  partly.adopt(1, server);
  partly.set(1, { words: ["miel", "panela"] });
  assert.deepEqual(reconcile(partly, atCount(server)), []);
  assert.deepEqual(partly.get(1).counted, server);
  assert.deepEqual(partly.get(1).words, ["miel", "panela"]);
});

test("onlyYours lists the guest's counted words that surprised the room", () => {
  const group = { people: 3, words: counted([["miel", 2], ["vino", 1]]), surprises: ["vino"] };
  assert.deepEqual(onlyYours({ ...EMPTY, words: ["miel", "vino"] }, group), ["vino"]);
  assert.deepEqual(onlyYours({ ...EMPTY, words: ["miel", "vino"], missed: true }, group), []);
  // Partly counted: the word that counted is the guest's, a newer word that never reached the server is not.
  const flores = { ...group, surprises: ["vino", "flores"] };
  assert.deepEqual(onlyYours({ ...EMPTY, words: ["miel", "flores"], counted: { ...EMPTY, words: ["miel", "vino"] } }, flores), ["vino"]);
});

test("the room's bars leave the surprises out", () => {
  const { shown, more } = barsFor({ words: counted([["miel", 3], ["vino", 1], ["flores", 1]]), surprises: ["vino"] });
  assert.deepEqual(shown.map((w) => w.word), ["miel", "flores"]);
  assert.equal(more, 0);

  const eight = counted([["a", 1], ["b", 5], ["c", 4], ["d", 3], ["e", 3], ["f", 2], ["g", 2], ["h", 1]]);
  const many = barsFor({ words: [...eight, { word: "z", count: 1 }], surprises: ["z"] });
  assert.deepEqual(many.shown.map((w) => w.word), ["b", "c", "d", "e", "f", "g"]);
  assert.equal(many.more, 2);
});

test("beats play in order, and jump to the end when they should not play", () => {
  const timers = [];
  const seen = [];
  const setTimer = (fn, ms) => (timers.push({ fn, ms }), timers.length);
  runBeats({ count: 3, gap: 500, play: true, reduced: false, onBeat: (n) => seen.push(n), setTimer, clearTimer: () => {} });
  assert.deepEqual(seen, [1]);
  timers.shift().fn();
  timers.shift().fn();
  assert.deepEqual(seen, [1, 2, 3]);
  assert.equal(timers.length, 0);

  for (const opts of [{ play: false, reduced: false }, { play: true, reduced: true }]) {
    const jumped = [];
    runBeats({ count: 3, gap: 500, ...opts, onBeat: (n) => jumped.push(n), setTimer: () => assert.fail("no timer"), clearTimer: () => {} });
    assert.deepEqual(jumped, [3]);
  }
});

test("stopping cancels the beats still to come", () => {
  const timers = new Map();
  let nextId = 1;
  const seen = [];
  const setTimer = (fn) => (timers.set(nextId, fn), nextId++);
  const clearTimer = (id) => timers.delete(id);
  const runDue = () => [...timers].forEach(([id, fn]) => (timers.delete(id), fn()));
  const stop = runBeats({ count: 3, gap: 500, play: true, reduced: false, onBeat: (n) => seen.push(n), setTimer, clearTimer });
  runDue();
  stop();
  runDue();
  runDue();
  assert.deepEqual(seen, [1, 2], "no beat comes after stop()");
  assert.equal(timers.size, 0);
});

test("the hook shows the last beat at once when motion is reduced, even as the count changes", () => {
  const ranThree = { count: 3, play: true, n: 3 };
  assert.equal(shownBeat({ count: 5, play: true, reduced: true, beat: ranThree }), 5);
  assert.equal(shownBeat({ count: 5, play: false, reduced: false, beat: ranThree }), 5);
  assert.equal(shownBeat({ count: 3, play: true, reduced: true, beat: { count: 3, play: true, n: 1 } }), 3);
  assert.equal(shownBeat({ count: 5, play: true, reduced: false, beat: ranThree }), 0);
  assert.equal(shownBeat({ count: 3, play: true, reduced: false, beat: { count: 3, play: false, n: 3 } }), 0);
  assert.equal(shownBeat({ count: 3, play: true, reduced: false, beat: { count: 3, play: true, n: 2 } }), 2);
});

test("turning on reduced motion mid-sequence is heard, and the listener goes away on cleanup", () => {
  const listeners = new Set();
  const list = { matches: false, addEventListener: (_, fn) => listeners.add(fn), removeEventListener: (_, fn) => listeners.delete(fn) };
  const win = { matchMedia: (q) => (assert.equal(q, "(prefers-reduced-motion: reduce)"), list) };
  const heard = [];
  const unwatch = watchReducedMotion((r) => heard.push(r), win);
  for (const fn of listeners) fn({ matches: true });
  assert.deepEqual(heard, [false, true]);
  unwatch();
  assert.equal(listeners.size, 0);
  assert.doesNotThrow(() => watchReducedMotion(() => assert.fail("no window"), undefined)());
});

test("a screen only plays what it saw happen", () => {
  assert.equal(sawTheChange(null, "count:1"), false);
  assert.equal(sawTheChange("tasting:1", "count:1"), true);
  assert.equal(sawTheChange("count:1", "count:1"), false);
  const session = { status: "en_curso" };
  assert.equal(roomKeyOf({ session, current: { position: 2, state: "abierto", done: 0 }, count: null, reveal: null }), "tasting:2");
  assert.equal(roomKeyOf({ session, current: { position: 2, state: "recuento", done: 3 }, count: { position: 2, group: {} }, reveal: null }), "count:2");
  assert.equal(roomKeyOf({ session, current: { position: 2, state: "revelado", done: 3 }, count: null, reveal: { position: 2 } }), "reveal:2");
  assert.equal(roomKeyOf({ session, current: null, count: null, reveal: null }), "waiting:");
});

test("averages round to whole beans", () => {
  assert.equal(beansFor(3.5), 4);
  assert.equal(beansFor(2.4), 2);
});

test("a room word is echoed in Guates's notes whatever the accents or case", () => {
  assert.equal(echoedInNotes("jazmin", "Jazmín y durazno en almíbar"), true);
  assert.equal(echoedInNotes("miel", "Jazmín y durazno"), false);
  assert.equal(echoedInNotes("miel", null), false);
});

test("the finale skips what the night did not have", () => {
  const identity = { name: "Geisha Feria", contentKey: "el_elegante", process: "lavado", guatesNotes: "Jazmín" };
  const full = { favourite: [{ position: 1, identity, liking: 4.5 }], word: { word: "miel", count: 3 }, surprises: ["panela"] };
  assert.deepEqual(finaleParts(full), ["favourite", "word", "surprises", "thanks"]);
  assert.deepEqual(finaleParts({ ...full, word: null }), ["favourite", "surprises", "thanks"]);
  assert.deepEqual(finaleParts({ favourite: [], word: null, surprises: [] }), ["thanks"]);
  assert.deepEqual(finaleParts(undefined), ["thanks"]);
});

test("the finale keeps its word beat for a wheel night", () => {
  assert.deepEqual(finaleParts({ favourite: [], word: null, family: { id: "afrutado", count: 2, word: null }, surprises: [] }), ["word", "thanks"]);
  assert.deepEqual(finaleParts({ favourite: [], word: null, family: { id: "afrutado", count: 2, word: "afrutado/bayas/mora" }, surprises: ["otros/quimico/zorrillo"] }), ["word", "surprises", "thanks"]);
  assert.deepEqual(finaleParts({ favourite: [], word: null, family: null, surprises: [] }), ["thanks"]);
});

test("the night's lines name two variants of one brand apart, and leave out what the night lacked", () => {
  const coffee = (name, contentKey) => ({ position: 1, liking: 4, identity: { name, contentKey, process: null, guatesNotes: null } });
  const finale = { favourite: [coffee("Geisha Feria", "el_elegante"), coffee("Geisha Lavado", "el_elegante"), coffee("Lote sorpresa", null)], word: { word: "miel", count: 3 }, surprises: ["vino", "flores"] };
  assert.deepEqual(nightLines(finale), [
    "El favorito de la sala: El Elegante · Geisha Feria, El Elegante · Geisha Lavado y Lote sorpresa",
    "La palabra de la noche: miel",
    "Las sorpresas: vino, flores",
  ]);
  assert.deepEqual(nightLines({ favourite: [coffee("Lote sorpresa", null)], word: null, surprises: [] }), ["El favorito de la sala: Lote sorpresa"]);
  assert.deepEqual(nightLines({ favourite: [], word: null, surprises: [] }), []);
  assert.deepEqual(nightLines(undefined), []);
});

test("the night's line names the family and its word", () => {
  const base = { favourite: [], word: null, surprises: ["otros/quimico/zorrillo"] };
  assert.deepEqual(nightLines({ ...base, family: { id: "afrutado", count: 5, word: "afrutado/bayas/mora" } }), ["La palabra de la noche: afrutado, sobre todo mora", "Las sorpresas: zorrillo"]);
  assert.deepEqual(nightLines({ ...base, surprises: [], family: { id: "afrutado", count: 5, word: null } }), ["La palabra de la noche: afrutado"]);
  assert.deepEqual(nightLines({ ...base, surprises: [], family: null }), []);
});

test("a wheel word is shared when someone else picked the same entry", () => {
  const group = { words: [{ word: "afrutado/bayas/mora", count: 2 }, { word: "dulce", count: 1 }], surprises: [] };
  const shared = sharedWith({ words: ["afrutado/bayas/mora", "dulce"] }, group);
  assert.deepEqual([shared("afrutado/bayas/mora"), shared("dulce")], [true, false]);
});

test("the first answer asked for after the tab was hidden is marked as missed, and only that one", async () => {
  const env = fakeEnv();
  const seen = [];
  let version = 0;
  let fail = false;
  const fetcher = async () => {
    if (fail) throw new ApiError(0, "network", "sin red");
    return { version: ++version };
  };
  const poller = createPoller({ fetcher, intervalMs: 2000, onData: (next, meta) => seen.push(meta.missed), onFatal() {}, ...env });
  poller.start();
  await flush();
  await env.expire();
  env.setVisibility("hidden");
  fail = true;
  env.setVisibility("visible");
  await flush();
  fail = false;
  await env.expire();
  await env.expire();
  assert.deepEqual(seen, [false, false, true, false], "a failed first try passes the mark on to the next answer");
  poller.stop();
});

test("a wheel entry gives its name in lower case and its colour with the ink that reads on it", () => {
  assert.equal(entryOf("afrutado/bayas/mora").name, "Mora");
  assert.equal(entryOf("no/existe"), null);
  assert.equal(labelOf("dulce/azucar-morena/miel"), "miel");
  assert.equal(labelOf("nueces-y-cacao"), "nueces y cacao");
  assert.equal(labelOf("no/existe"), null);
  assert.deepEqual(fillOf("afrutado/bayas/mora"), { background: "#0a0919", color: "#ffffff" });
  assert.deepEqual(fillOf("acido-y-fermentado"), { background: "#f4cd00", color: "#000000" });
});

test("an unknown id is skipped, not drawn", () => {
  assert.equal(fillOf("no/existe"), null);
  assert.deepEqual(known(["afrutado", "no/existe"]), ["afrutado"]);
  assert.deepEqual(cupWedges(["no/existe"]), []);
  assert.equal(cupText(["no/existe"]), "Tu taza, vacía");
});

test("the cup has one equal wedge per most precise pick, in wheel order", () => {
  const w = cupWedges(["dulce", "afrutado", "afrutado/bayas/mora"]);
  assert.deepEqual(w.map((x) => [x.id, x.from, x.to]), [["afrutado/bayas/mora", 0, 0.5], ["dulce", 0.5, 1]]);
  assert.equal(w[0].color, "#0a0919");
  assert.deepEqual(cupWedges(["floral"]).map((x) => [x.from, x.to]), [[0, 1]]);
  assert.equal(cupText(["dulce", "afrutado/bayas/mora"]), "Tu taza: mora, dulce");
  assert.equal(cupText(["dulce/azucar-morena/miel", "afrutado/bayas/mora"]), "Tu taza: mora, miel");
  assert.equal(cupText([]), "Tu taza, vacía");
});

test("the room's bars keep a surprise out of sight but its family in", () => {
  const group = { families: [{ id: "otros", count: 1, words: [{ id: "otros/quimico/zorrillo", count: 1 }] }], surprises: ["otros/quimico/zorrillo"] };
  assert.deepEqual(familyBars(group, { hideSurprises: true }).shown, [{ id: "otros", count: 1, words: [] }]);
  assert.deepEqual(familyBars(group).shown[0].words, [{ id: "otros/quimico/zorrillo", count: 1 }]);
  assert.deepEqual(group.families[0].words, [{ id: "otros/quimico/zorrillo", count: 1 }]);
});

test("a hidden surprise frees its place for the next word", () => {
  const group = {
    families: [{ id: "otros", count: 3, words: [{ id: "otros/quimico", count: 2 }, { id: "otros/quimico/zorrillo", count: 1 }, { id: "otros/quimico/goma", count: 1 }] }],
    surprises: ["otros/quimico/zorrillo"],
  };
  assert.deepEqual(familyBars(group, { hideSurprises: true }).shown[0].words, [{ id: "otros/quimico", count: 2 }, { id: "otros/quimico/goma", count: 1 }]);
});

test("more than six families are counted, and two words stand beside each", () => {
  const ids = ["afrutado", "floral", "dulce", "nueces-y-cacao", "especias", "tostado", "verde-y-vegetal"];
  const families = ids.map((id, i) => ({ id, count: 7 - i, words: [] }));
  families[0].words = [{ id: "afrutado/bayas/mora", count: 3 }, { id: "afrutado/bayas/fresa", count: 2 }, { id: "afrutado/citricos", count: 1 }];
  const bars = familyBars({ families, surprises: [] });
  assert.equal(bars.shown.length, 6);
  assert.equal(bars.more, 1);
  assert.deepEqual(bars.shown.map((f) => f.id), ids.slice(0, 6));
  assert.deepEqual(bars.shown[0].words, [{ id: "afrutado/bayas/mora", count: 3 }, { id: "afrutado/bayas/fresa", count: 2 }]);
  assert.deepEqual(familyBars({ families, surprises: [] }, { limit: 3, words: 1 }).more, 4);
  assert.equal(familyBars({ families, surprises: [] }, { limit: 3, words: 1 }).shown[0].words.length, 1);
  assert.deepEqual(familyBars({ families: families.slice(0, 2), surprises: [] }).more, 0);
  assert.deepEqual(familyBars({ families: [], surprises: [] }), { shown: [], more: 0 });
});

test("the room said: the four most picked precise entries across families", () => {
  const group = {
    families: [
      { id: "afrutado", count: 4, words: [{ id: "afrutado/bayas/mora", count: 2 }, { id: "afrutado/citricos", count: 1 }] },
      { id: "dulce", count: 3, words: [{ id: "dulce/azucar-morena/miel", count: 3 }, { id: "dulce/vainilla", count: 1 }] },
      { id: "floral", count: 2, words: [{ id: "floral/flores/jazmin", count: 1 }] },
    ],
    surprises: [],
  };
  assert.deepEqual(saidWords(group), [
    { id: "dulce/azucar-morena/miel", count: 3 },
    { id: "afrutado/bayas/mora", count: 2 },
    { id: "afrutado/citricos", count: 1 },
    { id: "floral/flores/jazmin", count: 1 },
  ]);
  assert.deepEqual(saidWords(group, 2).map((w) => w.id), ["dulce/azucar-morena/miel", "afrutado/bayas/mora"]);
  const ids = saidWords(group, 10).map((w) => w.id);
  assert.ok(!ids.some((id) => ["afrutado", "dulce", "floral"].includes(id)));
  assert.deepEqual(saidWords({ families: [], surprises: [] }), []);
  const withGeneral = { families: [{ id: "floral", count: 5, words: [{ id: "floral", count: 5 }, { id: "floral/te-negro", count: 1 }] }], surprises: [] };
  assert.deepEqual(saidWords(withGeneral), [{ id: "floral/te-negro", count: 1 }]);
});

test("each wedge of the cup is outlined in café de origen under the thicker rim", async () => {
  const { createServer } = await import("vite");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const server = await createServer({ configFile: false, root: new URL("..", import.meta.url).pathname, logLevel: "silent", server: { middlewareMode: true, hmr: false }, appType: "custom" });
  try {
    const { Cup } = await server.ssrLoadModule("/src/cata/Cup.jsx");
    const two = renderToStaticMarkup(React.createElement(Cup, { ids: ["dulce", "afrutado/bayas/mora"] }));
    const wedges = two.match(/<path [^>]*>/g);
    assert.equal(wedges.length, 2);
    for (const w of wedges) {
      assert.match(w, /stroke="var\(--cafe-de-origen\)"/);
      const width = Number(w.match(/stroke-width="([\d.]+)"/)[1]);
      assert.ok(width > 0 && width < 3);
    }
    assert.match(two, /<circle [^>]*fill="none" stroke="var\(--cafe-de-origen\)" stroke-width="3"/);
    const one = renderToStaticMarkup(React.createElement(Cup, { ids: ["dulce"] }));
    assert.equal(one.match(/<path /g), null);
    assert.equal(one.match(/stroke=/g).length, 1);
  } finally {
    await server.close();
  }
});

// A phone or room screen that has not reloaded since a deploy holds an older copy of the wheel than the server's.
const stale = {
  people: 4,
  vocabulary: "rueda",
  sweetness: 3,
  acidity: null,
  body: null,
  liking: 4,
  families: [
    { id: "zz-nueva", count: 4, words: [{ id: "zz-nueva/algo", count: 4 }] },
    { id: "afrutado", count: 3, words: [{ id: "afrutado/zz-nueva", count: 3 }, { id: "afrutado/bayas/mora", count: 2 }] },
    { id: "otros", count: 1, words: [{ id: "otros/quimico/zorrillo", count: 1 }] },
  ],
  words: [
    { word: "zz-nueva/algo", count: 4 },
    { word: "afrutado/zz-nueva", count: 3 },
    { word: "afrutado/bayas/mora", count: 2 },
    { word: "otros/quimico/zorrillo", count: 1 },
  ],
  surprises: ["zz-nueva/otra", "otros/quimico/zorrillo"],
};
const allStale = {
  ...stale,
  families: [{ id: "zz-nueva", count: 4, words: [{ id: "zz-nueva/algo", count: 4 }] }],
  words: [{ word: "zz-nueva/algo", count: 4 }],
  surprises: ["zz-nueva/otra"],
};
const staleFinale = { favourite: [], word: null, family: { id: "zz-nueva", count: 4, word: "zz-nueva/algo" }, surprises: ["zz-nueva/otra"] };
const halfStaleFinale = { favourite: [], word: null, family: { id: "afrutado", count: 3, word: "afrutado/zz-nueva" }, surprises: ["zz-nueva/otra", "otros/quimico/zorrillo"] };

test("the bars skip a family the app does not know, and do not count it among the rest", () => {
  const bars = familyBars(stale);
  assert.deepEqual(bars.shown, [
    { id: "afrutado", count: 3, words: [{ id: "afrutado/bayas/mora", count: 2 }] },
    { id: "otros", count: 1, words: [{ id: "otros/quimico/zorrillo", count: 1 }] },
  ]);
  assert.equal(bars.more, 0);
  const ids = ["afrutado", "floral", "dulce", "nueces-y-cacao", "especias", "tostado"];
  const many = { families: [{ id: "zz-nueva", count: 9, words: [] }, ...ids.map((id) => ({ id, count: 1, words: [] })), { id: "zz-otra", count: 1, words: [] }], surprises: [] };
  assert.deepEqual(familyBars(many).shown.map((f) => f.id), ids);
  assert.equal(familyBars(many).more, 0);
  assert.equal(familyBars(many, { limit: 5 }).more, 1);
  assert.deepEqual(familyBars(allStale), { shown: [], more: 0 });
});

test("the room said skips a word the app does not know", () => {
  assert.deepEqual(saidWords(stale), [{ id: "afrutado/bayas/mora", count: 2 }, { id: "otros/quimico/zorrillo", count: 1 }]);
  assert.deepEqual(saidWords(allStale), []);
});

test("a wheel group keeps only what the app knows; a list group is left as it came", () => {
  const g = knownGroup(stale);
  assert.deepEqual(g.families.map((f) => [f.id, f.count, f.words.map((w) => w.id)]), [["afrutado", 3, ["afrutado/bayas/mora"]], ["otros", 1, ["otros/quimico/zorrillo"]]]);
  assert.deepEqual(g.words.map((w) => w.word), ["afrutado/bayas/mora", "otros/quimico/zorrillo"]);
  assert.deepEqual(g.surprises, ["otros/quimico/zorrillo"]);
  assert.equal(g.people, 4);
  assert.deepEqual(knownGroup(allStale).surprises, []);
  assert.deepEqual(knownGroup(allStale).families, []);
  const list = { people: 3, words: [{ word: "miel", count: 2 }], surprises: ["vino"] };
  assert.equal(knownGroup(list), list);
  assert.equal(knownGroup(undefined), undefined);
});

test("a wheel finale drops an unknown family or word; a list finale is left as it came", () => {
  assert.deepEqual(knownFinale(staleFinale), { favourite: [], word: null, family: null, surprises: [] });
  assert.deepEqual(knownFinale(halfStaleFinale).family, { id: "afrutado", count: 3, word: null });
  assert.deepEqual(knownFinale(halfStaleFinale).surprises, ["otros/quimico/zorrillo"]);
  const list = { favourite: [], word: { word: "miel", count: 3 }, surprises: ["vino"] };
  assert.equal(knownFinale(list), list);
  assert.equal(knownFinale(undefined), undefined);
});

test("the night's lines leave out what the app does not know, and a list night is untouched", () => {
  assert.deepEqual(nightLines(staleFinale), []);
  assert.deepEqual(nightLines(halfStaleFinale), ["La palabra de la noche: afrutado", "Las sorpresas: zorrillo"]);
  assert.deepEqual(nightLines({ ...halfStaleFinale, family: { id: "zz-nueva", count: 3, word: null } }), ["Las sorpresas: zorrillo"]);
  assert.deepEqual(nightLines({ favourite: [], word: { word: "zz-nueva", count: 2 }, surprises: ["zz-nueva/otra"] }), ["La palabra de la noche: zz-nueva", "Las sorpresas: zz-nueva/otra"]);
});

let vite;
const ssr = async (path) => {
  if (!vite) {
    const { createServer } = await import("vite");
    vite = await createServer({ configFile: false, root: new URL("..", import.meta.url).pathname, logLevel: "silent", server: { middlewareMode: true, hmr: false }, appType: "custom" });
  }
  return vite.ssrLoadModule(path);
};
after(() => vite?.close());
const html = async (path, name, props) => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  return renderToStaticMarkup(React.createElement((await ssr(path))[name], props));
};
const clean = (markup) => {
  assert.doesNotMatch(markup, /null|undefined|zz-/);
  return markup;
};
const identity = { name: "Lote sorpresa", contentKey: null, process: null, guatesNotes: "Mora y panela" };
const own = { ...EMPTY, words: ["zz-nueva/otra", "otros/quimico/zorrillo", "afrutado/bayas/mora"] };

test("the group's picture on the phone draws what the app knows and skips the rest", async () => {
  const mixed = clean(await html("/src/cata/GroupPicture.jsx", "GroupPicture", { group: stale, level: 1 }));
  assert.equal(mixed.match(/<li>/g).length, 2, "afrutado and otros keep their bars");
  assert.match(mixed, /Afrutado/);
  assert.match(mixed, /mora 2/);
  assert.match(mixed, /Solo una persona encontró/);
  assert.match(mixed, />zorrillo</);
  const none = clean(await html("/src/cata/GroupPicture.jsx", "GroupPicture", { group: allStale, level: 1 }));
  assert.doesNotMatch(none, /Solo una persona encontró|cata-bars/);
  assert.match(none, /Dulzor/);
});

test("the phone's count names only the surprises the app knows", async () => {
  const mixed = clean(await html("/src/cata/Count.jsx", "Count", { group: stale, own }));
  assert.match(mixed, /Solo tú encontraste zorrillo\./);
  assert.equal(mixed.match(/Solo tú encontraste/g).length, 1);
  const none = clean(await html("/src/cata/Count.jsx", "Count", { group: allStale, own: { ...EMPTY, words: ["zz-nueva/otra"] } }));
  assert.doesNotMatch(none, /Solo tú encontraste/);
});

test("the reveal and the summary skip what the app does not know", async () => {
  const card = clean(await html("/src/cata/RevealCard.jsx", "RevealCard", { position: 1, identity, group: stale, own }));
  assert.match(card, /Afrutado/);
  assert.match(card, /Tu taza: mora, zorrillo/);
  const coffees = [{ position: 1, state: "revelado", identity, group: stale }];
  const summary = clean(await html("/src/cata/Summary.jsx", "Summary", { name: "Cata", vocabulary: "rueda", coffees, ownFor: () => own, finale: halfStaleFinale }));
  assert.match(summary, /La palabra de la noche: afrutado</);
  assert.match(summary, /Las sorpresas: zorrillo</);
  const bare = clean(await html("/src/cata/Summary.jsx", "Summary", { name: "Cata", vocabulary: "rueda", coffees: [{ ...coffees[0], group: allStale }], ownFor: () => ({ ...EMPTY, words: ["zz-nueva/otra"] }), finale: staleFinale }));
  assert.doesNotMatch(bare, /cata-summary-night|La palabra|Las sorpresas/);
});

test("the room's count draws the families it knows and counts only those among the rest", async () => {
  const mixed = clean(await html("/src/cata/RoomCount.jsx", "RoomCount", { position: 1, group: stale, play: false }));
  assert.match(mixed, /Afrutado/);
  assert.match(mixed, /mora 2/);
  assert.match(mixed, /Solo una persona encontró/);
  assert.doesNotMatch(mixed, /más/);
  const ids = ["afrutado", "floral", "dulce", "nueces-y-cacao", "especias", "tostado"];
  const crowded = { ...stale, families: [{ id: "zz-nueva", count: 4, words: [] }, ...ids.map((id) => ({ id, count: 1, words: [] })), { id: "zz-otra", count: 1, words: [] }], surprises: [] };
  assert.doesNotMatch(clean(await html("/src/cata/RoomCount.jsx", "RoomCount", { position: 1, group: crowded, play: false })), /más/);
  const none = clean(await html("/src/cata/RoomCount.jsx", "RoomCount", { position: 1, group: allStale, play: false }));
  assert.doesNotMatch(none, /Solo una persona encontró|cata-room-bars/);
  assert.match(none, /Dulzor/);
});

test("the room's reveal says only the words the app knows", async () => {
  const mixed = clean(await html("/src/cata/RoomReveal.jsx", "RoomReveal", { position: 1, identity, group: stale, play: false }));
  assert.match(mixed, /Y la sala dijo/);
  assert.match(mixed, />mora</);
  const none = clean(await html("/src/cata/RoomReveal.jsx", "RoomReveal", { position: 1, identity, group: allStale, play: false }));
  assert.doesNotMatch(none, /Y la sala dijo/);
});

test("the room's finale skips a family or a surprise the app does not know", async () => {
  // Playing, the first frame on the server is the finale's first part.
  const word = clean(await html("/src/cata/RoomFinale.jsx", "RoomFinale", { finale: { ...halfStaleFinale, surprises: [] }, play: true }));
  assert.match(word, /La palabra de la noche/);
  assert.match(word, />Afrutado</);
  assert.doesNotMatch(word, /sobre todo/);
  const surprises = clean(await html("/src/cata/RoomFinale.jsx", "RoomFinale", { finale: { ...halfStaleFinale, family: null }, play: true }));
  assert.match(surprises, /Las sorpresas/);
  assert.equal(surprises.match(/<li /g).length, 1);
  const thanks = clean(await html("/src/cata/RoomFinale.jsx", "RoomFinale", { finale: staleFinale, play: true }));
  assert.match(thanks, /Gracias por catar con Guates/);
  assert.doesNotMatch(thanks, /cata-room-night"/);
  const rested = clean(await html("/src/cata/RoomFinale.jsx", "RoomFinale", { finale: halfStaleFinale, play: false }));
  assert.match(rested, /La palabra de la noche: afrutado</);
});

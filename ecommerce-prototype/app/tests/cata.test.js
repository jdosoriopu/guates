import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import content from "../generated/cata-content.js";
import { coffeeLook, NEUTRAL, BODY } from "../src/cata/coffees.js";
import { createDrafts, EMPTY, hasContent } from "../src/cata/drafts.js";
import { roomLink, routeFor } from "../src/cata/routes.js";
import { createPoller } from "../src/cata/poller.js";
import { ApiError, cataApi } from "../src/cata/api.js";
import { guestScreen, reconcile, leaveCata, nameStore } from "../src/cata/guest-logic.js";
import { createSaveQueue } from "../src/cata/save-queue.js";
import { roomScreen, roomKey, peopleInside, readyCount } from "../src/cata/room-logic.js";
import { topWords } from "../src/cata/top-words.js";
import { qrModules } from "../src/cata/qr.js";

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

test("reconcile trusts the server for a revealed coffee", () => {
  const revealed = (answers) => ({ session: { status: "abierta" }, coffees: [{ position: 1, state: "revelado", answers }] });
  const server = { ...EMPTY, words: ["miel"], liking: 4 };

  const newer = createDrafts({ storage: fakeStorage(), code: "ABC234" });
  newer.set(1, { words: ["miel", "chocolate"], liking: 4 });
  assert.deepEqual(reconcile(newer, revealed(server)), []);
  assert.deepEqual(newer.get(1), server);
  assert.deepEqual(newer.dirty(), []);

  const lost = createDrafts({ storage: fakeStorage(), code: "ABC234" });
  lost.set(1, { words: ["miel"] });
  reconcile(lost, revealed(null));
  assert.equal(lost.get(1).missed, true);
  assert.deepEqual(lost.get(1).words, ["miel"]);

  // A missed draft is corrected once the server shows it did count.
  reconcile(lost, revealed(server));
  assert.deepEqual(lost.get(1), server);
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

function queueFor({ save, open = () => true, drafts = createDrafts({ storage: fakeStorage(), code: "ABC234" }) } = {}) {
  const timers = fakeTimers();
  const statuses = [];
  let removed = 0;
  let settled = 0;
  const queue = createSaveQueue({
    drafts,
    save,
    isOpen: open,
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

test("the room shows at most the eight most chosen words", () => {
  const few = counted([["miel", 3], ["cacao", 1]]);
  assert.deepEqual(topWords(few), { shown: few, more: 0 });

  const eight = counted([["a", 8], ["b", 7], ["c", 6], ["d", 5], ["e", 4], ["f", 3], ["g", 2], ["h", 1]]);
  assert.deepEqual(topWords(eight), { shown: eight, more: 0 });

  // Server order among ties: w0..w23, with counts 3,3,3,2,2,2,... so ties must keep that order.
  const many = counted(Array.from({ length: 24 }, (_, i) => [`w${i}`, i < 3 ? 3 : i < 10 ? 2 : 1]));
  const shuffled = [many[5], ...many.slice(0, 5), ...many.slice(6)];
  const { shown, more } = topWords(shuffled);
  assert.equal(more, 16);
  assert.deepEqual(shown.map((w) => w.word), ["w0", "w1", "w2", "w5", "w3", "w4", "w6", "w7"]);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { groupPicture, nightFinale } from "../src/cata.js";
import { ELEGANTE, WORDS, NOTES, evening, opened } from "./cata-helpers.js";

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
  assert.deepEqual(body.session, { name: "Cata de diciembre", status: "abierta", total: 2, vocabulary: "lista", words: WORDS, format: "cafes", stage: null });
  assert.equal(body.current, null);
  assert.equal(body.coffees.length, 2);
  for (const [i, coffee] of body.coffees.entries()) {
    assert.deepEqual(Object.keys(coffee).sort(), ["answers", "moments", "position", "state"]);
    assert.deepEqual(coffee, { position: i + 1, state: "pendiente", answers: null, moments: {} });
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
    moments: {},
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
  assert.deepEqual(Object.keys(body.coffees[0]).sort(), ["answers", "group", "identity", "moments", "position", "state"]);
  assert.deepEqual(Object.keys(body.coffees[1]).sort(), ["answers", "moments", "position", "state"]);
  setState(2, "abierto");
  assert.equal((await e.state(token)).json().current, 2);
});

const blank = { words: [], sweetness: null, acidity: null, body: null, liking: null, text: "", done: false };
const filled = { words: ["chocolate", "miel"], sweetness: 4, acidity: 2, body: null, liking: 5, text: "Me recuerda a la finca", done: false };

test("groupPicture counts words and averages to one decimal", () => {
  const g = groupPicture([
    { words: ["chocolate", "miel"], sweetness: 4, acidity: 2, body: null, liking: 5, text: "" },
    { words: ["chocolate"], sweetness: 3, acidity: null, body: null, liking: 4, text: "" },
    { words: [], sweetness: null, acidity: null, body: null, liking: null, text: "rico" },
    { words: [], sweetness: null, acidity: null, body: null, liking: null, text: "" },
  ], ["chocolate", "panela", "miel"]);
  assert.deepEqual(g, { people: 3, words: [{ word: "chocolate", count: 2 }, { word: "miel", count: 1 }],
    sweetness: 3.5, acidity: 2, body: null, liking: 4.5, surprises: ["miel"] });
  assert.equal(groupPicture([{ ...blank, sweetness: 4 }, { ...blank, sweetness: 4 }, { ...blank, sweetness: 5 }], WORDS).sweetness, 4.3);
});

const row = (words, liking = null) => ({ words, sweetness: null, acidity: null, body: null, liking, text: "" });

test("surprises are single picks, only with three people, at most three, in list order", () => {
  const five = [row(["miel", "vino"]), row(["miel", "nueces"]), row(["miel", "flores"]), row(["miel", "panela"]), row(["miel"])];
  assert.deepEqual(groupPicture(five, WORDS).surprises, ["panela", "flores", "nueces"]);
  assert.equal(groupPicture(five, WORDS).words.length, 5);
  assert.deepEqual(groupPicture([row(["miel"]), row(["vino"])], WORDS).surprises, []);
  assert.deepEqual(groupPicture([], WORDS).surprises, []);
});

test("the finale names the favourite, the word of the night and the surprises", () => {
  const g = (liking, counts, surprises = []) => ({ people: 3, liking, words: Object.entries(counts).map(([word, count]) => ({ word, count })), surprises });
  const a = { position: 1, identity: { name: "A" }, group: g(4.2, { miel: 3, vino: 1 }, ["vino"]) };
  const b = { position: 2, identity: { name: "B" }, group: g(4.2, { panela: 3, vino: 2 }, ["flores"]) };
  const c = { position: 3, identity: { name: "C" }, group: g(null, {}) };
  const f = nightFinale([a, b, c], WORDS);
  assert.deepEqual(f.favourite.map((x) => x.position), [1, 2]);
  assert.equal(f.favourite[0].liking, 4.2);
  assert.deepEqual(f.word, { word: "panela", count: 3 });
  assert.deepEqual(f.surprises, ["flores", "vino"]);
  assert.deepEqual(nightFinale([], WORDS), { favourite: [], word: null, surprises: [] });
});

test("the finale keeps only the best-liked coffee, and has no favourite when nobody rated liking", () => {
  const g = (liking, surprises = []) => ({ people: 3, liking, words: [], surprises });
  const coffee = (position, group) => ({ position, identity: { name: `Café ${position}` }, group });
  const f = nightFinale([coffee(1, g(3.4)), coffee(2, g(4.6)), coffee(3, g(null))], WORDS);
  assert.deepEqual(f.favourite, [{ position: 2, identity: { name: "Café 2" }, liking: 4.6 }]);
  assert.deepEqual(nightFinale([coffee(1, g(null)), coffee(2, g(null))], WORDS).favourite, []);
});

test("a word that surprised the room on two coffees is one surprise of the night", () => {
  const g = (surprises) => ({ people: 3, liking: null, words: [], surprises });
  const f = nightFinale([{ position: 1, identity: {}, group: g(["vino", "flores"]) }, { position: 2, identity: {}, group: g(["vino"]) }], WORDS);
  assert.deepEqual(f.surprises, ["flores", "vino"]);
});

test("a cata finished before any reveal has an empty finale", async () => {
  const e = await opened();
  const { token } = (await e.join("Ana")).json();
  await e.api("POST", `/catas/${e.id}/cafes/1/abrir`);
  await e.answer(token, 1, filled);
  await e.api("POST", `/catas/${e.id}/terminar`);
  assert.deepEqual((await e.state(token)).json().finale, { favourite: [], word: null, surprises: [] });
});

test("the evening goes in order", async () => {
  const e = await opened();
  const early = await e.api("POST", `/catas/${e.id}/cafes/1/revelar`);
  assert.equal(early.statusCode, 409);
  assert.deepEqual(early.json(), { error: "Este café todavía no está abierto.", code: "not_open" });
  const skip = await e.api("POST", `/catas/${e.id}/cafes/2/abrir`);
  assert.equal(skip.statusCode, 409);
  assert.deepEqual(skip.json(), { error: "Primero revela el café anterior.", code: "out_of_order" });

  const first = await e.api("POST", `/catas/${e.id}/cafes/1/abrir`);
  assert.equal(first.statusCode, 200);
  assert.equal(first.json().current, 1);
  assert.equal(first.json().coffees[0].state, "abierto");
  const twice = await e.api("POST", `/catas/${e.id}/cafes/1/abrir`);
  assert.equal(twice.statusCode, 200);
  assert.deepEqual(twice.json().coffees.map((c) => c.state), first.json().coffees.map((c) => c.state));
  assert.equal(twice.json().version, first.json().version);
  assert.equal((await e.api("POST", `/catas/${e.id}/cafes/2/abrir`)).json().code, "out_of_order");

  const revealed = await e.api("POST", `/catas/${e.id}/cafes/1/revelar`);
  assert.equal(revealed.statusCode, 200);
  const again = await e.api("POST", `/catas/${e.id}/cafes/1/revelar`);
  assert.equal(again.statusCode, 200);
  assert.deepEqual(again.json().coffees.map((c) => c.state), ["revelado", "pendiente"]);
  assert.equal(again.json().version, revealed.json().version);

  const reopen = await e.api("POST", `/catas/${e.id}/cafes/1/abrir`);
  assert.equal(reopen.statusCode, 409);
  assert.deepEqual(reopen.json(), { error: "Este café ya se cerró.", code: "locked" });
  assert.equal((await e.api("POST", `/catas/${e.id}/cafes/2/abrir`)).json().current, 2);
  assert.equal((await e.api("POST", `/catas/${e.id}/cafes/3/abrir`)).statusCode, 404);

  const draft = await evening();
  assert.equal((await draft.api("POST", `/catas/${draft.id}/cafes/1/abrir`)).json().code, "not_started");
});

test("answers save while the coffee is open and lock at the reveal", async () => {
  const e = await opened();
  const { token } = (await e.join("Ana")).json();
  await e.api("POST", `/catas/${e.id}/cafes/1/abrir`);

  const saved = await e.answer(token, 1, filled);
  assert.equal(saved.statusCode, 200);
  assert.deepEqual(Object.keys(saved.json()), ["savedAt"]);
  assert.equal(saved.json().savedAt, new Date(e.clock.now()).toISOString());
  assert.deepEqual((await e.state(token)).json().coffees[0].answers, filled);
  let host = (await e.api("GET", `/catas/${e.id}`)).json();
  assert.equal(host.guests[0].done, false);
  assert.equal(host.coffees[0].done, 0);

  const { version } = (await e.state(token)).json();
  await e.answer(token, 1, { ...filled, text: "Otra idea" });
  assert.equal((await e.state(token, version)).statusCode, 204);
  await e.answer(token, 1, { ...filled, done: true });
  assert.equal((await e.state(token, version)).statusCode, 200);
  host = (await e.api("GET", `/catas/${e.id}`)).json();
  assert.equal(host.guests[0].done, true);
  assert.equal(host.coffees[0].done, 1);

  await e.api("POST", `/catas/${e.id}/cafes/1/revelar`);
  const late = await e.answer(token, 1, { ...blank, done: true });
  assert.equal(late.statusCode, 409);
  assert.deepEqual(late.json(), { error: "Este café ya se cerró.", code: "locked" });
  assert.deepEqual((await e.state(token)).json().coffees[0].answers, { ...filled, done: true });

  const pending = await e.answer(token, 2, filled);
  assert.equal(pending.statusCode, 409);
  assert.equal(pending.json().code, "not_open");
  assert.equal((await e.answer("no-es-un-token", 1, filled)).statusCode, 401);
  assert.equal((await e.answer(token, 9, filled)).statusCode, 404);
});

test("answers only accept the session's words and 1 to 5", async () => {
  const e = await opened();
  const { token } = (await e.join("Ana")).json();
  await e.api("POST", `/catas/${e.id}/cafes/1/abrir`);

  for (const bad of [
    { ...filled, words: ["mango"] },
    { ...filled, sweetness: 6 },
    { ...filled, liking: 0 },
    { ...filled, acidity: 2.5 },
    { ...filled, body: "3" },
    { ...filled, text: "x".repeat(281) },
    { ...filled, words: "chocolate" },
  ]) {
    const res = await e.answer(token, 1, bad);
    assert.equal(res.statusCode, 422, JSON.stringify(bad));
    assert.deepEqual(res.json(), { error: "Revisa tus respuestas.", code: "invalid_answers" });
  }
  assert.equal((await e.state(token)).json().coffees[0].answers, null);
  assert.equal((await e.answer(token, 1, { ...filled, text: "x".repeat(280) })).statusCode, 200);
  const empty = { words: null, sweetness: null, acidity: null, body: null, liking: null, text: null, done: false };
  assert.equal((await e.answer(token, 1, empty)).statusCode, 200);
  assert.deepEqual((await e.state(token)).json().coffees[0].answers, blank);
});

test("the reveal shows identity and the group, never another guest's answers", async () => {
  const e = await opened();
  const ana = (await e.join("Ana")).json().token;
  const beto = (await e.join("Beto Secreto")).json().token;
  await e.api("POST", `/catas/${e.id}/cafes/1/abrir`);
  await e.answer(ana, 1, filled);
  await e.answer(beto, 1, { ...blank, words: ["chocolate"], sweetness: 2, text: "Un secreto de Beto", done: true });
  const host = (await e.api("POST", `/catas/${e.id}/cafes/1/revelar`)).json();
  assert.equal(host.coffees[0].group.people, 2);
  assert.equal(host.coffees[1].group, undefined);

  const body = (await e.state(ana)).json();
  const [first, second] = body.coffees;
  assert.deepEqual(first.identity, { name: "Geisha Feria", contentKey: "el_elegante", process: "Natural", guatesNotes: NOTES });
  assert.equal(first.group.people, 2);
  assert.deepEqual(first.group.words, [{ word: "chocolate", count: 2 }, { word: "miel", count: 1 }]);
  assert.equal(first.group.sweetness, 3);
  assert.deepEqual(first.answers, filled);
  const raw = JSON.stringify(body);
  assert.ok(!raw.includes("Un secreto de Beto"));
  assert.ok(!raw.includes("Beto Secreto"));
  assert.equal(second.identity, undefined);
  assert.equal(second.group, undefined);
});

test("a late guest sees revealed coffees without answers", async () => {
  const e = await opened();
  const ana = (await e.join("Ana")).json().token;
  await e.api("POST", `/catas/${e.id}/cafes/1/abrir`);
  await e.answer(ana, 1, filled);
  await e.api("POST", `/catas/${e.id}/cafes/1/revelar`);

  const late = (await e.join("Carla")).json().token;
  const body = (await e.state(late)).json();
  assert.equal(body.current, 1);
  assert.equal(body.coffees[0].identity.name, "Geisha Feria");
  assert.equal(body.coffees[0].group.people, 1);
  assert.equal(body.coffees[0].answers, null);
});

test("finishing shows every identity and stops joins", async () => {
  const e = await opened();
  const ana = (await e.join("Ana")).json().token;
  await e.api("POST", `/catas/${e.id}/cafes/1/abrir`);
  await e.answer(ana, 1, filled);

  const done = await e.api("POST", `/catas/${e.id}/terminar`);
  assert.equal(done.statusCode, 200);
  assert.equal(done.json().status, "terminada");
  assert.deepEqual(done.json().coffees.map((c) => c.state), ["abierto", "pendiente"]);
  const again = await e.api("POST", `/catas/${e.id}/terminar`);
  assert.equal(again.statusCode, 200);
  assert.equal(again.json().version, done.json().version);

  const body = (await e.state(ana)).json();
  assert.equal(body.session.status, "terminada");
  assert.equal(body.coffees[1].identity.name, "Lote de prueba");
  assert.equal(body.coffees[1].group, undefined);

  const late = await e.join("Beto");
  assert.equal(late.statusCode, 409);
  assert.equal(late.json().code, "finished");
  assert.equal((await e.state()).json().session.status, "terminada");
  assert.equal((await e.api("POST", `/catas/${e.id}/cafes/2/abrir`)).json().code, "finished");
});

test("finishing early reveals nothing: no group picture, the guest keeps their notes, saves are refused", async () => {
  const three = {
    name: "Cata de diciembre",
    words: WORDS,
    coffees: [
      { source: "catalogo", variantId: ELEGANTE, name: "Geisha Feria", guatesNotes: NOTES },
      { source: "otro", name: "Lote de prueba", contentKey: "perezoso" },
      { source: "otro", name: "Tercer lote" },
    ],
  };
  const fresh = await evening();
  assert.equal((await fresh.api("PUT", `/catas/${fresh.id}`, three)).statusCode, 200);
  await fresh.api("POST", `/catas/${fresh.id}/abrir`);
  const ana = (await fresh.join("Ana")).json().token;
  await fresh.api("POST", `/catas/${fresh.id}/cafes/1/abrir`);
  assert.equal((await fresh.answer(ana, 1, filled)).statusCode, 200);

  const done = (await fresh.api("POST", `/catas/${fresh.id}/terminar`)).json();
  assert.deepEqual(done.coffees.map((c) => c.state), ["abierto", "pendiente", "pendiente"]);
  assert.deepEqual(done.coffees.map((c) => c.name), ["Geisha Feria", "Lote de prueba", "Tercer lote"]);
  for (const c of done.coffees) assert.equal(c.group, undefined);

  const guest = (await fresh.state(ana)).json();
  assert.deepEqual(guest.coffees.map((c) => c.state), ["abierto", "pendiente", "pendiente"]);
  assert.deepEqual(guest.coffees.map((c) => c.identity.name), ["Geisha Feria", "Lote de prueba", "Tercer lote"]);
  for (const c of guest.coffees) assert.equal("group" in c, false);
  assert.deepEqual(guest.coffees[0].answers, filled);

  for (const position of [1, 2]) {
    const refused = await fresh.answer(ana, position, { ...filled, text: "Tarde" });
    assert.equal(refused.statusCode, 409);
    assert.deepEqual(refused.json(), { error: "Esta cata ya terminó.", code: "finished" });
  }
  assert.deepEqual((await fresh.state(ana)).json().coffees[0].answers, filled);
  assert.equal((await fresh.api("POST", `/catas/${fresh.id}/cafes/1/revelar`)).json().code, "finished");

  const room = await fresh.app.inject({ url: `/api/cata/${fresh.code}/room`, headers: { authorization: `Bearer ${fresh.roomKey}` } });
  assert.equal(room.json().session.status, "terminada");
  assert.equal(room.json().reveal, null);
  assert.ok(!room.body.includes("Geisha"));
});

test("a noisy guest is rate limited while another guest keeps saving", async () => {
  const e = await opened();
  const ana = (await e.join("Ana")).json().token;
  const beto = (await e.join("Beto")).json().token;
  await e.api("POST", `/catas/${e.id}/cafes/1/abrir`);

  // The page debounces at 600 ms, so a real guest sends at most 100 saves a minute.
  for (let i = 0; i < 100; i++) assert.equal((await e.answer(ana, 1, { ...filled, sweetness: (i % 5) + 1 })).statusCode, 200);
  let limited;
  for (let i = 0; i < 400 && !limited; i++) {
    const res = await e.answer(ana, 1, { ...filled, done: i % 2 === 0 });
    if (res.statusCode !== 200) limited = res;
  }
  assert.equal(limited?.statusCode, 429);
  assert.deepEqual(limited.json(), { error: "Estás guardando muy rápido. Espera un momento: lo intentamos de nuevo.", code: "rate_limited" });
  assert.equal((await e.answer(beto, 1, filled)).statusCode, 200);
  assert.equal((await e.answer("no-es-un-token", 1, filled)).statusCode, 401);
  e.clock.advance(60_000);
  assert.equal((await e.answer(ana, 1, filled)).statusCode, 200);
});

test("the public cata routes refuse an oversized body", async () => {
  const e = await opened();
  const ana = (await e.join("Ana")).json().token;
  await e.api("POST", `/catas/${e.id}/cafes/1/abrir`);
  const big = await e.answer(ana, 1, { ...filled, padding: "x".repeat(20_000) });
  assert.equal(big.statusCode, 413);
  assert.equal(big.json().code, "bad_request");
  const join = await e.app.inject({ method: "POST", url: `/api/cata/${e.code}/join`, payload: { name: "Ana", padding: "x".repeat(20_000) } });
  assert.equal(join.statusCode, 413);
  assert.equal((await e.answer(ana, 1, filled)).statusCode, 200);
});

// Statements prepared while fn runs, so a test can tell what a request read.
async function sqlDuring(db, fn) {
  const seen = [];
  const prepare = db.prepare.bind(db);
  db.prepare = (sql) => (seen.push(sql), prepare(sql));
  try {
    await fn();
  } finally {
    db.prepare = prepare;
  }
  return seen;
}

test("an unchanged poll authenticates and reads the version, nothing else", async () => {
  const e = await opened();
  const ana = (await e.join("Ana")).json().token;
  const beto = (await e.join("Beto")).json().token;
  await e.api("POST", `/catas/${e.id}/cafes/1/abrir`);
  await e.answer(ana, 1, filled);
  await e.api("POST", `/catas/${e.id}/cafes/1/revelar`);
  const { version } = (await e.state(ana)).json();

  const sql = await sqlDuring(e.db, async () => assert.equal((await e.state(ana, version)).statusCode, 204));
  assert.equal(sql.length, 2, sql.join("\n"));
  for (const s of sql) assert.ok(!/cata_answers|cata_coffees/.test(s), s);

  const roomSql = await sqlDuring(e.db, async () => {
    const res = await e.app.inject({ url: `/api/cata/${e.code}/room?v=${version}`, headers: { authorization: `Bearer ${e.roomKey}` } });
    assert.equal(res.statusCode, 204);
  });
  assert.equal(roomSql.length, 1, roomSql.join("\n"));

  const hostSql = await sqlDuring(e.db, async () => assert.equal((await e.api("GET", `/catas/${e.id}?v=${version}`)).statusCode, 204));
  for (const s of hostSql) assert.ok(!/cata_answers|cata_coffees|cata_guests/.test(s), s);

  // Being up to date never skips the check of who is asking.
  const { guests } = (await e.api("GET", `/catas/${e.id}`)).json();
  await e.api("DELETE", `/catas/${e.id}/invitados/${guests.find((g) => g.name === "Beto").id}`);
  const now = (await e.state(ana)).json().version;
  const gone = await e.state(beto, now);
  assert.equal(gone.statusCode, 401);
  assert.equal(gone.json().code, "unknown_guest");
  const wrong = await e.app.inject({ url: `/api/cata/${e.code}/room?v=${now}`, headers: { authorization: "Bearer otra-clave" } });
  assert.equal(wrong.statusCode, 404);
  assert.equal(wrong.json().code, "not_found");
  assert.equal((await e.app.inject({ url: `/api/equipo/catas/${e.id}?v=${now}` })).statusCode, 401);
});

test("answers are indexed by coffee", async () => {
  const e = await opened();
  const index = e.db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cata_answers' AND name = 'cata_answers_coffee'").get();
  assert.match(index?.sql ?? "", /cata_answers\s*\(\s*coffee_id\s*\)/);
  const plan = e.db.prepare("EXPLAIN QUERY PLAN SELECT * FROM cata_answers WHERE coffee_id = ?").all(1);
  assert.ok(plan.some((row) => /USING INDEX cata_answers_coffee/.test(row.detail)), JSON.stringify(plan));
});

const step = (e, position, action) => e.api("POST", `/catas/${e.id}/cafes/${position}/${action}`);

test("the first tap locks answers and shows the group without the identity", async () => {
  const e = await opened();
  const { token } = (await e.join("Ana")).json();
  await step(e, 1, "abrir");
  assert.equal((await e.answer(token, 1, { words: ["miel"], liking: 4 })).statusCode, 200);

  assert.equal((await step(e, 1, "recuento")).statusCode, 200);
  const res = await e.state(token);
  const body = res.json();
  assert.equal(body.current, 1);
  assert.equal(body.coffees[0].state, "recuento");
  assert.equal(body.coffees[0].group.people, 1);
  assert.equal(body.coffees[0].identity, undefined);
  for (const secret of ["Geisha", "el_elegante", NOTES]) assert.ok(!res.body.includes(secret), secret);

  const late = await e.answer(token, 1, { words: ["miel"], liking: 5 });
  assert.equal(late.statusCode, 409);
  assert.deepEqual(late.json(), { error: "Este café ya se cerró.", code: "locked" });
});

test("taps are idempotent and a direct reveal still works", async () => {
  const e = await opened();
  const before = (await step(e, 1, "abrir")).json().version;
  assert.equal((await step(e, 2, "recuento")).json().code, "not_open");
  const first = await step(e, 1, "recuento");
  const second = await step(e, 1, "recuento");
  assert.equal(first.statusCode, 200);
  assert.equal(second.statusCode, 200);
  assert.equal(first.json().coffees[0].state, "recuento");
  assert.equal(first.json().version, before + 1);
  assert.equal(second.json().version, first.json().version);
  assert.ok(first.json().coffees[0].group);

  assert.equal((await step(e, 1, "revelar")).json().coffees[0].state, "revelado");
  const again = await step(e, 1, "recuento");
  assert.equal(again.statusCode, 409);
  assert.equal(again.json().code, "locked");

  const direct = await opened();
  await step(direct, 1, "abrir");
  assert.equal((await step(direct, 1, "revelar")).json().coffees[0].state, "revelado");
  const row = direct.db.prepare("SELECT counted_at, revealed_at FROM cata_coffees WHERE position = 1").get();
  assert.ok(row.counted_at);
  assert.ok(row.revealed_at);
});

test("the first tap needs an open cata", async () => {
  const draft = await evening();
  assert.equal((await step(draft, 1, "recuento")).json().code, "not_started");
  const done = await opened();
  await done.api("POST", `/catas/${done.id}/terminar`);
  assert.equal((await step(done, 1, "recuento")).json().code, "finished");
});

test("the next coffee waits for the second tap", async () => {
  const e = await opened();
  await step(e, 1, "abrir");
  await step(e, 1, "recuento");
  assert.equal((await step(e, 2, "abrir")).json().code, "out_of_order");
  await step(e, 1, "revelar");
  assert.equal((await step(e, 2, "abrir")).statusCode, 200);
});

test("finishing during the pause reveals that coffee and nothing else", async () => {
  const e = await opened();
  await step(e, 1, "abrir");
  await step(e, 1, "recuento");
  const res = await e.api("POST", `/catas/${e.id}/terminar`);
  assert.equal(res.statusCode, 200);
  const [one, two] = res.json().coffees;
  assert.equal(one.state, "revelado");
  assert.ok(one.group);
  assert.equal(two.state, "pendiente");
  assert.equal(two.group, undefined);
});

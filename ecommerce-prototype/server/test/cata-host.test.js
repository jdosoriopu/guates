import { test } from "node:test";
import assert from "node:assert/strict";
import { makeDeps, fixtureCatalog } from "./helpers.js";
import { buildApp } from "../src/app.js";
import { setOwner } from "../src/auth.js";
import { CatalogUnavailable } from "../src/catalog.js";
import { tastingName, DEFAULT_WORDS, CONTENT_KEYS } from "../src/cata.js";

const ELEGANTE = "a305c9a3-d55b-48ee-b741-4f6f2f9e8d32";
const COLIBRI = "a27f1c47-7687-420b-bf0a-62417deaa56e";
const EMAIL = "duena@correo.com";
const PASSWORD = "una-clave-larga-123";
const CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const WORDS = ["chocolate", "panela", "miel", "flores", "nueces", "vino"];

async function setup({ fixture } = {}) {
  const deps = makeDeps({ fixture });
  const orders = { list: () => [], detail: () => null };
  const app = buildApp({ ...deps, orders, now: deps.clock.now });
  setOwner(deps.db, EMAIL, PASSWORD);
  const login = await app.inject({ method: "POST", url: "/api/equipo/login", payload: { email: EMAIL, password: PASSWORD } });
  const cookie = `${login.cookies[0].name}=${login.cookies[0].value}`;
  const api = (method, url, payload) => app.inject({ method, url: `/api/equipo${url}`, payload, headers: { cookie } });
  const create = async (name = "Cata de diciembre", vocabulary = "lista") => (await api("POST", "/catas", { name, vocabulary })).json();
  const pulsoDown = () => {
    deps.pulso.getCatalog = async () => {
      throw new Error("Pulso caído");
    };
  };
  return { ...deps, app, api, create, pulsoDown };
}

const draft = (overrides = {}) => ({ name: "Cata de diciembre", date: "Viernes 12", place: "Tostadora", words: WORDS, coffees: [], ...overrides });

test("catas need the owner session", async () => {
  const s = await setup();
  const res = await s.app.inject({ method: "GET", url: "/api/equipo/catas" });
  assert.equal(res.statusCode, 401);
});

test("tastingName drops the bag weight and calms shouting", () => {
  assert.equal(tastingName("GEISHA FERIA 250 GR"), "Geisha Feria");
  assert.equal(tastingName("Bourbon Rosado Natural 250 gr"), "Bourbon Rosado Natural");
  assert.equal(tastingName("Geisha Honey"), "Geisha Honey");
  assert.equal(tastingName("Caturra Lavado 1 kg"), "Caturra Lavado");
});

test("a new cata is a draft with the default words, a code and a room key", async () => {
  const s = await setup();
  const res = await s.api("POST", "/catas", { name: "Cata de diciembre", vocabulary: "lista" });
  assert.equal(res.statusCode, 201);
  const cata = res.json();
  assert.equal(cata.name, "Cata de diciembre");
  assert.equal(cata.status, "borrador");
  assert.equal(cata.vocabulary, "lista");
  assert.deepEqual(cata.words, DEFAULT_WORDS);
  assert.match(cata.code, CODE);
  assert.ok(cata.roomKey.length >= 32);
  assert.deepEqual(cata.coffees, []);
  assert.deepEqual(cata.guests, []);
  assert.equal(cata.current, null);

  assert.deepEqual((await s.api("GET", `/catas/${cata.id}`)).json(), cata);
  const list = (await s.api("GET", "/catas")).json();
  assert.deepEqual(list, [{ id: cata.id, name: "Cata de diciembre", date: null, status: "borrador", code: cata.code, guests: 0, coffees: 0 }]);

  const empty = await s.api("POST", "/catas", { name: "  " });
  assert.equal(empty.statusCode, 422);
  assert.equal(empty.json().code, "invalid");
  assert.equal((await s.api("POST", "/catas", { name: "x".repeat(81) })).statusCode, 422);
  assert.equal((await s.api("GET", "/catas/999")).statusCode, 404);
  assert.equal((await s.api("GET", "/catas/999")).json().code, "not_found");
});

test("options list each coffee once, without the weight", async () => {
  const fixture = fixtureCatalog();
  const elegante = fixture.items.find((c) => c.catalog_key === "el_elegante");
  const honey = elegante.variants.find((v) => v.name === "Geisha Honey");
  honey.name = "Geisha Honey 250 gr";
  elegante.variants.push({ ...honey, id: "honey-500", name: "Geisha Honey 500 gr", weight_g: 500 });

  const s = await setup({ fixture });
  const res = await s.api("GET", "/catas/opciones");
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.deepEqual(body.contentKeys, CONTENT_KEYS);
  assert.equal(body.catalogAvailable, true);
  const cat = body.categories.find((c) => c.key === "el_elegante");
  assert.deepEqual(cat, {
    key: "el_elegante",
    name: "El Elegante",
    content: "el_elegante",
    coffees: [
      { variantId: ELEGANTE, name: "Geisha Feria", process: "Natural" },
      { variantId: honey.id, name: "Geisha Honey", process: "Honey" },
    ],
  });

  const down = await setup();
  down.pulsoDown();
  const fallback = await down.api("GET", "/catas/opciones");
  assert.equal(fallback.statusCode, 200);
  assert.deepEqual(fallback.json(), { categories: [], contentKeys: CONTENT_KEYS, catalogAvailable: false });
});

test("saving a draft snapshots catalog coffees and normalizes words", async () => {
  const s = await setup();
  const { id, version } = await s.create();
  const res = await s.api("PUT", `/catas/${id}`, draft({
    coffees: [
      { source: "catalogo", variantId: ELEGANTE, name: "Geisha Feria", guatesNotes: "Jazmín" },
      { source: "otro", name: "Lote de prueba", contentKey: "perezoso" },
      { source: "otro", name: "Sin ficha", contentKey: null },
    ],
    words: [" Chocolate ", "chocolate", "", "Panela", "miel", "flores", "nueces", "vino"],
  }));
  assert.equal(res.statusCode, 200);
  const cata = res.json();
  assert.equal(cata.version, version + 1);
  assert.equal(cata.date, "Viernes 12");
  assert.equal(cata.place, "Tostadora");
  assert.deepEqual(cata.coffees, [
    { position: 1, source: "catalogo", categoryKey: "el_elegante", contentKey: "el_elegante", variantId: ELEGANTE, name: "Geisha Feria", process: "Natural", guatesNotes: "Jazmín", state: "pendiente", done: 0 },
    { position: 2, source: "otro", categoryKey: null, contentKey: "perezoso", variantId: null, name: "Lote de prueba", process: null, guatesNotes: null, state: "pendiente", done: 0 },
    { position: 3, source: "otro", categoryKey: null, contentKey: null, variantId: null, name: "Sin ficha", process: null, guatesNotes: null, state: "pendiente", done: 0 },
  ]);
  assert.deepEqual(cata.words, ["Chocolate", "Panela", "miel", "flores", "nueces", "vino"]);

  const rejects = async (body, code = "invalid") => {
    const r = await s.api("PUT", `/catas/${id}`, draft(body));
    assert.equal(r.statusCode, 422, JSON.stringify(body));
    assert.equal(r.json().code, code);
  };
  await rejects({ coffees: [{ source: "catalogo", variantId: "no-existe", name: "Fantasma" }] });
  await rejects({ coffees: [{ source: "otro", name: "Gato", contentKey: "gato" }] });
  await rejects({ coffees: Array.from({ length: 13 }, (_, i) => ({ source: "otro", name: `Café ${i}` })) });
  await rejects({ words: ["chocolate", "Chocolate", "panela", "miel", "flores", "nueces"] });
  await rejects({ words: [...WORDS, "x".repeat(25)] });
  assert.deepEqual((await s.api("GET", `/catas/${id}`)).json(), cata);
});

test("a saved catalog coffee survives a catalog outage", async () => {
  const s = await setup();
  const { id } = await s.create();
  const coffee = { source: "catalogo", variantId: ELEGANTE, name: "Geisha Feria" };
  const saved = (await s.api("PUT", `/catas/${id}`, draft({ coffees: [coffee] }))).json();
  const snapshot = ({ categoryKey, contentKey, variantId, process }) => ({ categoryKey, contentKey, variantId, process });

  s.pulsoDown();
  s.clock.advance(s.config.catalogTtlMs + 60_000);
  const stale = await s.api("PUT", `/catas/${id}`, draft({ name: "Cata de enero", coffees: [coffee] }));
  assert.equal(stale.statusCode, 200);
  assert.deepEqual(snapshot(stale.json().coffees[0]), snapshot(saved.coffees[0]));

  // With nothing cached either, only the stored snapshot can answer.
  s.catalog.get = async () => {
    throw new CatalogUnavailable(new Error("Pulso caído"));
  };
  const cold = await s.api("PUT", `/catas/${id}`, draft({ name: "Cata de febrero", coffees: [coffee] }));
  assert.equal(cold.statusCode, 200);
  assert.equal(cold.json().name, "Cata de febrero");
  assert.deepEqual(snapshot(cold.json().coffees[0]), snapshot(saved.coffees[0]));

  const unknown = await s.api("PUT", `/catas/${id}`, draft({ coffees: [coffee, { source: "catalogo", variantId: COLIBRI, name: "Bourbon Rosado" }] }));
  assert.equal(unknown.statusCode, 503);
  assert.equal(unknown.json().code, "catalog_unavailable");
});

test("a saved coffee that later leaves the catalog still saves, duplicates and opens", async () => {
  const s = await setup();
  const { id } = await s.create();
  const coffee = { source: "catalogo", variantId: ELEGANTE, name: "Geisha Feria" };
  const saved = (await s.api("PUT", `/catas/${id}`, draft({ coffees: [coffee] }))).json();
  const snapshot = ({ categoryKey, contentKey, variantId, process }) => ({ categoryKey, contentKey, variantId, process });

  const without = fixtureCatalog();
  for (const item of without.items) item.variants = item.variants.filter((v) => v.id !== ELEGANTE);
  s.pulso.getCatalog = async () => without;
  s.clock.advance(s.config.catalogTtlMs + 60_000);

  const again = await s.api("PUT", `/catas/${id}`, draft({ name: "Cata de enero", coffees: [{ ...coffee, name: "Geisha de feria" }, { source: "catalogo", variantId: COLIBRI, name: "Bourbon Rosado" }] }));
  assert.equal(again.statusCode, 200, again.body);
  assert.deepEqual(snapshot(again.json().coffees[0]), snapshot(saved.coffees[0]));
  assert.equal(again.json().coffees[0].name, "Geisha de feria");
  assert.equal(again.json().coffees[1].variantId, COLIBRI);

  const copy = (await s.api("POST", `/catas/${id}/duplicar`)).json();
  const copySaved = await s.api("PUT", `/catas/${copy.id}`, draft({ coffees: [coffee] }));
  assert.equal(copySaved.statusCode, 200, copySaved.body);
  assert.deepEqual(snapshot(copySaved.json().coffees[0]), snapshot(saved.coffees[0]));
  assert.equal((await s.api("POST", `/catas/${copy.id}/abrir`)).json().status, "abierta");

  // Only a selection this cata never saved has to exist in the catalog.
  const other = await s.create("Otra cata");
  const fresh = await s.api("PUT", `/catas/${other.id}`, draft({ coffees: [coffee] }));
  assert.equal(fresh.statusCode, 422);
  assert.equal(fresh.json().code, "invalid");
});

test("an unrelated save does not rewrite a saved coffee's snapshot", async () => {
  const s = await setup();
  const { id } = await s.create();
  const coffee = { source: "catalogo", variantId: ELEGANTE, name: "Geisha Feria" };
  const saved = (await s.api("PUT", `/catas/${id}`, draft({ coffees: [coffee] }))).json();
  assert.equal(saved.coffees[0].process, "Natural");

  const changed = fixtureCatalog();
  for (const item of changed.items) for (const v of item.variants) if (v.id === ELEGANTE) v.process = "PROCESO LAVADO";
  s.pulso.getCatalog = async () => changed;
  s.clock.advance(s.config.catalogTtlMs + 60_000);

  const renamed = (await s.api("PUT", `/catas/${id}`, draft({ name: "Cata de enero", coffees: [coffee, { source: "catalogo", variantId: COLIBRI, name: "Bourbon Rosado" }] }))).json();
  assert.equal(renamed.name, "Cata de enero");
  assert.equal(renamed.coffees[0].process, "Natural");
  assert.equal(renamed.coffees[0].categoryKey, saved.coffees[0].categoryKey);

  const other = await s.create("Otra cata");
  const fresh = (await s.api("PUT", `/catas/${other.id}`, draft({ coffees: [coffee] }))).json();
  assert.equal(fresh.coffees[0].process, "Lavado");
});

test("duplicate copies coffees into a new wheel draft; delete removes everything", async () => {
  const s = await setup();
  const { id } = await s.create();
  const original = (await s.api("PUT", `/catas/${id}`, draft({
    coffees: [
      { source: "catalogo", variantId: ELEGANTE, name: "Geisha Feria", guatesNotes: "Jazmín" },
      { source: "otro", name: "Lote de prueba", contentKey: "perezoso" },
    ],
  }))).json();

  const res = await s.api("POST", `/catas/${id}/duplicar`);
  assert.equal(res.statusCode, 201);
  const copy = res.json();
  assert.notEqual(copy.id, original.id);
  assert.notEqual(copy.code, original.code);
  assert.match(copy.code, CODE);
  assert.notEqual(copy.roomKey, original.roomKey);
  assert.equal(copy.status, "borrador");
  assert.equal(copy.name, "Cata de diciembre (copia)");
  assert.equal(copy.date, original.date);
  assert.equal(copy.place, original.place);
  assert.deepEqual(copy.coffees, original.coffees);
  // A copy moves to the wheel, whatever the original used.
  assert.equal(copy.vocabulary, "rueda");
  assert.deepEqual(copy.words, []);
  assert.equal((await s.api("POST", "/catas/999/duplicar")).statusCode, 404);

  assert.equal((await s.api("DELETE", `/catas/${id}`)).statusCode, 204);
  assert.equal((await s.api("GET", `/catas/${id}`)).statusCode, 404);
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM cata_coffees WHERE session_id = ?").get(id).n, 0);
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM cata_coffees WHERE session_id = ?").get(copy.id).n, 2);
  assert.equal((await s.api("DELETE", `/catas/${id}`)).statusCode, 404);
  assert.deepEqual((await s.api("GET", "/catas")).json().map((c) => c.id), [copy.id]);
});

// Holds the catalog read so the session can change while `update` waits on Pulso.
async function racingSave(s, change) {
  const { id } = await s.create();
  const before = (await s.api("PUT", `/catas/${id}`, draft({ coffees: [{ source: "otro", name: "Lote de prueba" }] }))).json();
  const realGet = s.catalog.get;
  let release;
  s.catalog.get = async (...a) => {
    await new Promise((r) => (release = r));
    return realGet(...a);
  };
  const pending = s.api("PUT", `/catas/${id}`, draft({ name: "Otro nombre", words: [...WORDS, "caramelo"], coffees: [{ source: "catalogo", variantId: ELEGANTE, name: "Geisha Feria" }] }));
  while (!release) await new Promise((r) => setImmediate(r));
  change(id);
  release();
  return { id, before, res: await pending };
}

test("a session opened while a save waits on the catalog is not overwritten", async () => {
  const s = await setup();
  const { id, before, res } = await racingSave(s, (id) => s.db.prepare("UPDATE cata_sessions SET status = 'abierta' WHERE id = ?").run(id));
  assert.equal(res.statusCode, 409);
  assert.equal(res.json().code, "not_draft");
  const after = (await s.api("GET", `/catas/${id}`)).json();
  assert.deepEqual({ ...after, status: "borrador" }, before);
});

test("a session deleted while a save waits on the catalog answers 404", async () => {
  const s = await setup();
  const { id, res } = await racingSave(s, (id) => s.db.prepare("DELETE FROM cata_sessions WHERE id = ?").run(id));
  assert.equal(res.statusCode, 404);
  assert.equal(res.json().code, "not_found");
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM cata_coffees WHERE session_id = ?").get(id).n, 0);
});

test("an open cata cannot be edited", async () => {
  const s = await setup();
  const { id } = await s.create();
  await s.api("PUT", `/catas/${id}`, draft({ coffees: [{ source: "otro", name: "Lote de prueba" }] }));
  assert.equal((await s.api("POST", `/catas/${id}/abrir`)).statusCode, 200);

  const res = await s.api("PUT", `/catas/${id}`, draft({ words: [...WORDS, "vainilla"], coffees: [] }));
  assert.equal(res.statusCode, 409);
  assert.equal(res.json().code, "not_draft");
  const after = (await s.api("GET", `/catas/${id}`)).json();
  assert.deepEqual(after.words, WORDS);
  assert.equal(after.coffees.length, 1);
});

test("the detail answers 204 when the host already has this version", async () => {
  const s = await setup();
  const { id, version } = await s.create();
  const same = await s.api("GET", `/catas/${id}?v=${version}`);
  assert.equal(same.statusCode, 204);
  assert.equal(same.body, "");
  for (const url of [`/catas/${id}?v=${version - 1}`, `/catas/${id}`, `/catas/${id}?v=abc`]) {
    const res = await s.api("GET", url);
    assert.equal(res.statusCode, 200, url);
    assert.equal(res.json().id, id);
    assert.equal(res.json().version, version);
  }
  assert.equal((await s.api("GET", `/catas/999?v=1`)).statusCode, 404);
});

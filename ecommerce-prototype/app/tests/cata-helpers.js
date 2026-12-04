// Shared by the cata specs; not a spec itself (Playwright only picks up *.spec.js).
import { devices, expect, test } from "@playwright/test";

// Same owner as equipo.spec.js: /api/test/owner resets every login session.
export const OWNER = { email: "duena@guates.test", password: "clave-de-prueba-larga" };

export async function login(page) {
  await page.goto("/equipo");
  await expect(page).toHaveURL(/\/equipo\/entrar/);
  await page.getByLabel("Correo", { exact: true }).fill(OWNER.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(OWNER.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/equipo$/);
}

async function call(page, method, path, data) {
  const res = await page.request.fetch(`/api/equipo/catas${path}`, { method, data });
  expect(res.ok(), `${method} ${path} → ${res.status()} ${await res.text()}`).toBe(true);
  return res.status() === 204 ? null : res.json();
}

export async function createCata(page, { name, coffees, vocabulary = "lista", format = "cafes" }) {
  const created = await call(page, "POST", "", { name, vocabulary, format });
  await call(page, "PUT", `/${created.id}`, { name, date: null, place: null, words: created.words, coffees });
  return { id: created.id, code: created.code, roomKey: created.roomKey };
}

export function host(page, id) {
  return {
    abrir: () => call(page, "POST", `/${id}/abrir`),
    etapa: (stage) => call(page, "POST", `/${id}/etapas/${stage}`),
    abrirCafe: (position) => call(page, "POST", `/${id}/cafes/${position}/abrir`),
    recuento: (position) => call(page, "POST", `/${id}/cafes/${position}/recuento`),
    revelar: (position) => call(page, "POST", `/${id}/cafes/${position}/revelar`),
    terminar: () => call(page, "POST", `/${id}/terminar`),
  };
}

// A separate phone: its own cookies and localStorage, so it is a different guest from the host's page.
export async function newPhone(browser) {
  const { defaultBrowserType, ...phone } = devices["iPhone 13"];
  const context = await browser.newContext({ ...phone, baseURL: test.info().project.use.baseURL, reducedMotion: "reduce" });
  return context.newPage();
}

export async function joinAs(browser, code, name) {
  return join(await newPhone(browser), code, name);
}

export async function join(page, code, name) {
  await page.goto(`/cata/${code}`);
  await page.getByLabel("Tu nombre", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText(`Ya estás dentro, ${name}.`)).toBeVisible();
  return page;
}

// What each body itself says about the coffees: guests get every coffee, the room only its current one.
export function coffeeStates(body) {
  if (Array.isArray(body?.coffees)) return new Map(body.coffees.map((c) => [c.position, c]));
  if (body?.current) {
    const entry = { position: body.current.position, state: body.current.state };
    if (body.reveal?.position === body.current.position) entry.identity = body.reveal.identity;
    return new Map([[entry.position, entry]]);
  }
  return new Map();
}

// The blind rule, judged on one body alone: a coffee's secrets may appear only once that same body
// reports the coffee as revealed or the session as finished. Returns the broken rules, empty when blind.
export function blindViolations(text, secretsByPosition) {
  if (text === "") return [];
  const body = JSON.parse(text);
  const finished = body?.session?.status === "terminada";
  const states = coffeeStates(body);
  const problems = [];
  let anyRevealed = finished;
  for (const [position, secrets] of Object.entries(secretsByPosition).map(([p, s]) => [Number(p), s])) {
    const coffee = states.get(position);
    if (finished || coffee?.state === "revelado") {
      anyRevealed = true;
      continue;
    }
    for (const secret of secrets) if (text.includes(secret)) problems.push(`café ${position} oculto pero aparece ${secret}`);
    if (coffee && "identity" in coffee) problems.push(`café ${position} oculto pero trae identity`);
  }
  if (!anyRevealed && text.includes('"identity"')) problems.push('ningún café revelado pero aparece "identity"');
  return problems;
}

// Records every /api/cata/ response of a page with its body read; settle() stops new requests,
// waits for the ones in flight and returns every body, failing on any unreadable one.
export function recordCata(page) {
  const responses = [];
  const requests = [];
  let inFlight = 0;
  const isCata = (req) => new URL(req.url()).pathname.startsWith("/api/cata/");
  page.on("request", (req) => {
    requests.push(req.url());
    if (isCata(req)) inFlight++;
  });
  const done = (req) => isCata(req) && inFlight--;
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  page.on("response", (res) => {
    if (!isCata(res.request())) return;
    const read = res.status() === 204 ? Promise.resolve({ body: "" }) : res.text().then((body) => ({ body }), (error) => ({ error }));
    responses.push({ status: res.status(), path: new URL(res.url()).pathname, read });
  });
  return {
    requests,
    async settle() {
      await page.route("**/api/cata/**", (route) => route.abort());
      await expect.poll(() => inFlight).toBe(0);
      const read = await Promise.all(responses.map(async (r) => ({ ...r, ...(await r.read) })));
      for (const r of read) expect(r.error, `${r.status} ${r.path}`).toBeUndefined();
      return read;
    },
  };
}

// Walks the phone sheet's three steps from the first; presses Listo unless done is false.
export async function fillSheet(page, { words = [], scales = {}, liking, text, done = true } = {}) {
  const radio = (scale, value) =>
    page.getByRole("radiogroup", { name: scale }).getByRole("radio", { name: new RegExp(`^${value}(,|$)`) });
  for (const word of words) await page.getByRole("button", { name: word, exact: true }).click();
  await page.getByRole("button", { name: "Ahora, un sorbo" }).click();
  for (const [scale, value] of Object.entries(scales)) await radio(scale, value).click();
  await page.getByRole("button", { name: "Seguir" }).click();
  if (liking != null) await radio("¿Qué tanto te gustó?", liking).click();
  if (text != null) await page.getByLabel("Tus palabras (opcional)").fill(text);
  if (!done) return;
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page.getByRole("heading", { name: "Listo.", exact: true })).toBeVisible();
}

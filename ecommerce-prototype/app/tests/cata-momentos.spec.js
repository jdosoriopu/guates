import { test, expect } from "@playwright/test";
import { OWNER, login, createCata, host, joinAs, newPhone } from "./cata-helpers.js";

const lote = (n) => ({ source: "otro", name: `Lote ${n}` });
const LOTES = (n) => Array.from({ length: n }, (_, i) => lote(i + 1));

test.beforeAll(async ({ request }) => {
  const res = await request.post("/api/test/owner", { data: OWNER });
  expect(res.status()).toBe(204);
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

// Host logged in on `page`, one guest on its own phone, the cata open and in fragancia.
async function openMoment(page, browser, { name, coffees = 2, viewport } = {}) {
  await login(page);
  const cata = await createCata(page, { name, coffees: LOTES(coffees), vocabulary: "rueda", format: "momentos" });
  const h = host(page, cata.id);
  await h.abrir();
  const guest = await joinAs(browser, cata.code, "Ana");
  if (viewport) await guest.setViewportSize(viewport);
  await h.etapa("fragancia");
  await expect(guest.getByRole("heading", { name: "¿A qué huele el café 1?", exact: true })).toBeVisible();
  return { ...cata, h, guest };
}

const tile = (phone, family) => phone.getByRole("button", { name: new RegExp(`^${family}(, \\d+ elegidas?)?$`) });
const tab = (phone, n) => phone.getByRole("tab", { name: `Café ${n}`, exact: true });
const tray = (phone, name) => phone.getByRole("img", { name, exact: true }).last();
const stageDone = async (page, id) => (await (await page.request.get(`/api/equipo/catas/${id}`)).json()).stageDone;

async function pick(phone, family, word) {
  await tile(phone, family).click();
  const dialog = phone.getByRole("dialog", { name: family });
  await dialog.getByRole("button", { name: word, exact: true }).click();
  await dialog.getByRole("button", { name: "Listo", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

async function tabTo(phone, locator, limit = 80) {
  for (let i = 0; i < limit; i++) {
    if (await locator.evaluate((el) => el === document.activeElement)) return;
    await phone.keyboard.press("Tab");
  }
  throw new Error("Tab never reached the element");
}

test("a guest notes every coffee in a moment, switching with the tabs", async ({ page, browser }) => {
  const { id, guest } = await openMoment(page, browser, { name: "Cata por momentos" });
  await expect(guest.getByRole("heading", { level: 1 })).toContainText("Fragancia");
  await expect(guest.getByRole("heading", { level: 1 })).toHaveCSS("font-family", /Roboto Slab/);
  await expect(guest.getByText("primero, la nariz")).toBeVisible();
  await expect(guest.getByRole("tablist")).toBeVisible();
  await expect(tab(guest, 1)).toHaveAttribute("aria-selected", "true");

  await pick(guest, "Afrutado", "Mora");
  await expect(tray(guest, "Tu taza: mora")).toBeAttached();

  await tab(guest, 2).click();
  await expect(tab(guest, 2)).toHaveAttribute("aria-selected", "true");
  await expect(tab(guest, 1)).toHaveAttribute("aria-selected", "false");
  await expect(guest.getByRole("heading", { name: "¿A qué huele el café 2?", exact: true })).toBeFocused();
  await expect(tray(guest, "Tu taza, vacía")).toBeAttached();
  await pick(guest, "Dulce", "Miel");
  await expect(tray(guest, "Tu taza: miel")).toBeAttached();

  await tab(guest, 1).click();
  await expect(guest.getByRole("heading", { name: "¿A qué huele el café 1?", exact: true })).toBeFocused();
  await expect(tray(guest, "Tu taza: mora")).toBeAttached();
  await expect(guest.getByRole("button", { name: "Quitar mora", exact: true })).toBeVisible();

  await tab(guest, 2).click();
  await guest.getByRole("button", { name: "Listo con la fragancia", exact: true }).click();
  await expect(guest.getByRole("heading", { name: "Listo.", exact: true })).toBeFocused();
  await expect.poll(() => stageDone(page, id)).toBe(1);

  await guest.getByRole("button", { name: "Cambiar mis respuestas", exact: true }).click();
  await expect(guest.getByRole("tablist")).toBeVisible();
  await expect(tile(guest, "Afrutado")).toBeVisible();
  await expect.poll(() => stageDone(page, id)).toBe(0);
  await guest.context().close();
});

test("the next moment arrives by itself and the last one is closed", async ({ page, browser }) => {
  const { h, guest } = await openMoment(page, browser, { name: "Cata que avanza" });
  await expect(guest.getByText("Empezamos: fragancia.")).toHaveCount(1);
  await tile(guest, "Afrutado").click();
  const dialog = guest.getByRole("dialog", { name: "Afrutado" });
  await dialog.getByRole("button", { name: "Mora", exact: true }).click();
  await expect(dialog).toBeVisible();

  await h.etapa("aroma");
  await expect(dialog).toHaveCount(0);
  await expect(guest.getByRole("heading", { level: 1 })).toContainText("Aroma");
  await expect(guest.getByRole("heading", { name: "¿A qué huele ahora el café 1?", exact: true })).toBeFocused();
  await expect(tab(guest, 1)).toHaveAttribute("aria-selected", "true");
  await expect(guest.getByRole("status").filter({ hasText: "Empezamos: aroma." })).toHaveCount(1);
  await expect(guest.getByText("rompe la costra y acércate")).toBeVisible();
  await expect(guest.getByText("La costra es la capa de café que queda flotando.")).toBeVisible();
  await expect(tray(guest, "Tu taza, vacía")).toBeAttached();
  await expect(guest.locator("body")).not.toHaveAttribute("style", /fixed/);

  // The notice stays until the guest's next tap.
  await tab(guest, 2).click();
  await expect(guest.getByText("Empezamos: aroma.")).toHaveCount(0);
  await guest.context().close();
});

test("the listo button waits for a first pick", async ({ page, browser }) => {
  const { guest } = await openMoment(page, browser, { name: "Cata sin afán" });
  const listo = guest.getByRole("button", { name: "Listo con la fragancia", exact: true });
  await tab(guest, 2).click();
  await expect(listo).toBeDisabled();
  await tab(guest, 1).click();
  await expect(guest.getByRole("button", { name: "Café 2", exact: true })).toBeEnabled();
  await pick(guest, "Floral", "Jazmín");
  await guest.getByRole("button", { name: "Café 2", exact: true }).click();
  await expect(guest.getByRole("heading", { name: "¿A qué huele el café 2?", exact: true })).toBeFocused();
  await expect(listo).toBeEnabled();
  await expect(guest.getByRole("button", { name: "Café 1", exact: true })).toBeVisible();
  await guest.context().close();
});

test("a quick last pick followed by Listo reaches the server before the listo", async ({ page, browser }) => {
  const { id, code, guest } = await openMoment(page, browser, { name: "Cata con prisa" });
  const order = [];
  guest.on("request", (req) => {
    if (req.method() === "PUT") order.push(new URL(req.url()).pathname.split("/").slice(-2).join("/"));
  });
  let release;
  const held = new Promise((r) => (release = r));
  let arrived;
  const reached = new Promise((r) => (arrived = r));
  await guest.route("**/momentos/fragancia/2", async (route) => {
    arrived();
    await held;
    await route.continue();
  });

  await tab(guest, 2).click();
  await pick(guest, "Dulce", "Miel");
  await guest.getByRole("button", { name: "Listo con la fragancia", exact: true }).click();
  await expect(guest.getByRole("heading", { name: "Listo.", exact: true })).toBeFocused();
  await reached;
  // While the pick is on its way the host must not see this guest as listo.
  await guest.waitForTimeout(1500);
  expect(await stageDone(page, id)).toBe(0);
  release();
  await expect.poll(() => stageDone(page, id)).toBe(1);
  expect((await guestState(guest, code)).coffees[1].moments.fragancia).toEqual(["dulce/azucar-morena/miel"]);
  expect(order).toEqual(["fragancia/2", "listo/fragancia"]);
  await guest.context().close();
});

test("a cata ended early keeps four empty cups for the coffee the guest skipped", async ({ page, browser }) => {
  const { h, guest } = await openMoment(page, browser, { name: "Cata que acaba pronto" });
  await pick(guest, "Afrutado", "Mora");
  await expect(guest.getByText("Guardado")).toBeVisible();
  await h.terminar();

  await expect(guest.getByRole("heading", { name: "Tu cata", level: 1 })).toBeVisible();
  const skipped = guest.getByRole("article", { name: "Café 2 era…" });
  await expect(ownCups(skipped)).toHaveCount(4);
  for (let i = 0; i < 4; i++) await expect(ownCups(skipped).nth(i)).toHaveAttribute("aria-label", "Tu taza, vacía");
  await expect(skipped.getByText("No alcanzaste a probarlo.")).toHaveCount(0);
  await expect(ownCups(guest.getByRole("article", { name: "Café 1 era…" })).first()).toHaveAttribute("aria-label", "Tu taza: mora");
  await guest.context().close();
});

test("a moment works from the keyboard alone", async ({ page, browser }) => {
  const { guest } = await openMoment(page, browser, { name: "Cata con teclado" });
  await tabTo(guest, tab(guest, 1));
  await guest.keyboard.press("ArrowRight");
  await expect(tab(guest, 2)).toBeFocused();
  await expect(tab(guest, 2)).toHaveAttribute("aria-selected", "true");
  await expect(guest.getByRole("heading", { name: "¿A qué huele el café 2?", exact: true })).toBeVisible();
  await expect(guest.getByRole("tablist").locator(":focus")).toHaveCount(1);
  await guest.keyboard.press("ArrowRight");
  await expect(tab(guest, 1)).toBeFocused();
  await guest.keyboard.press("End");
  await expect(tab(guest, 2)).toBeFocused();
  await expect(tab(guest, 1)).toHaveAttribute("tabindex", "-1");
  // Enter on a tab chooses its coffee and takes focus to the question.
  await guest.keyboard.press("Enter");
  await expect(guest.getByRole("heading", { name: "¿A qué huele el café 2?", exact: true })).toBeFocused();

  const afrutado = tile(guest, "Afrutado");
  await tabTo(guest, afrutado);
  await guest.keyboard.press("Enter");
  const dialog = guest.getByRole("dialog", { name: "Afrutado" });
  await expect(dialog).toBeVisible();
  const mora = dialog.getByRole("button", { name: "Mora", exact: true });
  await tabTo(guest, mora);
  await guest.keyboard.press("Enter");
  await expect(mora).toHaveAttribute("aria-pressed", "true");
  await guest.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(afrutado).toBeFocused();
  await expect(afrutado).toHaveAccessibleName("Afrutado, 1 elegida");

  const listo = guest.getByRole("button", { name: "Listo con la fragancia", exact: true });
  await tabTo(guest, listo);
  await guest.keyboard.press("Enter");
  await expect(guest.getByRole("heading", { name: "Listo.", exact: true })).toBeFocused();
  await guest.context().close();
});

test("twelve coffees keep the current tab in view and the buttons on screen", async ({ page, browser }) => {
  const { guest } = await openMoment(page, browser, { name: "Cata grande", coffees: 12, viewport: { width: 320, height: 568 } });
  for (let n = 2; n <= 12; n++) {
    await guest.getByRole("button", { name: `Café ${n}`, exact: true }).click();
    await expect(tab(guest, n)).toHaveAttribute("aria-selected", "true");
  }
  await expect(tab(guest, 12)).toBeInViewport({ ratio: 1 });
  await expect(tab(guest, 1)).not.toBeInViewport();
  const listo = guest.getByRole("button", { name: "Listo con la fragancia", exact: true });
  await expect(listo).toBeInViewport({ ratio: 1 });
  expect(await guest.evaluate(() => window.scrollY)).toBe(0);
  expect(await guest.evaluate(() => document.scrollingElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect((await tab(guest, 12).boundingBox()).height).toBeGreaterThanOrEqual(44);
  await guest.context().close();
});

test("the phone counts five parts", async ({ page, browser }) => {
  const { h, guest } = await openMoment(page, browser, { name: "Cata en cinco partes" });
  // The mark reads "1 de 5" on screen; a visually hidden "Etapa " goes before it for screen readers.
  const mark = (n) => guest.getByText(`Etapa ${n} de 5`, { exact: true });
  await expect(mark(1)).toBeVisible();
  for (const [stage, n, title] of [
    ["aroma", 2, "Aroma"],
    ["caliente", 3, "Caliente"],
    ["frio", 4, "Frío"],
    ["cierre", 5, "Cierre"],
  ]) {
    await h.etapa(stage);
    await expect(guest.getByRole("heading", { level: 1 })).toContainText(title);
    await expect(mark(n)).toBeVisible();
    await expect(guest.getByText(/tibio/i)).toHaveCount(0);
  }
  await guest.context().close();
});

test("an old-format cata still shows today's sheet", async ({ page, browser }) => {
  await login(page);
  const cata = await createCata(page, { name: "Cata de antes", coffees: LOTES(2), vocabulary: "rueda", format: "cafes" });
  const h = host(page, cata.id);
  await h.abrir();
  const guest = await joinAs(browser, cata.code, "Ana");
  await h.abrirCafe(1);
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText("Café 1 de 2");
  await expect(guest.getByRole("heading", { name: "¿A qué te huele y a qué te sabe?", exact: true })).toBeVisible();
  await expect(guest.getByRole("tablist")).toHaveCount(0);
  await guest.context().close();
});

const MOMENTS_TO_CIERRE = ["aroma", "caliente", "frio", "cierre"];
const beans = (phone, name) => phone.getByRole("radiogroup", { name, exact: true });
const bean = (phone, name, value) => beans(phone, name).getByRole("radio", { name: value, exact: true });
const question = (phone, text) => phone.getByRole("heading", { name: text, exact: true });

async function guestState(phone, code) {
  const { token } = await phone.evaluate((k) => JSON.parse(localStorage.getItem(k)), `guates.cata.${code}`);
  const res = await phone.request.get(`/api/cata/${code}/state`, { headers: { Authorization: `Bearer ${token}` } });
  return res.json();
}

async function toCierre(h, guest, { picks = {} } = {}) {
  for (const stage of MOMENTS_TO_CIERRE) {
    await h.etapa(stage);
    if (stage === "cierre") break;
    await expect(guest.getByRole("heading", { level: 1 })).toContainText(STAGE_NAMES[stage]);
    const pick1 = picks[stage];
    if (pick1) {
      await pick(guest, ...pick1);
      await expect(guest.getByText("Guardado")).toBeVisible();
    }
  }
}
const STAGE_NAMES = { aroma: "Aroma", caliente: "Caliente", frio: "Frío" };

test("at the cierre each coffee gets its scales, its liking and its words", async ({ page, browser }) => {
  const { code, h, guest } = await openMoment(page, browser, { name: "Cata que cierra" });
  await pick(guest, "Afrutado", "Mora");
  await expect(guest.getByText("Guardado")).toBeVisible();
  await toCierre(h, guest, { picks: { aroma: ["Dulce", "Miel"] } });

  await expect(guest.getByRole("heading", { level: 1 })).toContainText("Cierre");
  await expect(question(guest, "¿Cómo lo sientes?")).toBeFocused();
  await expect(tab(guest, 1)).toHaveAttribute("aria-selected", "true");
  // Mora from fragancia and miel from aroma: the cup on café 1's tab is split in two wedges, café 2's is empty.
  await expect(tab(guest, 1).locator("path")).toHaveCount(2);
  await expect(tab(guest, 2).locator("path")).toHaveCount(0);

  await bean(guest, "Dulzor", "4").click();
  await guest.getByRole("button", { name: "Seguir", exact: true }).click();
  await expect(question(guest, "¿Qué tanto te gustó?")).toBeFocused();
  await bean(guest, "¿Qué tanto te gustó?", "5, mucho").click();
  await guest.getByLabel("Tus palabras (opcional)", { exact: true }).fill("Me recordó a la finca");
  await guest.getByRole("button", { name: "Café 2", exact: true }).click();
  await expect(tab(guest, 2)).toHaveAttribute("aria-selected", "true");
  await expect(question(guest, "¿Cómo lo sientes?")).toBeFocused();
  await expect(bean(guest, "Dulzor", "4")).toHaveAttribute("aria-checked", "false");
  await guest.getByRole("button", { name: "Seguir", exact: true }).click();
  await bean(guest, "¿Qué tanto te gustó?", "2").click();
  await guest.getByRole("button", { name: "Listo", exact: true }).click();
  await expect(question(guest, "Listo.")).toBeFocused();

  await expect
    .poll(async () => (await guestState(guest, code)).coffees.map((c) => c.answers && { sweetness: c.answers.sweetness, liking: c.answers.liking, text: c.answers.text }))
    .toEqual([
      { sweetness: 4, liking: 5, text: "Me recordó a la finca" },
      { sweetness: null, liking: 2, text: "" },
    ]);
  await expect.poll(async () => (await guestState(guest, code)).done).toContain("cierre");

  await guest.getByRole("button", { name: "Cambiar mis respuestas", exact: true }).click();
  await expect(question(guest, "¿Cómo lo sientes?")).toBeFocused();
  // Café 1 kept its answers when the guest came back to it.
  await tab(guest, 1).click();
  await expect(bean(guest, "Dulzor", "4")).toHaveAttribute("aria-checked", "true");

  // Nobody picked anything in caliente or frío: their strips say so.
  await h.etapa("resultados");
  await h.recuento(1);
  await expect(strips(guest)).toHaveCount(4);
  await expect(strips(guest).nth(1)).toHaveAttribute("aria-label", /^Aroma: dulce 1/);
  await expect(strips(guest).nth(2)).toHaveAttribute("aria-label", "Caliente: nadie anotó");
  await expect(strips(guest).nth(3)).toHaveAttribute("aria-label", "Frío: nadie anotó");
  await guest.context().close();
});

test("a guest who arrives at the cierre can still answer", async ({ page, browser }) => {
  await login(page);
  const cata = await createCata(page, { name: "Cata tardía", coffees: LOTES(2), vocabulary: "rueda", format: "momentos" });
  const h = host(page, cata.id);
  await h.abrir();
  for (const stage of ["fragancia", ...MOMENTS_TO_CIERRE]) await h.etapa(stage);
  const guest = await newPhone(browser);
  await guest.goto(`/cata/${cata.code}`);
  await guest.getByLabel("Tu nombre", { exact: true }).fill("Beto");
  await guest.getByRole("button", { name: "Entrar" }).click();

  await expect(guest.getByRole("heading", { level: 1 })).toContainText("Cierre");
  await expect(question(guest, "¿Cómo lo sientes?")).toBeVisible();
  await expect(tab(guest, 1).locator("path")).toHaveCount(0);
  await expect(tab(guest, 2).locator("path")).toHaveCount(0);
  await expect(guest.getByText("Empezamos: cierre.")).toHaveCount(0);

  await tab(guest, 2).click();
  await guest.getByRole("button", { name: "Seguir", exact: true }).click();
  const listo = guest.getByRole("button", { name: "Listo", exact: true });
  await expect(listo).toBeDisabled();
  await bean(guest, "¿Qué tanto te gustó?", "3").click();
  await expect(listo).toBeEnabled();
  await expect.poll(async () => (await guestState(guest, cata.code)).coffees[1].answers?.liking).toBe(3);
  await guest.context().close();
});

test("after the cierre the phone waits for the results", async ({ page, browser }) => {
  const { code, h, guest } = await openMoment(page, browser, { name: "Cata que espera" });
  await toCierre(h, guest);
  await expect(question(guest, "¿Cómo lo sientes?")).toBeFocused();
  await guest.getByRole("button", { name: "Seguir", exact: true }).click();
  await bean(guest, "¿Qué tanto te gustó?", "4").click();
  await expect(guest.getByText("Guardado")).toBeVisible();

  await guest.context().setOffline(true);
  await bean(guest, "¿Qué tanto te gustó?", "2").click();
  await h.etapa("resultados");
  await guest.context().setOffline(false);

  await expect(guest.getByRole("heading", { name: "Ya vienen los resultados", level: 1 })).toBeFocused();
  await expect(guest.getByText("Suelta el teléfono: ahora los vemos juntos.")).toBeVisible();
  await expect.poll(async () => (await guestState(guest, code)).coffees[0].answers?.liking).toBe(4);

  await h.terminar();
  const own = guest.getByRole("article", { name: "Café 1 era…" }).getByRole("region", { name: "Lo que encontraste tú" });
  await expect(own).toContainText("2 de 5");
  await expect(own).toContainText("Tus últimos cambios no alcanzaron a entrar en el resultado del grupo.");
  await guest.context().close();
});

test("the cierre arrives over an open family sheet and is announced", async ({ page, browser }) => {
  const { h, guest } = await openMoment(page, browser, { name: "Cata que llega al cierre" });
  for (const stage of ["aroma", "caliente", "frio"]) await h.etapa(stage);
  await expect(guest.getByRole("heading", { level: 1 })).toContainText("Frío");
  await tile(guest, "Afrutado").click();
  const dialog = guest.getByRole("dialog", { name: "Afrutado" });
  await expect(dialog).toBeVisible();

  await h.etapa("cierre");
  await expect(dialog).toHaveCount(0);
  await expect(guest.getByRole("heading", { level: 1 })).toContainText("Cierre");
  await expect(question(guest, "¿Cómo lo sientes?")).toBeFocused();
  await expect(guest.getByRole("status").filter({ hasText: "Empezamos: cierre." })).toHaveCount(1);

  // The notice stays until the guest's next tap.
  await tab(guest, 2).click();
  await expect(guest.getByText("Empezamos: cierre.")).toHaveCount(0);
  await guest.context().close();
});

const MOMENT_NAMES = ["Fragancia", "Aroma", "Caliente", "Frío"];

// Three guests on café 1: Ana and Beto find mora in caliente, Caro in aroma, and only Ana finds zorrillo, in frío.
const NIGHT = {
  Ana: { fragancia: ["Dulce", "Miel"], caliente: ["Afrutado", "Mora"], frio: ["Otros", "Zorrillo"] },
  Beto: { fragancia: ["Dulce", "Miel"], caliente: ["Afrutado", "Mora"] },
  Caro: { aroma: ["Afrutado", "Mora"] },
};

async function throughTheNight(page, browser, name, { atCierre } = {}) {
  await login(page);
  const cata = await createCata(page, { name, coffees: LOTES(2), vocabulary: "rueda", format: "momentos" });
  const h = host(page, cata.id);
  await h.abrir();
  const phones = {};
  for (const guest of Object.keys(NIGHT)) phones[guest] = await joinAs(browser, cata.code, guest);
  for (const [i, stage] of ["fragancia", "aroma", "caliente", "frio"].entries()) {
    await h.etapa(stage);
    const title = MOMENT_NAMES[i];
    for (const [guest, picks] of Object.entries(NIGHT)) {
      const phone = phones[guest];
      await expect(phone.getByRole("heading", { level: 1 })).toContainText(title);
      if (!picks[stage]) continue;
      await pick(phone, ...picks[stage]);
      await expect(phone.getByText("Guardado")).toBeVisible();
    }
  }
  await h.etapa("cierre");
  if (atCierre) await atCierre(phones);
  await h.etapa("resultados");
  for (const phone of Object.values(phones)) await expect(phone.getByRole("heading", { name: "Ya vienen los resultados" })).toBeVisible();
  return { ...cata, h, phones };
}

const strips = (scope) => scope.getByRole("list", { name: "Momentos" }).getByRole("img");
const ownCups = (scope) => scope.getByRole("region", { name: "Lo que encontraste tú" }).getByRole("img", { name: /^Tu taza/ });

test("the recount on the phone shows the four moments and my four cups", async ({ page, browser }) => {
  const { h, phones } = await throughTheNight(page, browser, "Cata del recuento");
  const { Ana, Beto } = phones;
  await h.recuento(1);

  await expect(Ana.getByRole("heading", { name: "Esto encontró la sala", level: 1 })).toBeVisible();
  await expect(strips(Ana)).toHaveCount(4);
  for (const [i, moment] of MOMENT_NAMES.entries()) await expect(strips(Ana).nth(i)).toHaveAttribute("aria-label", new RegExp(`^${moment}: `));
  await expect(strips(Ana).nth(2)).toHaveAttribute("aria-label", "Caliente: afrutado 2, mora");
  // Zorrillo is the night's surprise: not a word on the frío strip, but in the surprises with its moment.
  await expect(strips(Ana).nth(3)).toHaveAttribute("aria-label", "Frío: otros 1");
  await expect(Ana.getByText("zorrillo, en frío", { exact: true })).toBeVisible();

  await expect(ownCups(Ana)).toHaveCount(4);
  await expect(ownCups(Ana).nth(2)).toHaveAttribute("aria-label", "Tu taza: mora");
  await expect(ownCups(Ana).nth(1)).toHaveAttribute("aria-label", "Tu taza, vacía");
  await expect(ownCups(Ana).nth(3)).toHaveAttribute("aria-label", "Tu taza: zorrillo");
  await expect(Ana.getByText("Solo tú encontraste zorrillo.", { exact: true })).toBeVisible();
  // Beto found mora too, so Ana's mora is marked as shared; nobody else found zorrillo.
  const ownPills = Ana.getByRole("region", { name: "Lo que encontraste tú" }).getByRole("listitem");
  await expect(ownPills.filter({ hasText: /^mora/ })).toHaveText("mora (también lo encontró el grupo)");
  await expect(ownPills.filter({ hasText: /^mora/ })).toHaveClass(/is-shared/);
  await expect(ownPills.filter({ hasText: /^zorrillo/ })).toHaveText("zorrillo");
  await expect(ownPills.filter({ hasText: /^zorrillo/ })).not.toHaveClass(/is-shared/);
  await expect(Beto.getByRole("heading", { name: "Esto encontró la sala", level: 1 })).toBeVisible();
  await expect(Beto.getByText(/^Solo tú encontraste/)).toHaveCount(0);
  await expect(Ana.locator("body")).not.toContainText("Lote 1");
  for (const phone of Object.values(phones)) await phone.context().close();
});

test("four own cups fit a 320 px phone", async ({ page, browser }) => {
  const { h, phones } = await throughTheNight(page, browser, "Cata en un teléfono pequeño");
  const { Ana } = phones;
  await Ana.setViewportSize({ width: 320, height: 568 });
  await h.recuento(1);
  await expect(Ana.getByRole("heading", { name: "Esto encontró la sala", level: 1 })).toBeVisible();
  await expect(ownCups(Ana)).toHaveCount(4);
  expect(await Ana.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (let i = 0; i < 4; i++) {
    const box = await ownCups(Ana).nth(i).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
  for (const phone of Object.values(phones)) await phone.context().close();
});

test("the reveal and the summary keep the moments", async ({ page, browser }) => {
  const { h, phones } = await throughTheNight(page, browser, "Cata que revela");
  const { Ana } = phones;
  await h.recuento(1);
  await h.revelar(1);

  const card = Ana.getByRole("article", { name: "Café 1 era…" });
  await expect(card).toContainText("Lote 1");
  await expect(strips(card)).toHaveCount(4);
  await expect(strips(card).nth(2)).toHaveAttribute("aria-label", "Caliente: afrutado 2, mora");
  await expect(ownCups(card)).toHaveCount(4);

  await h.recuento(2);
  await h.revelar(2);
  await h.terminar();
  await expect(Ana.getByRole("heading", { name: "Tu cata", level: 1 })).toBeVisible();
  for (const n of [1, 2]) {
    const summary = Ana.getByRole("article", { name: `Café ${n} era…` });
    await expect(summary).toContainText(`Lote ${n}`);
    await expect(ownCups(summary)).toHaveCount(4);
  }
  await expect(strips(Ana.getByRole("article", { name: "Café 1 era…" }))).toHaveCount(4);
  // Nobody noted café 2: one sentence instead of the strips, and the guest's four cups stay, empty.
  const unanswered = Ana.getByRole("article", { name: "Café 2 era…" });
  await expect(unanswered.getByText("Nadie alcanzó a anotar este café.", { exact: true })).toBeVisible();
  await expect(strips(unanswered)).toHaveCount(0);
  for (let i = 0; i < 4; i++) await expect(ownCups(unanswered).nth(i)).toHaveAttribute("aria-label", "Tu taza, vacía");
  await expect(ownCups(Ana.getByRole("article", { name: "Café 1 era…" })).first()).toHaveAttribute("aria-label", "Tu taza: miel");
  for (const phone of Object.values(phones)) await phone.context().close();
});

test("a guest who arrived for the results sees them with empty cups", async ({ page, browser }) => {
  const { h, code, phones } = await throughTheNight(page, browser, "Cata con visita tardía");
  const dora = await newPhone(browser);
  await dora.goto(`/cata/${code}`);
  await dora.getByLabel("Tu nombre", { exact: true }).fill("Dora");
  await dora.getByRole("button", { name: "Entrar" }).click();
  await expect(dora.getByRole("heading", { name: "Ya vienen los resultados" })).toBeVisible();
  await h.recuento(1);

  await expect(dora.getByRole("heading", { name: "Esto encontró la sala", level: 1 })).toBeVisible();
  await expect(strips(dora)).toHaveCount(4);
  await expect(ownCups(dora)).toHaveCount(4);
  for (let i = 0; i < 4; i++) await expect(ownCups(dora).nth(i)).toHaveAttribute("aria-label", "Tu taza, vacía");
  await expect(dora.getByText("No encontramos esta cata.")).toHaveCount(0);
  for (const phone of [...Object.values(phones), dora]) await phone.context().close();
});

async function newScreen(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, baseURL: test.info().project.use.baseURL, reducedMotion: "reduce" });
  return context.newPage();
}
const openScreen = async (room, { code, roomKey }) => room.goto(`/cata/${code}/pantalla#k=${encodeURIComponent(roomKey)}`);
const roomTitle = (room) => room.getByRole("heading", { level: 1 });
const SETTLED = (el) => {
  for (let n = el; n; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.opacity !== "1" || s.clipPath !== "none") return false;
  }
  return true;
};
const settled = (locator) => locator.evaluate(SETTLED);
const longAnimations = (page) =>
  page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect.getComputedTiming().endTime > 1).length);

// Ana rates café 1 at the cierre, so its recount has a feel block.
async function anaRatesCafe1({ Ana }) {
  await expect(question(Ana, "¿Cómo lo sientes?")).toBeVisible();
  await bean(Ana, "Dulzor", "4").click();
  await Ana.getByRole("button", { name: "Seguir", exact: true }).click();
  await bean(Ana, "¿Qué tanto te gustó?", "5, mucho").click();
  await expect(Ana.getByText("Guardado")).toBeVisible();
}

test("the room screen follows the stages and never shows what anyone found", async ({ page, browser }) => {
  await login(page);
  const cata = await createCata(page, { name: "Cata en pantalla", coffees: LOTES(2), vocabulary: "rueda", format: "momentos" });
  const h = host(page, cata.id);
  await h.abrir();
  const room = await newScreen(browser);
  await openScreen(room, cata);
  await expect(roomTitle(room)).toHaveText("Cata en pantalla");
  const ana = await joinAs(browser, cata.code, "Ana");
  const beto = await joinAs(browser, cata.code, "Beto");
  await expect(room.getByText("2 personas dentro")).toBeVisible();

  await h.etapa("fragancia");
  await expect(roomTitle(room)).toContainText("Fragancia");
  await expect(roomTitle(room)).toHaveCSS("font-family", /Roboto Slab/);
  await expect(room.getByText("en seco", { exact: true })).toBeVisible();
  await expect(room.getByText("Café 1 a 2", { exact: true })).toBeVisible();
  await expect(room.getByText("Cata en pantalla", { exact: true })).toBeVisible();
  await expect(room.getByText("0 de 2 listos")).toBeVisible();
  await expect(room.getByRole("img", { name: "Código QR para entrar a la cata" })).toBeVisible();
  await pick(ana, "Afrutado", "Mora");
  await pick(beto, "Dulce", "Miel");
  await tab(ana, 2).click();
  await ana.getByRole("button", { name: "Listo con la fragancia", exact: true }).click();
  await expect(room.getByText("1 de 2 listos")).toBeVisible();
  for (const word of ["Afrutado", "Mora", "Dulce", "Miel", "Lote"]) await expect(room.locator("body")).not.toContainText(word, { ignoreCase: true });

  await h.etapa("aroma");
  await expect(roomTitle(room)).toContainText("Aroma");
  await expect(room.getByText("con el agua", { exact: true })).toBeVisible();
  await expect(room.getByText("0 de 2 listos")).toBeVisible();
  for (const stage of ["caliente", "frio", "cierre"]) await h.etapa(stage);
  await expect(roomTitle(room)).toContainText("Cierre");
  await h.etapa("resultados");
  await expect(roomTitle(room)).toHaveText("Ya vienen los resultados");
  for (const word of ["Mora", "Miel", "Lote"]) await expect(room.locator("body")).not.toContainText(word, { ignoreCase: true });
  for (const p of [ana, beto, room]) await p.context().close();
});

test("one coffee on the room screen says Café 1, not a range", async ({ page, browser }) => {
  await login(page);
  const cata = await createCata(page, { name: "Cata de uno", coffees: LOTES(1), vocabulary: "rueda", format: "momentos" });
  const h = host(page, cata.id);
  await h.abrir();
  const room = await newScreen(browser);
  await openScreen(room, cata);
  await h.etapa("fragancia");
  await expect(room.getByText("Café 1", { exact: true })).toBeVisible();
  await expect(room.getByText(/Café 1 a/)).toHaveCount(0);
  await room.context().close();
});

test("the room's recount plays the four moments, then the surprise, then the feel", async ({ page, browser }) => {
  const cata = await throughTheNight(page, browser, "Cata en la sala", { atCierre: anaRatesCafe1 });
  const room = await newScreen(browser);
  await room.emulateMedia({ reducedMotion: "no-preference" });
  await openScreen(room, cata);
  await expect(roomTitle(room)).toHaveText("Ya vienen los resultados");

  // Every change of the beats is written down, as a string of 1 (in) and 0 (waiting): the four rows, the surprise, the feel.
  await room.evaluate(() => {
    const seen = (window.__rows = []);
    const read = () => {
      const rows = [...document.querySelectorAll(".cata-strip-row")];
      if (rows.length === 0) return;
      const beats = [...rows, document.querySelector(".cata-room-surprise"), document.querySelector(".cata-room-feel")];
      const now = beats.map((r) => (r?.classList.contains("is-in") ? "1" : "0")).join("");
      if (seen.at(-1) !== now) seen.push(now);
    };
    new MutationObserver(read).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  });
  await cata.h.recuento(1);
  await expect(roomTitle(room)).toHaveText("Lo que encontró la sala");
  expect(await settled(room.getByRole("term").filter({ hasText: "Gustó" })), "seen live, the feel is still to come").toBe(false);
  const feel = room.getByRole("term").filter({ hasText: "Gustó" });
  await expect.poll(() => settled(feel), { timeout: 15000 }).toBe(true);
  const rows = await room.evaluate(() => window.__rows);
  expect(rows.at(-1)).toBe("1".repeat(MOMENT_NAMES.length + 2));
  // In order: no beat is in while one before it waits, so the surprise and the feel come after all four rows.
  for (const frame of rows) expect(frame, rows.join(" → ")).toMatch(/^1*0*$/);
  // Each of the six beats arrives on its own frame.
  const beats = MOMENT_NAMES.length + 2;
  const reached = new Set(rows.map((frame) => frame.indexOf("0") === -1 ? beats : frame.indexOf("0")));
  for (let n = 1; n <= beats; n++) expect(reached.has(n), `beat ${n}: ${rows.join(" → ")}`).toBe(true);

  await expect(strips(room)).toHaveCount(4);
  for (const [i, moment] of MOMENT_NAMES.entries()) await expect(strips(room).nth(i)).toHaveAttribute("aria-label", new RegExp(`^${moment}: `));
  await expect(strips(room).nth(2)).toHaveAttribute("aria-label", "Caliente: afrutado 2, mora");
  await expect(strips(room).nth(3)).toHaveAttribute("aria-label", "Frío: otros 1");
  await expect(room.locator(".cata-strip-word")).not.toContainText(["zorrillo"]);
  const surprise = room.locator(".cata-room-surprise");
  await expect(surprise.getByText("Solo una persona encontró…")).toBeVisible();
  await expect(surprise).toContainText("zorrillo");
  await expect(surprise).toContainText("en frío");
  await expect(room.getByRole("term").filter({ hasText: "Dulzor" })).toBeVisible();
  await expect(room.getByText("3 personas", { exact: true })).toBeVisible();
  await expect(room.locator("body")).not.toContainText("Lote 1");
  const fit = await room.evaluate(() => ({
    height: document.documentElement.scrollHeight,
    width: document.documentElement.scrollWidth,
    viewport: [window.innerWidth, window.innerHeight],
  }));
  expect(fit.height).toBeLessThanOrEqual(fit.viewport[1]);
  expect(fit.width).toBeLessThanOrEqual(fit.viewport[0]);
  for (const p of [...Object.values(cata.phones), room]) await p.context().close();
});

test("four strips fill the room screen without scroll", async ({ page, browser }) => {
  const cata = await throughTheNight(page, browser, "Cata en la pantalla grande", { atCierre: anaRatesCafe1 });
  const room = await newScreen(browser);
  await openScreen(room, cata);
  await cata.h.recuento(1);
  await expect(roomTitle(room)).toHaveText("Lo que encontró la sala");
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
    await room.setViewportSize(viewport);
    // Chromium applies the new vh and vw to the layout on the next frames, not at once.
    await room.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect(strips(room)).toHaveCount(4);
    expect(await room.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth), `${viewport.width}×${viewport.height}`).toBe(true);
    for (let i = 0; i < 4; i++) {
      const box = await strips(room).nth(i).boundingBox();
      const where = `strip ${i + 1} at ${viewport.width}×${viewport.height}`;
      expect(box.x, where).toBeGreaterThanOrEqual(0);
      expect(box.y, where).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, where).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height, where).toBeLessThanOrEqual(viewport.height);
    }
  }
  for (const p of [...Object.values(cata.phones), room]) await p.context().close();
});

test("a coffee nobody noted says so on the room screen", async ({ page, browser }) => {
  const cata = await throughTheNight(page, browser, "Cata con un café sin notas");
  const room = await newScreen(browser);
  await openScreen(room, cata);
  await cata.h.recuento(1);
  await cata.h.revelar(1);
  await cata.h.recuento(2);
  await expect(room.getByText("Café 2", { exact: true })).toBeVisible();
  await expect(room.getByText("Nadie alcanzó a anotar este café.", { exact: true })).toBeVisible();
  await expect(room.getByRole("list", { name: "Momentos" })).toHaveCount(0);
  await expect(room.getByText("Solo una persona encontró…")).toHaveCount(0);
  for (const p of [...Object.values(cata.phones), room]) await p.context().close();
});

test("a reloaded room screen shows the finished recount at once", async ({ page, browser }) => {
  const cata = await throughTheNight(page, browser, "Cata que recarga", { atCierre: anaRatesCafe1 });
  const room = await newScreen(browser);
  await room.emulateMedia({ reducedMotion: "no-preference" });
  await openScreen(room, cata);
  await expect(roomTitle(room)).toHaveText("Ya vienen los resultados");
  await cata.h.recuento(1);
  await expect(roomTitle(room)).toHaveText("Lo que encontró la sala");
  const feel = room.getByRole("term").filter({ hasText: "Gustó" });
  expect(await settled(feel), "seen live, the recount plays").toBe(false);

  await room.reload();
  await expect(roomTitle(room)).toHaveText("Lo que encontró la sala");
  await room.waitForTimeout(500);
  const parts = [...MOMENT_NAMES.map((_, i) => strips(room).nth(i)), room.getByText("Solo una persona encontró…"), feel];
  for (const part of parts) expect(await settled(part)).toBe(true);
  expect(await longAnimations(room)).toBe(0);
  for (const p of [...Object.values(cata.phones), room]) await p.context().close();
});

// Four families with long names and words, drawn in strips of growing width at both sizes.
const LONG = [
  { id: "acido-y-fermentado", count: 4, words: [{ id: "acido-y-fermentado/acido/aromaticos-acidos", count: 4 }] },
  { id: "nueces-y-cacao", count: 3, words: [{ id: "nueces-y-cacao/cacao/chocolate-amargo", count: 3 }] },
  { id: "verde-y-vegetal", count: 2, words: [{ id: "verde-y-vegetal/verde/verde-oscuro", count: 2 }] },
  { id: "afrutado", count: 1, words: [{ id: "afrutado/bayas/mora", count: 1 }] },
];

test("a narrow segment drops its word, then its family, and never its count", async ({ page }) => {
  await page.goto("/cata/NOEXISTE");
  await expect(page.getByRole("heading", { name: "No encontramos esta cata." })).toBeVisible();
  const segments = await page.evaluate(async (families) => {
    const { mountStrips } = await import("/tests/fixtures/mount-strips.jsx");
    const widths = [];
    for (let w = 150; w <= 1000; w += 10) widths.push(w);
    return mountStrips({ families, widths });
  }, LONG);
  expect(segments.length).toBeGreaterThan(100);
  const seen = { word: false, family: false, both: false };
  for (const s of segments) {
    const where = `${s.size} segment of ${s.width}px, ${s.inner}px inside (${s.family})`;
    expect(s.count.width, where).toBeGreaterThan(0);
    expect(s.count.left, where).toBeGreaterThanOrEqual(s.left - 0.5);
    expect(s.count.right, where).toBeLessThanOrEqual(s.right + 0.5);
    expect(s.countText, where).toMatch(/^\d+$/);
    if (s.inner <= s.wordLimit - 1) expect(s.wordShown, where).toBe(false);
    if (s.inner <= s.familyLimit - 1) expect(s.familyShown, where).toBe(false);
    if (s.inner > s.familyLimit + 1) expect(s.familyShown, where).toBe(true);
    if (s.inner > s.wordLimit + 1) expect(s.wordShown, where).toBe(true);
    if (!s.wordShown && s.familyShown) seen.word = true;
    if (!s.familyShown) seen.family = true;
    if (s.wordShown) seen.both = true;
  }
  expect(seen).toEqual({ word: true, family: true, both: true });
  // Slab for the family's name, Roboto for the count and the word, the word a size smaller.
  for (const size of ["phone", "room"]) {
    const { fonts } = segments.find((s) => s.size === size);
    expect(fonts.family.fontFamily, size).toMatch(/^"?Roboto Slab"?/);
    expect(Number(fonts.family.fontWeight), size).toBeGreaterThanOrEqual(700);
    expect(fonts.count.fontFamily, size).toMatch(/^"?Roboto"?,/);
    expect(fonts.word.fontFamily, size).toMatch(/^"?Roboto"?,/);
    expect(fonts.word.fontSize, size).toBeLessThan(fonts.family.fontSize);
  }
});

const finishText = (page) => page.getByText(/^¿Terminar la cata\?/);

test("the host runs a whole night by moments from the dashboard", async ({ page, browser }) => {
  await login(page);
  const { id, code } = await createCata(page, { name: "Cata del anfitrión", coffees: LOTES(2), vocabulary: "rueda", format: "momentos" });
  await page.goto(`/equipo/catas/${id}`);
  await page.getByRole("button", { name: "Abrir la cata" }).click();
  await page.getByRole("button", { name: "Sí, abrirla" }).click();
  await expect(page.getByText("Abierta", { exact: true })).toBeVisible();
  const ana = await joinAs(browser, code, "Ana");
  const guests = page.getByRole("list", { name: "Invitados" });
  await expect(guests).toContainText("Ana");
  await expect(page.getByText("Todavía no empieza la fragancia.", { exact: true })).toBeVisible();
  await expect(page.getByText(/listos$/)).toHaveCount(0);

  // The first moment starts without asking anything: nobody could have been ready yet.
  await page.getByRole("button", { name: "Empezar fragancia", exact: true }).click();
  await expect(page.getByText("Fragancia · en seco", { exact: true })).toBeVisible();
  await expect(page.getByText("0 de 1 listos", { exact: true })).toBeVisible();
  await expect(guests).not.toContainText("listo");
  await pick(ana, "Afrutado", "Mora");
  await tab(ana, 2).click();
  await ana.getByRole("button", { name: "Listo con la fragancia", exact: true }).click();
  await expect(page.getByText("1 de 1 listos", { exact: true })).toBeVisible();
  await expect(guests).toContainText("Ana · listo");

  await page.getByRole("button", { name: "Empezar aroma", exact: true }).click();
  await expect(page.getByText("Aroma · con el agua", { exact: true })).toBeVisible();
  await expect(page.getByText("0 de 1 listos", { exact: true })).toBeVisible();
  await expect(guests).not.toContainText("listo");

  // An empty moment asks before moving on; cancelling keeps the room where it is.
  const caliente = page.getByRole("button", { name: "Empezar caliente", exact: true });
  await caliente.click();
  await expect(page.getByText("Nadie ha marcado listo todavía. ¿Seguir de todos modos?", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(caliente).toBeFocused();
  await expect(page.getByText("Aroma · con el agua", { exact: true })).toBeVisible();
  for (const [label, line] of [
    ["Empezar caliente", "Caliente · primer sorbo"],
    ["Empezar frío", "Frío"],
    ["Empezar el cierre", "Cierre"],
  ]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await page.getByRole("button", { name: "Sí, seguir", exact: true }).click();
    await expect(page.getByText(line, { exact: true })).toBeVisible();
    await expect(page.getByText("0 de 1 listos", { exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: "Mostrar resultados", exact: true }).click();
  await page.getByRole("button", { name: "Sí, seguir", exact: true }).click();
  await expect(page.getByText("Listos para mostrar los resultados.", { exact: true })).toBeVisible();
  await expect(page.getByText(/listos$/)).toHaveCount(0);

  // At the results each coffee takes today's two taps, and the count asks nothing.
  await page.getByRole("button", { name: "Mostrar lo que encontró la sala" }).click();
  await expect(page.getByText("Café 1: la sala está viendo el resultado")).toBeVisible();
  await expect(page.getByText(/Nadie ha marcado listo/)).toHaveCount(0);
  await page.getByRole("button", { name: "Revelar quién era" }).click();
  await expect(page.getByRole("article", { name: "Café 1 era…" })).toBeVisible();
  await page.getByRole("button", { name: "Mostrar lo que encontró la sala" }).click();
  await expect(page.getByText("Café 2: la sala está viendo el resultado")).toBeVisible();

  await page.getByRole("button", { name: "Terminar la cata" }).click();
  // Café 2 is in recuento: finishing reveals it with its group result, so nothing is left without one.
  await expect(finishText(page)).toHaveText("¿Terminar la cata?");
  await page.getByRole("button", { name: "Sí, terminarla" }).click();
  await expect(page.getByText("Terminada", { exact: true })).toBeVisible();
  await ana.context().close();
});

test("the finish confirmation counts the coffees left, or none", async ({ page }) => {
  await login(page);
  const cata = await createCata(page, { name: "Cata que termina temprano", coffees: LOTES(2), vocabulary: "rueda", format: "momentos" });
  const h = host(page, cata.id);
  await h.abrir();
  await h.etapa("fragancia");
  await page.goto(`/equipo/catas/${cata.id}`);
  await page.getByRole("button", { name: "Terminar la cata" }).click();
  await expect(finishText(page)).toHaveText("¿Terminar la cata? 2 cafés se quedan sin resultado del grupo.");
  await page.getByRole("button", { name: "Cancelar" }).click();

  for (const stage of ["aroma", "caliente", "frio", "cierre", "resultados"]) await h.etapa(stage);
  // Café 1 in recuento keeps its result when the cata ends; only café 2 would go without one.
  await h.recuento(1);
  await page.reload();
  await page.getByRole("button", { name: "Terminar la cata" }).click();
  await expect(finishText(page)).toHaveText("¿Terminar la cata? 1 café se queda sin resultado del grupo.");
  await page.getByRole("button", { name: "Cancelar" }).click();
  await h.revelar(1);
  for (const n of [2]) {
    await h.recuento(n);
    await h.revelar(n);
  }
  await page.reload();
  await page.getByRole("button", { name: "Terminar la cata" }).click();
  await expect(finishText(page)).toHaveText("¿Terminar la cata?");
  await page.getByRole("button", { name: "Sí, terminarla" }).click();
  await expect(page.getByText("Terminada", { exact: true })).toBeVisible();
});

const saveErrors = /No pudimos guardar|Sin conexión/;
const ownIn = (phone, n) => phone.getByRole("article", { name: `Café ${n} era…` }).getByRole("region", { name: "Lo que encontraste tú" });

test("a phone that slept from fragancia to caliente wakes on caliente and keeps its notes", async ({ page, browser }) => {
  const { code, h, guest } = await openMoment(page, browser, { name: "Cata con teléfono dormido" });
  await guest.context().setOffline(true);
  await pick(guest, "Afrutado", "Mora");
  await h.etapa("aroma");
  await h.etapa("caliente");
  await guest.context().setOffline(false);

  await expect(guest.getByRole("heading", { level: 1 })).toContainText("Caliente");
  await expect(guest.getByRole("heading", { name: "¿A qué sabe el café 1?", exact: true })).toBeVisible();
  await expect(guest.getByText(saveErrors)).toHaveCount(0);
  expect((await guestState(guest, code)).coffees[0].moments).toEqual({});

  await h.terminar();
  const own = ownIn(guest, 1);
  const fragancia = own.getByRole("listitem").filter({ hasText: /^Fragancia/ });
  await expect(fragancia.getByRole("img", { name: "Tu taza: mora" })).toBeVisible();
  await expect(fragancia).toContainText("No alcanzó a entrar en el resultado del grupo.");
  await expect(own.getByText("No alcanzó a entrar en el resultado del grupo.")).toHaveCount(1);
  await guest.context().close();
});

test("a pick saved as the host moves on is settled, not retried forever", async ({ page, browser }) => {
  const { h, guest } = await openMoment(page, browser, { name: "Cata que cierra a tiempo" });
  const puts = [];
  guest.on("request", (req) => {
    if (req.method() === "PUT" && req.url().includes("/momentos/fragancia/")) puts.push(Date.now());
  });
  let release;
  const held = new Promise((r) => (release = r));
  let arrived;
  const reached = new Promise((r) => (arrived = r));
  await guest.route("**/momentos/fragancia/1", async (route) => {
    arrived();
    await held;
    await route.continue();
  });

  await pick(guest, "Afrutado", "Mora");
  await reached;
  await h.etapa("aroma");
  await expect(guest.getByRole("heading", { level: 1 })).toContainText("Aroma");
  const answered = guest.waitForResponse((res) => res.url().includes("/momentos/fragancia/1"));
  release();
  const res = await answered;
  expect(res.status()).toBe(409);
  expect((await res.json()).code).toBe("locked");

  const before = puts.length;
  await guest.waitForTimeout(5000);
  expect(puts.length).toBe(before);
  await expect(guest.getByText(saveErrors)).toHaveCount(0);
  await expect(guest.getByRole("heading", { level: 1 })).toContainText("Aroma");
  await guest.context().close();
});

test("the same guest on a second phone picks up the current moment", async ({ page, browser }) => {
  const { code, h, guest } = await openMoment(page, browser, { name: "Cata en dos teléfonos" });
  await pick(guest, "Dulce", "Miel");
  await expect(guest.getByText("Guardado")).toBeVisible();
  await h.etapa("aroma");
  await expect(guest.getByRole("heading", { level: 1 })).toContainText("Aroma");
  await pick(guest, "Afrutado", "Mora");
  await expect(guest.getByText("Guardado")).toBeVisible();
  const key = `guates.cata.${code}`;
  const { token } = await guest.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  await guest.context().close();

  // Same guest, no local draft: only the server knows the picks.
  const second = await newPhone(browser);
  await second.addInitScript(([k, t]) => {
    if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ token: t, drafts: {} }));
  }, [key, token]);
  await second.goto(`/cata/${code}`);
  await expect(second.getByRole("heading", { level: 1 })).toContainText("Aroma");
  await expect(tab(second, 1)).toHaveAttribute("aria-selected", "true");
  await expect(tray(second, "Tu taza: mora")).toBeAttached();
  await expect(tile(second, "Afrutado")).toHaveAccessibleName("Afrutado, 1 elegida");

  // Adding to what it picked up keeps the first phone's pick.
  await pick(second, "Floral", "Jazmín");
  await expect(second.getByText("Guardado")).toBeVisible();
  const moments = (await guestState(second, code)).coffees[0].moments;
  expect(moments.fragancia).toEqual(["dulce/azucar-morena/miel"]);
  expect([...moments.aroma].sort()).toEqual(["afrutado/bayas/mora", "floral/flores/jazmin"].sort());

  // On to the cierre: café 1's cup holds fragancia's miel, known only to the server, beside aroma's mora and jazmín.
  for (const stage of ["caliente", "frio", "cierre"]) await h.etapa(stage);
  await expect(question(second, "¿Cómo lo sientes?")).toBeVisible();
  await expect(tab(second, 1).locator("path")).toHaveCount(3);
  await second.context().close();
});

test("a second phone opened at the cierre shows the cups of every moment", async ({ page, browser }) => {
  const { code, h, guest } = await openMoment(page, browser, { name: "Cata que se retoma al cierre" });
  await pick(guest, "Afrutado", "Mora");
  await expect(guest.getByText("Guardado")).toBeVisible();
  await toCierre(h, guest, { picks: { aroma: ["Dulce", "Miel"] } });
  await expect(question(guest, "¿Cómo lo sientes?")).toBeVisible();
  const key = `guates.cata.${code}`;
  const { token } = await guest.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  await guest.context().close();

  const second = await newPhone(browser);
  await second.addInitScript(([k, t]) => {
    if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ token: t, drafts: {} }));
  }, [key, token]);
  await second.goto(`/cata/${code}`);
  await expect(question(second, "¿Cómo lo sientes?")).toBeVisible();
  await expect(tab(second, 1).locator("path")).toHaveCount(2);
  await expect(tab(second, 2).locator("path")).toHaveCount(0);
  await second.context().close();
});

// Every element on the page that is drawn but fully transparent, or still clipped, right now.
const hiddenNow = (p) =>
  p.evaluate(() =>
    [...document.body.querySelectorAll("*")]
      .filter((el) => {
        const s = getComputedStyle(el);
        if (s.display === "none" || s.visibility === "hidden") return false;
        return s.opacity === "0" || (s.clipPath !== "none" && s.clipPath !== "");
      })
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`),
  );

test("with reduced motion every new screen is complete at once", async ({ page, browser }) => {
  const cata = await throughTheNight(page, browser, "Cata sin movimiento", {
    atCierre: async (phones) => {
      await expect(question(phones.Ana, "¿Cómo lo sientes?")).toBeVisible();
      expect(await hiddenNow(phones.Ana), "cierre").toEqual([]);
      await anaRatesCafe1(phones);
    },
  });
  const { Ana } = cata.phones;
  const room = await newScreen(browser);
  await openScreen(room, cata);
  await expect(roomTitle(room)).toHaveText("Ya vienen los resultados");

  await cata.h.recuento(1);
  await expect(Ana.getByRole("heading", { name: "Esto encontró la sala", level: 1 })).toBeVisible();
  expect(await hiddenNow(Ana), "recount on the phone").toEqual([]);
  await expect(roomTitle(room)).toHaveText("Lo que encontró la sala");
  expect(await hiddenNow(room), "recount on the room").toEqual([]);
  expect(await longAnimations(room)).toBe(0);
  for (const p of [...Object.values(cata.phones), room]) await p.context().close();
});

test("with reduced motion the moment sheet is complete at once", async ({ page, browser }) => {
  const { h, guest } = await openMoment(page, browser, { name: "Cata quieta" });
  expect(await hiddenNow(guest), "fragancia").toEqual([]);
  await h.etapa("aroma");
  await expect(guest.getByRole("heading", { name: "¿A qué huele ahora el café 1?", exact: true })).toBeVisible();
  expect(await hiddenNow(guest), "aroma").toEqual([]);
  await tile(guest, "Afrutado").click();
  await expect(guest.getByRole("dialog", { name: "Afrutado" })).toBeVisible();
  expect(await hiddenNow(guest), "family sheet").toEqual([]);
  await guest.context().close();
});

import { test, expect } from "@playwright/test";
import { FERIA_ID } from "./helpers.js";
import { WHEEL, MAX_PICKS } from "../generated/cata-wheel.js";
import { OWNER, login, createCata, host, join, joinAs, newPhone, recordCata, blindViolations, coffeeStates, fillSheet } from "./cata-helpers.js";

const ELEGANTE = { source: "catalogo", variantId: FERIA_ID, name: "Geisha Feria", guatesNotes: "Jazmín y miel" };
const SORPRESA = { source: "otro", name: "Lote sorpresa" };

test.beforeAll(async ({ request }) => {
  const res = await request.post("/api/test/owner", { data: OWNER });
  expect(res.status()).toBe(204);
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

async function openCata(page, name = "Cata de prueba") {
  await login(page);
  const cata = await createCata(page, { name, coffees: [ELEGANTE, SORPRESA] });
  const h = host(page, cata.id);
  await h.abrir();
  return { ...cata, h };
}

const heading = (page) => page.getByRole("heading", { level: 1 });
const next = (page, name) => page.getByRole("button", { name, exact: true }).click();

test("a guest joins, tastes blind and sees the reveal", async ({ page, browser }) => {
  const { code, h } = await openCata(page);
  const guest = await newPhone(browser);

  await guest.goto(`/cata/${code}`);
  await expect(heading(guest)).toHaveText("Cata de prueba");
  await expect(guest.getByText("Solo usamos tu nombre para esta cata.")).toBeVisible();
  await guest.getByLabel("Tu nombre", { exact: true }).fill("Ana");
  await guest.getByRole("button", { name: "Entrar" }).click();
  await expect(guest.getByText("Ya estás dentro, Ana.")).toBeVisible();
  await expect(guest.getByText("En un momento abrimos el primer café.")).toBeVisible();

  await h.abrirCafe(1);
  await expect(heading(guest)).toHaveText("Café 1 de 2");
  await expect(guest.locator("body")).not.toContainText("Geisha");
  await expect(guest.locator("body")).not.toContainText("El Elegante");

  const listo = guest.getByRole("button", { name: "Listo" });
  const chocolate = guest.getByRole("button", { name: "chocolate" });
  const dulzor = guest.getByRole("radiogroup", { name: "Dulzor" }).getByRole("radio", { name: "4", exact: true });
  const gusto = guest.getByRole("radiogroup", { name: "¿Qué tanto te gustó?" }).getByRole("radio", { name: "5, mucho", exact: true });
  await next(guest, "Ahora, un sorbo");
  await next(guest, "Seguir");
  await expect(listo).toBeDisabled();
  await next(guest, "Atrás");
  await next(guest, "Atrás");
  await chocolate.click();
  await expect(chocolate).toHaveAttribute("aria-pressed", "true");
  await next(guest, "Ahora, un sorbo");
  for (const line of [
    "Qué tan dulce se siente, sin azúcar.",
    "Ese brillo fresco, como el de una fruta.",
    "Qué tan pesado se siente en la boca: como agua o como leche.",
  ]) {
    await expect(guest.getByText(line)).toBeVisible();
  }
  await dulzor.click();

  // The ends of each scale say what they mean to a screen reader, and the keyboard alone can choose and clear.
  const ends = async (scale, low, high) => {
    const radios = guest.getByRole("radiogroup", { name: scale }).getByRole("radio");
    await expect(radios).toHaveCount(5);
    await expect(radios.first()).toHaveAccessibleName(low);
    await expect(radios.nth(2)).toHaveAccessibleName("3");
    await expect(radios.last()).toHaveAccessibleName(high);
  };
  await ends("Dulzor", "1, suave", "5, intenso");
  await ends("Acidez", "1, suave", "5, intensa");
  await ends("Cuerpo", "1, ligero", "5, denso");
  const acidez = guest.getByRole("radiogroup", { name: "Acidez" });
  await acidez.getByRole("radio", { name: "1, suave", exact: true }).focus();
  await guest.keyboard.press("ArrowRight");
  await expect(acidez.getByRole("radio", { name: "2", exact: true })).toBeFocused();
  await expect(acidez.getByRole("radio", { name: "2", exact: true })).toHaveAttribute("aria-checked", "true");
  await guest.keyboard.press("ArrowLeft");
  await guest.keyboard.press("ArrowLeft");
  await expect(acidez.getByRole("radio", { name: "5, intensa", exact: true })).toBeFocused();
  await expect(acidez.getByRole("radio", { name: "5, intensa", exact: true })).toHaveAttribute("aria-checked", "true");
  await guest.keyboard.press("Space");
  await expect(acidez.locator('[aria-checked="true"]')).toHaveCount(0);
  await next(guest, "Seguir");
  await gusto.click();
  await ends("¿Qué tanto te gustó?", "1, poco", "5, mucho");
  await guest.getByLabel("Tus palabras (opcional)").fill("Me recordó a un postre");
  await expect(guest.getByText("Guardado")).toBeVisible();

  await guest.reload();
  await expect(heading(guest)).toHaveText("Café 1 de 2");
  await expect(chocolate).toHaveAttribute("aria-pressed", "true");
  await next(guest, "Ahora, un sorbo");
  await expect(dulzor).toHaveAttribute("aria-checked", "true");
  await next(guest, "Seguir");
  await expect(gusto).toHaveAttribute("aria-checked", "true");
  await expect(guest.getByLabel("Tus palabras (opcional)")).toHaveValue("Me recordó a un postre");

  await listo.click();
  await expect(guest.getByRole("heading", { name: "Listo.", exact: true })).toBeVisible();
  await expect(guest.getByText("Puedes cambiar tus respuestas hasta que mostremos el resultado.")).toBeVisible();

  await h.revelar(1);
  await expect(heading(guest)).toHaveText("Café 1 era…");
  const main = guest.locator("main");
  await expect(main).toContainText("El Elegante");
  await expect(main).toContainText("Geisha Feria");
  await expect(main).toContainText("proceso natural");
  await expect(guest.getByText("En el proceso natural el grano se seca dentro de la fruta entera; suele dar una taza más dulce y frutal.")).toBeVisible();
  const grupo = guest.getByRole("region", { name: "Lo que encontró el grupo (1 persona)" });
  await expect(grupo.getByRole("listitem").filter({ hasText: "chocolate" })).toContainText("1");
  await expect(guest.getByRole("region", { name: "Lo que encuentra Guates" })).toContainText("Jazmín y miel");
  await expect(guest.getByRole("region", { name: "Lo que encontraste tú" })).toContainText("Me recordó a un postre");

  await h.abrirCafe(2);
  await expect(heading(guest)).toHaveText("Café 2 de 2");
  await expect(guest.locator('[aria-pressed="true"]')).toHaveCount(0);
  await next(guest, "Ahora, un sorbo");
  await expect(guest.locator('[aria-checked="true"]')).toHaveCount(0);
  await next(guest, "Seguir");
  await expect(guest.locator('[aria-checked="true"]')).toHaveCount(0);

  await h.terminar();
  await expect(heading(guest)).toHaveText("Tu cata");
  await expect(main).toContainText("El Elegante");
  await expect(main).toContainText("Lote sorpresa");
  await expect(guest.getByRole("article", { name: "Café 2 era…" })).toContainText("No alcanzó a revelarse.");
  await expect(guest.getByRole("article", { name: "Café 2 era…" })).not.toContainText("Lo que encontró el grupo");
  await guest.context().close();
});

test("a guest walks the three steps and can change their answers", async ({ page, browser }) => {
  const { id, code, h } = await openCata(page, "Cata paso a paso");
  const guest = await joinAs(browser, code, "Ana");
  await h.abrirCafe(1);
  const question = (name) => guest.getByRole("heading", { name, exact: true });

  await expect(question("¿A qué te huele y a qué te sabe?")).toBeVisible();
  await expect(question("¿Cómo lo sientes?")).toHaveCount(0);
  await expect(guest.getByText("primero, la nariz")).toBeVisible();
  const miel = guest.getByRole("button", { name: "miel" });
  await miel.click();
  await next(guest, "Ahora, un sorbo");
  await expect(question("¿Cómo lo sientes?")).toBeFocused();
  await expect(question("¿A qué te huele y a qué te sabe?")).toHaveCount(0);
  await next(guest, "Atrás");
  await expect(question("¿A qué te huele y a qué te sabe?")).toBeFocused();
  await expect(miel).toHaveAttribute("aria-pressed", "true");

  await next(guest, "Ahora, un sorbo");
  const dulzor = guest.getByRole("radiogroup", { name: "Dulzor" });
  await dulzor.getByRole("radio", { name: "1, suave", exact: true }).focus();
  for (let i = 0; i < 3; i++) await guest.keyboard.press("ArrowRight");
  await expect(dulzor.getByRole("radio", { name: "4", exact: true })).toHaveAttribute("aria-checked", "true");
  await next(guest, "Seguir");
  await expect(question("¿Qué tanto te gustó?")).toBeFocused();
  await expect(guest.getByLabel("Tus palabras (opcional)")).toBeVisible();

  await next(guest, "Listo");
  await expect(question("Listo.")).toBeFocused();
  await expect(guest.getByText("suelta el teléfono y disfruta el café")).toBeVisible();
  await expect(guest.getByText("Puedes cambiar tus respuestas hasta que mostremos el resultado.")).toBeVisible();
  await expect
    .poll(async () => (await (await page.request.get(`/api/equipo/catas/${id}`)).json()).coffees.find((c) => c.position === 1).done)
    .toBe(1);

  await next(guest, "Cambiar mis respuestas");
  await expect(question("¿A qué te huele y a qué te sabe?")).toBeFocused();
  await expect(miel).toHaveAttribute("aria-pressed", "true");
  await guest.reload();
  await expect(question("Listo.")).toBeVisible();
  await guest.context().close();
});

test("a finished guest comes back to the done screen on another phone", async ({ page, browser }) => {
  const { code, h } = await openCata(page, "Cata en dos teléfonos");
  const first = await joinAs(browser, code, "Ana");
  await h.abrirCafe(1);
  await fillSheet(first, { words: ["miel"] });
  await expect(first.getByText("Guardado")).toBeVisible();
  const key = `guates.cata.${code}`;
  const { token } = await first.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  await first.context().close();

  // Same guest, no local draft: only the server knows the answers.
  const second = await newPhone(browser);
  await second.addInitScript(([k, t]) => {
    if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ token: t, drafts: {} }));
  }, [key, token]);
  await second.goto(`/cata/${code}`);
  const question = (name) => second.getByRole("heading", { name, exact: true });
  await expect(question("Listo.")).toBeVisible();

  await second.getByRole("button", { name: "Cambiar mis respuestas" }).click();
  await expect(question("¿A qué te huele y a qué te sabe?")).toBeVisible();
  await expect(second.getByRole("button", { name: "miel" })).toHaveAttribute("aria-pressed", "true");
  // Later polls keep the guest where they chose to be.
  await second.waitForTimeout(3000);
  await expect(question("¿A qué te huele y a qué te sabe?")).toBeVisible();
  await second.context().close();
});

test("twenty-four long words still leave the action reachable", async ({ page, browser }) => {
  await login(page);
  const words = Array.from({ length: 24 }, (_, i) => `fruta roja muy madura ${String(i + 1).padStart(2, "0")}`);
  for (const word of words) expect(word).toHaveLength(24);
  const created = await (await page.request.post("/api/equipo/catas", { data: { name: "Cata de palabras largas", vocabulary: "lista" } })).json();
  const saved = await page.request.put(`/api/equipo/catas/${created.id}`, {
    data: { name: "Cata de palabras largas", date: null, place: null, words, coffees: [ELEGANTE] },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  const h = host(page, created.id);
  await h.abrir();

  const guest = await newPhone(browser);
  await guest.setViewportSize({ width: 320, height: 568 });
  await join(guest, created.code, "Ana");
  await h.abrirCafe(1);
  await expect(guest.locator(".cata-chip")).toHaveCount(24);
  // The last chip scrolls out from under the sticky footer and takes a real tap (Playwright fails the click if anything covers it).
  const last = guest.getByRole("button", { name: words[23], exact: true });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 1 });
  await last.click();
  await expect(last).toHaveAttribute("aria-pressed", "true");
  const action = guest.getByRole("button", { name: "Ahora, un sorbo" });
  await action.scrollIntoViewIfNeeded();
  await expect(action).toBeInViewport();
  await action.click();
  await expect(guest.getByRole("heading", { name: "¿Cómo lo sientes?", exact: true })).toBeVisible();
  await guest.context().close();
});

test("finishing early reveals nothing, for the host and for the guest", async ({ page, browser }) => {
  const { id, code, h } = await openCata(page, "Cata que termina antes");
  const guest = await joinAs(browser, code, "Ana");
  await h.abrirCafe(1);
  await expect(heading(guest)).toHaveText("Café 1 de 2");
  await fillSheet(guest, { words: ["miel"], text: "Me quedé con ganas de más", done: false });
  await expect(guest.getByText("Guardado")).toBeVisible();

  await page.goto(`/equipo/catas/${id}`);
  await page.getByRole("button", { name: "Terminar la cata" }).click();
  await page.getByRole("button", { name: "Sí, terminarla" }).click();
  await expect(page.getByText("Terminada", { exact: true })).toBeVisible();
  await expect(page.getByText("La cata terminó.", { exact: true })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("listos");
  const cafes = page.getByRole("region", { name: "Cafés de la cata" });
  for (const [position, name] of [[1, "Geisha Feria"], [2, "Lote sorpresa"]]) {
    const card = cafes.getByRole("article", { name: `Café ${position} era…` });
    await expect(card).toContainText(name);
    await expect(card).toContainText("No alcanzó a revelarse, así que no tiene resultado del grupo.");
    await expect(card).not.toContainText("Lo que encontró el grupo");
  }
  await expect(page.locator("body")).not.toContainText("ganas de más");

  await expect(heading(guest)).toHaveText("Tu cata");
  const first = guest.getByRole("article", { name: "Café 1 era…" });
  await expect(first).toContainText("Geisha Feria");
  await expect(first.getByRole("region", { name: "Lo que encontraste tú" })).toContainText("miel");
  await expect(first.getByRole("region", { name: "Lo que encontraste tú" })).toContainText("Me quedé con ganas de más");
  await expect(first).toContainText("No alcanzó a revelarse.");
  await expect(first).not.toContainText("Lo que encontró el grupo");
  await expect(first).not.toContainText("resultado del grupo");
  await expect(guest.getByRole("article", { name: "Café 2 era…" })).toContainText("Lote sorpresa");
  await guest.reload();
  await expect(guest.getByRole("article", { name: "Café 1 era…" }).getByRole("region", { name: "Lo que encontraste tú" })).toContainText("miel");
  await guest.context().close();
});

test("edits made without signal after a save are kept beside what counted", async ({ page, browser }) => {
  const { code, h } = await openCata(page, "Cata a medias");
  const guest = await joinAs(browser, code, "Ana");
  await h.abrirCafe(1);
  await expect(heading(guest)).toHaveText("Café 1 de 2");
  await guest.getByRole("button", { name: "miel" }).click();
  await expect(guest.getByText("Guardado")).toBeVisible();

  await guest.context().setOffline(true);
  await fillSheet(guest, { words: ["panela"], text: "Lo escribí sin señal", done: false });
  await expect(guest.getByText("Sin conexión, lo guardamos en tu teléfono")).toBeVisible();
  await h.revelar(1);
  await guest.context().setOffline(false);

  await expect(heading(guest)).toHaveText("Café 1 era…");
  for (const view of ["antes de recargar", "después de recargar"]) {
    const own = guest.getByRole("region", { name: "Lo que encontraste tú" });
    await expect(own.getByRole("listitem").filter({ hasText: "miel" }), view).toHaveCount(1);
    await expect(own.getByRole("listitem").filter({ hasText: "panela" }), view).toHaveCount(1);
    await expect(own, view).toContainText("Lo escribí sin señal");
    await expect(own, view).toContainText("Tus últimos cambios no alcanzaron a entrar en el resultado del grupo.");
    const grupo = guest.getByRole("region", { name: "Lo que encontró el grupo (1 persona)" });
    await expect(grupo.getByRole("listitem").filter({ hasText: "miel" }), view).toContainText("1");
    await expect(grupo, view).not.toContainText("panela");
    await guest.reload();
    await expect(heading(guest)).toHaveText("Café 1 era…");
  }
  await guest.context().close();
});

test("a phone that blocks storage can still join and taste", async ({ page, browser }) => {
  const { id, code, h } = await openCata(page, "Cata sin almacenamiento");
  const guest = await newPhone(browser);
  await guest.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("denied", "SecurityError");
      },
    });
  });
  await join(guest, code, "Ana");
  await h.abrirCafe(1);
  await expect(heading(guest)).toHaveText("Café 1 de 2");
  await guest.getByRole("button", { name: "miel" }).click();
  await expect(guest.getByText("Guardado")).toBeVisible();
  const detail = await (await page.request.get(`/api/equipo/catas/${id}`)).json();
  expect(detail.guests.map((g) => g.name)).toEqual(["Ana"]);

  await guest.context().setOffline(true);
  await guest.getByRole("button", { name: "panela" }).click();
  await expect(guest.getByText("Sin conexión. Deja esta página abierta para no perder tus respuestas.")).toBeVisible();
  await expect(guest.getByText("lo guardamos en tu teléfono")).toHaveCount(0);
  await guest.context().close();
});

test("a phone that was offline at the reveal keeps its notes", async ({ page, browser }) => {
  const { code, h } = await openCata(page, "Cata sin señal");
  const guest = await joinAs(browser, code, "Ana");
  await h.abrirCafe(1);
  await expect(heading(guest)).toHaveText("Café 1 de 2");

  await guest.context().setOffline(true);
  await guest.getByRole("button", { name: "miel" }).click();
  await expect(guest.getByText("Sin conexión, lo guardamos en tu teléfono")).toBeVisible();
  await expect(guest.getByText("Sin conexión, seguimos intentando.")).toBeVisible({ timeout: 20000 });
  await h.revelar(1);
  await h.terminar();
  await guest.context().setOffline(false);

  await expect(heading(guest)).toHaveText("Tu cata");
  await expect(guest.getByText("Sin conexión, seguimos intentando.")).toHaveCount(0);
  const first = guest.getByRole("article", { name: "Café 1 era…" });
  await expect(first.getByRole("region", { name: "Lo que encontraste tú" })).toContainText("miel");
  await expect(first).toContainText("No alcanzó a entrar en el resultado del grupo.");
  await expect(guest.getByRole("article", { name: "Café 2 era…" })).toContainText("No alcanzó a revelarse.");
  await guest.context().close();
});

test("a removed guest is told and can come back", async ({ page, browser }) => {
  const { id, code, h } = await openCata(page, "Cata con salida");
  const guest = await joinAs(browser, code, "Ana");
  await h.abrirCafe(1);
  await expect(heading(guest)).toHaveText("Café 1 de 2");
  await fillSheet(guest, { words: ["miel"], text: "Sabe a panal" });
  await expect(guest.getByText("Guardado")).toBeVisible();

  const detail = await (await page.request.get(`/api/equipo/catas/${id}`)).json();
  const ana = detail.guests.find((g) => g.name === "Ana");
  expect((await page.request.delete(`/api/equipo/catas/${id}/invitados/${ana.id}`)).status()).toBe(204);

  await expect(guest.getByText("Ya no estás en esta cata. Si fue un error, vuelve a entrar con tu nombre.")).toBeVisible();
  await guest.getByLabel("Tu nombre", { exact: true }).fill("Beto");
  await guest.getByRole("button", { name: "Entrar" }).click();
  await expect(heading(guest)).toHaveText("Café 1 de 2");
  await expect(guest.locator('[aria-pressed="true"]')).toHaveCount(0);
  await expect(guest.getByRole("heading", { name: "Listo.", exact: true })).toHaveCount(0);
  await expect(guest.getByText("Puedes cambiar tus respuestas")).toHaveCount(0);
  await next(guest, "Ahora, un sorbo");
  await next(guest, "Seguir");
  await expect(guest.getByLabel("Tus palabras (opcional)")).toHaveValue("");
  await expect(guest.getByRole("button", { name: "Listo" })).toBeDisabled();
  await guest.context().close();
});

async function newScreen(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, baseURL: test.info().project.use.baseURL, reducedMotion: "reduce" });
  return context.newPage();
}

const qr = (page) => page.getByRole("img", { name: "Código QR para entrar a la cata" });

test("the room screen follows the evening and never shows a hidden coffee", async ({ page, browser }) => {
  const { code, roomKey, h } = await openCata(page);
  const room = await newScreen(browser);

  await room.goto(`/cata/${code}/pantalla#k=${encodeURIComponent(roomKey)}`);
  await expect(heading(room)).toHaveText("Cata de prueba");
  await expect(qr(room)).toBeVisible();
  await expect(room.getByText(`${new URL(test.info().project.use.baseURL).host}/cata/${code}`, { exact: true })).toBeVisible();
  await expect(room.getByText(code, { exact: true })).toBeVisible();
  await expect(room.getByText("0 personas dentro")).toBeVisible();
  await expect(room).toHaveURL(new RegExp(`/cata/${code}/pantalla$`));

  await room.reload();
  await expect(heading(room)).toHaveText("Cata de prueba");

  const ana = await joinAs(browser, code, "Ana");
  await expect(room.getByText("1 persona dentro")).toBeVisible();

  await h.abrirCafe(1);
  await expect(heading(room)).toHaveText("Café 1 de 2");
  await expect(room.getByText("Probando…")).toBeVisible();
  await expect(room.getByText("0 de 1 listos")).toBeVisible();
  await expect(room.locator("body")).not.toContainText("Geisha");
  await expect(room.locator("body")).not.toContainText("El Elegante");
  await expect(qr(room)).toBeVisible();

  await expect(heading(ana)).toHaveText("Café 1 de 2");
  await fillSheet(ana, { words: ["chocolate"] });
  await expect(room.getByText("1 de 1 listos")).toBeVisible();

  await h.revelar(1);
  await expect(heading(room)).toHaveText("Café 1 era…");
  await expect(room.locator("main")).toContainText("El Elegante");
  await expect(room.locator("main")).toContainText("Geisha Feria");
  await expect(room.locator("body")).not.toContainText("Ana");

  await h.terminar();
  await expect(room.getByText("Gracias por catar con Guates")).toBeVisible();
  await expect(room.getByText("Donde empieza otro mapa del café")).toBeVisible();
  await ana.context().close();
  await room.context().close();
});

test("the room screen without its key shows nothing", async ({ page, browser }) => {
  const { code, roomKey } = await openCata(page, "Cata sin llave");
  const room = await newScreen(browser);
  for (const address of [`/cata/${code}/pantalla?k=${encodeURIComponent(roomKey)}`, `/cata/${code}/pantalla#k=mala`]) {
    await room.goto(address);
    await expect(heading(room)).toHaveText("No encontramos esta cata.");
    await expect(qr(room)).toHaveCount(0);
    await expect(room.locator("body")).not.toContainText("Cata sin llave");
  }
  await room.context().close();
});

test("deleting the cata stops the room screen", async ({ page, browser }) => {
  const { id, code, roomKey } = await openCata(page, "Cata que se borra");
  const room = await newScreen(browser);
  await room.goto(`/cata/${code}/pantalla#k=${encodeURIComponent(roomKey)}`);
  await expect(heading(room)).toHaveText("Cata que se borra");
  expect((await page.request.delete(`/api/equipo/catas/${id}`)).status()).toBe(204);
  await expect(heading(room)).toHaveText("No encontramos esta cata.");
  await expect(qr(room)).toHaveCount(0);
  await room.context().close();
});

// Both room states stay inside the screen at the two sizes a room display usually has.
async function fitsTheScreen(room, selector) {
  for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
    await room.setViewportSize(size);
    await room.waitForTimeout(100);
    const fit = await room.evaluate((selector) => {
      const box = document.querySelector(selector).getBoundingClientRect();
      const clipped = [...document.querySelectorAll(".cata-room-name, .cata-room-detail, .cata-room-bars li span:first-child")]
        .filter((el) => el.scrollWidth > el.clientWidth)
        .map((el) => el.textContent);
      return { scroll: document.documentElement.scrollHeight, height: window.innerHeight, width: window.innerWidth, box: { top: box.top, left: box.left, bottom: box.bottom, right: box.right }, clipped };
    }, selector);
    const at = `${size.width}x${size.height}`;
    expect(fit.scroll, at).toBeLessThanOrEqual(fit.height);
    expect(fit.box.top, at).toBeGreaterThanOrEqual(0);
    expect(fit.box.left, at).toBeGreaterThanOrEqual(0);
    expect(fit.box.bottom, at).toBeLessThanOrEqual(fit.height);
    expect(fit.box.right, at).toBeLessThanOrEqual(fit.width);
    // No line of the name, its detail or a bar's word runs past its own box, where it would be clipped.
    expect(fit.clipped, at).toEqual([]);
  }
  await room.setViewportSize({ width: 1280, height: 720 });
}

test("a full reveal fits the room screen without scrolling", async ({ page, browser }) => {
  await login(page);
  const words = Array.from({ length: 24 }, (_, i) => `fruta roja muy madura ${String(i + 1).padStart(2, "0")}`);
  const notes = "Notas de Guates al límite: ".padEnd(280, " jazmín, miel de caña, mandarina y un final largo de cacao");
  const longName = "Nombre de catación tan largo como lo permite la ficha ".padEnd(60, "x");
  const unbroken = "Supercalifragilisticoespialidoso".padEnd(60, "x");
  const created = await (await page.request.post("/api/equipo/catas", { data: { name: "Cata completa", vocabulary: "lista" } })).json();
  const saved = await page.request.put(`/api/equipo/catas/${created.id}`, {
    data: {
      name: "Cata completa".padEnd(80, " de la sabana"),
      date: null,
      place: null,
      words,
      coffees: [
        { ...ELEGANTE, name: longName, guatesNotes: notes },
        { source: "otro", name: unbroken, guatesNotes: notes },
      ],
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  const h = host(page, created.id);
  await h.abrir();

  // Ana picks every word and the others only the first three, so three of Ana's words are the room's surprises.
  const guests = [await joinAs(browser, created.code, "Ana"), await joinAs(browser, created.code, "Beto"), await joinAs(browser, created.code, "Carla")];
  const room = await newScreen(browser);
  await room.goto(`/cata/${created.code}/pantalla#k=${encodeURIComponent(created.roomKey)}`);

  for (const position of [1, 2]) {
    await h.abrirCafe(position);
    for (const [i, guest] of guests.entries()) {
      await expect(heading(guest)).toHaveText(`Café ${position} de 2`);
      await fillSheet(guest, { words: i === 0 ? words : words.slice(0, 3), scales: { Dulzor: 4, Acidez: 4, Cuerpo: 4 }, liking: 4 });
      await expect(guest.getByText("Guardado")).toBeVisible();
    }
    await expect(room.getByText("3 de 3 listos")).toBeVisible();

    await h.recuento(position);
    await expect(heading(room)).toHaveText("Lo que encontró la sala");
    await expect(room.getByText("Solo una persona encontró…")).toBeVisible();
    await expect(room.getByText("y 15 palabras más")).toBeVisible();
    await fitsTheScreen(room, ".cata-room--count");

    await h.revelar(position);
    await expect(heading(room)).toHaveText(`Café ${position} era…`);
    await expect(room.getByRole("region", { name: "Lo que encuentra Guates" })).toBeVisible();
    await expect(room.getByRole("region", { name: "Y la sala dijo" })).toBeVisible();
    await fitsTheScreen(room, ".cata-room--reveal");
    await expect(room.locator("main")).toContainText(position === 1 ? longName : unbroken);
  }
  for (const guest of guests) await guest.context().close();
  await room.context().close();
});

const group = (page, name) => page.getByRole("group", { name, exact: true });

test("the host sets up and runs a cata from the dashboard", async ({ page, browser }) => {
  await login(page);
  // Keeps this spec on the old word list; the wheel's set-up has its own spec (Task 9).
  await page.route("**/api/equipo/catas", (route) =>
    route.request().method() === "POST" ? route.continue({ postData: { ...route.request().postDataJSON(), vocabulary: "lista" } }) : route.continue(),
  );
  await page.getByRole("navigation", { name: "Tablero" }).getByRole("link", { name: "Catas" }).click();
  await expect(heading(page)).toHaveText("Catas");
  await page.getByRole("button", { name: "Nueva cata" }).click();
  await page.getByLabel("Nombre de la cata").fill("Cata de diciembre");
  await page.getByRole("button", { name: "Crear" }).click();
  await expect(heading(page)).toHaveText("Cata de diciembre");
  await expect(page).toHaveURL(/\/equipo\/catas\/\d+$/);
  const id = Number(/\/catas\/(\d+)$/.exec(page.url())[1]);

  await page.getByRole("button", { name: "Agregar café" }).click();
  await page.getByRole("button", { name: "El Elegante · Geisha Feria" }).click();
  const first = group(page, "Café 1");
  await expect(first.getByLabel("Nombre en la cata")).toHaveValue("Geisha Feria");
  await first.getByLabel("Lo que encuentra Guates (opcional)").fill("Jazmín y miel");
  await page.getByRole("button", { name: "Agregar café" }).click();
  await page.getByRole("button", { name: "Otro café" }).click();
  const second = group(page, "Café 2");
  await second.getByLabel("Nombre en la cata").fill("Lote sorpresa");
  await second.getByLabel("Ficha").selectOption("Perezoso");
  await expect(page.getByRole("button", { name: "Subir café 2" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bajar café 1" })).toBeVisible();

  const words = page.getByRole("list", { name: "Palabras" }).getByRole("listitem");
  await expect(words).toHaveCount(14);
  await page.getByRole("button", { name: "Quitar vino" }).click();
  await page.getByLabel("Agregar palabra").fill("mandarina");
  await page.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(words).toHaveCount(14);
  await expect(words.filter({ hasText: "mandarina" })).toHaveCount(1);
  await expect(words.filter({ hasText: "vino" })).toHaveCount(0);

  await expect(page.getByRole("button", { name: "Subir palabra chocolate" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bajar palabra mandarina" })).toHaveCount(0);
  await page.getByRole("button", { name: "Bajar palabra chocolate" }).click();
  const subir = page.getByRole("button", { name: "Subir palabra mandarina" });
  await subir.focus();
  await page.keyboard.press("Enter");
  await expect(subir).toBeFocused();
  await page.keyboard.press("Enter");
  const ORDER = ["panela", "chocolate", "caramelo", "miel", "frutos rojos", "frutas tropicales", "cítricos", "flores", "nueces", "vainilla", "especias", "mandarina", "pan tostado", "hierbas frescas"];
  await expect(words.locator(".eq-word-text")).toHaveText(ORDER);
  // At the top of the list there is no "subir" left, so the focus moves to the control that remains.
  for (let i = 0; i < 11; i++) await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Bajar palabra mandarina" })).toBeFocused();
  for (let i = 0; i < 11; i++) await page.keyboard.press("Enter");
  await expect(words.locator(".eq-word-text")).toHaveText(ORDER);
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Abrir la cata" }).click();
  await expect(page.getByText("Al abrirla ya no podrás cambiar los cafés ni las palabras.")).toBeVisible();
  await page.getByRole("button", { name: "Sí, abrirla" }).click();
  await expect(page.getByText("Abierta", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Agregar café" })).toHaveCount(0);

  const { code } = await (await page.request.get(`/api/equipo/catas/${id}`)).json();
  await page.getByRole("link", { name: "Ver código QR" }).click();
  await expect(page).toHaveURL(new RegExp(`/equipo/catas/${id}/qr$`));
  await expect(page.getByRole("img", { name: "Código QR para entrar a la cata" })).toBeVisible();
  await expect(page.getByText(code, { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Volver a la cata" }).click();

  const sala = page.getByRole("region", { name: "Pantalla de la sala" });
  await expect(sala.getByRole("button", { name: "Copiar enlace" })).toBeVisible();
  const salaLink = sala.getByRole("link", { name: "Abrir la pantalla" });
  await expect(salaLink).toHaveAttribute("href", new RegExp(`/cata/${code}/pantalla#k=`));
  const room = await newScreen(browser);
  await room.goto(await salaLink.getAttribute("href"));
  await expect(heading(room)).toHaveText("Cata de diciembre");
  await expect(qr(room)).toBeVisible();
  const roomHidesSecrets = async (...hidden) => {
    for (const text of ["Ana", ...hidden]) await expect(room.locator("body")).not.toContainText(text);
  };

  const ana = await joinAs(browser, code, "Ana");
  await expect(page.getByText("1 persona", { exact: true })).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole("list", { name: "Invitados" })).toContainText("Ana");

  await page.getByRole("button", { name: "Abrir café 1" }).click();
  await expect(page.getByText("Café 1 de 2 · El Elegante, Geisha Feria")).toBeVisible();
  await expect(page.getByText("0 de 1 listos")).toBeVisible();
  await expect(heading(room)).toHaveText("Café 1 de 2");
  await roomHidesSecrets("Geisha", "El Elegante", "Lote sorpresa", "Perezoso");
  await expect(heading(ana)).toHaveText("Café 1 de 2");
  await expect(ana.getByRole("button", { name: "mandarina" })).toBeVisible();
  await expect(ana.getByRole("button", { name: "vino" })).toHaveCount(0);
  await expect(ana.locator(".cata-chip")).toHaveText(ORDER);
  await fillSheet(ana, { words: ["chocolate"], text: "Me supo a postre de la abuela" });
  await expect(page.getByText("1 de 1 listos")).toBeVisible();

  await page.getByRole("button", { name: "Mostrar lo que encontró la sala" }).click();
  await expect(page.getByText("Café 1: la sala está viendo el resultado")).toBeVisible();
  await expect(page.getByRole("region", { name: "Lo que encontró el grupo (1 persona)" })).toBeVisible();
  // The pause is not a reveal, even on the host's own screen.
  const results = page.getByRole("region", { name: "Resultados en la sala" });
  await expect(results.getByRole("article", { name: "Café 1, sin revelar todavía" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Café 1 era…" })).toHaveCount(0);
  await expect(page.getByText("Revelados", { exact: true })).toHaveCount(0);
  await expect(heading(room)).toHaveText("Lo que encontró la sala");
  await roomHidesSecrets("Geisha", "El Elegante", "Lote sorpresa", "Perezoso");
  await page.getByRole("button", { name: "Revelar quién era" }).click();
  await expect(results.getByRole("article", { name: "Café 1 era…" })).toContainText("Jazmín y miel");
  await expect(heading(room)).toHaveText("Café 1 era…");
  await expect(room.locator("main")).toContainText("Geisha Feria");
  await roomHidesSecrets("Lote sorpresa", "Perezoso");
  await expect(page.getByRole("button", { name: "Abrir café 2" })).toBeVisible();

  await page.getByRole("button", { name: "Abrir café 2" }).click();
  await expect(heading(room)).toHaveText("Café 2 de 2");
  await roomHidesSecrets("Lote sorpresa", "Perezoso");
  const mostrar = page.getByRole("button", { name: "Mostrar lo que encontró la sala" });
  await mostrar.click();
  await expect(page.getByText("Nadie ha marcado listo todavía. ¿Mostrar el resultado de todos modos?")).toBeVisible();
  // Cancelling a question hands the focus back to the button that asked it.
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(mostrar).toBeFocused();
  await mostrar.click();
  await page.keyboard.press("Escape");
  await expect(mostrar).toBeFocused();
  await mostrar.click();
  await page.getByRole("button", { name: "Sí, mostrarlo" }).click();
  // The second tap asks nothing.
  await page.getByRole("button", { name: "Revelar quién era" }).click();
  await expect(heading(room)).toHaveText("Café 2 era…");

  await page.getByRole("button", { name: "Terminar la cata" }).click();
  await expect(page.getByText("¿Terminar la cata? Los cafés sin revelar se mostrarán sin resultado del grupo.")).toBeVisible();
  await page.getByRole("button", { name: "Sí, terminarla" }).click();
  await expect(page.getByText("Terminada", { exact: true })).toBeVisible();
  await expect(page.getByRole("article", { name: "Café 1 era…" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Café 1 era…" })).toContainText("En el proceso natural el grano se seca dentro de la fruta entera");
  await expect(page.getByRole("article", { name: "Café 2 era…" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Café 2 era…" })).toContainText("Nadie alcanzó a anotar este café.");
  await expect(page.locator("body")).not.toContainText("No alcanzó a revelarse");
  await expect(page.locator("body")).not.toContainText("postre de la abuela");
  await expect(room.getByText("Gracias por catar con Guates")).toBeVisible();
  await roomHidesSecrets();
  await room.context().close();
  await expect(page.getByRole("link", { name: "Ver código QR" })).toBeVisible();
  await expect(sala.getByText("La cata terminó: la pantalla muestra el cierre para despedir a todos.")).toBeVisible();
  await expect(sala.getByRole("link", { name: "Abrir la pantalla" })).toHaveAttribute("href", new RegExp(`/cata/${code}/pantalla#k=`));

  await page.getByRole("navigation", { name: "Tablero" }).getByRole("link", { name: "Catas" }).click();
  const original = page.getByRole("listitem").filter({ hasText: "Cata de diciembre" }).filter({ hasNotText: "(copia)" }).first();
  await expect(original).toContainText("Terminada");
  await expect(original).toContainText("1 persona");
  await expect(original).toContainText("2 cafés");
  await original.getByRole("button", { name: "Duplicar" }).click();
  const copy = page.getByRole("listitem").filter({ hasText: "Cata de diciembre (copia)" }).first();
  await expect(copy).toContainText("Borrador");
  await copy.getByRole("button", { name: "Eliminar" }).click();
  await expect(copy.getByText("¿Eliminar esta cata? Se borran las respuestas de los invitados.")).toBeVisible();
  await copy.getByRole("button", { name: "Sí, eliminarla" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Cata de diciembre (copia)" })).toHaveCount(0);
  await ana.context().close();
});

test("a new cata has no word list to set up, an old draft keeps its own", async ({ page }) => {
  await login(page);
  await page.getByRole("navigation", { name: "Tablero" }).getByRole("link", { name: "Catas" }).click();
  await page.getByRole("button", { name: "Nueva cata" }).click();
  await page.getByLabel("Nombre de la cata").fill("Cata de la rueda");
  await page.getByRole("button", { name: "Crear" }).click();
  await expect(heading(page)).toHaveText("Cata de la rueda");
  const id = Number(/\/catas\/(\d+)$/.exec(page.url())[1]);
  expect((await (await page.request.get(`/api/equipo/catas/${id}`)).json()).vocabulary).toBe("rueda");

  await expect(page.getByRole("list", { name: "Palabras" })).toHaveCount(0);
  await expect(page.getByLabel("Agregar palabra")).toHaveCount(0);
  await expect(page.getByText("Los invitados eligen de la rueda de sabores completa. Es la misma en todas las catas.", { exact: true })).toBeVisible();

  await page.getByLabel("Nombre de la cata").fill("Cata de la rueda, segunda");
  const put = page.waitForRequest((r) => r.method() === "PUT" && r.url().endsWith(`/api/equipo/catas/${id}`));
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  expect((await put).postDataJSON()).not.toHaveProperty("words");
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Nombre de la cata")).toHaveValue("Cata de la rueda, segunda");
  await expect(page.getByRole("list", { name: "Palabras" })).toHaveCount(0);

  const old = await createCata(page, { name: "Cata de la lista vieja", coffees: [ELEGANTE], vocabulary: "lista" });
  await page.goto(`/equipo/catas/${old.id}`);
  await expect(heading(page)).toHaveText("Cata de la lista vieja");
  await expect(page.getByRole("list", { name: "Palabras" }).getByText("chocolate", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Agregar palabra")).toBeVisible();
  await expect(page.getByText("Los invitados eligen de la rueda de sabores completa.", { exact: false })).toHaveCount(0);
});

test("opening a wheel cata does not mention a word list; an old list cata keeps its sentence", async ({ page }) => {
  await login(page);
  const wheel = await createCata(page, { name: "Cata de la rueda por abrir", coffees: [ELEGANTE], vocabulary: "rueda" });
  await page.goto(`/equipo/catas/${wheel.id}`);
  await page.getByRole("button", { name: "Abrir la cata" }).click();
  await expect(page.getByText("Al abrirla ya no podrás cambiar los cafés.", { exact: true })).toBeVisible();
  await expect(page.getByText("ni las palabras", { exact: false })).toHaveCount(0);
  await page.getByRole("button", { name: "Cancelar" }).click();

  const old = await createCata(page, { name: "Cata de la lista por abrir", coffees: [ELEGANTE], vocabulary: "lista" });
  await page.goto(`/equipo/catas/${old.id}`);
  await page.getByRole("button", { name: "Abrir la cata" }).click();
  await expect(page.getByText("Al abrirla ya no podrás cambiar los cafés ni las palabras.", { exact: true })).toBeVisible();
});

test("an open cata cannot be edited", async ({ page }) => {
  const { id } = await openCata(page, "Cata ya abierta");
  await page.goto(`/equipo/catas/${id}`);
  await expect(heading(page)).toHaveText("Cata ya abierta");
  await expect(page.getByRole("button", { name: "Abrir café 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Agregar café" })).toHaveCount(0);
  await expect(page.getByLabel("Nombre de la cata")).toHaveCount(0);
});

test("a slow save locks the draft until the server answers", async ({ page }) => {
  await login(page);
  const created = await (await page.request.post("/api/equipo/catas", { data: { name: "Cata lenta", vocabulary: "lista" } })).json();
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route(`**/api/equipo/catas/${created.id}`, async (route) => {
    if (route.request().method() === "PUT") await held;
    await route.continue();
  });
  await page.goto(`/equipo/catas/${created.id}`);
  const name = page.getByLabel("Nombre de la cata");
  await name.fill("Cata lenta, primera");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(name).toBeDisabled();
  await expect(page.getByRole("button", { name: "Agregar café" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Quitar vino" })).toBeDisabled();
  await expect(page.getByLabel("Agregar palabra")).toBeDisabled();
  await expect(page.getByText("Guardado", { exact: true })).toHaveCount(0);
  release();
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  await expect(name).toBeEnabled();
  await expect(name).toHaveValue("Cata lenta, primera");
  const saved = await (await page.request.get(`/api/equipo/catas/${created.id}`)).json();
  expect(saved.name).toBe("Cata lenta, primera");
});

const bar = (page, word) =>
  page.getByRole("region", { name: /^Lo que encontró el grupo/ }).getByRole("listitem").filter({ hasText: word });

test("one host, two guests, a late guest and the room screen", async ({ page, browser }) => {
  const ANA_TEXT = "Como un bocadillo con queso";
  const BETO_TEXT = "Sabe a la finca de mi abuelo";
  const SECRETS = { 1: ["Geisha", "el_elegante", "Jazmín"], 2: ["Lote sorpresa", "perezoso"] };

  const { code, roomKey, h } = await openCata(page, "Cata de la noche");
  const ana = await newPhone(browser);
  const room = await newScreen(browser);
  const anaLog = recordCata(ana);
  const roomLog = recordCata(room);
  await join(ana, code, "Ana");
  const beto = await joinAs(browser, code, "Beto");
  await room.goto(`/cata/${code}/pantalla#k=${encodeURIComponent(roomKey)}`);
  await expect(heading(room)).toHaveText("Cata de la noche");

  await h.abrirCafe(1);
  for (const phone of [ana, beto]) await expect(heading(phone)).toHaveText("Café 1 de 2");
  await fillSheet(ana, { words: ["chocolate", "miel"], text: ANA_TEXT });
  await fillSheet(beto, { words: ["chocolate"], text: BETO_TEXT });
  await expect(room.getByText("2 de 2 listos")).toBeVisible();

  await h.revelar(1);
  for (const phone of [ana, beto]) {
    await expect(heading(phone)).toHaveText("Café 1 era…");
    await expect(bar(phone, "chocolate")).toContainText("2");
    await expect(bar(phone, "miel")).toContainText("1");
  }
  await expect(heading(room)).toHaveText("Café 1 era…");
  const saidByRoom = room.getByRole("region", { name: "Y la sala dijo" }).getByRole("listitem");
  await expect(saidByRoom).toHaveText(["chocolate", "miel (también en las notas de Guates)"]);
  await expect(ana.locator("body")).not.toContainText(BETO_TEXT);
  await expect(beto.getByRole("region", { name: "Lo que encontraste tú" })).toContainText(BETO_TEXT);
  for (const name of ["Ana", "Beto"]) await expect(room.locator("body")).not.toContainText(name);

  const carla = await newPhone(browser);
  await carla.goto(`/cata/${code}`);
  await carla.getByLabel("Tu nombre", { exact: true }).fill("Carla");
  await carla.getByRole("button", { name: "Entrar" }).click();
  await expect(heading(carla)).toHaveText("Café 1 era…");
  await expect(carla.getByRole("region", { name: "Lo que encontraste tú" })).toContainText("No alcanzaste a probarlo.");

  await h.abrirCafe(2);
  for (const phone of [ana, beto, carla]) await expect(heading(phone)).toHaveText("Café 2 de 2");
  await expect(heading(room)).toHaveText("Café 2 de 2");

  await fillSheet(ana, { words: ["caramelo"] });
  await expect(room.getByText("1 de 3 listos")).toBeVisible();

  await beto.context().setOffline(true);
  await beto.getByRole("button", { name: "panela" }).click();
  await expect(beto.getByText("Sin conexión, lo guardamos en tu teléfono")).toBeVisible();

  await h.revelar(2);
  await h.terminar();
  await beto.context().setOffline(false);

  for (const phone of [ana, beto, carla]) await expect(heading(phone)).toHaveText("Tu cata");
  const second = beto.getByRole("article", { name: "Café 2 era…" });
  await expect(second.getByRole("region", { name: "Lo que encontraste tú" })).toContainText("panela");
  await expect(second).toContainText("No alcanzó a entrar en el resultado del grupo.");
  const secondGroup = second.getByRole("region", { name: "Lo que encontró el grupo (1 persona)" });
  await expect(secondGroup).toContainText("caramelo");
  await expect(secondGroup).not.toContainText("panela");

  await ana.reload();
  await expect(heading(ana)).toHaveText("Tu cata");
  await expect(ana.getByRole("article", { name: "Café 1 era…" })).toContainText("Geisha Feria");
  await expect(ana.getByRole("article", { name: "Café 2 era…" })).toContainText("caramelo");

  // Every body is judged on its own, once nothing more can arrive, so no timing can hide one.
  const anaBodies = await anaLog.settle();
  const roomBodies = await roomLog.settle();
  for (const r of [...anaBodies, ...roomBodies]) expect(blindViolations(r.body, SECRETS), `${r.status} ${r.path}: ${r.body}`).toEqual([]);

  const states = (bodies) => bodies.filter((r) => r.status === 200).map((r) => coffeeStates(JSON.parse(r.body)));
  const seen = (bodies, wanted) => states(bodies).some((m) => Object.entries(wanted).every(([p, state]) => m.get(Number(p))?.state === state));
  expect(seen(anaBodies, { 1: "abierto" }), "Ana: café 1 abierto").toBe(true);
  expect(seen(anaBodies, { 1: "revelado", 2: "abierto" }), "Ana: café 1 revelado, café 2 abierto").toBe(true);
  expect(seen(roomBodies, { 1: "abierto" }), "sala: café 1 abierto").toBe(true);
  expect(seen(roomBodies, { 1: "revelado" }), "sala: café 1 revelado (café 2 aún pendiente)").toBe(true);
  expect(seen(roomBodies, { 2: "abierto" }), "sala: café 2 abierto").toBe(true);
  for (const bodies of [anaBodies, roomBodies]) {
    expect(states(bodies).some((m) => m.get(1)?.state === "revelado" && m.get(1).identity?.name === "Geisha Feria"), "identidad revelada presente").toBe(true);
  }

  const anaText = anaBodies.map((r) => r.body).join("\n");
  expect(anaText).toContain(ANA_TEXT);
  expect(anaText).not.toContain(BETO_TEXT);
  const roomText = roomBodies.map((r) => r.body).join("\n");
  for (const secret of ["Ana", "Beto", ANA_TEXT, BETO_TEXT]) expect(roomText, secret).not.toContain(secret);
  expect(roomLog.requests.length).toBeGreaterThan(0);
  for (const url of roomLog.requests) expect(new URL(url).searchParams.has("k"), url).toBe(false);

  for (const p of [ana, beto, carla, room]) await p.context().close();
});

test("two taps: the room's answers first, then who it was", async ({ page, browser }) => {
  const SECRETS = { 1: ["Geisha", "el_elegante", "Jazmín"], 2: ["Lote sorpresa"], 3: ["Tercer lote"] };
  await login(page);
  const { id, code, roomKey } = await createCata(page, { name: "Cata en dos pasos", coffees: [ELEGANTE, SORPRESA, { source: "otro", name: "Tercer lote" }] });
  await page.goto(`/equipo/catas/${id}`);
  await page.getByRole("button", { name: "Abrir la cata" }).click();
  await page.getByRole("button", { name: "Sí, abrirla" }).click();
  await expect(page.getByText("Abierta", { exact: true })).toBeVisible();

  const ana = await newPhone(browser);
  const room = await newScreen(browser);
  const anaLog = recordCata(ana);
  const roomLog = recordCata(room);
  await join(ana, code, "Ana");
  const beto = await joinAs(browser, code, "Beto");
  const carla = await joinAs(browser, code, "Carla");
  await room.goto(`/cata/${code}/pantalla#k=${encodeURIComponent(roomKey)}`);
  await expect(heading(room)).toHaveText("Cata en dos pasos");

  await page.getByRole("button", { name: "Abrir café 1" }).click();
  const phones = [ana, beto, carla];
  for (const phone of phones) await expect(heading(phone)).toHaveText("Café 1 de 3");
  // Only Ana picks miel, so it is the room's surprise.
  await ana.getByRole("button", { name: "miel" }).click();
  for (const phone of phones) await fillSheet(phone, { words: ["chocolate"] });
  await expect(page.getByText("3 de 3 listos")).toBeVisible();

  await page.getByRole("button", { name: "Mostrar lo que encontró la sala" }).click();
  await expect(page.getByText("Café 1: la sala está viendo el resultado")).toBeVisible();
  for (const phone of phones) {
    await expect(heading(phone)).toHaveText("Esto encontró la sala");
    await expect(phone.getByText("Solo una persona encontró…")).toBeVisible();
    await expect(phone.getByText("En un momento sabremos qué café era.")).toBeVisible();
  }
  await expect(ana.getByText("Solo tú encontraste miel.")).toBeVisible();
  for (const phone of [beto, carla]) await expect(phone.getByText(/Solo tú encontraste/)).toHaveCount(0);
  await expect(heading(room)).toHaveText("Lo que encontró la sala");
  await expect(room.getByText("Café 1", { exact: true })).toBeVisible();
  await expect(room.getByText("Solo una persona encontró…")).toBeVisible();
  const roomBars = room.getByRole("list", { name: "Palabras de la sala" });
  await expect(roomBars).toContainText("chocolate");
  await expect(roomBars).not.toContainText("miel");
  for (const screen of [...phones, room]) {
    for (const secret of ["Geisha", "El Elegante", "Jazmín"]) await expect(screen.locator("body")).not.toContainText(secret);
  }
  for (const name of ["Ana", "Beto", "Carla"]) await expect(room.locator("body")).not.toContainText(name);

  await page.getByRole("button", { name: "Revelar quién era" }).click();
  for (const screen of [...phones, room]) {
    await expect(heading(screen)).toHaveText("Café 1 era…");
    await expect(screen.locator("main")).toContainText("Geisha Feria");
  }

  await page.getByRole("button", { name: "Abrir café 2" }).click();
  await expect(heading(room)).toHaveText("Café 2 de 3");
  await host(page, id).recuento(2);
  await expect(heading(room)).toHaveText("Lo que encontró la sala");
  await expect(room.getByText("Nadie alcanzó a anotar este café.")).toBeVisible();

  // Answered only in the guests' own words: no bars, but the room still sees that someone answered.
  await host(page, id).revelar(2);
  await host(page, id).abrirCafe(3);
  await expect(heading(ana)).toHaveText("Café 3 de 3");
  await fillSheet(ana, { text: "Me supo a panela", done: false });
  await expect(ana.getByText("Guardado")).toBeVisible();
  await host(page, id).recuento(3);
  await expect(room.getByText("1 persona anotó este café.")).toBeVisible();
  await expect(room.getByText("Nadie alcanzó a anotar este café.")).toHaveCount(0);
  await expect(room.locator("body")).not.toContainText("panela");

  const anaBodies = await anaLog.settle();
  const roomBodies = await roomLog.settle();
  for (const r of [...anaBodies, ...roomBodies]) expect(blindViolations(r.body, SECRETS), `${r.status} ${r.path}: ${r.body}`).toEqual([]);
  const bodies = (log) => log.filter((r) => r.status === 200).map((r) => JSON.parse(r.body));
  expect(bodies(anaBodies).some((b) => b.coffees?.some((c) => c.position === 1 && c.state === "recuento")), "Ana: café 1 en recuento").toBe(true);
  expect(bodies(roomBodies).some((b) => b.count?.position === 1), "sala: recuento del café 1").toBe(true);

  for (const p of [...phones, room]) await p.context().close();
});

test("a double tap on the first tap never reveals", async ({ page, browser }) => {
  const { id, code, roomKey, h } = await openCata(page, "Cata de doble toque");
  const ana = await joinAs(browser, code, "Ana");
  const room = await newScreen(browser);
  await room.goto(`/cata/${code}/pantalla#k=${encodeURIComponent(roomKey)}`);
  await h.abrirCafe(1);
  await fillSheet(ana, { words: ["miel"] });
  await page.goto(`/equipo/catas/${id}`);
  await expect(page.getByText("1 de 1 listos")).toBeVisible();

  // The second tap lands where the first did, as soon as the first one's answer has turned the button into the reveal.
  const mostrar = page.getByRole("button", { name: "Mostrar lo que encontró la sala" });
  const box = await mostrar.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.click(x, y);
  const revelar = page.getByRole("button", { name: "Revelar quién era" });
  await expect(revelar).toBeVisible({ timeout: 1000 });
  await page.mouse.click(x, y);
  await expect(revelar).toBeDisabled();
  await expect(page.getByRole("button", { name: "Terminar la cata" })).toBeDisabled();
  await expect(page.getByText("Espera un momento: la sala está viendo el resultado.")).toBeVisible();
  await expect(page.getByText(/^¿Terminar la cata\?/)).toHaveCount(0);

  await page.waitForTimeout(500);
  const detail = await (await page.request.get(`/api/equipo/catas/${id}`)).json();
  expect(detail.coffees.find((c) => c.position === 1).state).toBe("recuento");
  await expect(heading(room)).toHaveText("Lo que encontró la sala");
  await expect(heading(ana)).toHaveText("Esto encontró la sala");
  for (const screen of [ana, room]) for (const secret of ["Geisha", "El Elegante", "Jazmín"]) await expect(screen.locator("body")).not.toContainText(secret);

  // The guard is short: the reveal is there for a separate tap.
  await expect(revelar).toBeEnabled({ timeout: 3000 });
  await expect(page.getByText("Espera un momento: la sala está viendo el resultado.")).toHaveCount(0);
  await revelar.click();
  await expect(heading(room)).toHaveText("Café 1 era…");
  for (const p of [ana, room]) await p.context().close();
});

// True when the element and every ancestor are fully opaque and unclipped: the entrance has reached its last frame.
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
async function complete(page, ...locators) {
  for (const locator of locators) await expect.poll(() => settled(locator), { timeout: 300 }).toBe(true);
  expect(await longAnimations(page)).toBe(0);
}

test("with reduced motion every phone screen is complete at once", async ({ page, browser }) => {
  const { code, h } = await openCata(page, "Cata quieta");
  const guest = await joinAs(browser, code, "Ana");
  await h.abrirCafe(1);
  const question = (name) => guest.getByRole("heading", { name, exact: true });
  await expect(question("¿A qué te huele y a qué te sabe?")).toBeVisible();

  await guest.getByRole("button", { name: "miel", exact: true }).click();
  expect(await longAnimations(guest)).toBe(0);
  await next(guest, "Ahora, un sorbo");
  await complete(guest, question("¿Cómo lo sientes?"), guest.getByRole("button", { name: "Seguir", exact: true }));
  await guest.getByRole("radiogroup", { name: "Dulzor" }).getByRole("radio", { name: "3", exact: true }).click();
  expect(await longAnimations(guest)).toBe(0);
  await next(guest, "Atrás");
  await complete(guest, question("¿A qué te huele y a qué te sabe?"), guest.getByRole("button", { name: "Ahora, un sorbo", exact: true }));
  await fillSheet(guest);
  await complete(guest, guest.getByText("suelta el teléfono y disfruta el café"), guest.getByRole("button", { name: "Cambiar mis respuestas" }));

  await h.recuento(1);
  await expect(heading(guest)).toHaveText("Esto encontró la sala");
  await complete(guest, guest.getByText("En un momento sabremos qué café era."));

  await h.revelar(1);
  await expect(heading(guest)).toHaveText("Café 1 era…");
  await complete(guest, guest.locator(".cata-reveal-name"), guest.getByRole("heading", { name: "Lo que encontraste tú" }));
  await guest.context().close();
});

test("join and waiting carry the brand", async ({ page, browser }) => {
  const { code } = await openCata(page, "Cata con marca");
  const guest = await newPhone(browser);
  await guest.goto(`/cata/${code}`);
  await expect(guest.getByLabel("Tu nombre", { exact: true })).toBeVisible();
  const brand = async (hand) => {
    await expect(guest.locator(".cata-illustration")).toHaveCount(1);
    await expect(guest.getByRole("img", { name: "Guates", exact: true })).toBeVisible();
    await expect(guest.getByText(hand, { exact: true })).toBeVisible();
  };
  await brand("¿listo para catar?");
  await join(guest, code, "Ana");
  await brand("ya casi, ve oliendo");
  await guest.context().close();
});

// Starts watching for a paragraph before it exists; records whether its first frame was already the last one, and when it settled.
function watchFor(page, text) {
  return page.evaluate(
    ([text, settledSource]) => {
      const settledNow = new Function(`return (${settledSource})`)();
      const find = () => [...document.querySelectorAll("p")].find((p) => p.textContent === text);
      const w = (window.__watch = {});
      w.seen = new Promise((resolve) => {
        const check = () => {
          const el = find();
          if (!el) return;
          observer.disconnect();
          w.seenAt = performance.now();
          w.settledAtFirst = settledNow(el);
          const tick = () => (settledNow(el) ? (w.shownAt = performance.now()) : requestAnimationFrame(tick));
          tick();
          resolve();
        };
        const observer = new MutationObserver(check);
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
        check();
      });
    },
    [text, SETTLED.toString()],
  );
}
const watched = (page) => page.evaluate(() => window.__watch.seen.then(() => {
      const { seenAt, shownAt, settledAtFirst } = window.__watch;
      return { seenAt, shownAt, settledAtFirst, now: performance.now() };
    }));

test("turning on reduced motion mid-sequence shows the last beat at once", async ({ page, browser }) => {
  const CLOSING = "En un momento sabremos qué café era.";
  const { code, h } = await openCata(page, "Cata en movimiento");
  const ana = await joinAs(browser, code, "Ana");
  const beto = await joinAs(browser, code, "Beto");
  await ana.emulateMedia({ reducedMotion: "no-preference" });
  await h.abrirCafe(1);
  for (const phone of [ana, beto]) await fillSheet(phone, { words: ["miel"] });
  await watchFor(ana, CLOSING);
  await watchFor(beto, CLOSING);
  await h.recuento(1);

  // The count's closing line is its third beat, 600 ms in by the page's own clock. Motion goes off well before it,
  // and the line must settle before that beat could have come on its own, so a hook that ignores the change fails.
  const playing = await watched(ana);
  expect(playing.settledAtFirst, "the closing line waits its turn").toBe(false);
  expect(playing.shownAt, "still playing when motion is turned off").toBeUndefined();
  expect(playing.now - playing.seenAt, "caught early enough to interrupt").toBeLessThan(250);
  await ana.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => ana.evaluate(() => window.__watch.shownAt)).toBeDefined();
  const after = await ana.evaluate(() => ({ seenAt: window.__watch.seenAt, shownAt: window.__watch.shownAt }));
  expect(after.shownAt - after.seenAt, "settled before the third beat could have come by itself").toBeLessThan(500);
  await ana.waitForTimeout(1200);
  expect(await settled(ana.getByText(CLOSING))).toBe(true);

  // Reduced from the start: the very first frame of the count already shows its last part.
  const still = await watched(beto);
  expect(still.settledAtFirst).toBe(true);
  for (const p of [ana, beto]) await p.context().close();
});

test("the dashboard's revealed coffees stay still while the guest's live reveal moves", async ({ page, browser }) => {
  const { id, code, h } = await openCata(page, "Cata sin vaivén");
  const guest = await joinAs(browser, code, "Ana");
  await guest.emulateMedia({ reducedMotion: "no-preference" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await h.abrirCafe(1);
  await fillSheet(guest, { words: ["miel"] });
  await h.recuento(1);
  await page.goto(`/equipo/catas/${id}`);
  await expect(page.getByRole("button", { name: "Revelar quién era" })).toBeVisible();
  // Records motion on the reveal cards from inside the page, from before the reveal: CSS animations and transitions
  // that start, and the animations a card carries each time the page changes (seen at once, even one that waits on a
  // delay). The dashboard's card is already there at the count and changes in place, so class and text changes count.
  // Reading the record later cannot miss a short entrance that has already finished.
  const watchMotion = () => {
    const seen = (window.__motion = { started: 0, carried: 0 });
    const inCard = (el) => el instanceof Element && el.closest(".cata-reveal");
    for (const type of ["animationstart", "transitionrun"]) document.addEventListener(type, (e) => inCard(e.target) && seen.started++, true);
    new MutationObserver(() => {
      const now = [...document.querySelectorAll(".cata-reveal")].flatMap((el) => el.getAnimations({ subtree: true })).length;
      seen.carried = Math.max(seen.carried, now);
    }).observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
  };
  const motion = (p) => p.evaluate(() => window.__motion.started + window.__motion.carried);
  const afterTwoFrames = (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.addInitScript(watchMotion);
  await page.evaluate(watchMotion);
  await guest.evaluate(watchMotion);

  // The dashboard's card is there since the count: wait until it shows the reveal, not merely until it exists.
  await h.revelar(1);
  await expect(page.locator(".cata-reveal-kicker")).toHaveText("Café 1 era…");
  await afterTwoFrames(page);
  expect(await motion(page), "a card that just arrived on the dashboard").toBe(0);
  await expect(heading(guest)).toHaveText("Café 1 era…");
  await expect.poll(() => motion(guest), { message: "the live reveal on the phone" }).toBeGreaterThan(0);
  await page.reload();
  await expect(page.locator(".cata-reveal")).toHaveCount(1);
  await afterTwoFrames(page);
  expect(await motion(page), "the dashboard opened with a revealed coffee").toBe(0);
  await guest.context().close();
});

test("a reloaded room screen shows the finished picture", async ({ page, browser }) => {
  const { code, roomKey, h } = await openCata(page, "Cata recargada");
  const phones = [await joinAs(browser, code, "Ana"), await joinAs(browser, code, "Beto"), await joinAs(browser, code, "Carla")];
  const room = await newScreen(browser);
  await room.emulateMedia({ reducedMotion: "no-preference" });
  await room.goto(`/cata/${code}/pantalla#k=${encodeURIComponent(roomKey)}`);
  await expect(heading(room)).toHaveText("Cata recargada");

  await h.abrirCafe(1);
  // Only Ana picks panela, so the count has a surprise beat.
  await phones[0].getByRole("button", { name: "panela", exact: true }).click();
  for (const phone of phones) await fillSheet(phone, { words: ["chocolate", "miel"], scales: { Dulzor: 4, Acidez: 2, Cuerpo: 3 }, liking: 4 });
  await expect(room.getByText("3 de 3 listos")).toBeVisible();

  const countParts = () => [
    ...["chocolate", "miel"].map((word) => room.getByRole("list", { name: "Palabras de la sala" }).getByRole("listitem").filter({ hasText: word })),
    room.getByText("Solo una persona encontró…"),
    room.getByText("panela", { exact: true }),
    ...["Dulzor", "Acidez", "Cuerpo", "Gustó"].map((name) => room.getByRole("term").filter({ hasText: name })),
  ];
  const whole = async (parts) => {
    for (const part of parts) expect(await settled(part)).toBe(true);
    expect(await longAnimations(room)).toBe(0);
  };

  await h.recuento(1);
  await expect(heading(room)).toHaveText("Lo que encontró la sala");
  // Seen live, the picture plays: the feel rows are the last beat and are still to come.
  expect(await settled(room.getByRole("term").filter({ hasText: "Gustó" }))).toBe(false);

  await room.reload();
  await expect(heading(room)).toHaveText("Lo que encontró la sala");
  await room.waitForTimeout(500);
  await whole(countParts());

  await h.revelar(1);
  await expect(heading(room)).toHaveText("Café 1 era…");
  await room.reload();
  await expect(heading(room)).toHaveText("Café 1 era…");
  await room.waitForTimeout(500);
  await whole([room.getByText("El Elegante", { exact: true }), room.getByText("Jazmín y miel"), room.getByRole("region", { name: "Y la sala dijo" })]);
  await expect(room.getByRole("region", { name: "Y la sala dijo" }).locator(".is-echoed")).toHaveText(["miel (también en las notas de Guates)"]);

  for (const p of [...phones, room]) await p.context().close();
});

async function terminarDesdeElPanel(page, id) {
  await page.goto(`/equipo/catas/${id}`);
  await page.getByRole("button", { name: "Terminar la cata" }).click();
  await page.getByRole("button", { name: "Sí, terminarla" }).click();
  await expect(page.getByText("Terminada", { exact: true })).toBeVisible();
}

test("the night ends with what the room did together", async ({ page, browser }) => {
  const { id, code, roomKey, h } = await openCata(page, "Cata que se despide");
  const ana = await joinAs(browser, code, "Ana");
  const room = await newScreen(browser);
  await room.emulateMedia({ reducedMotion: "no-preference" });
  await room.goto(`/cata/${code}/pantalla#k=${encodeURIComponent(roomKey)}`);
  await expect(heading(room)).toHaveText("Cata que se despide");

  for (const [position, liking] of [[1, 5], [2, 2]]) {
    await h.abrirCafe(position);
    await expect(heading(ana)).toHaveText(`Café ${position} de 2`);
    await fillSheet(ana, { words: ["miel"], liking });
    await expect(room.getByText("1 de 1 listos")).toBeVisible();
    await h.recuento(position);
    await h.revelar(position);
    await expect(heading(room)).toHaveText(`Café ${position} era…`);
  }

  await terminarDesdeElPanel(page, id);
  const favourite = room.getByRole("heading", { name: "El favorito de la sala" });
  await expect(favourite).toBeVisible();
  await expect(room.locator("main")).toContainText("Geisha Feria");
  await expect(room.locator("main")).not.toContainText("Lote sorpresa");
  await expect(room.locator("body")).not.toContainText("Ana");

  await expect(room.getByRole("heading", { name: "La palabra de la noche" })).toBeVisible({ timeout: 10_000 });
  await expect(room.getByText("miel", { exact: true })).toBeVisible();
  await expect(favourite).toHaveCount(0);
  await expect(room.getByRole("heading", { name: "Las sorpresas" })).toHaveCount(0);

  await expect(room.getByText("Gracias por catar con Guates")).toBeVisible({ timeout: 10_000 });
  await expect(room.getByText("Donde empieza otro mapa del café")).toBeVisible();
  await expect(room.getByRole("heading", { name: "La palabra de la noche" })).toHaveCount(0);
  // The frame the screen rests on still holds the night, for a screen that reloads or never plays the sequence.
  const NIGHT = ["El favorito de la sala: El Elegante · Geisha Feria", "La palabra de la noche: miel"];
  const restsOnTheNight = async (screen, why) => {
    await expect(screen.getByText("Gracias por catar con Guates"), why).toBeVisible();
    for (const text of NIGHT) await expect(screen.getByText(text, { exact: true }), why).toBeVisible();
    await expect(screen.getByText(/^Las sorpresas/), why).toHaveCount(0);
    await expect(screen.locator("body"), why).not.toContainText("Ana");
    await expect(screen.locator("body"), why).not.toContainText("Lote sorpresa");
  };
  await restsOnTheNight(room, "after the sequence");
  await room.reload();
  await restsOnTheNight(room, "reloaded on a finished cata");
  await expect(room.getByRole("heading", { name: "El favorito de la sala" })).toHaveCount(0);
  const still = await newScreen(browser);
  await still.goto(`/cata/${code}/pantalla#k=${encodeURIComponent(roomKey)}`);
  await restsOnTheNight(still, "with reduced motion");
  await still.context().close();

  await expect(heading(ana)).toHaveText("Tu cata");
  const line = ana.getByText("El favorito de la sala: El Elegante · Geisha Feria", { exact: true });
  await expect(line).toBeVisible();
  await expect(ana.getByText("La palabra de la noche: miel", { exact: true })).toBeVisible();
  await expect(ana.getByText(/^Las sorpresas/)).toHaveCount(0);
  const first = ana.getByRole("article", { name: "Café 1 era…" });
  expect((await line.boundingBox()).y).toBeLessThan((await first.boundingBox()).y);

  await ana.context().close();
  await room.context().close();
});

test("a cata finished before any reveal goes straight to the thanks", async ({ page, browser }) => {
  const { id, code, roomKey, h } = await openCata(page, "Cata sin revelar");
  const ana = await joinAs(browser, code, "Ana");
  const room = await newScreen(browser);
  await room.emulateMedia({ reducedMotion: "no-preference" });
  await room.goto(`/cata/${code}/pantalla#k=${encodeURIComponent(roomKey)}`);
  await h.abrirCafe(1);
  await expect(heading(room)).toHaveText("Café 1 de 2");

  await terminarDesdeElPanel(page, id);
  await expect(room.getByText("Gracias por catar con Guates")).toBeVisible();
  await expect(room.getByRole("heading", { name: "El favorito de la sala" })).toHaveCount(0);
  await expect(room.getByRole("heading", { name: "La palabra de la noche" })).toHaveCount(0);
  await expect(heading(ana)).toHaveText("Tu cata");
  await expect(ana.getByText(/^El favorito de la sala/)).toHaveCount(0);
  await ana.context().close();
  await room.context().close();
});

// A room feed served by the test, so the finale can be measured at the largest night the data allows.
async function fakeRoom(browser, finale) {
  const room = await newScreen(browser);
  await room.emulateMedia({ reducedMotion: "no-preference" });
  const session = { name: "Cata de medidas", total: 12, code: "MEDIDA" };
  const feed = { ended: false };
  await room.route("**/api/cata/MEDIDA/room*", (route) =>
    route.fulfill({
      json: feed.ended
        ? { version: 2, session: { ...session, status: "terminada" }, guests: 3, current: null, count: null, reveal: null, finale }
        : { version: 1, session: { ...session, status: "abierta" }, guests: 3, current: { position: 1, state: "abierto", done: 0 }, count: null, reveal: null },
    }),
  );
  await room.clock.install();
  await room.goto("/cata/MEDIDA/pantalla#k=llave");
  await expect(heading(room)).toHaveText("Café 1 de 12");
  feed.ended = true;
  await room.clock.runFor(2100);
  return room;
}

const LONG = (start) => start.padEnd(60, " de la finca más alta").trimEnd();
const BRANDS = ["el_elegante", "nutria", "colibri", "chiguiro", "perezoso", null];
const tied = (n) =>
  Array.from({ length: n }, (_, i) => ({
    position: i + 1,
    liking: 4,
    identity: { name: LONG(`Variante número ${i + 1}`), contentKey: BRANDS[i % BRANDS.length], process: "natural", guatesNotes: null },
  }));
const SURPRISES = Array.from({ length: 24 }, (_, i) => `sorpresa muy larga nº ${String(i + 1).padStart(2, "0")}`);

for (const ties of [3, 12]) {
  test(`the finale fits the screen with ${ties} tied favourites and 24 long surprises`, async ({ browser }) => {
    for (const word of SURPRISES) expect(word).toHaveLength(24);
    const room = await fakeRoom(browser, { favourite: tied(ties), word: { word: SURPRISES[0], count: 3 }, surprises: SURPRISES });
    // The room's clock is the test's: each part is brought on by moving it forward until the part's title shows.
    const part = async (title) => {
      const shown = room.getByRole("heading", { level: 1, name: title });
      for (let i = 0; i < 20 && !(await shown.isVisible()); i++) await room.clock.runFor(500);
      await expect(shown).toBeVisible();
      await room.evaluate(() => document.fonts.ready);
      await room.waitForTimeout(1000);
      await fitsTheScreen(room, ".cata-room");
    };
    await part("El favorito de la sala");
    await expect(room.locator(".cata-room-favourites li")).toHaveCount(ties);
    await part("La palabra de la noche");
    await part("Las sorpresas");
    await expect(room.locator(".cata-room-surprise-cards li")).toHaveCount(24);
    await part("Gracias por catar con Guates");
    await expect(room.getByText(/^Las sorpresas: sorpresa muy larga nº 01, /)).toBeVisible();
    await room.context().close();
  });
}

// The test decides whether the room's tab is hidden: the page reads document.visibilityState and hears visibilitychange.
async function hideableScreen(browser) {
  const room = await newScreen(browser);
  await room.emulateMedia({ reducedMotion: "no-preference" });
  await room.addInitScript(() => {
    Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: () => (window.__hidden ? "hidden" : "visible") });
    Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: () => Boolean(window.__hidden) });
  });
  return room;
}
const setHidden = (page, hidden) =>
  page.evaluate((hidden) => {
    window.__hidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

test("a hidden room screen never plays what it did not see, and hiding it settles what was playing", async ({ page, browser }) => {
  const { code, roomKey, h } = await openCata(page, "Cata en otra pestaña");
  const ana = await joinAs(browser, code, "Ana");
  const room = await hideableScreen(browser);
  await room.goto(`/cata/${code}/pantalla#k=${encodeURIComponent(roomKey)}`);
  await h.abrirCafe(1);
  await fillSheet(ana, { words: ["chocolate", "miel"], scales: { Dulzor: 4, Acidez: 2, Cuerpo: 3 }, liking: 4 });
  await expect(room.getByText("1 de 1 listos")).toBeVisible();
  const lastOfCount = room.getByRole("term").filter({ hasText: "Gustó" });
  const isWhole = async (parts, why) => {
    for (const part of parts) await expect.poll(() => settled(part), { message: why, timeout: 300 }).toBe(true);
    expect(await longAnimations(room), why).toBe(0);
  };

  // Hidden partway through the count: what was still to come is there at once, and showing the tab again does not replay it.
  await h.recuento(1);
  await expect(heading(room)).toHaveText("Lo que encontró la sala");
  expect(await settled(lastOfCount), "seen live, the count plays").toBe(false);
  await setHidden(room, true);
  await isWhole([lastOfCount], "hidden mid-sequence");
  await setHidden(room, false);
  await room.waitForTimeout(300);
  await isWhole([lastOfCount], "shown again");

  // The reveal happens while the tab is hidden: on return the screen shows it whole, without playing it.
  await setHidden(room, true);
  await h.revelar(1);
  await room.waitForTimeout(2500);
  await expect(heading(room)).toHaveText("Lo que encontró la sala");
  await setHidden(room, false);
  await expect(heading(room)).toHaveText("Café 1 era…");
  await isWhole([room.getByText("El Elegante", { exact: true }), room.getByRole("region", { name: "Y la sala dijo" })], "missed while hidden");

  for (const p of [ana, room]) await p.context().close();
});

test("the done screen's heading is fully there the moment it takes the focus", async ({ page, browser }) => {
  const { code, h } = await openCata(page, "Cata con foco");
  const guest = await joinAs(browser, code, "Ana");
  await guest.emulateMedia({ reducedMotion: "no-preference" });
  await h.abrirCafe(1);
  await fillSheet(guest, { words: ["miel"], done: false });
  await guest.evaluate((settledSource) => {
    const settledNow = new Function(`return (${settledSource})`)();
    window.__focused = new Promise((resolve) =>
      document.addEventListener("focusin", (e) => {
        if (/^H\d$/.test(e.target.tagName)) resolve({ text: e.target.textContent, settled: settledNow(e.target) });
      }),
    );
  }, SETTLED.toString());
  await guest.getByRole("button", { name: "Listo" }).click();
  expect(await guest.evaluate(() => window.__focused)).toEqual({ text: "Listo.", settled: true });
  await guest.context().close();
});

test("a phone without signal at the first tap keeps its edits, marked as not counted", async ({ page, browser }) => {
  const { code, h } = await openCata(page, "Cata dormida");
  const ana = await joinAs(browser, code, "Ana");
  const beto = await joinAs(browser, code, "Beto");
  await h.abrirCafe(1);
  for (const phone of [ana, beto]) await expect(heading(phone)).toHaveText("Café 1 de 2");
  // Ana's first word counts; Beto never gets anything through.
  await ana.getByRole("button", { name: "miel" }).click();
  await expect(ana.getByText("Guardado")).toBeVisible();
  for (const phone of [ana, beto]) await phone.context().setOffline(true);
  await fillSheet(ana, { words: ["panela"], text: "Lo escribí sin señal", done: false });
  await fillSheet(beto, { words: ["chocolate"], done: false });
  for (const phone of [ana, beto]) await expect(phone.getByText("Sin conexión, lo guardamos en tu teléfono")).toBeVisible();

  await h.recuento(1);
  for (const phone of [ana, beto]) await phone.context().setOffline(false);

  const own = (phone) => phone.getByRole("region", { name: "Lo que encontraste tú" });
  const grupo = (phone) => phone.getByRole("region", { name: "Lo que encontró el grupo (1 persona)" });
  for (const view of ["al volver la señal", "después de recargar"]) {
    for (const phone of [ana, beto]) await expect(heading(phone), view).toHaveText("Esto encontró la sala");
    await expect(own(ana).getByRole("listitem").filter({ hasText: "miel" }), view).toHaveCount(1);
    await expect(own(ana).getByRole("listitem").filter({ hasText: "panela" }), view).toHaveCount(1);
    await expect(own(ana), view).toContainText("Lo escribí sin señal");
    await expect(own(ana), view).toContainText("Tus últimos cambios no alcanzaron a entrar en el resultado del grupo.");
    await expect(own(beto).getByRole("listitem").filter({ hasText: "chocolate" }), view).toHaveCount(1);
    await expect(own(beto), view).toContainText("No alcanzó a entrar en el resultado del grupo.");
    for (const phone of [ana, beto]) {
      await expect(grupo(phone).getByRole("listitem").filter({ hasText: "miel" }), view).toContainText("1");
      await expect(grupo(phone), view).not.toContainText("panela");
      await expect(grupo(phone), view).not.toContainText("chocolate");
    }
    for (const phone of [ana, beto]) await phone.reload();
  }

  // The reveal keeps them too.
  await h.revelar(1);
  for (const phone of [ana, beto]) await expect(heading(phone)).toHaveText("Café 1 era…");
  await expect(own(ana)).toContainText("Lo escribí sin señal");
  await expect(own(beto).getByRole("listitem").filter({ hasText: "chocolate" })).toHaveCount(1);
  for (const phone of [ana, beto]) await phone.context().close();
});

// The flavour wheel: step 1 of a "rueda" cata.
async function openWheel(page, browser, name) {
  await login(page);
  const cata = await createCata(page, { name, coffees: [ELEGANTE, SORPRESA], vocabulary: "rueda" });
  const h = host(page, cata.id);
  await h.abrir();
  const guest = await joinAs(browser, cata.code, "Ana");
  await h.abrirCafe(1);
  await expect(guest.getByRole("heading", { name: "¿A qué te huele y a qué te sabe?", exact: true })).toBeVisible();
  return { ...cata, h, guest };
}

const tile = (phone, family) => phone.getByRole("button", { name: new RegExp(`^${family}(, \\d+ elegidas?)?$`) });
const cup = (phone, name) => phone.getByRole("img", { name, exact: true });

// What must not move as the guest picks: the tray's height, where "Ahora, un sorbo" sits and how tall the page is.
async function wheelLayout(phone) {
  await phone.evaluate(() => window.scrollTo(0, 0));
  const tray = await phone.locator(".cata-wheel-tray").boundingBox();
  const action = await phone.getByRole("button", { name: "Ahora, un sorbo" }).boundingBox();
  const page = await phone.evaluate(() => document.scrollingElement.scrollHeight);
  return { tray: tray.height, action: { y: action.y, height: action.height }, page };
}

async function tabTo(phone, locator, limit = 80) {
  for (let i = 0; i < limit; i++) {
    if (await locator.evaluate((el) => el === document.activeElement)) return;
    await phone.keyboard.press("Tab");
  }
  throw new Error("Tab never reached the element");
}

test("a guest reaches an outer word in two taps and removes it from the cup", async ({ page, browser }) => {
  const { guest } = await openWheel(page, browser, "Cata de la rueda");
  await expect(guest.getByText("Abre la familia que más se le parezca y toca todo lo que encuentres. No hay respuestas malas.")).toBeVisible();
  await expect(guest.getByText("Basada en la Rueda de Sabores del Catador de Café, SCA y World Coffee Research.")).toBeVisible();
  await expect(guest.getByText("Todavía vacía. Sin afán.")).toBeVisible();
  await expect(guest.getByRole("heading", { name: "Tu taza", exact: true })).toBeVisible();
  const empty = await wheelLayout(guest);

  const afrutado = tile(guest, "Afrutado");
  await expect(afrutado).toHaveAccessibleName("Afrutado");
  await afrutado.click();
  const dialog = guest.getByRole("dialog", { name: "Afrutado" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(dialog.getByRole("heading", { name: "Afrutado", exact: true })).toBeFocused();
  await expect(cup(guest, "Tu taza, vacía")).toBeAttached();

  const mora = dialog.getByRole("button", { name: "Mora", exact: true });
  await expect(mora).toHaveAttribute("aria-pressed", "false");
  await mora.click();
  await expect(mora).toHaveAttribute("aria-pressed", "true");
  await expect(mora).toBeFocused();
  await expect(dialog.getByRole("status")).toHaveText("mora, agregada");
  await dialog.getByRole("button", { name: "Listo", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(afrutado).toBeFocused();
  await expect(afrutado).toHaveAccessibleName("Afrutado, 1 elegida");

  await expect(cup(guest, "Tu taza: mora")).toBeAttached();
  await expect(guest.getByText("Guardado")).toBeVisible();
  expect(await wheelLayout(guest)).toEqual(empty);
  expect((await guest.getByRole("button", { name: "Quitar mora", exact: true }).boundingBox()).height).toBeGreaterThanOrEqual(44);
  await guest.getByRole("button", { name: "Quitar mora", exact: true }).click();
  await expect(cup(guest, "Tu taza, vacía")).toBeAttached();
  await expect(guest.getByRole("status").filter({ hasText: "mora, quitada" })).toHaveCount(1);
  await expect(afrutado).toHaveAccessibleName("Afrutado");
  await expect(guest.getByText("Guardado")).toBeVisible();
  await guest.reload();
  await expect(tile(guest, "Afrutado")).toBeVisible();
  await expect(cup(guest, "Tu taza, vacía")).toBeAttached();
  await guest.context().close();
});

test("the page under the sheet stays put, and is where it was when the sheet closes", async ({ page, browser }) => {
  const { guest } = await openWheel(page, browser, "Cata que no se mueve");
  for (const reducedMotion of ["reduce", "no-preference"]) {
    await guest.emulateMedia({ reducedMotion });
    const otros = tile(guest, "Otros");
    await guest.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const y = await guest.evaluate(() => window.scrollY);
    expect(y, "the page must scroll for this test to mean anything").toBeGreaterThan(0);
    await guest.evaluate(() => window.scrollTo(0, Math.round(window.scrollY / 2)));
    const at = await guest.evaluate(() => window.scrollY);
    const top = async () => (await otros.boundingBox()).y;
    const seen = await top();
    // Opened from the keyboard: Playwright's click may scroll the page itself before it taps.
    await otros.evaluate((el) => el.focus({ preventScroll: true }));
    await guest.keyboard.press("Enter");
    const dialog = guest.getByRole("dialog", { name: "Otros" });
    await expect(dialog).toBeVisible();
    expect(await top(), reducedMotion).toBe(seen);

    // Past the end of the sheet's list, and on the scrim above it, a swipe must not reach the page.
    const body = await dialog.locator(".cata-wheel-sheet-body").boundingBox();
    await guest.mouse.move(body.x + body.width / 2, body.y + body.height / 2);
    for (const dy of [4000, 4000, -4000, -4000]) await guest.mouse.wheel(0, dy);
    await guest.mouse.move(body.x + body.width / 2, 20);
    for (const dy of [-4000, 4000]) await guest.mouse.wheel(0, dy);
    await guest.waitForTimeout(300);
    expect(await top(), reducedMotion).toBe(seen);

    await dialog.getByRole("button", { name: "Listo", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(otros).toBeFocused();
    expect(await guest.evaluate(() => window.scrollY), reducedMotion).toBe(at);
    expect(await top(), reducedMotion).toBe(seen);
  }
});

test("a general answer comes back when its precise one is removed", async ({ page, browser }) => {
  const { guest } = await openWheel(page, browser, "Cata de lo general");
  await tile(guest, "Afrutado").click();
  const dialog = guest.getByRole("dialog", { name: "Afrutado" });
  await dialog.getByRole("button", { name: "Afrutado, en general", exact: true }).click();
  await dialog.getByRole("button", { name: "Mora", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Afrutado, en general", exact: true })).toHaveAttribute("aria-pressed", "true");
  // A tap outside the sheet closes it and changes nothing.
  await guest.mouse.click(20, 20);
  await expect(dialog).toHaveCount(0);
  await expect(cup(guest, "Tu taza: mora")).toBeAttached();
  await expect(guest.getByRole("button", { name: /^Quitar / })).toHaveCount(1);
  await expect(tile(guest, "Afrutado")).toHaveAccessibleName("Afrutado, 1 elegida");

  await guest.getByRole("button", { name: "Quitar mora", exact: true }).click();
  await expect(cup(guest, "Tu taza: afrutado")).toBeAttached();
  await expect(guest.getByRole("button", { name: "Quitar afrutado", exact: true })).toBeVisible();
  await guest.context().close();
});

test("the wheel works from the keyboard alone", async ({ page, browser }) => {
  const { guest } = await openWheel(page, browser, "Cata con teclado");
  const otros = tile(guest, "Otros");
  await tabTo(guest, otros);
  await guest.keyboard.press("Enter");
  const dialog = guest.getByRole("dialog", { name: "Otros" });
  await expect(dialog.getByRole("heading", { name: "Otros", exact: true })).toBeFocused();
  const zorrillo = dialog.getByRole("button", { name: "Zorrillo", exact: true });
  await tabTo(guest, zorrillo);
  await guest.keyboard.press("Space");
  await expect(zorrillo).toHaveAttribute("aria-pressed", "true");
  await expect(zorrillo).toBeFocused();

  // Focus stays inside: from Listo, Tab wraps to the first chip, and Shift+Tab from there back to Listo.
  const listo = dialog.getByRole("button", { name: "Listo", exact: true });
  await listo.focus();
  await guest.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Otros, en general", exact: true })).toBeFocused();
  await guest.keyboard.press("Shift+Tab");
  await expect(listo).toBeFocused();
  // A tap on the sheet's blank space drops the focus, yet Tab still lands inside the sheet.
  await dialog.getByText("Químico", { exact: true }).click();
  await guest.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Otros, en general", exact: true })).toBeFocused();
  // A note is a second line in the chip, read as its description.
  await expect(dialog.getByRole("button", { name: "Fenólico", exact: true })).toHaveAccessibleDescription("como esparadrapo o plástico caliente");

  await guest.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(otros).toBeFocused();
  await expect(cup(guest, "Tu taza: zorrillo")).toBeAttached();
  await guest.context().close();
});

test("forty picks fill the cup, the next is refused, and the step still fits a small phone", async ({ page, browser }) => {
  const { code, guest } = await openWheel(page, browser, "Cata de cuarenta");
  await guest.setViewportSize({ width: 320, height: 568 });
  const words = WHEEL.flatMap((f) => f.groups.flatMap((g) => g.words.map((w) => w.id))).slice(0, MAX_PICKS);
  expect(words).toHaveLength(40);
  expect(words.some((id) => id.startsWith("otros/"))).toBe(false);
  await expect(guest.getByText("Todavía vacía. Sin afán.")).toBeVisible();
  const empty = await wheelLayout(guest);
  const { token } = await guest.evaluate((k) => JSON.parse(localStorage.getItem(k)), `guates.cata.${code}`);
  const saved = await guest.request.put(`/api/cata/${code}/answers/1`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { words, sweetness: null, acidity: null, body: null, liking: null, text: "", done: false },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  await guest.reload();
  await expect(guest.getByRole("button", { name: /^Quitar / })).toHaveCount(40);
  await expect(tile(guest, "Afrutado")).toHaveAccessibleName("Afrutado, 18 elegidas");

  expect(await guest.evaluate(() => document.scrollingElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expect(guest.getByRole("button", { name: "Ahora, un sorbo" })).toBeInViewport();
  expect(await wheelLayout(guest)).toEqual(empty);
  for (const pill of await guest.getByRole("button", { name: /^Quitar / }).all()) expect((await pill.boundingBox()).height).toBeGreaterThanOrEqual(44);

  const statuses = [];
  guest.on("response", (res) => {
    if (res.url().includes("/answers/")) statuses.push(res.status());
  });
  await tile(guest, "Otros").click();
  const dialog = guest.getByRole("dialog", { name: "Otros" });
  const zorrillo = dialog.getByRole("button", { name: "Zorrillo", exact: true });
  await expect(zorrillo).toHaveAttribute("aria-disabled", "true");
  // A real tap still lands on an aria-disabled chip; Playwright's actionability check would otherwise wait forever.
  await zorrillo.click({ force: true });
  await expect(zorrillo).toHaveAttribute("aria-pressed", "false");
  await expect(dialog.getByRole("status")).toHaveText("Ya llevas 40. Quita una para agregar otra.");
  await expect(dialog.locator(".cata-wheel-full")).toHaveText("Ya llevas 40. Quita una para agregar otra.");
  await expect(dialog.locator(".cata-wheel-full")).toBeVisible();
  expect(await guest.evaluate(() => document.scrollingElement.scrollWidth)).toBeLessThanOrEqual(320);
  await guest.waitForTimeout(1000);
  expect(statuses).not.toContain(422);
  await expect(guest.getByRole("button", { name: /^Quitar / })).toHaveCount(40);
  await guest.context().close();
});

test("an old cata still shows its list of words", async ({ page, browser }) => {
  const { code, h } = await openCata(page, "Cata de la lista");
  const guest = await joinAs(browser, code, "Ana");
  await h.abrirCafe(1);
  await expect(guest.getByRole("button", { name: "chocolate", exact: true })).toBeVisible();
  await expect(tile(guest, "Afrutado")).toHaveCount(0);
  await expect(guest.getByText("Toca todo lo que encuentres. No hay respuestas malas.")).toBeVisible();
  await guest.context().close();
});

const CAFE_DE_ORIGEN = "rgb(98, 69, 50)";

test("the phone's reveal shows the families in colour and the guest's own cup", async ({ page, browser }) => {
  await login(page);
  const cata = await createCata(page, { name: "Cata de la rueda revelada", coffees: [ELEGANTE, SORPRESA], vocabulary: "rueda" });
  const h = host(page, cata.id);
  await h.abrir();
  const guests = [await joinAs(browser, cata.code, "Ana"), await joinAs(browser, cata.code, "Beto"), await joinAs(browser, cata.code, "Carla")];
  await h.abrirCafe(1);
  const picks = [["afrutado/bayas/mora"], ["afrutado", "afrutado/bayas/mora", "dulce/azucar-morena/miel"], ["otros/quimico/zorrillo"]];
  for (const [i, guest] of guests.entries()) {
    await expect(heading(guest)).toHaveText("Café 1 de 2");
    const { token } = await guest.evaluate((k) => JSON.parse(localStorage.getItem(k)), `guates.cata.${cata.code}`);
    const saved = await guest.request.put(`/api/cata/${cata.code}/answers/1`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { words: picks[i], sweetness: 3, acidity: null, body: null, liking: 4, text: "", done: false },
    });
    expect(saved.ok(), await saved.text()).toBe(true);
    await guest.reload();
  }
  const beto = guests[1];
  await expect(cup(beto, "Tu taza: mora, miel")).toBeAttached();

  await h.recuento(1);
  await expect(guests[2].getByText("Solo tú encontraste zorrillo.", { exact: true })).toBeVisible();
  await h.revelar(1);
  await expect(heading(beto)).toHaveText("Café 1 era…");
  const grupo = beto.getByRole("region", { name: "Lo que encontró el grupo (3 personas)" });
  const bar = (family) => grupo.locator(".cata-bars > li").filter({ has: beto.getByText(family, { exact: true }) });
  await expect(bar("Afrutado").locator(".cata-bar-count")).toHaveText("2");
  await expect(bar("Afrutado")).toContainText("mora 2");
  await expect(bar("Dulce").locator(".cata-bar-count")).toHaveText("1");
  await expect(bar("Otros").locator(".cata-bar-count")).toHaveText("1");
  await expect(bar("Otros")).toContainText("zorrillo 1");
  // The fill wears the family's colour and keeps the dark border.
  const fill = await bar("Afrutado").locator(".cata-bar > span").evaluate((el) => {
    const s = getComputedStyle(el);
    return { background: s.backgroundColor, border: s.borderTopColor, width: el.getBoundingClientRect().width, track: el.parentElement.getBoundingClientRect().width };
  });
  const afrutado = WHEEL.find((f) => f.id === "afrutado").color;
  const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
  expect(fill.background).toBe(rgb(afrutado));
  expect(fill.border).toBe(CAFE_DE_ORIGEN);
  expect(fill.width / fill.track).toBeCloseTo(2 / 3, 1);
  await expect(grupo.locator(".cata-bar-word")).toHaveText(["Afrutado", "Dulce", "Otros"]);

  const surprises = grupo.locator(".cata-surprises");
  await expect(surprises.getByRole("heading", { name: "Solo una persona encontró…" })).toBeVisible();
  await expect(surprises.getByRole("listitem")).toHaveText(["miel", "zorrillo"]);
  await expect(surprises.locator(".cata-flavour")).toHaveCount(2);
  await expect(grupo).not.toContainText("otros/quimico");

  const own = beto.getByRole("region", { name: "Lo que encontraste tú" });
  await expect(own.getByRole("img", { name: "Tu taza: mora, miel", exact: true })).toBeVisible();
  const ownWords = own.locator(".cata-own-flavours > li");
  await expect(ownWords).toHaveCount(2);
  await expect(ownWords.nth(0)).toHaveText("mora (también lo encontró el grupo)");
  await expect(ownWords.nth(0)).toHaveClass(/is-shared/);
  await expect(ownWords.nth(1)).toHaveText("miel");
  await expect(ownWords.nth(1)).not.toHaveClass(/is-shared/);
  await expect(own).not.toContainText("afrutado");
  for (const pill of await own.locator(".cata-flavour").all()) await expect(pill).toHaveCSS("border-top-color", CAFE_DE_ORIGEN);

  // The second coffee is never revealed: Beto's cup still shows in the summary, without a group to read the vocabulary from.
  await h.abrirCafe(2);
  await expect(heading(beto)).toHaveText("Café 2 de 2");
  const { token } = await beto.evaluate((k) => JSON.parse(localStorage.getItem(k)), `guates.cata.${cata.code}`);
  const second = await beto.request.put(`/api/cata/${cata.code}/answers/2`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { words: ["floral/flores/jazmin"], sweetness: null, acidity: null, body: null, liking: null, text: "", done: false },
  });
  expect(second.ok(), await second.text()).toBe(true);
  await beto.reload();
  await expect(cup(beto, "Tu taza: jazmín")).toBeAttached();

  await h.terminar();
  await expect(heading(beto)).toHaveText("Tu cata");
  const unrevealed = beto.getByRole("article", { name: "Café 2 era…" });
  await expect(unrevealed).toContainText("No alcanzó a revelarse.");
  await expect(unrevealed.getByRole("img", { name: "Tu taza: jazmín", exact: true })).toBeVisible();
  await expect(unrevealed.locator(".cata-own-flavours > li")).toHaveText(["jazmín"]);
  await expect(beto.getByRole("article", { name: "Café 1 era…" }).locator(".cata-own-flavours > li")).toHaveText(["mora (también lo encontró el grupo)", "miel"]);
  await expect(beto.getByText("La palabra de la noche: afrutado, sobre todo mora", { exact: true })).toBeVisible();
  await expect(beto.getByText("Las sorpresas: miel, zorrillo", { exact: true })).toBeVisible();
  for (const guest of guests) await guest.context().close();
});

// Every wheel fill on the room screen keeps the café de origen border, whatever older rule sits on the same element.
async function bordersAreDark(locator) {
  const borders = await locator.evaluateAll((els) => els.map((el) => ({ text: el.textContent, colors: ["Top", "Right", "Bottom", "Left"].map((side) => getComputedStyle(el)[`border${side}Color`]) })));
  expect(borders.length).toBeGreaterThan(0);
  for (const { text, colors } of borders) expect(colors, text).toEqual(Array(4).fill(CAFE_DE_ORIGEN));
}

// Answers a wheel coffee for each phone straight through the API, then reloads the phone so it shows what counted.
async function answerWheel(code, position, phones, picks) {
  for (const [i, phone] of phones.entries()) {
    const { token } = await phone.evaluate((k) => JSON.parse(localStorage.getItem(k)), `guates.cata.${code}`);
    const saved = await phone.request.put(`/api/cata/${code}/answers/${position}`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { words: picks[i], sweetness: 3, acidity: null, body: null, liking: 4, text: "", done: true },
    });
    expect(saved.ok(), await saved.text()).toBe(true);
  }
}

test("the room counts by family and keeps the surprise for its own beat", async ({ page, browser }) => {
  await login(page);
  const cata = await createCata(page, { name: "Cata de la rueda en la sala", coffees: [ELEGANTE, SORPRESA], vocabulary: "rueda" });
  const h = host(page, cata.id);
  await h.abrir();
  const guests = [await joinAs(browser, cata.code, "Ana"), await joinAs(browser, cata.code, "Beto"), await joinAs(browser, cata.code, "Carla")];
  const room = await newScreen(browser);
  await room.goto(`/cata/${cata.code}/pantalla#k=${encodeURIComponent(cata.roomKey)}`);
  await h.abrirCafe(1);
  for (const guest of guests) await expect(heading(guest)).toHaveText("Café 1 de 2");
  await answerWheel(cata.code, 1, guests, [["afrutado/bayas/mora"], ["afrutado", "afrutado/bayas/mora", "dulce/azucar-morena/miel"], ["otros/quimico/zorrillo"]]);
  await expect(room.getByText("3 de 3 listos")).toBeVisible();

  await h.recuento(1);
  await expect(heading(room)).toHaveText("Lo que encontró la sala");
  const families = room.getByRole("list", { name: "Familias de la sala", exact: true });
  await expect(room.getByRole("list", { name: "Palabras de la sala" })).toHaveCount(0);
  await expect(families.locator(".cata-room-bar-family")).toHaveText(["Afrutado", "Dulce", "Otros"]);
  const bar = (family) => families.getByRole("listitem").filter({ has: room.getByText(family, { exact: true }) });
  await expect(bar("Afrutado").locator(".cata-room-bar-count")).toHaveText("2");
  await expect(bar("Afrutado").locator(".cata-room-bar-top")).toHaveText("mora 2");
  await expect(bar("Dulce").locator(".cata-room-bar-count")).toHaveText("1");
  await expect(bar("Otros").locator(".cata-room-bar-count")).toHaveText("1");
  // The surprises wait for their own beat: their words never sit beside a bar.
  await expect(bar("Dulce").locator(".cata-room-bar-top")).toHaveCount(0);
  await expect(bar("Otros").locator(".cata-room-bar-top")).toHaveCount(0);
  await expect(families).not.toContainText("miel");
  await expect(families).not.toContainText("zorrillo");
  const fill = await bar("Afrutado").locator(".cata-room-bar > span").evaluate((el) => ({
    background: getComputedStyle(el).backgroundColor,
    share: el.getBoundingClientRect().width / el.parentElement.getBoundingClientRect().width,
  }));
  const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
  expect(fill.background).toBe(rgb(WHEEL.find((f) => f.id === "afrutado").color));
  expect(fill.share).toBeCloseTo(2 / 3, 1);
  await expect(room.locator(".cata-room-more")).toHaveCount(0);
  const surprise = room.locator(".cata-room-surprise");
  await expect(surprise.getByRole("heading", { name: "Solo una persona encontró…" })).toBeVisible();
  await expect(surprise.getByRole("listitem")).toHaveText(["miel", "zorrillo"]);
  await expect(surprise.locator(".cata-flavour")).toHaveCount(2);
  await bordersAreDark(surprise.locator(".cata-flavour"));
  await bordersAreDark(families.locator(".cata-room-bar > span"));
  await expect(room.locator("body")).not.toContainText("otros/quimico");

  await h.revelar(1);
  await expect(heading(room)).toHaveText("Café 1 era…");
  const said = room.getByRole("region", { name: "Y la sala dijo" }).getByRole("listitem");
  await expect(said).toHaveText(["mora", "miel (también en las notas de Guates)", "zorrillo"]);
  await expect(said.nth(1)).toHaveClass(/is-echoed/);
  await expect(said.nth(0)).not.toHaveClass(/is-echoed/);
  await expect(room.getByRole("region", { name: "Y la sala dijo" }).locator(".cata-flavour")).toHaveCount(3);
  // The echo is a ring in the reveal's ink around the pill, never in place of its dark border.
  await bordersAreDark(said);
  const ring = await said.nth(1).evaluate((el) => ({ style: getComputedStyle(el).outlineStyle, width: getComputedStyle(el).outlineWidth }));
  expect(ring).toEqual({ style: "solid", width: "3px" });
  await expect(said.nth(0)).toHaveCSS("outline-style", "none");

  await room.emulateMedia({ reducedMotion: "no-preference" });
  await terminarDesdeElPanel(page, cata.id);
  const word = room.getByRole("heading", { name: "La palabra de la noche" });
  await expect(word).toBeVisible({ timeout: 10_000 });
  const night = room.locator(".cata-room--finale");
  await expect(night.locator(".cata-flavour")).toHaveText(["Afrutado", "mora"]);
  await expect(night.getByText("sobre todo", { exact: true })).toBeVisible();
  await bordersAreDark(night.locator(".cata-flavour"));
  await expect(room.getByRole("heading", { name: "Las sorpresas" })).toBeVisible({ timeout: 10_000 });
  await expect(room.locator(".cata-room-surprise-cards > li")).toHaveText(["miel", "zorrillo"]);
  await expect(room.locator(".cata-room-surprise-cards .cata-flavour")).toHaveCount(2);
  await expect(room.locator(".cata-room-surprise-cards")).toHaveAttribute("data-size", "large");
  await bordersAreDark(room.locator(".cata-room-surprise-cards .cata-flavour"));
  await expect(room.getByText("Gracias por catar con Guates")).toBeVisible({ timeout: 10_000 });
  await expect(room.getByText("La palabra de la noche: afrutado, sobre todo mora", { exact: true })).toBeVisible();
  for (const guest of guests) await guest.context().close();
  await room.context().close();
});

// The longest two names of each family. Picked by one guest each, most become surprises and leave their bar bare;
// picked by every guest, none can be a surprise and every bar carries both words beside it.
const LONGEST = [
  ["afrutado/frutos-secos/pasas-de-ciruela", "afrutado/frutos-secos/pasas-de-uva"],
  ["floral/flores/manzanilla", "floral/flores/jazmin"],
  ["dulce/azucar-morena/jarabe-de-arce", "dulce/azucar-morena"],
  ["nueces-y-cacao/cacao/chocolate-amargo", "nueces-y-cacao/nueces/avellana"],
  ["especias/especias-marrones/nuez-moscada", "especias/especias-marrones/canela"],
  ["tostado/quemado/marron-tostado", "tostado/tabaco-de-pipa"],
  ["verde-y-vegetal/aceite-de-oliva", "verde-y-vegetal/verde/verde-oscuro"],
  ["acido-y-fermentado/acido/aromaticos-acidos", "acido-y-fermentado/acido/acido-isovalerico"],
  ["otros/papel-y-humedad/carne-o-caldo", "otros/quimico/medicinal"],
];

// Opens a wheel cata, has each guest answer coffee 1 with its own picks and shows the recount on a room screen.
async function wheelRecount(page, browser, name, picks) {
  await login(page);
  const cata = await createCata(page, { name, coffees: [ELEGANTE, SORPRESA], vocabulary: "rueda" });
  const h = host(page, cata.id);
  await h.abrir();
  const guests = [];
  for (let i = 0; i < picks.length; i++) guests.push(await joinAs(browser, cata.code, `Invitado ${i + 1}`));
  const room = await newScreen(browser);
  await room.goto(`/cata/${cata.code}/pantalla#k=${encodeURIComponent(cata.roomKey)}`);
  await h.abrirCafe(1);
  for (const guest of guests) await expect(heading(guest)).toHaveText("Café 1 de 2");
  await answerWheel(cata.code, 1, guests, picks);
  await expect(room.getByText(`${picks.length} de ${picks.length} listos`)).toBeVisible();
  await h.recuento(1);
  await expect(heading(room)).toHaveText("Lo que encontró la sala");
  return { room, guests, families: room.getByRole("list", { name: "Familias de la sala", exact: true }) };
}

async function recountFits(room, families) {
  await expect(families.getByRole("listitem")).toHaveCount(6);
  await expect(room.getByText("y 3 familias más", { exact: true })).toBeVisible();
  await room.evaluate(() => document.fonts.ready);
  const fit = await room.evaluate(() => ({ scroll: document.documentElement.scrollHeight, height: window.innerHeight }));
  expect(fit.scroll).toBeLessThanOrEqual(fit.height);
  await fitsTheScreen(room, ".cata-room--count");
  // Read from across the room: the words beside a family stay at 18 px or more.
  for (const words of await families.locator(".cata-room-bar-top").all()) {
    expect(await words.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(18);
  }
}

test("a wheel recount with nine families fits the room screen without scrolling", async ({ page, browser }) => {
  // Nine guests, one family each: the first families' words are surprises, so only the later bars carry words.
  const { room, guests, families } = await wheelRecount(page, browser, "Cata de nueve familias", LONGEST);
  await expect(families.locator(".cata-room-bar-top")).not.toHaveCount(0);
  await recountFits(room, families);
  for (const guest of guests) await guest.context().close();
  await room.context().close();
});

test("a wheel recount with two long words beside every family still fits the room screen", async ({ page, browser }) => {
  // Three guests pick all eighteen words, so nothing is a surprise and every bar shown carries its two longest words.
  const all = LONGEST.flat();
  const { room, guests, families } = await wheelRecount(page, browser, "Cata de nueve familias llenas", [all, all, all]);
  await expect(room.locator(".cata-room-surprise")).toHaveCount(0);
  const words = families.locator(".cata-room-bar-top");
  await expect(words).toHaveCount(6);
  for (const line of await words.allTextContents()) expect(line).toMatch(/^[^,]+ 3, [^,]+ 3$/);
  await recountFits(room, families);
  for (const guest of guests) await guest.context().close();
  await room.context().close();
});

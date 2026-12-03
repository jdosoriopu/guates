import { test, expect } from "@playwright/test";
import { FERIA_ID } from "./helpers.js";
import { OWNER, login, createCata, host, join, joinAs, newPhone } from "./cata-helpers.js";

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
  for (const line of [
    "Qué tan dulce se siente, sin azúcar.",
    "Ese brillo fresco, como el de una fruta.",
    "Qué tan pesado se siente en la boca: como agua o como leche.",
  ]) {
    await expect(guest.getByText(line)).toBeVisible();
  }

  const listo = guest.getByRole("button", { name: "Listo" });
  await expect(listo).toBeDisabled();
  const chocolate = guest.getByRole("button", { name: "chocolate" });
  await chocolate.click();
  await expect(chocolate).toHaveAttribute("aria-pressed", "true");
  const dulzor = guest.getByRole("radiogroup", { name: "Dulzor" }).getByRole("radio", { name: "4", exact: true });
  await dulzor.click();
  const gusto = guest.getByRole("radiogroup", { name: "¿Qué tanto te gustó?" }).getByRole("radio", { name: "5", exact: true });
  await gusto.click();
  await guest.getByLabel("Tus palabras (opcional)").fill("Me recordó a un postre");
  await expect(guest.getByText("Guardado")).toBeVisible();

  await guest.reload();
  await expect(heading(guest)).toHaveText("Café 1 de 2");
  await expect(chocolate).toHaveAttribute("aria-pressed", "true");
  await expect(dulzor).toHaveAttribute("aria-checked", "true");
  await expect(gusto).toHaveAttribute("aria-checked", "true");
  await expect(guest.getByLabel("Tus palabras (opcional)")).toHaveValue("Me recordó a un postre");

  await listo.click();
  await expect(guest.getByText("Listo. Puedes cambiar tus respuestas hasta que revelemos el café.")).toBeVisible();

  await h.revelar(1);
  await expect(heading(guest)).toHaveText("Café 1 era…");
  const main = guest.locator("main");
  await expect(main).toContainText("El Elegante");
  await expect(main).toContainText("Geisha Feria");
  const grupo = guest.getByRole("region", { name: "Lo que encontró el grupo (1 persona)" });
  await expect(grupo.getByRole("listitem").filter({ hasText: "chocolate" })).toContainText("1");
  await expect(guest.getByRole("region", { name: "Lo que encuentra Guates" })).toContainText("Jazmín y miel");
  await expect(guest.getByRole("region", { name: "Lo que encontraste tú" })).toContainText("Me recordó a un postre");

  await h.abrirCafe(2);
  await expect(heading(guest)).toHaveText("Café 2 de 2");
  await expect(guest.locator('[aria-pressed="true"]')).toHaveCount(0);
  await expect(guest.locator('[aria-checked="true"]')).toHaveCount(0);

  await h.terminar();
  await expect(heading(guest)).toHaveText("Tu cata");
  await expect(main).toContainText("El Elegante");
  await expect(main).toContainText("Lote sorpresa");
  await expect(guest.getByRole("article", { name: "Café 2 era…" })).toContainText("Nadie alcanzó a anotar este café.");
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
  await h.revelar(1);
  await h.terminar();
  await guest.context().setOffline(false);

  await expect(heading(guest)).toHaveText("Tu cata");
  const first = guest.getByRole("article", { name: "Café 1 era…" });
  await expect(first.getByRole("region", { name: "Lo que encontraste tú" })).toContainText("miel");
  await expect(first).toContainText("No alcanzó a entrar en el resultado del grupo");
  await expect(guest.getByRole("article", { name: "Café 2 era…" })).toContainText("No alcanzó a revelarse");
  await guest.context().close();
});

test("a removed guest is told and can come back", async ({ page, browser }) => {
  const { id, code, h } = await openCata(page, "Cata con salida");
  const guest = await joinAs(browser, code, "Ana");
  await h.abrirCafe(1);
  await expect(heading(guest)).toHaveText("Café 1 de 2");
  await guest.getByRole("button", { name: "miel" }).click();
  await guest.getByLabel("Tus palabras (opcional)").fill("Sabe a panal");
  await guest.getByRole("button", { name: "Listo" }).click();
  await expect(guest.getByText("Guardado")).toBeVisible();

  const detail = await (await page.request.get(`/api/equipo/catas/${id}`)).json();
  const ana = detail.guests.find((g) => g.name === "Ana");
  expect((await page.request.delete(`/api/equipo/catas/${id}/invitados/${ana.id}`)).status()).toBe(204);

  await expect(guest.getByText("Ya no estás en esta cata. Si fue un error, vuelve a entrar con tu nombre.")).toBeVisible();
  await guest.getByLabel("Tu nombre", { exact: true }).fill("Beto");
  await guest.getByRole("button", { name: "Entrar" }).click();
  await expect(heading(guest)).toHaveText("Café 1 de 2");
  await expect(guest.locator('[aria-pressed="true"]')).toHaveCount(0);
  await expect(guest.getByLabel("Tus palabras (opcional)")).toHaveValue("");
  await expect(guest.getByRole("button", { name: "Listo" })).toBeDisabled();
  await expect(guest.getByText("Listo. Puedes cambiar tus respuestas")).toHaveCount(0);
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
  await ana.getByRole("button", { name: "chocolate" }).click();
  await ana.getByRole("button", { name: "Listo" }).click();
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

test("a full reveal fits the room screen without scrolling", async ({ page, browser }) => {
  await login(page);
  const words = Array.from({ length: 24 }, (_, i) => `fruta roja muy madura ${String(i + 1).padStart(2, "0")}`);
  const notes = "Notas de Guates al límite: ".padEnd(280, " jazmín, miel de caña, mandarina y un final largo de cacao");
  const longName = "Nombre de catación tan largo como lo permite la ficha ".padEnd(60, "x");
  const created = await (await page.request.post("/api/equipo/catas", { data: { name: "Cata completa" } })).json();
  const saved = await page.request.put(`/api/equipo/catas/${created.id}`, {
    data: {
      name: "Cata completa".padEnd(80, " de la sabana"),
      date: null,
      place: null,
      words,
      coffees: [
        { ...ELEGANTE, name: longName, guatesNotes: notes },
        { source: "otro", name: longName, guatesNotes: notes },
      ],
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  const h = host(page, created.id);
  await h.abrir();

  const ana = await joinAs(browser, created.code, "Ana");
  const room = await newScreen(browser);
  await room.goto(`/cata/${created.code}/pantalla#k=${encodeURIComponent(created.roomKey)}`);

  for (const position of [1, 2]) {
    await h.abrirCafe(position);
    await expect(heading(ana)).toHaveText(`Café ${position} de 2`);
    for (const word of words) await ana.getByRole("button", { name: word, exact: true }).click();
    for (const scale of ["Dulzor", "Acidez", "Cuerpo", "¿Qué tanto te gustó?"]) {
      await ana.getByRole("radiogroup", { name: scale }).getByRole("radio", { name: "4", exact: true }).click();
    }
    await ana.getByRole("button", { name: "Listo" }).click();
    await expect(ana.getByText("Guardado")).toBeVisible();
    await expect(room.getByText("1 de 1 listos")).toBeVisible();

    await h.revelar(position);
    await expect(heading(room)).toHaveText(`Café ${position} era…`);
    await expect(room.getByText("y 16 palabras más")).toBeVisible();
    await expect(room.getByRole("region", { name: "Lo que encuentra Guates" })).toBeVisible();
    await room.waitForTimeout(500);
    const fit = await room.evaluate(() => {
      const card = document.querySelector(".cata-reveal").getBoundingClientRect();
      return { scroll: document.documentElement.scrollHeight, height: window.innerHeight, width: window.innerWidth, card: { top: card.top, left: card.left, bottom: card.bottom, right: card.right } };
    });
    expect(fit.scroll).toBeLessThanOrEqual(fit.height);
    expect(fit.card.top).toBeGreaterThanOrEqual(0);
    expect(fit.card.left).toBeGreaterThanOrEqual(0);
    expect(fit.card.bottom).toBeLessThanOrEqual(fit.height);
    expect(fit.card.right).toBeLessThanOrEqual(fit.width);
  }
  await ana.context().close();
  await room.context().close();
});

const group = (page, name) => page.getByRole("group", { name, exact: true });

test("the host sets up and runs a cata from the dashboard", async ({ page, browser }) => {
  await login(page);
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
  await ana.getByRole("button", { name: "chocolate" }).click();
  await ana.getByLabel("Tus palabras (opcional)").fill("Me supo a postre de la abuela");
  await ana.getByRole("button", { name: "Listo" }).click();
  await expect(page.getByText("1 de 1 listos")).toBeVisible();

  await page.getByRole("button", { name: "Revelar" }).click();
  await expect(page.getByRole("region", { name: "Lo que encontró el grupo (1 persona)" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Café 1 era…" })).toContainText("Jazmín y miel");
  await expect(heading(room)).toHaveText("Café 1 era…");
  await expect(room.locator("main")).toContainText("Geisha Feria");
  await roomHidesSecrets("Lote sorpresa", "Perezoso");
  await expect(page.getByRole("button", { name: "Abrir café 2" })).toBeVisible();

  await page.getByRole("button", { name: "Abrir café 2" }).click();
  await expect(heading(room)).toHaveText("Café 2 de 2");
  await roomHidesSecrets("Lote sorpresa", "Perezoso");
  await page.getByRole("button", { name: "Revelar" }).click();
  await expect(page.getByText("Nadie ha anotado este café todavía. ¿Revelarlo de todos modos?")).toBeVisible();
  await page.getByRole("button", { name: "Sí, revelarlo" }).click();
  await expect(page.getByRole("article", { name: "Café 2 era…" })).toBeVisible();

  await page.getByRole("button", { name: "Terminar la cata" }).click();
  await expect(page.getByText("¿Terminar la cata? Los cafés sin revelar se mostrarán sin resultado del grupo.")).toBeVisible();
  await page.getByRole("button", { name: "Sí, terminarla" }).click();
  await expect(page.getByText("Terminada", { exact: true })).toBeVisible();
  await expect(page.getByRole("article", { name: "Café 1 era…" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Café 2 era…" })).toBeVisible();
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
  const created = await (await page.request.post("/api/equipo/catas", { data: { name: "Cata lenta" } })).json();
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

// Every /api/cata/ response is tagged with the phase in which it arrived; its body read is kept as a promise
// and awaited before any check on that phase, so a slow or failed read cannot slip past.
function recordCata(page, phase) {
  const responses = [];
  const requests = [];
  page.on("request", (req) => requests.push(req.url()));
  page.on("response", (res) => {
    const url = new URL(res.url());
    if (!url.pathname.startsWith("/api/cata/")) return;
    const read = res.status() === 204 ? Promise.resolve({ body: "" }) : res.text().then((body) => ({ body }), (error) => ({ error }));
    responses.push({ phase: phase.now, status: res.status(), path: url.pathname, read });
  });
  return {
    requests,
    async bodies(...phases) {
      const picked = responses.filter((r) => phases.length === 0 || phases.includes(r.phase));
      const read = await Promise.all(picked.map(async (r) => ({ ...r, ...(await r.read) })));
      for (const r of read) expect(r.error, `${r.status} ${r.path}`).toBeUndefined();
      return read;
    },
  };
}

async function expectBlind(recorder, phase, feed, secrets) {
  const bodies = await recorder.bodies(phase);
  expect(bodies.filter((r) => r.status === 200 && r.path.endsWith(feed)).length, `200 ${feed} bodies in ${phase}`).toBeGreaterThan(0);
  const all = bodies.map((r) => r.body).join("\n");
  for (const secret of secrets) expect(all, `${secret} in ${phase}`).not.toContain(secret);
}

const bar = (page, word) =>
  page.getByRole("region", { name: /^Lo que encontró el grupo/ }).getByRole("listitem").filter({ hasText: word });

test("one host, two guests, a late guest and the room screen", async ({ page, browser }) => {
  const ANA_TEXT = "Como un bocadillo con queso";
  const BETO_TEXT = "Sabe a la finca de mi abuelo";
  const COFFEE_1 = ['"identity"', "Geisha", "el_elegante", "Jazmín"];
  const COFFEE_2 = ["Lote sorpresa", "perezoso"];
  const phase = { now: "before" };

  const { code, roomKey, h } = await openCata(page, "Cata de la noche");
  const ana = await newPhone(browser);
  const room = await newScreen(browser);
  const anaLog = recordCata(ana, phase);
  const roomLog = recordCata(room, phase);
  await join(ana, code, "Ana");
  const beto = await joinAs(browser, code, "Beto");
  await room.goto(`/cata/${code}/pantalla#k=${encodeURIComponent(roomKey)}`);
  await expect(heading(room)).toHaveText("Cata de la noche");

  await h.abrirCafe(1);
  for (const phone of [ana, beto]) await expect(heading(phone)).toHaveText("Café 1 de 2");
  await ana.getByRole("button", { name: "chocolate" }).click();
  await ana.getByRole("button", { name: "miel" }).click();
  await ana.getByLabel("Tus palabras (opcional)").fill(ANA_TEXT);
  await ana.getByRole("button", { name: "Listo" }).click();
  await beto.getByRole("button", { name: "chocolate" }).click();
  await beto.getByLabel("Tus palabras (opcional)").fill(BETO_TEXT);
  await beto.getByRole("button", { name: "Listo" }).click();
  await expect(room.getByText("2 de 2 listos")).toBeVisible();

  await expectBlind(anaLog, "before", "/state", [...COFFEE_1, ...COFFEE_2]);
  await expectBlind(roomLog, "before", "/room", [...COFFEE_1, ...COFFEE_2]);

  phase.now = "between";
  await h.revelar(1);
  for (const screen of [ana, beto, room]) {
    await expect(heading(screen)).toHaveText("Café 1 era…");
    await expect(bar(screen, "chocolate")).toContainText("2");
    await expect(bar(screen, "miel")).toContainText("1");
  }
  await expect(ana.locator("body")).not.toContainText(BETO_TEXT);
  await expect(beto.getByRole("region", { name: "Lo que encontraste tú" })).toContainText(BETO_TEXT);
  for (const name of ["Ana", "Beto"]) await expect(room.locator("body")).not.toContainText(name);

  const carla = await newPhone(browser);
  await carla.goto(`/cata/${code}`);
  await carla.getByLabel("Tu nombre", { exact: true }).fill("Carla");
  await carla.getByRole("button", { name: "Entrar" }).click();
  await expect(heading(carla)).toHaveText("Café 1 era…");
  await expect(carla.getByRole("region", { name: "Lo que encontraste tú" })).toContainText("No alcanzaste a probarlo");

  await h.abrirCafe(2);
  for (const phone of [ana, beto, carla]) await expect(heading(phone)).toHaveText("Café 2 de 2");
  await expect(heading(room)).toHaveText("Café 2 de 2");

  await ana.getByRole("button", { name: "caramelo" }).click();
  await ana.getByRole("button", { name: "Listo" }).click();
  await expect(room.getByText("1 de 3 listos")).toBeVisible();

  await beto.context().setOffline(true);
  await beto.getByRole("button", { name: "panela" }).click();
  await expect(beto.getByText("Sin conexión, lo guardamos en tu teléfono")).toBeVisible();

  await expectBlind(anaLog, "between", "/state", COFFEE_2);
  await expectBlind(roomLog, "between", "/room", COFFEE_2);
  // The recorder really sees the bodies: coffee 1's identity arrived once it was revealed.
  expect((await anaLog.bodies("between")).map((r) => r.body).join("\n")).toContain("Geisha");

  phase.now = "after";
  await h.revelar(2);
  await h.terminar();
  await beto.context().setOffline(false);

  for (const phone of [ana, beto, carla]) await expect(heading(phone)).toHaveText("Tu cata");
  const second = beto.getByRole("article", { name: "Café 2 era…" });
  await expect(second.getByRole("region", { name: "Lo que encontraste tú" })).toContainText("panela");
  await expect(second).toContainText("No alcanzó a entrar en el resultado del grupo");
  const secondGroup = second.getByRole("region", { name: "Lo que encontró el grupo (1 persona)" });
  await expect(secondGroup).toContainText("caramelo");
  await expect(secondGroup).not.toContainText("panela");

  await ana.reload();
  await expect(heading(ana)).toHaveText("Tu cata");
  await expect(ana.getByRole("article", { name: "Café 1 era…" })).toContainText("Geisha Feria");
  await expect(ana.getByRole("article", { name: "Café 2 era…" })).toContainText("caramelo");

  const anaBodies = (await anaLog.bodies()).map((r) => r.body).join("\n");
  expect(anaBodies).toContain(ANA_TEXT);
  expect(anaBodies).not.toContain(BETO_TEXT);
  const roomBodies = (await roomLog.bodies()).map((r) => r.body).join("\n");
  for (const secret of ["Ana", "Beto", ANA_TEXT, BETO_TEXT]) expect(roomBodies, secret).not.toContain(secret);
  expect(roomLog.requests.length).toBeGreaterThan(0);
  for (const url of roomLog.requests) expect(new URL(url).searchParams.has("k"), url).toBe(false);

  for (const p of [ana, beto, carla, room]) await p.context().close();
});

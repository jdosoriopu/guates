import { test, expect } from "@playwright/test";
import { OWNER, login, createCata, host, joinAs } from "./cata-helpers.js";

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

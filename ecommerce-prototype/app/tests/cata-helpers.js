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

export async function createCata(page, { name, coffees }) {
  const created = await call(page, "POST", "", { name });
  await call(page, "PUT", `/${created.id}`, { name, date: null, place: null, words: created.words, coffees });
  return { id: created.id, code: created.code, roomKey: created.roomKey };
}

export function host(page, id) {
  return {
    abrir: () => call(page, "POST", `/${id}/abrir`),
    abrirCafe: (position) => call(page, "POST", `/${id}/cafes/${position}/abrir`),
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

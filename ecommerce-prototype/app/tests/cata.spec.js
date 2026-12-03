import { test, expect } from "@playwright/test";
import { FERIA_ID } from "./helpers.js";
import { OWNER, login, createCata, host, joinAs, newPhone } from "./cata-helpers.js";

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

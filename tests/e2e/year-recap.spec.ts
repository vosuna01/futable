import { test, expect } from "@playwright/test";

test("la tarjeta de Inicio abre el resumen del año y se recorre hasta el final", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Explorar demostración" }).click();
  await page.getByRole("button", { name: /Ver tu 2026 en FutABLE/ }).click();
  const recap = page.getByRole("dialog", { name: "Tu 2026 en FutABLE" });
  await expect(recap).toBeVisible();
  await expect(recap).toContainText("Tu 2026, Álvaro.");
  await expect(recap).toContainText("partidas jugadas");
  const next = recap.getByRole("button", { name: "Siguiente" });
  const seen: string[] = [];
  while (await next.isEnabled()) {
    seen.push(await recap.locator(".yr-slide").innerText());
    await next.click();
  }
  const all = seen.join("\n");
  expect(all).toContain("TU PAREJA IDEAL");
  expect(all).toContain("TU NÉMESIS");
  expect(all).toContain("¡ZAPATERO!");
  expect(all).toContain("Rey del zapatero");
  await expect(recap).toContainText("¡Gracias por este año!");
  await expect(
    recap.getByRole("button", { name: "Compartir mi resumen" }),
  ).toBeVisible();
  await recap.getByRole("button", { name: "Verlo otra vez" }).click();
  await expect(recap).toContainText("Tu 2026, Álvaro.");
  await page.keyboard.press("Escape");
  await expect(recap).toBeHidden();
});

import { test, expect, type Page } from "@playwright/test";
/** El acceso al directo: tarjeta en Inicio, barra lateral o botón Jugar. */
async function irADirecto(page: Page) {
  const card = page.locator(".live-entry");
  if (await card.count()) return card.click();
  await page
    .locator(".bottom-nav")
    .getByRole("button", { name: "Ir a la partida en directo" })
    .or(
      page
        .locator(".sidebar")
        .getByRole("button", { name: "Partida en directo" }),
    )
    .filter({ visible: true })
    .first()
    .click();
}

// The opening lineup is random; these tests rely on arrival order.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (window as { __futableArrivalLineup?: boolean }).__futableArrivalLineup =
      true;
  });
});
const names = [
  "Álvaro Martín",
  "Dani Romero",
  "Pablo Sánchez",
  "Miguel Torres",
  "Javi López",
];
const madrid = ".tablet-team.red";
const barca = ".tablet-team.blue";

/** Opens the demo straight on `/?tablet` and signs five players up from the wall. */
async function openTablet(page: Page) {
  await page.goto("/?tablet");
  await page.getByRole("button", { name: "Explorar demostración" }).click();
  await expect(page.getByText("No hay partida en directo.")).toBeVisible();
  await page.getByRole("button", { name: "Apuntar", exact: true }).click();
  for (const name of names)
    await page.getByRole("dialog").getByRole("button", { name }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Apuntar a / })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
}

test("sustituye jugadores, conserva al rival y vuelve a guardar resultados", async ({
  page,
}) => {
  await openTablet(page);
  await page.getByRole("button", { name: /Partidas a .* goles/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "5", exact: true })
    .click();
  await page.getByRole("button", { name: "Empezar partida" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Empezar", exact: true })
    .click();
  await page.getByLabel(`Gol de ${names[0]}`, { exact: true }).click();
  await page.getByLabel("Cambiar jugadores de Madrid").click();
  const dialog = page.getByRole("dialog");
  const defender = dialog.getByRole("combobox", {
    name: "Defensa",
    exact: true,
  });
  const incoming = { label: `${names[4]} · En la cola` };
  await defender.selectOption(incoming);
  // The other team cannot be selected and a player cannot occupy both posts.
  await expect(defender).not.toContainText(names[2]);
  await expect(defender).not.toContainText(names[3]);
  await expect(dialog.getByText(/El marcador vuelve a 0–0/)).toBeVisible();
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(page.getByLabel("Goles Madrid")).toHaveText("1");
  await page.getByLabel("Cambiar jugadores de Madrid").click();
  await dialog
    .getByRole("combobox", { name: "Defensa", exact: true })
    .selectOption(incoming);
  await dialog.getByRole("button", { name: "Guardar pareja" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(`${madrid} .tablet-scorer`).first()).toContainText(
    names[4],
  );
  await expect(page.locator(`${madrid} .tablet-scorer`).nth(1)).toContainText(
    names[1],
  );
  await expect(page.locator(barca)).toContainText(names[2]);
  await expect(page.locator(barca)).toContainText(names[3]);
  await expect(page.getByLabel("Goles Madrid")).toHaveText("0");
  await expect(page.locator(".tablet-queue")).toContainText(names[0]);
  await expect(page.locator(".tablet-queue")).not.toContainText(names[4]);
  await expect(
    page.getByRole("button", { name: /Partidas a 5 goles/ }),
  ).toBeVisible();
  await page.getByLabel(`Gol de ${names[4]}`, { exact: true }).click();
  await page.getByRole("button", { name: "Gana Madrid", exact: true }).click();
  await dialog.getByRole("button", { name: "Guardar resultado" }).click();
  await expect(page.getByLabel("Goles Madrid")).toHaveText("0");
  await expect(page.locator(madrid)).toContainText(names[4]);
  await expect(
    page.getByRole("button", { name: /Partidas a 5 goles/ }),
  ).toBeVisible();
});

test("los nombres al fichar tienen contraste y la tablet cabe en pantallas pequeñas", async ({
  page,
}) => {
  await page.setViewportSize({ width: 853, height: 533 });
  await openTablet(page);
  await page.getByRole("button", { name: "Apuntar", exact: true }).click();
  const button = page
    .getByRole("dialog")
    .locator(".live-picker button")
    .first();
  const ratio = await button.evaluate((el) => {
    const linear = (c: number) => {
      const n = c / 255;
      return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (color: string) => {
      const rgb = color
        .match(/[\d.]+/g)!
        .slice(0, 3)
        .map(Number)
        .map(linear);
      return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    };
    const style = getComputedStyle(el),
      fg = luminance(style.color),
      bg = luminance(style.backgroundColor);
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
  });
  expect(ratio).toBeGreaterThanOrEqual(4.5);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cerrar", exact: true })
    .click();
  await page.getByRole("button", { name: "Empezar partida" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Empezar", exact: true })
    .click();
  for (const size of [
    { width: 853, height: 533 },
    { width: 1024, height: 600 },
    { width: 600, height: 1024 },
  ]) {
    await page.setViewportSize(size);
    await expect(
      page.getByLabel("Cambiar jugadores de Madrid"),
    ).toBeInViewport();
    await expect(
      page.getByRole("button", { name: "Gana Barça", exact: true }),
    ).toBeInViewport();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});

test("la tablet lleva una partida entera: goleadores, puestos, cola y resultado", async ({
  page,
}) => {
  await openTablet(page);
  const queue = page.locator(".tablet-queue");
  await expect(queue).toContainText("5 esperando");

  // The second waiting pair agrees to swap before anyone steps in.
  await page.getByLabel("Cambiar puestos de la pareja 2").click();
  await page.getByRole("button", { name: "Empezar partida" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Barça · Defensa")).toContainText(names[3]);
  await expect(dialog.getByLabel("Barça · Delantero")).toContainText(names[2]);
  await dialog.getByRole("button", { name: "Empezar", exact: true }).click();
  await expect(page.locator(madrid)).toContainText(names[0]);

  // Goals per player, then one taken back from that player.
  await page.getByLabel(`Gol de ${names[0]}`, { exact: true }).click();
  await page.getByLabel(`Gol de ${names[0]}`, { exact: true }).click();
  await expect(page.getByLabel("Goles Madrid")).toHaveText("2");
  await expect(page.locator(madrid)).toContainText("⚽ 2");
  await page.getByLabel(`Quitar gol de ${names[0]}`).click();
  await expect(page.getByLabel("Goles Madrid")).toHaveText("1");
  // A goal for the team without naming anyone.
  await page.getByRole("button", { name: "Gol Madrid" }).click();
  await expect(page.getByLabel("Goles Madrid")).toHaveText("2");

  // Swap defender and forward with one tap.
  const madridPosts = page.locator(`${madrid} .tablet-scorer`);
  await expect(madridPosts.first()).toContainText(names[0]);
  await page
    .locator(madrid)
    .getByRole("button", { name: "Intercambiar defensa y delantero" })
    .click();
  await expect(madridPosts.first()).toContainText(names[1]);
  // The scorer keeps their goal after moving.
  await expect(madridPosts.nth(1)).toContainText("⚽ 1");

  // The one waiting alone is told to attack: the loser who returns defends.
  await expect(queue).toContainText(names[4]);
  await page.getByLabel("Cambiar puestos de la pareja 1").click();

  await page.getByRole("button", { name: "Gana Madrid" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Guardar resultado" })
    .click();
  await expect(page.getByLabel("Goles Madrid")).toHaveText("0");
  const barcaPosts = page.locator(`${barca} .tablet-scorer`);
  await expect(barcaPosts.nth(1)).toContainText(names[4]);
  await expect(barcaPosts.first()).not.toContainText(names[4]);

  // Undo brings back the board and the queue.
  await page.getByRole("button", { name: "Deshacer último resultado" }).click();
  await expect(page.getByLabel("Goles Madrid")).toHaveText("2");
  await expect(queue).toContainText(names[4]);
});

test("se abre y se cierra desde la partida en directo", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explorar demostración" }).click();
  await irADirecto(page);
  await page.getByRole("button", { name: "Modo tablet de pared" }).click();
  await expect(page).toHaveURL(/\?tablet$/);
  await expect(page.locator(".tablet")).toBeVisible();
  await page.getByLabel("Salir del modo tablet").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".live-match")).toBeVisible();
});

test("elige a cuántos goles se juega y avisa cuando un equipo llega", async ({
  page,
}) => {
  await openTablet(page);
  await page.getByRole("button", { name: "Empezar partida" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Empezar", exact: true })
    .click();
  await page.getByRole("button", { name: /Partidas a \d+ goles/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "2", exact: true })
    .click();
  const target = page.getByRole("button", { name: /Partidas a 2 goles/ });
  await expect(target).toContainText("A 2 goles");
  const madridWin = page.getByRole("button", { name: "Gana Madrid" });
  await expect(madridWin).not.toHaveClass(/ready/);
  await page.getByRole("button", { name: "Gol Madrid" }).click();
  await page.getByRole("button", { name: "Gol Madrid" }).click();
  await expect(page.getByLabel("Goles Madrid")).toHaveText("2");
  await expect(madridWin).toHaveClass(/ready/);
  // Reaching the target opens the end screen; the choice lasts for the next matches.
  const end = page.getByRole("dialog", { name: "Fin de partida" });
  await expect(end).toContainText("Gana Madrid");
  await end.getByRole("button", { name: "Confirmar" }).click();
  await expect(end).not.toBeVisible();
  await expect(page.getByLabel("Goles Madrid")).toHaveText("0");
  await expect(target).toContainText("A 2 goles");
});

test("celebra cada gol con la cara de quien marca y al final pide confirmar o volver atrás", async ({
  page,
}) => {
  await openTablet(page);
  await page.getByRole("button", { name: "Empezar partida" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Empezar", exact: true })
    .click();
  await page.getByRole("button", { name: /Partidas a \d+ goles/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "2", exact: true })
    .click();
  // A goal credited to a player shows that player in the celebration.
  await page.getByLabel(`Gol de ${names[0]}`, { exact: true }).click();
  const cheer = page.locator(".tablet-cheer");
  // Both details must belong to the same short-lived celebration.
  await expect(cheer).toContainText(new RegExp(`¡GOOOL!.*${names[0]}`, "s"));
  await expect(cheer).not.toBeVisible({ timeout: 5000 });
  // The winning goal opens the end screen with the winners and the score.
  await page.getByLabel(`Gol de ${names[0]}`, { exact: true }).click();
  const end = page.getByRole("dialog", { name: "Fin de partida" });
  await expect(end).toContainText("Gana Madrid");
  await expect(end).toContainText(names[0]);
  await expect(end.getByLabel("Resultado")).toContainText("2");
  // A double press: going back removes that last goal and keeps playing.
  await end.getByRole("button", { name: "Volver atrás" }).click();
  await expect(end).not.toBeVisible();
  await expect(page.getByLabel("Goles Madrid")).toHaveText("1");
  await page.getByRole("button", { name: "Gol Madrid" }).click();
  await end.getByRole("button", { name: "Confirmar" }).click();
  await expect(end).not.toBeVisible();
  await expect(page.getByLabel("Goles Madrid")).toHaveText("0");
});

test("suena al marcar un gol y otra vez al terminar la partida, y se puede silenciar", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { sounds: string[] };
    w.sounds = [];
    window.addEventListener("futable-sound", (e) =>
      w.sounds.push((e as CustomEvent<string>).detail),
    );
  });
  const sounds = () =>
    page.evaluate(() => (window as unknown as { sounds: string[] }).sounds);
  await openTablet(page);
  await page.getByRole("button", { name: "Empezar partida" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Empezar", exact: true })
    .click();
  await page.getByRole("button", { name: /Partidas a \d+ goles/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "2", exact: true })
    .click();
  // A normal goal plays the goal sound.
  await page.getByLabel(`Gol de ${names[0]}`, { exact: true }).click();
  await expect.poll(sounds).toEqual(["goal"]);
  // Muting is remembered on the tablet (the sound is still asked for, but silent).
  await page.getByRole("button", { name: "Silenciar sonidos" }).click();
  await expect(
    page.getByRole("button", { name: "Activar sonidos" }),
  ).toBeVisible();
  // The winning goal plays the end-of-match sound instead of the goal one.
  await page.getByLabel(`Gol de ${names[0]}`, { exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Fin de partida" }),
  ).toBeVisible();
  await expect.poll(sounds).toEqual(["goal", "final"]);
  await page.reload();
  await page.getByRole("button", { name: "Explorar demostración" }).click();
  await expect(
    page.getByRole("button", { name: "Activar sonidos" }),
  ).toBeVisible();
});

test("celebra el doblete con x2 y humilla al perdedor que no marca (zapatero)", async ({
  page,
}) => {
  await openTablet(page);
  await page.getByRole("button", { name: "Empezar partida" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Empezar", exact: true })
    .click();
  await page.getByRole("button", { name: /Partidas a \d+ goles/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "3", exact: true })
    .click();
  const cheer = page.locator(".tablet-cheer");
  await page.getByLabel(`Gol de ${names[0]}`, { exact: true }).click();
  await expect(cheer).toContainText("¡GOOOL!");
  await expect(cheer.locator(".tablet-cheer-multi")).toHaveCount(0);
  // The same scorer again: doblete with an x2 badge.
  await page.getByLabel(`Gol de ${names[0]}`, { exact: true }).click();
  await expect(cheer).toContainText("¡DOBLETE!");
  await expect(cheer.locator(".tablet-cheer-multi")).toHaveText("x2 seguidos");
  // Third in a row wins 3-0: the end screen mocks the losers.
  await page.getByLabel(`Gol de ${names[0]}`, { exact: true }).click();
  const end = page.getByRole("dialog", { name: "Fin de partida" });
  const losers = end.getByLabel("Pierde Barça");
  await expect(losers).toContainText("¡ZAPATERO!");
  await expect(losers).toContainText("por debajo de la mesa");
  await expect(end).toContainText("botón de gol");
});

test("juega una serie al mejor de 3 con los mismos cuatro y celebra al ganador", async ({
  page,
}) => {
  await openTablet(page);
  await page.getByRole("button", { name: "Empezar partida" }).click();
  const start = page.getByRole("dialog");
  await start.getByRole("button", { name: "Al mejor de 3" }).click();
  await start
    .getByRole("group", { name: "Goles por partida" })
    .getByRole("button", { name: "3", exact: true })
    .click();
  await start
    .getByRole("button", { name: "Empezar serie (al mejor de 3)" })
    .click();
  await expect(page.locator(".tablet-series")).toContainText(
    "Madrid 0–0 Barça",
  );
  const end = page.getByRole("dialog", { name: "Fin de partida" });
  for (let game = 1; game <= 2; game++) {
    for (let i = 0; i < 3; i++)
      await page.getByLabel(`Gol de ${names[0]}`, { exact: true }).click();
    if (game === 1) {
      await expect(end).toContainText("PARTIDA 1 · AL MEJOR DE 3");
      await expect(end).toContainText("gana quien llegue a 2");
    } else {
      await expect(end).toContainText("FIN DE LA SERIE");
      await expect(end).toContainText("Gana Madrid la serie");
    }
    await end.getByRole("button", { name: "Confirmar" }).click();
    await expect(end).not.toBeVisible();
    if (game === 1) {
      // Same four on court, board back to zero.
      await expect(page.locator(".tablet-series")).toContainText(
        "Madrid 1–0 Barça",
      );
      await expect(
        page.getByLabel(`Gol de ${names[0]}`, { exact: true }),
      ).toBeVisible();
      await expect(page.getByLabel("Goles Madrid")).toHaveText("0");
    }
  }
  // Series over: the four are back in the queue and the winners are shown.
  await expect(page.locator(".tablet-last-series")).toContainText(
    "Madrid gana la serie 2–0",
  );
  await expect(
    page.getByRole("button", { name: "Empezar partida" }),
  ).toBeEnabled();
});

test("la sala de espera se lee, se apunta a varios de una vez y el final dice quién entra", async ({
  page,
}) => {
  await page.goto("/?tablet");
  await page.getByRole("button", { name: "Explorar demostración" }).click();
  // Los títulos de espera se ven sobre el fondo oscuro.
  const title = page.getByRole("heading", {
    name: "No hay partida en directo.",
  });
  await expect(title).toHaveCSS("color", "rgb(244, 242, 251)");
  await page.getByRole("button", { name: "Apuntar", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: /^Apuntar a / });
  await expect(confirm).toBeDisabled();
  for (const name of names) await dialog.getByRole("button", { name }).click();
  // Tocar otra vez desmarca; volver a tocar lo pone al final.
  await dialog.getByRole("button", { name: names[4] }).click();
  await expect(confirm).toHaveText("Apuntar a 4");
  await dialog.getByRole("button", { name: names[4] }).click();
  await expect(dialog.getByRole("button", { name: names[4] })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await confirm.click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("5 jugadores a la cola.")).toBeVisible();
  await expect(page.getByText("Ya sois cuatro.")).toHaveCSS(
    "color",
    "rgb(244, 242, 251)",
  );
  for (const name of names)
    await expect(page.locator(".tablet-queue")).toContainText(name);
  await page.getByRole("button", { name: "Empezar partida" }).click();
  await dialog.getByRole("button", { name: "Empezar", exact: true }).click();
  // Sin goles, «Gana …» queda en segundo plano.
  const winRed = page.getByRole("button", { name: "Gana Madrid", exact: true });
  await expect(winRed).toHaveClass(/idle/);
  await page.getByLabel(`Gol de ${names[0]}`, { exact: true }).click();
  await expect(winRed).not.toHaveClass(/idle/);
  for (let i = 0; i < 2; i++)
    await page.getByLabel(`Gol de ${names[0]}`, { exact: true }).click();
  const final = page.getByRole("dialog", { name: "Fin de partida" });
  await expect(final).toContainText(
    `Siguiente: entran ${names[4]} y un perdedor.`,
  );
  // Al confirmar, la siguiente partida se presenta sola unos segundos.
  await final.getByRole("button", { name: "Confirmar" }).click();
  const intro = page.getByRole("dialog", { name: "Siguiente partida" });
  await expect(intro).toBeVisible();
  await expect(intro).toContainText("Siguen");
  await expect(intro).toContainText("Entran");
  await expect(intro.locator(".next-names")).toContainText(
    names[4].split(" ")[0],
  );
  await expect(intro).toBeHidden({ timeout: 8000 });
});

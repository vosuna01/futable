#!/usr/bin/env node
// Las novedades no son opcional: si cambia lo que la gente ve, cambian las
// notas. Si no, al actualizar la aplicación nadie se entera de lo nuevo, o
// peor, se le vuelven a enseñar las notas viejas como si fueran de ahora.
//
//   node scripts/check-whats-new.mjs [base]
//
// `base` es con qué comparar (por defecto `origin/main`). Solo exige notas
// cuando cambia algo de `src/` o de `public/` que no sea una prueba ni el
// propio archivo de notas: tocar documentación, migraciones o tests no obliga.
import { execFileSync } from "node:child_process";

const base = process.argv[2] || "origin/main";
const NOTES = "src/whats-new.ts";

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8" }).trimEnd();

const visible = (file) =>
  (file.startsWith("src/") || file.startsWith("public/")) &&
  file !== NOTES &&
  !/\.(test|spec)\.[tj]sx?$/.test(file);

const idOf = (text) => text.match(/\bid:\s*"([^"]+)"/)?.[1] ?? null;

let merge;
try {
  merge = git("merge-base", base, "HEAD");
} catch {
  console.warn(
    `· Sin ${base} a mano: no se puede comprobar las notas. Sigue adelante.`,
  );
  process.exit(0);
}

const changed = git("diff", "--name-only", `${merge}..HEAD`)
  .split("\n")
  .filter(Boolean);
const affected = changed.filter(visible);
if (!affected.length) {
  console.log("· Sin cambios visibles: las notas pueden quedarse como están.");
  process.exit(0);
}

const before = idOf(git("show", `${merge}:${NOTES}`));
const after = idOf(git("show", `HEAD:${NOTES}`));
if (after && after !== before) {
  console.log(`· Notas al día: «${after}».`);
  process.exit(0);
}

console.error(
  [
    "",
    `Faltan las notas de la actualización (${NOTES}).`,
    "",
    `Cambia lo que la gente ve (${affected.slice(0, 5).join(", ")}${
      affected.length > 5 ? `, y ${affected.length - 5} más` : ""
    })`,
    `pero «id» sigue siendo «${before ?? "desconocido"}».`,
    "",
    "Pon un id nuevo con la fecha y reescribe los puntos (5 o 6, que se lean",
    "en menos de un minuto) contando lo que cambia para quien juega.",
    "",
  ].join("\n"),
);
process.exit(1);

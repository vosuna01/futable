import { describe, it, expect } from "vitest";
import { runsWaitingVersion } from "../src/domain/sw-update";

const shell = [
  "/futable/",
  "/futable/assets/index-NEW.js",
  "/futable/assets/index-NEW.css",
  "/futable/icon.svg",
];

describe("versión del service worker en espera", () => {
  it("la página ya corre el código nuevo: no hay aviso", () => {
    expect(
      runsWaitingVersion(
        [
          "https://vosuna01.github.io/futable/assets/index-NEW.js",
          "https://vosuna01.github.io/futable/assets/index-NEW.css",
        ],
        shell,
      ),
    ).toBe(true);
  });
  it("la página lleva código viejo: sí hay versión pendiente", () => {
    expect(
      runsWaitingVersion(
        [
          "https://vosuna01.github.io/futable/assets/index-OLD.js",
          "https://vosuna01.github.io/futable/assets/index-NEW.css",
        ],
        shell,
      ),
    ).toBe(false);
  });
  it("solo cuenta lo de /assets/ e ignora fuentes, iconos o URLs raras", () => {
    expect(
      runsWaitingVersion(
        [
          "https://vosuna01.github.io/futable/assets/index-NEW.js",
          "https://fonts.example/x.woff2",
          "::no-url::",
        ],
        shell,
      ),
    ).toBe(true);
  });
  it("sin recursos reconocibles no se da por actual", () => {
    expect(runsWaitingVersion([], shell)).toBe(false);
  });
});

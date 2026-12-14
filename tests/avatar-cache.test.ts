import { describe, expect, it } from "vitest";
import {
  needsAvatars,
  storeAvatars,
  withAvatars,
  type AvatarCache,
  type LitePlayer,
} from "../src/domain/avatar-cache";

const player = (id: string, avatar_key: string | null): LitePlayer => ({
  id,
  league_id: "l",
  name: id,
  avatar_url: null,
  active: true,
  avatar_key,
});

describe("caché de fotos por huella", () => {
  it("pide fotos solo cuando falta alguna huella", () => {
    const cache: AvatarCache = new Map();
    const players = [player("a", "k1"), player("b", null)];
    expect(needsAvatars(players, cache)).toBe(true);
    storeAvatars(players, { a: "data:a" }, cache);
    expect(needsAvatars(players, cache)).toBe(false);
    expect(withAvatars(players, cache).map((p) => p.avatar_url)).toEqual([
      "data:a",
      null,
    ]);
  });

  it("una foto nueva invalida la anterior y nunca muestra la vieja", () => {
    const cache: AvatarCache = new Map([["a", { key: "k1", url: "data:old" }]]);
    const changed = [player("a", "k2")];
    expect(needsAvatars(changed, cache)).toBe(true);
    expect(withAvatars(changed, cache)[0].avatar_url).toBeNull();
    storeAvatars(changed, { a: "data:new" }, cache);
    expect(withAvatars(changed, cache)[0].avatar_url).toBe("data:new");
  });

  it("retirar la foto limpia la caché y quita avatar_key del jugador", () => {
    const cache: AvatarCache = new Map([["a", { key: "k1", url: "data:a" }]]);
    const removed = [player("a", null)];
    expect(needsAvatars(removed, cache)).toBe(false);
    const [p] = withAvatars(removed, cache);
    expect(p.avatar_url).toBeNull();
    expect("avatar_key" in p).toBe(false);
  });
});

describe("compatibilidad con el snapshot completo", () => {
  it("sin avatar_key conserva la foto que ya trae el jugador", () => {
    const full = { ...player("a", null), avatar_url: "data:a" };
    delete (full as LitePlayer).avatar_key;
    expect(needsAvatars([full], new Map())).toBe(false);
    expect(withAvatars([full], new Map())[0].avatar_url).toBe("data:a");
  });
});

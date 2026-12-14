import type { Player } from "./types";

/**
 * Las fotos de los jugadores viajan aparte del snapshot de la liga.
 *
 * league_snapshot_lite sustituye cada foto (data URL de decenas de KB) por su
 * huella `avatar_key`. La app guarda las fotos por jugador junto a la huella con
 * la que las descargó y solo vuelve a pedirlas (league_avatars) cuando alguna
 * huella cambia: una foto nueva, un jugador nuevo o una foto retirada.
 */
export type LitePlayer = Player & { avatar_key?: string | null };
export type AvatarCache = Map<string, { key: string; url: string }>;

/** ¿Hay alguna foto que no tengamos con la huella actual? */
export function needsAvatars(players: LitePlayer[], cache: AvatarCache) {
  return players.some(
    (p) => p.avatar_key && cache.get(p.id)?.key !== p.avatar_key,
  );
}

/** Rellena la caché con las fotos recibidas, atadas a la huella del snapshot. */
export function storeAvatars(
  players: LitePlayer[],
  urls: Record<string, string>,
  cache: AvatarCache,
) {
  for (const p of players) {
    const url = urls[p.id];
    if (p.avatar_key && url) cache.set(p.id, { key: p.avatar_key, url });
    else cache.delete(p.id);
  }
}

/**
 * Devuelve los jugadores con su foto. Si una huella no coincide con la caché
 * (por ejemplo, la foto cambió entre el snapshot y la descarga) se muestra la
 * inicial hasta el siguiente refresco, nunca una foto de otra persona.
 */
export function withAvatars(players: LitePlayer[], cache: AvatarCache) {
  return players.map((player): Player => {
    // Sin avatar_key el jugador viene de un snapshot completo: ya trae su foto.
    if (!("avatar_key" in player)) return player;
    const { avatar_key, ...p } = player;
    const hit = avatar_key ? cache.get(p.id) : undefined;
    return { ...p, avatar_url: hit && hit.key === avatar_key ? hit.url : null };
  });
}

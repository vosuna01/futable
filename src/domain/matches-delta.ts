import type { Match, Snapshot } from "./types";

/**
 * Partidas incrementales (league_snapshot_delta, migración 20261217120000).
 *
 * El historial es lo que más pesa del snapshot y casi nunca cambia. La app
 * guarda las partidas con la huella que le dio el servidor y en cada consulta
 * envía esa huella y la fecha de creación de la más reciente. El servidor
 * responde con uno de tres modos:
 *   same    nada cambió: `matches` llega a null y se usan las guardadas.
 *   append  solo hay partidas nuevas: llegan esas y se suman a las guardadas.
 *   full    cambió alguna anterior (corrección, anulación...): llegan todas.
 * Sin `matches_hash` la respuesta viene de una función anterior (ligera o
 * completa) y trae siempre el historial entero.
 */
export type MatchesCache = { hash: string; matches: Match[] };
export type DeltaSnapshot = Omit<Snapshot, "matches"> & {
  matches: Match[] | null;
  matches_hash?: string;
  matches_mode?: "same" | "append" | "full";
};

/** created_at más reciente, tal como lo envió el servidor (precisión de µs). */
export function newestCreatedAt(matches: Match[]): string | null {
  let best: string | null = null,
    bestMs = -Infinity;
  for (const m of matches) {
    const ms = Date.parse(m.created_at);
    // Empates al milisegundo: gana la cadena mayor (más µs, mismo formato).
    if (
      ms > bestMs ||
      (ms === bestMs && best !== null && m.created_at > best)
    ) {
      best = m.created_at;
      bestMs = ms;
    }
  }
  return best;
}

/** Mismo orden que el servidor: played_at desc, created_at desc, id asc. */
export function serverOrder(a: Match, b: Match) {
  return (
    Date.parse(b.played_at) - Date.parse(a.played_at) ||
    Date.parse(b.created_at) - Date.parse(a.created_at) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

/**
 * Devuelve el historial completo a partir de la respuesta y de lo guardado,
 * o null si la respuesta es un delta y no hay nada guardado sobre lo que
 * aplicarlo (el llamador debe pedir el historial entero).
 */
export function applyMatchesDelta(
  res: DeltaSnapshot,
  cache: MatchesCache | null,
): Match[] | null {
  if (!res.matches_hash || res.matches_mode === "full" || !res.matches_mode)
    return res.matches ?? [];
  if (!cache) return null;
  if (res.matches_mode === "same") return cache.matches;
  const fresh = new Set((res.matches ?? []).map((m) => m.id));
  return [
    ...(res.matches ?? []),
    ...cache.matches.filter((m) => !fresh.has(m.id)),
  ].sort(serverOrder);
}

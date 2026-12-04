/**
 * Mercados de apuestas más allá del ganador: marcador exacto y goles de un
 * jugador. Las cuotas salen del historial de la liga, no de una tabla fija.
 *
 * Todo son funciones puras: el servidor vuelve a calcularlas al aceptar el
 * boleto, así que lo que se ve aquí es lo que se liquida.
 */
import type { Match, Team } from "./types";

/** El margen de la casa, el mismo que ya usan las cuotas por MMR. */
export const MARGIN = 0.08;
/** Nadie paga menos que esto, ni más que esto. */
export const MIN_ODDS = 1.05;
export const MAX_ODDS = 50;
/** Suavizado de Laplace: sin él, lo que nunca pasó pagaría infinito. */
const PRIOR = 1;

export type BetKind = "winner" | "score" | "scorer";

export interface Selection {
  kind: BetKind;
  /** «blue» o «red» en ganador y marcador; el jugador en goles. */
  team?: Team;
  /** Marcador exacto, en goles del equipo elegido y del rival. */
  score?: { win: number; lose: number };
  /** Goles del jugador: marca al menos `line`. */
  player_id?: string;
  line?: number;
}

export const decimal = (probability: number) =>
  Math.min(
    MAX_ODDS,
    Math.max(MIN_ODDS, Math.round(100 / (probability * (1 + MARGIN))) / 100),
  );

const valid = (matches: Match[], seasonId?: string) =>
  matches.filter(
    (m) => m.status === "valid" && (!seasonId || m.season_id === seasonId),
  );

/** Marcador de una partida visto desde el equipo que ganó. */
const asWinnerLoser = (m: Match) => {
  if (m.blue_score === null || m.red_score === null) return null;
  const win = Math.max(m.blue_score, m.red_score);
  const lose = Math.min(m.blue_score, m.red_score);
  return { win, lose };
};

/**
 * Cuota del marcador exacto. Se cuenta cuántas veces acabó así cualquier
 * partida, sin mirar quién ganaba, y se reparte entre los dos equipos según
 * lo probable que sea cada uno (la cuota del ganador ya lo dice).
 */
export function scoreOdds(
  matches: Match[],
  score: { win: number; lose: number },
  winnerProbability: number,
  target = score.win,
): number {
  if (score.win <= score.lose) throw new Error("El ganador marca más goles.");
  // Lo que decide el marcador es cuánto marca el perdedor: el ganador llega
  // al objetivo por definición. Contar pares exactos daría cuotas absurdas
  // en cuanto la liga cambiara de objetivo de goles.
  const played = valid(matches).filter((m) => asWinnerLoser(m));
  const hits = played.filter(
    (m) => asWinnerLoser(m)!.lose === score.lose,
  ).length;
  const share = (hits + PRIOR) / (played.length + target * PRIOR);
  return decimal(Math.max(0.005, share * winnerProbability));
}

/** Marcadores que más se repiten, para proponerlos en la interfaz. */
export function commonScores(matches: Match[], target: number, top = 4) {
  const counts = new Map<string, number>();
  for (const m of valid(matches)) {
    const s = asWinnerLoser(m);
    if (!s) continue;
    const key = `${s.win}-${s.lose}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const seen = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([key]) => {
      const [win, lose] = key.split("-").map(Number);
      return { win, lose };
    });
  // Si la sesión juega a otro número de goles, ese marcador manda igualmente.
  const forTarget = Array.from({ length: target }, (_, i) => ({
    win: target,
    lose: i,
  }));
  // Primero lo que de verdad ha pasado; el objetivo solo rellena huecos.
  const all = [...seen, ...forTarget];
  const unique: { win: number; lose: number }[] = [];
  for (const s of all)
    if (
      s.win > s.lose &&
      !unique.some((u) => u.win === s.win && u.lose === s.lose)
    )
      unique.push(s);
  return unique.slice(0, top);
}

/**
 * Cuota de que un jugador marque al menos `line` goles. Sale de sus propias
 * partidas con goleador anotado; quien no tenga historial arranca del
 * promedio de la liga.
 */
export function scorerOdds(
  matches: Match[],
  playerId: string,
  line = 1,
  seasonId?: string,
): number {
  if (line < 1) throw new Error("La línea mínima es un gol.");
  const season = valid(matches, seasonId);
  // Solo cuentan las partidas con goleadores anotados: antes no se guardaban.
  const credited = season.filter((m) => m.scorers?.length);
  const mine = credited.filter((m) =>
    m.participants.some((p) => p.player_id === playerId),
  );
  const goalsIn = (m: Match) =>
    m.scorers?.find((s) => s.player_id === playerId)?.goals ?? 0;
  const hits = mine.filter((m) => goalsIn(m) >= line).length;
  if (mine.length >= 5) {
    const share = (hits + PRIOR) / (mine.length + 2 * PRIOR);
    return decimal(share);
  }
  // Con pocos datos: cuántos de los cuatro de una partida llegan a esa línea.
  const appearances = credited.length * 4;
  const reached = credited.reduce(
    (sum, m) => sum + (m.scorers ?? []).filter((s) => s.goals >= line).length,
    0,
  );
  const league = appearances
    ? (reached + PRIOR) / (appearances + 2 * PRIOR)
    : 1 / (line + 2);
  // Lo poco que se sabe del jugador pesa, pero no manda.
  const weight = mine.length / 5;
  const share = league * (1 - weight) + (hits / (mine.length || 1)) * weight;
  return decimal(Math.min(0.9, Math.max(0.02, share)));
}

/** Una combinada multiplica las cuotas de sus selecciones. */
export function combinedOdds(odds: number[]): number {
  if (!odds.length) throw new Error("La combinada necesita selecciones.");
  const product = odds.reduce((a, b) => a * b, 1);
  return Math.min(MAX_ODDS, Math.round(product * 100) / 100);
}

/** Lo que paga un boleto, en coins enteros, como el resto del sistema. */
export const ticketReturn = (stake: number, odds: number) =>
  Math.floor((stake * Math.round(odds * 100)) / 100);

/** ¿Acertó la selección, vista la partida ya jugada? */
export function selectionWon(selection: Selection, match: Match): boolean {
  if (selection.kind === "winner") return match.winner === selection.team;
  if (selection.kind === "score") {
    if (
      !selection.score ||
      match.blue_score === null ||
      match.red_score === null
    )
      return false;
    if (match.winner !== selection.team) return false;
    const win = Math.max(match.blue_score, match.red_score);
    const lose = Math.min(match.blue_score, match.red_score);
    return win === selection.score.win && lose === selection.score.lose;
  }
  const goals =
    match.scorers?.find((s) => s.player_id === selection.player_id)?.goals ?? 0;
  return goals >= (selection.line ?? 1);
}

/** Un boleto gana solo si aciertan todas sus selecciones. */
export const ticketWon = (selections: Selection[], match: Match) =>
  selections.length > 0 && selections.every((s) => selectionWon(s, match));

/** Lo ya comprometido en una partida; el tope es por partida, no por boleto. */
export const stakedOn = (tickets: { stake: number }[]) =>
  tickets.reduce((sum, t) => sum + t.stake, 0);

export function canStake(
  tickets: { stake: number }[],
  stake: number,
  maxStake: number,
): string | null {
  if (!Number.isInteger(stake) || stake <= 0)
    return "La apuesta tiene que ser un número entero de coins.";
  if (stakedOn(tickets) + stake > maxStake)
    return `Como mucho ${maxStake} coins por partida, repartidos como quieras.`;
  return null;
}

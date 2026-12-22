import { goalRate } from "./competitions";
import type { MmrStanding } from "./mmr-standings";
import { pairRanking, ranking } from "./rankings";
import type { Match, Player, Season, Team } from "./types";
import { playedDay } from "./year-recap";

/**
 * Datos de la ceremonia de cierre. Todo sale de las partidas válidas de la
 * temporada: los ganadores los decide `awardSuggestions` y aquí solo se
 * explica con cifras por qué ganan.
 */
const nf = (n: number, digits = 0) =>
  n.toLocaleString("es-ES", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
const plural = (n: number, one: string, many: string) =>
  `${nf(n)} ${n === 1 ? one : many}`;

export interface Highlight {
  key: string;
  label: string;
  value: string;
  detail: string;
}

/** ¿Se sabe quién marcó todos los goles? Solo estas cuentan para la Bota. */
export const fullyCredited = (m: Match) =>
  m.red_score != null &&
  m.blue_score != null &&
  (m.scorers ?? []).reduce((n, s) => n + s.goals, 0) ===
    m.red_score + m.blue_score;

const goalsOf = (m: Match) => (m.red_score ?? 0) + (m.blue_score ?? 0);

function best<T>(rows: T[], score: (row: T) => number): T | undefined {
  let top: T | undefined;
  for (const row of rows)
    if (top === undefined || score(row) > score(top)) top = row;
  return top;
}

export function seasonTotals(matches: Match[]) {
  return {
    matches: matches.length,
    goals: matches.reduce((n, m) => n + goalsOf(m), 0),
    players: new Set(
      matches.flatMap((m) => m.participants.map((p) => p.player_id)),
    ).size,
    days: new Set(matches.map((m) => playedDay(m.played_at))).size,
  };
}

export function seasonHighlights(
  players: Player[],
  matches: Match[],
): Highlight[] {
  const out: Highlight[] = [];
  const name = (id: string) =>
    players.find((p) => p.id === id)?.name ?? "Jugador";
  const rows = ranking(players, matches);
  const active = best(rows, (r) => r.games);
  if (active?.games)
    out.push({
      key: "active",
      label: "NO SE PIERDE UNA",
      value: active.player.name,
      detail: plural(active.games, "partida jugada", "partidas jugadas"),
    });
  const streak = best(rows, (r) => r.bestStreak);
  if (streak && streak.bestStreak > 1)
    out.push({
      key: "streak",
      label: "MEJOR RACHA",
      value: streak.player.name,
      detail: `${streak.bestStreak} victorias seguidas`,
    });
  const perDay = new Map<string, number>();
  for (const m of matches) {
    const day = playedDay(m.played_at);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  const day = best([...perDay], (d) => d[1]);
  if (day)
    out.push({
      key: "day",
      label: "EL DÍA MÁS INTENSO",
      value: new Date(`${day[0]}T12:00:00Z`).toLocaleDateString("es-ES", {
        day: "numeric",
        month: "long",
        timeZone: "Europe/Madrid",
      }),
      detail: plural(day[1], "partida", "partidas"),
    });
  const mates = best(pairRanking(players, matches), (p) => p.games);
  if (mates && mates.games > 1)
    out.push({
      key: "pair",
      label: "INSEPARABLES",
      value: mates.names.join(" + "),
      detail: `${mates.games} partidas en el mismo equipo`,
    });
  const shutouts = new Map<string, number>();
  for (const m of matches) {
    const loser: Team = m.winner === "red" ? "blue" : "red";
    if ((loser === "red" ? m.red_score : m.blue_score) !== 0) continue;
    for (const p of m.participants)
      if (p.team === m.winner)
        shutouts.set(p.player_id, (shutouts.get(p.player_id) ?? 0) + 1);
  }
  const zero = best([...shutouts], (s) => s[1]);
  if (zero)
    out.push({
      key: "zero",
      label: "REY DEL ZAPATERO",
      value: name(zero[0]),
      detail: `${plural(zero[1], "victoria", "victorias")} dejando a cero`,
    });
  const wild = best(matches, goalsOf);
  if (wild && goalsOf(wild))
    out.push({
      key: "wild",
      label: "LA MÁS LOCA",
      value: `${wild.blue_score} – ${wild.red_score}`,
      detail: `${goalsOf(wild)} goles en una partida`,
    });
  return out;
}

export interface AwardFact {
  value: string;
  label: string;
  detail: string;
}

/** La cifra que explica un premio, o null si no se puede demostrar con datos. */
export function awardFact(
  title: string,
  ids: string[],
  players: Player[],
  matches: Match[],
  season: Season,
  standings: MmrStanding[],
  coins?: number,
): AwardFact | null {
  const id = ids[0];
  if (!id) return null;
  if (title === "Bota de Oro" || title === "Guante de Oro") {
    const keeper = title === "Guante de Oro";
    const legacy = !season.rating_epoch;
    if (legacy && !keeper) {
      const row = ranking(players, matches, season).find(
        (r) => r.player.id === id,
      );
      return row?.goals
        ? {
            value: nf(row.goals),
            label: "GOLES",
            detail: `En ${plural(row.games, "partida", "partidas")}`,
          }
        : null;
    }
    const row = goalRate(players, matches, keeper).find(
      (r) => r.player.id === id,
    );
    if (!row?.games) return null;
    return keeper
      ? {
          value: nf(row.rate!, 2),
          label: "GOLES ENCAJADOS POR PARTIDA A 3",
          detail: `${plural(row.goals, "gol encajado", "goles encajados")} en ${plural(row.games, "partida", "partidas")} en defensa`,
        }
      : {
          value: nf(row.goals / row.games, 2),
          label: "GOLES POR PARTIDO",
          detail: `${plural(row.goals, "gol", "goles")} en ${plural(row.games, "partida", "partidas")}`,
        };
  }
  if (title === "Mejor defensa" || title === "Mejor delantero") {
    const post = title === "Mejor defensa" ? "defender" : "forward";
    const row = ranking(players, matches, season, post).find(
      (r) => r.player.id === id,
    );
    return row?.games
      ? {
          value: `${nf(row.raw)} %`,
          label: "DE VICTORIAS EN SU PUESTO",
          detail: `${row.wins} de ${row.games} ganadas`,
        }
      : null;
  }
  if (title === "Mejor pareja") {
    const key = [...ids].sort().join(":");
    const row = pairRanking(players, matches, season).find((p) => p.id === key);
    return row
      ? {
          value: `${nf(row.raw)} %`,
          label: "DE VICTORIAS JUNTOS",
          detail: `${row.wins} de ${row.games} ganadas`,
        }
      : null;
  }
  if (/^(Campeón de liga|Subcampeón|Tercer puesto)/.test(title)) {
    const games = ranking(players, matches, season).find(
      (r) => r.player.id === id,
    );
    if (!games?.games) return null;
    const detail = `${plural(games.wins, "victoria", "victorias")} en ${plural(games.games, "partida", "partidas")}`;
    const row = standings.find((r) => r.player.id === id);
    return season.rating_epoch && row
      ? { value: nf(Math.round(row.shown)), label: "MMR FINAL", detail }
      : {
          value: `${nf(games.raw)} %`,
          label: "DE VICTORIAS",
          detail,
        };
  }
  if (coins != null)
    return {
      value: nf(coins),
      label: "COINS",
      detail: "Contando lo gastado en la tienda",
    };
  return null;
}

/** Texto para compartir en el chat de la oficina. */
export function closingSummary(
  season: string,
  awards: { title: string; players: { name: string }[] }[],
): string {
  const icon: Record<string, string> = {
    "Campeón de liga": "🏆",
    "Subcampeón de liga": "🥈",
    "Tercer puesto": "🥉",
    "Bota de Oro": "👟",
    "Guante de Oro": "🧤",
    "Mejor defensa": "🛡️",
    "Mejor delantero": "⚔️",
    "Mejor pareja": "🤝",
    Ludópata: "🪙",
  };
  return [
    `FutABLE · ${season}`,
    ...awards.map(
      (a) =>
        `${icon[a.title] ?? "🏅"} ${a.title}: ${a.players.map((p) => p.name).join(" y ")}`,
    ),
  ].join("\n");
}

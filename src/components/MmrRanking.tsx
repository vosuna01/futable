import { FlaskConical, Info } from "lucide-react";
import type { MmrState } from "../domain/mmr";
import { PENALTY_CONFIG, type Penalty } from "../domain/mmr-penalty";
import { mmrStandings } from "../domain/mmr-standings";
import { ranking } from "../domain/rankings";
import type { Match, Player, Stats } from "../domain/types";
import { RankTable } from "./Rankings";
import "../mmr.css";

/**
 * Pestaña «MMR», la clasificación principal: el MMR mostrado es la cifra
 * protagonista y ordena la tabla. Al lado, el porcentaje real de la temporada
 * con su puesto en la clasificación General y cuántos puestos cambia respecto
 * al MMR; victorias, partidos y goles quedan como datos secundarios.
 */
export function MmrRanking({
  mmr,
  players,
  onPlayer,
  matches,
  penalties = null,
  general = [],
}: {
  mmr: MmrState;
  players: Player[];
  onPlayer: (id: string) => void;
  /** Todas las partidas de la liga, no solo las de la temporada elegida. */
  matches: Match[];
  penalties?: Map<string, Penalty> | null;
  /** Clasificación General (% real) de la temporada elegida, ya ordenada. */
  general?: Stats[];
}) {
  // V/PJ, % real y goles con las mismas partidas que el MMR (todas las temporadas).
  const stats = new Map(ranking(players, matches).map((s) => [s.player.id, s]));
  const rows = mmrStandings(mmr, players, penalties);
  // Puesto en el % real: solo cuentan los clasificados, como en «General».
  const generalStats = new Map(general.map((s) => [s.player.id, s]));
  const generalPos = new Map(
    general.filter((s) => s.qualified).map((s, i) => [s.player.id, i + 1]),
  );
  const shownOf = new Map(rows.map((r) => [r.player.id, r.shown]));
  const positions = new Map(rows.map((r) => [r.player.id, r.position]));
  // Lo que el tablero antiguo escribía bajo el nombre.
  const notes = new Map(
    rows.flatMap(({ player, penalty }) => {
      const parts = [
        mmr.eligibility?.[player.id] === false ? "PROVISIONAL" : "",
        penalty && penalty.penalty > 0
          ? `−${penalty.penalty} POR REGULARIDAD`
          : "",
      ].filter(Boolean);
      return parts.length ? [[player.id, parts.join(" · ")]] : [];
    }),
  );
  // Las cifras de V/PJ, % y goles vienen del mismo cálculo que el MMR.
  const ordered = rows.flatMap((r) => {
    const s = stats.get(r.player.id);
    return s ? [s] : [];
  });
  return (
    <>
      <p className="ranking-summary mmr-mode">
        <FlaskConical size={15} />
        Modo {mmr.mode} · {mmr.reason}
      </p>
      <RankTable
        rows={ordered}
        onPlayer={onPlayer}
        positions={positions}
        mmrOf={shownOf}
        noteOf={notes}
      />
      <div className="info-note">
        <Info size={17} />
        <p>
          MMR (Elo por equipos), la clasificación principal: todos empiezan en
          1000 y cada partida suma o resta según lo esperado frente al rival (K
          = 40 las 10 primeras partidas, 24 después).{" "}
          {mmr.includeUnplayed
            ? "En esta etapa parte de 1000; la Liga solo cuenta resultados de Liga. Necesitas 3 días distintos para clasificarte, sin descuento por volumen."
            : "Se calcula con todas las temporadas anteriores y no cambia el porcentaje."}{" "}
          La columna «%» es el porcentaje real de la temporada, con su puesto en
          la pestaña General y la diferencia con el puesto por MMR (▲ sube en %,
          ▼ baja; «—» si aún no llega al mínimo de partidas). Debajo de cada
          nombre: victorias / partidos, % real, goles y, si la hay, la
          penalización por regularidad.
          {penalties &&
            ` Regularidad: se piden ${PENALTY_CONFIG.minGamesPerWeek} partidas por semana en los últimos ${PENALTY_CONFIG.windowWeeks * 7} días; cada una que falta resta ${PENALTY_CONFIG.pointsPerMissingGame} puntos al MMR mostrado y desaparece al volver a jugar.`}
        </p>
      </div>
    </>
  );
}

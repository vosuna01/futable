import type { LiveState } from "../domain/live";
import type { Player, Team } from "../domain/types";
import { CharacterOutfit } from "./CharacterOutfit";
import { Avatar } from "./ui";

const teamNames: Record<Team, string> = { red: "Madrid", blue: "Barça" };

/**
 * «Siguiente partida»: tras guardar un resultado (desde la tablet o con los
 * botones de la mesa) presenta a las dos parejas unos segundos, sin tocar
 * nada. Un toque la cierra antes.
 */
export function NextMatchIntro({
  court,
  stayed,
  series,
  named,
  loadouts,
  onDone,
}: {
  court: NonNullable<LiveState["court"]>;
  /** Equipo que sigue en la mesa (los ganadores); null si entran los cuatro. */
  stayed: Team | null;
  /** Número de partida dentro de una serie, si la hay. */
  series: { game: number; bestOf: number } | null;
  named: (id: string) => Player | undefined;
  loadouts: Record<string, string[]> | undefined;
  onDone: () => void;
}) {
  const side = (team: Team) => {
    const players = [court[team].defender.id, court[team].forward.id].map(
      named,
    );
    return (
      <div className={`next-side ${team}`}>
        <span className="next-team">
          {teamNames[team]}
          {stayed && <em>{stayed === team ? "Siguen" : "Entran"}</em>}
        </span>
        <div className="next-cast">
          {players.map((p, i) => (
            <figure key={i}>
              <span className="next-character">
                {p ? (
                  <CharacterOutfit
                    player={p}
                    mood={stayed === team ? "victory" : "idle"}
                    items={loadouts?.[p.id] ?? []}
                  />
                ) : (
                  <Avatar
                    player={{ name: "?", avatar_url: null }}
                    size="large"
                  />
                )}
              </span>
              <figcaption>{p?.name.split(" ")[0] ?? "?"}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    );
  };
  const names = (team: Team) =>
    [court[team].defender.id, court[team].forward.id]
      .map((id) => named(id)?.name.split(" ")[0] ?? "?")
      .join(" y ");
  return (
    <div
      className="next-match"
      role="dialog"
      aria-modal="true"
      aria-label="Siguiente partida"
      onClick={onDone}
    >
      <span className="next-kicker">
        {series
          ? `PARTIDA ${series.game} DE LA SERIE · AL MEJOR DE ${series.bestOf}`
          : "SIGUIENTE PARTIDA"}
      </span>
      <div className="next-board">
        {side("red")}
        <strong className="next-vs" aria-hidden="true">
          VS
        </strong>
        {side("blue")}
      </div>
      <p className="next-names">
        {names("red")} <b>vs</b> {names("blue")}
      </p>
    </div>
  );
}

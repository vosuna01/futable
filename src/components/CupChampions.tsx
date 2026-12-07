import { Trophy } from "lucide-react";
import type { Season, Snapshot } from "../domain/types";
import { CharacterOutfit } from "./CharacterOutfit";
export function CupChampions({
  season,
  data,
}: {
  season: Season;
  data: Snapshot;
}) {
  return (
    <section className="cup-champions" aria-label="Campeones de la Copa">
      <Trophy size={42} />
      <span className="eyebrow">EL TROFEO DEL DÍA YA TIENE DUEÑOS</span>
      <h2>{season.name}</h2>
      <div className="cup-champion-players">
        {season.cup_result?.players.map((id) => {
          const player = data.players.find((p) => p.id === id);
          return player ? (
            <div key={id}>
              <div className="cup-champion-character">
                <CharacterOutfit
                  player={player}
                  items={data.loadouts?.[id] ?? []}
                  mood="victory"
                />
              </div>
              <strong>{player.name}</strong>
            </div>
          ) : null;
        })}
      </div>
      <p>
        Campeones de Copa · trofeo guardado en el palmarés y en las dos
        vitrinas.
      </p>
    </section>
  );
}

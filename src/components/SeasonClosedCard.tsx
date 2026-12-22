import { ChevronRight, Trophy } from "lucide-react";
import type { Honours } from "../domain/coins";
import type { Season } from "../domain/types";

/** En Inicio, entre una temporada y la siguiente: el campeón y la ceremonia. */
export function SeasonClosedCard({
  season,
  honours,
  loading,
  onOpen,
}: {
  season: Season;
  honours: Honours | undefined;
  /** Aún no se sabe si hay premios: no afirmar que se están preparando. */
  loading: boolean;
  onOpen?: () => void;
}) {
  const champion = honours?.awards.find((a) => a.title === "Campeón de liga");
  return (
    <button
      className="season-closed-card"
      onClick={onOpen}
      disabled={!honours || !onOpen}
    >
      <Trophy size={30} aria-hidden="true" />
      <span>
        <small>{season.name} · Cerrada</small>
        <strong>
          {champion
            ? `${champion.players.map((p) => p.name).join(" y ")}, campeón de liga`
            : honours
              ? "Ya hay premios"
              : loading
                ? "Temporada terminada"
                : "Preparando los premios"}
        </strong>
        <em>
          {honours
            ? "Ver la ceremonia: resumen, premios y podio"
            : loading
              ? "Buscando los premios…"
              : "La ceremonia se abrirá sola en cuanto se publiquen."}
        </em>
      </span>
      {honours && onOpen && <ChevronRight size={22} aria-hidden="true" />}
    </button>
  );
}

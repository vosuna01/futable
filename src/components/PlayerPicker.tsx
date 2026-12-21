import { useState } from "react";
import { Search, X } from "lucide-react";
import type { Player } from "../domain/types";
import { matchesSearch } from "../domain/presentation";
import { Avatar } from "./ui";
/**
 * Buscador de jugadores. Con `onPickMany` se marcan varios (en el orden en que
 * se tocan, que es el de llegada a la cola) y se confirman de una vez.
 */
export function PlayerPicker({
  players,
  disabled,
  onPick,
  onPickMany,
}: {
  players: Player[];
  disabled: boolean;
  onPick?: (id: string) => void;
  onPickMany?: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) =>
    setPicked((now) =>
      now.includes(id) ? now.filter((x) => x !== id) : [...now, id],
    );
  const found = players
    .filter((p) => matchesSearch(p.name, query))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  return (
    <div className="player-picker-search">
      <label className="search">
        <Search size={18} />
        <input
          type="search"
          aria-label="Buscar para fichar"
          placeholder="Nombre o apodo…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="icon-button"
            aria-label="Borrar búsqueda"
            onClick={() => setQuery("")}
          >
            <X size={16} />
          </button>
        )}
      </label>
      <p className="rule-note">
        {found.length}{" "}
        {found.length === 1 ? "jugador disponible" : "jugadores disponibles"}
      </p>
      <ul className="live-picker">
        {found.map((p) => {
          const order = picked.indexOf(p.id) + 1;
          return (
            <li key={p.id}>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={onPickMany ? order > 0 : undefined}
                className={order ? "picked" : undefined}
                onClick={() =>
                  onPickMany ? toggle(p.id) : onPick?.(p.id)
                }
              >
                <Avatar player={p} size="small" />
                {p.name}
                {order > 0 && (
                  <b className="picker-order" aria-hidden="true">
                    {order}
                  </b>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {onPickMany && (
        <div className="picker-confirm">
          <span>
            {picked.length
              ? picked.length === 1
                ? "1 marcado"
                : `${picked.length} marcados`
              : "Toca a todos los que vayan a jugar"}
          </span>
          <button
            type="button"
            className="primary"
            disabled={disabled || !picked.length}
            onClick={() => onPickMany(picked)}
          >
            {picked.length > 1 ? `Apuntar a ${picked.length}` : "Apuntar a la cola"}
          </button>
        </div>
      )}
      {!found.length && (
        <div className="search-empty">
          <strong>No encontramos a esa persona</strong>
          <p>Prueba otro nombre o apodo.</p>
          <button className="text-button" onClick={() => setQuery("")}>
            Ver todos los disponibles
          </button>
        </div>
      )}
    </div>
  );
}

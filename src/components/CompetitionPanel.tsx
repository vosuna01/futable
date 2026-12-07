import { useRef, useState } from "react";
import { Radio, Trophy, ArrowRight, Flag, CalendarDays } from "lucide-react";
import { supabase } from "../data/supabase";
import { activeLeague, isCup } from "../domain/competitions";
import type { Season, Snapshot, Team } from "../domain/types";
import type { LiveSession } from "../domain/live";
import { Modal } from "./ui";
import "../competition.css";
export function CompetitionPanel({
  data,
  selected,
  session,
  onSelect,
  refresh,
  refreshLive,
  onPlay,
  demo,
}: {
  data: Snapshot;
  selected?: Season;
  session: LiveSession | null;
  onSelect: (id: string) => void;
  refresh: () => Promise<void>;
  refreshLive?: () => Promise<void>;
  onPlay?: () => void;
  demo: boolean;
}) {
  const [dialog, setDialog] = useState<"create" | "activate" | "final" | null>(
    null,
  );
  const [name, setName] = useState(""),
    [target, setTarget] = useState(6),
    [bestOf, setBestOf] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const retry = useRef<{ key: string; id: string } | null>(null);
  const league = activeLeague(data),
    cups = data.seasons.filter((s) => isCup(s) && s.status === "active");
  const table = data.seasons.find((s) => s.id === session?.season_id);
  const context = table ?? selected;
  const cup =
    isCup(selected) && selected?.status === "active" ? selected : cups[0];
  const cupOnTable = !!cup && session?.season_id === cup.id,
    court = cupOnTable ? session?.state.court : null;
  const final = !!session?.state.cup_final,
    goals = (session?.state.goals.red ?? 0) + (session?.state.goals.blue ?? 0);
  const names = (ids: string[]) =>
    ids
      .map((id) => data.players.find((p) => p.id === id)?.name ?? "Jugador")
      .join(" + ");
  const winners = cup?.cup_result,
    admin = data.role === "admin";
  async function command(action: string, input: object) {
    if (demo) {
      setError("La demostración no modifica competiciones reales.");
      return;
    }
    if (!supabase || busy) return;
    const key = JSON.stringify({ action, input });
    if (retry.current?.key !== key)
      retry.current = { key, id: crypto.randomUUID() };
    setBusy(true);
    setError("");
    try {
      const r = await supabase.rpc("competition_command", {
        p_league: data.league.id,
        p_action: action,
        p_input: { ...input, operation_id: retry.current.id },
      });
      if (r.error) {
        if (r.error.code) retry.current = null;
        throw r.error;
      }
      retry.current = null;
      await Promise.all([refresh(), refreshLive?.()]);
      if (action === "cup.create" || action === "cup.activate")
        onSelect(r.data as string);
      if (action === "cup.close" && league) onSelect(league.id);
      setDialog(null);
      if (action === "cup.activate") onPlay?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const pinned = {
    id: cup?.id,
    session_id: session?.id ?? null,
    revision: session?.revision ?? null,
  };
  return (
    <section
      className={`competition-panel ${isCup(context) ? "is-cup" : "is-league"}`}
      aria-label="Centro de competiciones"
    >
      <div className="competition-heading">
        <div className="competition-emblem">
          {isCup(context) ? <Trophy /> : <Radio />}
        </div>
        <div>
          <span className="eyebrow">
            {session ? "LA MESA ESTÁ JUGANDO" : "ELIGE TU COMPETICIÓN"}
          </span>
          <h2>{table?.name ?? selected?.name ?? "Liga Mediodía"}</h2>
          <p>
            {isCup(context)
              ? "Copa del día · trofeo para la pareja campeona"
              : "Liga Mediodía · tu clasificación por MMR"}
          </p>
        </div>
        {session && onPlay && (
          <button className="secondary" onClick={onPlay}>
            Ir al marcador <ArrowRight size={16} />
          </button>
        )}
      </div>
      <div
        className="competition-actions"
        role="group"
        aria-label="Ver competición"
      >
        {league && (
          <button
            className={selected?.id === league.id ? "primary" : "secondary"}
            onClick={() => onSelect(league.id)}
          >
            Liga Mediodía
          </button>
        )}
        {cups.map((c) => (
          <button
            key={c.id}
            className={selected?.id === c.id ? "primary" : "secondary"}
            onClick={() => onSelect(c.id)}
          >
            <Trophy size={15} />
            {c.name}
          </button>
        ))}
        {admin && !cups.length && (
          <button className="text-button" onClick={() => setDialog("create")}>
            + Crear Copa Afterwork
          </button>
        )}
      </div>
      {cup && (
        <div className="cup-event">
          <div className="cup-event-title">
            <span className="eyebrow">
              <CalendarDays size={14} /> COPA AFTERWORK ·{" "}
              {new Date(cup.starts_at + "T12:00:00").toLocaleDateString(
                "es-ES",
                { day: "numeric", month: "long" },
              )}
            </span>
            <h3>{cup.name}</h3>
          </div>
          <ol className="cup-steps" aria-label="Progreso de la Copa">
            {["Partidas previas", "Final del día", "Trofeo en la vitrina"].map(
              (s, i) => (
                <li
                  key={s}
                  className={
                    (winners ? 2 : final && cupOnTable ? 1 : 0) === i
                      ? "current"
                      : ""
                  }
                >
                  <span>{i + 1}</span>
                  {s}
                </li>
              ),
            )}
          </ol>
          {winners ? (
            <div className="competition-winners">
              <Trophy size={32} />
              <div>
                <span className="eyebrow">CAMPEONES DEL DÍA</span>
                <strong>{names(winners.players)}</strong>
                <p>
                  El trofeo ya aparece en sus vitrinas. Puedes deshacer el
                  resultado desde el marcador antes de cerrar.
                </p>
              </div>
              {admin && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => void command("cup.close", { id: cup.id })}
                >
                  Terminar Copa y volver a Liga
                </button>
              )}
            </div>
          ) : (
            <>
              <p>
                {!cupOnTable
                  ? "La Copa está preparada. Actívala en la mesa para que el móvil, la tablet y los pulsadores anoten aquí sus goles."
                  : final
                    ? "FINAL EN JUEGO · La pareja que gane se lleva el trofeo del día automáticamente."
                    : "Jugad al rey de la pista. Cuando decidáis los finalistas, preparad las dos parejas y marcad la siguiente partida como final antes del primer gol."}
              </p>
              {admin && !cupOnTable && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => setDialog("activate")}
                >
                  Jugar esta Copa en la mesa <ArrowRight size={16} />
                </button>
              )}
              {admin && cupOnTable && court && !final && (
                <button
                  className="primary"
                  disabled={busy || goals > 0 || !!session?.state.series}
                  onClick={() => setDialog("final")}
                >
                  <Flag size={16} /> Preparar la final del día
                </button>
              )}
              {cupOnTable && !final && goals > 0 && (
                <small>
                  Termina esta partida. La final se prepara con el marcador a
                  0–0.
                </small>
              )}
              {cupOnTable && !court && (
                <small>
                  Fichad al menos cuatro jugadores y preparad las parejas desde
                  el marcador.
                </small>
              )}
              {admin &&
                !data.matches.some(
                  (m) => m.season_id === cup.id && m.status === "valid",
                ) &&
                !court && (
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() => {
                      if (confirm("¿Eliminar esta Copa sin partidas?"))
                        void command("cup.cancel", { id: cup.id });
                    }}
                  >
                    Cancelar Copa sin partidas
                  </button>
                )}
            </>
          )}
        </div>
      )}
      <details>
        <summary>Cómo funcionan Liga, Copa y tenis</summary>
        <div className="competition-guide">
          <p>
            <b>Liga Mediodía.</b> El rey de la pista habitual. Sus resultados
            cuentan para el MMR de Liga.
          </p>
          <p>
            <b>Copa Afterwork.</b> Un evento de un día, con sus propias partidas
            y coins. Las partidas previas ayudan a decidir quién juega la final;
            no hay eliminatorias automáticas. El organizador prepara las dos
            parejas y marca la final. Al confirmar el resultado, ambos ganadores
            reciben el trofeo de esa Copa en su palmarés.
          </p>
          <p>
            <b>Tenis opcional.</b> Al mejor de 3, 5 o 7 partidas con los mismos
            cuatro jugadores. Gana quien llegue a 2, 3 o 4 victorias. En una
            final, el trofeo se entrega solo al decidirse toda la serie.
          </p>
          <p>
            Elegir una competición aquí cambia lo que consultas. «Jugar esta
            Copa en la mesa» cambia dónde se registran los próximos goles. Los
            resultados de Copa no cambian el MMR de Liga.
          </p>
        </div>
      </details>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {dialog && (
        <Modal
          title={
            dialog === "create"
              ? "Crear Copa Afterwork"
              : dialog === "activate"
                ? "Pasar la mesa a Copa"
                : "La final del día"
          }
          onClose={() => {
            if (!busy) setDialog(null);
          }}
        >
          {dialog === "create" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void command("cup.create", { name: name.trim(), target });
              }}
            >
              <p>
                Una Copa para hoy, con final y trofeo propios. Después podrás
                activarla en la mesa.
              </p>
              <label>
                Nombre de la Copa
                <input
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Afterwork del equipo"
                />
              </label>
              <label>
                Goles por partida
                <select
                  aria-label="Goles por partida"
                  value={target}
                  onChange={(e) => setTarget(+e.target.value)}
                >
                  {[2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} goles
                    </option>
                  ))}
                </select>
              </label>
              <button className="primary" disabled={busy || !name.trim()}>
                Crear Copa
              </button>
            </form>
          ) : dialog === "activate" ? (
            <>
              <p>
                Se cerrará la sesión de Liga y los jugadores fichados pasarán a
                la cola de <b>{cup?.name}</b>. Después podréis preparar las
                parejas. Los resultados anteriores se conservan.
              </p>
              <p>
                El marcador debe estar a 0–0 y no puede haber una serie en
                marcha.
              </p>
              <button
                className="primary"
                disabled={busy}
                onClick={() => void command("cup.activate", pinned)}
              >
                Activar Copa en la mesa
              </button>
            </>
          ) : (
            <>
              <p>
                Estas parejas disputarán el trofeo de <b>{cup?.name}</b>. Para
                cambiarlas, vuelve al marcador y usa «Cambiar jugadores» antes
                de preparar la final.
              </p>
              <div className="cup-final-pairs">
                {court &&
                  (["red", "blue"] as Team[]).map((t) => (
                    <strong key={t}>
                      {names([court[t].defender.id, court[t].forward.id])}
                    </strong>
                  ))}
              </div>
              <label>
                Formato de la final
                <select
                  aria-label="Formato de la final"
                  value={bestOf}
                  onChange={(e) => setBestOf(+e.target.value)}
                >
                  <option value={0}>Una partida</option>
                  {[3, 5, 7].map((n) => (
                    <option key={n} value={n}>
                      Tenis · al mejor de {n}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                El trofeo se entrega al confirmar el resultado ganador en el
                marcador o con los pulsadores.
              </p>
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  void command("cup.final", {
                    ...pinned,
                    ...(bestOf ? { best_of: bestOf } : {}),
                  })
                }
              >
                Empezar final
              </button>
            </>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </Modal>
      )}
    </section>
  );
}

import { useEffect, useMemo, useState } from "react";
import { Check, Flag, Play, TriangleAlert, Trophy } from "lucide-react";
import {
  closeSeasonAndPublish,
  seasonWallets,
  type ClosingStep,
} from "../data/season-closing";
import { awardSuggestions, type Honours, type Wallet } from "../domain/coins";
import {
  activeLeague,
  isCup,
  latestClosedLeague,
} from "../domain/competitions";
import { fullyCredited } from "../domain/season-recap";
import { SEASON_CLOSING_HOUR } from "../domain/season-deadline";
import type { Snapshot } from "../domain/types";
import type { CeremonyAward } from "./SeasonCeremony";
import { Modal } from "./ui";

export interface Rehearsal {
  seasonId: string;
  awards: CeremonyAward[];
  coins?: number;
}
const steps: [ClosingStep, string][] = [
  ["close", "Cerrar la temporada"],
  ["awards", "Calcular los premios"],
  ["publish", "Publicarlos en la app"],
];

/** Cierre guiado: comprobaciones, ensayo de la ceremonia y un solo botón. */
export function SeasonClosing({
  data,
  demo,
  online,
  liveSession,
  honours,
  onLive,
  onRehearse,
  onDone,
}: {
  data: Snapshot;
  demo: boolean;
  online: boolean;
  liveSession: boolean;
  honours: Honours[] | undefined;
  onLive?: () => void;
  onRehearse: (r: Rehearsal) => void;
  onDone: () => Promise<void>;
}) {
  const active = activeLeague(data),
    closed = latestClosedLeague(data);
  // Cerrada pero sin premios: el paso que quedó a medias se puede terminar.
  const unfinished =
    !active &&
    !!closed &&
    !!honours &&
    !honours.some((h) => h.season_id === closed.id);
  const season = active ?? (unfinished ? closed : undefined);
  const [wallets, setWallets] = useState<Wallet[]>([]),
    [skipped, setSkipped] = useState<Set<string>>(new Set()),
    [confirming, setConfirming] = useState(false),
    [word, setWord] = useState(""),
    [step, setStep] = useState<ClosingStep | null>(null),
    [error, setError] = useState(""),
    [done, setDone] = useState(false);
  useEffect(() => {
    if (demo || !season || !online) return;
    let alive = true;
    seasonWallets(data.league.id, season.id)
      .then((c) => alive && setWallets(c.standings))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [demo, online, season?.id, data.league.id, data.matches.length]);
  const awards = useMemo(
    () => (season ? awardSuggestions(data, season, wallets) : []),
    [data, season, wallets],
  );
  if (done)
    return (
      <section className="panel admin-section season-closing">
        <h2>
          <Trophy size={18} /> Temporada cerrada y premios publicados
        </h2>
        <p className="muted small">
          A cada jugador se le abre la ceremonia al entrar en la app. Para
          empezar otra temporada, usa «Crear» en Temporadas.
        </p>
      </section>
    );
  if (!season) return null;
  const played = data.matches.filter(
      (m) => m.season_id === season.id && m.status === "valid",
    ),
    uncredited = played.filter((m) => !fullyCredited(m)).length,
    cup = data.seasons.find((s) => isCup(s) && s.status === "active"),
    names = (ids: string[]) =>
      ids
        .map((id) => data.players.find((p) => p.id === id)?.name ?? "Jugador")
        .join(" y ");
  const chosen = awards.filter((a) => !skipped.has(a.title));
  const blocked = liveSession || !!cup || !online || demo || !chosen.length;
  const run = async () => {
    setError("");
    try {
      await closeSeasonAndPublish(data.league.id, season.id, skipped, setStep);
      setConfirming(false);
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStep(null);
      await onDone().catch(() => {});
    }
  };
  const at = steps.findIndex(([key]) => key === step);
  return (
    <section className="panel admin-section season-closing">
      <h2>
        <Flag size={18} /> {unfinished ? "Faltan los premios de" : "Cierre de"}{" "}
        {season.name}
      </h2>
      <p className="muted small">
        {unfinished
          ? "La temporada ya está cerrada. Publica los premios para que se abra la ceremonia."
          : `Previsto a las ${SEASON_CLOSING_HOUR}:00. Un solo botón cierra la temporada, publica los premios y abre la ceremonia a toda la liga.`}
      </p>
      <ul className="season-closing-checks">
        <li data-ok={!liveSession}>
          {liveSession ? <TriangleAlert size={16} /> : <Check size={16} />}
          <span>
            {liveSession
              ? "La sesión en directo sigue abierta."
              : "Sesión en directo cerrada."}
          </span>
          {liveSession && onLive && (
            <button className="text-button" onClick={onLive}>
              Ir a cerrarla
            </button>
          )}
        </li>
        {cup && (
          <li data-ok={false}>
            <TriangleAlert size={16} />
            <span>«{cup.name}» sigue abierta. Termínala antes.</span>
          </li>
        )}
        <li data-ok={!uncredited}>
          {uncredited ? <TriangleAlert size={16} /> : <Check size={16} />}
          <span>
            {uncredited
              ? `${uncredited} de ${played.length} partidas tienen goles sin autor y no cuentan para la Bota de Oro.`
              : `Las ${played.length} partidas tienen todos los goles asignados.`}
          </span>
        </li>
      </ul>
      <h3>Premios {unfinished ? "por publicar" : "a día de hoy"}</h3>
      <ul className="season-closing-awards">
        {awards.map((a) => (
          <li key={a.title}>
            <label>
              <input
                type="checkbox"
                checked={!skipped.has(a.title)}
                onChange={() =>
                  setSkipped((old) => {
                    const next = new Set(old);
                    if (!next.delete(a.title)) next.add(a.title);
                    return next;
                  })
                }
              />
              <span>
                <small>{a.title}</small>
                <strong>{names(a.players)}</strong>
                {a.detail && <em>{a.detail}</em>}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="button-row">
        <button
          className="secondary"
          disabled={!chosen.length}
          onClick={() =>
            onRehearse({
              seasonId: season.id,
              coins: wallets.length
                ? Math.max(...wallets.map((w) => w.score ?? w.balance))
                : undefined,
              awards: chosen.map((a) => ({
                title: a.title,
                players: a.players.map((id) => ({ id, name: names([id]) })),
              })),
            })
          }
        >
          <Play size={16} /> Ensayar la ceremonia
        </button>
        <button
          className="primary"
          disabled={blocked}
          onClick={() => {
            setWord("");
            setError("");
            setConfirming(true);
          }}
        >
          {unfinished ? "Publicar los premios" : "Cerrar y publicar premios"}
        </button>
      </div>
      {demo && (
        <p className="rule-note">
          En la demostración solo se puede ensayar la ceremonia.
        </p>
      )}
      {confirming && (
        <Modal
          title={unfinished ? "Publicar los premios" : "Cerrar la temporada"}
          onClose={() => {
            if (!step) setConfirming(false);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!step && word.trim().toUpperCase() === "CERRAR") void run();
            }}
          >
            <p>
              Se publicarán {chosen.length} premios de {season.name} y se abrirá
              la ceremonia. No se puede deshacer: después no se corrigen
              resultados ni se cambian los ganadores.
            </p>
            {step ? (
              <ol className="season-closing-steps" aria-live="polite">
                {steps.map(([key, label], i) => (
                  <li
                    key={key}
                    data-state={i < at ? "done" : i === at ? "now" : ""}
                  >
                    {i < at ? <Check size={16} /> : <i>{i + 1}</i>}
                    {label}
                  </li>
                ))}
              </ol>
            ) : (
              <label className="field">
                Escribe CERRAR para confirmar
                <input
                  value={word}
                  onChange={(e) => setWord(e.target.value)}
                  autoComplete="off"
                  required
                />
              </label>
            )}
            {error && (
              <p className="error" role="alert">
                {error} Puedes volver a intentarlo: lo que ya esté hecho no se
                repite.
              </p>
            )}
            <button
              className="primary full"
              disabled={
                !!step || blocked || word.trim().toUpperCase() !== "CERRAR"
              }
            >
              {step
                ? "Cerrando…"
                : unfinished
                  ? "Publicar los premios"
                  : "Cerrar y publicar premios"}
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Share2, Sparkles, X } from "lucide-react";
import type { Snapshot } from "../domain/types";
import { type YearRecap as Recap, yearRecap } from "../domain/year-recap";
import { Avatar } from "./ui";

const pct = (x: number) =>
  `${Math.round(x * 100).toLocaleString("es-ES")}\u00a0%`;
const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString("es-ES")} ${n === 1 ? one : many}`;
const longDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Madrid",
  });
const first = (name: string) => name.split(" ")[0];

/** Tarjeta de Inicio que abre el resumen. Sin partidas ese año, no sale. */
export function YearRecapCard({
  data,
  playerId,
  year,
}: {
  data: Snapshot;
  playerId: string;
  year: number;
}) {
  const recap = useMemo(
    () => yearRecap(data, playerId, year),
    [data, playerId, year],
  );
  const [open, setOpen] = useState(false);
  if (!recap) return null;
  return (
    <>
      <button
        className="year-recap-card"
        onClick={() => setOpen(true)}
        aria-label={`Ver tu ${year} en FutABLE`}
      >
        <Sparkles size={22} />
        <span>
          <small>RESUMEN DEL AÑO</small>
          <strong>Tu {year} en FutABLE</strong>
          <em>
            {plural(recap.games, "partida", "partidas")}, tu pareja ideal, tu
            némesis y los zapateros.
          </em>
        </span>
        <ChevronRight size={20} />
      </button>
      {open && <YearRecap recap={recap} onClose={() => setOpen(false)} />}
    </>
  );
}

type Slide = { key: string; tone: string; body: ReactNode };

function slides(r: Recap): Slide[] {
  const out: Slide[] = [
    {
      key: "intro",
      tone: "violet",
      body: (
        <>
          <small>FUTABLE · {r.year}</small>
          <h2>
            Tu {r.year}, {first(r.player.name)}.
          </h2>
          <p className="yr-big">{r.games.toLocaleString("es-ES")}</p>
          <p>partidas jugadas</p>
          <p className="yr-line">
            {plural(r.wins, "victoria", "victorias")} · {pct(r.winRate)} de
            acierto
          </p>
        </>
      ),
    },
  ];
  if (r.partner)
    out.push({
      key: "partner",
      tone: "teal",
      body: (
        <>
          <small>TU PAREJA IDEAL</small>
          <Avatar player={r.partner.player} size="large" />
          <h2>{r.partner.player.name}</h2>
          <p className="yr-line">
            {plural(r.partner.wins, "victoria", "victorias")} en{" "}
            {plural(r.partner.games, "partida", "partidas")} juntos
          </p>
          <p>Cuando jugáis juntos, la mesa tiembla.</p>
        </>
      ),
    });
  if (r.nemesis)
    out.push({
      key: "nemesis",
      tone: "red",
      body: (
        <>
          <small>TU NÉMESIS</small>
          <Avatar player={r.nemesis.player} size="large" />
          <h2>{r.nemesis.player.name}</h2>
          <p className="yr-line">
            Te ha ganado {r.nemesis.wins} de {r.nemesis.games} veces
          </p>
          <p>El año que viene, revancha.</p>
        </>
      ),
    });
  const { defender: def, forward: fwd } = r.positions;
  const rate = (p: { games: number; wins: number }) =>
    p.games ? p.wins / p.games : 0;
  const bestPost =
    def.games && fwd.games
      ? rate(def) >= rate(fwd)
        ? "defensa"
        : "delantero"
      : def.games
        ? "defensa"
        : "delantero";
  out.push({
    key: "goals",
    tone: "lime",
    body: (
      <>
        <small>EN LA PISTA</small>
        {r.goals > 0 ? (
          <>
            <p className="yr-big">{r.goals.toLocaleString("es-ES")}</p>
            <p>goles marcados</p>
            {r.bestMatchGoals > 1 && (
              <p className="yr-line">
                Tu mejor partida: {r.bestMatchGoals} goles
              </p>
            )}
          </>
        ) : (
          <h2>Tu sitio en la mesa</h2>
        )}
        <p className="yr-line">
          Donde más ganas: de {bestPost},{" "}
          {pct(rate(bestPost === "defensa" ? def : fwd))}
        </p>
        <p>
          {def.games} de defensa · {fwd.games} de delantero
        </p>
      </>
    ),
  });
  if (r.bestStreak > 1 || r.busiestDay)
    out.push({
      key: "streak",
      tone: "violet",
      body: (
        <>
          <small>RACHAS Y MARATONES</small>
          {r.bestStreak > 1 && (
            <>
              <p className="yr-big">{r.bestStreak}</p>
              <p>victorias seguidas, tu mejor racha</p>
            </>
          )}
          {r.busiestDay && r.busiestDay.games > 1 && (
            <p className="yr-line">
              Tu día más futbolero: el {longDay(r.busiestDay.day)}, con{" "}
              {r.busiestDay.games} partidas
            </p>
          )}
        </>
      ),
    });
  out.push({
    key: "zapatero",
    tone: "zapatero",
    body: (
      <>
        <span className="yr-stamp">¡ZAPATERO!</span>
        <p className="yr-line">
          Has dejado a cero al rival{" "}
          <b>{plural(r.zapaterosGiven, "vez", "veces")}</b>
        </p>
        <p className="yr-line">
          Te han dejado a cero <b>{plural(r.zapaterosTaken, "vez", "veces")}</b>
        </p>
        <p>
          {r.zapaterosGiven > r.zapaterosTaken
            ? "Más zapatos repartidos que recibidos. Así se hace."
            : r.zapaterosTaken
              ? "Este año has visitado bastante el suelo. 🐢"
              : "Ni uno recibido. Impecable."}
        </p>
      </>
    ),
  });
  if (r.cups)
    out.push({
      key: "cups",
      tone: "gold",
      body: (
        <>
          <small>PALMARÉS</small>
          <p className="yr-big">🏆 {r.cups}</p>
          <p>{r.cups === 1 ? "Copa ganada" : "Copas ganadas"} este año</p>
        </>
      ),
    });
  const L = r.league;
  out.push({
    key: "league",
    tone: "teal",
    body: (
      <>
        <small>LA LIGA EN {r.year}</small>
        <h2>
          {plural(L.games, "partida", "partidas")} ·{" "}
          {plural(L.goals, "gol", "goles")}
        </h2>
        <ul className="yr-awards">
          {L.mostActive && (
            <li>
              <span>Más partidas</span>
              <strong>{L.mostActive.player.name}</strong>
              <em>{L.mostActive.count}</em>
            </li>
          )}
          {L.topScorer && (
            <li>
              <span>Máximo goleador</span>
              <strong>{L.topScorer.player.name}</strong>
              <em>{L.topScorer.count}</em>
            </li>
          )}
          {L.zapateroKing && (
            <li>
              <span>Rey del zapatero</span>
              <strong>{L.zapateroKing.player.name}</strong>
              <em>{L.zapateroKing.count}</em>
            </li>
          )}
          {L.zapateroVictim && (
            <li>
              <span>Más zapateros recibidos</span>
              <strong>{L.zapateroVictim.player.name}</strong>
              <em>{L.zapateroVictim.count}</em>
            </li>
          )}
        </ul>
        <p>
          {plural(L.players, "jugador", "jugadores")} han pasado por la mesa.
        </p>
      </>
    ),
  });
  return out;
}

/** Imagen 1080×1350 para compartir en el grupo. */
async function shareImage(r: Recap) {
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1350;
  const g = c.getContext("2d");
  if (!g) return;
  const grad = g.createLinearGradient(0, 0, 1080, 1350);
  grad.addColorStop(0, "#21193C");
  grad.addColorStop(1, "#1DA099");
  g.fillStyle = grad;
  g.fillRect(0, 0, 1080, 1350);
  g.fillStyle = "#B0CA62";
  g.font = "800 44px Mulish, sans-serif";
  g.fillText(`FUTABLE · ${r.year}`, 90, 150);
  g.fillStyle = "#fff";
  g.font = "800 84px Mulish, sans-serif";
  g.fillText(r.player.name, 90, 260, 900);
  const rows: [string, string][] = [
    ["Partidas", r.games.toLocaleString("es-ES")],
    ["Victorias", `${r.wins} · ${pct(r.winRate)}`],
    ["Goles", r.goals.toLocaleString("es-ES")],
    ["Mejor racha", String(r.bestStreak)],
    ["Pareja ideal", r.partner?.player.name ?? "—"],
    ["Némesis", r.nemesis?.player.name ?? "—"],
    ["Zapateros dados", String(r.zapaterosGiven)],
    ["Zapateros recibidos", String(r.zapaterosTaken)],
  ];
  rows.forEach(([label, value], i) => {
    const y = 420 + i * 110;
    g.fillStyle = "rgba(255,255,255,.7)";
    g.font = "600 38px Mulish, sans-serif";
    g.fillText(label, 90, y);
    g.fillStyle = "#fff";
    g.font = "800 50px Mulish, sans-serif";
    g.textAlign = "right";
    g.fillText(value, 990, y, 520);
    g.textAlign = "left";
  });
  const blob = await new Promise<Blob | null>((ok) =>
    c.toBlob(ok, "image/png"),
  );
  if (!blob) return;
  const file = new File([blob], `futable-${r.year}.png`, { type: "image/png" });
  const nav = navigator as Navigator & {
    canShare?: (d: { files: File[] }) => boolean;
  };
  if (nav.canShare?.({ files: [file] })) {
    await navigator
      .share({ files: [file], title: `Mi ${r.year} en FutABLE` })
      .catch(() => {});
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const SLIDE_MS = 6500;

export function YearRecap({
  recap,
  onClose,
}: {
  recap: Recap;
  onClose: () => void;
}) {
  const list = useMemo(() => slides(recap), [recap]);
  const [step, setStep] = useState(0);
  const last = step === list.length;
  const still = useRef(matchMedia("(prefers-reduced-motion: reduce)").matches);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);
  // Avanza solo, salvo con movimiento reducido o en la pantalla final.
  useEffect(() => {
    if (still.current || last) return;
    const t = setTimeout(() => setStep((s) => s + 1), SLIDE_MS);
    return () => clearTimeout(t);
  }, [step, last]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setStep((s) => Math.min(s + 1, list.length));
      if (e.key === "ArrowLeft") setStep((s) => Math.max(s - 1, 0));
    };
    document.addEventListener("keydown", key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
    };
  }, [list.length, onClose]);
  const slide = list[step];
  return (
    <div
      className={`year-recap tone-${last ? "end" : slide.tone}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Tu ${recap.year} en FutABLE`}
    >
      <div className="yr-progress" aria-hidden="true">
        {list.map((s, i) => (
          <i
            key={s.key}
            className={
              i < step ? "done" : i === step && !still.current ? "now" : ""
            }
            style={{ animationDuration: `${SLIDE_MS}ms` }}
          />
        ))}
      </div>
      <button
        ref={close}
        className="yr-close"
        aria-label="Cerrar el resumen"
        onClick={onClose}
      >
        <X size={22} />
      </button>
      <section
        className="yr-slide"
        key={last ? "end" : slide.key}
        aria-live="polite"
      >
        {last ? (
          <>
            <small>FUTABLE · {recap.year}</small>
            <h2>¡Gracias por este año!</h2>
            <p>Nos vemos en la mesa en {recap.year + 1}.</p>
            <button className="yr-share" onClick={() => void shareImage(recap)}>
              <Share2 size={20} /> Compartir mi resumen
            </button>
            <button className="yr-again" onClick={() => setStep(0)}>
              Verlo otra vez
            </button>
          </>
        ) : (
          slide.body
        )}
      </section>
      <div className="yr-nav">
        <button
          aria-label="Anterior"
          disabled={step === 0}
          onClick={() => setStep((s) => Math.max(s - 1, 0))}
        >
          <ChevronLeft size={26} />
        </button>
        <span>
          {Math.min(step + 1, list.length + 1)} / {list.length + 1}
        </span>
        <button
          aria-label="Siguiente"
          disabled={last}
          onClick={() => setStep((s) => Math.min(s + 1, list.length))}
        >
          <ChevronRight size={26} />
        </button>
      </div>
    </div>
  );
}

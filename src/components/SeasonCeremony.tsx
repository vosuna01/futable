import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Pause,
  Play,
  RotateCcw,
  Share2,
  ShoppingBag,
  Trophy,
  Volume2,
  VolumeX,
} from "lucide-react";
import { mmrStandings } from "../domain/mmr-standings";
import { rankablePlayers } from "../domain/standings-players";
import { activeLeague, competitionMmr } from "../domain/competitions";
import { characterFor } from "../domain/characters";
import { ranking, pairRanking } from "../domain/rankings";
import {
  awardFact,
  closingSummary,
  seasonHighlights,
  seasonTotals,
} from "../domain/season-recap";
import { trophyTitle, type Honours } from "../domain/coins";
import type { Player, Season, Snapshot } from "../domain/types";
import { CharacterOutfit } from "./CharacterOutfit";
import { preloadCharacter } from "./PlayerCharacter";
import { TrophyFigure } from "./TrophyCase";
import { Avatar, Modal } from "./ui";
import "../premiere.css";
import "../ceremony.css";

export type CeremonyAward = Honours["awards"][number];
interface Scene {
  key: string;
  title: string;
  seconds: number;
  /** Jugadores en pantalla: sus figuras se precargan una escena antes. */
  cast?: string[];
  body: ReactNode;
}

/** De menos a más: los de puesto, la Bota y, al final, el podio. */
const revealOrder = [
  "Ludópata",
  "Mejor pareja",
  "Mejor defensa",
  "Mejor delantero",
  "Guante de Oro",
  "Bota de Oro",
];
const podiumTitles = ["Campeón de liga", "Subcampeón de liga", "Tercer puesto"];
const awardIntro: Record<string, string> = {
  Ludópata: "Quien mejor ha jugado sus coins.",
  "Mejor pareja": "Juntos ganan más que nadie.",
  "Mejor defensa": "Atrás, nadie gana tanto.",
  "Mejor delantero": "Arriba, nadie gana tanto.",
  "Guante de Oro": "La portería más difícil de la oficina.",
  "Bota de Oro": "La mejor media de goles por partido.",
};

/** Confeti fijo (sin azar en cada render) y solo con CSS. */
function Confetti({ delay = 0 }: { delay?: number }) {
  return (
    <div className="ceremony-confetti" aria-hidden="true">
      {Array.from({ length: 44 }, (_, i) => (
        <i
          key={i}
          style={
            {
              "--x": `${(i * 37) % 100}%`,
              "--d": `${delay + ((i * 53) % 22) / 10}s`,
              "--t": `${3.2 + ((i * 29) % 24) / 10}s`,
              "--r": `${(i * 71) % 360}deg`,
              "--c": ["#b0ca62", "#1da099", "#f1d98a", "#f8f6ee"][i % 4],
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

export function SeasonCeremony({
  data,
  season,
  awards,
  me,
  coins,
  preview = false,
  onClose,
  onShop,
  onHonours,
}: {
  data: Snapshot;
  season: Season;
  awards: CeremonyAward[];
  me?: Player;
  /** Coins del ganador de Ludópata, si se conocen. */
  coins?: number;
  /** Ensayo del administrador: premios provisionales, no cuenta como visto. */
  preview?: boolean;
  onClose: () => void;
  onShop: () => void;
  onHonours: () => void;
}) {
  const [step, setStep] = useState(0),
    [playing, setPlaying] = useState(
      () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
    [sound, setSound] = useState(false),
    [shared, setShared] = useState("");
  const clock = useRef({ step: 0, elapsed: 0 }),
    // El avance se pinta directo en la barra: no repinta la ceremonia entera.
    bar = useRef<HTMLSpanElement | null>(null),
    audio = useRef<AudioContext | null>(null);
  const league = activeLeague(data);
  const next = league && league.id !== season.id ? league : undefined;

  const story = useMemo(() => {
    const matches = data.matches.filter(
      (m) => m.season_id === season.id && m.status === "valid",
    );
    const standings = mmrStandings(
      competitionMmr(data, season),
      rankablePlayers(data.players),
    );
    const order = (title: string) => {
      const i = revealOrder.indexOf(trophyTitle(title));
      return i < 0 ? -1 : i;
    };
    return {
      matches,
      standings,
      totals: seasonTotals(matches),
      highlights: seasonHighlights(data.players, matches),
      podium: podiumTitles.flatMap((t) => awards.filter((a) => a.title === t)),
      individual: awards
        .filter((a) => !podiumTitles.includes(a.title))
        .sort((a, b) => order(a.title) - order(b.title)),
      mine: ranking(data.players, matches, season).find(
        (r) => r.player.id === me?.id,
      ),
      partner: pairRanking(data.players, matches, season)
        .filter((p) => !!me && p.ids.includes(me.id))
        .sort((a, b) => b.games - a.games)[0],
    };
  }, [data, season, awards, me?.id]);

  const figure = (id: string, animate = playing) => {
    const p = data.players.find((p) => p.id === id);
    return p ? (
      <CharacterOutfit
        player={p}
        items={data.loadouts?.[id] ?? []}
        mood="victory"
        animate={animate}
      />
    ) : null;
  };
  // Recorren toda la temporada: una vez, no en cada pintado.
  const facts = useMemo(
    () =>
      new Map(
        awards.map((a) => [
          a.title,
          awardFact(
            a.title,
            a.players.map((p) => p.id),
            data.players,
            story.matches,
            season,
            story.standings,
            trophyTitle(a.title) === "Ludópata" ? coins : undefined,
          ),
        ]),
      ),
    [awards, data.players, story, season, coins],
  );
  const fact = (a: CeremonyAward) => facts.get(a.title);
  const names = (a: CeremonyAward) => a.players.map((p) => p.name).join(" + ");

  async function share() {
    const text = closingSummary(season.name, [
      ...story.podium,
      ...[...story.individual].reverse(),
    ]);
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setShared("Resumen copiado. Pégalo en el chat.");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setShared("No se ha podido compartir desde este navegador.");
    }
  }

  const scenes: Scene[] = [
    {
      key: "opening",
      title: "El cierre",
      seconds: 7,
      body: (
        <div className="premiere-opening ceremony-opening">
          <span className="premiere-overline">
            CEREMONIA DE CIERRE · {season.name}
          </span>
          <h2>
            <span>Se acabó</span>
            <em>la temporada.</em>
          </h2>
          <p>
            Todo lo que habéis jugado, en un minuto y medio.
            <br />Y los premios, uno a uno.
          </p>
          <div className="premiere-stat-strip">
            {(
              [
                [story.totals.matches, "PARTIDAS"],
                [story.totals.goals, "GOLES"],
                [story.totals.players, "JUGADORES"],
                [story.totals.days, "DÍAS DE JUEGO"],
              ] as const
            ).map(([n, label]) => (
              <div key={label}>
                <b>{n.toLocaleString("es-ES")}</b>
                <span>{label}</span>
              </div>
            ))}
          </div>
        </div>
      ),
    },
  ];
  if (story.highlights.length)
    scenes.push({
      key: "highlights",
      title: "Lo más sonado",
      seconds: 10,
      body: (
        <>
          <div className="premiere-scene-heading">
            <span className="premiere-overline">LA TEMPORADA EN DATOS</span>
            <h2>
              Lo más <em>sonado.</em>
            </h2>
          </div>
          <div className="ceremony-highlights">
            {story.highlights.map((h, i) => (
              <article
                key={h.key}
                style={{ "--entry": `${0.25 + i * 0.35}s` } as CSSProperties}
              >
                <small>{h.label}</small>
                <strong>{h.value}</strong>
                <span>{h.detail}</span>
              </article>
            ))}
          </div>
        </>
      ),
    });
  for (const a of story.individual) {
    const title = trophyTitle(a.title),
      f = fact(a),
      cast = a.players.slice(0, 2).map((p) => p.id);
    scenes.push({
      key: a.title,
      title,
      seconds: 8,
      cast,
      body: (
        <div className="ceremony-award">
          <div className="ceremony-award-copy">
            <span className="premiere-overline">Y EL PREMIO ES PARA…</span>
            <div className="ceremony-trophy">
              <TrophyFigure title={title} />
            </div>
            <h2>{title}</h2>
            <p>
              {awardIntro[title] ?? "Un premio que se queda en la vitrina."}
            </p>
          </div>
          <div className="ceremony-reveal">
            <div className="ceremony-winners" data-count={cast.length}>
              <span className="ceremony-spot" aria-hidden="true" />
              {cast.map((id) => (
                <div key={id}>{figure(id)}</div>
              ))}
            </div>
            <div className="ceremony-plate">
              <strong>{names(a)}</strong>
              {f && (
                <div>
                  <b>{f.value}</b>
                  <span>
                    {f.label}
                    <small>{f.detail}</small>
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      ),
    });
  }
  if (story.podium.length)
    scenes.push({
      key: "podium",
      title: "El podio",
      seconds: 12,
      cast: story.podium.flatMap((a) => a.players.map((p) => p.id)),
      body: (
        <>
          <Confetti delay={2.8} />
          <div className="premiere-scene-heading">
            <span className="premiere-overline">
              <Trophy size={13} /> {season.name}
            </span>
            <h2>
              Vuestro <em>podio.</em>
            </h2>
          </div>
          <div className="premiere-podium ceremony-podium">
            {story.podium.map((a) => {
              const rank = podiumTitles.indexOf(a.title),
                f = fact(a);
              return (
                <article
                  key={a.title}
                  data-rank={rank + 1}
                  style={
                    {
                      "--entry": ["2.4s", "1.3s", ".3s"][rank],
                    } as CSSProperties
                  }
                >
                  <div className="premiere-podium-figure">
                    {a.players[0] && figure(a.players[0].id)}
                  </div>
                  <div className="premiere-plinth">
                    <span>
                      {rank === 0 ? <Trophy size={24} /> : `0${rank + 1}`}
                    </span>
                    <b>{names(a)}</b>
                    <small>{a.title}</small>
                    {f && (
                      <em>
                        {f.value} <i>{f.label}</i>
                      </em>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      ),
    });
  const table = story.standings.filter((r) => r.position > 0).slice(0, 12);
  if (season.rating_epoch && table.length)
    scenes.push({
      key: "table",
      title: "Clasificación final",
      seconds: 9,
      body: (
        <>
          <div className="premiere-scene-heading">
            <span className="premiere-overline">ASÍ QUEDA PARA SIEMPRE</span>
            <h2>
              Clasificación <em>final.</em>
            </h2>
          </div>
          <ol className="ceremony-table">
            {table.map((r, i) => (
              <li
                key={r.player.id}
                data-me={r.player.id === me?.id}
                style={{ "--entry": `${0.15 + i * 0.09}s` } as CSSProperties}
              >
                <span>{r.position}</span>
                <Avatar player={r.player} size="small" />
                <b>{r.player.name}</b>
                <small>{r.games} PJ</small>
                <strong>{Math.round(r.shown)}</strong>
              </li>
            ))}
          </ol>
        </>
      ),
    });
  if (me && story.mine?.games) {
    const mine = story.mine,
      place = story.standings.find((r) => r.player.id === me.id),
      won = awards.filter((a) => a.players.some((p) => p.id === me.id));
    scenes.push({
      key: "personal",
      title: "Tu temporada",
      seconds: 10,
      cast: [me.id],
      body: (
        <div className="premiere-personal">
          <div className="premiere-personal-figure">
            {figure(me.id)}
            <div className="premiere-player-ground" />
          </div>
          <div className="premiere-personal-copy">
            <span className="premiere-overline">TU HUELLA EN LA LIGA</span>
            <h2>
              Bien jugado,<em>{me.name.split(" ")[0]}.</em>
            </h2>
            <div className="premiere-personal-stats ceremony-personal-stats">
              {(
                [
                  season.rating_epoch && place?.position
                    ? [`${place.position}.º`, "PUESTO FINAL"]
                    : null,
                  [String(mine.games), "PARTIDAS"],
                  [String(mine.wins), "VICTORIAS"],
                  [`${Math.round(mine.raw)} %`, "ACIERTO"],
                  [String(mine.goals), "GOLES"],
                  [String(mine.bestStreak), "MEJOR RACHA"],
                ] as ([string, string] | null)[]
              )
                .filter((s) => s !== null)
                .map(([value, label]) => (
                  <div key={label}>
                    <b>{value}</b>
                    <span>{label}</span>
                  </div>
                ))}
            </div>
            {!!won.length && (
              <div className="premiere-personal-awards">
                {won.map((a) => (
                  <span key={a.title}>
                    <Trophy size={13} />
                    {trophyTitle(a.title)}
                  </span>
                ))}
              </div>
            )}
            {story.partner && (
              <p>
                Tu pareja de baile:{" "}
                <b>
                  {story.partner.names[story.partner.ids[0] === me.id ? 1 : 0]}
                </b>
                , {story.partner.wins} de {story.partner.games} ganadas.
              </p>
            )}
          </div>
        </div>
      ),
    });
  }
  scenes.push({
    key: "finale",
    title: "Hasta la próxima",
    seconds: 0,
    body: (
      <div className="premiere-finale">
        <span className="premiere-overline">
          {next ? `${next.name} · YA EN JUEGO` : "GRACIAS POR JUGAR"}
        </span>
        <h2>
          {next ? (
            <>
              Vuelve el <em>pique.</em>
            </>
          ) : (
            <>
              Nos vemos <em>en la mesa.</em>
            </>
          )}
        </h2>
        <p>
          {next
            ? "Todos partimos de 1000 de MMR. Los premios especiales ya están en la colección de sus ganadores."
            : "Los premios ya están en las vitrinas de sus ganadores."}
        </p>
        <div className="ceremony-recap">
          {[...story.podium, ...[...story.individual].reverse()].map((a) => (
            <article key={a.title}>
              <TrophyFigure title={a.title} />
              <small>{trophyTitle(a.title)}</small>
              <b>{names(a)}</b>
            </article>
          ))}
        </div>
        <div className="premiere-final-actions">
          <button className="premiere-enter" onClick={() => void share()}>
            Compartir los premios <Share2 size={16} />
          </button>
          <button
            className="premiere-shop-link"
            onClick={() => {
              onClose();
              (next ? onShop : onHonours)();
            }}
          >
            {next ? (
              <>
                Ir al vestuario <ShoppingBag size={15} />
              </>
            ) : (
              <>
                Ver el palmarés <Trophy size={15} />
              </>
            )}
          </button>
          <button className="premiere-shop-link" onClick={() => move(0)}>
            Volver a verlo <RotateCcw size={14} />
          </button>
        </div>
        <span className="premiere-saved" role="status">
          <Check size={13} />{" "}
          {shared || "Puedes volver a verlo en Club → Temporadas"}
        </span>
      </div>
    ),
  });

  const last = scenes.length - 1,
    at = Math.min(step, last),
    scene = scenes[at];
  function move(to: number) {
    setStep(Math.max(0, Math.min(last, to)));
  }
  useEffect(() => {
    if (clock.current.step !== at) {
      clock.current = { step: at, elapsed: 0 };
    }
    if (!playing || at === last) return;
    let before = performance.now();
    const duration = scene.seconds * 1000;
    const timer = setInterval(() => {
      const now = performance.now();
      if (document.hidden) {
        setPlaying(false);
        return;
      }
      clock.current.elapsed += now - before;
      before = now;
      const fraction = Math.min(1, clock.current.elapsed / duration);
      if (bar.current) bar.current.style.transform = `scaleX(${fraction})`;
      if (fraction >= 1) {
        clearInterval(timer);
        setStep(at + 1);
      }
    }, 100);
    const visibility = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [playing, at, last]);
  // La figura del siguiente premio, lista antes de que se anuncie.
  useEffect(() => {
    for (const id of [...(scene.cast ?? []), ...(scenes[at + 1]?.cast ?? [])]) {
      const asset = characterFor(data.players.find((p) => p.id === id));
      if (asset) void preloadCharacter(asset).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, data.players]);
  useEffect(() => {
    if (!sound || !audio.current) return;
    const ctx = audio.current,
      t = ctx.currentTime;
    const chord =
      scene.key === "podium"
        ? [261.63, 329.63, 392, 523.25, 659.25]
        : [196, 246.94, 293.66, 392];
    chord.forEach((f, i) => {
      const o = ctx.createOscillator(),
        g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.017, t + 0.12 + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 1.5);
    });
  }, [at, sound]);
  useEffect(
    () => () => {
      void audio.current?.close();
    },
    [],
  );

  return (
    <Modal title="Cierre de temporada · FutABLE" onClose={onClose}>
      <div
        className="season-premiere season-ceremony"
        data-playing={playing}
        data-scene={scene.key}
      >
        <div className="premiere-atmosphere" aria-hidden="true">
          <div className="premiere-beam one" />
          <div className="premiere-beam two" />
          <div className="premiere-horizon" />
          <svg
            className="premiere-field"
            viewBox="0 0 1200 400"
            preserveAspectRatio="none"
          >
            <path d="M90 350L350 40H850L1110 350ZM600 40V350M260 148H940M170 255H1030" />
            <ellipse cx="600" cy="180" rx="106" ry="46" />
          </svg>
          <div className="premiere-grain" />
        </div>
        <header className="premiere-topbar">
          <div className="premiere-wordmark">
            Fut<span>ABLE</span>
            <small>LA LIGA DE LA OFICINA</small>
          </div>
          <span className="premiere-season-tag" data-preview={preview}>
            {preview ? "ENSAYO · PROVISIONAL" : season.name}
          </span>
          <button className="premiere-skip" onClick={onClose}>
            Saltar
          </button>
        </header>
        <div className="premiere-viewport">
          <section
            key={scene.key}
            className="premiere-scene"
            aria-label={scene.title}
          >
            {scene.body}
          </section>
        </div>
        <footer className="premiere-bottom">
          <div
            className="premiere-progress"
            aria-label="Escenas del cierre"
            style={{
              gridTemplateColumns: `repeat(${scenes.length}, minmax(0, 1fr))`,
            }}
          >
            {scenes.map((s, i) => (
              <button
                key={s.key}
                onClick={() => move(i)}
                aria-label={`Ir a escena ${i + 1}: ${s.title}`}
                aria-current={i === at ? "step" : undefined}
              >
                <span
                  // Remontar al cambiar de escena borra el avance anterior.
                  key={i < at ? "done" : i === at ? "now" : "next"}
                  ref={i === at ? bar : undefined}
                  style={{
                    transform: `scaleX(${i < at || (i === at && at === last) ? 1 : 0})`,
                  }}
                />
              </button>
            ))}
          </div>
          <div className="premiere-controls">
            <span className="premiere-scene-index">
              {String(at + 1).padStart(2, "0")}
              <small>/ {String(scenes.length).padStart(2, "0")}</small>{" "}
              <b>{scene.title}</b>
            </span>
            <div>
              <button
                disabled={at === 0}
                onClick={() => move(at - 1)}
                aria-label="Escena anterior"
              >
                <ArrowLeft size={17} />
              </button>
              <button
                onClick={() => setPlaying((p) => !p)}
                aria-label={playing ? "Pausar" : "Animar"}
                aria-pressed={playing}
              >
                {playing ? <Pause size={17} /> : <Play size={17} />}
              </button>
              <button
                disabled={at === last}
                onClick={() => move(at + 1)}
                aria-label="Escena siguiente"
              >
                <ArrowRight size={17} />
              </button>
              <button
                className="premiere-audio"
                aria-label={`Sonido: ${sound ? "sí" : "no"}`}
                aria-pressed={sound}
                onClick={() => {
                  if (!audio.current) audio.current = new AudioContext();
                  void audio.current.resume();
                  setSound((s) => !s);
                }}
              >
                {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
              </button>
            </div>
          </div>
        </footer>
      </div>
    </Modal>
  );
}

import { mmrStandings } from "./domain/mmr-standings";
import { rankablePlayers } from "./domain/standings-players";
import { appUrl } from "./domain/app-url";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Coins,
  CircleHelp,
  Home,
  Menu,
  Plus,
  RefreshCw,
  Settings,
  ShoppingBag,
  Shield,
  Swords,
  Trophy,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { useLeague } from "./data/useLeague";
import { passwordFlow } from "./data/supabase";
import { defaultRules, type Match } from "./domain/types";
import { pairRanking, RANK_GAMES, ranking } from "./domain/rankings";
import { latestValidMatch } from "./domain/teams";
import { Auth } from "./components/Auth";
import {
  Avatar,
  date,
  Empty,
  Logo,
  Modal,
  pct,
  SectionTitle,
} from "./components/ui";
import { Rankings, RankTable } from "./components/Rankings";
import { History, Result } from "./components/History";
import { Players } from "./components/Players";
import { Admin } from "./components/Admin";
import { MatchForm } from "./components/MatchForm";
import { FoosballVisual } from "./components/FoosballVisual";
import { InstallHelp } from "./components/InstallHelp";
import { MyProfile } from "./components/MyProfile";
import { LiveMatch } from "./components/LiveMatch";
import { SessionStats } from "./components/SessionStats";
import { BetsWindow } from "./components/BetsWindow";
import { spinsOpen } from "./domain/coins";
import { useLiveSession } from "./data/useLiveSession";
import { LiveTablet } from "./components/LiveTablet";
import { useCoins } from "./data/useCoins";
import { TrophyCase } from "./components/TrophyCase";
import { CoinsClub, CoinMarketPanel } from "./components/CoinsClub";
import { SeasonCountdown } from "./components/SeasonCountdown";
import { newestFirst } from "./domain/presentation";
import {
  logMmrMode,
  matchDeltas,
  MMR_ENABLED,
  recalculateMMR,
} from "./domain/mmr";
import { PENALTY_ENABLED, regularityPenalties } from "./domain/mmr-penalty";
import { WhatsNew } from "./components/WhatsNew";
import {
  markUpdating,
  markWhatsNewSeen,
  shouldShowWhatsNew,
} from "./whats-new";
import { runsWaitingVersion } from "./domain/sw-update";
import "./live.css";
import "./tablet.css";
import {
  activeLeague,
  latestClosedLeague,
  contextFirst,
  competitionMmr,
  ratingMatches,
} from "./domain/competitions";
import { CompetitionPanel } from "./components/CompetitionPanel";
import { SeasonPremiere, premiereSeason } from "./components/SeasonPremiere";
import { SeasonCeremony } from "./components/SeasonCeremony";
import { SeasonClosedCard } from "./components/SeasonClosedCard";
import { SeasonClosing, type Rehearsal } from "./components/SeasonClosing";
import { YearRecapCard } from "./components/YearRecap";
import { recapYearFor } from "./domain/year-recap";
import { Shop } from "./components/Shop";
const nav = [
  ["home", "Inicio", Home],
  ["rankings", "Clasificaciones", BarChart3],
  ["history", "Historial", Activity],
  ["bets", "Apuestas", Coins],
  ["club", "Club", Trophy],
  ["shop", "Tienda", ShoppingBag],
] as const;
/** En el móvil, pares de secciones que comparten botón en la barra inferior. */
const SECTIONS = [
  [
    ["rankings", "Clasificación"],
    ["history", "Historial"],
  ],
  [
    ["club", "Club"],
    ["shop", "Tienda"],
  ],
] as const;
export default function App() {
  const league = useLeague();
  const { data, demo, online, synced, live } = league;
  const liveUser = demo ? "demo" : league.session?.user.id || "";
  const [seasonId, setSeasonId] = useState("");
  // Sin memoria, cada render devolvía una liga nueva y todo lo que cuelga de
  // ella se rehacía: en demostración llegaba a entrar en bucle.
  const scopedData = useMemo(
    () => contextFirst(data, seasonId),
    [data, seasonId],
  );
  const liveMatch = useLiveSession({
    data: scopedData,
    demo,
    user: liveUser,
    refreshLeague: league.refresh,
    demoMatch: league.demoMatch,
    demoVoid: league.demoVoid,
  });
  const [page, setPage] = useState("home"),
    [selected, setSelected] = useState<string | null>(null),
    [matchForm, setMatchForm] = useState(false),
    [edit, setEdit] = useState<Match | undefined>(),
    [voidMatch, setVoidMatch] = useState<Match | null>(null),
    [reason, setReason] = useState(""),
    [voidBusy, setVoidBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [help, setHelp] = useState(false),
    [myProfile, setMyProfile] = useState(false),
    [trophyPlayerId, setTrophyPlayerId] = useState<string | null>(null),
    [sidebar, setSidebar] = useState(false),
    [update, setUpdate] = useState<ServiceWorkerRegistration | null>(null),
    // «Novedades» una vez, después de pulsar «Actualizar aplicación».
    [whatsNew, setWhatsNew] = useState(shouldShowWhatsNew),
    [premiere, setPremiere] = useState(false),
    [recovery, setRecovery] = useState(passwordFlow),
    // Cada petición de «ver cierre e intro» desde el club sube este contador.
    [replay, setReplay] = useState(0),
    // Ensayo de la ceremonia desde Administración, con premios provisionales.
    [rehearsal, setRehearsal] = useState<Rehearsal | null>(null),
    // `/?tablet` opens the wall-tablet scoreboard of the live match.
    [tablet, setTablet] = useState(() =>
      new URLSearchParams(location.search).has("tablet"),
    ),
    [lastSession, setLastSession] = useState(false);
  const coins = useCoins(
    scopedData,
    liveMatch.session,
    demo,
    liveUser,
    page === "live" || page === "bets" || tablet
      ? liveMatch.session?.season_id || seasonId
      : seasonId,
    // Solo estas pantallas enseñan coins: el resto no necesita el resumen.
    page === "live" ||
      page === "bets" ||
      page === "club" ||
      page === "admin" ||
      tablet,
  );
  const openTablet = (on: boolean) => {
    setTablet(on);
    history.replaceState(null, "", on ? `${appUrl()}?tablet` : appUrl());
    if (!on) setPage("live");
  };
  // Solo recarga sola la pestaña donde se ha pulsado «Actualizar aplicación».
  const updating = useRef(false);
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;
    let registration: ServiceWorkerRegistration | undefined;
    let hasController = Boolean(navigator.serviceWorker.controller);
    // ¿Esta página ya corre lo que trae `worker`? Lo normal es que sí: la
    // navegación va primero a la red aunque el worker nuevo siga en espera.
    const current = (worker: ServiceWorker) =>
      new Promise<boolean>((resolve) => {
        const running = [
          import.meta.url,
          ...[...document.querySelectorAll("script[src]")].map(
            (s) => (s as HTMLScriptElement).src,
          ),
          ...[...document.querySelectorAll('link[rel="stylesheet"]')].map(
            (l) => (l as HTMLLinkElement).href,
          ),
        ];
        const channel = new MessageChannel();
        // A worker from before this check never answers: assume an update.
        const timer = setTimeout(() => resolve(false), 3000);
        channel.port1.onmessage = (e) => {
          clearTimeout(timer);
          resolve(Array.isArray(e.data) && runsWaitingVersion(running, e.data));
        };
        worker.postMessage("SHELL", [channel.port2]);
      });
    const consider = (reg: ServiceWorkerRegistration) => {
      const waiting = reg.waiting;
      if (!waiting || !navigator.serviceWorker.controller) return;
      void current(waiting).then((same) => {
        if (!same) return setUpdate(reg);
        // Same release: take over the cache silently, nothing to announce.
        setUpdate(null);
        waiting.postMessage("ACTIVATE_UPDATE");
      });
    };
    navigator.serviceWorker
      .register(appUrl("sw.js"))
      .then((reg) => {
        registration = reg;
        consider(reg);
        reg.addEventListener("updatefound", () => {
          reg.installing?.addEventListener("statechange", () => consider(reg));
        });
      })
      .catch(() => {});
    let fresh = false;
    const changed = () => {
      // Initial installation must not interrupt an open form or demo session.
      if (!hasController) {
        hasController = true;
        return;
      }
      if (updating.current) {
        if (!fresh) {
          fresh = true;
          location.reload();
        }
        return;
      }
      // Another tab (or this one, silently) activated a worker: announce it
      // only if this page runs older code, without reloading under the user.
      const controller = navigator.serviceWorker.controller;
      if (!controller) return;
      void current(controller).then((same) =>
        setUpdate(same ? null : (registration ?? null)),
      );
    };
    navigator.serviceWorker.addEventListener("controllerchange", changed);
    return () =>
      navigator.serviceWorker.removeEventListener("controllerchange", changed);
  }, []);
  useEffect(() => {
    setSeasonId("");
    setMyProfile(false);
    setSelected(null);
    setPage("home");
    window.scrollTo(0, 0);
  }, [data?.league.id]);
  // Entrar en Apuestas sin cartera la crea, para poder girar la ruleta.
  const claimed = useRef(false);
  useEffect(() => {
    if (page !== "bets" || claimed.current) return;
    claimed.current = true;
    if (!coins.snapshot?.wallet) void coins.command("claim", {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6500);
    return () => clearTimeout(timer);
  }, [notice]);
  const navigate = (p: string) => {
    setPage(p);
    setSelected(null);
    setSidebar(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  if (location.pathname !== appUrl())
    return (
      <main className="not-found">
        <Logo />
        <h1>Esta página no existe.</h1>
        <a href={appUrl()} className="primary">
          Volver a Liga FutABLE
        </a>
      </main>
    );
  if (recovery)
    return (
      <Auth
        onDemo={() => {
          setRecovery(false);
          league.startDemo();
        }}
      />
    );
  if (!league.authReady)
    return (
      <div className="loading">
        <Logo />
        <p>Preparando la liga…</p>
      </div>
    );
  if (!data) {
    if (league.session)
      return (
        <div className="loading">
          <Logo />
          <h2>
            {league.loading ? "Conectando con tu liga…" : "Tu liga te espera"}
          </h2>
          {league.error && (
            <p role="alert" className="error">
              {league.error}
            </p>
          )}
          <button className="secondary" onClick={() => void league.refresh()}>
            Reintentar
          </button>
          <button className="text-button" onClick={() => void league.logout()}>
            Cerrar sesión
          </button>
        </div>
      );
    return <Auth onDemo={league.startDemo} />;
  }
  if (tablet)
    return (
      <LiveTablet
        live={liveMatch}
        data={scopedData!}
        demo={demo}
        user={liveUser}
        online={online}
        onExit={() => openTablet(false)}
        competitionControls={
          data.league.competitions_enabled ? (
            <CompetitionPanel
              data={data}
              selected={scopedData?.seasons.find((s) => s.status === "active")}
              session={liveMatch.session}
              onSelect={setSeasonId}
              refresh={league.refresh}
              refreshLive={liveMatch.refresh}
              demo={demo}
            />
          ) : undefined
        }
      />
    );
  const active = activeLeague(data),
    season =
      data.seasons.find((s) => s.id === seasonId) ||
      active ||
      latestClosedLeague(data) ||
      data.seasons[0];
  const closedSeason = active ? undefined : latestClosedLeague(data);
  const rehearsed =
    rehearsal && data.seasons.find((s) => s.id === rehearsal.seasonId);
  const ownPlayer = demo
    ? data.players[0]
    : data.players.find((p) => p.account_id === league.session?.user.id);
  const allTime = seasonId === "all";
  // Resumen del año: del 23/12 al 15/01. En la demo, siempre, con el año de
  // sus partidas (para probarlo).
  const recapYear = demo
    ? Math.max(0, ...data.matches.map((m) => +m.played_at.slice(0, 4))) || null
    : recapYearFor(new Date());
  const bettingSeason =
    data.seasons.find((s) => s.id === liveMatch.session?.season_id) ?? season;
  const rules = allTime ? defaultRules : season || defaultRules;
  // MMR beta: siempre sobre todas las temporadas. Un fallo nunca bloquea la app.
  let mmr: ReturnType<typeof recalculateMMR> | null = null,
    mmrPenalties: ReturnType<typeof regularityPenalties> | null = null;
  if (MMR_ENABLED)
    try {
      mmr = data.league.competitions_enabled
        ? competitionMmr(data, season, allTime)
        : recalculateMMR(data.players, data.matches);
      logMmrMode(mmr);
      // Solo para el MMR mostrado: no recibe ni modifica `mmr`.
      if (PENALTY_ENABLED && !season?.rating_epoch)
        mmrPenalties = regularityPenalties(
          data.players,
          data.matches,
          new Date(),
        );
    } catch (e) {
      console.warn("[MMR beta] No se ha podido calcular:", e);
    }
  const matches = data.matches
      .filter((m) => allTime || m.season_id === season?.id)
      .sort(newestFirst),
    valid = matches.filter((m) => m.status === "valid"),
    rows = ranking(data.players, matches, rules),
    // El MMR es la clasificación: también ordena la tabla de Inicio.
    mmrShown = mmr
      ? new Map(
          mmrStandings(mmr, data.players, mmrPenalties).map((r) => [
            r.player.id,
            r.shown,
          ]),
        )
      : undefined,
    competitive = rows
      .filter((r) => r.qualified)
      .sort((a, b) =>
        season?.rating_epoch && mmr
          ? (mmr.player_mmr[b.player.id]?.mmr ?? 1000) -
            (mmr.player_mmr[a.player.id]?.mmr ?? 1000)
          : 0,
      ),
    defender = ranking(data.players, matches, rules, "defender").find(
      (r) => r.qualified,
    ),
    forward = ranking(data.players, matches, rules, "forward").find(
      (r) => r.qualified,
    ),
    pair = pairRanking(data.players, matches, rules).find((p) => p.qualified),
    last = valid[0];
  const showPlayer = (id: string) => {
    setSelected(id);
    setPage("rankings");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const ownStats = rows.find((row) => row.player.id === ownPlayer?.id);
  const trophyPlayer = data.players.find(
    (player) => player.id === trophyPlayerId,
  );
  const livePlace = ownPlayer
    ? (liveMatch.session?.state.queue.findIndex((p) => p.id === ownPlayer.id) ??
      -1)
    : -1;
  const mySide =
    ownPlayer && liveMatch.session?.state.court
      ? (["red", "blue"] as const).find((t) =>
          [
            liveMatch.session!.state.court![t].defender.id,
            liveMatch.session!.state.court![t].forward.id,
          ].includes(ownPlayer.id),
        )
      : undefined;
  // Entrar en Apuestas sin cartera la crea, para poder girar la ruleta.
  const newMatch = () => {
    if (!active) {
      setNotice("Crea una temporada activa desde Administración.");
      return;
    }
    setEdit(undefined);
    setMatchForm(true);
  };
  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebar ? "open" : ""}`}>
        <a
          href={appUrl()}
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            navigate("home");
          }}
        >
          <Logo />
          <span>
            LIGA<strong>FutABLE</strong>
            <small>ABLE HUMAN MOTION</small>
          </span>
        </a>
        <div className="sidebar-caption">TU LIGA. TU EQUIPO.</div>
        <nav>
          {nav.map(([key, label, Icon]) => (
            <button
              className={page === key ? "active" : ""}
              aria-current={page === key ? "page" : undefined}
              key={key}
              onClick={() => navigate(key)}
            >
              <Icon size={19} />
              {label}
              {page === key && <i />}
            </button>
          ))}
          {(active || liveMatch.session) && (
            <button
              className={page === "live" ? "active" : ""}
              aria-current={page === "live" ? "page" : undefined}
              onClick={() => navigate("live")}
            >
              <Swords size={19} />
              Partida en directo
              {page === "live" && <i />}
            </button>
          )}
          {data.role === "admin" && (
            <>
              <span className="nav-separator" />
              <button
                className={page === "admin" ? "active" : ""}
                onClick={() => navigate("admin")}
              >
                <Settings size={19} />
                Administración
              </button>
            </>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="league-seal">
            <Shield size={23} />
            <div>
              <strong>Una liga entre compañeros.</strong>
              <span>
                La competición se queda aquí.
                <br />
                El buen ambiente, en todas partes.
              </span>
            </div>
          </div>
          <button className="text-button" onClick={() => setHelp(true)}>
            <CircleHelp size={17} /> Cómo funciona la liga
          </button>
          <button
            className="account"
            aria-label="Mi perfil"
            onClick={() => {
              setMyProfile(true);
              setSidebar(false);
            }}
            disabled={!ownPlayer}
          >
            <Avatar
              player={ownPlayer || { name: "Mi cuenta", avatar_url: null }}
              size="small"
            />
            <span>
              <strong>
                {demo ? "Modo demostración" : ownPlayer?.name || "Mi cuenta"}
              </strong>
              <small>
                {demo
                  ? "Datos ficticios"
                  : data.role === "admin"
                    ? "Administrador"
                    : "Jugador autorizado"}
              </small>
            </span>
            <ChevronRight size={17} />
          </button>
        </div>
      </aside>
      {sidebar && (
        <button
          className="sidebar-backdrop"
          onClick={() => setSidebar(false)}
          aria-label="Cerrar menú"
        />
      )}
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              onClick={() => setSidebar(true)}
              aria-label="Abrir menú"
            >
              <Menu size={21} />
            </button>
            <span className="topbar-crumb">
              LA LIGA DE LA OFICINA <ChevronRight size={14} />
              <strong>
                {page === "admin"
                  ? "Administración"
                  : page === "live"
                    ? "Partida en directo"
                    : nav.find((n) => n[0] === page)?.[1]}
              </strong>
            </span>
            <span className="mobile-brand">
              <Logo /> FUTABLE
            </span>
          </div>
          <div className="topbar-right">
            {ownPlayer && (
              <button
                className="profile-trigger"
                aria-label="Mi perfil"
                title="Mi perfil"
                onClick={() => setMyProfile(true)}
              >
                <Avatar player={ownPlayer} size="small" />
              </button>
            )}
            <InstallHelp compact />
            <span className={`connection ${online ? "" : "offline"}`}>
              <i />
              {demo
                ? "Demostración"
                : !online
                  ? "Sin conexión"
                  : live
                    ? "Sincronizado"
                    : synced
                      ? "Actualizado"
                      : "Conectando"}
            </span>
            <button
              className="icon-button"
              title="Actualizar datos"
              onClick={() => {
                if (demo)
                  setNotice(
                    "La demostración usa datos temporales. Conecta Supabase para sincronizar.",
                  );
                else void league.refresh();
              }}
              aria-label="Actualizar datos"
            >
              <RefreshCw size={17} />
            </button>
          </div>
        </header>
        <main className="content">
          {demo && (
            <div className="demo-banner">
              <span>
                <i /> ESTÁS EXPLORANDO UNA DEMOSTRACIÓN
              </span>
              <button onClick={() => void league.logout()}>
                Conectar mi liga <ArrowRight size={13} />
              </button>
            </div>
          )}
          {!online && (
            <div className="error offline-banner">
              <WifiOff size={17} /> Sin conexión. Se muestran los últimos datos
              cargados; no puedes confirmar partidas.
            </div>
          )}
          {league.error && (
            <div className="error" role="alert">
              {league.error}
              <button
                className="text-button"
                onClick={() => void league.refresh()}
              >
                Reintentar
              </button>
            </div>
          )}
          {notice && (
            <div className="toast" role="status">
              {notice}
              <button
                className="icon-button"
                onClick={() => setNotice("")}
                aria-label="Cerrar aviso"
              >
                <X size={16} />
              </button>
            </div>
          )}
          {update && (
            <div className="info-note">
              <p>Hay una nueva versión disponible.</p>
              <button
                className="text-button"
                onClick={() => {
                  markUpdating();
                  updating.current = true;
                  // Si otra pestaña ya activó la versión nueva, basta recargar.
                  if (update.waiting)
                    update.waiting.postMessage("ACTIVATE_UPDATE");
                  else location.reload();
                }}
              >
                Actualizar aplicación
              </button>
            </div>
          )}
          {whatsNew && !premiere && (
            <WhatsNew
              onClose={() => {
                markWhatsNewSeen();
                setWhatsNew(false);
              }}
            />
          )}
          {data.league.competitions_enabled && !demo && (
            <SeasonPremiere
              data={data}
              user={liveUser}
              honours={coins.snapshot?.honours}
              standings={
                season?.id === premiereSeason(data, liveUser)?.id
                  ? coins.snapshot?.standings
                  : undefined
              }
              refreshHonours={coins.refresh}
              onShop={() => navigate("shop")}
              onHonours={() => navigate("club")}
              replay={replay}
              onOpenChange={setPremiere}
            />
          )}
          {rehearsal && rehearsed && (
            <SeasonCeremony
              data={data}
              season={rehearsed}
              awards={rehearsal.awards}
              coins={rehearsal.coins}
              me={ownPlayer}
              preview
              onClose={() => setRehearsal(null)}
              onShop={() => navigate("shop")}
              onHonours={() => navigate("club")}
            />
          )}
          <div
            className={`season-selector ${season?.competition_kind === "cup" ? "is-cup" : "is-league"}`}
          >
            <span className="season-dot" />
            <select
              aria-label="Temporada"
              value={allTime ? "all" : season?.id || ""}
              onChange={(e) => setSeasonId(e.target.value)}
            >
              {data.seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.competition_kind === "cup" ? "🏆 " : ""}
                  {s.name}
                  {s.status === "closed" ? " · Cerrada" : ""}
                </option>
              ))}
              <option value="all">Histórico global</option>
            </select>
            <ChevronDown size={14} />
            <span className="season-info">
              {allTime
                ? "Reglas globales: ajuste 10/20 · mínimo 10 PJ"
                : season?.competition_kind === "cup"
                  ? season.status === "active"
                    ? "COPA DEL DÍA · FINAL Y TROFEO"
                    : "COPA FINALIZADA"
                  : season?.status === "active"
                    ? "TEMPORADA EN JUEGO"
                    : "ARCHIVO DE TEMPORADA"}
            </span>
          </div>
          {!allTime &&
            season?.status === "active" &&
            season.ends_at &&
            (page === "home" || page === "club") && (
              <SeasonCountdown date={season.ends_at} />
            )}
          {(active || liveMatch.session) && page === "home" && (
            <button className="live-entry" onClick={() => navigate("live")}>
              <Swords size={20} />
              <span>
                <strong>Partida en directo</strong>
                <small>
                  {mySide
                    ? `Estás jugando con ${mySide === "red" ? "Madrid" : "Barça"}`
                    : livePlace >= 0
                      ? `Estás fichado · ${livePlace + 1}º en la cola`
                      : liveMatch.session
                        ? `${liveMatch.session.state.queue.length} esperando · Entra para ficharte`
                        : "Fíchate y la cola decide quién entra."}
                </small>
              </span>
              <ArrowRight size={18} />
            </button>
          )}
          {data.league.competitions_enabled &&
            (page === "home" || page === "live") && (
              <CompetitionPanel
                data={data}
                selected={season}
                session={liveMatch.session}
                onSelect={setSeasonId}
                refresh={league.refresh}
                refreshLive={liveMatch.refresh}
                onPlay={() => navigate("live")}
                demo={demo}
              />
            )}
          {page === "live" && (
            <LiveMatch
              live={liveMatch}
              data={scopedData!}
              me={ownPlayer}
              user={liveUser}
              online={online}
              onTablet={() => openTablet(true)}
              mmr={mmr}
              mmrPenalties={mmrPenalties}
              market={coins.snapshot?.market}
              betting={
                <button
                  className="secondary session-trigger"
                  onClick={() => navigate("bets")}
                >
                  <Coins size={17} /> Apuestas y ruleta
                </button>
              }
            />
          )}
          {SECTIONS.map(
            (pair) =>
              pair.some(([key]) => key === page) && (
                <div
                  key={pair[0][0]}
                  className="page-switch"
                  aria-label="Sección"
                >
                  {pair.map(([key, label]) => (
                    <button
                      key={key}
                      aria-pressed={page === key}
                      onClick={() => navigate(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ),
          )}
          {page === "shop" && (
            <Shop
              me={ownPlayer}
              data={data}
              season={season}
              demo={demo}
              refreshCoins={async () => {
                await coins.refresh();
                await league.refresh();
              }}
            />
          )}
          {page === "bets" && (
            <BetsWindow
              data={data}
              market={coins.snapshot?.market ?? null}
              maxStake={coins.snapshot?.settings?.max_stake ?? 25}
              busy={coins.busy}
              error={coins.error}
              online={online}
              competition={{
                name: bettingSeason?.name ?? "Liga Mediodía",
                cup: bettingSeason?.competition_kind === "cup",
              }}
              claim={
                coins.snapshot &&
                !coins.snapshot.wallet &&
                coins.snapshot.player_id &&
                bettingSeason?.status === "active" &&
                coins.snapshot.settings?.enabled
                  ? coins.snapshot.settings.initial
                  : null
              }
              onClaim={() => void coins.command("claim")}
              onGoLive={() => navigate("live")}
              playing={
                !!coins.snapshot?.player_id &&
                !!coins.snapshot.market &&
                [
                  ...coins.snapshot.market.signature.red,
                  ...coins.snapshot.market.signature.blue,
                ].includes(coins.snapshot.player_id)
              }
              snapshot={{
                balance: coins.snapshot?.wallet?.balance ?? 0,
                tickets: coins.snapshot?.tickets ?? [],
                spunToday: Boolean(coins.snapshot?.spun_today),
                excluded: Boolean(coins.snapshot?.excluded),
                // Mientras no llegue el resumen, manda el reloj de Madrid.
                spinOpen: coins.snapshot?.spin_open ?? spinsOpen(),
                lastSpin:
                  coins.snapshot?.ledger?.find((l) => l.reason === "spin") ??
                  null,
              }}
              onSpin={() => void coins.command("spin", {})}
              onExclude={() => void coins.command("exclude", {})}
              onTicket={(legs, stake, odds) =>
                void coins.command("ticket", {
                  market_id: coins.snapshot?.market?.id,
                  revision: coins.snapshot?.market?.revision,
                  stake,
                  expected_odds: odds,
                  legs: legs.map((l) =>
                    l.kind === "score"
                      ? {
                          kind: l.kind,
                          team: l.team,
                          win_goals: l.score!.win,
                          lose_goals: l.score!.lose,
                        }
                      : l,
                  ),
                })
              }
            />
          )}
          {page === "club" && (
            <CoinsClub
              coins={coins}
              data={data}
              online={online}
              demo={demo}
              onShop={() => navigate("shop")}
              onBets={() => navigate("bets")}
              premiereSeasonId={
                data.league.competitions_enabled && !demo
                  ? premiereSeason(data, liveUser)?.id
                  : undefined
              }
              onPremiere={() => setReplay((n) => n + 1)}
            />
          )}
          {page === "home" && (
            <>
              <div className="home-heading">
                <div>
                  <h1>
                    {ownPlayer
                      ? `Hola, ${ownPlayer.name.split(" ")[0]}.`
                      : "Tu liga, al día."}
                  </h1>
                </div>
              </div>
              {closedSeason && !demo && data.league.competitions_enabled && (
                <SeasonClosedCard
                  season={closedSeason}
                  loading={!coins.snapshot}
                  honours={coins.snapshot?.honours.find(
                    (h) => h.season_id === closedSeason.id,
                  )}
                  onOpen={
                    premiereSeason(data, liveUser)
                      ? () => setReplay((n) => n + 1)
                      : undefined
                  }
                />
              )}
              {ownPlayer && recapYear && (
                <YearRecapCard
                  data={data}
                  playerId={ownPlayer.id}
                  year={recapYear}
                />
              )}
              {ownPlayer && ownStats && (
                <section className="personal-season" aria-label="Tu temporada">
                  <button
                    className="personal-identity"
                    onClick={() => setMyProfile(true)}
                    aria-label="Editar mi perfil"
                  >
                    <Avatar player={ownPlayer} />
                    <span>
                      <small>{allTime ? "TU HISTORIAL" : "TU TEMPORADA"}</small>
                      <strong>{ownPlayer.name}</strong>
                    </span>
                    <ChevronRight size={17} />
                  </button>
                  <div className="personal-numbers">
                    <div>
                      <strong>{ownStats.games}</strong>
                      <span>Partidas</span>
                    </div>
                    <div>
                      <strong>{ownStats.wins}</strong>
                      <span>Victorias</span>
                    </div>
                    <div>
                      <strong>{ownStats.streak}</strong>
                      <span>Racha actual</span>
                    </div>
                  </div>
                  <div className="personal-progress">
                    <span>
                      {ownStats.qualified
                        ? "En competición"
                        : "Camino a la clasificación"}
                      <strong>
                        {ownStats.qualified
                          ? pct(ownStats.raw)
                          : `${ownStats.games} / ${RANK_GAMES} PJ`}
                      </strong>
                    </span>
                    <div
                      role="progressbar"
                      aria-label="Partidas para clasificar"
                      aria-valuemin={0}
                      aria-valuemax={RANK_GAMES}
                      aria-valuenow={Math.min(ownStats.games, RANK_GAMES)}
                    >
                      <i
                        style={{
                          width: `${Math.min(100, (ownStats.games / RANK_GAMES) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                </section>
              )}
              {/* Lo que se consulta a diario (clasificación y última partida)
                  va antes que las cifras de la liga. */}
              <div className="dashboard-grid">
                <div>
                  <SectionTitle title="La clasificación" />
                  <div className="panel">
                    <div className="panel-subtitle">
                      <span className="chip gold-chip">MMR</span>
                      <span>
                        {season?.rating_epoch
                          ? "El MMR decide; 3 días para clasificarte."
                          : "El MMR decide."}
                      </span>
                    </div>
                    {season?.rating_epoch && mmr ? (
                      <ol className="home-mmr-list">
                        {mmrStandings(mmr, rankablePlayers(data.players))
                          .slice(0, 5)
                          .map((r) => (
                            <li key={r.player.id}>
                              <button
                                className="player-name"
                                onClick={() => showPlayer(r.player.id)}
                              >
                                <Avatar player={r.player} size="small" />
                                <span>
                                  {r.player.name}
                                  <small>
                                    {r.position
                                      ? `${r.position}º`
                                      : "Provisional"}
                                  </small>
                                </span>
                              </button>
                              <strong>
                                {Math.round(r.internal)} <small>MMR</small>
                              </strong>
                            </li>
                          ))}
                      </ol>
                    ) : (
                      <RankTable
                        rows={rows.filter((x) => x.games > 0)}
                        compact
                        onPlayer={showPlayer}
                        mmrOf={mmrShown}
                        top={5}
                      />
                    )}
                    <button
                      className="leader-profile ranking-more"
                      onClick={() => navigate("rankings")}
                    >
                      Ver la clasificación completa
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
                <div>
                  <SectionTitle title="La última partida" />
                  <div className="panel latest-result">
                    {last ? (
                      <Result
                        match={last}
                        players={data.players}
                        mmrDeltas={mmr ? matchDeltas(mmr, last.id) : undefined}
                      />
                    ) : (
                      <Empty />
                    )}
                    <button
                      className="leader-profile"
                      onClick={() => navigate("history")}
                    >
                      Ver historial completo
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
              </div>
              {!liveMatch.session && liveMatch.lastClosed && (
                <button
                  className="secondary session-trigger"
                  onClick={() => setLastSession(true)}
                >
                  <BarChart3 size={17} /> Tu última sesión ·{" "}
                  {date(
                    liveMatch.lastClosed.updated_at ||
                      liveMatch.lastClosed.created_at ||
                      "",
                  )}
                </button>
              )}
              <div className="hero-grid">
                <section className="panel leader-card">
                  <div className="card-kicker">
                    <span className="eyebrow">EN LO MÁS ALTO</span>
                    <Trophy size={19} />
                  </div>
                  {competitive[0] ? (
                    <>
                      <div className="leader-avatar">
                        <Avatar player={competitive[0].player} size="large" />
                        <span>01</span>
                      </div>
                      <h2>{competitive[0].player.name}</h2>
                      <span className="leader-label">
                        LÍDER DE LA CLASIFICACIÓN
                      </span>
                      <div className="leader-stats">
                        <div>
                          <strong>
                            {season?.rating_epoch
                              ? Math.round(
                                  mmr?.player_mmr[competitive[0].player.id]
                                    ?.mmr ?? 1000,
                                )
                              : pct(competitive[0].raw)}
                          </strong>
                          <small>
                            {season?.rating_epoch ? "MMR DE LIGA" : "% REAL"}
                          </small>
                        </div>
                        <div>
                          <strong>
                            {competitive[0].wins}
                            <span>/{competitive[0].games}</span>
                          </strong>
                          <small>VICTORIAS / PJ</small>
                        </div>
                      </div>
                      <button
                        className="leader-profile"
                        onClick={() => showPlayer(competitive[0].player.id)}
                      >
                        Ver perfil del jugador
                        <ArrowRight size={16} />
                      </button>
                    </>
                  ) : (
                    <Empty title="El liderato te espera">
                      {season?.rating_epoch
                        ? `Juega en ${season.minimum_days ?? 3} días distintos para clasificarte.`
                        : `Se necesitan ${RANK_GAMES} partidos para competir.`}
                    </Empty>
                  )}
                </section>
              </div>
              <div className="stats-strip">
                <div>
                  <span>PARTIDAS DISPUTADAS</span>
                  <strong>
                    {String(valid.length).padStart(2, "0")}
                    <small> partidos</small>
                  </strong>
                </div>
                <div>
                  <span>JUGADORES EN LA LIGA</span>
                  <strong>
                    {data.players.filter((p) => p.active).length}
                    <small> en activo</small>
                  </strong>
                </div>
                <div>
                  <span>EN COMPETICIÓN</span>
                  <strong>
                    {competitive.length}
                    <small> clasificados</small>
                  </strong>
                </div>
                <div>
                  <span>A VUESTRO RITMO</span>
                  <strong>
                    2 o 3<small> goles habitualmente · Tú eliges</small>
                  </strong>
                </div>
              </div>
              <SectionTitle title="Cada posición, su especialista" />
              <div className="specialist-grid">
                {[
                  [defender, "El muro de la liga", "Mejor defensa", Shield],
                  [forward, "El gol tiene nombre", "Mejor delantero", Swords],
                ].map(([s, title, label, Icon]) => {
                  const stat = s as typeof defender;
                  const I = Icon as typeof Shield;
                  return (
                    <article className="panel specialist" key={String(label)}>
                      <div className="specialist-icon">
                        <I size={22} />
                      </div>
                      <div>
                        <span className="eyebrow">{String(label)}</span>
                        <h3>{stat?.player.name || "Por decidir"}</h3>
                        <p>
                          {String(title)}
                          {stat ? ` · ${stat.games} PJ` : ""}
                        </p>
                      </div>
                      <strong>{stat ? pct(stat.raw) : "—"}</strong>
                    </article>
                  );
                })}
                <article className="panel specialist pair-specialist">
                  <div className="specialist-icon">
                    <Users size={22} />
                  </div>
                  <div>
                    <span className="eyebrow">La conexión perfecta</span>
                    <h3>
                      {pair
                        ? pair.names.map((n) => n.split(" ")[0]).join(" + ")
                        : "Por decidir"}
                    </h3>
                    <p>
                      {pair
                        ? `${pair.games} partidos juntos`
                        : `Mínimo ${rules.pair_minimum} partidos juntos`}
                    </p>
                  </div>
                  <strong>{pair ? pct(pair.raw) : "—"}</strong>
                </article>
              </div>
            </>
          )}
          {page === "rankings" && !selected && (
            <Rankings
              players={data.players}
              matches={matches}
              rules={rules}
              onPlayer={showPlayer}
              mmr={mmr}
              mmrPenalties={mmrPenalties}
              mmrMatches={ratingMatches(data, season, allTime)}
            />
          )}
          {page === "rankings" && (
            <Players
              players={data.players}
              matches={matches}
              rules={rules}
              loadouts={data.loadouts}
              selected={selected}
              onSelect={setSelected}
              onTrophyCase={setTrophyPlayerId}
              mmr={mmr}
              mmrPenalties={mmrPenalties}
            />
          )}
          {page === "history" && (
            <History
              matches={matches}
              players={data.players}
              seasons={data.seasons}
              admin={data.role === "admin"}
              onEdit={(m) => {
                setEdit(m);
                setMatchForm(true);
              }}
              onVoid={(m) => {
                setVoidMatch(m);
                setReason("");
              }}
              mmr={mmr}
            />
          )}
          {page === "admin" && data.role === "admin" && (
            <Admin
              data={data}
              demo={demo}
              command={league.admin}
              online={online}
              liveSession={!!liveMatch.session}
              onLive={() => navigate("live")}
              onNewMatch={newMatch}
              excluded={coins.snapshot?.excluded_players ?? []}
              onAllow={(id) => void coins.command("allow", { player_id: id })}
              closing={
                data.league.competitions_enabled || demo ? (
                  <SeasonClosing
                    data={data}
                    demo={demo}
                    online={online}
                    liveSession={!!liveMatch.session}
                    honours={coins.snapshot?.honours}
                    onLive={() => navigate("live")}
                    onRehearse={setRehearsal}
                    onDone={async () => {
                      await Promise.all([league.refresh(), coins.refresh()]);
                    }}
                  />
                ) : undefined
              }
            />
          )}
        </main>
      </div>
      <nav className="bottom-nav">
        {nav
          .filter(([key]) => key !== "shop" && key !== "history")
          .map(([key, label, Icon], i) => {
            // Historial y Tienda viven dentro de Rankings y Club en el móvil.
            const here =
              page === key ||
              (key === "rankings" && page === "history") ||
              (key === "club" && page === "shop");
            return (
              <button
                key={key}
                className={here ? "active" : ""}
                aria-current={here ? "page" : undefined}
                onClick={() => navigate(key)}
              >
                {i === 2 && <span className="nav-gap" />}
                <Icon size={21} />
                <span>{i === 1 ? "Rankings" : label}</span>
              </button>
            );
          })}
        <button
          className={`mobile-add ${page === "live" ? "selected" : ""}`}
          onClick={() => navigate("live")}
          aria-label="Ir a la partida en directo"
          aria-current={page === "live" ? "page" : undefined}
        >
          <Swords size={23} />
          <span>Jugar</span>
        </button>
      </nav>
      {myProfile && ownPlayer && (
        <MyProfile
          player={ownPlayer}
          demo={demo}
          online={online}
          onClose={() => setMyProfile(false)}
          onTrophyCase={() => {
            setMyProfile(false);
            setTrophyPlayerId(ownPlayer.id);
          }}
          onLogout={async () => {
            setMyProfile(false);
            await league.logout();
          }}
          onSave={async (name, photo) => {
            await league.saveProfile(name, photo);
            setNotice(
              demo
                ? "Perfil actualizado en la demostración. Los cambios son temporales."
                : "Perfil guardado. Tu historial y tus estadísticas se conservan.",
            );
          }}
        />
      )}
      {trophyPlayer && (
        <TrophyCase
          player={trophyPlayer}
          honours={coins.snapshot?.honours}
          seasons={data.seasons}
          unavailable={!!coins.error || !online}
          onClose={() => setTrophyPlayerId(null)}
        />
      )}
      {matchForm && active && (
        <MatchForm
          players={data.players}
          season={active}
          last={latestValidMatch(data.matches, active.id)}
          edit={edit}
          onClose={() => setMatchForm(false)}
          onSave={async (input, existing, why) => {
            await league.save(input, existing, why);
            setNotice(
              demo
                ? "Partida añadida a la demostración. Los cambios se pierden al salir."
                : "Partida guardada y confirmada por el servidor.",
            );
          }}
        />
      )}
      {voidMatch && (
        <Modal
          title="Anular partida"
          onClose={() => {
            if (!voidBusy) setVoidMatch(null);
          }}
        >
          <p>
            La partida dejará de computar, pero seguirá en el historial y la
            auditoría.
          </p>
          <label className="field">
            Motivo
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              minLength={3}
            />
          </label>
          <button
            disabled={voidBusy || reason.trim().length < 3}
            className="primary full"
            onClick={async () => {
              setVoidBusy(true);
              try {
                await league.admin("match.void", {
                  id: voidMatch.id,
                  revision: voidMatch.revision,
                  reason,
                });
                setVoidMatch(null);
                setNotice("Partida anulada.");
              } catch (e) {
                setNotice((e as Error).message);
              } finally {
                setVoidBusy(false);
              }
            }}
          >
            {voidBusy ? "Anulando…" : "Confirmar anulación"}
          </button>
        </Modal>
      )}
      {lastSession && liveMatch.lastClosed && (
        <Modal title="Tu última sesión" onClose={() => setLastSession(false)}>
          <SessionStats
            session={liveMatch.lastClosed}
            data={data}
            me={ownPlayer}
            mmr={mmr}
            mmrPenalties={mmrPenalties}
          />
        </Modal>
      )}
      {help && (
        <Modal
          title="El mérito está en cómo juegas"
          onClose={() => setHelp(false)}
        >
          {season?.rating_epoch ? (
            <>
              <p>
                La Liga se decide por MMR: todos empiezan en 1000, y cada
                resultado suma o resta según el nivel del rival. Se necesitan 3
                días distintos para tener puesto oficial, sin descuento por
                volumen.
              </p>
              <div className="help-formula">
                MMR nuevo = MMR anterior + K × (resultado − probabilidad)
              </div>
              <p>
                K vale 40 en las primeras 10 partidas de cada jugador y 24
                después. La Copa Afterwork tiene final y campeones propios;
                admite tenis al mejor de 3, 5 o 7. El MMR general incluye Liga y
                Copas para calcular las cuotas, pero la clasificación de Liga
                solo cuenta Liga.
              </p>
              <p>
                Las coins de cada competición van separadas. Las apuestas solo
                están abiertas en el 0–0. En Club puedes ir al vestuario: probar
                accesorios, comprarlos y guardar el conjunto. Son cosméticos y
                se conservan entre temporadas.
              </p>
            </>
          ) : (
            <>
              <p>
                La clasificación ordena por porcentaje real de victorias y
                separa a quien ya tiene muestra suficiente.
              </p>
              <div className="help-formula">Victorias ÷ Partidos × 100</div>
              <p>
                Arriba aparece quien lleva {RANK_GAMES} partidos o más; debajo,
                el resto. Defensa y delantero cuentan solo las partidas en esa
                posición. El jugador completo necesita {RANK_GAMES} en cada una.
              </p>
              <p>
                Se desempata por partidos, victorias y nombre, sin redondear los
                valores. Las parejas necesitan {rules.pair_minimum} partidas
                conjuntas, con independencia de sus posiciones.
              </p>
            </>
          )}
          <h3>Llévala en el móvil</h3>
          <p>
            El botón de ayuda de la cabecera explica cómo instalar FutABLE en
            Android y iPhone.
          </p>
          <p className="muted">
            Con conexión se recuperan los datos al volver a la app y cada 30
            segundos, además de las actualizaciones Realtime. Sin conexión
            puedes consultar esta sesión, pero no confirmar partidas.
          </p>
        </Modal>
      )}
    </div>
  );
}

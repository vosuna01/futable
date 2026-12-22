import { awardSuggestions, type Award } from "../domain/coins";
import type { CoinsSnapshot } from "../domain/coins";
import type { Snapshot } from "../domain/types";
import { supabase } from "./supabase";

export type ClosingStep = "close" | "awards" | "publish";

/** Clasificación de coins de una temporada concreta, sea o no la que se mira. */
export async function seasonWallets(league: string, season: string) {
  if (!supabase) throw new Error("Inicia sesión.");
  const args = { p_league: league, p_season: season };
  let r = await supabase.rpc("coins_snapshot_lite", args);
  if (r.error?.code === "PGRST202")
    r = await supabase.rpc("coins_snapshot", args);
  if (r.error) throw new Error(r.error.message);
  return r.data as CoinsSnapshot;
}

/**
 * Cierra la Liga y publica sus premios, seguido y en ese orden. Los ganadores
 * se calculan con los resultados que el servidor acaba de congelar, no con lo
 * que hubiera en pantalla. Si algo falla a medias se puede repetir: no vuelve a
 * cerrar una temporada cerrada ni a publicar unos premios ya publicados.
 */
export async function closeSeasonAndPublish(
  league: string,
  seasonId: string,
  skipped: Set<string>,
  onStep: (step: ClosingStep) => void,
): Promise<Award[]> {
  if (!supabase) throw new Error("Inicia sesión.");
  const client = supabase;
  const read = async () => {
    const r = await client.rpc("league_snapshot", { p_league: league });
    if (r.error) throw new Error(r.error.message);
    const data = r.data as Snapshot;
    const season = data.seasons.find((s) => s.id === seasonId);
    if (!season) throw new Error("No se encuentra la temporada.");
    return { data, season };
  };
  onStep("close");
  const closed = await client.rpc("admin_command", {
    p_league: league,
    p_action: "season.close",
    p_data: { id: seasonId },
  });
  onStep("awards");
  const { data, season } = await read();
  // Un corte de red puede ocultar un cierre que sí llegó: manda el servidor.
  if (season.status !== "closed")
    throw new Error(closed.error?.message ?? "La temporada sigue abierta.");
  const coins = await seasonWallets(league, seasonId);
  const awards = awardSuggestions(data, season, coins.standings).filter(
    (a) => !skipped.has(a.title),
  );
  if (coins.honours.some((h) => h.season_id === seasonId)) return awards;
  if (!awards.length)
    throw new Error("La temporada está cerrada, pero no hay premios que dar.");
  onStep("publish");
  const published = await client.rpc("coins_command", {
    p_league: league,
    p_action: "publish",
    p_input: {
      operation_id: crypto.randomUUID(),
      season_id: seasonId,
      awards: awards.map(({ title, players }) => ({ title, players })),
    },
  });
  if (published.error) {
    const after = await seasonWallets(league, seasonId).catch(() => null);
    if (!after?.honours.some((h) => h.season_id === seasonId))
      throw new Error(published.error.message);
  }
  return awards;
}

import { afterAll, beforeAll, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { awardSuggestions } from "../src/domain/coins";
import type { Season, Snapshot } from "../src/domain/types";
/* Ensayo del cierre real: mismas RPC y mismo orden que closeSeasonAndPublish. */
const db = new PGlite();
const id = (n: number) =>
  `83000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const league = id(1),
  user = id(2),
  p = (n: number) => id(100 + n);
let op = 500,
  mid = 5000;
const q = async (s: string, a: unknown[] = []) =>
  (await db.query<any>(s, a)).rows;
const admin = async (action: string, input: object) =>
  (
    await q("select public.admin_command($1,$2,$3) v", [
      league,
      action,
      JSON.stringify(input),
    ])
  )[0].v as string;
const comp = async (action: string, input: object) =>
  (
    await q("select public.competition_command($1,$2,$3) v", [
      league,
      action,
      JSON.stringify({ operation_id: id(++op), ...input }),
    ])
  )[0].v as string;
const publish = (season: string, awards: object[]) =>
  q("select public.coins_command($1,'publish',$2)", [
    league,
    JSON.stringify({ operation_id: id(++op), season_id: season, awards }),
  ]);
async function match(
  season: string,
  day: number,
  ps: number[],
  red: number,
  blue: number,
  scorers: [number, number][],
) {
  const m = id(++mid);
  await q(
    "insert into public.matches(id,league_id,season_id,winner,blue_score,red_score,goal_target,created_by,operation_id,played_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
    [
      m,
      league,
      season,
      red > blue ? "red" : "blue",
      blue,
      red,
      Math.max(red, blue),
      user,
      id(90000 + mid),
      `2026-12-${10 + day}T12:00:00Z`,
    ],
  );
  for (let i = 0; i < 4; i++)
    await q(
      "insert into public.match_participants(match_id,league_id,player_id,team,position) values($1,$2,$3,$4,$5)",
      [
        m,
        league,
        p(ps[i]),
        i < 2 ? "red" : "blue",
        i % 2 ? "forward" : "defender",
      ],
    );
  for (const [who, goals] of scorers)
    await q(
      "insert into public.match_scorers(match_id,league_id,player_id,goals,team) values($1,$2,$3,$4,$5)",
      [m, league, p(who), goals, ps.indexOf(who) < 2 ? "red" : "blue"],
    );
}
beforeAll(async () => {
  await db.exec(
    "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create publication supabase_realtime;",
  );
  const dir = new URL("../supabase/migrations/", import.meta.url);
  for (const file of (await readdir(dir))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(await readFile(new URL(file, dir), "utf8"));
  await q("insert into auth.users(id) values($1)", [user]);
  await q("insert into public.leagues(id,name) values($1,'Cierre QA')", [
    league,
  ]);
  await q(
    "insert into public.league_memberships(league_id,user_id,role) values($1,$2,'admin')",
    [league, user],
  );
  await q(
    "insert into public.seasons(id,league_id,name,starts_at) values($1,$2,'T1','2026-11-01')",
    [id(3), league],
  );
  for (let i = 0; i < 6; i++)
    await q("insert into public.players(id,league_id,name) values($1,$2,$3)", [
      p(i),
      league,
      `P${i}`,
    ]);
  await q("insert into public.coin_settings(league_id) values($1)", [league]);
  await q("select set_config('request.jwt.claim.sub',$1,false)", [user]);
}, 120_000);
afterAll(() => db.close());

it("cierra la Liga, publica los premios y los entrega en la tienda", async () => {
  const h = (
    await q(
      "select count(*)::int n, md5(coalesce(string_agg(id::text||':'||revision::text||':'||status,',' order by id),'')) h from public.matches where league_id=$1",
      [league],
    )
  )[0];
  const t2 = await comp("reset", {
    name: "T2",
    expected_matches: h.n,
    expected_hash: h.h,
    awards: [],
  });
  await q("update public.seasons set starts_at='2026-11-27' where id=$1", [t2]);
  // P1: 20 goles en 10 partidas a 3 (2 por partido; 2 por cada 3 de objetivo).
  for (let i = 0; i < 10; i++)
    await match(t2, i % 4, [0, 1, 2, 3], 3, 0, [
      [1, 2],
      [0, 1],
    ]);
  // P5: 30 goles en 10 partidas a 6 (3 por partido; 1,5 por cada 3).
  for (let i = 0; i < 10; i++)
    await match(t2, i % 4, [4, 5, 2, 3], 6, 0, [
      [5, 3],
      [4, 3],
    ]);
  // Más goles en total, pero en partidas sin todos los autores: no cuentan.
  for (let i = 0; i < 12; i++)
    await match(t2, i % 4, [2, 3, 0, 1], 6, 5, [[3, 5]]);
  const suggest = async () => {
    const data = (await q("select public.league_snapshot($1) v", [league]))[0]
      .v as Snapshot;
    const season = data.seasons.find((s) => s.id === t2) as Season;
    return { season, awards: awardSuggestions(data, season, []) };
  };
  const before = await suggest();
  const boot = before.awards.find((a) => a.title === "Bota de Oro")!;
  // P4 y P5 empatan a 3 goles por partido y comparten; P1 se queda en 2.
  expect(boot).toMatchObject({
    players: [p(4), p(5)],
    detail: "3 goles por partido",
  });

  const cup = await comp("cup.create", { name: "Copa", target: 3 });
  await expect(admin("season.close", { id: t2 })).rejects.toThrow(
    "Cierra las Copas",
  );
  await comp("cup.cancel", { id: cup });
  await expect(publish(t2, before.awards)).rejects.toThrow("Cierra primero");
  await admin("season.close", { id: t2 });
  // Repetir el cierre no rompe nada: el cliente sigue por los premios.
  await expect(admin("season.close", { id: t2 })).rejects.toThrow("ya cerrada");
  const after = await suggest();
  expect(after.season.status).toBe("closed");
  expect(after.awards).toEqual(before.awards);
  await publish(
    t2,
    after.awards.map(({ title, players }) => ({ title, players })),
  );
  await expect(publish(t2, after.awards)).rejects.toThrow();

  const rewards = async (n: number) =>
    (await q("select public._character_rewards($1,$2) v", [league, p(n)]))[0]
      .v as string[];
  expect(await rewards(5)).toEqual([]);
  const t3 = await admin("season.create", { name: "T3" });
  expect(await rewards(5)).toContain("vip-boots");
  expect(
    (
      await q(
        "select status,minimum_days,rating_epoch is not null mmr from public.seasons where id=$1",
        [t3],
      )
    )[0],
  ).toEqual({ status: "active", minimum_days: 3, mmr: true });
}, 60_000);

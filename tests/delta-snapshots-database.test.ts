import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";

// Migración 20261217120000: partidas solo cuando cambian y coins sin fotos.
const db = new PGlite();
const id = (n: number) =>
  `95000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const league = id(1),
  member = id(2),
  outsider = id(3),
  season = id(4),
  player = (n: number) => id(10 + n);
const PHOTO = "data:image/jpeg;base64,/9j/" + "B".repeat(3000);
const MIGRATION = "20261217120000_delta_snapshots.sql";
const query = async (sql: string, args: unknown[] = []) =>
  (await db.query<Record<string, unknown>>(sql, args)).rows;
async function as(user: string) {
  await db.exec("reset role");
  await query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
  await db.exec("set role authenticated");
}
const delta = async (hash: string | null, since: string | null = null) =>
  (
    await query("select public.league_snapshot_delta($1,$2,$3) v", [
      league,
      hash,
      since,
    ])
  )[0].v as any;
const newest = (matches: any[]) =>
  matches.reduce(
    (a: string, m: any) =>
      Date.parse(m.created_at) > Date.parse(a) ? m.created_at : a,
    matches[0].created_at,
  );
async function addMatch(n: number) {
  await db.exec("reset role");
  const mid = id(100 + n);
  await query(
    "insert into public.matches(id,league_id,season_id,blue_score,red_score,winner,created_by,operation_id) values($1,$2,$3,3,1,'blue',$4,$5)",
    [mid, league, season, member, id(200 + n)],
  );
  for (const [p, team, position] of [
    [1, "blue", "defender"],
    [2, "blue", "forward"],
    [3, "red", "defender"],
    [4, "red", "forward"],
  ] as const)
    await query(
      "insert into public.match_participants values($1,$2,$3,$4,$5)",
      [mid, league, player(p), team, position],
    );
  return mid;
}

beforeAll(async () => {
  await db.exec(
    "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;",
  );
  const dir = new URL("../supabase/migrations/", import.meta.url);
  for (const f of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort())
    await db.exec(await readFile(new URL(f, dir), "utf8"));
  await query("insert into auth.users(id) values($1),($2)", [member, outsider]);
  await query("insert into public.leagues(id,name) values($1,'Delta QA')", [
    league,
  ]);
  await query(
    "insert into public.league_memberships(league_id,user_id,role) values($1,$2,'player')",
    [league, member],
  );
  await query(
    "insert into public.seasons(id,league_id,name) values($1,$2,'Activa')",
    [season, league],
  );
  for (const n of [1, 2, 3, 4])
    await query(
      "insert into public.players(id,league_id,name,avatar_url) values($1,$2,$3,$4)",
      [player(n), league, `Jugador ${n}`, n === 1 ? PHOTO : null],
    );
  await addMatch(1);
  await query(
    "insert into public.coin_wallets(id,league_id,season_id,player_id,balance) values($1,$2,$3,$4,100)",
    [id(300), league, season, player(1)],
  );
}, 30000);
afterAll(() => db.close());

describe.sequential("league_snapshot_delta y coins_snapshot_lite", () => {
  it("las huellas de guarda coinciden tras todas las migraciones", async () => {
    await db.exec("reset role");
    const sql = await readFile(
      new URL(`../supabase/migrations/${MIGRATION}`, import.meta.url),
      "utf8",
    );
    for (const fn of [
      "league_snapshot_lite(uuid)",
      "coins_snapshot(uuid,uuid)",
    ]) {
      const [{ h }] = await query(
        `select md5(replace(prosrc,chr(13),'')) h from pg_proc where oid='public.${fn}'::regprocedure`,
      );
      expect(sql, fn).toContain(String(h));
    }
  });

  it("sin huella devuelve lo mismo que el ligero más matches_hash", async () => {
    await as(member);
    const lite = (
      await query("select public.league_snapshot_lite($1) v", [league])
    )[0].v as any;
    const first = await delta(null);
    expect(first.matches_hash).toMatch(/^[0-9a-f]{32}$/);
    const { matches_hash: _, matches_mode: _m, ...rest } = first;
    expect(rest).toEqual(lite);
    expect(first.matches).toHaveLength(1);
  });

  it("con la huella vigente no reenvía las partidas", async () => {
    await as(member);
    const first = await delta(null);
    const again = await delta(first.matches_hash, newest(first.matches));
    expect(again.matches_mode).toBe("same");
    expect(again.matches).toBeNull();
    expect(again.matches_hash).toBe(first.matches_hash);
    expect(again.players).toEqual(first.players);
    expect(JSON.stringify(again).length).toBeLessThan(
      JSON.stringify(first).length,
    );
  });

  it("con partidas nuevas envía solo esas (append)", async () => {
    await as(member);
    const before = await delta(null);
    expect(before.matches_mode).toBe("full");
    await new Promise((r) => setTimeout(r, 5));
    const mid = await addMatch(2);
    await as(member);
    const step = await delta(before.matches_hash, newest(before.matches));
    expect(step.matches_mode).toBe("append");
    expect(step.matches.map((m: any) => m.id)).toEqual([mid]);
    const full = await delta(null);
    expect(step.matches_hash).toBe(full.matches_hash);
  });

  it("si cambia una partida anterior (goleadores) reenvía el historial entero", async () => {
    await as(member);
    const before = await delta(null);
    await db.exec("reset role");
    await query("insert into public.match_scorers values($1,$2,$3,'blue',2)", [
      id(101),
      league,
      player(2),
    ]);
    await as(member);
    const step = await delta(before.matches_hash, newest(before.matches));
    expect(step.matches_mode).toBe("full");
    expect(step.matches).toHaveLength(before.matches.length);
    expect(step.matches_hash).not.toBe(before.matches_hash);
  });

  it("coins_snapshot_lite es el resumen completo sin fotos en la clasificación", async () => {
    await as(member);
    const full = (
      await query("select public.coins_snapshot($1,$2) v", [league, season])
    )[0].v as any;
    const lite = (
      await query("select public.coins_snapshot_lite($1,$2) v", [
        league,
        season,
      ])
    )[0].v as any;
    expect(Array.isArray(full.standings)).toBe(true);
    expect(lite.standings).toEqual(
      full.standings.map(({ avatar_url: _, ...w }: any) => w),
    );
    expect(lite.standings.every((w: any) => !("avatar_url" in w))).toBe(true);
    const { standings: _a, ...fullRest } = full;
    const { standings: _b, ...liteRest } = lite;
    expect(liteRest).toEqual(fullRest);
  });

  it("hereda los permisos de las funciones que envuelve", async () => {
    await as(outsider);
    await expect(delta(null)).rejects.toThrow();
    await expect(
      query("select public.coins_snapshot_lite($1,$2)", [league, season]),
    ).rejects.toThrow();
  });
});

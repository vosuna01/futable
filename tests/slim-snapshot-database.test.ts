import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";

// Migración 20261214110000: snapshot ligero, fotos y auditoría bajo demanda.
const db = new PGlite();
const id = (n: number) =>
  `94000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const league = id(1),
  admin = id(2),
  member = id(3),
  outsider = id(4),
  season = id(5),
  withPhoto = id(10),
  noPhoto = id(11);
const PHOTO = "data:image/jpeg;base64,/9j/" + "A".repeat(4000);
const MIGRATION = "20261214110000_slim_league_snapshot.sql";
const query = async (sql: string, args: unknown[] = []) =>
  (await db.query<Record<string, unknown>>(sql, args)).rows;
async function as(user: string) {
  await db.exec("reset role");
  await query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
  await db.exec("set role authenticated");
}
const rpc = async (fn: string) =>
  (await query(`select public.${fn}($1) v`, [league]))[0].v as any;

beforeAll(async () => {
  await db.exec(
    "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;",
  );
  const dir = new URL("../supabase/migrations/", import.meta.url);
  for (const f of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort())
    await db.exec(await readFile(new URL(f, dir), "utf8"));
  await query("insert into auth.users(id) values($1),($2),($3)", [
    admin,
    member,
    outsider,
  ]);
  await query("insert into public.leagues(id,name) values($1,'Lite QA')", [
    league,
  ]);
  await query(
    "insert into public.league_memberships(league_id,user_id,role) values($1,$2,'admin'),($1,$3,'player')",
    [league, admin, member],
  );
  await query(
    "insert into public.players(id,league_id,name,avatar_url) values($1,$3,'Con foto',$4),($2,$3,'Sin foto',null)",
    [withPhoto, noPhoto, league, PHOTO],
  );
  await query(
    "insert into public.seasons(id,league_id,name,final_results) values($1,$2,'Cerrada','{\"matches\":[]}')",
    [season, league],
  );
  await query(
    "insert into public.audit_log(league_id,actor_id,action,entity_id,after_data) values($1,$2,'player.save',$3,'{\"x\":1}')",
    [league, admin, withPhoto],
  );
});
afterAll(() => db.close());

describe.sequential("league_snapshot_lite", () => {
  it("la huella de guarda coincide con league_snapshot tras todas las migraciones", async () => {
    await db.exec("reset role");
    const [{ h }] = await query(
      "select md5(replace(prosrc,chr(13),'')) h from pg_proc where oid='public.league_snapshot(uuid)'::regprocedure",
    );
    const sql = await readFile(
      new URL(`../supabase/migrations/${MIGRATION}`, import.meta.url),
      "utf8",
    );
    expect(sql).toContain(String(h));
  });

  it("sustituye las fotos por su huella y conserva el resto del contrato", async () => {
    await as(member);
    const full = await rpc("league_snapshot"),
      lite = await rpc("league_snapshot_lite");
    expect(Object.keys(lite).sort()).toEqual(Object.keys(full).sort());
    expect(lite.players.map((p: any) => p.id)).toEqual(
      full.players.map((p: any) => p.id),
    );
    const photo = lite.players.find((p: any) => p.id === withPhoto),
      none = lite.players.find((p: any) => p.id === noPhoto);
    expect(photo.avatar_url).toBeNull();
    expect(photo.avatar_key).toMatch(/^[0-9a-f]{32}$/);
    expect(none.avatar_key).toBeNull();
    expect(lite.matches).toEqual(full.matches);
    expect(JSON.stringify(lite).length).toBeLessThan(
      JSON.stringify(full).length - 3000,
    );
  });

  it("las fotos llegan aparte y cuadran con su huella", async () => {
    await as(member);
    const lite = await rpc("league_snapshot_lite"),
      avatars = await rpc("league_avatars");
    expect(avatars).toEqual({ [withPhoto]: PHOTO });
    const [{ h }] = await query("select md5($1) h", [PHOTO]);
    expect(lite.players.find((p: any) => p.id === withPhoto).avatar_key).toBe(
      h,
    );
  });

  it("final_results y auditoría solo para administradores", async () => {
    await as(member);
    const player = await rpc("league_snapshot_lite");
    expect(player.seasons[0].final_results).toBeNull();
    expect(player.audit).toEqual([]);
    expect(await rpc("league_audit")).toEqual([]);
    await as(admin);
    const boss = await rpc("league_snapshot_lite");
    expect(boss.seasons[0].final_results).toEqual({ matches: [] });
    expect(boss.audit).toEqual([]);
    const audit = await rpc("league_audit");
    expect(audit).toHaveLength(1);
    expect(audit[0].action).toBe("player.save");
  });

  it("hereda los permisos de league_snapshot", async () => {
    await as(outsider);
    for (const fn of [
      "league_snapshot_lite",
      "league_avatars",
      "league_audit",
    ]) {
      let failed = false;
      try {
        await rpc(fn);
      } catch {
        failed = true;
      }
      expect(failed, fn).toBe(true);
    }
  });
});

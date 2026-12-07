import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
const db = new PGlite();
const id = (n: number) =>
  `93000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const league = id(1),
  admin = id(2),
  board = id(3),
  p = (n: number) => id(100 + n);
let season = "",
  cup = "",
  k: any,
  op = 500;
const query = async (sql: string, args: any[] = []) =>
  (await db.query<any>(sql, args)).rows;
async function as(user: string) {
  await query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
}
async function live(action: string, input: object = {}) {
  const v = await query("select public.live_session_command($1,$2,$3) v", [
    league,
    action,
    JSON.stringify({
      season_id: cup || season,
      session_id: k?.id,
      revision: k?.revision,
      operation_id: id(++op),
      ...input,
    }),
  ]);
  k = v[0].v;
  return k;
}
async function comp(action: string, input: object = {}) {
  return (
    await query("select public.competition_command($1,$2,$3) v", [
      league,
      action,
      JSON.stringify({ operation_id: id(++op), ...input }),
    ])
  )[0].v;
}
const lineup = () => ({
  red: { defender: p(0), forward: p(1) },
  blue: { defender: p(2), forward: p(3) },
});
beforeAll(async () => {
  await db.exec(
    "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;",
  );
  const dir = new URL("../supabase/migrations/", import.meta.url);
  for (const f of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort())
    await db.exec(await readFile(new URL(f, dir), "utf8"));
  await query("insert into auth.users(id) values($1),($2)", [admin, board]);
  await query("insert into public.leagues(id,name) values($1,'Afterwork QA')", [
    league,
  ]);
  await query(
    "insert into public.league_memberships(league_id,user_id,role) values($1,$2,'admin'),($1,$3,'scoreboard')",
    [league, admin, board],
  );
  for (let n = 0; n < 6; n++)
    await query(
      "insert into public.players(id,league_id,name) values($1,$2,$3)",
      [p(n), league, `P${n}`],
    );
  await as(admin);
  season = await comp("reset", {
    expected_matches: 0,
    expected_hash: "d41d8cd98f00b204e9800998ecf8427e",
    name: "T2",
  });
});
afterAll(() => db.close());
describe.sequential(
  "Afterwork table, physical scoreboard and daily trophy",
  () => {
    it("switches the table explicitly, preserving the queue and rejecting an unfinished League game", async () => {
      cup = await comp("cup.create", { name: "Copa del lunes", target: 2 });
      const c = (
        await query(
          "select starts_at=ends_at as same_day from public.seasons where id=$1",
          [cup],
        )
      )[0];
      expect(c.same_day).toBe(true);
      await expect(comp("cup.create", { name: "Duplicada" })).rejects.toThrow(
        /Termina la Copa/,
      );
      await live("join", {
        season_id: season,
        players: [0, 1, 2, 3, 4, 5].map(p),
      });
      await live("start", { season_id: season, lineup: lineup() });
      await live("goal", { season_id: season, team: "red", delta: 1 });
      const input = { id: cup, session_id: k.id, revision: k.revision };
      await expect(comp("cup.activate", input)).rejects.toThrow(
        /Termina la partida/,
      );
      await live("goal", { season_id: season, team: "red", delta: -1 });
      const operation_id = id(++op),
        activate = {
          id: cup,
          session_id: k.id,
          revision: k.revision,
          operation_id,
        };
      await comp("cup.activate", activate);
      await comp("cup.activate", activate);
      const active = await query(
        "select * from public.live_sessions where status='active'",
      );
      expect(active).toHaveLength(1);
      k = active[0];
      expect(k.season_id).toBe(cup);
      expect(k.state.target).toBe(2);
      expect(k.state.court).toBeNull();
      expect(k.state.queue.map((q: any) => q.id)).toEqual(
        [0, 1, 2, 3, 4, 5].map(p),
      );
    });
    it("accepts physical goal presses with a retained League ID only for the scoreboard and exact session revision", async () => {
      await live("start", { lineup: lineup() });
      await expect(
        live("goal", { season_id: season, team: "red", delta: 1 }),
      ).rejects.toThrow(/otra/);
      await as(board);
      const operation_id = id(++op),
        press = {
          season_id: season,
          team: "red",
          delta: 1,
          operation_id,
          session_id: k.id,
          revision: k.revision,
        };
      await live("goal", press);
      await live("goal", press);
      expect(k.state.goals.red).toBe(1);
      await expect(
        live("goal", {
          season_id: season,
          team: "red",
          delta: 1,
          revision: k.revision - 1,
        }),
      ).rejects.toThrow(/sesión ha cambiado/);
      await expect(
        live("goal", {
          season_id: season,
          team: "red",
          delta: 1,
          session_id: id(999),
        }),
      ).rejects.toThrow();
      await live("goal", { season_id: season, team: "red", delta: -1 });
      await as(admin);
    });
    it("requires a final for played cups and can prepare it on the occupied king-of-court table", async () => {
      await live("goal", { team: "red", delta: 2 });
      await live("result", { winner: "red" });
      expect(
        await query("select * from public.season_honours where season_id=$1", [
          cup,
        ]),
      ).toHaveLength(0);
      await expect(comp("cup.cancel", { id: cup })).rejects.toThrow(
        /necesita una final/,
      );
      await expect(live("close")).rejects.toThrow(/Jugad la final/);
      await expect(
        comp("cup.final", {
          id: cup,
          session_id: k.id,
          revision: k.revision - 1,
        }),
      ).rejects.toThrow(/mesa ha cambiado/);
      await comp("cup.final", {
        id: cup,
        session_id: k.id,
        revision: k.revision,
        best_of: 3,
      });
      k = (
        await query("select * from public.live_sessions where id=$1", [k.id])
      )[0];
      expect(k.state.cup_final).toBe(true);
      expect(k.state.series.best_of).toBe(3);
    });
    it("awards both champions exactly once after the deciding tennis game, including hardware presses", async () => {
      await as(board);
      for (let n = 0; n < 2; n++) {
        await live("goal", { season_id: season, team: "red", delta: 2 });
        const operation_id = id(++op),
          input = {
            season_id: season,
            winner: "red",
            operation_id,
            session_id: k.id,
            revision: k.revision,
          };
        await live("result", input);
        await live("result", input);
        expect(
          await query(
            "select * from public.season_honours where season_id=$1",
            [cup],
          ),
        ).toHaveLength(n === 0 ? 0 : 1);
      }
      const honours = (
        await query(
          "select awards from public.season_honours where season_id=$1",
          [cup],
        )
      )[0];
      expect(honours.awards[0].title).toBe("Campeones de Copa");
      expect(honours.awards[0].players.map((x: any) => x.id)).toEqual([
        p(0),
        p(1),
      ]);
      expect(
        (
          await query(
            "select count(*)::int n from public.matches where season_id=$1 and status='valid'",
            [cup],
          )
        )[0].n,
      ).toBe(3);
    });
    it("undo retracts the provisional trophy and a corrected final republishes it before closing", async () => {
      await live("undo", { season_id: season });
      expect(
        await query("select * from public.season_honours where season_id=$1", [
          cup,
        ]),
      ).toHaveLength(0);
      await live("goal", { team: "red", delta: 2 });
      await live("result", { winner: "red" });
      await as(admin);
      const operation_id = id(++op);
      await comp("cup.close", { id: cup, operation_id });
      await comp("cup.close", { id: cup, operation_id });
      expect(
        (await query("select status from public.seasons where id=$1", [cup]))[0]
          .status,
      ).toBe("closed");
      expect(
        await query("select * from public.season_honours where season_id=$1", [
          cup,
        ]),
      ).toHaveLength(1);
      expect(
        (
          await query("select status from public.seasons where id=$1", [season])
        )[0].status,
      ).toBe("active");
      await db.exec("set role authenticated");
      await expect(
        query("select public._cup_publish($1)", [cup]),
      ).rejects.toThrow(/permission denied/);
      await db.exec("reset role");
    });
  },
);

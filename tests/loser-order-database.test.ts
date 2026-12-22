import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";

// Orden entre los dos perdedores, con la cadena completa de migraciones.
const db = new PGlite();
const dir = new URL("../supabase/migrations/", import.meta.url);
const file = "20261222120000_losers_fewer_matches_first.sql";
const id = (n: number) =>
  `94000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const league = id(1),
  admin = id(2),
  p = (n: number) => id(100 + n);
interface Session {
  id: string;
  revision: number;
  state: { queue: { id: string }[]; court: unknown };
}
let season = "",
  k: Session | undefined,
  op = 500;
const query = async <T>(sql: string, args: unknown[] = []) =>
  (await db.query<T>(sql, args)).rows;
async function live(action: string, input: object = {}) {
  const rows = await query<{ v: Session }>(
    "select public.live_session_command($1,$2,$3) v",
    [
      league,
      action,
      JSON.stringify({
        season_id: season,
        session_id: k?.id,
        revision: k?.revision,
        operation_id: id(++op),
        ...input,
      }),
    ],
  );
  return (k = rows[0].v);
}
/** Pone la espera y las partidas de hoy de los dos de azul, y pierden. */
async function blueLoses(
  defender: { waited: number; played: number },
  forward: { waited: number; played: number },
) {
  await query(
    `update public.live_sessions set state=
      jsonb_set(jsonb_set(jsonb_set(state,'{court,blue,defender,waited}',to_jsonb($2::int)),
       '{court,blue,forward,waited}',to_jsonb($3::int)),'{played}',$4::jsonb) where id=$1`,
    [
      k!.id,
      defender.waited,
      forward.waited,
      JSON.stringify({ [p(2)]: defender.played, [p(3)]: forward.played }),
    ],
  );
  const { state } = await live("result", { winner: "red" });
  return state.queue.map((w) => w.id);
}

beforeAll(async () => {
  await db.exec(
    "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;",
  );
  for (const f of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort())
    await db.exec(await readFile(new URL(f, dir), "utf8"));
  await query("insert into auth.users(id) values($1)", [admin]);
  await query("insert into public.leagues(id,name) values($1,'Orden QA')", [
    league,
  ]);
  await query(
    "insert into public.league_memberships(league_id,user_id,role) values($1,$2,'admin')",
    [league, admin],
  );
  for (let n = 0; n < 6; n++)
    await query(
      "insert into public.players(id,league_id,name) values($1,$2,$3)",
      [p(n), league, `P${n}`],
    );
  await query("select set_config('request.jwt.claim.sub',$1,false)", [admin]);
  season = (
    await query<{ v: string }>(
      "select public.competition_command($1,'reset',$2) v",
      [
        league,
        JSON.stringify({
          operation_id: id(++op),
          expected_matches: 0,
          expected_hash: "d41d8cd98f00b204e9800998ecf8427e",
          name: "T2",
        }),
      ],
    )
  )[0].v;
}, 60000);
afterAll(() => db.close());

describe.sequential("Orden de los dos perdedores en el servidor", () => {
  const opening = async () => {
    if (k) await live("close");
    k = undefined;
    await live("join", { players: [0, 1, 2, 3, 4, 5].map(p) });
    await live("start", {
      lineup: {
        red: { defender: p(0), forward: p(1) },
        blue: { defender: p(2), forward: p(3) },
      },
    });
  };

  it("va antes quien ha jugado menos hoy, aunque el otro esperara más", async () => {
    await opening();
    expect(
      await blueLoses({ waited: 5, played: 4 }, { waited: 0, played: 1 }),
    ).toEqual([p(3), p(2)]);
  });

  it("con las mismas partidas, va antes quien esperó más", async () => {
    await opening();
    expect(
      await blueLoses({ waited: 1, played: 3 }, { waited: 2, played: 3 }),
    ).toEqual([p(3), p(2)]);
    await opening();
    expect(
      await blueLoses({ waited: 2, played: 3 }, { waited: 1, played: 3 }),
    ).toEqual([p(2), p(3)]);
  });

  it("no se aplica dos veces ni abre la función interna a los clientes", async () => {
    await expect(
      db.exec(await readFile(new URL(file, dir), "utf8")),
    ).rejects.toThrow(/no es el revisado/);
    await db.exec("rollback");
    const [acl] = await query<{ ok: boolean }>(
      "select has_function_privilege('authenticated','public._live_before_afterwork(uuid,text,jsonb)','execute') ok",
    );
    expect(acl.ok).toBe(false);
  });
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import type { LiveSession } from "../src/domain/live";
import { spinsOpen } from "../src/domain/coins";

const db = new PGlite();
const id = (n: number) =>
  `82000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const l = id(1),
  s = id(2),
  admin = id(3),
  viewer = id(4),
  p = (n: number) => id(20 + n);
let op = 100,
  k: LiveSession;

let current = "";
async function as(u: string) {
  current = u;
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [u]);
  await db.exec("set role authenticated");
}
/** Lee como superusuario: la app nunca consulta estas tablas en directo. */
async function readAs<T>(run: () => Promise<T>): Promise<T> {
  await db.exec("reset role");
  const out = await run();
  if (current) await as(current);
  return out;
}
async function live(action: string, fields: Record<string, unknown> = {}) {
  k = (
    await db.query<{ v: LiveSession }>(
      "select public.live_session_command($1,$2,$3) v",
      [
        l,
        action,
        JSON.stringify({
          season_id: s,
          session_id: k?.id,
          revision: k?.revision,
          expected_revision: k?.revision,
          operation_id: id(op++),
          ...fields,
        }),
      ],
    )
  ).rows[0].v;
  return k;
}
async function send(action: string, body: Record<string, unknown> = {}) {
  await db.query("select public.coins_command($1,$2,$3)", [
    l,
    action,
    JSON.stringify({ operation_id: id(op++), season_id: s, ...body }),
  ]);
}
const market = () =>
  readAs(async () => {
    const r = await db.query<{
      id: string;
      revision: number;
      odds: Record<string, number>;
    }>(
      "select m.id,l.revision,m.odds from public.coin_markets m join public.live_sessions l on l.id=m.session_id where m.status='open'",
    );
    return r.rows[0];
  });
const balance = () =>
  readAs(async () => {
    const r = await db.query<{ balance: string }>(
      "select balance from public.coin_wallets where player_id=$1",
      [p(7)],
    );
    return Number(r.rows[0]?.balance ?? 0);
  });
const tickets = () =>
  readAs(async () => {
    const r = await db.query<{
      id: string;
      stake: number;
      odds: string;
      returned: string;
    }>(
      "select id,stake,odds,returned from public.coin_tickets order by created_at",
    );
    return r.rows;
  });
beforeAll(async () => {
  await db.exec(
    "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;",
  );
  const dir = new URL("../supabase/migrations/", import.meta.url);
  for (const file of (await readdir(dir))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(await readFile(new URL(file, dir), "utf8"));
  await db.query("insert into auth.users(id) values($1),($2)", [admin, viewer]);
  await db.query(
    "insert into public.leagues(id,name) values($1,'Tickets QA')",
    [l],
  );
  await db.query(
    "insert into public.seasons(id,league_id,name,minimum,pair_minimum) values($1,$2,'QA',1,1)",
    [s, l],
  );
  await db.query(
    "insert into public.league_memberships(league_id,user_id,role) values($1,$2,'admin'),($1,$3,'player')",
    [l, admin, viewer],
  );
  for (let n = 1; n <= 7; n++)
    await db.query(
      "insert into public.players(id,league_id,name,account_id) values($1,$2,$3,$4)",
      [p(n), l, `Player ${n}`, n === 1 ? admin : n === 7 ? viewer : null],
    );
  await db.query("insert into public.coin_settings(league_id) values($1)", [l]);
  await as(admin);
  await live("join", { players: [1, 2, 3, 4].map(p) });
  await live("start", {
    lineup: {
      red: { defender: p(1), forward: p(2) },
      blue: { defender: p(3), forward: p(4) },
    },
  });
  // El espectador necesita cartera y saldo para poder apostar.
  await as(viewer);
  await send("claim");
}, 60000);
afterAll(() => db.close());

describe.sequential("Boletos de apuestas, ruleta y autoveto", () => {
  it("un boleto al ganador descuenta el saldo y guarda su cuota", async () => {
    await as(viewer);
    const m = await market();
    const before = await balance();
    await send("ticket", {
      market_id: m.id,
      revision: m.revision,
      stake: 5,
      legs: [{ kind: "winner", team: "red" }],
    });
    expect(await balance()).toBe(before - 5);
    const [t] = await tickets();
    expect(t.stake).toBe(5);
    expect(Number(t.odds)).toBeGreaterThanOrEqual(1.05);
  });

  it("el tope de coins es por partida, repartible entre boletos", async () => {
    await as(viewer);
    const m = await market();
    // Ya hay 5 comprometidos: 20 más llegan justo al tope de 25.
    await send("ticket", {
      market_id: m.id,
      revision: m.revision,
      stake: 20,
      legs: [{ kind: "winner", team: "blue" }],
    });
    expect(await tickets()).toHaveLength(2);
    await expect(
      send("ticket", {
        market_id: m.id,
        revision: m.revision,
        stake: 1,
        legs: [{ kind: "winner", team: "red" }],
      }),
    ).rejects.toThrow(/coins por partida/);
  });

  it("una combinada multiplica las cuotas de sus selecciones", async () => {
    await db.exec("reset role");
    await db.query("delete from public.coin_tickets");
    await db.query(
      "update public.coin_wallets set balance=100 where player_id=$1",
      [p(7)],
    );
    await as(viewer);
    const m = await market();
    await send("ticket", {
      market_id: m.id,
      revision: m.revision,
      stake: 10,
      legs: [
        { kind: "score", team: "red", win_goals: 3, lose_goals: 1 },
        { kind: "scorer", player_id: p(1), line: 1 },
      ],
    });
    const [t] = await tickets();
    const legs = (
      await db.query<{ odds: string }>(
        "select odds from public.coin_ticket_legs where ticket_id=$1",
        [t.id],
      )
    ).rows.map((r) => Number(r.odds));
    expect(legs).toHaveLength(2);
    expect(Number(t.odds)).toBeCloseTo(
      Math.round(legs[0] * legs[1] * 100) / 100,
      2,
    );
    expect(Number(t.odds)).toBeGreaterThan(Math.max(...legs));
  });

  it("rechaza un tipo repetido y un goleador que no juega", async () => {
    await as(viewer);
    const m = await market();
    await expect(
      send("ticket", {
        market_id: m.id,
        revision: m.revision,
        stake: 1,
        legs: [
          { kind: "winner", team: "red" },
          { kind: "score", team: "blue", win_goals: 3, lose_goals: 0 },
        ],
      }),
    ).rejects.toThrow(/ya incluye al ganador/);
    await expect(
      send("ticket", {
        market_id: m.id,
        revision: m.revision,
        stake: 1,
        legs: [{ kind: "scorer", player_id: p(6), line: 1 }],
      }),
    ).rejects.toThrow(/no está en la partida/);
  });

  it("la combinada acertada cobra y la fallada no", async () => {
    await db.exec("reset role");
    await db.query("delete from public.coin_tickets");
    await as(viewer);
    const m = await market();
    await send("ticket", {
      market_id: m.id,
      revision: m.revision,
      stake: 5,
      legs: [{ kind: "winner", team: "red" }],
    });
    const [acertada] = await tickets();
    await send("ticket", {
      market_id: m.id,
      revision: m.revision,
      stake: 5,
      legs: [{ kind: "winner", team: "blue" }],
    });
    // La partida acaba 3-1 para rojo, que es justo lo apostado arriba.
    await as(admin);
    for (let i = 0; i < 3; i++) await live("goal", { team: "red", delta: 1 });
    await live("goal", { team: "blue", delta: 1 });
    await live("result", { winner: "red" });
    await db.exec("reset role");
    const después = await tickets();
    const ganadora = después.find((t) => t.id === acertada.id)!;
    expect(Number(ganadora.returned)).toBe(
      Math.floor(ganadora.stake * Number(ganadora.odds)),
    );
    const perdedora = después.find((t) => t.id !== acertada.id)!;
    expect(Number(perdedora.returned)).toBe(0);
  });

  it("la ruleta abre de lunes a viernes, un giro al día", async () => {
    // La regla se comprueba día a día más abajo; aquí manda el día de hoy.
    const porDia = await readAs(async () =>
      (
        await db.query<{ dia: string; abierta: boolean }>(
          "select to_char(d,'Dy') dia, public._coin_spin_open(d) abierta from generate_series('2026-12-07'::timestamptz,'2026-12-13'::timestamptz,'1 day') d",
        )
      ).rows,
    );
    expect(porDia.filter((r) => r.abierta)).toHaveLength(5);
    expect(porDia.filter((r) => !r.abierta).map((r) => r.dia)).toEqual([
      "Sat",
      "Sun",
    ]);
    await as(viewer);
    if (!spinsOpen()) {
      await expect(send("spin")).rejects.toThrow(/lunes a viernes/);
      return;
    }
    const before = await balance();
    await send("spin");
    const after = await balance();
    expect(after).toBeGreaterThan(before);
    await expect(send("spin")).rejects.toThrow(/girado la ruleta hoy/);
    const [spin] = await readAs(
      async () =>
        (
          await db.query<{ amount: number }>(
            "select amount from public.coin_spins",
          )
        ).rows,
    );
    expect(after - before).toBe(spin.amount);
  });

  it("el autoveto bloquea apostar y girar, y solo lo levanta un admin", async () => {
    // El fin de semana la ruleta ni llega a mirar el veto: está cerrada.
    const alGirar = spinsOpen() ? /autoveto/ : /lunes a viernes/;
    await as(viewer);
    await send("exclude");
    await expect(send("spin")).rejects.toThrow(alGirar);
    await expect(
      send("ticket", { market_id: id(999), revision: 1, stake: 1, legs: [] }),
    ).rejects.toThrow(/autoveto/);
    // Nadie se levanta su propio veto.
    await expect(send("allow", { player_id: p(7) })).rejects.toThrow(
      /administradores/,
    );
    await as(admin);
    await send("allow", { player_id: p(7) });
    await as(viewer);
    await expect(send("spin")).rejects.toThrow(
      spinsOpen() ? /girado la ruleta hoy/ : /lunes a viernes/,
    );
  });
});

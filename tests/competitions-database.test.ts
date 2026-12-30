import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
const db = new PGlite();
const id = (n: number) =>
  `81000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const league = id(1),
  user = id(2),
  old = id(3),
  p = (n: number) => id(100 + n);
let season = "",
  cup = "",
  session = "",
  revision = 0;
let op = 500;
async function command(action: string, input: Record<string, unknown> = {}) {
  const r = await db.query<{ v: any }>(
    "select public.live_session_command($1,$2,$3) v",
    [
      league,
      action,
      JSON.stringify({
        season_id: cup,
        session_id: session || undefined,
        revision: session ? revision : undefined,
        operation_id: id(++op),
        ...input,
      }),
    ],
  );
  const v = r.rows[0].v;
  session = v.id;
  revision = v.revision;
  return v;
}
async function comp(action: string, input: object = {}) {
  return (
    await db.query<{ v: string }>(
      "select public.competition_command($1,$2,$3) v",
      [league, action, JSON.stringify({ operation_id: id(++op), ...input })],
    )
  ).rows[0].v;
}
beforeAll(async () => {
  await db.exec(
    "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;",
  );
  const dir = new URL("../supabase/migrations/", import.meta.url);
  for (const file of (await readdir(dir))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(await readFile(new URL(file, dir), "utf8"));
  await db.query<any>("insert into auth.users(id) values($1)", [user]);
  await db.query<any>(
    "insert into public.leagues(id,name) values($1,'Competition QA')",
    [league],
  );
  await db.query<any>(
    "insert into public.league_memberships(league_id,user_id,role) values($1,$2,'admin')",
    [league, user],
  );
  await db.query<any>(
    "insert into public.seasons(id,league_id,name) values($1,$2,'T1')",
    [old, league],
  );
  for (let i = 0; i < 6; i++)
    await db.query<any>(
      "insert into public.players(id,league_id,name) values($1,$2,$3)",
      [p(i), league, `P${i}`],
    );
  await db.query<any>(
    "insert into public.coin_settings(league_id) values($1)",
    [league],
  );
  await db.query<any>("select set_config('request.jwt.claim.sub',$1,false)", [
    user,
  ]);
  const mid = id(20);
  await db.query<any>(
    "insert into public.matches(id,league_id,season_id,winner,blue_score,red_score,created_by,operation_id) values($1,$2,$3,'red',1,3,$4,$5)",
    [mid, league, old, user, id(21)],
  );
  for (let i = 0; i < 4; i++)
    await db.query<any>(
      "insert into public.match_participants(match_id,league_id,player_id,team,position) values($1,$2,$3,$4,$5)",
      [
        mid,
        league,
        p(i),
        i < 2 ? "red" : "blue",
        i % 2 ? "forward" : "defender",
      ],
    );
});
afterAll(() => db.close());
describe.sequential("League and Cup production migration", () => {
  it("archives legacy results and resets a new era without deleting history", async () => {
    season = await comp("reset", {
      expected_matches: 1,
      expected_hash: (
        await db.query<any>(
          "select md5(string_agg(id::text||':'||revision::text||':'||status,',' order by id)) h from public.matches where league_id=$1",
          [league],
        )
      ).rows[0].h,
      name: "T2",
    });
    expect(
      (
        await db.query<any>(
          "select status,final_results from public.seasons where id=$1",
          [old],
        )
      ).rows[0],
    ).toMatchObject({ status: "closed" });
    expect(
      (await db.query<any>("select count(*)::int n from public.matches"))
        .rows[0].n,
    ).toBe(1);
    const ratings = await db.query<{ mmr: number; games: number }>(
      "select * from public._mmr_ratings($1)",
      [league],
    );
    expect(ratings.rows).toHaveLength(6);
    expect(ratings.rows.every((r) => r.mmr === 1000 && r.games === 0)).toBe(
      true,
    );
  });
  it("creates a separate cup and rejects a league tennis start", async () => {
    cup = await comp("cup.create", { name: "Afterwork QA", target: 2 });
    let v = await command("join", {
      season_id: season,
      players: [p(0), p(1), p(2), p(3)],
    });
    await expect(
      command("start", {
        season_id: season,
        lineup: {
          red: { defender: p(0), forward: p(1) },
          blue: { defender: p(2), forward: p(3) },
        },
        series: { best_of: 3 },
      }),
    ).rejects.toThrow(/tenis/);
    await command("close", { season_id: season });
    session = "";
    revision = 0;
    v = await command("join", { players: [p(0), p(1), p(2), p(3)] });
    expect(v.season_id).toBe(cup);
    await expect(
      command("goal", { season_id: season, team: "red", delta: 1 }),
    ).rejects.toThrow(/otra (competición|temporada)/);
  });
  it("stores durable tennis partials and credits the series bonus only once", async () => {
    await command("start", {
      lineup: {
        red: { defender: p(0), forward: p(1) },
        blue: { defender: p(2), forward: p(3) },
      },
      series: { best_of: 3 },
      is_final: true,
    });
    for (let g = 0; g < 2; g++) {
      await command("goal", { team: "red", delta: 2, player: p(0) });
      await command("result", { winner: "red" });
      const w = (
        await db.query<any>(
          "select balance from public.coin_wallets where season_id=$1 and player_id=$2",
          [cup, p(0)],
        )
      ).rows[0];
      expect(Number(w.balance)).toBe(g === 0 ? 100 : 105);
    }
    const matches = (
      await db.query<any>(
        "select series_id,goal_target,live_session_id,series_decider from public.matches where season_id=$1",
        [cup],
      )
    ).rows;
    expect(matches).toHaveLength(2);
    expect(
      matches.every(
        (m) =>
          m.series_id === matches[0].series_id &&
          m.goal_target === 2 &&
          m.live_session_id === session,
      ),
    ).toBe(true);
    expect(matches.filter((m) => m.series_decider)).toHaveLength(1);
    expect(
      (
        await db.query<any>(
          "select status from public.competition_series where season_id=$1",
          [cup],
        )
      ).rows[0].status,
    ).toBe("finished");
  });
  it("keeps League ratings at 1000 while general ratings reflect the Cup", async () => {
    const global = (
      await db.query<{ mmr: number }>(
        "select mmr from public._mmr_ratings($1) where player_id=$2",
        [league, p(0)],
      )
    ).rows[0];
    expect(global.mmr).toBeGreaterThan(1000);
    const own = (
      await db.query<{ mmr: number }>(
        "select mmr from public._competition_ratings($1,$2,false) where player_id=$3",
        [league, season, p(0)],
      )
    ).rows[0];
    expect(own.mmr).toBe(1000);
  });
  it("undo restores the final and refunds its win bonus before retrying", async () => {
    await command("undo");
    expect(
      (
        await db.query<any>(
          "select cup_result from public.seasons where id=$1",
          [cup],
        )
      ).rows[0].cup_result,
    ).toBeNull();
    expect(
      Number(
        (
          await db.query<any>(
            "select balance from public.coin_wallets where season_id=$1 and player_id=$2",
            [cup, p(0)],
          )
        ).rows[0].balance,
      ),
    ).toBe(100);
    await command("goal", { team: "red", delta: 2, player: p(0) });
    await command("result", { winner: "red" });
    expect(
      Number(
        (
          await db.query<any>(
            "select balance from public.coin_wallets where season_id=$1 and player_id=$2",
            [cup, p(0)],
          )
        ).rows[0].balance,
      ),
    ).toBe(105);
  });
  it("publishes Cup winners independently of the active League", async () => {
    await comp("cup.close", { id: cup });
    expect(
      (
        await db.query<any>("select status from public.seasons where id=$1", [
          cup,
        ])
      ).rows[0].status,
    ).toBe("closed");
    expect(
      (
        await db.query<any>("select status from public.seasons where id=$1", [
          season,
        ])
      ).rows[0].status,
    ).toBe("active");
    expect(
      (
        await db.query<any>(
          "select awards from public.season_honours where season_id=$1",
          [cup],
        )
      ).rows[0].awards[0].title,
    ).toBe("Campeones de Copa");
  });
  it("buys cosmetics once, fixes server prices and protects the coins classification", async () => {
    await db.query<any>("update public.players set account_id=$1 where id=$2", [
      user,
      p(0),
    ]);
    const operation = id(++op),
      input = {
        operation_id: operation,
        item_id: "glasses",
        expected_cost: 40,
        season_id: season,
      };
    await db.query<any>("select public.shop_command($1,'buy',$2)", [
      league,
      JSON.stringify(input),
    ]);
    await db.query<any>("select public.shop_command($1,'buy',$2)", [
      league,
      JSON.stringify(input),
    ]);
    const snapshot = (
      await db.query<any>("select public.coins_snapshot($1,$2) v", [
        league,
        season,
      ])
    ).rows[0].v;
    expect(Number(snapshot.wallet.balance)).toBe(60);
    expect(snapshot.standings[0].score).toBe(100);
    await expect(
      db.query<any>("select public.shop_command($1,'buy',$2)", [
        league,
        JSON.stringify({ ...input, operation_id: id(++op) }),
      ]),
    ).rejects.toThrow(/Ya tienes/);
    await expect(
      db.query<any>("select public.shop_command($1,'buy',$2)", [
        league,
        JSON.stringify({
          ...input,
          item_id: "cap",
          expected_cost: 1,
          operation_id: id(++op),
        }),
      ]),
    ).rejects.toThrow(/precio/);
    await expect(
      db.query<any>("select public.shop_command($1,'buy',$2)", [
        league,
        JSON.stringify({
          ...input,
          item_id: "crown",
          expected_cost: 150,
          operation_id: id(++op),
        }),
      ]),
    ).rejects.toThrow(/insuficientes/);
  });
  it("equips only owned cosmetics and exposes the outfit, not the sprite, in snapshots", async () => {
    await expect(
      db.query<any>("select public.shop_command($1,'equip',$2)", [
        league,
        JSON.stringify({ operation_id: id(++op), items: ["crown"] }),
      ]),
    ).rejects.toThrow(/tuyos/);
    await db.query<any>("select public.shop_command($1,'equip',$2)", [
      league,
      JSON.stringify({ operation_id: id(++op), items: ["glasses"] }),
    ]);
    const snapshot = (
      await db.query<any>("select public.league_snapshot($1) v", [league])
    ).rows[0].v;
    expect(snapshot.loadouts[p(0)]).toEqual(["glasses"]);
    expect(snapshot.character_assets).toBeUndefined();
  });
  it("keeps sprites private to authenticated league members", async () => {
    await db.query<any>(
      "insert into public.character_assets(player_id,league_id,version,data_url) values($1,$2,'qa','data:image/webp;base64,AA==')",
      [p(0), league],
    );
    await db.exec("set role anon");
    await expect(
      db.query<any>("select * from public.character_assets"),
    ).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
    await db.query<any>("select set_config('request.jwt.claim.sub',$1,false)", [
      id(999),
    ]);
    await db.exec("set role authenticated");
    expect(
      (await db.query<any>("select * from public.character_assets")).rows,
    ).toHaveLength(0);
    await db.exec("reset role");
    await db.query<any>("select set_config('request.jwt.claim.sub',$1,false)", [
      user,
    ]);
    await db.exec("set role authenticated");
    expect(
      (await db.query<any>("select player_id from public.character_assets"))
        .rows,
    ).toHaveLength(1);
    await expect(
      db.query<any>("delete from public.character_assets"),
    ).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
  });
  it("keeps retired purchases visible and equippable while blocking new sales", async () => {
    await db.exec(
      "update public.cosmetic_catalog set enabled=false where id='glasses'",
    );
    const snapshot = (
      await db.query<any>("select public.shop_snapshot($1) v", [league])
    ).rows[0].v;
    expect(snapshot.catalog.find((c: any) => c.id === "glasses")).toMatchObject(
      { enabled: false },
    );
    await db.query("select public.shop_command($1,'equip',$2)", [
      league,
      JSON.stringify({ operation_id: id(++op), items: ["glasses"] }),
    ]);
    const other = id(777);
    await db.query("insert into auth.users(id) values($1)", [other]);
    await db.query(
      "insert into public.league_memberships(league_id,user_id,role) values($1,$2,'player')",
      [league, other],
    );
    await db.query("update public.players set account_id=$1 where id=$2", [
      other,
      p(1),
    ]);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      other,
    ]);
    const otherSnapshot = (
      await db.query<any>("select public.shop_snapshot($1) v", [league])
    ).rows[0].v;
    expect(otherSnapshot.catalog.some((c: any) => c.id === "glasses")).toBe(
      false,
    );
    await expect(
      db.query("select public.shop_command($1,'buy',$2)", [
        league,
        JSON.stringify({
          operation_id: id(++op),
          item_id: "glasses",
          expected_cost: 40,
          season_id: season,
        }),
      ]),
    ).rejects.toThrow(/precio/);
    await db.exec(
      "update public.cosmetic_catalog set enabled=true where id='visor-cordoba'",
    );
    await expect(
      db.query("select public.shop_command($1,'buy',$2)", [
        league,
        JSON.stringify({
          operation_id: id(++op),
          item_id: "visor-cordoba",
          expected_cost: 65,
          season_id: season,
        }),
      ]),
    ).rejects.toThrow(/Actualiza/);
    const opid = id(++op),
      input = {
        operation_id: opid,
        item_id: "visor-cordoba",
        supported_items: ["visor-cordoba"],
        expected_cost: 65,
        season_id: season,
      };
    await db.query("select public.shop_command($1,'buy',$2)", [
      league,
      JSON.stringify(input),
    ]);
    await db.query("select public.shop_command($1,'buy',$2)", [
      league,
      JSON.stringify(input),
    ]);
    expect(
      Number(
        (
          await db.query<any>(
            "select balance from public.coin_wallets where season_id=$1 and player_id=$2",
            [season, p(1)],
          )
        ).rows[0].balance,
      ),
    ).toBe(35);
    await db.query("select public.shop_command($1,'equip',$2)", [
      league,
      JSON.stringify({ operation_id: id(++op), items: ["visor-cordoba"] }),
    ]);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user,
    ]);
  });
  it("saves validated appearance atomically without charging or changing someone else's player", async () => {
    const appearance = {
      version: 1,
      face: "custom",
      skin: "#ddb08d",
      hairColor: "#211a19",
      hair: "swept",
      shirt: "#1da099",
      shorts: "#21193c",
      boots: "#21193c",
      number: 7,
      eyes: "green",
      beard: true,
    };
    const balance = await db.query(
      "select id,balance from public.coin_wallets order by id",
    );
    const input = {
      operation_id: id(++op),
      items: [],
      appearance,
      player_id: p(1),
    };
    await db.query("select public.shop_command($1,'equip',$2)", [
      league,
      JSON.stringify(input),
    ]);
    await db.query("select public.shop_command($1,'equip',$2)", [
      league,
      JSON.stringify(input),
    ]);
    const snap = (
      await db.query<any>("select public.league_snapshot($1) v", [league])
    ).rows[0].v;
    expect(snap.appearances[p(0)]).toEqual(appearance);
    expect(snap.appearances[p(1)]).toBeUndefined();
    expect(
      (await db.query("select id,balance from public.coin_wallets order by id"))
        .rows,
    ).toEqual(balance.rows);
    for (const bad of [
      { ...appearance, skin: "url(https://evil.test)" },
      { ...appearance, number: 100 },
      { ...appearance, number: "7" },
      { ...appearance, face: "unknown" },
      { ...appearance, extra: 1 },
      null,
      [],
    ])
      await expect(
        db.query("select public.shop_command($1,'equip',$2)", [
          league,
          JSON.stringify({
            operation_id: id(++op),
            items: [],
            appearance: bad,
          }),
        ]),
      ).rejects.toThrow(/Aspecto/);
    await db.query("delete from public.character_assets where player_id=$1", [
      p(0),
    ]);
    await expect(
      db.query("select public.shop_command($1,'equip',$2)", [
        league,
        JSON.stringify({
          operation_id: id(++op),
          items: [],
          appearance: { ...appearance, face: "real" },
        }),
      ]),
    ).rejects.toThrow(/cara real/);
  });
  it("buys a supported celebration once and equips it with a retired owned piece without reducing the coins score", async () => {
    await db.exec(
      "update public.cosmetic_catalog set enabled=true where id='celebration-salute'",
    );
    const wallet = (
      await db.query<any>(
        "select id,balance from public.coin_wallets where season_id=$1 and player_id=$2",
        [season, p(0)],
      )
    ).rows[0];
    const before = (
      await db.query<any>("select public._wallet_competition_score($1) v", [
        wallet.id,
      ])
    ).rows[0].v;
    await expect(
      db.query("select public.shop_command($1,'buy',$2)", [
        league,
        JSON.stringify({
          operation_id: id(++op),
          item_id: "celebration-salute",
          expected_cost: 60,
          season_id: season,
        }),
      ]),
    ).rejects.toThrow(/Actualiza/);
    const input = {
      operation_id: id(++op),
      item_id: "celebration-salute",
      supported_items: ["celebration-salute"],
      expected_cost: 60,
      season_id: season,
    };
    await db.query("select public.shop_command($1,'buy',$2)", [
      league,
      JSON.stringify(input),
    ]);
    await db.query("select public.shop_command($1,'buy',$2)", [
      league,
      JSON.stringify(input),
    ]);
    await db.query("select public.shop_command($1,'equip',$2)", [
      league,
      JSON.stringify({
        operation_id: id(++op),
        items: ["glasses", "celebration-salute"],
      }),
    ]);
    const result = (
      await db.query<any>("select public.shop_snapshot($1) v", [league])
    ).rows[0].v;
    expect(result.equipped).toEqual(["glasses", "celebration-salute"]);
    expect(result.appearance).toMatchObject({ face: "custom", number: 7 });
    expect(
      (
        await db.query<any>("select public._wallet_competition_score($1) v", [
          wallet.id,
        ])
      ).rows[0].v,
    ).toBe(before);
    expect(
      (
        await db.query<any>(
          "select count(*)::int n from public.coin_ledger where reference_id=$1",
          [input.operation_id],
        )
      ).rows[0].n,
    ).toBe(1);
  });
  it("stages the weekly selection and protects purchases, saved outfits and retired ownership", async () => {
    await db.exec("begin");
    try {
      const owner = id(881);
      await db.query("insert into auth.users(id) values($1)", [owner]);
      await db.query(
        "insert into public.league_memberships(league_id,user_id,role) values($1,$2,'player')",
        [league, owner],
      );
      await db.query("update public.players set account_id=$1 where id=$2", [
        owner,
        p(5),
      ]);
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
        owner,
      ]);
      await db.query("select public.coins_command($1,'claim',$2)", [
        league,
        JSON.stringify({ season_id: season, operation_id: id(++op) }),
      ]);
      await db.query(
        "update public.coin_wallets set balance=400 where season_id=$1 and player_id=$2",
        [season, p(5)],
      );
      const pieces = [
        ["shirt-faro", 85],
        ["shorts-banda", 60],
        ["base-noche", 115],
      ] as const;
      const buy = (
        item_id: string,
        cost: number,
        supported: string[],
        operation_id = id(++op),
      ) =>
        db.query("select public.shop_command($1,'buy',$2)", [
          league,
          JSON.stringify({
            season_id: season,
            item_id,
            expected_cost: cost,
            supported_items: supported,
            operation_id,
          }),
        ]);
      const rejected = async (run: () => Promise<unknown>, message: RegExp) => {
        await db.exec("savepoint rejected_purchase");
        try {
          await expect(run()).rejects.toThrow(message);
        } finally {
          await db.exec(
            "rollback to savepoint rejected_purchase;release savepoint rejected_purchase",
          );
        }
      };
      for (const [item, cost] of pieces)
        await rejected(() => buy(item, cost, [item]), /precio/);
      await db.exec(
        "update public.cosmetic_catalog set enabled=true where collection_key='2026-12-30-noche';set role authenticated",
      );
      for (const [item, cost] of pieces) {
        await rejected(() => buy(item, cost, []), /Actualiza/);
        await rejected(() => buy(item, cost - 1, [item]), /precio/);
        const operation = id(++op);
        await buy(item, cost, [item], operation);
        await buy(item, cost, [item], operation);
      }
      const items = pieces.map(([id]) => id);
      const appearance = {
        version: 1,
        face: "custom",
        skin: "#ddb08d",
        hair: "swept",
        hairColor: "#211a19",
        eyes: "green",
        beard: false,
        shirt: "#1da099",
        shorts: "#21193c",
        boots: "#21193c",
        number: 9,
      };
      await db.query("select public.shop_command($1,'equip',$2)", [
        league,
        JSON.stringify({ operation_id: id(++op), items, appearance }),
      ]);
      const snap = (
        await db.query<any>("select public.shop_snapshot($1) v", [league])
      ).rows[0].v;
      expect(snap.equipped).toEqual(items);
      expect(snap.appearance).toEqual(appearance);
      const coins = (
        await db.query<any>("select public.coins_snapshot($1,$2) v", [
          league,
          season,
        ])
      ).rows[0].v;
      expect(Number(coins.wallet.balance)).toBe(140);
      expect(
        Number(coins.standings.find((w: any) => w.player_id === p(5)).score),
      ).toBe(400);
      const leagueSnap = (
        await db.query<any>("select public.league_snapshot($1) v", [league])
      ).rows[0].v;
      expect(leagueSnap.loadouts[p(5)]).toEqual(items);
      expect(leagueSnap.appearances[p(5)]).toEqual(appearance);
      await db.exec(
        "reset role;update public.cosmetic_catalog set enabled=false where collection_key='2026-12-30-noche';set role authenticated",
      );
      const retired = (
        await db.query<any>("select public.shop_snapshot($1) v", [league])
      ).rows[0].v;
      expect(retired.owned).toEqual(expect.arrayContaining(items));
      expect(
        retired.catalog
          .filter((c: any) => items.includes(c.id))
          .every((c: any) => !c.enabled),
      ).toBe(true);
      await db.query("select public.shop_command($1,'equip',$2)", [
        league,
        JSON.stringify({ operation_id: id(++op), items, appearance }),
      ]);
    } finally {
      await db.exec("rollback;reset role");
    }
  });
  it("grants optional VIPs only from the previous published league and expires them next season", async () => {
    await db.query(
      "update public.seasons set starts_at='2026-01-01',competition_kind='league' where id=$1",
      [old],
    );
    await db.query(
      "update public.seasons set starts_at='2026-11-28' where id=$1",
      [season],
    );
    await db.query(
      "insert into public.season_honours(season_id,league_id,awards,published_by) values($1,$2,$3,$4) on conflict(season_id) do update set awards=excluded.awards",
      [
        old,
        league,
        JSON.stringify([
          { title: "Campeón de liga", players: [{ id: p(0) }] },
          { title: "Bota de Oro", players: [{ id: p(0) }] },
          { title: "Mejor defensa", players: [{ id: p(1) }] },
        ]),
        user,
      ],
    );
    const snap = (
      await db.query<any>("select public.shop_snapshot($1) v", [league])
    ).rows[0].v;
    expect(snap.owned).toEqual(
      expect.arrayContaining(["vip-gold", "vip-boots"]),
    );
    expect(snap.owned).not.toContain("vip-gloves");
    await db.query("select public.shop_command($1,'equip',$2)", [
      league,
      JSON.stringify({
        operation_id: id(++op),
        items: ["vip-gold", "vip-boots"],
      }),
    ]);
    await expect(
      db.query("select public.shop_command($1,'equip',$2)", [
        league,
        JSON.stringify({ operation_id: id(++op), items: ["vip-gloves"] }),
      ]),
    ).rejects.toThrow(/tuyos/);
    await expect(
      db.query("select public.shop_command($1,'buy',$2)", [
        league,
        JSON.stringify({
          operation_id: id(++op),
          item_id: "vip-gloves",
          expected_cost: 1,
          season_id: season,
          supported_items: ["vip-gloves"],
        }),
      ]),
    ).rejects.toThrow(/precio/);
    await db.query("update public.seasons set status='closed' where id=$1", [
      season,
    ]);
    await db.query(
      "insert into public.seasons(league_id,name,starts_at,status,competition_kind) values($1,'T3','2027-01-01','active','league')",
      [league],
    );
    const next = (
      await db.query<any>("select public.league_snapshot($1) v", [league])
    ).rows[0].v;
    expect(next.loadouts[p(0)]).toEqual([]);
    expect(
      (await db.query<any>("select public.shop_snapshot($1) v", [league]))
        .rows[0].v.owned,
    ).not.toContain("vip-gold");
  });
  it("keeps appearance member-only and revokes internal reward helpers from API roles", async () => {
    await db.exec("set role authenticated");
    await expect(
      db.query("select public._character_rewards($1,$2)", [league, p(0)]),
    ).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub','',false)");
    await db.exec("set role anon");
    await expect(
      db.query("select appearance from public.character_loadouts"),
    ).rejects.toThrow(/permission denied/);
    await expect(
      db.query("select public.shop_snapshot($1)", [league]),
    ).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user,
    ]);
  });
});

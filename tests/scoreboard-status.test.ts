import { describe, expect, it } from "vitest";
import {
  formatLatency,
  formatUptime,
  LOST_MS,
  parseBeat,
  scoreboardStatus,
  UNSEEN_MS,
} from "../src/domain/scoreboard-status";

describe("estado del marcador", () => {
  it("espera antes de dar por ausente un marcador no visto", () => {
    expect(scoreboardStatus(null, 0, UNSEEN_MS - 1).kind).toBe("waiting");
    expect(scoreboardStatus(null, 0, UNSEEN_MS + 1).kind).toBe("unseen");
  });

  it("conectado mientras llegan latidos y perdido tras tres fallos", () => {
    const beat = { at: 1000, rssi: -60 };
    expect(scoreboardStatus(beat, 0, 1000 + LOST_MS)).toMatchObject({
      kind: "online",
      weak: false,
    });
    expect(scoreboardStatus(beat, 0, 1001 + LOST_MS).kind).toBe("lost");
  });

  it("avisa de señal WiFi débil", () => {
    expect(scoreboardStatus({ at: 0, rssi: -80 }, 0, 0)).toMatchObject({
      weak: true,
    });
  });

  it("no se fía del payload del canal", () => {
    expect(parseBeat(null, 5)).toBeNull();
    expect(parseBeat("x", 5)).toBeNull();
    expect(
      parseBeat({ rssi: "-60", fw: 3, err: "", uptime: Infinity }, 5),
    ).toEqual({
      at: 5,
      fw: undefined,
      rssi: undefined,
      uptime: undefined,
      pending: undefined,
      heap: undefined,
      err: undefined,
      lat: undefined,
      poll: undefined,
      fails: undefined,
      drops: undefined,
    });
    expect(parseBeat({ fw: "a".repeat(200) }, 5)?.fw).toHaveLength(64);
  });

  it("marca el marcador como lento si los goles tardan o deja de leer", () => {
    expect(scoreboardStatus({ at: 0, lat: 400, poll: 1 }, 0, 0)).toMatchObject({
      kind: "online",
      slow: false,
    });
    expect(scoreboardStatus({ at: 0, lat: 3500 }, 0, 0)).toMatchObject({
      slow: true,
    });
    expect(scoreboardStatus({ at: 0, poll: 25 }, 0, 0)).toMatchObject({
      slow: true,
    });
    // Firmware anterior: sin métricas, nunca «lento».
    expect(scoreboardStatus({ at: 0 }, 0, 0)).toMatchObject({ slow: false });
    expect(
      parseBeat({ lat: 420, poll: -1, fails: 3, drops: 1 }, 5),
    ).toMatchObject({ lat: 420, poll: -1, fails: 3, drops: 1 });
  });

  it("formatea la latencia de un gol", () => {
    expect(formatLatency(420)).toBe("420 ms");
    expect(formatLatency(1530)).toBe("1,5 s");
  });

  it("formatea el tiempo encendido", () => {
    expect(formatUptime(125)).toBe("2 min");
    expect(formatUptime(3 * 3600 + 120)).toBe("3 h 2 min");
    expect(formatUptime(50 * 3600)).toBe("2 d 2 h");
  });
});

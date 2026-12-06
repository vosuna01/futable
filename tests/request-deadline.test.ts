import { describe, it, expect, vi } from "vitest";
import { withDeadline } from "../src/data/supabase";

describe("Las peticiones no se quedan colgadas", () => {
  it("corta la que no contesta y avisa en claro", async () => {
    // Una petición que nunca resuelve, como la que deja la app colgada.
    const muerta = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      })) as typeof fetch;
    await expect(withDeadline(muerta, 20)("/x")).rejects.toThrow(
      /tardado demasiado/,
    );
  });

  it("deja pasar la respuesta normal y limpia su reloj", async () => {
    vi.useFakeTimers();
    const viva = (async () => new Response("ok")) as typeof fetch;
    const r = await withDeadline(viva, 20)("/x");
    expect(await r.text()).toBe("ok");
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });

  it("respeta una cancelación de quien llama, sin disfrazarla", async () => {
    const fuera = new AbortController();
    const espera = ((_i: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      })) as typeof fetch;
    const call = withDeadline(espera, 5000)("/x", { signal: fuera.signal });
    fuera.abort();
    await expect(call).rejects.toThrow(/Aborted/);
  });
});

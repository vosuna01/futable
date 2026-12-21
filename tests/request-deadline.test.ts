import { afterEach, describe, it, expect, vi } from "vitest";
import { withDeadline } from "../src/data/supabase";

describe("Las peticiones no se quedan colgadas", () => {
  afterEach(() => vi.useRealTimers());

  it("mantiene el límite mientras llega el cuerpo, aunque ya haya cabeceras", async () => {
    vi.useFakeTimers();
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    const partial = (async (_input: RequestInfo | URL, init?: RequestInit) =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            stream = controller;
            controller.enqueue(new TextEncoder().encode('{"revision":'));
            init?.signal?.addEventListener("abort", () =>
              controller.error(new DOMException("Aborted", "AbortError")),
            );
          },
        }),
        { headers: { "Content-Type": "application/json" } },
      )) as typeof fetch;
    let outcome: unknown;
    const call = withDeadline(
      partial,
      20,
    )("/x")
      .then((response) => response.json())
      .catch((error: unknown) => {
        outcome = error;
      });
    try {
      await vi.advanceTimersByTimeAsync(25);
      expect(outcome).toBeInstanceOf(Error);
      expect((outcome as Error).message).toMatch(/tardado demasiado/);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      stream.error(new DOMException("Test finished", "AbortError"));
      await call;
    }
  });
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

  it("conserva estado, cabeceras y respuestas sin cuerpo", async () => {
    const json = (async () =>
      new Response('{"saved":true}', {
        status: 201,
        statusText: "Created",
        headers: { "Content-Type": "application/json", "X-Revision": "2" },
      })) as typeof fetch;
    const response = await withDeadline(json)("/x");
    expect(response.status).toBe(201);
    expect(response.statusText).toBe("Created");
    expect(response.headers.get("X-Revision")).toBe("2");
    expect(await response.json()).toEqual({ saved: true });
    const empty = (async () =>
      new Response(null, { status: 204 })) as typeof fetch;
    expect((await withDeadline(empty)("/x")).status).toBe(204);
  });

  it("acepta un 204 que trae cuerpo vacío, como en Safari/iOS", async () => {
    // WebKit entrega `body` no nulo en los 204 de las RPC `void`
    // (coins_command, shop_command): la ruleta salía en rojo aunque se guardase.
    const webkit204 = (async () =>
      ({
        status: 204,
        statusText: "No Content",
        headers: new Headers({ "X-Revision": "3" }),
        body: new ReadableStream(),
        arrayBuffer: async () => new ArrayBuffer(0),
      }) as unknown as Response) as typeof fetch;
    const response = await withDeadline(webkit204)("/x");
    expect(response.status).toBe(204);
    expect(response.headers.get("X-Revision")).toBe("3");
    expect(response.body).toBeNull();
  });

  it("respeta también una señal ya cancelada incluida en un Request", async () => {
    const caller = new AbortController();
    caller.abort();
    const send = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      init?.signal?.throwIfAborted();
      return new Response("ok");
    }) as typeof fetch;
    const request = new Request("https://example.test/x", {
      signal: caller.signal,
    });
    await expect(withDeadline(send)(request)).rejects.toMatchObject({
      name: "AbortError",
    });
  });
});

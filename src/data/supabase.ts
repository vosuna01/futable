import { createClient } from "@supabase/supabase-js";
import backendSettings from "./backend-settings.json";
export const passwordFlow =
  typeof location !== "undefined" &&
  /type=(recovery|invite)/.test(location.hash);
// These are public client settings, protected by Auth, RLS and checked RPCs.
// Never place a secret key or service_role key here.
const url = import.meta.env.VITE_SUPABASE_URL || backendSettings.url,
  key =
    import.meta.env.VITE_SUPABASE_ANON_KEY || backendSettings.publishableKey;
const customProject = url !== backendSettings.url;
export const authSettings =
  url && key
    ? { url: `${url.replace(/\/$/, "")}/auth/v1/settings`, publishableKey: key }
    : null;
export const emailConfirmationRequired =
  import.meta.env.VITE_EMAIL_CONFIRMATION_REQUIRED === "true" ||
  (import.meta.env.VITE_EMAIL_CONFIRMATION_REQUIRED !== "false" &&
    (customProject || backendSettings.emailConfirmationRequired));
export const emailDeliveryEnabled =
  import.meta.env.VITE_EMAIL_DELIVERY_ENABLED === "true" ||
  (import.meta.env.VITE_EMAIL_DELIVERY_ENABLED !== "false" &&
    (customProject || backendSettings.emailDeliveryEnabled));
/**
 * Ninguna petición espera para siempre.
 *
 * Sin límite, una consulta que se queda a medias (la base de datos ocupada,
 * el móvil cambiando de wifi a datos) deja su promesa sin resolver, y con
 * ella el cerrojo que impide pisar una operación con la siguiente: la app se
 * queda colgada, sin recargar y sin dejar apuntar más goles hasta reiniciarla.
 * El límite incluye descargar el cuerpo: recibir las cabeceras no significa
 * haber recibido el resultado. Los websockets de Realtime no pasan por aquí.
 */
export const DEADLINE = 15000;
// Estados que por especificación no pueden llevar cuerpo.
const NULL_BODY = new Set([101, 103, 204, 205, 304]);
export function withDeadline(
  send: typeof fetch,
  wait = DEADLINE,
): typeof fetch {
  return async (input, init) => {
    const abort = new AbortController();
    const caller =
      init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const cancel = () => abort.abort(caller?.reason);
    if (caller?.aborted) cancel();
    else caller?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(() => abort.abort(), wait);
    try {
      const response = await send(input, { ...init, signal: abort.signal });
      if (!response.body) return response;
      // Supabase consumes complete JSON responses. Buffer them within the same
      // deadline so a stalled body cannot leave its caller's lock held forever.
      const body = await response.arrayBuffer();
      // Safari/iOS da un `body` (vacío) también en 204: rehacer la respuesta
      // con él lanza TypeError y una RPC `void` ya guardada parecería fallida.
      return new Response(NULL_BODY.has(response.status) ? null : body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    } catch (e) {
      if (abort.signal.aborted && !caller?.aborted)
        throw new Error(
          "La conexión ha tardado demasiado. Vuelve a intentarlo",
        );
      throw e;
    } finally {
      clearTimeout(timer);
      caller?.removeEventListener("abort", cancel);
    }
  };
}

export const supabase =
  url && key
    ? createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
        global: { fetch: withDeadline(fetch) },
      })
    : null;

/**
 * ¿La página ya corre el código que trae el service worker en espera?
 *
 * `sw.js` sirve la navegación pidiéndola primero a la red, así que al abrir la
 * app casi siempre llega el código nuevo aunque el worker nuevo siga «en
 * espera» detrás del viejo. Solo hay versión pendiente de verdad si alguno de
 * los recursos de `/assets/` que usa esta página no está en la lista del
 * worker nuevo (p. ej. la tablet de pared, que pasa horas abierta).
 */
export function runsWaitingVersion(running: string[], shell: string[]) {
  const assets = running
    .map((url) => {
      try {
        return new URL(url, "http://x").pathname;
      } catch {
        return "";
      }
    })
    .filter((path) => /\/assets\/[^/]+$/.test(path));
  if (!assets.length) return false;
  const precached = new Set(shell);
  return assets.every((path) => precached.has(path));
}

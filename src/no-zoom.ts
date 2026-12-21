/**
 * La app instalada no debe ampliarse con los dedos: así se siente como una
 * app y no como una web. El viewport (`user-scalable=no`) basta en Android;
 * Safari en iPhone lo ignora, así que además se cancelan sus gestos de
 * pellizco y cualquier movimiento con dos dedos. El zoom del navegador de
 * escritorio (Ctrl + rueda) no se toca.
 */
export function blockPinchZoom(target: Document = document) {
  const stop = (e: Event) => e.preventDefault();
  for (const type of ["gesturestart", "gesturechange", "gestureend"])
    target.addEventListener(type, stop, { passive: false });
  target.addEventListener(
    "touchmove",
    (e) => {
      if ((e as TouchEvent).touches.length > 1) e.preventDefault();
    },
    { passive: false },
  );
}

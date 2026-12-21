/**
 * Ángulo final de la ruleta para que la flecha (arriba, 0°) señale la casilla
 * `index` de `slices`. La frenada es ease-out cúbica: arranca a 3·Δ/T, así que
 * con Δ ≥ v·T/3 no hay tirón al pasar del giro libre a la frenada.
 */
export function wheelStop(
  angle: number,
  index: number,
  slices: number,
  speed: number,
  brake: number,
): number {
  const centre = (index + 0.5) * (360 / slices);
  const min = angle + (speed * brake) / 3;
  const want = (((-centre - min) % 360) + 360) % 360;
  return min + want;
}

/** Casilla que señala la flecha con la cara girada `angle` grados. */
export function wheelSlice(angle: number, slices: number): number {
  const under = (((-angle % 360) + 360) % 360) / (360 / slices);
  return Math.floor(under) % slices;
}

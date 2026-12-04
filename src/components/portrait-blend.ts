// Portrait processing stays in memory; no new face image is exported or uploaded.
let mask: HTMLCanvasElement | undefined;
export function neckOpacity(x: number, y: number) {
  if (y <= 171) return 1;
  const t = Math.min(1, (y - 171) / 34);
  const halfWidth = 72 + (23 - 72) * Math.min(1, t * 1.65);
  const edge = Math.max(0, Math.min(1, (halfWidth - Math.abs(x - 136)) / 9));
  const fade = Math.max(0, Math.min(1, (204 - y) / 21));
  return edge * edge * (3 - 2 * edge) * fade * fade * (3 - 2 * fade);
}
export function softenPortraitNeck(ctx: CanvasRenderingContext2D) {
  if (!mask) {
    mask = document.createElement("canvas");
    mask.width = 272;
    mask.height = 205;
    const m = mask.getContext("2d")!,
      pixels = m.createImageData(272, 205);
    for (let y = 0; y < 205; y++)
      for (let x = 0; x < 272; x++) {
        const i = (y * 272 + x) * 4;
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 255;
        pixels.data[i + 3] = Math.round(255 * neckOpacity(x, y));
      }
    m.putImageData(pixels, 0, 0);
  }
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(mask, 0, 0);
  ctx.restore();
}
export function portraitSkin(
  ctx: CanvasRenderingContext2D,
): [number, number, number] | null {
  // Prefer the actual neck, then cheeks. Exclude shirt, beard and transparent pixels.
  for (const [x, y, w, h] of [
    [121, 172, 30, 19],
    [128, 112, 16, 16],
  ]) {
    const data = ctx.getImageData(x, y, w, h).data,
      colors: number[][] = [];
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      if (
        data[i + 3] > 220 &&
        r > g * 1.05 &&
        g > b + 5 &&
        r > 75 &&
        r < 246 &&
        r - g < 95
      )
        colors.push([r, g, b]);
    }
    if (colors.length >= 12)
      return [0, 1, 2].map(
        (c) =>
          colors.map((v) => v[c]).sort((a, b) => a - b)[
            Math.floor(colors.length / 2)
          ],
      ) as [number, number, number];
  }
  return null;
}

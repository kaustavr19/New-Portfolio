/* Shared pixel drawing for snowballs and snowmen. Heights count up from the ground. */

export const SNOW_PAL = {
  dark: { o: "#000000", snow: "#ffffff", shade: "#cdd3d9", coal: "#0d0f12", stick: "#7a838d" },
  light: { o: "#111111", snow: "#ffffff", shade: "#cdd3d9", coal: "#0d0f12", stick: "#4b525a" },
} as const;

export type SnowPal = (typeof SNOW_PAL)[keyof typeof SNOW_PAL];

export function snowPen(ctx: CanvasRenderingContext2D, rows: number, pal: SnowPal) {
  const px = (x: number, up: number, color: string, w = 1, h = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), rows - 1 - Math.round(up), w, h);
  };
  /* A snowball: outline, white, shaded underneath. `turn` spins its flecks as it rolls. */
  const ball = (cx: number, cy: number, r: number, turn?: number) => {
    const x0 = Math.round(cx), y0 = Math.round(cy), R = Math.ceil(r) + 1;
    const inside = (dx: number, dy: number) => dx * dx + dy * dy <= (r + 0.35) ** 2;
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        if (inside(dx, dy)) px(x0 + dx, y0 + dy, dy - dx * 0.35 < -r * 0.45 ? pal.shade : pal.snow);
        else if (y0 + dy > 0 && (inside(dx - 1, dy) || inside(dx + 1, dy) || inside(dx, dy - 1) || inside(dx, dy + 1))) px(x0 + dx, y0 + dy, pal.o);
      }
    if (turn !== undefined && r > 1.6)
      for (const a of [0, 2.2, 4.1]) px(x0 + Math.cos(a - turn) * r * 0.6, y0 + Math.sin(a - turn) * r * 0.6, pal.shade);
  };
  return { px, ball };
}

"use client";

import { useEffect, useRef } from "react";
import { useA11y } from "@/lib/a11y";
import { onTread, snowDepth, useSnow } from "@/lib/snow";
import { useInkScheme } from "@/lib/theme";

/* ──────────────────────────────────────────────────────────
   Pixel snowdrifts, in the husky's pixel size. Place one inside a
   positioned parent:

     pill    along the top edge of a pill (the dock, the phone Ask bar);
             puffs when its input is focused
     window  a thinner dusting on a window's top edge. Starts bare, shakes
             off when the window moves, settles again once it is still.
             The parent is a stand-in as tall as twice the corner radius
     ground  mounds along the bottom of the parent, highest in the corners;
             the pointer (or a finger) brushes it away and it drifts back

   All of them build up slowly, are trodden down where the husky walks and
   refill. Reduce motion: a settled drift that never moves.
   ────────────────────────────────────────────────────────── */

const CELL = 2; // CSS px per snow pixel
const IDLE_MS = 110;
const ACTIVE_MS = 33;
const BRUSH = 30; // cells cleared either side of the pointer
const BRUSH_HOLD_MS = 3_000; // bare this long before it starts drifting back

const COLORS = {
  dark: { snow: "#ffffff", shade: "#cdd3d9", line: null },
  light: { snow: "#ffffff", shade: "#dfe4e9", line: "#8b9199" }, // outlined, or it vanishes on paper
} as const;

type Variant = "pill" | "window" | "ground";
type Flake = { x: number; y: number; vx: number; vy: number };

/* Heights are in cells at `i` cells from the centre, so they survive resizes.
   air: headroom above the edge, for spray. sink: how far down the rounded ends snow holds. */
const wave = (i: number, a: number, b: number, c: number) => Math.sin(i * 0.071) * a + Math.sin(i * 0.137 + 2) * b + Math.sin(i * 0.41 + 1) * c;
const KIND: Record<Variant, { air: number; sink: number; refill: number; height: (i: number, half: number) => number }> = {
  pill: { air: 14, sink: 5, refill: 9, height: (i) => Math.max(1, 3.7 + wave(i, 1.7, 1.1, 0.35)) },
  window: { air: 12, sink: 3, refill: 14, height: (i) => Math.max(1, 2 + wave(i + 40, 0.8, 0.6, 0.3)) },
  ground: { air: 24, sink: 0, refill: 5, height: (i, half) => Math.max(2, 5 + wave(i * 0.6, 2, 1.4, 0.4) + (Math.abs(i) / half) ** 4 * 8) },
};

export default function SnowDrift({ variant = "pill" }: { variant?: Variant }) {
  const snowing = useSnow();
  const { motionReduced } = useA11y();
  return snowing ? <Drift still={motionReduced} variant={variant} /> : null;
}

function Drift({ still, variant }: { still: boolean; variant: Variant }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scheme = useInkScheme();
  const { air: AIR, sink: SINK, refill, height } = KIND[variant];
  const ROWS = AIR + SINK;

  useEffect(() => {
    const cv = ref.current, host = cv?.parentElement, ctx = cv?.getContext("2d");
    if (!cv || !host || !ctx) return;
    const { snow, shade, line } = COLORS[scheme];
    let n = 0;
    let heights = new Float32Array(0);
    let targets = new Float32Array(0);
    let edge = new Int8Array(0); // cells the parent's edge has dropped at each column
    let bareUntil = new Float64Array(0); // brushed columns wait before refilling
    let brush: { x: number; y: number } | null = null;
    let brushedAt = -1e9;
    let flakes: Flake[] = [];
    let timer: number | undefined;
    let lastPaint = "";

    const layout = () => {
      const w = host.offsetWidth, R = variant === "ground" ? 0 : host.offsetHeight / 2;
      const count = Math.floor(w / CELL);
      if (!count || count === n) return;
      const old = heights, shift = Math.round((old.length - count) / 2);
      n = count;
      targets = new Float32Array(n);
      heights = new Float32Array(n);
      edge = new Int8Array(n);
      bareUntil = new Float64Array(n);
      const depth = still ? 1 : variant === "window" ? 0 : snowDepth();
      for (let i = 0; i < n; i++) {
        const x = Math.min(i + 0.5, n - i - 0.5) * CELL; // distance from the nearer end
        const drop = x >= R ? 0 : R - Math.sqrt(R * R - (R - x) ** 2);
        edge[i] = Math.min(SINK, Math.round(drop / CELL));
        // thin out as the edge curves away; too steep to hold any past SINK
        targets[i] = drop > SINK * CELL ? 0 : height(i - n / 2, n / 2) * (1 - drop / (SINK * CELL + 1));
        heights[i] = old[i + shift] ?? targets[i] * depth;
      }
      cv.width = n;
      cv.height = ROWS;
      cv.style.width = `${n * CELL}px`;
      lastPaint = "";
    };

    const paint = () => {
      const key = heights.reduce((s, h) => s + String.fromCharCode(48 + Math.round(h)), "") + flakes.map((f) => `${f.x | 0},${f.y | 0}`).join();
      if (key === lastPaint) return;
      lastPaint = key;
      ctx.clearRect(0, 0, n, ROWS);
      for (let i = 0; i < n; i++) {
        const h = Math.round(heights[i]);
        if (h <= 0) continue;
        const base = AIR + edge[i], top = base - h;
        ctx.fillStyle = snow;
        ctx.fillRect(i, top, 1, h);
        ctx.fillStyle = shade;
        if (h > 1) ctx.fillRect(i, base - 1, 1, 1);
        if (line) {
          // one pixel above, plus the sides of any step
          ctx.fillStyle = line;
          const left = i ? AIR + edge[i - 1] - Math.round(heights[i - 1]) : base;
          const right = i < n - 1 ? AIR + edge[i + 1] - Math.round(heights[i + 1]) : base;
          ctx.fillRect(i, top - 1, 1, 1);
          if (left > top + 1) ctx.fillRect(i, top, 1, left - top - 1);
          if (right > top + 1) ctx.fillRect(i, top, 1, right - top - 1);
        }
      }
      for (const f of flakes) {
        if (line) {
          ctx.fillStyle = line;
          ctx.fillRect((f.x | 0) - 1, f.y | 0, 3, 1);
          ctx.fillRect(f.x | 0, (f.y | 0) - 1, 1, 3);
        }
        ctx.fillStyle = snow;
        ctx.fillRect(f.x | 0, f.y | 0, 1, 1);
      }
    };

    const step = (dt: number, settle: boolean) => {
      const depth = variant === "window" ? 1 : snowDepth();
      const k = 1 - Math.exp(-dt / refill);
      const now = performance.now();
      if (settle) for (let i = 0; i < n; i++) if (now >= bareUntil[i]) heights[i] += (targets[i] * depth - heights[i]) * k;
      for (const f of flakes) {
        f.vy += 70 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
      }
      flakes = flakes.filter((f) => {
        const i = f.x | 0;
        return i >= 0 && i < n && f.y < AIR + edge[i] - heights[i];
      });
    };

    /* Press the snow down between two columns and throw some of it up. */
    const disturb = (from: number, to: number, keep: number, spray: number, dir: number) => {
      for (let i = Math.max(0, from | 0); i <= Math.min(n - 1, to); i++) {
        const was = heights[i];
        heights[i] = Math.min(was, targets[i] * keep);
        if (was >= 1 && flakes.length < 60 && Math.random() < spray)
          flakes.push({ x: i + 0.5, y: AIR + edge[i] - was - 1, vx: dir * (6 + Math.random() * 22) + (Math.random() - 0.5) * 14, vy: -14 - Math.random() * 22 });
      }
    };

    /* Sweep a gap under the pointer, with sloping sides. Covers the ground since the last call. */
    const sweep = (from: number, to: number, y: number) => {
      const now = performance.now(), a = Math.min(from, to), b = Math.max(from, to), dir = Math.sign(to - from);
      for (let i = Math.max(0, Math.floor(a - BRUSH)); i <= Math.min(n - 1, b + BRUSH); i++) {
        const away = Math.max(0, a - i, i - b), was = heights[i];
        // only where the pointer is down at the snow, not just passing overhead
        if (y < AIR - targets[i] - 6) continue;
        heights[i] = Math.min(was, targets[i] * Math.max(0, (away - BRUSH + 9) / 9));
        bareUntil[i] = now + BRUSH_HOLD_MS;
        if (was - heights[i] > 1) {
          brushedAt = now;
          if (flakes.length < 90 && Math.random() < 0.5)
            flakes.push({ x: i + 0.5, y: AIR - was - 1, vx: dir * (6 + Math.random() * 26) + (Math.random() - 0.5) * 18, vy: -12 - Math.random() * 26 });
        }
      }
    };

    /* A moving window loses its snow a clump at a time, trailing behind it. */
    const shed = (dx: number, dy: number) => {
      const clumps = Math.min(6, 1 + Math.hypot(dx, dy) / 12);
      for (let c = 0; c < clumps; c++) {
        const at = Math.random() * n;
        disturb(at, at + 10 + Math.random() * 22, 0, 0.3, dx ? -Math.sign(dx) : 0);
      }
    };

    layout();
    if (still) heights.set(targets);
    paint();

    const ro = new ResizeObserver(() => {
      layout();
      if (still) heights.set(targets);
      paint();
    });
    ro.observe(host);
    if (still) return () => ro.disconnect();

    let last = performance.now(), movedAt = -1e9;
    let was: DOMRect | null = null;
    const tick = () => {
      const now = performance.now();
      if (!document.hidden) {
        if (variant === "window") {
          const r = host.getBoundingClientRect();
          const dx = was ? r.left - was.left : 0, dy = was ? r.top - was.top : 0;
          if (Math.abs(dx) + Math.abs(dy) > 1) {
            movedAt = now;
            shed(dx, dy);
          }
          was = r;
        }
        if (brush) sweep(brush.x, brush.x, brush.y); // keep it clear under a resting pointer
        step(Math.min(0.2, (now - last) / 1000), now - movedAt > 700);
        paint();
      }
      last = now;
      timer = window.setTimeout(tick, flakes.length || now - movedAt < 700 || now - brushedAt < 700 ? ACTIVE_MS : IDLE_MS);
    };
    tick();

    const offTread = onTread((t) => {
      const r = cv.getBoundingClientRect();
      if (Math.abs(t.y - (r.top + AIR * CELL)) > 14) return; // someone else's snow
      const x = (t.x - r.left) / CELL;
      disturb(x, x + t.width / CELL, 0.4, t.spray, t.dir);
    });
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName !== "INPUT") return;
      const r = el.getBoundingClientRect(), left = cv.getBoundingClientRect().left;
      disturb((r.left - left) / CELL, (r.right - left) / CELL, 0.55, 0.35, 0);
    };
    if (variant === "pill") host.addEventListener("focusin", onFocus);

    const onBrush = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom) {
        brush = null;
        return;
      }
      const at = { x: (e.clientX - r.left) / CELL, y: (e.clientY - r.top) / CELL };
      sweep(brush?.x ?? at.x, at.x, at.y);
      brush = at;
    };
    const offBrush = (e: PointerEvent) => {
      if (e.type === "pointerleave" || e.pointerType !== "mouse") brush = null;
    };
    if (variant === "ground") {
      window.addEventListener("pointermove", onBrush, { passive: true });
      window.addEventListener("pointerup", offBrush);
      window.addEventListener("pointercancel", offBrush);
      document.documentElement.addEventListener("pointerleave", offBrush);
    }

    return () => {
      window.clearTimeout(timer);
      ro.disconnect();
      offTread();
      host.removeEventListener("focusin", onFocus);
      window.removeEventListener("pointermove", onBrush);
      window.removeEventListener("pointerup", offBrush);
      window.removeEventListener("pointercancel", offBrush);
      document.documentElement.removeEventListener("pointerleave", offBrush);
    };
  }, [scheme, still, variant, AIR, SINK, ROWS, refill, height]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      data-snow-drift={variant}
      style={{ position: "absolute", left: 0, ...(variant === "ground" ? { bottom: 0 } : { top: -AIR * CELL }), height: ROWS * CELL, imageRendering: "pixelated", pointerEvents: "none" }}
    />
  );
}

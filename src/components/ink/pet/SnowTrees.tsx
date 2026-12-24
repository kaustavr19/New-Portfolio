"use client";

import { useEffect, useRef } from "react";
import { useA11y } from "@/lib/a11y";
import { uiThock } from "@/lib/ink-sound";
import { snowDepth, treadSnow, useSnow } from "@/lib/snow";
import { useInkScheme } from "@/lib/theme";
import { getPerch } from "./perches";
import { SNOW_PAL } from "./snow-draw";

/* ──────────────────────────────────────────────────────────
   Christmas trees on the dock (two) and the phone Ask bar (one), for as
   long as it snows. Like Santa they keep their own colours. Snow gathers
   on the branches; click a tree to shake it off.

   roam  desktop: a layer of its own that follows the dock, so the trees
         stand behind the husky, the snowmen and any window.
   Reduce motion: the lights stay lit and the snow drops without a wobble.
   ────────────────────────────────────────────────────────── */

const GREEN = { lit: "#3f9d5a", mid: "#2b7a43", dark: "#1b5530", trunk: "#7a5233", star: "#ffd45c" };
const LIGHTS = [["#ff4b3e", "#7d2a25"], ["#6fb0ff", "#31557f"], ["#ffd45c", "#80692c"]]; // on, dim
const SHAKE_MS = 700, REGROW_MS = 25_000;

type Shape = { tiers: [from: number, to: number, half: number][]; trunk: number };
const TALL: Shape = { tiers: [[0, 9, 5], [7, 17, 8], [15, 26, 11]], trunk: 4 };
const SMALL: Shape = { tiers: [[0, 6, 3], [4, 11, 5], [9, 17, 8]], trunk: 3 };
const STAR = 3; // rows above the branches

const noise = (x: number, y: number) => Math.abs(Math.sin(x * 12.99 + y * 78.23) * 43758.5) % 1;

/* The branches as a grid of colour keys; null is empty. */
function grow({ tiers }: Shape) {
  const half = tiers[tiers.length - 1][2], rows = tiers[tiers.length - 1][1] + 1;
  const reach = Array.from({ length: rows }, (_, y) =>
    Math.max(...tiers.map(([a, b, h], k) => (y < a || y > b ? -1 : Math.round((k ? h * 0.35 : 0) + (h - (k ? h * 0.35 : 0)) * ((y - a) / (b - a)))))),
  );
  const has = (x: number, y: number) => y >= 0 && y < rows && Math.abs(x) <= reach[y];
  const cells: { x: number; y: number; color: string; light: number; snow: number }[] = [];
  let lights = 0;
  for (let y = 0; y < rows; y++)
    for (let x = -half; x <= half; x++) {
      if (!has(x, y)) continue;
      const hem = !has(x, y + 1) || (reach[y + 1] ?? 0) < reach[y];
      const bulb = y > 2 && Math.abs(x) < reach[y] && (((x * 2 + y * 3) % 13) + 13) % 13 === 0;
      cells.push({
        x, y,
        color: hem ? GREEN.dark : x < -reach[y] * 0.2 ? GREEN.lit : x > reach[y] * 0.45 ? GREEN.dark : GREEN.mid,
        light: bulb ? lights++ : -1,
        // how settled the snow has to be before this spot turns white; 2 = never
        snow: !has(x, y - 1) ? 0.15 + noise(x, y) * 0.5 : !has(x, y - 2) && noise(x, y) < 0.45 ? 0.75 : 2,
      });
    }
  return { cells, half, rows };
}

export default function SnowTrees({ scale = 2, roam = false }: { scale?: number; roam?: boolean }) {
  return useSnow() ? <Grove scale={scale} roam={roam} /> : null;
}

function Grove({ scale, roam }: { scale: number; roam: boolean }) {
  const ref = useRef<HTMLDivElement>(null);

  // Follow the dock, which widens and narrows as windows open.
  useEffect(() => {
    if (!roam) return;
    let seen: HTMLElement | undefined;
    const ro = new ResizeObserver(() => place());
    const place = () => {
      const el = ref.current, dock = getPerch("dock")?.el;
      if (!el || !dock) return;
      if (dock !== seen) {
        ro.disconnect();
        ro.observe((seen = dock));
      }
      const r = dock.getBoundingClientRect();
      el.style.left = `${r.left}px`;
      el.style.width = `${r.width}px`;
      el.style.top = `${r.top + 1}px`;
      el.style.visibility = "visible";
    };
    place();
    const id = window.setInterval(place, 1000);
    window.addEventListener("resize", place);
    return () => {
      ro.disconnect();
      window.clearInterval(id);
      window.removeEventListener("resize", place);
    };
  }, [roam]);

  return (
    <div
      ref={ref}
      aria-hidden
      data-snow-trees
      style={{ height: 0, pointerEvents: "none", ...(roam ? { position: "fixed", zIndex: 5, visibility: "hidden" } : { position: "absolute", left: 0, right: 0, top: 1 }) }}
    >
      {roam ? (
        <>
          <Tree shape={TALL} scale={scale} at={{ left: 30 }} />
          <Tree shape={SMALL} scale={scale} at={{ right: 34 }} />
        </>
      ) : (
        <Tree shape={SMALL} scale={scale} at={{ left: 22 }} />
      )}
    </div>
  );
}

function Tree({ shape, scale, at }: { shape: Shape; scale: number; at: { left?: number; right?: number } }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const shaken = useRef(-1e9);
  const wake = useRef(() => {});
  const scheme = useInkScheme();
  const { motionReduced: still, soundEffects } = useA11y();
  const pad = 4, half = shape.tiers[shape.tiers.length - 1][2];
  const cols = (half + pad) * 2 + 1, rows = 1 + STAR + shape.tiers[shape.tiers.length - 1][1] + 1 + shape.trunk;

  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const pal = SNOW_PAL[scheme];
    const { cells, rows: leaves } = grow(shape);
    const top = 1 + STAR, mid = half + pad;
    let timer = 0, falling: { x: number; y: number; vx: number; vy: number }[] = [], burstAt = shaken.current;

    const paint = () => {
      const now = performance.now(), since = now - shaken.current;
      const amount = Math.min(still ? 1 : snowDepth(), since < SHAKE_MS ? 0 : (since - SHAKE_MS) / REGROW_MS);
      const wobble = still || since > SHAKE_MS ? 0 : Math.sin(since / 38) * 2.2 * (1 - since / SHAKE_MS);
      const lean = (y: number) => Math.round(wobble * (1 - y / rows));
      ctx.clearRect(0, 0, cols, rows);
      const dot = (x: number, y: number, color: string) => {
        ctx.fillStyle = color;
        ctx.fillRect(mid + x + lean(y), y, 1, 1);
      };
      // outline first, then everything over it
      for (const c of cells) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(c.x + dx, top + c.y + dy, pal.o);
      for (let y = 0; y < shape.trunk; y++) for (let x = -2; x <= 2; x++) dot(x, top + leaves + y, Math.abs(x) === 2 ? pal.o : GREEN.trunk);
      for (const c of cells) {
        const on = c.light >= 0 && (still || Math.sin(now / 900 + c.light * 2.4) > -0.35);
        dot(c.x, top + c.y, c.light >= 0 ? LIGHTS[c.light % 3][on ? 0 : 1] : amount >= c.snow ? pal.snow : c.color);
      }
      for (const [x, y] of [[0, 0], [-1, 1], [0, 1], [1, 1], [-2, 1], [2, 1], [-1, 2], [1, 2], [0, 2]]) dot(x, 1 + y, GREEN.star);

      if (!still) {
        if (burstAt !== shaken.current) {
          burstAt = shaken.current;
          falling = cells.filter((c) => c.snow < 1 && Math.random() < 0.6).map((c) => ({ x: c.x, y: top + c.y, vx: (Math.random() - 0.5) * 0.7, vy: Math.random() * 0.4 }));
        }
        for (const f of falling) {
          f.x += f.vx;
          f.y += f.vy += 0.13;
          ctx.fillStyle = scheme === "light" ? "#aab1b9" : pal.snow; // white flecks vanish on paper
          ctx.fillRect(Math.round(mid + f.x), Math.round(f.y), 1, 1);
        }
        falling = falling.filter((f) => f.y < rows);
      }
      return falling.length > 0 || since < SHAKE_MS;
    };
    const tick = () => {
      window.clearTimeout(timer);
      const busy = !document.hidden && paint();
      timer = window.setTimeout(tick, busy ? 33 : 300);
    };
    wake.current = tick;
    tick();
    return () => window.clearTimeout(timer);
  }, [shape, scheme, still, cols, rows, half]);

  const shake = () => {
    const cv = ref.current;
    if (!cv || performance.now() - shaken.current < SHAKE_MS) return;
    shaken.current = performance.now();
    const r = cv.getBoundingClientRect();
    if (!still) treadSnow({ x: r.left, y: r.bottom, width: r.width, dir: 1, spray: 0.25 });
    if (soundEffects) uiThock();
    wake.current();
  };

  return (
    <canvas
      ref={ref}
      data-snow-tree
      width={cols}
      height={rows}
      onClick={shake}
      style={{ position: "absolute", bottom: 0, ...at, width: cols * scale, height: rows * scale, imageRendering: "pixelated", pointerEvents: "auto", cursor: "pointer", touchAction: "manipulation" }}
    />
  );
}

"use client";

import { useEffect, useRef } from "react";
import { useA11y } from "@/lib/a11y";
import { sleighBells } from "@/lib/ink-sound";
import { isSantaSeason, santaPreview, useSnow } from "@/lib/snow";

/* ──────────────────────────────────────────────────────────
   Santa and four reindeer cross the sky now and then, behind the widgets
   and windows. The one full-colour thing in InkOS, which is fine because
   it is brief: first after about 40 seconds, then once a minute.
   20 December to 1 January, only while it snows, never with Reduce motion.
   ?santa=on previews him within a couple of seconds.
   ────────────────────────────────────────────────────────── */

const C: Record<string, string> = {
  o: "#1a1210", // outline
  b: "#a5673a", d: "#5f3a20", l: "#d9ae7e", a: "#d8b98a", k: "#1a1210", n: "#2a1a14", N: "#ff3b30",
  r: "#d8232a", R: "#9c1520", w: "#ffffff", s: "#f2c39b", p: "#e58f7b", y: "#f3b93b", g: "#8a6a3f", G: "#6b4f2c",
};

const DEER_TOP = [
  "............a..a.a..",
  "............aa.aa...",
  ".............aaa....",
  ".............bab....",
  ".............bbbb...",
  ".............bbkbb..",
  ".............bbbbbn.",
  "............bbbllb..",
  ".w..........rrrb....",
  ".wbbbbbbbbbbyrr.....",
  ".bbbbbbbbbbbbbb.....",
  "..bbbbbbbbbbbbb.....",
  "..bbllllllbbbb......",
];
const DEER = [
  [...DEER_TOP, ".bbb......bbbbb.....", "bb.bb......b..bbb...", "d...dd....dd....dd.."],
  [...DEER_TOP, "..bbb......bbb......", "...bbb....bb.bb.....", "....dd.....dd.dd...."],
];
const SLEIGH = [
  "...............rrr............",
  ".............rrrrrr...........",
  "...........wwrrrrrr...........",
  "............wwwwwwww..........",
  ".............ssssss...........",
  "....ggg......sksskpp..........",
  "...gggggg....wwwwwww..........",
  "..gggGgggg...wwwwwww..........",
  "..ggGggggg..rwwwwwwr..........",
  "..yyyyyyyy..rrwwwwrrr.........",
  "..ggGggggg.rrrrwwrrrrr........",
  "..gggGgggg.rrrrrrrrrrrww......",
  "rr.ggggggg.rrrrrrrrr..kk....rr",
  "rrrrrrrrrrrrrrrrrrrrrrrr...rrr",
  "yrrrrrrrrrrrrkkyykkrrrrrrrrrry",
  ".RrrrrrrrrrrrrrrrrrrrrrrrrrrR.",
  ".yyyyyyyyyyyyyyyyyyyyyyyyyyyy.",
  "..RRRRRRRRRRRRRRRRRRRRRRRRRR..",
  "....RRRRRRRRRRRRRRRRRRRRRR....",
  ".....y......y......y.....y...y",
  "yyyyyyyyyyyyyyyyyyyyyyyyyyyyy.",
];

const TRAIL = 46, SPACING = 23, HERD = 4;
const DEER_X = TRAIL + SLEIGH[0].length + 6;
const COLS = DEER_X + HERD * SPACING + 2, ROWS = 32;
const SLEIGH_Y = 8;
const EVERY_MS = 60_000; // from the start of one flight to the start of the next

/* Rows of characters → a bitmap with a dark outline, like the husky's. */
function bitmap(rows: string[], swap?: Record<string, string>) {
  const w = rows[0].length + 2, h = rows.length + 2;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const at = (i: number, j: number) => {
    const ch = rows[j]?.[i];
    return ch && ch !== "." ? (swap?.[ch] ?? ch) : null;
  };
  for (let j = -1; j <= rows.length; j++)
    for (let i = -1; i <= rows[0].length; i++) {
      const ch = at(i, j) ?? (at(i - 1, j) || at(i + 1, j) || at(i, j - 1) || at(i, j + 1) ? "o" : null);
      if (!ch) continue;
      x.fillStyle = C[ch];
      x.fillRect(i + 1, j + 1, 1, 1);
    }
  return c;
}

export default function Santa({ scale = 2 }: { scale?: number }) {
  const snowing = useSnow();
  const { motionReduced } = useA11y();
  return snowing && !motionReduced ? <Flights scale={scale} /> : null;
}

function Flights({ scale }: { scale: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current, ctx = cv?.getContext("2d"), host = cv?.parentElement;
    if (!cv || !ctx || !host) return;
    const deer = DEER.map((f) => bitmap(f)), lead = DEER.map((f) => bitmap(f, { n: "N" })), sleigh = bitmap(SLEIGH);
    const width = COLS * scale;
    let raf = 0, timer = 0;

    const draw = (t: number) => {
      ctx.clearRect(0, 0, COLS, ROWS);
      const bob = (i: number) => Math.round(Math.sin(t * 3.2 - i * 0.9) * 1.4);
      // gold dust behind the runners
      for (let i = 0; i < 26; i++) {
        const life = (i / 26 + t * 0.55) % 1;
        ctx.globalAlpha = (1 - life) * (Math.sin(t * 9 + i * 2.1) > -0.3 ? 0.9 : 0.25);
        ctx.fillStyle = i % 3 ? C.y : C.w;
        ctx.fillRect(Math.round(TRAIL - life * TRAIL), Math.round(SLEIGH_Y + 18 + Math.sin(i * 5.3) * 4 + life * 4), 1, 1);
      }
      ctx.globalAlpha = 1;
      const sy = SLEIGH_Y + bob(0);
      // reins, from his mitten through each collar
      ctx.fillStyle = C.y;
      let px = TRAIL + 25, py = sy + 13;
      for (let i = 0; i < HERD; i++) {
        const qx = DEER_X + i * SPACING + 13, qy = 5 + 10 + bob(i + 1);
        for (let x = px; x <= qx; x++) ctx.fillRect(x, Math.round(py + ((qy - py) * (x - px)) / (qx - px)), 1, 1);
        px = qx;
        py = qy;
      }
      ctx.drawImage(sleigh, TRAIL, sy);
      for (let i = 0; i < HERD; i++) {
        const gallop = Math.floor(t * 5 + i * 0.5) % 2;
        ctx.drawImage((i === HERD - 1 ? lead : deer)[gallop], DEER_X + i * SPACING, 5 + bob(i + 1));
      }
    };

    const fly = () => {
      const W = host.clientWidth, H = host.clientHeight;
      if (document.hidden || !W || !H) {
        timer = window.setTimeout(fly, 5_000); // wait for someone to be looking
        return;
      }
      const small = W < 768;
      const dir = Math.random() < 0.5 ? 1 : -1;
      // phones: below the lock screen clock, above the home screen apps
      const y = H * (small ? 0.43 + Math.random() * 0.02 : 0.08 + Math.random() * 0.2);
      const speed = small ? 75 : 125, span = W + width * 2;
      let t0 = 0, lastDraw = 0, lastBell = 0;
      cv.style.visibility = "visible";
      const step = (now: number) => {
        t0 ||= now;
        const t = (now - t0) / 1000, d = t * speed;
        if (d > span) {
          cv.style.visibility = "hidden";
          timer = window.setTimeout(fly, Math.max(5_000, EVERY_MS - (now - t0)));
          return;
        }
        raf = requestAnimationFrame(step);
        const k = d / span, x = dir === 1 ? d - width : W + width - d - width;
        cv.style.transform = `translate(${x}px, ${y - Math.sin(k * Math.PI) * H * (small ? 0.015 : 0.05)}px) scaleX(${dir})`;
        if (now - lastDraw > 33) {
          lastDraw = now;
          draw(t);
        }
        const onScreen = d > width * 0.4 && d < W + width * 0.6;
        if (onScreen && now - lastBell > 430) {
          lastBell = now;
          sleighBells(Math.max(0, Math.min(1, (x + width / 2) / W)));
        }
      };
      raf = requestAnimationFrame(step);
    };

    const preview = santaPreview();
    if (preview || isSantaSeason()) timer = window.setTimeout(fly, preview ? 2_000 : 35_000 + Math.random() * 15_000);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [scale]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      data-santa
      width={COLS}
      height={ROWS}
      style={{ position: "absolute", left: 0, top: 0, width: COLS * scale, height: ROWS * scale, imageRendering: "pixelated", pointerEvents: "none", visibility: "hidden" }}
    />
  );
}

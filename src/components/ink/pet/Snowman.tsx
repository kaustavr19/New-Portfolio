"use client";

import { useEffect, useRef, useState } from "react";
import { useA11y } from "@/lib/a11y";
import { uiThock } from "@/lib/ink-sound";
import { treadSnow, useSnow } from "@/lib/snow";
import { useInkScheme } from "@/lib/theme";
import { SNOW_PAL, snowPen } from "./snow-draw";
import { BALLS, getPose, getSnowman, isStanding, onSnowman, patchSnowman, scarvesSwapped, SCARF_Y } from "./snowman-state";

/* ──────────────────────────────────────────────────────────
   Draws the snowman the husky builds (see snowman-state.ts and InkPet) on the
   top edge of its positioned parent: the dock, or the phone Ask bar.
   Click it and it topples; the husky builds another a while later.
   Decorative, like the husky: aria-hidden and never focusable.
   ────────────────────────────────────────────────────────── */

const ROWS = 40; // canvas height in sprite pixels — room for a ball tossed on top
const FALL_MS = 900;
export default function Snowman({ scale = 2 }: { scale?: number }) {
  const snowing = useSnow();
  const { dockPet } = useA11y();
  return snowing && dockPet ? <Figure scale={scale} /> : null;
}

function Figure({ scale }: { scale: number }) {
  const cvRef = useRef<HTMLCanvasElement>(null);
  const hitRef = useRef<HTMLDivElement>(null);
  const scheme = useInkScheme();
  const { motionReduced, soundEffects } = useA11y();
  const [dpr] = useState(() => window.devicePixelRatio || 1);
  const css = Math.max(1, Math.round(scale * dpr)) / dpr; // same pixel size as the husky

  useEffect(() => {
    const cv = cvRef.current, hit = hitRef.current, host = cv?.parentElement, ctx = cv?.getContext("2d");
    if (!cv || !hit || !host || !ctx) return;
    const pal = SNOW_PAL[scheme];
    let raf = 0;

    const { px, ball } = snowPen(ctx, ROWS, pal);

    const paint = (now: number) => {
      const s = getSnowman();
      const n = Math.max(1, Math.floor(host.clientWidth / css));
      if (cv.width !== n) {
        cv.width = n;
        cv.height = ROWS;
        cv.style.width = `${n * css}px`;
      }
      ctx.clearRect(0, 0, n, ROWS);
      hit.style.display = isStanding(s) ? "block" : "none";
      if (!s) return;
      const color = (name: string, or: string) => getComputedStyle(host).getPropertyValue(name).trim() || or;
      const scarf = scarvesSwapped() ? color("--ink-blue", "#7ab2ff") : color("--ink-red", "#ff3b30");
      const cx = Math.round(Math.min(n - 10, Math.max(10, s.x / css))), d = s.dir;

      if (s.fallen) {
        const t = motionReduced ? 1 : Math.min(1, (now - s.fallen.at) / FALL_MS), k = s.fallen.dir;
        // the base slumps into a heap; the other two tumble off and burst into it
        const slump = Math.max(0, (t - 0.35) / 0.65);
        const rx = 6 + slump * 5, ry = 12 - slump * 3.5; // stays taller than the drift around it
        for (let x = -Math.ceil(rx) - 1; x <= Math.ceil(rx) + 1; x++) {
          const h = Math.abs(x) <= rx ? Math.max(1, Math.round(ry * Math.sqrt(1 - (x / rx) ** 2))) : 0;
          for (let y = 0; y < h; y++) px(cx + x, y, y === 0 ? pal.shade : pal.snow);
          px(cx + x, h, pal.o);
        }
        if (t < 0.75) {
          ball(cx + k * 13 * t, Math.max(4, BALLS[1].y - 28 * t * t), 4 * (1 - Math.max(0, t - 0.5) * 2), t * 6 * k);
          ball(cx + k * 22 * t, Math.max(3, BALLS[2].y + 8 * t - 44 * t * t), 3 * (1 - Math.max(0, t - 0.5) * 2), t * 9 * k);
        }
        const sy = Math.max(8, SCARF_Y + 6 * t - 30 * t * t);
        px(cx + k * 4 * t - 3, sy, scarf, 7, 1);
        px(cx + k * 4 * t + 2, sy - 1, scarf, 2, 1);
        if (t < 1) raf = requestAnimationFrame(paint);
        return;
      }

      const pose = s.scarf ? getPose() : {}, up = Math.round(pose.up ?? 0);
      for (let i = 0; i < s.balls; i++) ball(cx, BALLS[i].y + up, BALLS[i].r);
      if (s.scarf) {
        // stick arms, coal eyes, nose and buttons; it looks back at whoever built it
        const face = pose.face ?? -d, wave = pose.wave ?? 0, fling = pose.shock || up > 0;
        for (let i = 0; i < 4; i++) {
          px(cx - face * (5 + i), 14 + up + (fling ? i : i >> 1), pal.stick);
          px(cx + face * (5 + i), 14 + up + (wave ? i + (wave - 1) * (i > 1 ? 2 : 0) : fling ? i : i >> 1), pal.stick);
        }
        const eye = pose.shock ? 2 : 1; // wide-eyed
        px(cx - 1 + face, 20 + eye + up, pal.coal, 1, eye);
        px(cx + 1 + face, 20 + eye + up, pal.coal, 1, eye);
        px(cx + face, 19 + up, pal.stick);
        px(cx + face * 2, 19 + up, pal.stick);
        px(cx + face, 14 + up, pal.coal);
        px(cx + face, 12 + up, pal.coal);
        if (!pose.bare) {
          px(cx - 3, SCARF_Y + 1 + up, scarf, 7, 2);
          px(cx - face * 2, SCARF_Y - 1 + up, scarf, 2, 3);
        }
      }
      if (s.item) {
        const { kind, x, y, r, turn } = s.item;
        if (kind === "ball") ball(x / css, y, r, turn);
        else {
          px(x / css - 2, y, scarf, 5, 2);
          px(x / css - 2, y - 2, scarf, 2, 2);
        }
      }
      hit.style.left = `${(cx - 9) * css}px`;
      hit.style.width = `${19 * css}px`;
      hit.style.height = `${25 * css}px`;
    };

    const redraw = () => {
      cancelAnimationFrame(raf);
      paint(performance.now());
    };
    redraw();
    const off = onSnowman(redraw);
    const ro = new ResizeObserver(redraw);
    ro.observe(host);
    return () => {
      cancelAnimationFrame(raf);
      off();
      ro.disconnect();
    };
  }, [css, scheme, motionReduced]);

  const topple = (clientX: number) => {
    if (!isStanding(getSnowman())) return;
    const r = hitRef.current!.getBoundingClientRect(), mid = r.left + r.width / 2;
    const dir = clientX > mid ? -1 : 1; // falls away from the push
    patchSnowman({ fallen: { at: performance.now(), dir } });
    if (!motionReduced) treadSnow({ x: r.left - 8, y: r.bottom, width: r.width + 16, dir, spray: 0.6 });
    if (soundEffects) uiThock();
  };

  return (
    <>
      <canvas ref={cvRef} aria-hidden data-snowman style={{ position: "absolute", left: 0, bottom: "calc(100% - 1px)", height: ROWS * css, imageRendering: "pixelated", pointerEvents: "none" }} />
      <div ref={hitRef} aria-hidden data-snowman-hit onClick={(e) => topple(e.clientX)} style={{ position: "absolute", bottom: "calc(100% - 1px)", display: "none", cursor: "pointer", touchAction: "manipulation" }} />
    </>
  );
}

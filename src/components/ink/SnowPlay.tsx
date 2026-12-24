"use client";

import { useEffect, useRef, useState } from "react";
import { useA11y } from "@/lib/a11y";
import { uiThock } from "@/lib/ink-sound";
import { treadSnow, useSnow } from "@/lib/snow";
import { getPetSpot, giveCue, onPalAsked, setPalX } from "@/lib/snow-pals";
import { useInkScheme } from "@/lib/theme";
import { SNOW_PAL, snowPen } from "./pet/snow-draw";
import { getSnowman, isStanding, scarvesSwapped, setPose, setSwapped, type Pose } from "./pet/snowman-state";

/* ──────────────────────────────────────────────────────────
   Make your own snowman, on the dock or the phone Ask bar.

   Press on the snow and drag: a ball gathers, growing with every bit you
   move it (circles or straight lines). Drop one ball on another and they
   become a snowman in a blue scarf, who comes to life and plays with the
   husky: chases, snowballs, waving. It stays until the page reloads or
   someone knocks it over. One at a time.

   If the husky's own snowman is up, the two play together between chases:
   meet and hop, throw snowballs (the husky may catch one), or swap scarves.
   Knock one over and the other is shocked; this one goes to watch the rebuild.

   `snowman` in the terminal makes one without any dragging.
   Reduce motion: you can still build it; it just stands there.

   Positions: x from the parent's left edge, `up` from its top edge, CSS px.
   Radii are in sprite pixels.
   ────────────────────────────────────────────────────────── */

type Ball = { id: number; x: number; up: number; r: number; turn: number; held: boolean; vy: number; el?: HTMLCanvasElement };
type Act = "greet" | "flee" | "throw" | "rest";
type Pal = {
  x: number; dir: 1 | -1; body: number; head: number;
  act: Act; next: number; hops: number;
  hop?: { from: number; to: number; t0: number };
  landed: number; waveUntil: number; shockUntil: number; bare?: boolean;
};

const START_R = 1.5, MAX_R = 6, MIN_R = 2.6; // smaller than MIN_R when let go: it crumbles
const GROW = 75; // px of dragging per sprite pixel of radius
const HOP_MS = 380, HOP_UP = 15, HOP_DX = 26;
const BALL_BOX = 17, PAL_W = 34, PAL_H = 36;
/* One beat of a game; `t` is ms since it began. Returns true when finished. */
type Beat = (t: number, now: number) => boolean;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/* Outside React, so the snowman survives the phone's home screen unmounting. */
let balls: Ball[] = [];
let pal: Pal | null = null;
let nextId = 1;
function reset() {
  balls = [];
  pal = null;
  setPalX(null);
}

export default function SnowPlay({ scale = 2 }: { scale?: number }) {
  const snowing = useSnow();
  useEffect(() => {
    if (!snowing) reset();
  }, [snowing]);
  return snowing ? <Playground scale={scale} /> : null;
}

function Playground({ scale }: { scale: number }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const scheme = useInkScheme();
  const { motionReduced: still, soundEffects } = useA11y();
  const soundRef = useRef(soundEffects);
  useEffect(() => {
    soundRef.current = soundEffects;
  }, [soundEffects]);
  const [dpr] = useState(() => window.devicePixelRatio || 1);
  const css = Math.max(1, Math.round(scale * dpr)) / dpr; // same pixel size as the husky

  useEffect(() => {
    const box = boxRef.current, strip = stripRef.current, host = box?.parentElement;
    if (!box || !strip || !host) return;
    const colors = SNOW_PAL[scheme];
    const effects = new Set<number>();
    let raf = 0, last = 0, palEl: HTMLCanvasElement | null = null, palKey = "";
    let missile: { from: number; up: number; to: () => number; toUp: number; t0: number; el: HTMLCanvasElement; land: () => void } | null = null;
    let game: Beat[] = [], beatAt = 0, nextGame = 0, lastGame = -1;
    let pose: Pose = {}; // the husky's snowman, while a game is on
    let props: HTMLCanvasElement[] = [];
    let watchUntil = 0, watchNext = 0, sawFall: number | undefined, shockTimer = 0;
    let gone = false;

    const sprite = (w: number, h: number, grab = false) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.style.cssText = `position:absolute;left:0;bottom:0;width:${w * css}px;height:${h * css}px;image-rendering:pixelated;touch-action:none;pointer-events:${grab ? "auto" : "none"};cursor:${grab ? "grab" : "default"}`;
      box.appendChild(c);
      return c;
    };
    const drawBall = (el: HTMLCanvasElement, r: number, turn: number) => {
      const ctx = el.getContext("2d")!;
      ctx.clearRect(0, 0, el.width, el.height);
      snowPen(ctx, BALL_BOX, colors).ball(8, 8, r, turn);
    };
    const put = (el: HTMLCanvasElement, x: number, up: number) => {
      el.style.transform = `translate(${x - (el.width * css) / 2}px, ${-up}px)`;
    };
    const putBall = (el: HTMLCanvasElement, x: number, up: number) => put(el, x, up - 8.5 * css);
    const thock = () => soundRef.current && uiThock();

    /* A burst of loose snow. */
    const poof = (x: number, up: number, count: number) => {
      const el = sprite(60, 40), ctx = el.getContext("2d")!;
      put(el, x, up - 20 * css);
      const bits = Array.from({ length: count }, () => ({ x: 30, y: 20, vx: rand(-34, 34), vy: rand(-38, 8) }));
      const t0 = performance.now();
      const run = (now: number) => {
        const t = (now - t0) / 1000;
        if (t > 0.65 || gone || still) return el.remove();
        ctx.clearRect(0, 0, 60, 40);
        ctx.globalAlpha = 1 - t / 0.65;
        for (const b of bits) {
          const px = Math.round(b.x + b.vx * t), py = Math.round(b.y + b.vy * t + 60 * t * t);
          ctx.fillStyle = colors.o;
          ctx.fillRect(px - 1, py - 1, 4, 4);
          ctx.fillStyle = colors.snow;
          ctx.fillRect(px, py, 2, 2);
        }
        effects.add(requestAnimationFrame(run));
      };
      run(t0);
    };
    const kick = (x: number, width: number, spray: number) => {
      const r = host.getBoundingClientRect();
      treadSnow({ x: r.left + x - width / 2, y: r.top, width, dir: Math.random() < 0.5 ? 1 : -1, spray });
    };

    const drop = (b: Ball, crumble = true) => {
      balls = balls.filter((o) => o !== b);
      b.el?.remove();
      if (crumble) poof(b.x, b.up, 12);
    };
    /* The ball a held one would sit on if let go here. */
    const seat = (b: Ball) => balls.find((o) => o !== b && !o.held && Math.abs(o.x - b.x) < (o.r + b.r) * css * 0.9 && b.up > o.r * css * 1.4 && b.up < (o.r * 2 + b.r + 14) * css);
    const seatUp = (o: Ball, b: Ball) => (o.r * 2 + b.r - 1.5) * css;

    const wake = (x: number, body: number, head: number) => {
      balls.forEach((b) => b.el?.remove());
      balls = [];
      pal = { x, dir: 1, body, head, act: "greet", next: performance.now() + 1100, hops: 2, landed: 0, waveUntil: performance.now() + 2600, shockUntil: 0 };
      if (!isStanding(getSnowman())) setSwapped(false);
      nextGame = performance.now() + 10_000;
      sawFall = getSnowman()?.fallen?.at;
      setPalX(x);
      strip.style.display = "none"; // one at a time
      poof(x, body * 2 * css, 18);
      kick(x, 40, 0.3);
      thock();
      run();
    };
    const topple = () => {
      if (!pal) return;
      const { x, body, head } = pal;
      endGame();
      watchUntil = 0;
      const other = getSnowman();
      if (other && isStanding(other) && !still) {
        setPose({ shock: true, face: x > other.x ? 1 : -1 });
        shockTimer = window.setTimeout(() => setPose({}), 1600);
      }
      pal = null;
      setPalX(null);
      palEl?.remove();
      palEl = null;
      poof(x, body * css, 26);
      poof(x, (body * 2 + head) * css, 16);
      kick(x, 60, 0.6);
      thock();
      strip.style.display = "block";
    };

    const paintPal = (now: number) => {
      const p = pal!;
      if (!palEl) {
        palEl = sprite(PAL_W, PAL_H, true);
        palEl.dataset.snowpal = "";
        palEl.style.cursor = "pointer";
        palEl.addEventListener("click", topple);
        palKey = "";
      }
      const air = !!p.hop, squash = !air && now - p.landed < 130 ? 1 : 0;
      const wave = now < p.waveUntil ? 1 + (Math.floor(now / 180) % 2) : 0;
      const blink = Math.floor(now / 140) % 24 === 0 && !still;
      const shock = now < p.shockUntil, swapped = scarvesSwapped();
      const key = [p.dir, air, squash, wave, blink, shock, p.bare, swapped].join();
      if (key !== palKey) {
        palKey = key;
        const ctx = palEl.getContext("2d")!;
        ctx.clearRect(0, 0, PAL_W, PAL_H);
        const { px, ball } = snowPen(ctx, PAL_H, colors), cx = 17, d = p.dir;
        const bodyR = Math.round(p.body), headR = Math.round(p.head);
        const neck = bodyR * 2 - 1 - squash, hy = neck + headR + 1;
        const scarf = scarfColor(!swapped);
        ball(cx, bodyR, bodyR);
        ball(cx, hy, headR);
        const sy = bodyR + 2;
        for (let i = 0; i < 4; i++) {
          px(cx - d * (bodyR + 1 + i), sy + (air || shock ? i : i >> 1), colors.stick);
          px(cx + d * (bodyR + 1 + i), sy + (wave ? i + (wave - 1) * (i > 1 ? 2 : 0) : air || shock ? i : i >> 1), colors.stick);
        }
        const eye = shock ? 2 : 1;
        px(cx + d - 1, hy + eye, blink ? colors.shade : colors.coal, 1, eye);
        px(cx + d + 1, hy + eye, blink ? colors.shade : colors.coal, 1, eye);
        px(cx + d * 2, hy - 1, colors.stick);
        px(cx + d, hy - 1, colors.stick);
        px(cx + d, bodyR, colors.coal);
        px(cx + d, bodyR + 2, colors.coal);
        if (!p.bare) {
          px(cx - 3, neck + 1, scarf, 7, 2);
          px(cx - d * 3, neck - 1, scarf, 2, 3);
        }
      }
      let x = p.x, up = 0;
      if (p.hop) {
        const t = Math.min(1, (now - p.hop.t0) / HOP_MS);
        x = p.hop.from + (p.hop.to - p.hop.from) * t;
        up = Math.sin(Math.PI * t) * HOP_UP;
      }
      put(palEl, x, up);
      setPalX(x);
    };

    const hopBy = (dx: number, now: number) => {
      const p = pal!, W = host.clientWidth;
      p.hop = { from: p.x, to: Math.max(44, Math.min(W - 44, p.x + dx)), t0: now };
    };

    const scarfColor = (blue: boolean) =>
      getComputedStyle(host).getPropertyValue(blue ? "--ink-blue" : "--ink-red").trim() || (blue ? "#7ab2ff" : "#ff3b30");

    /* ── Games for two ── */
    const throwBall = (from: number, up: number, to: () => number, toUp: number, land: () => void) => {
      const el = sprite(BALL_BOX, BALL_BOX);
      drawBall(el, 1.6, 0);
      putBall(el, from, up);
      missile = { from, up, to, toUp, t0: performance.now(), el, land };
    };
    const endGame = () => {
      game = [];
      beatAt = 0;
      props.forEach((el) => el.remove());
      props = [];
      missile?.el.remove();
      missile = null;
      if (pal) pal.bare = false;
      pose = {};
      setPose({});
    };
    /* Hop to `gap` px from the husky's snowman, then face it. */
    const goTo = (gap: number): Beat => (t, now) => {
      const p = pal!, s = getSnowman()!, W = host.clientWidth;
      if (p.hop || now - p.landed < 60) return false;
      let side = p.x < s.x ? -1 : 1;
      if (s.x + side * gap < 44 || s.x + side * gap > W - 44) side = -side;
      const rest = s.x + side * gap - p.x;
      if (Math.abs(rest) < 6 || t > 7_000) {
        p.dir = s.x > p.x ? 1 : -1;
        return true;
      }
      p.dir = rest > 0 ? 1 : -1;
      hopBy(Math.max(-HOP_DX, Math.min(HOP_DX, rest)), now);
      return false;
    };
    const waveBoth = (ms: number): Beat => (t, now) => {
      pal!.waveUntil = now + 60;
      pose.wave = t < ms ? 1 + (Math.floor(now / 180) % 2) : 0;
      return t >= ms;
    };
    const hopTogether = (times: number): Beat => {
      let begun = -1;
      return (t, now) => {
        const each = HOP_MS + 110, k = Math.floor(t / each), u = (t - k * each) / HOP_MS;
        pose.up = k < times && u < 1 ? (Math.sin(Math.PI * u) * HOP_UP) / css : 0;
        if (k >= times) return true;
        if (k !== begun) {
          if (begun >= 0) kick(getSnowman()!.x, 24, 0.06);
          begun = k;
          hopBy(0, now);
        }
        return false;
      };
    };
    /* One throws: arm up, ball away, and it hits, is dodged, or the husky has it. */
    const volley = (mine: boolean): Beat[] => {
      let thrown = false, dodge = false, hitAt = 0;
      return [
        (t, now) => {
          if (mine) pal!.waveUntil = now + 60;
          else pose.wave = t < 320 ? 2 : 0;
          return t >= 320;
        },
        (t, now) => {
          const p = pal!, s = getSnowman()!, dog = getPetSpot();
          const from = mine ? p.x : s.x, target = mine ? s.x : p.x;
          if (!thrown) {
            thrown = true;
            const near = dog && dog.ready && dog.x > Math.min(from, target) - 50 && dog.x < Math.max(from, target) + 50;
            if (near && Math.random() < 0.5) {
              giveCue("catch");
              throwBall(from, 22 * css, () => getPetSpot()?.x ?? target, 30 * css, () => poof(getPetSpot()?.x ?? target, 30 * css, 5));
            } else {
              dodge = !mine && Math.random() < 0.45;
              throwBall(from, 22 * css, () => target, (dodge ? 3 : 17) * css, () => {
                if (dodge) return kick(target, 24, 0.3);
                poof(target, 17 * css, 12);
                hitAt = performance.now();
                if (mine) pose.shock = true;
                else p.shockUntil = hitAt + 480;
              });
            }
          }
          if (dodge && t > 380 && !p.hop && missile) hopBy(0, now);
          if (missile || (hitAt && now - hitAt < 480)) return false;
          pose.shock = false;
          return t > 900;
        },
      ];
    };
    const swapScarves: Beat = (t) => {
      const p = pal!, s = getSnowman()!, u = Math.min(1, t / 760);
      if (!props.length) {
        props = [true, false].map((ofPal) => {
          const el = sprite(9, 7), { px } = snowPen(el.getContext("2d")!, 7, colors);
          const c = scarfColor(ofPal !== scarvesSwapped());
          px(1, 5, c, 7, 2);
          px(1, 3, c, 2, 3);
          return el;
        });
        p.bare = pose.bare = true;
      }
      const up = 14 * css;
      put(props[0], p.x + (s.x - p.x) * u, up + Math.sin(Math.PI * u) * 34);
      put(props[1], s.x + (p.x - s.x) * u, up + Math.sin(Math.PI * u) * 12);
      if (u < 1) return false;
      props.forEach((el) => el.remove());
      props = [];
      p.bare = pose.bare = false;
      setSwapped(!scarvesSwapped());
      return true;
    };
    const near = 32 * css;
    const GAMES: (() => Beat[])[] = [
      () => [goTo(near), waveBoth(1_100), hopTogether(3)],
      () => {
        const first = Math.random() < 0.5;
        return [goTo(66 * css), ...volley(first), ...volley(!first), ...volley(first), ...volley(!first), waveBoth(500)];
      },
      () => [goTo(near), waveBoth(500), swapScarves, hopTogether(1)],
    ];

    /* Runs the current game, or watches a rebuild. True while it is in charge. */
    const playTogether = (now: number) => {
      const p = pal!, s = getSnowman();
      if (s?.fallen && s.fallen.at !== sawFall) {
        sawFall = s.fallen.at;
        endGame();
        p.dir = s.x > p.x ? 1 : -1;
        p.shockUntil = now + 1_400;
        watchUntil = now + 80_000;
        watchNext = now + 1_600;
        if (!p.hop) hopBy(0, now);
      }
      const up = isStanding(s);
      if (game.length && !up) endGame();
      if (!game.length) {
        if (now < watchUntil) {
          if (up) {
            watchUntil = 0;
            game = [goTo(near), waveBoth(900), hopTogether(2)]; // welcome back
          } else {
            if (!s || p.hop) return true;
            const gap = Math.abs(s.x - p.x), to = s.x > p.x ? 1 : -1;
            p.dir = to;
            if (now < watchNext) return true;
            watchNext = now + rand(900, 2_200);
            if (gap > 84 * css) {
              hopBy(to * HOP_DX, now);
              watchNext = now + HOP_MS + 60;
            } else if (gap < 44 * css) hopBy(-to * HOP_DX, now); // out of the husky's way
            else if (Math.random() < 0.4) hopBy(0, now);
            else p.waveUntil = now + 800;
            return true;
          }
        } else if (up && now > nextGame && now >= p.next && !p.hop && (p.act === "rest" || (p.act === "greet" && !getPetSpot()?.ready))) {
          lastGame = (lastGame + 1 + Math.floor(Math.random() * (lastGame < 0 ? 3 : 2))) % 3; // never the same twice running
          game = GAMES[lastGame]();
        } else return false;
      }
      beatAt ||= now;
      if (game[0](now - beatAt, now)) {
        game.shift();
        beatAt = 0;
      }
      if (game.length) setPose({ ...pose, face: p.x > s!.x ? 1 : -1 });
      else {
        endGame();
        p.act = "rest";
        p.next = now + rand(2_000, 4_000);
        nextGame = now + rand(15_000, 26_000);
      }
      return true;
    };

    /* What the snowman does next. It leads; the husky answers the cues when free. */
    const think = (now: number) => {
      const p = pal!, W = host.clientWidth, dog = getPetSpot();
      if (p.x > W - 30) p.x = W - 44; // the dock shrank
      if (p.hop) {
        if (now - p.hop.t0 >= HOP_MS) {
          p.x = p.hop.to;
          p.hop = undefined;
          p.landed = now;
          kick(p.x, 24, 0.06);
        }
      }
      if (playTogether(now) || p.hop) return;
      if (dog && p.act !== "flee") p.dir = dog.x > p.x ? 1 : -1;
      if (now < p.next) return;
      const running = p.act === "flee" && p.hops < 7; // mid-chase, the husky is busy with us
      if (!dog || (!dog.ready && !running)) {
        // the husky is off on a window, or building: hop on the spot, wave, wait
        p.next = now + rand(1_200, 2_600);
        const mood = Math.random();
        if (mood < 0.35) hopBy(0, now);
        else if (mood < 0.6) p.waveUntil = now + 900;
        return;
      }
      const gap = Math.abs(dog.x - p.x);
      if (p.act === "greet") {
        if (p.hops-- > 0) return hopBy(0, now);
        giveCue("bow");
        p.waveUntil = now + 1500;
        p.act = "flee";
        p.hops = 7;
        p.next = now + 3_200;
      } else if (p.act === "flee") {
        if (p.hops === 7) giveCue("chase");
        const other = getSnowman(); // don't stop on top of the husky's own snowman
        if (p.hops > 0 || (other && Math.abs(other.x - p.x) < 48)) {
          p.hops--;
          if (p.hops === 6) p.dir = dog.x > p.x ? -1 : 1;
          if ((p.dir === 1 && p.x > W - 60) || (p.dir === -1 && p.x < 60)) p.dir = p.dir === 1 ? -1 : 1; // cornered: over the top
          hopBy(p.dir * HOP_DX, now);
          p.next = now + HOP_MS + 60;
          return;
        }
        p.act = "throw";
        p.next = now + 4_000;
      } else if (p.act === "throw") {
        if (gap < 80) {
          const away = dog.x > p.x ? -1 : 1;
          const room = away === 1 ? W - 44 - p.x : p.x - 44;
          if (room > 20) {
            p.next = now + HOP_MS + 40;
            return hopBy(away * HOP_DX, now);
          }
        }
        p.waveUntil = now + 500;
        const to = () => getPetSpot()?.x ?? p.x;
        throwBall(p.x, 24 * css, to, 10 * css, () => {
          poof(to(), 14 * css, 12);
          giveCue("hit");
        });
        p.act = "rest";
        p.next = now + 2_000;
      } else {
        p.act = Math.random() < 0.6 ? "greet" : "throw";
        p.hops = 2;
        p.next = now + (isStanding(getSnowman()) ? rand(5_000, 11_000) : rand(9_000, 20_000));
      }
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let busy = false;
      for (const b of balls) {
        if (!b.el) {
          b.el = sprite(BALL_BOX, BALL_BOX, true);
          grabbable(b, b.el);
          drawBall(b.el, b.r, b.turn);
        }
        const rest = b.r * css;
        if (!b.held && b.up > rest) {
          busy = true;
          b.vy += 1100 * dt;
          b.up = Math.max(rest, b.up - b.vy * dt);
          b.x += (Math.max(24, Math.min(host.clientWidth - 24, b.x)) - b.x) * Math.min(1, dt * 14);
          if (b.up === rest) {
            b.x = Math.max(24, Math.min(host.clientWidth - 24, b.x));
            kick(b.x, b.r * 2 * css, 0.3);
          }
        }
        const on = b.held ? seat(b) : undefined;
        putBall(b.el, on ? on.x : b.x, on ? seatUp(on, b) : b.up);
        if (b.held) busy = true;
      }
      if (missile) {
        busy = true;
        const t = (now - missile.t0) / 620, to = missile.to();
        const x = missile.from + (to - missile.from) * t, up = missile.up * (1 - t) + missile.toUp * t + Math.sin(Math.PI * t) * 34;
        if (t >= 1) {
          const { el, land } = missile;
          el.remove();
          missile = null;
          land();
        } else putBall(missile.el, x, up);
      }
      if (pal) {
        if (!still) think(now);
        paintPal(now);
        busy ||= !still;
      }
      raf = busy ? requestAnimationFrame(loop) : 0;
    };
    const run = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };

    /* Pointer position in the parent's coordinates. */
    const local = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      return { x: e.clientX - r.left, up: r.top - e.clientY };
    };

    /* Follow the pointer until it lets go. `gather`: the ball grows as it moves. */
    const hold = (b: Ball, el: HTMLElement, e: PointerEvent, gather: boolean) => {
      b.held = true;
      let at = local(e);
      const move = (ev: PointerEvent) => {
        const p = local(ev), d = Math.hypot(p.x - at.x, p.up - at.up);
        at = p;
        if (gather) b.r = Math.min(MAX_R, b.r + d / GROW);
        b.turn += (d / (b.r * css)) * 0.6;
        b.x = p.x;
        b.up = Math.max(b.r * css, p.up);
        if (gather && p.up < 26) kick(p.x, b.r * 2 * css, 0.05); // rolling it through the snow
        if (b.el) drawBall(b.el, b.r, b.turn);
      };
      const end = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", end);
        el.removeEventListener("pointercancel", end);
        b.held = false;
        b.vy = 0;
        const on = seat(b);
        if (b.r < MIN_R) drop(b);
        else if (on) wake(on.x, Math.max(4, Math.min(6, Math.max(on.r, b.r))), Math.max(3, Math.min(4, Math.min(on.r, b.r))));
        run();
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", end);
      run();
    };
    const grabbable = (b: Ball, el: HTMLCanvasElement) => {
      el.dataset.snowball = "";
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        hold(b, el, e, false);
      });
    };

    const onStrip = (e: PointerEvent) => {
      if (e.button) return;
      e.preventDefault();
      strip.setPointerCapture(e.pointerId);
      const from = { x: e.clientX, y: e.clientY };
      const off = () => {
        strip.removeEventListener("pointermove", first);
        strip.removeEventListener("pointerup", tap);
        strip.removeEventListener("pointercancel", off);
      };
      const first = (ev: PointerEvent) => {
        if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 5) return;
        off();
        if (balls.length >= 2) drop(balls[0]);
        const p = local(ev);
        const b: Ball = { id: nextId++, x: p.x, up: Math.max(START_R * css, p.up), r: START_R, turn: 0, held: true, vy: 0 };
        balls.push(b);
        hold(b, strip, ev, true);
      };
      const tap = (ev: PointerEvent) => {
        off();
        // not a drag: it was meant for whatever is behind the snow: the husky or its snowman
        strip.style.pointerEvents = "none";
        const under = document.elementFromPoint(ev.clientX, ev.clientY);
        strip.style.pointerEvents = "auto";
        if (under instanceof HTMLElement && under.matches("canvas, [data-snowman-hit]")) under.click();
      };
      strip.addEventListener("pointermove", first);
      strip.addEventListener("pointerup", tap);
      strip.addEventListener("pointercancel", off);
    };
    strip.addEventListener("pointerdown", onStrip);
    strip.style.display = pal ? "none" : "block";

    const offAsk = onPalAsked(() => {
      if (pal) return;
      const W = host.clientWidth, dog = getPetSpot();
      // wherever there is most room
      const taken = [dog?.x, getSnowman()?.x].filter((x) => x !== undefined);
      const room = (x: number) => Math.min(W, ...taken.map((o) => Math.abs(o - x)));
      wake([0.3, 0.5, 0.7].map((f) => f * W).sort((a, b) => room(b) - room(a))[0], 5, 4);
    });
    run();

    return () => {
      gone = true;
      window.clearTimeout(shockTimer);
      endGame();
      cancelAnimationFrame(raf);
      effects.forEach(cancelAnimationFrame);
      offAsk();
      strip.removeEventListener("pointerdown", onStrip);
      balls.forEach((b) => {
        b.el = undefined;
        b.held = false;
      });
      if (pal) pal.hop = undefined;
      setPalX(null);
      box.replaceChildren();
    };
  }, [css, scheme, still]);

  return (
    <>
      <div ref={stripRef} aria-hidden data-snow-strip className="ink-snow-strip" />
      <div ref={boxRef} aria-hidden style={{ position: "absolute", left: 0, bottom: "calc(100% - 1px)", width: 0, height: 0 }} />
    </>
  );
}

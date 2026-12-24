"use client";

import { useSyncExternalStore } from "react";

/* ──────────────────────────────────────────────────────────
   Winter snow (InkOS only). It never snows in Kolkata, so this is
   the one thing in the sky that is made up: it falls from
   20 December to 5 January, Kolkata time.

   Visitors can override it from Settings or the terminal (`snow`):
     off  remembered on this device
     on   out of season, lasts for this tab only — nobody should come
          back in June to a snowstorm they've forgotten asking for
   ?snow=on | off on a link previews either.
   ────────────────────────────────────────────────────────── */

const KEY = "kros_snow";
const EVENT = "kros:snow";
const SETTLE_MS = 45_000; // time for the drifts to build up fully

export function isSnowSeason(d = new Date()) {
  const k = new Date(d.getTime() + 5.5 * 3_600_000); // Kolkata wall clock, read as UTC
  const m = k.getUTCMonth(), day = k.getUTCDate();
  return (m === 11 && day >= 20) || (m === 0 && day <= 5);
}

/* Santa keeps shorter hours than the snow: 20 December to 1 January. */
export function isSantaSeason(d = new Date()) {
  const k = new Date(d.getTime() + 5.5 * 3_600_000);
  return isSnowSeason(d) && (k.getUTCMonth() === 11 || k.getUTCDate() === 1);
}
export const santaPreview = () => new URLSearchParams(window.location.search).get("santa") === "on";

let override: boolean | null | undefined; // undefined = not read yet
let since: number | null = null; // when the current snowfall began

function readOverride(): boolean | null {
  const q = new URLSearchParams(window.location.search).get("snow");
  if (q === "on" || q === "off") return q === "on";
  try {
    if (localStorage.getItem(KEY) === "off") return false;
    if (sessionStorage.getItem(KEY) === "on") return true;
  } catch {
    // storage unavailable — follow the season
  }
  return null;
}

export function isSnowing(): boolean {
  if (typeof window === "undefined") return false;
  if (override === undefined) override = readOverride();
  return override ?? isSnowSeason();
}

export function setSnowing(on: boolean) {
  override = on;
  since = null;
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
    if (!on) localStorage.setItem(KEY, "off");
    else if (!isSnowSeason()) sessionStorage.setItem(KEY, "on");
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

export function useSnow(): boolean {
  return useSyncExternalStore(subscribe, isSnowing, () => false);
}

/* How settled the snow is, 0..1. Shared, so every drift is the same age
   and none of them restarts when a component remounts. */
export function snowDepth(): number {
  if (!isSnowing()) return 0;
  since ??= performance.now();
  return Math.min(1, (performance.now() - since) / SETTLE_MS);
}

/* ── Things landing in the snow ──
   The husky reports where it steps (viewport px; y is the edge it stands on,
   so only that drift reacts); drifts listen. */
export type Tread = { x: number; y: number; width: number; dir: 1 | -1; spray: number };
const treadListeners = new Set<(t: Tread) => void>();
export function treadSnow(t: Tread) {
  treadListeners.forEach((fn) => fn(t));
}
export function onTread(fn: (t: Tread) => void) {
  treadListeners.add(fn);
  return () => {
    treadListeners.delete(fn);
  };
}

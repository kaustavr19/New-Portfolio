"use client";

import { isSnowing } from "@/lib/snow";

/* ──────────────────────────────────────────────────────────
   The snowman's state, shared by the husky (which builds it) and
   Snowman.tsx (which draws it). Kept outside React so it survives the
   phone home screen unmounting, and changes at the pet's own tick rate.

   Positions along the dock are CSS px from its left edge; sizes and
   heights are in sprite pixels.
   ────────────────────────────────────────────────────────── */

/* radius, height of the centre above the ground: base, middle, head */
export const BALLS = [
  { r: 6, y: 6 },
  { r: 4, y: 14 },
  { r: 3, y: 20 },
] as const;
export const SCARF_Y = 17;

export type Item = { kind: "ball" | "scarf"; x: number; y: number; r: number; turn: number };
export type Snowman = {
  x: number; // centre
  dir: 1 | -1; // the way the husky was pushing
  balls: number; // how many are in place, 0..3
  scarf: boolean;
  item?: Item; // being rolled, or in the air
  fallen?: { at: number; dir: 1 | -1 };
};

let man: Snowman | null = null;
const listeners = new Set<() => void>();
export function onSnowman(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/* Gone as soon as the snow is. */
export function getSnowman(): Snowman | null {
  if (man && !isSnowing()) man = null;
  return man;
}
export function setSnowman(next: Snowman | null) {
  man = next;
  listeners.forEach((fn) => fn());
}
export function patchSnowman(p: Partial<Snowman>) {
  if (man) setSnowman({ ...man, ...p });
}

/* ── Playing with the visitor's snowman ──
   SnowPlay runs the games; this is what it asks the husky's snowman to do.
   `swapped`: they have traded scarves, so this one wears blue. */
export type Pose = { up?: number; wave?: number; face?: 1 | -1; bare?: boolean; shock?: boolean };
let pose: Pose = {};
let swapped = false;
export const getPose = () => pose;
export function setPose(next: Pose) {
  if (JSON.stringify(next) === JSON.stringify(pose)) return;
  pose = next;
  listeners.forEach((fn) => fn());
}
export const scarvesSwapped = () => swapped;
export function setSwapped(on: boolean) {
  if (on === swapped) return;
  swapped = on;
  listeners.forEach((fn) => fn());
}

export const isStanding = (s: Snowman | null) => !!s && s.scarf && !s.fallen;

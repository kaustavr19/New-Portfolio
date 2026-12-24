"use client";

/* ──────────────────────────────────────────────────────────
   How the husky and a visitor's snowman find each other. The snowman
   (SnowPlay) leads: it drops a cue, the husky (InkPet) picks it up when
   it is free. Positions are centres, in CSS px from the dock's left edge.
   ────────────────────────────────────────────────────────── */

export type Cue = "bow" | "chase" | "hit" | "catch";

let palX: number | null = null;
let pet: { x: number; ready: boolean } | null = null;
let cue: Cue | null = null;
let wanted = false; // asked for from the terminal, possibly before the dock is on screen
const ASK = "kros:snowman";

export const getPalX = () => palX;
export const setPalX = (x: number | null) => {
  palX = x;
  if (x === null) cue = null;
};

export const getPetSpot = () => pet;
export const setPetSpot = (p: typeof pet) => {
  pet = p;
};

export const giveCue = (c: Cue) => {
  cue = c;
};
export const takeCue = () => {
  const c = cue;
  cue = null;
  return c;
};

export function askForPal() {
  wanted = true;
  window.dispatchEvent(new Event(ASK));
}
/* Runs `fn` for a request now or later. */
export function onPalAsked(fn: () => void) {
  const run = () => {
    if (!wanted) return;
    wanted = false;
    fn();
  };
  run();
  window.addEventListener(ASK, run);
  return () => window.removeEventListener(ASK, run);
}

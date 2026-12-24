"use client";

import { useSyncExternalStore } from "react";
import type { WeatherKind } from "@/app/api/weather/route";
import { kolkataIsDay } from "@/lib/kolkata-sun";

export type Weather = { temp: number; high: number; low: number; kind: WeatherKind; label: string; isDay: boolean };

/* Preview any sky without waiting for it: ?sky=day | night | cloudy | rain | storm | fog */
const PREVIEW: Record<string, Partial<Weather>> = {
  day: { kind: "clear", label: "Clear", isDay: true },
  night: { kind: "clear", label: "Clear", isDay: false },
  cloudy: { kind: "cloudy", label: "Cloudy", isDay: true },
  rain: { kind: "rain", label: "Rain", isDay: true },
  storm: { kind: "storm", label: "Storm", isDay: false },
  fog: { kind: "fog", label: "Haze", isDay: true },
};
function preview(w: Weather | null): Weather | null {
  if (typeof window === "undefined") return w;
  const sky = new URLSearchParams(window.location.search).get("sky");
  const p = sky ? PREVIEW[sky] : undefined;
  return p ? { temp: 28, high: 31, low: 24, ...w, ...p } as Weather : w;
}

/* One shared copy for every caller (widget, wallpaper, lock screen). It is fetched
   again every half hour and when a tab is come back to. The server hands out its
   saved answer while it gets a new one, so an old answer is asked for again shortly.
   Day or night comes from the clock, never from the answer. */
const REFRESH_MS = 30 * 60_000;
const STALE_MS = 75 * 60_000;
const RETRY_MS = 6_000;

let raw: Weather | null = null;
let shown: Weather | null = null;
let fetchedAt = -Infinity;
let loading = false;
let stop: (() => void) | null = null;
const listeners = new Set<() => void>();

/* Republish if the answer, or the time of day, has changed. */
function update() {
  const next = preview(raw && { ...raw, isDay: kolkataIsDay() });
  if (JSON.stringify(next) === JSON.stringify(shown)) return;
  shown = next;
  listeners.forEach((fn) => fn());
}

async function load(retries = 2) {
  if (loading) return;
  loading = true;
  fetchedAt = Date.now();
  let old = false;
  try {
    const r = await fetch("/api/weather");
    const d = r.ok ? await r.json() : null;
    if (d?.ok) {
      const { temp, high, low, kind, label, isDay, at } = d;
      raw = { temp, high, low, kind, label, isDay };
      old = Date.now() - Date.parse(`${at}:00+05:30`) > STALE_MS;
    }
  } catch {
    // offline — keep what we have
  }
  loading = false;
  update();
  if (old && retries > 0) window.setTimeout(() => load(retries - 1), RETRY_MS);
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  if (!stop) {
    const check = () => {
      if (document.hidden) return;
      update();
      if (Date.now() - fetchedAt > REFRESH_MS) load();
    };
    check();
    const id = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    stop = () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", check);
      stop = null;
    };
  }
  return () => {
    listeners.delete(fn);
    if (!listeners.size) stop?.();
  };
}

export function useWeather(): Weather | null {
  return useSyncExternalStore(subscribe, () => shown, () => null);
}

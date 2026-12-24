/* Is the sun up in Kolkata? Worked out from the clock, so a weather answer
   that arrived hours ago can never put the sun up at night. Good to a minute
   or two, which is plenty for a wallpaper. */

const LAT = 22.5726, LON = 88.3639;
const rad = Math.PI / 180;

/* Sunrise and sunset on the Kolkata date of `d`, as minutes after midnight UTC. */
export function kolkataSun(d = new Date()) {
  const k = new Date(d.getTime() + 5.5 * 3_600_000); // Kolkata wall clock, read as UTC
  const n = (Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - Date.UTC(k.getUTCFullYear(), 0, 0)) / 86_400_000;
  const decl = -23.44 * Math.cos(((2 * Math.PI) / 365) * (n + 10)) * rad;
  const b = ((2 * Math.PI) / 364) * (n - 81);
  const drift = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b); // sundial vs clock
  const noon = 720 - 4 * LON - drift;
  // -0.833°: the sun's edge, bent over the horizon by the air
  const half = (Math.acos((Math.sin(-0.833 * rad) - Math.sin(LAT * rad) * Math.sin(decl)) / (Math.cos(LAT * rad) * Math.cos(decl))) / rad) * 4;
  return { rise: noon - half, set: noon + half };
}

export function kolkataIsDay(d = new Date()) {
  const { rise, set } = kolkataSun(d);
  // minutes since Kolkata midnight, so the comparison never wraps
  const now = (d.getUTCHours() * 60 + d.getUTCMinutes() + 330) % 1440;
  return now >= rise + 330 && now < set + 330;
}

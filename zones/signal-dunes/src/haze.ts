// The engine's haze has two colours, a thickness everywhere and one in the low ground; the room's air (its src/render/air.ts) is bluer up high, warmer in the basin and bright
// towards the sun. So the build itself looks for the numbers that come nearest, at the zone's one hour, as people see it: after the last colour step, on lit and shaded sand
// and rock, 60 to 420 m away, all round and from the ground up to 95 m high. It stops if they are more than FAR_OFF from the room.
import { MOOD, MOOD_NAME } from './hour.ts';
import { SUN, SUN_DIR } from '../shaders/common.ts';
import { grade } from '../shaders/sky.ts';

type V3 = readonly number[];
/** Steps of 255, in the mean. At dawn and in the afternoon it comes to about 1. */
const FAR_OFF = 1.5;
/** How much of what lies behind it the haze lets through at least: `uFogParams.w`. */
export const MOST = .86;
/** `uFogParams`: thickness, how fast it thins with height, and from where. */
const THICK = MOOD.fogDensity, FALL = 1 / 46, FLOOR = 4;
const mix = (a: number, b: number, k: number): number => a + (b - a) * k, dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export interface Sight { e: number; y: number; d: number; dir: V3 }

/** The room's: `atmoFog`. From `e` metres up to a point `y` up and `d` off. Its far country (src/beyond.ts) is painted through it. */
export function room(c: V3, { e, y, d, dir }: Sight): number[] {
  const y0 = clamp(e - FLOOR, -30, 160), y1 = clamp(y - FLOOR, -30, 160), dy = (y1 - y0) * FALL, path = Math.exp(-y0 * FALL) * (Math.abs(dy) < .001 ? 1 - .5 * dy : (1 - Math.exp(-dy)) / dy);
  const flat = Math.hypot(dir[0], dir[2]) || 1e-5, low = Math.hypot(SUN_DIR[0], SUN_DIR[2]), s = Math.max(0, (dir[0] * SUN_DIR[0] + dir[2] * SUN_DIR[2]) / flat / low) ** 3 * .76 + .24 * Math.max(0, dot(dir, SUN_DIR)) ** 16;
  const basin = Math.exp(-Math.max(0, (y0 + y1) * .5) * .056), k = (.22 + .5 * basin) * (.67 + .33 * s), far = smooth(360, 1390, d), amount = mix(Math.min(MOST, 1 - Math.exp(-Math.max(0, d - 12) * THICK * (.3 + .7 * path))), 1, far);
  return c.map((v, i) => { const h = mix(MOOD.horizon[i], MOOD.fogSun[i], s) * (1 + .19 * s); return mix(v, mix(mix(MOOD.fog[i], h, k), h, far), amount); });
}
/** Ours: `ws_fog` in the engine's shade.wgsl. `q` is colour, thickness, thickness and height of the low part, colour towards the sun, power. */
function ours(q: V3, c: V3, { e, y, d, dir }: Sight): number[] {
  const x = Math.abs(y - e) / q[5], mean = x < .02 ? 1 - x * (.5 - x / 6) : (1 - Math.exp(-x)) / x, w = Math.min(1, Math.max(0, dot(dir, SUN_DIR)) ** q[9]);
  const clear = Math.max(1 - MOST, Math.exp(-((q[3] * d) ** 2) - q[4] * d * Math.exp(Math.min(-Math.min(y, e) / q[5], 40)) * mean));
  return c.map((v, i) => mix(mix(q[i], q[6 + i], w), v, clear));
}

export interface Haze { colour: V3; density: number; low: { density: number; height: number }; sun: { colour: V3; power: number }; /** Steps of 255 from the room: in the mean and at worst. */ off: { mean: number; worst: number } }
export function haze(): Haze {
  const things: number[][] = [], sights: Sight[] = [];
  for (const base of [[.62, .42, .25], [.36, .17, .1], [.55, .42, .28]]) for (const [sun, up] of [[.55, .8], [0, .3]]) things.push(base.map((b, i) => b * (SUN[i] * sun + mix(MOOD.ambGround[i], MOOD.ambSky[i], up * .5 + .5))));
  for (const [e, ys] of [[-9, [-11, 5, 40]], [2, [-10, 10, 60]], [17, [-11, 15, 80]], [50, [-11, 30]], [95, [-11, 40]]] as [number, number[]][]) for (let a = 0; a < 16; a++) for (const d of [60, 120, 200, 300, 420]) for (const y of ys) {
    const flat = Math.sqrt(Math.max(0, d * d - (y - e) ** 2)), t = a / 8 * Math.PI; if (flat > 5) sights.push({ e, y, d, dir: [Math.sin(t) * flat / d, (y - e) / d, Math.cos(t) * flat / d] });
  }
  const want = sights.flatMap((s) => things.flatMap((c) => grade(room(c, s)))), miss = (q: V3): number[] => sights.flatMap((s) => things.flatMap((c) => grade(ours(q, c, s)))).map((v, i) => (v - want[i]) * 255), cost = (r: V3): number => r.reduce((s, v) => s + v * v, 0);
  // Levenberg and Marquardt's way: a step that makes it worse is taken back and shortened.
  let q = [...MOOD.fog.map((v, i) => mix(v, MOOD.horizon[i], .4)), .00044, .00045, 50, ...MOOD.fogSun, 3], r = miss(q), was = cost(r), hold = .01;
  for (let step = 0; step < 80 && hold < 1e8; step++) {
    const slope = q.map((v, j) => { const t = [...q], h = Math.abs(v) * 1e-3 + 1e-9; t[j] += h; return miss(t).map((m, i) => (m - r[i]) / h * v); }), n = q.length;
    const m = slope.map((a, i) => [...slope.map((b, j) => dotAll(a, b) * (i === j ? 1 + hold : 1)), -dotAll(a, r)]);
    for (let i = 0; i < n; i++) { let k = i; for (let j = i + 1; j < n; j++) if (Math.abs(m[j][i]) > Math.abs(m[k][i])) k = j; [m[i], m[k]] = [m[k], m[i]]; for (let j = 0; j < n; j++) if (j !== i) { const f = m[j][i] / m[i][i]; for (let l = i; l <= n; l++) m[j][l] -= f * m[i][l]; } }
    const next = q.map((v, i) => { const t = v + m[i][n] / m[i][i] * v; return i === 9 ? clamp(t, 1, 8) : Math.max(1e-6, t); }), to = miss(next), now = cost(to);
    if (now < was) { const done = was - now < was * 1e-6; q = next; r = to; was = now; hold *= .4; if (done) break; } else hold *= 4;
  }
  // Three figures are as many as one could see, and give the same file on every computer.
  q = q.map((v) => +v.toPrecision(3)); r = miss(q).map(Math.abs);
  const off = { mean: r.reduce((a, b) => a + b, 0) / r.length, worst: Math.max(...r) };
  if (!(off.mean < FAR_OFF)) throw new Error(`The haze at ${MOOD_NAME} is ${off.mean.toFixed(1)} steps of 255 from the room's, more than ${FAR_OFF}: look at src/haze.ts`);
  return { colour: q.slice(0, 3), density: q[3], low: { density: q[4], height: q[5] }, sun: { colour: q.slice(6, 9), power: q[9] }, off };
}
const dotAll = (a: V3, b: V3): number => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

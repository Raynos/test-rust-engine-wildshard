// The streams of people through the market, on the rings that the game has for them (its src/night/life.ts). There everybody gives way to everybody;
// here all follow the clock and nobody can. So whoever goes along a ring passes any place of it in the same rhythm, one every BEAT seconds or a
// gap of so many, and the rings begin so far apart that two who cross each other's way are never at the crossing at once.
export type P2 = readonly [x: number, z: number];
/** s from one to the next; m/s that they go, as near as the rhythm lets them; m that two middles keep from each other at least, if it can be had */
export const BEAT = 4, PACE = 1.08, ROOM = 0.8, SLOW = 0.85, FAST = 1.3;
export interface Lane { /** a ring from the middle of its longest side on, and back to there */ line: P2[]; long: number; /** beats once round */ beats: number; count: number; /** s that it is ahead */ ahead: number }

export const at = (l: Pick<Lane, 'line' | 'long'>, part: number): P2 => {
  let left = (part - Math.floor(part)) * l.long;
  for (let i = 1; i < l.line.length; i++) { const [a, b] = [l.line[i - 1]!, l.line[i]!], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (left <= d) return [a[0] + (b[0] - a[0]) * left / d, a[1] + (b[1] - a[1]) * left / d]; left -= d; }
  return l.line[0]!;
};
function laneOf(ring: readonly P2[], count: number): Lane {
  const sides = ring.map((a, i) => { const b = ring[(i + 1) % ring.length]!; return Math.hypot(b[0] - a[0], b[1] - a[1]); }), most = sides.indexOf(Math.max(...sides)), a = ring[most]!, b = ring[(most + 1) % ring.length]!, mid: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const line = [mid, ...ring.map((_, i) => ring[(most + 1 + i) % ring.length]!), mid], long = sides.reduce((s, v) => s + v, 0), beats = Math.max(count, Math.round(long / (PACE * BEAT)));
  const lane = { line, long, beats, count, ahead: 0 }, itself = (n: number): number => nearest([{ ...lane, beats: n }], [0]).d;
  // A ring that crosses itself: with another rhythm the crossing falls between two of them. As near to the pace as it can be had
  if (itself(beats) >= ROOM) return lane;
  let best = beats, room = itself(beats); for (let n = Math.max(count, Math.ceil(long / (FAST * BEAT))); n <= long / (SLOW * BEAT); n++) { const d = Math.min(itself(n), ROOM + 0.3); if (d > room + 0.02) { room = d; best = n; } }
  return { ...lane, beats: best };
}
/** So near two of them ever come: all rings with everybody whom they have room for, through one beat */
export function nearest(lanes: readonly Lane[], ahead: readonly number[], steps = 20): { d: number; who: string } {
  let d = Infinity, who = '';
  for (let t = 0; t < steps; t++) {
    const all = lanes.flatMap((l, n) => Array.from({ length: l.beats }, (_, k) => ({ n, p: at(l, (k + (t / steps) + ahead[n]! / BEAT) / l.beats) })));
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const e = Math.hypot(all[i]!.p[0] - all[j]!.p[0], all[i]!.p[1] - all[j]!.p[1]); if (e < d) { d = e; who = `${all[i]!.n} and ${all[j]!.n} at ${all[i]!.p.map((v) => v.toFixed(1)).join(', ')}`; } }
  }
  return { d, who };
}
/** The rings with their beginnings, found by trying: each in turn where it keeps farthest from those before it, and then all once more */
export function streams(rings: readonly { ring: readonly P2[]; count: number }[]): { lanes: Lane[]; room: { d: number; who: string } } {
  const lanes = rings.map((r) => laneOf(r.ring, r.count)), STEPS = 20, spots = lanes.map((l) => Array.from({ length: STEPS }, (_, t) => Array.from({ length: l.beats }, (_, k) => at(l, (k + t / STEPS) / l.beats))));
  // (how near two rings come if one begins so many steps later)
  const pair = (a: number, b: number): number[] => Array.from({ length: STEPS }, (_, by) => { let d = 9; for (let t = 0; t < STEPS; t++) for (const p of spots[a]![t]!) for (const q of spots[b]![(t + by) % STEPS]!) d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1])); return d; });
  const by = lanes.map((_, a) => lanes.map((_, b) => (b > a ? pair(a, b) : []))), of = (a: number, b: number, s: readonly number[]): number => (a < b ? by[a]![b]![(s[b]! - s[a]! + STEPS) % STEPS]! : by[b]![a]![(s[a]! - s[b]! + STEPS) % STEPS]!);
  const worst = (s: readonly number[]): number => { let d = 9; for (let a = 0; a < s.length; a++) for (let b = a + 1; b < s.length; b++) d = Math.min(d, of(a, b, s)); return d; };
  let best = lanes.map(() => 0), most = worst(best); const chance = (k: number): number => { const v = Math.sin(k * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  for (let round = 0; round < 60; round++) {
    const s = lanes.map((_, n) => Math.floor(chance(round * 31 + n) * STEPS));
    for (let again = 0; again < 4; again++) for (let n = 0; n < s.length; n++) { let to = s[n]!, d = -1; for (let k = 0; k < STEPS; k++) { let e = 9; for (let m = 0; m < s.length; m++) if (m !== n) { const t = [...s]; t[n] = k; e = Math.min(e, of(n, m, t)); } if (e > d) { d = e; to = k; } } s[n] = to; }
    const d = worst(s); if (d > most) { most = d; best = s; }
  }
  const out = lanes.map((l, n) => ({ ...l, ahead: best[n]! / STEPS * BEAT })); return { lanes: out, room: nearest(out, out.map((l) => l.ahead)) };
}

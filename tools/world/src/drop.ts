// Round a zone of islands the road runs along a brink. Close behind its kerb the land breaks off, steep, in the zone's own rock, down to its sea of cloud, and
// between that wall and the islands there is nothing but air. Only where a bridge hangs out of a gate a spur of the bank stays, for the passage
// under the road, its stairs and the way in on foot; under it the rock draws back to the wall, as an island's underside does.
//
// The bank is laid as everywhere and then cut along the brink, so what is left of it and the wall share every point there.
import { PITCH, SIDE } from '../../../zones/roads/bend.ts';
import { UNDER } from './underpass.ts';

const HALF = PITCH / 2;
/** Metres. `rim`: from the middle of the road to the brink, about, where it comes nearest and in the headlands between; `round`: the same for a roundabout. `spur`: where it ends, out from the zone's middle, and half its width there. `foot`: how deep the wall goes. */
export const DROP = { rim: [10.6, 15.5], round: 18.5, spur: { from: 250.6, half: 7.2 }, foot: -243 } as const;
/** Depths under the brink at which the wall has a row, over how many metres its line is smoothed there, and how far apart its points stand. */
const ROWS: readonly [deep: number, smooth: number, step: number][] = [[1.2, .8, 1], [3, 2, 1], [5.5, 4, 1], [9, 6.5, 1], [14, 9, 1], [21, 12, 1], [30, 15, 1], [42, 17, 2], [58, 18, 2], [80, 19, 2], [108, 20, 2], [142, 20, 2], [180, 20, 2], [Infinity, 20, 2]];
const APART = 2.7, LIP = { deep: .4, out: .22 };

const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const dice = (a: number, b: number): number => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Soft noise, 0 to 1. */
const noise = (x: number, y: number): number => { const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j), a = dice(i, j), b = dice(i + 1, j), c = dice(i, j + 1), d = dice(i + 1, j + 1); return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v; };
/** The larger, and the smaller, of two, round where they meet. */
const most = (a: number, b: number, r: number): number => { const h = Math.max(0, r - Math.abs(a - b)); return Math.max(a, b) + h * h / (4 * r); };
const least = (a: number, b: number, r: number): number => -most(-a, -b, r);

/** Metres to the brink, about: more than 0 where the bank stays. */
export function stays(x: number, z: number): number {
  const ax = Math.abs(x), az = Math.abs(z), [low, high] = DROP.rim, wide = low + (high - low) * Math.min(1, Math.max(0, 1.5 * noise(x / 27 + 9, z / 27) + .55 * noise(x / 8, z / 8 + 40) - .66)) + .9 * (noise(x / 3.1 + 5, z / 3.1) - .3);
  const road = most(wide - (HALF - ax), wide - (HALF - az), 6), wall = most(road, DROP.round - Math.hypot(HALF - ax, HALF - az), 6);
  const u = Math.max(ax, az), s = Math.min(ax, az), half = DROP.spur.half + 1.6 * (noise(x / 4.5 + 70, z / 4.5) - .5) * smooth(4, 6, s) + 2.5 * smooth(SIDE + 9, SIDE + 21, u);
  const spur = least(half - s, u - DROP.spur.from, 2.4); return s < 30 ? Math.max(wall, spur) : wall;
}

interface Ground { points: number[]; uvs: number[]; turned: number[]; tris: number[] }
const add = (g: Ground, i: number, j: number, t: number): number => { const mix = (l: number[], n: number): void => { if (l.length) for (let k = 0; k < n; k++) l.push(l[i * n + k]! + (l[j * n + k]! - l[i * n + k]!) * t); }; mix(g.points, 3); mix(g.uvs, 2); mix(g.turned, 3); return g.points.length / 3 - 1; };

/** More points near the brink. Which sides of a triangle are halved hangs on their ends alone, so two that share one agree. */
function finer(g: Ground): void {
  for (let pass = 0; pass < 3; pass++) {
    const f = Array.from({ length: g.points.length / 3 }, (_, i) => stays(g.points[i * 3]!, g.points[i * 3 + 2]!)), halves = new Map<string, number>(), out: number[] = [];
    const half = (a: number, b: number): number | null => {
      const [i, j] = a < b ? [a, b] : [b, a], fi = f[i]!, fj = f[j]!; if (Math.hypot(g.points[i * 3]! - g.points[j * 3]!, g.points[i * 3 + 2]! - g.points[j * 3 + 2]!) < 1.5 || (fi * fj > 0 && Math.min(Math.abs(fi), Math.abs(fj)) > 1)) return null;
      const key = `${i} ${j}`; let k = halves.get(key); if (k === undefined) halves.set(key, (k = add(g, i, j, .5))); return k;
    };
    for (let t = 0; t < g.tris.length; t += 3) {
      const v = [g.tris[t]!, g.tris[t + 1]!, g.tris[t + 2]!], m = v.map((a, k) => half(a, v[(k + 1) % 3]!)), n = m.filter((x) => x !== null).length;
      if (n === 0) out.push(...v);
      else if (n === 3) out.push(v[0]!, m[0]!, m[2]!, m[0]!, v[1]!, m[1]!, m[2]!, m[1]!, v[2]!, m[0]!, m[1]!, m[2]!);
      else if (n === 1) { const k = m.findIndex((x) => x !== null); out.push(v[k]!, m[k]!, v[(k + 2) % 3]!, m[k]!, v[(k + 1) % 3]!, v[(k + 2) % 3]!); }
      else { const k = (m.findIndex((x) => x === null) + 1) % 3, [a, b, c] = [v[k]!, v[(k + 1) % 3]!, v[(k + 2) % 3]!], [p, q] = [m[k]!, m[(k + 1) % 3]!]; out.push(p, b, q, a, p, q, a, q, c); }
    }
    g.tris = out;
  }
}

type Three = [number, number, number];
/** Cuts a ground along the brink. Gives back the brink's pieces, each with the bank on its left. */
function cut(g: Ground): [Three, Three][] {
  finer(g);
  const near = (v: number): number => (Math.abs(v) < 2e-3 ? 0 : v), f = Array.from({ length: g.points.length / 3 }, (_, i) => near(stays(g.points[i * 3]!, g.points[i * 3 + 2]!))), on = new Set<number>(f.flatMap((v, i) => (v === 0 ? [i] : []))), known = new Map<string, number>(), out: number[] = [], brink: [Three, Three][] = [], at = (i: number): Three => [g.points[i * 3]!, g.points[i * 3 + 1]!, g.points[i * 3 + 2]!];
  for (let t = 0; t < g.tris.length; t += 3) {
    const v = [g.tris[t]!, g.tris[t + 1]!, g.tris[t + 2]!], poly: number[] = [];
    v.forEach((a, k) => {
      const b = v[(k + 1) % 3]!, fa = f[a]!, fb = f[b]!; if (fa >= 0) poly.push(a); if (fa * fb >= 0) return;
      // Always from the same end, whichever triangle asks, so that all get the very same place.
      const first = at(a).join() < at(b).join(), [i, j] = first ? [a, b] : [b, a], key = `${i} ${j}`; let m = known.get(key);
      if (m === undefined) { known.set(key, (m = add(g, i, j, f[i]! / (f[i]! - f[j]!)))); on.add(m); f[m] = 0; } poly.push(m);
    });
    if (poly.length < 3 || poly.every((i) => on.has(i))) { if (poly.length < 3 || !v.some((i) => f[i]! > 0)) continue; }
    for (let k = 2; k < poly.length; k++) out.push(poly[0]!, poly[k - 1]!, poly[k]!);
    poly.forEach((a, k) => { const b = poly[(k + 1) % poly.length]!; if (on.has(a) && on.has(b)) brink.push([at(a), at(b)]); });
  }
  // Only the points that are still in use stay.
  const names = new Map<number, number>(), pick = (l: number[], n: number): number[] => (l.length ? [...names.keys()].flatMap((i) => l.slice(i * n, i * n + n)) : l); g.tris = out.map((i) => { let k = names.get(i); if (k === undefined) names.set(i, (k = names.size)); return k; });
  g.points = pick(g.points, 3); g.uvs = pick(g.uvs, 2); g.turned = pick(g.turned, 3); return brink;
}

const key = (p: Three): string => [0, 2].map((k) => Math.round(p[k]! * 200)).join();
/** The brink's pieces as one line round the zone. Over a cutting, whose floor ends there too, it goes straight on. */
function line(pieces: [Three, Three][]): Three[] {
  // A piece that two triangles have, one from each side, is no brink.
  const both = new Set(pieces.map(([a, b]) => `${key(a)} ${key(b)}`)), next = new Map<string, [Three, Three]>(); for (const [a, b] of pieces) if (key(a) !== key(b) && !both.has(`${key(b)} ${key(a)}`)) next.set(key(a), [a, b]);
  const ends = new Set([...next.values()].map(([, b]) => key(b))), starts = [...next.values()].map(([a]) => a).filter((a) => !ends.has(key(a))), first = starts[0] ?? [...next.values()][0]![0], out: Three[] = [first];
  for (let here = first; next.size;) {
    const n = next.get(key(here)); let to: Three;
    if (n) { next.delete(key(here)); to = n[1]; } else { const near = starts.map((s) => ({ s, d: Math.hypot(s[0] - here[0], s[2] - here[2]) })).sort((a, b) => a.d - b.d)[0]; if (!near || near.d > 2 * UNDER.half + .1) throw new Error(`The brink ends at ${here.map((v) => v.toFixed(2)).join(', ')}, and the next begins ${near?.d.toFixed(2)} m on`); starts.splice(starts.indexOf(near.s), 1); to = near.s; }
    if (key(to) === key(first)) { if (next.size) throw new Error(`The brink closes and ${next.size} pieces are left, the first at ${[...next.values()][0]![0].map((v) => v.toFixed(2)).join(', ')}`); break; }
    out.push(to); here = to;
  }
  if (Math.hypot(out[0]![0] - out.at(-1)![0], out[0]![2] - out.at(-1)![2]) > 2 * UNDER.half + .1) throw new Error('The brink is not closed');
  // (two places a finger's breadth apart are one for the wall)
  return out.filter((p, i) => { const q = out[(i + 1) % out.length]!; return Math.hypot(p[0] - q[0], p[2] - q[2]) > .02; });
}

export interface Drop { pos: number[]; uv: number[]; tris: number[]; /** For each point how deep under the brink it lies. */ deep: number[]; long: number }
/** Cuts the banks along the brink and gives the wall that falls from there. */
export function drop(grounds: Ground[]): Drop {
  const rim = line(grounds.flatMap(cut)), pos: number[] = [], uv: number[] = [], tris: number[] = [], deep: number[] = [], far = [0];
  for (let i = 1; i <= rim.length; i++) { const [a, b] = [rim[i - 1]!, rim[i % rim.length]!]; far.push(far[i - 1]! + Math.hypot(b[0] - a[0], b[2] - a[2])); }
  const long = far.at(-1)!, N = Math.round(long / APART / 2) * 2, put = (p: Three, d: number, t: number): number => { pos.push(...p); deep.push(d); uv.push(t * long, p[1]); return deep.length - 1; };
  // The line at even steps, and smoothed over some metres. A gap in the bank, as wide as a spur, is gone after a few rows.
  const even: Three[] = []; for (let k = 0, i = 1; k < N; k++) { const d = k * long / N; while (far[i]! < d) i++; const a = rim[i - 1]!, b = rim[i % rim.length]!, t = (d - far[i - 1]!) / (far[i]! - far[i - 1]! || 1); even.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  const soft = (r: number): Three[] => { const w = Math.max(1, Math.ceil(r * 2.5 / APART)), parts = Array.from({ length: 2 * w + 1 }, (_, k) => Math.exp(-(((k - w) * APART / r) ** 2) / 2)), all = parts.reduce((a, b) => a + b, 0); return even.map((_, i) => { const p: Three = [0, 0, 0]; parts.forEach((f, k) => { const q = even[(i + k - w + N * 4) % N]!; for (let c = 0; c < 3; c++) p[c]! += q[c]! * f / all; }); return p; }); };
  /** Away from the bank, level. */
  const outward = (l: readonly Three[], i: number): [number, number] => { const a = l[(i - 1 + l.length) % l.length]!, b = l[(i + 1) % l.length]!, x = b[0] - a[0], z = b[2] - a[2], n = Math.hypot(x, z) || 1; return [-z / n, x / n]; };
  /** Two lines round the zone, one under the other, joined; each point with its place along, 0 to 1. */
  const join = (up: { i: number; t: number }[], low: { i: number; t: number }[]): void => {
    for (let a = 0, b = 0; a < up.length || b < low.length;) {
      const A = up[a % up.length]!.i, B = low[b % low.length]!.i, ta = a + 1 < up.length ? up[a + 1]!.t : 1, tb = b + 1 < low.length ? low[b + 1]!.t : 1;
      if (b >= low.length || (a < up.length && ta <= tb)) { tris.push(up[(a + 1) % up.length]!.i, A, B); a++; } else { tris.push(A, B, low[(b + 1) % low.length]!.i); b++; }
    }
  };
  let last = rim.map((p, i) => ({ i: put(p, 0, far[i]! / long), t: far[i]! / long }));
  { const lip = rim.map((p, i) => { const [x, z] = outward(rim, i); return { i: put([p[0] + x * LIP.out, p[1] - LIP.deep, p[2] + z * LIP.out], LIP.deep, far[i]! / long), t: far[i]! / long }; }); join(last, lip); last = lip; }
  let was = new Array<number>(N).fill(0), above: number = LIP.deep;
  for (const [d, r, step] of ROWS) {
    const l = soft(r), row: typeof last = [], now = new Array<number>(N).fill(0), end = d === Infinity, D = end ? 1 : Math.min(1, d / 22);
    for (let k = 0; k < N; k++) {
      // Buttresses that run down the wall, and beds that stand out and in. Nowhere so flat that somebody could stand there.
      const w = k * APART, around = N * APART, loop = (len: number, y: number): number => { const n = Math.round(around / len); const q = w / around * n; return (1 - smooth(n - 1, n, q)) * noise(q, y) + smooth(n - 1, n, q) * noise(q - n, y); }, y = end ? 12 : d / 17;
      const ridge = 1 - Math.abs(loop(37, 3.3) * 2 - 1), bed = loop(13, y * .8 + 20) - .5, chip = loop(5.5, y * 2.3 + 60) - .5, rib = Math.abs(loop(17, y * .25 + 130) * 2 - 1) - .5, want = D * (8 * (ridge - .6) + 7 * rib + 6 * bed + 3 * chip) + (1 - D) * (chip * 2 + rib * 1.6) - Math.min(8, (end ? 240 : d) * .11);
      const room = Math.max(Math.abs(l[k]![0]), Math.abs(l[k]![2])) - SIDE - 1;      // (at a spur's tip it keeps out of the zone's square)
      now[k] = Math.min(want, Math.max(0, room * .5), was[k]! + (end ? 40 : d - above) * .55);
      if (k % step) continue;
      const p = l[k]!, [x, z] = outward(l, k), out = (v: number): number => Math.sign(v) * Math.min(HALF - .25, Math.abs(v)), q: Three = [out(p[0] + x * now[k]!), end ? DROP.foot + 5 * loop(21, 90) : p[1] - d, out(p[2] + z * now[k]!)];
      if (Math.max(Math.abs(q[0]), Math.abs(q[2])) < SIDE + .02) throw new Error(`The wall under the brink comes into the zone's square at ${q.map((v) => v.toFixed(2)).join(', ')}`);
      row.push({ i: put(q, p[1] - q[1], k / N), t: k / N });
    }
    join(last, row); last = row; was = now; above = d;
  }
  return { pos, uv, tris, deep, long };
}

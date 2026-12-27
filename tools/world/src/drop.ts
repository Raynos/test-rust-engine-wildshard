// Round a zone of islands the road runs along a brink. Close behind its kerb the land breaks off, steep, in the zone's own rock, down to its sea of cloud, and
// between that wall and the islands there is nothing but air. Only where a bridge hangs out of a gate a spur of the bank stays, for the passage
// under the road, its stairs and the way in on foot; under it the rock draws back to the wall, as an island's underside does.
//
// The bank is laid as everywhere and then cut along the brink, so what is left of it and the wall share every point there. Seen from the islands that brink
// must not run like a ruler: it goes in and out, gullies come up to the road, the green sags towards it and is bare in places, and here and there a crag stands
// on it. And the wall is no brown pit: a few metres down cloud lies over it, which the land's own shader paints (`veil`).
import { PITCH, SIDE } from '../../../zones/roads/bend.ts';
import { UNDER } from './underpass.ts';

const HALF = PITCH / 2;
/** Metres. `rim`: from the middle of the road to the brink, about, where it comes nearest and in the headlands between; `round`: the same for a roundabout. `spur`: where it ends, out from the zone's middle, and half its width there. `foot`: how deep the wall goes. */
export const DROP = { rim: [10.1, 16.5], round: 17.6, spur: { from: 250.6, half: 7.2 }, foot: -243 } as const;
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

/** From the middle of the road to the brink, by a place on that middle: from there out it breaks off once and not again. */
function wide(x: number, z: number): number {
  const [low, high] = DROP.rim, gully = smooth(.58, .72, noise(x / 9 + 51, z / 9 + 17)), land = Math.min(1, Math.max(0, 1.6 * noise(x / 29 + 9, z / 29) + .7 * noise(x / 8, z / 8 + 40) - .72)); return low + (high - low) * land * (1 - .85 * gully);
}
/** Metres to the brink, about: more than 0 where the bank stays. */
export function stays(x: number, z: number): number {
  const ax = Math.abs(x), az = Math.abs(z);
  const road = most(wide(Math.sign(x) * HALF, z) - (HALF - ax), wide(x, Math.sign(z) * HALF) - (HALF - az), 6) + .7 * (noise(x / 3.1 + 5, z / 3.1) - .3), wall = most(road, DROP.round - Math.hypot(HALF - ax, HALF - az), 6);
  const u = Math.max(ax, az), s = Math.min(ax, az), half = DROP.spur.half + 1.6 * (noise(x / 4.5 + 70, z / 4.5) - .5) * smooth(4, 6, s) + 2.5 * smooth(SIDE + 9, SIDE + 21, u);
  const spur = least(half - s, u - DROP.spur.from, 2.4); return s < 30 ? Math.max(wall, spur) : wall;
}

/** Metres along from the nearest gate's middle, and out from the middle of the road. */
const beside = (x: number, z: number): [s: number, road: number] => { const ax = Math.abs(x), az = Math.abs(z); return [Math.min(ax, az), HALF - Math.max(ax, az)]; };
/** How far the green sags towards the brink. Beside the road and round the way in it doesn't, for lamps, stairs and the path stand on it. */
export function sag(x: number, z: number): number { const [s, road] = beside(x, z), out = Math.min(road, s > SIDE ? Math.hypot(HALF - Math.abs(x), HALF - Math.abs(z)) - 1.5 : road); return smooth(9.4, 13.2, out) * smooth(11, 19, s) * 3.1 * smooth(.2, .75, noise(x / 17 + 3, z / 17 + 88)); }
/** Metres from where the lands of two gates meet: on the line from the zone's middle over a corner. */
const seam = (x: number, z: number): number => Math.abs(Math.abs(x) - Math.abs(z)) * Math.SQRT1_2;
/** Where the green has gaps, 0 to 1: near the brink, in patches, and where the grass of two gates would meet. */
export function bare(x: number, z: number): number { const [s] = beside(x, z), near = 1 - smooth(.6, 3.4, stays(x, z)); return Math.max(near * smooth(.52, .7, noise(x / 13 + 23, z / 13 + 61)) * smooth(5, 8, s), 1 - smooth(1.2, 3.5, seam(x, z))); }
/** 1 where one looks from a gate, 60 m along the wall to each side, then less. */
const watched = (x: number, z: number): number => 1 - smooth(60, 90, beside(x, z)[0]);
/** How far the bank may fall under the road before its green ends in rock: beside a gate, where one looks at it, soon. */
export const green = (x: number, z: number): number => 1.6 - 1.3 * watched(x, z) + .5 * (noise(x / 7 + 77, z / 7) - .5);
/** How much cloud lies over rock at a place so deep under the brink, 0 to 1: an uneven band of bare rock, then ever more. From a gate one sees the top metres
 * alone, so there it begins higher, and on the bank's bare slope as well, whose depth is that under the road; but not on the way in. Where two lands meet it comes up to the brink. */
export function veil(x: number, y: number, z: number, under: number): number {
  const near = watched(x, z), deep = Math.max(under, (-y - 1.8) * near * smooth(8.5, 13, beside(x, z)[0])), wave = smooth(.25, .8, noise(x / 14 + 31, z / 14 + 7)), from = (1.8 + 5 * wave) * smooth(2, 12, seam(x, z)) * (1 - near) + (1.4 + 1.2 * wave) * near, over = (10 + 5 * noise(x / 40, z / 40 + 12)) * (1 - near) + 5 * near;
  return smooth(0, 1, (deep - from) / over);
}

interface Ground { points: number[]; uvs: number[]; turned: number[]; tris: number[] }
const add = (g: Ground, i: number, j: number, t: number): number => { const mix = (l: number[], n: number): void => { if (l.length) for (let k = 0; k < n; k++) l.push(l[i * n + k]! + (l[j * n + k]! - l[i * n + k]!) * t); }; mix(g.points, 3); mix(g.uvs, 2); mix(g.turned, 3); return g.points.length / 3 - 1; };

/** More points near the brink. Which sides of a triangle are halved hangs on their ends alone, so two that share one agree. */
function finer(g: Ground): void {
  for (let pass = 0; pass < 3; pass++) {
    const f = Array.from({ length: g.points.length / 3 }, (_, i) => stays(g.points[i * 3]!, g.points[i * 3 + 2]!)), halves = new Map<string, number>(), out: number[] = [];
    const half = (a: number, b: number): number | null => {
      const [i, j] = a < b ? [a, b] : [b, a], fi = f[i]!, fj = f[j]!; if (Math.hypot(g.points[i * 3]! - g.points[j * 3]!, g.points[i * 3 + 2]! - g.points[j * 3 + 2]!) < 1.5 || (fi * fj > 0 && Math.min(Math.abs(fi), Math.abs(fj)) > 2.6)) return null;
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
  finer(g); for (let i = 0; i < g.points.length; i += 3) g.points[i + 1]! -= sag(g.points[i]!, g.points[i + 2]!);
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

export interface Crags { pos: number[]; uv: number[]; tris: number[]; deep: number[]; count: number }
/** Crags on the brink: knife edges of rock, steep on both sides, so that nobody stands on them, and closed all round. `rim`: the brink as a line. */
function cragsOn(rim: readonly Three[], outward: (i: number) => [number, number]): Crags {
  const out: Crags = { pos: [], uv: [], tris: [], deep: [], count: 0 }, far = [0]; for (let i = 1; i < rim.length; i++) far.push(far[i - 1]! + Math.hypot(rim[i]![0] - rim[i - 1]![0], rim[i]![2] - rim[i - 1]![2]));
  const long = far.at(-1)!, stood: [number, number][] = [];
  /** The one of number `n` at a place along the brink; gives back half its length. */
  const stand = (at: number, n: number): number => {
    let i = 0; while (far[i]! < at) i++;
    // Near a gate they are tall: there one sees the bank from the bridge, against the sky, however low the brink hangs.
    const [s] = beside(rim[i]![0], rim[i]![2]), big = Math.max(dice(n, 6) ** 2, s < 34 ? .42 + .28 * dice(n, 7) : 0), half = 1.8 + (s < 34 ? 1 : 2.4) * dice(n, 5) + (s < 34 ? 1.6 : 3) * big, tall = .5 + 4 * big + (s < 34 ? Math.max(0, -rim[i]![1] - .8) : 0), step = 1.15, K = Math.ceil(half / step), rows: number[] = [];
    // None beside a gate, where the bridge and the way in are.
    if (s > 9.3 + half * .8) {
      let j = i;
      for (let k = -K; k <= K; k++) {
        const d = at + k * step; while (j > 0 && far[j]! > d) j--; while (far[j + 1]! < d) j++;
        const a = rim[j]!, b = rim[j + 1]!, t = (d - far[j]!) / (far[j + 1]! - far[j]! || 1), p = [0, 1, 2].map((c) => a[c]! + (b[c]! - a[c]!) * t) as Three, [x, z] = outward(j), e = 1 - (k / K) ** 2, r = (c: number): number => dice(n * 64 + k + 32, c) - .5, lean = .5 * r(2), high = Math.min(tall * e ** .7 * (.7 + .6 * (r(1) + .5)) - .45, (beside(p[0], p[2])[1] - 9.1 + lean) / .52 - 1), back = (high + .8) * .46 + .02;
        const put = (o: number, y: number, along = 0): number => { out.pos.push(p[0] + x * o - z * along, p[1] + y, p[2] + z * o + x * along); out.uv.push(d, p[1] + y); out.deep.push(Math.max(0, -y)); return out.deep.length - 1; };
        rows.push(put(lean - back, -.8), put(lean, high, .5 * r(3)), put(lean + .5 + .4 * e, Math.min(high * .3 - 1.2, high - 1.6 - .7 * e) + .4 * r(4)), put(.5 + 1.2 * e + .7 * r(5), -3.6 - 1.4 * r(6)), put(.2 + e + .8 * r(8), -8.5 - 3 * r(9), -k * .12), put(-1.8, -13 - 7 * e, -k * .3));
      }
      const quad = (a: number, b: number, c: number, d: number): void => { out.tris.push(a, c, b, a, d, c); };
      for (let k = 0; k < rows.length - 6; k += 6) for (let e = 0; e < 6; e++) quad(rows[k + e]!, rows[k + 6 + e]!, rows[k + 6 + (e + 1) % 6]!, rows[k + (e + 1) % 6]!);
      for (const [k, turned] of [[0, false], [rows.length - 6, true]] as const) for (let e = 2; e < 6; e++) out.tris.push(...(turned ? [rows[k]!, rows[k + e - 1]!, rows[k + e]!] : [rows[k]!, rows[k + e]!, rows[k + e - 1]!]));
      out.count++; stood.push([rim[i]![0], rim[i]![2]]);
    }
    return half;
  };
  for (let at = 9, n = 0; at < long - 12; n++) { let i = 0; while (far[i]! < at) i++; const near = beside(rim[i]![0], rim[i]![2])[0] < 34; at += stand(at, n) * 1.4 + 2 + (near ? 7 : 75) * dice(n, 9) ** 2.2; }
  // On both sides of every gate one stands before the straight line of the road, where the brink is furthest from it.
  const best = new Map<string, { i: number; room: number }>();
  rim.forEach((p, i) => { const [s, room] = beside(p[0], p[2]), wide = Math.abs(p[0]) > Math.abs(p[2]), side = `${wide} ${Math.sign(p[0])} ${Math.sign(p[2])}`; if (i > 9 && i < rim.length - 9 && s > 13.5 && s < 24 && room > (best.get(side)?.room ?? 0)) best.set(side, { i, room }); });
  for (const { i } of best.values()) if (!stood.some(([x, z]) => Math.hypot(x - rim[i]![0], z - rim[i]![2]) < 6)) stand(far[i]!, 1000 + i);
  steepen(out.pos, out.tris, 0); return out;
}
/** Where a face is so flat that somebody could stand on it, its lowest point goes down until it isn't. The first `fixed` points stay. */
function steepen(pos: number[], tris: readonly number[], fixed: number): void {
  for (let pass = 0, found = true; found && pass < 60; pass++) {
    found = false;
    for (let t = 0; t < tris.length; t += 3) {
      const [a, b, c] = [tris[t]! * 3, tris[t + 1]! * 3, tris[t + 2]! * 3], u = [0, 1, 2].map((k) => pos[b + k]! - pos[a + k]!), v = [0, 1, 2].map((k) => pos[c + k]! - pos[a + k]!), n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]; if (n[1]! <= .6 * Math.hypot(...n)) continue;
      const low = [a, b, c].filter((i) => i >= fixed * 3).sort((i, j) => pos[i + 1]! - pos[j + 1]!)[0]; if (low !== undefined) { pos[low + 1]! -= .15; found = true; }
    }
  }
}

export interface Drop { crags: Crags; pos: number[]; uv: number[]; tris: number[]; /** For each point how deep under the brink it lies. */ deep: number[]; long: number }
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
      // Buttresses that run down the wall, and beds that stand out and in; at the foot it is calm. Nowhere so flat that somebody could stand there.
      const w = k * APART, around = N * APART, loop = (len: number, y: number): number => { const n = Math.round(around / len); const q = w / around * n; return (1 - smooth(n - 1, n, q)) * noise(q, y) + smooth(n - 1, n, q) * noise(q - n, y); }, y = end ? 12 : d / 17;
      const ridge = 1 - Math.abs(loop(37, 3.3) * 2 - 1), bed = loop(13, y * .8 + 20) - .5, chip = loop(5.5, y * 2.3 + 60) - .5, rib = Math.abs(loop(17, y * .25 + 130) * 2 - 1) - .5, want = D * (8 * (ridge - .6) + 7 * rib + 6 * bed + 3 * chip) + (1 - D) * (chip * 2 + rib * 1.6) - Math.min(8, (end ? 240 : d) * .11);
      const room = Math.max(Math.abs(l[k]![0]), Math.abs(l[k]![2])) - SIDE - 1;      // (at a spur's tip it keeps out of the zone's square)
      now[k] = Math.min(end ? want * .2 : want, Math.max(0, room * .5), was[k]! + (end ? 40 : d - above) * .55);
      if (k % step) continue;
      const p = l[k]!, [x, z] = outward(l, k), out = (v: number): number => Math.sign(v) * Math.min(HALF - .25, Math.abs(v)), q: Three = [out(p[0] + x * now[k]!), end ? DROP.foot + 5 * loop(21, 90) : p[1] - d, out(p[2] + z * now[k]!)];
      if (Math.max(Math.abs(q[0]), Math.abs(q[2])) < SIDE + .02) throw new Error(`The wall under the brink comes into the zone's square at ${q.map((v) => v.toFixed(2)).join(', ')}`);
      row.push({ i: put(q, p[1] - q[1], k / N), t: k / N });
    }
    join(last, row); last = row; was = now; above = d;
  }
  steepen(pos, tris, rim.length); return { crags: cragsOn(rim, (i) => outward(rim, i)), pos, uv, tris, deep, long };
}

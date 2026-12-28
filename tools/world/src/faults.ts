// Looks at a zone with its roads the way a walker outside would, and says where the two don't fit:
//
//   holes      places between the verge and the land's edge where a level look ends in the open or on the back of a face:
//              from the road where the land stands higher, from the land where it lies lower
//   overlaps   places where a surface of the ring lies within 20 cm of one of the zone's that faces the same way: near by
//              the two flicker, and far away, once both are simpler, one cuts through the other
//
// A pack counts as shut only when this AND the cook's own reader (crates/cook, `holes`) say so. That one also looks at a slant, and judges by itself the part of a zone that
// stays from afar; this one looks finer along the line, names what is cut open there, and is over in seconds. So every job that makes a pack with its ring ends with both.
import type { OpenPack } from '../../../packages/sdk/src/read.ts';
import { SIDE, VOID } from '../../../zones/roads/bend.ts';
import { Curtain, goesAfar, OUTSIDE, type Stretch } from './curtain.ts';
import { MOST } from './flank.ts';
import { leafy, SIDES, type Side } from './solid.ts';

/** Where the land's edge isn't known, a gap up to this wide between two pieces of wall is a hole, if it is this tall as well and begins this near the verge. */
const NARROW = 10;
/** Surfaces closer than this that face the same way are in each other's way. */
export const APART = 0.2;
/** Two directions within 18 degrees are the same way. */
const SAME = 0.95;
/** Square metres that may lie so within any 4 m cube: where one surface goes through another, a strip always does. */
export const LEEWAY = 1.5;

/** Between the verge and a land's known edge nothing may be open that is longer and higher than this. A look goes there every `EVERY` metres along the border. */
export const LONG = 0.25, TALL = 0.05, EVERY = 0.1;
/** A crack in the land's edge no wider or deeper than this is no end of the land. */
const CRACK = 0.5;
/** A thing is cut at the border if its top, flatter than 45 degrees, runs out to within this of it. What is taller is a cliff of the zone's own, and is read as one. */
const CUT = 0.02, TALLEST = 12;
/** From the land one looks from so far behind its edge, with the eyes so high over the ground. */
const BEHIND = [0.5, 1, 2, 3.5, 5], EYES = [0.3, 1.7];

export interface Hole { side: Side; from: number; to: number; low: number; high: number; /** The most that is open above one place. */ tall: number; /** From where one sees through it, where the land's edge is known. */ seen: 'road' | 'land' | 'cut' | null }
export interface Overlap { ring: string; zone: string; area: number; /** The most within any 4 m cube. */ patch: number; at: [number, number, number]; apart: number }

/** `ground` is the top of the land, `verge` the height of the ring's edge at a place along a side, `ring` the first group of copies that is the ring's. */
export function holes(open: OpenPack, ring: number, ground: (x: number, z: number) => number | null, verge: (side: Side, along: number) => number): Hole[] {
  const curtain = new Curtain(open, ring), out: Hole[] = [];
  for (const side of SIDES) {
    const wide = side === 'west' || side === 'east', d = (side === 'west' || side === 'north' ? -1 : 1) * (SIDE - 0.05);
    // The ring's own cliff shuts it, also behind a rock that shows its back: that isn't drawn.
    const land = (s: number, inwards = 0.05): number | null => { const e = Math.sign(d) * (SIDE - inwards), a = Math.max(0.05 - SIDE, Math.min(SIDE - 0.05, s)); return wide ? ground(e, a) : ground(a, e); }, shut = (s: number, y: number): boolean => { const all = curtain.meets(side, s, y); return all.some((m) => m.ring && m.out) || all.find((m) => !m.ring)?.out === true; };
    const looks: { s: number; y: number }[] = [];
    for (let s = -SIDE + 0.25; s < SIDE; s += 0.5) {
      const foot = verge(side, s), own = [-0.4, 0, 0.4].map((e) => land(s + e));
      if (own.every((y) => y !== null)) {
        // Looked at below, much closer.
      } else {
        const gap: number[] = [], beside = (y: number, sign: number): boolean => Array.from({ length: NARROW }, (_, e) => e + 1).some((e) => shut(s + sign * e, y));
        for (let y = foot + 1; y < foot + 100; y += 2) if (!shut(s, y) && beside(y, -1) && beside(y, 1)) gap.push(y); else if (gap.length) break; else if (y > foot + NARROW) break;
        if (gap.length && gap[gap.length - 1] - gap[0] >= NARROW) looks.push(...gap.map((y) => ({ s, y })));
      }
    }
    // A niche in the rock is no hole: what counts is whether the first face behind, however far, shows its front.
    const open1 = through(open, ring, side, looks); let last: Hole | null = null;
    for (const { s, y } of looks.filter((_, i) => open1[i])) {
      if (last && s - last.to < 0.6) { last.to = s; last.low = Math.min(last.low, y); last.high = Math.max(last.high, y); } else out.push(last = { side, from: s, to: s, low: y, high: y, tall: 0, seen: null });
    }
    out.push(...edgeHoles(open, ring, side, curtain, land, (s) => verge(side, s)));
  }
  return out;
}

/** What is open between the verge and the land along one side, by looks from the road and from the land. */
function edgeHoles(open: OpenPack, ring: number, side: Side, curtain: Curtain, land: (s: number, inwards?: number) => number | null, verge: (s: number) => number): Hole[] {
  const looks: { s: number; y: number; low: number; high: number; seen: 'road' | 'land' | 'cut' }[] = [], out: Hole[] = [];
  // A look down at the very edge may fall through a crack there, a hand wide. The land goes on beside it or behind it, and that crack is just what is looked for.
  const known = (y: number | null): y is number => y !== null && y > VOID, edge = (s: number): number | null => {
    const here = land(s); if (known(here)) return here;
    const beside = [-1, 1].map((sign) => { for (let e = EVERY; e <= CRACK; e += EVERY) { const y = land(s + sign * e); if (known(y)) return { e, y }; } return null; }), [a, b] = beside; if (a && b && a.e + b.e <= CRACK) return (a.y * b.e + b.y * a.e) / (a.e + b.e);
    for (let d = 0.15; d <= CRACK; d += EVERY) { const y = land(s, d); if (known(y)) return y; }
    return here;
  };
  for (let k = 0; k < (2 * SIDE - 0.1) / EVERY; k++) {
    const s = 0.1 - SIDE + k * EVERY, foot = verge(s), own = [-EVERY / 2, 0, EVERY / 2].map((e) => edge(s + e)); if (own.some((y) => y === null || y <= VOID)) continue;
    const least = Math.min(...(own as number[])), most = Math.max(...(own as number[])), seen = least > foot ? 'road' : 'land', [low, high] = seen === 'road' ? [foot, least] : [most, foot];
    // A thing that is cut off right on the line and has no side there, such as half a boulder: over the land's edge one looks from the road into it, at the backs of its other sides.
    const every = curtain.column(side, s), base = Math.max(foot, most), cutAt = Math.max(-Infinity, ...every.flatMap((f) => (f.ring || Math.abs(f.at[1] - f.at[0]) < Math.max(TALL, f.high - f.low) ? [] : [...(Math.abs(f.at[0]) < CUT ? [f.low] : []), ...(Math.abs(f.at[1]) < CUT ? [f.high] : [])])));
    // Under a surface that goes on out over the ring, such as a sea's, nobody looks in from the road.
    if (cutAt - base > TALL && cutAt - base < TALLEST && !every.some((f) => !f.ring && f.high - f.low < 0.01 && f.low > cutAt - CUT && Math.min(...f.at) < -0.5)) { const n = Math.ceil((cutAt - base) / EVERY); for (let j = 0; j < n; j++) { const y = base + (cutAt - base) * (j + 0.5) / n, near = every.filter((f) => f.low <= y && f.high >= y && f.high - f.low > 1e-9).map((f) => ({ f, d: f.at[0] + (f.at[1] - f.at[0]) * (y - f.low) / (f.high - f.low) })).sort((p, q) => p.d - q.d)[0]; if (near && !near.f.out && !near.f.ring) looks.push({ s, y, low: base + (cutAt - base) * j / n, high: base + (cutAt - base) * (j + 1) / n, seen: 'cut' }); } }
    if (high - low <= TALL) continue;
    // What goes from afar shuts nothing: once it is gone the sky shows there.
    const all = every.filter((f) => !f.goes), at = (f: Stretch, y: number): number => (f.high - f.low < 1e-9 ? f.at[0] : f.at[0] + (f.at[1] - f.at[0]) * (y - f.low) / (f.high - f.low));
    // From the road: the ring's own, or the first of the zone's. From the land: somebody who stands behind the edge looks over it at this place, and
    // a face that shows its front stops the look, before the border or up to where the verge has begun. Only what is under the verge would be left.
    const eyes = seen === 'road' ? [] : BEHIND.flatMap((d) => { const g = land(s, d); return g === null ? [] : EYES.map((e) => [d, g + e] as const); }).filter(([d, h]) => {
      // The back of a floor right above them: they are inside a rock or under the land.
      let near = Infinity, inside = false, roofed = false;
      for (const f of all) { const [a, b] = f.at; if (Math.min(a, b) > d || Math.max(a, b) < d || Math.abs(b - a) < 1e-9) continue; const y = f.low + (f.high - f.low) * (d - a) / (b - a), floor = f.in !== f.out && (f.in ? a > b : b > a); if (y <= h) continue; roofed ||= floor; if (y < near) { near = y; inside = floor; } }
      if (inside) return false;
      // Nobody stands in a crevice, less than a metre wide, or in a chink inside the rock, narrower than two readings of the edge are apart.
      const wide = roofed ? 2.5 : 1, wall = (sign: number): number => { let e = EVERY; while (e < wide && (land(s + sign * e, d) ?? Infinity) < h) e += EVERY; return e; };
      return wall(-1) + wall(1) > wide + EVERY;
    });
    const past = (d: number, h: number, y: number): boolean => !all.some((f) => { const u = f.at[1] - f.at[0], v = f.high - f.low, rd = -d - OUTSIDE, ry = (y - h) * (d + OUTSIDE) / d, det = rd * v - ry * u; if (Math.abs(det) < 1e-12) return false; const t = ((f.at[0] - d) * v - (f.low - h) * u) / det, w = ((f.at[0] - d) * ry - (f.low - h) * rd) / det; return t > 0 && t <= 1 && w >= 0 && w <= 1 && ((f.in && v * rd - u * ry < 0) || (f.out && u * ry - v * rd < 0)); });
    // What the ring's own faces shut from the road, as heights from and to. That is nearly all of a cliff, and behind its stones there are hundreds of faces that nobody has to go through then.
    const own1: [number, number][] = []; if (seen === 'road') for (const f of all.filter((f) => f.ring && f.out && f.high > low && f.low < high).sort((p, q) => p.low - q.low)) { const l = own1[own1.length - 1]; if (l && f.low <= l[1]) l[1] = Math.max(l[1], f.high); else own1.push([f.low, f.high]); }
    const shut = (y: number): boolean => { if (own1.some(([a, b]) => a <= y && b >= y)) return true; if (seen === 'land') return !eyes.some(([d, h]) => past(d, h, y)); const here = all.filter((f) => f.low <= y && f.high >= y); return here.filter((f) => !f.ring).sort((p, q) => at(p, y) - at(q, y))[0]?.out === true; };
    const cuts = [...new Set([low, high, ...all.flatMap((f) => [f.low, f.high]).filter((y) => y > low && y < high)])].sort((a, b) => a - b);
    // Straight in from the road the same faces stand at every height between two cuts, so one look is enough for all of it, however high up. From the land one looks down past what stands before it, and a step may hide one part of a hole and leave another.
    for (let i = 1; i < cuts.length; i++) { const [a, b] = [cuts[i - 1], cuts[i]], n = Math.ceil((b - a) / (seen === 'land' ? EVERY : 1)); for (let j = 0; j < n; j++) { const l = a + (b - a) * j / n, h = a + (b - a) * (j + 1) / n, y = (l + h) / 2; if (h - l > 1e-4 && !shut(y)) looks.push({ s, y, low: l, high: h, seen }); } }
  }
  // From the road a niche in the rock is no hole, as above.
  const roads = looks.filter((l) => l.seen === 'road'), open1 = through(open, ring, side, roads), left = [...roads.filter((_, i) => open1[i]), ...looks.filter((l) => l.seen !== 'road')].sort((a, b) => a.s - b.s || a.low - b.low);
  // What is open in one piece above one place, and only what is high enough.
  const slits: typeof looks = []; for (const l of left) { const b = slits[slits.length - 1]; if (b && b.s === l.s && b.seen === l.seen && l.low - b.high < 1e-3) b.high = l.high; else slits.push({ ...l }); }
  for (const { s, low, high, seen } of slits.filter((l) => l.high - l.low > TALL)) {
    const b = out.findLast((h) => h.seen === seen && s - EVERY / 2 - h.to < EVERY * 0.6); if (b) { b.to = s + EVERY / 2; b.low = Math.min(b.low, low); b.high = Math.max(b.high, high); b.tall = Math.max(b.tall, high - low); } else out.push({ side, from: s - EVERY / 2, to: s + EVERY / 2, low, high, tall: high - low, seen });
  }
  return out.filter((h) => h.to - h.from > LONG + 1e-6);
}

/** For each look straight in from the road, whether it ends in the open or on the back of a face. */
function through({ pack, f32, u32 }: OpenPack, ring: number, side: Side, looks: readonly { s: number; y: number }[]): boolean[] {
  const first = looks.map(() => ({ at: Infinity, front: false })), bins = new Map<number, number[]>(), wide = side === 'west' || side === 'east', axis = wide ? 0 : 2, o = 2 - axis, sign = side === 'west' || side === 'north' ? -1 : 1;
  if (!looks.length) return [];
  looks.forEach(({ s }, i) => { const k = Math.floor(s / 2), l = bins.get(k); if (l) l.push(i); else bins.set(k, [i]); });
  for (const [gi, g] of pack.instances.entries()) {
    if (g.mover !== undefined || (gi < ring && (goesAfar(g) || leafy(pack, g)))) continue;
    const m = pack.meshes[g.mesh], p = f32(m.pos, 3), idx = u32(m.idx), xf = f32(g.xf, 12), w = new Float64Array(p.length), both = pack.materials[g.material].side === 'double';
    // (a cliff of the ring's may have a shape that stands out over the bank: flank.ts)
    const far = gi >= ring && /^cliff, /.test(m.name) ? -MOST - 0.1 : -1.6;
    for (let k = 0; k < xf.length; k += 12) {
      for (let i = 0; i < p.length; i += 3) for (let r = 0; r < 3; r++) w[i + r] = xf[k + r * 4] * p[i] + xf[k + r * 4 + 1] * p[i + 1] + xf[k + r * 4 + 2] * p[i + 2] + xf[k + r * 4 + 3];
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, lo = Math.floor(Math.min(w[a + o], w[b + o], w[c + o]) / 2), hi = Math.floor(Math.max(w[a + o], w[b + o], w[c + o]) / 2);
        for (let n = lo; n <= hi; n++) for (const i of bins.get(n) ?? []) {
          const { s, y } = looks[i], bs = w[b + o] - w[a + o], by = w[b + 1] - w[a + 1], cs = w[c + o] - w[a + o], cy = w[c + 1] - w[a + 1], d = bs * cy - cs * by; if (Math.abs(d) < 1e-9) continue;
          const u = ((s - w[a + o]) * cy - cs * (y - w[a + 1])) / d, v = (bs * (y - w[a + 1]) - (s - w[a + o]) * by) / d; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
          const at = SIDE - sign * (w[a + axis] + u * (w[b + axis] - w[a + axis]) + v * (w[c + axis] - w[a + axis]));
          // The ring's own sheets are thin: one that shows its back isn't the inside of anything.
          const front = both || (d < 0) === wide === (sign > 0); if (at > far && at < first[i].at && (front || gi < ring)) first[i] = { at, front };
        }
      }
    }
  }
  return first.map((f) => !f.front);
}

/** Triangles near the border, by cells of 2 m. */
interface Tri { p: number[]; n: number[]; both: boolean; name: string; /** It is drawn from everywhere, as long as the zone is. */ lasts?: boolean }
const CELL = 2, LOW = SIDE - 4;
/** A shape at one place, in triangles, as far as it is near the border. `xf`: row by row, or null for one that lies as it is. */
function* trianglesOf(name: string, p: ArrayLike<number>, idx: ArrayLike<number>, xf: ArrayLike<number> | null, both: boolean): Generator<Tri> {
  const w = new Float64Array(p.length);
  if (!xf) w.set(p); else for (let i = 0; i < p.length; i += 3) for (let r = 0; r < 3; r++) w[i + r] = xf[r * 4] * p[i] + xf[r * 4 + 1] * p[i + 1] + xf[r * 4 + 2] * p[i + 2] + xf[r * 4 + 3];
  for (let t = 0; t < idx.length; t += 3) {
    const v = [0, 1, 2].flatMap((e) => [w[idx[t + e] * 3], w[idx[t + e] * 3 + 1], w[idx[t + e] * 3 + 2]]);
    if (Math.max(Math.abs(v[0]), Math.abs(v[3]), Math.abs(v[6]), Math.abs(v[2]), Math.abs(v[5]), Math.abs(v[8])) < LOW) continue;
    const u = [3, 4, 5].map((e) => v[e] - v[e - 3]), q = [6, 7, 8].map((e) => v[e] - v[e - 6]), n = [u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]], l = Math.hypot(...n);
    if (l > 1e-8) yield { p: v, n: n.map((e) => e / l), both, name };
  }
}
function* triangles({ pack, f32, u32 }: OpenPack, from: number, to: number): Generator<Tri> {
  for (let gi = from; gi < to; gi++) {
    const g = pack.instances[gi]; if (g.mover !== undefined || leafy(pack, g)) continue;
    const m = pack.meshes[g.mesh], p = f32(m.pos, 3), idx = u32(m.idx), xf = f32(g.xf, 12);
    const lasts = !g.space && !goesAfar(g); for (let k = 0; k < xf.length; k += 12) for (const t of trianglesOf(m.name, p, idx, xf.subarray(k, k + 12), pack.materials[g.material].side === 'double')) { t.lasts = lasts; yield t; }
  }
}
interface Lies { zone: string; area: number; at: [number, number, number]; apart: number }
/** The zone's own surfaces near the border, to be asked what lies too close to one of them. */
class Own {
  private readonly cells = new Map<string, Tri[]>();
  constructor(open: OpenPack, to: number) {
    for (const t of triangles(open, 0, to)) {
      const [lo, hi] = [0, 1, 2].reduce<[number[], number[]]>(([a, b], e) => [[...a, Math.floor((Math.min(t.p[e], t.p[e + 3], t.p[e + 6]) - APART) / CELL)], [...b, Math.floor((Math.max(t.p[e], t.p[e + 3], t.p[e + 6]) + APART) / CELL)]], [[], []]);
      for (let x = lo[0]; x <= hi[0]; x++) for (let z = lo[2]; z <= hi[2]; z++) { if (Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5)) * CELL < LOW - CELL) continue; for (let y = lo[1]; y <= hi[1]; y++) { const key = `${x},${y},${z}`, list = this.cells.get(key); if (list) list.push(t); else this.cells.set(key, [t]); } }
    }
  }
  /** Each part of a triangle that lies too close to one that faces the same way. */
  *near(t: Tri): Generator<Lies> {
    for (const { at, area } of parts(t, 0.5)) for (const { o, apart } of this.close(t, at)) { yield { zone: o.name, area, at, apart }; break; }
  }
  /** The places on a triangle that no lasting face of the zone's hides from who sees the triangle's front. */
  bare(t: Tri): [number, number, number][] { return [...parts(t, 0.25)].filter(({ at }) => ![...this.close(t, at)].some(({ o }) => o.lasts && (o.both || t.n[0] * o.n[0] + t.n[1] * o.n[1] + t.n[2] * o.n[2] > 0))).map(({ at }) => at); }
  private *close(t: Tri, at: readonly number[]): Generator<{ o: Tri; apart: number }> {
    for (const o of this.cells.get(at.map((e) => Math.floor(e / CELL)).join()) ?? []) {
      const dot = t.n[0] * o.n[0] + t.n[1] * o.n[1] + t.n[2] * o.n[2];
      if (Math.abs(dot) < SAME || (dot < 0 && !t.both && !o.both)) continue;
      const r = [0, 1, 2].map((e) => at[e] - o.p[e]), apart = Math.abs(r[0] * o.n[0] + r[1] * o.n[1] + r[2] * o.n[2]); if (apart >= APART) continue;
      const inside = [0, 3, 6].every((e) => { const f = (e + 3) % 9, g = [0, 1, 2].map((c) => o.p[f + c] - o.p[e + c]), h = [0, 1, 2].map((c) => at[c] - o.p[e + c]); return (g[1] * h[2] - g[2] * h[1]) * o.n[0] + (g[2] * h[0] - g[0] * h[2]) * o.n[1] + (g[0] * h[1] - g[1] * h[0]) * o.n[2] >= 0; });
      if (inside) yield { o, apart };
    }
  }
}
/** A triangle in n x n equal parts of about `step` metres: the middle of each, and its area. */
function* parts(t: Tri, step: number): Generator<{ at: [number, number, number]; area: number }> {
  const side = (a: number, b: number): number => Math.hypot(t.p[b] - t.p[a], t.p[b + 1] - t.p[a + 1], t.p[b + 2] - t.p[a + 2]), long = Math.max(side(0, 3), side(3, 6), side(6, 0)), n = Math.max(1, Math.min(24, Math.ceil(long / step)));
  const u = [3, 4, 5].map((e) => t.p[e] - t.p[e - 3]), q = [6, 7, 8].map((e) => t.p[e] - t.p[e - 6]), area = Math.hypot(u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]) / 2 / (n * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < n - i; k++) for (const up of k < n - i - 1 ? [1, 2] : [1]) {
    const a = (i + up / 3) / n, b = (k + up / 3) / n; yield { at: [0, 1, 2].map((e) => t.p[e] + a * u[e] + b * q[e]) as [number, number, number], area };
  }
}
const cubeOf = (ring: string, l: Lies): string => `${ring}|${l.zone}|${l.at.map((e) => Math.floor(e / 4)).join()}`;
export function overlaps(open: OpenPack, ring: number): Overlap[] {
  const patches = new Map<string, number>(), found = new Map<string, Overlap>(), own = new Own(open, ring);
  for (const t of triangles(open, ring, open.pack.instances.length)) for (const l of own.near(t)) {
    const key = `${t.name}|${l.zone}`, f = found.get(key), cube = cubeOf(t.name, l), patch = (patches.get(cube) ?? 0) + l.area; patches.set(cube, patch);
    if (f) { f.area += l.area; f.apart = Math.min(f.apart, l.apart); if (patch > f.patch) { f.patch = patch; f.at = l.at; } } else found.set(key, { ring: t.name, zone: l.zone, area: l.area, patch, at: l.at, apart: l.apart });
  }
  return [...found.values()].sort((a, b) => b.area - a.area);
}

export interface Shape { name: string; pos: ArrayLike<number>; idx: ArrayLike<number>; both: boolean }
const SEAM = 0.3;
/** How far a point in or beside a triangle's plane is from it. */
function near(p: readonly number[], t: Tri): number {
  let least = Infinity, inside = true;
  for (const e of [0, 3, 6]) {
    const f = (e + 3) % 9, g = [0, 1, 2].map((c) => t.p[f + c]! - t.p[e + c]!), h = [0, 1, 2].map((c) => p[c]! - t.p[e + c]!), s = Math.max(0, Math.min(1, (g[0]! * h[0]! + g[1]! * h[1]! + g[2]! * h[2]!) / (g[0]! ** 2 + g[1]! ** 2 + g[2]! ** 2 || 1)));
    least = Math.min(least, Math.hypot(...h.map((v, c) => v - s * g[c]!))); inside &&= (g[1]! * h[2]! - g[2]! * h[1]!) * t.n[0]! + (g[2]! * h[0]! - g[0]! * h[2]!) * t.n[1]! + (g[0]! * h[1]! - g[1]! * h[0]!) * t.n[2]! >= 0;
  }
  return inside ? 0 : least;
}
/** Lays the ring's stones on a zone so that `overlaps` finds nothing: what has been laid counts, and one more is taken only if all of it together stays allowed. */
export class Room {
  private readonly patches = new Map<string, number>(); private own: Own | null = null;
  private readonly open: OpenPack; private readonly ground: (x: number, z: number) => number | null;
  constructor(open: OpenPack, ground: (x: number, z: number) => number | null = () => null) { this.open = open; this.ground = ground; }
  /** How far these shapes would stand up over the zone's land, inside its square, in metres. */
  over(shapes: readonly Shape[], xf: ArrayLike<number>): number {
    let most = 0;
    for (const { pos: p } of shapes) for (let i = 0; i < p.length; i += 3) {
      const [x, y, z] = [0, 4, 8].map((r) => xf[r] * p[i] + xf[r + 1] * p[i + 1] + xf[r + 2] * p[i + 2] + xf[r + 3]); if (Math.max(Math.abs(x), Math.abs(z)) > SIDE - .3) continue;
      const h = this.ground(x, z); if (h !== null && y - h > most) most = y - h;
    }
    return most;
  }
  /** Whether a place lies under the zone's land, or where the land has no height. */
  buried(x: number, y: number, z: number): boolean { const h = this.ground(x, z); return h === null || h <= VOID || y < h - 0.02; }
  private lies(shapes: readonly Shape[], xf: ArrayLike<number> | null): { cube: string; l: Lies }[] {
    this.own ??= new Own(this.open, this.open.pack.instances.length);
    const out: { cube: string; l: Lies }[] = []; for (const s of shapes) for (const t of trianglesOf(s.name, s.pos, s.idx, xf, s.both)) for (const l of this.own.near(t)) out.push({ cube: cubeOf(s.name, l), l });
    return out;
  }
  /** Whether these shapes may stand here, with a tenth to spare. If so, they do from now on. */
  takes(shapes: readonly Shape[], xf: ArrayLike<number> | null): boolean {
    const more = new Map<string, number>(); for (const { cube, l } of this.lies(shapes, xf)) more.set(cube, (more.get(cube) ?? 0) + l.area);
    if ([...more].some(([k, area]) => area + (this.patches.get(k) ?? 0) > LEEWAY * .9)) return false;
    for (const [k, area] of more) this.patches.set(k, (this.patches.get(k) ?? 0) + area);
    return true;
  }
  /** Which triangles of a sheet a lasting face of the zone's hides for good: it covers all of one within `APART`, looks the same way, and goes on for `SEAM` over the triangles beside it, or a slit would stay between the two. */
  hidden({ name, pos, idx, both }: Shape): Set<number> {
    this.own ??= new Own(this.open, this.open.pack.instances.length);
    const all = Array.from({ length: idx.length / 3 }, (_, i) => trianglesOf(name, pos, [idx[i * 3]!, idx[i * 3 + 1]!, idx[i * 3 + 2]!], null, both).next().value as Tri | undefined).map((t) => t && { t, bare: this.own!.bare(t) }), out = new Set<number>(), at = new Map<number, number[]>();
    all.forEach((_, i) => { for (let k = 0; k < 3; k++) { const v = idx[i * 3 + k]!, l = at.get(v); if (l) l.push(i); else at.set(v, [i]); } });
    all.forEach((o, i) => { if (!o || o.bare.length) return; const beside = new Set([0, 1, 2].flatMap((k) => at.get(idx[i * 3 + k]!)!)); if (![...beside].some((j) => all[j]?.bare.some((p) => near(p, o.t) < SEAM))) out.add(i); });
    return out;
  }
  /** Where a sheet lies too close to the zone over more than is allowed. */
  tight(shape: Shape): [number, number, number][] {
    const all = this.lies([shape], null), sum = new Map<string, number>(); for (const { cube, l } of all) sum.set(cube, (sum.get(cube) ?? 0) + l.area);
    return all.filter(({ cube }) => sum.get(cube)! > LEEWAY * .9).map(({ l }) => l.at);
  }
}

const say = (v: number): string => v.toFixed(1);
export function sayFaults(gaps: readonly Hole[], close: readonly Overlap[]): string[] {
  return [
    ...gaps.map((h) => (h.seen === 'cut' ? `a thing is cut off on the line and open to the road, on the ${h.side} side from ${say(h.from)} to ${say(h.to)} m along it: ${say(h.to - h.from)} m long, up to ${h.tall.toFixed(2)} m high, between ${say(h.low)} and ${say(h.high)} m` : h.seen ? `one sees through under the ${h.seen === 'road' ? 'land' : 'verge'} from the ${h.seen}, on the ${h.side} side from ${say(h.from)} to ${say(h.to)} m along it: ${say(h.to - h.from)} m long, up to ${h.tall.toFixed(2)} m high, between ${say(h.low)} and ${say(h.high)} m` : `hole on the ${h.side} side, ${say(h.from)} to ${say(h.to)} m along it, ${say(h.low)} to ${say(h.high)} m high`)),
    ...close.filter((o) => o.patch > LEEWAY).map((o) => `"${o.ring}" lies within ${Math.round(APART * 100)} cm of "${o.zone}" over ${say(o.area)} m2, most of all ${say(o.patch)} m2 at ${o.at.map(say).join(', ')}`),
  ];
}

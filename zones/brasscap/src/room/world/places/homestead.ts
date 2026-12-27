// The houses and barns out on the rim, built of the same parts as Main Street:
// boards round real holes (facade.ts), posts, beams and rafters (porch.ts),
// shingles laid in courses (joinery.ts). What the street has no use for is here:
// a ridge that runs along the front, a porch that turns the corner of the house
// under a hipped roof, log walls, a barn's broken gable.
//
// Local frame of a house, as in frontier.ts: origin on the ground at the middle
// of the front wall, front facing +z, the body running back along -z.
import { MeshBuilder, mixCol, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { Rng, hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { IRON_DARK, SHINGLE, TIN_ROOF, baulk, mbox, pane, planks, quad, roofPlane, slab, trod } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import { WOOD } from '../props/town.ts';
import { CASING, GLASS_DIM, GLASS_LIT, casing, doorHole, doorIn, drift, eave, holeOf, plinth, spans, wall as boardUp, windowIn } from './facade.ts';
import type { Hole, Near, WindowSpec } from './facade.ts';
import { DUST, bracket, postAt, rafter, rail } from './porch.ts';
import type { Finish } from './porch.ts';
import { ashlar, endGrain } from './used.ts';

const STONE: Col = 0x8a7a6a;
const BRICK: Col = 0x8f4a36;
const VOID: Col = 0x2b1c15;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// ------------------------------------------------------------------ cutting

/** What of a builder lies on the side nx*x + nz*z >= k of an upright plane: how two roofs meet at a hip. */
function cutBy(o: MeshBuilder, nx: number, nz: number, k: number): MeshBuilder {
  const out = new MeshBuilder();
  const side = (i: number): number => o.pos[i * 3]! * nx + o.pos[i * 3 + 2]! * nz - k;
  const put = (i: number, j: number, t: number): number => {
    for (let c = 0; c < 3; c++) out.pos.push(lerp(o.pos[i * 3 + c]!, o.pos[j * 3 + c]!, t));
    for (let c = 0; c < 4; c++) {
      out.col.push(lerp(o.col[i * 4 + c]!, o.col[j * 4 + c]!, t));
      out.grn.push(o.grn[i * 4 + c]!);
      out.si.push(o.si[i * 4 + c]!);
      out.sw.push(o.sw[i * 4 + c]!);
    }
    return out.pos.length / 3 - 1;
  };
  const whole = new Map<number, number>();
  const keep = (i: number): number => {
    let n = whole.get(i);
    if (n === undefined) whole.set(i, (n = put(i, i, 0)));
    return n;
  };
  for (let q = 0; q < o.idx.length; q += 3) {
    const t = [o.idx[q]!, o.idx[q + 1]!, o.idx[q + 2]!];
    const s = t.map(side);
    const ring: number[] = [];
    for (let e = 0; e < 3; e++) {
      const f = (e + 1) % 3;
      if (s[e]! >= 0) ring.push(keep(t[e]!));
      if (s[e]! >= 0 !== s[f]! >= 0) ring.push(put(t[e]!, t[f]!, s[e]! / (s[e]! - s[f]!)));
    }
    for (let i = 1; i < ring.length - 1; i++) out.idx.push(ring[0]!, ring[i]!, ring[i + 1]!);
  }
  return out;
}

// ------------------------------------------------------------------ roofs

interface RoofSpec {
  /** Along the ridge (local x) and across it (local z), wall to wall. */
  len: number;
  across: number;
  /** Height of the walls it sits on, and its pitch. */
  h: number;
  pitch: number;
  /** How far the eaves run out, at +z and at -z, and the gables at -x and +x. */
  eaves: [number, number];
  gables: [number, number];
  col: Col;
  tin: boolean;
  trim: Col;
  seed: number;
}

/** A plain roof of two slopes, its ridge along local x over the origin, let sag between its gables as an old one does. */
function gableRoof(m: MeshBuilder, s: RoofSpec): void {
  const rng = new Rng(s.seed * 389 + 7);
  const r = new MeshBuilder();
  const half = s.across / 2;
  const ry = s.h + half * s.pitch + 0.06;
  const y = (z: number): number => ry - Math.abs(z) * s.pitch;
  const x0 = -s.len / 2 - s.gables[0];
  const x1 = s.len / 2 + s.gables[1];
  const zf = half + s.eaves[0];
  const zb = -half - s.eaves[1];
  roofPlane(r, [x0, y(zf), zf], [x1 - x0, 0, 0], [0, ry - y(zf), -zf], s.col, rng, s.tin);
  roofPlane(r, [x1, y(zb), zb], [x0 - x1, 0, 0], [0, ry - y(zb), -zb], s.col, rng, s.tin);
  // the ridge: boards lapped over it both ways, a length at a time
  const n = Math.max(3, Math.round((x1 - x0) / 1.9));
  const cap = s.tin ? shade(s.col, 0.8) : shade(s.col, 0.62);
  const ye = ry - 0.2 * s.pitch + 0.075;
  for (let i = 0; i < n; i++) {
    const a = lerp(x0, x1, i / n) - 0.02;
    const b = lerp(x0, x1, (i + 1) / n) + 0.02;
    const c = shade(cap, 0.86 + 0.3 * rng.next());
    quad(r, [a, ye, 0.2], [b, ye, 0.2], [b, ry + 0.12, 0], [a, ry + 0.12, 0], c);
    quad(r, [b, ye, -0.2], [a, ye, -0.2], [a, ry + 0.12, 0], [b, ry + 0.12, 0], shade(c, 0.94));
    quad(r, [a, ye - 0.05, 0.2], [b, ye - 0.05, 0.2], [b, ye, 0.2], [a, ye, 0.2], shade(c, 0.6));
    quad(r, [b, ye - 0.05, -0.2], [a, ye - 0.05, -0.2], [a, ye, -0.2], [b, ye, -0.2], shade(c, 0.6));
  }
  // bargeboards up both gables, over the ends of the purlins that carry the overhang
  const barge = mixCol(s.trim, WOOD.grey, 0.12);
  const under = shade(WOOD.raw, 0.5);
  for (const [x, sx, out] of [
    [x0, -1, s.gables[0]],
    [x1, 1, s.gables[1]],
  ] as const) {
    for (const z of [zf, zb]) {
      baulk(r, [x + sx * 0.02, y(z) - 0.06, z], [x + sx * 0.02, ry - 0.06, 0], 0.05, 0.23, barge, { caps: 1, seed: s.seed + sx });
      if (out > 0.12) {
        const xi = x - sx * out;
        const [a, b] = sx < 0 ? [x, xi] : [xi, x];
        if (z > 0) quad(r, [a, ry - 0.05, 0], [b, ry - 0.05, 0], [b, y(z) - 0.05, z], [a, y(z) - 0.05, z], under);
        else quad(r, [b, ry - 0.05, 0], [a, ry - 0.05, 0], [a, y(z) - 0.05, z], [b, y(z) - 0.05, z], under);
      }
    }
    if (out > 0.12) for (const t of [-0.62, 0, 0.62]) slab(r, x - sx * (out / 2 + 0.05), y(t * half) - 0.18, t * half, out + 0.1, 0.15, 0.1, shade(WOOD.dark, 1.1), 'xXyzZ');
  }
  // (the eaves and the gables hold; the middle of the ridge has come down a hand)
  const sag = 0.03 + 0.007 * s.len;
  for (let i = 0; i < r.pos.length; i += 3) {
    const up = Math.min(1, Math.max(0, 1 - Math.abs(r.pos[i + 2]!) / half));
    const t = Math.min(1, Math.max(0, (r.pos[i]! - x0) / (x1 - x0)));
    r.pos[i + 1] = r.pos[i + 1]! - sag * up * Math.sin(t * Math.PI);
  }
  m.merge(r);
}

// ------------------------------------------------------------------ a porch that turns corners

interface Run {
  /** The deck along the wall it leans on. */
  xa: number;
  xb: number;
  /** How deep it is. */
  D: number;
  /** Where its posts stand, and the ends of its beam. */
  posts: number[];
  beam: [number, number];
  rails: [number, number][];
  steps: number[];
  /** The end where the roof turns the corner: which end, the corner of the house, and how far the other roof runs out from it. */
  hip?: { s: 1 | -1; c: number; reach: number };
}

interface Gallery {
  /** Posts and a roof only: the floor is somebody else's. */
  bare?: boolean;
  fl: number;
  /** Clear height under the beam; the roof's height at its outer edge and at the wall. */
  ph: number;
  ey: number;
  hy: number;
  col: Col;
  finish: Finish;
  roof: Col;
  tin: boolean;
  seed: number;
}

/** How far a porch roof runs out past its deck. */
const OVER = 0.3;

/** The deck of a porch, and the dark under it. */
function porchDeck(m: MeshBuilder, g: Gallery, { D, xa, xb }: Run, rim: Col): void {
  const { fl } = g;
  planks(m, [xb, fl, 0], [xa - xb, 0, 0], [0, 0, D], shade(WOOD.grey, 0.98), g.seed + 3, { bw: 0.27, gap: 0.014, th: 0.055, uneven: 0.03, ends: 2, edges: true, k0: 0.74, k1: 1.04 });
  m.grainPush(1, 1, 0, 0);
  pane(m, xa + 0.05, xb - 0.05, fl - 0.21, fl - 0.055, D - 0.09, shade(mixCol(rim, DUST, 0.35), 0.86), shade(rim, 0.8));
  m.grainPop();
  pane(m, xa + 0.06, xb - 0.06, -0.4, fl - 0.19, D - 0.42, shade(DUST, 0.34), VOID);
  m.grainPush(1, 0, 0, 1);
  const lo = shade(mixCol(rim, DUST, 0.6), 0.8);
  const hi = shade(rim, 0.86);
  quad(m, [xb - 0.05, -0.4, D - 0.09], [xb - 0.05, -0.4, 0], [xb - 0.05, fl - 0.055, 0], [xb - 0.05, fl - 0.055, D - 0.09], lo, lo, hi, hi);
  quad(m, [xa + 0.05, -0.4, 0], [xa + 0.05, -0.4, D - 0.09], [xa + 0.05, fl - 0.055, D - 0.09], [xa + 0.05, fl - 0.055, 0], lo, lo, hi, hi);
  m.grainPop();
}

/** One side of a porch, in the frame of its wall: x along it, +z out. Deck, posts, beam, rails, rafters and roof. */
function porchRun(m: MeshBuilder, g: Gallery, s: Run, near: Near, roofed: (wall: [number, number, number], edge: [number, number, number], out: number) => void): void {
  const rng = new Rng(g.seed * 613 + Math.round(s.xb * 31));
  const { fl, col } = g;
  const { D, xa, xb } = s;
  const rim = mixCol(WOOD.grey, WOOD.dark, 0.55);
  if (!g.bare) porchDeck(m, g, s, rim);
  // ---- posts on their piers, and the beam they carry
  const zb = D - 0.14;
  const yb = fl + g.ph;
  s.posts.forEach((x, i) => {
    postAt(m, x, zb, fl, yb, shade(col, 0.95 + rng.next() * 0.1), g.finish, g.seed + i);
    if (x > s.beam[0] + 0.6) bracket(m, x, zb, yb, -1, col, g.finish);
    if (x < s.beam[1] - 0.6) bracket(m, x, zb, yb, 1, col, g.finish);
    if (g.bare || x < xa || x > xb) return;
    m.grainPush(1, 0, 1, 0);
    slab(m, x, fl / 2 - 0.23, D - 0.14, 0.26, fl + 0.34, 0.2, shade(mixCol(rim, WOOD.grey, 0.5), 0.9 + rng.next() * 0.2), 'xXZ');
    m.grainPop();
  });
  baulk(m, [s.beam[0], yb + 0.075, zb], [s.beam[1], yb + 0.075, zb], 0.14, 0.15, shade(col, 0.97), { caps: 3, arris: true, seed: g.seed });
  for (const [a, b] of s.rails) rail(m, [a, fl, zb], [b, fl, zb], col);
  // ---- a step down: two boards on three blocks
  for (const u of s.steps) {
    const y = fl / 2;
    if (fl > 0.6) {
      mbox(m, u, y / 2 - 0.2, D + 0.24, 1.7, y + 0.4, 0.46, shade(STONE, 0.9));
      continue;
    }
    for (let k = 0; k < 2; k++) {
      m.grainPush(1, 1, 0, 0);
      slab(m, u + (rng.next() - 0.5) * 0.05, y - 0.028, D + 0.1 + k * 0.22, 1.7, 0.056, 0.205, shade(mixCol(WOOD.grey, DUST, 0.18 + 0.1 * k), 0.86 + rng.next() * 0.26), k ? 'xXYZ' : 'xXY');
      m.grainPop();
    }
    // (closed in under the tread: on open blocks it was a bench somebody had left there)
    m.grainPush(1, 1, 0, 0);
    slab(m, u, y / 2 - 0.18, D + 0.2, 1.62, y + 0.24, 0.38, shade(mixCol(rim, DUST, 0.45), 0.74), 'xXZ');
    m.grainPop();
  }
  // ---- the roof: rafters out over the beam, boards on them, an edge, shingles
  const out = D + OVER;
  const k = (g.hy - g.ey) / out;
  const S = (z: number): number => g.hy - k * z;
  const x0 = s.hip?.s === -1 ? s.hip.c - s.hip.reach : xa - OVER;
  const x1 = s.hip?.s === 1 ? s.hip.c + s.hip.reach : xb + OVER;
  roofed([s.hip?.s === -1 ? s.hip.c : x0, s.hip?.s === 1 ? s.hip.c : x1, S(0) + 0.05], [x0, x1, S(out) + 0.05], out);
  const trim = (o: MeshBuilder): MeshBuilder => {
    if (!s.hip) return o;
    // keep what lies on this wall's side of the line from the corner of the house to the corner of the eaves
    const { s: e, c, reach } = s.hip;
    return cutBy(o, -e * out, reach, -e * out * c);
  };
  const raw = mixCol(WOOD.raw, WOOD.dark, 0.35);
  near(60, () => {
    const r = new MeshBuilder();
    const n = Math.max(4, Math.round((x1 - x0) / 0.62));
    for (let i = 0; i <= n; i++) rafter(r, lerp(x0 + 0.12, x1 - 0.12, i / n), out - 0.05, S(0) - 0.05, S(out - 0.05) - 0.05, 0.1, shade(raw, 0.84 + rng.next() * 0.3), shade(mixCol(WOOD.tan, col, 0.35), 0.8 + rng.next() * 0.3));
    m.merge(trim(r));
  });
  const r = new MeshBuilder();
  r.grainPush(1, 1, 0, 0);
  const nb = 6;
  for (let i = 0; i < nb; i++) {
    const za = (out * i) / nb;
    const zc = (out * (i + 1)) / nb;
    const c = shade(mixCol(WOOD.tan, WOOD.raw, rng.next()), (0.5 + 0.34 * (i / nb)) * (0.86 + rng.next() * 0.26));
    quad(r, [x0, S(za) - 0.045, za], [x1, S(za) - 0.045, za], [x1, S(zc) - 0.045, zc], [x0, S(zc) - 0.045, zc], shade(c, 0.7), shade(c, 0.7), shade(c, 1.1), shade(c, 1.1));
  }
  const edge = mixCol(col, WOOD.grey, 0.16);
  pane(r, x0, x1, S(out) - 0.1, S(out) + 0.045, out, shade(edge, 0.86), shade(edge, 1.1));
  r.grainPop();
  roofPlane(r, [x0, S(out + 0.03), out + 0.03], [x1 - x0, 0, 0], [0, k * (out + 0.03), -(out + 0.03)], g.roof, rng, g.tin);
  m.merge(trim(r));
  // a board down each end that is not a corner
  for (const [x, sx] of [
    [x0, -1],
    [x1, 1],
  ] as const) {
    if (s.hip?.s === sx) continue;
    baulk(m, [x, S(0) - 0.03, 0], [x, S(out) - 0.03, out], 0.05, 0.17, edge, { caps: 2, seed: g.seed + sx });
  }
  // the hip: a rafter under it and a lapped board over it (drawn once, by the run that turns left or right along the front)
  if (s.hip) {
    const { s: e, c, reach } = s.hip;
    const at = (t: number, y: number): V3 => [c + e * reach * t, lerp(g.hy, g.ey, t) + y, out * t];
    baulk(m, at(0.02, 0.055), at(1.01, 0.055), 0.2, 0.035, shade(g.roof, g.tin ? 0.8 : 0.5), { caps: 2, seed: 2 });
    baulk(m, at(0.02, -0.12), at(0.97, -0.12), 0.07, 0.13, shade(raw, 0.9), { caps: 0, seed: 4 });
  }
}

// ------------------------------------------------------------------ log walls

/** Round logs laid up and chinked, broken where the windows and doors are framed in; `half` staggers alternate walls so their ends notch over each other. */
function logUp(m: MeshBuilder, L: number, y0: number, y1: number, col: Col, half: boolean, holes: readonly Hole[], seed: number): void {
  const r = 0.16;
  const cut = holes.map((h) => ({ x0: h.x0 - CASING, x1: h.x1 + CASING, y0: h.y0 - 0.06, y1: h.y1 + CASING }));
  // the clay between them, back in its own shade
  const xs = [-L / 2, ...cut.flatMap((h) => [h.x0, h.x1]), L / 2].sort((a, b) => a - b);
  for (let i = 0; i < xs.length - 1; i++) {
    const mid = (xs[i]! + xs[i + 1]!) / 2;
    if (xs[i + 1]! - xs[i]! < 0.004) continue;
    for (const [p, q] of spans(y0, y1, cut.filter((h) => h.x0 < mid && h.x1 > mid).map((h) => [h.y0, h.y1]))) pane(m, xs[i]!, xs[i + 1]!, p, q, 0.03, 0x8a7a5c, 0x7c6d52);
  }
  let n = 0;
  for (let y = y0 + (half ? r * 2 : r); y < y1 + r * 0.5; y += r * 2, n++) {
    const c = shade(hash1(seed * 13 + n) > 0.86 ? mixCol(col, WOOD.grey, 0.5) : col, 0.8 + 0.34 * hash1(seed * 7 + n * 3));
    const over = 0.2 + hash1(seed * 3 + n) * 0.16;
    const taper = hash1(seed + n * 5) > 0.5 ? 1 : -1;
    for (const [a, b] of spans(-L / 2 - over, L / 2 + over, cut.filter((h) => h.y0 < y + 0.05 && h.y1 > y - 0.05).map((h) => [h.x0, h.x1]))) {
      const ra = r * (1 + taper * 0.06 * (a / L));
      const rb = r * (1 + taper * 0.06 * (b / L));
      m.grainPush(1, 1, 0, 0);
      m.push().translate(0, y, -0.02).rotate(0, 0, -Math.PI / 2);
      // (rings along the log: the ends hewn and pale)
      m.loft(
        [
          { p: [0, a, 0], rx: ra, rz: ra, col: shade(c, 0.9) },
          { p: [0, b, 0], rx: rb, rz: rb, col: c },
        ],
        7,
        false,
        false,
        0.5,
      );
      m.pop();
      m.grainPop();
      for (const [x, rr, s] of [
        [a, ra, -1],
        [b, rb, 1],
      ] as const) {
        if (Math.abs(x) < L / 2) continue;
        m.push().translate(x + s * 0.002, y, -0.02).rotate(0, (s * Math.PI) / 2, 0);
        endGrain(m, rr * 0.99, seed + n * 11 + s, mixCol(WOOD.tan, WOOD.grey, 0.4), 7, shade(c, 0.6));
        m.pop();
      }
    }
  }
}

// ------------------------------------------------------------------ the house

export interface Feat {
  /** Position along the wall (0 = middle; + is to the wall's own right seen from outside). */
  u: number;
  k: 'door' | 'win';
  w?: number;
  h?: number;
  /** Sill height above the floor (windows). */
  y?: number;
  /** 0 dark, 1 dim, 2 lit (a door's glass: 0 dark, else dim). */
  lit?: 0 | 1 | 2;
  shut?: Col;
  /** A light over a door. */
  over?: boolean;
  /** Planks nailed across it. */
  boarded?: boolean;
}

export interface HouseSpec {
  w: number;
  dep: number;
  /** Eave height above the ground. */
  h: number;
  fl?: number;
  pitch?: number;
  /** 'side': ridge runs along the front (the classic porch house). 'front': gable faces the yard. */
  gable?: 'side' | 'front';
  style: 'board' | 'clap' | 'log';
  wall: Col;
  trim: Col;
  /** Its floor's level, where it does not stand on the ground. */
  y?: number;
  /** It stands on a platform that is there already: no deck, steps, rails or footing of its own, only a roof on posts. */
  onDeck?: boolean;
  /** How many bays the front porch has (as many as fit, if not said). */
  bays?: number;
  /** Laid in tin, not shingles. */
  tin?: boolean;
  /** The paint on the tin. */
  paint?: Col;
  door?: Col;
  /** Front porch depth (0 = none), and its clear height. */
  porch?: number;
  porchH?: number;
  /** Wrap the porch round one side: -1 = the building's own left (seen from inside looking out the front, local -x). */
  side?: -1 | 0 | 1;
  sideD?: number;
  rail?: boolean;
  /** Where the porch steps are (front: u along the front; side: u along the side wall). */
  steps?: number[];
  sideSteps?: number[];
  front?: Feat[];
  back?: Feat[];
  left?: Feat[];
  right?: Feat[];
  /** How hard the years were on the paint, 0 to 1. */
  age?: number;
  /** How much of its clapboards' paint has come off (facade.ts, WallSpec). */
  flakes?: number;
  finish?: Finish;
  seed?: number;
}

/** Planks nailed over a window from outside, each its own way off the level, their nails showing. */
function nailedUp(m: MeshBuilder, x: number, y: number, w: number, h: number, seed: number): void {
  for (const [i, dy, a] of [
    [0, 0.28, 0.1],
    [1, -0.05, -0.16],
    [2, -0.36, 0.07],
  ] as const) {
    m.push().translate(x, y + dy * h, 0.1 + i * 0.012).rotate(0, 0, a);
    m.grainPush(1, 1, 0, 0);
    slab(m, 0, 0, 0, w + 0.55, 0.17, 0.03, shade(mixCol(WOOD.grey, WOOD.tan, hash1(seed + i) * 0.5), 0.78 + 0.25 * hash1(seed * 3 + i)), 'xXyYZ');
    m.grainPop();
    for (const sx of [-1, 1]) for (const sy of [-0.04, 0.04]) pane(m, sx * (w / 2 + 0.17) - 0.012, sx * (w / 2 + 0.17) + 0.012, sy - 0.012, sy + 0.012, 0.0165, IRON_DARK);
    m.pop();
  }
}

/** A house. Adds its collision and returns the ground height it stands at. */
export function house(d: Dresser, x: number, z: number, yaw: number, s: HouseSpec): number {
  const gy = s.y ?? d.ground.heightAt(x, z);
  const { w, dep, h } = s;
  const fl = s.fl ?? 0.36;
  const pitch = s.pitch ?? 0.5;
  const sideGable = s.gable !== 'front';
  const rise = ((sideGable ? dep : w) / 2) * pitch;
  const pd = s.porch ?? 0;
  const dir = s.side ?? 0;
  const sd = dir ? (s.sideD ?? 2) : 0;
  const ph = s.porchH ?? 2.3;
  const xl = -w / 2 - (dir === -1 ? sd : 0);
  const xr = w / 2 + (dir === 1 ? sd : 0);
  const steps = s.steps ?? (pd && !s.onDeck ? [0] : []);
  const sideSteps = s.sideSteps ?? [];
  const seed = s.seed ?? Math.round(Math.abs(x * 3 + z * 7)) % 97;
  const doorCol = s.door ?? shade(WOOD.dark, 1.1);
  const roofCol: Col = s.tin ? (s.paint ?? TIN_ROOF) : SHINGLE;
  const fin: Finish = s.finish ?? 'sawn';
  // posts along the porch fronts (shared by the model and the rail colliders)
  const np = s.bays ?? Math.max(2, Math.round((xr - xl) / 2.7));
  const postX = (i: number): number => xl + 0.14 + ((xr - xl - 0.28) * i) / np;
  const ns = Math.max(1, Math.round(dep / 2.7));
  const postZ = (j: number): number => -dep + 0.14 + ((dep - 0.14) * j) / ns;
  /** The ground at a spot in the house's frame, over the house's own level. */
  const lie = (lx: number, lz: number): number => d.ground.heightAt(x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)) - gy;

  d.place(
    x,
    z,
    yaw,
    (m) => {
      const near: Near = (dist, fn) => d.far(dist, fn);
      // ---- the stones it stands on, back under the walls
      if (!s.onDeck) mbox(m, 0, fl / 2 - 0.4, -dep / 2, w - 0.1, fl + 0.76, dep - 0.1, shade(STONE, 0.5));

      // ---- four walls, each in its own outward-facing frame
      const walls = [
        { f: s.front, len: w, tx: 0, tz: 0, ry: 0, gable: !sideGable, deck: pd > 0 },
        { f: s.back, len: w, tx: 0, tz: -dep, ry: Math.PI, gable: !sideGable, deck: false },
        { f: s.left, len: dep, tx: -w / 2, tz: -dep / 2, ry: -Math.PI / 2, gable: sideGable, deck: dir === -1 },
        { f: s.right, len: dep, tx: w / 2, tz: -dep / 2, ry: Math.PI / 2, gable: sideGable, deck: dir === 1 },
      ];
      walls.forEach((wd, wi) => {
        const L = wd.len;
        m.push().translate(wd.tx, 0, wd.tz).rotate(0, wd.ry, 0);
        const wins: (WindowSpec & { boarded?: boolean })[] = [];
        const holes: Hole[] = [];
        const doors: Feat[] = [];
        (wd.f ?? []).forEach((f, i) => {
          if (f.k === 'win') {
            const wh = f.h ?? 1.25;
            const o = { x: f.u, y: fl + (f.y ?? 0.95) + wh / 2, w: f.w ?? 1.0, h: wh, trim: s.trim, glow: f.lit === 2 ? GLASS_LIT : f.lit === 1 ? GLASS_DIM : null, finish: fin, shutter: f.shut, seed: seed * 13 + wi * 5 + i, boarded: f.boarded };
            wins.push(o);
            holes.push(holeOf(o));
          } else {
            doors.push(f);
            holes.push(doorHole('single', f.u, fl, !!f.over));
          }
        });
        const log = s.style === 'log';
        const sv = seed * 5 + wi;
        const tone = wi === 1 ? 0.88 : wi ? 0.95 : 1;
        if (log) {
          logUp(m, L, fl, h, shade(s.wall, tone), wi >= 2, holes, sv);
          if (wd.gable) boardUp(m, { w: L, y0: h - 0.02, y1: h + 0.02, crown: 'peak', rise: rise - 0.02, col: WOOD.grey, style: 'batten', holes: [], seed: sv });
        } else boardUp(m, { w: L, y0: fl, y1: h, crown: wd.gable ? 'peak' : undefined, rise, col: shade(s.wall, tone), style: s.style === 'clap' ? 'clap' : 'batten', holes, rough: wi === 1, seed: sv, age: s.age ?? 0.45, flakes: s.flakes });
        // (framed into logs, the boards round a window stand out on the round of them)
        m.push().translate(0, 0, log ? 0.1 : 0);
        for (const o of wins) {
          windowIn(m, o, near);
          if (o.boarded) nailedUp(m, o.x, o.y, o.w, o.h, o.seed);
        }
        for (const f of doors) doorIn(m, { kind: 'single', x: f.u, y: fl, trim: s.trim, col: doorCol, glow: f.lit === 0 ? null : GLASS_DIM, finish: fin, over: !!f.over }, near);
        m.pop();
        if (!log) {
          m.grainPush(1, 0, 1, 0);
          for (const sx of [-1, 1]) slab(m, sx * (L / 2 - 0.06), (fl + h) / 2, 0.028, 0.2, h - fl, 0.056, s.trim, 'xXZ');
          m.grainPop();
          // a skirting board where the deck meets the wall
          if (wd.deck) for (const [a, b] of spans(-L / 2, L / 2, doors.map(({ u }): [number, number] => [u - 0.64, u + 0.64]))) slab(m, (a + b) / 2, fl + 0.09, 0.035, b - a, 0.18, 0.07, shade(s.trim, 0.86), 'xXYZ');
        }
        // the foot of a wall that stands on the ground, and the dust banked on it
        if (!wd.deck && !s.onDeck) {
          const at = (lx: number): number => lie(wd.tx + lx * Math.cos(wd.ry), wd.tz - lx * Math.sin(wd.ry));
          plinth(m, -L / 2 - 0.03, L / 2 + 0.03, fl, at, sv);
          drift(m, L / 2 + 0.1, 0.04, -L / 2 - 0.1, 0.04, (lx, lz) => lie(wd.tx + lx * Math.cos(wd.ry) + lz * Math.sin(wd.ry), wd.tz - lx * Math.sin(wd.ry) + lz * Math.cos(wd.ry)), sv);
        }
        // the eave over a wall that carries one
        const porched = wi === 0 && pd > 0;
        if (!wd.gable && !porched) eave(m, -L / 2 - 0.4, L / 2 + 0.4, 0.5, h, h - 0.5 * pitch, s.trim, sv, near);
        else if (!wd.gable) slab(m, 0, h - 0.07, 0.07, L + 0.7, 0.16, 0.05, shade(s.trim, 0.92), 'yYZ');
        m.pop();
      });

      // ---- the roof
      const over: [number, number] = [pd > 0 && !sideGable ? 0.2 : 0.42, 0.42];
      m.push().translate(0, 0, -dep / 2);
      if (sideGable) gableRoof(m, { len: w, across: dep, h, pitch, eaves: [pd ? 0.12 : 0.5, 0.5], gables: [0.42, 0.42], col: roofCol, tin: !!s.tin, trim: s.trim, seed });
      else {
        // (turned a quarter: its +x is the back)
        m.rotate(0, Math.PI / 2, 0);
        gableRoof(m, { len: dep, across: w, h, pitch, eaves: [0.5, 0.5], gables: over, col: roofCol, tin: !!s.tin, trim: s.trim, seed });
      }
      m.pop();

      // ---- the porch, along the front and round the side
      const ey = fl + ph + 0.2;
      const g: Gallery = { bare: s.onDeck, fl, ph, ey, hy: Math.min(h - 0.04, ey + 0.75), col: s.trim, finish: fin, roof: roofCol, tin: !!s.tin, seed };
      if (pd) {
        const bays = Array.from({ length: np }, (_, i): [number, number] => [postX(i), postX(i + 1)]);
        porchRun(
          m,
          g,
          {
            xa: xl,
            xb: xr,
            D: pd,
            posts: Array.from({ length: np + 1 }, (_, i) => postX(i)),
            beam: [xl + 0.02, xr - 0.02],
            rails: s.rail === false || s.onDeck ? [] : bays.filter(([a, b]) => !steps.some((u) => u > a && u < b)),
            steps,
            hip: dir ? { s: dir, c: (dir * w) / 2, reach: sd + OVER } : undefined,
          },
          near,
          (wall, edge, out) => d.awning(x, z, yaw, gy, wall, edge, out),
        );
      }
      if (dir) {
        // the side's frame: x along the wall, to the front on the left side and to the back on the right
        const e = dir === -1 ? 1 : -1;
        const X = (zz: number): number => e * (zz + dep / 2);
        const bays = Array.from({ length: ns }, (_, j): [number, number] => [postZ(j), postZ(j + 1)]);
        // (side steps are given as u along the side wall, 0 its middle)
        const rails = s.rail === false ? [] : bays.filter(([a, b]) => !sideSteps.some((u) => -dep / 2 - dir * u > a && -dep / 2 - dir * u < b));
        // the last bay, from the corner of the house out to the front porch's end post
        if (pd && s.rail !== false) rails.push([0, pd - 0.14]);
        const ends = [X(-dep + 0.02), X(pd ? pd - 0.14 : 0)].sort((a, b) => a - b) as [number, number];
        m.push().translate((dir * w) / 2, 0, -dep / 2).rotate(0, (dir * Math.PI) / 2, 0);
        porchRun(
          m,
          { ...g, seed: seed + 31 },
          {
            xa: -dep / 2,
            xb: dep / 2,
            D: sd,
            posts: Array.from({ length: ns + 1 }, (_, j) => X(postZ(j))),
            beam: ends,
            rails: rails.map(([a, b]) => [Math.min(X(a), X(b)), Math.max(X(a), X(b))]),
            steps: sideSteps.map((u) => X(-dep / 2 - dir * u)),
            hip: pd ? { s: e, c: (e * dep) / 2, reach: pd + OVER } : undefined,
          },
          near,
          (wall, edge, out) => {
            const [lx, lz] = [(dir * w) / 2, -dep / 2];
            d.awning(x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw), yaw + (dir * Math.PI) / 2, gy, wall, edge, out);
          },
        );
        m.pop();
      }
    },
    gy,
  );

  // ---- collision: the body, the decks (walkable), the steps, the rails
  d.solid(x, z, yaw, gy, 0, (h - 0.5) / 2, -dep / 2, w / 2, (h + 0.5) / 2, dep / 2);
  // (its roof as `gableRoof` lays it: a box to the ridge was half a metre of air for whoever got up there)
  const over = (mid: number, half: number): [number, number][] => [[mid - half, h - 0.3], [mid + half, h - 0.3], [mid + half, h + 0.09], [mid, h + rise + 0.09], [mid - half, h + 0.09]];
  if (sideGable) d.prism(x, z, yaw, gy, over(-dep / 2, dep / 2), -w / 2, w / 2, true);
  else d.prism(x, z, yaw, gy, over(0, w / 2), -dep, 0);
  if (pd && !s.onDeck) {
    d.solid(x, z, yaw, gy, (xl + xr) / 2, fl / 2 - 0.3, pd / 2, (xr - xl) / 2, fl / 2 + 0.3, pd / 2);
    for (const u of steps) d.solid(x, z, yaw, gy, u, fl / 4 - 0.3, pd + 0.24, 0.85, fl / 4 + 0.3, 0.23);
    if (s.rail !== false) {
      for (let i = 0; i < np; i++) {
        const a = postX(i);
        const b = postX(i + 1);
        if (steps.some((u) => u > a && u < b)) continue;
        d.rails(x, z, yaw, gy, (a + b) / 2, fl + 0.5, pd - 0.14, (b - a) / 2, 0.5, 0.06, [0.14, 0.94], 0.04);
      }
    }
  }
  if (dir) {
    const x1 = dir * (w / 2 + sd);
    d.solid(x, z, yaw, gy, (dir * (w + sd)) / 2, fl / 2 - 0.3, -dep / 2, sd / 2, fl / 2 + 0.3, dep / 2);
    for (const u of sideSteps) d.solid(x, z, yaw, gy, x1 + dir * 0.24, fl / 4 - 0.3, -dep / 2 - dir * u, 0.23, fl / 4 + 0.3, 0.85);
    if (s.rail !== false) {
      const px = x1 - dir * 0.14;
      for (let j = 0; j < ns; j++) {
        const a = postZ(j);
        const b = postZ(j + 1);
        if (sideSteps.some((u) => -dep / 2 - dir * u > a && -dep / 2 - dir * u < b)) continue;
        d.rails(x, z, yaw, gy, px, fl + 0.5, (a + b) / 2, 0.06, 0.5, (b - a) / 2, [0.14, 0.94], 0.04);
      }
      if (pd) d.rails(x, z, yaw, gy, px, fl + 0.5, (pd - 0.14) / 2, 0.06, 0.5, (pd - 0.14) / 2, [0.14, 0.94], 0.04);
    }
  }
  return gy;
}

// ------------------------------------------------------------------ chimneys

/**
 * A chimney built against a wall: fieldstone to its shoulder, then narrower, in
 * stone or in brick. Local frame: origin at the foot of the wall, the stack
 * standing out along +z. Smoke rises from it when `smoke`.
 */
export function stoneChimney(d: Dresser, x: number, z: number, yaw: number, o: { w?: number; shoulder: number; top: number; smoke?: boolean; col?: Col; brick?: boolean }): void {
  const gy = d.ground.heightAt(x, z);
  const bw = o.w ?? 1.6;
  const col = o.col ?? STONE;
  const rng = new Rng(Math.round(Math.abs(x * 17 + z * 5)) + 3);
  d.place(
    x,
    z,
    yaw,
    (m) => {
      // ---- stones in rough courses, each standing out its own finger's breadth from the clay
      const size = (y: number): [number, number] => {
        const t = y < o.shoulder ? 0 : Math.min(1, (y - o.shoulder) / 0.8);
        return [bw + (0.86 - bw) * t, 0.8 + (0.64 - 0.8) * t];
      };
      const stoneTop = o.brick ? o.shoulder + 0.8 : o.top;
      m.grainPush(2);
      slab(m, 0, stoneTop / 2 - 0.2, 0.33, 0.78, stoneTop + 0.3, 0.56, shade(0x6d5c4c, 0.8), 'xXZY');
      m.grainPop();
      let y = -0.4;
      let row = 0;
      while (y < stoneTop - 0.02) {
        const ch = Math.min(stoneTop - y, 0.24 + rng.next() * 0.12);
        const [wv, dv] = size(y + ch / 2);
        // the clay they are bedded in, a finger back from their faces
        slab(m, 0, y + ch / 2, dv / 2 - 0.075, wv - 0.05, ch, dv - 0.03, shade(0x8a7460, 0.66), 'xXZ');
        let a = -wv / 2;
        let first = true;
        while (a < wv / 2 - 0.02) {
          let b = a + (first && row % 2 ? 0.2 : 0.34) + rng.next() * 0.3;
          if (b > wv / 2 - 0.2) b = wv / 2;
          const c = shade(rng.chance(0.28) ? 0xa08868 : rng.chance(0.2) ? 0x8a6250 : col, 0.76 + rng.next() * 0.36);
          ashlar(m, (a + b) / 2, y + ch / 2, dv / 2 - 0.06 + rng.next() * 0.05, b - a - 0.022, ch - 0.022, dv, c, y * 7.7 + a * 3.1 + x, first ? (b >= wv / 2 - 0.02 ? 'ZXx' : 'Zx') : b >= wv / 2 - 0.02 ? 'ZX' : 'Z');
          a = b;
          first = false;
        }
        y += ch;
        row++;
      }
      if (o.brick) {
        // ---- brick above the shoulder: every course breaks joint with the one under it, and the last three step out
        const H = 0.115;
        const W = 0.78;
        const D = 0.56;
        const n = Math.round((o.top - stoneTop) / H);
        m.grainPush(2);
        for (let i = 0; i < n; i++) {
          const y0 = stoneTop + i * H;
          const step = i >= n - 3 ? 0.045 * (i - (n - 4)) : 0;
          for (const [L, out, ry] of [
            [W, D / 2, 0],
            [D, W / 2, 1],
            [W, D / 2, 2],
            [D, W / 2, 3],
          ] as const) {
            m.push().translate(0, 0, 0.3).rotate(0, (ry * Math.PI) / 2, 0);
            const half = L / 2 + step;
            // (the clay behind, one strip, and three bricks on it)
            pane(m, -half, half, y0, y0 + H, out + step - 0.008, shade(0x9a8672, 0.8));
            const cut = i % 2 ? [-half, -half + half * 0.5, half * 0.52, half] : [-half, -half * 0.02, half];
            for (let k = 0; k < cut.length - 1; k++) {
              const c = shade(mixCol(BRICK, 0x5c3a34, rng.next() * 0.5), 0.8 + rng.next() * 0.34);
              pane(m, cut[k]! + 0.006, cut[k + 1]! - 0.006, y0 + 0.008, y0 + H - 0.006, out + step, shade(c, 0.94), c);
            }
            m.pop();
          }
        }
        for (const i of [n - 3, n - 2, n - 1]) {
          const step = 0.045 * (i - (n - 4));
          slab(m, 0, stoneTop + i * H + 0.002, 0.3, W + step * 2, 0.004, D + step * 2, shade(BRICK, 0.5), 'y');
        }
        const t = 0.135;
        slab(m, 0, o.top + 0.03, 0.3, W + t * 2 + 0.04, 0.06, D + t * 2 + 0.04, shade(0x9a8672, 0.9), 'xXyYzZ');
        m.grainPop();
      } else mbox(m, 0, o.top + 0.05, 0.27, 1.04, 0.12, 0.84, shade(col, 0.78));
      // the pot, black inside, soot down its lip
      m.cyl(0, o.top + 0.06, o.top + 0.34, 0.29, 0.17, 0.15, 8, 0x7c4432, 0);
      m.cyl(0, o.top + 0.3, o.top + 0.345, 0.29, 0.125, 0.12, 8, 0x15110f, 0);
      if (o.smoke) d.fires.push(m.xf(0, o.top - 0.75, 0.27));
    },
    gy,
  );
  // wide to its shoulder, drawn in over 0.8 m, and the stack
  d.solid(x, z, yaw, gy, 0, (o.shoulder - 0.3) / 2, 0.36, bw / 2, (o.shoulder + 0.3) / 2, 0.4);
  d.prism(x, z, yaw, gy, [[-bw / 2, o.shoulder - 0.1], [bw / 2, o.shoulder - 0.1], [bw / 2, o.shoulder], [0.43, o.shoulder + 0.8], [-0.43, o.shoulder + 0.8], [-bw / 2, o.shoulder]], -0.04, 0.7);
  d.solid(x, z, yaw, gy, 0, (o.shoulder + o.top) / 2 + 0.03, 0.3, 0.43, (o.top - o.shoulder) / 2 + 0.03, 0.34);
}

// ------------------------------------------------------------------ the barn

export interface BarnParts {
  /** Hay, sacks and tack to dress it with, in the barn's frame. */
  dress: (m: MeshBuilder) => void;
  /** Bales in the great doorway and in the loft's. */
  bale: (m: MeshBuilder, x: number, y: number, z: number, yaw: number) => void;
  lantern: (m: MeshBuilder, x: number, y: number, z: number) => void;
}

/**
 * The big red barn: a gambrel roof with a hay hood, one great door slid back,
 * the loft's thrown open with the hoist over it, a lean-to down one side.
 * Local frame: origin at the middle of the front wall, front facing +z; the
 * lean-to is on local -x.
 */
export function barn(d: Dresser, x: number, z: number, yaw: number, parts: BarnParts): void {
  const gy = d.ground.heightAt(x, z);
  const w = 10;
  const dep = 14;
  const h = 4.4;
  const KX = 3.0;
  const KY = 7.0;
  const RY = 8.5;
  const F = 0.3;
  const RED: Col = 0x8a3526;
  const TRIM: Col = 0xd2c4a4;
  const seed = 41;
  const lie = (lx: number, lz: number): number => d.ground.heightAt(x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)) - gy;
  d.place(
    x,
    z,
    yaw,
    (m) => {
      const near: Near = (dist, fn) => d.far(dist, fn);
      mbox(m, 0, -0.2, -dep / 2, w - 0.1, 0.98, dep - 0.1, shade(STONE, 0.55));
      const size = { w: 3.6, h: 3.5 };
      const great = doorHole('barn', 0, F, false, size);
      const loft: Hole = { x0: -0.75, x1: 0.75, y0: 4.95, y1: 6.6 };
      const wallOf = (col: Col, holes: readonly Hole[], sv: number, rough = false): void => boardUp(m, { w, y0: F, y1: h, crown: 'gambrel', rise: RY - h, knee: [KX, KY - h], col, style: 'batten', holes, rough, seed: sv, age: 0.55 });
      const corners = (L: number): void => {
        m.grainPush(1, 0, 1, 0);
        for (const sx of [-1, 1]) slab(m, sx * (L / 2 - 0.07), (F + h) / 2, 0.028, 0.24, h - F, 0.06, TRIM, 'xXZ');
        m.grainPop();
      };

      // ---- the front: the great door, the loft over it, and the board across at the eave
      wallOf(RED, [great, loft], seed);
      doorIn(m, { kind: 'barn', x: 0, y: F, trim: TRIM, col: shade(RED, 0.92), glow: null, finish: 'sawn', over: false, size }, near);
      corners(w);
      m.grainPush(1, 1, 0, 0);
      for (const [a, b] of spans(-w / 2, w / 2, [])) slab(m, (a + b) / 2, h + 0.06, 0.035, b - a, 0.19, 0.07, TRIM, 'xXyYZ');
      m.grainPop();
      plinth(m, -w / 2 - 0.03, -size.w / 2, F, (lx) => lie(lx, 0), seed);
      plinth(m, size.w / 2, w / 2 + 0.03, F, (lx) => lie(lx, 0), seed + 1);
      // the ramp of beaten earth and boards up to its sill
      planks(m, [size.w / 2, F - 0.02, 0.02], [-size.w, 0, 0], [0, -F - 0.03, 1.15], shade(mixCol(WOOD.grey, DUST, 0.35), 0.95), 9, { bw: 0.3, gap: 0.016, th: 0.05, uneven: 0.05, ends: 2, edges: true, k0: 0.8, k1: 1.05 });
      // (what shows in the gap: bales stacked to the lintel, a lantern burning low)
      parts.bale(m, 0.75, F, -0.42, 0.06);
      parts.bale(m, 1.35, F + 0.46, -0.46, -0.08);
      parts.bale(m, 0.7, F + 0.46, -0.5, 0.02);
      parts.bale(m, 0.95, F + 0.92, -0.46, 0.05);

      // ---- the loft's door, thrown open, its hay, and the hoist under the hood
      const dark = 0x100916;
      pane(m, loft.x0, loft.x1, loft.y0, loft.y1, -0.75, shade(dark, 0.8), dark);
      for (const sx of [-1, 1]) {
        const xx = sx * 0.75;
        const a: V3 = [xx, loft.y0, -0.1];
        const b: V3 = [xx, loft.y0, -0.75];
        if (sx < 0) quad(m, a, b, [xx, loft.y1, -0.75], [xx, loft.y1, -0.1], dark);
        else quad(m, b, a, [xx, loft.y1, -0.1], [xx, loft.y1, -0.75], dark);
      }
      quad(m, [loft.x0, loft.y0, -0.1], [loft.x1, loft.y0, -0.1], [loft.x1, loft.y0, -0.75], [loft.x0, loft.y0, -0.75], shade(WOOD.grey, 0.5));
      quad(m, [loft.x0, loft.y1, -0.75], [loft.x1, loft.y1, -0.75], [loft.x1, loft.y1, -0.1], [loft.x0, loft.y1, -0.1], shade(dark, 0.7));
      casing(m, loft, TRIM, -0.1, shade(TRIM, 0.45), 'sawn', true);
      for (const sx of [-1, 1]) {
        m.push().translate(sx * 0.87, loft.y0, 0.07).rotate(0, sx * -0.42, 0);
        const x0 = sx > 0 ? 0 : -0.74;
        planks(m, [x0, 0, 0.03], [0.74, 0, 0], [0, 1.63, 0], shade(RED, 0.96), 5 + sx, { bw: 0.24, gap: 0.012, th: 0.05, k0: 0.8 });
        slab(m, x0 + 0.37, 0.815, 0, 0.74, 1.63, 0.05, shade(RED, 0.6), 'xXyYz');
        for (const yy of [0.2, 1.43]) slab(m, x0 + 0.37, yy, 0.045, 0.72, 0.13, 0.03, TRIM, 'xXyYZ');
        m.pop();
      }
      parts.bale(m, 0.24, loft.y0, -0.36, 0.1);
      baulk(m, [0, RY - 0.62, -0.4], [0, RY - 0.62, 2.2], 0.18, 0.24, shade(WOOD.dark, 1.15), { caps: 2, arris: true, seed: 3 });
      baulk(m, [0, RY - 1.75, 0.05], [0, RY - 0.72, 1.35], 0.12, 0.12, shade(WOOD.dark, 1.1), { caps: 0, seed: 5 });
      m.push().translate(0, RY - 0.94, 1.95).rotate(0, 0, Math.PI / 2);
      m.cyl(0, -0.05, 0.05, 0, 0.16, 0.16, 10, IRON_DARK, 0.5);
      m.pop();
      m.rod([0.15, RY - 0.98, 1.95], [0.02, 4.86, 1.95], 0.018, 0.018, 4, 0xb89b68, 0);
      parts.bale(m, 0, 4.1, 1.95, 0.35);
      for (const sx of [-0.28, 0.28]) m.rod([sx, 4.58, 1.95], [0, 4.88, 1.95], 0.014, 0.014, 3, 0xb89b68, 0);

      // ---- the back and the sides
      m.push().translate(0, 0, -dep).rotate(0, Math.PI, 0);
      wallOf(shade(RED, 0.88), [], seed + 7, true);
      corners(w);
      plinth(m, -w / 2 - 0.03, w / 2 + 0.03, F, (lx) => lie(-lx, -dep), seed + 2);
      m.pop();
      const EX = w / 2 + 0.4;
      const EY = h - 0.52 + 0.06;
      const ZB = -dep - 0.5;
      const ZF = 0.5;
      const ZH = 1.7;
      for (const sx of [-1, 1] as const) {
        m.push().translate((sx * w) / 2, 0, -dep / 2).rotate(0, (sx * Math.PI) / 2, 0);
        // (the lean-to covers the left side but its first bay; along that wall x runs to the front)
        const wins = (sx > 0 ? [-4.4, 0, 4.4] : [4.9]).map((u, i): WindowSpec => ({ x: u, y: 2.75, w: 0.85, h: 0.85, trim: TRIM, glow: null, finish: 'sawn', seed: seed + 20 + i }));
        boardUp(m, { w: dep, y0: F, y1: h, col: shade(RED, 0.93), style: 'batten', holes: wins.map(holeOf), seed: seed + 11 + sx, age: 0.55 });
        for (const o of wins) windowIn(m, o, near);
        corners(dep);
        plinth(m, -dep / 2 - 0.03, dep / 2 + 0.03, F, (lx) => lie((sx * w) / 2, -dep / 2 - sx * lx), seed + 3 + sx);
        const k = (KY - h) / (w / 2 - KX);
        eave(m, -dep / 2 - 0.45, dep / 2 + 0.45, 0.4, h, h - 0.4 * k, TRIM, seed + sx, near);
        m.pop();
      }

      // ---- the roof: four slopes, the upper two run forward into the hood
      const r = new MeshBuilder();
      const rng = new Rng(977);
      const ROOF = 0x494260;
      const kl = KY + 0.06;
      const top = RY + 0.06;
      for (const sx of [-1, 1] as const) {
        const za = sx > 0 ? ZF : ZB;
        const len = (sx > 0 ? -1 : 1) * (ZF - ZB);
        roofPlane(r, [sx * EX, EY, za], [0, 0, len], [sx * (KX - EX), kl - EY, 0], ROOF, rng);
        const u = new MeshBuilder();
        const zu = sx > 0 ? ZH : ZB;
        roofPlane(u, [sx * (KX + 0.06), kl - 0.03, zu], [0, 0, (sx > 0 ? -1 : 1) * (ZH - ZB)], [-sx * (KX + 0.06), top - kl + 0.03, 0], ROOF, rng);
        // the hood's edge runs from the knee out to the end of the ridge: keep what is behind it
        r.merge(cutBy(u, (-sx * (ZH - ZF)) / KX, -1, -ZH));
        // its underside, and the gable's overhang, back in shade
        const un = shade(WOOD.raw, 0.46);
        const face = (pts: V3[]): void => void r.poly(sx > 0 ? pts : [...pts].reverse(), un, 0);
        face([[0, RY, -0.1], [KX, KY, -0.1], [KX, KY, ZF], [0, RY, ZH]].map(([px, py, pz]) => [sx * px!, py! - 0.02, pz!]));
        for (const [zi, zo] of [
          [-0.1, ZF],
          [ZB, -dep + 0.1],
        ] as const)
          face([[KX, KY, zi], [EX, EY, zi], [EX, EY, zo], [KX, KY, zo]].map(([px, py, pz]) => [sx * px!, py! - 0.03, pz!]));
        face([[0, RY, ZB], [KX, KY, ZB], [KX, KY, -dep + 0.1], [0, RY, -dep + 0.1]].map(([px, py, pz]) => [sx * px!, py! - 0.02, pz!]));
        // white boards up the gables
        for (const [a, b] of [
          [[EX, EY - 0.07, ZF], [KX, KY - 0.05, ZF]],
          [[KX, KY - 0.05, ZF], [0, RY - 0.05, ZH]],
          [[EX, EY - 0.07, ZB], [KX, KY - 0.05, ZB]],
          [[KX, KY - 0.05, ZB], [0, RY - 0.05, ZB]],
        ] as [V3, V3][])
          baulk(r, [sx * a[0], a[1], a[2]], [sx * b[0], b[1], b[2]], 0.06, 0.24, TRIM, { caps: 1, seed: 3 });
      }
      const nr = 8;
      for (let i = 0; i < nr; i++) {
        const a = lerp(ZB, ZH, i / nr) - 0.02;
        const b = lerp(ZB, ZH, (i + 1) / nr) + 0.02;
        const c = shade(ROOF, 0.55 * (0.86 + 0.3 * rng.next()));
        quad(r, [0.24, top - 0.05, b], [0.24, top - 0.05, a], [0, top + 0.12, a], [0, top + 0.12, b], c);
        quad(r, [-0.24, top - 0.05, a], [-0.24, top - 0.05, b], [0, top + 0.12, b], [0, top + 0.12, a], shade(c, 0.94));
      }
      for (let i = 0; i < r.pos.length; i += 3) {
        const up = Math.min(1, Math.max(0, (r.pos[i + 1]! - EY) / (RY - EY)));
        const t = Math.min(1, Math.max(0, (r.pos[i + 2]! - ZB) / (ZF - ZB)));
        r.pos[i + 1] = r.pos[i + 1]! - 0.13 * up * Math.sin(t * Math.PI);
      }
      m.merge(r);
      cupola(m, RY - 0.1, -dep / 2, RED, TRIM, ROOF);

      // ---- the lean-to: a tin roof on posts down the left side, stalls under it
      const LZ0 = -3;
      const LW = 3.3;
      const lx = -w / 2 - LW;
      const za = ZB + 0.2;
      const zb = LZ0 + 0.35;
      const slope = (3.75 - 2.4) / (LW + 0.35);
      roofPlane(m, [lx - 0.35, 2.4, za], [0, 0, zb - za], [LW + 0.35, 1.35, 0], ROOF, rng, true, true);
      for (let i = 0; i < 8; i++) {
        const pz = lerp(za + 0.15, zb - 0.15, i / 7);
        baulk(m, [lx - 0.25, 2.33, pz], [-w / 2, 2.33 + slope * (LW + 0.25), pz], 0.07, 0.12, shade(WOOD.dark, 1.05), { caps: 1, seed: i });
      }
      for (let i = 0; i < 4; i++) {
        const pz = LZ0 - 0.1 + (i * (-dep - LZ0 + 0.2)) / 3;
        baulk(m, [lx + 0.1, -0.5, pz], [lx + 0.1, 2.3, pz], 0.18, 0.18, shade(WOOD.dark, 1.15), { caps: 0, arris: true, k0: 0.75, seed: i });
        for (const s of [-1, 1]) if ((s < 0 && i < 3) || (s > 0 && i > 0)) baulk(m, [lx + 0.1, 1.72, pz + s * 0.06], [lx + 0.1, 2.24, pz + s * 0.6], 0.07, 0.08, WOOD.dark, { caps: 0, seed: 2 });
      }
      baulk(m, [lx + 0.1, 2.27, -dep - 0.1], [lx + 0.1, 2.27, LZ0 + 0.1], 0.14, 0.16, shade(WOOD.dark, 1.05), { caps: 3, arris: true, seed: 6 });
      m.push().translate(-w / 2 - LW / 2, 0, -dep + 0.08);
      for (const back of [true, false]) {
        m.push().rotate(0, back ? Math.PI : 0, 0);
        const n = 9;
        for (let i = 0; i < n; i++) {
          const a = -LW / 2 + (LW * i) / n;
          const b = a + LW / n;
          const yy = (q: number): number => 2.4 + ((back ? LW / 2 - q : q + LW / 2) / LW) * 1.18;
          const c = shade(RED, (back ? 0.86 : 0.46) * (0.88 + 0.24 * hash1(i * 3 + (back ? 1 : 0))));
          m.grainPush(1, 0, 1, 0);
          quad(m, [a + 0.006, -0.2, 0.01], [b - 0.006, -0.2, 0.01], [b - 0.006, yy(b), 0.01], [a + 0.006, yy(a), 0.01], shade(mixCol(c, DUST, 0.3), 0.8), shade(mixCol(c, DUST, 0.3), 0.8), c, c);
          m.grainPop();
        }
        m.pop();
      }
      m.pop();
      for (const y of [0.6, 1.1]) trod(m, [lx + 0.1, y, -dep + 0.1], [lx + 0.1, y, -dep + 4.6], 0.055, 0.05, WOOD.grey);
      for (const y of [0.6, 1.1]) trod(m, [lx + 0.1, y, -dep + 4.6], [-w / 2, y, -dep + 4.6], 0.055, 0.05, WOOD.grey);
      drift(m, w / 2 + 0.04, 0.1, w / 2 + 0.04, -dep - 0.3, lie, seed + 4);
      drift(m, w / 2 + 0.2, -dep - 0.04, -w / 2 - 0.2, -dep - 0.04, lie, seed + 5);
      // a lantern by the door
      m.box(-2.5, 3.1, 0.24, 0.05, 0.05, 0.42, IRON_DARK, 0.3);
      parts.lantern(m, -2.5, 2.82, 0.42);
      parts.dress(m);
    },
    gy,
  );
  d.solid(x, z, yaw, gy, 0, (h - 0.5) / 2, -dep / 2, w / 2, (h + 0.5) / 2, dep / 2);
  // the gambrel over it: at the wall, at the knee, at the ridge
  const wy = h - 0.43 + (0.4 / (w / 2 + 0.4 - KX)) * (KY - h + 0.52);
  d.prism(x, z, yaw, gy, [[-w / 2, h - 0.5], [w / 2, h - 0.5], [w / 2, wy], [KX, KY + 0.09], [0, RY + 0.09], [-KX, KY + 0.09], [-w / 2, wy]], -dep, 0);
  for (let i = 0; i < 4; i++) {
    const pz = -3.1 + (i * (-dep + 3 + 0.2)) / 3;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const lx = -w / 2 - 3.2;
    d.post(x + lx * c + pz * s, gy, z - lx * s + pz * c, 0.14, 2.6);
  }
  d.solid(x, z, yaw, gy, -w / 2 - 1.65, 1.2, -dep + 0.08, 1.65, 1.4, 0.1);
  d.solid(x, z, yaw, gy, -w / 2 - 0.9, 0.5, -6.5, 0.8, 0.5, 1.0);
  d.solid(x, z, yaw, gy, -3.7, 0.45, 1.2, 1.0, 0.45, 0.6);
}

/** A louvred box on the ridge with a hipped cap, and the vane over it. */
function cupola(m: MeshBuilder, y: number, z: number, wall: Col, trim: Col, roof: Col): void {
  m.push().translate(0, y, z);
  slab(m, 0, 0.45, 0, 1.0, 0.95, 1.0, shade(wall, 0.16), 'xXzZ');
  for (let k = 0; k < 4; k++) {
    m.push().rotate(0, (k * Math.PI) / 2, 0);
    m.grainPush(1, 1, 0, 0);
    for (let i = 0; i < 4; i++) quad(m, [-0.42, 0.24 + i * 0.16, 0.56], [0.42, 0.24 + i * 0.16, 0.56], [0.42, 0.35 + i * 0.16, 0.5], [-0.42, 0.35 + i * 0.16, 0.5], shade(trim, 0.8), shade(trim, 0.8), shade(trim, 0.55), shade(trim, 0.55));
    slab(m, 0, 0.93, 0.53, 1.12, 0.13, 0.08, trim, 'xXyYZ');
    slab(m, 0, 0.1, 0.53, 1.12, 0.2, 0.08, shade(wall, 0.95), 'xXyYZ');
    m.grainPop();
    slab(m, 0.5, 0.5, 0.5, 0.13, 0.9, 0.13, trim, 'xXzZ');
    const c = shade(roof, k % 2 ? 0.62 : 0.72);
    m.poly([[-0.8, 0.98, 0.8], [0.8, 0.98, 0.8], [0, 1.72, 0]], c, 0);
    m.poly([[0.8, 0.98, 0.8], [-0.8, 0.98, 0.8], [0, 1.04, 0]], shade(WOOD.raw, 0.45), 0);
    m.pop();
  }
  // north, south, and a cock that has seen both
  m.rod([0, 1.65, 0], [0, 2.95, 0], 0.022, 0.018, 5, IRON_DARK, 0.5);
  for (const q of [0, 1]) m.box(0, 2.25, 0, q ? 0.72 : 0.025, 0.025, q ? 0.025 : 0.72, IRON_DARK, 0.5);
  m.push().translate(0, 2.78, 0).rotate(0, 0.7, 0);
  m.box(0, 0, 0, 1.05, 0.03, 0.03, IRON_DARK, 0.5);
  m.poly([[0.5, 0.1, 0], [0.5, -0.1, 0], [0.74, 0, 0]], 0xb8893a, 0.6, 0, true);
  m.poly([[-0.6, 0.15, 0], [-0.6, -0.13, 0], [-0.3, -0.03, 0], [-0.3, 0.05, 0]], 0xb8893a, 0.6, 0, true);
  m.pop();
  m.pop();
}

// The porch bay: the piece Main Street is made of. A boardwalk on stone
// footings, bevelled posts on plinths, a deep beam on brackets, rafters whose
// ends run out past it, and a roof with an edge as thick as a roof's. The same
// bay carries a balcony, with joists for rafters and a rail on top.
//
// Local frame, as `building` (frontier.ts): the wall is the plane z = 0, the
// street is +z, y = 0 is the ground at the middle of the front. Everything is
// shape and corner colour in the caller's mesh: no draw, no material. What is
// small here (a rafter's end, a baluster) leaves by itself with distance
// (world/small.ts), so a street of porches is dear only to whoever stands in it.
import { mixCol, shade } from '../../chars/build.ts';
import type { MeshBuilder, Col } from '../../chars/build.ts';
import { Rng } from '../../core/noise.ts';
import { face, SHINGLE, TIN_ROOF, baulk, endGrain, mbox, pane, quad, roofPlane, slab } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import { WOOD } from '../props/town.ts';

/** The street's own dust, as a prop's colour: what blows against a wall's foot and lies on a step. */
export const DUST: Col = 0xb9764f;
const STONE: Col = 0x9c7258;
const VOID: Col = 0x2b1c15;

/** Height of the ground at a local spot over the building's own ground level. */
export type Lie = (x: number, z: number) => number;

export { face };

/** The middle of each post of a porch `w` wide: whole bays of about 2.6 m. */
export function postLines(w: number, n = Math.max(2, Math.round(w / 2.6))): number[] {
  return Array.from({ length: n + 1 }, (_, i) => -w / 2 + 0.14 + ((w - 0.28) * i) / n);
}

// ------------------------------------------------------------------ the walk

export interface WalkSpec {
  /** Width of the house front; the walk runs half a metre past it each way. */
  w: number;
  deck: number;
  fl: number;
  seed: number;
  lie: Lie;
  /** The way down to the street: its middle and width, and in how many treads (one, left out). */
  step?: [mid: number, w: number, n?: 1 | 2];
}

/** The treads from a walk `fl` high and `deck` deep down to the street, the top one first: how high each is, and from where to where it runs out from the wall. */
export function treads(fl: number, deck: number, n: 1 | 2): { y: number; from: number; to: number }[] {
  if (n === 1) return [{ y: fl * 0.52, from: deck, to: deck + 0.37 }];
  return [
    { y: fl * 0.67, from: deck, to: deck + 0.33 },
    { y: fl * 0.34, from: deck + 0.33, to: deck + 0.66 },
  ];
}

/**
 * The boardwalk: boards a hand wide laid from the wall to the street, trodden
 * pale down the middle, their sawn ends uneven over a rim joist; under that
 * the dark, broken by the footings and by what the wind has banked there.
 */
export function boardwalk(m: MeshBuilder, s: WalkSpec): void {
  const rng = new Rng(s.seed * 331 + 5);
  const { fl, deck: D } = s;
  const x0 = -s.w / 2 - 0.5;
  const x1 = s.w / 2 + 0.5;
  const n = Math.round((x1 - x0) / 0.27);
  const bw = (x1 - x0) / n;
  const th = 0.055;
  // the dark between the boards
  quad(m, [x0, fl - 0.03, 0], [x0, fl - 0.03, D - 0.05], [x1, fl - 0.03, D - 0.05], [x1, fl - 0.03, 0], VOID);
  m.grainPush(1, 0, 0, 1);
  const zm = D * 0.56;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * bw + 0.007;
    const b = x0 + (i + 1) * bw - 0.007;
    const r = rng.next();
    const c = r > 0.94 ? mixCol(WOOD.grey, 0xc2a47c, 0.55) : r < 0.09 ? shade(WOOD.grey, 0.66) : shade(WOOD.grey, 0.82 + rng.next() * 0.28);
    const y = fl + (rng.next() - 0.5) * 0.01;
    const z = D + (rng.next() - 0.45) * 0.07;
    const wall = shade(c, 0.7);
    const mid = shade(mixCol(c, DUST, 0.16), 1.1);
    const end = mixCol(c, 0xce9052, 0.32);
    quad(m, [a, y, 0], [a, y, zm], [b, y, zm], [b, y, 0], wall, mid, mid, wall);
    quad(m, [a, y, zm], [a, y, z], [b, y, z], [b, y, zm], mid, end, end, mid);
    const eg = endGrain(end);
    quad(m, [a, y - th, z], [b, y - th, z], [b, y, z], [a, y, z], shade(eg, 0.62), shade(eg, 0.62), eg, eg);
    if (i === 0) quad(m, [a, y - th, 0], [a, y - th, z], [a, y, z], [a, y, 0], shade(c, 0.6), shade(c, 0.6), shade(c, 0.9), shade(c, 0.9));
    if (i === n - 1) quad(m, [b, y - th, z], [b, y - th, 0], [b, y, 0], [b, y, z], shade(c, 0.6), shade(c, 0.6), shade(c, 0.9), shade(c, 0.9));
  }
  m.grainPop();
  // the rim joist, a length to each bay, set back under the boards' ends
  const rim = mixCol(WOOD.grey, WOOD.dark, 0.55);
  const yt = fl - th;
  const yb = fl - 0.21;
  const zr = D - 0.09;
  const at = postLines(s.w);
  const cuts = [x0 + 0.05, ...at.slice(1, -1), x1 - 0.05];
  m.grainPush(1, 1, 0, 0);
  for (let i = 0; i < cuts.length - 1; i++) {
    const c = shade(rim, 0.9 + rng.next() * 0.25);
    pane(m, cuts[i]! + 0.004, cuts[i + 1]! - 0.004, yb, yt, zr, shade(mixCol(c, DUST, 0.35), 0.82), mixCol(shade(c, 0.46), 0x311c2b, 0.42));
  }
  m.grainPop();
  // each end of the walk is boarded to the ground, dusty at the foot
  m.grainPush(1, 0, 0, 1);
  for (const [x, sx] of [
    [x0 + 0.05, -1],
    [x1 - 0.05, 1],
  ] as const) {
    const lo = Math.min(s.lie(x, 0), s.lie(x, D)) - 0.12;
    const cl = shade(mixCol(rim, DUST, 0.6), 0.8);
    const ch = shade(rim, 0.86);
    if (sx > 0) quad(m, [x, lo, zr], [x, lo, 0], [x, yt, 0], [x, yt, zr], cl, cl, ch, ch);
    else quad(m, [x, lo, 0], [x, lo, zr], [x, yt, zr], [x, yt, 0], cl, cl, ch, ch);
  }
  m.grainPop();
  // the shade under it, dirt at its foot and not a black slot, and under every post a short pier: a sawn
  // block standing out from the rim up to the boards, on a flat stone in the dirt (without them the walk floated)
  pane(m, x0 + 0.06, x1 - 0.06, -0.3, yb + 0.02, D - 0.42, shade(DUST, 0.34), VOID);
  for (const x of at) {
    const g = Math.min(0, s.lie(x, D)) - 0.15;
    const k = 0.24 + rng.next() * 0.05;
    const pad = Math.max(g + 0.1, s.lie(x, D) + 0.045);
    const c = shade(mixCol(rim, WOOD.grey, 0.5), 0.95 + rng.next() * 0.2);
    mbox(m, x + (rng.next() - 0.5) * 0.04, (g + pad) / 2, D - 0.17, k + 0.17, pad - g, 0.36, shade(STONE, 0.84 + rng.next() * 0.3));
    m.grainPush(1, 0, 1, 0);
    slab(m, x, (pad + yt) / 2, D - 0.13, k, yt - pad, 0.18, c, 'xXZ');
    m.grainPop();
  }
  if (s.step) {
    const [sx, sw, n = 1] = s.step;
    if (n === 2) return flight(m, sx, sw, fl, D, s.lie, rim, rng);
    // one step down: two boards on three blocks, the front one worn hollow and pale
    const y = treads(fl, D, 1)[0]!.y;
    const g = Math.min(0, s.lie(sx, D + 0.3)) - 0.12;
    for (let k = 0; k < 2; k++) {
      const c = shade(mixCol(WOOD.grey, k ? 0xd59755 : DUST, k ? 0.52 : 0.18), 0.86 + rng.next() * 0.26);
      const j = (rng.next() - 0.5) * 0.05;
      m.grainPush(1, 1, 0, 0);
      slab(m, sx + j, y - 0.028, D + 0.075 + k * 0.205, sw + j, 0.056, 0.19, c, k ? 'xXYZ' : 'xXY');
      m.grainPop();
    }
    pane(m, sx - sw / 2 + 0.06, sx + sw / 2 - 0.06, g, y - 0.05, D + 0.16, VOID);
    for (const t of [-1, 0, 1]) slab(m, sx + t * (sw / 2 - 0.16), (g + y - 0.05) / 2, D + 0.2, 0.13, y - 0.05 - g, 0.27, shade(rim, 0.9), 'xXZ');
  }
}

/** Two treads down to the street, of two boards each on a boarded riser, between a pair of cut stringers: pale where boots go, dusty at the foot. */
function flight(m: MeshBuilder, sx: number, sw: number, fl: number, D: number, lie: Lie, rim: Col, rng: Rng): void {
  const half = sw / 2;
  const g = Math.min(0, lie(sx - half, D + 0.66), lie(sx + half, D + 0.66)) - 0.12;
  const steps = treads(fl, D, 2);
  steps.forEach(({ y, from, to }, i) => {
    const dep = (to - from) / 2;
    m.grainPush(1, 1, 0, 0);
    for (let k = 0; k < 2; k++) {
      const c = shade(mixCol(WOOD.grey, k ? 0xd59755 : DUST, (k ? 0.52 : 0.16) + 0.08 * i), 0.92 + rng.next() * 0.24);
      const j = (rng.next() - 0.5) * 0.04;
      // (the front board stands out over its riser by three fingers)
      const out = k ? 0.035 : 0;
      slab(m, sx + j, y - 0.024, from + dep * (k + 0.5) + out / 2, sw + 0.06 + j, 0.048, dep - 0.012 + out, c, k ? 'xXYZ' : 'xXY');
    }
    const foot = i ? g : steps[1]!.y - 0.05;
    pane(m, sx - half + 0.03, sx + half - 0.03, foot, y - 0.046, to - 0.02, shade(mixCol(rim, DUST, 0.35 + 0.2 * i), 0.5), 0x301d29);
    m.grainPop();
    // the stringer on each side, from this tread to the ground
    for (const t of [-1, 1]) slab(m, sx + t * (half - 0.03), (g + y - 0.05) / 2, (from + to) / 2 - 0.01, 0.055, y - 0.05 - g, to - from - 0.03, shade(rim, t < 0 ? 0.8 : 0.92), t < 0 ? 'x' : 'X');
  });
}

// ------------------------------------------------------------------ posts, beam and brackets

/** How a porch is finished: `sawn` is a carpenter in a hurry (knee braces), `scroll` one who was paid (cut brackets, a collar on the post). */
export type Finish = 'sawn' | 'scroll';

/** A bevelled post on a plinth, with a cap for the beam to sit on. */
export function postAt(m: MeshBuilder, x: number, z: number, y0: number, y1: number, col: Col, fin: Finish, seed: number): void {
  const t = 0.155;
  const base = mixCol(col, WOOD.grey, 0.3);
  const hp = 0.3;
  const k = t * 1.46;
  m.grainPush(1, 0, 1, 0);
  // the plinth: its paint kicked off, dust at its foot, a weathered shoulder up to the post
  const lo = shade(mixCol(base, DUST, 0.4), 0.78);
  const tone: [number, number, number][] = [
    [0, 1, 1],
    [1, 0, 0.9],
    [0, -1, 0.92],
    [-1, 0, 0.86],
  ];
  for (const [nx, nz, kk] of tone) {
    const at = (s: number, h: number, y: number): V3 => [x + nx * h + nz * s * h, y, z + nz * h - nx * s * h];
    const c = shade(base, kk);
    quad(m, at(-1, k / 2, y0), at(1, k / 2, y0), at(1, k / 2, y0 + hp), at(-1, k / 2, y0 + hp), shade(lo, kk), shade(lo, kk), c, c);
    quad(m, at(-1, k / 2, y0 + hp), at(1, k / 2, y0 + hp), at(1, t / 2, y0 + hp + 0.05), at(-1, t / 2, y0 + hp + 0.05), shade(c, 1.24), shade(c, 1.24), shade(c, 1.1), shade(c, 1.1));
  }
  m.grainPop();
  baulk(m, [x, y0 + hp + 0.03, z], [x, y1 - 0.1, z], t, t, col, { caps: 0, arris: true, k0: 0.88, k1: 1.05, seed });
  if (fin === 'scroll') slab(m, x, y0 + 1.12, z, t * 1.3, 0.07, t * 1.3, shade(col, 1.06), 'xXyYzZ');
  slab(m, x, y1 - 0.055, z, t * 1.5, 0.11, t * 1.5, shade(col, 1.03), 'xXyzZ');
}

/** A bracket in the corner between a post and the beam over it, on the side `s` of the post. */
export function bracket(m: MeshBuilder, x: number, z: number, y: number, s: 1 | -1, col: Col, fin: Finish): void {
  const t = 0.0775;
  if (fin === 'sawn') {
    baulk(m, [x + s * t, y - 0.52, z], [x + s * 0.56, y + 0.02, z], 0.075, 0.085, shade(col, 0.94), { caps: 0, seed: 3 });
    return;
  }
  const R = 0.5;
  const r = R - 0.07;
  const xs = x + s * (t - 0.01);
  const P = (a: number): [number, number] => [R + r * Math.cos(a), -R + r * Math.sin(a)];
  const arc = [Math.PI, (Math.PI * 5) / 6, (Math.PI * 2) / 3, Math.PI / 2].map(P);
  const ring: [number, number][] = [[0, 0], [0, -R], ...arc, [R, 0]];
  const h = 0.03;
  const c = shade(col, 1);
  // (both faces fan out from the corner; the ring runs counter-clockwise for a bracket to the right of its post)
  const side = (dz: number, flip: boolean): V3[] => {
    const r = ring.map(([u, v]): V3 => [xs + s * u, y + v, z + dz]);
    return flip ? [r[0]!, ...r.slice(1).reverse()] : r;
  };
  m.grainPush(1, 0.7 * s, 0.7, 0);
  face(m, side(h, s < 0), c);
  face(m, side(-h, s > 0), shade(c, 0.86));
  for (let i = 1; i < ring.length - 1; i++) {
    const [u0, v0] = ring[i]!;
    const [u1, v1] = ring[i + 1]!;
    const a: V3 = [xs + s * u0, y + v0, z - h];
    const b: V3 = [xs + s * u0, y + v0, z + h];
    const e: V3 = [xs + s * u1, y + v1, z + h];
    const f: V3 = [xs + s * u1, y + v1, z - h];
    const cc = shade(c, i < 3 ? 1.12 : 0.74);
    if (s > 0) quad(m, a, f, e, b, cc);
    else quad(m, a, b, e, f, cc);
  }
  m.grainPop();
}

// ------------------------------------------------------------------ rafters and roof

/**
 * A rafter or joist running out from the wall over the beam: from (0, yw) to
 * (zt, yt) along its top, `h` deep, its end cut back underneath. Its top is
 * under the boards and is not drawn.
 */
export function rafter(m: MeshBuilder, x: number, zt: number, yw: number, yt: number, h: number, col: Col, end: Col): void {
  const hw = 0.036;
  const slope = (yt - yw) / zt;
  const zk = zt - 0.2;
  const yk = yw + slope * zk;
  const p: [number, number][] = [
    [0, yw - h],
    [zk, yk - h],
    [zt, yt - h * 0.55],
    [zt, yt],
    [0, yw],
  ];
  m.grainPush(1, 0, slope, 1);
  const lo = shade(col, 0.72);
  const hi = shade(col, 0.96);
  face(m, [0, 4, 3, 2, 1].map((i): V3 => [x + hw, p[i]![1], p[i]![0]]), [lo, lo, hi, hi, hi]);
  face(m, [0, 1, 2, 3, 4].map((i): V3 => [x - hw, p[i]![1], p[i]![0]]), [lo, hi, hi, hi, lo]);
  for (let i = 0; i < 2; i++) {
    const [z0, y0] = p[i]!;
    const [z1, y1] = p[i + 1]!;
    quad(m, [x - hw, y0, z0], [x + hw, y0, z0], [x + hw, y1, z1], [x - hw, y1, z1], shade(col, i ? 0.9 : 0.66), shade(col, i ? 0.9 : 0.66), shade(col, 0.86), shade(col, 0.86));
  }
  m.grainPop();
  pane(m, x - hw, x + hw, yt - h * 0.55, yt, zt, shade(end, 0.9), end);
}

/** Long boards up a slope, a batten over each joint: a roof put up in a day. (o, e, s as `roofPlane`.) */
function boardRoof(m: MeshBuilder, o: V3, e: V3, s: V3, col: Col, rng: Rng): void {
  const n = Math.max(1, Math.round(e[0] / 0.31));
  const run = Math.hypot(s[1], s[2]);
  const N: V3 = [0, -s[2] / run, s[1] / run];
  const P = (t: number, k: number, up: number): V3 => [o[0] + e[0] * t, o[1] + s[1] * k + N[1] * up, o[2] + s[2] * k + N[2] * up];
  m.grainPush(1, 0, s[1], s[2]);
  for (let i = 0; i < n; i++) {
    const r = rng.next();
    const c = r > 0.92 ? mixCol(col, 0xb29a78, 0.4) : r < 0.1 ? shade(col, 0.64) : shade(col, 0.8 + rng.next() * 0.32);
    const k0 = -rng.next() * 0.018;
    const a = i / n;
    const b = (i + 1) / n;
    const lo = shade(c, 0.94);
    const hi = shade(c, 1.02);
    quad(m, P(a, k0, 0.03), P(b, k0, 0.03), P(b, 1, 0.03), P(a, 1, 0.03), lo, lo, hi, hi);
    quad(m, P(a, k0, 0), P(b, k0, 0), P(b, k0, 0.03), P(a, k0, 0.03), shade(endGrain(c), 0.6), shade(endGrain(c), 0.6), shade(endGrain(c), 0.9), shade(endGrain(c), 0.9));
    if (i > 0) {
      const h = 0.032 / e[0];
      const bc = shade(col, 0.86 + rng.next() * 0.16);
      quad(m, P(a - h, k0, 0.03), P(a, k0, 0.062), P(a, 1, 0.062), P(a - h, 1, 0.03), shade(bc, 0.76));
      quad(m, P(a, k0, 0.062), P(a + h, k0, 0.03), P(a + h, 1, 0.03), P(a, 1, 0.062), shade(bc, 1.12));
    }
  }
  m.grainPop();
}

export type Cover = 'shingle' | 'tin' | 'board';

export interface PorchSpec {
  w: number;
  deck: number;
  fl: number;
  /** Underside of the beam over the floor. */
  head: number;
  kind: 'roof' | 'balcony';
  /** Posts, beam, brackets and rail. */
  post: Col;
  finish: Finish;
  cover: Cover;
  roof?: Col;
  seed: number;
  /** Its bays, where they are not to be counted by its width: an even number puts a post before the door. */
  bays?: number;
}

/** What the caller needs to know of a porch once it stands. */
export interface PorchMade {
  /** Where the roof meets the wall (or the balcony's floor): what hangs on the wall above starts here. */
  wallY: number;
  /** Underside of the beam, and its middle line: a lantern hangs here. */
  beamY: number;
  beamZ: number;
  /** Where a lantern's hook goes in, behind the beam, clear of a hat. */
  hookY: number;
  /** The outer edge of all of it, and the top of its roof there. */
  edgeZ: number;
  edgeY: number;
}

/** How far a porch's ends run out past the house front. */
const OVER = 0.34;
/** How far the rafter ends run past the beam. */
const TAIL = 0.52;

/**
 * Posts, beam, brackets, rafters and what lies on them. `m` should be a builder
 * of its own if the porch is to be let sag (`settle`).
 */
export function porch(m: MeshBuilder, s: PorchSpec): PorchMade {
  const rng = new Rng(s.seed * 577 + 11);
  const { w, deck: D, fl } = s;
  const zb = D - 0.22;
  const hb = 0.25;
  const y0 = fl + s.head; // under the beam
  const yB = y0 + hb; // on top of it
  const at = postLines(w, s.bays);
  const col = s.post;
  for (let i = 0; i < at.length; i++) {
    const x = at[i]!;
    postAt(m, x, zb, fl, y0, shade(col, 0.95 + rng.next() * 0.1), s.finish, s.seed + i);
    if (i > 0) bracket(m, x, zb, y0, -1, col, s.finish);
    if (i < at.length - 1) bracket(m, x, zb, y0, 1, col, s.finish);
  }
  // the beam, a length to a bay, its two ends run past the last posts
  for (let i = 0; i < at.length - 1; i++) {
    const a = i === 0 ? at[0]! - 0.26 : at[i]!;
    const b = i === at.length - 2 ? at[i + 1]! + 0.26 : at[i + 1]!;
    baulk(m, [a, y0 + hb / 2, zb], [b, y0 + hb / 2, zb], 0.14, hb, shade(col, 0.96 + rng.next() * 0.08), { caps: (i === 0 ? 1 : 0) | (i === at.length - 2 ? 2 : 0), arris: true, seed: s.seed + i * 3 });
  }
  const x0 = -w / 2 - OVER;
  const x1 = w / 2 + OVER;
  const zt = zb + TAIL;
  const bal = s.kind === 'balcony';
  const slope = bal ? 0 : 0.18;
  const yt = yB - slope * TAIL + 0.13; // top of a rafter at its outer end
  const yw = yt + slope * zt; // and at the wall
  const raw = mixCol(WOOD.raw, WOOD.dark, 0.35);
  const n = Math.max(4, Math.round((x1 - x0 - 0.2) / (bal ? 0.55 : 0.6)));
  const tip = mixCol(endGrain(WOOD.raw), col, 0.35);
  for (let i = 0; i <= n; i++) {
    const x = x0 + 0.1 + ((x1 - x0 - 0.2) * i) / n + (i > 0 && i < n ? (rng.next() - 0.5) * 0.05 : 0);
    rafter(m, x, zt + (rng.next() - 0.5) * 0.03, yw, yt, 0.13, shade(raw, 0.84 + rng.next() * 0.3), shade(tip, 0.8 + rng.next() * 0.34));
  }
  // the ledger they sit on at the wall
  slab(m, 0, yw - 0.12, 0.045, x1 - x0 - 0.12, 0.23, 0.09, shade(raw, 0.8), 'xXyZ');
  // boards over the rafters, seen from under: each its own tone, the light from the street on the outer ones
  const nb = bal ? 7 : 8;
  m.grainPush(1, 1, 0, 0);
  for (let i = 0; i < nb; i++) {
    const za = (zt * i) / nb;
    const zc = (zt * (i + 1)) / nb;
    const c = shade(mixCol(WOOD.tan, WOOD.raw, rng.next()), (0.5 + 0.36 * (i / nb)) * (0.86 + rng.next() * 0.26));
    const ya = yw - slope * za;
    const yc = yw - slope * zc;
    // (no gap: only faces turned from the sun cast, so a slit here let a row of bright dots onto the wall)
    quad(m, [x0, ya, za], [x1, ya, za], [x1, yc, zc], [x0, yc, zc], shade(c, 0.7), shade(c, 0.7), shade(c, 1.1), shade(c, 1.1));
  }
  m.grainPop();
  if (bal) return { ...balcony(m, s, rng, { x0, x1, zt, zb, y: yt, at }), beamY: y0, beamZ: zb, hookY: yB, edgeZ: zt + 0.05, edgeY: yt };

  // ---- the roof: its edge first, as deep as boards and two courses of shingle are
  const ze = zt + 0.07;
  const ye = yw - slope * ze;
  const rc = s.roof ?? (s.cover === 'tin' ? TIN_ROOF : s.cover === 'board' ? mixCol(WOOD.grey, WOOD.dark, 0.35) : SHINGLE);
  const thick = s.cover === 'shingle' ? 0.075 : 0.05;
  m.grainPush(1, 1, 0, 0);
  // the edge board on the rafter ends, a pale line in the sun over the dark of the ends below
  const edge = mixCol(col, WOOD.grey, 0.25);
  for (let k = 0; k < 2; k++) {
    const cut = x0 + (x1 - x0) * (k ? 0.36 + 0.3 * pick(s.seed) : 0);
    const to = k ? x1 : x0 + (x1 - x0) * (0.36 + 0.3 * pick(s.seed));
    const c = shade(edge, 0.94 + rng.next() * 0.16);
    pane(m, cut, to, ye - 0.045, ye + thick, ze, shade(c, 0.86), shade(c, 1.1));
  }
  quad(m, [x0, ye - 0.045, ze - 0.05], [x1, ye - 0.045, ze - 0.05], [x1, ye - 0.045, ze], [x0, ye - 0.045, ze], shade(edge, 0.6));
  m.grainPop();
  // rake boards down both ends
  m.grainPush(1, 0, -slope, 1);
  for (const sx of [-1, 1] as const) {
    const xo = sx > 0 ? x1 : x0;
    const xi = xo - sx * 0.05;
    const c = shade(edge, sx > 0 ? 0.98 : 0.92);
    const dk = shade(c, 0.6);
    const top = (z: number): number => yw - slope * z + thick;
    const bot = (z: number): number => yw - slope * z - 0.1;
    const out: V3[] = [[xo, bot(0), 0], [xo, bot(ze), ze], [xo, top(ze), ze], [xo, top(0), 0]];
    const inn: V3[] = [[xi, bot(0), 0], [xi, bot(ze), ze], [xi, top(ze) - thick, ze], [xi, top(0) - thick, 0]];
    if (sx < 0) quad(m, out[0]!, out[1]!, out[2]!, out[3]!, shade(c, 0.86), c, c, c);
    else quad(m, out[1]!, out[0]!, out[3]!, out[2]!, c, shade(c, 0.86), c, c);
    if (sx < 0) quad(m, inn[1]!, inn[0]!, inn[3]!, inn[2]!, dk);
    else quad(m, inn[0]!, inn[1]!, inn[2]!, inn[3]!, dk);
    const l = Math.min(xo, xi);
    const r = Math.max(xo, xi);
    quad(m, [l, bot(0), 0], [r, bot(0), 0], [r, bot(ze), ze], [l, bot(ze), ze], dk);
    pane(m, l, r, bot(ze), top(ze), ze + 0.001, shade(endGrain(c), 0.8), endGrain(c));
  }
  m.grainPop();
  const o: V3 = [x0 - 0.01, ye + thick - 0.045, ze + 0.015];
  const e: V3 = [x1 - x0 + 0.02, 0, 0];
  const up: V3 = [0, slope * (ze + 0.015), -(ze + 0.015)];
  if (s.cover === 'board') boardRoof(m, [o[0], o[1] + 0.015, o[2]], e, up, rc, rng);
  else roofPlane(m, o, e, up, rc, rng, s.cover === 'tin');
  // where it meets the wall: a board bedded on the joint
  const wallY = yw + thick;
  slab(m, 0, wallY + 0.035, 0.05, x1 - x0 - 0.1, 0.12, 0.07, shade(edge, 0.84), 'xXYZ');
  return { wallY: wallY + 0.1, beamY: y0, beamZ: zb, hookY: yB + 0.04, edgeZ: ze, edgeY: ye + thick };
}

const pick = (seed: number): number => {
  const v = Math.sin(seed * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

// ------------------------------------------------------------------ the balcony over it

interface Frame {
  x0: number;
  x1: number;
  zt: number;
  zb: number;
  y: number;
  at: number[];
}

/** A rail between two posts: a bevelled hand rail that sheds rain, a foot rail, and square balusters set cornerwise so each has a lit side and a dark one. */
export function rail(m: MeshBuilder, a: V3, b: V3, col: Col): void {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dz);
  const ux = dx / len;
  const uz = dz / len;
  baulk(m, [a[0], a[1] + 0.94, a[2]], [b[0], b[1] + 0.94, b[2]], 0.1, 0.075, shade(col, 1.04), { caps: 0, arris: true, seed: 5 });
  baulk(m, [a[0], a[1] + 0.14, a[2]], [b[0], b[1] + 0.14, b[2]], 0.06, 0.07, shade(col, 0.9), { caps: 0, seed: 7 });
  const n = Math.max(2, Math.round(len / 0.21));
  const h = 0.03;
  m.grainPush(1, 0, 1, 0);
  for (let i = 1; i < n; i++) {
    const cx = a[0] + (dx * i) / n;
    const cz = a[2] + (dz * i) / n;
    const y0 = a[1] + 0.17;
    const y1 = a[1] + 0.91;
    for (let k = 0; k < 4; k++) {
      const p = (q: number): [number, number] => {
        const an = (q * Math.PI) / 2;
        return [cx + ux * Math.cos(an) * h - uz * Math.sin(an) * h, cz + uz * Math.cos(an) * h + ux * Math.sin(an) * h];
      };
      const [px, pz] = p(k);
      const [qx, qz] = p(k + 1);
      const c = shade(col, k % 2 ? 0.84 : 1);
      quad(m, [qx, y0, qz], [px, y0, pz], [px, y1, pz], [qx, y1, qz], shade(c, 0.86), shade(c, 0.86), c, c);
    }
  }
  m.grainPop();
}

/** The post a rail ends on, capped. */
export function newel(m: MeshBuilder, x: number, z: number, y: number, col: Col): void {
  baulk(m, [x, y - 0.05, z], [x, y + 1.06, z], 0.115, 0.115, col, { caps: 0, arris: true, k0: 0.84, seed: 9 });
  // a cap with four falls to it
  slab(m, x, y + 1.08, z, 0.17, 0.04, 0.17, shade(col, 1.04), 'xXyzZ');
  const p = 0.085;
  const top = y + 1.17;
  const c = y + 1.1;
  const cs: [number, number, number][] = [
    [-1, 1, 1.1],
    [1, 1, 1],
    [1, -1, 0.9],
    [-1, -1, 0.96],
  ];
  for (let i = 0; i < 4; i++) {
    const [ax, az, k] = cs[i]!;
    const [bx, bz] = cs[(i + 1) % 4]!;
    face(m, [[x + ax * p, c, z + az * p], [x + bx * p, c, z + bz * p], [x, top, z]], shade(col, k * 1.08));
  }
}

function balcony(m: MeshBuilder, s: PorchSpec, rng: Rng, f: Frame): { wallY: number } {
  const { x0, x1, zt, y } = f;
  const ze = zt + 0.05;
  const th = 0.05;
  const fy = y + th;
  // the floor: boards along the front, two or three lengths to a run
  const n = Math.round(ze / 0.24);
  const bw = ze / n;
  m.grainPush(1, 1, 0, 0);
  for (let i = 0; i < n; i++) {
    const cut = x0 + (x1 - x0) * (0.25 + 0.5 * rng.next());
    for (const [a, b] of [
      [x0, cut - 0.006],
      [cut + 0.006, x1],
    ] as const) {
      const c = shade(WOOD.grey, 0.78 + rng.next() * 0.3);
      quad(m, [a, fy, i * bw], [a, fy, (i + 1) * bw - 0.012], [b, fy, (i + 1) * bw - 0.012], [b, fy, i * bw], shade(c, 0.9), c, c, shade(c, 0.9));
    }
  }
  // the edge of the floor, and the ends of its boards at either side
  const e = mixCol(WOOD.grey, s.post, 0.35);
  pane(m, x0, x1, y - 0.005, fy, ze, shade(e, 0.84), shade(e, 1.12));
  m.grainPop();
  const eg = shade(endGrain(WOOD.grey), 0.8);
  quad(m, [x1, y, ze], [x1, y, 0], [x1, fy, 0], [x1, fy, ze], shade(eg, 0.7), shade(eg, 0.7), eg, eg);
  quad(m, [x0, y, 0], [x0, y, ze], [x0, fy, ze], [x0, fy, 0], shade(eg, 0.7), shade(eg, 0.7), eg, eg);
  // rails and newels, over the posts below
  const zr = f.zb + 0.16;
  const xs = [x0 + 0.1, ...f.at.slice(1, -1), x1 - 0.1];
  for (const x of xs) newel(m, x, zr, fy, s.post);
  for (let i = 0; i < xs.length - 1; i++) rail(m, [xs[i]!, fy, zr], [xs[i + 1]!, fy, zr], s.post);
  for (const x of [xs[0]!, xs[xs.length - 1]!]) rail(m, [x, fy, zr], [x, fy, 0.02], s.post);
  return { wallY: fy };
}

// ------------------------------------------------------------------ age

/**
 * Let what stands in `m` settle: between its ends the head of it hangs `sag`
 * metres low, and it all leans by `lean` metres to the metre. Nothing at or
 * under `y0` moves (posts stay on their walk); from `y1` up it moves in full.
 */
export function settle(m: MeshBuilder, x0: number, x1: number, y0: number, y1: number, sag: number, lean = 0): void {
  const p = m.pos;
  for (let i = 0; i < p.length; i += 3) {
    const y = p[i + 1]!;
    if (y <= y0) continue;
    const k = Math.min(1, (y - y0) / (y1 - y0));
    const t = Math.min(1, Math.max(0, (p[i]! - x0) / (x1 - x0)));
    p[i + 1] = y - sag * k * Math.sin(t * Math.PI);
    p[i] = p[i]! + lean * (y - y0);
  }
}

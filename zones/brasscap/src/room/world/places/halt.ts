// Brasscap Halt, the first place a drifter stands: a painted station house under
// a red tin roof, on a platform whose edge follows the curve of the line. It is
// built of the houses' parts (homestead.ts) and the kit's timber (joinery.ts).
//
// Everything here is in the Halt's own frame unless it says otherwise: the track
// at its middle, x to the right of the way the line runs, z along it, y from the
// top of the grade. The platform is all at negative x.
import { PLATFORM } from '../place-data.ts';
export { PLATFORM } from '../place-data.ts';
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { IRON_DARK, baulk, planks, plate, quad, slab, trod, wire } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import { WOOD, cartWheel, lanternBody, telegraphPole } from '../props/town.ts';
import type { made } from '../props/town.ts';
import { trackFrame } from '../rail.ts';
import { house } from './homestead.ts';
import { past } from '../../../cuts/soft.ts';
import { billsOnNail, chalkTally, fireBuckets, tallyBook, wallShelf } from './used.ts';

type Frame = ReturnType<typeof trackFrame>;

/** (ours) The post under the platform's outer side that stands before the stair from the ground to the lift's landing. */
const STAIR_BAY = 2;
const DECKING: Col = 0x86664a;
const FRAME: Col = 0x5a4030;
const RAIL_WOOD: Col = 0x7c654e;
// In the deep red bounce off the walls the old cream went pink and
// the station green was almost black, even in the middle of the day.
const GREEN: Col = 0x33785e;
const CREAM: Col = 0xc5dab5;
const TIN_RED: Col = 0x86362c;
const LINE_WHITE: Col = 0xd9cfb6;

/** A point `s` along the line from the Halt and `lx` out from the rails, in the Halt's frame. */
function onLine(f: Frame, s0: number, s: number, lx: number): [number, number] {
  const q = trackFrame(s0 + s);
  const x = q.x + lx * Math.cos(q.yaw) - f.x;
  const z = q.z - lx * Math.sin(q.yaw) - f.z;
  return [x * Math.cos(f.yaw) - z * Math.sin(f.yaw), x * Math.sin(f.yaw) + z * Math.cos(f.yaw)];
}

/**
 * The floor and what holds it up. The strip's boards lie across it, each cut to
 * the curve, and run back until they meet the yard's: two square decks laid
 * against a curve left wedges of daylight between them.
 */
export function platform(m: MeshBuilder, f: Frame, s0: number, groundAt: (x: number, z: number) => number): void {
  const { floor: Y, edge, back, half, wing, end, x0, x1, z0, z1 } = PLATFORM;
  // ---- the strip
  const N = 104;
  interface Cut {
    o: [number, number];
    w: [number, number];
    k: [number, number];
    i: [number, number];
    /** Its far end is in the open, not against the yard. */
    open: boolean;
  }
  const cut = (s: number): Cut => {
    const o = onLine(f, s0, s, edge);
    const b = onLine(f, s0, s, back);
    const dz = (b[1] - o[1]) / (o[0] - b[0]);
    const zAt = o[1] + dz * (o[0] - x1);
    const open = zAt <= z0 || zAt >= z1;
    // how far it runs: to the yard, to the wing's back edge, or to its square end
    const run = open ? Math.min(o[0] - wing, dz === 0 ? Infinity : (Math.sign(dz) * end - o[1]) / dz) : o[0] - x1;
    const i: [number, number] = [o[0] - run, o[1] + dz * run];
    const len = Math.hypot(i[0] - o[0], i[1] - o[1]);
    const at = (d: number): [number, number] => [o[0] + ((i[0] - o[0]) * d) / len, o[1] + ((i[1] - o[1]) * d) / len];
    return { o, w: at(0.17), k: at(len * 0.45), i, open };
  };
  const P = ([x, z]: [number, number], y: number): V3 => [x, y, z];
  const step = (half * 2) / N;
  for (let n = 0; n < N; n++) {
    const a = cut(-half + n * step + 0.007);
    const b = cut(-half + (n + 1) * step - 0.007);
    const h = hash1(n * 3.7 + 1.3);
    // most near one tone, a new board here, an old dark one there
    const c = h > 0.93 ? mixCol(DECKING, 0xb89a72, 0.4) : h < 0.08 ? shade(DECKING, 0.7) : shade(DECKING, 0.84 + 0.28 * hash1(n * 5.9));
    const lip = shade(hash1(n * 2.3) > 0.8 ? mixCol(LINE_WHITE, DECKING, 0.55) : LINE_WHITE, 0.82 + 0.2 * hash1(n * 7.1));
    m.grainPush(1, a.o[0] - a.i[0], 0, a.o[1] - a.i[1]);
    quad(m, P(a.o, Y), P(a.w, Y), P(b.w, Y), P(b.o, Y), lip, shade(lip, 0.9), shade(lip, 0.9), lip);
    // (paler down the middle, where the boots go)
    const [c0, c1, c2] = [shade(c, 0.9), shade(mixCol(c, WOOD.grey, 0.2), 1.12), shade(c, 0.86)];
    // The pale centre turns away from the track at the lift sign.
    const boots = (z: number) => Math.max(0, Math.min(1, (4.8 - z) / 1.6, (z + 9.1) / 1.3));
    const bend = (z: number) => Math.max(0, 1 - Math.abs(z + 7.66) / 1.12);
    const ca = shade(c1, 1 + boots(a.k[1]) * 0.33);
    const cb = shade(c1, 1 + boots(b.k[1]) * 0.33);
    quad(m, P(a.w, Y), P(a.k, Y), P(b.k, Y), P(b.w, Y), c0, ca, cb, c0);
    quad(m, P(a.k, Y), P(a.i, Y), P(b.i, Y), P(b.k, Y), ca, shade(c2, 1 + bend(a.i[1])), shade(c2, 1 + bend(b.i[1])), cb);
    if (a.open) quad(m, P(a.i, Y - 0.09), P(b.i, Y - 0.09), P(b.i, Y), P(a.i, Y), shade(c, 0.6), shade(c, 0.6), shade(c, 0.95), shade(c, 0.95));
    m.grainPop();
  }
  // the dark between the boards, and the underside
  const dark = shade(DECKING, 0.24);
  for (let n = 0; n < N; n += 4) {
    const a = cut(-half + n * step);
    const b = cut(-half + (n + 4) * step);
    quad(m, P(a.o, Y - 0.025), P(a.i, Y - 0.025), P(b.i, Y - 0.025), P(b.o, Y - 0.025), dark);
    quad(m, P(b.o, Y - 0.09), P(b.i, Y - 0.09), P(a.i, Y - 0.09), P(a.o, Y - 0.09), shade(DECKING, 0.4), shade(DECKING, 0.3));
  }
  // its two ends
  for (const s of [-half, half]) {
    const a = cut(s);
    const sd = shade(DECKING, 0.7);
    if (s < 0) quad(m, P(a.i, Y - 0.09), P(a.o, Y - 0.09), P(a.o, Y), P(a.i, Y), sd);
    else quad(m, P(a.o, Y - 0.09), P(a.i, Y - 0.09), P(a.i, Y), P(a.o, Y), sd);
  }
  const foot = (x: number, z: number): number => Math.min(groundAt(x, z), Y - 0.7) - 0.25;
  // the bents under it: three posts and a cap, braced both ways; stringers from one to the next along the curve
  const bents = [-half + 0.25, -13.2, -8.8, -4.4, 0, 4.4, 8.8, 13.2, half - 0.25];
  bents.forEach((s, k) => {
    const seed = 40 + k * 7;
    // (how far back from the edge each stands: at the front, half way, at the back)
    const rows = (q: Cut): [number, number][] => {
      const len = Math.hypot(q.i[0] - q.o[0], q.i[1] - q.o[1]);
      return [0.4, len / 2, len - 0.25].map((t) => [q.o[0] + ((q.i[0] - q.o[0]) * t) / len, q.o[1] + ((q.i[1] - q.o[1]) * t) / len]);
    };
    const q = cut(s);
    const at = rows(q);
    const cap = Y - 0.36;
    baulk(m, P(q.w, cap), P(q.i, cap), 0.18, 0.24, shade(FRAME, 1.05), { seed, caps: 3 });
    at.forEach((p, i) => baulk(m, P(p, foot(p[0], p[1])), P(p, cap - 0.1), 0.2, 0.2, FRAME, { seed: seed + i, k0: 0.6, k1: 1.05, caps: 0, arris: i === 0 }));
    const y = Math.max(foot(at[1]![0], at[1]![1]) + 0.5, cap - 1.3);
    for (const i of [0, 2]) baulk(m, P(at[i]!, cap - 0.16), P(at[1]!, y), 0.07, 0.13, shade(FRAME, 1.12), { seed: seed + 2 + i, caps: 0 });
    const next = bents[k + 1];
    if (next === undefined) return;
    const other = rows(cut(next));
    other.forEach((p, i) => baulk(m, P(at[i]!, Y - 0.17), P(p, Y - 0.17), 0.12, 0.17, shade(FRAME, i ? 0.95 : 1.2), { seed: seed + 5 + i, caps: 0 }));
    // Knee braces spring from the actual bents. The short bays at the
    // ends turn more sharply than those in front of the waiting room.
    const a = at[0]!, b = other[0]!;
    const t = Math.min(0.43, 1.08 / Math.hypot(b[0] - a[0], b[1] - a[1]));
    for (const [p, q] of [[a, b], [b, a]] as const) {
      const bottom = Math.max(foot(...p) + 0.26, Y - 1.27);
      baulk(m, P(p, bottom), [p[0] + (q[0] - p[0]) * t, Y - 0.22, p[1] + (q[1] - p[1]) * t], 0.16, 0.19, 0x936843, { seed, caps: 0 });
    }
  });

  // ---- the yard, square to the house: boards along the line in three lengths, butted over the joists
  for (let k = 0; k < 3; k++) {
    const za = z0 + ((z1 - z0) * k) / 3;
    // Reuse the same board widths and seed across the worn stripe.
    // Its edges fade within the timber, with no sheet over the gaps.
    const end = za + (z1 - z0) / 3 - 0.006;
    const cuts = k === 0 ? [[za + 0.006, 0.88], [-8.75, 1], [-7.66, 1.85], [-6.58, 1.03], [end, 1.02]]
      : [[za + 0.006, 0.88], [end, 1.02]];
    for (let j = 1; j < cuts.length; j++) {
      const [a, k0] = cuts[j - 1]!, [b, k1] = cuts[j]!;
      planks(m, [x1 - 0.004, Y, a], [x0 - x1, 0, 0], [0, 0, b - a], DECKING, 60 + k, {
        bw: 0.29, gap: 0.014, th: 0.09, ends: k === 0 && j === 1 ? 1 : k === 2 ? 2 : 0, edges: true, under: true, k0, k1,
      });
    }
  }
  // (a batten under every seam: the ground is in the sun, and a finger's gap was a bright line)
  const bat = shade(DECKING, 0.3);
  slab(m, x1, Y - 0.045, 0, 0.16, 0.04, z1 - z0, bat, 'Y');
  for (const s of [-1, 1]) slab(m, (x0 + x1) / 2, Y - 0.045, (s * (z1 - z0)) / 6, x1 - x0, 0.04, 0.16, bat, 'Y');
  for (let ix = 0; ix < 4; ix++) {
    const x = x0 + 0.3 + (ix * (x1 - x0 - 0.6)) / 3;
    const outer = ix === 0;
    const zAt = (iz: number): number => z0 + 0.3 + (iz * (z1 - z0 - 0.6)) / 5;
    for (let iz = 0; iz < 6; iz++) {
      const z = zAt(iz);
      const y = foot(x, z);
      const post = (): void => baulk(m, [x, y, z], [x, Y - 0.39, z], 0.22, 0.22, shade(FRAME, 0.9 + 0.2 * hash1(ix * 3 + iz)), { seed: ix * 9 + iz, k0: 0.6, k1: 1.05, caps: 0, arris: outer });
      if (outer && iz === STAIR_BAY) past(m, post); else post();   // (ours: it stands in the mouth of that stair, and the room lets people through it)
      if (outer && iz < 5) {
        // an X in every bay of the side that is seen from the Long Drop
        const zb = zAt(iz + 1);
        const yb = foot(x, zb);
        const cross = (): void => {
          baulk(m, [x - 0.13, Y - 0.5, z], [x - 0.13, yb + 0.55, zb], 0.06, 0.15, shade(RAIL_WOOD, 0.86), { seed: iz + 71, caps: 0 });
          baulk(m, [x - 0.19, y + 0.55, z], [x - 0.19, Y - 0.5, zb], 0.06, 0.15, RAIL_WOOD, { seed: iz + 77, caps: 0 });
        };
        if (iz === STAIR_BAY || iz === STAIR_BAY - 1) past(m, cross); else cross();   // (ours: they run across the foot of the stair up to the lift's landing)
        plate(m, [x - 0.225, (Y - 0.5 + (y + yb) / 2 + 0.55) / 2, (z + zb) / 2], [-1, 0, 0], [0, 0, 1], 0.18, 0.18, 1);
      }
    }
    baulk(m, [x, Y - 0.24, z0 + 0.04], [x, Y - 0.24, z1 - 0.04], 0.2, 0.3, shade(FRAME, outer ? 1.2 : 1), { seed: ix + 3, caps: 3, arris: outer });
  }
  for (const [z, seed] of [
    [z0 + 0.3, 5],
    [z1 - 0.3, 6],
  ] as const) {
    baulk(m, [x0 + 0.1, Y - 0.5, z], [x1, Y - 0.5, z], 0.12, 0.2, shade(FRAME, 1.08), { seed, caps: 3 });
    baulk(m, [x0 + 0.3, Y - 0.62, z], [x0 + 3.2, foot(x0 + 3.2, z) + 0.6, z], 0.07, 0.15, RAIL_WOOD, { seed: seed + 11, caps: 0 });
    baulk(m, [x0 + 3.5, foot(x0 + 3.5, z) + 0.6, z], [x0 + 6.3, Y - 0.62, z], 0.07, 0.15, RAIL_WOOD, { seed: seed + 13, caps: 0 });
  }
}

/**
 * The floor to stand on, as boxes: the strip's seven laid square to the line,
 * with a narrower one a hair lower across each joint and one behind them along
 * the yard's edge. (Between the seven alone there were wedges with no floor,
 * up to 80 cm long.)
 */
export function platformFloor(d: Dresser, f: Frame, s0: number): void {
  const { floor: Y, edge, back, wing, end, x0, x1, z0, z1 } = PLATFORM;
  const mid = (edge + back) / 2;
  const wide = (edge - back) / 2;
  for (let i = -6; i <= 6; i++) {
    const q = trackFrame(s0 + i * 2.2);
    const joint = i % 2 !== 0;
    // (the last at each end is the line's edge alone: behind it the boards stop square, and the wing below is their floor)
    if (Math.abs(i) === 6) d.solid(q.x, q.z, q.yaw, q.y, (edge - 5.3) / 2, Y - 0.15, 0, (edge + 5.3) / 2, 0.15, 2.4);
    else d.solid(q.x, q.z, q.yaw, q.y, mid, Y - 0.15 - (joint ? 0.004 : 0), 0, wide - (joint ? 0.05 : 0), 0.15, joint ? 1.0 : 2.4);
  }
  d.solid(f.x, f.z, f.yaw, f.y, -5.5, Y - 0.156, 0, 0.8, 0.15, z1 + 0.2);
  // the wings, out past the yard
  for (const s of [-1, 1]) d.solid(f.x, f.z, f.yaw, f.y, (wing - 2.6) / 2, Y - 0.158, (s * (z1 - 0.2 + end)) / 2, (-2.6 - wing) / 2, 0.15, (end - z1 + 0.2) / 2);
  d.solid(f.x, f.z, f.yaw, f.y, (x0 + x1) / 2, Y - 0.15, 0, (x1 - x0) / 2, 0.15, (z1 - z0) / 2);
}

/** A platform's railing between two points: stout posts, worn at the arris, and two rails let into them. */
export function deckRail(m: MeshBuilder, [ax, az]: [number, number], [bx, bz]: [number, number], y: number, col: Col = RAIL_WOOD): void {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.round(len / 2.1));
  const at = (t: number, h: number): V3 => [ax + (bx - ax) * t, y + h, az + (bz - az) * t];
  const seed = Math.round(ax * 7 + bz * 13);
  const along: V3 = [(bx - ax) / len, 0, (bz - az) / len];
  for (let i = 0; i <= n; i++) baulk(m, at(i / n, -0.02), at(i / n, 1.12), 0.13, 0.13, col, { seed: seed + i, up: along, arris: true, caps: 2, k0: 0.72, k1: 1.1 });
  for (let i = 0; i < n; i++) {
    baulk(m, at(i / n, 0.99), at((i + 1) / n, 0.99), 0.07, 0.13, shade(col, 1.12), { seed: seed + i * 3 + 1, caps: 0 });
    baulk(m, at(i / n, 0.52), at((i + 1) / n, 0.52), 0.05, 0.13, shade(col, 0.95), { seed: seed + i * 3 + 2, caps: 0 });
  }
}

/** A station hand's truck: slatted bed on four spoked wheels, a rail at each end, the trunk nobody has sent for. Length along z. */
export function luggageTruck(m: MeshBuilder): void {
  for (const sx of [-1, 1]) {
    for (const z of [-0.62, 0.62]) {
      m.push().translate(sx * 0.53, 0.31, z);
      cartWheel(m, 0.31, shade(WOOD.dark, 1.15), 8);
      m.pop();
    }
    baulk(m, [sx * 0.4, 0.55, -1.05], [sx * 0.4, 0.55, 1.05], 0.08, 0.11, GREEN, { seed: 3 + sx, caps: 3 });
  }
  for (const z of [-0.62, 0.62]) {
    baulk(m, [-0.5, 0.31, z], [0.5, 0.31, z], 0.07, 0.07, IRON_DARK, { caps: 0, gloss: 0.3 });
    baulk(m, [-0.42, 0.42, z], [0.42, 0.42, z], 0.12, 0.15, shade(GREEN, 0.8), { caps: 0, seed: 8 });
  }
  planks(m, [0.5, 0.66, -1.08], [-1.0, 0, 0], [0, 0, 2.16], shade(WOOD.raw, 1.04), 19, { bw: 0.2, gap: 0.03, th: 0.05, uneven: 0.02, ends: 3, edges: true, under: true, open: true });
  for (const z of [-1.0, 1.0]) {
    for (const sx of [-0.42, 0, 0.42]) baulk(m, [sx, 0.6, z], [sx * 1.04, 1.16, z * 1.06], 0.05, 0.05, WOOD.raw, { caps: 0, seed: 21 + sx });
    baulk(m, [-0.52, 1.18, z * 1.065], [0.52, 1.18, z * 1.065], 0.055, 0.075, shade(WOOD.raw, 1.1), { caps: 3, seed: 23 });
  }
  // the tongue, let down
  baulk(m, [0, 0.42, 1.0], [0.05, 0.05, 2.0], 0.06, 0.06, shade(WOOD.raw, 0.95), { caps: 2, seed: 25 });
  baulk(m, [-0.24, 0.06, 2.0], [0.34, 0.06, 2.0], 0.05, 0.05, IRON_DARK, { caps: 3, gloss: 0.3 });
  // a cabin trunk with its battens and corners, a hat box and a roll of blankets on it
  m.push().translate(0.02, 0.66, -0.36).rotate(0, 0.08, 0);
  slab(m, 0, 0.26, 0, 0.78, 0.52, 0.9, 0x5d3b28, 'xXYzZ', 0.12);
  for (const z of [-0.3, 0, 0.3]) slab(m, 0, 0.27, z, 0.81, 0.55, 0.06, WOOD.tan, 'xXYzZ');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) slab(m, sx * 0.375, 0.27, sz * 0.435, 0.07, 0.56, 0.07, IRON_DARK, 'xXYzZ', 0.4);
  slab(m, 0.4, 0.36, 0, 0.03, 0.1, 0.12, 0xb8893a, 'XyYzZ', 0.7);
  m.cyl(0.06, 0.55, 0.78, 0.22, 0.2, 0.2, 12, 0x6b4a52, 0.05);
  m.cyl(0.06, 0.72, 0.79, 0.22, 0.213, 0.213, 12, 0x82606a, 0.05);
  m.pop();
  m.rod([-0.34, 0.83, 0.52], [0.36, 0.83, 0.58], 0.16, 0.16, 10, 0x7c3a30, 0);
  for (const t of [-0.2, 0.22]) m.rod([t - 0.025, 0.83, 0.55], [t + 0.025, 0.83, 0.55], 0.168, 0.168, 10, 0x3a2418, 0);
}

/** The company's notice, framed in its green, on two posts under a little cap of boards; it faces +z. */
export function noticeBoard(d: Dresser, m: MeshBuilder): void {
  for (const sx of [-1, 1]) {
    baulk(m, [sx * 0.86, -0.02, 0], [sx * 0.86, 2.22, 0], 0.11, 0.11, GREEN, { seed: 4 + sx, up: [0, 0, 1], arris: true, caps: 2, k0: 0.7, k1: 1.08 });
    baulk(m, [sx * 0.86, 0.05, 0.02], [sx * 0.86, 0.5, -0.3], 0.06, 0.08, shade(GREEN, 0.8), { seed: 9, caps: 0 });
  }
  planks(m, [-0.82, 0.86, -0.02], [0, 1.12, 0], [1.64, 0, 0], shade(WOOD.raw, 0.6), 7, { bw: 0.19, th: 0.03, open: false });
  slab(m, 0, 1.42, 0.005, 1.66, 1.12, 0.024, shade(CREAM, 0.7), 'Z');
  d.sign(m, 'Stand Clear', 0, 1.42, 0.022, 1.5, 0.94, { bg: '#e6dcc4', ink: '#33302a', border: '#2f5a44', sub: 'Of the platform edge' });
  for (const [y, h] of [
    [0.89, 0.09],
    [1.95, 0.1],
  ] as const) baulk(m, [-0.86, y, 0.03], [0.86, y, 0.03], 0.09, h, shade(GREEN, 1.08), { seed: 12 + y, caps: 0 });
  // (two boards leaning together, their ends sawn)
  for (const s of [-1, 1] as const) {
    m.push().translate(0, 2.24, s * 0.115).rotate(s * 0.5, 0, 0);
    slab(m, 0, 0, 0, 2.06, 0.035, 0.29, shade(TIN_RED, s > 0 ? 1 : 0.86));
    m.pop();
  }
}

/** The house's frame: its floor 0.3 m up it, so the platform's boards run in at the door. */
const FL = 0.3;
const W = 11.5;
const H = 3.5;
/** The front porch's depth: its eave stops short of the lamps along the strip. */
const PORCH = 1.75;

/**
 * The station house, turned to face the line; (x, z) is the middle of its front
 * and `y` the level 0.3 m under the platform's boards. Its two front windows are
 * where rail-fixtures.ts boards them up and lights them again, its stove pipe
 * where reopened.ts smokes, and the bracket by the door where it hangs a lantern.
 */
export function stationHouse(d: Dresser, x: number, z: number, yaw: number, y: number): void {
  const pane = { k: 'win', w: 1.4, h: 1.45, y: 1.86 - 1.45 / 2 - FL, lit: 0 } as const;
  const side = { k: 'win', w: 1.1, h: 1.4, y: 0.86, lit: 2 } as const;
  house(d, x, z, yaw, {
    w: W,
    dep: 6.4,
    h: H,
    y,
    fl: FL,
    pitch: 0.6,
    style: 'clap',
    wall: CREAM,
    trim: GREEN,
    tin: true,
    paint: TIN_RED,
    door: shade(GREEN, 1.38),
    porch: PORCH,
    porchH: 2.6,
    onDeck: true,
    bays: 3,
    front: [{ ...pane, u: -3.16 }, { k: 'door', u: 0, over: true, lit: 1 }, { ...pane, u: 3.16 }],
    left: [{ ...side, u: 0 }],
    right: [{ ...side, u: 0 }],
    back: [{ ...side, u: -2.6, lit: 0 }],
    age: 0.3,
    flakes: 0.7,
    finish: 'scroll',
    seed: 31,
  });
  d.place(
    x,
    z,
    yaw,
    (m) => {
      // ---- the name over the porch, where a driver reads it from either bend
      const zs = PORCH + 0.36;
      const ys = 3.62;
      slab(m, 0, ys, zs - 0.04, 5.0, 0.86, 0.06, shade(WOOD.dark, 0.85));
      // Drip cap above the lettering, a narrow gilt line below. Leave
      // the original bracket and the two boarded bays for reopening.
      slab(m, 0, ys + 0.47, zs, 5.18, 0.07, 0.26, shade(GREEN, 1.4), 'xXYzZ');
      slab(m, 0, ys - 0.43, zs + 0.051, 4.88, 0.033, 0.035, 0xd9aa5d, 'yYZ', 0.45);
      for (const sign of [-1, 1]) {
        // The porch beam and the boards below the sills carry the same
        // two colours around the corner. Stop the boards short of the door.
        const run = (W / 2 - 0.75);
        const mid = sign * (0.75 + run / 2);
        slab(m, mid, FL + 0.34, 0.062, run, 0.59, 0.055, shade(GREEN, 0.75), 'xXYZ');
        slab(m, mid, FL + 0.64, 0.09, run, 0.066, 0.12, shade(GREEN, 1.36), 'xXyYZ');
        for (let j = 1; j < 6; j++) slab(m, sign * (0.75 + j * run / 6), FL + 0.34, 0.098, 0.044, 0.53, 0.017, GREEN, 'xXZ');
        slab(m, sign * W / 2, FL + 0.34, -3.2, 0.186, 0.59, 6.4, shade(GREEN, 0.75), 'xXYZ');
        slab(m, sign * W / 2, FL + 0.64, -3.2, 0.26, 0.066, 6.4, shade(GREEN, 1.36), 'xXyYZ');
      }
      // Standing seams follow the roof pitch. A dark fold and a narrow
      // sunward face make the red panels visible from across the cut.
      for (let j = -8; j <= 8; j++) {
        const x = j * 0.72;
        baulk(m, [x, 5.53, -3.2], [x, 3.535, 0.12], 0.046, 0.068, j % 2 ? 0x773328 : 0x652829, { seed: 94 + j, caps: 2 });
        baulk(m, [x, 3.52, 0], [x, 3.163, PORCH + 0.3], 0.043, 0.055, 0x753127, { seed: 137 + j, caps: 2 });
      }
      d.sign(m, 'Brasscap Halt', 0, ys, zs, 4.8, 0.72, { bg: '#e8dcc0', ink: '#2c2420', border: '#2f5a44', sub: 'Brasscap & Sorrow R.R.' });
      for (const s of [-1, 1]) {
        baulk(m, [-2.52, ys + s * 0.41, zs + 0.005], [2.52, ys + s * 0.41, zs + 0.005], 0.1, 0.08, GREEN, { seed: 40 + s, caps: 3 });
        baulk(m, [s * 2.48, ys - 0.45, zs + 0.005], [s * 2.48, ys + 0.45, zs + 0.005], 0.1, 0.1, shade(GREEN, 0.94), { seed: 43 + s, up: [0, 0, 1], caps: 3 });
        // held up from behind by two struts off the porch roof
        baulk(m, [s * 1.7, ys + 0.3, zs - 0.08], [s * 1.7, 3.3, 0.95], 0.06, 0.08, shade(GREEN, 0.75), { seed: 46 + s, caps: 0 });
      }
      // ---- an iron bracket by the door for the station's lantern
      slab(m, -1.2, 3.16, 0.03, 0.1, 0.2, 0.03, IRON_DARK, 'xXyYZ', 0.4);
      wire(m, [-1.2, 3.2, 0.04], [-1.2, 3.22, 0.27], 0.013, IRON_DARK, 0.4);
      wire(m, [-1.2, 3.08, 0.04], [-1.2, 3.21, 0.2], 0.01, IRON_DARK, 0.4);
      // ---- what the agent uses, along the front: the desk by the door with the freight book open under its lantern, the
      // count on the boards over it; the hours in their place; the fire buckets
      m.push().translate(-1.62, FL + 1.06, 0.045);
      wallShelf(m, 0, 0, 0.98, 0.34, shade(WOOD.dark, 1.15));
      tallyBook(m, 0.12, 0, 0.18, 0.12);
      lanternBody(m, -0.33, 0.14, 0.17, false, 0);
      m.pop();
      chalkTally(m, -2.06, FL + 1.74, 0.052, 27, 1.15);
      billsOnNail(m, -1.24, FL + 1.98, 0.045, 5, 4);
      fireBuckets(m, 4.62, FL + 1.72);
      billsOnNail(m, 2.05, FL + 1.72, 0.045, 9, 2);
      // ---- the stove pipe: out through a sheet of lead, a collar, a band, a hat on three legs
      const [px, pz] = [2.53, -3.84];
      const iron = mixCol(IRON_DARK, 0x5a4a44, 0.35);
      slab(m, px, 5.05, pz, 0.62, 0.16, 0.62, 0x6c6a6c, 'xXYzZ', 0.3);
      m.cyl(px, 4.9, 6.84, pz, 0.17, 0.165, 12, iron, 0.35);
      m.cyl(px, 5.1, 5.42, pz, 0.24, 0.2, 12, shade(iron, 0.85), 0.35);
      for (const by of [5.98, 6.76]) m.cyl(px, by, by + 0.07, pz, 0.19, 0.19, 12, shade(iron, 1.35), 0.45);
      for (let k = 0; k < 3; k++) {
        const a = k * 2.1 + 0.4;
        wire(m, [px + Math.cos(a) * 0.15, 6.8, pz + Math.sin(a) * 0.15], [px + Math.cos(a) * 0.2, 7.04, pz + Math.sin(a) * 0.2], 0.014, iron, 0.4);
        // and stayed to the roof against the canyon's wind
        const [sx, sz] = [px + Math.cos(a) * 1.1, pz + Math.sin(a) * 1.0];
        wire(m, [px + Math.cos(a) * 0.17, 6.0, pz + Math.sin(a) * 0.17], [sx, H + 3.2 * 0.6 + 0.03 - Math.abs(sz + 3.2) * 0.6, sz], 0.008, iron, 0.4);
      }
      m.cyl(px, 7.02, 7.17, pz, 0.3, 0.05, 12, shade(iron, 0.9), 0.35);
    },
    y,
  );
  const [lx, lz] = [1.42, 0.062];
  d.packs.pin('job-timetable', x + lx * Math.cos(yaw) + lz * Math.sin(yaw), y + FL + 1.62, z - lx * Math.sin(yaw) + lz * Math.cos(yaw), yaw, 0.46, -0.012);
}

/** The railroad's wire: a pole at the back corner of the yard, and the lead-in to the gable. */
export function stationWire(d: Dresser, m: MeshBuilder, f: Frame): void {
  const { floor: Y } = PLATFORM;
  const [px, pz] = [-14.95, 5.75];
  telegraphPole(m, px, pz, 0.35, Y);
  const x = f.x + px * Math.cos(f.yaw) + pz * Math.sin(f.yaw);
  const z = f.z - px * Math.sin(f.yaw) + pz * Math.cos(f.yaw);
  d.post(x, f.y + Y, z, 0.16, 7);
  // (into a pair of insulators under the peak of the gable)
  for (const s of [-1, 1]) {
    const e: V3 = [-11.5 + s * 0.22, Y - 0.3 + 4.72, 5.12];
    trod(m, [e[0], e[1] - 0.06, 4.94], [e[0], e[1] - 0.06, 5.14], 0.03, 0.03, WOOD.dark);
    m.taper(e[0], e[1] + 0.02, e[2], 0.07, 0.1, 0.07, 0.5, 0.5, 0x8fb0a4, 0.8);
    wire(m, [px + 0.55 * s, Y + 6.2, pz], [e[0], e[1] + 0.05, e[2]], 0.012, IRON_DARK, 0.3);
  }
}

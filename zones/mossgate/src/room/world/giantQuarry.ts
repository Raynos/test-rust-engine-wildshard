// The Hollowstone Quarry around the Unfinished Giant: the masons' things left
// on the pit floor (cut blocks in tiers, half-freed column drums, treadwheel
// cranes, a sledge on rollers, a roofless lodge, tally stones, a dry cistern,
// unlit lanterns) and the Quarry Run's furniture: the gangway up the ramp
// road's crest to the rope-lift deck over the drop, the counterweight bucket
// gantries on the west face, and pennants at every gate.
//
// The rope lift and the bucket are registered here (two-way rope, because
// the lift is also the way down into the pit for anyone not racing).
import { C } from '../art/kit.ts';
import type { PropSet } from '../art/kit.ts';
import { mulberry32 } from '../core/math.ts';
import { COURSES_AT } from '../game/data/population.ts';
import { RAILS, ZIPLINES } from '../game/data/rigs.ts';
import type { Rail, ZipLine } from '../game/data/rigs.ts';
import { bunting, C_BRACE, chiselLines, dimLantern, flight, hayCart, HS, kerb, liftGear, masonsMark, mossPatch, pennantPole, plankDeck, post, rope, ropeFence, sagRope } from './giantKit.ts';
import type { V3 } from './giantKit.ts';
import type { Heights } from './heights.ts';
import { fingerPost } from './dressing-props.ts';
import { P, QUARRY_RAMP } from './layout.ts';
import { COUNTRY_PAINT } from './posts.ts';

const QUARRY_MID = P.quarry_floor;

const r2 = (v: number) => Math.round(v * 100) / 100;
const unitXZ = (a: readonly number[], b: readonly number[]): [number, number] => { const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[2] - a[2]) / l]; };

// ------------------------------------------------------------------ the run's fixed points
// The gangway climbs the crest of the ramp road from just past the first gate,
// passes the second gate a metre or two above the rock, and ends on a deck
// cantilevered over the 95 m drop where the rope lift hangs.
const G0: V3 = [125.2, 256.05, -102.6];
const K: V3 = [147.6, 286.8, -131.5];
const GL = Math.hypot(K[0] - G0[0], K[2] - G0[2]);
const DX = (K[0] - G0[0]) / GL, DZ = (K[2] - G0[2]) / GL;
const along = (p: V3, d: number, y: number): V3 => [r2(p[0] + DX * d), y, r2(p[2] + DZ * d)];
/** the lift deck's walking surface */
export const LIFT_DECK_Y = 290.6;
const DECK_LEN = 4.4, DECK_HW = 2;
const D0 = along(K, 4.6, LIFT_DECK_Y);
/** where you stand on the deck to grab the rope, and where the rope ends (just past the deck's far edge) */
const LIFT_TOP_STAND = along(D0, DECK_LEN - 0.5, LIFT_DECK_Y);
const LIFT_TOP_FOOT = along(D0, DECK_LEN + 0.25, LIFT_DECK_Y);
const LIFT_FLOOR_Y = 191.95;
const LIFT_BOTTOM_FOOT = along(LIFT_TOP_FOOT, 9.3, LIFT_FLOOR_Y);
const HANG = 2.5;

export const QUARRY_LIFT: ZipLine = {
  id: 'quarryrun_lift',
  a: [LIFT_TOP_FOOT[0], LIFT_DECK_Y + HANG, LIFT_TOP_FOOT[2]],
  b: [LIFT_BOTTOM_FOOT[0], LIFT_FLOOR_Y + HANG, LIFT_BOTTOM_FOOT[2]],
  speed: 6, twoWay: true, label: 'Ride the rope lift',
};

// The bucket: board on the pit floor by the seventh gate, up the west face a
// couple of metres clear of the rock, then in under the jib onto the landing.
const BUCKET_TOP_Y = 252.2;
export const QUARRY_BUCKET: Rail = {
  id: 'quarryrun_bucket', kind: 'bucket',
  // spaced so the rail's spline never overshoots: short steps at the turns, longer up the face
  pts: [
    [117.4, 192.05, -117.2], [115.8, 192.6, -116.1], [114.9, 195, -115.6], [114.6, 199.5, -115.4], [114.6, 206, -115.4], [114.6, 214, -115.4],
    [114.6, 223, -115.4], [114.6, 232, -115.4], [114.6, 240, -115.4], [114.6, 246.5, -115.4], [114.5, 251, -115.35], [114.1, 253.2, -115.1],
    [112.3, 253.7, -113.85], [110.2, 253.7, -112.4], [108.1, 253.4, -110.95], [106.0, BUCKET_TOP_Y + 0.05, -109.6],
  ],
  speed: 6, sway: 0, label: 'Ride the bucket up',
};

if (!ZIPLINES.some((z) => z.id === QUARRY_LIFT.id)) ZIPLINES.push(QUARRY_LIFT);
if (!RAILS.some((r) => r.id === QUARRY_BUCKET.id)) RAILS.push(QUARRY_BUCKET);

/** What the course walks on, for tests and tools. */
export const QUARRY_RUN = {
  /** the plank run from the start up onto the gangway, the gangway, and the lift deck (feet y) */
  gangway: [G0, K, D0, LIFT_TOP_STAND] as V3[],
  startRamp: [121.6, -96.6] as [number, number],
  liftTop: LIFT_TOP_STAND, liftBottom: LIFT_BOTTOM_FOOT,
  bucketTop: [106.0, BUCKET_TOP_Y, -109.6] as V3,
  deckHalfWidth: DECK_HW,
  /**
   * The ramp road's causeway stands across the straight line from gate 6 to
   * gate 7 (262 m high on it), so the floor leg runs back round its tip, under
   * the rope lift: the line the pennants and the test assume.
   */
  roundTheTip: [[161.5, -122], [163, -141], [164, -150], [156, -153], [146, -147], [135, -139]] as [number, number][],
  /** the bucket landing's ramp down toward gate 9: top, foot (filled in when built) */
  bucketExit: [] as V3[],
};

// ------------------------------------------------------------------ build
export function dressQuarry(ps: PropSet, H: Heights): void {
  const g = (x: number, z: number) => H.h(x, z);
  runFurniture(ps, H);
  bucketGantries(ps, H);
  pennants(ps, H);

  // the masons' lodge and its tally stones, by the west wall
  ps.at(122, g(122, -150), -150, 0.35, 1, () => lodge(ps));
  ps.at(128.5, g(128.5, -156.5), -156.5, -0.5, 1, () => tallyStones(ps, 41));
  // treadwheel cranes: one by the south-west wall swung toward the Giant, one by the bucket face
  ps.at(132.9, g(132.9, -176.2), -176.2, 0.95, 1, () => crane(ps, 7));
  ps.at(127, g(127, -134), -134, -2.2, 1, () => crane(ps, 8));
  // cut blocks stacked in tiers, column drums half freed from the floor
  ps.at(111, g(111, -147), -147, 0.6, 1, () => blockTiers(ps, 51));
  ps.at(113.5, g(113.5, -138.5), -138.5, -0.2, 1, () => blockTiers(ps, 52));
  ps.at(117.5, g(117.5, -131), -131, 0.4, 1, () => drums(ps, 61));
  // a sledge on rollers hauling a block toward the palm, hay carts nearby
  ps.at(150, g(150, -158), -158, -1.1, 1, () => sledge(ps, 71));
  ps.at(134.5, g(134.5, -168.5), -168.5, 0.8, 1, () => hayCart(ps, 72));
  // the dried-up cistern
  ps.at(124, g(124, -164), -164, 0, 1, () => cistern(ps, 81));
  // spoil heaps by the east wall
  ps.at(187, g(187, -112), -112, 0, 1, () => spoil(ps, 4.2, 91));
  ps.at(189.5, g(189.5, -119.5), -119.5, 0, 1, () => spoil(ps, 3.4, 92));
  // lanterns with cold glass along the floor paths
  const lamps: [number, number, number][] = [[165, -141, 0.5], [176.5, -127, 2.6], [170, -100, -2.8], [141, -105, 1.4], [129, -125, -0.8], [152, -154.5, 2.2], [125.5, -145.5, 0.4], [130, -169, -1.2]];
  for (const [x, z, ry] of lamps) ps.at(x, g(x, z), z, ry, 1, () => dimLantern(ps, 2.9));
  // the way out of the pit, which goes south of the Giant's feet and round the north end of the stair tower: four
  // posts on it, each with the meadow's green on its tail (a playtester walked the floor's walls looking for the way
  // up, PLAYTHROUGH-R1.md, 37). Each stands two paces off the line the arrow leads along (vias.ts, PIT_FLOOR_WAY).
  const aim = (dx: number, dz: number) => Math.atan2(dx, dz);
  const wayPost = (x: number, z: number, tx: number, tz: number, seed: number) => ps.at(x, g(x, z), z, 0, 1, () => fingerPost(ps, [aim(tx - x, tz - z)], seed, [COUNTRY_PAINT.meadow]));
  wayPost(122, -114, 139.8, -142.2, 706);
  wayPost(187.5, -136.8, 199.1, -128.7, 708);
  wayPost(198.0, -127.0, 204.4, -138, 709);
  wayPost(205.0, -139.6, 207, -128, 707);
  // rope fences along the west rim either side of the bucket landing, and round the rim brazier
  ropeFence(ps, 98, -117.5, 106.5, -112.5, g);
  ropeFence(ps, 109.5, -111, 117, -107.5, g);
  ropeFence(ps, 104, -163, 116, -176, g);
  ropeFence(ps, 116, -176, 120, -188, g);
  // the ramp road down the south and east walls: a rope fence on its drop side, so it reads from the floor as a way
  // up and a rider on it keeps to it (it stops short of the rim and of the floor)
  // (the two long legs, down the south wall and down the east wall; not round the corner between them)
  const ramp = QUARRY_RAMP, n = ramp.pts.length;
  for (const [i, t0, cut] of [[n - 6, 6, 4], [n - 3, 4, 7]]) {
    const [ax, az] = ramp.pts[i], [bx, bz] = ramp.pts[i + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    // the side toward the middle of the floor
    const s = Math.sign(-uz * (QUARRY_MID[0] - ax) + ux * (QUARRY_MID[1] - az)) || 1, o = ramp.w + 0.9, t1 = L - cut;
    ropeFence(ps, ax + ux * t0 - uz * s * o, az + uz * t0 + ux * s * o, ax + ux * t1 - uz * s * o, az + uz * t1 + ux * s * o, g);
  }
}

// ------------------------------------------------------------------ the Quarry Run
function runFurniture(ps: PropSet, H: Heights): void {
  const g = (x: number, z: number) => H.h(x, z);
  const [sx, sz] = QUARRY_RUN.startRamp;
  const S0: V3 = [sx, r2(g(sx, sz) + 0.05), sz];
  const HW = 1.25;
  // from the start up the hump onto the gangway, then the gangway itself in two pitches
  flight(ps, S0, G0, HW, 'plank');
  flight(ps, G0, K, HW, 'plank');
  flight(ps, K, D0, HW, 'plank');
  for (const [a, b] of [[S0, G0], [G0, K], [K, D0]] as const) handRails(ps, a, b, HW, g);
  // trestles under the gangway wherever it stands clear of the rock
  const L = Math.hypot(K[0] - G0[0], K[2] - G0[2]);
  for (let d = 1.5; d < L; d += 3) {
    const t = d / L, y = G0[1] + (K[1] - G0[1]) * t, cx = G0[0] + DX * d, cz = G0[2] + DZ * d;
    for (const s of [-1, 1]) {
      const px = cx + DZ * s * (HW - 0.1), pz = cz - DX * s * (HW - 0.1), gy = g(px, pz);
      if (y - gy > 0.7) post(ps, px, pz, gy - 0.3, y - 0.35, 0.15);
    }
  }
  // the lift deck, cantilevered out over the drop on struts
  const yaw = Math.atan2(DX, DZ);
  ps.at(D0[0], LIFT_DECK_Y, D0[2], yaw, 1, () => {
    plankDeck(ps, -DECK_HW, DECK_HW, 0, DECK_LEN, 0, { along: 'x' });
    kerb(ps, -DECK_HW + 0.1, 0.4, -DECK_HW + 0.1, DECK_LEN - 0.1, 0, 'wood');
    kerb(ps, DECK_HW - 0.1, 0.4, DECK_HW - 0.1, DECK_LEN - 0.1, 0, 'wood');
    kerb(ps, -DECK_HW + 0.1, DECK_LEN - 0.1, -0.95, DECK_LEN - 0.1, 0, 'wood');
    kerb(ps, 0.95, DECK_LEN - 0.1, DECK_HW - 0.1, DECK_LEN - 0.1, 0, 'wood');
  });
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const deckPt = (lx: number, lz: number): [number, number] => [D0[0] + lx * cs + lz * sn, D0[2] - lx * sn + lz * cs];
  for (const lx of [-DECK_HW + 0.2, DECK_HW - 0.2]) {
    for (const lz of [0.2, 2.2]) {
      const [x, z] = deckPt(lx, lz), gy = g(x, z);
      if (LIFT_DECK_Y - gy > 0.6) post(ps, x, z, gy - 0.3, LIFT_DECK_Y - 0.3, 0.2);
    }
    // a strut from the deck's far corner back down to the face
    const [ex, ez] = deckPt(lx, DECK_LEN - 0.2), [fx, fz] = deckPt(lx, 2.4);
    ps.wood.limb(ex, LIFT_DECK_Y - 0.35, ez, fx, g(fx, fz) + 0.2, fz, 0.17, 0.2, 5, { color: C.timber, colorTop: C.timberLight });
  }
  liftGear(ps, LIFT_BOTTOM_FOOT, along(D0, DECK_LEN - 0.4, LIFT_DECK_Y), g(LIFT_BOTTOM_FOOT[0], LIFT_BOTTOM_FOOT[2]));
  // a landing stone at the foot of the lift, so the pit floor end reads as a stop
  const [bx, , bz] = LIFT_BOTTOM_FOOT;
  ps.stone.cyl(1.9, 2.1, 0.22, 9, [bx, g(bx, bz) - 0.08, bz], { color: HS.roughLo, colorTop: HS.mid, flat: true, lumpy: 0.04 });
}

/** Rope hand-rails on posts both sides of a walkway from a to b, with a waist-high collider. */
function handRails(ps: PropSet, a: V3, b: V3, hw: number, g: (x: number, z: number) => number): void {
  const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
  const n = Math.max(1, Math.round(L / 3));
  for (const s of [-1, 1]) {
    const ox = uz * s * (hw + 0.35), oz = -ux * s * (hw + 0.35);
    let prev: V3 | null = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = a[0] + dx * t + ox, z = a[2] + dz * t + oz, y = a[1] + (b[1] - a[1]) * t;
      ps.wood.limb(x, Math.min(y, g(x, z)) - 0.3, z, x, y + 1.1, z, 0.08, 0.07, 5, { color: C.timber, colorTop: C.timberLight });
      const top: V3 = [x, y + 1.0, z];
      if (prev) sagRope(ps, prev, top, 0.12);
      prev = top;
    }
    ps.ramp(a[0] + ox, a[1] + 1.05, a[2] + oz, b[0] + ox, b[1] + 1.05, b[2] + oz, 0.06, 1.3);
  }
}

/** The bucket's two gantries: a frame on the pit floor and a jib over the west rim. */
function bucketGantries(ps: PropSet, H: Heights): void {
  const g = (x: number, z: number) => H.h(x, z);
  const W = ps.wood, P = QUARRY_BUCKET.pts;
  // the jib runs from the rim out over the face to above the climb
  const rim: [number, number] = [107.4, -110.6];
  const over = P[10], last = P[P.length - 1], prev = P[P.length - 2];
  const jx = over[0] - rim[0], jz = over[2] - rim[1], jl = Math.hypot(jx, jz), ux = jx / jl, uz = jz / jl;
  const sx = -uz, sz = ux;
  const topY = 260.4;
  for (const s of [-1, 1]) {
    const px = rim[0] + sx * s * 1.8, pz = rim[1] + sz * s * 1.8, gy = g(px, pz);
    post(ps, px, pz, gy - 0.4, topY + 0.3, 0.26);
    // the jib beams, reaching out past the climb, and a tail with the counterweight
    W.limb(px - ux * 2, topY, pz - uz * 2, px + ux * (jl + 1.2), topY - 0.5, pz + uz * (jl + 1.2), 0.2, 0.16, 5, { color: C.timber, colorTop: C.timberLight });
    // braces from the post foot up under the jib
    W.limb(px - ux * 0.3, gy + 1, pz - uz * 0.3, px + ux * 3.5, topY - 0.4, pz + uz * 3.5, 0.12, 0.12, 4, { color: C_BRACE });
    ps.stone.box(0.9, 0.9, 0.9, [px - ux * 0.6, gy + 0.4, pz - uz * 0.6, 0, Math.atan2(ux, uz), 0], { color: HS.roughLo, colorTop: HS.mid, lumpy: 0.05 });
  }
  W.limb(rim[0] - sx * 2, topY + 0.1, rim[1] - sz * 2, rim[0] + sx * 2, topY + 0.1, rim[1] + sz * 2, 0.18, 0.18, 5, { color: C.timber });
  const tip: V3 = [over[0] + ux * 1.2, topY - 0.6, over[2] + uz * 1.2];
  W.limb(tip[0] - sx * 1.9, tip[1], tip[2] - sz * 1.9, tip[0] + sx * 1.9, tip[1], tip[2] + sz * 1.9, 0.14, 0.14, 4, { color: C.timber });
  // the counterweight: a lashed stone hanging from the jib's tail, well above heads
  const tail: V3 = [rim[0] - ux * 2, topY - 0.2, rim[1] - uz * 2];
  rope(ps, tail, [tail[0], tail[1] - 2.6, tail[2]], 0.05);
  ps.stone.box(1.2, 1.1, 1.2, [tail[0], tail[1] - 3.2, tail[2]], { color: HS.lo, colorTop: HS.hi, lumpy: 0.08 });
  // a guide rope down the face from the jib's tip to the floor frame, clear of the bucket
  const foot = P[3];
  rope(ps, [tip[0] + sx * 1.6, tip[1] - 0.2, tip[2] + sz * 1.6], [foot[0] + sx * 1.6, g(foot[0], foot[2]) + 6, foot[2] + sz * 1.6], 0.045);
  // the floor frame: two posts either side of the climb with a pulley block, a coil of rope, ballast stones
  for (const s of [-1, 1]) post(ps, foot[0] + sx * s * 1.6, foot[2] + sz * s * 1.6, g(foot[0], foot[2]) - 0.3, g(foot[0], foot[2]) + 6.4, 0.22);
  const fy = g(foot[0], foot[2]);
  W.cyl(0.45, 0.45, 0.18, 10, [foot[0] + sx * 1.6, fy + 5.6, foot[2] + sz * 1.6, Math.PI / 2, Math.atan2(sx, sz), 0], { color: C_BRACE, flat: true });
  for (let i = 0; i < 4; i++) W.cyl(0.55 - i * 0.03, 0.55 - i * 0.03, 0.1, 10, [P[0][0] + 2.2, g(P[0][0] + 2.2, P[0][2] - 1.6) + i * 0.1, P[0][2] - 1.6], { color: C.rope, colorTop: 0xd3b985, flat: true });
  ps.at(P[0][0] - 1.9, g(P[0][0] - 1.9, P[0][2] + 1.2), P[0][2] + 1.2, 0.4, 1, () => mossPatch(ps, 1, 3, 77, 0.2));
  // the top landing: a deck on the rim with a short ramp down to the eighth gate
  const T = QUARRY_RUN.bucketTop, yawT = Math.atan2(last[0] - prev[0], last[2] - prev[2]);
  ps.at(T[0], T[1], T[2], yawT, 1, () => {
    plankDeck(ps, -1.8, 1.8, -1.8, 1.6, 0, { along: 'x' });
    kerb(ps, -1.7, -1.7, -1.7, 1.5, 0, 'wood');
  });
  // off the side toward the ninth gate, down a short ramp
  const rx = Math.cos(yawT), rz = -Math.sin(yawT);
  const ex = T[0] + 3.8 * rx, ez = T[2] + 3.8 * rz;
  const top: V3 = [r2(T[0] + 1.6 * rx), T[1], r2(T[2] + 1.6 * rz)], exit: V3 = [r2(ex), r2(g(ex, ez) + 0.02), r2(ez)];
  QUARRY_RUN.bucketExit = [top, exit];
  flight(ps, top, exit, 1.2, 'plank', { kerbs: false });
}

/** Pennants either side of every gate, with bunting across the way. */
function pennants(ps: PropSet, H: Heights): void {
  const c = COURSES_AT.quarryrun;
  if (!c) return;
  const g = (x: number, z: number) => H.h(x, z);
  const cols = [C.cloth, C.clothGold, C.clothBlue, C.clothGreen];
  const walk = [G0, K, D0];
  // the height the runner's feet are at, near a gate on the gangway
  const pathY = (x: number, z: number): number | null => {
    let best: number | null = null, bd = 2.5;
    for (let i = 0; i < walk.length - 1; i++) {
      const a = walk[i], b = walk[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / L2));
      const d = Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z);
      if (d < bd) { bd = d; best = a[1] + (b[1] - a[1]) * t; }
    }
    return best;
  };
  // where the runner comes from and goes to at each gate (the rope lift and the bucket break the line)
  const xz = (p: readonly number[]) => ({ x: p[0], z: p[2] });
  const tip = QUARRY_RUN.roundTheTip, T = QUARRY_RUN.bucketTop;
  const from: Record<number, { x: number; z: number }> = {
    0: { x: c.start[0], z: c.start[1] }, 2: xz(LIFT_BOTTOM_FOOT), 6: { x: tip[tip.length - 1][0], z: tip[tip.length - 1][1] }, 7: xz(T), 8: xz(T),
  };
  const to: Record<number, { x: number; z: number }> = {
    1: xz(D0), 5: { x: tip[0][0], z: tip[0][1] }, 6: xz(QUARRY_BUCKET.pts[0]), [c.gates.length - 1]: { x: c.start[0], z: c.start[1] },
  };
  // the eighth gate is passed on the bucket landing itself: its poles straddle the landing's front edge
  const P = QUARRY_BUCKET.pts, a = P[P.length - 2], b = P[P.length - 1];
  const [fx, fz] = unitXZ(a, b);
  const poles: Record<number, [number, number][]> = { 7: [-1, 1].map((s) => [T[0] + fx * 1.9 + fz * s * 2.2, T[2] + fz * 1.9 - fx * s * 2.2] as [number, number]) };
  const unit = (a: { x: number; z: number }, b: { x: number; z: number }) => { const l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(b.x - a.x) / l, (b.z - a.z) / l]; };
  c.gates.forEach((q, i) => {
    const prev = from[i] ?? c.gates[i - 1], next = to[i] ?? c.gates[i + 1];
    const [ix, iz] = unit(prev, q), [ox, oz] = unit(q, next);
    let dx = ix + ox, dz = iz + oz;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const px = -dz, pz = dx;
    const onWalk = pathY(q.x, q.z);
    const gy = g(q.x, q.z), feet = onWalk ?? gy;
    const top = feet + 4.4;
    const ends: V3[] = [];
    for (const s of [-1, 1]) {
      let off = onWalk !== null ? 1.75 : 3;
      let x = q.x + px * s * off, z = q.z + pz * s * off;
      if (onWalk === null && Math.abs(g(x, z) - gy) > 1.5) { off = 1.9; x = q.x + px * s * off; z = q.z + pz * s * off; }
      const fixed = poles[i]?.[(s + 1) / 2];
      if (fixed) [x, z] = fixed;
      const base = onWalk !== null ? feet - 0.3 : g(x, z);
      ps.at(x, base, z, Math.atan2(dx, dz) + (s < 0 ? Math.PI : 0), 1, () => pennantPole(ps, top - base, cols[(i + (s > 0 ? 1 : 0)) % cols.length], i * 2 + s + 3));
      ends.push([x, top - 0.35, z]);
    }
    bunting(ps, ends[0], ends[1], cols, 0.45);
  });
}

// ------------------------------------------------------------------ the masons' things
const stoneO = (seed: number, lumpy = 0.06) => ({ color: HS.lo, colorTop: HS.hi, lumpy, seed, speckle: 0.05 });

/** A roofless masons' lodge: low rubble walls, benches, a tool rack and a banker stone with a little carved head. */
function lodge(ps: PropSet): void {
  const S = ps.stone, W = ps.wood;
  const w = 9, d = 6.5, t = 0.7, h = 2.1;
  const wall = (x: number, z: number, len: number, alongX: boolean, hh: number, seed: number) => {
    S.box(alongX ? len : t, hh + 0.5, alongX ? t : len, [x, hh / 2 - 0.25, z], { color: HS.roughLo, colorTop: HS.mid, lumpy: 0.12, seed, speckle: 0.06 });
    // a coping of dressed stones along the top, gaps where it was robbed
    const n = Math.floor(len / 1.2), r = mulberry32(seed);
    for (let i = 0; i < n; i++) {
      if (r() < 0.25) continue;
      const o = -len / 2 + (i + 0.5) * (len / n);
      S.box(alongX ? len / n - 0.08 : t + 0.1, 0.26, alongX ? t + 0.1 : len / n - 0.08, [x + (alongX ? o : 0), hh + 0.12, z + (alongX ? 0 : o)], stoneO(seed + i, 0.03));
    }
    ps.box(x, hh / 2, z, alongX ? len / 2 : t / 2, hh / 2 + 0.12, alongX ? t / 2 : len / 2);
  };
  wall(0, -d / 2, w, true, h, 1);
  wall(-w / 2, 0, d, false, h * 0.85, 2);
  wall(w / 2, 0, d, false, h * 0.7, 3);
  // the front wall has a doorway
  wall(-w / 4 - 0.6, d / 2, w / 2 - 1.2, true, h * 0.6, 4);
  wall(w / 4 + 0.6, d / 2, w / 2 - 1.2, true, h * 0.75, 5);
  for (const [x, z] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-1.1, d / 2], [1.1, d / 2]] as const) S.box(1, h + 0.9, 1, [x, (h + 0.9) / 2 - 0.3, z], stoneO(7 + x, 0.08));
  // benches along the back wall, a tool rack, chisels and mallets
  for (const bx of [-2.4, 1.6]) {
    W.box(2.6, 0.12, 0.6, [bx, 0.55, -d / 2 + 0.85], { color: C.plank, colorTop: C.plankLight });
    for (const s of [-1, 1]) W.box(0.12, 0.55, 0.5, [bx + s * 1.1, 0.27, -d / 2 + 0.85], { color: C.timber });
    ps.box(bx, 0.3, -d / 2 + 0.85, 1.3, 0.3, 0.3);
  }
  W.limb(-w / 2 + 0.6, 0, -1.2, -w / 2 + 0.6, 1.9, -1.2, 0.07, 0.06, 4, { color: C.timber });
  W.limb(-w / 2 + 0.6, 0, 1.2, -w / 2 + 0.6, 1.9, 1.2, 0.07, 0.06, 4, { color: C.timber });
  W.limb(-w / 2 + 0.6, 1.75, -1.3, -w / 2 + 0.6, 1.75, 1.3, 0.05, 0.05, 4, { color: C.timberLight });
  for (let i = 0; i < 5; i++) {
    const z = -1 + i * 0.5;
    W.limb(-w / 2 + 0.66, 1.75, z, -w / 2 + 0.7, 0.9, z, 0.025, 0.02, 4, { color: 0x7a5a3c });
    if (i % 2) W.box(0.18, 0.22, 0.3, [-w / 2 + 0.7, 0.85, z], { color: 0x8a6a46 }); else W.cone(0.04, 0.2, 4, [-w / 2 + 0.7, 0.72, z], { color: C.iron });
  }
  // a banker stone with a small practice head (a mason trying out the Giant's face)
  S.box(1.3, 0.9, 1.3, [1.5, 0.45, 0.6], stoneO(11));
  S.ico(0.42, 1, [1.5, 1.35, 0.6, 0, 0.6, 0, 1, 1.1, 1], { color: HS.mid, colorTop: HS.hi, flat: true });
  S.box(0.5, 0.06, 0.06, [1.5 + Math.sin(0.6) * 0.38, 1.38, 0.6 + Math.cos(0.6) * 0.38, 0, 0.6, 0], { color: HS.dark });
  W.box(0.14, 0.14, 0.4, [1.0, 0.95, 0.2, 0, 0.5, 0], { color: 0x8a6a46 });
  ps.box(1.5, 0.6, 0.6, 0.65, 0.6, 0.65);
  // a water butt and a stack of templates by the door
  W.cyl(0.42, 0.38, 0.95, 9, [3.4, 0, 1.9], { color: 0x6e5236, colorTop: C.plank, flat: true });
  ps.cyl(3.4, 0.48, 1.9, 0.45, 0.48);
  for (let i = 0; i < 4; i++) W.box(1.4, 0.05, 0.6 - i * 0.1, [-2.6, 0.1 + i * 0.06, 1.6, 0, i * 0.2, 0], { color: i % 2 ? C.plank : C.plankLight });
}

/** A row of tally stones scored with the day's count. */
function tallyStones(ps: PropSet, seed: number): void {
  const r = mulberry32(seed);
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 1.1, hh = 1.3 + r() * 0.5;
    ps.at(x, 0, r() * 0.3, (r() - 0.5) * 0.2, 1, () => {
      ps.stone.box(0.7, hh, 0.3, [0, hh / 2 - 0.15, 0, 0, 0, (r() - 0.5) * 0.08], stoneO(seed + i, 0.04));
      const n = 3 + Math.floor(r() * 6);
      for (let k = 0; k < n; k++) {
        const g = Math.floor(k / 5), m = k % 5;
        if (m === 4) ps.stone.box(0.55, 0.05, 0.04, [0, hh - 0.45 - g * 0.5, 0.16, 0, 0, 0.5], { color: HS.chisel });
        else ps.stone.box(0.04, 0.32, 0.04, [-0.18 + m * 0.12, hh - 0.45 - g * 0.5, 0.16], { color: HS.chisel });
      }
      ps.box(0, hh / 2, 0, 0.36, hh / 2, 0.17);
    });
  }
}

/** A treadwheel crane: a base frame, a great wheel, a leaning mast and a jib with a block hanging from it. */
function crane(ps: PropSet, seed: number): void {
  const W = ps.wood, r = mulberry32(seed);
  // base
  for (const s of [-1, 1]) W.box(0.35, 0.35, 4.2, [s * 1.4, 0.17, 0], { color: C.timber, colorTop: C.timberLight });
  for (const z of [-1.8, 0, 1.8]) W.box(3.2, 0.3, 0.3, [0, 0.4, z], { color: C.timber });
  ps.box(0, 0.35, 0, 1.6, 0.35, 2.1);
  // the treadwheel, on its side along x
  const R = 2.3, cx = 0, cy = R + 0.55, cz = 0.4;
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    for (const s of [-0.55, 0.55]) W.limb(cx + s, cy + Math.cos(a0) * R, cz + Math.sin(a0) * R, cx + s, cy + Math.cos(a1) * R, cz + Math.sin(a1) * R, 0.09, 0.09, 4, { color: C.timberLight });
    W.box(1.2, 0.08, 0.35, [cx, cy + Math.cos(a0 + 0.22) * (R - 0.05), cz + Math.sin(a0 + 0.22) * (R - 0.05), -a0 - 0.22, 0, 0], { color: C.plank });
    if (i % 2 === 0) for (const s of [-0.55, 0.55]) W.limb(cx + s, cy, cz, cx + s, cy + Math.cos(a0) * R, cz + Math.sin(a0) * R, 0.05, 0.05, 4, { color: C.timber });
  }
  W.limb(cx - 1.3, cy, cz, cx + 1.3, cy, cz, 0.16, 0.16, 6, { color: C_BRACE });
  for (const s of [-1, 1]) W.limb(s * 1.3, 0.5, cz - 1.2, s * 1.3, cy + 0.2, cz, 0.12, 0.1, 4, { color: C.timber });
  for (const s of [-1, 1]) W.limb(s * 1.3, 0.5, cz + 1.2, s * 1.3, cy + 0.2, cz, 0.12, 0.1, 4, { color: C.timber });
  ps.box(cx, cy, cz, 0.7, R, R);
  // the mast and jib, leaning out toward +z
  const mt: V3 = [0, 9.2, -1.4];
  for (const s of [-1, 1]) W.limb(s * 1.2, 0.5, -1.9, mt[0] + s * 0.2, mt[1], mt[2], 0.18, 0.13, 5, { color: C.timber, colorTop: C.timberLight });
  const tip: V3 = [0, 10.6, 6.2];
  W.limb(mt[0], mt[1] - 0.4, mt[2], tip[0], tip[1], tip[2], 0.17, 0.12, 5, { color: C.timber, colorTop: C.timberLight });
  W.limb(0, 1, -1.9, 0, mt[1] - 3, mt[2] + 2.5, 0.1, 0.1, 4, { color: C_BRACE });
  rope(ps, [0, mt[1] - 0.2, mt[2]], tip, 0.04);
  rope(ps, tip, [0, cy, cz], 0.04);
  // the hook and a block in its rope cradle, a metre off the ground
  const hy = 2.6 + r() * 1.2;
  rope(ps, tip, [0, hy + 1.4, tip[2]], 0.045);
  ps.at(0, hy, tip[2], r(), 1, () => {
    ps.stone.box(1.6, 1.1, 1.1, [0, 0, 0], stoneO(seed * 3));
    for (const s of [-1, 1]) rope(ps, [s * 0.5, -0.56, 0.56], [0, 1.4, 0], 0.035);
    ps.at(0, 0, 0.56, 0, 0.35, () => masonsMark(ps, seed));
  });
  ps.box(0, hy, tip[2], 0.8, 0.55, 0.55);
}

/** Cut blocks stacked in three tiers, the way the masons left them for the sledges. */
function blockTiers(ps: PropSet, seed: number): void {
  const r = mulberry32(seed);
  const bw = 1.9, bh = 1.05, bd = 1.3;
  const tiers: [number, number][] = [[3, 2], [2, 2], [1, 1]];
  tiers.forEach(([nx, nz], ty) => {
    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < nz; iz++) {
        if (ty === 0 && ix === 2 && iz === 1) continue; // one already taken
        const x = (ix - (nx - 1) / 2) * (bw + 0.08) + (r() - 0.5) * 0.15;
        const z = (iz - (nz - 1) / 2) * (bd + 0.08) + (r() - 0.5) * 0.15;
        const y = bh / 2 + ty * bh, ry = (r() - 0.5) * 0.08;
        ps.stone.box(bw, bh, bd, [x, y, z, 0, ry, 0], stoneO(seed * 10 + ty * 7 + ix * 3 + iz, 0.04));
        if (r() > 0.6) ps.at(x, y, z + bd / 2 + 0.01, 0, 0.3, () => masonsMark(ps, ix + iz + ty));
        ps.box(x, y, z, bw / 2, bh / 2, bd / 2, ry);
      }
    }
  });
  // a wedge and a lever left against the stack
  ps.wood.limb(3.4, 0, 1.6, 2.2, 1.4, 0.9, 0.07, 0.06, 4, { color: C.timberLight });
  ps.at(-2.8, 0, 1.4, 0.8, 1, () => mossPatch(ps, 0.9, 3, seed, 0.2));
}

/** Column drums: two dressed and standing, one rolled on its side, one still half in the floor. */
function drums(ps: PropSet, seed: number): void {
  const S = ps.stone;
  const drumO = (s: number) => ({ color: HS.lo, colorTop: HS.hi, flat: true, lumpy: 0.03, seed: s, speckle: 0.04 });
  S.cyl(1.1, 1.1, 1.3, 12, [0, 0, 0], drumO(seed));
  ps.cyl(0, 0.65, 0, 1.1, 0.65);
  S.cyl(1.05, 1.05, 1.2, 12, [2.6, 0, 0.6], drumO(seed + 1));
  S.cyl(1.0, 1.0, 1.1, 12, [2.6, 1.2, 0.6], drumO(seed + 2));
  ps.cyl(2.6, 1.15, 0.6, 1.05, 1.15);
  // on its side, chocked
  S.cyl(1.05, 1.05, 1.3, 12, [-2.9, 1.05, 1.2, 0, 0, Math.PI / 2], drumO(seed + 3));
  for (const s of [-1, 1]) ps.wood.box(0.3, 0.25, 0.4, [-3.5, 0.12, 1.2 + s * 1.05], { color: C.timber });
  ps.box(-3.55, 1.05, 1.2, 0.65, 1.05, 1.05);
  // half freed: a drum standing in a channel cut round it in the floor's rough block
  S.box(4.2, 0.7, 3.6, [0.6, 0.2, -3.6], { color: HS.roughLo, colorTop: HS.roughHi, lumpy: 0.1, seed: seed + 4 });
  S.cyl(1.1, 1.1, 0.9, 12, [0.6, 0.2, -3.6], drumO(seed + 5));
  S.cyl(1.35, 1.35, 0.05, 12, [0.6, 0.53, -3.6], { color: HS.chisel });
  ps.at(0.6, 0.35, -1.79, 0, 1, () => chiselLines(ps, 3.6, 0.6, 0.25, 0.05, seed));
  ps.box(0.6, 0.55, -3.6, 2.1, 0.55, 1.8);
}

/** A stone sledge on rollers, a block lashed to it, and spare rollers in a row. */
function sledge(ps: PropSet, seed: number): void {
  const W = ps.wood;
  for (const s of [-1, 1]) W.box(0.32, 0.4, 4.8, [s * 1.0, 0.62, 0, 0.0, 0, 0], { color: C.timber, colorTop: C.timberLight });
  for (const s of [-1, 1]) W.limb(s * 1.0, 0.6, 2.4, s * 1.0, 0.95, 2.9, 0.18, 0.12, 5, { color: C.timber }); // curled runner tips
  for (let i = 0; i < 6; i++) W.box(2.4, 0.12, 0.42, [0, 0.88, -2 + i * 0.8], { color: i % 2 ? C.plank : C.plankLight });
  ps.stone.box(2.0, 1.4, 2.6, [0, 1.65, -0.3, 0, 0.04, 0], stoneO(seed));
  for (const z of [-1, 0.4]) for (const s of [-1, 1]) rope(ps, [s * 1.05, 0.9, z], [s * 0.6, 2.38, z], 0.04);
  for (const z of [-1, 0.4]) rope(ps, [-0.6, 2.38, z], [0.6, 2.38, z], 0.04);
  // rollers under and ahead
  for (const z of [-1.8, 0.2, 2.2, 4.2, 5.8]) W.limb(-1.4, 0.22, z, 1.4, 0.22, z, 0.22, 0.22, 7, { color: 0x7a5a3c, colorTop: 0x93704a });
  // a pull rope out toward the Giant
  sagRope(ps, [0, 0.95, 2.9], [0.4, 0.15, 8.5], 0.1, 0.05);
  ps.box(0, 1.1, -0.2, 1.2, 1.1, 2.4);
}

/** A dried-up cistern: a ring of dressed blocks round a cracked, dusty floor, one block missing for a step. */
function cistern(ps: PropSet, seed: number): void {
  const r = mulberry32(seed);
  const R = 4, n = 16;
  for (let i = 0; i < n; i++) {
    if (i === 3) continue; // the gap you step through
    const a = (i / n) * Math.PI * 2, x = Math.cos(a) * R, z = Math.sin(a) * R, ry = -a + Math.PI / 2;
    const hh = 0.85 + r() * 0.15;
    ps.stone.box(1.6, hh, 0.7, [x, hh / 2 - 0.1, z, 0, ry, 0], stoneO(seed + i, 0.05));
    ps.box(x, hh / 2, z, 0.8, hh / 2, 0.35, ry);
  }
  // dry floor: pale dust with dark cracks and a few weeds
  ps.stone.cyl(R - 0.3, R - 0.3, 0.06, 16, [0, -0.02, 0], { color: 0xb8ab8e, colorTop: 0xd2c6a6 });
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2, d = r() * 2.4, l = 0.8 + r() * 1.4;
    ps.stone.box(0.06, 0.03, l, [Math.cos(a) * d, 0.05, Math.sin(a) * d, 0, r() * 3, 0], { color: HS.dark });
  }
  for (let i = 0; i < 6; i++) {
    const a = r() * Math.PI * 2, d = R - 0.7;
    ps.leaf.cone(0.18, 0.6, 4, [Math.cos(a) * d, 0, Math.sin(a) * d, 0, r() * 3, 0.2], { color: 0x8c9a4a, colorTop: 0xc8c070, sway: [0, 0.5] });
  }
  // the old pump post and a bucket left on the rim
  ps.wood.limb(-R - 0.9, 0, 0.6, -R - 0.9, 2.3, 0.6, 0.14, 0.12, 5, { color: C.timber, colorTop: C.timberLight });
  ps.wood.limb(-R - 0.9, 2.1, 0.6, -R + 0.6, 2.4, 0.6, 0.07, 0.06, 4, { color: C.timberLight });
  ps.wood.cyl(0.26, 0.22, 0.4, 8, [-R + 0.2, 0.86, -1.6], { color: 0x6e5236, colorTop: C.plank, flat: true });
  ps.cyl(-R - 0.9, 1.15, 0.6, 0.16, 1.15);
}

/** A heap of masons' spoil: rubble and chippings. */
function spoil(ps: PropSet, rad: number, seed: number): void {
  const r = mulberry32(seed);
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad * 0.8, s = 0.4 + r() * 0.8;
    const y = Math.max(0, rad * 0.45 * (1 - d / rad));
    ps.stone.ico(s, 0, [Math.cos(a) * d, y, Math.sin(a) * d, r(), r() * 3, r()], { color: HS.rubble, colorTop: HS.roughHi, flat: true, seed: seed + i });
  }
  ps.stone.ico(rad * 0.62, 1, [0, -rad * 0.22, 0, 0, r() * 3, 0, 1, 0.55, 1], { color: HS.rubble, colorTop: HS.roughHi, flat: true, lumpy: 0.25, seed });
  ps.cyl(0, rad * 0.15, 0, rad * 0.55, rad * 0.15);
}

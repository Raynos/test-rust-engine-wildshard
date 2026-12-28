// The guard along a deadly drop (rails-data.ts) as one solid box: a thin wall
// standing on the line from a to b, sunk a little into the ground and as high
// as a hip. Pure numbers, so the dresser, the test and any tool agree on it.
//
// High enough to stop a walk: the drifter's autostep takes 0.46 m and the
// horse's 0.5 m, so a 1.05 m guard stops both at any pace. Low enough to
// vault on purpose: a standing jump lifts the drifter's feet 1.52 m
// (8.9 m/s against 26 m/s/s) and the horse's 1.43 m, so either can clear it
// with the jump button, as they can a fence. It collides as GROUP.RAIL: it
// stops the body (drifter and horse), never the camera or a bullet.

import type { RailSegment } from './rails-data.ts';

export const GUARD = {
  /** Top of the guard over the line between its ends (m). */
  height: 1.05,
  /** How far it goes down into the ground under the line, so no capsule slips under a dip. */
  sink: 0.45,
  /** Thickness (m). */
  thick: 0.2,
  /** Extra length at each end so neighbours overlap and leave no crack. */
  over: 0.1,
} as const;

/**
 * Guards of the scan that are not built: on the stair to the drain level it laid them a foot and more inside the
 * edge of the steps, where they took half the lane and were a step up over the stair's own rail (mines-north.ts
 * `flight`, 'held'). They stay in rails-data.ts, which the bake reads.
 */
const DRAIN_STAIR = [127, 128, 131, 133, 134, 135, 136, 137, 140, 141, 142, 143, 144].map((n) => `sorrow-${n}`);
/**
 * And on the draw road's west end, along the bank over the Draw: the scan took the middle of the bank for its rim, and
 * its rocks lay over the road, so that neither the drifter nor the mare got along it. The road goes there on a timber
 * shelf now, with a rail of its own (places/crossings.ts `drawShelf`).
 */
const DRAW_ROAD = [18, 19, 20, 24, 25, 26, 27, 28, 29, 33, 35, 36, 37, 38].map((n) => `draw-${n}`);
export const UNBUILT: ReadonlySet<string> = new Set([...DRAIN_STAIR, ...DRAW_ROAD]);

/**
 * The decks of the bridges on the rims (places/crossings.ts has them): the line down the middle from end to end, half
 * the width a body goes on, and the height. A scan of the rim, or a hand that rails it, sees an edge there and lays its
 * guard over the planks: hand-draw-13 and -14 shut the coach bridge at Boot Hill's end to all who did not jump.
 */
export const DECKS: readonly { id: string; a: readonly [number, number]; b: readonly [number, number]; half: number; y: number }[] = [
  // (from the foot of its ramp to the end of its apron)
  { id: 'coach', a: [149.61, 122.39], b: [95.23, 176.77], half: 2.25, y: 251 },
  { id: 'gulch', a: [381.49, 410.75], b: [432.69, 381.22], half: 0.7, y: 251 },
  // (from before its north portal to past the south one, where hand-lazy_k-4 and -5 shut the only way to the ranch)
  { id: 'longrope', a: [375.27, 76.02], b: [437.42, 228.44], half: 0.8, y: 250 },
];

/** What is built of a guard: all of it, the longer piece that is left beside a bridge's deck, or nothing (null). */
export function clearOfDecks<T extends { a: readonly number[]; b: readonly number[] }>(s: T): T | null {
  for (const k of DECKS) {
    if (Math.abs((s.a[1]! + s.b[1]!) / 2 - k.y) > 4) continue;
    const len = Math.hypot(k.b[0] - k.a[0], k.b[1] - k.a[1]);
    const ux = (k.b[0] - k.a[0]) / len;
    const uz = (k.b[1] - k.a[1]) / len;
    const on = (p: readonly number[]): [number, number] => [(p[0]! - k.a[0]) * ux + (p[2]! - k.a[1]) * uz, (p[2]! - k.a[1]) * ux - (p[0]! - k.a[0]) * uz];
    const [l0, w0] = on(s.a);
    const [l1, w1] = on(s.b);
    // the part of it, 0 to 1, that is over the deck
    let t0 = 0;
    let t1 = 1;
    for (const [p, q, lo, hi] of [[l0, l1, 0, len], [w0, w1, -k.half, k.half]] as const) {
      if (Math.abs(q - p) < 1e-6) {
        if (p <= lo || p >= hi) t1 = -1;
        continue;
      }
      const u = (lo - p) / (q - p);
      const v = (hi - p) / (q - p);
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
    }
    if (t1 - t0 < 1e-3) continue;
    const run = Math.hypot(s.b[0]! - s.a[0]!, s.b[2]! - s.a[2]!);
    if (Math.max(t0, 1 - t1) * run < 0.5) return null;
    const at = (t: number): number[] => s.a.map((v, i) => v + (s.b[i]! - v) * t);
    return t0 > 1 - t1 ? { ...s, b: at(t0) } : { ...s, a: at(t1) };
  }
  return s;
}

export interface GuardBox {
  center: [number, number, number];
  half: [number, number, number];
  /** Rotation as a quaternion [x, y, z, w]: yaw along the segment, pitched to its slope. */
  quat: [number, number, number, number];
}

/** The box of a guard from a to b (feet height at each end). */
export function guardBox(a: readonly number[], b: readonly number[]): GuardBox {
  const dx = b[0]! - a[0]!;
  const dy = b[1]! - a[1]!;
  const dz = b[2]! - a[2]!;
  const run = Math.hypot(dx, dz);
  const len = Math.hypot(run, dy);
  const yaw = Math.atan2(dx, dz);
  const pitch = -Math.atan2(dy, run);
  // YXZ: yaw about y, then pitch about the rotated x
  const sy = Math.sin(yaw / 2);
  const cy = Math.cos(yaw / 2);
  const sx = Math.sin(pitch / 2);
  const cx = Math.cos(pitch / 2);
  const quat: [number, number, number, number] = [cy * sx, sy * cx, -sy * sx, cy * cx];
  // the box's own up, to stand it on the line
  const [qx, qy, qz, qw] = quat;
  const ux = 2 * (qx * qy - qw * qz);
  const uy = 1 - 2 * (qx * qx + qz * qz);
  const uz = 2 * (qy * qz + qw * qx);
  const lift = (GUARD.height - GUARD.sink) / 2;
  return {
    center: [(a[0]! + b[0]!) / 2 + ux * lift, (a[1]! + b[1]!) / 2 + uy * lift, (a[2]! + b[2]!) / 2 + uz * lift],
    half: [GUARD.thick / 2, (GUARD.height + GUARD.sink) / 2, len / 2 + GUARD.over],
    quat,
  };
}

/**
 * The solid of a guard from a to b: a box, or for a steep one a hull. A box tilted to a steep line leans: its top ends
 * short of the upper post by height x sin(slope), and there one walked up and over (perdition-28, 41 degrees, 0.7 m
 * open: a 100 m fall). So one that would lean past its overlap has upright ends: `points` (x, y, z in turn, metres
 * about `center`), a hip over the line all the way along it.
 */
export type GuardSolid = GuardBox & { points?: Float32Array };
export function guardSolid(a: readonly number[], b: readonly number[]): GuardSolid {
  const dx = b[0]! - a[0]!;
  const dy = b[1]! - a[1]!;
  const dz = b[2]! - a[2]!;
  const run = Math.hypot(dx, dz);
  const box = guardBox(a, b);
  if ((GUARD.height * Math.abs(dy)) / (Math.hypot(run, dy) || 1) <= GUARD.over) return box;
  const ux = dx / run;
  const uz = dz / run;
  const t = GUARD.thick / 2;
  const points: number[] = [];
  // (each end runs to an edge inside its neighbour: a square one stood 2 cm out at a bend, and he hung on it)
  for (const s of [-1, 1])
    for (const [end, w] of [[run / 2 + GUARD.over, 0], [run / 2, -t], [run / 2, t]] as const)
      for (const y of [-GUARD.sink, GUARD.height]) points.push(ux * end * s + uz * w, y + (dy / run) * end * s, uz * end * s - ux * w);
  return { ...box, center: [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2, (a[2]! + b[2]!) / 2], points: new Float32Array(points) };
}

/** Length of a segment over the ground (m). */
export function segLength(s: Pick<RailSegment, 'a' | 'b'>): number {
  return Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]);
}

/** Nearest distance in plan from (x, z) to a segment. */
export function segDistance(s: Pick<RailSegment, 'a' | 'b'>, x: number, z: number): number {
  const dx = s.b[0] - s.a[0];
  const dz = s.b[2] - s.a[2];
  const t = Math.max(0, Math.min(1, ((x - s.a[0]) * dx + (z - s.a[2]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - s.a[0] - dx * t, z - s.a[2] - dz * t);
}

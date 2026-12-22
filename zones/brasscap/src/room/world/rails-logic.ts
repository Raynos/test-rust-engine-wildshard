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

// A hinged door's rules, as numbers: which way it swings, how it eases, when it must hold still.
// Pure (no three.js, no physics), so the rules are tested in node (tests/doors.test.mjs); the door
// itself, its mesh and its moving collider live in src/world/hinges.ts.
//
// Frame: the door's base yaw `yaw` (three.js, about +y) turns the door's own +x (the closed leaf,
// from the hinge to the latch) to (cos yaw, -sin yaw) and its +z (the front) to (sin yaw, cos yaw).
// An open angle `a` turns the leaf about the hinge by `a` more: a > 0 swings the latch toward the
// back (-z), a < 0 toward the front.

export const SWING = {
  /** How far a door opens, radians (a little short of square, so the leaf never meets the wall). */
  open: 1.5,
  /** Easing: the angle closes this share of the gap a second (exponential), at least `min` rad/s. */
  rate: 7, min: 0.9,
  /** Shutting is gentler. */
  shutRate: 3.2, shutMin: 0.6,
  /** A body this much wider than its own radius is never swept into (metres). */
  margin: 0.06,
  /** A door shuts itself after this long with nobody within `nearby` metres of its doorway. */
  idle: 4, nearby: 2.2,
  /** Walking at a shut door from this close (metres from the doorway's middle) opens it. */
  push: 1.35,
  /** Prompt reach, metres from the doorway's middle. */
  reach: 2.1,
} as const;

export interface Leaf { hx: number; hz: number; yaw: number; w: number; t: number }

/** +1 when (x, z) is in front of the door (its +z side), -1 behind. */
export function sideOf(l: Leaf, x: number, z: number): 1 | -1 {
  const cx = l.hx + Math.cos(l.yaw) * l.w / 2, cz = l.hz - Math.sin(l.yaw) * l.w / 2;
  return (x - cx) * Math.sin(l.yaw) + (z - cz) * Math.cos(l.yaw) >= 0 ? 1 : -1;
}

/** The open angle that swings the leaf away from someone standing at (x, z). */
export function awayFrom(l: Leaf, x: number, z: number): number {
  return sideOf(l, x, z) > 0 ? SWING.open : -SWING.open;
}

/** Distance from (x, z) to the leaf's middle line at open angle `a`. */
export function leafDist(l: Leaf, a: number, x: number, z: number): number {
  const ux = Math.cos(l.yaw + a), uz = -Math.sin(l.yaw + a);
  const px = x - l.hx, pz = z - l.hz, t = Math.max(0, Math.min(l.w, px * ux + pz * uz));
  return Math.hypot(px - ux * t, pz - uz * t);
}

/** True when turning the leaf from `a` to `next` would push into a body of radius `r` at (x, z):
 *  it would come within the body's reach and nearer than it is now (a leaf already touching may
 *  still swing away). */
export function sweeps(l: Leaf, a: number, next: number, x: number, z: number, r: number): boolean {
  const need = r + l.t / 2 + SWING.margin, dn = leafDist(l, next, x, z);
  if (dn >= need) return false;
  // a body on the hinge side of the swing is not in the leaf's path
  return dn < leafDist(l, a, x, z) - 1e-6 || dn < need * 0.5;
}

/** One step of the swing from `a` toward `target` over `dt` seconds (eased; snaps when close). */
export function ease(a: number, target: number, dt: number): number {
  const shut = Math.abs(target) < Math.abs(a);
  const rate = shut ? SWING.shutRate : SWING.rate, min = shut ? SWING.shutMin : SWING.min;
  const gap = target - a, step = Math.max(Math.abs(gap) * (1 - Math.exp(-rate * dt)), min * dt);
  return Math.abs(gap) <= step ? target : a + Math.sign(gap) * step;
}

/** True when a walker at (x, z) heading along the unit (dx, dz) is pressing at the door: close to its
 *  doorway's middle and walking at it, across the doorway rather than along the wall. */
export function pressing(l: Leaf, x: number, z: number, dx: number, dz: number): boolean {
  const cx = l.hx + Math.cos(l.yaw) * l.w / 2, cz = l.hz - Math.sin(l.yaw) * l.w / 2;
  const ox = cx - x, oz = cz - z, d = Math.hypot(ox, oz);
  if (d > SWING.push || d < 1e-3) return false;
  const across = Math.abs(dx * Math.sin(l.yaw) + dz * Math.cos(l.yaw));
  return (dx * ox + dz * oz) / d > 0.55 && across > 0.5;
}

import type { Vector3 } from 'three';

/** A diving current rounds the outside of a gallery. Its bend sets
 * X and Z at the lip. Two quadratic speeds share a transverse tangent
 * so the board turns continuously there, even on a 180-degree return.
 * Vertical motion takes off upwards and brakes on the way down. */
export function gustDrop(out: Vector3, start: Vector3, end: Vector3, bend: Vector3, height: number, t: number): Vector3 {
  const edge = 0.31;
  const leaving = t < edge;
  const u = leaving ? t / edge : (t - edge) / (1 - edge);
  const v = 1 - u;
  const dx = end.x - bend.x, dz = end.z - bend.z;
  const turn = (leaving ? -edge * u : (1 - edge) * v) * u * v * 7.35 / Math.max(0.1, Math.hypot(dx, dz));
  if (leaving) out.lerpVectors(start, bend, 1 - v * v);
  else out.lerpVectors(bend, end, u * u * (2 - u));
  out.x -= dz * turn;
  out.z += dx * turn;
  const fall = start.y - end.y;
  out.y = start.y - fall * t * t * (3 - 2 * t)
    + 3 * t * (1 - t) * ((1 - t) * height * 1.79 + t * 0.23 * fall);
  return out;
}

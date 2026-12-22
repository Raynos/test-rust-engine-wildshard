import type { Vector3 } from 'three';

export const MOSSBACK_BACK = { rx: 24, ry: 5, rz: 32, cy: -5, cz: -2 };
export const MOSSBACK_TAIL_WALK = [[-40.5, -7.55], [-35, -4.62], [-28.2, -1.70], [-25, -1.47]] as const;
export const MOSSBACK_TAIL_WALK_WIDTH = 3.5;

function backRadiusSquared(x: number, z: number): number {
  const { rx, rz, cz } = MOSSBACK_BACK;
  return (x / rx) ** 2 + ((z - cz) / rz) ** 2;
}

export function mossbackBackY(x: number, z: number): number {
  const { cy, ry } = MOSSBACK_BACK;
  return cy + ry * Math.sqrt(Math.max(0, 1 - backRadiusSquared(x, z)));
}

/** True for feet at the meadow surface, including board hover height. */
export function onMossbackMeadow(local: { x: number; y: number; z: number }, radius = 1): boolean {
  const { x, y, z } = local;
  return backRadiusSquared(x, z) < radius * radius && y >= mossbackBackY(x, z) - 0.45;
}

export function mossbackShellApproach(from: Vector3, out: Vector3): 'walk' | 'jump' | 'wedged' | null {
  if (onMossbackMeadow(from)) return null;
  const meadowY = mossbackBackY(from.x, from.z);
  const underside = 2 * MOSSBACK_BACK.cy - meadowY;
  if (backRadiusSquared(from.x, from.z) < 0.86 && from.y > underside - 0.2 && from.y < meadowY - 1.5) return 'wedged';
  if (Math.abs(from.x) < 2.25 && from.z > 30.6 && from.z < 39 && from.y > -5.8) {
    out.set(0, mossbackBackY(0, 24), 24);
    return 'jump';
  }
  const [footZ, footY] = MOSSBACK_TAIL_WALK[0];
  const [topZ, topY] = MOSSBACK_TAIL_WALK[MOSSBACK_TAIL_WALK.length - 1];
  const inLane = Math.abs(from.x) < MOSSBACK_TAIL_WALK_WIDTH / 2 - 0.35;
  const atFoot = inLane && Math.abs(from.z - footZ) < 0.9;
  const onWalk = inLane && from.z >= footZ && from.z < topZ && from.y >= tailWalkHeight(from.z) - 0.4;
  const [z, y] = atFoot || onWalk ? [topZ, topY] : [footZ, footY];
  out.set(0, y, z);
  return 'walk';
}

function tailWalkHeight(z: number): number {
  for (let i = 1; i < MOSSBACK_TAIL_WALK.length; i++) {
    const [end, upper] = MOSSBACK_TAIL_WALK[i];
    if (z > end) continue;
    const [start, lower] = MOSSBACK_TAIL_WALK[i - 1];
    return lower + ((z - start) / (end - start)) * (upper - lower);
  }
  return MOSSBACK_TAIL_WALK[MOSSBACK_TAIL_WALK.length - 1][1];
}

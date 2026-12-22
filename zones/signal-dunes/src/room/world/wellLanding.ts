import { POOL } from './zone.ts';

/** The surveyed line through the east water steps. */
export const lipYaw = .144;
export const treadDepth = .382;
const c = Math.cos(lipYaw), s = Math.sin(lipYaw);
export function lipPoint(radius: number, side = 0) {
  return { x: POOL.x + radius * c + side * s, z: POOL.z - radius * s + side * c };
}
export const WELL_ENTRY = lipPoint(12.8);
export const WELL_TREAD = lipPoint(9.14);

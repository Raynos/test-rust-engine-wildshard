import { climbFoot, climbRimRadius } from './climbs.ts';
import { massifTopY } from './height.ts';

const foot = climbFoot('pulpit');
const yaw = Math.atan2(foot.dx, foot.dz) + 0.43;
const dx = Math.sin(yaw), dz = Math.cos(yaw);
const rim = climbRimRadius(foot.m, dx, dz);
const onFace = (r: number) => ({ x: foot.m.x + dx * r, z: foot.m.z + dz * r });
const board = onFace(rim - 5.3);

export const PULPIT_HOIST = {
  yaw, dx, dz, massif: foot.m,
  board: { ...board, y: massifTopY(foot.m, board.x, board.z), radius: 2.65 },
  overhang: onFace(rim + 8.5),
  landing: onFace(rim + 13.8),
  upperStop: 'rest_pulpit_windlass',
  lowerStop: 'rest_pulpit_delivery',
  useId: 'pulpit_windlass',
} as const;

export function isPulpitHoistStop(id: string): boolean {
  return id === PULPIT_HOIST.upperStop || id === PULPIT_HOIST.lowerStop;
}

export function onPulpitDock(point: { y: number }): boolean {
  return Math.abs(point.y - PULPIT_HOIST.board.y) < 0.9;
}

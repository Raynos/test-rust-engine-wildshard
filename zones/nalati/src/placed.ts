// Things the room's game puts in the valley, standing still: the camp's archery butts, the marks of the long lane, and two flocks of sheep.
import { Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { Physics } from './cuts/solids.ts';
import { FLOCKS, coatOf, sheep, type Coat } from './sheep.ts';
import { EDGE, MIDDLE, STAND, butt, butts, mark, marks } from './targets.ts';

type Ground = (x: number, z: number) => number;
export interface Placed { name: string; geometry: BufferGeometry; at: Matrix4[]; look: 'straw' | 'fleece' }
const UP = new Vector3(0, 1, 0), LOW = .8, LONG = .55, WIDE = .2;
const stand = (x: number, y: number, z: number, yaw: number, size = 1): Matrix4 => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, yaw), new Vector3(size, size, size));

export async function placed(ground: Ground): Promise<Placed[]> {
  const out: Placed[] = [
    { name: 'archery butts', geometry: butt(), at: butts.map((t) => stand(t.x, ground(t.x, t.z) + MIDDLE, t.z, t.yaw)), look: 'straw' },
    { name: 'lane marks', geometry: mark(), at: marks().map((t) => stand(t.x, ground(t.x, t.z) + MIDDLE, t.z, t.yaw)), look: 'straw' },
  ];
  // Two of three graze. One shape for each fleece and each way she stands.
  const kinds = new Map<string, { coat: Coat; grazes: boolean; at: Matrix4[] }>();
  FLOCKS.forEach(([x, z, yaw], i) => {
    const coat = coatOf(i * .31), grazes = i % 3 !== 0, key = `${coat} ${grazes}`;
    if (!kinds.has(key)) kinds.set(key, { coat, grazes, at: [] });
    kinds.get(key)!.at.push(stand(x, ground(x, z), z, yaw, .95 + (i * 7 % 11) / 100));
  });
  for (const { coat, grazes, at } of kinds.values()) out.push({ name: 'sheep', geometry: await sheep(coat, grazes), at, look: 'fleece' });
  return out;
}
/** What one walks into: the room's own boxes for the targets, and one along the back of each sheep. */
export function placedSolids(physics: Physics, ground: Ground): void {
  const high = MIDDLE + EDGE;
  for (const { x, z, yaw } of butts) { const mid = (STAND.front - STAND.back) / 2; physics.addStaticBox(x + Math.sin(yaw) * mid, ground(x, z) + high / 2, z + Math.cos(yaw) * mid, EDGE, high / 2, (STAND.front + STAND.back) / 2, yaw); }
  for (const { x, z, yaw } of marks()) physics.addStaticBox(x, ground(x, z) + high / 2, z, EDGE, high / 2, .16, yaw);
  for (const [x, z, yaw] of FLOCKS) physics.addStaticBox(x, ground(x, z) + LOW / 2, z, WIDE, LOW / 2, LONG, yaw);
}

import type { Vector3 } from 'three';

/** Common bearing for each of the three floor fittings and its chain. */
export const socketBearing = (index: number): number => index * 2 * Math.PI / 3 + 0.5;

/** The top of the floor eye. The reference is the live arena site,
 * 10 centimetres above the island's original surface. */
export function crownSocket(out: Vector3, origin: Vector3, index: number): Vector3 {
  const a = socketBearing(index);
  return out.set(origin.x + 7 * Math.cos(a), origin.y + 0.5, origin.z + 7 * Math.sin(a));
}

import { Vector4 } from 'three';
import { shared } from '../../cuts/gfx.ts';

// A bounded history in world metres. A shot and a swimming stroke each
// disturb the same physical surface as raindrops and the reflected trees.
export const contacts = Array.from({length: 4}, () => new Vector4(0, 0, -10, 0));
let write = 0;
export function disturbWater(x: number, z: number, strength: number): void {
  contacts[write].set(x, z, shared.uTime.value, Math.min(1.6, strength));
  write = (write + 1) % contacts.length;
}

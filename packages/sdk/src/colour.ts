import { Color, ColorManagement, type ColorRepresentation } from 'three';
import type { Vec3 } from './pack.ts';

/**
 * A colour as linear red, green and blue, which is what every file and shader uses. '#8d8778', 0x8d8778 and 'teal' are read as
 * sRGB, the way three.js reads them. A THREE.Color is already linear inside and passes through.
 */
export function linear(colour: ColorRepresentation, times = 1): Vec3 {
  if (!ColorManagement.enabled) throw new Error('THREE.ColorManagement.enabled is false, so colours would come out wrong.\n  Fix: leave it on; it is on by default');
  const c = new Color(colour);
  return [c.r * times, c.g * times, c.b * times];
}

/** Perceived brightness of a linear colour. */
export const brightness = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

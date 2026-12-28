// How the light of the lamps afar is kept: four bytes a cell, three of them square roots of its light on a scale that ends at OWN.far, the fourth the sun's. The shaders read it as l * l * OWN.far (`lit` and `open` in shaders/common.ts, shaders/flat.ts).
// Right before a neon wall the sums reach 97 to 190 and more. A scale that ended at 64 cut the red off alone, and a pink wall was brown.
import { OWN } from '../shaders/common.ts';

/** what the numbers mean: light baked in one form and read in another is wrong everywhere, and looks nearly right */
export const FORM = `square roots up to ${OWN.far}`;
/** a cell's light in three bytes. What is over the scale goes down with all its colours together, so that it keeps its hue */
export function kept(r: number, g: number, b: number): [number, number, number] {
  const k = Math.min(1, OWN.far / Math.max(r, g, b, 1e-9)), one = (v: number): number => Math.round(255 * Math.sqrt(Math.max(0, v) * k / OWN.far));
  return [one(r), one(g), one(b)];
}
/** and as the shaders read it */
export const given = (byte: number): number => (byte / 255) ** 2 * OWN.far;
export function fits(form: string | undefined): void { if (form !== FORM) throw new Error(`the light in assets/ is kept as '${form ?? 'square roots up to 64'}', and the shaders read '${FORM}': bake it anew (tools/light.ts)`); }

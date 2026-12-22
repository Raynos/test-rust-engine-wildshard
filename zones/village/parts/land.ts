// The lie of the land as one grid of heights, and what grows where. Everything else in the zone reads it from here.
import { fields, sampleMap } from '../trailer/fields.js';
import { heightAt } from '../trailer/ground.js';

export const CELLS = 512, STEP = 500 / CELLS;
const N = CELLS + 1, heights = new Float32Array(N * N);
let made = false;
function make(): void {
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) heights[j * N + i] = heightAt(i * STEP - 250, j * STEP - 250);
  made = true;
}
/** Height of the drawn ground. Past the edge it goes on level. */
export function height(x: number, z: number): number {
  if (!made) make();
  const u = Math.min(CELLS, Math.max(0, (x + 250) / STEP)), v = Math.min(CELLS, Math.max(0, (z + 250) / STEP)), i = Math.min(CELLS - 1, Math.floor(u)), j = Math.min(CELLS - 1, Math.floor(v)), f = u - i, g = v - j, k = j * N + i;
  return (heights[k] * (1 - f) + heights[k + 1] * f) * (1 - g) + (heights[k + N] * (1 - f) + heights[k + N + 1] * f) * g;
}

type Map = 'lie' | 'grows' | 'wear';
/** The trailer's maps. lie: height, metres from the old rim, metres off a way, shade. grows: wheat, soil, crack, grass height / 1.2. wear: flax, yard, flowers, dry. */
export const map = (which: Map, channel: 0 | 1 | 2 | 3, x: number, z: number): number => sampleMap(which, channel, x, z);
export const maps = (): { lie: Float32Array; grows: Uint8Array; wear: Uint8Array } => fields();
export const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const mix3 = (a: readonly number[], b: readonly number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

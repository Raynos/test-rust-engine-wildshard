// How large the room's pictures are here. Each is stored once, at one size for all who use it, or the file holds it twice.
// A tile of the engine's has 120 useful texels, so sides are multiples of 120: 1024 takes 81 tiles, 960 takes 64.
import type { Pixels } from './cuts/browser.ts';

/** Texels a side. Beside it how many lie on a metre: at 3 m a screen of 1,964 rows has 570 pixels for one. Bumps are half as fine as
 *  colours: stored in 4 x 4 blocks, half the side comes out as close to the room's as the whole one. Not those of rock and old bark, which are laid out wide, nor the fir's, whose edges the sun picks out. */
const SIDES: Record<string, number> = {
  ground_needles_a: 960, ground_needles_n: 480, ground_dirt_a: 960, ground_dirt_n: 480,   // 510 a metre, 450
  ground_moss_a: 960, ground_moss_n: 480,                                                 // 250
  rock_mossy_a: 960, rock_mossy_n: 960, bark_old_a: 960, bark_old_n: 960,                 // 150, and on the great tree 120
  bark_pine_a: 600, bark_pine_n: 480, bark_fir_a: 720, bark_fir_n: 720,                   // 730 and 840; the hollow has the fir's at 160
  wood_rough_a: 720, wood_rough_n: 480, wood_pale_a: 960, wood_pale_n: 480,               // 240 in the hollow, 280 on the decks
  rock_cave_a: 960, rock_cave_n: 480, stone_blocks_a: 960, stone_blocks_n: 480,           // 300
  // Posts, planks, iron and paving: 200 to 300.
  stone_wall_a: 480, stone_wall_n: 480, stone_floor_a: 480, stone_floor_n: 480, pebbles_a: 480, pebbles_n: 480, wood_old_a: 480, wood_old_n: 480,
  wood_planks_a: 480, wood_planks_n: 480, metal_plate_a: 480, metal_plate_n: 480, metal_rust_a: 480, metal_rust_n: 480,
};
/** A picture of the room's at the size it has here. One that isn't in the list keeps its own. */
export const atOurSize = (file: string, p: Pixels): Pixels => { const side = SIDES[file.replace(/^.*\//, '').replace(/\.\w+$/, '')]; return side && side < p.width && p.width === p.height ? fit(p, side) : p; };

/** Fewer texels a side, each channel by itself. The picture repeats, so its borders look round the corner. */
export function fit({ data, width, height }: Pixels, side: number): Pixels {
  const lanczos = (x: number): number => (x === 0 ? 1 : Math.abs(x) >= 2 ? 0 : (2 * Math.sin(Math.PI * x) * Math.sin((Math.PI * x) / 2)) / (Math.PI * Math.PI * x * x));
  const along = (from: Float32Array, n: number, lines: number, step: number, line: number, toStep: number, toLine: number): Float32Array => {
    const out = new Float32Array(side * lines * 4), r = n / side;
    for (let i = 0; i < side; i++) {
      const mid = (i + 0.5) * r - 0.5, at: number[] = [], w: number[] = []; let sum = 0;
      for (let k = Math.ceil(mid - 2 * r); k <= mid + 2 * r; k++) { const v = lanczos((k - mid) / r); at.push(((k % n) + n) % n); w.push(v); sum += v; }
      for (let l = 0; l < lines; l++) for (let c = 0; c < 4; c++) { let v = 0; for (let k = 0; k < at.length; k++) v += from[at[k] * step + l * line + c] * w[k]; out[i * toStep + l * toLine + c] = v / sum; }
    }
    return out;
  };
  const wide = along(Float32Array.from(data), width, height, 4, width * 4, 4, side * 4), all = along(wide, height, side, side * 4, 4, side * 4, 4);
  return { data: Uint8ClampedArray.from(all), width: side, height: side };
}

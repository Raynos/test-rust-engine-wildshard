// Which lamps a wet floor can mirror, patch by patch. The room draws every lamp's streak again each frame, as the camera sees it
// (world/vista/glow.ts); here each patch of floor knows the lamps that shine on it, and the shader works out their streaks.
import { Vector3, type Texture } from 'three';
import { pixels } from '@engine2/sdk';
import { LAMPS, MOST, PATCH, RISE, STEP } from './patches.ts';
import { GLOWS, lampLayer, lampList, lampWidthList } from './room/gfx/lighting.ts';

/** A picture is packed in blocks of 4 x 4, so each number fills one. */
const BLOCK = 4, REACH = 127 * STEP - PATCH;

export interface Streaks { streak: Texture; /** Where the first patch starts, and how many there are each way. */ grid: [number, number, number, number]; /** The height the lamps' heights count from. */ low: number }
interface Lamp { x: number; y: number; z: number; rgb: number[]; width: number; amp: number; /** How much longer its streak is than a lamp's. */ long: number }

/** The table for one of the lamp map's layers: 1 the halls, 2 the arena. */
export function streaks(layer: number, physics: any): Streaks {
  const L = lampList(), widths = lampWidthList(), lamps: Lamp[] = [], smooth = (v: number): number => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
  for (let i = 0; i < L.length / 7; i++) {
    const [x, y, z, r, g, b] = L.slice(i * 7, i * 7 + 6); if (lampLayer(y) !== layer) continue;
    const m = Math.max(r, g, b, 1e-4);     // (the bake whitens a lamp a little; its reflection keeps the pure hue)
    lamps.push({ x, y, z, rgb: [r, g, b].map((c) => Math.max(0, (c / m - .107) / .893)), width: widths[i] ?? .5, amp: 1.25 * 1.6 * Math.min(1.5, .3 + .8 * Math.sqrt(m)), long: 1 });
  }
  // Lights the room places by hand, as in the cages of its lifts.
  for (const g of GLOWS) if (g.on && lampLayer(g.y) === layer) lamps.push({ x: g.x, y: g.y, z: g.z, rgb: [g.r, g.g, g.b], width: g.size, amp: 1.25 * Math.min(1.6, .5 + .5 * g.power), long: g.reach > 0 ? 2.4 : 1.3 });
  if (!lamps.length) throw new Error(`no lamp in layer ${layer} for the wet floors to mirror`);
  const lo = (k: 'x' | 'z'): number => Math.floor(Math.min(...lamps.map((l) => l[k])) / PATCH - 3) * PATCH, hi = (k: 'x' | 'z'): number => Math.ceil(Math.max(...lamps.map((l) => l[k])) / PATCH + 3) * PATCH;
  const x0 = lo('x'), z0 = lo('z'), nx = (hi('x') - x0) / PATCH, nz = (hi('z') - z0) / PATCH, low = Math.floor(Math.min(...lamps.map((l) => l.y))) - 1;
  const W = nx * LAMPS * BLOCK, H = nz * 2 * BLOCK, data = new Uint8Array(W * H * 4), from = new Vector3(), way = new Vector3();
  const fill = (u: number, v: number, c: number[]): void => { for (let j = 0; j < BLOCK; j++) for (let i = 0; i < BLOCK; i++) c.forEach((n, k) => { data[((v * BLOCK + j) * W + u * BLOCK + i) * 4 + k] = Math.min(255, Math.max(0, Math.round(n))); }); };
  const floors = new Map<string, number>(), down = new Vector3(0, -1, 0);
  /** The floor under a height, or a hall's usual 3 m below it where there is none. */
  const floor = (x: number, y: number, z: number): number => { const k = `${x} ${Math.round(y * 4)} ${z}`; let f = floors.get(k); if (f === undefined) { from.set(x, y, z); const hit = physics.raycast(from, down, 24); floors.set(k, (f = y - (hit ? hit.dist : 3))); } return f; };
  /** Whether a lamp shines on a spot of the floor. The last metre by the lamp doesn't count, as in the room: a lamp may hang in a cage. */
  const open = (l: Lamp, x: number, z: number): boolean => {
    way.set(x - l.x, floor(x, l.y, z) + .4 - l.y, z - l.z); const d = way.length(); if (d < 2) return true; way.divideScalar(d);
    from.set(l.x, l.y, l.z).add(way); return !physics.raycast(from, way, d - 1);
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + (i + .5) * PATCH, z = z0 + (j + .5) * PATCH, near = lamps.map((l) => ({ l, d: Math.hypot(l.x - x, l.z - z) })).filter(({ d }) => d < REACH).map(({ l, d }) => ({ l, worth: l.amp * (1 - .85 * smooth((l.y - floor(x, l.y, z) - 5) / 3.5)) / (d + 5) })).sort((a, b) => b.worth - a.worth);
    let k = 0;
    for (const { l } of near) {
      if (k === LAMPS) break;
      if (![[0, 0], [-2, -2], [2, -2], [-2, 2], [2, 2]].some(([u, v]) => open(l, x + u, z + v))) continue;
      fill(i * LAMPS + k, j * 2, [Math.round((l.x - x0 - i * PATCH) / STEP) + 127, Math.round((l.z - z0 - j * PATCH) / STEP) + 127, (l.y - low) / RISE, Math.max(8, l.width / 2 * 255 / 4)]);
      fill(i * LAMPS + k, j * 2 + 1, [...l.rgb.map((c) => Math.sqrt(c * l.amp / MOST) * 255), 255 / l.long]); k++;
    }
    for (; k < LAMPS; k++) { fill(i * LAMPS + k, j * 2, [0, 0, 0, 0]); fill(i * LAMPS + k, j * 2 + 1, [0, 0, 0, 255]); }
  }
  return { streak: Object.assign(pixels(data, W, H, { name: `lamps on wet floors ${layer}`, srgb: false, wrap: 'clamp' }), { flipY: false }), grid: [x0, z0, nx, nz], low };
}

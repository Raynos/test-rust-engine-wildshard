// The ground: its colour from afar is painted once into a picture; close to, the shader adds grit, pebbles and light in the cracks.
import type { Texture } from 'three';
import { paint, type Zone } from '@engine2/sdk';
import { grade } from '../trailer/grade.js';
import { ridge } from '../trailer/ground.js';
import { noise } from '../trailer/noise.js';
import { height, map, mix3, smooth, STEP } from './land.ts';
import { groundMaterial } from '../shaders/index.ts';
import { asChannel, landShade } from './shade.ts';

/** In the film every blade shaded the next. Here none does, so what stands thick starts darker: measured against the film's own frames. */
export const DEEP = { grass: 0.62, corn: 0.64, soil: 0.7, earth: 0.7 } as const;
/** The meadow's colour, as the engine should have it. */
export const meadowShown = (x: number, z: number, dry: number, even = false): number[] => grade(meadow(x, z, dry, even).map((v) => v * DEEP.grass));
/** The meadow's colour: patches of young green, blue-green, gold and straw. `even` leaves out what changes from one metre to the next. */
function meadow(x: number, z: number, dry: number, even = false): [number, number, number] {
  const a = noise(x * 0.043 + 3, z * 0.043 + 3), b = noise(x * 0.17 + 11, z * 0.17 + 11), c = noise(x * 0.71, z * 0.71);
  let g = mix3([0.056, 0.112, 0.022], [0.128, 0.172, 0.034], smooth(0.25, 0.75, a));
  g = mix3(g, [0.042, 0.092, 0.034], smooth(0.55, 0.9, b) * 0.7);
  g = mix3(g, [0.3, 0.245, 0.08], Math.min(1, smooth(0.58, 0.95, dry + 0.22 * (b - 0.5)) * 0.8));
  const k = even ? 1 : 0.86 + 0.28 * c;
  return [g[0] * k, g[1] * k, g[2] * k];
}
const srgb = (v: number): number => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

function pictures(size: number): { colour: Texture; mask: Texture } {
  const mask = new Uint8ClampedArray(size * size * 4), at = (v: number): number => Math.round(v * 255);
  const colour = paint(size, size, (u, v, px, py) => {
    const x = u * 500 - 250, z = 250 - v * 500 /* paint counts from the top, UVs from the bottom */, way0 = map('lie', 2, x, z), grass0 = map('grows', 3, x, z), soilHere = map('grows', 1, x, z), wheat = map('grows', 0, x, z), crack = map('grows', 2, x, z), flax = map('wear', 0, x, z);
    const nA = noise(x * 1.9, z * 1.9), nB = noise(x * 7.3, z * 7.3), grit = nB * 0.5 + 0.25, h = 0.9, sx = (height(x + h, z) - height(x - h, z)) / (2 * h), sz = (height(x, z + h) - height(x, z - h)) / (2 * h), ny = 1 / Math.sqrt(1 + sx * sx + sz * sz);
    const green = meadow(x, z, map('wear', 3, x, z)).map((v) => v * DEEP.grass), beside = 1 - smooth(0.8, 2.4, way0), grown = smooth(0.02 + 0.01 * beside, 0.11 + 0.09 * beside, grass0 * 1.2 + (nB - 0.5) * 0.1 + 0.05 * (nA - 0.5)), deep = 0.5 + 0.5 * smooth(0.16, 0.26, grass0 * 1.2); // the shader opens a lawn's earth close to
    let c = mix3(mix3([0.115, 0.072, 0.042], [0.21, 0.145, 0.085], grit).map((v) => v * DEEP.earth) as [number, number, number], green, grown);
    // Roads: pale packed earth, grass creeping in from the sides and down the middle.
    const way = way0 + (nA - 0.5) * 0.7 + (nB - 0.5) * 0.25, on = 1 - smooth(-0.35, 0.35, way);
    let road = mix3([0.205, 0.145, 0.085], [0.33, 0.245, 0.15], noise(x * 0.6, z * 0.6) * 0.5 + grit * 0.6);
    road = mix3(road, [0.13, 0.09, 0.055], smooth(0.55, 0.8, noise(x * 1.3 + 30, z * 1.3 + 30)) * 0.35);
    const trod = on * (1 - ridge(x, z, way0 + (nB - 0.5) * 0.3) * 0.75 * smooth(0.25, 0.6, nB + 0.2));
    c = mix3(c, road.map((v) => v * DEEP.earth), trod);
    const far = 0.7 + 0.6 * nB, soil = mix3([0.068 * far, 0.04 * far, 0.017 * far], [0.144 * far, 0.088 * far, 0.036 * far], grit);     // dark and bare: from afar the shader puts the green rows on it
    c = mix3(c, soil.map((v) => v * DEEP.soil), soilHere);
    const w = 0.91 + 0.13 * nA + 0.1 * nB, d = 0.75 + 0.3 * grit;
    c = mix3(c, mix3([0.2 * d, 0.135 * d, 0.06 * d], [0.47 * w, 0.325 * w, 0.105 * w], 0.5).map((v) => v * DEEP.corn), wheat);
    c = mix3(c, [0.05, 0.085, 0.03], flax * 0.8);
    // Rock where it is too steep to hold turf, and dark lips along the cracks.
    const bed = noise(height(x, z) * 1.7 + noise(x * 0.3, z * 0.3) * 2, x * 0.07 + z * 0.06);
    let rock = mix3([0.17, 0.145, 0.12], [0.39, 0.34, 0.275], bed * 0.7 + grit * 0.3);
    rock = mix3(rock, [0.12, 0.078, 0.05], smooth(0.72, 0.5, ny) * (1 - smooth(0, 0.9, noise(x * 0.9, z * 0.9))) * 0.4);
    const bare = smooth(0.2, 0.42, 1 - ny + (nB - 0.5) * 0.14), lip = smooth(0.05, 0.45, crack + (nB - 0.5) * 0.12), core = smooth(0.6, 0.97, crack) * smooth(0.45, 0.9, ny);
    c = mix3(c, rock, bare);
    c = mix3(c, [rock[0] * 0.62, rock[1] * 0.62, rock[2] * 0.62], lip * 0.85);
    mask.set([at(deep * grown * (1 - trod) * (1 - soilHere) * (1 - wheat) * (1 - bare)), at(core + 0.035 * lip * (1 - core)), at(trod * (1 - bare)), at((wheat + 0.5 * soilHere * (1 - wheat)) * (1 - bare))], (py * size + px) * 4);
    return [...grade(c).map(srgb), asChannel(landShade(x, z))];
  }, { wrap: 'clamp', name: 'land colour' });
  return { colour, mask: paint(size, size, (_u, _v, x, y) => mask.subarray((y * size + x) * 4, (y * size + x) * 4 + 4) as unknown as number[], { wrap: 'clamp', srgb: false, name: 'land mask' }) };
}

/** Five metres of grit and pebbles that repeat. Red: grit. Green: a pebble. Blue: its shade. */
function grain(size: number): Texture {
  const T = 5;
  return paint(size, size, (u, v) => {
    const x = u * T, z = v * T, n = (f: number): number => noise(x * f, z * f, T * f), grit = n(7) * 0.4 + n(23) * 0.35 + n(61) * 0.25;
    let b = 0, s = 0;
    for (const f of [5, 15]) {
      const X = x * f, Z = z * f, ci = Math.floor(X), cj = Math.floor(Z), n = T * f, H = (i: number, j: number, k: number): number => noise(((i % n) + n) % n * 3 + k, ((j % n) + n) % n * 3 + 1000);
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
        const h = H(i, j, 4000); if (h < 0.42) continue;
        let dx = X - i - 0.2 - 0.6 * H(i, j, 0), dz = Z - j - 0.2 - 0.6 * H(i, j, 9000); const a = h * 40, c = Math.cos(a), q = Math.sin(a);
        [dx, dz] = [(dx * c - dz * q) * 1.5, dx * q + dz * c];
        const k = (1 - smooth(0.12, 0.2, Math.hypot(dx, dz) / (h * 1.5))) * (f === 5 ? 1 : 0.7);
        if (k > b) { b = k; s = H(i, j, 7000); }
      }
    }
    return [grit * 255, b * 255, s * 255];
  }, { srgb: false, name: 'grit' });
}

export function ground(zone: Zone, rough = false): void {
  const { colour, mask } = pictures(rough ? 512 : 2048);
  const land = zone.ground(height, { step: STEP, material: groundMaterial(colour, mask, grain(rough ? 128 : 1024)), surface: 'earth' }), uv = land.geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 500 + 0.5, uv.getY(i) / 500 + 0.5);     // the picture covers the square once
}

// Fixed lamps baked into a map (bible §2.8): every site's LightPoint becomes a pool of
// irradiance in one top-down RGBA8 texture, read per fragment by the toon shader. No draws,
// no programs, no lights. Renderer-free: the bake is plain arrays.
//
// One texture holds both worlds side by side: the left half is the surface, the right half
// the Dry Deep. rgb = irradiance v stored as v / (1 + 0.25 v) * 127.5; alpha = the height of
// the floor the pool was baked on, so a fragment far above or below it takes little.

import * as THREE from 'three';
import { EXTENT } from '../world/layout.ts';
import type { LightPoint } from './models/kit.ts';

/** texels across one layer, and the metres it covers (the baked terrain, edge to edge) */
export const LAMP_N = 512;
export const LAMP_SPAN = EXTENT * 2;
/** floor heights in alpha: 256 m from these bases */
export const LAMP_Y0 = { upper: -80, lower: -280 } as const;
export const LAMP_YSPAN = 256;

export interface LampSource { lights: readonly LightPoint[]; layer: 'upper' | 'lower' }
/**
 * The sites whose lamps go in the map. The Trench's chain stays out: it hangs right over the Drowned Court, and the map
 * holds one height for each spot of ground, so its lamps lifted that height off the court's floor and put the court out.
 * The chain has a glow of its own (deep/descent.ts shaftGlow).
 */
export const lampSites = <S extends { name: string }>(sites: readonly S[]): S[] => sites.filter((s) => s.name !== 'descent');
type Ground = (x: number, z: number) => number;

/** How far a lamp's pool reaches: about 12 m a lantern (r 8), 15 m a fire (r 11), 40 m a beacon. */
export function lampReach(r: number): number { return Math.min(40, r * 1.45); }
/** Its power: a lantern lights the ground under it to about 1.3, a wider lamp a little more. */
export function lampPower(r: number): number { return 2.6 * Math.pow(lampReach(r) / 12, 0.75); }

/** How fast a pool falls with distance past 2 m: 1.6 keeps each pool its own under a crowd of lamps (1.0 washed Lanternroot pale). */
export const LAMP_DECAY = 1.6;
/** Irradiance on a floor `hang` below a lamp and `flat` metres away over the ground. */
export function lampFalloff(power: number, reach: number, flat: number, hang: number): number {
  const d = Math.hypot(flat, hang);
  if (d >= reach) return 0;
  const win = 1 - Math.pow(d / reach, 4);
  // a wrapped cosine: the toon ground reads a pool, not a hot spot under the post
  return (power * win * win * 0.5 * Math.pow(2 / Math.max(d, 2), LAMP_DECAY)) * (0.5 + 0.5 * (hang / Math.max(d, 1e-3)));
}

/** The sum of overlapping pools, eased toward a ceiling of 2.4: ten lamps do not burn out. */
export const lampSoft = (v: number): number => v / (1 + v / 2.4);
export const lampEncode = (v: number): number => Math.max(0, Math.min(255, Math.round((v / (1 + 0.25 * v)) * 127.5)));
export const lampDecode = (byte: number): number => { const t = byte / 127.5; return t / (1 - 0.25 * t); };

/** Bake every light of every site. `ground` gives the floor of each layer. Returns RGBA8, 2N x N. */
export function bakeLampData(sources: readonly LampSource[], ground: Record<'upper' | 'lower', Ground>): Uint8Array {
  const N = LAMP_N, W = N * 2, m = LAMP_SPAN / N, half = LAMP_SPAN / 2;
  const acc = new Float32Array(W * N * 4); // r, g, b, sum(e * floor)
  const wsum = new Float32Array(W * N); // sum(e)
  const c = new THREE.Color();
  for (const s of sources) {
    const g = ground[s.layer], ox = s.layer === 'lower' ? N : 0;
    for (const l of s.lights) {
      const reach = lampReach(l.r), power = lampPower(l.r);
      c.set(l.color);
      // a lamp high over its ground (a tower, a deck on stilts, a hanging string) lights the deck under it
      const deck = l.y - g(l.x, l.z) > 6 ? l.y - 2.5 : null;
      const i0 = Math.max(0, Math.floor((l.x - reach + half) / m)), i1 = Math.min(N - 1, Math.ceil((l.x + reach + half) / m));
      const j0 = Math.max(0, Math.floor((l.z - reach + half) / m)), j1 = Math.min(N - 1, Math.ceil((l.z + reach + half) / m));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * m - half, z = (j + 0.5) * m - half, flat = Math.hypot(x - l.x, z - l.z);
        if (flat >= reach) continue;
        const floor = deck ?? Math.min(g(x, z), l.y - 0.6);
        const e = lampFalloff(power, reach, flat, l.y - floor);
        if (e <= 0) continue;
        const k = j * W + ox + i;
        acc[k * 4] += c.r * e; acc[k * 4 + 1] += c.g * e; acc[k * 4 + 2] += c.b * e; acc[k * 4 + 3] += e * floor; wsum[k] += e;
      }
    }
  }
  const out = new Uint8Array(W * N * 4);
  for (let k = 0; k < W * N; k++) {
    if (wsum[k] <= 0) continue;
    const y0 = k % W >= N ? LAMP_Y0.lower : LAMP_Y0.upper;
    // where many pools overlap the sum is eased by its peak, hue kept: a crowd of lamps stays coloured, not white
    const pk = Math.max(acc[k * 4], acc[k * 4 + 1], acc[k * 4 + 2]), q = lampSoft(pk) / Math.max(pk, 1e-6);
    out[k * 4] = lampEncode(acc[k * 4] * q); out[k * 4 + 1] = lampEncode(acc[k * 4 + 1] * q); out[k * 4 + 2] = lampEncode(acc[k * 4 + 2] * q);
    out[k * 4 + 3] = Math.max(0, Math.min(255, Math.round(((acc[k * 4 + 3] / wsum[k] - y0) / LAMP_YSPAN) * 255)));
  }
  return out;
}

export function bakeLampMap(sources: readonly LampSource[], ground: Record<'upper' | 'lower', Ground>): THREE.DataTexture {
  const tex = new THREE.DataTexture(bakeLampData(sources, ground), LAMP_N * 2, LAMP_N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

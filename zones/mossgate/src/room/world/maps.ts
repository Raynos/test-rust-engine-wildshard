// Baked lookup textures the shaders read: heights, biome tint, road/shore masks,
// tiling noise, and the live "world" map (how awake the land is + light under the hills).
import * as THREE from 'three';
import { fbm, hash2, sat, smoothstep, vnoise } from '../core/math.ts';
import { G } from '../render/globals.ts';
import { LOOK } from '../render/look.ts';
import type { Heights } from './heights.ts';
import { CaveLightMap } from './cave-light.ts';
import type { CaveLight } from './cave-light.ts';
import { BOG_WATER_Y, HALF, MILLPOND_Y, P, POND_Y, QUARRY_FLOOR_Y, TARN_Y, roadDist, streamDist, zoneWeights } from './layout.ts';

export const MAP_N = 256;
export const MASK_N = 512;

// Biome ground tints (sRGB hex): [grass, dry/alt grass]
export const BIOME_TINT: Record<string, [number, number]> = {
  // the palettes of docs/LOOK.md: moss, spring green, viridian, olive and ochre, chalk, straw, sage and bone
  hollow: [0x64934a, 0x86a65a],
  meadow: [0x6fa64a, 0x9dbd5e],
  thicket: [0x3a7a48, 0x4f8f54],
  bog: [0x74783e, 0x968a4a],
  quarry: [0xa9a878, 0xc9c090],
  ridge: [0x9aa86a, 0xbcb880],
  downs: [0x86a070, 0xa8b088],
};

// The earth of each country's roads (sRGB hex) and how far it takes the road from the Hollow's ochre: leaf mould
// under the oaks, peat in the bog, stone dust on the quarry road, a grey stony track on the ridge, chalk on the downs.
export const EARTH_TINT: Record<string, [number, number]> = {
  hollow: [0x968264, 0], meadow: [0x968264, 0],
  thicket: [0x6b5541, 0.72], bog: [0x4e4337, 0.75], quarry: [0xbfb69c, 0.75], ridge: [0x9d9c92, 0.82], downs: [0xcdc6ae, 0.8],
};

export interface Maps {
  heightTex: THREE.DataTexture;
  biomeTex: THREE.DataTexture;
  marshTex: THREE.DataTexture;
  maskTex: THREE.DataTexture;
  noiseTex: THREE.DataTexture;
  /** rgb: the country's road earth, a: how much of it the road takes. */
  earthTex: THREE.DataTexture;
  /** CPU copies for gameplay lookups. */
  biome: Uint8Array;
  mask: Uint8Array;
  hollow: Float32Array;
}

/** Exposure to the sky at ground level. A spreading crown shelters more
 * ground than a sapling, and the overlapping skirts of adjacent trees join
 * before the deep shade immediately below their branches does. */
export function meadowShelter(ground: Heights, crowns: readonly { x: number; z: number; radius: number }[]): THREE.DataTexture {
  const spacing = 2 * HALF / MAP_N;
  const density = new Float32Array(MAP_N * MAP_N);
  const crownCover = new Float32Array(density.length);
  const weights: Record<string, number> = {};
  for (const crown of crowns) {
    zoneWeights(crown.x, crown.z, weights);
    const meadow = weights.meadow * smoothstep(32, 59, Math.hypot(crown.x, crown.z));
    if (meadow < 0.025) continue;
    // Richer turf and leaf mould run downhill from the drip line. Keep the
    // uphill edge short and let two nearby trees join along their bank.
    const gx = (ground.h(crown.x+2,crown.z)-ground.h(crown.x-2,crown.z))*0.25;
    const gz = (ground.h(crown.x,crown.z+2)-ground.h(crown.x,crown.z-2))*0.25;
    const slope = Math.hypot(gx,gz);
    const dx = -gx / Math.max(slope,0.001), dz = -gz / Math.max(slope,0.001);
    const width = 5.4 + crown.radius * 2.7;
    const length = width * (1.0 + 0.48 * smoothstep(0.04,0.36,slope));
    const drift = length-width;
    const cx = (crown.x + HALF) / spacing - 0.5;
    const cz = (crown.z + HALF) / spacing - 0.5;
    const cells = (length+drift)/spacing;
    const bearing = hash2(Math.round(crown.x), Math.round(crown.z), 347) * Math.PI * 2;
    for (let z = Math.max(0, Math.ceil(cz-cells)); z <= Math.min(MAP_N-1, Math.floor(cz+cells)); z++) {
      for (let x = Math.max(0, Math.ceil(cx-cells)); x <= Math.min(MAP_N-1, Math.floor(cx+cells)); x++) {
        const rx = (x-cx)*spacing - dx*drift, rz = (z-cz)*spacing - dz*drift;
        const along = rx*dx+rz*dz;
        const d = Math.sqrt((rx*rx+rz*rz)/(width*width)
          + along*along*(1/(length*length)-1/(width*width)));
        const cover = (1-smoothstep(0.13,1,d)) * meadow * Math.min(1, crown.radius/2.8);
        const index = z * MAP_N + x;
        density[index] += cover;
        // The leaf-mould extends downhill long after the actual branches
        // end. Keep a separate crown footprint for skylit grassy openings.
        const ax = (x-cx)*spacing, az = (z-cz)*spacing;
        const angle = Math.atan2(az,ax) - bearing;
        const spread = crown.radius * (1.31 + .27*Math.cos(3*angle) + .19*Math.cos(2*angle+.8));
        const shelter = 1-smoothstep(.48,1.38, Math.hypot(ax,az)/spread);
        crownCover[index] = Math.max(crownCover[index],shelter);

      }
    }
  }
  const data = new Uint8Array(density.length * 2);
  for (let i = 0; i < density.length; i++) {
    data[2*i] = Math.round(255 * (1-Math.exp(-1.20*density[i])));
    data[2*i+1] = Math.round(255*crownCover[i]);
  }
  const tex = new THREE.DataTexture(data, MAP_N, MAP_N, THREE.RGFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Under a tree, the turf and blades share the cooler soil around its roots.
 * Bake that into their existing colour lookup. Keep the illustrated map's CPU
 * palette separate and leave the live directional shadow to the renderer. */
export function shadeGroveFloor(maps: Maps, trunks: readonly { x: number; z: number; r: number; h: number }[]): Float32Array {
  const n = MAP_N, spacing = 2 * HALF / n;
  const shade = new Float32Array(n * n);
  for (const trunk of trunks) {
    // Wind carries leaves out beyond the root hollow into the edge of the crown.
    const radius = Math.min(11, 1.75 * (1 + trunk.h * 0.31 + trunk.r * 2.8));
    const cx = (trunk.x + HALF) / spacing - 0.5, cz = (trunk.z + HALF) / spacing - 0.5;
    const extent = radius / spacing;
    for (let j = Math.max(0, Math.ceil(cz - extent)); j <= Math.min(n - 1, Math.floor(cz + extent)); j++) {
      for (let i = Math.max(0, Math.ceil(cx - extent)); i <= Math.min(n - 1, Math.floor(cx + extent)); i++) {
        const distance = Math.hypot(i - cx, j - cz) / extent;
        const falloff = 1 - smoothstep(0.10, 1, distance);
        const k = j * n + i;
        shade[k] = Math.max(shade[k], falloff);
      }
    }
  }
  const rgb = maps.biome.slice();
  for (let k = 0; k < shade.length; k++) {
    const s = shade[k] * shade[k] * shade[k], i = k * 4;
    rgb[i] = Math.round(rgb[i] * (1 - 0.24 * s));
    rgb[i + 1] = Math.round(rgb[i + 1] * (1 - 0.18 * s));
    rgb[i + 2] = Math.round(rgb[i + 2] * (1 - 0.07 * s));
  }
  maps.biomeTex.image.data = rgb;
  maps.biomeTex.needsUpdate = true;
  return shade;
}

/** Unfiltered native mesh heights and aperture bits for world lighting. */
export function buildCaveVolume(H: Heights): THREE.DataTexture {
  const n = H.n;
  const data = new Float32Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    const offset = k * 4;
    data[offset] = H.floor[k];
    data[offset + 1] = H.ceil[k];
    data[offset + 2] = H.surf[k];
    if (i < n - 1 && j < n - 1 && H.caveCellOpen(i, j)) {
      data[offset + 3] = 4 + H.hole[j * (n - 1) + i];
    }
  }
  const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;
  return texture;
}

export function buildMaps(H: Heights): Maps {
  const n = MAP_N;
  // ---- heights, blurred heights, hollowness
  const hs = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    hs[j * n + i] = H.h(-HALF + ((i + 0.5) / n) * 500, -HALF + ((j + 0.5) / n) * 500);
  }
  const blur = boxBlur(boxBlur(hs, n, 9), n, 9);
  const hollow = new Float32Array(n * n);
  const hdata = new Uint16Array(n * n * 4);
  for (let k = 0; k < n * n; k++) {
    hollow[k] = sat((blur[k] - hs[k] + 1.5) / 9);
    hdata[k * 4] = THREE.DataUtils.toHalfFloat(hs[k]);
    hdata[k * 4 + 1] = THREE.DataUtils.toHalfFloat(blur[k]);
    hdata[k * 4 + 2] = THREE.DataUtils.toHalfFloat(hollow[k]);
    hdata[k * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
  }
  const heightTex = new THREE.DataTexture(hdata, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  heightTex.minFilter = heightTex.magFilter = THREE.LinearFilter;
  heightTex.wrapS = heightTex.wrapT = THREE.ClampToEdgeWrapping;
  heightTex.needsUpdate = true;

  // ---- biome tint
  const biome = new Uint8Array(n * n * 4), earth = new Uint8Array(n * n * 4);
  const marsh = new Uint8Array(n * n * 2);
  const horizonRays = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const horizonDistances = [3, 9, 24, 48];
  const ea = new THREE.Color();
  const w: Record<string, number> = {};
  const c = new THREE.Color(), c2 = new THREE.Color(), acc = new THREE.Color();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -HALF + ((i + 0.5) / n) * 500, z = -HALF + ((j + 0.5) / n) * 500;
    zoneWeights(x, z, w);
    const hub = 1 - smoothstep(32, 56, Math.hypot(x, z));
    acc.setRGB(0, 0, 0);
    const patch = sat(fbm(x * 0.02, z * 0.02, 3, 201) * 0.9 + 0.5);
    const marshWeight = (w.bog ?? 0) * (1 - hub);
    const cell = j * n + i;
    marsh[cell * 2] = Math.round(255 * marshWeight);
    if (LOOK === 'cel' && marshWeight > 0.01) {
      // Integrate the sky hidden by the actual bluffs. A ray rising by angle
      // a hides sin²(a) of diffuse skylight in that azimuth. Even distant
      // cliff feet keep this relief past the moving shadow-map boundary.
      let blockedSky = 0;
      for (const [dx, dz] of horizonRays) {
        let slope = 0;
        for (const reach of horizonDistances) {
          const ix = Math.max(0, Math.min(n - 1, i + dx * reach));
          const iz = Math.max(0, Math.min(n - 1, j + dz * reach));
          const metres = Math.hypot(ix - i, iz - j) * 500 / n;
          if (metres > 0) slope = Math.max(slope, (hs[iz * n + ix] - hs[cell]) / metres);
        }
        blockedSky += slope * slope / (1 + slope * slope);
      }
      marsh[cell * 2 + 1] = Math.round(255 * blockedSky / horizonRays.length);
    }
    let sum = 0;
    for (const key in w) {
      const t = BIOME_TINT[key];
      if (!t) continue;
      c.setHex(t[0], THREE.SRGBColorSpace); c2.setHex(t[1], THREE.SRGBColorSpace);
      if (key === 'bog' && LOOK === 'cel') {
        // The wet peat carries deeper sedge; the drier headland is a meadow
        // above it. Both colours are sampled by the standing grass as well.
        const upland = smoothstep(4, 24, hs[cell] - BOG_WATER_Y);
        c.setHex(0x2f563b).lerp(ea.setHex(0x416d3a), upland);
        c2.setHex(0x798949).lerp(ea.setHex(0x78984b), upland);
      }
      c.lerp(c2, patch);
      const ww = w[key] * (1 - hub);
      acc.r += c.r * ww; acc.g += c.g * ww; acc.b += c.b * ww; sum += ww;
    }
    c.setHex(BIOME_TINT.hollow[0], THREE.SRGBColorSpace).lerp(c2.setHex(BIOME_TINT.hollow[1], THREE.SRGBColorSpace), patch);
    acc.r += c.r * hub; acc.g += c.g * hub; acc.b += c.b * hub; sum += hub;
    acc.multiplyScalar(1 / sum);
    // store in sRGB bytes; the texture is tagged sRGB so the GPU hands back linear
    c.copy(acc).convertLinearToSRGB();
    const k = (j * n + i) * 4;
    biome[k] = Math.round(sat(c.r) * 255); biome[k + 1] = Math.round(sat(c.g) * 255); biome[k + 2] = Math.round(sat(c.b) * 255);
    // alpha: how lush (grass/flower density) — thin on the quarry and the high ridge
    const lush = 1 - 0.55 * (w.quarry ?? 0) - 0.14 * (w.ridge ?? 0) - 0.25 * (w.bog ?? 0);
    biome[k + 3] = Math.round(sat(lush) * 255);
    // the road's earth here
    let es = 0;
    ea.setRGB(0, 0, 0);
    for (const key in w) {
      const t = EARTH_TINT[key];
      if (!t || !t[1]) continue;
      const ww = w[key] * (1 - hub) * t[1];
      c.setHex(t[0], THREE.SRGBColorSpace);
      ea.r += c.r * ww; ea.g += c.g * ww; ea.b += c.b * ww; es += ww;
    }
    if (es > 1e-4) ea.multiplyScalar(1 / es);
    // the pit floor's dust is paler than the quarry road's: it lies in the walls' shade all morning
    const pitK = (1 - smoothstep(0.5, 1.5, hs[j * n + i] - QUARRY_FLOOR_Y)) * (Math.hypot(x - P.quarry_floor[0], z - P.quarry_floor[1]) < 80 ? 1 : 0);
    if (pitK > 0) { c.setHex(0xe4dcc4, THREE.SRGBColorSpace); ea.lerp(c, es > 1e-4 ? pitK * 0.9 : 1); es = Math.max(es, pitK); }
    if (es > 1e-4) ea.convertLinearToSRGB();
    earth[k] = Math.round(sat(ea.r) * 255); earth[k + 1] = Math.round(sat(ea.g) * 255); earth[k + 2] = Math.round(sat(ea.b) * 255); earth[k + 3] = Math.round(sat(es) * 255);
  }
  const marshTex = new THREE.DataTexture(marsh, n, n, THREE.RGFormat);
  marshTex.minFilter = marshTex.magFilter = THREE.LinearFilter;
  marshTex.needsUpdate = true;
  const biomeTex = new THREE.DataTexture(biome, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  biomeTex.colorSpace = THREE.SRGBColorSpace;
  biomeTex.minFilter = biomeTex.magFilter = THREE.LinearFilter;
  biomeTex.needsUpdate = true;
  const earthTex = new THREE.DataTexture(earth, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  earthTex.colorSpace = THREE.SRGBColorSpace;
  earthTex.minFilter = earthTex.magFilter = THREE.LinearFilter;
  earthTex.needsUpdate = true;

  // ---- masks: r road, g shore/wet, b flowers, a bare rock/scree
  const m = MASK_N;
  const mask = new Uint8Array(m * m * 4);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const x = -HALF + ((i + 0.5) / m) * 500, z = -HALF + ((j + 0.5) / m) * 500;
    const k = (j * m + i) * 4;
    const wob = fbm(x * 0.21, z * 0.21, 2, 301) * 0.9;
    const rd = roadDist(x, z) + wob;
    let road = 1 - smoothstep(-0.6, 0.7, rd);
    // the yard of the Hollow is trodden earth and cobble around the pond
    const dh = Math.hypot(x, z);
    const dp = Math.hypot(x - P.pond[0], (z - P.pond[1]) * 1.15);
    const yard = smoothstep(9.25, 10.45, dp + wob * 0.73) * (1 - smoothstep(12.55, 14.15, dp + wob * 1.4));
    road = Math.max(road, yard * 0.97);
    // Feet and hot ash wear the turf away around the nine fire bowls.
    const wickRadius = Math.hypot(x - P.nine_wicks[0], z - P.nine_wicks[1]);
    const wickCircuit = 1 - smoothstep(0.48, 1.42, Math.abs(wickRadius - 8.48 + wob * 0.42));
    road = Math.max(road, wickCircuit * 0.83);
    const h = H.h(x, z);
    // the quarry's pit floor is stone dust trodden hard, in worn patches; as turf it lay in the walls' shade as a
    // black-green lawn
    const pit = (1 - smoothstep(0.5, 1.5, h - QUARRY_FLOOR_Y)) * (Math.hypot(x - P.quarry_floor[0], z - P.quarry_floor[1]) < 80 ? 1 : 0);
    road = Math.max(road, pit * (0.82 + wob * 0.12));
    const [sd] = streamDist(x, z);
    let wet = 1 - smoothstep(1.5, 5.5, sd + wob);
    wet = Math.max(wet, 1 - smoothstep(0.0, 1.6, h - BOG_WATER_Y));
    // (the yard's pond has a kept bank: mud for a pace above the water and then turf, not a dark ring three wide)
    wet = Math.max(wet, (1 - smoothstep(0.0, 0.5, h - POND_Y)) * (dh < 60 ? 1 : 0));
    wet = Math.max(wet, (1 - smoothstep(0.0, 1.2, h - MILLPOND_Y)) * (Math.hypot(x - P.millpond[0], z - P.millpond[1]) < 40 ? 1 : 0));
    wet = Math.max(wet, (1 - smoothstep(0.0, 0.55, h - TARN_Y)) * (Math.hypot(x - P.tarn[0], z - P.tarn[1]) < 34 ? 1 : 0));
    const fl = sat(fbm(x * 0.035, z * 0.035, 3, 311) * 1.6 + 0.15) * (1 - road) * (1 - wet);
    const scree = sat(fbm(x * 0.05, z * 0.05, 3, 321) * 1.4 - 0.25);
    mask[k] = Math.round(road * 255); mask[k + 1] = Math.round(wet * 255); mask[k + 2] = Math.round(fl * 255); mask[k + 3] = Math.round(scree * 255);
  }
  const maskTex = new THREE.DataTexture(mask, m, m, THREE.RGBAFormat, THREE.UnsignedByteType);
  maskTex.minFilter = THREE.LinearMipmapLinearFilter; maskTex.magFilter = THREE.LinearFilter;
  maskTex.generateMipmaps = true;
  maskTex.needsUpdate = true;

  // ---- tiling noise: r,g,b = three decorrelated smooth noises, a = white-ish
  const q = 128;
  const nd = new Uint8Array(q * q * 4);
  const tile = (x: number, y: number, per: number, seed: number) => {
    // 4-corner blend makes value noise tile
    const u = x / per, v = y / per;
    const a = vnoise(x, y, seed), b = vnoise(x - per, y, seed), cc = vnoise(x, y - per, seed), d = vnoise(x - per, y - per, seed);
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + cc * (1 - u) * v + d * u * v;
  };
  for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) {
    const k = (j * q + i) * 4;
    const f = (s: number, fr: number) => {
      const per = fr;
      const x = (i / q) * per, y = (j / q) * per;
      return tile(x, y, per, s) * 0.6 + tile(x * 2, y * 2, per * 2, s + 7) * 0.28 + tile(x * 4, y * 4, per * 4, s + 13) * 0.12;
    };
    nd[k] = Math.round(sat(f(401, 6)) * 255);
    nd[k + 1] = Math.round(sat(f(411, 9)) * 255);
    nd[k + 2] = Math.round(sat(f(421, 16)) * 255);
    nd[k + 3] = Math.round(hash2(i, j, 431) * 255);
  }
  // stretch each smooth channel to the full range so shader thresholds have something to bite on
  for (let ch = 0; ch < 3; ch++) {
    let lo = 255, hi = 0;
    for (let k = ch; k < nd.length; k += 4) { if (nd[k] < lo) lo = nd[k]; if (nd[k] > hi) hi = nd[k]; }
    for (let k = ch; k < nd.length; k += 4) nd[k] = Math.round(((nd[k] - lo) / (hi - lo)) * 255);
  }
  const noiseTex = new THREE.DataTexture(nd, q, q, THREE.RGBAFormat, THREE.UnsignedByteType);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.minFilter = THREE.LinearMipmapLinearFilter; noiseTex.magFilter = THREE.LinearFilter;
  noiseTex.generateMipmaps = true;
  noiseTex.needsUpdate = true;

  G.uHeightTex.value = heightTex;
  G.uNoiseTex.value = noiseTex;
  return { heightTex, biomeTex, marshTex, maskTex, noiseTex, earthTex, biome, mask, hollow };
}

function boxBlur(src: Float32Array, n: number, r: number): Float32Array {
  const tmp = new Float32Array(n * n), out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let d = -r; d <= r; d++) { const ii = i + d; if (ii >= 0 && ii < n) { s += src[j * n + ii]; c++; } }
    tmp[j * n + i] = s / c;
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let d = -r; d <= r; d++) { const jj = j + d; if (jj >= 0 && jj < n) { s += tmp[jj * n + i]; c++; } }
    out[j * n + i] = s / c;
  }
  return out;
}

// ------------------------------------------------------------------ the live world map
export interface WakeSource { x: number; z: number; radius: number; /** 0..1, grows as the light spreads */ grow: number; }

/** How awake the land above is, with a separate volumetric cave-light bake. */
export class WorldMap {
  readonly n = MAP_N;
  readonly data = new Uint8Array(MAP_N * MAP_N * 4);
  readonly tex: THREE.DataTexture;
  readonly wake: WakeSource[] = [];
  readonly cave: CaveLight[] = [];
  /** the caves' own dim glow: never changes, and never adds up past its brightest source */
  readonly ambient: CaveLight[] = [];
  /** Added to wake everywhere (0 normally; 1 when the whole zone has woken). */
  baseWake = 0;
  dirty = true;
  private readonly caveLighting: CaveLightMap;
  private caveDirty = true;

  constructor(H: Heights) {
    this.tex = new THREE.DataTexture(this.data, MAP_N, MAP_N, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
    this.tex.needsUpdate = true;
    G.uWorldTex.value = this.tex;
    this.caveLighting = new CaveLightMap(H, this.n);
    G.uCaveLightTex.value = this.caveLighting.texture;
  }

  /** How awake the land is at a point, from the CPU copy. */
  wakeAt(x: number, z: number): number {
    const n = this.n;
    const i = Math.min(n - 1, Math.max(0, Math.floor(((x + HALF) / 500) * n)));
    const j = Math.min(n - 1, Math.max(0, Math.floor(((z + HALF) / 500) * n)));
    return this.data[(j * n + i) * 4 + 3] / 255;
  }

  /** Call after changing cave lights. */
  invalidateCave(): void { this.caveDirty = true; }

  update(): void {
    if (this.caveDirty) {
      this.caveLighting.update(this.ambient, this.cave);
      this.caveDirty = false;
    }
    if (!this.dirty) return;
    this.dirty = false;
    const n = this.n, d = this.data;
    const base = this.baseWake * 255;
    for (let k = 0; k < n * n; k++) d[k * 4 + 3] = base;
    for (const s of this.wake) {
      const r = s.radius * s.grow;
      if (r <= 0.5) continue;
      const i0 = Math.max(0, Math.floor(((s.x - r + HALF) / 500) * n)), i1 = Math.min(n - 1, Math.ceil(((s.x + r + HALF) / 500) * n));
      const j0 = Math.max(0, Math.floor(((s.z - r + HALF) / 500) * n)), j1 = Math.min(n - 1, Math.ceil(((s.z + r + HALF) / 500) * n));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = -HALF + ((i + 0.5) / n) * 500, z = -HALF + ((j + 0.5) / n) * 500;
        const t = Math.hypot(x - s.x, z - s.z) / r;
        if (t >= 1) continue;
        // a wide bright heart with a soft edge
        const a = 1 - smoothstep(0.55, 1, t);
        const k = (j * n + i) * 4 + 3;
        const v = a * 255;
        // overlapping lights add up a little, so two braziers clear more than one
        d[k] = Math.min(255, Math.max(d[k], v) + Math.min(d[k], v) * 0.5);
      }
    }
    this.tex.needsUpdate = true;
  }
}

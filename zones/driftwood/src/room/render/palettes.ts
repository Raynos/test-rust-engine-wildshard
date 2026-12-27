// The colour script (V3 plan 5.1 item 9): one palette for each place, laid over the hour's. The rig in sky.ts asks
// here, by where the lens is, what the light, the shade and the air are; the Deep's ground colours stand beside them
// so that a place is written in one row. A place's palette is whole inside it and gone by about its own width out,
// so sailing from one to the next is a slow change and never a cut. Colours only: no draw, pass or read.

import * as THREE from 'three';
import { PLACES } from '../world/layout.ts';
import type { PlaceId } from '../world/layout.ts';

/** the Dry Deep's rig: key light, the fill from above, the fill from below, the air far off and how thick it is */
export interface DeepPalette { sun: number; sunK: number; sky: number; skyK: number; ground: number; groundK: number; air: number; thick: number; rim: number }
/** the Deep between its places: rose and pearl ground in gold light, violet in shade, the sea's teal far off */
export const DEEP_BASE: DeepPalette = { sun: 0xffdcb4, sunK: 0.86, sky: 0xa48ee6, skyK: 0.66, ground: 0xb06ab8, groundK: 0.5, air: 0x2b9cb0, thick: 0.0046, rim: 0xffe6cc };
export const DEEP_PLACES: Partial<Record<PlaceId, Partial<DeepPalette>>> = {
  // rose sand, pearl shells, gold shafts
  dunes: { sun: 0xffd8ae, sunK: 0.98, sky: 0xac92e8, skyK: 0.7, air: 0x3cacbe },
  // the village: lantern gold on slate violet; the key steps back so the lanterns are the light
  lanternroot: { sun: 0xc8b8ff, sunK: 0.42, sky: 0x766ade, skyK: 0.56, ground: 0x7a44b4, groundK: 0.5, air: 0x2278a8, rim: 0xffd8a0 },
  // the seat of the sea: royal blue and white gold
  throne: { sun: 0xd4ecff, sunK: 0.76, sky: 0x6a7ee6, skyK: 0.62, ground: 0x5a46b8, groundK: 0.46, air: 0x1f7cc0, thick: 0.0042, rim: 0xfff0c0 },
  // under the volcano: ember light from below, plum smoke
  forge: { sun: 0xffc08a, sunK: 1.05, sky: 0x9a80c0, skyK: 0.66, ground: 0xff7040, groundK: 0.7, air: 0xc87058, thick: 0.0042, rim: 0xffb060 },
  // the standing kelp: gold-green light in bottle-green air
  kelpwood: { sun: 0xf2f2a0, sunK: 0.74, sky: 0x5cb8a4, skyK: 0.62, ground: 0x3a7a5a, groundK: 0.46, air: 0x1f8a74, thick: 0.0056, rim: 0xe8ffb0 },
  // Glasswater: aquamarine and white, the coolest and clearest air
  falls: { sun: 0xe6fff6, sunK: 0.84, sky: 0x6cb0ec, skyK: 0.64, ground: 0x4a78c8, groundK: 0.44, air: 0x48b8cc, thick: 0.004, rim: 0xe0ffff },
  // the Bonefields: ivory under a dusty lavender dusk
  bonefields: { sun: 0xffeccc, sunK: 1.0, sky: 0xaea0dc, skyK: 0.72, ground: 0x9a78b8, groundK: 0.5, air: 0x9aa0c8, thick: 0.0046, rim: 0xfff0d0 },
  // Anglers' Hollow: magenta night lit by its own lures
  hollow: { sun: 0xd89cff, sunK: 0.46, sky: 0x6a44c8, skyK: 0.5, ground: 0xb03a9c, groundK: 0.46, air: 0x4a2a8a, thick: 0.0062, rim: 0xff9ce0 },
  // Stormglass: ice cyan, lightning white
  quarry: { sun: 0xdcf4ff, sunK: 0.86, sky: 0x6a9cf0, skyK: 0.52, ground: 0x6a6ad8, groundK: 0.44, air: 0x68b0dc, thick: 0.0048, rim: 0xe8ffff },
  // the Drowned Fleet: amber timber in sea green
  fleet: { sun: 0xffcf94, sunK: 0.8, sky: 0x6a9ac4, skyK: 0.62, ground: 0x6a5a8c, groundK: 0.42, air: 0x1f7a80, thick: 0.0056, rim: 0xffd8a0 },
  // Maelstrom Keep: iron and emerald under the spinning wall
  keep: { sun: 0xc4ffe0, sunK: 0.72, sky: 0x5a94c0, skyK: 0.62, ground: 0x4a4a9c, groundK: 0.46, air: 0x1a8c84, thick: 0.0054, rim: 0xb8ffe0 },
  // the Sunken Palace: old gold on wine
  palace: { sun: 0xffe09a, sunK: 0.84, sky: 0x9a7ad0, skyK: 0.62, ground: 0x9a3a78, groundK: 0.44, air: 0x3a6a9c, rim: 0xffe0a0 },
};

/** (a horizon that leans yellow mixes with the day's blue into green: lean it to rose or white instead) */
/** a surface place, as what it does to the hour's own colours: each is a colour and how far the day goes to it */
export interface SkyPalette { zenith?: number; mid?: number; horizon?: number; sun?: number; shade?: number; k: number }
export const SKY_PLACES: Partial<Record<PlaceId, SkyPalette>> = {
  // home: the plain bright day, a touch of butter in the light
  driftwood: { sun: 0xfff0b8, k: 0.35 },
  // the port: cream light, a milky morning horizon
  port: { mid: 0x74c0f0, horizon: 0xfbe8e0, sun: 0xffecc0, shade: 0xb4a4e8, k: 0.55 },
  cutthroat: { mid: 0x74c0f0, horizon: 0xfbe8e0, sun: 0xffecc0, shade: 0xb4a4e8, k: 0.55 },
  // Lighthouse Rock: hard clear northern blue
  lighthouse: { zenith: 0x0f5ad4, mid: 0x4aa2f4, horizon: 0xdceeff, sun: 0xfffaf0, shade: 0xa4b8fa, k: 0.6 },
  // the wreck: steel and mauve, a sky that has not finished with her
  wreck: { zenith: 0x3a62c0, mid: 0x86a0dc, horizon: 0xdcd4ec, shade: 0xa892e8, k: 0.6 },
  // Stiltwick: rose morning
  stiltwick: { zenith: 0x3c7ae0, mid: 0x9ab8f0, horizon: 0xffe0d8, sun: 0xffe6c0, shade: 0xc4a0ec, k: 0.6 },
  // the atoll: lagoon light, turquoise to the top
  atoll: { zenith: 0x0f86e0, mid: 0x48c4f0, horizon: 0xd8f8ff, sun: 0xfffbe0, shade: 0x9cc4f4, k: 0.65 },
  // Mossback: green-gold under jungle haze
  mossback: { zenith: 0x2a86cc, mid: 0x6cc0dc, horizon: 0xd6f2e8, sun: 0xfcf0a0, shade: 0x94b4e4, k: 0.65 },
  // Skull Cove: brass and bad weather
  skull: { zenith: 0x3a6cae, mid: 0x9aaed0, horizon: 0xffdcc8, sun: 0xffe49c, shade: 0xa48cd8, k: 0.65 },
  // Emberpeak: rust smoke, copper light
  ember: { zenith: 0x5a58b4, mid: 0xbc8cac, horizon: 0xffc8a0, sun: 0xffcf98, shade: 0xb884cc, k: 0.65 },
  // the Maelstrom: bruised violet over emerald water
  maelstrom: { zenith: 0x2c3c84, mid: 0x5a6ca8, horizon: 0xc8c8dc, sun: 0xffe2b0, shade: 0x8c88d8, k: 0.6 },
  hermit: { zenith: 0x3a8ae0, mid: 0x8ccaf0, horizon: 0xfff0cc, sun: 0xfff0c0, k: 0.5 },
  stormwatch: { zenith: 0x1c3a94, mid: 0x4a72c0, horizon: 0xb8cce8, shade: 0x7c90e8, k: 0.6 },
  teeth: { zenith: 0x243c74, mid: 0x5c80a4, horizon: 0xc4dcd0, shade: 0x7c98d0, k: 0.65 },
  lastlight: { zenith: 0x4a4cb8, mid: 0xa88cd0, horizon: 0xffd0c0, sun: 0xffd8a8, shade: 0xb08ce0, k: 0.65 },
};

interface Row<T> { x: number; z: number; r: number; p: T }
const rows = <T>(o: Partial<Record<PlaceId, T>>): Row<T>[] => Object.entries(o).map(([id, p]) => { const q = PLACES.find((v) => v.id === id)!; return { x: q.x, z: q.z, r: q.r, p: p as T }; });
const DEEP_ROWS = rows(DEEP_PLACES), SKY_ROWS = rows(SKY_PLACES);
/** how much of a place's palette stands at x, z: whole to 0.8 of its radius, gone at 1.5 */
const near = (q: Row<unknown>, x: number, z: number): number => 1 - THREE.MathUtils.smoothstep(Math.hypot(x - q.x, z - q.z), q.r * 0.8, q.r * 1.5 + 10);

const tc = new THREE.Color();
export interface DeepRig { sun: THREE.Color; sky: THREE.Color; ground: THREE.Color; air: THREE.Color; rim: THREE.Color; thick: number }
const rig: DeepRig = { sun: new THREE.Color(), sky: new THREE.Color(), ground: new THREE.Color(), air: new THREE.Color(), rim: new THREE.Color(), thick: 0 };
/** the Deep's light at x, z (linear, strength included). The same object each time. */
export function deepPalette(x: number, z: number): DeepRig {
  const B = DEEP_BASE;
  rig.sun.set(B.sun).multiplyScalar(B.sunK); rig.sky.set(B.sky).multiplyScalar(B.skyK); rig.ground.set(B.ground).multiplyScalar(B.groundK);
  rig.air.set(B.air); rig.rim.set(B.rim); rig.thick = B.thick;
  for (const q of DEEP_ROWS) {
    const w = near(q, x, z);
    if (w <= 0) continue;
    const p = { ...B, ...q.p };
    rig.sun.lerp(tc.set(p.sun).multiplyScalar(p.sunK), w); rig.sky.lerp(tc.set(p.sky).multiplyScalar(p.skyK), w);
    rig.ground.lerp(tc.set(p.ground).multiplyScalar(p.groundK), w); rig.air.lerp(tc.set(p.air), w); rig.rim.lerp(tc.set(p.rim), w);
    rig.thick += (p.thick - rig.thick) * w;
  }
  return rig;
}

/** Lays the surface places near x, z over the hour's sky and light. `day` is how much of the day is left (none by night). */
export function skyPalette(x: number, z: number, day: number, to: { zenith: THREE.Color; mid: THREE.Color; horizon: THREE.Color; sun: THREE.Color; shade: THREE.Color }): void {
  if (day <= 0) return;
  for (const q of SKY_ROWS) {
    const w = near(q, x, z) * q.p.k * day;
    if (w <= 0) continue;
    const p = q.p;
    if (p.zenith !== undefined) to.zenith.lerp(tc.set(p.zenith), w);
    if (p.mid !== undefined) to.mid.lerp(tc.set(p.mid), w);
    if (p.horizon !== undefined) to.horizon.lerp(tc.set(p.horizon), w);
    // (light and shade keep their own strength: only the hue moves)
    for (const [c, h] of [[to.sun, p.sun], [to.shade, p.shade]] as const) if (h !== undefined) { const l = lum(c); tc.set(h); tc.multiplyScalar(l / Math.max(lum(tc), 1e-4)); c.lerp(tc, w); }
  }
}
const lum = (c: THREE.Color): number => c.r * 0.3 + c.g * 0.55 + c.b * 0.15;

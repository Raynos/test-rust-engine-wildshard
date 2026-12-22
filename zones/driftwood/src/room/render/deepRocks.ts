// Where the rock library stands in the Dry Deep (lane K2; tools/blender/sets/rocks.py; bible §5.6, §5.7): crags,
// fins, spires and shelves of jointed block set into the steep faces of the land, so a cliff reads as fractured
// rock and not as a smooth slope. Pure: a plan of kit placements from the ground function alone, which the Deep's
// sites lay into their own meshes (no draw is added). Rock is laid only where the land is too steep to walk
// (over 51 degrees, the walk limit is 50), standing in front of the slope from its foot, so it needs no collider
// and can close no path.
import type * as THREE from 'three';
import { T } from './geo.ts';

export type RockPlace = { name: string; m: THREE.Matrix4; tint: number };
type G = (x: number, z: number) => number;

/** the Deep's stone, as the land's own cliffs are tinted (the kit rock is baked near-white and takes the tint) */
const TINT = [0x6c6cb4, 0x7a74bc, 0x5e5c9c, 0x6a64ac];
const hash = (a: number, b: number, c: number): number => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

/**
 * Rock for the steep faces inside the ring r0..r1 round (cx, cz), one try per `step` metres each way. `keep`
 * turns a spot down (a face another piece already covers). At most `max` pieces, the tallest faces first.
 */
export function cliffPlan(g: G, cx: number, cz: number, r0: number, r1: number, max: number, step = 7, keep?: (x: number, z: number) => boolean): RockPlace[] {
  const grad = (x: number, z: number): [number, number, number] => { const dx = (g(x + 1.5, z) - g(x - 1.5, z)) / 3, dz = (g(x, z + 1.5) - g(x, z - 1.5)) / 3; return [Math.hypot(dx, dz), dx, dz]; };
  const found: { rise: number; p: RockPlace }[] = [];
  const n = Math.ceil(r1 / step);
  for (let ix = -n; ix <= n; ix++) for (let iz = -n; iz <= n; iz++) {
    const x = cx + (ix + hash(ix, iz, 1) - 0.5) * step, z = cz + (iz + hash(ix, iz, 2) - 0.5) * step, r = Math.hypot(x - cx, z - cz);
    if (r < r0 || r > r1 || (keep && !keep(x, z))) continue;
    const [sl, dx, dz] = grad(x, z);
    if (sl < 1.25) continue;
    const ux = -dx / sl, uz = -dz / sl;                     // downhill
    // down the face to its foot, then how far it rises behind the foot
    let fx = x, fz = z;
    for (let k = 0; k < 14 && g(fx, fz) - g(fx + ux, fz + uz) > 0.8; k++) { fx += ux; fz += uz; }
    const fy = g(fx, fz), rise = g(fx - ux * 6, fz - uz * 6) - fy;
    if (rise < 2.6 || (keep && !keep(fx, fz))) continue;
    // is the face as steep to either side? (a long run of blocks wants a wide face)
    const tx = -uz, tz = ux, wide = grad(x + tx * 5, z + tz * 5)[0] > 0.9 && grad(x - tx * 5, z - tz * 5)[0] > 0.9;
    const yaw = Math.atan2(ux, uz), h = hash(ix, iz, 3), k = 0.9 + hash(ix, iz, 4) * 0.4, tint = TINT[Math.floor(hash(ix, iz, 5) * TINT.length)];
    let name: string, back: number, sink: number, sc = k;
    if (rise >= 5.2 && wide) { name = 'crag-a'; /* (crag-b, the long run, is twice the triangles: kept for hand placement) */ back = 2.7 * k; sink = 0.5; }
    else if (rise >= 5.2) { name = h < 0.3 ? 'fin-a' : h < 0.55 ? 'fin-c' : h < 0.8 ? 'spire-b' : 'fin-b'; back = name === 'spire-b' ? 1.6 * k : 0.6 * k; sink = 0.5; }
    else { name = wide ? (h < 0.5 ? 'shelf-b' : 'shelf-a') : h < 0.5 ? 'slab-a' : 'boulder-b'; back = 1.4 * k; sink = 0.35; sc = k * (rise < 3.6 ? 0.9 : 1.2); }
    found.push({ rise: rise + hash(ix, iz, 6), p: { name, m: T(fx - ux * back, fy - sink, fz - uz * back, 0, yaw + (hash(ix, iz, 7) - 0.5) * 0.3, 0, sc), tint } });
  }
  found.sort((a, b) => b.rise - a.rise);
  return found.slice(0, max).map((f) => f.p);
}

// ---------------------------------------------------------------- the Coral Gardens' reef shelves
// The seaward slope of Halo Atoll's shelf under the Coral Gardens lens (lens at (130, 68) looking toward
// (104, 92)) was one smooth pale slope (critic r6 F2). Three rows of broad stone shelves step it: each row
// follows a contour (-14.5, -9.5 and -5 m), each shelf faces downhill with its back in the slope and its top
// about 1.2 m over the sand, so from the swimmer's camera the slope reads as terraces. No collider (the hero
// swims here); a shelf keeps 8 m clear of the quest's clam and net.
const REEF_KEEP: [number, number][] = [[112, 74], [122, 105], [119, 79], [124, 74]];   // the clam, the net, and where the lens' swimmer and the lens itself are
const REEF_ROWS: [number, number, number[]][] = [[-14.5, 12, [-12, 2, 16, 30]], [-9.5, 19, [-5, 9, 23]], [-5, 26, [-12, 2, 16, 30]]];
const REEF_KIND: [string, number, number, number][] = [['shelf-b', 1.7, 8.0, 2.16], ['shelf-a', 2.3, 5.7, 1.56], ['shelf-b', 1.85, 8.0, 2.16], ['slab-a', 2.5, 4.5, 1.9]];
/** stone in sand: the slope's own warm sand, a third darker, so a shelf reads as rock and not as glass under the water's blue */
const REEF_TINT = [0xb4a482, 0xa89a7c, 0xbcae8c];

function reef(g: G): { p: RockPlace; top: { x: number; y: number; z: number; r: number } }[] {
  const ux = -0.734, uz = 0.678, vx = -0.678, vz = -0.734, out: ReturnType<typeof reef> = [];
  REEF_ROWS.forEach(([h, d0, ss], r) => ss.forEach((s0, i) => {
    let x = 130 + ux * d0 + vx * s0, z = 68 + uz * d0 + vz * s0, gx = 0, gz = 0, sl = 1;
    // to the row's own contour, along the fall line
    for (let k = 0; k < 10; k++) { gx = (g(x + 2, z) - g(x - 2, z)) / 4; gz = (g(x, z + 2) - g(x, z - 2)) / 4; sl = Math.hypot(gx, gz) || 1e-3; const st = Math.max(-3, Math.min(3, (h - g(x, z)) / sl)); x += (gx / sl) * st; z += (gz / sl) * st; }
    if (Math.abs(g(x, z) - h) > 1.2 || sl < 0.25 || REEF_KEEP.some(([kx, kz]) => Math.hypot(x - kx, z - kz) < 8)) return;
    const [name, k0, w, hh] = REEF_KIND[(r + i) % 4], sc = k0 * (0.92 + hash(r, i, 12) * 0.16), H = hh * sc, top = h + 1.2;
    out.push({
      p: { name, m: T(x + (gx / sl) * 1.5, top - H, z + (gz / sl) * 1.5, 0, Math.atan2(-gx / sl, -gz / sl) + (hash(r, i, 13) - 0.5) * 0.24, 0, sc), tint: REEF_TINT[(r * 2 + i) % 3] },
      top: { x, y: top, z, r: w * sc * 0.36 },
    });
  }));
  return out;
}
// ---------------------------------------------------------------- the Trench's lip under the Coral Gardens
// East of the reef the bed steepens to 45-53 degrees for some 8 m (x 122-130 at z 72-90) and then plunges into
// the Trench, -22 m to -70 m within 8 m. The land paints that bank as stone, and under water the paint alone read
// as a flat dark patch with a stepped outline across the foreground of the Coral Gardens lens (critic r7). Broken
// rock stands on it in four ragged rows that follow the contours, the first along the paint's upper edge: shelves
// and slabs at the brow, boulders and slabs down the bank, shelves and boulders on the lip over the drop. Each piece is seated by its downhill foot, so its
// back is in the bed and its front stands as a step, drawn taller where the bank is steep so its top clears the bed. Only where the bed is steeper than 31 degrees; no collider
// (the hero swims here, and the bank is at or over the walk limit).
const LIP_KEEP: [number, number, number][] = [[112, 74, 6], [122, 105, 8], [119, 79, 2]];   // the clam, the net, the lens' swimmer
/** [contour, metres between seeds, the first seed's z, the kinds] */
const LIP_ROWS: [number, number, number, number[]][] = [[-13.3, 6.4, 62, [1, 0, 1, 5, 0]], [-16.4, 5.8, 65, [0, 3, 5, 4, 1]], [-19.6, 6.2, 62.5, [3, 4, 2, 5, 3]], [-22.6, 6.8, 61, [1, 3, 0, 4]]];
/** [piece, least scale, most scale, width, height, depth, has a flat top] (rocks.py's sizes) */
const LIP_KIND: [string, number, number, number, number, number, boolean][] = [
  ['slab-a', 1.25, 1.6, 4.5, 1.9, 2.8, true], ['shelf-a', 1.15, 1.5, 5.7, 1.6, 3.7, true], ['boulder-c', 1.5, 2.2, 1.6, 1.2, 1.6, false],
  ['boulder-b', 1.2, 1.7, 3.4, 2.1, 2.8, false], ['boulder-a', 1.3, 1.8, 2.7, 1.6, 2.2, false], ['slab-a', 1.0, 1.3, 4.5, 1.9, 2.8, true]];
/** the bank's own stone, paler than the land's paint of it so a lit top reads against the bed */
const LIP_TINT = [0x9fb4b0, 0x8fa6a8, 0xaebdb4, 0x98aeae];

function lip(g: G): { p: RockPlace; top: { x: number; y: number; z: number; r: number } | null }[] {
  const out: ReturnType<typeof lip> = [];
  LIP_ROWS.forEach(([h, step, z0, kinds], r) => {
    for (let i = 0; z0 + i * step < 100; i++) {
      let x = 125, z = z0 + i * step + (hash(r, i, 21) - 0.5) * 2.4, gx = 0, gz = 0, sl = 1;
      // to the row's own contour, along the fall line
      for (let k = 0; k < 12; k++) { gx = (g(x + 1.5, z) - g(x - 1.5, z)) / 3; gz = (g(x, z + 1.5) - g(x, z - 1.5)) / 3; sl = Math.hypot(gx, gz) || 1e-3; const st = Math.max(-2.5, Math.min(2.5, (h - g(x, z)) / sl)); x += (gx / sl) * st; z += (gz / sl) * st; }
      if (!(Math.abs(g(x, z) - h) < 1.0) || sl < 0.6 || sl > 3 || LIP_KEEP.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr)) continue;
      const [name, s0, s1, w, hh, d, flat] = LIP_KIND[kinds[i % kinds.length]], sc = s0 + (s1 - s0) * hash(r, i, 22);
      const ux = -gx / sl, uz = -gz / sl, half = d * sc * 0.5;                    // downhill
      // seated by its downhill foot: the lowest of the bed under its front edge, a little in
      const fy = Math.min(g(x + ux * half, z + uz * half), g(x + ux * half - uz * w * sc * 0.3, z + uz * half + ux * w * sc * 0.3), g(x + ux * half + uz * w * sc * 0.3, z + uz * half - ux * w * sc * 0.3));
      if (!(fy > -60)) continue;                                                   // (the Trench's own hole is under its front)
      // (on the lip the front overhangs the drop: it is sunk no deeper than its own height and a quarter)
      const y = Math.max(fy - 0.25, h - hh * sc * 1.1), sy = Math.max(1, Math.min(1.5, (h + 1.1 - y) / (hh * sc))), top = y + hh * sc * sy;
      const yaw = Math.atan2(ux, uz) + (hash(r, i, 23) - 0.5) * 0.7;
      out.push({
        p: { name, m: T(x, y, z, (hash(r, i, 24) - 0.5) * 0.14, yaw, (hash(r, i, 25) - 0.5) * 0.18, sc, sc * sy, sc), tint: LIP_TINT[Math.floor(hash(r, i, 26) * LIP_TINT.length)] },
        top: flat ? { x: x + ux * half * 0.45, y: top, z: z + uz * half * 0.45, r: Math.min(w * 0.3, d * 0.26) * sc } : null,
      });
    }
  });
  return out;
}
/** the Trench lip's rock as kit placements, drawn with the reef's in the Halo Atoll site's mesh */
export function lipPlan(g: G): RockPlace[] { return lip(g).map((r) => r.p); }
/** one disc per flat top on the Trench's lip (centre of the part that stands out of the bed, height, radius), as `reefTops` gives the reef's: for the scatter's coral */
export function rimTops(g: G): { x: number; y: number; z: number; r: number }[] { return lip(g).flatMap((r) => (r.top ? [r.top] : [])); }

/** the Coral Gardens' reef shelves and the Trench lip's rock as kit placements (rock library), for the Halo Atoll site's mesh; `g` is the upper land */
export function reefPlan(g: G): RockPlace[] { return [...reef(g).map((r) => r.p), ...lipPlan(g)]; }
/** one disc per shelf top (centre, height of the top, radius), for the scatter to cluster coral on the tops and at each step's foot */
export function reefTops(g: G): { x: number; y: number; z: number; r: number }[] { return reef(g).map((r) => r.top); }

// The Dry Deep: settlements and landmarks under the held-up sea. Each function returns one Site.

import * as THREE from 'three';
import { gullBanner } from './deep/gullMark.ts';
import { T, mixc } from './geo.ts';
import { drownedCourt } from './deep/court.ts';
import { mawsCourtyard } from './deep/descent.ts';
import { LOOK_NEW } from './look.ts';
import { CEIL, rampClear } from '../world/layout.ts';
import { Site, WOOD, STONE } from './models/kit.ts';
import { glowc, woundTrunk } from './models/flora.ts';
import { hasKit } from './kit/pieces.ts';
import { cliffPlan } from './deepRocks.ts';
import { ship } from './models/ship.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export type G = (x: number, z: number) => number;
const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
const BONE = 0xe6e2d6, BONE2 = 0xb8c0d8;
const WARM = [0xffc878, 0xff9a6a, 0x9fffe0, 0xffe07a, 0xff9ad8, 0x9fe8ff];
/** the pendants over Lanternroot are cut jewels in rose, amber and sea-blue (gaps r1) */
const JEWEL = [0xff4fb8, 0xffa030, 0x38d8ff, 0xffd040, 0xff7040, 0x50ffd0];
/** a Blender kit piece (tools/blender/sets/deep.py, rocks.py) in place of what `code` draws; `code` still lays the colliders and lights */
const kit = (s: Site) => (name: string, m: THREE.Matrix4, code: () => void, tint?: number) => s.piece(name, m, code, tint, true); // (true: casts from what the code drew, not from itself)
/** the rock library on the steep faces round a place (render/deepRocks.ts): crags, fins, spires and shelves, merged into this site's mesh */
function cliffRocks(s: Site, g: G, cx: number, cz: number, r0: number, r1: number, max: number, keep?: (x: number, z: number) => boolean): void {
  if (!hasKit('crag-a')) return;
  for (const p of cliffPlan(g, cx, cz, r0, r1, max, 7, keep)) s.piece(p.name, p.m, () => {}, p.tint, true); // (no shadow of its own: it stands in the face's)
}

/** a finished sword hung by its pommel, point down: two ground faces to each side, a brass guard, a bound grip (one of them still hot) */
function hungBlade(s: Site, x: number, y: number, z: number, hot: boolean, yaw: number): void {
  const M = T(x, y, z, 0, yaw, 0), at = (a: number, b: number, c: number): THREE.Vector3 => V(a, b, c).applyMatrix4(M);
  const lit = hot ? glowc(0xffb45a, 0.8) : 0xd4def0, dim = hot ? glowc(0xff7a2a, 0.7) : 0x8a96b8;
  s.plain(() => {
    for (const e of [1, -1]) for (const h of [1, -1]) { // (each half of each side its own plane: a ridge down the middle)
      const c = e * h > 0 ? lit : dim;
      s.b.quad(at(0, -0.4, 0.04 * e), at(0.13 * h, -0.4, 0), at(0.1 * h, -1.2, 0), at(0, -1.2, 0.034 * e), c, true).quad(at(0, -1.2, 0.034 * e), at(0.1 * h, -1.2, 0), at(0.006 * h, -1.52, 0), at(0, -1.52, 0.004 * e), c, true);
    }
    s.b.box(0.42, 0.075, 0.12, 0xd9a03a, T(x, y - 0.37, z, 0, yaw, 0)).cyl(0.036, 0.042, 0.26, 6, 0x6a3a30, T(x, y - 0.34, z)).octa(0.075, 0xd9a03a, T(x, y - 0.04, z));
  });
}

/** A lantern on a long vine hanging from the island above. */
function hangLantern(s: Site, x: number, yTop: number, z: number, yLamp: number, color: number, k = 1): void {
  s.rope(V(x, yTop, z), V(x, yLamp + 0.5 * k, z), 0, LOOK_NEW ? 0.05 : 0.035, 0x4a6a5a);
  s.b.cyl(0.2 * k, 0.26 * k, 0.12 * k, 6, 0x2a2a4a, T(x, yLamp + 0.5 * k, z));
  // a faceted pendant: a tall cut jewel under the cel look, big enough to read as one from across the square
  if (LOOK_NEW) {
    s.b.octa(0.46 * k, glowc(color, 0.95), T(x, yLamp - 0.1 * k, z, 0, x * 0.7, 0, 1, 1.6, 1));
    // (gap list r2: "faceted pendant cages".) The jewel hangs in a cage of dark metal: four ribs from the cap
    // out to its waist and four in again to the finial under it
    for (let i = 0; i < 4; i++) {
      const cxx = [1, 0, -1, 0][i], czz = [0, 1, 0, -1][i];
      s.b.box(0.04 * k, 0.68 * k, 0.04 * k, 0x1e1e36, T(x + cxx * 0.37 * k, yLamp + 0.2 * k, z + czz * 0.37 * k, -czz * 0.44, 0, cxx * 0.44));
      s.b.box(0.04 * k, 0.86 * k, 0.04 * k, 0x1e1e36, T(x + cxx * 0.3 * k, yLamp - 0.48 * k, z + czz * 0.3 * k, czz * 0.5, 0, -cxx * 0.5));
    }
    s.b.cone(0.1 * k, 0.26 * k, 4, 0x1e1e36, T(x, yLamp - 0.88 * k, z, Math.PI, 0, 0));
  }
  else s.b.octa(0.34 * k, glowc(color, 1.3), T(x, yLamp, z, 0, x * 0.7, 0, 1, 1.35, 1));
  s.b.cone(0.1 * k, 0.3 * k, 4, 0x2a2a4a, T(x, yLamp - 0.42 * k, z, Math.PI, 0, 0));
  s.light(x, yLamp, z, color, 9 * k, true);
}

/** A Glimmerfolk house: the Blender kit's gilled mushroom cottage (render/kit, tools/blender/sets/lanternroot.py: built
 *  at r = 2.6, its cap tinted `cap`); capHutCode still lays the collider and the door's light, and draws without the kit. */
function capHut(s: Site, x: number, y: number, z: number, yaw: number, r: number, cap: number, glow: number): void {
  s.piece('cap-cottage', T(x, y - 0.2, z, 0, yaw, 0, r / 2.6, r / 2.6, r / 2.6), () => capHutCode(s, x, y, z, yaw, r, cap, glow), cap, true);
}
/** A Glimmerfolk house: a fat mushroom with a glowing door and window. */
function capHutCode(s: Site, x: number, y: number, z: number, yaw: number, r: number, cap: number, glow: number): void {
  const m = T(x, y - 0.2, z, 0, yaw, 0), h = r * 1.25;
  s.b.lathe([[r * 0.95, 0], [r * 1.05, h * 0.45], [r * 0.8, h]], 8, (p) => mixc(0xe8e0f4, 0xb8a8dc, Math.max(0, Math.min(1, 1 - p.y / h))), m, { jitter: 0.05 });
  if (LOOK_NEW) {
    // the cap is a full dome: a rolled pale lip, the colour deepest above it and lightening to the crown, a few
    // pale spots, and cream gills underneath that the door's light catches
    const capM = m.clone().multiply(T(0, h - 0.1, 0)), capInv = capM.clone().invert(), lp = V(0, 0, 0);
    // the kit hands a colour function world positions: bring them back to the cap's own frame
    const capCol = (w: THREE.Vector3): THREE.Color => {
      const t = Math.max(0, Math.min(1, lp.copy(w).applyMatrix4(capInv).y / (r * 1.14)));
      if (t < 0.17) return mixc(0xfff0dc, cap, 0.25);
      return t < 0.5 ? mixc(mixc(cap, 0x2a1460, 0.22), cap, (t - 0.17) / 0.33) : mixc(cap, 0xffffff, (t - 0.5) * 0.5);
    };
    const prof: [number, number][] = [[r * 1.46, 0], [r * 1.6, r * 0.1], [r * 1.63, r * 0.24], [r * 1.56, r * 0.42], [r * 1.36, r * 0.66], [r * 1.04, r * 0.88], [r * 0.62, r * 1.04], [r * 0.24, r * 1.12], [0.001, r * 1.14]];
    s.b.lathe(prof, 18, capCol, capM, { jitter: 0.02 });
    // spots: low pale buttons lying on the dome
    const seed = Math.abs(Math.round(x * 13 + z * 7));
    for (let i = 0; i < 7; i++) {
      const q = Math.sin((seed + i) * 127.1) * 43758.5, u = q - Math.floor(q), k = 3 + ((i + seed) % 3), f = 0.25 + u * 0.5;
      const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], pr = r0 + (r1 - r0) * f, py = y0 + (y1 - y0) * f;
      const tilt = Math.atan2(y1 - y0, r0 - r1) - Math.PI / 2, a = i * 0.9 + u * 0.5, sr = r * (0.13 + u * 0.12) * (k === 5 ? 0.8 : 1);
      s.b.lathe([[sr, -0.02], [sr * 0.8, 0.035], [0.001, 0.055]], 8, mixc(0xfff4e4, cap, 0.14), capM.clone().multiply(T(Math.cos(a) * pr, py, Math.sin(a) * pr, 0, -a, tilt)), { jitter: 0.01 });
    }
    s.b.lathe([[r * 0.8, r * 0.16], [r * 1.46, 0]], 18, (w) => { const p = lp.copy(w).applyMatrix4(capInv); return Math.floor((Math.atan2(p.z, p.x) / 6.2832 + 1) * 18) % 2 ? 0xf4e2c8 : 0xd8bfae; }, capM, { jitter: 0.02 });
  } else {
  s.b.lathe([[r * 1.55, 0], [r * 1.5, r * 0.25], [r * 1.05, r * 0.75], [r * 0.4, r * 1.05], [0.001, r * 1.12]], 9, (p) => (Math.abs(Math.sin(Math.atan2(p.z, p.x) * 4.5)) > 0.86 && p.y < r * 0.7 ? 0xfff4e0 : mixc(cap, 0x000000, Math.floor(p.y / (r * 0.28)) % 2 ? 0.1 : 0)), m.clone().multiply(T(0, h - 0.1, 0)), { jitter: 0.06 });
  s.b.lathe([[r * 0.8, 0], [r * 1.5, 0.02]], 9, 0x5a4a9a, m.clone().multiply(T(0, h - 0.12, 0)));
  }
  // door and round window, both lit from inside
  s.b.box(r * 0.5, r * 0.85, 0.16, glowc(glow, 0.9), m.clone().multiply(T(0, r * 0.42, r * 1.0)));
  s.b.box(r * 0.62, r * 0.97, 0.1, 0x3a2a5a, m.clone().multiply(T(0, r * 0.45, r * 0.96)));
  s.b.octa(r * 0.2, glowc(glow, 1.1), m.clone().multiply(T(r * 0.62, r * 0.72, r * 0.72, 0, 0.7, 0, 1, 1, 0.4)));
  s.b.cyl(r * 0.12, r * 0.14, r * 0.5, 5, 0xe8e0f4, m.clone().multiply(T(-r * 0.5, h + r * 0.8, -r * 0.2)), { jitter: 0.05 });
  s.solidCyl(r * 1.0, h + r * 0.9, T(x, y - 0.2, z), 8);
  const d = V(0, r * 0.6, r * 1.4).applyMatrix4(m);
  s.light(d.x, d.y, d.z, glow, 6, true);
}

export function lanternroot(g: G, root: G): Site {
  const s = new Site('lanternroot', 301);
  const cx = -80, cz = 95, y0 = g(cx, cz);
  // the plaza: a low disc of pale stone with a ring of runes
  s.b.cyl(9.2, 9.6, 0.18, 14, (p) => mixc(0x8a86c8, 0x6c68b0, (Math.floor(p.x / 1.6) + Math.floor(p.z / 1.6)) & 1 ? 1 : 0), T(cx, y0 - 0.02, cz), { jitter: 0.05 });
  for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; s.b.box(0.9, 0.06, 0.16, glowc(0x7ffff0, 0.9), T(cx + Math.sin(a) * 8.2, y0 + 0.16, cz + Math.cos(a) * 8.2, 0, a, 0)); }
  // the Lantern Root: the island's tap root comes down here and the village grew around it
  const rx = cx - 1, rz = cz - 19, top = root(rx, rz - 4);
  const pts = [V(rx - 1, y0 - 1, rz), V(rx + 0.5, y0 + 9, rz - 0.5), V(rx - 2, y0 + 24, rz - 2), V(rx + 2, y0 + 42, rz - 3), V(rx, top + 3, rz - 4)];
  if (LOOK_NEW) {
    // the root is wound of strands that turn as they climb and run out over the ground as buttress roots, the elder's
    // door kept clear between two of them (lane G, models/flora.ts woundTrunk; gap list r2)
    // roots stop short of the plaza's disc and of any drop; past their fins they are lower than a step, and each fin
    // has a post to stop the hero walking through it. Its plum is chosen to miss the Deep's dressed-stone tiles
    // (tiles.ts siteTileOf: violet-blue under .45 saturation is masonry), so the root is not a wall of blocks.
    const w = woundTrunk(pts, 3.0, 5.5, { strands: 7, turns: 0.85, flare: 11, reach: 9, seed: 31, gate: [1.12, 0.5, 2.7], dark: 0x2e1c31, light: 0x5c3762, top: 0x77497e, ground: g, stop: (x, z) => Math.hypot(x - cx, z - cz) < 10.6 || Math.abs(g(x, z) - y0) > 2.5 });
    s.b.add(w.geo, w.color, undefined, { smooth: true, jitter: 0.03 });
    for (const [x, z] of w.roots) s.solidCyl(0.6, 2.4, T(x, g(x, z) - 0.6, z), 6);
  } else {
    s.b.tube(pts, 2.6, 5.5, 7, (p) => mixc(0x4a4a8a, 0x6a5a9a, Math.max(0, Math.min(1, (p.y - y0) / 60))), { jitter: 0.07 });
    for (let i = 0; i < 5; i++) { const a = -1.2 + i * 0.6 + 1.57, L = 7 + (i % 2) * 4; s.b.tube([V(rx, y0 + 3.5, rz), V(rx + Math.cos(a) * L * 0.5, y0 + 1.2, rz + Math.sin(a) * L * 0.5), V(rx + Math.cos(a) * L, y0 - 0.4, rz + Math.sin(a) * L)], 1.1, 0.3, 5, 0x4a4a8a, { jitter: 0.07 }); }
  }
  s.solidCyl(3.0, 30, T(rx, y0 - 1, rz), 7);
  // a door in the root: the elder's hall
  s.b.box(1.5, 2.3, 0.3, glowc(0xffd88a, 0.9), T(rx + 0.4, y0 + 1.1, rz + 2.55, 0, 0.1, 0));
  s.b.box(1.9, 2.7, 0.2, 0x34347a, T(rx + 0.4, y0 + 1.25, rz + 2.45, 0, 0.1, 0));
  s.light(rx + 0.4, y0 + 1.4, rz + 3.4, 0xffd88a, 10, true);
  // houses round the plaza, doors to the middle
  const huts: [number, number, number, number, number][] = [[-97, 101, 3.0, 0xd9584a, 0], [-94, 112, 2.4, 0x3f9a9a, 1], [-81, 116, 3.2, 0xe8a84a, 2], [-67, 112, 2.6, 0x7a5ad8, 3], [-60, 98, 3.0, 0xd96a9a, 4], [-61, 84, 2.4, 0x3f9a9a, 5], [-99, 84, 2.6, 0xe8a84a, 0], [-104, 93, 2.0, 0x7a5ad8, 3]];
  // (gap list r3, "fitted doorways": the two front cottages either side turn their doors to the lens over the
  // village, south-east of the plaza (tools/media/shots.js MS.over), the rest face the plaza)
  for (const [x, z, r, cap, gi] of huts) capHut(s, x, g(x, z), z, x === -81 || x === -60 ? face(x, z, -55, 131) : face(x, z, cx, cz), r, cap, WARM[gi]);
  // Mote's stall and the plaza lamps
  s.piece('market-stall', T(-88.6, g(-88.6, 100.6), 100.6, 0, face(-88.6, 100.6, cx, cz), 0, 3.2 / 3.4, 2.2 / 2.4, 2.0 / 2.4), () => s.awning(3.2, 2.0, 2.2, T(-88.6, g(-88.6, 100.6), 100.6, 0, face(-88.6, 100.6, cx, cz), 0), 0x5a4a9a, 0xffb86a), 0x4a6ad8, true);
  s.piece('crate', T(-89.6, g(-89.6, 101.8), 101.8, 0, 0.4, 0, 0.7, 0.7, 0.7), () => s.crate(0.7, T(-89.6, g(-89.6, 101.8), 101.8, 0, 0.4, 0), 0x6a5a9a));
  s.piece('barrel', T(-87.2, g(-87.2, 102), 102), () => s.barrel(T(-87.2, g(-87.2, 102), 102), 0x5a4a8a));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + 0.5, x = cx + Math.sin(a) * 11.4, z = cz + Math.cos(a) * 11.4; s.crystalLamp(T(x, g(x, z) - 0.1, z), LOOK_NEW ? [0xffc070, 0xff9a5a, 0xffd67a][i % 3] : WARM[(i * 2) % 6], 1.1); }
  if (LOOK_NEW) {
    // (gap list r2: "low lantern posts around the disk and outer paths".) Knee-high stone posts, each with a
    // small warm light in a dark metal frame under a cap and its pool on the flags: a ring of them between the
    // houses and the plaza, and more out along the shelf wherever the ground is level with the square
    const low = (x: number, z: number, c: number): void => {
      const y = g(x, z);
      s.b.cyl(0.13, 0.18, 0.62, 5, 0x3c3c66, T(x, y - 0.06, z), { jitter: 0.04 });
      s.b.box(0.24, 0.3, 0.24, glowc(c, 0.95), T(x, y + 0.72, z));
      for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) s.b.box(0.045, 0.34, 0.045, 0x1e1e36, T(x + dx * 0.135, y + 0.72, z + dz * 0.135));
      s.b.cone(0.3, 0.2, 4, 0x1e1e36, T(x, y + 0.88, z, 0, Math.PI / 4, 0));
      s.light(x, y + 0.7, z, c, 5.5, true);
    };
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + 0.15; low(cx + Math.sin(a) * 15.2, cz + Math.cos(a) * 15.2, [0xffc070, 0xffa860, 0xffd67a][i % 3]); }
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * 6.283 + 0.4, d = 21.5 + (i % 3) * 3.2, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d;
      if (Math.abs(g(x, z) - y0) < 1.6) low(x, z, [0xffc070, 0xffa860, 0xffd67a][i % 3]);
    }
  }
  // lanterns hung from the island on long vines
  const R = (i: number) => { const v = Math.sin(i * 127.1 + 3.3) * 43758.5; return v - Math.floor(v); };
  for (let i = 0; i < 22; i++) {
    const a = R(i) * 6.283, d = 5 + R(i + 40) * 27, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d;
    const yl = g(x, z) + 5.5 + R(i + 80) * 13;
    hangLantern(s, x, root(x, z) + 1, z, yl, (LOOK_NEW ? JEWEL : WARM)[i % 6], 0.9 + R(i + 9) * 0.7);
  }
  // strings of little lights between the caps
  const tops = huts.map(([x, z, r]) => V(x, g(x, z) + r * 2.2, z));
  if (LOOK_NEW) {
    // round the whole ring of houses, a bulb every metre and a half, each big enough to read from across the square
    for (let i = 0; i < tops.length; i++) {
      const a = tops[i], c = tops[(i + 1) % tops.length], d = a.distanceTo(c);
      if (d > 24) continue;
      s.rope(a, c, 1.2, 0.02, 0x4a6a5a);
      const nb = Math.max(5, Math.round(d / 1.5));
      for (let k = 1; k < nb; k++) { const t = k / nb, p = a.clone().lerp(c, t); p.y -= Math.sin(t * Math.PI) * 1.3; s.b.octa(0.19, glowc(WARM[(i + k) % 6], 1.25), T(p.x, p.y - 0.18, p.z, 0, k, 0, 1, 1.25, 1)); }
    }
  } else for (let i = 0; i < tops.length - 1; i++) {
    const a = tops[i], c = tops[i + 1];
    if (a.distanceTo(c) > 17) continue;
    s.rope(a, c, 1.2, 0.02, 0x4a6a5a);
    for (let k = 1; k < 6; k++) { const t = k / 6, p = a.clone().lerp(c, t); p.y -= Math.sin(t * Math.PI) * 1.3; s.b.octa(0.12, glowc(WARM[(i + k) % 6], 1.2), T(p.x, p.y - 0.12, p.z)); }
  }
  // the road out, marked with low lamps
  for (let i = 0; i < 5; i++) { const x = cx + 13 + i * 7, z = cz + 16 + i * 6; s.crystalLamp(T(x, g(x, z) - 0.1, z + (i % 2 ? 2 : -2)), 0x9fffe0, 0.8); }
  return s;
}

export function throne(g: G): Site {
  const s = new Site('throne', 311);
  const y0 = g(0, 0);
  // stepped dais
  const K = kit(s);
  K('throne-dais', T(0, y0, 0), () => { for (let i = 0; i < 3; i++) { const r = 8.5 - i * 1.7; s.b.cyl(r, r + 0.25, 0.32, 12, i % 2 ? 0x5a5a9a : 0x6c6cb0, T(0, y0 + i * 0.3, 0), { jitter: 0.05 }); s.solidCyl(r, 0.32, T(0, y0 + i * 0.3 - 0.02, 0), 12); } });
  const ty = y0 + 0.9;
  // the seat: a tall fluted shell, north side, facing south
  const M = T(0, ty, -3.6);
  K('throne-seat', M, () => {
  s.box(3.2, 0.9, 2.2, 0x7a7ac0, M.clone().multiply(T(0, 0.45, 0)), 0.05);
  for (const sx of [1, -1]) s.box(0.6, 1.5, 2.2, 0x8a8ad0, M.clone().multiply(T(sx * 1.6, 1.1, 0)), 0.05);
  for (let i = -4; i <= 4; i++) { const hh = 7.5 - Math.abs(i) * 0.75; s.b.box(0.62, hh, 0.4, LOOK_NEW ? (i % 2 ? 0xd4d6fa : 0xb4b8ee) : i % 2 ? 0x9a9ae0 : 0x7a7ac0, M.clone().multiply(T(i * 0.58, 0.9 + hh / 2, -1.0 - Math.abs(i) * 0.06, -0.06, 0, -i * 0.045)), { jitter: 0.05 }); }
  s.solid(5.4, 8, 0.6, M.clone().multiply(T(0, 4, -1.1)));
  });
  // three sockets for the shards over the seat
  const sock = [0xffc83a, 0x9fe8ff, 0xffb8e8];
  for (let i = 0; i < 3; i++) s.b.octa(LOOK_NEW ? 0.5 : 0.36, glowc(sock[i], LOOK_NEW ? 1.2 : 0.5), M.clone().multiply(T((i - 1) * 1.15, 5.6 + (i === 1 ? 0.8 : 0), -0.72, 0, 0, 0, 1, 1.5, 0.5)));
  // the seat is the arena's brightest thing (critic r4 F5): a wide pale pool on the dais, the ring's crystals a step under it
  if (LOOK_NEW) { s.light(0, ty + 3.2, -1.2, 0xe6f6ff, 24, false); s.light(0, ty + 6.5, -2.9, 0xe6f6ff, 14, false); }
  else s.light(0, ty + 5, -2.6, 0x9fe8ff, 16, false);
  // rune ring on the floor
  for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.283; s.b.box(1.5, 0.05, 0.22, glowc(0x7ffff0, 0.8), T(Math.sin(a) * 15, g(Math.sin(a) * 15, Math.cos(a) * 15) + 0.05, Math.cos(a) * 15, 0, a, 0)); }
  // nine pillars under the nine Crown Stones
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.283, x = Math.sin(a) * 37, z = Math.cos(a) * 37, gy = g(x, z), broken = i % 3 === 1, hh = broken ? 7 + (i % 2) * 3 : 17;
    // (the kit pillar's niche, on its -z side, frames the glowing slit that faces the seat)
    K(broken ? (hh > 8 ? 'throne-column-broken-b' : 'throne-column-broken-a') : 'throne-column', T(x, gy - 0.3, z, 0, a, 0), () => {
      s.column(hh, 1.5, T(x, gy - 0.3, z, 0, -a, 0), LOOK_NEW ? 0xc4c6e2 : 0x6c6cb0, broken);
      if (broken) s.solidCyl(1.5, 2.5, T(x, gy - 0.3, z, 0, a, 0).multiply(hh > 8 ? T(3.4, 0, 2.5) : T(-2.6, 0, 3.3)), 8); // (the drum that came down lies beside it)
    });
    s.b.box(0.5, 2.6, 0.14, glowc(0x7ffff0, 1.1), T(x - Math.sin(a) * 1.5, gy + 3.4, z - Math.cos(a) * 1.5, 0, a, 0));
    if (!broken) { s.b.octa(LOOK_NEW ? 0.62 : 0.9, glowc(LOOK_NEW ? 0x3fc4d4 : 0x7ffff0, LOOK_NEW ? 0.55 : 1.2), T(x, gy + hh + 1.6, z, 0, a, 0, 1, 1.5, 1)); s.light(x, gy + hh + 1.6, z, 0x7ffff0, LOOK_NEW ? 11 : 16, false); }
  }
  // braziers of cold fire
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + 0.52, x = Math.sin(a) * 24, z = Math.cos(a) * 24, gy = g(x, z); K('deep-brazier', T(x, gy, z, 0, a, 0), () => s.b.cyl(0.5, 0.3, 1.1, 6, 0x4a4a82, T(x, gy, z), { jitter: 0.06 }).cyl(0.9, 0.5, 0.4, 7, 0x5a5a9a, T(x, gy + 1.1, z), { jitter: 0.06 })); s.b.cone(0.6, 1.3, 5, glowc(0x5ff0ff, 1.3), T(x, gy + 1.5, z)); s.solidCyl(0.7, 1.5, T(x, gy, z), 6); s.light(x, gy + 2, z, 0x5ff0ff, 12, true); }
  // rock on the broken rim: wherever a ring is not walled, and on the steep land outside the rings
  const laid = throneTiers(s, g, y0), ramps = rampClear();
  cliffRocks(s, g, 0, 0, 46, 86, 10, (x, z) => { if (ramps.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 2)) return false; const r = Math.hypot(x, z), k = Math.floor((r - 41.7) / 6), i = ((Math.round((Math.atan2(x, z) - k * 0.11) / (6.2832 / 18)) % 18) + 18) % 18; return !laid.has(k * 100 + i); });
  return s;
}

/**
 * The amphitheatre round the Throne, in fitted stone (kit pieces `throne-tier-<ring><a|b|c>`, each 20 degrees of a
 * ring): the land steps up 3.5 m every 6 m from 50 m out (world/terrain.ts lowerRaw), and each step's riser is
 * rebuilt as two courses of blocks under capstones, its tread paved to the next riser. A stretch is laid only
 * where the land is the plain step (the Bonefields and the roads cut the rings), and only with the kit: the
 * paving stands 0.38 m over the land and the wall's face 2 m in front of the land's own slope, so each stretch
 * lays the floor and the face it draws.
 */
/** the body of a loose block of the rock library, as it is drawn: a boulder's box, a slab's lean */
function solidRock(s: Site, name: string, m: THREE.Matrix4): void {
  if (name === 'slab-a') s.solidSlab(([[0, -0.1], [-2.1, 1.1], [-1.4, 1.75], [2, 0.1]] as const).flatMap(([x, y]) => [1.1, -1.1].map((z) => { const p = V(x, y, z).applyMatrix4(m); return [p.x, p.y, p.z] as const; })));
  else if (name === 'boulder-a') s.solid(2.3, 1.5, 1.7, m.clone().multiply(T(-0.1, 0.7, -0.12)));
  else s.solid(1.4, 1.1, 1.2, m.clone().multiply(T(-0.05, 0.55, 0)));
}
function throneTiers(s: Site, g: G, y0: number): Set<number> {
  const laid = new Set<number>();
  if (!hasKit('throne-tier-1a')) return laid;
  const ramps = rampClear();
  const FACE = 2.15, LIFT = 0.38, N = 18, half = Math.PI / N;
  const P = (r: number, a: number, y: number) => V(Math.sin(a) * r, y, Math.cos(a) * r);
  for (let k = 1; k <= 4; k++) {
    const rk = 44 + 6 * k, lo = y0 + 3.5 * (k - 1), hi = lo + 3.5, rf = rk - FACE, top = hi + LIFT;
    // (the tread must lie under the paving everywhere: nowhere more than 0.35 m over the plan)
    const on = (a: number, r: number, y: number, up: number, down = 0.6) => { const d = g(Math.sin(a) * r, Math.cos(a) * r) - y; return d < up && d > -down; };
    const plain = (a: number) => on(a, rk - 2.6, lo, 0.5) && on(a, rk + 0.6, hi, 0.35, 9) && on(a, rk + 1.6, hi, 0.35, 9) && on(a, rk + 2.8, hi, 0.35) && on(a, rk + 3.7, hi, 0.35);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 6.2832 + k * 0.11;
      let ok = true;
      for (let j = -3; j <= 3 && ok; j++) ok = plain(a + (j / 3) * half * 1.12);
      if (!ok) {
        // a stretch where the land has slumped out of true but the step is still there: the wall lies fallen, as
        // boulders and a slab on the slope, each as solid as it is drawn (there is always room to go round)
        const mid = (r: number) => g(Math.sin(a) * r, Math.cos(a) * r);
        if (Math.abs(mid(rk - 3) - lo) < 1.2 && Math.abs(mid(rk + 3.4) - hi) < 1.2) for (let j = 0; j < 1 + ((i + k) & 1); j++) {
          const h = Math.sin(i * 12.9898 + k * 78.233 + j * 37.719) * 43758.5453, u = h - Math.floor(h), aa = a + (j - 0.5) * half * 1.1 + (u - 0.5) * 0.05, r = rk - 1.6 + u * 2.2, x = Math.sin(aa) * r, z = Math.cos(aa) * r;
          const what = ['boulder-c', 'slab-a', 'boulder-a', 'boulder-c'][(i + j * 3 + k) % 4], M = T(x, g(x, z) - 0.3, z, 0, aa + u * 5, 0, 0.9 + u * 0.6);
          if (ramps.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 2.5)) continue; // (never on a ramp: those are the ways out of the bowl)
          const tip = V(-1.75, 1.75, 0).applyMatrix4(M); if (what === 'slab-a' && g(tip.x, tip.z) > tip.y - 0.3) continue; // (the bank has it whole)
          solidRock(s, what, M);
          s.piece(what, M, () => {}, [0x6c6cb4, 0x7a74bc, 0x5e5c9c][(i + j) % 3], true);
        }
        continue;
      }
      laid.add(k * 100 + i);
      s.piece(`throne-tier-${k}${'abc'[(i * 7 + k * 3 + ((i * i) >> 1)) % 3]}`, T(0, lo, 0, 0, a, 0), () => {
        // the floor and the face it draws: the tread from this wall to the next, and the riser under its lip
        // (what it draws here is its shadow proxy: the step as two plain faces)
        s.b.quad(P(rf, a - half, lo), P(rf, a + half, lo), P(rf, a + half, top), P(rf, a - half, top), 0x6c6cb0, true).quad(P(rf, a - half, top), P(rf, a + half, top), P(rf + 6.4, a + half, top), P(rf + 6.4, a - half, top), 0x6c6cb0, true);
        for (let j = 0; j < 2; j++) {
          const a0 = a - half + j * half, a1 = a0 + half;
          s.col.quad(P(rf - 0.13, a0, top), P(rf - 0.13, a1, top), P(rf + 6.4, a1, top), P(rf + 6.4, a0, top), 0xffffff, true);
          s.col.quad(P(rf, a0, lo - 0.4), P(rf, a1, lo - 0.4), P(rf, a1, top), P(rf, a0, top), 0xffffff, true);
        }
      }, undefined, true);
    }
  }
  return laid;
}

export function keep(g: G): Site {
  const s = new Site('keep', 321);
  const cx = 140, cz = -145, y0 = g(cx, cz), R = 20.5, N = 12;
  const K = 0x7078a4, K2 = 0x545c88;
  const P = (i: number) => { const a = (i / N) * 6.283; return V(cx + Math.sin(a) * R, y0 - 0.5, cz + Math.cos(a) * R); };
  // curtain wall with two gates: south-west (main, i = 7) and east (postern, i = 3)
  for (let i = 0; i < N; i++) {
    const a = P(i), c = P(i + 1);
    if (i === 7 || i === 3) {
      const mid = a.clone().lerp(c, 0.5), yaw = Math.atan2(c.x - a.x, c.z - a.z) + Math.PI / 2;
      s.arch(i === 7 ? 5 : 3, i === 7 ? 4.2 : 3, 1.6, T(mid.x, y0 - 0.5, mid.z, 0, yaw, 0), K);
      const dir = c.clone().sub(a).normalize(), half = (i === 7 ? 5 : 3) / 2 + 1.6;
      s.wall(a, mid.clone().addScaledVector(dir, -half), 7.5, 1.6, K, true); s.wall(mid.clone().addScaledVector(dir, half), c, 7.5, 1.6, K, true);
    } else s.wall(a, c, 7.5, 1.6, K, true);
  }
  // towers on every third corner, each with a storm lamp
  for (let i = 0; i < N; i += 3) {
    const p = P(i + 2);
    s.tower(3.0, 12, T(p.x, y0 - 0.5, p.z), K, K2, 8);
    s.roofCone(3.3, 4, T(p.x, y0 + 11.5, p.z), 0x343a7a, 8);
    s.b.octa(0.5, glowc(0x9fe8ff, 1.3), T(p.x, y0 + 16.2, p.z, 0, 0, 0, 1, 1.6, 1)); s.light(p.x, y0 + 16, p.z, 0x9fe8ff, 18, true);
  }
  // the great keep at the back (north-east), with the admiral's dais in front of it
  const kx = cx + 8.5, kz = cz - 9.5, kyaw = face(kx, kz, cx, cz);
  const KM = T(kx, y0 - 0.5, kz, 0, kyaw, 0);
  s.box(11, 15, 7, (p) => mixc(K, 0x000000, (Math.floor(p.y / 1.2) + Math.floor(p.x / 1.8)) % 2 ? 0.09 : 0), KM.clone().multiply(T(0, 7.5, -1)), 0.06);
  for (const sx of [1, -1]) { s.box(3.4, 20, 3.4, K2, KM.clone().multiply(T(sx * 5.6, 10, 2)), 0.06); s.roofCone(2.9, 4.5, KM.clone().multiply(T(sx * 5.6, 20, 2)), 0x343a7a, 4); }
  for (let i = -4; i <= 4; i++) s.b.box(0.9, 0.9, 0.9, K, KM.clone().multiply(T(i * 1.2, 15.4, 2.2)), { jitter: 0.06 });
  s.b.box(3.2, 5, 0.4, 0x1a1a34, KM.clone().multiply(T(0, 2.5, 2.55)));
  s.b.box(2.2, 3.4, 0.2, glowc(0x5ff0ff, 0.7), KM.clone().multiply(T(0, 2.2, 2.7)));
  // a portcullis over the storm light behind it, let down for good
  for (let i = -2; i <= 2; i++) s.b.box(0.13, 3.7, 0.12, 0x3a3f66, KM.clone().multiply(T(i * 0.5, 2.3, 2.92)), { jitter: 0.04 }).cone(0.1, 0.28, 4, 0x3a3f66, KM.clone().multiply(T(i * 0.5, 0.46, 2.92, Math.PI, 0, 0)));
  for (let i = 0; i < 4; i++) s.b.box(2.5, 0.12, 0.09, 0x4a5080, KM.clone().multiply(T(0, 1.05 + i * 0.86, 2.95)), { jitter: 0.04 });
  for (const sx of [1, -1]) s.b.box(0.42, 4.6, 0.5, K, KM.clone().multiply(T(sx * 1.42, 2.3, 2.85)), { jitter: 0.05 }); s.b.box(3.5, 0.5, 0.56, K, KM.clone().multiply(T(0, 4.5, 2.88)), { jitter: 0.05 });
  for (const sx of [1, -1]) s.b.box(0.7, 1.6, 0.2, glowc(0xffc878, 0.9), KM.clone().multiply(T(sx * 3, 9, 2.56)));
  // banners
  for (const sx of [1, -1]) { const q = V(sx * 2.6, 0, 3.9).applyMatrix4(KM); s.post(7.6, 0.1, T(q.x, y0, q.z), K2); gullBanner(s, KM.clone().multiply(T(sx * 3.6, 7.5, 4.0)), 1.8, 3.9); }
  // dais steps
  for (let i = 0; i < 3; i++) s.box(8 - i * 1.4, 0.3, 4 - i * 0.8, i % 2 ? K : 0x5d6383, KM.clone().multiply(T(0, 0.65 + i * 0.3, 4.6 - i * 0.2)), 0.05);
  // courtyard braziers and cannon racks along the wall
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + 0.2, x = cx + Math.sin(a) * 15.5, z = cz + Math.cos(a) * 15.5; s.b.cyl(0.45, 0.3, 1.2, 6, K2, T(x, y0, z), { jitter: 0.06 }).cone(0.5, 1.1, 5, glowc(0xff8a3a, 1.2), T(x, y0 + 1.2, z)); s.solidCyl(0.5, 1.4, T(x, y0, z), 6); s.light(x, y0 + 1.8, z, 0xff9a4a, 11, true); }
  s.crate(1.0, T(cx - 12, y0, cz + 9, 0, 0.5, 0), 0x5a5068).crate(0.8, T(cx - 13.2, y0, cz + 7.6, 0, 0.2, 0), 0x5a5068).barrel(T(cx - 10.6, y0, cz + 10.4), 0x4a4058).barrel(T(cx + 13, y0, cz + 8), 0x4a4058);
  mawsCourtyard(s, cx, cz, y0);
  // a stone quay outside the main gate, where the Maelstrom sets boats down
  const ga = P(7).lerp(P(8), 0.5), out = V(ga.x - cx, 0, ga.z - cz).normalize();
  s.anchors.gate = ga.clone();
  s.anchors.quay = V(ga.x + out.x * 5, y0, ga.z + out.z * 5);
  for (let i = 0; i < 2; i++) { const q = V(ga.x + out.x * (2.2 + i * 2.6), y0, ga.z + out.z * (2.2 + i * 2.6)); s.crystalLamp(T(q.x + out.z * 3.4, g(q.x, q.z) - 0.1, q.z - out.x * 3.4), 0x9fe8ff, 1.2); s.crystalLamp(T(q.x - out.z * 3.4, g(q.x, q.z) - 0.1, q.z + out.x * 3.4), 0x9fe8ff, 1.2); }
  return s;
}

export function bonefields(g: G): Site {
  const s = new Site('bonefields', 331);
  // a leviathan lies here, nose to the south-west. You can walk the length of its ribs.
  // (gap list r3: the ribs ran broadside across the golden lens. The spine now lies down the bowl, from the gap
  // in its north-west rim (the skull) to the bank under the lens (the tail), so the arches recede to the skull)
  const ax = 0.39, az = -0.92; // spine direction (unit, toward the tail: south-south-east)
  const O = V(75, 0, 60);
  const at = (t: number, side = 0, up = 0) => { const x = O.x + ax * t + az * side, z = O.z + az * t - ax * side; return V(x, g(x, z) + up, z); };
  const spine: THREE.Vector3[] = [];
  for (let t = -24; t <= 44; t += 6) spine.push(at(t, Math.sin(t * 0.12) * 1.5, 7.5 - Math.abs(t - 6) * 0.07 + Math.sin(t * 0.3) * 0.5));
  const yaw = Math.atan2(-ax, -az), K = kit(s);
  if (hasKit('bone-vertebra')) {
    // the spine bone by bone: each vertebra a waisted drum with its blade raked toward the tail, smaller down the tail
    // (past the last rib nothing holds the tail up: it comes down to lie along the ground)
    for (let t = -24, k = 1.18; t <= 46; t += 2.1 * k) { k = 1.18 - 0.66 * ((t + 24) / 70); const u = Math.max(0, Math.min(1, (t - 19) / 13)), p = at(t, Math.sin(t * 0.12) * 1.5, (7.5 - Math.abs(t - 6) * 0.07 + Math.sin(t * 0.3) * 0.5) * (1 - u * u * (3 - 2 * u)) + 0.75 * k * u); K('bone-vertebra', T(p.x, p.y, p.z, Math.sin(t * 1.7) * 0.05, yaw + Math.sin(t * 0.9) * 0.06, Math.sin(t * 2.3) * 0.07, k, k, 1.25 * k), () => { if (p.y - 0.9 * k < g(p.x, p.z) + 1.5) s.solid(1.7, 1.7, 1.9, T(p.x, p.y, p.z, 0, yaw, 0, k, k, 1.25 * k)); }); } // (the tail, where it comes down to the height of a head, is climbed over)
  } else {
  s.b.tube(spine, 1.0, 0.35, 6, BONE, { jitter: 0.06 });
  for (let t = -24; t <= 44; t += 3) { const p = at(t, Math.sin(t * 0.12) * 1.5, 7.5 - Math.abs(t - 6) * 0.07 + Math.sin(t * 0.3) * 0.5 + 0.7); s.b.cone(0.4, 1.5 - Math.max(0, t) * 0.02, 4, BONE2, T(p.x, p.y, p.z, 0, 0, 0)); }
  }
  // ribs: arches you walk under
  for (let i = 0; i < 9; i++) {
    const t = -18 + i * 4.6, w = 6.4 + 3.4 * Math.sin(Math.min(1, (i + 1) / 6) * Math.PI / 2), top = at(t, Math.sin(t * 0.12) * 1.5, 7.3 - Math.abs(t - 6) * 0.07);
    for (const sd of [1, -1]) {
      const foot = at(t + 1.2, sd * w, -0.6), mid = at(t + 0.6, sd * w * 1.05, 4.6), sh = at(t, sd * w * 0.5, 7.6);
      // (the kit's rib arches 8 m out along its +x and comes down 8.5 m: stretched to this rib's reach and drop)
      const dx = foot.x - top.x, dz = foot.z - top.z;
      K('bone-rib', T(top.x, top.y + 0.1, top.z, 0, Math.atan2(-dz, dx), 0, Math.hypot(dx, dz) / 8.0, (top.y + 0.1 - foot.y) / 8.5, 1.3), () => {
        s.b.tube([top, sh, mid, foot], 0.5, 0.2, 5, (p) => mixc(BONE, BONE2, Math.max(0, Math.min(1, 1 - (p.y - foot.y) / 8))), { jitter: 0.06 });
        s.solidCyl(0.55, 3.2, T(foot.x, foot.y, foot.z), 5);
      });
    }
  }
  // skull
  // the skull lies where it fell at the head of the spine, turned to look back down the bowl (toward the golden lens)
  const sk = at(-37, 0, 0);
  const SM = T(sk.x, sk.y, sk.z, 0, Math.atan2(121.5 - sk.x, 5.7 - sk.z), 0);
  K('deep-skull', SM, () => {
  s.b.ico(1, 1, (p) => mixc(BONE, BONE2, p.y < 0 ? 0.5 : 0), SM.clone().multiply(T(0, 4.2, 0, 0.1, 0, 0, 5.2, 4.2, 7)), { jitter: 0.06, wobble: 0.06 });
  s.b.box(6.4, 2.6, 6.5, BONE, SM.clone().multiply(T(0, 2.3, 6.5, 0.12, 0, 0)), { jitter: 0.06 });
  s.b.box(5.8, 1.0, 7.5, BONE2, SM.clone().multiply(T(0, 0.5, 5.6, -0.1, 0, 0)), { jitter: 0.06 });
  for (const sx of [1, -1]) { s.b.ico(1.25, 1, 0x1a1a34, SM.clone().multiply(T(sx * 3.3, 4.6, 3.2, 0, 0, 0, 1, 1.1, 1.3))); s.b.cone(0.9, 5.5, 5, BONE, SM.clone().multiply(T(sx * 3.2, 7.4, -2.5, -0.7, 0, sx * -0.35)), { jitter: 0.06 }); }
  for (let i = 0; i < 7; i++) for (const sx of [1, -1]) s.b.cone(0.38, 1.5, 4, 0xfff8ea, SM.clone().multiply(T(sx * 2.7, 1.3, 3.6 + i * 0.95, Math.PI, 0, 0)));
  s.solidCyl(5.2, 8, SM, 8); s.solid(6, 3.5, 7, SM.clone().multiply(T(0, 1.7, 6.5)));
  if (hasKit('deep-skull')) s.solid(4.4, 3.2, 6, SM.clone().multiply(T(0, 1.6, 13)));       // (the kit's snout is longer)
  });
  for (const sx of [1, -1]) s.b.octa(0.45, glowc(0x9fe8ff, 1.2), SM.clone().multiply(hasKit('deep-skull') ? T(sx * 2.85, 4.1, 4.5) : T(sx * 3.5, 4.6, 3.5)));
  const eye = V(0, 4.6, 3.6).applyMatrix4(SM); s.light(eye.x, eye.y, eye.z, 0x9fe8ff, 16, true);
  // (a long bone lies along the slope it fell on, not into it)
  const lie = (p: THREE.Vector3, a: number) => Math.atan2(g(p.x + Math.cos(a) * 2.5, p.z - Math.sin(a) * 2.5) - g(p.x - Math.cos(a) * 2.5, p.z + Math.sin(a) * 2.5), 5);
  // scattered vertebrae and lesser bones, with glow-moss lamps between them
  for (let i = 0; i < 14; i++) { const t = -30 + i * 6.2, sd = (i % 2 ? 1 : -1) * (14 + (i % 5) * 3.4), p = at(t, sd, 0); if (i % 3 === 0) K('bone-long', T(p.x, Math.min(p.y, (g(p.x + Math.cos(i * 1.3) * 2.5, p.z - Math.sin(i * 1.3) * 2.5) + g(p.x - Math.cos(i * 1.3) * 2.5, p.z + Math.sin(i * 1.3) * 2.5)) / 2) - 0.2, p.z, 0, i * 1.3, 0.04 + lie(p, i * 1.3), 1 + (i % 4) * 0.12), () => s.b.tube([V(p.x - 2.4, p.y + 0.3, p.z), V(p.x, p.y + 1.6, p.z + 0.6), V(p.x + 2.6, p.y + 0.2, p.z - 0.5)], 0.4, 0.25, 5, BONE, { jitter: 0.06 })); else K('bone-vertebra', T(p.x, p.y + 0.5, p.z, 0.4 * (i % 3), i, 0.3, 0.62 + (i % 3) * 0.1), () => s.solid(1.7, 1.8, 1.8, T(p.x, p.y + 0.5, p.z, 0.4 * (i % 3), i, 0.3, 0.62 + (i % 3) * 0.1)).b.cyl(0.9, 1.1, 0.8, 6, i % 2 ? BONE : BONE2, T(p.x, p.y + 0.3, p.z, 0.4 * (i % 3), i, 0.3), { jitter: 0.07 })); }
  for (let i = 0; i < 7; i++) {
    const p = at(-14 + i * 8.5, (i % 2 ? 1 : -1) * 4.5, 0);
    // under the ribs the Glimmerfolk keep candles: warm flames on bone-pale posts, each with its pool (warm against the sea's cyan)
    if (LOOK_NEW) { s.b.cyl(0.17, 0.24, 1.3, 6, 0x9a94b4, T(p.x, p.y - 0.1, p.z), { jitter: 0.05 }).cyl(0.25, 0.2, 0.12, 6, 0xe6dcc8, T(p.x, p.y + 1.2, p.z)).cone(0.14, 0.46, 5, glowc(0xffc060, 1.4), T(p.x, p.y + 1.34, p.z)); s.light(p.x, p.y + 1.6, p.z, 0xffb45a, 9.5, true); }
    else s.crystalLamp(T(p.x, p.y - 0.1, p.z), i % 2 ? 0x9fffe0 : 0x9fe8ff, 0.9);
  }
  // rock on the steep faces round the shelf (outside the Throne's own rim)
  cliffRocks(s, g, O.x, O.z, 0, 55, 14, (x, z) => Math.hypot(x, z) > 101);
  return s;
}

export function forge(g: G, root: G): Site {
  const s = new Site('forge', 341);
  const fx = 165, fz = 22, y0 = g(fx, fz);
  // the mountain bleeds: a vein of fire down the root into a pool
  const vx = 173.5, vz = 15.5, top = root(vx, vz) + 4;
  const vein = [V(vx + 1, top, vz - 1), V(vx - 0.6, y0 + 60, vz + 0.5), V(vx + 0.8, y0 + 30, vz - 0.4), V(vx, y0 + 8, vz), V(vx - 0.3, y0 - 0.5, vz + 0.3)];
  s.b.tube(vein, 1.3, 0.9, 6, (p) => glowc(p.y > y0 + 50 ? 0xff4a1a : 0xff7a2a, 1.1), { jitter: 0.1 });
  for (let i = 0; i < 9; i++) { const yy = y0 + 4 + i * 11, a = i * 2.1; s.b.ico(1, 1, 0x2a2228, T(vx + Math.cos(a) * 1.5, yy, vz + Math.sin(a) * 1.5, a, a, 0, 1.9, 3.4, 1.9), { jitter: 0.08, wobble: 0.2 }); }
  s.solidCyl(2.4, 30, T(vx, y0 - 1, vz), 6);
  s.b.cyl(4.4, 4.9, 0.5, 9, 0x2a2228, T(vx, y0 - 0.2, vz), { jitter: 0.08 }).cyl(3.7, 3.7, 0.12, 9, glowc(0xff6a1a, 1.2), T(vx, y0 + 0.32, vz));
  s.light(vx, y0 + 2, vz, 0xff6a2a, 22, true); s.light(vx, y0 + 30, vz, 0xff5a1a, 26, true); s.light(vx, y0 + 62, vz, 0xff5a1a, 26, true);
  // a channel of it runs to the hearth
  const hx = 168.4, hz = 19.4;
  s.b.box(0.7, 0.14, Math.hypot(vx - hx, vz - hz), glowc(0xff7a2a, 1.2), T((vx + hx) / 2, y0 + 0.1, (vz + hz) / 2, 0, Math.atan2(vx - hx, vz - hz), 0));
  // hearth and chimney, mouth toward the anvil
  const hy = face(hx, hz, fx, fz), HM = T(hx, y0 - 0.2, hz, 0, hy, 0);
  s.box(3.6, 2.6, 2.8, (p) => mixc(0x4a3a40, 0x000000, (Math.floor(p.y / 0.7) + Math.floor(p.x / 0.9)) % 2 ? 0.12 : 0), HM.clone().multiply(T(0, 1.3, 0)), 0.07);
  s.b.box(1.8, 1.3, 0.3, glowc(0xff8a2a, 1.4), HM.clone().multiply(T(0, 1.0, 1.42)));
  // its mouth: jambs and a lintel of dressed stone, a bed of coals behind a fire iron's two bars
  for (const sx of [1, -1]) s.b.box(0.36, 1.7, 0.5, 0x6a5058, HM.clone().multiply(T(sx * 1.02, 1.05, 1.5)), { jitter: 0.05 });
  s.b.box(2.7, 0.42, 0.6, 0x74585e, HM.clone().multiply(T(0, 1.86, 1.52)), { jitter: 0.05 }).box(2.6, 0.24, 0.8, 0x6a5058, HM.clone().multiply(T(0, 0.3, 1.62)), { jitter: 0.05 });
  for (let i = 0; i < 9; i++) s.b.ico(0.13 + 0.05 * ((i * 0.618) % 1), 0, i % 3 ? 0x2a1c24 : glowc(0xff5a1a, 0.8), HM.clone().multiply(T(-0.72 + i * 0.18, 0.5 + 0.05 * (i % 2), 1.66, i, i * 2, 0)), { jitter: 0.08 });
  for (const y of [0.62, 0.8]) s.b.box(1.9, 0.05, 0.05, 0x3a3240, HM.clone().multiply(T(0, y, 1.86)));
  s.b.cyl(0.7, 1.1, 5.5, 6, 0x3a2a30, HM.clone().multiply(T(0, 5.2, -0.3)), { jitter: 0.07 });
  s.light(fx + 1.4, y0 + 1.4, fz - 1, 0xff8a3a, 12, true);
  // anvil, quench trough, bellows, rack
  const AM = T(fx - 0.9, y0, fz + 1.1, 0, hy + 0.5, 0);
  s.b.cyl(0.42, 0.5, 0.6, 6, 0x5a4034, AM, { jitter: 0.06 }).box(0.5, 0.3, 0.42, 0x3a3a48, AM.clone().multiply(T(0, 0.75, 0))).box(1.25, 0.26, 0.5, 0x4a4a5a, AM.clone().multiply(T(0.1, 1.02, 0))).cone(0.2, 0.6, 5, 0x4a4a5a, AM.clone().multiply(T(-0.8, 1.02, 0, 0, 0, Math.PI / 2)));
  s.solidCyl(0.6, 1.1, AM, 6);
  s.box(2.0, 0.7, 0.9, 0x5a4034, T(fx + 2.6, y0 + 0.35, fz + 2.8, 0, 0.5, 0), 0.06); s.b.box(1.7, 0.08, 0.6, 0x3a6a8a, T(fx + 2.6, y0 + 0.68, fz + 2.8, 0, 0.5, 0));
  s.rack(T(fx - 4.2, y0, fz - 0.6, 0, 1.1, 0));
  // a roof of plates on four posts
  for (const [dx, dz] of [[-3.4, -2.2], [3.6, -2.2], [-3.4, 4.2], [3.6, 4.2]] as const) s.post(3.6, 0.16, T(fx + dx, y0 - 0.1, fz + dz), 0x3a2a30, true);
  s.b.box(8, 0.2, 7.4, 0x4a3a40, T(fx + 0.1, y0 + 3.7, fz + 1, 0.1, 0, 0), { jitter: 0.07 }).box(8.2, 0.14, 0.5, 0xff7a2a, T(fx + 0.1, y0 + 3.3, fz + 4.7, 0.1, 0, 0));
  // chains and finished blades
  for (let i = 0; i < 3; i++) { s.rope(V(fx - 2 + i * 2, y0 + 3.6, fz + 4.4), V(fx - 2 + i * 2, y0 + 2.3 - (i % 2) * 0.3, fz + 4.4), 0, 0.03, 0x3a3a48); hungBlade(s, fx - 2 + i * 2, y0 + 2.3 - (i % 2) * 0.3, fz + 4.4, i === 1, i * 0.5 - 0.3); }
  s.barrel(T(fx - 3.6, y0, fz + 3.2), 0x4a3a40).crate(0.8, T(fx + 4.6, y0, fz + 0.4, 0, 0.3, 0), 0x5a4034);
  // the mountain's flanks: jointed crags and fins on the steep faces round the forge
  cliffRocks(s, g, 165, 22, 0, 70, 18);
  return s;
}

export function fleet(g: G): Site {
  const s = new Site('fleet', 351);
  // every ship the Maelstrom ever swallowed, set down gently and left to glow
  const ships: [number, number, number, number, number, number, number][] = [
    [14, -100, 1.2, 0.28, 0.05, -1.6, 24], [50, -121, -0.4, -0.38, 0.1, -1.2, 26], [29, -137, 1.95, 0.5, -0.06, -2.0, 22], [57, -95, 2.6, -0.2, 0.14, -1.0, 20], [-4, -122, 0.3, 0.62, 0.02, -2.6, 24],
  ];
  ships.forEach(([x, z, yaw, roll, pitch, sink, len], i) => {
    const M = T(x, g(x, z) + sink + 1.2, z, pitch, yaw, roll);
    ship(s, M, { len, beam: len * 0.29, wrecked: true, ghost: true, sail: i % 2 ? null : 0x8aa0c8, emblem: null, cannons: i === 1, seed: 40 + i, hull: 0x4a4a6a, strake: 0x5a5a82, trim: 0x7ffff0 });
    const p = V(0, 9, 0).applyMatrix4(M); s.light(p.x, p.y, p.z, 0x7ffff0, 18, true);
  });
  // spars, anchors and chests thrown about between them
  for (let i = 0; i < 9; i++) { const a = i * 2.4, d = 6 + (i % 4) * 5, x = 32 + Math.sin(a) * d, z = -112 + Math.cos(a) * d, gy = g(x, z); if (i % 3 === 0) s.b.cyl(0.16, 0.2, 7, 5, 0x4a4a6a, T(x, gy + 0.4, z, 1.45, a, 0.1), { jitter: 0.06 }); else if (i % 3 === 1) s.crate(0.8, T(x, gy - 0.15, z, 0.2, a, 0.1), 0x4a4a6a); else s.barrel(T(x, gy - 0.1, z, 1.3, a, 0), 0x4a4a6a); }
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.4, x = 32 + Math.sin(a) * 13, z = -112 + Math.cos(a) * 13; s.crystalLamp(T(x, g(x, z) - 0.1, z), 0x7ffff0, 0.9); }
  return s;
}

export function palace(g: G): Site {
  const s = new Site('palace', 361);
  const cx = 165, cz = 165, y0 = g(cx, cz);
  const PA = STONE.palace, PB = STONE.palace2;
  // the court floor: pale tiles with a pearl inlay
  s.b.cyl(17.5, 18.2, 0.4, 16, (p) => mixc(0x9488c8, 0x7a6cb4, (Math.floor(p.x / 2.2) + Math.floor(p.z / 2.2)) & 1 ? 1 : 0), T(cx, y0 - 0.25, cz), { jitter: 0.04 });
  for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283; s.b.box(1.3, 0.06, 0.2, glowc(0xffd8f0, 0.9), T(cx + Math.sin(a) * 11.5, y0 + 0.18, cz + Math.cos(a) * 11.5, 0, a, 0)); }
  // colonnade with a ring lintel, open to the north-west where you swim in
  const N = 14, R = 15.2;
  const cp = (i: number) => { const a = (i / N) * 6.283 + 0.22; return V(cx + Math.sin(a) * R, y0, cz + Math.cos(a) * R); };
  for (let i = 0; i < N; i++) {
    const p = cp(i), open = i === 8 || i === 9, broken = i % 5 === 2;
    if (!open) s.column(broken ? 5 : 9.5, 0.85, T(p.x, y0 - 0.1, p.z), PA, broken);
    const q = cp(i + 1);
    if (!open && !broken && i !== 7 && (i + 1) % 5 !== 2 && i + 1 !== 8) { const mid = p.clone().lerp(q, 0.5); s.b.box(1.4, 0.9, p.distanceTo(q) + 1.2, PB, T(mid.x, y0 + 10.1, mid.z, 0, Math.atan2(q.x - p.x, q.z - p.z), 0), { jitter: 0.05 }); }
    if (!open && i % 2 === 0) { s.b.ico(0.5, 1, glowc(0xffd8f0, 0.6), T(p.x - (p.x - cx) * 0.16, y0 + 7.6, p.z - (p.z - cz) * 0.16)); s.light(p.x - (p.x - cx) * 0.16, y0 + 7.6, p.z - (p.z - cz) * 0.16, 0xffd8f0, 9, true); }
  }
  // the throne apse (south-east): a half dome over the Warden's seat
  const ax = cx + 9.2, az = cz + 9.2, ay = face(ax, az, cx, cz), AM = T(ax, y0, az, 0, ay, 0);
  for (let i = 0; i < 3; i++) s.box(9 - i * 1.6, 0.36, 5 - i * 1, i % 2 ? PB : PA, AM.clone().multiply(T(0, 0.18 + i * 0.36, 0.6 - i * 0.5)), 0.04);
  for (let i = -3; i <= 3; i++) { const a = i * 0.36, hh = 9 - Math.abs(i) * 0.5; s.b.box(1.5, hh, 0.7, i % 2 ? PA : PB, AM.clone().multiply(T(Math.sin(a) * 5.4, hh / 2, -Math.cos(a) * 5.4 + 2.2, 0, a, 0)), { jitter: 0.05 }); }
  s.plain(() => { s.b.lathe([[5.9, 0], [5.3, 1.8], [3.8, 3.4], [1.7, 4.3], [0.001, 4.6]], 9, (p) => mixc(0x7a6ac8, 0xa898e8, Math.max(0, Math.min(1, p.y / 4.6))), AM.clone().multiply(T(0, 8.6, -1.2)), { jitter: 0.05 }); });
  s.b.ico(0.9, 1, glowc(0xffe8f8, 1.4), AM.clone().multiply(T(0, 13.6, -1.2)));
  s.solid(11, 9, 1.2, AM.clone().multiply(T(0, 4.5, -3.4)));
  s.box(2.6, 1.0, 2.0, PB, AM.clone().multiply(T(0, 1.55, -1.2)), 0.04); s.b.box(2.6, 4.4, 0.5, PA, AM.clone().multiply(T(0, 3.3, -2.2)), { jitter: 0.04 }); s.b.octa(0.5, glowc(0xffc83a, 1.2), AM.clone().multiply(T(0, 5.9, -2.0, 0, 0, 0, 1, 1.5, 0.5)));
  const al = V(0, 5, 1).applyMatrix4(AM); s.light(al.x, al.y, al.z, 0xffd8f0, 13, false);
  // the ones who held the sea before her (deep/court.ts)
  drownedCourt(s, cx, cz, y0, (x, z) => face(x, z, cx, cz));
  // giant pearls in open clams light the way in
  for (let i = 0; i < 5; i++) { const x = cx - 13 - i * 6.5, z = cz - 13 - i * 5.5 + (i % 2 ? 3 : -3), gy = g(x, z); s.b.ico(1, 1, 0xb9a7c9, T(x, gy + 0.2, z, 0, i, 0, 1.6, 0.45, 1.3), { jitter: 0.06 }).ico(1, 1, 0xd8c8e8, T(x, gy + 1.0, z - 0.9, -0.9, i, 0, 1.6, 0.4, 1.3), { jitter: 0.06 }).ico(0.5, 1, glowc(0xffe8f8, 1.3), T(x, gy + 0.75, z)); s.light(x, gy + 1, z, 0xffd8f0, 14, true); }
  return s;
}

/** One of the three great lanterns: a stone pavilion; the lamp itself is the interactable prop inside. */
function beacon(s: Site, x: number, z: number, g: G, tint: number): void {
  const y0 = g(x, z);
  // under the cel look the floor is pale sandstone and the posts timber: surfaces a warm lamp can show itself on
  // (kit: a sandstone plinth, bound timber posts braced to crossed beams, a swept roof of tile courses)
  const pav = hasKit('falls-pavilion');
  kit(s)('falls-pavilion', T(x, y0, z), () => {
  s.b.cyl(4.2, 4.8, 0.5, 8, LOOK_NEW ? 0xcdbb9c : 0x5a5a9a, T(x, y0 - 0.3, z), { jitter: 0.06 }); s.solidCyl(4.2, 0.5, T(x, y0 - 0.32, z), 8);
  for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.785; s.column(7, 0.5, T(x + Math.sin(a) * 3.3, y0 + 0.15, z + Math.cos(a) * 3.3), LOOK_NEW ? 0x9a7252 : 0x6c6cb0, false); }
  s.b.cyl(4.6, 4.8, 0.5, 8, 0x5a5a9a, T(x, y0 + 7.5, z), { jitter: 0.06 });
  s.roofCone(4.9, 3.4, T(x, y0 + 7.9, z), 0x4a4a92, 8);
  });
  s.b.octa(0.5, glowc(tint, 0.8), T(x, y0 + 11.6, z, 0, 0, 0, 1, 1.7, 1));
  if (LOOK_NEW) {
    // the pavilion keeps a small lamp of its own under the roof: its warm floor is what the eye finds in all the blue
    hangLantern(s, x, y0 + 7.5, z, y0 + 5.4, 0xffb45a, 1.2);
    s.light(x, y0 + 3.0, z, 0xffb45a, 12, true);
    if (!pav) for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.785, px = x + Math.sin(a) * 3.3, pz = z + Math.cos(a) * 3.3; s.b.cyl(0.6, 0.6, 0.28, 8, 0xd8a24a, T(px, y0 + 1.5, pz)).cyl(0.6, 0.6, 0.28, 8, 0xd8a24a, T(px, y0 + 5.8, pz)); }
  }
  for (let i = 0; i < 4; i++) { const a = i * 1.5708; s.crystalLamp(T(x + Math.sin(a) * 6.5, g(x + Math.sin(a) * 6.5, z + Math.cos(a) * 6.5) - 0.1, z + Math.cos(a) * 6.5), tint, 0.9); }
}

/** A Glimmerfolk perch under the sea's ceiling (critic r4 F1: the ceiling had nothing to measure it by): a bough of
 *  the Shoals' root reaching out over the open water-sky, two cap huts slung under it on vines, lanterns hanging
 *  at different lengths. Things of known size, seen in profile from the floor 110 m below. No collision: out of reach. */
function rootPerch(s: Site, root?: G): void {
  const ROOT = 0x4b4465, bough = [V(-47, -86, -25), V(-37, -90.5, -17.5), V(-27.5, -92.5, -9), V(-19, -91.5, -1), V(-12, -88.5, 6)];
  s.b.tube(bough, 1.7, 0.4, 7, (p) => mixc(ROOT, 0x3f8f86, Math.max(0, Math.min(1, (p.x + 30) / 22))), { jitter: 0.08 });
  s.b.tube([bough[2], V(-24, -96, -13.5), V(-20.5, -101, -15)], 0.6, 0.12, 5, ROOT, { jitter: 0.08 });
  s.b.tube([bough[1], V(-39, -95, -12), V(-38, -100, -8.5)], 0.55, 0.1, 5, ROOT, { jitter: 0.08 });
  const hut = (x: number, yDeck: number, z: number, r: number, cap: number, glow: number, yaw: number, yBough: number): void => {
    // the deck carries the cottage's door steps, which reach 1.47 r front and back (lane KF's kit piece)
    s.b.cyl(r * 1.45, r * 1.15, 0.4, 10, 0x8a6a52, T(x, yDeck - 0.4, z), { jitter: 0.05 }).cyl(r * 1.5, r * 1.5, 0.12, 10, 0xc9a06a, T(x, yDeck - 0.02, z));
    capHut(s, x, yDeck, z, yaw, r, cap, glow);
    for (let i = 0; i < 3; i++) { const a = yaw + i * 2.094; s.rope(V(x + Math.sin(a) * r * 1.0, yDeck, z + Math.cos(a) * r * 1.0), V(x + Math.sin(a) * 0.5, yBough, z + Math.cos(a) * 0.5), 0, 0.09, 0x3f6a5a); }
    hangLantern(s, x, yDeck - 0.4, z, yDeck - 3.4, glow, 1.5);
  };
  hut(-28, -105, -9.5, 3.1, 0xff8a5a, 0xffc070, 2.3, -92.8);
  hut(-18, -100, -0.5, 2.3, 0x5fd0c8, 0xffe08a, 2.9, -91.8);
  const hang: [number, number, number, number, number][] = [[-43, -88.5, -22, 9, 0xffc070], [-34, -91.5, -15, 15, 0xff9ad8], [-23, -92.2, -5, 6, 0x9fffe0], [-14.5, -89.8, 3.5, 12, 0xffc070], [-21, -101, -15, 7, 0x9fe8ff], [-38, -100, -8.5, 5, 0xffe08a]];
  for (const [x, y, z, len, c] of hang) hangLantern(s, x, y, z, y - len, c, 1.5);
  if (root) {
    // critic r8 (the ceiling seen from below: "nothing tells which way is up"): what hangs, hangs. Lanterns on
    // long chains at different drops along the lip of the root the bough grows from (the root's own hanging
    // strands are the terrain's: terrainMesh.ts `hangers`)
    const Rv = (i: number) => { const v = Math.sin(i * 73.1 + 4.7) * 43758.5; return v - Math.floor(v); };
    let n = 0;
    for (let i = 0; i < 400 && n < 14; i++) {
      const x = -104 + Rv(i) * 92, z = -74 + Rv(i + 500) * 78, r = root(x, z);
      if (r > CEIL - 2.5) continue;
      // near the lip: open water within 9 m
      let lip = false;
      for (let a = 0; a < 6.2; a += 0.785) if (root(x + Math.sin(a) * 9, z + Math.cos(a) * 9) > CEIL - 0.6) lip = true;
      if (!lip) continue;
      n++;
      hangLantern(s, x, r + 0.6, z, r - 7 - Rv(i + 900) * 18, [0xffc070, 0xff9ad8, 0x9fffe0, 0x9fe8ff][n % 4], 1.7 + Rv(i + 950) * 0.6);
    }
  }
}

export function beacons(g: G, root?: G): Site {
  const s = new Site('beacons', 371);
  beacon(s, -140, -10, g, 0x9fe8ff); beacon(s, -150, -150, g, 0x9fffe0); beacon(s, -15, 170, g, 0xffd88a);
  if (LOOK_NEW) rootPerch(s, root);
  return s;
}

export function shellDunes(g: G): Site {
  const s = new Site('dunes', 381);
  const cx = -15, cz = 170;
  const stripe = (a: number, b: number, f: number) => (p: THREE.Vector3) => (Math.floor(p.y * f) % 2 ? a : b);
  // spire shells lying on their sides, scallops stood on edge, a nautilus you can walk into
  const spires: [number, number, number, number][] = [[-38, 150, 0.7, 1.0], [12, 196, 2.4, 1.3], [22, 150, -0.9, 0.8], [-52, 190, 1.9, 1.1]];
  for (const [x, z, yaw, k] of spires) {
    const M = T(x, g(x, z) + 3.0 * k, z, 1.45, yaw, 0.1, k);
    s.b.lathe([[0.001, 0], [1.0, 1.6], [0.8, 2.6], [1.9, 4.2], [1.5, 5.6], [2.9, 7.6], [2.3, 9.2], [3.8, 11.6], [3.0, 13.4], [1.6, 14.4]], 8, stripe(0xffd0c0, 0xf08a8a, 0.9), M, { jitter: 0.05 });
    s.b.lathe([[1.5, 14.3], [0.001, 13.2]], 8, glowc(0xff9ad8, 0.5), M);
    s.solidCyl(2.6 * k, 5 * k, T(x, g(x, z) - 0.5, z), 6);
    const p = V(0, 13, 0).applyMatrix4(M); s.light(p.x, p.y, p.z, 0xff9ad8, 12, true);
  }
  const fans: [number, number, number, number][] = [[-2, 148, 0.3, 1.0], [-30, 205, 2.6, 1.3], [36, 176, -1.4, 0.9]];
  for (const [x, z, yaw, k] of fans) {
    const M = T(x, g(x, z) - 0.6, z, -0.5, yaw, 0, k);
    // (kit: two fluted valves with a scalloped rim, the back one turned so its pearl shows; the boards cast for it)
    s.piece('shell-scallop', M, () => {
      for (let i = -5; i <= 5; i++) { const a = i * 0.25, L = 9 - Math.abs(i) * 0.45; s.b.box(1.15, L, 0.5 + (i & 1) * 0.25, i & 1 ? 0xfff0d8 : 0xf0b890, M.clone().multiply(T(Math.sin(a) * L * 0.5, Math.cos(a) * L * 0.5, 0, 0, 0, -a)), { jitter: 0.05 }); }
      s.b.box(3.2, 1.3, 1.0, 0xe09a78, M.clone().multiply(T(0, 0.3, 0)), { jitter: 0.05 });
    }, undefined, true);
    // (as the kit's valves stand: the fan spreads from knee height up)
    s.solid(14.6, 7.4, 3.2, M.clone().multiply(T(0.6, 5.2, -0.6))).solid(7.4, 2.4, 2.8, M.clone().multiply(T(0.4, 0.7, -0.6)));
  }
  {
    // on the near dune's crest (it stood on the slope under it, where a shell sinks into the bank)
    const x = -5.5, z = 203.5, gy = g(x, z), M = T(x, gy + 3.2, z, 0, 0.6, Math.PI / 2, 0.7);
    // (kit: a pair of great valves leaning together, lavender before orange; without the kit, the old spiral)
    s.piece('shell-fan', T(x - 0.8, gy - 0.3, z + 0.6, -0.22, 0.6, 0.18, 4.8), () => {
      let a = 0, r = 6.5;
      for (let i = 0; i < 13; i++) { const rr = r * 0.34; s.b.ico(rr, 1, i & 1 ? 0xfff4e4 : 0xe88a5a, M.clone().multiply(T(Math.cos(a) * r * 0.62, 0, Math.sin(a) * r * 0.62, 0, 0, 0, 1, 0.62, 1)), { jitter: 0.05 }); a += 0.62; r *= 0.86; }
      s.b.ico(0.7, 1, glowc(0xffd88a, 1.2), M.clone().multiply(T(0, 0, 0)));
    }, 0xe4d8ff);
    s.piece('shell-fan', T(x + 0.7, g(x + 0.7, z + 1.4) - 1.9, z + 1.4, -0.15, 1.2, -0.22, 4.0), () => {}, 0xffbe84);
    s.solidCyl(2.4, 4.4, T(x, gy - 0.5, z), 8); s.light(x, gy + 3, z, 0xffd88a, 14, true);
  }
  // smaller shells scattered like boulders
  for (let i = 0; i < 16; i++) { const a = i * 2.4, d = 14 + (i % 6) * 6.5, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d, gy = g(x, z), k = 0.5 + (i % 3) * 0.3; s.piece('shell-fan', T(x, gy - 0.12 * k, z, -0.3 - (i % 3) * 0.14, a * 1.7 + 0.4, ((i % 4) - 1.5) * 0.09, 1.9 + k * 1.5), () => s.solid(1.5, 0.85, 0.34, T(x, gy - 0.12 * k, z, -0.3 - (i % 3) * 0.14, a * 1.7 + 0.4, ((i % 4) - 1.5) * 0.09, 1.9 + k * 1.5).multiply(T(0.08, 0.42, -0.08))).b.cone(1.2 * k, 2.8 * k, 7, stripe(0xfff0d8, i % 2 ? 0xf0a878 : 0xc8a0e0, 2.2), T(x, gy + 0.5 * k, z, 1.2 + (i % 3) * 0.2, a, 0.2), { jitter: 0.05 }), [0xffd2a8, 0xe2d0ff, 0xfff0d8, 0xffc09a][i % 4]); }
  // the open clam on the near dune, its pearl lit (kit; without it, two valves and a pearl of plain shapes)
  {
    const x = 6.6, z = 219.5, gy = g(x, z);
    s.piece('pearl-clam', T(x, gy - 0.1, z, 0, 0.65, 0), () => {
      s.b.ico(2.4, 1, 0xf8ecf4, T(x, gy + 0.3, z, 0, 0.8, 0, 1, 0.3, 0.9), { jitter: 0.05 }).ico(2.4, 1, 0xf0b2c2, T(x, gy + 2.0, z - 1.2, -0.9, 0.8, 0, 1, 0.28, 0.9), { jitter: 0.05 });
      s.b.ico(0.75, 1, glowc(0xfff6ea, 1.1), T(x, gy + 1.0, z));
    });
    s.solidCyl(2.1, 1.2, T(x, gy - 0.3, z), 8); s.light(x, gy + 1.6, z, 0xffe6d0, 12, false);
  }
  return s;
}

/** A shard of stormglass: a five-sided column cut to an off-centre point, deep violet where it leaves the ground and
 *  alight at the tip, each face its own value. (Plain cones glowing one white read as paper hats.) */
function shard(s: Site, m: THREE.Matrix4, rad: number, h: number, tint: number): void {
  const inv = m.clone().invert(), q = V(0, 0, 0), foot = new THREE.Color(0x3b3f8e), c = new THREE.Color(tint), cut = 0.62;
  const tone = (p: THREE.Vector3): THREE.Color => {
    q.copy(p).applyMatrix4(inv);
    const t = Math.min(1, Math.max(0, q.y / h)), face = [0.72, 1.12, 0.86, 1.25, 0.98][((Math.floor(((Math.atan2(q.x, q.z) + 6.2832) / 6.2832) * 5) % 5) + 5) % 5];
    return foot.clone().lerp(c, Math.min(1, t * 1.5)).multiplyScalar(face * (0.75 + 0.75 * t));
  };
  if (rad >= 0.4) s.solidCyl(rad * 0.92, h * 0.8, m, 5); // (a shard as thick as a leg is walked round, not through)
  s.b.cyl(rad * 0.86, rad, h * cut, 5, tone, m).cone(rad * 0.86, h * (1 - cut), 5, tone, m.clone().multiply(T(rad * 0.06, h * cut, 0, 0, 0, -0.1)));
}

export function quarry(g: G): Site {
  const s = new Site('quarry', 391);
  const cx = 200, cz = -205;
  // lightning, frozen where it struck: three bolts from the ceiling of water to the quarry floor
  const bolts: [number, number, number][] = [[196, -208, 1], [209, -198, 2], [190, -196, 3]];
  for (const [x, z, sd] of bolts) {
    const y0 = g(x, z), pts: THREE.Vector3[] = [];
    let px = x, pz = z;
    for (let i = 0; i <= 12; i++) { const yy = y0 - 1 + i * 11.5; pts.push(V(px, yy, pz)); px += Math.sin(i * 2.3 + sd) * 4.2; pz += Math.cos(i * 1.7 + sd * 2) * 4.2; }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], c = pts[i + 1], mid = a.clone().lerp(c, 0.5), d = c.clone().sub(a), L = d.length();
      const yaw = Math.atan2(d.x, d.z), pitch = Math.acos(d.y / L);
      s.b.cyl(0.32 + (i % 2) * 0.12, 0.5 + (i % 3) * 0.12, L * 1.05, 4, glowc(i % 2 ? 0xbfe8ff : 0xffffff, 1.3), T(mid.x, mid.y, mid.z, pitch, yaw, 0));
      if (i % 3 === 1) { const e = a.clone().add(V(Math.sin(i + sd) * 6, 5, Math.cos(i * 2 + sd) * 6)); const m2 = a.clone().lerp(e, 0.5), d2 = e.clone().sub(a), L2 = d2.length(); s.b.cyl(0.05, 0.3, L2, 4, glowc(0xb0a0ff, 1.2), T(m2.x, m2.y, m2.z, Math.acos(d2.y / L2), Math.atan2(d2.x, d2.z), 0)); }
      if (i % 2 === 0) s.light(mid.x, mid.y, mid.z, 0xbfe8ff, 22, true);
    }
    s.solidCyl(1.0, 12, T(x, y0 - 1, z), 5);
    // crystal crown where it hit
    for (let k = 0; k < 7; k++) { const a = k * 0.9 + sd, r = 1.4 + (k % 3) * 0.9; shard(s, T(x + Math.sin(a) * r, g(x + Math.sin(a) * r, z + Math.cos(a) * r) - 0.2, z + Math.cos(a) * r, Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35), 0.42 + (k % 2) * 0.24, 2.2 + (k % 4) * 1.3, k % 2 ? 0x7fdcff : 0xa592ff); }
  }
  // the diggings: terraces of scaffolding, a crane, crates of glass
  const y0 = g(cx + 9, cz - 9);
  s.deck(6, 4, T(cx + 9, y0 + 3, cz - 9, 0, 0.5, 0), 0x6a5a8a); for (const [dx, dz] of [[-2.6, -1.6], [2.6, -1.6], [-2.6, 1.6], [2.6, 1.6]] as const) { const p = V(dx, 0, dz).applyMatrix4(T(cx + 9, y0, cz - 9, 0, 0.5, 0)); s.post(3, 0.14, T(p.x, y0 - 0.3, p.z), 0x4a3a6a, true); }
  s.ladder(3.1, T(cx + 6.6, y0, cz - 6.6, 0, 0.5 + Math.PI, 0));
  s.post(7, 0.2, T(cx + 10.4, y0 + 3.1, cz - 10.2), 0x4a3a6a); s.beam(V(cx + 10.4, y0 + 10, cz - 10.2), V(cx + 5.4, y0 + 8.6, cz - 7), 0.14, 0x4a3a6a); s.rope(V(cx + 5.6, y0 + 8.6, cz - 7.1), V(cx + 5.6, y0 + 3.2, cz - 7.1), 0, 0.03); s.b.octa(0.7, glowc(0x9fe8ff, 1.0), T(cx + 5.6, y0 + 2.5, cz - 7.1, 0, 0, 0, 1, 1.6, 1));
  s.crate(1.0, T(cx - 6, g(cx - 6, cz + 4), cz + 4, 0, 0.3, 0), 0x6a5a8a).crate(0.8, T(cx - 7.3, g(cx - 7.3, cz + 5), cz + 5, 0, 0.9, 0), 0x6a5a8a).barrel(T(cx - 4.6, g(cx - 4.6, cz + 5.4), cz + 5.4), 0x5a4a7a);
  for (let i = 0; i < 12; i++) { const a = i * 1.9, d = 9 + (i % 5) * 4.5, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d, k = 0.6 + (i % 4) * 0.5; shard(s, T(x, g(x, z) - 0.3, z, Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3), 0.52 * k, 3.4 * k, i % 3 ? 0x7fdcff : 0xb9a4ff); shard(s, T(x + 0.7 * k, g(x + 0.7 * k, z + 0.4 * k) - 0.2, z + 0.4 * k, 0.5, a, -0.45), 0.3 * k, 1.7 * k, i % 3 ? 0xa592ff : 0x7fdcff); if (i % 4 === 0) s.light(x, g(x, z) + 2, z, 0x9fe8ff, 12, true); }
  return s;
}

export function hollow(g: G): Site {
  const s = new Site('hollow', 401);
  const cx = -195, cz = 195;
  // follow the pretty lights: lure stalks, tall and swaying, and the jaws of something that never left
  for (let i = 0; i < 16; i++) {
    const a = i * 2.39996, d = 7 + Math.sqrt(i) * 9.5, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d, gy = g(x, z), hh = 7 + (i % 5) * 2.6;
    const lean = V(Math.sin(a * 3) * 2.4, 0, Math.cos(a * 2) * 2.4);
    const tip = V(x + lean.x * 1.8, gy + hh - 1.6, z + lean.z * 1.8);
    s.b.tube([V(x, gy - 0.5, z), V(x + lean.x * 0.3, gy + hh * 0.5, z + lean.z * 0.3), V(x + lean.x, gy + hh, z + lean.z), tip], 0.34, 0.07, 5, 0x2a2a5a, { jitter: 0.07 });
    const col = i % 3 === 0 ? 0xffe07a : i % 3 === 1 ? 0x9fffe0 : 0xff9ad8;
    s.b.ico(0.5 + (i % 3) * 0.14, 1, glowc(col, 1.4), T(tip.x, tip.y - 0.5, tip.z));
    s.light(tip.x, tip.y - 0.5, tip.z, col, 14, true);
    s.solidCyl(0.4, 3, T(x, gy - 0.5, z), 5);
  }
  // the jaws: two rows of teeth around the cache
  for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, r = 6.4, x = cx + Math.sin(a) * r, z = cz - 1 + Math.cos(a) * r * 0.8; if (i === 0 || i === 7) continue; 
    // a fang: it leans out of its gum and hooks back in over the cache, ringed with age and stained at the root
    const gy = g(x, z) - 0.4, hh = 3.8 + (i % 3) * 1.1, ox = Math.sin(a), oz = Math.cos(a) * 0.8;
    s.b.tube([V(x, gy, z), V(x + ox * 0.55, gy + hh * 0.38, z + oz * 0.55), V(x + ox * 0.45, gy + hh * 0.74, z + oz * 0.45), V(x - ox * 0.35, gy + hh, z - oz * 0.35)], 0.62, 0.05, 7,
      (p) => { const t = Math.min(1, Math.max(0, (p.y - gy) / hh)); return mixc(mixc(0x7a5a72, 0xd9c9b4, Math.min(1, t * 2.2)), 0xf6efdf, Math.max(0, t * 1.6 - 0.6)).multiplyScalar(Math.floor(t * 9) % 2 ? 1 : 0.88); }, { jitter: 0.04 });
    s.b.ico(0.82, 1, 0x5a2f58, T(x, gy + 0.25, z, 0, a, 0, 1.15, 0.6, 1.15), { jitter: 0.08 });
    s.solidCyl(0.62, 2.6, T(x + ox * 0.35, g(x, z) - 0.3, z + oz * 0.35), 6); }
  return s;
}

export const DEEP_FALLS: [number, number, number][] = [[-150, -20, 2.4], [-163, -29, 1.5], [-141, -33, 1.8], [-156, -6, 1.2]];

/** Still water with rings running out over it: bands of deep and clear blue, each ring a pale line that swells and
 *  thins as a brush does. (It was one flat disc of twelve metres, glowing white.) */
function pool(s: Site, g: G, x: number, y: number, z: number, R: number): void {
  // its shore is the land's: along each bearing the water runs out where the bank comes up through it, or the ground falls away
  // from under it, and is rounded off between bearings (a full disc on a slope was cut into facets by the ground's own)
  const N = 36, run = Array.from({ length: N }, (_, i) => { const a = (i / N) * 6.2832; let d = 0.6; while (d < R) { const h = g(x + Math.sin(a) * d, z + Math.cos(a) * d); if (h > y - 0.05 || h < y - 1.3) break; d += 0.15; } return Math.min(d, R); });
  const low = run.map((_, i) => Math.min(run[(i + N - 1) % N], run[i], run[(i + 1) % N])), shore = low.map((v, i) => Math.max(0.9, (low[(i + N - 1) % N] + 2 * v + low[(i + 1) % N]) / 4));
  const edge = [0, 0.24, 0.42, 0.47, 0.66, 0.7, 0.9, 0.94, 1], tone = [0x9ee4f6, 0x58c4ea, 0xc8f4ff, 0x3aa6d8, 0xa8e8fa, 0x2b88c4, 0x86d8f0, 0xe4fbff];
  const at = (k: number, i: number): THREE.Vector3 => {
    const a = (i / N) * 6.2832, f = edge[k] * (k && k < edge.length - 1 ? 1 + 0.045 * Math.sin(a * 3 + k * 1.9 + x) + (k % 2 ? 0.02 : -0.02) * Math.sin(a * 5 + k) : 1) * shore[((i % N) + N) % N];
    return V(x + Math.sin(a) * f, y, z + Math.cos(a) * f);
  };
  for (let k = 0; k < tone.length; k++) for (let i = 0; i < N; i++) s.b.quad(at(k, i), at(k + 1, i), at(k + 1, i + 1), at(k, i + 1), tone[k]);
}

/** Rock basins under the Glasswater Falls (the water itself is drawn by DeepFx). */
export function fallsPools(g: G): Site {
  const s = new Site('falls', 411);
  for (const [x, z, r] of DEEP_FALLS) {
    const gy = g(x, z), R = r * 2.6;
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + x, k = 0.8 + ((i * 7) % 5) * 0.16, px = x + Math.sin(a) * R, pz = z + Math.cos(a) * R;
      // (kit: bedded, split boulders from the rock library, tinted the Deep's stone)
      s.piece(['boulder-a', 'boulder-b', 'boulder-c'][i % 3], T(px, g(px, pz) - 0.25 * k, pz, 0, a * 2, 0, [1.15, 0.92, 1.85][i % 3] * k), () => s.b.ico(1, 1, i % 2 ? 0x4a4a8a : 0x5a5a9a, T(px, gy + 0.1, pz, a, a * 2, 0, 1.5 * k, 1.0 * k, 1.3 * k), { jitter: 0.07, wobble: 0.2 }), i % 2 ? 0x56569a : 0x6a6ab0, true);
    }
    pool(s, g, x, gy + 0.37, z, R * 0.96);
    // a basin lights its own rim, not the whole plateau (r 20 washed path, pavilion and wall into one blue)
    s.light(x, gy + 2, z, 0x7fe8ff, LOOK_NEW ? 9 : 20, true);
  }
  // the ravine and the banks round the falls: jointed crags, fins and spires on every steep face
  cliffRocks(s, g, -150, -20, 0, 75, 24);
  return s;
}
void WOOD; void STONE;

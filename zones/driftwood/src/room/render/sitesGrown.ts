// What stands on the land V3 added. One Site an island, written in chart coordinates like the rest
// (render/sitesSurface.ts). Each new piece of land has a landmark, a reason to go and more than one way in.
// The look is the Blender set `homes` (tools/blender/sets/homes.py), placed with `s.piece(name, matrix, code)`: `code`
// is the rough shape the land lane laid, and it still lays every collider, light and anchor. What moves here (washing,
// pennants, ribbons, moored boats, smoke) is render/homesFx.ts; who lives here is sim/quests/content/npcs.ts.

import * as THREE from 'three';
import { T } from './geo.ts';
import { glowc } from './models/flora.ts';
import { Site, WOOD, STONE } from './models/kit.ts';
import { house } from './sitesSurface.ts';
import { driftArch, HAND } from './cutStone.ts';
import type { StonePlan } from './cutStone.ts';
import { hasKit } from './kit/pieces.ts';

const glow = (c: number) => glowc(c, 1.1);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export type G = (x: number, z: number) => number;
const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
const UP = V(0, 1, 0), ONE = V(1, 1, 1);

/** a frame whose +y runs from `a` to `c` */
const along = (a: THREE.Vector3, c: THREE.Vector3) => new THREE.Matrix4().compose(a, new THREE.Quaternion().setFromUnitVectors(UP, c.clone().sub(a).normalize()), ONE);

/** A trunk or a limb along `pts`, thinning from r0 to r1; solid enough to stand on. */
function trunk(s: Site, pts: THREE.Vector3[], r0: number, r1: number, color: number, seg = 9, solid = true): void {
  s.b.tube(pts, r0, r1, seg, color, { jitter: 0.08 });
  if (!solid) return;
  for (let i = 0; i < pts.length - 1; i++) {
    const r = r0 + ((r1 - r0) * (i + 0.5)) / (pts.length - 1);
    s.solidCyl(r * 0.96, pts[i].distanceTo(pts[i + 1]) + 0.1, along(pts[i], pts[i + 1]), 8);
  }
}

/** Stones in the coast's own paint (render/cutStone.ts): the site lays their solids, the cliffs' group draws them. */
function layStones(s: Site, plan: StonePlan): void { for (const b of plan.solids) s.solid(b.w, b.h, b.d, b.m); }

/** small things from the kit's older sets, with the collider the code lays for them */
const crateAt = (s: Site, k: number, m: THREE.Matrix4) => s.piece('crate', m.clone().multiply(T(0, 0, 0, 0, 0, 0, k)), () => s.crate(k, m));
const barrelAt = (s: Site, m: THREE.Matrix4) => s.piece('barrel', m, () => s.barrel(m));
/** not drawn from far off: small things, and rooms nobody sees into from there */
const NEAR_ONLY: ReadonlySet<string> = new Set(['keel-room', 'crab-pots', 'crate', 'barrel', 'sack', 'work-bench', 'handcart', 'wall-trellis', 'lane-cats', 'fish-stall', 'net-rack', 'stall-awning', 'wrack', 'comber', 'campfire', 'lantern-post-dock']);
const FAR_AT = 100;
/** these cast from the rough shape their code draws, a few dozen triangles for a few thousand */
const PROXIED: ReadonlySet<string> = new Set(['crate', 'barrel', 'lantern-post-dock', 'jetty-bay', 'lane-room', 'wall-trellis', 'mole-wall', 'mole-light', 'keel-room', 'stilt-deck', 'stilt-leg', 'boat-shed', 'stilt-hut', 'stall-awning', 'nest-mast', 'keel-hull', 'slip-hull', 'old-light', 'great-driftwood', 'boat-roof', 'old-fig', 'fig-stair', 'fig-deck', 'root-bridge']);
// (a core inside its glass stays in the mesh when the post is no longer drawn: far off a lamp is a point of light)
const lampAt = (s: Site, m: THREE.Matrix4) => {
  if (hasKit('lantern-post-dock')) s.b.box(0.1, 0.18, 0.1, glow(0xffd88a), m.clone().multiply(T(0.4, 1.7, 0)));
  return s.piece('lantern-post-dock', m, () => s.lanternPost(m, 2.2));
};

/** a small pier: bays of 3.6 m by 2.2, stretched to this one's length and width */
const jetty = (s: Site, len: number, w: number, m: THREE.Matrix4, drop: number): void => {
  const n = Math.round(len / 3.6);
  if (!hasKit('jetty-bay')) { s.dock(len, w, m, drop); return; }
  for (let i = 0; i < n; i++) s.piece('jetty-bay', m.clone().multiply(T(0, 0, (len * (i + 0.5)) / n, 0, i % 2 ? Math.PI : 0, 0, w / 2.2, 1, len / n / 3.6)), () => { if (!i) s.dock(len, w, m, drop); });
};
/** the lit panes of a hut's window (its kit piece has daylight in them): somebody is in */
const litPane = (s: Site, m: THREE.Matrix4, x: number, back: number): void => { if (hasKit('stilt-hut')) s.b.box(0.78, 0.78, 0.02, glow(0xffd88a), m.clone().multiply(T(x, 1.65, -back - 0.07))); };

/** A ring of flat stones to sit round, and a cold fire: somewhere somebody has been. */
function coldFire(s: Site, x: number, y: number, z: number): void {
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; s.b.ico(0.2, 0, STONE.dark, T(x + Math.sin(a) * 0.55, y + 0.05, z + Math.cos(a) * 0.55), { jitter: 0.1 }); }
  s.b.cyl(0.09, 0.11, 0.9, 5, WOOD.dark, T(x - 0.3, y + 0.1, z - 0.2, 1.4, 0.7, 0));
}

// ---------------------------------------------------------------- Driftwood: Nest Head, the arm, the green
export const NEST = { x: -62, z: 21, y: 12.6 };
export function driftwoodNorth(g: G): Site {
  const s = new Site('driftwood-north', 191); s.farAt = FAR_AT; s.nearOnly = NEAR_ONLY; s.proxied = PROXIED;
  // the arch from the head's brow to the stack, walked over and sailed under: drawn with the cliffs, in their stone
  layStones(s, driftArch(g));
  // the gulls' nest on the stack: a ring of wreck timbers, open toward the arch, round a dead mast
  const N = NEST, gap = face(N.x, N.z, -68, 36);
  s.piece('gull-nest', T(N.x, g(N.x, N.z), N.z, 0, gap, 0), () => { for (let i = 0; i < 15; i++) {
    const a = gap + 0.55 + (i / 14) * (6.283 - 1.1), r = 2.35;
    for (const k of [0, 1]) s.b.cyl(0.11, 0.17, 1.6, 5, k ? WOOD.pale : WOOD.drift, T(N.x + Math.sin(a) * (r + 0.1 * k), g(N.x + Math.sin(a) * r, N.z + Math.cos(a) * r) + 0.4 + 0.32 * k, N.z + Math.cos(a) * r, 1.45, a + 1.1 + 0.5 * k, 0));
  } });
  s.post(9, 0.2, T(N.x - 0.6, g(N.x - 0.6, N.z - 1.6) - 0.3, N.z - 1.6, 0.06, 0, 0.05), WOOD.drift, true);
  s.beam(V(N.x - 2.9, N.y + 6.0, N.z - 1.5), V(N.x + 1.5, N.y + 6.5, N.z - 1.2), 0.1, WOOD.drift);
  s.beam(V(N.x - 2.7, N.y + 5.98, N.z - 1.42), V(N.x + 0.7, N.y + 6.38, N.z - 1.22), 0.06, 0xe9dcc0); // (the rag of sail on it blows: homesFx.ts)
  // the Great Driftwood: the tree the island is named for, thrown up on the arm. Its trunk is a ramp to the root plate
  const y0 = g(-40, 74.5), root = V(-36.6, y0 + 4.2, 60.2), D = 0xcbb89c;
  const line = [V(-42.2, g(-42.2, 80) - 1.25, 80), V(-39.8, y0 + 0.4, 72.6), V(-38.2, y0 + 1.7, 67.6), V(-37.0, y0 + 2.9, 62.4), root];
  s.piece('great-driftwood', T(-36.6, y0, 60.2), () => {
  trunk(s, line, 0.95, 1.5, D);
  for (let i = 0; i < line.length - 1; i++) { // a flat way along the top of the round trunk
    const p = line[i], q = line[i + 1], r = 0.95 + (0.55 * (i + 0.5)) / 4, L = p.distanceTo(q), pitch = -Math.atan2(q.y - p.y, Math.hypot(q.x - p.x, q.z - p.z));
    s.box(1.5, 0.3, L + 0.15, 0xd8c8ae, T((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2, 0, Math.atan2(q.x - p.x, q.z - p.z), 0).multiply(T(0, 0, 0, pitch, 0, 0)).multiply(T(0, r * 0.98 - 0.1, 0)), 0.05);
  }
  // the root plate stands on its own legs: a walk-through under it on the sand
  for (const [dx, dz, bend] of [[-3.4, -1.6, 0.6], [3.2, -1.9, -0.5], [-1.7, -3.9, 0.3], [2.1, 2.7, -0.4]] as const) {
    const fx = root.x + dx, fz = root.z + dz, fy = g(fx, fz) - 0.5;
    trunk(s, [V(fx, fy, fz), V(root.x + dx * 0.95 + bend, (fy + root.y) / 2 + 0.6, root.z + dz * 0.8), V(root.x + dx * 0.25, root.y - 0.1, root.z + dz * 0.2)], 0.3, 0.55, D, 6);
  }
  for (const [a, up, L] of [[0.3, 3.9, 2.8], [1.4, 3.2, 3.4], [2.5, 4.6, 2.3], [3.6, 3.6, 3.0], [4.8, 2.8, 3.5], [5.7, 4.3, 2.6]] as const)
    s.b.tube([root.clone(), V(root.x + Math.sin(a) * L * 0.7, root.y + up * 0.45, root.z + Math.cos(a) * L * 0.4), V(root.x + Math.sin(a + 0.25) * L, root.y + up, root.z + Math.cos(a + 0.25) * L * 0.6)], 0.42, 0.08, 5, D, { jitter: 0.08 });
  s.solidCyl(1.7, 1.2, T(root.x, root.y + 0.35, root.z), 8); s.b.cyl(1.7, 1.9, 1.3, 9, 0xd8c8ae, T(root.x, root.y + 0.25, root.z), { jitter: 0.08 });
  });
  // the green: a longboat turned over on trestles, a dry place to sit
  const bx = -52.5, bz = 90.5, by = g(bx, bz);
  s.piece('boat-roof', T(bx, by, bz), () => {
  s.b.lathe([[0.05, 0], [0.9, 0.5], [1.35, 1.6], [1.45, 3.1], [1.25, 4.6], [0.95, 5.6]], 9, WOOD.red, T(bx, by + 1.75, bz - 2.8, Math.PI / 2, 0, 0, 1, 1, 0.75), { jitter: 0.06 });
  for (const [dx, dz] of [[-1.1, -1.4], [1.1, -1.4], [-1.1, 1.7], [1.1, 1.7]] as const) s.post(1.9, 0.09, T(bx + dx, by - 0.1, bz + dz), WOOD.drift, true);
  for (const dz of [-1.4, 1.7]) s.beam(V(bx - 1.3, by + 1.75, bz + dz), V(bx + 1.3, by + 1.75, bz + dz), 0.08, WOOD.drift);
    s.light(bx + 0.25, by + 1.7, bz + 0.15, 0xffc878, 7);
  });
  crateAt(s, 0.7, T(bx - 0.5, by, bz - 2.3, 0, 0.4, 0)); lampAt(s, T(bx + 2.2, g(bx + 2.2, bz + 2.4), bz + 2.4, 0, 1, 0));
  s.piece('campfire', T(bx + 0.2, g(bx + 0.2, bz + 3.9), bz + 3.9), () => { coldFire(s, bx + 0.2, by, bz + 3.4); s.light(bx + 0.2, by + 0.6, bz + 3.9, 0xff9a4a, 9); });
  return s;
}

// ---------------------------------------------------------------- Lighthouse Rock: the Strand and the old light
/** A ramp winding up inside a round wall: flat-topped segments from `a0` round by `turn`, climbing `rise`. */
function windingRamp(s: Site, x: number, y: number, z: number, r: number, w: number, a0: number, turn: number, rise: number, color: number): void {
  const n = Math.ceil(Math.abs(turn) / 0.42), da = turn / n, L = Math.abs(2 * r * Math.sin(da / 2));
  for (let i = 0; i < n; i++) {
    const a = a0 + da * (i + 0.5), dir = a + (Math.PI / 2) * Math.sign(turn), h = rise / n;
    // (each slab overlaps the next at the outer edge, so no wedge opens between them)
    s.box(w, 0.3, L * (1 + w / (2 * r)) + 0.1, color, T(x + Math.sin(a) * r, y + h * (i + 0.5) - 0.15, z + Math.cos(a) * r, 0, dir, 0).multiply(T(0, 0, 0, -Math.atan2(h, L), 0, 0)), 0.04);
  }
}

export function lighthouseLow(g: G): Site {
  const s = new Site('lighthouse-low', 193); s.farAt = FAR_AT; s.nearOnly = NEAR_ONLY; s.proxied = PROXIED;
  // the ribs of a lost ship, an aisle from the sea to the sand: what the ghost tide walks up through
  for (let i = 0; i < 6; i++) {
    const x = -169 + i * 3.5, zc = -100.5 - i * 0.35, h = [3.6, 5.4, 6.4, 6.6, 5.6, 3.2][i];
    for (const k of [1, -1]) {
      if (i === 5 && k === 1) continue; // one has fallen: it lies beside the aisle
      const z0 = zc + k * 3.4, y0 = g(x, z0) - 0.8;
      s.piece('wreck-rib', T(x, y0 + 0.8, z0, 0, k > 0 ? 0 : Math.PI, 0, 1, (h + 0.8) / 7.2, 1), () => {
        const p = [V(x, y0, z0), V(x + 0.15, y0 + h * 0.45 + 0.8, z0 + k * 0.75), V(x + 0.3, y0 + h * 0.8 + 0.8, z0 + k * 0.1), V(x + 0.4, y0 + h + 0.8, z0 - k * 1.3)];
        s.b.tube(p, 0.34, 0.15, 6, i % 2 ? WOOD.drift : WOOD.pale, { jitter: 0.08 });
        s.solidCyl(0.34, h * 0.5 + 0.8, along(p[0], p[1]), 6);
      });
    }
  }
  // some of her planking still holds to four of them, on the headland side
  { const x = -165.4, z0 = -100.9 - 3.4; s.piece('wreck-strakes', T(x + 7, g(x + 3.5, z0), z0 - 0.35, 0, Math.PI + 0.1, 0), () => { for (let k = 0; k < 3; k++) s.b.box(7, 0.4, 0.08, WOOD.drift, T(x + 3.5, g(x + 3.5, z0) + 1 + k * 0.5, z0 - 0.8)); }); }
  s.piece('wreck-rib', T(-149, g(-149, -95) + 0.25, -95.2, Math.PI / 2, 0, 0.42).multiply(T(0, 0.8, 0, 0, 1.2, 0)), () => s.b.tube([V(-149, g(-149, -95) + 0.15, -95), V(-151.5, g(-151.5, -94) + 0.5, -94), V(-154, g(-154, -94.5) + 0.2, -94.5)], 0.32, 0.14, 6, WOOD.drift, { jitter: 0.08 }));
  // her stem still stands at the head of the aisle, and a lantern is hung on it
  { const x = -147.4, z = -102.4, y = g(x, z); s.piece('wreck-stem', T(x, y, z), () => { trunk(s, [V(x, y - 0.6, z), V(x + 0.5, y + 2.6, z), V(x - 0.3, y + 5.4, z)], 0.42, 0.24, WOOD.dark, 7); s.light(x - 0.8, y + 4.0, z, 0x9fe8ff, 8); s.b.ico(0.2, 0, 0xbff4ff, T(x - 0.8, y + 4.0, z)).cyl(0.02, 0.02, 0.9, 3, WOOD.rope, T(x - 0.8, y + 4.1, z)); }); }
  // the tide's leavings along the strand and the wrack ledge, and the bench of whoever sorts them
  for (const [wx, wz, r, k] of [[-157.5, -108.2, 0.3, 1], [-172.6, -103.6, 1.2, 0.9], [-151.0, -91.6, 2.4, 1.1], [-147.0, -128.5, 1.5, 1], [-143.6, -140.6, 1.0, 0.85], [-140.2, -153.6, 1.9, 1]] as const) s.piece('wrack', T(wx, g(wx, wz) + 0.02, wz, 0, r, 0, k), () => s.b.cyl(0.12, 0.17, 2.6, 5, WOOD.drift, T(wx - 1.2, g(wx, wz) + 0.1, wz, 0, 0, -Math.PI / 2)));
  { const cx = -143.4, cz = -133.8, m = T(cx, g(cx, cz) + 0.02, cz, 0, face(cx, cz, -152, -131), 0); s.piece('comber', m, () => { s.solid(3.2, 1.7, 0.6, m.clone().multiply(T(0, 0.85, -0.4))).solid(3.0, 0.82, 0.8, m.clone().multiply(T(0, 0.41, 0.45))); s.b.box(3.0, 0.1, 0.8, WOOD.pale, m.clone().multiply(T(0, 0.8, 0.45))); }); lampAt(s, T(cx - 1.3, g(cx - 1.3, cz + 2.2), cz + 2.2, 0, 2.4, 0)); }
  // the old light: a round tower broken off at a third of its height, open to the sky, a ramp up inside to what is left of its floor
  const x = -131, z = -171, y = 5, R = 4, n = 14, door = 0; // (the door looks south, at the lamp that replaced it)
  s.piece('old-light', T(x, y, z), () => {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283, off = Math.abs(Math.atan2(Math.sin(a - door), Math.cos(a - door)));
    const h = 6.4 + 1.8 * Math.cos(a - Math.PI) + 0.7 * ((i * 7) % 3 - 1);
    const m = (cy: number) => T(x + Math.sin(a) * R, cy, z + Math.cos(a) * R, 0, a, 0), W = 2 * R * Math.sin(Math.PI / n) + 0.32;
    if (off < 0.2) { s.box(W, h - 2.9, 0.75, STONE.white, m(y + 2.9 + (h - 2.9) / 2), 0.06); continue; }
    s.box(W, h + 0.6, 0.75, i % 2 ? STONE.white : STONE.a, m(y + h / 2 - 0.3), 0.06);
  }
  windingRamp(s, x, y, z, 2.75, 1.5, 0.75, 4.1, 4.4, STONE.b);
  s.box(2.6, 0.3, 2.7, STONE.b, T(x + Math.sin(5.42) * 2.6, y + 4.27, z + Math.cos(5.42) * 2.6, 0, 5.42 + Math.PI / 2, 0), 0.05); // the last of the lamp floor
  });
  // somebody keeps a light on it all the same
  { const lx = x + Math.sin(5.3) * 2.75, lz = z + Math.cos(5.3) * 2.75; s.piece('old-lens', T(lx, y + 4.42, lz, 0, 5.3, 0, 0.86), () => { s.b.cyl(0.4, 0.4, 0.8, 8, glow(0xffe9b0), T(lx, y + 4.42, lz)); s.light(lx, y + 5.0, lz, 0xffd890, 12, true); }); }
  for (const [dx, dz, k] of [[5.6, 2.4, 1.1], [6.2, -0.4, 0.8], [-5.4, 3.6, 0.9], [4.9, 4.6, 0.6]] as const) s.piece('fallen-stone', T(x + dx, g(x + dx, z + dz), z + dz, 0, dx * 3, 0, k), () => s.b.box(1.5 * k, 0.9 * k, 0.8 * k, STONE.white, T(x + dx, g(x + dx, z + dz) + 0.2, z + dz, 0.3 * k, dx, 0.2), { jitter: 0.08 }));
  lampAt(s, T(x + 2.2, g(x + 2.2, z + 5.2), z + 5.2, 0, 0.6, 0));
  // a jetty on the lee side
  jetty(s, 11, 2.2, T(-126.2, 1.9, -165.5, 0, Math.PI / 2, 0), 6);
  s.stairs(2.2, 2.55, 3.5, T(-121.7, 1.9, -165.5, 0, -Math.PI / 2, 0), WOOD.b); // up the bank it runs into
  lampAt(s, T(-115.8, 1.9, -164.7));
  s.piece('crab-pots', T(-117.2, 1.9, -166.1, 0, 0.8, 0, 0.8), () => s.box(1.3, 0.9, 0.8, WOOD.b, T(-117.2, 2.35, -166.1)));
  s.anchor('oldLightDock', -115.6, 1.9, -165.5);
  return s;
}

// ---------------------------------------------------------------- the Shoals: the Hand
/**
 * A stone hand as big as a house, held up out of the sand, palm to the sky. The forearm is a ramp out of the plain
 * (its elbow is under water at high tide), a broken slab leans up from the islet on the other side, and the palm is
 * a floor among the fingers.
 */
export function shoalsHand(g: G): Site {
  const s = new Site('shoals-hand', 195); s.farAt = FAR_AT; s.nearOnly = NEAR_ONLY; s.proxied = PROXIED;
  const H = HAND, C = STONE.white, D = STONE.a;
  s.piece('stone-hand', T(H.x, H.y, H.z), () => {
  // the forearm, elbow in the plain, wrist under the palm
  const elbow = V(-60.5, -4.4, -33), wrist = V(-68.2, H.y - 1.4, -49.9), n = 4; // (its last edge runs in under the palm's)
  for (let i = 0; i < n; i++) {
    const p = elbow.clone().lerp(wrist, i / n), q = elbow.clone().lerp(wrist, (i + 1) / n), w = 4.4 - i * 0.35, L = p.distanceTo(q);
    const m = T((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2, 0, Math.atan2(q.x - p.x, q.z - p.z), 0).multiply(T(0, 0, 0, -Math.atan2(q.y - p.y, Math.hypot(q.x - p.x, q.z - p.z)), 0, 0));
    s.box(w, 3.2, L + 0.15, i % 2 ? C : D, m, 0.05);
    for (const k of [1, -1]) s.b.box(0.9, 2.2, L + 0.1, i % 2 ? D : C, m.clone().multiply(T(k * (w / 2 + 0.2), -0.2, 0, 0, 0, 0.35 * k)), { jitter: 0.08 }); // (rounds the arm off)
    if (i === n - 1) s.b.box(w + 1.0, 3.5, 0.9, 0x3f9a9a, m.clone().multiply(T(0, 0.02, -0.4)), { jitter: 0.04 }); // a bracelet
  }
  // the palm and its heel
  s.box(7.2, 1.7, 6.6, C, T(H.x, H.y - 0.85, H.z), 0.04);
  s.b.box(6.2, 2.0, 5.4, D, T(H.x, H.y - 2.3, H.z + 0.4), { jitter: 0.1 }).box(4.4, 1.8, 3.8, D, T(H.x + 0.5, H.y - 3.9, H.z + 1.6), { jitter: 0.1 });
  // four fingers stand up from the far edge and curl over; the thumb from the east side
  for (const [dx, h, lean, w] of [[-2.75, 4.0, 0.16, 1.45], [-0.95, 5.0, 0.12, 1.55], [0.9, 4.7, 0.15, 1.5], [2.7, 3.6, 0.2, 1.3]] as const) {
    let p = V(H.x + dx, H.y - 0.7, H.z - 3.0), a = -0.32;
    for (let k = 0; k < (dx > 2 ? 2 : 3); k++) { // (the forefinger has lost its last joint: it lies in the plain)
      const L = h * [0.42, 0.33, 0.25][k], q = p.clone().add(V(dx * 0.02, Math.cos(a) * L, Math.sin(a) * L));
      s.box(w * (1 - k * 0.1), L + 0.25, w * (0.98 - k * 0.12), k % 2 ? D : C, T((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2, a, 0, -dx * 0.02), 0.06);
      p = q; a += lean + 0.34;
    }
  }
  {
    let p = V(H.x + 3.5, H.y - 0.8, H.z + 0.9), a = -0.75;
    for (const L of [2.6, 2.0]) {
      const q = p.clone().add(V(-Math.sin(a) * L, Math.cos(a) * L, -0.25 * L));
      s.box(1.5, L + 0.2, 1.4, L > 2.3 ? C : D, T((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2, 0.1, 0, a), 0.06);
      p = q; a += 0.62;
    }
  }
  });
  s.light(H.x, H.y + 0.6, H.z - 1.9, 0xffc878, 9, true); s.piece('votives', T(H.x, H.y, H.z), () => s.b.cyl(0.05, 0.05, 0.2, 5, glow(0xffd88a), T(H.x, H.y, H.z - 2.3)));
  // the other way up: a slab off some older wall, leaning from the islet to the palm's west side
  {
    const a = V(-80.4, g(-80.4, -49.9) - 0.2, -49.9), c = V(H.x - 3.3, H.y + 0.02, H.z - 0.2), L = a.distanceTo(c), run = Math.hypot(c.x - a.x, c.z - a.z);
    const m = T((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2, 0, Math.atan2(c.x - a.x, c.z - a.z), 0).multiply(T(0, 0, 0, -Math.atan2(c.y - a.y, run), 0, 0));
    s.piece('hand-slab', m.clone().multiply(T(0, 0, 0, 0, 0, 0, 1, 1, L / 11.7)), () => s.box(2.6, 0.7, L, D, m.clone().multiply(T(0, -0.35, 0)), 0.05));
    // what it leans on, and a shard of the same wall with half an eye on it
    s.piece('fallen-stone', T(-76, g(-76, -51.2) - 0.2, -51.2, 0, 0.4, 0, 1.5), () => s.b.box(1.6, 1.4, 1.4, C, T(-76, g(-76, -51.2) + 0.3, -51.2, 0.1, 0.4, 0.06), { jitter: 0.1 }));
    const sy = g(-79.6, -45.4), sm = T(-79.6, sy, -45.4, 0.05, face(-79.6, -45.4, -86, -38), 0.08);
    s.piece('hand-shard', sm, () => s.box(1.6, 3.2, 1.2, C, sm.clone().multiply(T(0, 1.3, 0)), 0.05));
  }
  // the Gull Table's sides, in beds; steps cut up it, and a flag on it
  s.piece('table-face', T(-88, 0, -38), () => {});
  {
    const top = g(-88, -38);
    // the way up, from the sand to the brink (x -84): another slab off the wall that leans on the Hand.
    // (steps used to start back from the brink, met the flat top at once and lay buried in it: nobody ever saw one)
    const bx = -84.3, slope = 0.72; let run = 1; while (run < 12 && top + 0.02 - run * slope > g(bx + run, -38) - 0.25) run += 0.05;
    const a = V(bx + run, top + 0.02 - run * slope, -38), c = V(bx, top + 0.02, -38), L = a.distanceTo(c);
    const m = T((a.x + c.x) / 2, (a.y + c.y) / 2, -38, 0, -Math.PI / 2, 0).multiply(T(0, 0, 0, -Math.atan2(c.y - a.y, run), 0, 0));
    s.piece('hand-slab', m.clone().multiply(T(0, 0, 0, 0, 0, 0, 0.72, 1, L / 11.7)), () => s.box(1.9, 0.6, L, STONE.b, m.clone().multiply(T(0, -0.3, 0)), 0.05));
    for (const [dx, dz, k, r] of [[1.5, 0.1, 1.5, 0.4], [2.9, -0.35, 1.15, 1.9], [run + 0.5, 1.5, 0.7, 2.6]] as const) s.piece('fallen-stone', T(bx + dx, g(bx + dx, -38 + dz) + 0.1, -38 + dz, 0, r, 0, k), () => {});
    s.post(2.6, 0.1, T(-88.8, top - 0.2, -39), WOOD.drift, true);
    s.piece('table-perch', T(-89.6, g(-89.6, -36.4), -36.4, 0, 0.7, 0), () => s.post(3.2, 0.1, T(-89.6, g(-89.6, -36.4) - 0.2, -36.4), WOOD.drift, true)); // (the flag flies in homesFx.ts)
  }
  // smaller things of the same stone, out where only low tide shows them: a finger, a broken bowl
  { const m = T(-76, g(-76, -33) + 0.35, -33, 0.12, 0.9, 0.1); s.piece('hand-fingertip', m.clone().multiply(T(0, 0.1, 0, 0, 0, 0, 1.05)), () => s.box(1.3, 1.2, 4.2, C, m, 0.07)); }
  { const m = T(-73.0, g(-73.0, -30.2) - 0.1, -30.2, 0, 1.5, 0, 1.3); s.piece('fallen-stone', m, () => s.box(1.2, 1.1, 1.6, D, T(-73.0, g(-73.0, -30.2) + 0.3, -30.2, 0.3, 1.5, 0.1), 0.07)); }
  s.piece('stone-bowl', T(-56, g(-56, -50), -50, 0.05, 0, 0.04), () => { for (let i = 0; i < 12; i++) {
    const a = i * 0.5236; if (Math.abs(a - 2.4) < 0.36 || Math.abs(a - 4.68) < 0.36) continue; // (two blocks are gone)
    const x = -56 + Math.sin(a) * 2.6, z = -50 + Math.cos(a) * 2.6;
    s.box(1.3, 1.2, 0.5, i % 2 ? C : D, T(x, g(x, z) + 0.3, z, 0.25, a, 0), 0.07);
  } });
  return s;
}

// ---------------------------------------------------------------- Mossback: the sunken glade and the Old Fig
/**
 * A fig as old as the ruins, standing in a hole in the jungle. A stair of fungus shelves winds one and three quarter
 * times round its trunk from the glade's floor to a deck in its crown. A root bridges the hole from the ruins and meets
 * the stair on its first turn; a rope bridge joins the deck to the ledge that winds up the west peak.
 */
export function oldFig(g: G): Site {
  const s = new Site('old-fig', 197); s.farAt = FAR_AT; s.nearOnly = NEAR_ONLY; s.proxied = PROXIED;
  const x = -1, z = 231, y = 8.5, R = 3.5, turn = Math.PI * 3.5, rise = 16.8, BARK = WOOD.dark, MOSS = 0x5a9a4a, LEAF = [0x4f9a3f, 0x63ad48, 0x3f8a44];
  // the trunk, and what it stands on
  s.piece('old-fig', T(x, y, z), () => {
  trunk(s, [V(x, y - 1, z), V(x + 0.3, y + 8, z - 0.2), V(x - 0.2, y + 17, z + 0.2), V(x + 0.5, y + 25, z)], 2.45, 1.3, BARK, 9);
  for (let i = 0; i < 7; i++) {
    const a = 0.75 + i * 0.86, e = 5.4 + (i % 3) * 0.5, px = x + Math.sin(a) * e, pz = z + Math.cos(a) * e;
    if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.7) continue; // (the stair's foot is clear)
    s.b.tube([V(x + Math.sin(a) * 1.9, y + 2.6, z + Math.cos(a) * 1.9), V(x + Math.sin(a) * 2.9, y + 0.9, z + Math.cos(a) * 2.9), V(px, g(px, pz) - 0.1, pz)], 0.62, 0.22, 6, BARK, { jitter: 0.08 });
  }
  });
  // the stair
  s.piece('fig-stair', T(x, y, z), () => {
  windingRamp(s, x, y, z, R, 1.6, 0, turn, rise, WOOD.b);
  for (let i = 0; i < 26; i++) { const k = (i + 0.5) / 26, a = k * turn; s.b.cyl(0.95, 0.5, 0.34, 7, i % 2 ? 0xd98a4a : 0xe8b06a, T(x + Math.sin(a) * (R - 0.2), y + rise * k - 0.42, z + Math.cos(a) * (R - 0.2)), { jitter: 0.07 }); }
  });
  for (const k of [0.12, 0.36, 0.6, 0.84]) s.light(x + Math.sin(k * turn) * 3.6, y + rise * k + 0.6, z + Math.cos(k * turn) * 3.6, 0x9affd0, 5, false); // (the small lit caps under the shelves)
  // the deck at its head, with a rail of twigs on the outer side and a lamp
  const dy = y + rise;
  s.piece('fig-deck', T(x - 4.1, dy, z + 1.7), () => {
  s.box(3.4, 0.3, 3.8, WOOD.a, T(x - 4.1, dy - 0.15, z + 1.7), 0.04);
  s.b.tube([V(x - 2.0, dy - 3.2, z + 0.4), V(x - 4.0, dy - 0.3, z + 1.8)], 0.3, 0.2, 5, BARK).tube([V(x - 2.0, dy - 3.4, z), V(x - 5.0, dy - 0.3, z + 3.2)], 0.3, 0.2, 5, BARK);
  });
  lampAt(s, T(x - 2.8, dy, z + 3.3, 0, 2.4, 0));
  // the root over the hole, from the ruins' terrace to the stair's first turn
  const a = V(-1.2, g(-1.2, 220.8) + 0.1, 221.9), c = V(x, y + rise * (Math.PI / turn) + 0.1, z - R - 0.55), L = a.distanceTo(c), fall = Math.atan2(a.y - c.y, c.z - a.z);
  s.piece('root-bridge', T((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2, 0, Math.atan2(c.x - a.x, c.z - a.z), 0).multiply(T(0, 0, 0, fall, 0, 0)), () => {
  s.box(1.9, 0.55, L, BARK, T((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2, 0, Math.atan2(c.x - a.x, c.z - a.z), 0).multiply(T(0, 0, 0, fall, 0, 0)).multiply(T(0, -0.275, 0)), 0.05);
  s.box(1.9, 0.4, 1.4, BARK, T(a.x, a.y - 0.2, a.z - 0.65), 0.04); // (it lies over the lip, so nobody steps down to it)
  for (const k of [1, -1]) s.b.tube([V(a.x + k * 1.1, a.y - 0.6, a.z - 0.6), V((a.x + c.x) / 2 + k * 1.05, (a.y + c.y) / 2 - 0.25, (a.z + c.z) / 2), V(c.x + k * 0.9, c.y - 0.5, c.z + 0.2)], 0.34, 0.26, 6, k > 0 ? BARK : MOSS, { jitter: 0.08 });
  });
  // the rope bridge to the ledge
  {
    const ly = g(-11.4, 227.7) + 0.1, yaw = Math.atan2(3.9, 3.4);
    s.box(1.9, 0.4, 1.7, WOOD.b, T(-11, ly - 0.2, 228, 0, yaw, 0), 0.04);
    s.ropeBridge(V(x - 5.5, dy, z + 0.9), V(-10.4, ly, 228.5), 1.8, 0.2);
  }
  // the crown: great flat clouds of leaf, kept over the head of whoever stands on the deck (with the kit: render/scatter.ts
  // figCrown, out of the island's own bushes, so it costs no draw)
  if (!hasKit('old-fig')) for (const [dx, h, dz, r] of [[0, 27, 0, 5.4], [5.2, 24.4, 2.4, 4.2], [-5.0, 26.6, -3.6, 4.0], [2.6, 25.2, -5.6, 3.8], [-3.4, 26.4, 5.2, 3.9], [6.0, 26.4, -2.4, 3.4]] as const) {
    s.b.ico(r, 1, LEAF[Math.round(r * 10) % 3], T(x + dx, y + h, z + dz, 0, dx, 0, 1, 0.5, 1), { jitter: 0.07, wobble: 0.16 });
    if (dx || dz) s.b.tube([V(x + 0.2, y + 20, z), V(x + dx * 0.6, y + 22.6, z + dz * 0.6), V(x + dx, y + h - 0.8, z + dz)], 0.6, 0.25, 5, BARK);
  }
  // on the floor: something the ruins' people left, still lit
  s.crystalLamp(T(x + 4.6, y, z + 2.6), 0x9aff8a, 0.8); s.crystalLamp(T(x - 4.8, y, z - 2.8), 0x9aff8a, 0.8);
  return s;
}

// ---------------------------------------------------------------- Port Barnacle: Tarpot Lane and the Careenage
/** something grown up a blank house wall: against the end (`e` 1 or -1) of the house at (x, z) */
function trellis(s: Site, g: G, x: number, z: number, yaw: number, w: number, e: number): void {
  const m = T(x, 0, z, 0, yaw, 0).multiply(T(e * (w / 2 + 0.04), 0, 0.1, 0, (e * Math.PI) / 2, 0)), p = V(0, 0, 0.3).applyMatrix4(m); m.elements[13] = g(p.x, p.z);
  s.piece('wall-trellis', m, () => s.box(2.4, 0.5, 0.5, WOOD.pale, m.clone().multiply(T(0, 0.25, 0.28))));
}

/**
 * The side of Port that visitors are not shown. Tarpot Lane leaves the plaza under a room built across it, bends along
 * the west terrace between tall houses and goes down a stair to the Careenage, where boats are hauled out and scraped:
 * a dredged basin behind a mole with a light at its end, and a ship's hull turned keel up for a boathouse.
 * Three meshes, so that the houses behind a lens that looks out to sea are not drawn.
 */
export function laneMouth(g: G): Site {
  const s = new Site('lane-mouth', 198); s.farAt = FAR_AT; s.nearOnly = NEAR_ONLY; s.proxied = PROXIED;
  // [x, z, the way the door looks, width, roof]
  for (const [x, z, yaw, w, roof] of [[-22.2, -225.8, 0.2, 4.4, 0xd98a4a], [-27.2, -224.2, 0.42, 4.2, 0x3f9a9a], [-20.6, -216.4, Math.PI + 0.12, 4.4, 0xe8a84a]] as const) house(s, x, g(x, z) - 0.1, z, yaw, w, 3.8, roof, true);
  // the room over the lane's mouth
  {
    const x = -17.4, z = -222, y = g(x, z);
    s.piece('lane-room', T(x, y, z), () => {
    for (const e of [1, -1]) s.box(2.6, 4.4, 0.8, STONE.b, T(x, y + 1.6, z + e * 2.7), 0.06);
    s.box(3.0, 2.5, 6.4, 0xf0e4cc, T(x, y + 4.95, z), 0.04);
    s.b.box(3.2, 0.24, 6.6, WOOD.dark, T(x, y + 3.75, z)).box(0.1, 0.8, 0.8, glow(0xffd88a), T(x + 1.52, y + 5, z + 1.2)).box(0.1, 0.8, 0.8, glow(0xffd88a), T(x + 1.52, y + 5, z - 1.2)).box(0.1, 0.8, 0.8, glow(0xffd88a), T(x - 1.52, y + 5, z));
    for (const e of [1, -1]) s.box(2.1, 0.22, 7.0, 0xc9545a, T(x + e * 0.85, y + 6.85, z, 0, 0, -e * 0.62), 0.05);
    }, 0xc9545a);
    s.light(x, y + 3.2, z, 0xffd88a, 7);
  }
  lampAt(s, T(-23.4, g(-23.4, -218.4), -218.4, 0, 1, 0));
  // the washing lines (what hangs on them blows: homesFx.ts)
  s.rope(V(-23.0, 12.6, -224.0), V(-21.6, 12.4, -218.4), 0.4, 0.025);
  barrelAt(s, T(-23.6, g(-23.6, -222.9), -222.9)); barrelAt(s, T(-24.4, g(-24.4, -222.4), -222.4, 0, 1, 0));
  // something grown up the blank walls either side of the lane's mouth
  trellis(s, g, -12, -219, 1.2, 4.6, 1); trellis(s, g, -13, -228, 1.7, 4.2, -1);
  // what is kept by the doors: a cart, a stack of pots, tubs and sacks
  { const m = T(-19.6, g(-19.6, -219.4), -219.4, 0, -1.35, 0, 0.9); s.piece('handcart', m, () => s.box(1.3, 1.1, 2.4, 0xc8423a, m.clone().multiply(T(0, 0.75, 0)))); }
  for (const [x, z, r] of [[-22.7, -218.7, 0.3], [-23.3, -218.9, 1.4]] as const) { const m = T(x, g(x, z), z, 0, r, 0); s.piece('sack', m, () => s.sack(m)); }
  return s;
}

/** its lower end: the last houses, the tar pot, the head of the stair */
export function laneEnd(g: G): Site {
  const s = new Site('lane-end', 199); s.farAt = FAR_AT; s.nearOnly = NEAR_ONLY; s.proxied = PROXIED;
  for (const [x, z, yaw, w, roof] of [[-33.8, -219.6, 1.15, 4.4, 0xc9545a], [-34.9, -213.4, Math.PI / 2, 4.2, 0x4a7ad8], [-25.6, -213.2, -Math.PI / 2 - 0.1, 4.4, 0x7a8ad0]] as const) house(s, x, g(x, z) - 0.1, z, yaw, w, 3.8, roof, true);
  for (const [x, z, r] of [[-28.4, -211.4, 2], [-32.4, -210.4, 0]] as const) lampAt(s, T(x, g(x, z), z, 0, r, 0));
  for (const [a, c] of [[V(-31.8, 12.2, -218.6), V(-27.6, 12.0, -215.0)], [V(-32.9, 12.0, -213.0), V(-27.6, 12.2, -212.4)]] as const) {
    s.rope(a, c, 0.4, 0.025);
  }
  barrelAt(s, T(-28.0, g(-28.0, -209.9), -209.9));
  { const x = -31.9, z = -216.2, m = T(x, g(x, z), z, 0, 0.4, 0); s.piece('tar-pot', m, () => { s.b.cyl(0.55, 0.45, 0.8, 8, 0x3a3a48, m.clone().multiply(T(0, 0.26, 0))); s.solidCyl(0.62, 1.1, m, 8); s.light(x, m.elements[13] + 0.35, z, 0xff8a3a, 6, true); }); }
  // the cats, on its warm side
  { const m = T(-32.9, g(-32.9, -217.3), -217.3, 0, 2.5, 0); s.piece('lane-cats', m, () => { for (const x of [-0.45, 0.12, 0.62]) s.b.ico(0.18, 0, 0xd98a3a, m.clone().multiply(T(x, 0.12, 0))); }); }
  // something grown up the blank wall by the head of the stair
  trellis(s, g, -34.9, -213.4, Math.PI / 2, 4.2, -1);
  return s;
}

export function careenage(g: G): Site {
  const s = new Site('careenage', 200); s.farAt = FAR_AT; s.nearOnly = NEAR_ONLY; s.proxied = PROXIED;
  // ---- the Careenage: two jetties, a mole and its light
  jetty(s, 10, 2.2, T(-33.2, 1.9, -191.4), 8); jetty(s, 7, 1.8, T(-27.6, 1.9, -191.6), 8);
  lampAt(s, T(-32.3, 1.9, -181.9)).anchor('careenage', -33.2, 1.9, -182.2);
  const mole = [V(-22.4, 1.55, -193.2), V(-21.6, 2.3, -188.6), V(-21.4, 2.3, -181.0), V(-23.4, 2.3, -175.4), V(-28.4, 2.3, -172.6)];
  for (let i = 0; i < mole.length - 1; i++) {
    const a = mole[i], c = mole[i + 1], flat = Math.hypot(c.x - a.x, c.z - a.z);
    const m = T((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2, 0, Math.atan2(c.x - a.x, c.z - a.z), 0).multiply(T(0, 0, 0, -Math.atan2(c.y - a.y, flat), 0, 0));
    s.piece('mole-wall', m.clone().multiply(T(0, 0.012 * i, 0, 0, 0, 0, 1, 1, (flat + 0.9) / 6)), () => s.box(2.8, 5, flat + 0.9, i % 2 ? STONE.a : STONE.b, m.clone().multiply(T(0, -2.5, 0)), 0.04));
  }
  {
    const x = -29.9, z = -172.2;
    s.piece('mole-light', T(x - 0.5, 2.3, z + 0.4, 0, 0.9, 0), () => {
    s.box(4.2, 6, 4.2, STONE.b, T(x, -0.7, z, 0, 0.5, 0), 0.05);
    s.tower(1.15, 5.6, T(x - 0.5, 2.3, z + 0.4), STONE.white, null, 9);
    s.b.cyl(1.32, 1.32, 1.1, 9, 0xe8483a, T(x - 0.5, 4.2, z + 0.4)).cyl(0.75, 0.75, 1.1, 8, glow(0xffe07a), T(x - 0.5, 7.9, z + 0.4)).cone(1.25, 1.1, 9, 0xe8483a, T(x - 0.5, 9.0, z + 0.4));
    });
    s.light(x - 0.5, 8.4, z + 0.4, 0xffe07a, 22, true);
  }
  // a boat on the hard, on her side to be scraped
  { const m = T(-25.6, g(-25.6, -197.0) + 0.75, -197.0, 0, 1.1, 0.5), y = g(-25.6, -197.0); s.piece('slip-hull', T(-25.6, y - 0.03, -197.0, 0, 1.1, 0, 1.22), () => { s.b.lathe([[0.001, -3.1], [0.85, -2.2], [1.25, 0], [1.05, 2.0], [0.5, 3.0]], 8, WOOD.b, m.clone().multiply(T(0, 0, 0, Math.PI / 2, 0, 0)), { jitter: 0.05 }); s.solid(2.1, 1.6, 5.4, m); }); }
  // the yard: a bench under the bank, nets on their rack, pots between the jetties, a second small pot of tar by the hull
  { const m = T(-25.8, g(-25.8, -202.7), -202.7, 0, 0.1, 0); s.piece('work-bench', m, () => s.box(2.2, 0.95, 0.8, WOOD.pale, m.clone().multiply(T(0, 0.47, 0)))); }
  { const m = T(-21.4, g(-21.4, -199.6), -199.6, 0, 0.9, 0); s.piece('net-rack', m, () => { s.solid(4.2, 2.2, 0.3, m.clone().multiply(T(0, 1.1, 0))); s.b.box(4.2, 0.1, 0.1, WOOD.drift, m.clone().multiply(T(0, 2.2, 0))); }); }
  { const m = T(-30.5, g(-30.5, -193.6), -193.6, 0, 0.3, 0); s.piece('crab-pots', m, () => s.box(1.5, 0.9, 0.9, WOOD.b, m.clone().multiply(T(0, 0.45, 0)))); }
  lampAt(s, T(-28.6, g(-28.6, -199.0), -199.0, 0, 0.5, 0));
  // the Keel: a hull turned over for a roof, open toward the basin
  {
    const x = -39.2, z = -198.6, y = 2.0, r = 3.3, L = 11, M = T(x, y, z, 0, 0.66, 0), at = (m: THREE.Matrix4) => M.clone().multiply(m);
    s.piece('keel-hull', M, () => {
    s.box(6.4, 1.6, L - 0.6, STONE.b, at(T(0, -0.8, 0)), 0.04);
    for (let k = -4; k <= 4; k++) { const a = k * 0.36; s.box(1.28, 0.2, L, k % 2 ? WOOD.b : WOOD.drift, at(T(Math.sin(a) * r, 0.9 + Math.cos(a) * r, 0, 0, 0, -a)), 0.05); }
    for (const e of [1, -1]) s.box(0.3, 1.0, L, STONE.a, at(T(e * 3.25, 0.4, 0)), 0.05);
    s.box(0.5, 0.7, L + 1.6, WOOD.dark, at(T(0, 0.9 + r + 0.4, 0)), 0.04); // her keel
    s.box(5.8, 3.9, 0.3, WOOD.b, at(T(0, 1.9, -L / 2 + 0.2)), 0.04); // planked up behind
    for (const e of [1, -1]) s.b.box(0.18, 1.7, 1.2, WOOD.dark, at(T(e * 0.02, 0.9 + r + 0.3 + (e > 0 ? 0.4 : -0.1), -L / 2 - 0.7)), { jitter: 0.05 }); // and her rudder
    for (const d of [-3.4, 0, 3.4]) s.b.tube([-1.35, -0.7, 0, 0.7, 1.35].map((a) => V(Math.sin(a) * (r - 0.25), 0.9 + Math.cos(a) * (r - 0.25), d).applyMatrix4(M)), 0.13, 0.13, 5, WOOD.dark);
    });
    const p = V(0, 3.2, 1.2).applyMatrix4(M); s.light(p.x, p.y, p.z, 0xffc86a, 9); s.b.ico(0.22, 0, glow(0xffd88a), T(p.x, p.y, p.z)).cyl(0.02, 0.02, 0.8, 3, WOOD.rope, T(p.x, p.y + 0.1, p.z));
    s.piece('keel-room', M, () => {
      s.solid(1.3, 1.8, 2.3, at(T(-2.0, 0.9, -4.1))).solid(1.3, 0.7, 1.5, at(T(1.95, 0.35, -4.1))).solidCyl(0.42, 1.0, at(T(-1.95, 0, -1.95)), 8).solid(1.15, 0.8, 1.9, at(T(1.75, 0.4, -0.7)));
      s.crate(0.62, at(T(-2.2, 0.05, 1.6, 0, 0.2, 0))).barrel(at(T(-2.3, 0.05, 2.7)));
    });
    { const q = V(-1.6, 0.6, -1.95).applyMatrix4(M); s.light(q.x, q.y, q.z, 0xff9a4a, 5, true); }
  }
  return s;
}

// ---------------------------------------------------------------- Stiltwick: the ring walk and the net loft
/** A platform on stilts, planked, its floor at y: posts at the corners (and the middle of a long one) down to the sea bed. */
function platform(s: Site, g: G, x: number, y: number, z: number, w: number, d: number, color: number = WOOD.a): void {
  const nx = Math.max(1, Math.round(w / 5)), nz = Math.max(1, Math.round(d / 5)), bw = w / nx, bd = d / nz;
  if (hasKit('stilt-deck')) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) s.piece('stilt-deck', T(x - w / 2 + bw * (i + 0.5), y, z - d / 2 + bd * (j + 0.5), 0, (i + j) % 2 ? Math.PI : 0, 0, bw / 4, 1, bd / 4), (q) => { if (!i && !j) q.deck(w, d, T(x, y, z), color, 0.24); });
  else s.deck(w, d, T(x, y, z), color, 0.24);
  const foot = (px: number, pz: number) => { const b = Math.max(-9, g(px, pz)) - 0.6; s.piece('stilt-leg', T(px, y - 0.05, pz, 0, px * 3 + pz, 0), () => s.post(y - b, 0.17, T(px, b, pz), WOOD.dark, true)); };
  for (const ex of w > 9 ? [-1, 0, 1] : [-1, 1]) for (const ez of [-1, 1]) foot(x + ex * (w / 2 - 0.35), z + ez * (d / 2 - 0.35));
}

/**
 * Stiltwick used to be five huts, each at the end of its own bridge. More platforms close them into a ring, so you
 * can walk right round the village over the water; the biggest, on the north side, is the net loft, with a crow's
 * nest wound round a mast over it. A low landing below the loft lets a boat in on that side.
 */
export function stiltwickRing(g: G): Site {
  const s = new Site('stiltwick-ring', 203); s.farAt = FAR_AT; s.nearOnly = NEAR_ONLY; s.proxied = PROXIED;
  // ---- the net loft
  const lx = -222, lz = -28.6, ly = 5;
  platform(s, g, lx, ly, lz, 14, 9);
  { const m = T(lx - 4, ly, lz - 0.9); s.piece('boat-shed', m.clone().multiply(T(0, 0, 0, 0, 0, 0, 5 / 5.2, 2.7 / 2.8, 3.6 / 4.2)), () => { s.hut(5, 3.6, 2.7, m, { roof: 0xd8b04a, wall: WOOD.pale, thatch: true }); s.light(lx - 2.6, ly + 2.2, lz + 1.4, 0xffc878, 8); }, 0xd8a24a); litPane(s, m, 1.2, 1.8); }
  { const m = T(lx + 3.8, ly, lz - 4.15); s.piece('net-rack', m, () => { s.solid(4.2, 2.2, 0.3, m.clone().multiply(T(0, 1.1, 0))); s.b.box(4.2, 0.1, 0.1, WOOD.drift, m.clone().multiply(T(0, 2.2, 0))); }); }
  barrelAt(s, T(lx - 6.4, ly, lz + 3.7)); crateAt(s, 0.8, T(lx + 6.2, ly, lz + 3.6, 0, 0.3, 0)); lampAt(s, T(lx - 2.6, ly, lz + 3.9));
  { const m = T(lx - 4.4, ly, lz + 3.85, 0, 0.1, 0, 0.8); s.piece('crab-pots', m, () => s.box(1.5, 0.9, 0.9, WOOD.b, m.clone().multiply(T(0, 0.45, 0)))); }
  { // the mast, the way up it, and the nest
    const mx = lx + 3.4, mz = lz - 0.9, rise = 8.2, R = 2.4, turn = rise / (0.45 * R), a0 = -Math.PI / 2, a1 = a0 + turn, ty = ly + rise;
    const nx = mx + Math.sin(a1) * R + Math.cos(a1) * 1.7, nz = mz + Math.cos(a1) * R - Math.sin(a1) * 1.7;
    s.piece('nest-mast', T(mx, ly, mz), () => {
    trunk(s, [V(mx, -7, mz), V(mx + 0.1, 8, mz), V(mx, ty + 7.4, mz)], 0.62, 0.3, WOOD.dark, 8);
    windingRamp(s, mx, ly, mz, R, 1.5, a0, turn, rise, WOOD.b);
    s.deck(3.8, 3.4, T(nx, ty, nz), WOOD.a, 0.24);
    for (const e of [1, -1]) s.b.tube([V(mx, ty - 3.4, mz), V(nx + e * 1.3, ty - 0.2, nz + 0.8)], 0.17, 0.13, 5, WOOD.dark);
    s.awning(3.6, 3.0, 2.3, T(nx, ty, nz), 0xfff0d0, 0xe8483a);
    });
    lampAt(s, T(nx - 1.45, ty, nz + 1.25, 0, 2.4, 0)); s.light(nx, ty + 1.8, nz, 0xffc878, 9);
    // what you see from the wreck: a long pennant, and nets hung out to dry from the mast to the deck's corners
// (the pennant and the bunting blow: homesFx.ts)
    for (const [px, pz] of [[lx + 6.7, lz - 4.2], [lx + 0.6, lz - 4.2]] as const) for (let i = 0; i < 4; i++) s.rope(V(mx, ty - 0.5 - i * 0.5, mz), V(px + i * 0.35 * Math.sign(mx - px), ly + 1.2, pz), 0.5, 0.025);
  }
  // to the land, and down to the water on the far side
  { const m = T(lx, 4.42, -19.75, Math.atan2(0.94, 9), 0, 0); if (hasKit('stilt-deck')) for (const k of [-1, 0, 1]) s.piece('stilt-deck', m.clone().multiply(T(0, 0.12, k * 3.06, 0, 0, 0, 2.2 / 4, 1, 3.06 / 4)), (q) => { if (!k) q.box(2.2, 0.24, 9.2, WOOD.a, m, 0.04); }); else s.box(2.2, 0.24, 9.2, WOOD.a, m, 0.04); }
  for (const e of [1, -1]) s.post(6, 0.13, T(lx + e, -1.2, -20.4), WOOD.dark);
  s.stairs(2.2, ly - 1.8, 4.4, T(lx - 5.4, 1.8, lz - 8.85), WOOD.b);
  jetty(s, 7, 2.4, T(lx - 5.4, 1.8, lz - 8.7, 0, Math.PI, 0), 8);
  lampAt(s, T(lx - 4.5, 1.8, lz - 15.2)).anchor('northLanding', lx - 5.4, 1.8, lz - 15.2);
  // ---- three smaller ones: [x, z, floor, width, depth, roof, the way the door looks]
  const small = [[-209.6, -28, 5.4, 6.4, 6.2, 0x3f9a9a, 0.6], [-238.4, -28.4, 5.4, 6.4, 6.2, 0xe8a84a, 0], [-244, -1, 5.2, 5.2, 6.6, 0x7a8ad0, Math.PI / 2]] as const;
  for (const [x, z, y, w, d, roof, yaw] of small) {
    platform(s, g, x, y, z, w, d);
    const m = T(x + (yaw > 1 ? -0.8 : 0), y, z - (yaw > 1 ? 0 : 1.2), 0, yaw, 0);
    // (a stilt hut brings its own small deck: it is let down a hand into the platform's boards)
    s.piece('stilt-hut', m.clone().multiply(T(0, -0.1, 0, 0, 0, 0, 3.0 / 3.6, 2.4 / 2.3, 2.8 / 3.2)), () => { s.hut(3.0, 2.8, 2.3, m, { roof, wall: WOOD.pale, thatch: roof !== 0x3f9a9a }); }, roof);
    litPane(s, m, 0.75, 1.4);
    { const l = V(w / 2 - 0.35, 0, d / 2 - 0.4); lampAt(s, T(x + (yaw > 1 ? l.x : -l.x), y, z + l.z, 0, 2, 0)); }
  }
  // ---- the fish market, over the south shallows
  platform(s, g, -224, 5.2, 23, 8, 6);
  for (const [x, tint] of [[-225.8, 0x3f9a9a], [-222.2, 0xe8a84a]] as const) s.piece('stall-awning', T(x, 5.2, 24.4, 0, Math.PI, 0, 3.0 / 3.4, 1, 0.92), () => s.awning(3.0, 2.2, 2.3, T(x, 5.2, 24.4, 0, Math.PI, 0), 0xfff0d0, tint));
  { const m = T(-225.8, 5.2, 24.3, 0, Math.PI, 0, 0.94); s.piece('fish-stall', m, () => s.box(2.6, 0.95, 0.9, WOOD.b, m.clone().multiply(T(0, 0.47, 0)))); }
  { const m = T(-222.0, 5.2, 24.7, 0, 2.9, 0, 0.85); s.piece('crab-pots', m, () => s.box(1.5, 0.9, 0.9, WOOD.b, m.clone().multiply(T(0, 0.45, 0)))); }
  lampAt(s, T(-227.6, 5.2, 20.4)); barrelAt(s, T(-220.5, 5.2, 25.4)); crateAt(s, 0.7, T(-220.7, 5.2, 24.3, 0, 0.3, 0));
  { const m = T(-224, 4.52, 13.7, -Math.atan2(1.2, 13), 0, 0); if (hasKit('stilt-deck')) for (const k of [-1.5, -0.5, 0.5, 1.5]) s.piece('stilt-deck', m.clone().multiply(T(0, 0.12, k * 3.3, 0, 0, 0, 2.0 / 4, 1, 3.3 / 4)), (q) => { if (k === 0.5) q.box(2.0, 0.24, 13.2, WOOD.a, m, 0.04); }); else s.box(2.0, 0.24, 13.2, WOOD.a, m, 0.04); }
  for (const z of [11, 16]) for (const e of [1, -1]) s.post(8, 0.13, T(-224 + e * 0.9, -3.4, z), WOOD.dark);
  // ---- the bridges that make a ring of them all
  const link = (a: [number, number, number], c: [number, number, number], sag = 0.5) => s.ropeBridge(V(...a), V(...c), 1.6, sag);
  link([-209.2, 5.6, -18.4], [-209.4, 5.4, -24.9], 0.3);
  link([-212.8, 5.4, -26.6], [-215.0, 5.0, -26.6], 0.05);
  link([-229.0, 5.0, -26.6], [-235.2, 5.4, -26.6], 0.25);
  platform(s, g, -243, 5.38, -17.1, 1.9, 6.2); // (a side deck: the west hut's own is too narrow to pass its walls)
  link([-240.8, 5.4, -25.3], [-243, 5.38, -20.2], 0.25);
  link([-243.1, 5.38, -14], [-242.4, 5.2, -4.3], 0.5);
  platform(s, g, -239.3, 5.98, 15, 1.9, 6.4); // (and the south hut's)
  link([-242.4, 5.2, 2.3], [-239.5, 5.98, 11.8], 0.5);
  link([-239, 5.98, 18.2], [-228.0, 5.2, 22.6], 0.5);
  link([-220.0, 5.2, 22.0], [-214.2, 5.2, 18.6], 0.3);
  return s;
}

// What stands on the land V3 added, in rough grey: the shapes, the ways and the colliders are meant to last, the
// surfaces are not (the `look` lane finishes them). One Site an island, written in chart coordinates like the rest
// (render/sitesSurface.ts). Each new piece of land has a landmark, a reason to go and more than one way in.

import * as THREE from 'three';
import { T } from './geo.ts';
import { Site, WOOD, STONE } from './models/kit.ts';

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

/** A natural arch from `a` to `c` (its walked top): `w` wide, `mid` thick at the crown and `end` at the springs. */
function rockArch(s: Site, a: THREE.Vector3, c: THREE.Vector3, w: number, hump: number, mid: number, end: number, color: number): void {
  const n = 8, yaw = Math.atan2(c.x - a.x, c.z - a.z);
  const top = (t: number) => a.clone().lerp(c, t).add(V(0, Math.sin(t * Math.PI) * hump, 0));
  for (let i = 0; i < n; i++) {
    const p = top(i / n), q = top((i + 1) / n), t = (i + 0.5) / n, thick = mid + (end - mid) * Math.pow(Math.abs(2 * t - 1), 1.7);
    const run = Math.hypot(q.x - p.x, q.z - p.z), pitch = -Math.atan2(q.y - p.y, run), wide = w * (1 + 0.25 * Math.pow(Math.abs(2 * t - 1), 2));
    const m = T((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2, 0, yaw, 0).multiply(T(0, 0, 0, pitch, 0, 0)).multiply(T(0, -thick / 2, 0));
    s.box(wide, thick, p.distanceTo(q) + 0.12, color, m, 0.05);
    // a rougher belly under the walked slab, narrower: no collider, nobody stands there
    s.b.box(wide * 0.7, thick * 0.5, p.distanceTo(q) + 0.1, color, m.clone().multiply(T(0, -thick * 0.62, 0, 0, 0, 0.12 * (i % 2 ? 1 : -1))), { jitter: 0.12 });
  }
}

/** A ring of flat stones to sit round, and a cold fire: somewhere somebody has been. */
function coldFire(s: Site, x: number, y: number, z: number): void {
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; s.b.ico(0.2, 0, STONE.dark, T(x + Math.sin(a) * 0.55, y + 0.05, z + Math.cos(a) * 0.55), { jitter: 0.1 }); }
  s.b.cyl(0.09, 0.11, 0.9, 5, WOOD.dark, T(x - 0.3, y + 0.1, z - 0.2, 1.4, 0.7, 0));
}

// ---------------------------------------------------------------- Driftwood: Nest Head, the arm, the green
export const NEST = { x: -62, z: 21, y: 12.6 };
export function driftwoodNorth(g: G): Site {
  const s = new Site('driftwood-north', 191);
  // the arch from the head's brow to the stack: walked over, sailed under
  rockArch(s, V(-69.3, g(-69.3, 39.4) + 0.04, 39.4), V(-62.9, g(-62.9, 23) + 0.04, 23), 2.9, 0.5, 1.5, 4.2, STONE.a);
  // the gulls' nest on the stack: a ring of wreck timbers, open toward the arch, round a dead mast
  const N = NEST, gap = face(N.x, N.z, -68, 36);
  for (let i = 0; i < 15; i++) {
    const a = gap + 0.55 + (i / 14) * (6.283 - 1.1), r = 2.35;
    for (const k of [0, 1]) s.b.cyl(0.11, 0.17, 1.6, 5, k ? WOOD.pale : WOOD.drift, T(N.x + Math.sin(a) * (r + 0.1 * k), g(N.x + Math.sin(a) * r, N.z + Math.cos(a) * r) + 0.4 + 0.32 * k, N.z + Math.cos(a) * r, 1.45, a + 1.1 + 0.5 * k, 0));
  }
  s.post(9, 0.2, T(N.x - 0.6, g(N.x - 0.6, N.z - 1.6) - 0.3, N.z - 1.6, 0.06, 0, 0.05), WOOD.drift, true);
  s.beam(V(N.x - 2.9, N.y + 6.0, N.z - 1.5), V(N.x + 1.5, N.y + 6.5, N.z - 1.2), 0.1, WOOD.drift);
  s.b.quad(V(N.x - 2.6, N.y + 6.0, N.z - 1.45), V(N.x - 0.9, N.y + 6.15, N.z - 1.4), V(N.x - 1.0, N.y + 4.2, N.z - 1.1), V(N.x - 2.3, N.y + 3.6, N.z - 1.0), 0xf0e4c8, true);
  // the Great Driftwood: the tree the island is named for, thrown up on the arm. Its trunk is a ramp to the root plate
  const y0 = g(-40, 74.5), root = V(-36.6, y0 + 4.2, 60.2), D = 0xcbb89c;
  const line = [V(-42.2, g(-42.2, 80) - 1.25, 80), V(-39.8, y0 + 0.4, 72.6), V(-38.2, y0 + 1.7, 67.6), V(-37.0, y0 + 2.9, 62.4), root];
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
  // the green: a longboat turned over on trestles, a dry place to sit
  const bx = -52.5, bz = 90.5, by = g(bx, bz);
  s.b.lathe([[0.05, 0], [0.9, 0.5], [1.35, 1.6], [1.45, 3.1], [1.25, 4.6], [0.95, 5.6]], 9, WOOD.red, T(bx, by + 1.75, bz - 2.8, Math.PI / 2, 0, 0, 1, 1, 0.75), { jitter: 0.06 });
  for (const [dx, dz] of [[-1.1, -1.4], [1.1, -1.4], [-1.1, 1.7], [1.1, 1.7]] as const) s.post(1.9, 0.09, T(bx + dx, by - 0.1, bz + dz), WOOD.drift, true);
  for (const dz of [-1.4, 1.7]) s.beam(V(bx - 1.3, by + 1.75, bz + dz), V(bx + 1.3, by + 1.75, bz + dz), 0.08, WOOD.drift);
  s.crate(0.7, T(bx - 0.5, by, bz - 0.9, 0, 0.4, 0)).lanternPost(T(bx + 2.2, by, bz + 2.4, 0, 1, 0), 2.2);
  coldFire(s, bx + 0.2, by, bz + 3.4);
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
  const s = new Site('lighthouse-low', 193);
  // the ribs of a lost ship, an aisle from the sea to the sand: what the ghost tide walks up through
  for (let i = 0; i < 6; i++) {
    const x = -169 + i * 3.5, zc = -100.5 - i * 0.35, h = [3.6, 5.4, 6.4, 6.6, 5.6, 3.2][i];
    for (const k of [1, -1]) {
      if (i === 5 && k === 1) continue; // one has fallen: it lies beside the aisle
      const z0 = zc + k * 3.4, y0 = g(x, z0) - 0.8;
      const p = [V(x, y0, z0), V(x + 0.15, y0 + h * 0.45 + 0.8, z0 + k * 0.75), V(x + 0.3, y0 + h * 0.8 + 0.8, z0 + k * 0.1), V(x + 0.4, y0 + h + 0.8, z0 - k * 1.3)];
      s.b.tube(p, 0.34, 0.15, 6, i % 2 ? WOOD.drift : WOOD.pale, { jitter: 0.08 });
      s.solidCyl(0.34, h * 0.5 + 0.8, along(p[0], p[1]), 6);
    }
  }
  s.b.tube([V(-149, g(-149, -95) + 0.15, -95), V(-151.5, g(-151.5, -94) + 0.5, -94), V(-154, g(-154, -94.5) + 0.2, -94.5)], 0.32, 0.14, 6, WOOD.drift, { jitter: 0.08 });
  // her stem still stands at the head of the aisle, and a lantern is hung on it
  { const x = -147.4, z = -102.4, y = g(x, z); trunk(s, [V(x, y - 0.6, z), V(x + 0.5, y + 2.6, z), V(x - 0.3, y + 5.4, z)], 0.42, 0.24, WOOD.dark, 7); s.light(x - 0.8, y + 4.0, z, 0x9fe8ff, 8); s.b.ico(0.2, 0, 0xbff4ff, T(x - 0.8, y + 4.0, z)).cyl(0.02, 0.02, 0.9, 3, WOOD.rope, T(x - 0.8, y + 4.1, z)); }
  // the old light: a round tower broken off at a third of its height, open to the sky, a ramp up inside to what is left of its floor
  const x = -131, z = -171, y = 5, R = 4, n = 14, door = 0; // (the door looks south, at the lamp that replaced it)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283, off = Math.abs(Math.atan2(Math.sin(a - door), Math.cos(a - door)));
    const h = 6.4 + 1.8 * Math.cos(a - Math.PI) + 0.7 * ((i * 7) % 3 - 1);
    const m = (cy: number) => T(x + Math.sin(a) * R, cy, z + Math.cos(a) * R, 0, a, 0), W = 2 * R * Math.sin(Math.PI / n) + 0.32;
    if (off < 0.2) { s.box(W, h - 2.9, 0.75, STONE.white, m(y + 2.9 + (h - 2.9) / 2), 0.06); continue; }
    s.box(W, h + 0.6, 0.75, i % 2 ? STONE.white : STONE.a, m(y + h / 2 - 0.3), 0.06);
  }
  windingRamp(s, x, y, z, 2.75, 1.5, 0.75, 4.1, 4.4, STONE.b);
  s.box(2.6, 0.3, 2.7, STONE.b, T(x + Math.sin(5.42) * 2.6, y + 4.27, z + Math.cos(5.42) * 2.6, 0, 5.42 + Math.PI / 2, 0), 0.05); // the last of the lamp floor
  for (const [dx, dz, k] of [[5.6, 2.4, 1.1], [6.2, -0.4, 0.8], [-5.4, 3.6, 0.9], [4.9, 4.6, 0.6]] as const) s.b.box(1.5 * k, 0.9 * k, 0.8 * k, STONE.white, T(x + dx, g(x + dx, z + dz) + 0.2, z + dz, 0.3 * k, dx, 0.2), { jitter: 0.08 });
  s.lanternPost(T(x + 2.2, y, z + 5.2, 0, 0.6, 0), 2.4);
  // a jetty on the lee side
  s.dock(11, 2.2, T(-126.2, 1.9, -165.5, 0, Math.PI / 2, 0), 6);
  s.lanternPost(T(-115.8, 1.9, -164.7), 2.1);
  s.anchor('oldLightDock', -115.6, 1.9, -165.5);
  return s;
}

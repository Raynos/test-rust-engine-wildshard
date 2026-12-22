// The built places of the forest floor, authored with the construction kit.
import { workbench } from './workbench.ts';
import * as THREE from 'three';
import type { Physics } from '../../cuts/types.ts';
import { Kit, kitBurn, kitHold } from './kit.ts';
import type { MatId } from './kit.ts';
import { SITE_YAW, building } from './plan.ts';
import { logShell } from './shell.ts';
import { furnish } from './rooms.ts';
import { anchorHome } from './homeplan.ts';
import { crossings, groundHeight, poi, POND } from './layout.ts';
import type { Lamps } from './lamps.ts';

let seed = 99; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// Props: y = 0 means "on the terrain": the prop seats on the lowest ground under it (Kit.seat), so it
// never hangs off a slope; any other y is a deck or a floor and is taken as given.
const onGround = (k: Kit, x: number, y: number, z: number, r: number): number => (y === 0 ? k.seat(x, z, r) : y);
export function crate(k: Kit, x: number, y: number, z: number, s: number, yaw = 0): void {
  y = onGround(k, x, y, z, s * 0.6);
  k.box('old', x, y + s / 2, z, s, s, s, { yaw });
  for (const e of [-1, 1]) { k.box('dark', x, y + s / 2 + e * (s / 2 - 0.04), z, s + 0.04, 0.07, s + 0.04, { yaw, solid: false }); }
}
export function barrel(k: Kit, x: number, y: number, z: number, s = 1): void {
  y = onGround(k, x, y, z, 0.33 * s);
  k.log('planks', x, y, z, x, y + 0.9 * s, z, 0.33 * s, { seg: 10, solid: true });
  for (const h of [0.14, 0.45, 0.76]) k.log('rust', x, y + h * s, z, x, y + (h + 0.05) * s, z, 0.345 * s, { seg: 10 });
}
export function woodpile(k: Kit, x: number, y: number, z: number, len: number, yaw: number): void {
  y = onGround(k, x, y, z, len / 2);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (let row = 0; row < 4; row++) for (let i = 0; i < Math.floor(len / 0.3) - row; i++) {
    const o = -len / 2 + 0.15 + i * 0.3 + row * 0.15; const r = 0.13 + rnd() * 0.03;
    k.log('bark', x + c * o - s * 0.4, y + 0.14 + row * 0.25, z - s * o - c * 0.4, x + c * o + s * 0.4, y + 0.14 + row * 0.25, z - s * o + c * 0.4, r, { seg: 6 });
  }
  k.collider(x, y + 0.5, z, len, 1, 0.9, 'wood', yaw);
}
export function bench(k: Kit, x: number, y: number, z: number, yaw: number, len = 1.8): void {
  y = onGround(k, x, y, z, len / 2);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  k.log('bark', x - c * len / 2, y + 0.32, z + s * len / 2, x + c * len / 2, y + 0.32, z - s * len / 2, 0.2, { seg: 8 });
  k.collider(x, y + 0.26, z, len, 0.52, 0.4, 'wood', yaw); // ground to seat top: nothing to slip under
  for (const e of [-0.6, 0.6]) k.log('bark', x + c * e * len / 2 - s * 0.25, y + 0.1, z - s * e * len / 2 - c * 0.25, x + c * e * len / 2 + s * 0.25, y + 0.1, z - s * e * len / 2 + c * 0.25, 0.12, { seg: 6 });
}
export function stall(k: Kit, x: number, y: number, z: number, yaw: number, cloth: MatId = 'canvas'): void {
  y = onGround(k, x, y, z, 1.6);
  const c = Math.cos(yaw), s = Math.sin(yaw); const P = (lx: number, ly: number, lz: number): [number, number, number] => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
  for (const [px, pz, ph] of [[-1.4, -0.9, 2.5], [1.4, -0.9, 2.5], [-1.4, 0.9, 2.1], [1.4, 0.9, 2.1]]) { const a = P(px, 0, pz), b = P(px, ph, pz); k.log('old', a[0], a[1], a[2], b[0], b[1], b[2], 0.06, { seg: 6, solid: true }); }
  // (the awning was one flat board of cloth: it is a sheet that sags between its rails, with a valance cut to points)
  kitHold(() => {
    const X0 = -1.7, X1 = 1.7, ZB = -1.2, ZF = 1.3, NS = 8, NV = 3, L = (a: number, b: number, t: number): number => a + (b - a) * t;
    const ay = (u: number, v: number): number => L(2.62, 2.02, v) - 0.1 * Math.sin(u * Math.PI) * (0.35 + 0.65 * v) - 0.07 * Math.sin(v * Math.PI);
    const A = (u: number, v: number): number[] => P(L(X0, X1, u), ay(u, v), L(ZB, ZF, v));
    for (let i = 0; i < NS; i++) for (let j = 0; j < NV; j++) k.quad(cloth, [A(i / NS, j / NV), A((i + 1) / NS, j / NV), A((i + 1) / NS, (j + 1) / NV), A(i / NS, (j + 1) / NV)], true);
    for (let i = 0; i < 10; i++) { const u0 = i / 10, u1 = (i + 1) / 10, um = (u0 + u1) / 2; k.tri(cloth, [A(u0, 1), A(u1, 1), P(L(X0, X1, um), ay(um, 1) - 0.24, ZF + 0.02)]); }
    for (const [lz, ly] of [[0.9, 2.08], [-0.9, 2.48]]) { const a = P(-1.4, ly, lz), b = P(1.4, ly, lz); k.log('old', a[0], a[1], a[2], b[0], b[1], b[2], 0.035, { seg: 5 }); }
    for (const lx of [-1.4, 1.4]) { const a = P(lx, 2.48, -0.9), b = P(lx, 2.08, 0.9); k.log('old', a[0], a[1], a[2], b[0], b[1], b[2], 0.03, { seg: 5 }); }
  });
  const ct = P(0, 0.5, 0.75); k.box('planks', ct[0], ct[1], ct[2], 2.9, 1.0, 0.6, { yaw });
  const top = P(0, 1.03, 0.75); k.box('old', top[0], top[1], top[2], 3.1, 0.07, 0.8, { yaw, solid: false });
  const sh = P(0, 1.3, -0.85); k.box('old', sh[0], sh[1], sh[2], 2.7, 0.06, 0.4, { yaw, solid: false });
  // (its goods were five plain blocks: a trader in the woods sells sacks, jugs, cartridges in boxes, hides folded and hung)
  kitBurn(10);
  kitHold(() => {
    const T = 1.065;
    for (const [lx, lz, sz] of [[-1.15, 0.7, 0.36], [-0.78, 0.84, 0.3]]) { const q = P(lx, T + sz * 0.36, lz); k.stone('canvas', q[0], q[1], q[2], sz, sz * 0.95, sz * 0.9, yaw + lx); const n = P(lx, T + sz * 0.8, lz); k.log('rope', n[0], n[1], n[2], n[0], n[1] + 0.03, n[2], sz * 0.16, { seg: 6 }); }
    for (let i = 0; i < 3; i++) { const q = P(-0.3 + i * 0.2, T, 0.62 + (i % 2) * 0.12), r = 0.06 + (i % 2) * 0.012; k.log('rust', q[0], q[1], q[2], q[0], q[1] + 0.16, q[2], r, { seg: 9, r2: r * 1.2 }); k.log('rust', q[0], q[1] + 0.16, q[2], q[0], q[1] + 0.25, q[2], r * 1.2, { seg: 9, r2: r * 0.45 }); k.log('old', q[0], q[1] + 0.25, q[2], q[0], q[1] + 0.275, q[2], r * 0.4, { seg: 6 }); }
    for (let i = 0; i < 3; i++) { const q = P(0.52 + (i % 2) * 0.03, T + 0.055 + i * 0.11, 0.76); k.box('planks', q[0], q[1], q[2], 0.3, 0.11, 0.2, { yaw: yaw + (i - 1) * 0.12, solid: false }); k.box('black', q[0], q[1], q[2], 0.305, 0.03, 0.205, { yaw: yaw + (i - 1) * 0.12, solid: false }); }
    for (let i = 0; i < 4; i++) { const q = P(1.08, T + 0.02 + i * 0.045, 0.74); k.box('hide', q[0], q[1], q[2], 0.44 - i * 0.02, 0.045, 0.32, { yaw: yaw + (i % 2 ? 0.1 : -0.06), solid: false }); }
    // the back shelf: tins and small jars
    for (let i = 0; i < 7; i++) { const q = P(-1.1 + i * 0.36, 1.33, -0.85), r = 0.045 + (i % 3) * 0.008, h = 0.12 + (i % 2) * 0.06; k.log(i % 3 === 0 ? 'black' : i % 3 === 1 ? 'rust' : 'old', q[0], q[1], q[2], q[0], q[1] + h, q[2], r, { seg: 8, r2: r * (i % 2 ? 0.7 : 1) }); }
    // hung from the front rail: two pelts and a brace of smoked sausage
    for (const [lx, kind] of [[0.2, 0], [0.75, 1], [1.2, 0]] as const) { const q = P(lx, 2.05, 0.9); k.log('black', q[0], q[1], q[2], q[0], q[1] - 0.12, q[2], 0.006, { seg: 3 });
      if (kind === 0) k.stone('hide', q[0], q[1] - 0.44, q[2], 0.42, 0.66, 0.07, yaw); else for (const dx of [-0.04, 0.04]) { const e = P(lx + dx, 1.93, 0.9); k.log('rust', e[0], e[1], e[2], e[0], e[1] - 0.3, e[2], 0.03, { seg: 6 }); } }
    // crates beside it, banded in iron at their corners
    for (const [lx, ly, lz, sz, yw] of [[2.05, 0.36, -0.45, 0.72, 0.1], [2.0, 0.98, -0.5, 0.52, -0.25], [2.1, 0.28, 0.42, 0.56, 0.5]]) {
      const q = P(lx, ly, lz), cy = Math.cos(yaw + yw), sy = Math.sin(yaw + yw); k.box('planks', q[0], q[1], q[2], sz, sz, sz, { yaw: yaw + yw });
      for (const [ex, ez] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const hx = ex * sz * 0.5, hz = ez * sz * 0.5; k.box('black', q[0] + hx * cy + hz * sy, q[1], q[2] - hx * sy + hz * cy, 0.05, sz + 0.012, 0.05, { yaw: yaw + yw, solid: false }); }
      k.box('black', q[0], q[1] + sz * 0.5, q[2], sz + 0.012, 0.012, 0.06, { yaw: yaw + yw, solid: false });
    }
  });
  const l = P(-1.3, 2.0, 1.1); k.lantern(l[0], l[1], l[2], { intensity: 6, dist: 9 });
}
export function lampPost(k: Kit, x: number, y: number, z: number, yaw = 0, h = 2.6): void {
  y = onGround(k, x, y, z, 0.3);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  k.log('old', x, y - 0.2, z, x, y + h, z, 0.075, { seg: 6, solid: true });
  k.beam('old', x, y + h - 0.12, z, x + s * 0.55, y + h - 0.02, z + c * 0.55, 0.06);
  k.log('black', x + s * 0.5, y + h - 0.05, z + c * 0.5, x + s * 0.5, y + h - 0.3, z + c * 0.5, 0.012, { seg: 4 });
  k.lantern(x + s * 0.5, y + h - 0.42, z + c * 0.5);
}
/** A fingerpost: each arm is [the way it points (in the kit's frame), the name painted on it]. */
export function signpost(k: Kit, x: number, y: number, z: number, arms: [number, string][]): void {
  y = onGround(k, x, y, z, 0.2);
  k.log('old', x, y - 0.3, z, x, y + 2.5, z, 0.085, { seg: 8, r2: 0.07, solid: true });
  k.log('old', x, y + 2.5, z, x, y + 2.62, z, 0.07, { seg: 8, r2: 0.02 });   // a weathered point on the post
  arms.forEach(([a, name], i) => k.signArm(x, y + 2.2 - i * 0.27, z, a, name));
}
/** Open canoe: lofted hull from quads. Local origin at the keel centre. */
export function canoe(k: Kit, x: number, y: number, z: number, yaw: number, len = 4.6): void {
  const c = Math.cos(yaw), s = Math.sin(yaw); const P = (lx: number, ly: number, lz: number): number[] => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
  const N = 8; const sec = (t: number): number[][] => { const u = t * 2 - 1; const w = 0.46 * Math.pow(1 - u * u, 0.6) + 0.02, lift = Math.pow(Math.abs(u), 3) * 0.3; const zz = u * len / 2; return [[-w, 0.42 + lift, zz], [-w * 0.85, 0.14 + lift, zz], [0, lift, zz], [w * 0.85, 0.14 + lift, zz], [w, 0.42 + lift, zz]]; };
  for (let i = 0; i < N; i++) { const a = sec(i / N), b = sec((i + 1) / N); for (let j = 0; j < 4; j++) k.quad('old', [P(a[j][0], a[j][1], a[j][2]), P(a[j + 1][0], a[j + 1][1], a[j + 1][2]), P(b[j + 1][0], b[j + 1][1], b[j + 1][2]), P(b[j][0], b[j][1], b[j][2])], true); }
  for (const t of [0.3, 0.52, 0.74]) { const a = sec(t); const p = P(0, a[0][1] - 0.06, a[0][2]); k.box('dark', p[0], p[1], p[2], a[4][0] * 2, 0.04, 0.2, { yaw, solid: false }); }
}

// ---------------------------------------------------------------------------------------------
function lodge(physics: Physics, lamps: Lamps): THREE.Group {
  const p = poi('lodge'); const y = groundHeight(p.x, p.z);
  // local +x faces the trail and the pond
  const k = new Kit(p.x, y, p.z, SITE_YAW.lodge);
  // main hall: ridge along z, 9.5 wide, 15 long, porch on +x (src/world/plan.ts)
  const fy = logShell(k, building('lodge'), { windows: { e: [-4.6, 4.6], w: [-5, 0, 5], n: [-2.2, 2.2] }, chimney: 'n', over: 0.9 }); // (the south wall is the bunk room's)
  furnish(k, 'lodge'); anchorHome(k, fy);   // lane Y: the stash, the bed, the trophy wall (src/world/homeplan.ts)
  // porch deck, posts, shed roof, steps
  k.box('planks', 3.3, fy - 0.08, 0, 3.2, 0.16, 15.4); k.box('stone', 3.3, fy / 2 - 0.3, 0, 3.0, fy + 0.3, 15.0, { solid: false });
  for (let i = 0; i < 6; i++) { const z = -7.4 + i * 2.96; k.log('logs', 4.7, fy, z, 4.7, fy + 2.75, z, 0.13, { seg: 8, solid: true }); if (i < 5 && i !== 2) k.fence('old', [[4.7, fy, z], [4.7, fy, z + 2.96]], 0.95, { solid: true }); }
  k.beam('logs', 4.7, fy + 2.8, -7.8, 4.7, fy + 2.8, 7.8, 0.2, 0.22);
  k.box('roof', 3.45, fy + 3.12, 0, 3.9, 0.12, 16.6, { roll: -0.24 });
  for (let i = 0; i < 6; i++) { const z = -7.4 + i * 2.96; k.beam('dark', 1.75, fy + 3.5, z, 5.2, fy + 2.68, z, 0.1, 0.16); }
  k.stairs('floor', 6.6, 0, 0, 4.9, fy, 0, 2.6);   // stone slabs up to the porch
  for (const z of [-4.44, 4.44]) k.lantern(4.55, fy + 2.35, z, { intensity: 11, dist: 15 });
  k.lantern(4.55, fy + 2.35, 0, { intensity: 11, dist: 15 });
  // antlers over the door
  for (const s of [-1, 1]) { k.log('pale', 1.9, fy + 2.75, s * 0.12, 2.05, fy + 3.0, s * 0.55, 0.035, { seg: 5, r2: 0.02 }); k.log('pale', 2.05, fy + 3.0, s * 0.55, 2.0, fy + 3.3, s * 0.72, 0.022, { seg: 5, r2: 0.01 }); k.log('pale', 2.0, fy + 2.9, s * 0.36, 2.1, fy + 3.18, s * 0.34, 0.02, { seg: 5, r2: 0.008 }); }
  // porch furniture
  bench(k, 2.3, fy, -4.6, Math.PI / 2, 1.9); barrel(k, 2.2, fy, 6.6); barrel(k, 2.9, fy, 6.9, 0.85); crate(k, 2.3, fy, -6.7, 0.7, 0.2); crate(k, 2.25, fy + 0.7, -6.7, 0.5, 0.5);
  workbench(k, 2.2, fy, -2.65, Math.PI / 2, { len: 1.9 });   // the hunter's bench, on the wall between the window and the door
  // yard: fire circle with log benches, hunt board, stalls, woodpile, lamp posts
  k.campfire(11.5, 0, 1.5, 1.2);
  bench(k, 11.5, 0, 4.3, 0, 2.2); bench(k, 14.2, 0, 1.2, Math.PI / 2, 2.2); bench(k, 11.2, 0, -1.4, 0.2, 2.2);
  // hunting board
  for (const s of [-1, 1]) k.log('old', 8.2, k.seat(8.2, 7.2 + s * 1.3, 0.1) - 0.2, 7.2 + s * 1.3, 8.2, 2.7, 7.2 + s * 1.3, 0.09, { seg: 6, solid: true });
  k.box('planks', 8.2, 1.6, 7.2, 0.1, 1.5, 2.5); k.box('roof', 8.2, 2.75, 7.2, 0.9, 0.08, 3.1, { solid: false });
  for (let i = 0; i < 7; i++) k.box('pale', 8.27, 1.2 + (i % 3) * 0.42 + rnd() * 0.1, 6.25 + (i % 4) * 0.62 + rnd() * 0.08, 0.02, 0.32, 0.26, { roll: 0, pitch: (rnd() - 0.5) * 0.2, solid: false });
  k.lantern(8.45, 2.5, 7.2, { intensity: 6, dist: 8 });
  stall(k, 9.5, 0, -7.5, -0.5); stall(k, 17.6, 0, 1.5, -1.57, 'hide'); // (the hide stall stood on the trail in)
  woodpile(k, -9.2, 0, 4, 4, Math.PI / 2); woodpile(k, -9.2, 0, -2, 3, Math.PI / 2);
  { const b = k.seat(-9, 8, 0.38); k.log('bark', -9, b - 0.05, 8, -9, b + 0.6, 8, 0.38, { seg: 10, solid: true }); k.box('rust', -9, b + 0.75, 8, 0.05, 0.4, 0.3, { roll: 0.4, solid: false }); } // chopping block
  lampPost(k, 7.5, 0, 3.4, 1.2); lampPost(k, 16.5, 0, 6, -2.2); lampPost(k, 17.5, 0, -3, -1.2);
  crate(k, 12.6, 0, -8.6, 0.8, 0.3); crate(k, 13.5, 0, -8.9, 0.6, 1.1); barrel(k, 7.4, 0, -9.2); barrel(k, 8.2, 0, -9.5, 0.9);
  // paddock rails behind
  k.fence('old', [[-9, 0, -9], [-13, 0, -6], [-14, 0, 0], [-13, 0, 7], [-9.5, 0, 10.5]], 1.05);
  signpost(k, 18.5, 0, 9, [[-0.2, 'Stillwater Dock'], [2.2, 'South Track'], [-1.32, 'Barrow Sawmill'], [3.67, 'The Heartpine']]);   // (bearings worked from the map, less the lodge's turn)
  k.anchor('npc:warden', 3.5, 2.1, fy).anchor('bench:lodge', 3.3, -2.65, fy).anchor('npc:huntmaster', 9.8, 5.2).anchor('board:hunt', 9.3, 7.2).anchor('npc:quartermaster', 10.9, -5.6);
  lamps.add(k.lamps, k.fires, k.smokes);
  return k.finish(physics, 'lodge');
}

function dock(physics: Physics, lamps: Lamps): THREE.Group {
  const p = poi('dock'); const dx = POND.x - p.x, dz = POND.z - p.z; const yaw = Math.atan2(dx, dz);
  const k = new Kit(p.x, 0.55, p.z, yaw); // deck height above the pond; local +z runs out over the water
  const L = 15;
  { const s = k.world(0, 0, -1); DOCKS.push({ x: s.x, z: s.z, yaw, len: L, w: 2.3 }); }
  for (let i = 0; i < Math.round(L / 0.32); i++) k.box('old', (rnd() - 0.5) * 0.06, 0, -1 + i * 0.32, 2.2 + (rnd() - 0.5) * 0.12, 0.07, 0.29, { yaw: (rnd() - 0.5) * 0.03, solid: false });
  k.collider(0, -0.1, L / 2 - 1, 2.3, 0.3, L + 0.4, 'wood');
  for (let z = 0; z <= L - 1; z += 3.4) for (const s of [-1, 1]) { k.log('bark', s * 1.05, -3.2, z, s * 1.05, 0.5 + (z > L - 3 ? 0.5 : 0), z, 0.12, { seg: 7, solid: true }); k.beam('old', -1.05, -0.12, z, 1.05, -0.12, z, 0.12, 0.14); }
  k.beam('old', -1.0, -0.1, -1, -1.0, -0.1, L - 1, 0.1, 0.14); k.beam('old', 1.0, -0.1, -1, 1.0, -0.1, L - 1, 0.1, 0.14);
  // end platform
  k.box('old', 1.9, 0, L - 2.2, 1.9, 0.08, 3.4); crate(k, 2.2, 0.04, L - 3.2, 0.6, 0.3); barrel(k, 2.3, 0.04, L - 1.4, 0.8);
  k.log('old', -1.05, 0.5, L - 1.2, -1.05, 2.3, L - 1.2, 0.06, { seg: 6 }); k.lantern(-1.05, 2.42, L - 1.2, { intensity: 10, dist: 14 });
  k.rope(-1.05, 1.0, L - 1.2, -1.05, 0.9, L - 4.6, 0.25); k.rope(1.05, 1.0, 6.8, 1.05, 0.9, 3.4, 0.25);
  canoe(k, -2.0, -0.62, L - 4.5, 0.12); canoe(k, 2.9, -0.62, 6.5, -0.2);
  k.rope(-1.05, 0.2, L - 4.6, -1.7, -0.2, L - 4.6, 0.1);
  lamps.add(k.lamps, k.fires, k.smokes);
  return k.finish(physics, 'dock');
}

export function hideRack(k: Kit, x: number, y: number, z: number, yaw: number): void {
  y = onGround(k, x, y, z, 1.0);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const e of [-1, 1]) k.log('old', x + c * e * 1.1, y - 0.1, z - s * e * 1.1, x + c * e * 1.1, y + 1.9, z - s * e * 1.1, 0.05, { seg: 5, solid: true });
  k.log('old', x - c * 1.2, y + 1.8, z + s * 1.2, x + c * 1.2, y + 1.8, z - s * 1.2, 0.04, { seg: 5 });
  k.quad('hide', [[x - c * 0.8, y + 0.5, z + s * 0.8], [x + c * 0.8, y + 0.4, z - s * 0.8], [x + c * 0.9, y + 1.75, z - s * 0.9], [x - c * 0.9, y + 1.75, z + s * 0.9]], true);
}
function tannerCamp(physics: Physics, lamps: Lamps): THREE.Group {
  const p = poi('camp1'); const k = new Kit(p.x, groundHeight(p.x, p.z), p.z, 0.4);
  k.campfire(0, 0, 0, 1); bench(k, 0.2, 0, 2.4, 0, 2); bench(k, -0.3, 0, -2.4, 0, 1.8); // (the second bench stood across the trail in)
  k.tent(4.2, 0, 2.5, 3, 3.6, 2.1, 0.5); k.tent(3.2, 0, -4.2, 2.8, 3.4, 1.9, -0.5); k.tent(-4.6, 0, -3.4, 2.6, 3.2, 1.9, 2.3, 'hide');
  hideRack(k, -3.6, 0, 4.2, 0.6); hideRack(k, -5.6, 0, 1.4, 1.3); hideRack(k, 0.6, 0, -6.2, 0.1);
  // a rack knocked flat (the boars came through)
  k.log('old', 5.6, 0.08, -0.2, 7.6, 0.14, 1.1, 0.05, { seg: 5 }); k.log('old', 6.1, 0.06, 1.4, 7.9, 0.12, -0.4, 0.05, { seg: 5 }); k.quad('hide', [[5.6, 0.16, 0], [7.2, 0.18, -0.2], [7.4, 0.2, 1.2], [5.9, 0.17, 1.3]], true);
  barrel(k, 1.6, 0, 4.4, 0.9); crate(k, 2.4, 0, -1.6, 0.7, 0.4); woodpile(k, -1.2, 0, -4, 2.4, 0.3);
  // tripod with a pot over the fire
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.3; k.log('old', Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95, 0, 1.9, 0, 0.035, { seg: 5 }); }
  k.log('black', 0, 1.85, 0, 0, 0.95, 0, 0.01, { seg: 4 }); k.log('rust', 0, 0.62, 0, 0, 0.95, 0, 0.2, { seg: 9, r2: 0.24 });
  lampPost(k, 6.6, 0, 5.2, -2.4, 2.3);
  k.anchor('npc:tanner', -1.9, 1.7);
  lamps.add(k.lamps, k.fires, k.smokes);
  return k.finish(physics, 'camp1');
}
function rangerCabin(physics: Physics, lamps: Lamps): THREE.Group {
  const p = poi('cabin'); const k = new Kit(p.x, groundHeight(p.x, p.z), p.z, SITE_YAW.cabin);
  // (the south window stood behind the chimney: it looks north now, to the watch platform)
  const fy = logShell(k, building('cabin'), { windows: { e: [1.9], w: [0], n: [0] }, chimney: 's' }); furnish(k, 'cabin');
  k.box('planks', 3.5, fy - 0.07, 0, 1.9, 0.14, 5.4); k.stairs('planks', 5.6, 0, -0.6, 4.45, fy, -0.6, 1.5);
  for (const z of [-2.6, 2.6]) k.log('logs', 4.3, fy, z, 4.3, fy + 2.3, z, 0.1, { seg: 7, solid: true });
  k.box('roof', 3.55, fy + 2.5, 0, 2.5, 0.1, 6.2, { roll: -0.22 }); k.lantern(4.2, fy + 1.95, -1.9, { intensity: 9, dist: 12 });
  bench(k, 3.3, fy, 1.6, Math.PI / 2, 1.5); woodpile(k, -3.4, 0, 1, 3, Math.PI / 2); barrel(k, 3.2, 0, 4.2);
  k.campfire(8, 0, 1.5, 0.9); bench(k, 8, 0, 3.8, 0, 1.8); k.anchor('npc:ranger', 6.4, 0.2);
  // watch platform on stilts beside the cabin
  for (const [x, z] of [[-1.3, -8.2], [1.3, -8.2], [-1.3, -5.8], [1.3, -5.8]]) k.log('bark', x, -0.2, z, x, 5.2, z, 0.12, { seg: 7, solid: true });
  k.box('planks', 0, 4.0, -7, 3.2, 0.12, 3.0); k.fence('old', [[-1.5, 4.06, -8.4], [1.5, 4.06, -8.4], [1.5, 4.06, -5.6], [-1.5, 4.06, -5.6]], 0.95); k.fence('old', [[-1.5, 4.06, -7.1], [-1.5, 4.06, -8.4]], 0.95);
  k.box('roof', 0, 5.35, -7, 3.8, 0.1, 3.6, { roll: 0.12, solid: false });
  // (the flight used to start inside the cabin and climb out through its north wall: it rises from the west now)
  k.stairs('old', -6.6, 0, -6.4, -1.7, 4.0, -6.4, 0.9, { rail: true });
  lamps.add(k.lamps, k.fires, k.smokes);
  return k.finish(physics, 'cabin');
}

/** Read-only records for the maps (src/ui/mapview.ts): every bridge (ends and width) and dock (start, yaw, length, width). */
export const BRIDGES: { ax: number; az: number; bx: number; bz: number; w: number }[] = [];
export const DOCKS: { x: number; z: number; yaw: number; len: number; w: number }[] = [];

/** Plank bridge on log piles from world (ax, az) to (bx, bz); deck sits just above both banks. */
export function bridge(physics: Physics, lamps: Lamps, ax: number, az: number, bx: number, bz: number, width = 3.2, lantern = true): THREE.Group {
  BRIDGES.push({ ax, az, bx, bz, w: width });
  const ya = groundHeight(ax, az), yb = groundHeight(bx, bz); const len = Math.hypot(bx - ax, bz - az); const yaw = Math.atan2(bx - ax, bz - az);
  const k = new Kit(ax, ya + 0.12, az, yaw); const rise = yb - ya; const arch = 0.5;
  const H = (z: number) => rise * (z / len) + Math.sin((z / len) * Math.PI) * arch;
  const n = Math.round(len / 0.34);
  for (let i = 0; i < n; i++) { const z = (i + 0.5) * (len / n); k.box('old', (rnd() - 0.5) * 0.05, H(z), z, width + (rnd() - 0.5) * 0.14, 0.09, len / n - 0.03, { pitch: -Math.atan2(H(z + 0.2) - H(z - 0.2), 0.4), yaw: (rnd() - 0.5) * 0.02, solid: false }); }
  const segs = 6; for (let i = 0; i < segs; i++) { const z0 = (i / segs) * len, z1 = ((i + 1) / segs) * len; k.collider(0, (H(z0) + H(z1)) / 2 - 0.12, (z0 + z1) / 2, width, 0.3, len / segs + 0.1, 'wood', 0, -Math.atan2(H(z1) - H(z0), z1 - z0)); }
  for (const s of [-1, 1]) {
    const pts: number[][] = []; for (let i = 0; i <= 5; i++) { const z = (i / 5) * len; pts.push([s * (width / 2 - 0.08), H(z), z]); }
    k.fence('old', pts, 1.0, { rails: 2 });
    for (let i = 0; i < 5; i++) { const z0 = (i / 5) * len, z1 = ((i + 1) / 5) * len; k.beam('old', s * (width / 2 - 0.2), H(z0) - 0.16, z0, s * (width / 2 - 0.2), H(z1) - 0.16, z1, 0.18, 0.24); }
  }
  // the piers are solid (lane W): she walked through them under the deck, and as colliders they are
  // thin uprights the view fades where they stand between the lens and her (src/game/occluders.ts)
  for (let i = 1; i < 5; i++) { const z = (i / 5) * len; for (const s of [-1, 1]) k.log('bark', s * (width / 2 - 0.3), -5, z, s * (width / 2 - 0.3), H(z) - 0.1, z, 0.15, { seg: 7, solid: true }); k.beam('old', -width / 2, H(z) - 0.3, z, width / 2, H(z) - 0.3, z, 0.16, 0.2); }
  if (lantern) { k.log('old', width / 2 - 0.08, H(0), 0, width / 2 - 0.08, H(0) + 2.4, 0, 0.06, { seg: 6 }); k.lantern(width / 2 - 0.08, H(0) + 2.5, 0); k.log('old', -width / 2 + 0.08, H(len), len, -width / 2 + 0.08, H(len) + 2.4, len, 0.06, { seg: 6 }); k.lantern(-width / 2 + 0.08, H(len) + 2.5, len); }
  lamps.add(k.lamps, k.fires, k.smokes);
  return k.finish(physics, 'bridge');
}

function startCamp(physics: Physics, lamps: Lamps): THREE.Group {
  // where the ranger walks in: a wayside shrine-post, a cold fire, a lantern to pull the eye up the track
  const k = new Kit(2, groundHeight(2, 226), 226, 0);
  signpost(k, 3.4, groundHeight(5.4, 220) - k.y, -6, [[3.05, 'Hollow Lodge'], [1.7, "Tanner's Camp"]]);   // up the track, and east
  lampPost(k, -2.6, groundHeight(-0.6, 212) - k.y, -14, 1.57);
  lampPost(k, 3.9, groundHeight(5.9, 196) - k.y, -30, -1.57);
  lamps.add(k.lamps, k.fires, k.smokes);
  return k.finish(physics, 'start');
}

export function buildSites(physics: Physics, lamps: Lamps): THREE.Group {
  const g = new THREE.Group(); g.name = 'sites';
  g.add(lodge(physics, lamps), dock(physics, lamps), tannerCamp(physics, lamps), rangerCabin(physics, lamps), startCamp(physics, lamps));
  // the south track crosses the river below the lodge turn
  for (const c of crossings('south')) g.add(bridge(physics, lamps, c.a[0], c.a[1], c.b[0], c.b[1]));
  return g;
}

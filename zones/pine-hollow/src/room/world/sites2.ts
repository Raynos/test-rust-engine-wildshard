// More of the forest floor: Cinder Lookout, Barrow Sawmill, Alder Watermill, the Ashcloak camp,
// the Listening Stones, hunters' blinds and the beaver dam.
import * as THREE from 'three';
import type { Physics } from '../../cuts/types.ts';
import { Kit, ANCHORS } from './kit.ts';
import { crossings, groundHeight, poi, CRAG, WEIR } from './layout.ts';
import type { Lamps } from './lamps.ts';
import { crate, barrel, woodpile, bench, lampPost, hideRack, bridge, trim } from './sites.ts';
import { SITE_YAW, building } from './plan.ts';
import { glazed, lining, logShell, stoneWall } from './shell.ts';
import { furnish } from './rooms.ts';
import { spot } from './placement.ts';
import { HUNTERS_BLIND, blindLanding } from './rescue.ts';

let seed = 4242; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export interface Spinner { group: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number; id: string }

/** Cinder Lookout: a burned fire tower fought landing by landing. Landings every 5.2 m; flights alternate sides. */
function lookout(physics: Physics, lamps: Lamps): THREE.Group {
  const y = groundHeight(CRAG.x, CRAG.z); const k = new Kit(CRAG.x, y, CRAG.z, 0);
  const LV = 5.2, S = 5.2; // half-width of a landing
  // corner posts, mid posts and bracing
  for (const [x, z] of [[-S, -S], [S, -S], [-S, S], [S, S]]) k.log('logs', x, -1.5, z, x * 0.96, LV * 4 + 1.2, z * 0.96, 0.34, { seg: 9, r2: 0.26, solid: true });
  for (const [x, z] of [[0, -S], [0, S], [-S, 0], [S, 0]]) k.log('char', x, Math.min(-1, k.seat(x, z, 0.2) - 0.4), z, x, LV * 4, z, 0.2, { seg: 7, solid: true });
  for (let i = 0; i < 4; i++) {
    const y0 = i * LV + 0.2, y1 = (i + 1) * LV - 0.3;
    for (const s of [-1, 1]) { k.beam('char', -S, y0, s * S, 0, y1, s * S, 0.16, 0.2); k.beam('char', S, y0, s * S, 0, y1, s * S, 0.16, 0.2); k.beam('char', s * S, y0, -S, s * S, y1, 0, 0.16, 0.2); k.beam('char', s * S, y0, S, s * S, y1, 0, 0.16, 0.2); }
  }
  for (let i = 1; i <= 4; i++) {
    const L = i * LV, east = i % 2 === 1, sx = east ? 1 : -1;
    // deck with a stair opening on one side (x 2.4..4.6, z -3.6..3.6); a walk surface, so the men
    // on it (and Vane on top) can close in and back off (tests/bosses.test.mjs)
    const W = { walk: true };
    k.box('old', -sx * 1.4, L - 0.08, 0, 7.6, 0.16, S * 2, W);           // main part
    k.box('old', sx * 4.9, L - 0.08, 0, 0.6, 0.16, S * 2, W);             // outer strip
    k.box('old', sx * 3.5, L - 0.08, -4.4, 2.2, 0.16, 1.6, W); k.box('old', sx * 3.5, L - 0.08, 4.4, 2.2, 0.16, 1.6, W);
    for (const s of [-1, 1]) { k.beam('logs', -S, L - 0.3, s * S, S, L - 0.3, s * S, 0.24, 0.3); k.beam('logs', s * S, L - 0.3, -S, s * S, L - 0.3, S, 0.24, 0.3); }
    for (let j = -2; j <= 2; j++) k.beam('char', -S, L - 0.25, j * 1.7, S, L - 0.25, j * 1.7, 0.14, 0.2);
    // flight from the level below: rises along +z on the east side, along -z on the west
    const dir = east ? 1 : -1;
    k.stairs('old', sx * 3.5, L - LV, -dir * 3.6, sx * 3.5, L, dir * 3.6, 2.0, { rail: true, walk: true });
    // railings round the edge, with a gap of charred, broken rail for drama
    const R = S - 0.12;
    k.fence('char', [[-R, L, -R], [0, L, -R], [R, L, -R]], 1.05); k.fence('char', [[R, L, -R], [R, L, 0], [R, L, R]], 1.05);
    k.fence('char', [[R, L, R], [0, L, R], [-R, L, R]], 1.05); k.fence('char', [[-R, L, R], [-R, L, 0], [-R, L, -R]], 1.05);
    // inner rail along the stair opening
    k.fence('char', [[sx * 2.3, L, -3.6], [sx * 2.3, L, 0], [sx * 2.3, L, 3.6 * (dir > 0 ? 0.35 : 1)]], 1.0);
    // cover: crates, barrels, sandbag walls
    if (i < 4) {
      crate(k, -sx * 1.5, L, 1.6, 0.9, 0.3); crate(k, -sx * 1.4, L, -2.6, 0.8, 0.9); crate(k, -sx * 3.8, L, 0.2, 1.0, 0.1); barrel(k, -sx * 2.8, L, 3.8); barrel(k, sx * 0.6, L, -4.1, 0.9);
      k.box('hide', -sx * 0.2, L + 0.45, 0.2, 2.4, 0.9, 0.5, { yaw: 0.3 * sx });
      k.lantern(-sx * 4.6, L + 2.6, -4.6, { intensity: 10, dist: 13 }); k.lantern(sx * 4.6, L + 2.6, 4.6, { intensity: 8, dist: 11 });
    }
  }
  // the cab on top: half-burned walls, roof on posts, the chief's table and strongbox
  const T = LV * 4;
  for (const [x, z] of [[-3.4, -3.4], [3.4, -3.4], [-3.4, 3.4], [3.4, 3.4]]) k.log('char', x, T, z, x, T + 3.0, z, 0.16, { seg: 7, solid: true });
  k.box('roof', 0, T + 3.3, 0, 9.4, 0.14, 9.4, { roll: 0.06, solid: false }); k.box('dark', 0, T + 3.16, 0, 7.4, 0.06, 7.4, { solid: false });
  // smoke-blackened rafters under the boards, a ridge beam, and the scorch where the fire took the north corner
  for (let i = -3; i <= 3; i++) k.beam('char', i * 1.12, T + 3.04, -3.6, i * 1.12, T + 3.04, 3.6, 0.11, 0.16, { solid: false });
  k.beam('old', -3.6, T + 2.9, 0, 3.6, T + 2.9, 0, 0.16, 0.2, { solid: false }); k.box('char', -2.2, T + 3.12, -2.2, 2.8, 0.03, 2.8, { solid: false, yaw: 0.3 });
  k.logWall(-3.4, -3.4, 3.4, -3.4, T, 1.1, 0.13, [], 'char'); k.logWall(-3.4, -3.4, -3.4, 0.4, T, 1.1, 0.13, [], 'char');
  k.box('planks', 2.2, T + 0.42, -2.4, 1.6, 0.08, 0.9); for (const [x, z] of [[1.5, -2.8], [2.9, -2.8], [1.5, -2.0], [2.9, -2.0]]) k.log('old', x, T, z, x, T + 0.4, z, 0.04, { seg: 5 });
  k.box('rust', -2.4, T + 0.3, -2.6, 0.9, 0.6, 0.6); k.box('bronze', -2.4, T + 0.62, -2.6, 0.94, 0.06, 0.64, { solid: false });
  k.log('rust', 0, T + 2.8, 0, 0, T + 2.5, 0, 0.012, { seg: 3, solid: false }); k.lantern(0, T + 2.36, 0, { intensity: 18, dist: 18 }); k.lantern(2.2, T + 0.62, -2.4, { intensity: 5, dist: 6, size: 0.12 });
  crate(k, 3.6, T, 2.8, 0.9, 0.5); crate(k, -3.9, T, 3.2, 1.0, 0.2); barrel(k, 0.5, T, 4.2);
  // zipline anchor on the south rail by the boarding spot, its arm out over the edge (the line leaves
  // straight off the deck: from the west rail it ran along it into the corner post, tests/rides.test.mjs);
  // and the old signal brazier
  k.log('logs', -1.5, T, S, -1.5, T + 3.4, S, 0.16, { seg: 7 }); k.beam('logs', -1.5, T + 3.3, S, -1.5, T + 3.3, S + 1.45, 0.14); k.beam('logs', -1.5, T + 2.2, S, -1.5, T + 3.25, S + 1.1, 0.09);   // (the arm reaches the line's new start, with a brace under it)
  k.log('rust', 4.2, T, -4.2, 4.2, T + 0.9, -4.2, 0.3, { seg: 8, r2: 0.42 }); k.box('ember', 4.2, T + 0.92, -4.2, 0.6, 0.06, 0.6, { solid: false }); k.lamp(4.2, T + 1.4, -4.2, 0xff7030, 14, 16, 0.3);
  k.fires.push({ x: CRAG.x + 4.2, y: y + T + 1.0, z: CRAG.z - 4.2, size: 0.7 });
  // ground level: palisade stubs and a guard fire
  k.campfire(-8.5, groundHeight(CRAG.x - 8.5, CRAG.z + 3) - y, 3, 0.9);
  // The Ashcloaks' abatis across the path up: sharpened stakes of weathered pole, driven in leaning outward, a
  // rail lashed across them. (It was nine bare black cones: the review took them for untextured placeholders.)
  { let prev: number[] | null = null;
    for (let i = 0; i < 15; i++) {
      const a = -0.9 + i * 0.125, px = Math.sin(a) * 11.5, pz = Math.cos(a) * 11.5, gy = groundHeight(CRAG.x + px, CRAG.z + pz) - y;
      const h = 1.7 + rnd() * 0.7, lean = 0.22 + rnd() * 0.2, sk = (rnd() - 0.5) * 0.25, r = 0.085 + rnd() * 0.03;
      const tx = px + (Math.sin(a) * lean + Math.cos(a) * sk) * h, tz = pz + (Math.cos(a) * lean - Math.sin(a) * sk) * h, f = (h - 0.36) / h;
      k.log(i % 4 === 2 ? 'logs' : 'old', px, gy - 0.5, pz, px + (tx - px) * f, gy + h * f, pz + (tz - pz) * f, r, { seg: 7, r2: r * 0.88, solid: true });
      k.log('planks', px + (tx - px) * f, gy + h * f, pz + (tz - pz) * f, tx, gy + h, tz, r * 0.88, { seg: 7, r2: 0.012 });   // the cut point
      const m = [px + (tx - px) * 0.52, gy + h * 0.52, pz + (tz - pz) * 0.52];
      if (prev && i % 5 !== 0) { k.log('old', prev[0], prev[1], prev[2], m[0], m[1], m[2], 0.045, { seg: 5 }); k.log('rope', m[0], m[1] - 0.07, m[2], m[0] + (tx - px) * 0.08, m[1] + 0.07, m[2] + (tz - pz) * 0.08, r + 0.03, { seg: 7 }); }
      prev = m;
    } }
  lamps.add(k.lamps, k.fires, k.smokes);
  return k.finish(physics, 'lookout');
}

function sawmill(physics: Physics, lamps: Lamps): THREE.Group {
  const p = poi('sawmill'); const y = groundHeight(p.x, p.z); const k = new Kit(p.x, y, p.z, SITE_YAW.sawmill);
  // long open shed: 3 bays, ridge along z
  const W = 8, D = 18, H = 3.8;
  for (const sx of [-1, 1]) for (let i = 0; i <= 3; i++) { const z = -D / 2 + i * (D / 3); k.log('logs', sx * W / 2, -0.3, z, sx * W / 2, H, z, 0.2, { seg: 8, solid: true }); k.beam('dark', sx * W / 2, H - 1.1, z, sx * (W / 2 - 1.1), H, z, 0.12, 0.16); }
  for (const sx of [-1, 1]) k.beam('logs', sx * W / 2, H, -D / 2 - 0.4, sx * W / 2, H, D / 2 + 0.4, 0.24, 0.28);
  for (let i = 0; i <= 3; i++) { const z = -D / 2 + i * (D / 3); k.beam('logs', -W / 2, H, z, W / 2, H, z, 0.2, 0.24); k.beam('dark', -W / 2, H, z, 0, H + 2.6, z, 0.14, 0.2); k.beam('dark', W / 2, H, z, 0, H + 2.6, z, 0.14, 0.2); }
  k.gable(0, H + 0.1, 0, W, D, 2.6, { over: 0.9, solid: false });
  k.box('planks', 0, 0.06, 0, W - 0.6, 0.12, D - 0.4, { solid: false });
  // saw bench with the big blade, carriage rails and a log on the carriage
  // (it was a black box with a black disc on it. The husk is a timber frame; the blade stands at its edge,
  // beside the carriage, on an arbor turned by a belt from the line shaft under the roof.)
  { const X0 = 0.0, X1 = 1.3, Z0 = -1.6, Z1 = 1.6, T = 0.92, BX = -0.2;
    for (const x of [X0, X1]) for (const z of [Z0, Z1]) k.beam('logs', x, 0.1, z, x, T, z, 0.2, 0.2, { solid: false });
    for (const x of [X0, X1]) { k.beam('logs', x, T, Z0 - 0.25, x, T, Z1 + 0.25, 0.2, 0.18, { solid: false }); k.beam('old', x, 0.36, Z0, x, 0.36, Z1, 0.12, 0.14, { solid: false }); }
    for (const z of [Z0, Z1]) { k.beam('logs', X0, T - 0.02, z, X1, T - 0.02, z, 0.18, 0.18, { solid: false }); k.beam('old', X0, 0.36, z, X1, 0.36, z, 0.12, 0.14, { solid: false }); }
    for (let i = 0; i < 5; i++) k.box('planks', 0.33 + i * 0.235, T + 0.12, 0, 0.225, 0.05, Z1 - Z0 + 0.7, { solid: false });
    k.collider((X0 + X1) / 2, 0.55, 0, X1 - X0 + 0.2, 1.1, Z1 - Z0 + 0.5);
    k.sawblade(BX, T + 0.04, 0, 0.9);
    k.log('rust', BX - 0.12, T + 0.04, 0, X1 + 0.32, T + 0.04, 0, 0.045, { seg: 8 });                       // the arbor
    for (const x of [BX - 0.035, BX + 0.035]) k.log('rust', x - 0.018, T + 0.04, 0, x + 0.018, T + 0.04, 0, 0.17, { seg: 14 });
    for (const x of [X0 + 0.02, X1 - 0.02]) k.box('rust', x, T + 0.03, 0, 0.16, 0.14, 0.2, { solid: false });   // its bearings
    k.log('rust', X1 + 0.14, T + 0.04, 0, X1 + 0.3, T + 0.04, 0, 0.26, { seg: 16 });                            // the pulley
    // the line shaft under the tie beams, its pulley, hangers, and the belt down to the saw
    const SY = H - 0.45, SZ = -2.4, PX = X1 + 0.22;
    k.log('rust', PX, SY, -D / 2 + 0.3, PX, SY, 3.2, 0.04, { seg: 8 }); k.log('rust', PX, SY, SZ - 0.09, PX, SY, SZ + 0.09, 0.3, { seg: 16 });
    for (const z of [-D / 2 + D / 3, 0, 3.0]) k.beam('dark', PX, SY - 0.08, z, PX, H, z, 0.1, 0.08, { solid: false });
    // (a flat belt: two runs, crossed over a quarter turn between the shafts)
    k.beam('hide', PX - 0.0, T + 0.04 + 0.26, 0.0, PX, SY + 0.02, SZ + 0.3, 0.012, 0.13, { solid: false }); k.beam('hide', PX, T + 0.04 - 0.02, -0.26, PX, SY - 0.02, SZ - 0.3, 0.012, 0.13, { solid: false });
    // the off-bearing rollers past the blade, a slab fresh off the log lying on them
    for (const x of [X0 + 0.05, X1 - 0.05]) { k.beam('old', x, T - 0.06, Z1 + 0.25, x, T - 0.06, 6.2, 0.12, 0.16, { solid: false }); for (const z of [3.6, 6.1]) k.beam('old', x, 0.1, z, x, T - 0.1, z, 0.14, 0.14, { solid: false }); }
    for (let i = 0; i < 7; i++) k.log('old', X0 - 0.02, T + 0.07, 2.2 + i * 0.62, X1 + 0.02, T + 0.07, 2.2 + i * 0.62, 0.065, { seg: 8 });
    k.box('pale', 0.42, T + 0.17, 3.9, 0.5, 0.06, 3.4, { yaw: 0.05, solid: false }); k.box('bark', 0.42, T + 0.215, 3.9, 0.44, 0.035, 3.3, { yaw: 0.05, solid: false });
    k.collider((X0 + X1) / 2, 0.5, 4.1, X1 - X0, 1.0, 4.4);
    // sawdust under the blade and drifted along the husk
    k.stone('canvas', BX + 0.1, 0.12, 0.5, 1.5, 0.5, 2.3, 0.2); k.stone('canvas', BX + 0.5, 0.1, -1.3, 1.1, 0.3, 1.4, 1.1); k.stone('canvas', 0.9, 0.1, 2.3, 0.9, 0.24, 1.2, 2.0);
  }
  for (const sx of [-1.9, -0.9]) k.beam('rust', sx, 0.2, -8, sx, 0.2, 8, 0.07, 0.1);
  // the carriage on its rails: sills, bunks, wheels, the knees that hold the log, and a log half way through
  { const CZ = -2.2;
    for (const x of [-1.9, -0.9]) { k.beam('old', x, 0.42, CZ - 2.3, x, 0.42, CZ + 2.3, 0.16, 0.16, { solid: false }); for (const z of [CZ - 1.8, CZ + 1.8]) k.log('rust', x - 0.05, 0.36, z, x + 0.05, 0.36, z, 0.12, { seg: 10 }); }
    for (let i = 0; i < 4; i++) { const z = CZ - 1.95 + i * 1.3; k.beam('logs', -2.1, 0.58, z, -0.62, 0.58, z, 0.18, 0.16, { solid: false }); k.box('rust', -1.78, 0.98, z, 0.1, 0.64, 0.14, { solid: false }); k.beam('rust', -1.78, 0.7, z, -1.3, 0.68, z, 0.05, 0.05, { solid: false }); }
    k.log('bark', -1.02, 1.08, CZ - 2.9, -1.02, 1.08, CZ + 2.6, 0.42, { seg: 12 });
    k.log('pale', -1.02, 1.08, CZ + 2.6, -1.02, 1.08, CZ + 2.62, 0.4, { seg: 12 }); k.log('pale', -1.02, 1.08, CZ - 2.92, -1.02, 1.08, CZ - 2.9, 0.4, { seg: 12 });
    k.collider(-1.35, 0.8, CZ, 1.6, 1.6, 5.6);
  }
  // engine house beside the shed, its stack up through the roof (src/world/plan.ts 'engine')
  { const e = building('engine'); logShell(k, e, { door: 'engine', windows: { s: [0] } }); const top = e.storeys[0].y + e.storeys[0].h; k.log('rust', e.lx + 0.75, top + 0.4, e.lz + 0.8, e.lx + 0.75, 6.8, e.lz + 0.8, 0.24, { seg: 9 }); k.smoke(e.lx + 0.75, 7.1, e.lz + 0.8, 1.2); furnish(k, 'engine'); }
  // yard: log decks, lumber stacks, a wagon, the foreman's cabin
  for (let d = 0; d < 2; d++) for (let row = 0; row < 3; row++) for (let i = 0; i < 5 - row; i++) { const z = 14 + d * 8 + (rnd() - 0.5) * 0.5; const x = -6 + i * 0.95 + row * 0.47 + d * 9; k.log('bark', x, 0.45 + row * 0.82, z - 3.2, x + (rnd() - 0.5) * 0.2, 0.45 + row * 0.82, z + 3.2, 0.44, { seg: 9 }); }
  k.collider(-4, 1.2, 14, 5, 2.4, 6.6); k.collider(5, 1.2, 22, 5, 2.4, 6.6);
  for (let s = 0; s < 3; s++) { const x = 9.5 + s * 0.1, z = -3.6 + s * 4.4; /* lumber stacks, clear of the trail in */ for (let l = 0; l < 5; l++) for (let b = 0; b < 4; b++) k.box('pale', x - 0.57 + b * 0.38, 0.2 + l * 0.24, z + (rnd() - 0.5) * 0.25, 0.34, 0.07, 3.6, { yaw: (rnd() - 0.5) * 0.03, solid: false }); for (let l = 0; l < 5; l++) for (const sz of [-1.2, 1.2]) k.box('dark', x, 0.1 + l * 0.24, z + sz, 1.5, 0.06, 0.08, { solid: false }); k.collider(x, 0.65, z, 1.5, 1.3, 3.6); }
  // wagon
  k.box('old', 12.5, 0.95, 6, 1.7, 0.14, 3.6); for (const sx of [-1, 1]) { k.box('old', 12.5 + sx * 0.85, 1.25, 6, 0.08, 0.5, 3.6, { solid: false }); for (const sz of [-1.2, 1.2]) k.log('dark', 12.5 + sx * 0.95, 0.55, 6 + sz, 12.5 + sx * 1.05, 0.55, 6 + sz, 0.55, { seg: 14 }); }
  k.beam('old', 12.5, 0.8, 7.8, 12.5, 0.35, 10.6, 0.1); k.collider(12.5, 0.7, 6, 2, 1.4, 3.8);
  const fy = logShell(k, building('foreman'), { windows: { e: [-1.6], s: [0] }, chimney: 'n' }); furnish(k, 'foreman');
  k.stairs('planks', -9.2, 0, -7.5, -10.4, fy, -7.5, 1.4); k.lantern(-10.3, fy + 2.1, -6.4, { intensity: 9, dist: 12 });
  lampPost(k, 5.6, 0, -10.5, 2.4); lampPost(k, -6, 0, 10.5, 0.4); lampPost(k, 13, 0, 0, -1.6);
  woodpile(k, 6.2, 0, 10, 4, 0); barrel(k, -4.6, 0, -9.6); barrel(k, -5.4, 0, -9.2, 0.9); crate(k, 3.2, 0.12, 7.6, 0.9, 0.2);
  k.campfire(-8.6, k.seat(-8.6, 0.4, 0.9), 0.4, 0.9); bench(k, -8.6, 0, -1.4, 0, 1.6); k.anchor('npc:sawyer', 3.2, 4.6); // (moved out of the engine house's new footprint)
  lamps.add(k.lamps, k.fires, k.smokes);
  return k.finish(physics, 'sawmill');
}

function watermill(physics: Physics, lamps: Lamps, spinners: Spinner[]): THREE.Group {
  const p = poi('mill'); const y = groundHeight(p.x, p.z); const yaw = SITE_YAW.mill; const k = new Kit(p.x, y, p.z, yaw); // local +x faces the river
  const g = new THREE.Group();
  // stone ground floor over a plinth that runs down the bank to the water; a log upper floor (src/world/plan.ts 'mill')
  const B = building('mill'), T = B.wall, hx = B.w / 2, hz = B.d / 2, g0 = B.storeys[0].y, fy = B.storeys[1].y, H0 = fy - g0;
  k.box('stone', 0, (g0 - 0.12 - 2.6) / 2, 0, B.w, g0 - 0.12 + 2.6, B.d);
  k.box('floor', 0, g0 - 0.06, 0, B.w - 2 * T + 0.1, 0.12, B.d - 2 * T + 0.1);
  // walls: the river side looks at the wheel, the west has two windows, the south the door, the north the chimney
  stoneWall(k, hx - T / 2, -hz, hx - T / 2, hz, g0, H0, T, [[hz - 2.2 - 0.55, hz - 2.2 + 0.55, 1.0, 2.0]], 'stone');
  stoneWall(k, -hx + T / 2, -hz, -hx + T / 2, hz, g0, H0, T, [[hz - 2 - 0.55, hz - 2 + 0.55, 1.08, 2.08], [hz + 2 - 0.55, hz + 2 + 0.55, 1.08, 2.08]], 'stone');
  stoneWall(k, -hx + T, -hz + T / 2, hx - T, -hz + T / 2, g0, H0, T, [], 'stone');
  stoneWall(k, -hx + T, hz - T / 2, hx - T, hz - T / 2, g0, H0, T, [[0.6 + hx - T - 0.62, 0.6 + hx - T + 0.62, 0, 2.1]], 'stone');
  glazed(k, hx - T / 2, g0 + 1.5, -2.2, 1.1, 1.0, Math.PI / 2, T);
  for (const z of [-2, 2]) glazed(k, -hx + T / 2, g0 + 1.58, z, 1.1, 1.0, -Math.PI / 2, T);
  k.hinge('door', 0.6, g0, hz - T / 2, 0, 1.24, 2.1, { wall: T });
  k.box('stone', 0.6, (g0 - 0.17 - 1.0) / 2, hz + 0.35, 1.7, g0 - 0.17 + 1.0, 0.7); // the doorstep
  for (const sd of [1, -1]) { const zz = hz - T / 2 + sd * (T / 2 + 0.03); k.box('old', 0.6, g0 + 2.2, zz, 1.7, 0.16, 0.1, { solid: false }); for (const e of [-1, 1]) k.box('old', 0.6 + e * 0.7, g0 + 1.05, zz, 0.14, 2.2, 0.1, { solid: false }); }
  // the upper floor: boards on beams, a hole for the stair up the west wall, a rail round it
  k.box('planks', 0.65, fy - 0.075, 0, 4.2, 0.15, B.d - 2 * T); k.box('planks', -2.1, fy - 0.075, 2.275, 1.3, 0.15, 1.95); k.box('planks', -2.1, fy - 0.075, -2.475, 1.3, 0.15, 1.55);
  for (const z of [-2.2, 0, 2.2]) k.beam('dark', -1.45, fy - 0.24, z, hx - T, fy - 0.24, z, 0.16, 0.18);
  k.stairs('planks', -2.1, g0, 2.0, -2.1, fy, -1.7, 1.0, { rail: true });
  k.fence('old', [[-hx + T, fy, 1.3], [-1.45, fy, 1.3], [-1.45, fy, -1.7]], 0.95);
  k.logWall(3.2, -3.7, 3.2, 3.7, fy, 2.3, 0.16, [[1.2, 2.4, 0.7, 1.7], [5, 6.2, 0.7, 1.7]]); k.logWall(-3.2, -3.7, -3.2, 3.7, fy, 2.3, 0.16, [[3.1, 4.3, 0.7, 1.7]]);
  k.logWall(-3.2, -3.7, 3.2, -3.7, fy + 0.14, 2.16, 0.16); k.logWall(-3.2, 3.7, 3.2, 3.7, fy + 0.14, 2.16, 0.16, [[2.6, 3.8, 0.56, 1.56]]);
  glazed(k, 3.2, fy + 1.2, -1.9, 1.2, 1.0, Math.PI / 2, 0.32); glazed(k, 3.2, fy + 1.2, 1.9, 1.2, 1.0, Math.PI / 2, 0.32); glazed(k, -3.2, fy + 1.2, 0, 1.2, 1.0, -Math.PI / 2, 0.32); glazed(k, 0, fy + 1.2, 3.7, 1.2, 1.0, 0, 0.32);
  k.gable(0, fy + 2.3, 0, 6.4, 7.4, 2.5, { gableMat: 'planks', over: 0.8 });
  lining(k, 0, fy + 2.3, 0, 6.4, 6.08, 7.08, 2.5);
  for (const s of [-1, 1]) { const zz = s * 3.7; k.hull([[-3.2, fy + 2.25, zz - 0.16], [3.2, fy + 2.25, zz - 0.16], [0, fy + 4.8, zz - 0.16], [-3.2, fy + 2.25, zz + 0.16], [3.2, fy + 2.25, zz + 0.16], [0, fy + 4.8, zz + 0.16]]); k.tri('planks', [[-3.04, fy + 2.3, zz - s * 0.16], [3.04, fy + 2.3, zz - s * 0.16], [0, fy + 4.7, zz - s * 0.16]]); }
  for (const z of [-3.4, 0, 3.4]) k.beam('dark', -3.04, fy + 2.2, z, 3.04, fy + 2.2, z, 0.15, 0.2);
  k.box('stone', -1.6, 4.6, -4.0, 1.3, 9.4, 0.9); k.smoke(-1.6, 9.6, -4.0, 0.9);
  furnish(k, 'mill');
  // a lamp on each floor
  k.lantern(0.8, fy - 0.55, 1.2, { intensity: 6, dist: 8 }); k.log('black', 0.8, fy - 0.24, 1.2, 0.8, fy - 0.45, 1.2, 0.012, { seg: 4 });
  k.log('black', 0, fy + 2.2, 0, 0, fy + 1.75, 0, 0.012, { seg: 4 }); k.lantern(0, fy + 1.62, 0, { intensity: 6, dist: 8 });
  // wheel pit, axle bearing, flume from upstream with three sluice gates
  k.box('stone', 4.9, -0.6, 0, 0.7, 3.4, 5.2); k.box('stone', 6.9, -1.85, 0, 0.5, 2.9, 5.2, { solid: false });
  k.log('rust', 3.2, 1.9, 0, 6.0, 1.9, 0, 0.16, { seg: 8 });
  for (let i = 0; i < 6; i++) { const z = -3 - i * 2.6; k.box('old', 5.9, 4.3 + i * 0.06, z, 1.1, 0.08, 2.6, { solid: false }); for (const s of [-1, 1]) k.box('old', 5.9 + s * 0.55, 4.55 + i * 0.06, z, 0.07, 0.5, 2.6, { solid: false }); if (i % 2 === 0) for (const s of [-1, 1]) k.log('bark', 5.9 + s * 0.5, -2.5, z, 5.9 + s * 0.5, 4.3 + i * 0.06, z, 0.11, { seg: 6 }); }
  for (let i = 0; i < 3; i++) { const z = -5 - i * 4.4; k.box('dark', 5.9, 4.95 + i * 0.1, z, 1.2, 0.9, 0.08, { solid: false }); k.log('rust', 5.9, 5.3, z, 5.9, 6.2, z, 0.03, { seg: 5 }); k.box('old', 5.9, 6.2, z, 1.5, 0.1, 0.12, { solid: false }); }
  // millrace walkway and sacks
  k.box('planks', 4.3, 3.02, 2.6, 1.6, 0.1, 2.2); k.fence('old', [[5.05, 3.07, 1.5], [5.05, 3.07, 3.7], [3.5, 3.07, 3.7]], 0.95);
  // (the sacks stood in front of the door)
  for (let i = 0; i < 5; i++) k.box('canvas', -2.7 + (i % 3) * 0.62, 0.2 + Math.floor(i / 3) * 0.36, 4.5, 0.6, 0.36, 0.45, { yaw: (rnd() - 0.5) * 0.5, solid: false });
  k.collider(-2.1, 0.4, 4.5, 1.9, 0.8, 0.6);
  barrel(k, 2.3, 0, 4.5); crate(k, -4.2, 0, 2.6, 0.8, 0.4); lampPost(k, -4.6, 0, 5.4, 2.2); k.lantern(0.6, 2.6, 3.95, { intensity: 9, dist: 12 });
  // (lane R4-C: in the yard before the door, off the river bank's edge, where she stood over the path up)
  bench(k, -5.4, 0, -1, Math.PI / 2, 1.8); k.anchor('npc:miller', -0.4, 6.6);
  lamps.add(k.lamps, k.fires, k.smokes);
  g.add(k.finish(physics, 'mill'));
  // the wheel, built at the origin so it can spin about its axle
  const w = new Kit(0, 0, 0, 0); const R = 2.7, N = 14;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * 6.283, a1 = ((i + 1) / N) * 6.283;
    for (const sx of [-0.55, 0.55]) { w.beam('old', sx, Math.cos(a0) * R, Math.sin(a0) * R, sx, Math.cos(a1) * R, Math.sin(a1) * R, 0.1, 0.2); w.beam('old', sx, Math.cos(a0) * R * 0.78, Math.sin(a0) * R * 0.78, sx, Math.cos(a1) * R * 0.78, Math.sin(a1) * R * 0.78, 0.08, 0.14); if (i % 2 === 0) w.beam('dark', sx, 0, 0, sx, Math.cos(a0) * R, Math.sin(a0) * R, 0.09, 0.14); }
    const am = (a0 + a1) / 2; w.box('mosswood', 0, Math.cos(am) * R * 0.9, Math.sin(am) * R * 0.9, 1.15, 0.05, R * 0.3, { pitch: am + Math.PI / 2 + 0.5, solid: false });
  }
  w.log('dark', -0.9, 0, 0, 0.9, 0, 0, 0.2, { seg: 8 });
  const wheel = w.finish(null, 'millwheel'); const holder = new THREE.Group();
  const c = k.world(5.9, 1.9, 0); holder.position.copy(c); holder.rotation.y = yaw; holder.add(wheel); g.add(holder);
  spinners.push({ group: wheel, axis: 'x', speed: 0, id: 'mill_wheel' });
  return g;
}

const stockadeSpan = Math.PI * 2 - 0.76;
const breach = 0.38 + stockadeSpan * 20 / 24;

function ashcloakRepairs(k: Kit): void {
  // The west wall burned through. Scab planks over the broken stockade, pinned to two
  // untrimmed trunks. Distances here run along the curve of the original wall.
  const at = (along: number, h: number, radius: number): [number, number, number] => {
    const a = breach + along / 14.5, x = Math.sin(a) * radius, z = Math.cos(a) * radius;
    return [x, k.ground(x, z) + h, z];
  };
  for (let i = 0; i < 6; i++) {
    const height = 1.69 + i * 0.295;
    k.beam(i === 2 ? 'old' : 'planks', ...at(-2.49 + Math.sin(i) * 0.18, height, 14.06),
      ...at(2.46 - (i % 3) * 0.11, height - 0.19 + Math.cos(i * 2) * 0.02, 14.06), 0.12, 0.268);
  }
  k.beam('logs', ...at(-2.26, 1.02, 13.91), ...at(2.24, 3.34, 13.91), 0.13, 0.23);
  for (const s of [-1, 1]) {
    const d = s * 2.03, height = 4.66 + s * 0.35;
    k.log('bark', ...at(d, -0.42, 13.87), ...at(d * 1.06, height, 13.87), 0.22, { seg: 7, r2: 0.14 });
    k.log('planks', ...at(d * 1.06, height, 13.87), ...at(d * 1.06, height + 0.15, 13.87), 0.14, { seg: 7, r2: 0.08 });
    for (const h of [1.14, 2.91]) {
      k.log('rope', ...at(d * 1.03, h, 13.87), ...at(d * 1.03, h + 0.2, 13.87), 0.232);
    }
  }

  // A forked signal pole and torn streamers pick out the way back through the gate.
  const y = k.ground(0, 14.2);
  for (const s of [-1, 1]) {
    k.beam('old', 3.2 * s, y + 3.39, 14.2, 2 * s, y + 4.27, 14.2, 0.19, 0.2);
    k.log('logs', s * 3.2, y + 4.3, 14.2, s * 3.37, y + 5.22, 14.2, 0.22, { seg: 7, r2: 0.015 });
    k.log('rope', 3.2 * s, y + 3.93, 14.2, 3.2 * s, y + 4.19, 14.2, 0.29);
    k.log('rust', 2.75 * s, y + 4.29, 14.21, 2.75 * s, k.ground(s * 3.2, 14.2) + 3.63, 14.6, 0.028, { seg: 4 });
  }
  // The hide strips double as wind telltales. One has lost half its fringe.
  for (let i = 0; i < 3; i++) {
    const x = -1.6 + i * 1.2;
    for (const dx of [0.1, 0.8]) k.log('rope', x + dx, y + 4.07, 14.25, x + dx, y + 4.29, 14.22, 0.029, { seg: 5 });
    for (let j = 0; j < 4; j++) {
      const a = x + 0.1 + 0.175 * j, h = y + 2.8 + 0.025 * j;
      const drop = (i === 2 ? 0.11 : 0.26) + 0.1 * Math.sin(j * 4 + i * 2);
      k.tri('hide', [[a, h, 14.3], [a + 0.175, h + 0.025, 14.3], [a + 0.04, h - drop, 14.34]], false);
    }
  }
  k.log('old', -3.17, y + 3.95, 14.22, -3.59, y + 6.39, 14.22, 0.081, { seg: 6, r2: 0.046 });
  for (let i = 0; i < 2; i++) {
    const h = y + 6.28 - i * 0.42, x = -3.56 + i * 0.08;
    const fold = (t: number, bottom: number) => [x - t * (1.94 - i * 0.59 + bottom * 0.22),
      h - 0.18 * t + 0.12 * Math.sin(6 * t) - bottom * 0.32 * (1 - t * 0.9), 14.22 + 0.22 * Math.sin(7 * t) - 0.2 * t];
    for (let j = 0; j < 6; j++) k.quad('canvas', [fold(j / 6, 0), fold(j / 6, 1), fold((j + 1) / 6, 1), fold((j + 1) / 6, 0)]);
  }

  // Blackened kettle on a crooked pot hook. The legs sit inside the existing stone ring.
  for (const [x, z] of [[-0.79, -0.04], [0.3, 0.74], [0.39, -0.7]]) {
    k.log('char', x, k.ground(x, z), z, -x * 0.13, 1.96, -z * 0.13, 0.049, { seg: 6, r2: 0.032 });
  }
  k.log('rope', 0, 1.66, 0, 0, 1.79, 0, 0.099);
  k.log('rust', 0, 1.69, 0, -0.06, 1.26, 0.04, 0.024);
  k.limb('rust', [[-0.2, 0.97, -0.2, 0.018], [-0.17, 1.17, -0.15, 0.018], [-0.06, 1.27, 0.04, 0.018],
    [0.14, 1.16, 0.17, 0.018], [0.2, 0.97, 0.2, 0.018]], { steps: 10, seg: 4 });
  k.log('rust', 0, 0.64, 0, 0, 0.77, 0, 0.19, { r2: 0.32, seg: 12 });
  k.log('rust', 0, 0.77, 0, 0, 1.01, 0, 0.32, { r2: 0.27, seg: 12 });
  k.log('black', 0, 0.997, 0, 0, 1.024, 0, 0.29, { seg: 12 });
}

function ashcloakCamp(physics: Physics, lamps: Lamps): THREE.Group {
  const p = poi('poachers'); const y = groundHeight(p.x, p.z); const k = new Kit(p.x, y, p.z, 1.9); const gy = (x: number, z: number) => { const w = k.world(x, 0, z); return groundHeight(w.x, w.z) - y; };
  // palisade arc with a gate gap toward local +z
  // (logs set side by side, weathered grey, their points charred hard in the fire: 46 thin black spikes 1.7 m apart read as cones)
  { const N = 190, span = stockadeSpan;
    for (let i = 0; i < N; i++) {
      const a = 0.38 + (i / (N - 1)) * span, r = 14.5 + Math.sin(i * 0.41) * 0.22 + (rnd() - 0.5) * 0.1, x = Math.sin(a) * r, z = Math.cos(a) * r, g = gy(x, z), h = 2.9 + rnd() * 0.75, rr = 0.17 + rnd() * 0.05;
      const lx = (rnd() - 0.5) * 0.12, lz = (rnd() - 0.5) * 0.12, t = 0.42 + rnd() * 0.2;
      const burned = Math.abs(a - breach) < 0.14, split = burned || i % 9 === 2 || i % 13 === 5;
      const top = g + (burned ? h * 0.55 : h + 0.29 * Math.cos(i * 0.26) + (i % 12 === 0 ? 0.53 : 0));
      k.log(burned ? 'char' : i % 7 === 3 ? 'bark' : 'old', x, g - 0.5, z, x + lx, top, z + lz, rr, { seg: 6, r2: rr * 0.9 });
      k.log(split && !burned ? 'planks' : 'char', x + lx, top, z + lz, x + lx * 1.8, top + t * (split ? 0.28 : 1), z + lz * 1.8, rr * 0.9, { seg: 6, r2: split ? rr * 0.68 : 0.025 });
    }
    // two rails lashed across the inside
    for (const h of [1.05, 2.35]) {
      const rail = (i: number): [number, number, number] => {
        const a = 0.38 + i / 24 * span, x = Math.sin(a) * 14.22, z = Math.cos(a) * 14.22;
        return [x, gy(x, z) + h - (i === 20 ? h * 0.39 : 0), z];
      };
      for (let i = 0; i < 24; i++) k.log('logs', ...rail(i), ...rail(i + 1), 0.075, { seg: 5 });
    }
  }
  for (let i = 0; i < 15; i++) { const a0 = 0.38 + (i / 15) * (6.283 - 0.76), a1 = 0.38 + ((i + 1) / 15) * (6.283 - 0.76), am = (a0 + a1) / 2; const len = 2 * 14.5 * Math.sin((a1 - a0) / 2) + 0.3; k.collider(Math.sin(am) * 14.4, gy(Math.sin(am) * 14.4, Math.cos(am) * 14.4) + 1.6, Math.cos(am) * 14.4, len, 3.4, 0.5, 'wood', am); }
  for (const s of [-1, 1]) { const x = s * 3.2, z = 14.2; k.log('logs', x, gy(x, z) - 0.5, z, x, gy(x, z) + 4.4, z, 0.26, { seg: 8, solid: true }); k.lantern(x * 0.86, gy(x, z) + 3.5, z + 0.4, { color: 0xff7038, intensity: 10, dist: 13 }); }
  k.beam('logs', -3.4, gy(0, 14.2) + 4.3, 14.2, 3.4, gy(0, 14.2) + 4.3, 14.2, 0.24, 0.26);
  for (let i = 0; i < 3; i++) k.quad('hide', [[-1.6 + i * 1.2, gy(0, 14.2) + 4.1, 14.25], [-0.7 + i * 1.2, gy(0, 14.2) + 4.1, 14.25], [-0.8 + i * 1.2, gy(0, 14.2) + 2.9, 14.3], [-1.5 + i * 1.2, gy(0, 14.2) + 2.8, 14.3]], true);
  // tents round a big fire, the chief's ledger tent, hound pens, loot
  k.campfire(0, 0, 0, 1.3); bench(k, 0, 0, 2.8, 0, 2.2); bench(k, -2.9, 0, -0.4, Math.PI / 2, 2); bench(k, 2.8, 0, -1, 1.2, 2);
  k.lamps[k.lamps.length - 1].intensity *= 0.58;
  k.tent(-7.5, gy(-7.5, 4), 4, 3.2, 4, 2.2, 1.0, 'hide'); k.tent(-8, gy(-8, -4), -4, 3.2, 4, 2.2, 2.0, 'hide'); k.tent(7.5, gy(7.5, 5), 5, 3.2, 4, 2.2, -1.0, 'hide'); k.tent(1, gy(1, -9.5), -9.5, 4.4, 5, 2.8, 1.57, 'canvas');
  k.box('planks', 4.6, gy(4.6, -8.6) + 0.8, -8.6, 1.5, 0.08, 0.9); for (const [x, z] of [[4, -8.9], [5.2, -8.9], [4, -8.3], [5.2, -8.3]]) k.log('old', x, gy(x, z), z, x, gy(x, z) + 0.8, z, 0.04, { seg: 5 });
  k.box('pale', 4.6, gy(4.6, -8.6) + 0.87, -8.6, 0.5, 0.05, 0.36, { yaw: 0.3, solid: false }); k.lantern(5.1, gy(4.6, -8.6) + 1.0, -8.8, { intensity: 6, dist: 7, size: 0.12 }); k.collider(4.6, gy(4.6, -8.6) + 0.45, -8.6, 1.5, 0.9, 0.9);
// the hound pen: weathered rails on posts, with stakes driven close between them (black rails alone read as a pipe frame)
  { const pen = [[6, -3], [10.5, -3], [11.5, -7], [7, -8], [6, -3]];
    k.fence('old', pen.map(([x, z]) => [x, gy(x, z), z]), 1.3, { rails: 3 });
    for (let e = 0; e < 4; e++) { const [ax, az] = pen[e], [bx, bz] = pen[e + 1], n = Math.round(Math.hypot(bx - ax, bz - az) / 0.24);
      for (let i = 1; i < n; i++) { if (e === 0 && i > n * 0.4 && i < n * 0.62) continue; const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, h = 1.15 + rnd() * 0.35; k.log(i % 5 === 2 ? 'bark' : 'old', x, gy(x, z) - 0.1, z, x + (rnd() - 0.5) * 0.06, gy(x, z) + h, z + (rnd() - 0.5) * 0.06, 0.035, { seg: 5, r2: 0.02 }); } } }
  hideRack(k, -4.5, gy(-4.5, 9), 9, 0.4); hideRack(k, 10, gy(10, 2), 2, 1.4);
  for (const [x, z, s] of [[-10.5, 0, 1], [-10, 1.1, 0.8], [3.6, 9.5, 0.9], [-3, -10.6, 1], [-2, -11.2, 0.7]]) crate(k, x, gy(x, z), z, s, rnd());
  barrel(k, 9.2, gy(9.2, 8.5), 8.5); barrel(k, 8.3, gy(8.3, 9.2), 9.2, 0.9); woodpile(k, -11.5, gy(-11.5, -1.5), -4.5, 3, 1.3);
  // watch platform inside the gate
  for (const [x, z] of [[4.2, 10.2], [6.4, 10.2], [4.2, 12.4], [6.4, 12.4]]) k.log('char', x, gy(x, z) - 0.3, z, x, gy(x, z) + 4.6, z, 0.13, { seg: 6, solid: true });
  const py = gy(5.3, 11.3) + 3.4; k.box('old', 5.3, py, 11.3, 2.8, 0.12, 2.8); k.fence('char', [[4, py + 0.06, 12.6], [6.6, py + 0.06, 12.6], [6.6, py + 0.06, 10], [4, py + 0.06, 10]], 1.0);
  k.stairs('old', 2.6, gy(2.6, 9.6), 9.6, 4.0, py, 10.6, 0.9, { rail: true });
  lamps.add(k.lamps, k.fires, k.smokes);
  return trim(k, k.finish(physics, 'ashcloak'), ashcloakRepairs);
}

/** Standing stones that hum: a ring of leaning monoliths with moon-lit runes, and a cracked altar. */
function listeningStones(physics: Physics, lamps: Lamps): THREE.Group {
  const p = poi('stones'); const y = groundHeight(p.x, p.z); const k = new Kit(p.x, y, p.z, 0.3);
  // the trail in (from the west) passes through the gap between stones 5 and 6; the fallen stone lay
  // across it, so it is stone 7 that has fallen, and the ring is turned a touch to centre the gap
  const RING = 0.08;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.283 + 0.2 + RING; const r = 9.2 + (i % 2) * 0.5; const x = Math.sin(a) * r, z = Math.cos(a) * r; const h = 4.2 + rnd() * 2.4, w = 1.3 + rnd() * 0.6; const lean = (rnd() - 0.5) * 0.24;
    const fallen = i === 7;
    // (each was a box with a second box on top, and its runes three lit cards: a stone is a rough pillar narrowing
    // to a broken top, and a rune is a stave with two branches, cut a hand wide)
    if (fallen) { const ya = a + 1.2; k.menhir('rock', x - Math.sin(ya) * 2.6, 0.45, z - Math.cos(ya) * 2.6, 1.4, 5.2, 1.0, { yaw: ya, pitch: Math.PI / 2, roll: 0.1, draws: 2 }); continue; }
    k.menhir('rock', x, -0.5, z, w, h, 0.9, { yaw: a, pitch: lean, roll: lean * 0.6 });
    // a rune facing inward: where the face is at that height, a finger clear of its lumps
    { const y0 = 1.95, t = (y0 + 0.5) / h, face = 0.45 * (1 - 0.34 * t * t - 0.08 * t) * 1.13 + 0.012, fx = x - Math.sin(a) * face, fz = z - Math.cos(a) * face, ux = Math.cos(a), uz = -Math.sin(a);
      const br: [number, number][] = i % 3 === 0 ? [[2.3, -0.8], [1.9, -0.8]] : i % 3 === 1 ? [[2.0, -0.75], [2.0, 0.75]] : [[2.4, -2.3], [2.4, 2.3]];
      k.box('moon', fx, y0, fz, 0.05, 1.0, 0.03, { yaw: a, pitch: lean, solid: false });
      for (const [by, ro] of br) { const L = 0.42, ox = -Math.sin(ro) * L / 2, oy = Math.cos(ro) * L / 2; k.box('moon', fx + ux * ox, by + oy, fz + uz * ox, 0.05, L, 0.03, { yaw: a, pitch: lean, roll: ro, solid: false }); } }
    if (i % 3 === 0) k.lamp(x - Math.sin(a) * 1.2, 2.2, z - Math.cos(a) * 1.2, 0x7fe8ff, 7, 12, 0.08);
  }
  // lintels across two pairs
  { const ya = 0.55 + RING + Math.PI; k.menhir('rock', Math.sin(0.55 + RING) * 9.4 - Math.sin(ya) * 3.2, 5.6, Math.cos(0.55 + RING) * 9.4 - Math.cos(ya) * 3.2, 1.0, 6.4, 0.8, { yaw: ya, pitch: Math.PI / 2, taper: 0.06, draws: 2, solid: false }); }
  k.log('rock', 0, -0.2, 0, 0, 0.9, 0, 1.5, { seg: 9, r2: 1.3, solid: true }); k.box('moon', 0, 0.92, 0, 1.2, 0.03, 0.08, { yaw: 0.4, solid: false }); k.box('moon', 0, 0.92, 0, 0.08, 0.03, 0.9, { yaw: 0.4, solid: false });
  k.lamp(0, 1.6, 0, 0x7fe8ff, 12, 16, 0.1);
  lamps.add(k.lamps, k.fires, k.smokes);
  return k.finish(physics, 'stones');
}

/** Hunter's blind: a raised hide on stilts with a ladder-stair, a cold camp below. */
function blind(physics: Physics, lamps: Lamps, x: number, z: number, yaw: number, lit = true): THREE.Group {
  const y = groundHeight(x, z); const k = new Kit(x, y, z, yaw);
  for (const [px, pz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) k.log('bark', px * 1.25, -0.4, pz * 1.25, px, 5.6, pz, 0.11, { seg: 6, solid: true });
  k.box('old', 0, 3.4, 0, 2.9, 0.1, 2.9);
  k.logWall(-1.3, -1.3, 1.3, -1.3, 3.45, 1.0, 0.09, [], 'bark'); k.logWall(-1.3, -1.3, -1.3, 1.3, 3.45, 1.0, 0.09, [], 'bark'); k.logWall(1.3, -1.3, 1.3, 1.3, 3.45, 1.0, 0.09, [], 'bark');
  k.box('mosswood', 0, 5.7, 0, 3.6, 0.1, 3.6, { roll: 0.14, solid: false });
  const landing=x===HUNTERS_BLIND.x && z===HUNTERS_BLIND.z ? blindLanding() : 0;
  k.stairs('old', 0, landing, 4.4, 0, 3.4, 1.5, 0.8, { rail: true });
  // the hunters' fire: on the flattest free ground a few metres off the stair (src/world/placement.ts)
  { const c = Math.cos(yaw), sn = Math.sin(yaw), q = spot(x + 3.6 * c + 3.6 * sn, z - 3.6 * sn + 3.6 * c, { r: 2.4, max: 4, step: 0.5, pad: 0.3, avoid: [{ x, z, r: 2.4 }, { x: x + 4.4 * sn, z: z + 4.4 * c, r: 1.4 }] });
    const dx = q ? q.x - x : 3.6 * c + 3.6 * sn, dz = q ? q.z - z : -3.6 * sn + 3.6 * c, fx = dx * c - dz * sn, fz = dx * sn + dz * c;
    k.campfire(fx, k.seat(fx, fz, 0.8), fz, 0.8); bench(k, fx, 0, fz + 2.0, 0, 1.6); }
  hideRack(k, -3.4, 0, 2, 0.8); crate(k, 2.4, 0, -2.2, 0.7, 0.4);
  if (lit) k.lantern(1.1, 5.2, 1.1, { intensity: 8, dist: 11 });
  lamps.add(k.lamps, k.fires, k.smokes);
  return k.finish(physics, 'blind');
}

/** Beaver dam: a tangle of gnawed logs and mud across the river. */
function beaverDam(physics: Physics, x: number, z: number, yaw: number, waterY: number): THREE.Group {
  const k = new Kit(x, waterY, z, yaw);
  for (let i = 0; i < 70; i++) { const u = (rnd() - 0.5) * 15, v = (rnd() - 0.5) * 3.2, h = (1 - Math.abs(v) / 1.8) * 0.9 - 0.5 + rnd() * 0.3; const a = (rnd() - 0.5) * 1.2 + (rnd() < 0.3 ? 1.57 : 0), l = 1.2 + rnd() * 2.2; k.log(rnd() < 0.3 ? 'pale' : 'bark', u - Math.cos(a) * l / 2, h, v - Math.sin(a) * l / 2, u + Math.cos(a) * l / 2, h + (rnd() - 0.5) * 0.5, v + Math.sin(a) * l / 2, 0.06 + rnd() * 0.1, { seg: 5 }); }
  k.collider(0, -0.3, 0, 15, 1.4, 2.6, 'wood');
  // the lodge mound
  for (let i = 0; i < 40; i++) { const a = rnd() * 6.283, r = rnd() * 2.2, l = 1 + rnd() * 1.4; const cx = 5 + Math.cos(a) * r, cz = -4.5 + Math.sin(a) * r; k.log('bark', cx, (2.2 - r) * 0.5 - 0.2, cz, cx + Math.cos(a + 1.5) * l, (2.2 - r) * 0.5 + rnd() * 0.3 - 0.4, cz + Math.sin(a + 1.5) * l, 0.07 + rnd() * 0.07, { seg: 5 }); }
  return k.finish(physics, 'beaverdam');
}

export function buildSites2(physics: Physics, lamps: Lamps, spinners: Spinner[]): THREE.Group {
  const g = new THREE.Group(); g.name = 'sites2';
  ANCHORS['npc:jory'] = { x: -146.6, y: 0, z: 209.6, ground: true };
  g.add(lookout(physics, lamps), sawmill(physics, lamps), watermill(physics, lamps, spinners), ashcloakCamp(physics, lamps), listeningStones(physics, lamps));
  const hide=HUNTERS_BLIND;
  g.add(blind(physics, lamps, hide.x, hide.z, hide.yaw), blind(physics, lamps, -146, 150, 0.6, false), blind(physics, lamps, -60, 52, -1.2));
  g.add(beaverDam(physics, WEIR.x, WEIR.z, WEIR.yaw, WEIR.y));
  // where tracks meet the river: east track below the mill, the ring road twice
  // (each track bridge runs from the track's own graded ground on one bank to the other, on its line)
  for (const c of crossings('east')) g.add(bridge(physics, lamps, c.a[0], c.a[1], c.b[0], c.b[1]));
  g.add(bridge(physics, lamps, -150.5, 187, -148.5, 207, 3.2, true));
  return g;
}

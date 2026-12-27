// The Drowned Court (STORY.md quest 12): the ones who held the sea before her, all still sitting. Six great seats round
// the palace floor, and on each a crowned figure twice a person's size, robes to the ground, head bowed, asleep or
// near it: hands on the arms, hair still moving with the water, coral grown on a shoulder. Grand and sad, never a corpse.
//
// Drawn into the palace's own site (sitesDeep.ts), so they cost triangles and no draw. The Pearl Warden is fought
// inside 11.4 m of the middle: nothing here stands nearer.
import * as THREE from 'three';
import { T, mixc } from '../geo.ts';
import type { Builder } from '../geo.ts';
import { glowc } from '../models/flora.ts';
import type { Site } from '../models/kit.ts';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const SEAT_R = 12.7, SIZE = 1.95;

interface Holder {
  robe: number; trim: number; cloak: number; skin: number; hair: number;
  /** head: nod forward, tilt to a side, turn */
  nod: number; tilt: number; turn: number;
  beard: number; long: number;
  /** what the hands do: both on the arms, one fallen in the lap, or one holding up the chin */
  hands: 'arms' | 'lap' | 'chin';
  coral: number; side: 1 | -1;
}
const COURT: readonly Holder[] = [
  { robe: 0x8a3a5a, trim: 0xe0b050, cloak: 0x5a2a58, skin: 0xa8c4c0, hair: 0xe8f0ec, nod: 0.5, tilt: 0.1, turn: 0.1, beard: 1, long: 0.4, hands: 'arms', coral: 0xff8a7a, side: 1 },
  { robe: 0x2f6f78, trim: 0xd8c070, cloak: 0x24486e, skin: 0xb4ccd0, hair: 0x7a8ab0, nod: 0.36, tilt: -0.3, turn: -0.2, beard: 0, long: 1, hands: 'chin', coral: 0xffb070, side: -1 },
  { robe: 0xd0705a, trim: 0xf0d890, cloak: 0x6a3450, skin: 0xa0b8b8, hair: 0xc8b8a0, nod: 0.62, tilt: 0.05, turn: 0, beard: 0.6, long: 0.5, hands: 'lap', coral: 0xf078a8, side: 1 },
  { robe: 0x4a4a92, trim: 0xe0b050, cloak: 0x33306a, skin: 0xb8d0cc, hair: 0xf4f4ff, nod: 0.42, tilt: 0.28, turn: 0.25, beard: 0, long: 1.2, hands: 'lap', coral: 0x7af0d8, side: -1 },
  { robe: 0x6a8a5a, trim: 0xe8d088, cloak: 0x3a5a50, skin: 0xa4bcb4, hair: 0x9aa890, nod: 0.55, tilt: -0.12, turn: -0.1, beard: 1.25, long: 0.3, hands: 'arms', coral: 0xff9a8a, side: -1 },
  { robe: 0xb06a78, trim: 0xf0d890, cloak: 0x7a3a5a, skin: 0xbcd0d4, hair: 0x5a5a80, nod: 0.3, tilt: 0.34, turn: 0.15, beard: 0, long: 0.8, hands: 'arms', coral: 0xffc070, side: 1 },
];

/** a sheet of cloth from a rule: u across -1..1, v along 0..1, in the figure's space */
function sheet(b: Builder, M: THREE.Matrix4, nu: number, nv: number, at: (u: number, v: number) => THREE.Vector3, color: (u: number, v: number) => THREE.Color | number): void {
  const p: THREE.Vector3[][] = [];
  for (let j = 0; j <= nv; j++) { p[j] = []; for (let i = 0; i <= nu; i++) p[j][i] = at((i / nu) * 2 - 1, j / nv).applyMatrix4(M); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) b.quad(p[j][i], p[j + 1][i], p[j + 1][i + 1], p[j][i + 1], color(((i + 0.5) / nu) * 2 - 1, (j + 0.5) / nv) as number);
}

const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** One of them, seated, facing +z with the seat's top at y 0.62 (units of a person; the caller scales). */
function holder(b: Builder, M: THREE.Matrix4, h: Holder, seed: number): void {
  const at = (x: number, y: number, z: number): THREE.Vector3 => V(x, y, z).applyMatrix4(M);
  const folds = (u: number, k: number): number => Math.sin(u * 8.5 + seed * 1.7) * 0.032 * k + Math.sin(u * 17 + seed) * 0.012 * k;
  // the robe: from the waist over the lap to the knees, and down to pool on the step
  const lap = (u: number, v: number): THREE.Vector3 => {
    const knees = 1 - 0.32 * Math.pow(Math.abs(Math.abs(u) - 0.52) / 0.52, 2); // two knees under one cloth
    if (v < 0.42) { const t = v / 0.42; return V(u * (0.27 + 0.13 * t), 0.86 - 0.03 * t + 0.07 * (knees - 0.7) * t - 0.2 * Math.pow(Math.abs(u), 4), 0.06 + t * 0.62); }
    const t = (v - 0.42) / 0.58; return V(u * (0.4 + 0.2 * t * t), 0.83 * (1 - t) + 0.02 + 0.06 * (knees - 0.7) * (1 - t) - 0.2 * Math.pow(Math.abs(u), 4) * (1 - t), 0.68 + 0.05 * Math.sin(t * 3) + 0.2 * t * t * t + folds(u, t * 1.6) + 0.05 * (knees - 0.7) * (1 - t));
  };
  sheet(b, M, 14, 12, lap, (u, v) => (v > 0.93 || Math.abs(u) > 0.93 ? h.trim : Math.abs(u) < 0.1 && v > 0.36 ? mixc(h.robe, h.trim, 0.55) : mixc(h.robe, v > 0.6 ? 0x000000 : 0xffffff, 0.1 * Math.abs(Math.sin(u * 8.5 + seed * 1.7)))));
  // the body, a little sunk into itself
  b.lathe([[0.27, 0.66], [0.285, 0.85], [0.3, 1.05], [0.345, 1.28], [0.33, 1.4], [0.2, 1.5], [0.1, 1.55], [0.095, 1.64]], 14, (p) => (p.distanceTo(at(0, 1.6, 0)) < 0.13 * SIZE ? h.skin : h.robe), M.clone().multiply(T(0, 0, -0.03, 0.07, 0, 0, 1, 1, 0.74)), { jitter: 0.02 });
  b.lathe([[0.3, 0.9], [0.325, 0.93], [0.325, 0.985], [0.3, 1.01]], 14, h.trim, M.clone().multiply(T(0, 0, -0.03, 0.07, 0, 0, 1, 1, 0.76)), { jitter: 0.02 });
  // a cloak from the shoulders, over the seat's arms and away at the sides
  for (const s of [1, -1]) sheet(b, M, 4, 9, (u, v) => { const w = (u + 1) / 2, y = 1.47 - v * 1.43; return V(s * (0.12 + w * 0.27 + smooth(0, 0.35, v) * (0.12 + 0.24 * w) + 0.05 * w * v), y - w * 0.09 * (1 - v), 0.17 - w * 0.3 + 0.16 * smooth(0, 0.4, v) * (1 - w) - 0.1 * v + folds(u * 0.6 + s, v)); }, (u, v) => (u < -0.5 || v > 0.92 ? h.trim : mixc(h.cloak, 0xffffff, 0.06 * (1 + Math.sin(u * 5 + v * 2)))));
  b.lathe([[0.17, 1.52], [0.33, 1.44], [0.41, 1.33], [0.39, 1.3], [0.3, 1.38]], 16, (p) => mixc(h.trim, 0xffffff, 0.12 * Math.sin(p.x * 9)), M.clone().multiply(T(0, 0.02, -0.03, 0.06, 0, 0, 1, 1, 0.8)), { jitter: 0.03 });
  // arms: sleeves wide at the wrist, long quiet hands
  for (const s of [1, -1]) {
    const how = h.hands === 'arms' || s !== h.side ? 'arms' : h.hands;
    const sh = at(s * 0.36, 1.33, 0), el = how === 'chin' ? at(s * 0.5, 0.98, 0.3) : at(s * 0.54, 0.99, 0.04), wr = how === 'arms' ? at(s * 0.53, 0.94, 0.42) : how === 'lap' ? at(s * 0.13, 0.94, 0.4) : at(s * 0.17, 1.44, 0.26);
    b.tube([sh, sh.clone().lerp(el, 0.55), el], 0.12 * SIZE, 0.11 * SIZE, 8, h.robe, { jitter: 0.03 }).tube([el, el.clone().lerp(wr, 0.5), wr], 0.1 * SIZE, 0.135 * SIZE, 8, h.robe, { jitter: 0.03 });
    b.ico(0.137 * SIZE, 1, h.trim, new THREE.Matrix4().makeTranslation(wr.x, wr.y, wr.z), { jitter: 0.02 });
    const d = wr.clone().sub(el).normalize(), pal = wr.clone().addScaledVector(d, 0.13 * SIZE);
    if (how === 'arms') pal.y -= 0.01 * SIZE;
    b.ico(0.075 * SIZE, 1, h.skin, new THREE.Matrix4().makeTranslation(pal.x, pal.y, pal.z), { jitter: 0.02 });
    for (let i = 0; i < 4; i++) { const f = pal.clone().add(V((i - 1.5) * 0.036, 0, 0).transformDirection(M).multiplyScalar(Math.abs(i - 1.5) * 0.036 * SIZE)); const tip = how === 'chin' ? f.clone().addScaledVector(V(-s * 0.5, 0.75, 0.1).transformDirection(M), 0.11 * SIZE) : f.clone().addScaledVector(d, 0.1 * SIZE).addScaledVector(V(0, -1, 0), 0.055 * SIZE); b.tube([f, f.clone().lerp(tip, 0.55).addScaledVector(V(0, 1, 0), 0.015 * SIZE), tip], 0.024 * SIZE, 0.015 * SIZE, 3, h.skin, { jitter: 0.02 }); }
  }
  // the head, bowed
  const H = M.clone().multiply(T(0, 1.6, 0.0, h.nod, h.turn, h.tilt)), hp = (x: number, y: number, z: number): THREE.Vector3 => V(x, y, z).applyMatrix4(H);
  b.ico(0.2, 2, h.skin, H.clone().multiply(T(0, 0.17, 0.035, 0, 0, 0, 0.86, 1.14, 0.98)), { jitter: 0.015 });
  b.cone(0.034, 0.13, 4, mixc(h.skin, 0xffffff, 0.2), H.clone().multiply(T(0, 0.1, 0.222, -0.12, 0.785, 0)), { jitter: 0 });
  for (const s of [1, -1]) {
    b.ico(0.05, 1, mixc(h.skin, 0x5a5a9a, 0.22), H.clone().multiply(T(s * 0.074, 0.165, 0.193, 0, s * 0.35, 0, 1.15, 0.62, 0.45)), { jitter: 0 }); // the hollow of a shut eye
    b.box(0.082, 0.011, 0.02, 0x3c3a5a, H.clone().multiply(T(s * 0.076, 0.148, 0.214, 0, s * 0.35, s * -0.1)), { jitter: 0 }); // its lashes
    b.box(0.085, 0.016, 0.02, h.hair, H.clone().multiply(T(s * 0.08, 0.232, 0.194, 0, s * 0.35, s * -0.2)), { jitter: 0 });
  }
  b.box(0.075, 0.012, 0.02, mixc(h.skin, 0x3a2a4a, 0.55), H.clone().multiply(T(0, 0.028, 0.212)), { jitter: 0 });
  // hair and beard: locks that the water lifts a little and lets fall
  const lock = (x: number, y: number, z: number, dx: number, dy: number, dz: number, L: number, r: number): void => { const w = Math.sin(seed * 3 + x * 9) * 0.06; b.tube([hp(x, y, z), hp(x + dx * 0.4 + w, y + dy * 0.35, z + dz * 0.4), hp(x + dx * 0.8 - w, y + dy * 0.72, z + dz * 0.8), hp(x + dx, y + dy, z + dz)].map((q, i) => (i ? q.add(V(0, 0.02 * i * L, 0)) : q)), r * SIZE, r * 0.18 * SIZE, 5, (p) => mixc(h.hair, 0xffffff, 0.08 + 0.1 * Math.sin(p.y * 6)), { jitter: 0.03 }); };
  b.ico(0.212, 2, h.hair, H.clone().multiply(T(0, 0.225, -0.028, -0.25, 0, 0, 0.94, 0.95, 0.97)), { jitter: 0.02 });
  for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 3.9; lock(Math.sin(a) * 0.17, 0.2, -Math.cos(a) * 0.15 - 0.02, Math.sin(a) * (0.16 + 0.05 * h.long), -0.3 - 0.4 * h.long, -0.05 - 0.14 * Math.cos(a), h.long, 0.062); }
  if (h.beard > 0) for (let i = 0; i < 5; i++) { const x = (i - 2) * 0.06; lock(x, 0.02 - Math.abs(x) * 0.1, 0.17 - Math.abs(x) * 0.5, x * 1.1, -0.42 * h.beard + Math.abs(x) * 1.2, 0.1, 0.6, 0.05); }
  // the band each of them wore: the Tide Crown's own shape, its three settings empty. It has gone on to the next.
  b.lathe([[0.2, 0.31], [0.222, 0.3], [0.228, 0.345], [0.215, 0.375], [0.198, 0.37]], 18, 0xc89a4a, H.clone().multiply(T(0, 0, -0.012, -0.1, 0, 0)), { jitter: 0.03 });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; b.cone(0.03, i % 2 ? 0.1 : 0.17, 4, i % 2 ? 0x8a6a48 : 0xd8a850, H.clone().multiply(T(0, 0, -0.012, -0.1, 0, 0)).multiply(T(Math.sin(a) * 0.212, 0.36, Math.cos(a) * 0.212, 0, a, 0))); }
  // the sea has begun to have them: coral on one shoulder, barnacles on the cloth, one small light
  const cs = at(-h.side * 0.36, 1.43, -0.02);
  for (let i = 0; i < 6; i++) { const a = i * 1.1 + seed, L = 0.17 + (i % 3) * 0.07, e = V(cs.x + Math.sin(a) * L * 0.65 * SIZE, cs.y + L * SIZE, cs.z + Math.cos(a) * L * 0.6 * SIZE); b.tube([cs, cs.clone().lerp(e, 0.5).add(V(0, 0.03, 0)), e], 0.036 * SIZE, 0.02 * SIZE, 5, h.coral, { jitter: 0.04 }).ico(0.034 * SIZE, 1, mixc(h.coral, 0xffffff, 0.45), T(e.x, e.y, e.z)); }
  for (let i = 0; i < 7; i++) { const u = Math.sin(i * 4.1 + seed) * 0.85, v = 0.5 + 0.45 * Math.abs(Math.sin(i * 2.7 + seed)), p = lap(u, v).applyMatrix4(M); b.cone(0.045 * SIZE, 0.05 * SIZE, 6, 0xe8dcd0, T(p.x, p.y - 0.01, p.z, 0.8, i, 0), { jitter: 0.05 }); }
}

/** The seat: a fan of fluted stone behind, arms like breaking waves, two steps. Origin on the floor, facing +z. */
function seat(b: Builder, M: THREE.Matrix4, i: number): void {
  const A = 0x9a8cd4, B = 0x7667b4, gold = 0xe0a83c, k = i % 3;
  b.box(3.5, 0.34, 3.4, B, M.clone().multiply(T(0, 0.17, 0.3)), { jitter: 0.03 }).box(2.9, 0.34, 2.7, A, M.clone().multiply(T(0, 0.5, 0.1)), { jitter: 0.03 });
  b.box(2.0, 0.62, 1.5, B, M.clone().multiply(T(0, 0.95, -0.1)), { jitter: 0.03 }).box(2.06, 0.09, 0.08, gold, M.clone().multiply(T(0, 1.2, 0.66)));
  for (let j = -3; j <= 3; j++) {
    const t = Math.abs(j), hh = (k === 0 ? 5.7 - t * 0.62 : k === 1 ? 4.7 + (t % 2) * 0.8 - t * 0.3 : 5.2 - t * t * 0.27), m = M.clone().multiply(T(j * 0.44, 0.6, -0.98 + t * 0.07, -0.07, 0, -j * 0.075));
    b.box(0.46, hh, 0.32, j % 2 ? A : B, m.clone().multiply(T(0, hh / 2, 0)), { jitter: 0.03 }).cone(0.31, 0.62, 4, j % 2 ? gold : A, m.clone().multiply(T(0, hh, 0, 0, 0.785, 0)), { jitter: 0.02 });
  }
  for (const s of [1, -1]) { b.box(0.44, 0.95, 1.7, A, M.clone().multiply(T(s * 1.12, 1.3, -0.05)), { jitter: 0.03 }).cyl(0.3, 0.3, 0.5, 12, gold, M.clone().multiply(T(s * 1.12 + 0.25, 1.78, 0.78, 0, 0, Math.PI / 2)), { jitter: 0.02 }).box(0.5, 0.13, 1.5, B, M.clone().multiply(T(s * 1.12, 1.8, -0.1)), { jitter: 0.03 }); }
}

/** where the i-th of them sits, round the middle of the floor: [x, z] */
export function courtSeat(i: number, cx: number, cz: number): [number, number] {
  const a = 0.785 + (i < 3 ? -1 : 1) * (0.77 + (i % 3) * 0.7); // (three a side of the apse; the way in, opposite it, stays open)
  return [cx + Math.sin(a) * SEAT_R, cz + Math.cos(a) * SEAT_R];
}

/** Seat them. `yaw(x, z)` turns a thing at x, z to the middle of the floor. */
export function drownedCourt(s: Site, cx: number, cz: number, y0: number, yaw: (x: number, z: number) => number): void {
  COURT.forEach((h, i) => {
    const [x, z] = courtSeat(i, cx, cz), M = T(x, y0 + 0.05, z, 0, yaw(x, z), 0);
    s.plain(() => { seat(s.b, M, i);
    // (the seat's top is 1.26 m over the floor; the figure's own is 0.62 of a person)
    holder(s.b, M.clone().multiply(T(0, 0.06, -0.22, 0, 0, 0, SIZE)), h, i + 1); });
    s.solid(2.9, 5, 2.5, M.clone().multiply(T(0, 2.5, -0.1)));
    // a pearl at each one's feet, left alight
    const p = V(-h.side * 1.25, 0.62, 1.55).applyMatrix4(M);
    s.b.lathe([[0.001, -0.2], [0.3, -0.18], [0.42, 0.02], [0.36, 0.05]], 10, 0xd8a84a, T(p.x, p.y, p.z)).ico(0.24, 2, glowc(0xffc87a, 0.4), T(p.x, p.y + 0.12, p.z), { jitter: 0 });
    const l = V(0, 3, 2.4).applyMatrix4(M); s.light(l.x, l.y, l.z, 0xffc880, 10, true);
  });
}

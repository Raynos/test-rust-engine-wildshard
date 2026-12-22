// Two places on the last road that were bare: the long dive down the Trench, and Maw's courtyard.
//
// The dive is 200 m of open water. A ship's great chain hangs down it beside the way to the palace, and every 28 m
// something is caught in it, each in its own colour, so there is always the next light below: floats, a rowing boat,
// a diving bell, a ship's wheel, a crowned stone head (the court's first herald), a bronze bell, and the anchor.
// (An unlit thing would be a black shape down there: each carries its own lamp.)
import * as THREE from 'three';
import { gullBanner, gullMark } from './gullMark.ts';
import { T, mixc } from '../geo.ts';
import { glowc } from '../models/flora.ts';
import { Site, WOOD } from '../models/kit.ts';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
/** the chain: down the shaft's north wall, clear of the dive line that winds round the middle and the riser on the east
 *  wall (world/currentLines.ts), and ending over the palace's colonnade; the heights of what hangs on it */
export const CHAIN = { x: 161, z: 148.5, top: -34, step: 28, foot: -212 };
const IRON = 0x5a6488, IRON_DK = 0x3e466a, BRONZE = 0xc8925a, CORAL = [0xff7a8a, 0xffb060, 0x7af0d0, 0xc08aff];

/** coral and weed grown on a thing at `m`: a few stubby fingers */
function grown(s: Site, m: THREE.Matrix4, n: number, r: number, seed: number): void {
  for (let i = 0; i < n; i++) { const a = i * 2.4 + seed, d = r * (0.4 + 0.6 * ((i * 0.618) % 1)), h = 0.5 + ((i * 0.37 + seed * 0.1) % 1) * 0.8; s.b.tube([V(Math.sin(a) * d, 0, Math.cos(a) * d), V(Math.sin(a) * d * 1.1, h * 0.6, Math.cos(a) * d * 1.1), V(Math.sin(a) * d * 1.35, h, Math.cos(a) * d * 1.35)].map((p) => p.applyMatrix4(m)), 0.13, 0.07, 5, CORAL[(i + seed) % 4]); }
}

/** `stair`: with the kings and crowns round the wall (the test looks at the chain and at them apart) */
export function trenchDescent(stair = true): Site {
  const s = new Site('descent', 411), { x, z, top, step, foot } = CHAIN;
  // the links: every other one turned; bold enough to follow by eye from 40 m
  const n = Math.floor((top - foot - 11.5) / 2.3);
  for (let i = 0; i < n; i++) {
    const y = top - i * 2.3 - 1, sw = Math.sin(i * 0.21) * 0.7, m = T(x + sw, y, z + Math.cos(i * 0.17) * 0.7, 0, i % 2 ? Math.PI / 2 : 0.1, 0), pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 5; k++) { const a = (k / 5) * 6.283; pts.push(V(Math.cos(a) * 0.62, Math.sin(a) * 1.45, 0).applyMatrix4(m)); }
    s.b.tube(pts, 0.21, 0.21, 4, i % 5 === 3 ? 0x6a8a8a : i % 2 ? IRON : IRON_DK, { jitter: 0.05 });
    s.solid(1.3, 2.3, 1.3, T(x + sw, y, z + Math.cos(i * 0.17) * 0.7));
  }
  const at = (k: number, ox: number, oz: number, ry = 0, rx = 0, rz = 0): THREE.Matrix4 => T(x + ox, top - k * step, z + oz, rx, ry, rz);
  const lamp = (m: THREE.Matrix4, c: number, r: number, reach: number): void => { s.b.ico(r, 2, glowc(c, 0.7), m, { jitter: 0 }); const p = V(0, 0, 0).applyMatrix4(m); s.light(p.x, p.y, p.z, c, reach, true); };

  // 0: glass floats in a net
  for (const [dx, dy, dz, r, c] of [[0, 1.4, 0, 1.5, 0x4ad0c0], [2.1, 0.3, 0.6, 1.1, 0x6ab8f0], [-1.7, 0.1, 1.0, 1.2, 0x8ae0a0], [0.4, -0.5, -1.7, 1.0, 0xf0c070]] as const) {
    const m = at(0, dx, dz).multiply(T(0, dy, 0));
    s.b.ico(r, 2, c, m, { jitter: 0.02 }); s.solid(r * 1.5, r * 1.5, r * 1.5, m);
    for (let k = 0; k < 3; k++) { const q: THREE.Vector3[] = []; for (let i = 0; i <= 8; i++) { const a = (i / 8) * 6.283; q.push(V(Math.cos(a) * r * 1.03, Math.sin(a) * r * 1.03, 0).applyMatrix4(m.clone().multiply(T(0, 0, 0, k === 2 ? Math.PI / 2 : 0, k * 1.57, 0)))); } s.b.tube(q, 0.05, 0.05, 3, WOOD.rope); }
  }
  lamp(at(0, 0.4, 0.4).multiply(T(0, -1.6, 0)), 0xffd890, 0.4, 22);

  // 1: a rowing boat, caught by its painter, its lantern still in it
  { const m = at(1, 3.0, 0.4, 0.7, 0.32, 0.4), L = 5.4, st = 7, sec: THREE.Vector3[][] = [];
    for (let i = 0; i <= st; i++) { const t = i / st, w = 1.15 * Math.pow(Math.sin(Math.PI * (0.12 + t * 0.86)), 0.6), zz = (t - 0.5) * L, lift = Math.pow(Math.abs(t - 0.5) * 2, 3) * 0.5; sec.push([V(-w, 0.7 + lift, zz), V(-w * 0.8, 0.12 + lift, zz), V(0, -0.2 + lift, zz), V(w * 0.8, 0.12 + lift, zz), V(w, 0.7 + lift, zz)].map((p) => p.applyMatrix4(m))); }
    for (let i = 0; i < st; i++) for (let k = 0; k < 4; k++) s.b.quad(sec[i][k], sec[i + 1][k], sec[i + 1][k + 1], sec[i][k + 1], k === 0 || k === 3 ? 0xe0584a : 0x9a7048, true);
    for (const zz of [-1.2, 0.5]) s.b.box(1.9, 0.09, 0.4, WOOD.pale, m.clone().multiply(T(0, 0.45, zz)));
    s.solid(2.3, 0.9, 5.2, m.clone().multiply(T(0, 0.3, 0)));
    s.b.tube([V(0, 1.1, -2.7).applyMatrix4(m), V(x + 1.2, top - step + 2, z), V(x, top - step + 3, z)], 0.07, 0.07, 5, WOOD.rope);
    lamp(m.clone().multiply(T(0, 0.95, 1.2)), 0xffc070, 0.34, 22); }

  // 2: a diving bell, one window lit
  { const m = at(2, -2.9, 1.2, 0.8, 0.05, -0.1);
    s.b.lathe([[1.7, -1.7], [1.85, -1.5], [1.75, -1.2], [1.6, 0.2], [1.25, 1.2], [0.6, 1.75], [0.2, 1.85], [0.001, 1.86]], 16, (p) => mixc(BRONZE, 0x3f9a8a, 0.35 + 0.35 * Math.sin(p.y * 2.1 + p.x)), m, { jitter: 0.03 });
    for (const y of [-1.1, 0.35]) s.b.lathe([[1.78 - (y + 1.1) * 0.12, -0.1], [1.88 - (y + 1.1) * 0.12, 0], [1.78 - (y + 1.1) * 0.12, 0.1]], 16, 0x8a5a3a, m.clone().multiply(T(0, y, 0)));
    for (const a of [0.8, 2.9, 5.0]) { const w = m.clone().multiply(T(Math.sin(a) * 1.6, -0.35, Math.cos(a) * 1.6, Math.PI / 2, 0, 0)).multiply(new THREE.Matrix4().makeRotationZ(-a)); s.b.cyl(0.52, 0.52, 0.2, 12, 0x8a5a3a, w).cyl(0.38, 0.38, 0.26, 12, glowc(0xffe0a0, 0.6), w); }
    s.solidCyl(1.75, 3.6, m.clone().multiply(T(0, -1.7, 0)), 8);
    s.b.tube([V(0, 1.8, 0).applyMatrix4(m), V(x, top - step * 2 + 3.4, z)], 0.1, 0.1, 5, IRON);
    const p = V(0, -0.3, 2.6).applyMatrix4(m); s.light(p.x, p.y, p.z, 0xffd890, 20, true); }

  // 3: a ship's wheel, turning for nobody
  { const m = at(3, 2.6, -0.4, -0.35, 0.12, 0.25);
    const ring = (r: number, w: number, c: number): void => { const q: THREE.Vector3[] = []; for (let i = 0; i <= 20; i++) { const a = (i / 20) * 6.283; q.push(V(Math.cos(a) * r, Math.sin(a) * r, 0).applyMatrix4(m)); } s.b.tube(q, w, w, 6, c); };
    ring(2.0, 0.17, 0xb07a48); ring(1.55, 0.09, 0xf0c060);
    for (let i = 0; i < 8; i++) s.b.box(0.17, 5.2, 0.17, WOOD.a, m.clone().multiply(T(0, 0, 0, 0, 0, (i / 8) * Math.PI)));
    s.solid(4.2, 4.2, 0.5, m);
    lamp(m.clone().multiply(T(0, 0, 0.15)), 0x7af0e0, 0.46, 22); }

  // 4: the first of them: a crowned stone head, asleep, bound in the chain
  { const m = at(4, -3.2, -0.6, 0.42, 0.24, -0.16), S = 0x8f86c4, D = 0x6c62a4;
    s.b.ico(2.1, 2, S, m.clone().multiply(T(0, 0, 0, 0, 0, 0, 0.84, 1.14, 0.94)), { jitter: 0.03 });
    s.b.cone(0.36, 1.35, 4, S, m.clone().multiply(T(0, -0.75, 1.9, -0.12, 0.785, 0))).box(0.9, 0.12, 0.3, D, m.clone().multiply(T(0, -1.35, 1.72, 0.2, 0, 0)));
    for (const q of [1, -1]) s.b.box(0.95, 0.13, 0.3, D, m.clone().multiply(T(q * 0.72, 0.02, 1.7, 0, q * 0.36, q * -0.1))).box(1.0, 0.2, 0.34, S, m.clone().multiply(T(q * 0.74, 0.55, 1.68, 0, q * 0.36, q * -0.18)));
    s.b.lathe([[1.82, 1.25], [1.98, 1.2], [1.95, 1.65], [1.78, 1.6]], 16, 0xe0a83c, m);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; s.b.cone(0.3, i % 2 ? 0.8 : 1.4, 4, 0xe0a83c, m.clone().multiply(T(Math.sin(a) * 1.86, 1.6, Math.cos(a) * 1.86, 0, a, 0))); }
    s.solid(3.4, 5, 3.5, m.clone().multiply(T(0, 0.2, 0)));
    grown(s, m.clone().multiply(T(-1.2, 1.5, -0.8)), 6, 0.6, 2);
    const p = V(0, -0.4, 4).applyMatrix4(m); s.light(p.x, p.y, p.z, 0xc8a0ff, 22, false); lamp(m.clone().multiply(T(1.5, -2.6, 1.6)), 0xd8a8ff, 0.32, 14); }

  // 5: a bronze bell with a garden on it
  { const m = at(5, 2.7, 0.8, 0.3, 0.1, 0.3);
    s.b.lathe([[1.65, -1.6], [1.5, -1.35], [1.15, -0.4], [0.95, 0.7], [0.6, 1.25], [0.001, 1.4]], 14, (p) => mixc(BRONZE, 0x5ab0a0, 0.25 + 0.25 * Math.sin(p.x * 3)), m, { jitter: 0.03 });
    s.solidCyl(1.4, 3, m.clone().multiply(T(0, -1.6, 0)), 8); grown(s, m.clone().multiply(T(0, 1.05, 0)), 8, 0.8, 1);
    s.b.tube([V(0, 1.4, 0).applyMatrix4(m), V(x, top - step * 5 + 3, z)], 0.1, 0.1, 5, IRON);
    lamp(m.clone().multiply(T(0, -1.7, 0)), 0xff9ad0, 0.42, 22); }

  // the end of it: the anchor, that never found the bottom, hung over the palace
  { const m = T(x, foot, z, 0.06, 0.2, 0.1);
    s.b.cyl(0.45, 0.6, 11, 8, IRON, m, { jitter: 0.05 }).box(6.4, 0.7, 0.7, WOOD.dark, m.clone().multiply(T(0, 9.2, 0)));
    for (const q of [1, -1]) { s.b.tube([V(0, 0.8, 0), V(q * 2.4, 1.1, 0), V(q * 3.9, 3.4, 0)].map((p) => p.applyMatrix4(m)), 0.62, 0.42, 7, IRON); s.b.cone(0.95, 2.1, 4, IRON, m.clone().multiply(T(q * 3.9, 3.0, 0, 0, 0, q * -0.25))); s.solid(3.4, 3, 1.2, m.clone().multiply(T(q * 2.2, 1.8, 0))); }
    s.solidCyl(0.7, 11, m, 6); grown(s, m.clone().multiply(T(0, 9.5, 0)), 7, 1.8, 3);
    lamp(m.clone().multiply(T(0, 6.4, 0.9)), 0xffd8f0, 0.5, 26); }
  if (stair) kingsStair(s);
  return s;
}

// ---- the kings' stair: what stands round the way down, so there is always something of theirs beside you. Every 40 m or
// so a crown of stone as wide as the shaft, that you fall through, and between two crowns a king as tall as a mast with
// his back to the wall, his light in his hands; half way, the spine of the thing they hunted, wound round the wall.
/** the middle of the shaft, the line the way down winds round */
export const SHAFT = { x: 166, z: 166 };
// (paler than the palace's: the water takes half of it, and no sun comes down here)
const S1 = 0xe2daff, S2 = 0xb0a4ec, S3 = 0x8074c4, GOLD = 0xffd468;
const on = (b: number, r: number, y: number, ry = 0): THREE.Matrix4 => T(SHAFT.x + Math.sin(b) * r, y, SHAFT.z + Math.cos(b) * r, 0, b + Math.PI + ry, 0);
/** the crowns: height, the colour of their lights */
export const CROWNS: readonly [number, number][] = [[-62, 0xffb070], [-97, 0x6af0d8], [-141, 0xff8ab0], [-177, 0xb89aff], [-206, 0xffd070]];
/** the kings: bearing (0 is south, on toward the east), foot, what he holds, the colour of it */
export const KINGS: readonly [number, number, 'sword' | 'bowl' | 'trident', number][] = [[0.2, -89, 'bowl', 0xffc070], [2.5, -124, 'sword', 0x6af0d8], [5.5, -171, 'trident', 0xff9ac0], [0.35, -201, 'sword', 0xc8a0ff]];

/** the bearing of the Palace Riser (152, 158) from the middle of the shaft: its column runs right through the ring */
const RISER_AT = Math.atan2(152 - SHAFT.x, 158 - SHAFT.z) + Math.PI * 2;

/** a crown of stone round the shaft, open on the east where the current goes up, and on the west where the Palace Riser does */
function crown(s: Site, y: number, c: number, k: number): void {
  const R = 15.6, N = 18;
  for (let i = 0; i < N; i++) {
    const a = (i + 0.5) / N * 6.283; if ((a > 0.95 && a < 1.95) || Math.abs(a - RISER_AT) < 0.35) continue;
    const m = on(a, R, y + Math.sin(i * 2.7 + k) * 0.18), hi = i % 3 === 1, w = (6.283 * R) / N;
    s.b.box(w * 0.97, 1.7, 1.9, i % 2 ? S1 : S2, m, { jitter: 0.05 }).box(w * 0.985, 0.34, 2.15, GOLD, m.clone().multiply(T(0, 0.95, 0)), { jitter: 0.04 }).box(w * 0.98, 0.3, 2.1, S3, m.clone().multiply(T(0, -0.9, 0)), { jitter: 0.04 });
    s.solid(w, 2, 1.9, m);
    s.b.cone(hi ? 1.25 : 0.8, hi ? 4.6 : 2.2, 4, hi ? S1 : GOLD, m.clone().multiply(T(0, 1.1, 0, 0, 0.785, 0)), { jitter: 0.04 });
    if (hi) s.b.octa(0.5, glowc(c, 0.55), m.clone().multiply(T(0, 0.05, 1.05, 0, 0, 0, 1, 1.35, 0.7)), { jitter: 0 }).octa(0.42, glowc(c, 0.55), m.clone().multiply(T(0, 6.1, 0)), { jitter: 0 }).box(1.7, 1.9, 0.2, GOLD, m.clone().multiply(T(0, 0.05, 0.93, 0, 0, 0.785, 0.62, 0.62, 1)));
    else if (i % 3 === 0) grown(s, m.clone().multiply(T(0.6, 0.95, -0.2)), 3, 0.5, i + k);
    // struts to the wall, so it is held by something
    if (i % 3 === 2) s.b.tube([V(0, -0.6, -0.8).applyMatrix4(m), V(0, -2.4, -4).applyMatrix4(m), V(0, -6.5, -8.4).applyMatrix4(m)], 0.7, 1.1, 6, S3, { jitter: 0.05 });
  }
  for (const a of [0.1, 2.5, 3.6, 5.2]) { const p = V(0, 1, 2.5).applyMatrix4(on(a, R, y)); s.light(p.x, p.y, p.z, c, 13, a < 1); }
}

/** a king of stone, sixteen metres from hem to crown, facing +z */
function king(s: Site, M: THREE.Matrix4, holds: 'sword' | 'bowl' | 'trident', c: number, seed: number): void {
  const b = s.b, at = (x: number, y: number, z: number): THREE.Vector3 => V(x, y, z).applyMatrix4(M), m = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 => M.clone().multiply(T(x, y, z, rx, ry, rz, sx, sy, sz));
  const inv = M.clone().invert(), q = new THREE.Vector3();
  // the bracket he stands on, stepped back into the wall
  for (const [w, y, d] of [[7.4, -0.5, 6.4], [6.2, -1.7, 5.4], [4.6, -3, 4.2], [2.8, -4.4, 3]] as const) b.box(w, y === -0.5 ? 1 : 1.3, d, y === -0.5 ? S1 : y > -2 ? S2 : S3, m(0, y, -(6.4 - d) / 2 - 0.4), { jitter: 0.05 });
  b.box(7.6, 0.3, 6.6, GOLD, m(0, -0.12, -0.4), { jitter: 0.04 });
  // the robe: cut in deep folds, by strips of light and dark stone
  const fold = (p: THREE.Vector3): THREE.Color => { q.copy(p).applyMatrix4(inv); const a = Math.atan2(q.x, q.z); return mixc(Math.sin(a * 9 + q.y * 0.12 + seed) > 0 ? S1 : S2, S3, q.y < 1 ? 0.3 : 0); };
  b.lathe([[2.95, 0], [2.6, 1.2], [2.2, 4.4], [1.95, 7.4], [2.05, 8]], 18, fold, m(0, 0, 0, 0, 0, 0, 1, 1, 0.8), { jitter: 0.02 });
  b.box(1.1, 7, 0.3, S1, m(0, 3.9, 1.98, -0.1)).box(1.2, 0.36, 0.34, GOLD, m(0, 0.7, 2.26, -0.1)); // the band down the front
  b.lathe([[2.08, 7.7], [2.22, 7.8], [2.22, 8.3], [2.08, 8.4]], 18, GOLD, m(0, 0, 0, 0, 0, 0, 1, 1, 0.8), { jitter: 0.03 });
  b.lathe([[2.0, 8.2], [2.35, 10], [2.7, 11.3], [2.3, 12.1], [0.95, 12.5], [0.85, 13.1]], 14, S1, m(0, 0, 0, 0, 0, 0, 1, 1, 0.74), { jitter: 0.03 });
  // the cloak, down to the wall behind him
  for (const e of [1, -1]) b.box(1.5, 12.2, 2.4, S3, m(e * 2.35, 6, -1.7, 0, e * 0.25, e * -0.04), { jitter: 0.05 }).box(0.3, 12.2, 0.3, GOLD, m(e * 2.95, 6, -0.5, 0, 0, e * -0.05));
  b.lathe([[1.4, 12.3], [2.75, 11.7], [3.1, 11.1], [2.9, 10.7], [2.2, 11.3]], 14, GOLD, m(0, 0.15, -0.1, 0.05, 0, 0, 1, 1, 0.78), { jitter: 0.04 });
  // arms and hands
  const hy = holds === 'bowl' ? 9.3 : 7.9;
  for (const e of [1, -1]) {
    const side = holds === 'trident' && e < 0, el = at(e * 3.1, 8.9, 0.7), w = side ? at(-2.5, 7.0, 2.1) : holds === 'trident' ? at(2.7, 10.4, 2.4) : at(e * 0.85, hy, 2.9);
    b.tube([at(e * 2.4, 11.2, 0), el.clone().lerp(at(e * 2.8, 10.2, 0.2), 0.5), el], 0.95, 0.85, 8, S2, { jitter: 0.04 }).tube([el, el.clone().lerp(w, 0.55), w], 0.85, 1.05, 8, S1, { jitter: 0.04 });
    b.ico(0.62, 1, S1, T(w.x, w.y, w.z), { jitter: 0.03 });
  }
  if (holds === 'bowl') { b.lathe([[0.3, -0.9], [1.1, -0.6], [1.75, 0.3], [1.6, 0.4], [0.9, 0]], 12, GOLD, m(0, hy + 0.5, 3.1), { jitter: 0.03 }); b.ico(1.0, 2, glowc(c, 0.5), m(0, hy + 1.1, 3.1), { jitter: 0 }); }
  else if (holds === 'sword') { b.box(1.05, 7.4, 0.28, S1, m(0, 4, 3.05)).box(0.3, 6.6, 0.36, glowc(c, 0.45), m(0, 4.2, 3.05), { jitter: 0 }).cone(0.74, 0.9, 4, S1, m(0, 0.35, 3.05, Math.PI, 0.785, 0, 1, 1, 0.4)).box(3.4, 0.5, 0.6, GOLD, m(0, 7.5, 3.05)).cyl(0.24, 0.24, 1.4, 8, S3, m(0, 7.8, 3.05)).ico(0.45, 1, GOLD, m(0, 9.4, 3.05)); }
  else { b.cyl(0.24, 0.28, 15.5, 8, GOLD, m(2.7, 0, 2.5)); for (const [x, h] of [[-1, 2.6], [0, 3.5], [1, 2.6]] as const) b.cone(0.32, h, 4, glowc(c, 0.4), m(2.7 + x, 15.6, 2.5), { jitter: 0 }); b.box(2.5, 0.42, 0.42, GOLD, m(2.7, 15.5, 2.5)); }
  // the head, bowed to whoever goes down past him
  const H = M.clone().multiply(T(0, 13, 0.25, 0.24, 0, 0)), h = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 => H.clone().multiply(T(x, y, z, rx, ry, rz, sx, sy, sz));
  b.ico(1.3, 2, S1, h(0, 1.1, 0, 0, 0, 0, 0.88, 1.12, 0.96), { jitter: 0.02 }).cone(0.26, 0.95, 4, S1, h(0, 0.62, 1.2, -0.12, 0.785, 0));
  for (const e of [1, -1]) b.box(0.78, 0.24, 0.4, S1, h(e * 0.5, 1.52, 1.06, 0, e * 0.35, e * -0.16)).box(0.56, 0.1, 0.12, glowc(c, 0.3), h(e * 0.5, 1.14, 1.17, 0, e * 0.35, e * -0.08), { jitter: 0 });
  for (let i = -2; i <= 2; i++) b.cone(0.4, 2.6 - Math.abs(i) * 0.5, 5, i % 2 ? S2 : S1, h(i * 0.42, 0.45, 0.85 - Math.abs(i) * 0.2, Math.PI - 0.16, 0, i * 0.06), { jitter: 0.03 });
  b.lathe([[1.2, 1.75], [1.38, 1.7], [1.42, 2.3], [1.24, 2.35]], 14, GOLD, h(0, 0, -0.05), { jitter: 0.03 });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; b.cone(0.3, i % 2 ? 0.85 : 1.6, 4, GOLD, h(Math.sin(a) * 1.3, 2.25, Math.cos(a) * 1.3 - 0.05, 0, a, 0)); }
  b.octa(0.3, glowc(c, 0.6), h(0, 2.02, 1.4, 0, 0, 0, 1, 1.3, 0.6), { jitter: 0 });
  grown(s, m(-2.3, 12, -0.2), 5, 0.5, seed); grown(s, m(2.6, 0.1, 1.8), 4, 0.7, seed + 3);
  s.solid(6, 15, 4, m(0, 7.5, -0.6)); s.solid(7.4, 1.2, 6.4, m(0, -0.5, -0.4));
  const p = at(0, 9, 6); s.light(p.x, p.y, p.z, c, 24, true);
}

/** the spine of the great eel the kings hunted, wound a half turn round the wall, its ribs still holding the shaft */
function spine(s: Site): void {
  const N = 21, B0 = 3.75, B1 = 6.5, Y0 = -103, Y1 = -133, bone = 0xe6dcc8, old = 0xb8a8a8;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), a = B0 + (B1 - B0) * t, R = 19.6, y = Y0 + (Y1 - Y0) * t + Math.sin(i * 0.7) * 0.5, k = 1.15 - 0.55 * t, m = on(a, R, y, 0).multiply(T(0, 0, 0, 0, 0, 0.5));
    s.b.cyl(0.95 * k, 0.8 * k, 1.9, 8, i % 2 ? bone : old, m.clone().multiply(T(-0.95, 0, 0, 0, 0, -Math.PI / 2)), { jitter: 0.05 }).cone(0.5 * k, 2.1 * k, 4, bone, m.clone().multiply(T(0, 0.6 * k, -0.2, -0.3, 0.785, 0)), { jitter: 0.04 });
    if (i % 2 === 0 && i < N - 3) for (const e of [1, -1]) { const L = 4.6 * k; s.b.tube([V(0, e * 0.5, 0.3), V(0, e * L * 0.62, L * 0.36), V(0, e * L * 0.86, L * 0.8), V(0, e * L * 0.7, L * 1.12)].map((p) => p.applyMatrix4(m)), 0.36 * k, 0.12, 5, bone, { jitter: 0.04 }); }
    if (i % 4 === 1) s.b.ico(0.42, 1, glowc(0x7af0ff, 0.5), m.clone().multiply(T(0, 1.2, 0.9)), { jitter: 0 });
    if (i % 5 === 2) { const p = V(0, 0, 3).applyMatrix4(m); s.light(p.x, p.y, p.z, 0x7af0ff, 12, false); }
    s.solid(2.8, 2, 2, m);
  }
  // the skull, jaws apart, at the low end's other end: the first thing of it you meet
  const m = on(B0 - 0.27, 18.8, Y0 + 1.2).multiply(T(0, 0, 0, 0.1, -0.5, 0.1));
  s.b.ico(2.5, 2, bone, m.clone().multiply(T(0, 0.6, 0, 0, 0, 0, 0.92, 0.72, 1.25)), { jitter: 0.03 }).box(2.6, 0.8, 3.4, bone, m.clone().multiply(T(0, 0, 2.4, 0.06)), { jitter: 0.04 }).box(2.3, 0.5, 4.2, old, m.clone().multiply(T(0, -1.7, 2.0, 0.42)), { jitter: 0.04 });
  for (const e of [1, -1]) { s.b.ico(0.72, 1, 0x1c1a38, m.clone().multiply(T(e * 1.75, 1.0, 1.4))).ico(0.34, 1, glowc(0x7af0ff, 0.6), m.clone().multiply(T(e * 1.95, 1.0, 1.85)), { jitter: 0 }); for (let i = 0; i < 4; i++) s.b.cone(0.22, 1.0, 4, bone, m.clone().multiply(T(e * 1.1, -0.35, 1.5 + i * 0.75, Math.PI))).cone(0.18, 0.8, 4, bone, m.clone().multiply(T(e * 0.95, -1.75 - i * 0.28, 1.4 + i * 0.75))); }
  s.solid(4.4, 3.4, 6, m.clone().multiply(T(0, 0, 0.8)));
}

/** The light of the crowns and the kings on their own stone. (The lamp map holds one height for each spot of ground, and
 *  here nine lamps hang over one another: all but the lowest came out unlit.) It wakes as a diver comes near (`uDiver`). */
export const SHAFT_U = { uDiver: { value: 0 } };
export function shaftGlow(): { uniforms: Record<string, THREE.IUniform>; fragPars: string; fragColor: string } {
  const lamps = [...CROWNS.map(([y, c]) => [y + 1, c, 26]), ...KINGS.map(([, y, , c]) => [y + 9.5, c, 62])], v = (c: number): string => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(3)}, ${k.g.toFixed(3)}, ${k.b.toFixed(3)})`; };
  return {
    uniforms: { ...SHAFT_U }, fragPars: 'uniform float uDiver;',
    fragColor: /* glsl */ `{
      vec3 sl = vec3(0.0);
      ${lamps.map(([y, c, w]) => `sl += ${v(c)} * exp(-(vWPos.y - (${y.toFixed(1)})) * (vWPos.y - (${y.toFixed(1)})) / ${w.toFixed(1)});`).join('\n      ')}
      vec3 sn = normalize(cross(dFdx(vWPos), dFdy(vWPos))); sn *= sign(dot(sn, cameraPosition - vWPos));
      float sf = dot(sn, normalize(vec3(${SHAFT.x.toFixed(1)} - vWPos.x, 1.5, ${SHAFT.z.toFixed(1)} - vWPos.z)));
      float sw = 0.35 + 0.65 * smoothstep(-44.0, -20.0, vWPos.y - uDiver) * (1.0 - smoothstep(22.0, 40.0, vWPos.y - uDiver));
      totalEmissiveRadiance += min(diffuseColor.rgb, vec3(1.0)) * sl * sw * (0.1 + 0.26 * smoothstep(0.1, 0.2, sf) + 0.2 * smoothstep(0.72, 0.78, sf));
    }
`,
  };
}

/** all of it, in the chain's own site: one draw */
export function kingsStair(s: Site): void {
  s.plain(() => { CROWNS.forEach(([y, c], k) => crown(s, y, c, k)); KINGS.forEach(([b, y, h, c], k) => king(s, on(b, 20.2, y), h, c, k + 1)); spine(s); });
}

/** Maw's courtyard, laid into the keep's own site: what a crew that never leaves does with a yard. The middle, where he
 *  is fought, takes only paint; everything solid is out by the wall. `cx`, `cz`: the yard's middle; `y0` its floor. */
export function mawsCourtyard(s: Site, cx: number, cz: number, y0: number): void {
  const P = (a: number, r: number, y = 0): THREE.Vector3 => V(cx + Math.sin(a) * r, y0 + y, cz + Math.cos(a) * r), M = (a: number, r: number): THREE.Matrix4 => T(cx + Math.sin(a) * r, y0, cz + Math.cos(a) * r, 0, a + Math.PI, 0);
  // painted on the flags: a ring with its gaps, and the crew's mark in the middle of it (paint: a thumb over the stone, each coat clear of the last, or they flicker)
  s.plain(() => {
    for (let i = 0; i < 9; i++) { const n = 6, g = new THREE.RingGeometry(9.3 + 0.08 * (i % 3), 9.95 - 0.1 * (i % 2), n, 1, (i / 9) * 6.283 + 0.05 * (i % 2), 0.52 + 0.06 * (i % 3)); g.rotateX(-Math.PI / 2); s.b.add(g, 0xc84a4a, T(cx, y0 + 0.05, cz), { jitter: 0.03 }); }
    gullMark(s, T(cx, y0 + 0.05, cz, -Math.PI / 2, 0, 0), 0.016, true);
  });
  // pennants and green lamps on lines from tower to tower, over everybody's head
  const flags = [0xc84a4a, 0xe8dcc8, 0x3aa89a, 0xf0a840];
  for (let k = 0; k < 4; k++) {
    const a = P((k * 3 + 2) * 0.5236, 18, 10.6), c = P((k * 3 + 5) * 0.5236, 18, 10.6), N = 12, on = (t: number): THREE.Vector3 => a.clone().lerp(c, t).setY(a.y - 2.2 * Math.sin(Math.PI * t));
    s.rope(a, c, 2.2, 0.04);
    for (let i = 1; i < N; i++) { const p = on(i / N), q = on((i + 0.6) / N), mid = p.clone().lerp(q, 0.5).setY(p.y - 1.15); s.b.quad(p, mid, mid, q, flags[(i + k) % 4], true); }
    const l = on(0.5); s.b.octa(0.36, glowc(0x6af0b0, 0.7), T(l.x, l.y - 0.7, l.z, 0, 0, 0, 1, 1.5, 1), { jitter: 0 }); s.light(l.x, l.y - 1, l.z, 0x6af0b0, 12, true);
  }
  // the long table, mid-feast
  { const m = M(4.85, 16.4);
    s.box(4.4, 0.16, 1.2, WOOD.a, m.clone().multiply(T(0, 0.92, 0))); for (const q of [1, -1]) { s.box(0.2, 0.9, 1.0, WOOD.dark, m.clone().multiply(T(q * 1.8, 0.45, 0))); s.box(4.0, 0.12, 0.36, WOOD.b, m.clone().multiply(T(0, 0.48, q * 1.05))); }
    for (let i = 0; i < 6; i++) s.b.cyl(0.12, 0.09, 0.26, 7, i % 2 ? 0xf0c050 : 0xc8d0e0, m.clone().multiply(T(-1.9 + i * 0.75, 1.0, (i % 2 ? 0.3 : -0.32)))); 
    s.b.ico(0.36, 1, 0xd87a4a, m.clone().multiply(T(0.1, 1.2, 0, 0, 0.4, 0, 1.5, 0.7, 1))).cyl(0.5, 0.45, 0.06, 10, 0xc8d0e0, m.clone().multiply(T(0.1, 1.0, 0))); for (const q of [-1.3, 1.45]) s.b.cyl(0.05, 0.06, 0.3, 6, 0xf4ecd8, m.clone().multiply(T(q, 1.0, 0))).octa(0.07, glowc(0xffc060, 1), m.clone().multiply(T(q, 1.38, 0, 0, 0, 0, 1, 1.7, 1)), { jitter: 0 }); }
  // the hoard: everything they ever took and cannot spend
  { const m = M(0.66, 16.6);
    s.plain(() => { s.b.lathe([[2.4, 0], [1.9, 0.5], [1.1, 1.05], [0.4, 1.4], [0.001, 1.45]], 11, (p) => mixc(0xf6bc3c, 0xffe48a, 0.5 + 0.5 * Math.sin(p.x * 7 + p.z * 5)), m, { jitter: 0.08, wobble: 0.1 }); for (let i = 0; i < 22; i++) { const a = i * 2.4, r = 1.2 + ((i * 0.618) % 1) * 1.7; s.b.cyl(0.13, 0.13, 0.04, 8, i % 3 ? 0xffd45a : 0xf0a83a, m.clone().multiply(T(Math.sin(a) * r, Math.max(0.03, 1.12 - r * 0.46), Math.cos(a) * r, 0.5 * Math.sin(i), 0, 0.5 * Math.cos(i)))); } });
    s.solidCyl(1.9, 0.9, m, 9); s.chest(m.clone().multiply(T(0.7, 0.75, 0.5, 0.2, 0.4, 0.12)), true); s.b.octa(0.26, 0xff5a7a, m.clone().multiply(T(-0.7, 1.2, 0.5))).octa(0.22, 0x5ad0ff, m.clone().multiply(T(-1.2, 0.85, 0.9))).octa(0.2, 0x7af090, m.clone().multiply(T(0.1, 1.55, -0.1)));
    const p = V(0, 2.4, 1.6).applyMatrix4(m); s.light(p.x, p.y, p.z, 0xffd070, 9, true); }
  // harpoons, stood ready
  s.rack(M(5.92, 17));
  // red banners down the curtain wall, a white grin on each
  for (const a of [0.26, 1.31, 4.45, 5.5]) gullBanner(s, M(a, 18.5).multiply(T(0, 6.35, 0.1)), 2.0, 3.9);
}

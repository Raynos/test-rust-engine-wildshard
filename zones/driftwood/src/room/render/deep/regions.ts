// The Dry Deep region by region: one great shape for each place, so its skyline names it from two places away, with
// something to stand under; and between the places a find every forty metres or so, so that no walk is empty.
// Colours follow the look lane's table (render/palettes.ts): what glows is the one accent a place has.
import * as THREE from 'three';
import { CEIL, PLACES } from '../../world/layout.ts';
import { hash2 } from '../../world/noise.ts';
import { T, mixc } from '../geo.ts';
import type { Builder, ColorSpec } from '../geo.ts';
import { Site } from '../models/kit.ts';
import { findSpots, GREAT } from './spots.ts';
import type { FindKind } from './spots.ts';

/** a colour that gives light and stays itself: only its strongest channel goes over 1 (flora.ts glowc whitens a hue this strong) */
const glowc = (hex: number, k = 1): THREE.Color => { const c = new THREE.Color(hex); return c.multiplyScalar((1 + 0.32 * k) / Math.max(c.r, c.g, c.b, 1e-3)); };
type G = (x: number, z: number) => number;
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const P = (M: THREE.Matrix4, x: number, y: number, z: number): THREE.Vector3 => V(x, y, z).applyMatrix4(M);
/** the lowest ground under a wide foot, so nothing big stands on its toes */
const under = (g: G, x: number, z: number, r: number): number => { let y = g(x, z); for (let i = 0; i < 10; i++) { const a = i * 0.628; y = Math.min(y, g(x + Math.sin(a) * r, z + Math.cos(a) * r)); } return y; };

/** a paper lantern on its string: cap, ribbed belly, tassel */
function lantern(b: Builder, x: number, y: number, z: number, r: number, c: number, k = 0.4): void {
  b.lathe([[0.001, -1.02], [0.5, -0.92], [0.9, -0.5], [1, 0], [0.9, 0.5], [0.5, 0.92], [0.001, 1.02]].map(([a, h]) => [a * r, h * r * 0.92] as [number, number]), 9, (p) => glowc(c, k * (0.8 + 0.35 * Math.max(0, 1 - Math.abs(p.y - y) / r))), T(x, y, z), { jitter: 0.02 });
  b.cyl(r * 0.52, r * 0.42, r * 0.22, 8, 0x5a3426, T(x, y + r * 0.84, z)).cyl(r * 0.42, r * 0.5, r * 0.18, 8, 0x5a3426, T(x, y - r * 1.02, z)).cone(r * 0.16, r * 0.8, 5, 0xe8483a, T(x, y - r * 0.98, z, Math.PI, 0, 0));
}

/** Lanternroot: a root as tall as a mast, grown for its lanterns. Gold is the village's one accent. */
function lanternTree(s: Site, x: number, z: number, g: G): void {
  const y = under(g, x, z, 3), b = s.b, bark = (p: THREE.Vector3): THREE.Color => mixc(0x4c3a7c, 0x8a6ab4, Math.max(0, Math.min(1, (p.y - y) / 30)));
  const trunk = [V(x, y - 1, z), V(x + 1.6, y + 7, z + 0.6), V(x - 1.2, y + 15, z + 1.4), V(x + 0.8, y + 23, z - 0.4), V(x + 3.4, y + 30, z - 1.2)];
  b.tube(trunk, 2.3, 0.7, 9, bark, { jitter: 0.04 });
  for (let i = 0; i < 7; i++) { const a = i * 0.9 + 0.3, r = 5 + (i % 3); b.tube([V(x, y + 2.6, z), V(x + Math.sin(a) * r * 0.45, y + 1.5, z + Math.cos(a) * r * 0.45), V(x + Math.sin(a) * r, g(x + Math.sin(a) * r, z + Math.cos(a) * r) - 0.5, z + Math.cos(a) * r)], 1.1, 0.3, 6, bark, { jitter: 0.05 }); }
  const cols = [0xffecb0, 0xffdc9c, 0xfff4cc, 0xffd0b4];
  const curve = new THREE.CatmullRomCurve3(trunk);
  for (let i = 0; i < 11; i++) {
    const t = 0.34 + (i / 11) * 0.64, p = curve.getPoint(t), a = i * 2.4, L = 7.6 - t * 3.4, up = 1.6 + (i % 3) * 0.6;
    const m = V(p.x + Math.sin(a) * L * 0.55, p.y + up, p.z + Math.cos(a) * L * 0.55), e = V(p.x + Math.sin(a) * L, p.y + up * 0.3, p.z + Math.cos(a) * L);
    b.tube([p, m, e], 0.42, 0.12, 5, bark, { jitter: 0.05 });
    for (const [q, dr, r] of [[e, 1.7, 1.05], [m, 2.6, 0.78]] as const) { b.tube([q, V(q.x, q.y - dr, q.z)], 0.045, 0.045, 3, 0xd8c8a0); lantern(b, q.x, q.y - dr - r, q.z, r, cols[(i + (r > 1 ? 0 : 1)) % 4]); }
  }
  lantern(b, x + 3.4, y + 32.4, z - 1.2, 2.1, 0xfff0bc, 0.5);
  for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.6; s.light(x + Math.sin(a) * 6, y + 4, z + Math.cos(a) * 6, 0xffa840, 14, true); }
  s.solidCyl(2.2, 28, T(x + 0.4, y - 1, z + 0.4), 8);
}

/** The Standing Kelp's mother stem: gold floats the size of boats, leaves like sails. */
function motherKelp(s: Site, x: number, z: number, g: G): void {
  const y = under(g, x, z, 3), b = s.b, H = Math.min(58, CEIL - 26 - y), green = (p: THREE.Vector3): THREE.Color => mixc(0x1f6a4a, 0x8cc048, Math.max(0, Math.min(1, (p.y - y) / H)));
  const pts = Array.from({ length: 8 }, (_, i) => { const t = i / 7; return V(x + Math.sin(t * 5) * 2.6 * t, y - 1 + t * H, z + Math.cos(t * 4.2) * 2.2 * t); });
  b.tube(pts, 1.9, 0.5, 9, green, { jitter: 0.04 });
  const c = new THREE.CatmullRomCurve3(pts), up = V(0, 1, 0);
  for (let i = 0; i < 20; i++) {
    const t = 0.2 + (i / 20) * 0.8, p = c.getPoint(t), a = i * 2.4, L = 13 - t * 6, d = V(Math.sin(a), 0, Math.cos(a)), side = V(d.z, 0, -d.x), W = 1.5;
    // a strap of a leaf: out, up a little, and hanging at its tip
    let pa: THREE.Vector3 | null = null, pb: THREE.Vector3 | null = null;
    for (let k = 0; k <= 5; k++) { const u = k / 5, w = W * Math.sin(Math.PI * (0.12 + 0.86 * u)), q = p.clone().addScaledVector(d, L * u).addScaledVector(up, 3.4 * Math.sin(u * 2.5) - 4 * u * u), l = q.clone().addScaledVector(side, w), r = q.clone().addScaledVector(side, -w); l.y += 0.35 * w; r.y += 0.35 * w; if (pa && pb) b.quad(pb, pa, l, r, (v) => mixc(0x2f8a4e, 0xc8d85a, u * 0.9 + (v.y - q.y) * 0.02), true); pa = l; pb = r; }
    const f = p.clone().addScaledVector(d, 1.7); b.ico(1.0 + (i % 3) * 0.25, 2, (v) => glowc(v.y > f.y ? 0xffe27a : 0xf0b030, 0.72), T(f.x, f.y + 0.3, f.z, 0, 0, 0, 1, 1.25, 1), { jitter: 0.01 });
  }
  for (let i = 0; i < 5; i++) { const a = i * 1.257; b.tube([V(x, y + 1.8, z), V(x + Math.sin(a) * 3, y + 0.8, z + Math.cos(a) * 3), V(x + Math.sin(a) * 6, g(x + Math.sin(a) * 6, z + Math.cos(a) * 6) - 0.4, z + Math.cos(a) * 6)], 0.9, 0.2, 6, 0x2a7450, { jitter: 0.05 }); s.light(x + Math.sin(a) * 6, y + 4, z + Math.cos(a) * 6, 0xffd860, 13, false); }
  s.solidCyl(1.9, 30, T(x, y - 1, z), 8);
}

/** The Shell Dunes' nautilus: a house of a shell, on edge, its door full of pearl light. */
function nautilus(s: Site, x: number, z: number, g: G, yaw: number): void {
  const y = under(g, x, z, 7), M = T(x, y + 13.2, z, 0, yaw, 0.06), pos: number[] = [], idx: number[] = [], N = 60, K = 12;
  // the tube grows by a constant share every turn: r(a) = r0 e^(k a). Its mouth faces +x at the foot
  const turn = 2.35 * Math.PI * 2, r0 = 1.0, k = Math.log(12.5 / r0) / turn;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * turn, R = r0 * Math.exp(k * a), rt = R * 0.46, c = a - turn - 0.35 * Math.PI;
    for (let j = 0; j <= K; j++) { const q = (j / K) * Math.PI * 2, rr = (R - rt) + Math.cos(q) * rt; pos.push(Math.cos(-c) * rr, Math.sin(-c) * rr, Math.sin(q) * rt * 0.98); }
    if (i < N) for (let j = 0; j < K; j++) { const p = i * (K + 1) + j, q = p + K + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  const inv = M.clone().invert(), l = V(0, 0, 0);
  // flame stripes, broad at the back and gone by the belly, on cream; rose toward the heart
  s.b.add(geo, (p) => { l.copy(p).applyMatrix4(inv); const r = Math.hypot(l.x, l.y), a = Math.atan2(l.y, l.x), st = Math.sin(a * 11 + r * 0.9) > 0.15 + Math.abs(l.z) * 0.12; return mixc(st ? 0xe8685a : 0xfff0dc, 0xf0a0b8, Math.max(0, 1 - r / 8)); }, M, { jitter: 0.02 });
  // the mouth: a pearl disc set back, and the lip round it
  const c = -0.35 * Math.PI, R = 12.5, rt = R * 0.46, mx = Math.cos(-c) * (R - rt), my = Math.sin(-c) * (R - rt), face = Math.atan2(my, mx) + Math.PI / 2;
  const D = M.clone().multiply(T(mx, my, 0, 0, 0, face)).multiply(T(0, 0, 0, 0, 0, 0));
  s.b.cyl(rt * 0.93, rt * 0.93, 0.3, 20, (p) => glowc(mixc(0xffd8c0, 0xffa8c8, Math.min(1, p.distanceTo(P(D, 0, 0, 0)) / rt)).getHex(), 0.8), D.clone().multiply(T(0, 0.6, 0)), { jitter: 0.01 });
  s.b.add(new THREE.TorusGeometry(rt * 0.98, 0.42, 7, 24), 0xfff4e4, D.clone().multiply(T(0, 0.1, 0, Math.PI / 2, 0, 0)), { jitter: 0.02 });
  for (const [dx, dz] of [[9, 5], [9, -5], [3, 9], [-4, -9]]) { const q = P(T(x, 0, z, 0, yaw, 0), dx, 0, dz); s.light(q.x, g(q.x, q.z) + 4, q.z, 0xffc0b0, 14, false); }
  s.solid(20, 24, 8, M.clone().multiply(T(-1, -1.6, 0)));
}

/** The Drowned Fleet's flagship: she went in stern first and stands there, lamps lit in her cabins. */
function standingShip(s: Site, x: number, z: number, g: G, yaw: number): void {
  const y = under(g, x, z, 7), M = T(x, y - 3, z, 0, yaw, 0).multiply(T(0, 0, 0, 0.16, 0, 0.1)), b = s.b, L = 42;
  // her length runs up local y; the deck faces +z
  const wid = (t: number): number => 5.6 * Math.pow(Math.sin(Math.PI * (0.2 + 0.8 * Math.min(1, t))), 0.55), deep = (t: number): number => 5.2 * (0.55 + 0.45 * Math.sin(Math.PI * (0.25 + 0.6 * t)));
  const ring = (t: number): THREE.Vector3[] => { const w = Math.max(0.12, wid(t)), d = deep(t), yy = t * L, sh = 1.2 * Math.pow(Math.abs(t - 0.45) * 2, 2); return [[-w, sh], [-w * 1.02, -d * 0.35], [-w * 0.7, -d * 0.8], [0, -d * 1.05], [w * 0.7, -d * 0.8], [w * 1.02, -d * 0.35], [w, sh]].map(([a, c]) => P(M, a, yy, c)); };
  const N = 16, col = (i: number, j: number): number => (j === 0 || j === 5 ? (i % 2 ? 0xe0a050 : 0xd49448) : i % 3 === 0 ? 0x7c4630 : i % 3 === 1 ? 0x94563a : 0x864c34);
  for (let i = 0; i < N; i++) { const A = ring(i / N), B = ring((i + 1) / N); for (let j = 0; j < 6; j++) { if ((i === 6 || i === 7) && (j === 4)) continue; b.quad(A[j + 1], A[j], B[j], B[j + 1], col(i, j), true); } b.quad(A[0], A[6], B[6], B[0], i % 2 ? 0xc89058 : 0xb87e4c, true); }
  // the hole in her side, dark and then lit
  { const p = P(M, 3.2, (6.9 / 16) * L, -2.2); b.ico(2.1, 1, glowc(0xffa838, 0.75), T(p.x, p.y, p.z), { jitter: 0.02 }); }
  for (const t of [0.2, 0.3, 0.62, 0.72]) for (const sx of [1, -1]) b.box(0.24, 1.3, 1.1, glowc(0xffc04a, 1), M.clone().multiply(T(sx * wid(t) * 1.02, t * L, -deep(t) * 0.12)));
  // masts stand out level now, with what is left of the sails
  for (const [t, len] of [[0.36, 21], [0.66, 17]]) {
    const at = M.clone().multiply(T(0, t * L, 0));
    b.cyl(0.26, 0.5, len, 7, 0x8a5a3a, at.clone().multiply(T(0, 0, 0, Math.PI / 2, 0, 0)), { jitter: 0.03 });
    for (const [h, w] of [[len * 0.5, 7.4], [len * 0.86, 5.2]]) {
      b.cyl(0.2, 0.2, w * 2, 6, 0x7a4e34, at.clone().multiply(T(-w, 0, h, 0, 0, -Math.PI / 2)), { jitter: 0.03 });
      for (let k = 0; k < 5; k++) { const x0 = -w + (k * w * 2) / 5, x1 = x0 + (w * 2) / 5 - 0.06, d = 5.4 + 2.6 * Math.sin(k * 2.3 + h); b.quad(P(at, x0, 0, h), P(at, x1, 0, h), P(at, x1 - 0.3, -d * 0.55, h - 0.5), P(at, x0, -d * 0.55, h - 0.5), k % 2 ? 0xe8b46a : 0xf2cc8c, true); b.quad(P(at, x0, -d * 0.55, h - 0.5), P(at, x1 - 0.3, -d * 0.55, h - 0.5), P(at, (x0 + x1) / 2 + 0.2, -d, h + 0.3), P(at, x0 + 0.2, -d * 0.9, h + 0.2), k % 2 ? 0xd89c54 : 0xe8b46a, true); }
    }
  }
  // bowsprit and her figurehead's gold star
  b.cyl(0.18, 0.4, 9, 6, 0x8a5a3a, M.clone().multiply(T(0, L - 1, 0.8, 0.3, 0, 0)), { jitter: 0.03 }); { const p = P(M, 0, L + 7.6, 3.5); b.octa(0.9, glowc(0xffd45a, 1.1), T(p.x, p.y, p.z, 0, 0, 0, 1, 1.5, 1)); }
  for (const [dx, dz] of [[8, 4], [-8, 3], [0, 10], [2, -9]]) { const q = P(T(x, 0, z, 0, yaw, 0), dx, 0, dz); s.light(q.x, g(q.x, q.z) + 4, q.z, 0xffa04a, 14, true); }
  s.solid(11, L * 0.9, 6.6, M.clone().multiply(T(0, L * 0.45, -1.9)));
}

/** The Bonefields' gate: two tusks taller than a ship's mast. */
function tusks(s: Site, x: number, z: number, g: G, yaw: number): void {
  const F = T(x, 0, z, 0, yaw, 0);
  for (const sx of [1, -1]) {
    const f = P(F, sx * 10, 0, 0), y = under(g, f.x, f.z, 2), pts = [[10, -2, 0], [13.6, 8, 0.6], [12.6, 18, 1.6], [7.4, 26, 2.8], [0.9, 30.5, 4]].map(([a, h, c]) => { const q = P(F, sx * a, 0, c); return V(q.x, y + h, q.z); });
    s.b.tube(pts, 2.2, 0.16, 10, (p) => mixc(0xe0c898, 0xfff6e2, Math.max(0, Math.min(1, (p.y - y) / 22))), { jitter: 0.02 });
    // bands of old carving, gold in them still
    const c = new THREE.CatmullRomCurve3(pts);
    for (const t of [0.12, 0.2, 0.34]) { const p = c.getPoint(t), d = c.getTangent(t), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d), r = 2.28 - t * 1.9; s.b.add(new THREE.CylinderGeometry(r, r * 1.02, 0.55, 12), t === 0.2 ? glowc(0xffb84a, 0.6) : 0xc8904a, new THREE.Matrix4().compose(p, q, V(1, 1, 1)), { jitter: 0.02 }); }
    s.solidCyl(2.0, 10, T(P(F, sx * 11.2, 0, 0.2).x, y - 2, P(F, sx * 11.2, 0, 0.2).z), 8);
    s.light(f.x, y + 4, f.z, 0xffd8a0, 15, false);
  }
}

/** The Forge's hammer, let fall by whoever first worked here. Its face still glows. */
function greatHammer(s: Site, x: number, z: number, g: G, yaw: number): void {
  const y = under(g, x, z, 6), M = T(x, y - 1.6, z, 0, yaw, 0).multiply(T(0, 0, 0, 0.12, 0, -0.2)), b = s.b;
  const iron = (p: THREE.Vector3): THREE.Color => mixc(0x54303e, 0x8e5a5c, Math.max(0, Math.min(1, (p.y - y) / 9)));
  b.box(15, 7.4, 7.4, iron, M.clone().multiply(T(0, 4.6, 0)), { jitter: 0.03 });
  for (const sx of [1, -1]) { b.box(1.5, 8.6, 8.6, iron, M.clone().multiply(T(sx * 7.6, 4.6, 0)), { jitter: 0.03 }); b.box(0.5, 7.0, 7.0, glowc(sx > 0 ? 0xff7a2a : 0xe0501c, 0.85), M.clone().multiply(T(sx * 8.4, 4.6, 0))); }
  for (const sz of [1, -1]) for (let i = -2; i <= 2; i++) { const m = M.clone().multiply(T(i * 2.3, 4.6, sz * 3.74)); b.box(0.36, 3.2 - Math.abs(i) * 0.5, 0.16, glowc(0xff9a3a, 1.05), m).box(1.2, 0.36, 0.16, glowc(0xff9a3a, 1.05), m.clone().multiply(T(0.3, (i % 2 ? 0.7 : -0.6), 0, 0, 0, 0.6))); }
  // the haft: dark wood bound in brass, a ring at its end
  b.cyl(1.15, 1.4, 33, 10, (p) => mixc(0x4a2a30, 0x7a4640, Math.max(0, Math.min(1, (p.y - y) / 40))), M.clone().multiply(T(0, 7.8, 0)), { jitter: 0.03 });
  for (const h of [9, 14.5, 20, 25.5, 31, 38.5]) b.cyl(1.62, 1.62, h === 38.5 ? 2.2 : 0.8, 10, h === 38.5 ? 0xe0a040 : 0xb87434, M.clone().multiply(T(0, h, 0)), { jitter: 0.02 });
  b.add(new THREE.TorusGeometry(2.3, 0.45, 7, 18), 0xe0a040, M.clone().multiply(T(0, 43, 0)), { jitter: 0.02 });
  s.solid(17, 9, 8.6, M.clone().multiply(T(0, 4.4, 0))); s.solidCyl(1.4, 30, M.clone().multiply(T(0, 7, 0)), 8);
  for (const [dx, dz] of [[11, 0], [-11, 0], [0, 8], [0, -8]]) { const q = P(T(x, 0, z, 0, yaw, 0), dx, 0, dz); s.light(q.x, g(q.x, q.z) + 3, q.z, 0xff6a24, 15, true); }
}

/** Anglers' Hollow: the skull of the first angler, its lure still lit. */
function anglerSkull(s: Site, x: number, z: number, g: G, yaw: number): void {
  const y = under(g, x, z, 5) + 1.5, M = T(x, y, z, 0, yaw, 0), b = s.b, bone = (p: THREE.Vector3): THREE.Color => mixc(0xb49ae0, 0xfff4fa, Math.max(0, Math.min(1, (p.y - y) / 13)));
  // cranium, brow and cheeks; the jaw below hangs open toward +z
  b.ico(8, 2, bone, M.clone().multiply(T(0, 9.6, -2.5, -0.1, 0, 0, 1.02, 0.72, 1.05)), { jitter: 0.02 });
  b.ico(4.4, 2, bone, M.clone().multiply(T(0, 9.4, 5.2, 0.12, 0, 0, 1.35, 0.42, 0.9)), { jitter: 0.02 });
  for (const sx of [1, -1]) {
    b.ico(2.3, 2, 0x2a1450, M.clone().multiply(T(sx * 5.3, 10.8, 3.1, 0, sx * 0.75, 0, 1, 1, 0.5)), { jitter: 0 });
    b.ico(0.8, 1, glowc(0xff5ad0, 0.9), M.clone().multiply(T(sx * 5.75, 10.8, 3.75)), { jitter: 0 });
    b.tube([P(M, sx * 6.6, 8, -3), P(M, sx * 8.2, 4, 0.6), P(M, sx * 6.6, 1.6, 6), P(M, sx * 2.4, 1.2, 10.4), P(M, 0, 1.4, 11.2)], 1.5, 1.0, 7, bone, { jitter: 0.03 });
    for (let i = 0; i < 6; i++) { const u = i / 5, tx = sx * (1.2 + u * 5), tz = 8.4 - u * 4.4; b.cone(0.44, 3.4 - (i % 2) * 1.1, 5, 0xf8ecff, M.clone().multiply(T(tx, 8.3, tz, Math.PI + 0.1, 0, sx * 0.08))); b.cone(0.42, 2.9 - ((i + 1) % 2) * 1.0, 5, 0xf8ecff, M.clone().multiply(T(sx * (1.6 + u * 5.2), 1.9, 10.6 - u * 5.4, -0.1, 0, sx * -0.08))); }
    for (let i = 0; i < 4; i++) b.tube([P(M, sx * 1.4, 10 - i * 0.6, -9 - i * 3.6), P(M, sx * (5.4 - i * 0.7), 8.6 - i * 1.2, -10 - i * 3.6), P(M, sx * (5 - i * 0.6), 1.5 - i * 0.6, -9.4 - i * 3.6)], 0.55, 0.2, 5, bone, { jitter: 0.03 });
  }
  b.tube([P(M, 0, 11, -8), P(M, 0, 9, -16), P(M, 0, 4, -24)], 1.1, 0.4, 7, bone, { jitter: 0.04 });
  b.tube([P(M, 0, 15, 0), P(M, 0, 24, 1.5), P(M, 0.6, 29, 7), P(M, 1, 28, 13.5), P(M, 1, 24.6, 16)], 0.62, 0.2, 6, 0x9a78cc, { jitter: 0.03 });
  const L = P(M, 1, 22.8, 16.2); b.ico(1.9, 2, glowc(0xff7ae0, 1.25), T(L.x, L.y, L.z), { jitter: 0 });
  for (let i = 0; i < 5; i++) { const a = i * 1.257; b.tube([V(L.x, L.y - 1.4, L.z), V(L.x + Math.sin(a) * 1.2, L.y - 3, L.z + Math.cos(a) * 1.2), V(L.x + Math.sin(a) * 0.8, L.y - 4.6, L.z + Math.cos(a) * 0.8)], 0.13, 0.04, 4, glowc(0xb060ff, 0.8)); }
  s.solid(15, 9, 15, M.clone().multiply(T(0, 9.8, -1.6))); s.solid(15, 3.6, 3.4, M.clone().multiply(T(0, 1.2, 8.6))); for (const sx of [1, -1]) s.solid(2.6, 7, 9, M.clone().multiply(T(sx * 7.4, 3.4, 1)));
  for (const [dx, dz] of [[1, 16], [8, 12], [-8, 12]]) { const q = P(M, dx, 0, dz); s.light(q.x, g(q.x, q.z) + 4, q.z, 0xff5ad0, 16, false); }
}

/** The Quarry's crane, its last load of storm still on the hook. */
function stormCrane(s: Site, x: number, z: number, g: G, yaw: number): void {
  const y = under(g, x, z, 4), M = T(x, y - 0.5, z, 0, yaw, 0), b = s.b, wood = 0x6a5a9a, brace = 0x8a7ac0, H = 25;
  const leg = (h: number): number => 3.6 - (h / H) * 1.8;
  for (const sx of [1, -1]) for (const sz of [1, -1]) { b.tube([P(M, sx * leg(0), -1, sz * leg(0)), P(M, sx * leg(H), H, sz * leg(H))], 0.42, 0.34, 6, wood, { jitter: 0.04 }); s.solidCyl(0.5, 6, M.clone().multiply(T(sx * leg(3), -1, sz * leg(3))), 6); }
  for (let k = 0; k < 4; k++) { const h0 = 1 + k * 6, h1 = h0 + 5.6; for (const sx of [1, -1]) { b.tube([P(M, sx * leg(h0), h0, -leg(h0)), P(M, sx * leg(h1), h1, leg(h1))], 0.18, 0.18, 4, brace).tube([P(M, -leg(h0), h0, sx * leg(h0)), P(M, leg(h1), h1, sx * leg(h1))], 0.18, 0.18, 4, brace); } b.box(leg(h1) * 2.2, 0.4, leg(h1) * 2.2, brace, M.clone().multiply(T(0, h1, 0)), { jitter: 0.04 }); }
  b.box(6, 0.7, 6, 0x5a4c8a, M.clone().multiply(T(0, H, 0)), { jitter: 0.04 }).box(3.2, 3.4, 3.4, 0x7a8ad0, M.clone().multiply(T(0, H + 2, -1)), { jitter: 0.04 }).box(1.6, 1.3, 0.2, glowc(0xbff4ff, 0.9), M.clone().multiply(T(0, H + 2.4, 0.75)));
  // boom, stays and the hook
  b.tube([P(M, 0, H + 1.5, -9), P(M, 0, H + 3.4, 0), P(M, 0, H + 8.6, 19)], 0.6, 0.34, 6, wood, { jitter: 0.04 }).box(2.6, 2.6, 3, 0x4a4078, M.clone().multiply(T(0, H + 0.8, -9)), { jitter: 0.04 });
  b.tube([P(M, 0, H + 3, 0), P(M, 0, H + 10.5, -1)], 0.36, 0.3, 5, wood).tube([P(M, 0, H + 10.5, -1), P(M, 0, H + 8.7, 18.6)], 0.09, 0.09, 3, 0xd8d0f0).tube([P(M, 0, H + 10.5, -1), P(M, 0, H + 2, -9)], 0.09, 0.09, 3, 0xd8d0f0);
  b.tube([P(M, 0, H + 8.4, 18.6), P(M, 0, H - 4, 18.6)], 0.12, 0.12, 4, 0xd8d0f0);
  const q = M.clone().multiply(T(0, H - 8.5, 18.6));
  b.octa(2.6, glowc(0x8ae8ff, 0.95), q.clone().multiply(T(0, 0, 0, 0, 0.4, 0, 0.9, 1.9, 0.9)), { facet: true }).octa(1.4, glowc(0xd8f8ff, 1.1), q.clone().multiply(T(1.6, -1.2, 0.4, 0, 0, -0.5, 0.8, 1.8, 0.8)), { facet: true }).octa(1.3, glowc(0xb8a8ff, 0.95), q.clone().multiply(T(-1.5, -0.9, -0.3, 0, 0, 0.5, 0.8, 1.7, 0.8)), { facet: true });
  for (const [dx, dz] of [[0, 18], [5, 4], [-5, 4]]) { const p = P(M, dx, 0, dz); s.light(p.x, g(p.x, p.z) + 4, p.z, 0x8ae0ff, 15, false); }
}

/** the great shapes, one site a place, so a far one can be drawn light and a hidden one not at all */
export function greatShapes(g: G): Site[] {
  const one = (id: string, seed: number, f: (s: Site) => void): Site => { const s = new Site('deep-' + id, seed); f(s); return s; };
  const at = (id: keyof typeof GREAT): [number, number] => [GREAT[id][0], GREAT[id][1]];
  /** a shape's front (+z, or `add` round from it) turned to its place's middle */
  const to = (id: keyof typeof GREAT, add = 0): number => { const p = PLACES.find((v) => v.id === id)!, [x, z] = at(id); return Math.atan2(p.x - x, p.z - z) + add; };
  return [
    one('lanternroot', 901, (s) => lanternTree(s, ...at('lanternroot'), g)),
    one('kelpwood', 902, (s) => motherKelp(s, ...at('kelpwood'), g)),
    one('dunes', 903, (s) => nautilus(s, ...at('dunes'), g, to('dunes', -1.15))),
    one('fleet', 904, (s) => standingShip(s, ...at('fleet'), g, to('fleet', 0.5))),
    one('bonefields', 905, (s) => tusks(s, ...at('bonefields'), g, to('bonefields'))),
    one('forge', 906, (s) => greatHammer(s, ...at('forge'), g, to('forge', 0.35))),
    one('hollow', 907, (s) => anglerSkull(s, ...at('hollow'), g, to('hollow'))),
    one('quarry', 908, (s) => stormCrane(s, ...at('quarry'), g, to('quarry', 0.4))),
  ];
}

// ---------------------------------------------------------------- between the places

/** what a walk between two places passes: each is about man-high to house-high, one idea, one light */
const FIND: Record<FindKind, (s: Site, M: THREE.Matrix4, k: number, c: number) => void> = {
  anchor(s, M) {
    const A = M.clone().multiply(T(0, 0, 0, 0.35, 0, 0.28)), iron: ColorSpec = (p) => mixc(0x5a4a86, 0xc07a5a, 0.35 + 0.3 * Math.sin(p.y * 2));
    s.b.cyl(0.38, 0.46, 7, 8, iron, A).box(3.6, 0.55, 0.6, 0x8a5a4a, A.clone().multiply(T(0, 5.9, 0))).tube([P(A, -3.1, 2, 0), P(A, -2.2, 0.2, 0), P(A, 0, -0.5, 0), P(A, 2.2, 0.2, 0), P(A, 3.1, 2, 0)], 0.42, 0.42, 7, iron);
    for (const x of [1, -1]) s.b.cone(0.85, 1.7, 4, iron, A.clone().multiply(T(x * 3.1, 1.6, 0, 0, 0, x * -0.3)));
    s.b.add(new THREE.TorusGeometry(0.75, 0.16, 6, 14), 0xd8a24a, A.clone().multiply(T(0, 7.6, 0))); s.solid(1.4, 7, 1.4, A.clone().multiply(T(0, 3.4, 0))); s.solid(6, 2, 1.2, A.clone().multiply(T(0, 0.8, 0)));
  },
  head(s, M, k) { // a statue's head, on its cheek, still looking up
    const H = M.clone().multiply(T(0, 1.9, 0, -0.5, 0, 0.5 + k * 0.3)), st = 0xd0c4ec;
    s.b.ico(2.3, 2, (p) => mixc(0x9a8ad0, st, Math.max(0, Math.min(1, p.y - P(M, 0, 0, 0).y - 0.6))), H.clone().multiply(T(0, 0, 0, 0, 0, 0, 0.84, 1.12, 0.95)), { jitter: 0.02 }).box(0.5, 1.2, 0.7, st, H.clone().multiply(T(0, -0.1, 2.1, -0.25, 0, 0)));
    for (const x of [1, -1]) s.b.box(0.95, 0.2, 0.3, 0xe8e0fa, H.clone().multiply(T(x * 0.82, 0.62, 1.95, 0, x * 0.3, x * -0.12))).ico(0.36, 1, 0x5a4a9a, H.clone().multiply(T(x * 0.8, 0.22, 1.86, 0, 0, 0, 1.2, 0.5, 0.5)));
    s.b.box(1.1, 0.2, 0.3, 0x8a78c0, H.clone().multiply(T(0, -1.2, 1.9))).lathe([[2.02, 0], [2.2, 0.15], [2.2, 0.7], [2.0, 0.85]], 12, 0xe0aa48, H.clone().multiply(T(0, 0.95, 0, -0.1, 0, 0))); s.solidCyl(2.0, 3.6, M.clone().multiply(T(0, 0, 0)), 8);
  },
  clam(s, M, k, c) {
    const sh = [0xe8a0c0, 0xb8a0f0, 0xf0c0a0][Math.floor(k * 3) % 3];
    for (const [rx, y] of [[0.12, 0.35], [-0.95, 1.35]] as const) for (let i = -3; i <= 3; i++) { const a = i * 0.33; s.b.ico(1.1, 1, (p) => mixc(sh, 0xfff2f6, Math.max(0, Math.min(1, p.distanceTo(P(M, 0, 0.5, 0)) / 3.6))), M.clone().multiply(T(0, y, -0.9, rx, 0, 0)).multiply(T(Math.sin(a) * 1.7, 0, Math.cos(a) * 1.7, 0, a, 0, 0.62, 0.36, 1.25)), { jitter: 0.02 }); }
    s.b.ico(0.72, 2, glowc(c, 1), M.clone().multiply(T(0, 0.95, 0.5)), { jitter: 0 }); s.solidCyl(2.3, 1.6, M, 8);
    s.solid(3.8, 0.7, 3.4, M.clone().multiply(T(0, 1.35, -0.9, -0.95)).multiply(T(0, 0, 1.6))); // (and the valve that stands open over it)
  },
  cairn(s, M, k, c) {
    let y = 0; for (let i = 0; i < 5; i++) { const r = 1.3 - i * 0.2; s.b.ico(r, 1, i % 2 ? 0x7a6cb8 : 0x9a88d0, M.clone().multiply(T(Math.sin(i * 2.4 + k * 6) * 0.16, y + r * 0.45, Math.cos(i * 1.9) * 0.16, 0, i, 0.06, 1, 0.52, 0.92)), { jitter: 0.03 }); y += r * 0.86; }
    s.b.cyl(0.07, 0.07, 1.4, 5, 0x6a4a3a, M.clone().multiply(T(0, y - 0.2, 0))).tube([P(M, 0, y + 1.2, 0), P(M, 0.9, y + 1.25, 0)], 0.06, 0.06, 4, 0x6a4a3a); const L = P(M, 0.9, y + 0.7, 0); lantern(s.b, L.x, L.y, L.z, 0.4, c); s.solidCyl(1.1, 4, M, 8);
  },
  arch(s, M, k) { // a rib of rock with a hole worn through
    const r = 4.6 + k * 2; s.b.tube([P(M, -r, -1.2, 0), P(M, -r * 0.86, r * 0.62, 0.4), P(M, -r * 0.1, r * 1.08, 0), P(M, r * 0.8, r * 0.74, -0.4), P(M, r, -1.2, 0)], 1.5, 1.05, 8, (p) => mixc(0x5c4a98, 0x9c86d6, Math.max(0, Math.min(1, (p.y - P(M, 0, 0, 0).y) / r))), { jitter: 0.03 });
    for (let i = 0; i < 5; i++) { const a = -0.9 + i * 0.45, q = P(M, Math.sin(a) * r, Math.cos(a) * r * 0.98 - 1.5, 0); s.b.tube([q, V(q.x + 0.1, q.y - 0.9 - (i % 2) * 0.7, q.z)], 0.05, 0.03, 3, 0x4f9a78).ico(0.2, 1, glowc(i % 2 ? 0xff9ae0 : 0x8af0e0, 0.95), T(q.x + 0.1, q.y - 1.05 - (i % 2) * 0.7, q.z)); }
    for (const x of [1, -1]) s.solidCyl(1.3, r * 0.9 + 1, M.clone().multiply(T(x * r * 0.94, -1, 0)), 8);
  },
  bell(s, M, _k, c) { // a ship's bell in what is left of its frame
    for (const x of [1, -1]) { s.b.box(0.45, 4.6, 0.45, 0x8a5640, M.clone().multiply(T(x * 1.7, 2.1, 0, 0, 0, x * 0.1)), { jitter: 0.04 }); s.solidCyl(0.4, 4, M.clone().multiply(T(x * 1.75, 0, 0)), 6); }
    s.b.box(4.2, 0.5, 0.55, 0x9c6448, M.clone().multiply(T(0, 4.45, 0, 0, 0, 0.05)), { jitter: 0.04 }).lathe([[0.001, 0], [0.5, -0.08], [0.68, -0.6], [0.84, -1.2], [1.16, -1.62], [1.02, -1.62], [0.6, -1.1]], 14, 0xf0b440, M.clone().multiply(T(0, 4.0, 0, 0, 0, 0.12)), { jitter: 0.01 }).ico(0.24, 1, glowc(c, 1), M.clone().multiply(T(0.2, 2.2, 0)));
  },
  star(s, M, k) { // sea stars grown to the size of doors, on a standing stone
    s.b.box(3.1, 5.6, 1.5, 0x6a5aa8, M.clone().multiply(T(0, 2.3, 0, 0.05, 0, 0.08 - k * 0.16)), { jitter: 0.03, facet: true });
    for (const [x, y, r, c] of [[-0.4, 3.4, 1.5, 0xff7a5a], [0.85, 1.5, 0.95, 0xffc04a]] as const) for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283 + k; s.b.ico(0.36 * r, 1, c, M.clone().multiply(T(x + Math.sin(a) * r * 0.5, y + Math.cos(a) * r * 0.5, 0.82, 0, 0, -a, 0.8, 1.75, 0.6)), { jitter: 0.02 }); }
    s.solid(3.1, 5.4, 1.7, M.clone().multiply(T(0, 2.3, 0)));
  },
  jars(s, M, k, c) {
    const col = [0xe08a5a, 0xc8683e, 0xf0b070]; for (let i = 0; i < 6; i++) { const a = i * 1.05 + k * 5, r = i ? 1.5 + (i % 2) * 0.5 : 0, lie = i % 3 === 2, h = 0.8 + (i % 3) * 0.16, m = M.clone().multiply(T(Math.sin(a) * r, lie ? 0.55 : 0, Math.cos(a) * r, lie ? 1.45 : 0.04, a, 0, h)); s.b.lathe([[0.25, 0], [0.5, 0.3], [0.8, 1.0], [0.72, 1.55], [0.32, 1.95], [0.3, 2.2], [0.44, 2.35], [0.3, 2.3]], 12, col[i % 3], m, { jitter: 0.02 }).lathe([[0.79, 0.86], [0.83, 0.98], [0.8, 1.12]], 12, 0x4a5aa8, m); s.solidCyl(0.78 * h, (lie ? 1.0 : 2.1) * h, M.clone().multiply(T(Math.sin(a) * (lie ? r + 0.7 : r), 0, Math.cos(a) * (lie ? r + 0.7 : r))), 6); }
    s.b.ico(0.3, 1, glowc(c, 1), M.clone().multiply(T(0, 2.05, 0)));
  },
  wheel(s, M, k) { // a paddle wheel, or a ship's great wheel, half in the sand
    const W = M.clone().multiply(T(0, 2.2, 0, 0, 0, 0.3 + k)), R = 3.6; s.b.add(new THREE.TorusGeometry(R, 0.3, 7, 26), 0xb0704a, W, { jitter: 0.03 }).add(new THREE.TorusGeometry(R * 0.4, 0.24, 6, 16), 0xe0a848, W, { jitter: 0.02 });
    for (let i = 0; i < 8; i++) s.b.cyl(0.13, 0.17, R + 0.95, 6, 0x945a3e, W.clone().multiply(T(0, 0, 0, 0, 0, (i / 8) * 6.283)), { jitter: 0.03 }); s.solid(7.6, 5.4, 0.7, M.clone().multiply(T(0, 2.4, 0)));
  },
  vent(s, M, _k, c) { // chimneys that breathe light
    for (const [x, z, h, r] of [[0, 0, 4.6, 1.1], [1.7, 0.5, 2.9, 0.8], [-1.3, 0.9, 2.2, 0.75]]) { const m = M.clone().multiply(T(x, -0.4, z)); s.b.lathe([[r * 1.5, 0], [r * 1.05, h * 0.3], [r * 0.95, h * 0.7], [r * 1.12, h], [r * 0.7, h * 1.02], [r * 0.6, h * 0.9]], 10, (p) => mixc(0x54408e, 0xa07ad0, Math.max(0, Math.min(1, (p.y - P(M, 0, 0, 0).y) / h))), m, { jitter: 0.03 }).cyl(r * 0.68, r * 0.62, 0.1, 10, glowc(c, 1.05), m.clone().multiply(T(0, h * 0.92, 0))); }
    s.solidCyl(1.3, 4.4, M, 8); s.solidCyl(0.9, 2.6, M.clone().multiply(T(1.7, 0, 0.5)), 6); s.solidCyl(0.85, 1.9, M.clone().multiply(T(-1.3, 0, 0.9)), 6);
  },
};

/** one site for each quarter of the Deep, so what is behind the lens is not drawn */
export function waysideFinds(g: G): Site[] {
  const sites = [0, 1, 2, 3].map((q) => new Site('deep-finds-' + q, 950 + q));
  for (const f of findSpots(g)) {
    const s = sites[(f.x > 0 ? 1 : 0) + (f.z > 0 ? 2 : 0)], k = hash2(Math.round(f.x), Math.round(f.z), 77);
    FIND[f.kind](s, T(f.x, f.y, f.z, 0, k * 6.283, 0), k, f.light);
    s.light(f.x + Math.sin(k * 9) * 2.6, f.y + 2.6, f.z + Math.cos(k * 9) * 2.6, f.light, 9, true);
  }
  return sites;
}

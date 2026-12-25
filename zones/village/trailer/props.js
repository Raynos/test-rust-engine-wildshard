// From the trailer: hub/modules/village/props.js at shard-showcase@65485a9eae81. Changed: far fewer triangles; gardens() names each plant and its place, so they can be copies.
// What makes the village lived in: well, signpost, cart, fences, washing,
// hives, kitchen gardens, stooks, hens and sheep.
import { Mesher, hex, tint } from './mesh.js';
import { Vector3 } from 'three';
import { FIELDS, fromField, heightAt, pathDistance, roadDistance } from './ground.js';
import { noise2, rng } from './rng.js';

const OAK = hex(0x5b4330), OLD = hex(0x85705a), STONE = [hex(0xa29682), hex(0x8b8272), hex(0xb3a58c)], IRON = hex(0x2a2a2c), STRAW = hex(0xc39b54);

export function well(m, r) {
  for (let row = 0; row < 4; row++) for (let i = 0; i < 12; i++) { const a = (i + (row % 2) * 0.5) / 12 * 6.283; m.stone.tilt([0, -a, 0], () => m.stone.stone(0.82, 0.1 + row * 0.22, 0, 0.17, 0.135, 0.24, tint(r.pick(STONE), r.range(0.8, 1.15)), { seed: i + row * 20, detail: 1, sharp: 0.5 })); }
  m.stone.tube([[0, 0.35, 0, 0.72], [0, 0.36, 0, 0.71]], 18, [0.01, 0.014, 0.016]);
  for (const s of [-1, 1]) { m.wood.beam([s * 0.95, 0, 0], [s * 0.95, 2.15, 0], 0.14, 0.14, OAK, { wobble: 0.02 }); m.wood.beam([s * 0.95, 1.5, 0], [s * 0.55, 2.05, 0], 0.08, 0.08, OAK); }
  m.wood.tube([[-1.1, 1.45, 0, 0.09], [1.1, 1.45, 0, 0.09]], 9, OLD); for (let i = 0; i < 9; i++) m.wood.tube([[-0.16 + i * 0.04, 1.45, 0, 0.115], [-0.13 + i * 0.04, 1.45, 0, 0.115]], 10, STRAW);
  m.wood.beam([0, 1.4, 0.1], [0, 0.95, 0.1], 0.015, 0.015, STRAW); m.wood.tube([[0, 0.68, 0.1, 0.12], [0, 0.95, 0.1, 0.15]], 12, OLD); m.wood.tube([[0, 0.94, 0.1, 0.13], [0, 0.955, 0.1, 0.13]], 12, [0.02, 0.03, 0.035]);
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const x = -1.2 + i * 0.3; for (let k = 0; k < 3; k++) { const a = k / 3, b = (k + 1.15) / 3; m.wood.beam([x, 2.78 - a * 0.62, s * a * 0.85], [x, 2.76 - b * 0.62, s * b * 0.85], 0.28, 0.03, tint(OLD, r.range(0.7, 1.15)), { bevel: 0.008, wobble: 0.015, seed: i + k * 9 }); } }
  m.wood.beam([-1.35, 2.8, 0], [1.35, 2.8, 0], 0.12, 0.12, OAK);
}

/** eight arms, one for each way out */
export function signpost(m, r) {
  m.wood.tube([[0, -0.3, 0, 0.1], [0.02, 1.8, 0.01, 0.085], [0, 3.5, 0, 0.07]], 9, OAK, { rough: 0.1 }); m.stone.stone(0.1, 0, 0.05, 0.4, 0.2, 0.36, STONE[0], { seed: 3 });
  const paint = [0x2f5f4a, 0x8a3a2a, 0xb58a3a, 0xa14a24, 0x8c6aa0, 0x2f6f95, 0x6b8a3a, 0xb86a82];
  for (let i = 0; i < 8; i++) m.wood.tilt([0, Math.PI / 2 - i * Math.PI / 4 + r.range(-0.06, 0.06), r.range(-0.05, 0.05)], () => { const y = 3.25 - (i % 4) * 0.3 - (i > 3 ? 0.15 : 0), c = tint(hex(paint[i]), 0.95); m.wood.box(0.62, y, 0, 0.5, 0.1, 0.022, c, { bevel: 0.008, wobble: 0.02, seed: i }); m.wood.face([[1.12, y - 0.1, 0.02], [1.3, y, 0.02], [1.12, y + 0.1, 0.02]], c); m.wood.face([[1.12, y + 0.1, -0.02], [1.3, y, -0.02], [1.12, y - 0.1, -0.02]], c); for (let k = 0; k < 3; k++) for (const s of [-1, 1]) m.wood.box(0.35 + k * 0.24, y, s * 0.024, 0.08, 0.018, 0.003, hex(0xe8dcc0), { bevel: 0.001 }); });
}

export function cart(m, r) {
  for (let i = 0; i < 6; i++) m.wood.box(0, 0.86, -0.55 + i * 0.22, 1.3, 0.03, 0.1, tint(OLD, r.range(0.8, 1.1)), { wobble: 0.01 });
  for (const s of [-1, 1]) { m.wood.beam([-1.35, 0.8, s * 0.62], [2.6, 0.72, s * 0.42], 0.09, 0.09, OAK); for (let i = 0; i < 5; i++) m.wood.beam([-1.2 + i * 0.6, 0.85, s * 0.64], [-1.2 + i * 0.6, 1.42, s * 0.78], 0.05, 0.05, OAK); for (const y of [1.1, 1.4]) m.wood.beam([-1.3, y, s * (0.64 + (y - 0.85) * 0.22)], [1.3, y, s * (0.64 + (y - 0.85) * 0.22)], 0.05, 0.07, OLD);
    const z = s * 0.9; for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, b = (i + 1) / 18 * 6.283; m.wood.beam([Math.cos(a) * 0.68, 0.68 + Math.sin(a) * 0.68, z], [Math.cos(b) * 0.68, 0.68 + Math.sin(b) * 0.68, z], 0.1, 0.07, OAK, { bevel: 0.005 }); } for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; m.wood.beam([0, 0.68, z], [Math.cos(a) * 0.66, 0.68 + Math.sin(a) * 0.66, z], 0.045, 0.045, OLD); } m.wood.tube([[0, 0.68, z - 0.12, 0.11], [0, 0.68, z + 0.14, 0.1]], 10, OAK); }
  m.wood.beam([0, 0.68, -0.95], [0, 0.68, 0.95], 0.09, 0.09, OAK);
  hay(m, r, 0, 0.88, 0, 1.25, 0.95, 0.72, 900);
}

/** `count` thin stalks on the round body that `m.straw` holds from index `first` on. Each begins on the body's own skin: begun a hand's breadth under it, its foot lay in the body's shade, and the dark feet looked like holes. */
function strew(m, r, first, count, floor, w, big, c) {
  const { p, i } = m.straw, at = (k) => new Vector3(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]), back = m.straw.m.clone().invert(), faces = [], far = []; let all = 0;
  for (let k = first; k < i.length; k += 3) { const q = [at(i[k]), at(i[k + 1]), at(i[k + 2])].map((v) => v.applyMatrix4(back)), n = q[1].clone().sub(q[0]).cross(q[2].clone().sub(q[0])), size = n.length(); if (size < 1e-9 || n.y / size < -0.2) continue; faces.push([...q, n.divideScalar(size)]); far.push(all += size); }
  for (let k = 0; k < count; k++) {
    const pick = r() * all; let lo = 0, hi = far.length - 1; while (lo < hi) { const h = (lo + hi) >> 1; if (far[h] < pick) lo = h + 1; else hi = h; }
    let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const [A, B, C, n] = faces[lo], q = A.clone().multiplyScalar(1 - u - v).addScaledVector(B, u).addScaledVector(C, v).addScaledVector(n, 0.012);
    const t = r() * 6.28, l = r.range(0.1, 0.26), drop = r.range(-0.6, 0.3), lies = r() < (big ? 0.55 : 0.65), col = tint(c, r.range(0.65, 1.35)); if (q.y < floor + 0.02) continue;
    // More than half lie along the pile, the others stand out from it as the trailer's do. None leans back into it: its end would lie in the dark there, and look like an ant on it.
    const way = new Vector3(Math.cos(t), drop, Math.sin(t)), stands = big && !lies; if (!lies) way.addScaledVector(n, 0.5);
    const out = way.dot(n); if (lies || out < 0.12) way.addScaledVector(n, (lies ? (big ? 0.1 : 0.16) : 0.12) - out);
    // On a stack those that stand out do so on its round top as much as at its sides, hanging a little, and none is long.
    if (stands) { way.addScaledVector(n, r.range(0.5, 1) - way.dot(n)); way.y -= 0.25; way.multiplyScalar(r.range(0.12, 0.22) / (l * way.length())); }
    const end = [q.x + way.x * l, q.y + way.y * l, q.z + way.z * l];
    // Its flat side lies on the pile, and its front is the side one sees.
    const along = new Vector3(end[0] - q.x, end[1] - q.y, end[2] - q.z), side = n.clone().cross(along).normalize().multiplyScalar(w), o = n.toArray();
    m.straws.tri(m.straws.v(q.x - side.x, q.y - side.y, q.z - side.z, col, o), m.straws.v(...end, col, o), m.straws.v(q.x + side.x, q.y + side.y, q.z + side.z, col, o));
  }
}

/** a heap of hay with its stalks sticking out */
export function hay(m, r, x, y, z, rx, ry, rz, count = 700, c = STRAW) {
  const first = m.straw.i.length, big = ry > 1.5, slim = (ny) => (big ? 1 - 0.42 * Math.max(0, ny) ** 1.5 : 1); // a tall stack draws in to its pole
  if (big) { m.straw.tube([0, 0.2, 0.4, 0.6, 0.8, 0.93, 1].map((t) => { const b = Math.sqrt(1 - t * t); return [x, y + ry * (0.35 + 0.75 * t) - (t ? 0 : ry * 0.3), z, Math.max(0.05, rx * b * slim(t) * 0.97)]; }), 24, tint(c, 0.72)); m.wood.tube([[x, y, z, 0.07], [x, y + ry * 1.3, z, 0.05]], 6, OAK); }
  else {
    const from = m.straw.p.length; m.straw.stone(x, y + ry * 0.35, z, rx, ry * 0.75, rz, tint(c, 0.72), { seed: x + z, detail: 4, sharp: 0.15, flat: false });
    for (let k = from + 1; k < m.straw.p.length; k += 3) m.straw.p[k] = Math.max(m.straw.p[k], y - 0.005);     // it lies on the boards and doesn't hang through them
  }
  // The village's dice are thrown as often as they always were, or its hens and sheep would move. The straws have dice of their own.
  for (let i = 0; i < 900; i++) { r(); if (y + ry * 0.35 + (1 - r() * 1.15) * ry * 0.74 < y) continue; for (let k = 0; k < 4; k++) r(); }
  strew(m, rng(`hay ${rx}`), first, count, y, 0.008, big, c);
}

/** sheaves leaned together to dry */
export function stook(m, r) {
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, c = Math.cos(a), s = Math.sin(a); m.straw.tube([[c * 0.42, 0, s * 0.42, 0.17], [c * 0.2, 0.55, s * 0.2, 0.1], [c * 0.16, 0.95, s * 0.16, 0.22]], 7, tint(STRAW, 0.8), { rough: 0.3, seed: i }); for (let k = 0; k < 12; k++) { const t = r() * 6.28, d = r() * 0.17, x = c * 0.17 + Math.cos(t) * d, z = s * 0.17 + Math.sin(t) * d, h = r.range(1, 1.28), n = [Math.cos(t), 0.5, Math.sin(t)], q = tint(STRAW, r.range(0.7, 1.35)); const A = m.straws.v(x, 0.8, z, q, n), B = m.straws.v(x + 0.06, 0.8, z, q, n), C = m.straws.v(x + Math.cos(t) * d * 0.9, h, z + Math.sin(t) * d * 0.9, q, n), D = m.straws.v(x + Math.cos(t) * d * 0.9 + 0.07, h - 0.12, z + Math.sin(t) * d * 0.9, q, n); m.straws.tri(A, B, C); m.straws.tri(B, D, C); } }
}

export function barrel(m, r, x, z, k = 1, open = true) { m.wood.tube([[x, 0, z, 0.25 * k], [x, 0.22 * k, z, 0.31 * k], [x, 0.42 * k, z, 0.33 * k], [x, 0.62 * k, z, 0.31 * k], [x, 0.84 * k, z, 0.25 * k]], 14, tint(OLD, r.range(0.75, 1))); for (const h of [0.14, 0.3, 0.55, 0.71]) m.wood.tube([[x, h * k, z, (0.335 - Math.abs(h - 0.42) * 0.2) * k], [x, (h + 0.05) * k, z, (0.335 - Math.abs(h - 0.4) * 0.2) * k]], 14, IRON); if (open) m.wood.tube([[x, 0.8 * k, z, 0.22 * k], [x, 0.845 * k, z, 0.22 * k]], 12, [0.02, 0.03, 0.035]); }

export function basket(m, r, x, y, z, k, fill) { m.straw.tube([[x, y, z, 0.17 * k], [x, y + 0.12 * k, z, 0.22 * k], [x, y + 0.24 * k, z, 0.24 * k]], 12, tint(STRAW, 0.75)); m.straw.tube([[x, y + 0.23 * k, z, 0.255 * k], [x, y + 0.27 * k, z, 0.255 * k]], 12, tint(STRAW, 0.9)); for (let i = 0; i < 16; i++) { const a = r() * 6.28, d = 0.17 * k * Math.sqrt(r()); m.stone.stone(x + Math.cos(a) * d, y + 0.27 * k + r() * 0.05, z + Math.sin(a) * d, 0.055 * k, 0.05 * k, 0.055 * k, tint(hex(r.pick(fill)), r.range(0.8, 1.2)), { detail: 1, sharp: 0.1, flat: false }); } }

export function hive(m, r) { m.wood.box(0, 0.42, 0, 0.32, 0.03, 0.32, OLD); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.wood.beam([a * 0.24, 0, b * 0.24], [a * 0.22, 0.42, b * 0.22], 0.06, 0.06, OAK); for (let i = 0; i < 9; i++) { const t = i / 8, R = 0.27 * Math.sqrt(1 - (t * 0.95) ** 2.4); m.straw.tube([[0, 0.45 + i * 0.058, 0, R], [0, 0.48 + i * 0.058, 0, R + 0.014], [0, 0.507 + i * 0.058, 0, R]], 16, tint(STRAW, r.range(0.85, 1.05))); } m.straw.box(0, 0.49, 0.268, 0.05, 0.025, 0.012, [0.02, 0.015, 0.01]); }

/** a wattle fence along points: stakes with rods woven between */
export function wattle(m, r, pts, height = 0.75) {
  for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.round(L / 0.42), nx = -(bz - az) / L, nz = (bx - ax) / L; const P = []; for (let k = 0; k <= n; k++) { const t = k / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; P.push([x, heightAt(x, z), z]); m.wood.tube([[x, P[k][1] - 0.1, z, 0.026], [x + r.range(-0.03, 0.03), P[k][1] + height + r.range(0, 0.14), z + r.range(-0.03, 0.03), 0.018]], 5, tint(OLD, r.range(0.75, 1.1))); }
    for (let row = 0; row * 0.13 < height - 0.06; row++) { const rod = P.map((q, k) => { const s = ((k + row) % 2 ? 1 : -1) * 0.034; return [q[0] + nx * s, q[1] + 0.06 + row * 0.13 + 0.012 * noise2(k * 0.7 + row * 5, i), q[2] + nz * s, 0.042]; }); if (rod.length > 1) m.wood.tube(rod, 3, tint(hex(0x7d6549), 0.75 + 0.5 * Math.abs(noise2(row * 3.3, i))), { cap: false }); } }
}

/** posts with two or three rails, following the ground */
export function rails(m, r, pts, count = 2) {
  for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2.3)); let last = null;
    for (let k = 0; k <= n; k++) { const t = k / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = heightAt(x, z), h = r.range(0.98, 1.12); const blocked = Math.min(roadDistance(x, z), pathDistance(x, z)) < 0.5; if (blocked) { last = null; continue; } m.wood.beam([x, y - 0.2, z], [x + r.range(-0.05, 0.05), y + h, z + r.range(-0.05, 0.05)], 0.11, 0.1, tint(OLD, r.range(0.75, 1.1)), { wobble: 0.03, seed: k + i * 9 }); if (last) for (let q = 0; q < count; q++) { const yy = 0.42 + q * (0.5 / Math.max(1, count - 1)); m.wood.beam([last[0], last[1] + yy + r.range(-0.04, 0.04), last[2]], [x, y + yy + r.range(-0.04, 0.04), z], 0.05, 0.085, tint(OLD, r.range(0.75, 1.15)), { wobble: 0.03, seed: k * 3 + q }); } last = [x, y, z]; } }
}

/** clothes on a line; the cloth mesher's extra number is how freely a point swings */
export function washing(m, r, [ax, az], [bx, bz]) {
  const ya = heightAt(ax, az), yb = heightAt(bx, bz), L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, line = (t) => [ax + (bx - ax) * t, ya + (yb - ya) * t + 1.95 - 0.5 * t * (1 - t), az + (bz - az) * t];
  for (const [x, z, y] of [[ax, az, ya], [bx, bz, yb]]) m.wood.tube([[x, y - 0.2, z, 0.05], [x, y + 2.05, z, 0.035]], 7, OLD);
  const rope = []; for (let i = 0; i <= 16; i++) rope.push([...line(i / 16), 0.007]); m.wood.tube(rope, 4, STRAW);
  let t = 0.05; while (t < 0.93) { const w = r.range(0.45, 1.25), h = r.range(0.6, 1.25), t2 = t + w / L; if (t2 > 0.96) break; const c = hex(r.pick([0xeee6d4, 0xe8dcc4, 0x6f8fa8, 0xb3583f, 0xd9b45c, 0xf0ebe0, 0x7d8f5a])), cols = 6, rows = 5; let prev = null; for (let i = 0; i <= cols; i++) { const q = line(t + (t2 - t) * i / cols), col = []; for (let j = 0; j <= rows; j++) { const f = j / rows, fold = 0.035 * Math.sin(i * 1.9 + t * 40) * f; col.push(m.cloth.v(q[0] - uz * fold, q[1] - h * f, q[2] + ux * fold, tint(c, 0.95 + 0.05 * Math.sin(i * 1.9 + t * 40)), [-uz, 0.1, ux], f)); } if (prev) for (let j = 0; j < rows; j++) m.cloth.quad(prev[j], col[j], col[j + 1], prev[j + 1]); prev = col; } t = t2 + r.range(0.1, 0.4) / L; }
}

/** rows of vegetables in the dug fields */
export function gardens(m, r) {
  for (const f of FIELDS) { if (f.kind !== 'veg' && f.kind !== 'green') continue; const [U, V] = f.half, near = f.kind === 'veg', gap = near ? 0.95 : 0.8; let row = 0;
    for (let v = -V + 0.8; v < V - 0.5; v += gap, row++) { const kind = near ? ['cabbage', 'leek', 'cabbage', 'pumpkin', 'bean', 'leek', 'cabbage'][Math.floor(row / 2.5) % 7] : 'sprout', step = { cabbage: 0.58, red: 0.58, leek: 0.22, pumpkin: 1.2, bean: 1.1, sprout: 0.5 }[kind];
      for (let u = -U + 0.7; u < U - 0.6; u += step) { if (r() < 0.05) continue; const [x, z] = fromField(f, u + r.range(-0.06, 0.06), v + r.range(-0.06, 0.06)); if (Math.min(roadDistance(x, z), pathDistance(x, z)) < 0.6) continue; const y = heightAt(x, z) + 0.03; m.put(kind, x, y, z); } } }
}
/** a leaf with a folded midrib: out from x, y, z toward a; up is how high it arches, droop how far its tip falls back */
function leaf(m, x, y, z, a, len, wid, up, droop, c, c2 = c) {
  const s = Math.sin(a), k = Math.cos(a), n = 2; let last = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n, l = len * t, h = up * Math.sin(Math.min(1, t * 1.35) * 1.571) - droop * t ** 3, w = wid * Math.sin(3.1416 * Math.min(1, 0.06 + t * 0.94) ** 0.8) + (i ? 0 : wid * 0.12), q = c.map((v, e) => (v + (c2[e] - v) * t) * (0.55 + 0.45 * Math.min(1, t * 2.5)));
    const ruffle = wid > 0.08 ? 1 + 0.22 * Math.sin(i * 2.3 + a * 7) : 1, P = (o, lift, f) => m.v(x + k * l - s * o, y + h + lift, z + s * l + k * o, tint(q, f), [k * 0.35 - s * o * 1.2, 1, s * 0.35 + k * o * 1.2], 0.3);
    const row = [P(w * ruffle, w * 0.25 * ruffle, 1.08), P(0, 0, 0.7), P(-w * (2 - ruffle), w * 0.3 * (2 - ruffle), 1)];
    if (last) for (let e = 0; e < 2; e++) m.quad(last[e], row[e], row[e + 1], last[e + 1]);
    last = row;
  }
}
export function crop(m, r, kind, x, y, z) {
  const s = r.range(0.8, 1.15);
  if (kind === 'cabbage' || kind === 'red') { const c = kind === 'red' ? hex(0x5d3a4c) : hex(0x68894c), o = kind === 'red' ? hex(0x4d4f58) : hex(0x4d7539); for (let i = 0; i < 5; i++) leaf(m, x, y, z, i * 2.4, 0.27 * s, 0.13 * s, 0.11, 0.03, o, tint(o, 1.3)); m.stone(x, y + 0.12 * s, z, 0.125 * s, 0.115 * s, 0.125 * s, c, { detail: 1, sharp: 0.1, flat: false }); for (let i = 0; i < 4; i++) leaf(m, x, y + 0.02, z, i * 2.4 + 1, (0.23 - i * 0.011) * s, 0.1 * s, (0.11 + i * 0.013) * s, 0.0, tint(c, 0.6 + i * 0.04), tint(c, 0.95 + r() * 0.3)); }
  else if (kind === 'leek') for (let i = 0; i < 6; i++) leaf(m, x, y, z, i * 2.4 + r(), 0.2 * s, 0.018, 0.38 * s, 0.08, hex(0x3f6a42), hex(0x6c8e50));
  else if (kind === 'pumpkin') { for (let i = 0; i < 12; i++) { const a = r() * 6.28, d = r() * 0.55; leaf(m, x + Math.cos(a) * d, y + r.range(0.05, 0.2), z + Math.sin(a) * d, r() * 6.28, 0.28, 0.15, 0.08, 0.02, hex(0x4f7a30), hex(0x79993f)); } if (r() < 0.75) m.tube([[x, y - 0.02, z, 0.1 * s], [x, y + 0.07 * s, z, 0.21 * s], [x, y + 0.17 * s, z, 0.22 * s], [x, y + 0.26 * s, z, 0.11 * s], [x, y + 0.24 * s, z, 0.03]], 14, hex(0xc4621f), { rough: 0.12, seed: x }); }
  else if (kind === 'bean') { for (let k = 0; k < 3; k++) { const a = k * 2.09; m.tube([[x + Math.cos(a) * 0.28, y, z + Math.sin(a) * 0.28, 0.016], [x, y + 1.75, z, 0.012]], 4, hex(0x8a6f50)); } for (let i = 0; i < 20; i++) { const t = r(), a = Math.floor(r() * 3) * 2.09, d = 0.28 * (1 - t); leaf(m, x + Math.cos(a) * d, y + t * 1.72, z + Math.sin(a) * d, r() * 6.28, 0.18, 0.09, 0.02, 0.06, hex(0x4f8030, r.range(0.8, 1.3))); } for (let i = 0; i < 5; i++) m.stone(x + r.range(-0.15, 0.15), y + r.range(0.5, 1.6), z + r.range(-0.15, 0.15), 0.022, 0.022, 0.022, hex(0xd8402c), { detail: 0 }); }
  else for (let i = 0; i < 6; i++) leaf(m, x, y, z, i * 2.4 + r(), 0.22 * s, 0.06, 0.15 * s, 0.03, hex(0x4f7d33), hex(0x7fa248));
}

/** a hen or a sheep, shaped once and set about; returned as bare geometry */
export function hen(r, c) {
  const m = new Mesher(); m.stone(0, 0.2, 0, 0.17, 0.12, 0.11, c, { detail: 3, sharp: 0.1, flat: false }); m.tube([[0.1, 0.24, 0, 0.07], [0.155, 0.33, 0, 0.045], [0.17, 0.39, 0, 0.042], [0.175, 0.42, 0, 0.015]], 8, c);
  for (let i = 0; i < 7; i++) m.tube([[-0.11, 0.23, 0, 0.04], [-0.22, 0.34 + 0.02 * Math.sin(i), (i - 3) * 0.018, 0.02], [-0.25, 0.4 - Math.abs(i - 3) * 0.02, (i - 3) * 0.028, 0.004]], 4, tint(c, 0.7));
  m.tube([[0.205, 0.39, 0, 0.014], [0.24, 0.382, 0, 0.002]], 5, hex(0xd9a03a)); for (let i = 0; i < 3; i++) m.stone(0.165 + (i - 1) * 0.018, 0.435, 0, 0.012, 0.02, 0.006, hex(0xc22a20), { detail: 1 }); for (const s of [-1, 1]) { m.tube([[0.01, 0.12, s * 0.045, 0.011], [0.02, 0, s * 0.05, 0.008]], 5, hex(0xc9922e)); m.stone(-0.02, 0.22, s * 0.1, 0.12, 0.07, 0.025, tint(c, 0.82), { detail: 2, sharp: 0.1, flat: false }); m.stone(0.195, 0.4, s * 0.036, 0.006, 0.006, 0.004, [0.01, 0.01, 0.01], { detail: 1, sharp: 0 }); }
  return m.geometry();
}
export function sheep(r, grazing) {
  const m = new Mesher(), wool = hex(0xe6dcc6), face = hex(0x3a332e);
  for (let i = 0; i < 34; i++) { const a = r() * 6.28, b = Math.acos(1 - 2 * r()), n = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]; m.stone(n[0] * 0.46, 0.68 + n[1] * 0.24, n[2] * 0.25, 0.17, 0.16, 0.17, tint(wool, r.range(0.8, 1.05)), { detail: 1, sharp: 0.12, flat: false, seed: i }); }
  const hy = grazing ? 0.22 : 0.98, hx = grazing ? 0.78 : 0.68; m.tube([[0.38, 0.78, 0, 0.14], [0.56, (0.78 + hy) / 2 + 0.04, 0, 0.11], [hx, hy, 0, 0.085]], 9, wool); m.tube([[hx - 0.02, hy + 0.04, 0, 0.085], [hx + 0.1, hy - 0.04, 0, 0.068], [hx + 0.19, hy - (grazing ? 0.12 : 0.07), 0, 0.04]], 9, face); for (const s of [-1, 1]) { m.stone(hx - 0.02, hy + 0.05, s * 0.12, 0.03, 0.02, 0.07, face, { detail: 1, sharp: 0.1 }); for (const x of [-0.28, 0.28]) m.tube([[x, 0.5, s * 0.14, 0.05], [x, 0.24, s * 0.14, 0.032], [x + 0.01, 0, s * 0.14, 0.036]], 7, face); }
  return m.geometry();
}

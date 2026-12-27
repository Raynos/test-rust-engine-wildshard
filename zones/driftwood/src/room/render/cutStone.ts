// Big stones of a made or a weathered shape, in the coast's own paint (cliffPaint.ts): the stone hand of Gullwing Shoals
// and Driftwood's sea arch. A stone is a run of eight-sided sections along a line, chiselled planes across it and soft
// along it, so it reads as one mass and not as a row of boxes. The plan is data: the site lays its solids from it
// (render/sitesGrown.ts), and `buildCutStones` draws it, one mesh and one draw a place.

import * as THREE from 'three';
import { STONE } from './cliffPaint.ts';
import type { StoneKind } from './cliffPaint.ts';
import { T } from './geo.ts';

type G = (x: number, z: number) => number;
type P3 = [number, number, number];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const hash = (a: number, b: number, c = 0): number => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
const LIGHT = [-0.8, 0.6];

/** a section of a stone: its middle, half its width and height, how much of each corner is cut off above and below */
export interface Ring { at: THREE.Vector3; w: number; h: number; cut?: number; low?: number; /** how light it is painted */ lit?: number }
export interface Stone { rings: Ring[]; /** the way the sections' tops look */ up: THREE.Vector3; kind: StoneKind; tint: number; /** how rough the hand was, metres */ rough: number; /** rings whose top wears turf, from and to (whole numbers) */ turf?: [number, number]; green?: number; seed: number }
export interface Block { w: number; h: number; d: number; m: THREE.Matrix4 }
export interface StonePlan { stones: Stone[]; solids: Block[] }

export interface Paint { pos: number[]; nor: number[]; col: number[]; rk: number[] }

/** the corners of a section, from the top left edge round: 0-1 the top, 1-3 the right, 3-5 the foot, 5-7 the left */
function corners(r: Ring, along: THREE.Vector3, up: THREE.Vector3, rough: number, seed: number, i: number): THREE.Vector3[] {
  const side = new THREE.Vector3().crossVectors(up, along).normalize(), u = new THREE.Vector3().crossVectors(along, side).normalize();
  const c = r.cut ?? Math.min(r.w, r.h) * 0.5, l = r.low ?? c, { w, h } = r;
  return ([[-(w - c), h], [w - c, h], [w, h - c], [w, -h + l], [w - l, -h], [-(w - l), -h], [-w, -h + l], [-w, h - c]] as const).map(([x, y], j) => {
    // (the top is walked on: its corners keep their height)
    const jx = (hash(seed, i, j) - 0.5) * rough, jy = j < 2 ? 0 : (hash(seed, i, j + 9) - 0.5) * rough;
    return r.at.clone().addScaledVector(side, x + jx).addScaledVector(u, y + jy);
  });
}

export function carve(s: Stone, out: Paint): void {
  const R = s.rings, n = R.length, S: THREE.Vector3[][] = [], base = new THREE.Color(s.tint), green = new THREE.Color(s.green ?? 0x7cc24c), at: number[] = [0];
  for (let i = 0; i < n; i++) {
    const d = R[Math.min(n - 1, i + 1)].at.clone().sub(R[Math.max(0, i - 1)].at).normalize();
    S.push(corners(R[i], d, s.up, s.rough, s.seed, i));
    if (i) at.push(at[i - 1] + R[i].at.distanceTo(R[i - 1].at));
  }
  const e = new THREE.Vector3(), f = new THREE.Vector3(), face = (i: number, j: number): THREE.Vector3 => {
    const k = (j + 1) % 8;
    return new THREE.Vector3().crossVectors(e.subVectors(S[i + 1][k], S[i][j]), f.subVectors(S[i + 1][j], S[i][k])).normalize();
  };
  // (which way round the sections run is the line's business: a face looks away from the stone's own middle)
  const F = Array.from({ length: n - 1 }, (_, i) => Array.from({ length: 8 }, (_, j) => { const N = face(i, j), m = e.copy(S[i][j]).add(S[i + 1][(j + 1) % 8]).multiplyScalar(0.5).sub(f.copy(R[i].at).add(R[i + 1].at).multiplyScalar(0.5)); return N.dot(m) < 0 ? N.negate() : N; }));
  const put = (p: THREE.Vector3, N: THREE.Vector3, c: P3, k: [number, number, number, number]): void => { out.pos.push(p.x, p.y, p.z); out.nor.push(N.x, N.y, N.z); out.col.push(c[0], c[1], c[2]); out.rk.push(...k); };
  const tri = (a: [THREE.Vector3, THREE.Vector3, P3, [number, number, number, number]], b: typeof a, c: typeof a, N: THREE.Vector3): void => {
    const w = e.subVectors(b[0], a[0]).cross(f.subVectors(c[0], a[0]));
    if (w.lengthSq() < 1e-9) return;
    for (const q of w.dot(N) >= 0 ? [a, b, c] : [a, c, b]) put(...q);
  };
  const tone = (N: THREE.Vector3, lit: number, col: THREE.Color): P3 => {
    const q = N.x * LIGHT[0] + N.z * LIGHT[1], t = lit * (N.y > 0.75 ? 1.05 : N.y < -0.4 ? 0.7 : q < -0.25 ? 0.84 : q < 0.35 ? 0.94 : 1.03);
    return [Math.min(1, col.r * t), Math.min(1, col.g * t * (t < 0.8 ? 0.96 : 1)), Math.min(1, col.b * t * (t < 0.8 ? 1.07 : 1))];
  };
  // metres round the section to each corner, the same at every ring so the drawing does not shear
  const round = [0]; for (let j = 0; j < 8; j++) round.push(round[j] + S[n >> 1][j].distanceTo(S[n >> 1][(j + 1) % 8]));
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < 8; j++) {
    const k = (j + 1) % 8, N = F[i][j], turf = !!s.turf && j === 0 && i >= s.turf[0] && i < s.turf[1], kind = turf ? STONE.turf : s.kind, col = turf ? green : base;
    // (soft along the stone where the line bends gently, a crease where it turns)
    const soft = (q: number): THREE.Vector3 => { const M = F[q]?.[j]; return M && M.dot(N) > 0.72 ? M.clone().add(N).normalize() : N; };
    const n0 = soft(i - 1), n1 = soft(i + 1), l0 = turf ? 1 : R[i].lit ?? 1, l1 = turf ? 1 : R[i + 1].lit ?? 1, u = s.seed * 3.7;
    const a: Parameters<typeof tri>[0] = [S[i][j], n0, tone(N, l0, col), [u + round[j], at[i], kind, 0]], b: typeof a = [S[i][k], n0, tone(N, l0, col), [u + round[j + 1], at[i], kind, 0]];
    const c: typeof a = [S[i + 1][k], n1, tone(N, l1, col), [u + round[j + 1], at[i + 1], kind, 0]], d: typeof a = [S[i + 1][j], n1, tone(N, l1, col), [u + round[j], at[i + 1], kind, 0]];
    tri(a, b, c, N); tri(a, c, d, N);
  }
  // the two ends, a little proud in the middle
  for (const [i, o] of [[0, 1], [n - 1, n - 2]]) {
    const N = R[i].at.clone().sub(R[o].at).normalize(), mid = R[i].at.clone().addScaledVector(N, Math.min(R[i].w, R[i].h) * 0.18), c = tone(N, R[i].lit ?? 1, base), kv = (p: THREE.Vector3): [number, number, number, number] => [p.x * 0.8 + p.z * 0.6, p.y + p.x * 0.3, s.kind, 0];
    for (let j = 0; j < 8; j++) { const p = S[i][j], q = S[i][(j + 1) % 8]; const M = e.subVectors(q, p).cross(f.subVectors(mid, p)).normalize().clone(); if (M.dot(N) < 0) M.negate(); tri([mid, M, c, kv(mid)], [p, M, c, kv(p)], [q, M, c, kv(q)], M); }
  }
}

/** a box whose length runs from `p` to `q`, its top looking `up` */
const between = (p: THREE.Vector3, q: THREE.Vector3, up: THREE.Vector3): THREE.Matrix4 => {
  const z = q.clone().sub(p).normalize(), x = new THREE.Vector3().crossVectors(up, z).normalize(), y = new THREE.Vector3().crossVectors(z, x);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(p.clone().add(q).multiplyScalar(0.5));
};

// ---------------------------------------------------------------- Gullwing Shoals: the hand
const HAND_STONE = 0xe6dac6, HAND_DARK = 0xd4c4ae, BRONZE = 0xc08a3e;
/** where the palm is: its middle, and the height of its walked floor */
export const HAND = { x: -69, z: -52, y: 7 };

export function handPlan(g: G): StonePlan {
  const H = HAND, UP = V(0, 1, 0), stones: Stone[] = [], solids: Block[] = [], kind = STONE.sand;
  const add = (o: Omit<Stone, 'seed' | 'kind'> & { kind?: StoneKind }): void => { stones.push({ kind, ...o, seed: stones.length + 3 }); };
  // the forearm: a ramp out of the plain, elbow under the tide, wrist under the palm. Its flat top is the way up
  const elbow = V(-60.5, -4.4, -33), wrist = V(-68.2, H.y - 1.4, -49.9), n = 4, line = (t: number) => elbow.clone().lerp(wrist, t);
  for (let i = 0; i < n; i++) solids.push({ w: 4.9 - i * 0.35, h: 3.2, d: line(1 / n).distanceTo(elbow) + 0.15, m: between(line(i / n), line((i + 1) / n), UP) });
  add({ rings: [0, 0.14, 0.3, 0.46, 0.62, 0.78, 0.9, 1].map((t, i): Ring => ({ at: line(t), w: 2.75 - 0.75 * t + 0.16 * Math.sin(t * 5), h: 1.6, cut: 0.42, low: 1.15, lit: i === 0 ? 0.8 : 1 })), up: UP, tint: HAND_STONE, rough: 0.16 });
  // a bracelet of old bronze: a broad band between two ridges
  for (const [t0, t1, r, tint] of [[0.795, 0.855, 0.15, BRONZE], [0.782, 0.797, 0.26, 0xd8a458], [0.853, 0.868, 0.26, 0xd8a458]] as const)
    add({ rings: [t0, t1].map((t): Ring => ({ at: line(t).add(V(0, -r * 0.62, 0)), w: 2.75 - 0.75 * t + 0.16 * Math.sin(t * 5) + r, h: 1.6 + r * 0.6, cut: 0.44, low: 1.15 })), up: UP, tint, rough: 0 });
  // the palm: a walked floor over the heel of the hand, which goes down into the islet
  solids.push({ w: 7.2, h: 1.7, d: 6.6, m: T(H.x, H.y - 0.85, H.z) });
  solids.push({ w: 6.0, h: 2.2, d: 5.0, m: T(H.x + 0.1, H.y - 2.7, H.z + 0.1) });
  const foot = Math.min(g(H.x, H.z), g(H.x + 1.4, H.z + 1), g(H.x - 1.4, H.z + 1)) - 0.8;
  solids.push({ w: 3.8, h: H.y - 3.4 - foot, d: 3.4, m: T(H.x + 0.3, (H.y - 3.4 + foot) / 2, H.z + 0.6) });
  add({ rings: ([[3.62, 2.6, 0.85, 0.42], [3.3, 3.5, 1.25, 0.5], [1.6, 3.85, 1.95, 0.55], [-0.6, 3.9, 2.0, 0.55], [-2.4, 3.8, 1.5, 0.5], [-3.55, 3.65, 0.95, 0.4]] as const).map(([z, w, h, cut]): Ring => ({ at: V(H.x, H.y - h, H.z + z), w, h, cut, low: h * 0.85 })), up: UP, tint: HAND_STONE, rough: 0.18 });
  add({ rings: ([[H.y - 2.6, 2.9, 2.6], [H.y - 3.7, 2.35, 2.1], [(H.y + foot) / 2 - 1.2, 2.0, 1.8], [foot, 2.5, 2.2]] as const).map(([y, w, h], i): Ring => ({ at: V(H.x + 0.3, y, H.z + 0.6), w, h, cut: 0.8, lit: [0.8, 0.86, 0.95, 0.9][i] })), up: V(0, 0, 1), tint: HAND_DARK, rough: 0.3 });
  // the two pads of the palm's heel and the line across it are carved into its floor's rim, over the walked height only at the edge
  // four fingers stand up from the far edge and curl over; the thumb from the east side
  const finger = (pts: THREE.Vector3[], w0: number, out: THREE.Vector3): void => {
    const rings: Ring[] = [], m = pts.length - 1;
    for (let k = 0; k < m; k++) {
      const p = pts[k], q = pts[k + 1], w = w0 * (1 - k * 0.1) * 0.5, h = w0 * (0.98 - k * 0.12) * 0.5;
      solids.push({ w: w * 2, h: h * 2, d: p.distanceTo(q) + 0.25, m: between(p, q, out) });
      // a joint is a dark crease between two swellings
      for (const [t, f, lit] of [[k ? 0.05 : 0, k ? 0.93 : 1.1, k ? 0.66 : 0.9], [0.16, 1.12, 1], [0.55, 1.0, 1], [0.86, 1.1, 1]] as const) rings.push({ at: p.clone().lerp(q, t), w: w * f, h: h * f, cut: Math.min(w, h) * 0.62, lit });
    }
    const p = pts[m], d = p.clone().sub(pts[m - 1]).normalize(), w = w0 * 0.4;
    rings.push({ at: p.clone().addScaledVector(d, 0.05), w: w * 0.95, h: w * 0.82, cut: w * 0.5 }, { at: p.clone().addScaledVector(d, 0.3), w: w * 0.6, h: w * 0.5, cut: w * 0.36 });
    add({ rings, up: out, tint: HAND_STONE, rough: 0.07 });
    // a nail on the back of the tip
    const o = out.clone().addScaledVector(d, -out.dot(d)).normalize(), nail = p.clone().addScaledVector(o, w * 0.86).addScaledVector(d, -0.05);
    add({ rings: [-0.36, 0.0, 0.3].map((t, i): Ring => ({ at: nail.clone().addScaledVector(d, t).addScaledVector(o, i === 2 ? -0.08 : 0), w: w * [0.5, 0.6, 0.45][i], h: 0.09, cut: 0.05 })), up: out, tint: HAND_DARK, rough: 0 });
  };
  for (const [dx, h, lean, w] of [[-2.75, 4.0, 0.16, 1.45], [-0.95, 5.0, 0.12, 1.55], [0.9, 4.7, 0.15, 1.5], [2.7, 3.6, 0.2, 1.3]] as const) {
    const pts = [V(H.x + dx, H.y - 0.7, H.z - 3.0)]; let a = -0.32;
    for (let k = 0; k < 3; k++) { const L = h * [0.42, 0.33, 0.25][k]; pts.push(pts[k].clone().add(V(dx * 0.02, Math.cos(a) * L, Math.sin(a) * L))); a += lean + 0.34; }
    finger(pts, w, V(0, 0, -1));
  }
  {
    const pts = [V(H.x + 3.5, H.y - 0.8, H.z + 0.9)]; let a = -0.75;
    for (const L of [2.6, 2.0]) { pts.push(pts[pts.length - 1].clone().add(V(-Math.sin(a) * L, Math.cos(a) * L, -0.25 * L))); a += 0.62; }
    finger(pts, 1.5, V(1, 0, 0));
  }
  // the other way up: a slab off some older wall, leaning from the islet to the palm's west side, and the stone it rests on
  {
    const a = V(-80.4, g(-80.4, -49.9) - 0.2, -49.9), c = V(H.x - 3.3, H.y + 0.02, H.z - 0.2), low = (p: THREE.Vector3): THREE.Vector3 => p.clone().add(V(0, -0.35, 0));
    solids.push({ w: 2.6, h: 0.7, d: a.distanceTo(c), m: between(low(a), low(c), UP) });
    add({ rings: [0, 0.2, 0.42, 0.6, 0.82, 1].map((t, i): Ring => ({ at: a.clone().lerp(c, t).add(V(0, -0.5, 0)), w: [1.2, 1.45, 1.4, 1.5, 1.38, 1.3][i], h: 0.5, cut: 0.12, low: 0.34 })), up: UP, tint: HAND_DARK, rough: 0.14, turf: [0, 1], green: 0x8cc24e });
    const y = g(-76, -51.2);
    add({ rings: [y - 0.8, y + 0.7, y + 1.9, y + 2.5].map((h, i): Ring => ({ at: V(-76 + i * 0.05, h, -51.0), w: [1.15, 0.95, 0.85, 0.7][i], h: [1.0, 0.85, 0.75, 0.6][i], cut: 0.4 })), up: V(0, 0, 1), tint: HAND_DARK, rough: 0.22 });
  }
  // smaller things of the same stone, out where only low tide shows them: a finger, its tip, a broken bowl
  {
    const p = V(-76, g(-76, -33) + 0.35, -33), d = V(Math.sin(0.9), -0.12, Math.cos(0.9));
    solids.push({ w: 1.3, h: 1.2, d: 4.2, m: between(p.clone().addScaledVector(d, -2.1), p.clone().addScaledVector(d, 2.1), UP) });
    add({ rings: ([[-2.1, 0.9], [-1.6, 1.12], [-0.5, 1.0], [0.1, 1.1], [0.35, 0.92], [0.7, 1.05], [1.6, 0.95], [2.2, 0.55]] as const).map(([t, f], i): Ring => ({ at: p.clone().addScaledVector(d, t), w: 0.7 * f, h: 0.62 * f, cut: 0.36 * f, lit: i === 4 ? 0.7 : 1 })), up: UP, tint: HAND_STONE, rough: 0.09 });
    const q = V(-73.6, g(-73.6, -30.6) + 0.3, -30.6);
    solids.push({ w: 1.2, h: 1.1, d: 1.6, m: T(q.x, q.y, q.z, 0.3, 1.5, 0.1) });
    add({ rings: [-0.8, -0.3, 0.4, 0.85].map((t, i): Ring => ({ at: q.clone().add(V(t, -0.2 * t, 0.1 * t)), w: [0.6, 0.7, 0.62, 0.32][i], h: [0.52, 0.6, 0.54, 0.26][i], cut: 0.34 - (i === 3 ? 0.16 : 0) })), up: UP, tint: HAND_STONE, rough: 0.1 });
    const at = (a: number, r: number, y: number): THREE.Vector3 => { const x = -56 + Math.sin(a) * r, z = -50 + Math.cos(a) * r; return V(x, g(x, z) + y, z); };
    for (let i = 0; i < 7; i++) { const a = 0.4 + i * 0.62; solids.push({ w: 1.7, h: 1.0 + 0.3 * (i % 3), d: 0.5, m: T(-56 + Math.sin(a) * 2.6, at(a, 2.6, 0.3).y, -50 + Math.cos(a) * 2.6, 0.25, a, 0) }); }
    for (const [i0, i1] of [[0, 2.7], [3.0, 6.3]]) add({ rings: Array.from({ length: 7 }, (_, k): Ring => { const i = i0 + ((i1 - i0) * k) / 6, tall = 0.5 + 0.28 * Math.sin(i * 2.1) + (k === 0 || k === 6 ? -0.25 : 0); return { at: at(0.1 + i * 0.62, 2.6, tall - 0.4), w: 0.32, h: tall + 0.3, cut: 0.14, low: 0.1 }; }), up: UP, tint: i0 ? HAND_DARK : HAND_STONE, rough: 0.1 });
  }
  return { stones, solids };
}

// ---------------------------------------------------------------- Driftwood: the arch from Nest Head's brow to the stack
/** a natural arch from `a` to `c` (its walked top): `w` wide, humped by `hump`, `mid` thick at the crown and `end` at the springs */
export function archPlan(a: THREE.Vector3, c: THREE.Vector3, w: number, hump: number, mid: number, end: number, tint: number, green: number): StonePlan {
  const n = 8, UP = V(0, 1, 0), solids: Block[] = [], top = (t: number) => a.clone().lerp(c, t).add(V(0, Math.sin(t * Math.PI) * hump, 0));
  const thick = (t: number, e: number) => mid + (end - mid) * Math.pow(Math.abs(2 * t - 1), e), wide = (t: number) => w * (1 + 0.25 * Math.pow(Math.abs(2 * t - 1), 2));
  for (let i = 0; i < n; i++) {
    const p = top(i / n), q = top((i + 1) / n), t = (i + 0.5) / n, h = thick(t, 1.7), m = between(p, q, UP);
    solids.push({ w: wide(t), h, d: p.distanceTo(q) + 0.12, m: m.multiply(T(0, -h / 2, 0)) });
  }
  // the rock runs on past both springs into the land, thicker and rougher as it goes, under a strip of turf worn through in the middle
  const rings: Ring[] = [], N = 14;
  for (let i = 0; i <= N; i++) {
    const t = -0.05 + (1.1 * i) / N, u = Math.min(1, Math.max(0, t)), h = (thick(u, 1.5) * 1.22 + 0.25) / 2, y = t < 0 || t > 1 ? -0.5 : -0.02;
    rings.push({ at: a.clone().lerp(c, t).add(V(0, Math.sin(u * Math.PI) * hump - h + y, 0)), w: wide(u) / 2 + 0.24 + 0.2 * hash(i, 5), h, cut: 0.22, low: h * 1.05 });
  }
  const stone = (r: Ring[], o: Partial<Stone>): Stone => ({ rings: r, up: UP, kind: STONE.sand, tint, rough: 0.34, seed: 21, green, ...o });
  return { solids, stones: [stone(rings, { turf: [0, 4] }), stone(rings.slice(9), { turf: [0, 5], rough: 0.3, seed: 22 })] };
}

/** Driftwood's: walked over, sailed under */
export const driftArch = (g: G): StonePlan => archPlan(V(-69.3, g(-69.3, 39.4) + 0.04, 39.4), V(-62.9, g(-62.9, 23) + 0.04, 23), 2.9, 0.5, 1.5, 4.2, 0xe8a076, 0x7cc24c);

export function paintOf(plan: StonePlan): Paint { const p: Paint = { pos: [], nor: [], col: [], rk: [] }; for (const s of plan.stones) carve(s, p); return p; }

/** a place's stones as a mesh in the cliffs' material */
export function stoneMesh(p: Paint, dx: number, dz: number, mat: THREE.Material): THREE.Mesh {
  const n = p.pos.length / 3, geo = new THREE.BufferGeometry(), nor = new Int8Array(n * 3);
  for (let i = 0; i < nor.length; i++) nor[i] = Math.round(p.nor[i] * 127);
  const pos = new Float32Array(p.pos); for (let i = 0; i < pos.length; i += 3) { pos[i] += dx; pos[i + 2] += dz; }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.col), 3)); geo.setAttribute('aRk', new THREE.BufferAttribute(new Float32Array(p.rk), 4));
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
  return mesh;
}

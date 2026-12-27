// What years on a reef put on the Marigold's planks, so nothing of her that a player walks under is a bare dark
// board: a painted waterline gone chalky, draught marks at bow and stern, colonies of barnacles, weed hanging from
// them, and the paler planks somebody once nailed over her wounds. All of it lies on the kit's hull, which is lofted
// through ship()'s stations (tools/blender/sets/port.py mg_at, mg_pt: `hullPoint` here is the same line).
import * as THREE from 'three';
import { mixc } from '../geo.ts';
import type { Site } from './kit.ts';
import { hullStations } from './ship.ts';
import type { HullStation } from './ship.ts';

const cr = (a: number, b: number, c: number, d: number, t: number): number => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
const lim = (x: number, a: number, b: number): number => Math.min(Math.max(x, a), b);
const KNOT = [0, 0.42, 0.6, 0.86, 1];

/** A point of the hull in the ship's frame and the way it looks out: `a` 0 at the gunwale, .42 at the wale, .6 at the
 *  turn of the bilge, 1 at the keel; `off` metres out from the planking. */
export function hullPoint(S: readonly HullStation[], z: number, a: number, side: 1 | -1, off = 0): { p: THREE.Vector3; n: THREE.Vector3 } {
  z = lim(z, S[0][0], S[S.length - 1][0]);
  let i = 0; while (i < S.length - 2 && S[i + 1][0] <= z) i++;
  const u = S[i], v = S[i + 1], p = S[Math.max(i - 1, 0)], q = S[Math.min(i + 2, S.length - 1)], t = (z - u[0]) / (v[0] - u[0]), lin = u[1] + (v[1] - u[1]) * t;
  const hb = Math.max(0.05, lim(cr(p[1], u[1], v[1], q[1], t), lin - 0.02, lin + 0.1)), keel = lim(cr(p[2], u[2], v[2], q[2], t), Math.min(u[2], v[2]) - 0.05, Math.max(u[2], v[2]));
  const gy = i >= 7 ? cr(p[3], u[3], v[3], q[3], t) : u[3] + (v[3] - u[3]) * t;
  const y1 = Math.max(1, keel + 0.6), y2 = Math.max(-0.3, keel + 0.4), y3 = Math.max(keel, Math.min(keel < 0 ? keel * 0.85 : keel, y2 - 0.1));
  const C = [[hb, gy], [hb * 1.02, y1], [hb * 0.86, y2], [hb * 0.4, y3], [0, keel]];
  const at = (b: number): [number, number] => {
    b = lim(b, 0, 1); let k = 0; while (k < 3 && KNOT[k + 1] <= b) k++;
    const w = (b - KNOT[k]) / (KNOT[k + 1] - KNOT[k]), g = (c: 0 | 1): number => cr(C[Math.max(k - 1, 0)][c], C[k][c], C[k + 1][c], C[Math.min(k + 2, 4)][c], w);
    return [g(0), g(1)];
  };
  const [x, y] = at(a), [x0, y0] = at(a - 0.01), [x1, y1b] = at(a + 0.01), l = Math.hypot(x1 - x0, y1b - y0) || 1, nx = -(y1b - y0) / l, ny = (x1 - x0) / l;
  return { p: new THREE.Vector3(side * Math.max(x + nx * off, 0), y + ny * off, z), n: new THREE.Vector3(side * nx, ny, 0) };
}

/** Dresses a kit hull at `M`. Drawn only: no colliders, and it keeps within a hand of the planks. */
export function dressHull(s: Site, M: THREE.Matrix4, len: number, beam: number): void {
  const S = hullStations(len, beam), open: [number, number] = [S[3][0], S[7][0]], X = new THREE.Vector3(), Y = new THREE.Vector3();
  let seed = 77; const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  /** a frame lying on the planks: x along her toward the bow, y up the planks, z straight out */
  const on = (z: number, a: number, side: 1 | -1, off: number, turn = 0): THREE.Matrix4 => {
    const { p, n } = hullPoint(S, z, a, side, off);
    X.set(hullPoint(S, z + 0.3, a, side).p.x - hullPoint(S, z - 0.3, a, side).p.x, 0, 0.6).normalize();
    const N = n.clone().addScaledVector(X, -n.dot(X)).normalize(); Y.crossVectors(N, X);
    const R = new THREE.Matrix4().makeBasis(side > 0 ? X.clone().negate() : X.clone(), side > 0 ? Y.clone().negate() : Y.clone(), N);
    if (R.elements[5] < 0) R.makeBasis(new THREE.Vector3(-R.elements[0], -R.elements[1], -R.elements[2]), new THREE.Vector3(-R.elements[4], -R.elements[5], -R.elements[6]), N);
    return M.clone().multiply(R.multiply(new THREE.Matrix4().makeRotationZ(turn)).setPosition(p));
  };
  const V = (m: THREE.Matrix4, x: number, y: number, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z).applyMatrix4(m);
  const runs: [number, number][] = [[S[0][0] + 0.25, open[0] + 0.1], [open[1] - 0.1, 11.2]];
  s.plain(() => {
    for (const side of [1, -1] as const) for (const [z0, z1] of runs) {
      // the painted waterline: chalky white, worn through in places
      for (let z = z0; z < z1; z += 0.62) {
        if (rnd() < 0.16) continue;
        const w = 0.6 * (0.7 + 0.3 * rnd()), a = on(z, 0.575, side, 0.055), b = on(Math.min(z + w, z1), 0.575, side, 0.055), h = 0.075, lo = h * (0.55 + 0.45 * rnd());
        s.b.quad(V(a, 0, -h), V(b, 0, -lo), V(b, 0, h), V(a, 0, h * 0.9), mixc(0xe8dcc2, 0xc2a98e, rnd() * 0.6), true);
      }
      // colonies of barnacles under it and over it: a crowd at the middle, strays round it
      for (let z = z0 + 0.6 + rnd() * 0.5; z < z1 - 0.3; z += 1.25 + rnd() * 0.7) {
        const a0 = 0.5 + rnd() * 0.26, n = 12 + Math.floor(rnd() * 9);
        for (let i = 0; i < n; i++) {
          const t = rnd() * 6.283, r = 0.46 * Math.pow(rnd(), 0.8), R = (0.032 + 0.04 * rnd()) * (1.3 - r), m = on(z + Math.cos(t) * r, a0 + Math.sin(t) * r * 0.13, side, 0.035);
          m.multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
          s.b.cyl(R * 0.5, R, R * 0.9, 5, mixc(0xf0e6d2, 0xc7b6b4, rnd()), m, { jitter: 0.05 });
          s.b.cyl(R * 0.3, R * 0.3, R * 0.92, 4, 0x55425a, m, { jitter: 0 });
        }
      }
      // weed: it hangs straight down from where the planks turn under
      for (let z = z0 + 0.3; z < z1; z += 0.5 + rnd() * 1.5) {
        const k = 3 + Math.floor(rnd() * 4);
        for (let i = 0; i < k; i++) {
          const zz = z + i * 0.11, { p, n } = hullPoint(S, zz, 0.5 + rnd() * 0.05, side, 0.06), w = 0.03 + 0.03 * rnd(), L = 0.45 + 0.85 * rnd(), c = mixc(0x3f8a4a, 0x8fae3a, rnd());
          // (down in the world, not in her heeled frame)
          const top = p.applyMatrix4(M), out = n.transformDirection(M).setY(0).normalize(), al = new THREE.Vector3(0, 0, 1).transformDirection(M).setY(0).normalize(), P = (d: number, x: number, o: number): THREE.Vector3 => top.clone().addScaledVector(al, x).addScaledVector(out, o).add(new THREE.Vector3(0, -d, 0));
          s.b.quad(P(0, -w, 0), P(0, w, 0), P(L * 0.55, w * 0.9 + 0.03, 0.05), P(L * 0.55, -w * 0.9 + 0.03, 0.05), c, true);
          s.b.quad(P(L * 0.55, -w * 0.9 + 0.03, 0.05), P(L * 0.55, w * 0.9 + 0.03, 0.05), P(L, 0.02 - w * 0.2, 0.02), P(L, -0.02 - w * 0.2, 0.02), mixc(c, 0x1d4a3e, 0.35), true);
        }
      }
    }
    // draught marks by the stem and the sternpost: VI, V, IIII, III up the planks
    const marks = ['VI', 'V', 'IIII', 'III'];
    for (const side of [1, -1] as const) for (const z of [-12.1, 11.3]) marks.forEach((t, i) => {
      const m = on(z, 0.36 + i * 0.075, side, 0.075); let x = -0.14;
      const stroke = (x0: number, x1: number): void => { const w = 0.024; s.b.quad(V(m, x0 - w, 0.1), V(m, x0 + w, 0.1), V(m, x1 + w, -0.1), V(m, x1 - w, -0.1), 0xefe4cc, true); };
      for (const c of t) if (c === 'I') { stroke(x, x); x += 0.09; } else { stroke(x, x + 0.07); stroke(x + 0.14, x + 0.07); x += 0.21; }
    });
  });
  // old mends: three or four short boards across a wound, no two level, a nail's head at each end (they take the board tile)
  for (const side of [1, -1] as const) for (const [z, a] of [[-11.2, 0.27], [-7.3, 0.5], [6.6, 0.24], [9.6, 0.47], [-9.4, 0.68], [7.9, 0.7]] as const) {
    const n = 3 + Math.floor(rnd() * 2), z0 = z + (rnd() - 0.5) * 0.8;
    for (let i = 0; i < n; i++) {
      const L = 1.15 + 0.5 * rnd(), m = on(z0 + (rnd() - 0.5) * 0.25, a + (i - n / 2) * 0.052, side, 0.085, (rnd() - 0.5) * 0.16);
      s.b.box(L, 0.2, 0.05, [0xb98a58, 0xa67a50, 0xc69a68][i % 3], m, { jitter: 0.05 });
      for (const q of [-1, 1]) s.b.box(0.05, 0.05, 0.02, 0x4a4a58, m.clone().multiply(new THREE.Matrix4().makeTranslation(q * (L / 2 - 0.09), 0, 0.03)), { jitter: 0 });
    }
  }
}

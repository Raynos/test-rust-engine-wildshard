// The Cistern: the padres' water under the cloister, a ring of fourteen stones
// under a round hole in the roof (the rock is cut in world/mission.ts). The
// flock sleep along its north wall.
//
// The roof's ring is modelled twice, whole and broken, and the Brass Bell lies
// in the pool: which of them is there is `setWellBroken`'s to say.
import * as THREE from 'three';
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import type { Hinges } from '../hinges.ts';
import { MISSION, OCULUS, room } from '../mission.ts';
import { BELL, WELL_BROKEN, WELL_WHOLE, brassBell, lyingBell } from '../mission-bell.ts';
import { IRON_DARK, hoop, mbox, rope } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import { turned } from './furniture.ts';
import { BRASS, CLOTH, STONE, STONE_D, STONE_L, TIMBER, TORCH, candle } from './mission.ts';

const WET: Col = 0x3a4034;
const CANVAS: Col = 0x8a7458;
const POOL = { ro: 2.76, ri: 2.2, top: 0.6, water: 0.36 } as const;
const PILLAR = { x: 4.8, z: -1.9, cap: 4.0 } as const;
const ROPE: Col = 0x6e5a3c;
const TAU = Math.PI * 2;

const R = (n: number): number => hash1(Math.round(n * 131.7) + 2203);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const go = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A face of four corners in order round it, turned whichever way looks along `out`. */
export function side(m: MeshBuilder, pts: readonly [V3, V3, V3, V3], out: V3, cols: Col | readonly [Col, Col, Col, Col], gloss = 0): void {
  const c = (Array.isArray(cols) && (cols as readonly unknown[]).length === 4 ? cols : [cols, cols, cols, cols]) as Col[];
  const [a, b, d, e] = pts.map((p, i) => m.vert(p[0], p[1], p[2], c[i]!, gloss)) as [number, number, number, number];
  if (dot(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])), out) >= 0) m.tri(a, b, d).tri(a, d, e);
  else m.tri(a, d, b).tri(a, e, d);
}

/** How high the rock's roof is over the floor, near enough, at (x, z) from the middle of the pool. */
function roofAt(x: number, z: number): number {
  const { c, r, floorY } = room('cistern');
  const [dx, dz] = [(OCULUS.x + x - c[0]) / r[0], (OCULUS.z + z - c[2]) / r[2]];
  return c[1] - floorY + r[1] * Math.sqrt(Math.max(0, 1 - dx * dx - dz * dz));
}

// ------------------------------------------------------------------ stone

/** The pool: fourteen stones cut to the curve, each with its worn edges, wet down the inside to the water. */
function pool(m: MeshBuilder): void {
  const at = (a: number, d: number, y: number): V3 => [Math.sin(a) * d, y, Math.cos(a) * d];
  const { ro, ri, top, water } = POOL;
  const UP: V3 = [0, 1, 0];
  m.grainPush(2);
  for (let i = 0; i < 14; i++) {
    const c = shade(R(i * 5.3) > 0.75 ? STONE_L : STONE, 0.84 + 0.3 * R(i * 3.9));
    const t = top + 0.035 * (R(i * 7.7) - 0.5);
    const e = 0.055 + 0.03 * R(i * 2.1);
    // (each stone in three, or the curve is fourteen flats)
    const [a0, a1] = [(i / 14) * TAU + 0.007, ((i + 1) / 14) * TAU - 0.007];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [lerp(a0, a1, k / 3), lerp(a0, a1, (k + 1) / 3)];
      const mid = (a + b) / 2;
      const [out, inn] = [at(mid, 1, 0), at(mid, -1, 0)];
      const f = shade(c, 0.93 + 0.14 * R(i * 3 + k * 1.7));
      side(m, [at(a, ro, -0.1), at(b, ro, -0.1), at(b, ro, t - e), at(a, ro, t - e)], out, [shade(f, 0.55), shade(f, 0.55), f, f]);
      side(m, [at(a, ro, t - e), at(b, ro, t - e), at(b, ro - e, t), at(a, ro - e, t)], go(out, UP, 1), shade(f, 1.22));
      side(m, [at(a, ro - e, t), at(b, ro - e, t), at(b, ri + e, t - 0.02), at(a, ri + e, t - 0.02)], UP, [shade(f, 1.12), shade(f, 1.12), shade(f, 0.98), shade(f, 0.98)]);
      side(m, [at(a, ri + e, t - 0.02), at(b, ri + e, t - 0.02), at(b, ri, t - 0.02 - e), at(a, ri, t - 0.02 - e)], go(inn, UP, 1), shade(mixCol(f, WET, 0.4), 1.0), 0.15);
      const w = shade(mixCol(f, WET, 0.75), 0.6);
      side(m, [at(a, ri, t - 0.02 - e), at(b, ri, t - 0.02 - e), at(b, ri, water - 0.02), at(a, ri, water - 0.02)], inn, [shade(w, 1.2), shade(w, 1.2), shade(w, 0.6), shade(w, 0.6)], 0.4);
      // the joint's own shade, at either end of the stone
      if (k !== 1) {
        const [q, s] = k ? [a1, 1] : [a0, -1];
        side(m, [at(q, ro, -0.1), at(q, ri, -0.1), at(q, ri, t - 0.05), at(q, ro - 0.02, t - 0.05)], [Math.cos(q) * s, 0, -Math.sin(q) * s], shade(c, 0.42));
      }
    }
  }
  m.grainPop();
  // the water, gone green: paler where the day comes down on it, rings going out from a drip
  const rings: [number, Col][] = [
    [0, [0.1, 0.23, 0.17]], [0.34, [0.085, 0.2, 0.15]], [0.4, [0.13, 0.28, 0.21]], [0.47, [0.075, 0.18, 0.135]],
    [0.84, [0.06, 0.15, 0.115]], [0.9, [0.095, 0.22, 0.165]], [0.98, [0.045, 0.125, 0.095]], [1.5, [0.026, 0.08, 0.062]], [2.24, [0.014, 0.045, 0.036]],
  ];
  const W = 28;
  for (let k = 0; k < rings.length - 1; k++) {
    const [[r0, c0], [r1, c1]] = [rings[k]!, rings[k + 1]!];
    for (let i = 0; i < W; i++) {
      const [a, b] = [(i / W) * TAU, ((i + 1) / W) * TAU];
      side(m, [at(a, r0, water), at(a, r1, water), at(b, r1, water), at(b, r0, water)], UP, [c0, c1, c1, c0], 0.9);
    }
  }
}

/** A pillar of eight sides in five drums, a foot under it, a spreading head, and the block the ribs spring from. */
function pillar(m: MeshBuilder, x: number, z: number, seed: number): void {
  const { cap } = PILLAR;
  m.push().translate(x, 0, z).rotate(0, Math.PI / 8, 0);
  m.grainPush(2);
  const tone = (k: number): Col => shade(STONE, 0.84 + 0.26 * R(seed + k * 3.3));
  turned(m, [[0.68, -0.1], [0.68, 0.3], [0.64, 0.35], [0.54, 0.52], [0.5, 0.55]], 8, shade(STONE_D, 1.05), 0, false, 0);
  const n = 5;
  for (let k = 0; k < n; k++) {
    const [a, b] = [lerp(0.55, cap - 0.72, k / n), lerp(0.55, cap - 0.72, (k + 1) / n)];
    turned(m, [[0.455, a], [0.475, a + 0.025], [0.47, b - 0.025], [0.45, b]], 8, tone(k), 0, false, 0);
  }
  turned(m, [[0.5, cap - 0.72], [0.52, cap - 0.66], [0.5, cap - 0.6], [0.52, cap - 0.56], [0.72, cap - 0.28], [0.76, cap - 0.24], [0.76, cap - 0.02], [0.73, cap]], 8, STONE_L, 0, false, 1);
  m.grainPop();
  m.pop();
  mbox(m, x, cap + 0.7, z, 0.98, 1.4, 0.98, shade(STONE, 0.86));
}

/** A rib of cut stones along `path` (0 to 1), its face to the room; `w` wide, `h` deep, most of it in the rock. */
function rib(m: MeshBuilder, path: (t: number) => V3, n: number, w: number, h: number, seed: number): void {
  const EYE: V3 = [0, 1.8, 0.6];
  const end = (t: number): { p: V3; s: V3; into: V3 } => {
    const p = path(t);
    const d = norm(sub(path(Math.min(1, t + 0.01)), path(Math.max(0, t - 0.01))));
    const s = norm(cross(d, [0, 1, 0]));
    let into = cross(s, d);
    if (dot(into, sub(EYE, p)) < 0) into = go([0, 0, 0], into, -1);
    return { p, s, into };
  };
  const e = 0.05;
  m.grainPush(2);
  for (let i = 0; i < n; i++) {
    const [a, b] = [end((i + 0.025) / n), end((i + 0.975) / n)];
    const c = shade(i % 2 ? STONE : STONE_L, 0.84 + 0.26 * R(seed + i * 2.7));
    /** A corner: across, and back into the rock. */
    const P = (q: typeof a, x: number, back: number): V3 => go(go(q.p, q.s, x), q.into, -back);
    side(m, [P(a, -w / 2 + e, 0), P(a, w / 2 - e, 0), P(b, w / 2 - e, 0), P(b, -w / 2 + e, 0)], a.into, c);
    for (const f of [-1, 1]) {
      side(m, [P(a, f * (w / 2 - e), 0), P(a, (f * w) / 2, e), P(b, (f * w) / 2, e), P(b, f * (w / 2 - e), 0)], go(a.into, a.s, f), shade(c, 1.16));
      side(m, [P(a, (f * w) / 2, e), P(a, (f * w) / 2, h), P(b, (f * w) / 2, h), P(b, (f * w) / 2, e)], go([0, 0, 0], a.s, f), [shade(c, 0.95), shade(c, 0.7), shade(c, 0.7), shade(c, 0.95)]);
    }
    for (const [q, k] of [[a, -1], [b, 1]] as const) side(m, [P(q, -w / 2 + e, 0.004), P(q, w / 2 - e, 0.004), P(q, w / 2, h), P(q, -w / 2, h)], norm(go([0, 0, 0], sub(b.p, a.p), k)), shade(c, 0.4));
  }
  m.grainPop();
}

/** The ribs over the pool, and the front one a man comes in under. */
function vault(m: MeshBuilder): void {
  const { x: px, z: pz, cap } = PILLAR;
  // over the water, pillar to pillar
  const crown = roofAt(0, pz) - 0.3;
  rib(m, (t) => [-Math.cos(t * Math.PI) * (px - 0.2), cap + 0.1 + Math.sin(t * Math.PI) * (crown - cap - 0.1), pz], 15, 0.62, 0.6, 3);
  // from each pillar back into the wall, and up to the ring
  for (const s of [-1, 1]) {
    rib(m, (t) => [s * (px + 0.2 + 1.3 * t), cap + 0.1 + 0.32 * Math.sin(t * 1.5), pz], 3, 0.56, 0.6, 31 + s);
    const [ex, ez] = [s * 1.45, -0.6];
    rib(m, (t) => {
      const [x, z] = [lerp(s * (px - 0.25), ex, t), lerp(pz + 0.25, ez, t)];
      return [x, lerp(cap + 0.15, roofAt(ex, ez) - 0.28, Math.sin(t * 1.5708)), z];
    }, 8, 0.46, 0.6, 41 + s);
  }
  // the front rib, on corbels: the stair comes in on one side and goes down on the other, 4.6 m wide, so nothing of it may
  // come near the floor
  const [fx, fz, spring] = [6.1, 4.9, 2.6];
  rib(m, (t) => [-Math.cos(t * Math.PI) * fx, spring + Math.sin(t * Math.PI) * (roofAt(0, fz) - 0.32 - spring), fz], 21, 0.72, 0.7, 7);
  m.grainPush(2);
  for (const s of [-1, 1])
    for (const [k, w, y0, y1] of [[0, 0.98, -0.2, 0], [1, 0.86, -0.42, -0.2], [2, 0.66, -0.66, -0.42]] as const)
      mbox(m, s * (fx + 0.16 + 0.14 * k), spring + (y0 + y1) / 2, fz, 0.92, y1 - y0 - 0.01, w, shade(k ? STONE : STONE_L, 0.9 + 0.2 * R(k * 3.1 + s)));
  m.grainPop();
}

/** The ring round the hole in the roof. `broken`: half its stones gone and the rest hanging out of true. */
function ring(m: MeshBuilder, broken: boolean): void {
  const n = 12;
  const y = roofAt(0, 0) - 0.34;
  for (let i = 0; i < n; i++) {
    if (broken && R(i * 6.1 + 2) < 0.4) continue;
    const a = ((i + 0.5) / n) * TAU;
    const c = shade(i % 2 ? STONE : STONE_L, 0.92 + 0.3 * R(i * 4.3));
    m.push().translate(Math.sin(a) * 1.56, y, Math.cos(a) * 1.56).rotate(broken ? 0.5 * (R(i * 3) - 0.5) : 0, a, broken ? 0.4 * (R(i * 7) - 0.5) : 0);
    mbox(m, 0, 0.12, 0, 0.8, 0.62, broken ? 0.4 + 0.2 * R(i) : 0.52, c);
    m.pop();
  }
}

/**
 * The shaft, from this ring up to the well-head's (well-head.ts): courses of stone, each with more of the day on it
 * than the one under. It leans half a metre toward +z on the way: the rock's neck does (y 333 to 335.3, some 2 m wide,
 * its middle at z 243.9), and stone that kept to the axis would have the rock standing in it.
 */
function lining(m: MeshBuilder): void {
  const n = 12;
  const y0 = roofAt(0, 0) - 0.2;
  const top = MISSION.top - room('cistern').floorY;
  /** [height over the floor, how far its middle is toward +z, radius] */
  const way = [[y0, 0, 1.25], [top - 3.4, 0.22, 1.14], [top - 3, 0.5, 0.97], [top - 1, 0.5, 0.97], [top - 0.5, 0.1, 1.2], [top, 0, 1.32]] as const;
  const at = (a: number, y: number, back = 0): V3 => {
    let i = 0;
    while (i < way.length - 2 && y > way[i + 1]![0]) i++;
    const [p, q] = [way[i]!, way[i + 1]!];
    const t = (y - p[0]) / (q[0] - p[0]);
    const r = lerp(p[2], q[2], t) + back;
    return [Math.sin(a) * r, y, Math.cos(a) * r + lerp(p[1], q[1], t)];
  };
  // courses between one bend and the next, so that no stone is bent
  const beds: number[] = [y0];
  for (let i = 0; i < way.length - 1; i++) {
    const [p, q] = [way[i]![0], way[i + 1]![0]];
    const k = Math.max(1, Math.round((q - p) / 0.34));
    for (let j = 1; j <= k; j++) beds.push(lerp(p, q, j / k));
  }
  m.grainPush(2);
  for (let r = 0; r < beds.length - 1; r++) {
    const [ya, yb] = [beds[r]!, beds[r + 1]!];
    const lit = lerp(0.7, 1.25, r / (beds.length - 2));
    for (let i = 0; i < n; i++) {
      const [u, v] = [((i + (r % 2) * 0.5) / n) * TAU, ((i + (r % 2) * 0.5 + 1) / n) * TAU];
      const inn: V3 = [-Math.sin((u + v) / 2), 0, -Math.cos((u + v) / 2)];
      const c = shade(mixCol(R(r * 7 + i * 2.3) > 0.6 ? STONE_L : STONE, WET, 0.35 * (1 - r / beds.length)), (0.74 + 0.34 * R(r * 13 + i * 1.7)) * lit);
      const [a, b] = [u + 0.014, v - 0.014];
      side(m, [at(a, ya + 0.012), at(b, ya + 0.012), at(b, yb - 0.012), at(a, yb - 0.012)], inn, [shade(c, 0.86), shade(c, 0.9), shade(c, 1.12), shade(c, 1.08)]);
      // the bed behind, seen in the joints
      side(m, [at(u, ya, 0.03), at(v, ya, 0.03), at(v, yb, 0.03), at(u, yb, 0.03)], inn, shade(STONE_D, 0.34 * lit));
      // and its back: between the ring and the rock one looks up past the shaft, and through it at the sky
      side(m, [at(u, ya, 0.05), at(v, ya, 0.05), at(v, yb, 0.05), at(u, yb, 0.05)], [-inn[0], 0, -inn[2]], shade(STONE_D, 0.3));
    }
  }
  // The rock was cut wider than the shaft, and square: by the ring one looked past the stones into the dark, and at a chink
  // of sky. A collar of flags closes it, two deep; where the rock comes lower than they lie they are in it, out of sight.
  for (const [k, r0, r1] of [[0, 1.24, 2.0], [1, 1.97, 2.9]] as const) for (let i = 0; i < n; i++) {
    const [u, v] = [((i + k * 0.5) / n) * TAU + 0.012, ((i + k * 0.5 + 1) / n) * TAU - 0.012];
    const y = y0 + 0.16 + 0.05 * k;
    const p = (a: number, r: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r];
    const c = shade(mixCol(R(k * 7 + i * 3.7) > 0.5 ? STONE : STONE_D, WET, 0.3), 0.62 + 0.24 * R(i * 1.9 + k));
    side(m, [p(u, r0), p(v, r0), p(v, r1), p(u, r1)], [0, -1, 0], [c, shade(c, 1.1), shade(c, 0.86), shade(c, 0.8)]);
  }
  for (let i = 0; i < n; i++) side(m, [0, 1, 2, 3].map((j): V3 => { const a = ((i + (j === 1 || j === 2 ? 1 : 0)) / n) * TAU; const r = j < 2 ? 1.2 : 2.95; return [Math.sin(a) * r, y0 + 0.24, Math.cos(a) * r]; }) as [V3, V3, V3, V3], [0, -1, 0], shade(STONE_D, 0.18));
  m.grainPop();
}

/** Ring `k` of `n` flags round a well, `r0` to `r1`, each worn to its edges; `skip` leaves out those gone back to dirt. */
export function flagRing(m: MeshBuilder, k: number, r0: number, r1: number, n: number, skip: (s: number, x: number, z: number) => boolean): void {
  const UP: V3 = [0, 1, 0];
  for (let i = 0; i < n; i++) {
    const s = k * 31 + i * 1.9;
    const mid = ((i + 0.5 + 0.5 * (k % 2)) / n) * TAU;
    if (skip(s, Math.sin(mid) * r1, Math.cos(mid) * r1)) continue;
    const cut = (j: number): number => ((j + 0.5 * (k % 2) + 0.3 * (R(k * 17 + (j % n) * 2.3) - 0.5)) / n) * TAU;
    const [a, b] = [cut(i) + 0.022 / r0, cut(i + 1) - 0.022 / r0];
    const c = shade(R(s + 2) > 0.7 ? STONE_D : STONE, 0.6 + 0.24 * R(s));
    const t = 0.016 + 0.01 * R(s + 9);
    const p = (q: number, d: number, y: number): V3 => [Math.sin(q) * d, y, Math.cos(q) * d];
    const [ia, ib, i0, i1] = [a + 0.014 / r0, b - 0.014 / r0, r0 + 0.034, r1 - 0.034];
    side(m, [p(ia, i0, t), p(ib, i0, t), p(ib, i1, t), p(ia, i1, t)], UP, [c, shade(c, 1.08), c, shade(c, 0.94)]);
    const [low, edge] = [-0.03, shade(c, 0.62)];
    side(m, [p(a, r0 + 0.02, low), p(b, r0 + 0.02, low), p(ib, i0, t), p(ia, i0, t)], go(p((a + b) / 2, -1, 0), UP, 1), [edge, edge, c, c]);
    side(m, [p(a, r1 - 0.02, low), p(b, r1 - 0.02, low), p(ib, i1, t), p(ia, i1, t)], go(p((a + b) / 2, 1, 0), UP, 1), [edge, edge, c, c]);
    side(m, [p(a, r0 + 0.02, low), p(a, r1 - 0.02, low), p(ia, i1, t), p(ia, i0, t)], go([-Math.cos(a), 0, Math.sin(a)], UP, 1), [edge, edge, c, c]);
    side(m, [p(b, r0 + 0.02, low), p(b, r1 - 0.02, low), p(ib, i1, t), p(ib, i0, t)], go([Math.cos(b), 0, -Math.sin(b)], UP, 1), [edge, edge, c, c]);
  }
}

/** The floor round the pool: three rings of flags, and some gone back to dirt. */
function flags(m: MeshBuilder): void {
  m.grainPush(2);
  // (the way down goes off on the east side)
  for (const [k, r0, r1, n] of [[0, 2.72, 3.55, 15], [1, 3.55, 4.5, 19], [2, 4.5, 5.5, 23]] as const)
    flagRing(m, k, r0, r1, n, (s, x, z) => R(s + 5) < k * 0.09 || (x > 3.1 && z > 0));
  m.grainPop();
}

// ------------------------------------------------------------------ what the flock have left

/** A blanket rolled up and strapped, along x, its middle at (x, y, z). */
function bedroll(m: MeshBuilder, x: number, y: number, z: number, yaw: number, col: Col): void {
  const [len, r] = [0.86, 0.17];
  m.push().translate(x, y, z).rotate(0, yaw, -Math.PI / 2).translate(0, -len / 2, 0);
  turned(m, [[r - 0.03, 0], [r, 0.04], [r + 0.006, len / 2], [r, len - 0.04], [r - 0.03, len]], 12, col, 0, false, 0);
  // (the end of a roll goes round and round)
  for (const [at, f] of [[0, -1], [len, 1]] as const)
    for (let k = 0; k < 4; k++) {
      const [r0, r1] = [((r - 0.03) * k) / 4, ((r - 0.03) * (k + 1)) / 4];
      for (let i = 0; i < 10; i++) {
        const p = (j: number, d: number): V3 => [Math.sin((j / 10) * TAU) * d, at + f * 0.012 * (k % 2), Math.cos((j / 10) * TAU) * d];
        side(m, [p(i, r0), p(i, r1), p(i + 1, r1), p(i + 1, r0)], [0, f, 0], shade(col, k % 2 ? 0.55 : 1.05));
      }
    }
  for (const u of [0.24, 0.62]) hoop(m, 0, 0, u, r + 0.004, 12, 0.05, 0x4a2a1c);
  m.pop();
}

/** A sack stood up and tied at the neck. */
function sack(m: MeshBuilder, x: number, z: number, h: number, seed: number): void {
  const r = h * 0.4;
  const c = shade(CANVAS, 0.85 + 0.3 * R(seed));
  m.push().translate(x, 0, z).rotate(0.1 * (R(seed + 1) - 0.5), R(seed + 2) * 6, 0.16 * (R(seed + 3) - 0.5));
  turned(m, [[r * 0.86, 0, shade(c, 0.6)], [r * 1.05, h * 0.14], [r, h * 0.42], [r * 0.62, h * 0.7], [r * 0.24, h * 0.8, shade(c, 0.7)], [r * 0.2, h * 0.83, 0x5a4a34], [r * 0.24, h * 0.86], [r * 0.46, h, shade(c, 1.15)]], 9, c, 0, false, 1);
  m.pop();
}

/** The flock's cloth on its pole, hung from (0, y): it has been wet, and its foot is in rags. */
function hanging(m: MeshBuilder, y: number, z: number): void {
  const [w, h, nx, ny] = [1.5, 2.3, 9, 6] as const;
  m.rod([-w / 2 - 0.22, y, z], [w / 2 + 0.22, y, z], 0.032, 0.032, 7, TIMBER, 0);
  for (const s of [-1, 1]) m.blob(s * (w / 2 + 0.24), y, z, 0.055, 0.055, 0.055, 6, 3, IRON_DARK, 0.3);
  const at = (i: number, j: number): V3 => {
    const u = i / nx;
    const v = j / ny;
    const hem = 0.16 + 0.75 * R(i * 3.7 + 1) * R(i * 1.9 + 4);
    const fold = 0.07 * Math.sin(u * 15 + 0.6) * (0.35 + v);
    return [(u - 0.5) * w * (1 - 0.07 * v), y - 0.03 - v * (h - hem * v * v), z + 0.05 + fold];
  };
  const tone = (i: number, j: number): Col => shade(mixCol(CLOTH, 0x2a1012, 0.4 * (j / ny) ** 2), 0.9 + 0.5 * Math.cos((i / nx) * 15 + 0.6));
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const p = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)] as const;
      const c = [tone(i, j), tone(i + 1, j), tone(i + 1, j + 1), tone(i, j + 1)] as const;
      side(m, p, [0, 0, 1], c);
      side(m, p, [0, 0, -1], shade(CLOTH, 0.5));
    }
  // the bell painted on it, worn through in places
  const on = (x: number, v: number): V3 => {
    const p = at((x / (w * (1 - 0.07 * v)) + 0.5) * nx, v * ny);
    return [p[0], p[1], p[2] + 0.012];
  };
  const bell = [[0.07, 0.3], [0.16, 0.36], [0.18, 0.48], [0.29, 0.58]] as const;
  for (let k = 0; k < bell.length - 1; k++)
    for (let i = 0; i < 4; i++) {
      if (R(k * 5 + i * 2.3) < 0.14) continue;
      const [[w0, v0], [w1, v1]] = [bell[k]!, bell[k + 1]!];
      const [a, b] = [-1 + i / 2, -1 + (i + 1) / 2];
      side(m, [on(a * w0, v0), on(b * w0, v0), on(b * w1, v1), on(a * w1, v1)], [0, 0, 1], shade(BRASS, 0.55 + 0.25 * R(k + i * 3)), 0.15);
    }
}

/** Fallen through the roof and lying in the pool, its mouth to the south-east, with what came down with it. */
function fallen(m: MeshBuilder): void {
  // (on its side, the crown sunk lower than the lip)
  m.push();
  m.setMatrix(m.matrix().clone().multiply(lyingBell()));
  brassBell(m);
  m.pop();
  // its rope, come down after it: off the crown, across the water and over the stones
  const w = POOL.water + 0.025;
  const run: V3[] = [];
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    run.push([-1.05 - 0.55 * Math.sin(t * 3.1) + 1.15 * t * t, Math.max(w, 0.66 - 1.5 * t), -0.42 + 2.2 * t + 0.16 * Math.sin(t * 13)]);
  }
  rope(m, run, 0.028, ROPE);
  for (let i = 0; i < 7; i++) {
    const a = 2.2 + i * 0.86;
    const d = 1.45 + 0.5 * R(i * 3.3);
    m.push().translate(Math.sin(a) * d, POOL.water - 0.04 + 0.12 * R(i * 5), Math.cos(a) * d).rotate(R(i) * 1.2, R(i * 2) * 6, R(i * 4) * 1.2);
    mbox(m, 0, 0, 0, 0.5 + 0.2 * R(i * 7), 0.34, 0.4, shade(mixCol(STONE, WET, 0.3), 0.8 + 0.3 * R(i * 9)));
    m.pop();
  }
}

/** The well rope hanging down into the pool, with its bucket. */
function bucket(m: MeshBuilder): void {
  rope(m, [[0.3, 0.86, 0.2], [0.31, 3.4, 0.21], [0.3, 6.2, 0.2]], 0.014, ROPE);
  m.push().translate(0.3, 0.52, 0.2);
  turned(m, [[0.12, 0], [0.155, 0.28]], 10, TIMBER, 0, false, 2);
  turned(m, [[0.11, 0.04, 0x120c08], [0.145, 0.28, shade(TIMBER, 0.7)]], 10, TIMBER, 0, true);
  for (const u of [0.05, 0.22]) hoop(m, 0, 0, u, 0.125 + u * 0.12, 10, 0.03);
  m.pop();
}

export function buildCistern(d: Dresser): void {
  const y = room('cistern').floorY;
  const { x: px, z: pz } = OCULUS;
  d.place(
    px,
    pz,
    0,
    (m) => {
      pool(m);
      for (const s of [-1, 1]) pillar(m, s * PILLAR.x, PILLAR.z, 20 + s * 7);
      vault(m);
      flags(m);
      lining(m);
      d.hinges.piece(WELL_WHOLE, m, true, () => {
        ring(m, false);
        bucket(m);
      });
      d.hinges.piece(WELL_BROKEN, m, false, () => ring(m, true));
      d.hinges.piece(BELL, m, false, () => fallen(m));
      // the flock's things, along the north wall
      hanging(m, 3.9, -4.5);
      for (const [x, h, z] of [[-3.7, 0, -3.35], [-3.6, 0, -3.72], [-3.66, 1, -3.53]] as const) bedroll(m, x, 0.17 + h * 0.3, z, 0.3, h ? CLOTH : shade(0x6a5a48, 1.1 + z * 0.1));
      sack(m, 3.1, -3.75, 0.72, 5);
      sack(m, 3.62, -3.5, 0.56, 8);
      sack(m, 2.72, -4.0, 0.62, 11);
      // the pot they cook in, on three stones over dead coals
      m.push().translate(-1.9, 0, -3.8);
      for (let k = 0; k < 3; k++) mbox(m, Math.sin(k * 2.1) * 0.24, 0.07, Math.cos(k * 2.1) * 0.24, 0.17, 0.16, 0.15, shade(STONE_D, 0.7));
      m.blob(0, 0.02, 0, 0.26, 0.05, 0.26, 7, 2, 0x1c1614, 0);
      turned(m, [[0.12, 0.15], [0.2, 0.21], [0.22, 0.32], [0.19, 0.4], [0.22, 0.43]], 11, IRON_DARK, 0.35, false, 2);
      turned(m, [[0.17, 0.36, 0x0c0a0a], [0.215, 0.43, 0x1c1816]], 11, IRON_DARK, 0.2, true);
      m.pop();
      // candles on the stones, in ones and twos where somebody has knelt
      for (const [a, h] of [[-0.95, 0.2], [-0.86, 0.12], [-0.05, 0.15], [0.98, 0.1], [1.06, 0.18], [1.9, 0.14], [2.55, 0.09], [2.62, 0.17], [-2.3, 0.16], [-1.72, 0.1]] as const) {
        const [x, z] = [Math.sin(a) * 2.5, Math.cos(a) * 2.5];
        m.blob(x, POOL.top, z, 0.065, 0.02, 0.055, 7, 2, 0xd8cdb2, 0);
        candle(m, x, POOL.top, z, h, R(a * 9) > 0.18);
      }
    },
    y,
  );
  d.post(px, y, pz, 2.75, 0.62);
  for (const s of [-1, 1]) d.post(px + s * PILLAR.x, y, pz + PILLAR.z, 0.55, 5);
  // daylight down the well, and its green bounce off the water
  d.lamps.push({ pos: new THREE.Vector3(px, y + 3.2, pz), color: 0xcfe8d8, radius: 15, flicker: 0 });
  d.lamps.push({ pos: new THREE.Vector3(px, y + 0.9, pz), color: 0x3f8f76, radius: 8, flicker: 0.05 });
  d.lamps.push({ pos: new THREE.Vector3(px + 4.4, y + 1.6, pz + 5.4), color: TORCH, radius: 10, flicker: 0.25 });
  d.put('mission_torch', px + 4.6, y + 1.9, pz + 6.4, Math.PI);
}

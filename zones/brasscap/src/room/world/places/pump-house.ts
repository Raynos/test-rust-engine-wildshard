// What the Pump House is built of (mines-north.ts puts it together): the beam
// engine and its wheel, the brick under them, the pit the pump stands in, the
// boiler's fire, the mains.
//
// Data in, triangles out: nothing here touches the page or the live scene.
// Iron has a gloss and no grain; where an edge is worked bright it is a face
// of its own, for a lamp to run along.
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import { IRON_DARK, baulk, hoop, plate, quad, slab, staves, wire } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import type { Near } from './facade.ts';
import { turned } from './furniture.ts';
import { handWheel } from './underhalt.ts';

type P2 = readonly [number, number];

/** The engine's paint, its castings, what the oil rag keeps bright, and its brasses. */
export const GREEN: Col = 0x2c4a3a;
const CAST: Col = 0x37322f;
const BRIGHT: Col = 0x8f857a;
const EDGE: Col = 0xa07c4c;
const BRASS: Col = 0xc9973a;
const RED: Col = 0x9a2a1e;
const BRICK: Col = 0x8a4632;
const MORTAR: Col = 0x3c2a24;
const COPING: Col = 0x8a7e70;

const R = (n: number): number => hash1(Math.round(n * 131.7) + 1511);
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// ------------------------------------------------------------------ iron

/** A bar of iron from a to b, `[across, deep]` at either end; its depth runs the way of `up`. Rivets in a row down both broad faces. */
export function bar(m: MeshBuilder, a: V3, b: V3, sa: P2, sb: P2, col: Col, o: { up?: V3; gloss?: number; rivets?: number; near?: Near } = {}): void {
  const { gloss = 0.35, rivets = 0 } = o;
  const d = norm(add(b, a, -1));
  const s = norm(cross(d, o.up ?? (Math.abs(d[1]) > 0.96 ? [0, 0, 1] : [0, 1, 0])));
  const t = cross(s, d);
  const P = (e: V3, w: number, h: number, l = 0): V3 => [0, 1, 2].map((i) => e[i]! + (s[i]! * w) / 2 + (t[i]! * h) / 2 + d[i]! * l) as V3;
  const ring = (e: V3, [w, h]: P2): V3[] => [P(e, -w, -h), P(e, w, -h), P(e, w, h), P(e, -w, h)];
  const [A, B] = [ring(a, sa), ring(b, sb)];
  [0.72, 0.95, 1.16, 0.95].forEach((k, i) => {
    const j = (i + 1) % 4;
    const c = shade(col, k);
    quad(m, A[j]!, A[i]!, B[i]!, B[j]!, c, c, c, c, gloss);
  });
  const e = shade(col, 1.05);
  quad(m, A[0]!, A[1]!, A[2]!, A[3]!, e, e, e, e, gloss);
  quad(m, B[3]!, B[2]!, B[1]!, B[0]!, e, e, e, e, gloss);
  if (!rivets) return;
  const heads = (): void => {
    for (let k = 0; k < rivets; k++) {
      const u = (k + 0.5) / rivets;
      const at: V3 = [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
      for (const f of [-1, 1]) rivet(m, P(at, f * lerp(sa[0], sb[0], u), 0), [s[0] * f, s[1] * f, s[2] * f], 0.032);
    }
  };
  if (o.near) o.near(26, heads);
  else heads();
}

/** A rivet's head: four small faces that catch a lamp one at a time. */
function rivet(m: MeshBuilder, c: V3, n: V3, r: number, col: Col = EDGE): void {
  const u = norm(cross(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], n));
  const v = cross(n, u);
  const top = add(c, n, r * 0.7);
  const p = (k: number): V3 => add(add(c, u, Math.cos(k * 1.5708) * r), v, Math.sin(k * 1.5708) * r);
  for (let k = 0; k < 4; k++) {
    const [a, b, t] = [p(k), p(k + 1), top].map((q, i) => m.vert(q[0], q[1], q[2], shade(col, i === 2 ? 1.15 : 0.7), 0.5)) as [number, number, number];
    m.tri(a, b, t);
  }
}

/** On the plane z, round the z axis: the face between two radii, turned to +z or to -z. */
function disc(m: MeshBuilder, n: number, z: number, r0: number, r1: number, to: 1 | -1, tone: (k: number) => Col, gloss: number): void {
  const at = (k: number, r: number): V3 => [Math.cos((k / n) * Math.PI * 2) * r, Math.sin((k / n) * Math.PI * 2) * r, z];
  for (let k = 0; k < n; k++) {
    const [i, j] = to > 0 ? [k, k + 1] : [k + 1, k];
    const c = tone(k);
    quad(m, at(i, r0), at(i, r1), at(j, r1), at(j, r0), c, c, c, c, gloss);
  }
}

/** Round the z axis: the band at radius r from z0 to z1, seen from outside or from within. */
function band(m: MeshBuilder, n: number, r: number, z0: number, z1: number, out: boolean, tone: (k: number) => Col, gloss: number): void {
  const at = (k: number, z: number): V3 => [Math.cos((k / n) * Math.PI * 2) * r, Math.sin((k / n) * Math.PI * 2) * r, z];
  for (let k = 0; k < n; k++) {
    const [i, j] = out ? [k, k + 1] : [k + 1, k];
    const c = tone(k);
    quad(m, at(i, z1), at(i, z0), at(j, z0), at(j, z1), c, c, c, c, gloss);
  }
}

/** A shaft or a pin along z. */
export function pin(m: MeshBuilder, x: number, y: number, z0: number, z1: number, r: number, col: Col = BRIGHT, gloss = 0.4, n = 10): void {
  m.push().translate(x, y, 0);
  band(m, n, r, z0, z1, true, (k) => shade(col, 0.8 + 0.3 * R(k)), gloss);
  disc(m, n, z1, 0, r, 1, () => shade(col, 1.1), gloss);
  disc(m, n, z0, 0, r, -1, () => shade(col, 0.8), gloss);
  m.pop();
}

// ------------------------------------------------------------------ the engine

/** The flywheel, in the plane z = 0 round the origin: a rim turned bright on its tread and its lip, eight spokes that flare into it. */
export function flywheel(m: MeshBuilder, r: number, turn: number, near: Near): void {
  const N = 40;
  const [lip, inner, w] = [r - 0.15, r - 0.44, 0.24];
  // (what the lamps do on turned iron: it brightens and dulls round the wheel)
  const steel = (k: number): Col => shade(BRIGHT, 0.72 + 0.5 * Math.abs(Math.cos((k / N) * Math.PI * 2 - 0.9)) ** 3 + 0.08 * R(k));
  const paint = (k: number): Col => shade(GREEN, 0.92 + 0.14 * R(k * 3.3));
  band(m, N, r, -w, w, true, steel, 0.5);
  for (const f of [1, -1] as const) {
    disc(m, N, f * w, lip, r, f, steel, 0.5);
    band(m, N, lip, f > 0 ? w - 0.05 : -w, f > 0 ? w : 0.05 - w, false, () => shade(BRIGHT, 0.5), 0.4);
    disc(m, N, f * (w - 0.05), inner, lip, f, paint, 0.3);
  }
  band(m, N, inner, 0.05 - w, w - 0.05, false, (k) => shade(GREEN, 0.6 + 0.1 * R(k)), 0.3);
  // the spokes: [out from the shaft, half as wide, half as thick]
  const run = [[0.42, 0.25, 0.15], [0.85, 0.15, 0.125], [inner - 0.42, 0.125, 0.1], [inner + 0.02, 0.26, 0.13]] as const;
  for (let i = 0; i < 8; i++) {
    m.push().rotate(0, 0, turn + (i / 8) * Math.PI * 2);
    const at = ([x, h, t]: readonly [number, number, number]): V3[] => [[x, -h * 0.5, t], [x, h * 0.5, t], [x, h, 0], [x, h * 0.5, -t], [x, -h * 0.5, -t], [x, -h, 0]];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [at(run[k]!), at(run[k + 1]!)];
      [1.18, 1.05, 0.8, 0.95, 0.75, 0.7].forEach((s, j) => {
        const c = shade(GREEN, s);
        quad(m, a[(j + 1) % 6]!, a[j]!, b[j]!, b[(j + 1) % 6]!, c, c, c, c, 0.3);
      });
    }
    m.pop();
  }
  // the hub, its brass and the ring of bolts through it
  band(m, 20, 0.56, -0.3, 0.3, true, () => shade(GREEN, 0.9), 0.3);
  for (const f of [1, -1] as const) {
    disc(m, 20, f * 0.3, 0.34, 0.56, f, () => shade(GREEN, 1.12), 0.3);
    band(m, 16, 0.36, f > 0 ? 0.3 : -0.42, f > 0 ? 0.42 : -0.3, true, (k) => shade(BRASS, 0.7 + 0.4 * R(k)), 0.6);
    disc(m, 16, f * 0.42, 0.14, 0.36, f, (k) => shade(BRASS, 0.82 + 0.35 * R(k + 9)), 0.6);
    near(34, () => {
      for (let k = 0; k < 8; k++) rivet(m, [Math.cos(k * 0.7854 + 0.2) * 0.46, Math.sin(k * 0.7854 + 0.2) * 0.46, f * 0.3], [0, 0, f], 0.05, BRASS);
    });
  }
}

/** The beam, about its middle and level along x: a deep web between two flanges worked bright at the edge, ribbed, drawn in to its ends. */
export function walkingBeam(m: MeshBuilder, half: number, near: Near): void {
  const N = 14;
  const L = half + 0.24;
  const [T, F, W] = [0.075, 0.24, 0.06];
  const deep = (x: number): number => lerp(0.6, 0.26, Math.min(1, Math.abs(x) / L) ** 1.35);
  for (let i = 0; i < N; i++) {
    const [a, b] = [-L + (2 * L * i) / N, -L + (2 * L * (i + 1)) / N];
    const [ha, hb] = [deep(a), deep(b)];
    const face = (p: V3, q: V3, r: V3, s: V3, c: Col, k: number, gloss = 0.32): void => quad(m, p, q, r, s, shade(c, k), shade(c, k), shade(c, k), shade(c, k), gloss);
    face([a, ha, F], [b, hb, F], [b, hb, -F], [a, ha, -F], GREEN, 1.25);
    face([a, -ha, -F], [b, -hb, -F], [b, -hb, F], [a, -ha, F], GREEN, 0.66);
    for (const z of [1, -1]) {
      // each of these is seen from +z, or turned about for the other side
      const f = (p: V3, q: V3, r: V3, s: V3, c: Col, k: number, g?: number): void => (z > 0 ? face(p, q, r, s, c, k, g) : face(q, p, s, r, c, k, g));
      f([a, ha - T, z * F], [b, hb - T, z * F], [b, hb, z * F], [a, ha, z * F], EDGE, 1.0 + 0.15 * R(i), 0.5);
      f([a, -ha, z * F], [b, -hb, z * F], [b, T - hb, z * F], [a, T - ha, z * F], EDGE, 0.85 + 0.15 * R(i + 5), 0.5);
      f([a, T - ha, z * F], [b, T - hb, z * F], [b, T - hb, z * W], [a, T - ha, z * W], GREEN, 1.05);
      f([a, ha - T, z * W], [b, hb - T, z * W], [b, hb - T, z * F], [a, ha - T, z * F], GREEN, 0.55);
      f([a, T - ha, z * W], [b, T - hb, z * W], [b, hb - T, z * W], [a, ha - T, z * W], GREEN, 0.86);
    }
  }
  for (const x of [-half + 0.55, -2.55, -1.1, 1.1, 2.55, half - 0.55]) {
    const h = deep(x) - T;
    for (const z of [-1, 1]) slab(m, x, 0, (z * (W + F - 0.03)) / 2, 0.075, h * 2, F - 0.03 - W, shade(EDGE, 0.8), z > 0 ? 'xXZ' : 'xXz', 0.4);
  }
  // the boss it rocks on, and the block at either end
  pin(m, 0, 0, -0.36, 0.36, 0.36, GREEN, 0.3, 18);
  pin(m, 0, 0, -0.44, 0.44, 0.24, BRASS, 0.6, 16);
  for (const x of [-half, half]) {
    slab(m, x, 0, 0, 0.42, 0.62, 0.62, shade(CAST, 1.15), 'xXyYzZ', 0.4);
    pin(m, x, 0, -0.42, 0.42, 0.13, BRASS, 0.6, 12);
  }
  near(30, () => {
    for (const f of [-1, 1]) for (let k = 0; k < 8; k++) rivet(m, [Math.cos(k * 0.7854) * 0.3, Math.sin(k * 0.7854) * 0.3, f * 0.36], [0, 0, f], 0.04, BRASS);
    for (const x of [-half, half]) for (const y of [-0.24, 0.24]) for (const sx of [-0.14, 0.14]) for (const f of [-1, 1]) rivet(m, [x + sx, y, f * 0.31], [0, 0, f], 0.035, BRASS);
  });
}

/** One of the pair of frames the beam rocks on: two riveted legs from the bed at y0 to a bearing at (x, top), tied across, in the plane z. */
export function aFrame(m: MeshBuilder, x: number, z: number, y0: number, top: number, spread: number, near: Near): void {
  const head = top - 0.44;
  const legAt = (sx: number, y: number): number => x + sx * lerp(spread, 0.2, (y - y0) / (head - y0));
  for (const sx of [-1, 1]) {
    bar(m, [x + sx * spread, y0, z], [x + sx * 0.2, head, z], [0.3, 0.46], [0.24, 0.3], CAST, { up: [1, 0, 0], rivets: 12, near });
    slab(m, x + sx * spread, y0 + 0.06, z, 0.86, 0.12, 0.62, shade(CAST, 1.1), 'xXYzZ', 0.4);
    near(30, () => {
      for (const u of [-0.32, 0.32]) for (const f of [-0.2, 0.2]) rivet(m, [x + sx * spread + u, y0 + 0.12, z + f], [0, 1, 0], 0.045, BRASS);
    });
  }
  for (const [y, h] of [[lerp(y0, head, 0.42), 0.24], [lerp(y0, head, 0.8), 0.2]] as const) {
    bar(m, [legAt(-1, y), y, z], [legAt(1, y), y, z], [0.2, h], [0.2, h], shade(CAST, 1.12), {});
    near(34, () => {
      for (const sx of [-1, 1]) for (const f of [-1, 1]) plate(m, [legAt(sx, y), y, z + f * 0.152], [0, 0, f], [1, 0, 0], 0.4, 0.4, 4, shade(CAST, 1.25));
    });
  }
  // the bearing: a table, a brass in two halves, a cap held by bolts
  slab(m, x, head + 0.06, z, 0.96, 0.14, 0.44, shade(CAST, 1.2), 'xXyYzZ', 0.4);
  slab(m, x, top - 0.16, z, 0.66, 0.3, 0.3, shade(BRASS, 0.75), 'xXyYzZ', 0.5);
  pin(m, x, top, z - 0.15, z + 0.15, 0.3, BRASS, 0.6, 16);
  near(30, () => {
    for (const sx of [-1, 1]) m.cyl(x + sx * 0.4, head + 0.1, head + 0.34, z, 0.035, 0.035, 6, BRIGHT, 0.5);
  });
}

/** The cylinder at (x, z), its foot on y0: lagged in mahogany, hooped in brass, a cast cover and a gland the bright rod works through. */
export function cylinder(m: MeshBuilder, x: number, z: number, y0: number, y1: number, r: number, near: Near): void {
  m.push().translate(x, 0, z);
  turned(m, [[r + 0.24, y0], [r + 0.24, y0 + 0.1], [r + 0.1, y0 + 0.14], [r + 0.1, y0 + 0.24]], 20, CAST, 0.4, false, 0);
  staves(m, 0, 0, y0 + 0.24, y1, r, r, 24, 0x5e3020, 5, { gloss: 0.12 });
  for (const u of [0.1, 0.37, 0.64, 0.91]) hoop(m, 0, 0, lerp(y0 + 0.24, y1, u), r, 24, 0.09, BRASS);
  turned(m, [[r + 0.16, y1], [r + 0.16, y1 + 0.13], [r + 0.04, y1 + 0.18], [0.36, y1 + 0.24], [0.33, y1 + 0.36, BRASS], [0.24, y1 + 0.4, BRASS], [0.2, y1 + 0.5, BRASS], [0.09, y1 + 0.52, shade(BRASS, 0.6)]], 20, shade(CAST, 1.15), 0.45, false, 1);
  near(30, () => {
    for (let k = 0; k < 12; k++) rivet(m, [Math.cos(k * 0.5236) * (r + 0.1), y1 + 0.13, Math.sin(k * 0.5236) * (r + 0.1)], [0, 1, 0], 0.045, BRASS);
  });
  m.pop();
}

// ------------------------------------------------------------------ brick

/** A wall of brick in the plane z = 0, facing +z, from x = -w/2 to w/2 and y = 0 to h; where `hole` says so there is none of it. */
export function bricks(m: MeshBuilder, w: number, h: number, seed: number, o: { col?: Col; hole?: (x: number, y: number) => boolean; soot?: (x: number, y: number) => number } = {}): void {
  const { col = BRICK, hole, soot } = o;
  const rows = Math.max(1, Math.round(h / 0.15));
  const dy = h / rows;
  const n = Math.max(1, Math.round(w / 0.37));
  const dx = w / n;
  m.grainPush(2);
  for (let j = 0; j < rows; j++) {
    const y0 = j * dy;
    // the joints of one course fall on the middles of the next
    for (let i = j % 2 ? -1 : 0; i < n; i++) {
      const a = Math.max(-w / 2, -w / 2 + (i + (j % 2 ? 0.5 : 0)) * dx);
      const b = Math.min(w / 2, -w / 2 + (i + (j % 2 ? 1.5 : 1)) * dx);
      const [cx, cy] = [(a + b) / 2, y0 + dy / 2];
      if (hole?.(cx, cy)) continue;
      const t = R(seed * 17.3 + i * 5.1 + j * 31.7);
      const c = shade(t > 0.93 ? mixCol(col, 0x2c2022, 0.6) : t < 0.1 ? mixCol(col, 0xc08a62, 0.35) : col, (0.76 + 0.42 * R(seed + i * 2.9 + j * 7.7)) * (soot?.(cx, cy) ?? 1));
      const mortar = shade(MORTAR, soot?.(cx, cy) ?? 1);
      quad(m, [a, y0, 0], [b, y0, 0], [b, y0 + dy, 0], [a, y0 + dy, 0], mortar);
      quad(m, [a + 0.009, y0 + 0.009, 0.014], [b - 0.009, y0 + 0.009, 0.014], [b - 0.009, y0 + dy - 0.009, 0.014], [a + 0.009, y0 + dy - 0.009, 0.014], shade(c, 0.86), shade(c, 0.9), c, shade(c, 1.06));
    }
  }
  m.grainPop();
}

/** A block of brickwork about (cx, cz), y0 to y1, a course of stone along its top: the faces of it that `faces` names (as `slab`). */
export function plinth(m: MeshBuilder, cx: number, cz: number, y0: number, y1: number, w: number, dep: number, seed: number, faces = 'xXzZ', cap = 0.1): void {
  for (const f of faces) {
    const [yaw, width, out] = f === 'Z' ? [0, w, dep / 2] : f === 'z' ? [Math.PI, w, dep / 2] : f === 'X' ? [Math.PI / 2, dep, w / 2] : [-Math.PI / 2, dep, w / 2];
    m.push().translate(cx, y0, cz).rotate(0, yaw, 0).translate(0, 0, out);
    bricks(m, width, y1 - y0 - cap, seed + f.charCodeAt(0));
    m.pop();
  }
  m.grainPush(2);
  if (cap) {
    const n = Math.max(1, Math.round(w / 0.9));
    for (let i = 0; i < n; i++) slab(m, cx - w / 2 + ((i + 0.5) * w) / n, y1 - cap / 2, cz, w / n - 0.012, cap, dep + 0.08, shade(COPING, 0.86 + 0.24 * R(seed * 3 + i)), 'xXyYzZ');
  } else slab(m, cx, y1 - 0.01, cz, w, 0.02, dep, shade(BRICK, 0.9), 'Y');
  m.grainPop();
}

/**
 * The pump's pit, about the y axis: a kerb of brick under a ring of stones, wet
 * brick down inside it to black water with a lamp's light on it, a rail round.
 */
export function pit(m: MeshBuilder, r: number, near: Near): void {
  const at = (a: number, d: number, y: number): V3 => [Math.sin(a) * d, y, Math.cos(a) * d];
  const S = 16;
  const [ro, ri, top] = [r, r - 0.4, 0.62];
  const TAU = Math.PI * 2;
  m.grainPush(2);
  for (let i = 0; i < S; i++) {
    const [a, b] = [(i / S) * TAU + 0.008, ((i + 1) / S) * TAU - 0.008];
    const c = shade(COPING, 0.8 + 0.3 * R(i * 3.7));
    const y = top + 0.012 * R(i * 9.1);
    quad(m, at(a, ri, y), at(a, ro - 0.03, y), at(b, ro - 0.03, y), at(b, ri, y), shade(c, 0.86), c, c, shade(c, 0.86));
    quad(m, at(a, ro - 0.03, y), at(a, ro, y - 0.03), at(b, ro, y - 0.03), at(b, ro - 0.03, y), shade(c, 1.2));
    quad(m, at(a, ro, y - 0.03), at(a, ro, y - 0.15), at(b, ro, y - 0.15), at(b, ro, y - 0.03), shade(c, 0.9), shade(c, 0.7), shade(c, 0.7), shade(c, 0.9));
    quad(m, at(b, ri, y), at(b, ri, y - 0.15), at(a, ri, y - 0.15), at(a, ri, y), shade(c, 0.7), shade(c, 0.5), shade(c, 0.5), shade(c, 0.7));
    quad(m, at(a, ro, y - 0.15), at(a, ro - 0.06, y - 0.15), at(b, ro - 0.06, y - 0.15), at(b, ro, y - 0.15), shade(c, 0.4));
  }
  // the brick, outside and in
  const B = 22;
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < B; i++) {
      const [a, b] = [((i + (j % 2) * 0.5) / B) * TAU, ((i + 1 + (j % 2) * 0.5) / B) * TAU];
      const [y0, y1] = [j * 0.16, (j + 1) * 0.16];
      const c = shade(BRICK, 0.74 + 0.4 * R(i * 2.3 + j * 11));
      quad(m, at(a, ro - 0.07, y1), at(a, ro - 0.07, y0), at(b, ro - 0.07, y0), at(b, ro - 0.07, y1), shade(MORTAR, 0.9));
      quad(m, at(a + 0.008, ro - 0.055, y1 - 0.01), at(a + 0.008, ro - 0.055, y0 + 0.01), at(b - 0.008, ro - 0.055, y0 + 0.01), at(b - 0.008, ro - 0.055, y1 - 0.01), c, shade(c, 0.86), shade(c, 0.86), c);
      const wet = shade(mixCol(BRICK, 0x1a2a2c, 0.55), (0.34 + 0.2 * j) * (0.8 + 0.4 * R(i * 4.1 + j * 3)));
      quad(m, at(b - 0.008, ri + 0.02, y1 - 0.01), at(b - 0.008, ri + 0.02, y0 + 0.01), at(a + 0.008, ri + 0.02, y0 + 0.01), at(a + 0.008, ri + 0.02, y1 - 0.01), wet, shade(wet, 0.7), shade(wet, 0.7), wet, 0.35);
    }
  }
  m.grainPop();
  // the water: rings spreading from the rod
  const W = 24;
  const rings = [[0, 0.02], [0.22, 0.09], [0.27, 0.03], [0.46, 0.075], [0.52, 0.025], [0.74, 0.055], [0.8, 0.02], [ri + 0.03, 0.03]] as const;
  for (let k = 0; k < rings.length - 1; k++) {
    const [[r0, v0], [r1, v1]] = [rings[k]!, rings[k + 1]!];
    const c = (v: number): Col => [v * 0.5, v * 1.15, v * 1.3];
    for (let i = 0; i < W; i++) {
      const [a, b] = [(i / W) * TAU, ((i + 1) / W) * TAU];
      quad(m, at(a, r0, 0.07), at(a, r1, 0.07), at(b, r1, 0.07), at(b, r0, 0.07), c(v0), c(v1), c(v1), c(v0), 0.8);
    }
  }
  // the wet that runs down the bricks and will not stop
  for (const [a, w] of [[2.4, 0.03], [2.75, 0.02], [3.3, 0.035], [4.0, 0.02], [4.4, 0.028]] as const) quad(m, at(a + w, ri - 0.004, 0.47), at(a + w, ri - 0.004, 0.08), at(a - w, ri - 0.004, 0.08), at(a - w, ri - 0.004, 0.47), [0.1, 0.16, 0.18], [0.2, 0.3, 0.33], [0.2, 0.3, 0.33], [0.1, 0.16, 0.18], 0.8);
  // the rail, on the stones
  const P = 8;
  const rr = r - 0.12;
  for (let i = 0; i < P; i++) {
    const a = ((i + 0.5) / P) * TAU;
    const p = at(a, rr, 0);
    m.push().translate(p[0], 0, p[2]);
    turned(m, [[0.075, top], [0.075, top + 0.03], [0.032, top + 0.05], [0.032, top + 1.02], [0.05, top + 1.05], [0.05, top + 1.1], [0.02, top + 1.14]], 7, IRON_DARK, 0.45, false, 1);
    m.pop();
    for (const y of [top + 0.52, top + 1.0])
      for (let k = 0; k < 2; k++) wire(m, at(a + (k * TAU) / P / 2, rr, y), at(a + ((k + 1) * TAU) / P / 2, rr, y), 0.026, IRON_DARK, 0.45, shade(IRON_DARK, 1.5));
  }
  near(24, () => {
    for (let i = 0; i < P; i++) {
      const p = at(((i + 0.5) / P) * TAU, rr, top + 0.52);
      m.blob(p[0], p[1], p[2], 0.05, 0.05, 0.05, 6, 3, BRASS, 0.55);
    }
  });
}

// ------------------------------------------------------------------ the boiler's front

const ARCH = { w: 0.86, foot: 0.62, spring: 1.12 } as const;
/** Whether (x, y) is in the mouth of the fire. */
const inFire = (x: number, y: number, grow = 0): boolean => {
  const r = ARCH.w / 2 + grow;
  return Math.abs(x) < r && y > ARCH.foot - grow && (y < ARCH.spring || Math.hypot(x, y - ARCH.spring) < r);
};

/** The brick front of the boiler's setting, w by h in the plane z = 0: an arched mouth with the fire in it, its iron door swung wide, the ash pit below. */
export function fireFront(m: MeshBuilder, w: number, h: number, fire: Col, ember: Col): void {
  const r = ARCH.w / 2;
  bricks(m, w, h, 7, { hole: (x, y) => inFire(x, y, 0.05) || (Math.abs(x) < 0.42 && y > 0.14 && y < 0.46), soot: (x, y) => 0.42 + 0.58 * Math.min(1, Math.max(0, (Math.hypot(x, (y - 1.5) * 0.6) - 0.45) / 0.8)) });
  // the ring of bricks on end round the arch, lit from within
  const n = 11;
  const p = (a: number, d: number, z: number): V3 => [Math.cos(a) * d, ARCH.spring + Math.sin(a) * d, z];
  m.grainPush(2);
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * Math.PI + 0.015, ((i + 1) / n) * Math.PI - 0.015];
    const c = shade(mixCol(BRICK, 0xd07a40, 0.3), 0.8 + 0.3 * R(i * 3));
    quad(m, p(a, r, 0.05), p(a, r + 0.24, 0.05), p(b, r + 0.24, 0.05), p(b, r, 0.05), c, shade(c, 0.6), shade(c, 0.6), c);
    quad(m, p(b, r, 0.05), p(b, r, -0.3), p(a, r, -0.3), p(a, r, 0.05), c, mixCol(c, 0xffa040, 0.6), mixCol(c, 0xffa040, 0.6), c);
  }
  const glow = shade(mixCol(BRICK, 0xff9038, 0.55), 1.1);
  for (const s of [-1, 1]) {
    slab(m, s * (r + 0.12), (ARCH.foot + ARCH.spring) / 2, 0.02, 0.24, ARCH.spring - ARCH.foot, 0.06, shade(BRICK, 0.8), 'xXZ');
    const q: V3[] = [[s * r, ARCH.foot, 0.05], [s * r, ARCH.foot, -0.3], [s * r, ARCH.spring, -0.3], [s * r, ARCH.spring, 0.05]];
    if (s < 0) quad(m, q[0]!, q[1]!, q[2]!, q[3]!, shade(BRICK, 0.8), glow, glow, shade(BRICK, 0.8));
    else quad(m, q[1]!, q[0]!, q[3]!, q[2]!, glow, shade(BRICK, 0.8), shade(BRICK, 0.8), glow);
  }
  m.grainPop();
  // the fire: white at the heart of it, a bed of coals along its foot
  const z = -0.3;
  const back = m.vert(0, ARCH.foot + 0.28, z, shade(fire, 1.1), 0);
  const rim: V3[] = [[r, ARCH.foot, z], ...Array.from({ length: 9 }, (_, k) => p((k / 8) * Math.PI, r, z)), [-r, ARCH.foot, z]];
  const ids = rim.map((q, k) => m.vert(q[0], q[1], q[2], shade(k === 0 || k === rim.length - 1 ? fire : ember, 0.55), 0));
  for (let k = 0; k < ids.length; k++) m.tri(back, ids[k]!, ids[(k + 1) % ids.length]!);
  for (let k = 0; k < 9; k++) m.blob(-0.36 + k * 0.09, ARCH.foot + 0.05 + 0.05 * R(k), -0.12 - 0.12 * R(k * 3), 0.085, 0.075, 0.09, 5, 2, R(k * 7) > 0.5 ? ember : shade(ember, 0.28), 0);
  slab(m, 0, ARCH.foot - 0.04, 0.03, ARCH.w + 0.3, 0.09, 0.2, IRON_DARK, 'xXyYZ', 0.4);
  // the ash pit
  quad(m, [-0.42, 0.14, -0.2], [0.42, 0.14, -0.2], [0.42, 0.46, -0.2], [-0.42, 0.46, -0.2], shade(ember, 0.5), shade(ember, 0.5), [0.02, 0.01, 0.01], [0.02, 0.01, 0.01]);
  for (let k = 0; k < 6; k++) slab(m, -0.35 + k * 0.14, 0.3, 0.02, 0.035, 0.32, 0.04, IRON_DARK, 'xXZ', 0.4);
  for (const s of [-1, 1]) slab(m, s * 0.52, 0.3, 0.02, 0.2, 0.36, 0.06, IRON_DARK, 'xXZ', 0.4);
  slab(m, 0, 0.1, 0.05, 1.24, 0.09, 0.14, IRON_DARK, 'xXYZ', 0.4);
  // the door, hung on the left and folded back on the wall: its inside is to the room, scaled by the heat
  m.push().translate(-r - 0.05, 0, 0.08).rotate(0, 0.38, 0);
  const leaf: V3[] = [[-ARCH.w, ARCH.foot, 0], [0, ARCH.foot, 0], [0, ARCH.spring, 0], ...Array.from({ length: 7 }, (_, k): V3 => [-r + Math.cos(((k + 1) / 8) * Math.PI) * r, ARCH.spring + Math.sin(((k + 1) / 8) * Math.PI) * r, 0]), [-ARCH.w, ARCH.spring, 0]];
  const hue = mixCol(IRON_DARK, 0x7a4a34, 0.35);
  m.poly(leaf, hue, 0.35);
  m.poly(leaf.map(([x, y]): V3 => [x, y, -0.05]).reverse(), shade(hue, 0.7), 0.35);
  for (let k = 0; k < leaf.length; k++) {
    const [a, b] = [leaf[k]!, leaf[(k + 1) % leaf.length]!];
    quad(m, [a[0], a[1], -0.05], [b[0], b[1], -0.05], b, a, shade(hue, 1.3), shade(hue, 1.3), shade(hue, 1.3), shade(hue, 1.3), 0.45);
  }
  for (const y of [ARCH.foot + 0.12, ARCH.spring - 0.02]) slab(m, -r, y, 0.012, ARCH.w - 0.06, 0.07, 0.024, shade(hue, 0.85), 'xXyYZ', 0.4);
  slab(m, -ARCH.w + 0.1, 0.92, 0.045, 0.045, 0.22, 0.05, BRASS, 'xXyYZ', 0.5);
  m.pop();
}

/** A boiler's shell or a stack, about the y axis from y0 to y1: plates lapped over each other, each lap riveted round. */
export function plated(m: MeshBuilder, y0: number, y1: number, r0: number, r1: number, laps: number, n: number, col: Col, near: Near): void {
  const step = (y1 - y0) / laps;
  for (let i = 0; i < laps; i++) {
    const [a, b] = [y0 + i * step, y0 + (i + 1) * step];
    const [ra, rb] = [lerp(r0, r1, i / laps), lerp(r0, r1, (i + 1) / laps)];
    turned(m, [[ra + 0.022, a], [ra + 0.022, a + 0.13], [ra, a + 0.135], [rb, b]], n, shade(col, 0.9 + 0.2 * R(i * 3.1 + r0)), 0.38, false, i === laps - 1 ? 1 : i ? 0 : 2);
  }
  near(24, () => {
    for (let i = 0; i < laps; i++) {
      const r = lerp(r0, r1, i / laps) + 0.022;
      for (let k = 0; k < n; k++) {
        // (in the middle of each flat)
        const a = ((k + 0.5) / n) * Math.PI * 2;
        const f = r * Math.cos(Math.PI / n);
        rivet(m, [Math.sin(a) * f, y0 + i * step + 0.065, Math.cos(a) * f], [Math.sin(a), 0, Math.cos(a)], 0.03, shade(col, 1.7));
      }
    }
  });
}

// ------------------------------------------------------------------ pipes

/** An iron main through `knots`, its corners drawn round, flanged and bolted at each elbow and every so often between. */
export function main(m: MeshBuilder, knots: readonly V3[], r: number, col: Col, near: Near, o: { every?: number; n?: number; gloss?: number; bend?: number } = {}): void {
  const { every = 2.6, n = 12, gloss = 0.2, bend = r * 2.5 } = o;
  const line: V3[] = [];
  const joints: { p: V3; t: V3 }[] = [];
  const dir = knots.slice(1).map((b, i) => norm(add(b, knots[i]!, -1)));
  const long = knots.slice(1).map((b, i) => Math.hypot(...add(b, knots[i]!, -1)));
  /** How far short of a corner the straight stops. */
  const cut = (i: number): number => {
    if (i === 0 || i === knots.length - 1) return 0;
    const half = Math.acos(Math.min(1, Math.max(-1, dot(dir[i - 1]!, dir[i]!)))) / 2;
    return Math.min(bend * Math.tan(half), long[i - 1]! * 0.45, long[i]! * 0.45);
  };
  for (let i = 0; i < dir.length; i++) {
    const [a, b, t] = [add(knots[i]!, dir[i]!, cut(i)), add(knots[i + 1]!, dir[i]!, -cut(i + 1)), dir[i]!];
    line.push(a, b);
    const len = Math.hypot(...add(b, a, -1));
    const k = Math.max(1, Math.round(len / every));
    for (let j = 0; j <= k; j++) joints.push({ p: add(a, t, (len * j) / k), t });
    if (i === dir.length - 1) break;
    const corner = knots[i + 1]!;
    const next = add(corner, dir[i + 1]!, cut(i + 1));
    for (let j = 1; j < 5; j++) {
      const u = j / 5;
      line.push([0, 1, 2].map((q) => (1 - u) ** 2 * b[q]! + 2 * u * (1 - u) * corner[q]! + u * u * next[q]!) as V3);
    }
  }
  // the skin: one ring to each point, carried along without a twist
  let u: V3 = norm(cross(dir[0]!, Math.abs(dir[0]![1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const rings = line.map((p, i) => {
    const t = norm(add(line[Math.min(line.length - 1, i + 1)]!, line[Math.max(0, i - 1)]!, -1));
    u = norm(add(u, t, -dot(u, t)));
    const v = cross(t, u);
    return Array.from({ length: n }, (_, k) => {
      const [c, s] = [Math.cos((k / n) * Math.PI * 2), Math.sin((k / n) * Math.PI * 2)];
      return { at: add(add(p, u, c * r), v, s * r), up: u[1] * c + v[1] * s };
    });
  });
  for (let i = 0; i < rings.length - 1; i++)
    for (let k = 0; k < n; k++) {
      const [a, b] = [rings[i]!, rings[i + 1]!];
      const j = (k + 1) % n;
      const c = shade(col, 0.9 + 0.2 * a[k]!.up);
      const e = shade(col, 0.9 + 0.2 * a[j]!.up);
      quad(m, a[k]!.at, a[j]!.at, b[j]!.at, b[k]!.at, c, e, e, c, gloss);
    }
  for (const { p, t } of joints) flange(m, p, t, r, n, col, gloss, near);
}

function flange(m: MeshBuilder, p: V3, t: V3, r: number, n: number, col: Col, gloss: number, near: Near): void {
  const u = norm(cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const v = cross(t, u);
  const [R1, h] = [r * 1.38, Math.max(0.03, r * 0.16)];
  const at = (k: number, d: number, l: number): V3 => {
    const a = (k / n) * Math.PI * 2;
    return add(add(add(p, u, Math.cos(a) * d), v, Math.sin(a) * d), t, l);
  };
  const c = shade(col, 1.12);
  const e = shade(col, 0.7);
  for (let k = 0; k < n; k++) {
    quad(m, at(k, R1, -h), at(k + 1, R1, -h), at(k + 1, R1, h), at(k, R1, h), c, c, c, c, gloss);
    quad(m, at(k, r * 0.98, h), at(k, R1, h), at(k + 1, R1, h), at(k + 1, r * 0.98, h), e, c, c, e, gloss);
    quad(m, at(k + 1, r * 0.98, -h), at(k + 1, R1, -h), at(k, R1, -h), at(k, r * 0.98, -h), e, c, c, e, gloss);
  }
  if (r > 0.12)
    near(22, () => {
      for (let k = 0; k < 8; k++) for (const s of [-1, 1]) rivet(m, at((k + 0.5) * (n / 8), r * 1.19, s * h), [t[0] * s, t[1] * s, t[2] * s], r * 0.1, shade(col, 0.55));
    });
}

// ------------------------------------------------------------------ the driver's stand

/** A dial in the plane z = 0, facing +z: a brass bezel, a cream face with its marks, a red one at the limit, the needle. */
export function dial(m: MeshBuilder, r: number, needle: number): void {
  const n = 18;
  band(m, n, r, 0, 0.09, true, () => shade(BRASS, 0.75), 0.6);
  disc(m, n, 0.09, r * 0.8, r, 1, (k) => shade(BRASS, 0.8 + 0.4 * R(k * 3)), 0.65);
  disc(m, n, 0.075, 0, r * 0.82, 1, () => 0xe6dcc0, 0.1);
  const mark = (a: number, r0: number, r1: number, w: number, z: number, c: Col): void => {
    const [x, y] = [Math.cos(a), Math.sin(a)];
    quad(m, [x * r0 + y * w, y * r0 - x * w, z], [x * r1 + y * w * 0.6, y * r1 - x * w * 0.6, z], [x * r1 - y * w * 0.6, y * r1 + x * w * 0.6, z], [x * r0 - y * w, y * r0 + x * w, z], c);
  };
  for (let k = 0; k < 9; k++) mark(-0.75 + (k / 8) * 4.64, r * 0.62, r * 0.76, r * 0.03, 0.079, k < 2 ? RED : 0x2a2220);
  mark(needle, -r * 0.16, r * 0.66, r * 0.045, 0.084, 0x1a1414);
  disc(m, 8, 0.088, 0, r * 0.1, 1, () => BRASS, 0.6);
}

/**
 * Where the driver stands: a case with three dials over it, and across its front the
 * manifold with a stop valve to each dial. The middle spindle has lost its wheel, and
 * says so on a tag. About its own middle, y = 0 the floor, facing +z.
 */
export function valveStand(m: MeshBuilder, near: Near): void {
  const wood = 0x4a2c1c;
  slab(m, 0, 0.05, 0, 1.86, 0.1, 0.66, CAST, 'xXYzZ', 0.4);
  slab(m, 0, 0.53, 0, 1.7, 0.86, 0.5, wood, 'xXzZ', 0.08);
  for (const x of [-0.57, 0, 0.57]) {
    slab(m, x, 0.53, 0.262, 0.46, 0.62, 0.024, shade(wood, 1.28), 'xXyYZ', 0.08);
    slab(m, x, 0.53, 0.276, 0.34, 0.5, 0.012, shade(GREEN, 0.9), 'xXyYZ', 0.2);
  }
  for (const x of [-0.85, 0.85]) slab(m, x, 0.53, 0.25, 0.05, 0.86, 0.05, BRASS, 'xXzZ', 0.55);
  slab(m, 0, 1.0, 0.02, 1.86, 0.07, 0.62, BRASS, 'xXyYzZ', 0.5);
  // the board of dials
  slab(m, 0, 1.55, -0.2, 1.74, 1.02, 0.09, wood, 'xXyYzZ', 0.08);
  for (const [x, y, w, h] of [[0, 2.08, 1.84, 0.06], [-0.88, 1.55, 0.05, 1.02], [0.88, 1.55, 0.05, 1.02]] as const) slab(m, x, y, -0.18, w, h, 0.15, BRASS, 'xXyYzZ', 0.5);
  for (const [x, a] of [[-0.55, 2.5], [0, 2.9], [0.55, 2.8]] as const) {
    m.push().translate(x, 1.64, -0.155);
    dial(m, 0.25, a);
    m.pop();
    slab(m, x, 1.2, -0.15, 0.3, 0.08, 0.012, BRASS, 'xXyYZ', 0.5);
    wire(m, [x, 1.39, -0.12], [x, 1.03, -0.1], 0.016, BRASS, 0.6);
  }
  // the manifold and its valves
  const mz = 0.44;
  main(m, [[-0.95, 0, mz], [-0.95, 0.72, mz], [0.95, 0.72, mz], [0.95, 0, mz]], 0.085, 0x4a4642, near, { every: 0.64, n: 8, gloss: 0.35, bend: 0.2 });
  for (const x of [-0.6, 0, 0.6]) {
    m.push().translate(x, 0.72, mz).rotate(0.64, 0, 0);
    turned(m, [[0.13, -0.12], [0.13, 0.08], [0.09, 0.12], [0.09, 0.17], [0.05, 0.2]], 8, CAST, 0.4, false, 1);
    m.cyl(0, 0.2, 0.42, 0, 0.022, 0.022, 6, BRIGHT, 0.6);
    if (x) {
      m.push().translate(0, 0.42, 0).rotate(-Math.PI / 2, 0, 0).scale(0.46);
      handWheel(m, 0.46, RED);
      m.pop();
    } else m.cyl(0, 0.42, 0.49, 0, 0.018, 0.018, 4, [0.9, 0.9, 0.95], 0.8);
    m.pop();
  }
  m.box(0.07, 0.98, mz + 0.2, 0.1, 0.14, 0.01, 0xe0d8c0, 0);
}

// ------------------------------------------------------------------ all of it, where it stands

/** Where the engine stands, y over the floor: the beam's middle and its half length, the wheel, and what hangs from either end. */
export const ENGINE = (() => {
  const beam = { x: 301.1, y: 7.45, z: 55.5, tilt: 0.1, half: 4.3 };
  const reach = beam.half * Math.cos(beam.tilt);
  return { beam, cyl: beam.x - reach, pit: beam.x + reach, pitR: 1.5, wheel: { x: 299.3, y: 4.05, z: 57.62, r: 3.5 }, bed: 0.9, kerb: { half: 2.5, z: 0.62, h: 0.42 }, stand: { x: 304.9, z: 57.95 }, boiler: { x: 300.3, z: 48.3 } } as const;
})();

/** The engine on its bed, the wheel in its kerb, the pit, the driver's stand. y = 0 is the floor. */
export function engine(m: MeshBuilder, near: Near): void {
  const { beam, cyl, pit: px, pitR, wheel, bed, kerb, stand } = ENGINE;
  const { x: bx, y: by, z: bz, tilt, half } = beam;
  const drop = half * Math.sin(tilt);
  // ---- the bed: brick, two iron girders along it, the feet bolted down through them
  plinth(m, 299.8, bz, 0, bed, 8.5, 2.4, 1, 'xXzZ', 0.12);
  // ---- the cylinder, its rod, the valve chest on its north side
  cylinder(m, cyl, bz, bed, 4.3, 0.86, near);
  m.cyl(cyl, 4.7, by - drop - 0.5, bz, 0.055, 0.055, 8, [0.5, 0.5, 0.52], 0.7);
  slab(m, cyl, 2.6, bz - 1.02, 0.72, 2.7, 0.5, CAST, 'xXyYz', 0.4);
  slab(m, cyl, 2.6, bz - 1.29, 0.52, 2.3, 0.05, GREEN, 'xXyYz', 0.3);
  for (const sx of [-0.2, 0.2]) m.cyl(cyl + sx, 3.95, 6.3, bz - 1.02, 0.024, 0.024, 6, BRIGHT, 0.55);
  slab(m, cyl, 6.32, bz - 0.78, 0.6, 0.06, 0.6, BRIGHT, 'xXyYzZ', 0.5);
  m.push().translate(cyl + 0.25, 3.0, bz + 0.86);
  dial(m, 0.17, 2.2);
  m.pop();
  // ---- the frames, the beam on them
  for (const z of [bz - 0.78, bz + 0.78]) aFrame(m, bx, z, bed, by, 2.1, near);
  for (const sx of [-1, 1]) bar(m, [bx + sx * 1.3, 3.3, bz - 0.78], [bx + sx * 1.3, 3.3, bz + 0.78], [0.14, 0.18], [0.14, 0.18], shade(CAST, 1.1));
  pin(m, bx, by, bz - 1.0, bz + 1.0, 0.16, BRIGHT, 0.5);
  m.push().translate(bx, by, bz).rotate(0, 0, tilt);
  walkingBeam(m, half, near);
  pin(m, -1.8, 0, -0.3, 1.95, 0.1, BRIGHT, 0.2);
  pin(m, 1.8, 0, -0.34, 0.34, 0.1, BRIGHT, 0.3);
  // the parallel motion over the cylinder
  for (const z of [-0.36, 0.36]) {
    bar(m, [-half, 0, z], [-half + 0.1, -0.52, z], [0.05, 0.1], [0.05, 0.1], BRIGHT, { gloss: 0.5 });
    bar(m, [-half + 1.3, -0.1, z], [-half + 0.1, -0.52, z], [0.04, 0.08], [0.04, 0.08], BRIGHT, { gloss: 0.5 });
  }
  slab(m, -half + 0.1, -0.52, 0, 0.16, 0.16, 0.86, BRASS, 'xXyYzZ', 0.55);
  m.pop();
  // ---- the pump rod: a balk of pine strapped in iron, in its guides, down into the water
  const top = by + drop;
  slab(m, px, (top - 0.35) / 2, bz, 0.3, top - 0.35, 0.3, 0x4a2418, 'xXzZ');
  for (let y = 1.15; y < top - 0.9; y += 0.95) {
    slab(m, px, y, bz, 0.36, 0.15, 0.36, CAST, 'xXyYzZ', 0.35);
    near(26, () => {
      for (const f of [-1, 1]) for (const s of [-0.09, 0.09]) rivet(m, [px + s, y, bz + f * 0.18], [0, 0, f], 0.03);
    });
  }
  slab(m, px, top - 0.42, bz, 0.4, 0.7, 0.4, shade(BRASS, 0.6), 'xXyYzZ', 0.5);
  // ---- the pit
  m.push().translate(px, 0, bz);
  pit(m, pitR, near);
  m.pop();
  // ---- the wheel, in a kerb of brick with a rail along it
  const { x: wx, y: wy, z: wz, r } = wheel;
  for (const s of [-1, 1]) {
    plinth(m, wx, wz + s * (kerb.z - 0.14), 0, kerb.h, kerb.half * 2, 0.28, 11 + s, s > 0 ? 'xXzZ' : 'xXz', 0.08);
    // its bearings stand on the kerb
    bar(m, [wx, kerb.h, wz + s * 0.6], [wx, wy - 0.2, wz + s * 0.6], [0.24, 1.0], [0.2, 0.42], GREEN, { up: [1, 0, 0], gloss: 0.3, rivets: 9, near });
    slab(m, wx, wy - 0.16, wz + s * 0.6, 0.62, 0.24, 0.3, shade(CAST, 1.2), 'xXyYzZ', 0.4);
    pin(m, wx, wy, wz + s * 0.6 - 0.16, wz + s * 0.6 + 0.16, 0.24, BRASS, 0.6, 14);
  }
  m.push().translate(wx, wy, wz);
  flywheel(m, r, 0.2, near);
  pin(m, 0, 0, -0.78, 0.86, 0.13, BRIGHT, 0.5, 12);
  m.pop();
  const rail = wz + kerb.z - 0.14;
  for (const s of [-1, 1]) {
    const [a, b] = [wx + s * 0.62, wx + s * (kerb.half - 0.12)];
    for (const x of [a, (a + b) / 2, b]) {
      m.push().translate(x, 0, rail);
      turned(m, [[0.06, kerb.h], [0.06, kerb.h + 0.03], [0.028, kerb.h + 0.05], [0.028, kerb.h + 0.84], [0.045, kerb.h + 0.88], [0.02, kerb.h + 0.95]], 7, IRON_DARK, 0.45, false, 1);
      m.pop();
    }
    for (const y of [0.44, 0.84]) wire(m, [a, kerb.h + y, rail], [b, kerb.h + y, rail], 0.024, IRON_DARK, 0.45, shade(IRON_DARK, 1.4));
  }
  // its crank, and the rod up to the beam's long pin
  {
    const a = 0.65;
    const z = wz - 0.34;
    const p: V3 = [wx + Math.cos(a), wy + Math.sin(a), z];
    bar(m, [wx - Math.cos(a) * 0.24, wy - Math.sin(a) * 0.24, z], add(p, [Math.cos(a), Math.sin(a), 0], 0.16), [0.16, 0.44], [0.16, 0.26], shade(CAST, 1.3), { up: [-Math.sin(a), Math.cos(a), 0] });
    // (oiled steel, dull: pale or polished, a rod took the lamp along its whole length and was the brightest thing in the cave)
    const q: V3 = [bx - 1.8 * Math.cos(tilt), by - 1.8 * Math.sin(tilt), z];
    bar(m, p, q, [0.09, 0.2], [0.09, 0.14], [0.13, 0.13, 0.14], { up: [1, 0, 0], gloss: 0.15 });
    pin(m, p[0], p[1], z - 0.14, z + 0.14, 0.15, BRASS, 0.6, 12);
    pin(m, q[0], q[1], z - 0.1, z + 0.1, 0.16, BRASS, 0.6, 12);
  }
  // ---- the driver's stand
  m.push().translate(stand.x, 0, stand.z);
  valveStand(m, near);
  m.pop();
}

const PLATES: Col = 0x45302a;
const LAGGING: Col = 0xb8ae96;

/** The boiler lying in its brick, its fire looking down the ore line (+x), its stack going up to `stackTop`, and the steam pipe over to the engine. */
export function boiler(m: MeshBuilder, stackTop: number, fire: Col, ember: Col, near: Near): void {
  const { boiler: { x: fx, z }, cyl, beam } = ENGINE;
  plinth(m, 297.0, z, 0, 1.7, 5.7, 2.9, 21, 'xzZ', 0.1);
  plinth(m, fx - 0.25, z, 0, 3.7, 0.5, 3.1, 25, 'xzZ', 0.14);
  m.push().translate(fx, 0, z).rotate(0, Math.PI / 2, 0);
  fireFront(m, 3.1, 3.56, fire, ember);
  // the end plate let into the brick over the fire, its manhole, the glass and the dial he watches
  m.push().translate(0, 2.55, 0).rotate(Math.PI / 2, 0, 0);
  turned(m, [[1.0, 0], [1.0, 0.05], [0.9, 0.075], [0.34, 0.1], [0.34, 0.16], [0.3, 0.17]], 24, CAST, 0.4, false, 1);
  m.pop();
  near(26, () => {
    for (let k = 0; k < 16; k++) rivet(m, [Math.cos(k * 0.3927) * 0.94, 2.55 + Math.sin(k * 0.3927) * 0.94, 0.06], [0, 0, 1], 0.04);
    for (let k = 0; k < 6; k++) rivet(m, [Math.cos(k * 1.0472) * 0.25, 2.55 + Math.sin(k * 1.0472) * 0.25, 0.17], [0, 0, 1], 0.03, BRASS);
  });
  m.push().translate(0.55, 2.95, 0.08);
  dial(m, 0.2, 2.4);
  m.pop();
  slab(m, -0.55, 2.62, 0.13, 0.05, 0.6, 0.05, [0.5, 0.62, 0.66], 'xXyYZ', 0.8);
  for (const y of [2.3, 2.94]) slab(m, -0.55, y, 0.12, 0.1, 0.07, 0.11, BRASS, 'xXyYZ', 0.6);
  m.pop();
  // the shell
  m.push().translate(294.15, 2.25, z).rotate(0, 0, -Math.PI / 2);
  plated(m, 0, 5.7, 1.2, 1.2, 4, 22, PLATES, near);
  m.pop();
  // the dome the steam is drawn from, the safety valve with its weight
  m.push().translate(296.4, 0, z);
  turned(m, [[0.6, 3.3], [0.6, 3.44], [0.46, 3.48], [0.44, 3.95], [0.38, 4.12], [0.24, 4.22], [0.2, 4.24]], 18, 0x9a5a34, 0.5, false, 1);
  m.pop();
  m.push().translate(298.3, 0, z);
  turned(m, [[0.16, 3.4], [0.16, 3.5], [0.09, 3.53], [0.09, 3.74], [0.13, 3.78], [0.05, 3.86]], 10, BRASS, 0.6, false, 1);
  m.pop();
  bar(m, [298.2, 3.84, z], [299.4, 3.9, z], [0.04, 0.06], [0.04, 0.06], BRIGHT, { gloss: 0.5 });
  m.push().translate(299.3, 0, z);
  turned(m, [[0.12, 3.58], [0.13, 3.62], [0.13, 3.8], [0.05, 3.86]], 10, CAST, 0.4, false, 3);
  m.pop();
  // (lagged in canvas and whitewash, down into the valve chest)
  main(m, [[296.4, 4.1, z], [296.4, 4.9, z], [296.4, 4.9, 51.2], [cyl, 4.9, beam.z - 1.02], [cyl, 3.95, beam.z - 1.02]], 0.15, LAGGING, near, { every: 1.4, n: 10, gloss: 0.05 });
  // the stack
  plinth(m, 294.6, z, 1.2, 4.2, 1.5, 1.5, 29, 'xXzZ', 0.14);
  m.push().translate(294.6, 0, z);
  turned(m, [[0.7, 4.2], [0.7, 4.3], [0.56, 4.42]], 16, CAST, 0.4, false, 0);
  plated(m, 4.3, stackTop, 0.5, 0.42, Math.max(2, Math.round((stackTop - 4.3) / 1.9)), 16, 0x4e2a24, near);
  m.pop();
}

/**
 * The rising main: up out of the pit through its stop valve, over the floor on
 * timber bents, along the east wall and down to the drain. `wallAt`: how far
 * the rock is east of the main at a height and a z, for the brackets.
 */
export function risingMain(m: MeshBuilder, col: Col, wallAt: (y: number, z: number) => number, near: Near): void {
  const { pit: px, beam: { z } } = ENGINE;
  const [y, ex, x0] = [5.0, 320.3, px + 0.75];
  main(m, [[x0, 0.1, z], [x0, y, z], [ex, y, z], [ex, y, 63.0], [319.5, 3.4, 64.7], [319.1, 2.36, 65.4]], 0.3, col, near, { every: 2.4 });
  // the main stop valve
  m.push().translate(x0, 0, z);
  turned(m, [[0.44, 1.5], [0.44, 1.6], [0.36, 1.64], [0.46, 1.86], [0.46, 2.14], [0.36, 2.36], [0.44, 2.4], [0.44, 2.5]], 14, shade(col, 0.8), 0.25, false, 3);
  m.push().translate(0.4, 2.0, 0).rotate(0, 0, -Math.PI / 2);
  turned(m, [[0.2, 0], [0.2, 0.12], [0.12, 0.16], [0.12, 0.34]], 10, shade(col, 0.8), 0.25, false, 1);
  m.cyl(0, 0.34, 0.62, 0, 0.03, 0.03, 6, BRIGHT, 0.6);
  m.push().translate(0, 0.6, 0).rotate(-Math.PI / 2, 0, 0).scale(0.7);
  handWheel(m, 0.56, RED);
  m.pop();
  m.pop();
  m.pop();
  for (const x of [310.4, 314.2]) {
    const wood = 0x7a5a40;
    for (const s of [-1, 1]) {
      baulk(m, [x, 0, z + s * 0.95], [x, y - 0.5, z + s * 0.5], 0.23, 0.23, shade(wood, 0.8 + 0.2 * R(x + s)), { arris: true, caps: 0, seed: x + s, k0: 0.7 });
      baulk(m, [x + s * 0.13, 0.5, z - s * 0.95], [x + s * 0.13, y - 1.3, z + s * 0.62], 0.06, 0.15, shade(wood, 0.9), { caps: 3, seed: x + s * 3 });
    }
    baulk(m, [x, y - 0.42, z - 0.8], [x, y - 0.42, z + 0.8], 0.26, 0.22, shade(wood, 1.05), { arris: true, seed: x });
    // the saddle it lies in, and the strap over it
    slab(m, x, y - 0.28, z, 0.26, 0.12, 0.62, CAST, 'xXyYzZ', 0.4);
    m.push().translate(x, y, z).rotate(0, 0, -Math.PI / 2);
    turned(m, [[0.325, -0.06], [0.325, 0.06]], 14, CAST, 0.4, false, 0);
    m.pop();
  }
  for (const zb of [55.9, 58.4, 60.9]) {
    const t = wallAt(y - 0.5, zb);
    bar(m, [ex - 0.34, y - 0.38, zb], [ex + t + 0.2, y - 0.38, zb], [0.12, 0.1], [0.12, 0.1], CAST);
    bar(m, [ex - 0.2, y - 0.42, zb], [ex + t * 0.8 + 0.2, y - 2.0, zb], [0.1, 0.08], [0.1, 0.08], CAST);
  }
}

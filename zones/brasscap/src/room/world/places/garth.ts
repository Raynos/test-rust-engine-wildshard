// What stands in the mission's garth beside the well-head (well-head.ts): the
// dead tree and the flock's warning in it, the padres' graves, and the garden
// beds gone to thorn.
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { hoop, mbox, rope } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import { go, side } from './cistern.ts';
import { turned } from './furniture.ts';
import { gravePiece } from './graves.ts';
import { BONE, BRASS, CLOTH, STONE, STONE_D, STONE_L, skull } from './mission.ts';

const TAU = Math.PI * 2;
const BARK: Col = 0x5c4a3e;
const SOIL: Col = 0x5a3526;
const ROPE: Col = 0x8a7650;
/** The flock's cloth (mission.ts `CLOTH`) where the sun has been at it. A number: these files load each other. */
const RED: Col = 0x842623;
const UP: V3 = [0, 1, 0];

const R = (n: number): number => hash1(Math.round(n * 131.7) + 4409);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const mix = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A crooked limb through `pts`, `rs` thick at each, its bark in ridges that run the whole length of it. */
function limb(m: MeshBuilder, pts: readonly V3[], rs: readonly number[], n: number, seed: number): void {
  const rings = pts.map((p, i) => {
    const d = unit(go(pts[Math.min(i + 1, pts.length - 1)]!, pts[Math.max(i - 1, 0)]!, -1));
    const s = unit(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
    const t = cross(d, s);
    return Array.from({ length: n }, (_, k) => {
      const a = (k / n) * TAU + 0.12 * i;
      const r = rs[i]! * (1 + (n > 5 ? 0.16 * (R(seed + k * 3.1) - 0.5) + 0.12 * (k % 2) : 0));
      const o = go(go([0, 0, 0], s, Math.cos(a)), t, Math.sin(a));
      return { at: go(p, o, r), o };
    });
  });
  for (let i = 0; i < rings.length - 1; i++)
    for (let k = 0; k < n; k++) {
      const [a, b] = [rings[i]!, rings[i + 1]!];
      const j = (k + 1) % n;
      const c = shade(BARK, 0.72 + 0.5 * R(seed * 1.3 + k * 2.7) + 0.12 * (R(seed + i * 5 + k) - 0.5));
      side(m, [a[k]!.at, a[j]!.at, b[j]!.at, b[k]!.at], a[k]!.o, c);
    }
}

/** What grows out of `from` towards `to`: a limb with a kink in it, and smaller ones out of its last half. */
function grow(m: MeshBuilder, from: V3, to: V3, r: number, depth: number, seed: number): void {
  const long = Math.hypot(...go(to, from, -1));
  const kink = (t: number, k: number): V3 => go(mix(from, to, t), [R(seed + k) - 0.5, 0.5 * (R(seed + k + 1) - 0.4), R(seed + k + 2) - 0.5], 0.3 * long * Math.sin(t * Math.PI));
  const pts: V3[] = [from, kink(0.35, 1), kink(0.7, 5), to];
  limb(m, pts, [r, r * 0.8, r * 0.58, depth ? r * 0.42 : 0.006], depth > 1 ? 7 : depth ? 5 : 3, seed);
  if (!depth) return;
  for (let i = 0; i < (depth > 1 ? 3 : 2); i++) {
    const at = i === 0 ? to : mix(pts[i]!, pts[i + 1]!, 0.5);
    const dir = unit(go(go(unit(go(to, from, -1)), [R(seed + i * 7) - 0.5, 0.35 * R(seed + i * 9), R(seed + i * 11) - 0.5], 1.7), UP, 0.12));
    grow(m, at, go(at, dir, long * (0.42 + 0.22 * R(seed + i * 13))), r * (i ? 0.4 : 0.42), depth - 1, seed * 1.31 + i * 17 + 3);
  }
}

/** The dead tree, its foot at the origin. The limb the warning hangs from goes by (1.3, 3.65, 0.35). */
function tree(m: MeshBuilder): void {
  const fork: V3 = [0.3, 2.35, -0.2];
  limb(m, [[-0.02, -0.15, 0.02], [0, 0.22, 0], [0.12, 0.9, 0.05], [0.14, 1.6, -0.1], fork, [0.36, 2.7, -0.2]], [0.5, 0.34, 0.27, 0.25, 0.24, 0.13], 11, 2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.5 * R(i);
    const q = 0.62 + 0.35 * R(i * 3);
    limb(m, [[Math.sin(a) * 0.16, 0.4, Math.cos(a) * 0.16], [Math.sin(a) * 0.36, 0.13, Math.cos(a) * 0.36], [Math.sin(a + 0.2) * q, -0.08, Math.cos(a + 0.2) * q]], [0.15, 0.12, 0.05], 5, 30 + i);
  }
  const bough: V3[] = [[0.24, 2.2, -0.16], [0.62, 2.95, -0.02], [0.92, 3.4, 0.24], [1.34, 3.72, 0.36], [1.75, 4.12, 0.52]];
  limb(m, bough, [0.2, 0.16, 0.13, 0.1, 0.07], 7, 9);
  grow(m, bough[4]!, [2.5, 4.75, 0.35], 0.065, 1, 61);
  grow(m, bough[2]!, [0.95, 4.7, -0.5], 0.085, 1, 71);
  grow(m, [0.26, 2.3, -0.2], [-1.05, 4.3, -0.8], 0.17, 2, 81);
  grow(m, [0.34, 2.6, -0.2], [0.3, 4.55, -0.35], 0.11, 1, 95);
}

/** A robe's hem to its shoulders: rings of [radius, height, fold], fallen in folds that deepen on the way down. */
function robe(m: MeshBuilder, rings: readonly (readonly [number, number, number])[], n: number, col: Col, squash: number): void {
  const at = ([r, y, f]: readonly [number, number, number], k: number): V3 => {
    const a = (k / n) * TAU;
    const w = r * (1 + f * Math.cos(a * 6 + 0.7) + 0.5 * f * Math.cos(a * 11 + 2 * R(k % n)));
    return [Math.sin(a) * w, y - (f > 0.15 ? 0.16 * R((k % n) * 3.7) * R((k % n) * 1.9) : 0), Math.cos(a) * w * squash];
  };
  for (let i = 0; i < rings.length - 1; i++)
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * TAU;
      const fold = (j: number, f: number): number => 0.78 + (f ? 0.42 * Math.cos((j / n) * TAU * 6 + 0.7) : 0.2);
      const tone = (j: number, q: number): Col => shade(mixCol(col, 0x3a2620, 0.55 * (1 - q / (rings.length - 1)) ** 2), fold(j, rings[q]![2]));
      side(m, [at(rings[i]!, k), at(rings[i]!, k + 1), at(rings[i + 1]!, k + 1), at(rings[i + 1]!, k)], [Math.sin(a), 0, Math.cos(a)], [tone(k, i), tone(k + 1, i), tone(k + 1, i + 1), tone(k, i + 1)]);
      // (the lining: the hem is seen from below)
      if (i < 2) side(m, [at(rings[i]!, k), at(rings[i]!, k + 1), at(rings[i + 1]!, k + 1), at(rings[i + 1]!, k)], [-Math.sin(a), 0, -Math.cos(a)], shade(col, 0.32));
    }
}

/** The flock's warning to the next padre: bones in one of their own robes, a bell round its neck. Its rope is at the origin's x and z. */
function bellman(m: MeshBuilder, top: number): void {
  const neck = 2.5;
  // over the bough twice, and down
  for (const x of [-0.03, 0.03]) hoop(m, x, 0, top + 0.02, 0.115, 8, 0.035, ROPE);
  m.push().rotate(0, 2.3, 0);
  rope(m, [[0, top, 0], [0, (top + neck) / 2 + 0.1, -0.08], [0, neck + 0.33, -0.2], [0, neck + 0.02, -0.1]], 0.016, ROPE);
  // (it hangs from the neck, not quite straight)
  m.translate(0, neck, 0).rotate(0.04, 0, 0.05).translate(0, -neck, 0);
  robe(m, [[0.31, 1.06, 0.2], [0.28, 1.35, 0.16], [0.225, 1.75, 0.1], [0.2, 1.98, 0.05], [0.225, 2.22, 0.03], [0.235, 2.38, 0], [0.13, 2.49, 0], [0.075, 2.52, 0]], 26, RED, 0.74);
  // the girdle, and its end
  hoop(m, 0, 0, 1.96, 0.186, 14, 0.035, ROPE);
  rope(m, [[0.06, 1.96, 0.16], [0.075, 1.7, 0.19], [0.07, 1.46, 0.23]], 0.013, ROPE);
  // sleeves hanging, and what is left of the hands
  for (const s of [-1, 1]) {
    m.push().translate(s * 0.215, 2.36, 0).rotate(0.1, 0, s * 0.1);
    turned(m, [[0.105, -0.68, shade(RED, 0.62)], [0.09, -0.4, shade(RED, 0.95)], [0.085, -0.12], [0.075, 0], [0.03, 0.06]], 9, RED, 0, false, 1);
    for (let k = 0; k < 4; k++) m.rod([-0.03 + 0.02 * k, -0.66, 0.01], [-0.035 + 0.024 * k, -0.82 - 0.03 * R(k + s), 0.02], 0.009, 0.006, 4, BONE, 0);
    m.pop();
  }
  // the feet
  for (const s of [-1, 1]) {
    m.rod([s * 0.08, 1.2, 0], [s * 0.085, 0.94, 0.01], 0.024, 0.02, 5, BONE, 0);
    m.push().translate(s * 0.085, 0.92, 0.02).rotate(0.75, s * 0.2, 0);
    m.taper(0, 0, 0.07, 0.065, 0.035, 0.2, 0.8, 0.9, shade(BONE, 0.92), 0);
    m.pop();
  }
  // the head gone forward in its hood
  m.push().translate(0, neck + 0.02, 0.05).rotate(0.55, 0, 0.12);
  skull(m, 0, 0, 0.02, 1.12, BONE);
  const n = 12;
  const hood: [number, number][] = [[-0.06, 0.17], [0.05, 0.175], [0.16, 0.165], [0.25, 0.125], [0.31, 0.05], [0.325, 0]];
  for (let i = 0; i < hood.length - 1; i++)
    for (let k = 0; k < n; k++) {
      // (open at the front, a hand either side of the face)
      const [a, b] = [lerp(0.62, TAU - 0.62, k / n), lerp(0.62, TAU - 0.62, (k + 1) / n)];
      const p = ([y, r]: [number, number], q: number): V3 => [Math.sin(q) * r, y, Math.cos(q) * r * 1.1 - 0.03];
      const c = shade(RED, 0.72 + 0.35 * R(k * 3 + i));
      const f = [p(hood[i]!, a), p(hood[i]!, b), p(hood[i + 1]!, b), p(hood[i + 1]!, a)] as const;
      const out: V3 = [Math.sin((a + b) / 2), 0.4, Math.cos((a + b) / 2)];
      side(m, f, out, c);
      side(m, f, go([0, 0, 0], out, -1), shade(CLOTH, 0.3));
    }
  m.pop();
  hoop(m, 0, 0, neck - 0.01, 0.095, 9, 0.04, ROPE);
  // the bell on its breast
  rope(m, [[-0.11, 2.44, 0.13], [0, 2.22, 0.21], [0.11, 2.44, 0.13]], 0.01, 0x4a3420);
  m.push().translate(0, 2.03, 0.215);
  turned(m, [[0.085, 0, shade(BRASS, 0.95)], [0.08, 0.02], [0.056, 0.075], [0.049, 0.135], [0.03, 0.17], [0.01, 0.19]], 12, shade(BRASS, 0.7), 0.45, false, 2);
  m.blob(0, -0.008, 0, 0.02, 0.022, 0.02, 6, 3, 0x2c2826, 0.3);
  m.pop();
  m.pop();
}

/** A padre's stone: a ledger on its kerb, a cross cut in it; some have broken across and dropped at the break. */
function ledger(m: MeshBuilder, x: number, z: number, seed: number): void {
  const c = shade(R(seed) > 0.5 ? STONE : STONE_L, 0.74 + 0.2 * R(seed + 1));
  m.push().translate(x, 0, z).rotate(0, 0.07 * (R(seed + 2) - 0.5), 0);
  mbox(m, 0, 0.03, 0, 0.86, 0.1, 1.86, shade(STONE_D, 0.72));
  const cut = shade(c, 0.62);
  if (R(seed + 3) > 0.55) {
    const at = 0.15;
    for (const [z0, z1, tip] of [[-0.86, at - 0.012, 0.035], [at + 0.012, 0.86, -0.05]] as const) {
      m.push().translate(0, 0.135, (z0 + z1) / 2).rotate(tip, 0, tip * 0.6);
      mbox(m, 0, 0, 0, 0.72, 0.12, z1 - z0, c);
      if (z0 < 0) for (const [w, l, d] of [[0.045, 0.72, 0], [0.32, 0.045, -0.14]] as const) m.box(0, 0.0605, d, w, 0.003, l, cut, 0);
      m.pop();
    }
  } else {
    mbox(m, 0, 0.14, 0, 0.72, 0.13, 1.72, c);
    for (const [w, l, d] of [[0.045, 0.86, -0.3], [0.34, 0.045, -0.46]] as const) m.box(0, 0.2055, d, w, 0.003, l, cut, 0);
    // what was cut under it, worn past reading
    for (let k = 0; k < 4; k++)
      for (let q = 0; q < 6; q++) {
        if (R(seed + k * 7 + q * 3) < 0.3) continue;
        m.box(-0.2 + q * 0.08, 0.2055, 0.3 + k * 0.1 + 0.008 * R(seed + q), 0.03 + 0.04 * R(seed + k + q * 5), 0.003, 0.022, shade(c, 0.74 + 0.16 * R(seed + k * 3 + q)), 0);
      }
  }
  m.pop();
}

/** A garden bed, 1.6 by 3.4 m: a kerb of field stones, some rolled off, round dry earth still in its rows. */
function bed(m: MeshBuilder, x: number, z: number, seed: number): void {
  const [w, l] = [0.8, 1.7];
  m.push().translate(x, 0, z);
  const [nx, nz] = [10, 7];
  const at = (i: number, j: number): V3 => {
    const [u, v] = [(i / nx) * 2 - 1, (j / nz) * 2 - 1];
    const edge = Math.min(1, 4 * (1 - Math.abs(u)), 5 * (1 - Math.abs(v)));
    return [u * (w - 0.08), 0.03 + edge * (0.06 + 0.05 * (i % 2) + 0.03 * R(seed + i * 3 + j * 7)), v * (l - 0.08)];
  };
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const tone = (p: number, q: number): Col => shade(SOIL, (p % 2 ? 1.12 : 0.74) + 0.14 * R(seed + p * 5 + q * 3));
      side(m, [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)], UP, [tone(i, j), tone(i, j + 1), tone(i + 1, j + 1), tone(i + 1, j)]);
    }
  let k = 0;
  const stone = (px: number, pz: number, yaw: number, len: number): void => {
    const s = seed * 13 + k++ * 2.9;
    if (R(s) < 0.13) return;
    const h = 0.17 + 0.1 * R(s + 1);
    m.push().translate(px + 0.05 * (R(s + 2) - 0.5), h * 0.32, pz + 0.05 * (R(s + 3) - 0.5)).rotate(0.16 * (R(s + 4) - 0.5), yaw + 0.22 * (R(s + 5) - 0.5), 0.2 * (R(s + 6) - 0.5));
    mbox(m, 0, 0, 0, len * (0.84 + 0.12 * R(s + 7)), h, 0.17 + 0.05 * R(s + 8), shade(mixCol(STONE, STONE_D, R(s + 9)), 0.7 + 0.34 * R(s + 10)));
    m.pop();
  };
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) stone(s * w, -l + (i + 0.5) * ((2 * l) / 9), Math.PI / 2, (2 * l) / 9);
    for (let i = 0; i < 4; i++) stone(-w + (i + 0.5) * (w / 2), s * l, 0, w / 2);
  }
  // bean poles, one row still up
  if (seed % 2) for (let i = 0; i < 4; i++) m.rod([0.32 + 0.05 * R(seed + i), 0, -1.2 + i * 0.75], [0.3 - 0.22 * R(seed + i * 2), 1.0 + 0.35 * R(seed + i * 3), -1.1 + i * 0.75], 0.016, 0.011, 4, shade(BARK, 1.2), 0);
  m.pop();
}

/** The garth, by its inside corner (x0, z0) and its south edge z1. */
export function buildGarth(d: Dresser, y: number, x0: number, z0: number, z1: number): void {
  const [tx, tz] = [x0 + 3.2, z1 - 4.2];
  d.place(tx, tz, 0, (m) => {
    tree(m);
    m.push().translate(1.3, 0, 0.35);
    bellman(m, 3.7);
    m.pop();
  }, y);
  d.place(x0 + 5, z0 + 2.4, 0, (m) => {
    for (let i = 0; i < 6; i++) {
      const gx = -3.6 + i * 1.5;
      if (i % 3 === 1 && gravePiece(m, 'grave_cross', gx, 0, 0, 0, [0.91, 0.79, 0.94])) continue;
      ledger(m, gx, 0.95, i * 7);
      if (i % 3 === 2 && gravePiece(m, 'grave_iron', gx, 0, 0, 0, [0.84, 0.91, 0.84])) continue;
      const c = shade(STONE_L, 0.8 + 0.2 * R(i));
      m.push().translate(gx, 0, 0).rotate(0.05 * (R(i * 3) - 0.5), 0, 0.12 * (R(i * 5) - 0.5));
      mbox(m, 0, 0.09, 0, 0.42, 0.2, 0.26, shade(STONE, 0.75));
      mbox(m, 0, 0.62, 0, 0.13, 0.92, 0.11, c);
      mbox(m, 0, 0.8, 0, 0.5, 0.13, 0.105, shade(c, 1.06));
      m.pop();
    }
  }, y);
  for (let i = 0; i < 3; i++) {
    const [x, z] = [x0 + 7.5 + i * 2.2, z0 + 9.5];
    d.place(x, z, 0, (m) => bed(m, 0, 0, 3 + i), y);
    // what has come up instead of beans
    for (let k = 0; k < 3; k++) d.put(k ? 'grass_b' : 'agave', x + 0.8 * (R(i * 9 + k) - 0.5), y + 0.05, z - 1.1 + k * 1.05 + 0.3 * R(i + k * 4), R(i * 5 + k) * 6, k ? 0.9 : 0.5, k ? 1 : [0.3, 0.3, 0.2]);
  }
}

// The courtyard elevation of the ruined church. The breach in the south
// wall and the window beyond it are two openings, nine metres apart.
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1, Rng } from '../../core/noise.ts';
import { SUN_DIR } from '../../render/atmosphere.ts';
import type { Dresser } from '../dress.ts';
import { IRON_DARK, pane, quad, slab } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import { turned } from './furniture.ts';

export const LIME = 0xd2d5c9;
export const CLAY = 0x995540;
const INDIGO = 0x584962;
const JOINT = 0x4c303e;

// A continuous torn edge over the running bond. Evaluate it at the shared
// ends of neighbouring wall sections so that a whole bay peels as one.
export function naveFace(m: MeshBuilder, x0: number, x1: number, y0: number, y1: number, z: number, seed: number): void {
  const phase = seed * 5.7;
  const near = seed === 6;
  const line = (x: number) => {
    const u = x + phase;
    const noise = hash1(Math.round(u * 36)) - 0.5;
    // Broad lobes overlap in the middle of the wall. Their rim is in
    // wall coordinates: a step in the parapet cannot repeat it.
    let low = Infinity, high = -Infinity, tip = y0, gap = Infinity;
    const patch = (cx: number, cy: number, w: number, h: number): void => {
      const t = (x - cx) / w;
      if (Math.abs(t) >= 1) {
        const dist = Math.abs(x - cx) - w;
        if (dist < gap) { tip = cy; gap = dist; }
        return;
      }
      const r = h * Math.sqrt(1 - t * t);
      low = Math.min(low, cy - r);
      high = Math.max(high, cy + r);
    };
    if (near) {
      patch(2.13, 2.83, 0.95, 1.01);
      patch(2.73, 2.84, 0.42, 0.52);
      patch(5.66, 1.02, 0.87, 0.8);
    } else if (seed <= 2) {
      patch(-7.83, 2.95, 2.38, 2.32);
      patch(-5.1, 3.3, 2.06, 1.65);
      patch(-2.85, 2.61, 1.81, 1.68);
      patch(4.56, 2.81, 2.76, 1.73);
      patch(3.04, 2.48, 1.42, 0.89);
      patch(7.92, 3.02, 2.19, 2.31);
    } else {
      patch(0.28, (y0 + y1) / 2, 0.82, (y1 - y0) * 0.45);
    }
    if (low === Infinity) {
      const end = Math.max(y0, Math.min(y1, tip));
      return { x, low: end, high: end, foot: 0.54 };
    }
    const chip = Math.sin(5.4 * u) * 0.062 + Math.sin(11.3 * u) * 0.038 + noise * 0.115;
    low = Math.max(y0, Math.min(y1, low + chip));
    high = Math.max(low, Math.min(y1, high - chip));
    return { x, low, high, foot: 0.55 + 0.052 * Math.sin(3.9 * u) + 0.085 * noise };
  };
  const count = Math.ceil((x1 - x0) / (near ? 0.068 : 0.165));
  const cut = Array.from({ length: count + 1 }, (_, i) => line(x0 + (x1 - x0) * i / count));
  const low = Math.max(...cut.map(p => p.low)), high = Math.min(...cut.map(p => p.high));
  m.grainPush(2);
  pane(m, x0, x1, y0, y1, z, JOINT);
  // Bricks under intact plaster need no faces. Keep the courses in register
  // across the existing, wider columns of the wall.
  const bh = near ? 0.235 : 0.258, bw = near ? 0.51 : 0.615;
  for (let row = Math.floor(y0 / bh); row * bh < y1; row++) {
    const bottom = Math.max(y0, row * bh + 0.008), top = Math.min(y1, (row + 1) * bh - 0.006);
    if (top <= bottom || (bottom > low && top < high) || top < 0.46) continue;
    const shift = (row % 2 ? bw / 2 : 0) + 0.094 * hash1(row * 48 + phase);
    const joint = (i: number) => i * bw + shift + bw * 0.28 * (hash1(i * 113 + row * 67) - 0.5);
    for (let j = Math.floor((x0 - shift) / bw) - 1; joint(j) < x1; j++) {
      const a = Math.max(x0, joint(j) + 0.008), b = Math.min(x1, joint(j + 1) - 0.007);
      if (b - a < 0.01) continue;
      const k = hash1(row * 71 + j * 137 + phase);
      if (k < 0.054) continue;
      const c = mixCol(CLAY, 0xaa6a58, k * k * 0.63);
      const loss = Math.min(0.065, (b - a) * 0.44, (top - bottom) * 0.57);
      const depth = z + 0.009 + 0.014 * k;
      const heel = mixCol(0x593249, c, 0.61 + k * 0.26);
      quad(m, [a, bottom, depth], [b, bottom, depth], [b - (k < 0.24 ? loss : 0), top, depth],
        [a, top - (k > 0.86 ? loss : 0), depth], heel, heel, c, shade(c, 1.12));
    }
  }
  const face = z + 0.041;
  for (let i = 0; i < count; i++) {
    const a = cut[i]!, b = cut[i + 1]!;
    const tone = shade(mixCol(LIME, 0xe0e2d3, 0.37), 0.92 + 0.07 * Math.sin(a.x * 1.8 + phase));
    if (a.high > a.low || b.high > b.low) {
      const la: V3 = [a.x, a.low, face], lb: V3 = [b.x, b.low, face];
      const ha: V3 = [a.x, a.high, face], hb: V3 = [b.x, b.high, face];
      const worn = mixCol(tone, 0x987b70, 0.29 + 0.09 * Math.sin(2.5 * a.x));
      const p = m.vert(...la, worn, 0), q = m.vert(...hb, tone, 0);
      if (b.high > b.low) m.tri(p, m.vert(...lb, worn, 0), q);
      if (a.high > a.low) m.tri(p, q, m.vert(...ha, tone, 0));
      quad(m, la, [a.x, a.low, z], [b.x, b.low, z], lb, 0x543042);
      quad(m, ha, hb, [b.x, b.high, z], [a.x, a.high, z], 0xe3bb8a);
      if (a.high - a.low > 0.28 && b.high - b.low > 0.28) {
        const edge = face + 0.006;
        const chip = (x: number) => 0.063 + 0.14 * hash1(x * 67 + phase) ** 2;
        quad(m, [a.x, a.low, edge], [b.x, b.low, edge], [b.x, b.low + chip(b.x), edge], [a.x, a.low + chip(a.x), edge], 0x331e28, 0x432635, worn, worn);
      }
      // Rain has run down from the rim and lifted small flakes. Put
      // the stains in the lime itself, away from the open brickwork.
      const span = Math.min(a.high, b.high) - Math.max(a.low, b.low);
      if (span > 0.22) {
        const f = face + 0.004;
        const k = hash1(phase + a.x * 159);
        const y = Math.max(a.low, b.low) + (span - 0.16) * k;
        const x = a.x + 0.014;
        const w = Math.min(b.x - a.x - 0.01, 0.026 + k * 0.031);
        const h = 0.022 + hash1(a.x * 281) * 0.114;
        const stain = mixCol(worn, 0x935f49, 0.16 + 0.33 * k);
        quad(m, [x + w * 0.35, y, f], [x + w, y + h * 0.42, f], [x + w * 0.65, y + h, f], [x, y + h * 0.83, f],
          worn, stain, stain, worn);
        if (k > 0.62) quad(m, [a.x, a.high - 0.052, f], [b.x, b.high - 0.11, f], [b.x, b.high, f], [a.x, a.high, f], tone, worn, 0x84533c, 0xaf7849);
      }
      const split = near ? a.x <= 2.87 && b.x > 2.87 : hash1(a.x * 26) > 0.85;
      if (split && a.high - a.low > 0.48) {
        const zc = face + 0.008;
        let x = a.x, h = a.high, w = near ? 0.017 : 0.024;
        for (let j = 1; j <= 9; j++) {
          const nx = x + (hash1(a.x * 67 + j * 19) - 0.52) * 0.174;
          const nh = h - 0.05 - hash1(a.x * 35 + j * 11) * 0.137;
          quad(m, [nx, nh, zc], [nx + w * 0.89, nh, zc], [x + w, h, zc], [x, h, zc], 0x643b32);
          x = nx; h = nh; w *= 0.89;
        }
      }
    }
    if (y0 > 0 || y1 < 0.49) continue;
    // The stone footing projects twelve centimetres. Return the paint
    // over its shoulder, with earth rubbed into the bottom of the wash.
    const front = z + 0.126;
    const base = mixCol(INDIGO, 0x985b55, 0.1 + 0.34 * hash1(a.x * 3));
    pane(m, a.x, b.x, 0.016, 0.48, front, base, INDIGO);
    quad(m, [a.x, 0.48, front], [b.x, 0.48, front], [b.x, 0.48, face], [a.x, 0.48, face], 0x786076);
    quad(m, [a.x, 0.48, face + 0.004], [b.x, 0.48, face + 0.004], [b.x, Math.min(y1, b.foot), face + 0.004], [a.x, Math.min(y1, a.foot), face + 0.004], INDIGO);
  }
  m.grainPop();
}

// Tapered voussoirs. Their cut ends show at the break and the dark intrados
// reads through the opening from the opposite side as well.
function arch(m: MeshBuilder, spring: number, radius: number, depth: number, broken: boolean): void {
  const n = broken ? 15 : 11;
  const z = depth / 2;
  const at = (a: number, r: number, d: number): V3 => [r * Math.cos(a), spring + r * Math.sin(a), d];
  for (let i = 0; i < n; i++) {
    if (broken && i >= 4 && i < 7) continue;
    const a = i * Math.PI / n, b = (i + 1) * Math.PI / n;
    const R = radius + (broken ? 0.44 : 0.22) + 0.039 * hash1(i * 59);
    const c = shade(i === 5 && !broken ? LIME : CLAY, 0.89 + 0.35 * hash1(i * 5.4));
    const p = at(a, radius, z), q = at(a, R, z), r = at(b, R, z), s = at(b, radius, z);
    const P = at(a, radius, -z), Q = at(a, R, -z), Rb = at(b, R, -z), S = at(b, radius, -z);
    quad(m, p, q, r, s, shade(c, 0.53), c, shade(c, 1.22), shade(c, 0.78));
    if (broken) {
      const glow = mixCol(0x965544, 0xffbc65, Math.max(0, Math.cos(a)));
      quad(m, at(a, radius, z + 0.006), at(a, radius + 0.068, z + 0.006),
        at(b, radius + 0.068, z + 0.006), at(b, radius, z + 0.006), glow, c, c, glow);
    }
    quad(m, S, Rb, Q, P, c);
    const reveal = broken ? mixCol(0x45283d, 0xffb666, Math.max(0, Math.cos(a)) ** 2) : shade(c, 0.43);
    quad(m, p, s, S, P, reveal, reveal, shade(reveal, 1.22), shade(reveal, 1.22));
    quad(m, q, Q, Rb, r, shade(c, 1.16));
    quad(m, p, P, Q, q, shade(c, 0.62));
    quad(m, s, r, Rb, S, shade(c, 0.72));
    quad(m, p, q, at(a + 0.013, R, z + 0.004), at(a + 0.013, radius, z + 0.004), JOINT);
  }
}

export function brokenWindow(m: MeshBuilder, x: number, sill: number, width: number, th: number): void {
  m.push().translate(x, sill, 0);
  const r = width * 0.5;
  const spring = 3.08;
  for (const side of [-1, 1]) for (let i = 0; i < 12; i++) {
    const w = i % 2 ? 0.4 : 0.33;
    if (side > 0) pane(m, r - 0.012, r + 0.044, i * spring / 12, (i + 1) * spring / 12 - 0.014, th * 0.5 + 0.065, 0xcd764d, 0xffb35a);
    slab(m, side * (r + w / 2 - 0.012), (i + 0.5) * spring / 12, 0, w, spring / 12 - 0.009, th + 0.119, shade(CLAY, 0.83 + hash1(i + side * 35) * 0.5));
  }
  arch(m, spring, r, th + 0.13, true);
  m.pop();
}

// The little Angelus bell over the west front, viewed end-on from the
// cloister. The much larger Brass Bell remains in the east tower.
export function gableBell(m: MeshBuilder): void {
  const bronze = 0xa56029;
  pane(m, -0.53, 0.53, 0, 1.28, -0.34, 0x3c1f26, 0x1e1220);
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
    slab(m, side * 0.614, 0.076 + i * 0.151, 0, 0.23, 0.147, 0.76, i % 3 ? shade(CLAY, 0.84 + i * 0.055) : LIME);
  }
  slab(m, 0, 0.04, 0, 1.57, 0.14, 0.82, 0xc48654);
  arch(m, 0.906, 0.5, 0.76, false);
  slab(m, 0, 1.03, 0.08, 1.12, 0.098, 0.14, IRON_DARK);
  m.cyl(0, 0.84, 1.02, 0.08, 0.046, 0.044, 7, IRON_DARK);
  m.push().translate(0, 0, 0.08);
  turned(m, [[0.32, 0.31], [0.325, 0.35, 0xf0ab54], [0.266, 0.4], [0.19, 0.62], [0.18, 0.76], [0.14, 0.83], [0.05, 0.87]], 12, bronze, 0.74, false, 2);
  turned(m, [[0.32, 0.31], [0.18, 0.61], [0.06, 0.78]], 12, 0x30171b, 0.2, true, 0);
  m.cyl(0, 0.205, 0.55, 0, 0.017, 0.017, 6, IRON_DARK);
  m.blob(0, 0.225, 0, 0.063, 0.072, 0.063, 7, 3, 0x653417);
  m.pop();
}

export function courtyard(d: Dresser, y: number): void {
  const r = new Rng(724);
  for (const [x, z] of [[88.29, 224.94], [97.28, 224.99]] as const) {
    d.put('agave', x, y - 0.025, z, r.next() * 4, 0.8, [0.16, 0.28, 0.19]);
    d.put('agave', x + 0.32, y - 0.035, z + 0.14, 2.6, 0.59, [0.135, 0.225, 0.163]);
    d.place(x, z, 0, m => {
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4, w = r.range(0.26, 0.45);
        const dx = Math.cos(a) * r.range(0.38, 0.95), dz = Math.sin(a) * r.range(0.31, 0.66);
        m.push().translate(dx, 0.081, dz).rotate(r.range(-0.2, 0.2), a, r.range(-0.46, 0.46));
        slab(m, 0, 0, 0, w, 0.19, 0.24, i % 3 ? shade(CLAY, r.range(0.81, 1.12)) : LIME, 'xXYZz');
        m.pop();
      }
    }, y);
  }

  // A fan of sunlit sand, feathered into the yard at both ends. It follows the actual western light
  // across the last graves and takes the same shadows as the stones.
  d.place(92.68, 231.05, Math.atan2(-SUN_DIR.x, -SUN_DIR.z), m => {
    const strip = (i: number) => {
      const k = Math.min(1, i / 4, (21 - i) / 7);
      const z = i * 0.31, w = 1.31 - 0.05 * i;
      const c = mixCol(0x9b614e, 0xffbc72, k * r.range(0.83, 1));
      return [-1, -0.68, -0.29, 0.21, 0.63, 1].map(s => m.vert(s * w * r.range(0.91, 1.07), 0.016, z,
        mixCol(c, 0x9b614e, Math.abs(s) ** 1.72), 0));
    };
    let a = strip(0);
    for (let i = 1; i <= 21; i++) {
      const b = strip(i);
      for (let j = 0; j < a.length - 1; j++) {
        m.tri(a[j]!, b[j]!, b[j + 1]!);
        m.tri(a[j]!, b[j + 1]!, a[j + 1]!);
      }
      a = b;
    }
  }, y);
}

// What Candlewick is built of, the miners' camp in the Hollow (mines-north.ts
// puts it together): shanty fronts boarded round real doors and windows, the
// stagings' timber and rails, the board walk, the great rock with its iron
// bands and the bench round its foot, the store's awning.
//
// Data in, triangles out: nothing here touches the page or the live scene.
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import { IRON_DARK, baulk, pane, plate, quad, rope, slab, strap, wire } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import { WOOD } from '../props/town.ts';
import { doorHole, doorIn, holeOf, patch, wall, windowIn } from './facade.ts';
import type { Near, WindowSpec } from './facade.ts';

type P2 = [number, number];

const R = (n: number): number => hash1(Math.round(n * 131.7) + 977);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const PLANK: Col = 0x8a6b4c;
const TIM: Col = 0x6a5240;
const ROPE: Col = 0xa08a62;
const CANVAS: Col = 0xcfc3a4;
/** Lamplight behind a shanty's panes: the lanterns' amber, a little under their strength. */
const PANE: Col = [2.3, 1.22, 0.4];
const PANE_LOW: Col = [1.35, 0.68, 0.22];

// ------------------------------------------------------------------ the board walk

/** A fair curve through its knots, by the metre: where it is at a distance along, and which way it runs. */
export function curve(knots: readonly P2[]): { len: number; at(s: number): { p: P2; t: P2 } } {
  const line: P2[] = [];
  for (let k = 0; k < knots.length - 1; k++) {
    const p1 = knots[k]!;
    const p2 = knots[k + 1]!;
    // (past either end it runs on the way it was going)
    const p0 = knots[k - 1] ?? [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]];
    const p3 = knots[k + 2] ?? [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
    for (let i = 0; i < 12; i++) {
      const u = i / 12;
      const f = (a: number, b: number, c: number, e: number): number => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - e) * u * u + (3 * b - a - 3 * c + e) * u * u * u);
      line.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  line.push(knots[knots.length - 1]!);
  const run = [0];
  for (let i = 1; i < line.length; i++) run.push(run[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  return {
    len: run[run.length - 1]!,
    at(s) {
      let i = 1;
      while (i < run.length - 1 && run[i]! < s) i++;
      const [a, b] = [line[i - 1]!, line[i]!];
      const l = run[i]! - run[i - 1]!;
      const u = (s - run[i - 1]!) / l;
      return { p: [lerp(a[0], b[0], u), lerp(a[1], b[1], u)], t: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] };
    },
  };
}

/** The top of the walk over the camp's floor, and its width. */
export const WALK = { top: 0.13, wide: 1.6 } as const;

/** Boards laid across two runners and a sleeper every other yard, following their curve; no two cut to one length. */
export function boardWalk(m: MeshBuilder, knots: readonly P2[]): void {
  const c = curve(knots);
  const n = Math.round(c.len / 0.37);
  const step = c.len / n;
  const Y = WALK.top;
  for (let k = 0; k < n; k++) {
    const h = (q: number): number => R(k * 5.3 + q * 17.9);
    if (h(1) < 0.035 && k > 2 && k < n - 3) continue; // one gone, here and there
    const { p, t } = c.at((k + 0.5) * step);
    const x0 = -WALK.wide / 2 - 0.09 * h(2);
    const x1 = WALK.wide / 2 + 0.09 * h(3);
    const z = step / 2 - 0.011 - 0.012 * h(4);
    const y = Y - 0.012 * h(5);
    const tilt = (h(6) - 0.5) * 0.012;
    const col = h(7) < 0.1 ? shade(PLANK, 0.58) : h(7) > 0.93 ? mixCol(PLANK, 0xc2a077, 0.5) : shade(PLANK, 0.8 + 0.3 * h(8));
    const worn = shade(mixCol(col, WOOD.grey, 0.3), 1.16);
    m.push().translate(p[0], 0, p[1]).rotate(0, Math.atan2(t[0], t[1]) + (h(9) - 0.5) * 0.05, 0);
    m.grainPush(1, 1, 0, 0);
    const mid = (h(10) - 0.5) * 0.4;
    for (const [a, b, ca, cb] of [
      [x0, mid, col, worn],
      [mid, x1, worn, col],
    ] as const) {
      const ya = y + (a === mid ? 0 : tilt);
      const yb = y + (b === mid ? 0 : -tilt);
      quad(m, [b, yb, -z], [a, ya, -z], [a, ya, z], [b, yb, z], shade(cb, 0.9), shade(ca, 0.9), ca, cb);
      quad(m, [a, ya - 0.05, z], [b, yb - 0.05, z], [b, yb, z], [a, ya, z], shade(ca, 0.55), shade(cb, 0.55), shade(cb, 0.92), shade(ca, 0.92));
      quad(m, [b, yb - 0.05, -z], [a, ya - 0.05, -z], [a, ya, -z], [b, yb, -z], shade(cb, 0.5), shade(ca, 0.5), shade(ca, 0.84), shade(cb, 0.84));
    }
    const end = mixCol(col, 0xc9a878, 0.4);
    quad(m, [x1, y - tilt - 0.05, z], [x1, y - tilt - 0.05, -z], [x1, y - tilt, -z], [x1, y - tilt, z], shade(end, 0.7), shade(end, 0.7), end, end);
    quad(m, [x0, y + tilt - 0.05, -z], [x0, y + tilt - 0.05, z], [x0, y + tilt, z], [x0, y + tilt, -z], shade(end, 0.7), shade(end, 0.7), end, end);
    m.grainPop();
    m.pop();
  }
  const rn = Math.round(c.len / 1.15);
  const off = (s: number, side: number): V3 => {
    const { p, t } = c.at(s);
    return [p[0] - t[1] * side, Y - 0.1, p[1] + t[0] * side];
  };
  for (let i = 0; i < rn; i++) {
    const [a, b] = [(i * c.len) / rn, ((i + 1) * c.len) / rn];
    for (const side of [-0.6, 0.6]) baulk(m, off(a, side), off(b, side), 0.1, 0.12, shade(TIM, 0.6), { caps: 0, seed: i });
    // the sleepers stand out past the boards, a block of sawn end at either side
    const [e, f] = [off(a + 0.2, -0.93), off(a + 0.2, 0.93)];
    e[1] = f[1] = 0.02;
    baulk(m, e, f, 0.17, 0.12, shade(TIM, 0.8 + 0.3 * R(i * 3.1)), { seed: i + 40 });
  }
}

/** The walk is underfoot: a run of low boxes along its curve, each a little into the next. */
export function boardWalkFloor(d: Dresser, knots: readonly P2[], floorY: number): void {
  const c = curve(knots);
  const n = Math.round(c.len / 1.1);
  for (let i = 0; i < n; i++) {
    const { p, t } = c.at(((i + 0.5) * c.len) / n);
    d.solid(p[0], p[1], Math.atan2(t[0], t[1]), floorY, 0, WALK.top - 0.1, 0, WALK.wide / 2 + 0.03, 0.1, c.len / n / 2 + 0.06);
  }
}

// ------------------------------------------------------------------ the rock in the middle

const SPOKES = 11;
/** Up the rock: how high, and how far out. */
const FORM: readonly P2[] = [
  [-0.4, 1.86],
  [0.5, 1.56],
  [1.3, 1.36],
  [2.2, 1.12],
  [3.2, 0.9],
  [4.2, 0.72],
  [5.1, 0.5],
  [5.9, 0.33],
  [6.5, 0.17],
];

/** Where the skin of the rock is on a spoke, at a ring: ribs run up it, so a spoke keeps its reach from foot to crown. */
function skin(k: number, i: number): V3 {
  const s = ((k % SPOKES) + SPOKES) % SPOKES;
  const [y, r] = FORM[i]!;
  const rib = 0.86 + 0.26 * R(s * 7.7 + 3) + (s % 3 === 0 ? 0.08 : 0);
  const chip = 0.93 + 0.14 * R(s * 3.3 + i * 11.1);
  const a = (s / SPOKES) * Math.PI * 2 + 0.16 * (R(s * 2.9) - 0.5) + i * 0.035;
  const reach = Math.min(r * rib * chip, i === 0 ? 9 : 1.66);
  const lean = Math.max(0, y) * 0.02;
  return [Math.sin(a) * reach + lean, y + (i > 0 ? (R(s * 5.9 + i * 4.7) - 0.5) * 0.42 : 0), Math.cos(a) * reach - lean];
}

/** The great rock of the camp, faceted, dark at the foot and lit at the crown, bound with iron, with a mast lashed to its head. */
export function campRock(m: MeshBuilder, mast: number): void {
  const DARK: Col = 0x4d3f40;
  const MID: Col = 0x8a7060;
  const PALE: Col = 0xc09a76;
  for (let i = 0; i < FORM.length - 1; i++) {
    const t = i / (FORM.length - 2);
    for (let k = 0; k < SPOKES; k++) {
      const [a, b, c, e] = [skin(k, i), skin(k + 1, i), skin(k + 1, i + 1), skin(k, i + 1)];
      // (darker down to the foot by degrees: a whole ring of one dark was a painted band with an edge to it)
      const stone = (u: number): Col => (u < 0.4 ? mixCol(DARK, MID, u / 0.4) : mixCol(MID, PALE, Math.min(1, (u - 0.4) / 0.6)));
      const foot = stone(t);
      const head = stone((i + 1) / (FORM.length - 2));
      const lo = 0.86 + 0.24 * R(k * 3.7 + i * 1.9);
      const hi = 0.9 + 0.26 * R(k * 5.1 + i * 2.3);
      const facet = (p: [V3, Col][], f: number): void => {
        const [p0, p1, p2] = p.map(([v, col]) => m.vert(v[0], v[1], v[2], shade(col, f), 0));
        m.tri(p0!, p1!, p2!);
      };
      // (each face its own two facets, cut whichever way the stone went)
      if (R(k * 9.1 + i * 6.3) < 0.5) {
        facet([[a, foot], [b, foot], [c, head]], lo);
        facet([[a, foot], [c, head], [e, head]], hi);
      } else {
        facet([[a, foot], [b, foot], [e, head]], lo);
        facet([[b, foot], [c, head], [e, head]], hi);
      }
    }
  }
  const last = FORM.length - 1;
  const crown: V3 = [0.13, FORM[last]![0] + 0.14, -0.13];
  for (let k = 0; k < SPOKES; k++) m.poly([skin(k, last), skin(k + 1, last), crown], shade(PALE, 0.95 + 0.2 * R(k)), 0);
  // spurs that grew against it
  for (const [an, r, h, w] of [
    [0.7, 1.2, 1.9, 0.42],
    [2.6, 1.22, 2.5, 0.46],
    [4.5, 1.18, 1.6, 0.4],
  ] as const) {
    const at = (u: number, q: number): V3 => {
      const g = (q / 5) * Math.PI * 2 + an;
      const rr = w * (1 - u) * (0.84 + 0.3 * R(q * 3.1 + an * 7));
      const inn = r - 0.28 * u;
      return [Math.sin(an) * inn + Math.sin(g) * rr, -0.2 + (h + 0.2) * u, Math.cos(an) * inn + Math.cos(g) * rr];
    };
    for (let q = 0; q < 5; q++) {
      const c = shade(MID, 0.62 + 0.3 * R(q + an * 3));
      quad(m, at(0, q), at(0, q + 1), at(0.55, q + 1), at(0.55, q), shade(c, 0.7), shade(c, 0.7), c, c);
      m.poly([at(0.55, q), at(0.55, q + 1), at(1, q)], shade(c, 1.2), 0);
    }
  }
  // the iron bands: straps drawn up against the ribs, a bolted joint in each
  for (const y of [2.05, 3.3, 4.45]) {
    let i = 1;
    while (i < last - 1 && FORM[i + 1]![0] < y) i++;
    const ring: V3[] = [];
    for (let k = 0; k < SPOKES; k++) {
      const u = (y - FORM[i]![0]) / (FORM[i + 1]![0] - FORM[i]![0]);
      const [p, q] = [skin(k, i), skin(k, i + 1)];
      const [x, z] = [lerp(p[0], q[0], u), lerp(p[2], q[2], u)];
      const l = Math.hypot(x, z);
      ring.push([x * (1 + 0.05 / l), y + 0.05 * Math.sin(k * 1.3 + y), z * (1 + 0.05 / l)]);
    }
    for (let k = 0; k < SPOKES; k++) {
      const [p, q] = [ring[k]!, ring[(k + 1) % SPOKES]!];
      const c = shade(IRON_DARK, 0.9 + 0.5 * R(k + y));
      quad(m, [p[0], p[1] - 0.06, p[2]], [q[0], q[1] - 0.06, q[2]], [q[0], q[1] + 0.06, q[2]], [p[0], p[1] + 0.06, p[2]], c, c, shade(c, 1.3), shade(c, 1.3), 0.4);
      // (its upper edge, which is what the lanterns catch)
      quad(m, [p[0], p[1] + 0.06, p[2]], [q[0], q[1] + 0.06, q[2]], [q[0] * 0.95, q[1] + 0.06, q[2] * 0.95], [p[0] * 0.95, p[1] + 0.06, p[2] * 0.95], shade(c, 1.7), shade(c, 1.7), c, c, 0.4);
    }
    for (const k of [1, 6]) {
      const [p, q] = [ring[k]!, ring[(k + 1) % SPOKES]!];
      const mid: V3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
      plate(m, mid, [mid[0], 0, mid[2]], [q[0] - p[0], 0, q[2] - p[2]], 0.24, 0.19, 4);
    }
  }
  // the mast, stepped down behind the crown and lashed to it, two arms crossed at its head
  const [mx, mz] = [0, 0];
  baulk(m, [mx, 5.2, mz], [mx, mast + 0.75, mz], 0.24, 0.24, shade(WOOD.raw, 1.02), { arris: true, k0: 0.8, k1: 1.12, seed: 3 });
  for (const [dx, dz] of [
    [0.72, 0.18],
    [-0.18, 0.72],
  ] as const) baulk(m, [-dx, mast - 0.02, -dz], [dx, mast + 0.06, dz], 0.13, 0.13, shade(WOOD.raw, 0.9), { seed: 4 + dx });
  const lash = (y0: number, turns: number, r: number, gap: number): void => {
    const pts: V3[] = [];
    for (let i = 0; i <= turns * 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      pts.push([mx + Math.sin(a) * r, y0 + (i / 6) * gap, mz + Math.cos(a) * r]);
    }
    rope(m, pts, 0.026, ROPE);
  };
  lash(mast - 0.22, 4, 0.19, 0.11);
  lash(6.35, 5, 0.215, 0.07);
}

/** Twelve seats round the rock, mitred where they meet, each three boards on a pair of blocks. */
export function ringBench(m: MeshBuilder, r0: number, r1: number, sides = 12): void {
  const Y = 0.47;
  const a = (i: number): number => ((i + 0.5) / sides) * Math.PI * 2;
  // (flat to flat: the corners stand out past the radius a many-sided thing is given)
  const k = 1 / Math.cos(Math.PI / sides);
  const at = (i: number, r: number, y: number): V3 => [Math.sin(a(i)) * r * k, y, Math.cos(a(i)) * r * k];
  for (let i = 0; i < sides; i++) {
    const mid = (a(i) + a(i + 1)) / 2;
    m.grainPush(1, Math.cos(mid), 0, -Math.sin(mid));
    for (let b = 0; b < 3; b++) {
      const ra = lerp(r0, r1, b / 3) + 0.008;
      const rb = lerp(r0, r1, (b + 1) / 3) - 0.008;
      const c = shade(R(i * 3.3 + b) < 0.12 ? mixCol(PLANK, 0xc2a077, 0.4) : PLANK, 0.84 + 0.32 * R(i * 7.1 + b * 2.3));
      const worn = b === 2 ? shade(mixCol(c, 0xc9a878, 0.3), 1.14) : c;
      const y = Y - 0.008 * R(i * 5 + b);
      quad(m, at(i, ra, y), at(i, rb, y), at(i + 1, rb, y), at(i + 1, ra, y), shade(c, 0.86), worn, worn, shade(c, 0.86));
      if (b === 2) {
        quad(m, at(i, rb, y - 0.075), at(i + 1, rb, y - 0.075), at(i + 1, rb, y), at(i, rb, y), shade(c, 0.6), shade(c, 0.6), shade(worn, 0.96), shade(worn, 0.96));
        quad(m, at(i, rb - 0.07, y - 0.2), at(i + 1, rb - 0.07, y - 0.2), at(i + 1, rb - 0.07, y - 0.07), at(i, rb - 0.07, y - 0.07), shade(TIM, 0.62), shade(TIM, 0.62), shade(TIM, 0.45), shade(TIM, 0.45));
      }
      // the dark under the gap between two
      if (b) quad(m, at(i, ra - 0.02, y - 0.04), at(i, ra + 0.005, y - 0.04), at(i + 1, ra + 0.005, y - 0.04), at(i + 1, ra - 0.02, y - 0.04), shade(TIM, 0.25));
    }
    m.grainPop();
    // the blocks they sit on, at the mitres
    const [sx, sz] = [Math.sin(a(i)), Math.cos(a(i))];
    const c = lerp(r0, r1, 0.52) * k;
    baulk(m, [sx * c, -0.1, sz * c], [sx * c, Y - 0.07, sz * c], 0.17, (r1 - r0) * 0.84, shade(TIM, 0.94), { caps: 0, up: [sx, 0, sz], seed: i, k0: 0.6, k1: 1 });
  }
}

/** The rock and its bench are solid: he walks round them, or gets up on the seats. */
export function rockFloor(d: Dresser, x: number, z: number, floorY: number, r0: number, r1: number, sides = 12): void {
  d.post(x, floorY, z, r0 - 0.35, 5);
  for (let i = 0; i < sides; i++) {
    const a = ((i + 1) / sides) * Math.PI * 2;
    d.solid(x, z, a, floorY, 0, 0.235, (r0 + r1) / 2, Math.tan(Math.PI / sides) * r1, 0.235, (r1 - r0) / 2);
  }
}

// ------------------------------------------------------------------ the stagings

/** A post up the face of the staging, iron at its foot. */
export function stagePost(m: MeshBuilder, x: number, z: number, top: number, w: number, col: Col, seed: number): void {
  baulk(m, [x, -0.3, z], [x, top, z], w, w, col, { arris: true, caps: 2, seed, k0: 0.7, k1: 1.08 });
  strap(m, [x, 0, z], [x, 1, z], w, w, 0.3, 0.07);
}

/** A curved-looking brace out of two sawn lengths: post to beam, with a bolt at either end. */
export function kneeBrace(m: MeshBuilder, a: V3, b: V3, col: Col, seed: number): void {
  baulk(m, a, b, 0.1, 0.13, col, { caps: 0, seed });
}

/** A miners' rail: a hand rail, a mid rail, and an upright here and there, nailed up rough. */
export function stageRail(m: MeshBuilder, a: V3, b: V3, col: Col, seed: number, apart = 1.05): void {
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const n = Math.max(1, Math.round(len / apart));
  const at = (u: number, y: number): V3 => [lerp(a[0], b[0], u), a[1] + y, lerp(a[2], b[2], u)];
  const w = (k: number): number => 0.03 * (R(seed * 3.1 + k) - 0.5);
  baulk(m, at(0, 1.02 + w(1)), at(1, 1.02 + w(2)), 0.12, 0.075, shade(col, 1.12), { caps: 3, arris: true, seed });
  baulk(m, at(0, 0.56 + w(3)), at(1, 0.56 + w(4)), 0.05, 0.12, shade(col, 0.92), { caps: 0, seed: seed + 1 });
  for (let i = 0; i <= n; i++) baulk(m, at(i / n, -0.12), at(i / n, 0.99), 0.085, 0.085, shade(col, 0.86 + 0.2 * R(seed + i)), { caps: 0, seed: seed + 2 + i, k0: 0.78 });
}

/** A floor of boards laid out from the wall (along local z), their sawn ends over the edge of the beam. */
export function stageDeck(m: MeshBuilder, x0: number, x1: number, y: number, z0: number, z1: number, seed: number): void {
  const n = Math.round((x1 - x0) / 0.27);
  const w = (x1 - x0) / n;
  m.grainPush(1, 0, 0, 1);
  for (let i = 0; i < n; i++) {
    const [a, b] = [x0 + i * w + 0.006, x0 + (i + 1) * w - 0.006];
    const e = z1 + 0.06 + 0.07 * R(seed * 3 + i * 1.7);
    const t = y - 0.008 * R(seed + i * 5.1);
    const c = shade(R(seed * 7 + i * 3.3) > 0.94 ? mixCol(PLANK, 0xc2a077, 0.4) : PLANK, 0.72 + 0.34 * R(seed * 1.3 + i * 7.7));
    const end = mixCol(c, 0xc9a878, 0.45);
    quad(m, [b, t, z0], [a, t, z0], [a, t, e], [b, t, e], shade(c, 0.86), shade(c, 0.86), c, c);
    quad(m, [a, t - 0.055, e], [b, t - 0.055, e], [b, t, e], [a, t, e], shade(end, 0.7), shade(end, 0.7), end, end);
    // (from under it: the boards over your head)
    quad(m, [a, t - 0.055, z0], [b, t - 0.055, z0], [b, t - 0.055, e], [a, t - 0.055, e], shade(c, 0.5), shade(c, 0.5), shade(c, 0.6), shade(c, 0.6));
  }
  m.grainPop();
}

/**
 * A flight of `n` steps climbing along +z: treads hollowed pale by boots, two stringers, a hand rail down the side(s) asked for.
 * `legs`: it stands on a floor at its foot, and has posts down to that; without, a tower round it carries it.
 */
export function steps(m: MeshBuilder, n: number, rise: number, run: number, width: number, rail: -1 | 0 | 1 | 2, seed: number, legs = true): void {
  const [Y, Z] = [n * rise, n * run];
  const w = width / 2 - 0.04;
  m.grainPush(1, 1, 0, 0);
  for (let i = 0; i < n; i++) {
    const y = (i + 1) * rise;
    const [z0, z1] = [i * run - 0.03, (i + 1) * run + 0.02];
    const c = shade(PLANK, 0.74 + 0.3 * R(seed * 9 + i * 3.1));
    const worn = shade(mixCol(c, WOOD.grey, 0.3), 1.2);
    for (const [a, b, ca, cb] of [
      [-w, 0, c, worn],
      [0, w, worn, c],
    ] as const) {
      quad(m, [b, y, z0], [a, y, z0], [a, y, z1], [b, y, z1], shade(cb, 0.84), shade(ca, 0.84), ca, cb);
      // (climbing away from you, it is the front edge of each that you see)
      quad(m, [b, y - 0.06, z0], [a, y - 0.06, z0], [a, y, z0], [b, y, z0], shade(cb, 0.6), shade(ca, 0.6), shade(ca, 1.02), shade(cb, 1.02));
    }
    quad(m, [-w, y - 0.06, z0], [w, y - 0.06, z0], [w, y - 0.06, z1], [-w, y - 0.06, z1], shade(c, 0.42));
  }
  m.grainPop();
  for (const sx of [-1, 1]) {
    const x = (sx * width) / 2;
    baulk(m, [x, -0.16, -0.08], [x, Y - 0.16, Z], 0.08, 0.27, shade(TIM, 1.04), { seed: seed + sx, caps: 3 });
    if (legs) for (const [u, k] of [
      [0.5, 0.11],
      [0.97, 0.13],
    ] as const) baulk(m, [x, -0.3, Z * u], [x, Y * u - 0.24, Z * u], k, k, shade(TIM, 0.86), { caps: 0, seed: seed + 3, k0: 0.7 });
    if (rail !== 2 && sx !== rail) continue;
    const posts = Math.max(1, Math.round(Z / 1.25));
    for (let i = 0; i <= posts; i++) {
      const z = 0.06 + ((Z - 0.12) * i) / posts;
      baulk(m, [x, (z * Y) / Z - 0.2, z], [x, (z * Y) / Z + 1.0, z], 0.085, 0.085, shade(TIM, 1.05), { caps: 2, seed: seed + 9 + i, k0: 0.8 });
    }
    baulk(m, [x, 0.96, -0.06], [x, Y + 0.96, Z], 0.075, 0.11, shade(TIM, 1.25), { arris: true, seed: seed + 5 });
    baulk(m, [x, 0.5, 0], [x, Y + 0.5, Z], 0.045, 0.1, shade(TIM, 1.0), { caps: 0, seed: seed + 6 });
  }
}

/** One plank face of a bin, from its lower edge a-b to its upper e-c, boards running level, a batten up either side. */
function binSide(m: MeshBuilder, a: V3, b: V3, c: V3, e: V3, rows: number, seed: number): void {
  const p = (u: number, v: number): V3 => {
    const q = (i: 0 | 1 | 2): number => lerp(lerp(a[i], b[i], u), lerp(e[i], c[i], u), v);
    return [q(0), q(1), q(2)];
  };
  m.grainPush(1, b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  for (let i = 0; i < rows; i++) {
    const g = 0.03 / rows;
    const [v0, v1] = [i / rows + g, (i + 1) / rows - g];
    const t = shade(PLANK, 0.6 + 0.34 * R(seed * 3.1 + i * 7.3));
    quad(m, p(0, v0), p(1, v0), p(1, v1), p(0, v1), shade(t, 0.82), shade(t, 0.82), t, t);
    if (i) quad(m, p(0, v0 - 2 * g), p(1, v0 - 2 * g), p(1, v0), p(0, v0), shade(TIM, 0.22));
  }
  m.grainPop();
}

/** The ore bin on the tipple: a square box of planks on a funnel of planks, strapped at its corners, open at the top. */
export function hopper(m: MeshBuilder, z: number, y0: number, y1: number, y2: number, r0: P2, r1: P2): void {
  const ring = (y: number, [x, d]: P2): V3[] => [
    [-x, y, z + d],
    [x, y, z + d],
    [x, y, z - d],
    [-x, y, z - d],
  ];
  const rings = [ring(y0, r0), ring(y1, r1), ring(y2, r1)];
  for (let j = 0; j < 2; j++)
    for (let k = 0; k < 4; k++) binSide(m, rings[j]![k]!, rings[j]![(k + 1) % 4]!, rings[j + 1]![(k + 1) % 4]!, rings[j + 1]![k]!, 5, 3 + j * 4 + k);
  for (let k = 0; k < 4; k++) {
    const n = (k + 1) % 4;
    // a waling round it at the break and at the rim, corner posts, and the inside of it above the ore
    for (const [i, h] of [
      [1, 0.2],
      [2, 0.16],
    ] as const) {
      const [a, b] = [rings[i]![k]!, rings[i]![n]!];
      const o = (p: V3): V3 => [p[0] * 1.04, p[1], z + (p[2] - z) * 1.04];
      baulk(m, o(a), o(b), 0.12, h, shade(TIM, 1.06), { arris: true, seed: 20 + k + i });
    }
    const [f, t] = [rings[1]![k]!, rings[2]![k]!];
    baulk(m, [f[0] * 1.02, f[1], z + (f[2] - z) * 1.02], [t[0] * 1.02, t[1] + 0.08, z + (t[2] - z) * 1.02], 0.13, 0.13, shade(TIM, 0.95), { caps: 2, seed: 30 + k });
    baulk(m, rings[0]![k]!, rings[1]![k]!, 0.09, 0.09, shade(TIM, 0.9), { caps: 0, seed: 40 + k });
    const [u, v] = [rings[2]![k]!, rings[2]![n]!];
    const dn = (p: V3): V3 => [p[0], p[1] - 0.6, p[2]];
    quad(m, dn(v), dn(u), u, v, shade(PLANK, 0.2), shade(PLANK, 0.2), shade(PLANK, 0.45), shade(PLANK, 0.45));
  }
}

/** A long table of three boards on two sawbucks, a bench down either side. Frame origin: the middle of the table. */
export function messBoard(m: MeshBuilder, len: number, seed: number): void {
  const boards = (z: number, y: number, wide: number, n: number, l: number, k: number): void => {
    const w = wide / n;
    m.grainPush(1, 1, 0, 0);
    for (let i = 0; i < n; i++) {
      const [z0, z1] = [z - wide / 2 + i * w + 0.006, z - wide / 2 + (i + 1) * w - 0.006];
      const [x0, x1] = [-l / 2 - 0.05 * R(k + i * 3), l / 2 + 0.05 * R(k + i * 5)];
      const c = shade(PLANK, 0.84 + 0.3 * R(k * 3 + i));
      const worn = shade(mixCol(c, 0xc9a878, 0.3), 1.12);
      const end = mixCol(c, 0xc9a878, 0.45);
      quad(m, [0, y, z0], [x0, y, z0], [x0, y, z1], [0, y, z1], worn, c, c, worn);
      quad(m, [x1, y, z0], [0, y, z0], [0, y, z1], [x1, y, z1], c, worn, worn, c);
      if (i === n - 1) quad(m, [x0, y - 0.055, z1], [x1, y - 0.055, z1], [x1, y, z1], [x0, y, z1], shade(c, 0.6), shade(c, 0.6), worn, worn);
      if (i === 0) quad(m, [x1, y - 0.055, z0], [x0, y - 0.055, z0], [x0, y, z0], [x1, y, z0], shade(c, 0.6), shade(c, 0.6), worn, worn);
      quad(m, [x1, y - 0.055, z1], [x1, y - 0.055, z0], [x1, y, z0], [x1, y, z1], shade(end, 0.7), shade(end, 0.7), end, end);
      quad(m, [x0, y - 0.055, z0], [x0, y - 0.055, z1], [x0, y, z1], [x0, y, z0], shade(end, 0.7), shade(end, 0.7), end, end);
    }
    m.grainPop();
    slab(m, 0, y - 0.07, z, l - 0.1, 0.02, wide - 0.03, shade(TIM, 0.3), 'Yy');
  };
  boards(0, 0.81, 0.92, 4, len, seed);
  for (const sz of [-1, 1]) boards(sz * 0.84, 0.47, 0.3, 2, len - 0.2, seed + 7 * sz);
  for (const sx of [-1, 1]) {
    const x = sx * (len / 2 - 0.5);
    baulk(m, [x, 0, -0.42], [x, 0.76, 0.32], 0.08, 0.1, shade(TIM, 1.0), { caps: 0, seed: seed + sx });
    baulk(m, [x + 0.06, 0, 0.42], [x + 0.06, 0.76, -0.32], 0.08, 0.1, shade(TIM, 0.9), { caps: 0, seed: seed + sx + 3 });
    for (const sz of [-1, 1]) {
      const bx = x * 0.92;
      baulk(m, [bx, 0, sz * 0.84], [bx, 0.42, sz * 0.84], 0.07, 0.27, shade(TIM, 0.95), { caps: 0, up: [0, 0, 1], seed: seed + sz + sx, k0: 0.7 });
    }
  }
  baulk(m, [-len / 2 + 0.5, 0.37, 0], [len / 2 - 0.5, 0.37, 0], 0.07, 0.09, shade(TIM, 0.9), { caps: 0, seed: seed + 11 });
}

/** A shanty's front on the frame's plane, facing +z: boards round a painted door and a lit window, tin over a hole, a hood of tin over the door. */
export function shanty(m: MeshBuilder, w: number, h: number, seed: number, o: { wall: Col; door: Col; cloth: Col; lit: boolean; blanket: boolean }, near: Near): { door: number; side: number } {
  const r = (k: number): number => R(seed * 13.7 + k);
  const side = r(3) < 0.5 ? -1 : 1;
  const dx = side * w * 0.235;
  const wx = -side * w * 0.25;
  const trim = shade(mixCol(o.wall, WOOD.dark, 0.45), 0.95);
  const win: WindowSpec = { x: wx, y: 1.55, w: 0.78, h: 0.86, trim, glow: o.lit ? (r(8) < 0.55 ? PANE : PANE_LOW) : null, finish: 'sawn', shallow: true, seed: seed * 3 + 1 };
  const hole = doorHole('single', dx, 0.02, false);
  wall(m, { w, y0: 0, y1: h, col: o.wall, style: r(2) < 0.62 ? 'batten' : 'clap', holes: [hole, holeOf(win)], seed: seed + 20, age: 0.75 });
  windowIn(m, win, near);
  if (o.blanket) {
    // no door at all: a blanket hung in the hole, from a pole
    pane(m, hole.x0, hole.x1, hole.y0, hole.y1, -0.14, 0x0d0a09);
    const folds = 7;
    const c = shade(o.cloth, 0.8);
    for (let i = 0; i < folds; i++) {
      const [u0, u1] = [lerp(hole.x0 + 0.03, hole.x1 - 0.16, i / folds), lerp(hole.x0 + 0.03, hole.x1 - 0.16, (i + 1) / folds)];
      const [z0, z1] = i % 2 ? [-0.02, -0.08] : [-0.08, -0.02];
      const t = shade(c, i % 2 ? 0.72 : 1.05);
      quad(m, [u0, 0.12 + 0.03 * r(i + 30), z0], [u1, 0.12 + 0.03 * r(i + 31), z1], [u1, 2.12, z1], [u0, 2.12, z0], shade(t, 0.75), shade(t, 0.75), t, t);
      quad(m, [u0, 0.42, z0 + 0.004], [u1, 0.42, z1 + 0.004], [u1, 0.54, z1 + 0.004], [u0, 0.54, z0 + 0.004], shade(CANVAS, i % 2 ? 0.5 : 0.72));
    }
    wire(m, [hole.x0 - 0.05, 2.13, -0.04], [hole.x1 + 0.05, 2.13, -0.04], 0.02, TIM);
  } else doorIn(m, { kind: 'single', x: dx, y: 0.02, trim, col: o.door, glow: o.lit && r(15) < 0.5 ? PANE_LOW : null, finish: 'sawn', over: false }, near);
  if (r(9) < 0.6) patch(m, wx + (r(10) - 0.5) * 0.4, 2.36, 0.5 + 0.3 * r(12), (r(13) - 0.5) * 0.12, seed, o.wall);
  if (r(14) < 0.6) {
    // a hood of tin on two brackets
    const c = shade(r(16) < 0.4 ? 0x6a3d2a : 0x7f8388, 0.85);
    const [a, b] = [dx - 0.72, dx + 0.72];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const [u, v] = [lerp(a, b, i / n), lerp(a, b, (i + 1) / n)];
      const t = shade(c, i % 2 ? 0.82 : 1.1);
      const [ya, yb] = i % 2 ? [0.03, 0] : [0, 0.03];
      quad(m, [u, 2.36 + ya, 0.52], [v, 2.36 + yb, 0.52], [v, 2.58 + yb, 0], [u, 2.58 + ya, 0], t, t, shade(t, 0.8), shade(t, 0.8), 0.35);
      quad(m, [v, 2.35 + yb, 0.52], [u, 2.35 + ya, 0.52], [u, 2.57 + ya, 0], [v, 2.57 + yb, 0], shade(t, 0.4));
    }
    for (const x of [a + 0.08, b - 0.08]) {
      wire(m, [x, 2.2, 0.03], [x, 2.36, 0.46], 0.022, TIM);
      slab(m, x, 2.4, 0.03, 0.07, 0.42, 0.05, shade(TIM, 0.9), 'xXyYZ');
    }
  }
  return { door: dx, side };
}

/** Canvas stretched from the staging out over two poles, let belly between them, its hem cut in scallops. */
export function awning(m: MeshBuilder, x0: number, x1: number, back: { y: number; z: number }, front: { y: number; z: number }, floor: number): void {
  const nx = 10;
  const nz = 4;
  const p = (i: number, j: number): V3 => {
    const [u, v] = [i / nx, j / nz];
    // it hangs between its four corners, and lifts where the poles hold it
    const belly = 0.16 * Math.sin(v * Math.PI) * (0.7 + 0.3 * Math.sin(u * Math.PI)) + 0.1 * Math.sin(u * Math.PI) * v;
    return [lerp(x0, x1, u), lerp(back.y, front.y, v) - belly, lerp(back.z, front.z, v)];
  };
  const tone = (i: number, j: number): Col => shade(mixCol(CANVAS, 0x9a8a6a, 0.3 * R(i * 3.3 + j * 7.1)), 0.62 + 0.1 * Math.sin(i * 1.9) + 0.06 * j);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const [a, b, c, e] = [p(i, j + 1), p(i + 1, j + 1), p(i + 1, j), p(i, j)];
      quad(m, a, b, c, e, tone(i, j + 1), tone(i + 1, j + 1), tone(i + 1, j), tone(i, j));
      const u = (q: Col): Col => shade(q, 0.72);
      quad(m, b, a, e, c, u(tone(i + 1, j + 1)), u(tone(i, j + 1)), u(tone(i, j)), u(tone(i + 1, j)));
    }
    // the hem
    const [a, b] = [p(i, nz), p(i + 1, nz)];
    const c = tone(i, nz);
    const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.24, a[2] + 0.02];
    const [d0, d1]: [V3, V3] = [[a[0], a[1] - 0.13, a[2] + 0.01], [b[0], b[1] - 0.13, b[2] + 0.01]];
    m.poly([d0, mid, d1, b, a], shade(c, i % 2 ? 0.9 : 1.04), 0, undefined, true);
  }
  // (two poles and no third in the middle: that is where the shopkeeper stands)
  for (const x of [x0, x1]) baulk(m, [x, floor, front.z - 0.03], [x, front.y + 0.05, front.z - 0.03], 0.095, 0.095, shade(TIM, 1.1), { arris: true, caps: 2, k0: 0.75, seed: 3 + x });
  baulk(m, [x0 - 0.1, front.y - 0.02, front.z - 0.05], [(x0 + x1) / 2, front.y - 0.12, front.z - 0.05], 0.06, 0.06, TIM, { caps: 1, seed: 8 });
  baulk(m, [(x0 + x1) / 2, front.y - 0.12, front.z - 0.05], [x1 + 0.1, front.y - 0.02, front.z - 0.05], 0.06, 0.06, TIM, { caps: 2, seed: 9 });
}

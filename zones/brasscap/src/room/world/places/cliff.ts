// What the Hanging Houses are built of (houses.ts puts them on the cliff): the
// old people's walls of mud over stone, and the Tin Hand's timber bolted to the
// rock under them.
//
// Data in, triangles out: nothing here touches the page or the live scene.
import { mixCol, shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { Rng, hash1, noise2 } from '../../core/noise.ts';
import { IRON_DARK, baulk, planks, plate, quad, roofPlane, wire } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import { kneeBrace, shanty } from './candlewick.ts';
import { wall } from './facade.ts';
import type { Near } from './facade.ts';

const TIM: Col = 0x5f4532;
const TIM_D: Col = 0x46321f;
const PLANK: Col = 0x8f6d4a;
const ROPE: Col = 0xa08c62;
const POLE: Col = 0x6a5038;
/** Mud plaster, the stone under it, and the dark of a room nobody has a lamp in. */
const MUD: Col = 0xb27448;
const MASON: Col = 0x9a5a38;
const INSIDE: Col = 0x120c0b;

const R = (n: number): number => hash1(Math.round(n * 131.7) + 2731);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const noise = (x: number, y: number): number => noise2(x, y) * 0.5 + 0.5;

/** A hole in a wall of the old houses, in metres along it from its middle and up it. */
export interface Opening {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** A T of a door: wide at the shoulders, for a load, and narrow at the feet. */
export const tDoor = (x: number, y: number): Opening[] => [
  { x0: x - 0.27, x1: x + 0.27, y0: y, y1: y + 1.05 },
  { x0: x - 0.47, x1: x + 0.47, y0: y + 1.05, y1: y + 1.78 },
];
/** A window a pot would fill. */
export const slot = (x: number, y: number, s = 0.46): Opening => ({ x0: x - s / 2, x1: x + s / 2, y0: y - s / 2, y1: y + s / 2 });

const DEEP = 0.46;

/**
 * One wall `w` long and `h` high in the plane z = 0 facing +z, leaning back a
 * hand from its foot. The mud is hand laid: no edge of it is straight, it is
 * splashed dark along the ground, and where it has come away there is coursed
 * stone behind it. Its holes are as deep as the wall. A low kerb goes on over
 * the roof, which is at h.
 */
export function mudWall(m: MeshBuilder, w: number, h: number, holes: readonly Opening[], seed: number): void {
  const KERB = 0.24;
  const LEAN = 0.13;
  const cuts = (lo: number, hi: number, at: number[], step: number): number[] => {
    const all = [lo, ...at.filter((v) => v > lo + 0.02 && v < hi - 0.02), hi].sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1]! > 0.02);
    return all.flatMap((v, i) => {
      const next = all[i + 1];
      if (next === undefined) return [v];
      const n = Math.max(1, Math.round((next - v) / step));
      return Array.from({ length: n }, (_, k) => lerp(v, next, k / n));
    });
  };
  const xs = cuts(-w / 2, w / 2, holes.flatMap((o) => [o.x0, o.x1]), 0.62);
  const ys = cuts(0, h, holes.flatMap((o) => [o.y0, o.y1]), 0.5);
  /** 0 at either end, so that two walls meet; 1 from half a metre in. */
  const free = (x: number): number => Math.min(1, (w / 2 - Math.abs(x)) / 0.5);
  const top = (x: number): number => h + KERB + 0.14 * free(x) * (noise(x * 1.7 + seed, seed * 3.1) - 0.5);
  ys.push(h + KERB);
  const open = (x: number, y: number): boolean => holes.some((o) => x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1);
  const P = (i: number, j: number): V3 => {
    const x = xs[i]!;
    const last = j === ys.length - 1;
    const y = last ? top(x) : ys[j]!;
    const lean = LEAN * (1 - y / (h + KERB)) - (last ? 0.05 : 0);
    // (the four walls lean alike, so their corners meet)
    return [x + (x / (w / 2)) * lean, y, lean + 0.11 * free(x) * (noise(x * 0.9 + seed * 7, y * 1.1) - 0.5)];
  };
  const bare = (x: number, y: number): number => noise(x * 0.55 + seed * 11, y * 0.75 + 4) + 0.24 * Math.max(0, 0.8 - y) + (y > h - 0.3 ? 0.06 : 0);
  const tone = (i: number, j: number): Col => {
    const [x, y] = [xs[i]!, ys[j]!];
    const mud = mixCol(MUD, noise(x * 1.3 + 9, y * 1.3 + seed) > 0.55 ? 0xc48a5c : 0x9a5e3c, 0.4 * noise(x * 2.1, y * 2.3 + seed));
    const splash = Math.max(0, 1 - y / 0.55);
    return shade(mixCol(mud, 0x6a3a28, 0.55 * splash), 0.9 + 0.2 * noise(x * 3.1 + seed, y * 2.7));
  };
  m.grainPush(2);
  for (let j = 0; j < ys.length - 1; j++)
    for (let i = 0; i < xs.length - 1; i++) {
      const [cx, cy] = [(xs[i]! + xs[i + 1]!) / 2, (ys[j]! + ys[j + 1]!) / 2];
      const [a, b, c, e] = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)];
      if (open(cx, cy)) {
        // the hole: whatever side of this cell has wall beyond it has a reveal
        const back = (p: V3): V3 => [p[0], p[1], p[2] - DEEP];
        const lit = shade(MUD, 0.8);
        const dim = shade(MUD, 0.24);
        quad(m, back(a), back(b), back(c), back(e), INSIDE);
        if (!open(cx - (xs[i + 1]! - xs[i]!) / 2 - 0.05, cy)) quad(m, a, back(a), back(e), e, lit, dim, dim, lit);
        if (!open(cx + (xs[i + 1]! - xs[i]!) / 2 + 0.05, cy)) quad(m, back(b), b, c, back(c), dim, lit, lit, dim);
        if (!open(cx, ys[j]! - 0.05)) quad(m, a, b, back(b), back(a), shade(lit, 1.15), shade(lit, 1.15), dim, dim);
        if (!open(cx, ys[j + 1]! + 0.05)) quad(m, back(e), back(c), c, e, shade(dim, 0.7), shade(dim, 0.7), shade(lit, 0.6), shade(lit, 0.6));
        continue;
      }
      const t = [tone(i, j), tone(i + 1, j), tone(i + 1, j + 1), tone(i, j + 1)] as const;
      if (bare(cx, cy) < 0.72 || ys[j + 1]! - ys[j]! < 0.2) {
        quad(m, a, b, c, e, ...t);
        continue;
      }
      // the mud is off it: two courses of stone, each its own length, sunk by the thickness of the coat
      const at = (u: number, v: number, z: number): V3 => {
        const [p, q] = [[0, 1, 2].map((k) => lerp(a[k]!, b[k]!, u)), [0, 1, 2].map((k) => lerp(e[k]!, c[k]!, u))] as [V3, V3];
        return [lerp(p[0], q[0], v), lerp(p[1], q[1], v), lerp(p[2], q[2], v) + z];
      };
      quad(m, at(0, 0, -0.045), at(1, 0, -0.045), at(1, 1, -0.045), at(0, 1, -0.045), shade(MASON, 0.34));
      for (const v of [0, 0.5]) {
        const u = 0.3 + 0.4 * R(i * 3.1 + j * 7.7 + v * 5 + seed);
        for (const [u0, u1] of [[0, u], [u, 1]] as const) {
          const s = shade(mixCol(MASON, 0xc07c4c, 0.6 * R(i * 5 + j * 2.3 + v * 9 + u0)), 0.8 + 0.34 * R(i + j * 4.1 + u1 * 3));
          quad(m, at(u0 + 0.02, v + 0.035, -0.022), at(u1 - 0.02, v + 0.035, -0.022), at(u1 - 0.02, v + 0.465, -0.022), at(u0 + 0.02, v + 0.465, -0.022), shade(s, 0.84), shade(s, 0.84), s, s);
        }
      }
    }
  // the kerb's top, rounded over, and its back
  const n = ys.length - 1;
  for (let i = 0; i < xs.length - 1; i++) {
    const [a, b] = [P(i, n), P(i + 1, n)];
    const pull = (p: V3, z: number, dy: number): V3 => [p[0] * (1 + z / (w / 2)), p[1] + dy, p[2] + z];
    const c = shade(mixCol(MUD, 0xd09a68, 0.5), 0.95 + 0.14 * R(i + seed));
    quad(m, a, b, pull(b, -0.1, 0.035), pull(a, -0.1, 0.035), c, c, shade(c, 1.12), shade(c, 1.12));
    quad(m, pull(a, -0.1, 0.035), pull(b, -0.1, 0.035), pull(b, -0.28, 0), pull(a, -0.28, 0), shade(c, 1.12), shade(c, 1.12), shade(c, 0.9), shade(c, 0.9));
    quad(m, pull(a, -0.28, 0), pull(b, -0.28, 0), pull(b, -0.34, h - b[1]), pull(a, -0.34, h - a[1]), shade(c, 0.86), shade(c, 0.86), shade(c, 0.6), shade(c, 0.6));
  }
  m.grainPop();
  // a lintel of three poles over every hole that is the top of one
  for (const o of holes) {
    if (open((o.x0 + o.x1) / 2, o.y1 + 0.05)) continue;
    const z = LEAN * (1 - o.y1 / (h + KERB));
    for (let k = 0; k < 3; k++) wire(m, [o.x0 - 0.16 - 0.06 * R(k + o.x0), o.y1 + 0.045, z + 0.03 - k * 0.13], [o.x1 + 0.16 + 0.06 * R(k + o.x1), o.y1 + 0.05, z + 0.03 - k * 0.13], 0.055, shade(POLE, 0.8 + 0.3 * R(k * 3 + o.x0)), 0);
  }
}

/**
 * The Round Tower's shell about the y axis, the best stone in the cliff: courses
 * of dressed blocks drawn in as it rises, a band of pole ends at each floor.
 * `at`: its holes, by the way they look (radians from +x toward +z) and the
 * height and size of each.
 */
export function roundTower(m: MeshBuilder, r: number, h: number, at: readonly { a: number; y0: number; y1: number; w: number }[], seed: number): void {
  const N = 24;
  const rows = Math.round(h / 0.4);
  const dy = h / rows;
  const rad = (y: number): number => r + 0.18 - 0.24 * (y / h);
  const P = (a: number, y: number, z = 0): V3 => [Math.cos(a) * (rad(y) + z), y, Math.sin(a) * (rad(y) + z)];
  const turn = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  m.grainPush(2);
  for (let j = 0; j < rows; j++) {
    const [y0, y1] = [j * dy, (j + 1) * dy];
    for (let i = 0; i < N; i++) {
      const [a, b] = [((i + (j % 2) * 0.5) / N) * Math.PI * 2, ((i + 1 + (j % 2) * 0.5) / N) * Math.PI * 2];
      const mid = (a + b) / 2;
      if (at.some((o) => (y0 + y1) / 2 > o.y0 && (y0 + y1) / 2 < o.y1 && turn(mid, o.a) * r < o.w / 2 + 0.1)) continue;
      const t = R(seed + i * 3.3 + j * 7.9);
      const c = shade(mixCol(MASON, t > 0.8 ? 0xc98a58 : 0xa86a42, 0.7), (0.8 + 0.32 * R(i * 2.1 + j * 5.7)) * (0.82 + 0.18 * Math.min(1, y0 / 1.2)));
      const [g, k] = [0.018 / r, 0.03 * R(i * 7 + j)];
      quad(m, P(a, y0, -0.04), P(a, y1, -0.04), P(b, y1, -0.04), P(b, y0, -0.04), shade(MASON, 0.34));
      quad(m, P(a + g, y0 + 0.016, k), P(a + g, y1 - 0.016, k), P(b - g, y1 - 0.016, k), P(b - g, y0 + 0.016, k), shade(c, 0.86), c, c, shade(c, 0.86));
    }
  }
  for (const o of at) {
    // the block of dark each looks out of, stone jambs either side, one long stone over
    const d = rad(o.y0);
    m.push().rotate(0, Math.PI / 2 - o.a, 0);
    const [x, zo, zi] = [o.w / 2, d - 0.02, d - 0.55];
    const [lit, dim] = [shade(MASON, 0.9), shade(MASON, 0.2)];
    quad(m, [-x, o.y0, zi], [x, o.y0, zi], [x, o.y1, zi], [-x, o.y1, zi], INSIDE);
    quad(m, [-x, o.y0, zo], [-x, o.y0, zi], [-x, o.y1, zi], [-x, o.y1, zo], lit, dim, dim, lit);
    quad(m, [x, o.y0, zi], [x, o.y0, zo], [x, o.y1, zo], [x, o.y1, zi], dim, lit, lit, dim);
    quad(m, [-x, o.y0, zo], [x, o.y0, zo], [x, o.y0, zi], [-x, o.y0, zi], shade(lit, 1.2), shade(lit, 1.2), dim, dim);
    quad(m, [-x, o.y1, zi], [x, o.y1, zi], [x, o.y1, zo], [-x, o.y1, zo], dim, dim, shade(lit, 0.6), shade(lit, 0.6));
    for (const s of [-1, 1]) m.box(s * (x + 0.13), (o.y0 + o.y1) / 2, d - 0.1, 0.27, o.y1 - o.y0 + 0.04, 0.26, shade(MASON, 1.0 + 0.12 * R(o.a + s)), 0);
    m.box(0, o.y1 + 0.12, d - 0.09, o.w + 0.66, 0.24, 0.3, shade(MASON, 1.18), 0);
    m.pop();
  }
  m.grainPop();
  for (const u of [1 / 3, 2 / 3, 0.965]) {
    const y = h * u;
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.3 * R(i + u * 9)) / 16) * Math.PI * 2;
      m.rod(P(a, y, -0.2), P(a, y - 0.02, 0.3 + 0.16 * R(i * 3 + u)), 0.075, 0.068, 6, shade(POLE, 0.75 + 0.35 * R(i * 5 + u)), 0);
    }
  }
}

/** The earth on a roof, in the frame of the block's middle: trodden pale down its length, dark along the kerb. */
export function earthRoof(m: MeshBuilder, w: number, dep: number, h: number, seed: number): void {
  const [nx, nz] = [Math.max(3, Math.round(w / 1.1)), Math.max(3, Math.round(dep / 1.1))];
  const at = (i: number, j: number): V3 => [lerp(-w / 2 + 0.3, w / 2 - 0.3, i / nx), h + 0.012 + 0.02 * R(i * 3.7 + j * 9.1 + seed) * (i % nx ? 1 : 0), lerp(-dep / 2 + 0.3, dep / 2 - 0.3, j / nz)];
  const tone = (i: number, j: number): Col => {
    const edge = Math.min(i, nx - i, j, nz - j);
    return shade(edge ? 0xb88257 : 0x8a5436, 0.86 + 0.24 * R(i * 1.7 + j * 5.3 + seed));
  };
  m.grainPush(2);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) quad(m, at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), tone(i, j + 1), tone(i + 1, j + 1), tone(i + 1, j), tone(i, j));
  m.grainPop();
}

// ------------------------------------------------------------------ timber on the cliff

export interface Hatch {
  x: number;
  z: number;
  half: number;
}

/**
 * A deck hung on the cliff: x0 to x1, from the rock at z0 out to its lip at z1,
 * its boards' tops at y = 0. Joists run out of the rock, a pair of long struts
 * under each carries it back down to the face, the beam at the lip rests on them.
 */
export function hungDeck(m: MeshBuilder, x0: number, x1: number, z0: number, z1: number, hatch: Hatch | null, seed: number, near: Near): void {
  const lay = (a: number, b: number, c: number, e: number, k: number, uneven = 0.06): void => {
    if (b - a < 0.05 || e - c < 0.05) return;
    planks(m, [a, 0, c], [0, 0, e - c], [b - a, 0, 0], PLANK, seed * 7 + k, { bw: 0.27, gap: 0.016, th: 0.07, ends: 3, uneven, edges: true, under: true, k0: 0.92, k1: 1.04 });
  };
  if (hatch) {
    const { x, z, half: s } = hatch;
    lay(x0, x1, z0, z - s, 1);
    lay(x0, x - s, z - s, z + s, 2, 0);
    lay(x + s, x1, z - s, z + s, 3, 0);
    lay(x0, x1, z + s, z1, 4);
    // a coaming of squared timber round it, worn on the side they climb
    for (const f of [-1, 1]) {
      baulk(m, [x + f * (s + 0.05), 0.045, z - s - 0.1], [x + f * (s + 0.05), 0.045, z + s + 0.1], 0.1, 0.11, shade(TIM, 1.15), { arris: true, seed: seed + f });
      baulk(m, [x - s, 0.04, z + f * (s + 0.05)], [x + s, 0.04, z + f * (s + 0.05)], 0.1, 0.1, shade(TIM, f > 0 ? 1.3 : 1.05), { arris: true, caps: 0, seed: seed + 4 + f });
    }
  } else lay(x0, x1, z0, z1, 0);
  // (ours: the hoist's pier is shorter than the small strut is long. There it would stand in the shaft, and hold up whoever rides down. Its joists end with its planks for the same reason.)
  const pier = z1 - z0 < 3.8;
  const n = Math.max(2, Math.round((x1 - x0) / 1.9));
  for (let j = 0; j <= n; j++) {
    const x = x0 + 0.25 + (j / n) * (x1 - x0 - 0.5);
    const c = shade(TIM, 0.86 + 0.3 * R(seed + j * 3.3));
    baulk(m, [x, -0.2, z0 - 0.3], [x, -0.2, z1 + (pier ? 0 : 0.16 + 0.1 * R(j + seed))], 0.19, 0.24, c, { caps: 2, arris: true, seed: seed + j });
    baulk(m, [x, -4.6, z0 + 2.2], [x, -0.5, z1 - 0.28], 0.19, 0.22, shade(c, 1.05), { caps: 0, arris: true, seed: seed + j + 20, k0: 0.7 });
    if (!pier) kneeBrace(m, [x, -2.5, z0 + 2.9], [x, -0.34, z0 + 3.8], shade(TIM_D, 1.2), seed + j);
    near(40, () => {
      // where the strut takes the beam: a plate either side, bolted through
      for (const f of [-1, 1]) plate(m, [x + f * 0.1, -0.42, z1 - 0.3], [f, 0, 0], [0, 0, 1], 0.3, 0.34);
    });
  }
  baulk(m, [x0 - 0.18, -0.4, z1 - 0.24], [x1 + 0.18, -0.4, z1 - 0.24], 0.2, 0.2, shade(TIM, 1.15), { arris: true, seed: seed + 50 });
  baulk(m, [x0 - 0.1, -0.12, z1 + 0.03], [x1 + 0.1, -0.12, z1 + 0.03], 0.05, 0.2, shade(TIM, 1.3), { seed: seed + 51 });
}

/** A rail from (ax, az) to (bx, bz) round a deck's edge: posts bolted to the joists, a pole along their heads, a slack rope under it. */
export function ropeRail(m: MeshBuilder, ax: number, az: number, bx: number, bz: number, seed: number): void {
  const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2.2));
  const at = (u: number, y: number): V3 => [lerp(ax, bx, u), y, lerp(az, bz, u)];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const lean = 0.03 * (R(seed + i * 3) - 0.5);
    const foot = at(u, -0.28);
    const head = at(u, 1.07 + 0.08 * R(seed + i));
    baulk(m, foot, [head[0] + lean, head[1], head[2] + lean], 0.095, 0.095, shade(TIM, 0.9 + 0.3 * R(i + seed)), { caps: 2, arris: true, seed: seed + i, k0: 0.8 });
    if (i === n) break;
    const v = (i + 1) / n;
    // the pole, tapering, its butt lashed over the last one's tip
    const [p, q] = [at(u - 0.04 / n, 1.01), at(v + 0.04 / n, 0.99)];
    m.rod(p, q, 0.05, 0.036, 7, shade(POLE, 1.05 + 0.2 * R(i * 5 + seed)), 0);
    for (const w of [u, v]) {
      const c = at(w, 1.0);
      m.rod([c[0], 0.95, c[2]], [c[0], 1.05, c[2]], 0.07, 0.07, 6, shade(ROPE, 0.8), 0);
    }
    for (let k = 0; k < 4; k++) {
      const sag = (t: number): number => 0.6 - 0.15 * Math.sin(t * Math.PI);
      wire(m, at(lerp(u, v, k / 4), sag(k / 4)), at(lerp(u, v, (k + 1) / 4), sag((k + 1) / 4)), 0.018, ROPE, 0);
    }
  }
}

/** How high a cliff shack's tin is at z (its middle 0, the drop side +). */
export const shackRoof = (dep: number, h: number, z: number): number => lerp(h + 0.16, h + 0.4 + 0.2 * dep, (dep / 2 + 0.55 - z) / (dep + 0.85));

/** A shack knocked up on a deck, about its own middle, y = 0 its floor: a shanty's front to the south, board sides, lapped tin falling the same way. */
export function cliffShack(m: MeshBuilder, w: number, dep: number, h: number, seed: number, lit: boolean, near: Near): void {
  const y = (z: number): number => shackRoof(dep, h, z);
  m.push().translate(0, 0, dep / 2);
  shanty(m, w, h, seed, { wall: shade(PLANK, 0.8 + 0.2 * R(seed)), door: 0x4f5a5e, cloth: 0x7a4a3a, lit, blanket: R(seed * 3) < 0.6 }, near);
  m.pop();
  for (const s of [-1, 1] as const) {
    m.push().translate((s * w) / 2, 0, 0).rotate(0, (s * Math.PI) / 2, 0);
    wall(m, { w: dep, y0: 0, y1: h, col: shade(PLANK, 0.72 + 0.12 * R(seed + s)), style: 'batten', holes: [], seed: seed + 5 + s, age: 0.9 });
    m.pop();
    // up to the slope of the roof
    const x = (s * w) / 2;
    const pts: V3[] = [[x, h, dep / 2], [x, h, -dep / 2], [x, y(-dep / 2) - 0.03, -dep / 2], [x, y(dep / 2) - 0.03, dep / 2]];
    if (s < 0) pts.reverse();
    quad(m, pts[0]!, pts[1]!, pts[2]!, pts[3]!, shade(PLANK, 0.62));
    for (const z of [-dep / 2, dep / 2]) baulk(m, [x, 0, z], [x, y(z) - 0.05, z], 0.11, 0.11, shade(TIM, 1.1), { caps: 0, arris: true, seed: seed + z });
  }
  const [zf, zb] = [dep / 2 + 0.55, -dep / 2 - 0.3];
  roofPlane(m, [-w / 2 - 0.25, y(zf), zf], [w + 0.5, 0, 0], [0, y(zb) - y(zf), zb - zf], R(seed * 7) < 0.5 ? 0x6e4534 : 0x7c8086, new Rng(seed * 13 + 3), true, true);
  for (let k = 0; k <= 3; k++) {
    const x = lerp(-w / 2 - 0.12, w / 2 + 0.12, k / 3);
    baulk(m, [x, y(zf - 0.1) - 0.09, zf - 0.1], [x, y(dep / 2) - 0.09, dep / 2], 0.07, 0.12, shade(TIM, 1.15), { caps: 1, seed: seed + k });
  }
  // stones and an old rail to keep the wind out from under the tin
  for (let k = 0; k < 3; k++) {
    const z = lerp(-dep / 2, dep / 2 - 0.2, R(seed + k * 3));
    m.blob(lerp(-w / 2, w / 2, R(seed * 2 + k)), y(z) + 0.09, z, 0.15, 0.1, 0.13, 6, 3, shade(MASON, 0.8 + 0.3 * R(k)), 0);
  }
  m.rod([-w / 2 - 0.1, y(0.35) + 0.05, 0.35], [w / 2 + 0.2, y(0.3) + 0.05, 0.3], 0.035, 0.035, 6, IRON_DARK, 0.3);
}

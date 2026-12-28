// What a house front is made of, with its depth built and not painted: walls
// boarded round real holes, windows set back in them with a room behind, doors
// in their jambs, cornices that throw a shadow, the raw back and props of a
// false front, eaves on rafter ends, and the dust banked against the foot.
//
// Everything is in the plane of the wall: x along it, y up, +z out to the
// street, as `building` (frontier.ts) has it. All of it is corner colour in the
// caller's mesh. Small parts leave by themselves with distance (world/small.ts).
import { mixCol, shade } from '../../chars/build.ts';
import type { MeshBuilder, Col } from '../../chars/build.ts';
import { hash1, noise2, Rng } from '../../core/noise.ts';
import { IRON_DARK, baulk, endGrain, pane, planks, quad, slab } from '../props/joinery.ts';
import type { V3 } from '../props/joinery.ts';
import { WOOD } from '../props/town.ts';
import { DUST, face, rafter } from './porch.ts';
import type { Finish, Lie } from './porch.ts';

export const GLASS_LIT: Col = [2.05, 1.02, 0.3]; // deeper: at 2.5,1.45,0.52 a pane came out 249,181,90, flat yellow, where the painting's is 224,130,44
export const GLASS_DIM: Col = [1.2, 0.58, 0.19];
export const GLASS_DARK = 0x2a3340;

/** A hole in a wall, for a window or a door. */
export interface Hole {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** The foot of the blind drawn down in it, where it has one. */
  blind?: number;
  /** Its lower sash is thrown up: the lower half of it is open air. */
  up?: boolean;
}

/** The two sashes of a window, foot and head, the lower first: thrown up, it hangs behind the upper, a hand of it showing. */
const sashOf = ({ y0, y1, up }: Hole): [number, number][] => {
  const yM = lerp(y0, y1, 0.52);
  const by = up ? yM - y0 - 0.1 : 0;
  return [[y0 + by, yM + 0.02 + by], [yM - 0.02, y1]];
};

/** Value noise from 0 to 1. */
const noise = (x: number, y: number): number => noise2(x, y) * 0.5 + 0.5;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** What is left of a..b once the spans `cut` are taken out. */
export function spans(a: number, b: number, cut: readonly (readonly [number, number])[]): [number, number][] {
  let out: [number, number][] = [[a, b]];
  for (const [p, q] of cut)
    out = out.flatMap(([u, v]): [number, number][] => {
      if (q <= u || p >= v) return [[u, v]];
      const r: [number, number][] = [];
      if (p > u) r.push([u, p]);
      if (q < v) r.push([q, v]);
      return r;
    });
  return out.filter(([u, v]) => v - u > 0.004);
}

// ------------------------------------------------------------------ walls

export interface WallSpec {
  w: number;
  y0: number;
  y1: number;
  /** What stands on the rectangle: a middle block (`stepped`, `rise` high), a gable (`peak`), or a barn's broken one (`gambrel`, upright boards only). */
  crown?: 'stepped' | 'peak' | 'gambrel';
  rise?: number;
  /** Where a gambrel breaks: how far out from the middle, and how high over y1. */
  knee?: [number, number];
  col: Col;
  style: 'clap' | 'batten';
  holes: readonly Hole[];
  seed: number;
  /** How hard the years were on the paint, 0 to 1. */
  age?: number;
  /** A wall nobody looks at (the back): wider boards. */
  rough?: boolean;
  /** Seen from the room: paint the sun has not been at, only smoke and hands. */
  inside?: boolean;
  /** How much of its paint has come off in flakes, 0 (none) to 1. For a wall one stands before. */
  flakes?: number;
}

/** The middle block of a stepped front is this much of its half width. */
export const STEP = 0.48;

/**
 * Paint that has stood years of this sun, at a spot on a wall: dust thrown up
 * at its foot, the colour burnt out of it higher up where nothing shades it,
 * grey board showing through in patches, thickest low down, and the colour it
 * was bought in still there under the eave.
 */
function paint(col: Col, x: number, y: number, s: WallSpec): [number, number, number] {
  const age = s.age ?? 0.6;
  const up = y - s.y0;
  const t = up / Math.max(0.01, s.y1 - s.y0);
  const n = noise(x * 0.55 + s.seed * 7.1, y * 0.8 + s.seed * 3.7);
  const fine = noise(x * 1.9 + s.seed * 2.3, y * 2.6);
  if (s.inside) return shade(mixCol(col, shade(WOOD.grey, 0.4), 0.12 * ease(0.55, 0.85, n * 0.6 + fine * 0.4)), (0.94 + 0.1 * n) * (1 - 0.1 * ease(0.7, 1, t)) * (1 - 0.14 * Math.max(0, 1 - up / 0.5)));
  let c = mixCol(col, 0, 0);
  const l = c[0] * 0.3 + c[1] * 0.5 + c[2] * 0.2;
  const burnt = (0.35 + 0.65 * ease(0.15, 0.6, t)) * (1 - ease(0.88, 1, t) * 0.75) * (0.5 + n) * age;
  c = mixCol(c, mixCol(shade(c, 1.25), [l * 1.3, l * 1.24, l * 1.12], 0.6), Math.min(0.8, 0.85 * burnt));
  const bare = ease(0.58, 0.76, n * 0.6 + fine * 0.4 + 0.16 * (1 - t)) * age;
  c = mixCol(c, shade(WOOD.grey, 0.62), 0.85 * bare);
  const splash = Math.max(0, 1 - up / (0.6 + 1.1 * n));
  c = mixCol(c, shade(DUST, 0.7), 0.8 * Math.pow(splash, 1.5));
  return shade(c, (0.93 + 0.1 * t) * (1 - 0.16 * splash) * (1 - 0.14 * ease(0.94, 1, t)));
}

/** Half the width of the wall at a height. */
function halfAt(s: WallSpec, y: number): number {
  if (y <= s.y1 + 1e-4 || !s.crown) return s.w / 2;
  if (s.crown === 'stepped') return (s.w / 2) * STEP;
  return Math.max(0, (s.w / 2) * (1 - (y - s.y1) / s.rise!));
}

/** The top of a gambrel wall at x. */
function gambrelAt(s: WallSpec, x: number): number {
  const [kx, ky] = s.knee!;
  const a = Math.abs(x);
  const half = s.w / 2;
  return s.y1 + (a >= kx ? (Math.max(0, half - a) / (half - kx)) * ky : ky + ((kx - a) / kx) * (s.rise! - ky));
}

/** One wall, boarded round its holes. */
export function wall(m: MeshBuilder, s: WallSpec): void {
  const rng = new Rng(s.seed * 733 + 19);
  // the sheathing behind the boards: closes the laps, so no light leaks through a wall into its shadow
  const dk = shade(s.col, 0.36);
  const xs = [-s.w / 2, ...s.holes.flatMap((h) => [h.x0, h.x1]), s.w / 2].sort((a, b) => a - b);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i]!;
    const b = xs[i + 1]!;
    if (b - a < 0.004) continue;
    const mid = (a + b) / 2;
    for (const [p, q] of spans(s.y0, s.y1, s.holes.filter((h) => h.x0 < mid && h.x1 > mid).map((h) => [h.y0, h.y1]))) pane(m, a, b, p, q, 0, dk);
  }
  if (s.crown === 'peak') face(m, [[-s.w / 2, s.y1, 0], [s.w / 2, s.y1, 0], [0, s.y1 + s.rise!, 0]], dk);
  else if (s.crown === 'stepped') pane(m, -halfAt(s, s.y1 + 1), halfAt(s, s.y1 + 1), s.y1, s.y1 + s.rise!, 0, dk);
  else if (s.crown === 'gambrel') {
    const ks = [...xs, -s.knee![0], 0, s.knee![0]].sort((a, b) => a - b);
    for (let i = 0; i < ks.length - 1; i++) {
      const a = ks[i]!;
      const b = ks[i + 1]!;
      if (b - a < 0.004) continue;
      const mid = (a + b) / 2;
      const ta = gambrelAt(s, a);
      const tb = gambrelAt(s, b);
      for (const [p, q] of spans(s.y1, Math.max(ta, tb), s.holes.filter((h) => h.x0 < mid && h.x1 > mid).map((h) => [h.y0, h.y1]))) quad(m, [a, p, 0], [b, p, 0], [b, Math.max(p, Math.min(q, tb)), 0], [a, Math.max(p, Math.min(q, ta)), 0], dk);
    }
  }
  if (s.style === 'clap') clap(m, s, rng);
  else batten(m, s, rng);
}

/**
 * Where the paint has let go of one lapped board, down to the grey wood: a ragged streak along its lower edge as a rule,
 * far longer than high, and the chips that went with it. `ya`, `h` the board; `zp`, `zq` how far it stands out at its foot
 * and its head.
 */
function flake(m: MeshBuilder, x: number, ya: number, h: number, zp: number, zq: number, seed: number, wear: number, bare?: Col): void {
  const r = (k: number): number => hash1(seed * 9.1 + k * 4.7);
  const wood = shade(bare ?? mixCol(WOOD.grey, WOOD.tan, 0.3 * r(6)), 0.36 + 0.2 * r(7));
  const at = (u: number, t: number, off = 0.0022): V3 => [x + u, ya + h * Math.min(0.97, Math.max(0.012, t)), lerp(zp, zq, t) + off];
  const streak = (x0: number, L: number, low: number, tall: number, k0: number): void => {
    const n = Math.max(3, Math.min(12, Math.round(L / 0.042)));
    let u = x0;
    let top = low + tall * 0.12;
    let foot = low;
    for (let k = 0; k < n; k++) {
      const v = u + (L / n) * (0.6 + 0.8 * r(k0 + k));
      const end = k === n - 1;
      const t = low + tall * (end ? 0.12 : 0.3 + 0.7 * r(k0 + 20 + k) * r(k0 + 80 + (k >> 1)));
      const f = low < 0.03 ? low : low + tall * (end ? 0.05 : 0.3 * r(k0 + 40 + k) - 0.15);
      const c = shade(wood, 0.88 + 0.26 * r(k0 + 60 + k));
      quad(m, at(u, foot), at(v, f), at(v, t), at(u, top), shade(c, 1.16), shade(c, 1.16), c, c);
      [u, top, foot] = [v, t, f];
    }
  };
  const L = 0.12 + 0.6 * r(1) * r(2) * (0.5 + wear);
  const low = r(3) < 0.7 ? 0.012 : 0.1 + 0.6 * r(4);
  streak(-L / 2, L, low, 0.14 + 0.44 * r(5) * r(8), 100);
  // the chips round it
  for (let k = 0; k < Math.floor(3 * r(9)); k++) {
    const u = (r(200 + k) - 0.5) * (L + 0.3);
    const t = 0.1 + 0.75 * r(210 + k);
    const w = 0.012 + 0.034 * r(220 + k);
    const q = 0.03 + 0.05 * r(230 + k);
    quad(m, at(u - w, t), at(u + w * 0.7, t - q * 0.4), at(u + w, t + q * 0.5), at(u - w * 0.3, t + q), wood);
  }
}

/**
 * Clapboard: horizontal boards, each leaning out to its lower edge and lapping
 * the one below, so every course throws a line of shade. Boards are cut to
 * length; now and then one has let go of its nail and hangs at one end.
 */
function clap(m: MeshBuilder, s: WallSpec, rng: Rng): void {
  const lap = s.inside ? 0.016 : 0.034;
  m.grainPush(1, 1, 0, 0);
  const run = (y0: number, y1: number, holes: readonly Hole[]): void => {
    const n = Math.max(1, Math.round((y1 - y0) / (s.rough ? 0.34 : 0.235)));
    const h = (y1 - y0) / n;
    for (let i = 0; i < n; i++) {
      const ya = y0 + i * h;
      const yb = ya + h;
      const ha = halfAt(s, ya + 1e-3);
      const hb = halfAt(s, yb - 1e-3);
      const near = holes.filter((o) => o.y0 < yb - 0.002 && o.y1 > ya + 0.002);
      const cuts = [ya, ...near.flatMap((o) => [o.y0, o.y1]).filter((y) => y > ya + 0.004 && y < yb - 0.004), yb].sort((p, q) => p - q);
      let a = -ha;
      while (a < ha - 0.01) {
        let b = a + 2.3 + rng.next() * 3;
        if (b > ha - 0.9) b = ha;
        const odd = s.inside ? 0.5 : rng.next();
        const tone = odd > 0.95 ? 1.05 : odd < 0.07 ? 0.72 : s.inside ? 0.95 + rng.next() * 0.1 : 0.9 + rng.next() * 0.2;
        // (a new board, but painted with the rest: in bare tan one stopped dead in the middle of the bank's blue side)
        const c0 = odd > 0.95 ? mixCol(s.col, WOOD.tan, 0.14) : s.col;
        const slip = !s.inside && rng.next() < 0.06 && !near.length && a > -ha + 0.1 && b < ha - 0.1 ? 0.03 + 0.05 * rng.next() : 0;
        const sideL = rng.next() < 0.5;
        const first = a;
        const last = b;
        for (let k = 0; k < cuts.length - 1; k++) {
          const p = cuts[k]!;
          const q = cuts[k + 1]!;
          const tp = (p - ya) / h;
          const tq = (q - ya) / h;
          const block = near.filter((o) => o.y0 < q - 0.002 && o.y1 > p + 0.002).map((o): [number, number] => [o.x0, o.x1]);
          for (const [u, v] of spans(first, last, block)) {
            const uq = u === -ha ? -lerp(ha, hb, tq) : Math.max(u, -lerp(ha, hb, tq));
            const vq = v === ha ? lerp(ha, hb, tq) : Math.min(v, lerp(ha, hb, tq));
            const zp = lerp(lap, 0.004, tp) + slip * 0.35;
            const zq = lerp(lap, 0.004, tq) + slip * 0.35;
            // (indoors the boards lie nearly flush: a thin line at each joint, not a course of shade)
            const lo = tone * lerp(1.06, s.inside ? 0.9 : 0.62, tp);
            const hi = tone * lerp(1.06, s.inside ? 0.9 : 0.62, tq);
            const dl = slip && sideL ? slip : 0;
            const dr = slip && !sideL ? slip : 0;
            quad(m, [u, p - dl, zp], [v, p - dr, zp], [vq, q - dr, zq], [uq, q - dl, zq], shade(paint(c0, u, p, s), lo), shade(paint(c0, v, p, s), lo), shade(paint(c0, vq, q, s), hi), shade(paint(c0, uq, q, s), hi), s.inside ? 0.28 : 0);
            if (!s.flakes || s.inside || cuts.length > 2 || vq - uq < 0.5) continue;
            const t = (ya - s.y0) / Math.max(0.1, s.y1 - s.y0);
            const many = s.flakes * (vq - uq) * (0.35 + 0.75 * (1 - t) ** 2) * (0.3 + 1.4 * noise(u * 0.7 + s.seed * 3.1, ya * 1.3 + s.seed));
            for (let f = 0; f < Math.floor(many + hash1(s.seed * 3 + i * 7.7 + u)); f++) {
              const key = s.seed * 17 + i * 5.3 + u * 2.9 + f * 11.7;
              flake(m, lerp(uq + 0.28, vq - 0.28, hash1(key)), ya, h, zp, zq, key, s.flakes);
            }
          }
        }
        a = b;
      }
    }
  };
  run(s.y0, s.y1, s.holes);
  if (s.crown) run(s.y1, s.y1 + s.rise!, []);
  m.grainPop();
}

/** Board and batten: wide upright boards, a narrow strip over every joint. */
function batten(m: MeshBuilder, spec: WallSpec, rng: Rng): void {
  // (it holds its paint better than lapped boards: worn as they are, one stretch of a red wall was pink beside the next)
  const s = { ...spec, age: (spec.age ?? 0.6) * 0.55 };
  const topAt = (x: number): number => {
    if (!s.crown) return s.y1;
    if (s.crown === 'gambrel') return gambrelAt(s, x);
    if (s.crown === 'stepped') return Math.abs(x) < halfAt(s, s.y1 + 1) - 1e-3 ? s.y1 + s.rise! : s.y1;
    return s.y1 + s.rise! * Math.max(0, 1 - Math.abs(x) / (s.w / 2));
  };
  m.grainPush(1, 0, 1, 0);
  const n = Math.max(1, Math.round(s.w / (s.rough ? 0.6 : 0.42)));
  const bw = s.w / n;
  const marks = [...s.holes.flatMap((h) => [h.x0, h.x1]), ...(s.crown === 'stepped' ? [-halfAt(s, s.y1 + 1), halfAt(s, s.y1 + 1)] : s.crown === 'gambrel' ? [-s.knee![0], 0, s.knee![0]] : [])];
  for (let i = 0; i < n; i++) {
    const a = -s.w / 2 + i * bw;
    const b = a + bw;
    // Weather takes a wall in stretches, not board by board: three or four together have one tone and
    // one wear, and each is only a shade off its neighbours. (Every board on its own dice, the
    // saloon's long side stood in stripes of bright pink and dark red.)
    const g = Math.floor((i + 0.8 * hash1(s.seed * 5 + (i >> 2))) / 3.5);
    const odd = s.inside ? 0.5 : rng.next();
    const tone = (s.inside ? 0.97 : 0.92 + 0.13 * hash1(s.seed * 61 + g * 17)) * (odd < 0.06 ? 0.86 : 0.97 + rng.next() * 0.06);
    const c0 = odd > 0.95 ? mixCol(s.col, WOOD.tan, 0.14) : s.col;
    const wear = (x: number): number => (Math.min(n, g * 3.5 + 1.75) / n - 0.5) * s.w + (x - ((a + b) / 2)) * 0.3;
    const foot = s.y0 - rng.next() * (s.inside ? 0 : 0.05);
    const cut = [a, ...marks.filter((x) => x > a + 0.004 && x < b - 0.004), b].sort((p, q) => p - q);
    for (let k = 0; k < cut.length - 1; k++) {
      const u = cut[k]!;
      const v = cut[k + 1]!;
      const mid = (u + v) / 2;
      const inset = s.crown === 'stepped' ? topAt(mid) : 0;
      const tu = inset || topAt(u);
      const tv = inset || topAt(v);
      const free = spans(foot, Math.max(tu, tv), s.holes.filter((h) => h.x0 < mid && h.x1 > mid).map((h) => [h.y0, h.y1]));
      for (const [p, q] of free) {
        const split = p < s.y0 + 0.5 && q > s.y0 + 1.6 && !s.rough && !s.inside ? [p, s.y0 + 0.9, q] : [p, q];
        for (let j = 0; j < split.length - 1; j++) {
          const e = split[j]!;
          const f = split[j + 1]!;
          const fu = Math.min(f, tu);
          const fv = Math.min(f, tv);
          quad(m, [u, e, 0.006], [v, e, 0.006], [v, fv, 0.006], [u, fu, 0.006], shade(paint(c0, wear(u), e, s), tone), shade(paint(c0, wear(v), e, s), tone), shade(paint(c0, wear(v), fv, s), tone), shade(paint(c0, wear(u), fu, s), tone), s.inside ? 0.28 : 0);
        }
      }
    }
    // paint gone in long flakes up the board, most of it low down where the street's dirt is thrown; none across an opening
    if (s.flakes && !s.inside && !s.holes.some((h) => h.x0 < b + 0.05 && h.x1 > a - 0.05)) {
      const many = s.flakes * (1.6 + 3.4 * noise(a * 0.7 + s.seed * 3.1, s.seed));
      // (grey wood by a red wall read as green paint: this has some of the wall's colour still in its grain)
      const wood = shade(mixCol(mixCol(WOOD.tan, WOOD.grey, 0.3), s.col, 0.22), 1.25);
      for (let f = 0; f < Math.floor(many + hash1(s.seed * 3 + i * 7.7)); f++) {
        const key = s.seed * 17 + i * 5.3 + f * 11.7;
        const y = s.y0 + 0.36 + Math.min(2.6, s.y1 - s.y0 - 0.8) * hash1(key) ** 1.7;
        m.push().translate(b - 0.03, y, 0).rotate(0, 0, Math.PI / 2);
        flake(m, 0, 0, bw - 0.06, 0.006, 0.006, key, s.flakes, wood);
        m.pop();
      }
      // a wall taller than a board is long: each board is two, and they meet where they were cut
      if (s.y1 - s.y0 > 4.4) {
        const y = s.y0 + 2.3 + 1.5 * hash1(s.seed * 7.3 + i * 3.1);
        quad(m, [a + 0.03, y, 0.0085], [b - 0.03, y, 0.0085], [b - 0.03, y + 0.014, 0.0085], [a + 0.03, y + 0.014, 0.0085], shade(s.col, 0.2));
        quad(m, [a + 0.03, y + 0.014, 0.0085], [b - 0.03, y + 0.014, 0.0085], [b - 0.03, y + 0.05, 0.0085], [a + 0.03, y + 0.05, 0.0085], shade(s.col, 1.25), shade(s.col, 1.25), shade(s.col, 0.95), shade(s.col, 0.95));
      }
    }
    if (i === 0) continue;
    // the strip over the joint: a low ridge, lit on one side and shaded on the other
    const k = 0.84 + rng.next() * 0.14;
    const y1 = Math.min(topAt(a - 0.02), topAt(a + 0.02));
    for (const [p, q] of spans(s.y0, y1, s.holes.filter((h) => h.x0 < a + 0.03 && h.x1 > a - 0.03).map((h) => [h.y0, h.y1]))) {
      const lo = shade(paint(s.col, wear(a), p, s), k * tone);
      const hi = shade(paint(s.col, wear(a), q, s), k * tone);
      quad(m, [a - 0.036, p, 0.006], [a - 0.01, p, 0.042], [a - 0.01, q, 0.042], [a - 0.036, q, 0.006], shade(lo, 1.12), shade(lo, 1.12), shade(hi, 1.12), shade(hi, 1.12));
      quad(m, [a - 0.01, p, 0.042], [a + 0.036, p, 0.006], [a + 0.036, q, 0.006], [a - 0.01, q, 0.042], shade(lo, 0.78), shade(lo, 0.78), shade(hi, 0.78), shade(hi, 0.78));
      // nailed down its middle, with a run of rust under each head
      if (s.flakes && !s.inside) for (let y = p + 0.22 + 0.1 * hash1(i * 5.1); y < Math.min(q, s.y0 + 3.2); y += 0.62) {
        quad(m, [a - 0.02, y - 0.09, 0.0445], [a - 0.004, y - 0.09, 0.0445], [a, y, 0.0445], [a - 0.022, y, 0.0445], shade(mixCol(s.col, 0x5a2a18, 0.5), 0.8), shade(mixCol(s.col, 0x5a2a18, 0.5), 0.8), shade(0x4a2416, 0.8));
        quad(m, [a - 0.023, y, 0.0455], [a + 0.003, y, 0.0455], [a + 0.003, y + 0.024, 0.0455], [a - 0.023, y + 0.024, 0.0455], IRON_DARK);
      }
    }
  }
  m.grainPop();
}

/** A board nailed over a bad place in the wall, a little off the level. */
export function patch(m: MeshBuilder, x: number, y: number, w: number, tilt: number, seed: number, wall: Col): void {
  m.push().translate(x, y, 0.05).rotate(0, 0, tilt);
  const c = shade(mixCol(wall, mixCol(WOOD.tan, WOOD.grey, hash1(seed * 31)), 0.3), 0.72 + 0.14 * hash1(seed * 17 + 3));
  m.grainPush(1, 1, 0, 0);
  slab(m, 0, 0, 0, w, 0.17, 0.028, c, 'xXyYZ');
  m.grainPop();
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) pane(m, sx * (w / 2 - 0.07) - 0.011, sx * (w / 2 - 0.07) + 0.011, sy * 0.045 - 0.011, sy * 0.045 + 0.011, 0.0155, IRON_DARK);
  m.pop();
}

// ------------------------------------------------------------------ windows

/** How lamplight comes through cloth: the glass's glow, taken toward the cloth's colour. */
function through(glass: Col, cloth: number, k: number): [number, number, number] {
  const g = shade(glass, 1);
  const c = shade(cloth, 1);
  const top = Math.max(c[0], c[1], c[2], 0.001);
  const t = (i: 0 | 1 | 2) => g[i] * k * (0.45 + (0.55 * c[i]) / top);
  return [t(0), t(1), t(2)];
}
const CLOTHS = [0xa8483a, 0xd8c8a0, 0x5a7a5c, 0xc8b890, 0x6a6a8c, 0xb89a5a];

/** Width of the boards round a window or door. */
export const CASING = 0.115;
/** How far those boards stand off the wall, and how far back the glass is set. */
const PROUD = 0.062;
const BACK = -0.095;

/** Boards round a hole, standing proud of the wall, and the faces going back into it. */
export function casing(m: MeshBuilder, o: Hole, trim: Col, back: number, inner: Col, fin: Finish, sill: boolean): void {
  const { x0, x1, y0, y1 } = o;
  const f = CASING;
  const z = PROUD;
  m.grainPush(1, 0, 1, 0);
  pane(m, x0 - f, x0, y0, y1, z, shade(trim, 0.9), trim);
  pane(m, x1, x1 + f, y0, y1, z, shade(trim, 0.92), shade(trim, 1.02));
  quad(m, [x0 - f, y0, 0], [x0 - f, y0, z], [x0 - f, y1, z], [x0 - f, y1, 0], shade(trim, 0.8));
  quad(m, [x1 + f, y0, z], [x1 + f, y0, 0], [x1 + f, y1, 0], [x1 + f, y1, z], shade(trim, 0.84));
  // into the hole: in its own shade, catching the room's light at the back of a lit one
  const front = shade(trim, 0.72);
  quad(m, [x0, y0, z], [x0, y0, back], [x0, y1, back], [x0, y1, z], front, inner, inner, front);
  quad(m, [x1, y0, back], [x1, y0, z], [x1, y1, z], [x1, y1, back], inner, front, front, inner);
  m.grainPop();
  m.grainPush(1, 1, 0, 0);
  quad(m, [x0, y1, back], [x1, y1, back], [x1, y1, z], [x0, y1, z], shade(inner, 0.8), shade(inner, 0.8), shade(trim, 0.46), shade(trim, 0.46));
  // the head, and the cap that sheds the rain clear of it
  const w = x1 - x0;
  const xc = (x0 + x1) / 2;
  slab(m, xc, y1 + f * 0.6, z / 2 + 0.006, w + f * 2 + 0.05, f * 1.2, z + 0.012, trim, 'xXZ');
  slab(m, xc, y1 + f * 1.2 + 0.03, 0.085, w + f * 2 + 0.2, 0.06, 0.17, shade(trim, 1.04), 'xXyYZ');
  if (fin === 'scroll') {
    slab(m, xc, y1 + f * 1.2 + 0.085, 0.065, w + f * 2 + 0.1, 0.05, 0.13, shade(trim, 0.94), 'xXYZ');
    for (const s of [-1, 1]) slab(m, xc + s * (w / 2 + f / 2), y1 + 0.02, 0.09, f * 0.9, 0.2, 0.06, shade(trim, 0.98), 'xXyZ');
  }
  if (sill) {
    quad(m, [x0, y0, z], [x1, y0, z], [x1, y0 + 0.02, back], [x0, y0 + 0.02, back], shade(trim, 1.02), shade(trim, 1.02), inner, inner);
    slab(m, xc, y0 - 0.035, 0.08, w + f * 2 + 0.14, 0.07, 0.17, shade(trim, 1.08), 'xXyYZ');
    slab(m, xc, y0 - 0.12, 0.03, w + f * 1.6, 0.1, 0.05, shade(trim, 0.86), 'xXyZ');
  }
  m.grainPop();
}

/** What `fn` models is not drawn past `dist` metres (dress.ts `far`). */
export type Near = (dist: number, fn: () => void) => void;

export interface WindowSpec {
  x: number;
  /** Middle of the glass. */
  y: number;
  w: number;
  h: number;
  trim: Col;
  /** The lamplight in it, or null for a dark one. */
  glow: Col | null;
  finish: Finish;
  /** Shutters, in this colour. */
  shutter?: Col;
  /** Given, they are a pair that shuts (hinges.ts): wide enough to meet, both faces made, the sash behind them thrown up so a hand can reach. */
  hang?: (side: -1 | 1, pin: [x: number, z: number], hand: [x: number, y: number, z: number], build: () => void) => void;
  /** Nothing behind the glass is built but a blind part drawn (there is a real room there). */
  open?: boolean;
  /** The wall behind it is a thin one with a room's lining on its other face: what is seen in it is no deeper than that. */
  shallow?: boolean;
  seed: number;
}

export const holeOf = (o: { x: number; y: number; w: number; h: number; hang?: unknown }): Hole => ({ x0: o.x - o.w / 2, x1: o.x + o.w / 2, y0: o.y - o.h / 2, y1: o.y + o.h / 2, ...(o.hang ? { up: true } : {}) });

/** How far down the blind in an open window comes. */
export const blindFoot = (s: WindowSpec): number => s.y + s.h / 2 - s.h * (0.2 + 0.12 * hash1(s.seed * 47 + 11));

/**
 * A sash window in its hole: the boards round it proud of the wall, the two
 * sashes set back a hand, one behind the other. Behind a lit one is a shallow
 * room, so what is in it shifts as you walk by: a lamplit wall, the dark of the
 * furniture, somebody's shadow, a curtain close to the glass. A dark one holds
 * the sky.
 */
export function windowIn(m: MeshBuilder, s: WindowSpec, near: Near): void {
  const o = holeOf(s);
  const { x0, x1, y0, y1 } = o;
  const { x, w, h, trim } = s;
  const lit = s.glow !== null;
  const glass = s.glow ?? GLASS_DARK;
  const r = hash1(s.seed * 13 + 1);
  const r2 = hash1(s.seed * 29 + 5);
  const r3 = hash1(s.seed * 47 + 11);
  const inner = lit && !s.open ? mixCol(shade(trim, 0.5), shade(glass, 0.2), 0.6) : shade(trim, 0.42);
  casing(m, o, trim, BACK, inner, s.finish, true);
  if (s.open) {
    if (lit) {
      // a blind drawn a hand or two down, the lamps of the room in the cloth: this is what glows from down the street
      const yB = blindFoot(s);
      const cloth = CLOTHS[r2 < 0.5 ? 1 : 3]!;
      // (kept well under the frame's own brightness and redder: at 0.86 a sunlit blind and a yellow frame were one flat patch)
      const lo = mixCol(through(glass, cloth, 0.42), 0x9a4a2c, 0.3);
      pane(m, x0, x1, yB, y1, BACK - 0.012, lo, shade(lo, 0.46));
      pane(m, x0, x1, yB - 0.03, yB, BACK - 0.01, shade(trim, 0.22));
    }
    near(62, () => sashes(m, o, trim, false));
  }
  else if (lit) {
    room(m, o, glass, r, r2, r3, near);
    near(62, () => sashes(m, o, trim, true));
  } else {
    unlit(m, o, r, r2, r3, near, s.shallow ? 0.045 : 0.55);
    near(62, () => sashes(m, o, trim, false));
  }
  if (!s.shutter) return;
  const { hang, shutter: col } = s;
  if (hang) {
    // the pin stands out from the wall as far as it takes for a shut leaf to lie on the casing, clear of the head board
    const reach = w / 2 + CASING + 0.006;
    const sw = reach - 0.006;
    const [z0, t] = [PROUD * 0.6, 0.05];
    const pin = (0.078 + t + z0) / 2;
    const lh = h + 0.012;
    for (const sx of [-1, 1] as const) {
      hang(sx, [x + sx * reach, pin], [x + sx * (reach + sw - 0.04), s.y - 0.06, z0 + t / 2], () => {
        m.push().translate(x + sx * reach, y0 + 0.008, z0);
        const cx = sx * (sw / 2 + 0.004);
        shutter(m, cx, sw, lh, col);
        // its other face, for when it is shut: the same louvres, and the two straps that carry it on their pins
        m.push().translate(cx, 0, t).rotate(0, Math.PI, 0);
        shutter(m, 0, sw, lh, shade(col, 0.94), false);
        for (const y of [0.045, lh - 0.045]) slab(m, sx * 0.09, y, t + 0.005, sw - 0.18, 0.042, 0.01, IRON_DARK, 'xXyYZ', 0.35);
        m.pop();
        for (const y of [0.045, lh - 0.045]) slab(m, 0, y, pin - z0, 0.03, 0.09, 0.03, IRON_DARK, 'xXyYzZ', 0.35);
        m.pop();
      });
    }
    return;
  }
  for (const sx of [-1, 1] as const) {
    const sw = w * 0.46;
    // hung by its outer edge from the casing; one in five has dropped off its top hinge
    const drop = hash1(s.seed * 71 + sx) < 0.2 ? 0.055 * -sx : 0;
    m.push().translate(x + sx * (w / 2 + CASING), s.y - h / 2, PROUD * 0.6).rotate(0, 0, drop);
    shutter(m, sx * (sw / 2 + 0.012), sw, h + 0.04, s.shutter);
    m.pop();
  }
}

/** One louvred shutter, its foot at y = 0, its middle at x: the face that looks out, and (`edges`) its four edges. */
function shutter(m: MeshBuilder, cx: number, w: number, h: number, col: Col, edges = true): void {
  const t = 0.05;
  m.grainPush(1, 0, 1, 0);
  if (edges) slab(m, cx, h / 2, t / 2, w, h, t, shade(col, 0.9), 'xXyY');
  const st = 0.075;
  const xa = cx - w / 2;
  const xb = cx + w / 2;
  pane(m, xa, xa + st, 0, h, t, shade(col, 0.86), col);
  pane(m, xb - st, xb, 0, h, t, shade(col, 0.9), shade(col, 1.04));
  m.grainPop();
  m.grainPush(1, 1, 0, 0);
  for (const [ya, yb] of [[0, 0.09], [h * 0.48, h * 0.48 + 0.07], [h - 0.09, h]] as const) pane(m, xa + st, xb - st, ya, yb, t, shade(col, 0.96), shade(col, 1.04));
  // slats tipped to shed rain: each leans out to its foot, over the dark of the one below
  for (const [ya, yb] of [[0.09, h * 0.48], [h * 0.48 + 0.07, h - 0.09]] as const) {
    const n = Math.max(3, Math.round((yb - ya) / 0.09));
    const lh = (yb - ya) / n;
    for (let i = 0; i < n; i++) {
      const y = ya + i * lh;
      quad(m, [xa + st, y, t - 0.006], [xb - st, y, t - 0.006], [xb - st, y + lh, 0.012], [xa + st, y + lh, 0.012], shade(col, 1.06), shade(col, 1.06), shade(col, 0.4), shade(col, 0.4));
    }
  }
  m.grainPop();
}

/** Two sashes in a hole, the lower behind the upper, glazing bars across them. */
function sashes(m: MeshBuilder, o: Hole, trim: Col, lit: boolean): void {
  const { x0, x1, y0, y1 } = o;
  const x = (x0 + x1) / 2;
  const [low, high] = sashOf(o);
  const bar = lit ? mixCol(shade(trim, 0.2), shade(GLASS_LIT, 0.03), 0.35) : shade(trim, 0.5);
  const top = lit ? shade(bar, 1.5) : shade(trim, 0.62);
  const f = 0.052;
  const zu = BACK + 0.05;
  const zl = BACK + 0.015;
  for (const [[a, b], z] of [[low!, zl], [high!, zu]] as const) {
    pane(m, x0, x0 + f, a, b, z, bar);
    pane(m, x1 - f, x1, a, b, z, bar);
    pane(m, x0 + f, x1 - f, a, a + f * (z === zl ? 1.5 : 0.9), z, bar, top);
    pane(m, x0 + f, x1 - f, b - f * 0.9, b, z, bar);
    pane(m, x - 0.013, x + 0.013, a + f, b - f * 0.9, z - 0.008, bar);
    if (y1 - y0 > 1.1) pane(m, x0 + f, x1 - f, (a + b) / 2 - 0.012, (a + b) / 2 + 0.012, z - 0.006, bar);
  }
}

/**
 * Behind a window nobody has lit: a dim wall set well back, paler where the
 * window's own light falls on it, and against it the outline of a desk or of
 * shelves. A pane of one colour at the glass read as a painted panel.
 */
function unlit(m: MeshBuilder, o: Hole, r: number, r2: number, r3: number, near: Near, deep: number): void {
  const { x0, x1, y0, y1 } = o;
  const w = x1 - x0;
  const h = y1 - y0;
  const x = (x0 + x1) / 2;
  const zb = BACK - deep;
  const out = Math.min(1, deep / 0.55); // how far it spreads past the hole
  const [xa, xb, ya, yt] = [x0 - 0.25 * out, x1 + 0.25 * out, y0 - 0.1 * out, y1 + 0.15 * out];
  const c = (k: number): Col => shade(0x5c4a48, k);
  const s = r2 < 0.5 ? -1 : 1;
  const yW = y0 + h * 0.36;
  pane(m, xa, xb, ya, yW, zb, c(0.12), c(0.2));
  quad(m, [xa, yW, zb], [xb, yW, zb], [xb, yt, zb], [xa, yt, zb], c(s < 0 ? 0.72 : 0.36), c(s < 0 ? 0.36 : 0.72), c(s < 0 ? 0.2 : 0.4), c(s < 0 ? 0.4 : 0.2));
  if (r < 0.4) {
    // a blind, a third of the way down
    pane(m, x0, x1, y1 - h * (0.2 + 0.18 * r3), y1, BACK - 0.012, 0x6e6252, 0x4e453a);
  }
  near(42, () => {
    quad(m, [xa, ya, BACK], [xa, ya, zb], [xa, yt, zb], [xa, yt, BACK], c(0.1), c(0.12), c(0.3), c(0.16));
    quad(m, [xb, ya, zb], [xb, ya, BACK], [xb, yt, BACK], [xb, yt, zb], c(0.12), c(0.1), c(0.16), c(0.3));
    const z = zb + 0.012 + 0.148 * out;
    const ink = c(0.07);
    if (r3 < 0.55) {
      // a desk below the sash, papers and a lamp nobody has lit on it
      const y = y0 + h * 0.2;
      pane(m, x - w * 0.42, x + w * 0.42, ya, y, z, ink);
      pane(m, x - w * 0.46, x + w * 0.46, y, y + 0.035, z + 0.02, c(0.3));
      const lx = x + s * w * 0.2;
      pane(m, lx - 0.05, lx + 0.05, y + 0.035, y + 0.13, z, ink);
      quad(m, [lx - 0.11, y + 0.22, z], [lx + 0.11, y + 0.22, z], [lx + 0.05, y + 0.33, z], [lx - 0.05, y + 0.33, z], c(0.16));
      pane(m, x - s * w * 0.18 - 0.09, x - s * w * 0.18 + 0.09, y + 0.035, y + 0.08, z + 0.01, 0x8a7c66);
    } else {
      // two shelves with a few things on them
      for (let k = 0; k < 2; k++) {
        const y = y0 + h * (0.24 + 0.34 * k);
        pane(m, x - w * 0.5, x + w * 0.5, y - 0.03, y, z + 0.02, c(0.26));
        for (let i = 0; i < 4; i++) {
          const q = hash1(i * 13 + k * 7 + Math.round(r * 90));
          const px = x + w * (-0.38 + 0.25 * i) + 0.04 * q;
          pane(m, px - 0.035 - 0.04 * q, px + 0.035 + 0.04 * q, y, y + 0.11 + 0.14 * q, z, i % 3 ? ink : c(0.42));
        }
      }
    }
  });
}

/** The shallow lit room behind a window: five faces, and what stands and hangs in it. */
function room(m: MeshBuilder, o: Hole, glass: Col, r: number, r2: number, r3: number, near: Near): void {
  const { x0, x1, y0, y1 } = o;
  const w = x1 - x0;
  const h = y1 - y0;
  const x = (x0 + x1) / 2;
  const g = (k: number) => shade(glass, k);
  const zb = BACK - 0.62;
  const zg = BACK;
  const xa = x0 - 0.3;
  const xb = x1 + 0.3;
  const yt = y1 + 0.2;
  const ya = y0 - 0.1;
  const side = r2 < 0.5 ? -1 : 1; // which side of the room the lamp stands
  // (a wide fall from one side to the other: at 1.12 to 0.76 it was one orange panel)
  const kL = side < 0 ? 1.1 : 0.4;
  const kR = side < 0 ? 0.4 : 1.1;
  const yW = y0 + h * (0.3 + 0.1 * r3);
  // the back wall: panelled dark to the height of a chair, lamplit over that, brightest toward the lamp
  quad(m, [xa, ya, zb], [xb, ya, zb], [xb, yW, zb], [xa, yW, zb], g(0.14 * kL), g(0.14 * kR), g(0.34 * kR), g(0.34 * kL));
  quad(m, [xa, yW, zb], [xb, yW, zb], [xb, yt, zb], [xa, yt, zb], g(0.92 * kL), g(0.86 * kR), g(0.44 * kR), g(0.56 * kL));
  near(42, () => {
    // the sides, the ceiling and the floor
    quad(m, [xa, ya, zg], [xa, ya, zb], [xa, yt, zb], [xa, yt, zg], g(0.16), g(0.2 * kL), g(0.86 * kL), g(0.5));
    quad(m, [xb, ya, zb], [xb, ya, zg], [xb, yt, zg], [xb, yt, zb], g(0.2 * kR), g(0.16), g(0.5), g(0.86 * kR));
    quad(m, [xa, yt, zb], [xb, yt, zb], [xb, yt, zg], [xa, yt, zg], g(0.9), g(0.9), g(0.4), g(0.4));
    quad(m, [xa, ya, zg], [xb, ya, zg], [xb, ya, zb], [xa, ya, zb], g(0.12), g(0.12), g(0.2), g(0.2));
    const kind = r < 0.36 ? 0 : r < 0.6 ? 1 : 2;
    if (kind !== 1) {
      // the lamp on its table, a chimney of light over a dark font
      const lx = x + side * w * 0.24;
      const zl = zb + 0.2;
      const ly = yW + 0.02;
      pane(m, lx - 0.3, lx + 0.3, ya, ly, zl - 0.02, g(0.08), g(0.13));
      pane(m, lx - 0.05, lx + 0.05, ly, ly + 0.08, zl, g(0.1));
      pane(m, lx - 0.04, lx + 0.04, ly + 0.08, ly + 0.24, zl, g(1.9), g(1.5));
    }
    {
      // on the dark side a shelf, and what is on it against the wall
      const sx = x - side * w * 0.24;
      const ys = yW + h * 0.26;
      pane(m, sx - w * 0.24, sx + w * 0.24, ys - 0.035, ys, zb + 0.1, g(0.1));
      for (let i = 0; i < 3; i++) {
        const q = hash1(i * 17 + Math.round(r * 70));
        const px = sx + w * 0.15 * (i - 1);
        pane(m, px - 0.03 - 0.03 * q, px + 0.03 + 0.03 * q, ys, ys + 0.1 + 0.13 * q, zb + 0.09, g(0.14 + 0.1 * q));
      }
    }
    if (r3 > 0.62) {
      // somebody inside: head and shoulders, dark against the lamplit wall
      const px = x - side * w * 0.2;
      const zp = zb + 0.14;
      const k = Math.min(1, w / 1.2);
      const half = [[0.27, 0], [0.26, 0.1], [0.17, 0.18], [0.075, 0.21], [0.115, 0.29], [0.1, 0.38], [0, 0.43]] as const;
      const line = [...half, ...half.slice(0, -1).reverse().map(([a, b]) => [-a, b] as const)];
      face(m, line.map(([a, b]): V3 => [px + k * a, yW - 0.05 + b, zp]), line.map(([, b]) => g(0.2 + 0.2 * b)));
    }
    const cloth = CLOTHS[Math.floor(r2 * 5.99)]!;
    const zc = zg - 0.02;
    if (kind === 0) {
      // drapes, tied back, in two folds each
      const c = (k: number) => through(glass, cloth, 0.6 * k);
      const yT = y0 + h * 0.4;
      for (const sx of [-1, 1]) {
        const xo = sx < 0 ? x0 : x1;
        const p = (f: number, yy: number, k: number, dz = 0) => m.vert(xo - sx * w * f, yy, zc - dz, c(k), 0);
        const A = p(0, y1, 0.8);
        const A2 = p(0.15, y1, 1.2, 0.03);
        const B = p(0.31, y1, 0.9);
        const C0 = p(0, yT, 0.7);
        const C = p(0.1, yT, 1, 0.02);
        const E = p(0, y0, 0.5);
        const D = p(0.16, y0, 0.64);
        if (sx < 0) m.tri(A, C0, A2).tri(C0, C, A2).tri(A2, C, B).tri(C0, E, C).tri(E, D, C);
        else m.tri(A, A2, C0).tri(C0, A2, C).tri(A2, B, C).tri(C0, C, E).tri(E, C, D);
      }
    } else if (kind === 1) {
      // a blind, part drawn: the lamp behind it is a glow on the cloth
      const yB = y0 + h * (0.42 + 0.3 * r3);
      pane(m, x0, x1, yB, y1, zc, through(glass, 0xd8c8a0, 0.8), through(glass, 0xd8c8a0, 0.56));
      pane(m, x0, x1, yB - 0.03, yB, zc + 0.004, g(0.24));
    } else {
      // a half curtain gathered on a rod across the lower sash
      const yC = y0 + h * 0.5;
      const n = 6;
      for (let i = 0; i < n; i++) {
        const a = lerp(x0, x1, i / n);
        const b = lerp(x0, x1, (i + 1) / n);
        const dz = i % 2 ? 0.02 : 0;
        const k = i % 2 ? 1.1 : 0.72;
        quad(m, [a, y0, zc - dz], [b, y0, zc - 0.02 + dz], [b, yC, zc - 0.02 + dz], [a, yC, zc - dz], through(glass, cloth, 0.34 * k), through(glass, cloth, 0.34 * k), through(glass, cloth, 0.62 * k), through(glass, cloth, 0.62 * k));
      }
    }
  });
}

// ------------------------------------------------------------------ doors

export type DoorKind = 'single' | 'shop' | 'batwing' | 'double' | 'barn' | 'none';

/** The size of a door's hole, by its kind (without the light over it). */
export const DOOR: Record<DoorKind, { w: number; h: number; over: number }> = {
  single: { w: 1.05, h: 2.2, over: 0.36 },
  // the single door of a place people walk into: a hand wider
  shop: { w: 1.3, h: 2.2, over: 0.36 },
  double: { w: 1.8, h: 2.2, over: 0.36 },
  batwing: { w: 1.6, h: 2.3, over: 0 },
  barn: { w: 3.0, h: 2.7, over: 0 },
  none: { w: 0, h: 0, over: 0 },
};

/** The hole a door at x, its sill at y, needs. `over`: with a light over it. */
export function doorHole(kind: DoorKind, x: number, y: number, over = true, size?: { w: number; h: number }): Hole {
  const d = { ...DOOR[kind], ...size };
  return { x0: x - d.w / 2, x1: x + d.w / 2, y0: y, y1: y + d.h + (over ? d.over : 0) };
}

/** A panelled leaf between xa and xb: stiles and rails, and panels sunk in them with bevels that take the light. With `light`, the top is glass. */
function leaf(m: MeshBuilder, xa: number, xb: number, y0: number, h: number, z: number, col: Col, knob: -1 | 1, light: Col | null): void {
  const st = 0.1;
  const y1 = y0 + h;
  const rails = [0, 0.2, 0.98, 1.12, h - 0.12, h];
  m.grainPush(1, 0, 1, 0);
  pane(m, xa, xa + st, y0, y1, z, shade(mixCol(col, DUST, 0.25), 0.8), col);
  pane(m, xb - st, xb, y0, y1, z, shade(mixCol(col, DUST, 0.25), 0.84), shade(col, 1.04));
  m.grainPop();
  m.grainPush(1, 1, 0, 0);
  for (const i of [0, 2, 4]) pane(m, xa + st, xb - st, y0 + rails[i]!, y0 + rails[i + 1]!, z, shade(i ? col : mixCol(col, DUST, 0.3), i ? 0.98 : 0.8), col);
  m.grainPop();
  const sunk = (ya: number, yb: number): void => {
    const a = xa + st;
    const b = xb - st;
    const e = 0.055;
    const zi = z - 0.022;
    quad(m, [a, ya, z], [b, ya, z], [b - e, ya + e, zi], [a + e, ya + e, zi], shade(col, 1.16), shade(col, 1.16), shade(col, 1), shade(col, 1));
    quad(m, [a + e, yb - e, zi], [b - e, yb - e, zi], [b, yb, z], [a, yb, z], shade(col, 0.6), shade(col, 0.6), shade(col, 0.46), shade(col, 0.46));
    quad(m, [a, ya, z], [a + e, ya + e, zi], [a + e, yb - e, zi], [a, yb, z], shade(col, 0.7));
    quad(m, [b - e, ya + e, zi], [b, ya, z], [b, yb, z], [b - e, yb - e, zi], shade(col, 1.04));
    m.grainPush(1, 0, 1, 0);
    pane(m, a + e, b - e, ya + e, yb - e, zi, shade(col, 0.86), shade(col, 0.94));
    m.grainPop();
  };
  sunk(y0 + rails[1]!, y0 + rails[2]!);
  const ga = y0 + rails[3]!;
  const gb = y0 + rails[4]!;
  if (light) {
    const lit = light !== GLASS_DARK;
    pane(m, xa + st, xb - st, ga, gb, z - 0.03, shade(light, lit ? 0.4 : 0.7), shade(light, lit ? 0.92 : 1.2), lit ? 0 : 0.8);
    const xm = (xa + xb) / 2;
    pane(m, xm - 0.012, xm + 0.012, ga, gb, z - 0.012, shade(col, lit ? 0.3 : 0.6));
    pane(m, xa + st, xb - st, (ga + gb) / 2 - 0.012, (ga + gb) / 2 + 0.012, z - 0.012, shade(col, lit ? 0.3 : 0.6));
  } else sunk(ga, gb);
  const kx = knob > 0 ? xb - st / 2 : xa + st / 2;
  slab(m, kx, y0 + 1.04, z + 0.008, 0.05, 0.2, 0.016, 0x7a5c28, 'xXyYZ', 0.6);
  slab(m, kx, y0 + 1.06, z + 0.04, 0.05, 0.05, 0.055, 0xb08a3c, 'xXyYZ', 0.8);
}

/** A pair of swinging half doors hung in a hole `w` wide, their foot at y, each standing a little open its own way, or both pushed in by `open`; both faces are drawn. */
export function batwings(m: MeshBuilder, x: number, y: number, z: number, w: number, col: Col, open?: number): void {
  const lw = w / 2 - 0.03;
  // the top edge, hinge to meeting stile: high at the jamb, dipping, up again to a rounded shoulder
  const top = [1.2, 1.16, 1.02, 1.0, 1.1, 1.12];
  for (const sx of [-1, 1] as const) {
    m.push().translate(x + sx * (w / 2 - 0.02), y + 0.42, z).rotate(0, open !== undefined ? -sx * open : sx < 0 ? 0.34 : 0.2, 0);
    for (const turn of [false, true]) {
      m.push();
      if (turn) m.rotate(0, Math.PI, 0);
      // u runs from the hinge; on this face it goes to +x or to -x
      const dir = (sx < 0 ? 1 : -1) * (turn ? -1 : 1);
      const X = (u: number): number => dir * u * lw;
      const q = (u0: number, u1: number, ya: number, yb: number, yc: number, yd: number, zz: number, lo: Col, hi: Col): void => {
        // corners at (u0, ya) (u1, yb) (u1, yc) (u0, yd)
        if (dir > 0) quad(m, [X(u0), ya, zz], [X(u1), yb, zz], [X(u1), yc, zz], [X(u0), yd, zz], lo, lo, hi, hi);
        else quad(m, [X(u1), yb, zz], [X(u0), ya, zz], [X(u0), yd, zz], [X(u1), yc, zz], lo, lo, hi, hi);
      };
      const f = 0.021;
      m.grainPush(1, 0, 1, 0);
      q(0, 0.14, 0, 0, top[0]!, top[0]!, f, shade(col, 0.84), col);
      q(0.86, 1, 0, 0, top[5]!, top[4]!, f, shade(col, 0.84), shade(col, 1.04));
      m.grainPop();
      m.grainPush(1, 1, 0, 0);
      q(0.14, 0.86, 0, 0, 0.12, 0.12, f, shade(col, 0.86), col);
      for (let i = 0; i < 4; i++) q(0.14 + 0.18 * i, 0.14 + 0.18 * (i + 1), 0.8, 0.8, top[i + 1]!, top[i]! - (i ? 0 : 0.02), f, shade(col, 0.9), shade(col, 1.06));
      const n = 8;
      for (let i = 0; i < n; i++) q(0.14, 0.86, 0.12 + (0.68 * i) / n, 0.12 + (0.68 * i) / n, 0.12 + (0.68 * (i + 1)) / n, 0.12 + (0.68 * (i + 1)) / n, f - 0.012, shade(col, 1.0), shade(col, 0.42));
      m.grainPop();
      m.pop();
    }
    for (const yy of [0.12, 0.98]) slab(m, 0, yy, 0, 0.05, 0.12, 0.07, IRON_DARK, 'xXyYzZ', 0.4);
    m.pop();
  }
}

export interface DoorSpec {
  kind: DoorKind;
  x: number;
  y: number;
  trim: Col;
  /** The paint of the leaves. */
  col: Col;
  /** What the glass in it shows: lamplight, or the dark. */
  glow: Col | null;
  finish: Finish;
  over?: boolean;
  /** No leaves and no light over it: a way into a real room. */
  open?: boolean;
  /** A door of a size of its own (a barn's great one). */
  size?: { w: number; h: number };
}

/** A door in its hole. */
export function doorIn(m: MeshBuilder, s: DoorSpec, near: Near): void {
  if (s.kind === 'none') return;
  const over = s.over !== false && DOOR[s.kind].over > 0;
  const o = doorHole(s.kind, s.x, s.y, over, s.size);
  const { x0, x1, y0, y1 } = o;
  const h = s.size?.h ?? DOOR[s.kind].h;
  const glass = s.glow ?? GLASS_DARK;
  const lit = s.glow !== null;
  const zd = -0.1;
  casing(m, o, s.trim, zd, shade(s.trim, 0.5), s.finish, false);
  // the sill, hollowed by boots
  m.grainPush(1, 1, 0, 0);
  slab(m, s.x, y0 + 0.012, -0.01, x1 - x0, 0.05, 0.22, shade(mixCol(WOOD.grey, DUST, 0.3), 1.05), 'YZ');
  m.grainPop();
  if (s.open) {
    if (over) {
      // the bar under the light over the door, and the bar up the middle of it
      slab(m, s.x, y0 + h + 0.03, zd + 0.03, x1 - x0, 0.06, 0.08, shade(s.trim, 0.8), 'yYzZ');
      slab(m, s.x, (y0 + h + 0.06 + y1) / 2, zd + 0.02, 0.026, y1 - y0 - h - 0.06, 0.02, shade(s.trim, 0.6), 'xXzZ');
    }
    return;
  }
  if (s.kind === 'batwing') {
    room(m, o, glass, 0.5, 0.3, 0.4, near);
    batwings(m, s.x, y0, -0.03, x1 - x0, s.col);
    return;
  }
  if (s.kind === 'barn') {
    // two sliding leaves hung from an iron rail: one stands open on the dark
    const w = x1 - x0;
    const back = shade(s.col, s.size ? 0.035 : 0.12);
    pane(m, x0, x1, y0, y1, -0.7, back, shade(back, 0.7));
    quad(m, [x0, y0, zd], [x0, y0, -0.7], [x0, y1, -0.7], [x0, y1, zd], back);
    quad(m, [x1, y0, -0.7], [x1, y0, zd], [x1, y1, zd], [x1, y1, -0.7], back);
    quad(m, [x0, y0, zd], [x1, y0, zd], [x1, y0, -0.7], [x0, y0, -0.7], shade(WOOD.grey, 0.5), shade(WOOD.grey, 0.5), back, back);
    // (and over it: without this whoever looked up into it saw the sky through the barn)
    quad(m, [x0, y1, -0.7], [x1, y1, -0.7], [x1, y1, zd], [x0, y1, zd], shade(back, 0.7));
    slab(m, s.x, y1 + 0.2, 0.2, w * 1.42, 0.06, 0.05, IRON_DARK, 'xXyYZ', 0.4);
    for (const sx of [-1, 1] as const) {
      const slide = sx > 0 ? 0.52 : 0.04;
      const lw = w / 2 + 0.06;
      const cx = s.x + sx * (lw / 2 + slide);
      const lh = y1 - y0 + 0.02;
      planks(m, [cx - lw / 2, y0 + 0.05, 0.14], [lw, 0, 0], [0, lh, 0], s.col, 7 + sx, { bw: 0.24, gap: 0.012, th: 0.05, k0: 0.72, k1: 1.04 });
      m.grainPush(1, 0, 1, 0);
      slab(m, cx, y0 + 0.05 + lh / 2, 0.11, lw, lh, 0.055, shade(s.col, 0.8), 'xXy');
      m.grainPop();
      const t = shade(s.trim, 0.96);
      for (const yy of [0.16, lh - 0.04]) slab(m, cx, y0 + yy, 0.158, lw - 0.02, 0.15, 0.034, t, 'xXyYZ');
      baulk(m, [cx - sx * (lw / 2 - 0.1), y0 + 0.24, 0.155], [cx + sx * (lw / 2 - 0.1), y0 + lh - 0.12, 0.155], 0.034, 0.14, t, { caps: 0, up: [sx * 0.8, -0.5, 0], seed: 3 });
      for (const kx of [-1, 1]) slab(m, cx + kx * (lw / 2 - 0.25), y1 + 0.14, 0.19, 0.06, 0.24, 0.03, IRON_DARK, 'xXyYZ', 0.4);
    }
    return;
  }
  const inside = shade(s.col, 0.9);
  if (s.kind === 'double') {
    leaf(m, x0, s.x - 0.004, y0 + 0.03, h - 0.03, zd, inside, 1, glass);
    leaf(m, s.x + 0.004, x1, y0 + 0.03, h - 0.03, zd, shade(inside, 0.96), -1, glass);
  } else leaf(m, x0, x1, y0 + 0.03, h - 0.03, zd, inside, 1, glass);
  if (over) {
    slab(m, s.x, y0 + h + 0.03, zd + 0.03, x1 - x0, 0.06, 0.08, shade(s.trim, 0.8), 'yYZ');
    pane(m, x0, x1, y0 + h + 0.06, y1, zd - 0.01, shade(glass, lit ? 0.62 : 0.7), shade(glass, lit ? 1 : 1.3), lit ? 0 : 0.8);
    pane(m, s.x - 0.012, s.x + 0.012, y0 + h + 0.06, y1, zd, shade(s.trim, lit ? 0.24 : 0.5));
  }
}

// ------------------------------------------------------------------ seen from inside

/** Bare panes behind a wall with holes in it, from z, the light in them going from `lo` at the floor to `hi`. */
export function sheath(m: MeshBuilder, w: number, y0: number, y1: number, holes: readonly Hole[], z: number, lo: Col, hi: Col): void {
  const xs = [-w / 2, ...holes.flatMap((h) => [h.x0, h.x1]), w / 2].sort((a, b) => a - b);
  const c = (y: number): Col => mixCol(lo, hi, Math.min(1, Math.max(0, (y - y0) / 1.7)));
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i]!;
    const b = xs[i + 1]!;
    if (b - a < 0.004) continue;
    const mid = (a + b) / 2;
    for (const [p, q] of spans(y0, y1, holes.filter((h) => h.x0 < mid && h.x1 > mid).map((h) => [h.y0, h.y1]))) pane(m, a, b, p, q, z, c(p), c(q));
  }
}

/**
 * The room's side of a hole, on the inner face of a wall `thick` deep: boards
 * round it, a sill to stand a pot on, the way back to the glass, and the inner
 * faces of the sashes, which are what throws their bars across the floor.
 */
export function casingIn(m: MeshBuilder, o: Hole, trim: Col, door: boolean, thick = 0.16): void {
  const { x0, x1, y0, y1 } = o;
  const f = 0.1;
  const z = 0.04;
  const back = -(thick + BACK);
  const w = x1 - x0;
  const xc = (x0 + x1) / 2;
  m.grainPush(1, 0, 1, 0);
  for (const s of [-1, 1]) slab(m, s < 0 ? x0 - f / 2 : x1 + f / 2, (y0 + y1) / 2, z / 2, f, y1 - y0, z, shade(trim, 1), 'xXZ', 0.12);
  quad(m, [x0, y0, z], [x0, y0, back], [x0, y1, back], [x0, y1, z], shade(trim, 0.9), shade(trim, 1), shade(trim, 1), shade(trim, 0.9));
  quad(m, [x1, y0, back], [x1, y0, z], [x1, y1, z], [x1, y1, back], shade(trim, 1), shade(trim, 0.9), shade(trim, 0.9), shade(trim, 1));
  m.grainPop();
  m.grainPush(1, 1, 0, 0);
  slab(m, xc, y1 + f / 2, z / 2 + 0.004, w + f * 2 + 0.04, f, z + 0.008, shade(trim, 1.04), 'xXyYZ', 0.12);
  quad(m, [x0, y1, back], [x1, y1, back], [x1, y1, z], [x0, y1, z], shade(trim, 0.6));
  if (!door) {
    quad(m, [x0, y0, z], [x1, y0, z], [x1, y0, back], [x0, y0, back], shade(trim, 1.1));
    slab(m, xc, y0 - 0.02, 0.05, w + f * 2 + 0.08, 0.04, 0.1, shade(trim, 1.12), 'xXyYZ', 0.15);
    slab(m, xc, y0 - 0.085, 0.016, w + f * 1.6, 0.09, 0.032, shade(trim, 0.9), 'xXyZ', 0.1);
  }
  m.grainPop();
  if (door) return;
  const { blind } = o;
  if (blind !== undefined) {
    pane(m, x0, x1, blind, y1, back + 0.03, 0xb8a47c, 0x8a7a5c);
    slab(m, xc, blind - 0.012, back + 0.03, w, 0.026, 0.02, shade(trim, 0.9), 'yYZ');
  }
  const [low, high] = sashOf(o);
  const bar = shade(trim, 0.7);
  const e = 0.052;
  for (const [[a, b], zz] of [[low!, back + 0.02], [high!, back - 0.02]] as const) {
    pane(m, x0, x0 + e, a, b, zz, bar);
    pane(m, x1 - e, x1, a, b, zz, bar);
    pane(m, x0 + e, x1 - e, a, a + e * 1.2, zz, bar);
    pane(m, x0 + e, x1 - e, b - e, b, zz, bar);
    pane(m, xc - 0.014, xc + 0.014, a + e, b - e, zz, bar);
    if (y1 - y0 > 1.1) pane(m, x0 + e, x1 - e, (a + b) / 2 - 0.013, (a + b) / 2 + 0.013, zz, bar);
  }
}

/** A leaf standing open into the room, hung at x (`side` -1 its left jamb, 1 its right, as the street sees it) and turned in by `ang`; both faces. */
export function openLeaf(m: MeshBuilder, x: number, y: number, w: number, side: -1 | 1, ang: number, col: Col): void {
  m.push().translate(x, 0, -0.13).rotate(0, -side * ang, 0);
  const a = side < 0 ? 0.01 : -w;
  const b = side < 0 ? w : -0.01;
  const h = DOOR.shop.h - 0.03;
  leaf(m, a, b, y + 0.03, h, 0.02, col, side < 0 ? 1 : -1, null);
  m.push().rotate(0, Math.PI, 0);
  leaf(m, -b, -a, y + 0.03, h, 0.02, col, side < 0 ? -1 : 1, null);
  m.pop();
  m.grainPush(1, 0, 1, 0);
  slab(m, (a + b) / 2, y + 0.03 + h / 2, 0, w - 0.01, h, 0.04, shade(col, 0.8), 'xXyY');
  m.grainPop();
  m.pop();
}

// ------------------------------------------------------------------ the top of a front

/** A cut bracket under a cornice, standing `d` off the wall at its head and dying into it `h` below. */
function corbel(m: MeshBuilder, x: number, y: number, z: number, d: number, h: number, col: Col, fin: Finish): void {
  const w = fin === 'scroll' ? 0.045 : 0.055;
  const ring: [number, number][] = fin === 'scroll' ? [[0, 0], [0, -h], [d * 0.3, -h * 0.94], [d * 0.42, -h * 0.55], [d * 0.92, -h * 0.36], [d, 0]] : [[0, 0], [0, -h], [d * 0.35, -h], [d, -h * 0.35], [d, 0]];
  const P = (i: number, sx: number): V3 => [x + sx * w, y + ring[i]![1], z + ring[i]![0]];
  const n = ring.length;
  const idx = Array.from({ length: n }, (_, i) => i);
  // (seen from its right side the ring, which runs down the wall and out, goes round clockwise)
  face(m, [0, ...idx.slice(1).reverse()].map((i) => P(i, 1)), shade(col, 0.94));
  face(m, idx.map((i) => P(i, -1)), shade(col, 0.88));
  for (let i = 1; i < n - 1; i++) quad(m, P(i, -1), P(i, 1), P(i + 1, 1), P(i + 1, -1), shade(col, i === n - 2 ? 1.06 : 0.72));
}

/**
 * A cornice along the head of a front from xa to xb, its top at y: a frieze
 * board, brackets, a soffit in shade, a sloping crown and a cap board. It
 * stands a good forearm off the wall, so it is a bar of light over a bar of
 * dark from the far end of the street.
 */
export function cornice(m: MeshBuilder, xa: number, xb: number, y: number, trim: Col, fin: Finish, ends = 3): void {
  const w = xb - xa;
  const xc = (xa + xb) / 2;
  const d = fin === 'scroll' ? 0.36 : 0.28;
  const z0 = 0.045;
  const ys = y - 0.2; // the soffit
  m.grainPush(1, 1, 0, 0);
  pane(m, xa, xb, ys - 0.34, ys, z0, shade(trim, 0.9), shade(trim, 0.62));
  slab(m, xc, ys - 0.36, z0 + 0.02, w + 0.04, 0.05, 0.05, shade(trim, 1.04), 'xXyYZ');
  quad(m, [xa - 0.06, ys, 0], [xb + 0.06, ys, 0], [xb + 0.06, ys, d], [xa - 0.06, ys, d], shade(trim, 0.42), shade(trim, 0.42), shade(trim, 0.6), shade(trim, 0.6));
  // the crown leans out from the soffit to the cap
  const cl = xa - 0.06;
  const cr = xb + 0.06;
  pane(m, cl, cr, ys, ys + 0.05, d, shade(trim, 0.92));
  quad(m, [cl, ys + 0.05, d], [cr, ys + 0.05, d], [cr + 0.05, y - 0.05, d + 0.07], [cl - 0.05, y - 0.05, d + 0.07], shade(trim, 0.8), shade(trim, 0.8), shade(trim, 0.96), shade(trim, 0.96));
  for (const s of [-1, 1]) {
    if (!(ends & (s < 0 ? 1 : 2))) continue;
    const x = s < 0 ? cl : cr;
    const q: V3[] = [[x, ys, 0], [x, ys, d], [x + s * 0.05, y - 0.05, d + 0.07], [x + s * 0.05, y - 0.05, 0]];
    if (s < 0) quad(m, q[0]!, q[1]!, q[2]!, q[3]!, shade(trim, 0.8));
    else quad(m, q[1]!, q[0]!, q[3]!, q[2]!, shade(trim, 0.86));
  }
  // the cap: a board that has taken all the weather
  const cap = mixCol(trim, WOOD.grey, 0.35);
  slab(m, xc, y - 0.02, (d + 0.1 - 0.24) / 2, cr - cl + 0.16, 0.06, d + 0.1 + 0.24, shade(cap, 1.06), 'xXyYzZ');
  m.grainPop();
  const n = Math.max(2, Math.round(w / (fin === 'scroll' ? 0.72 : 0.95)));
  for (let i = 0; i <= n; i++) corbel(m, xa + 0.07 + ((w - 0.14) * i) / n, ys, z0, d - 0.07, 0.29, shade(trim, 0.97), fin);
}

/** Boards up both slopes of a peaked front, with the dark of an overhang under them and a turned piece at the top. */
export function raking(m: MeshBuilder, w: number, y: number, rise: number, trim: Col, back: number): void {
  const len = Math.hypot(w / 2, rise);
  const ang = Math.atan2(rise, w / 2);
  const cap = mixCol(trim, WOOD.grey, 0.3);
  for (const s of [-1, 1] as const) {
    m.push().translate((s * w) / 4, y + rise / 2, 0).rotate(0, 0, -s * ang);
    m.grainPush(1, 1, 0, 0);
    slab(m, 0, 0.05, (0.22 + back) / 2, len + 0.22, 0.07, 0.22 - back, shade(cap, 1.04), 'xXyYzZ');
    slab(m, 0, -0.09, 0.06, len, 0.21, 0.1, trim, 'xXyZ');
    m.grainPop();
    m.pop();
  }
  baulk(m, [0, y + rise - 0.42, 0.1], [0, y + rise + 0.42, 0.1], 0.13, 0.13, trim, { caps: 2, arris: true, seed: 4 });
}

/**
 * The other side of a false front, which is where it says what it is: its
 * thickness at the ends and along the top, raw boards on girts behind, and the
 * props that hold it up against the wind, footed on the roof. Its boards start at
 * `from`: under the eave, or clear of the ceiling of a room.
 */
export function falseBack(m: MeshBuilder, s: { w: number; h: number; top: number; from: number; crown?: 'stepped' | 'peak'; rise: number; col: Col; roofY: (x: number) => number; seed: number }): void {
  const T = 0.18;
  const { w, h, top } = s;
  const raw = mixCol(WOOD.grey, WOOD.dark, 0.3);
  const rng = new Rng(s.seed * 83 + 1);
  const yb = s.from;
  m.push().translate(0, 0, -T).rotate(0, Math.PI, 0);
  planks(m, [-w / 2, yb, 0], [w, 0, 0], [0, top - yb, 0], raw, s.seed + 5, { bw: 0.34, gap: 0.014, th: 0.02, k0: 0.8, k1: 1.02 });
  m.grainPush(1, 0, 1, 0);
  if (s.crown === 'peak') face(m, [[-w / 2, top, 0], [w / 2, top, 0], [0, top + s.rise, 0]], shade(raw, 0.94));
  if (s.crown === 'stepped') pane(m, (-w / 2) * STEP, (w / 2) * STEP, top, top + s.rise, 0, shade(raw, 0.94), raw);
  m.grainPop();
  for (const y of [top - 0.22, (h + top) / 2 + 0.1]) slab(m, 0, y, 0.045, w - 0.1, 0.12, 0.09, shade(raw, 0.84), 'yYZ');
  const n = w > 10 ? 4 : 3;
  for (let i = 0; i < n; i++) {
    const x = (w - 1.6) * (i / (n - 1) - 0.5) + (rng.next() - 0.5) * 0.3;
    const out = 1.15 + 0.35 * rng.next();
    baulk(m, [x, top - 0.25, 0.06], [x, s.roofY(x) - 0.02, out], 0.075, 0.11, shade(raw, 0.8 + 0.3 * rng.next()), { caps: 0, seed: s.seed + i });
  }
  m.pop();
  // its two ends, over the eaves of the house behind
  m.grainPush(1, 0, 1, 0);
  const c = shade(s.col, 0.84);
  quad(m, [w / 2, yb, 0], [w / 2, yb, -T], [w / 2, top, -T], [w / 2, top, 0], c);
  quad(m, [-w / 2, yb, -T], [-w / 2, yb, 0], [-w / 2, top, 0], [-w / 2, top, -T], shade(c, 0.94));
  if (s.crown === 'stepped') {
    const x = (w / 2) * STEP;
    quad(m, [x, top, 0], [x, top, -T], [x, top + s.rise, -T], [x, top + s.rise, 0], c);
    quad(m, [-x, top, -T], [-x, top, 0], [-x, top + s.rise, 0], [-x, top + s.rise, -T], shade(c, 0.94));
  }
  m.grainPop();
}

// ------------------------------------------------------------------ eaves and foot

/**
 * The eave of the main roof in the frame of a side wall `len` long: rafter
 * ends out under the roof's edge, a board across their tips, and the board
 * that closes the head of the wall. `yw` is the roof's underside at the wall
 * and `ye` at its edge, `ov` out.
 */
export function eave(m: MeshBuilder, xa: number, xb: number, ov: number, yw: number, ye: number, trim: Col, seed: number, near: Near): void {
  const rng = new Rng(seed * 59 + 2);
  const n = Math.max(3, Math.round((xb - xa) / 0.9));
  const raw = mixCol(WOOD.raw, WOOD.dark, 0.4);
  near(55, () => {
    for (let i = 0; i <= n; i++) {
      const x = lerp(xa + 0.08, xb - 0.08, i / n);
      rafter(m, x, ov - 0.05, yw, ye + (yw - ye) * (0.05 / ov), 0.14, shade(raw, 0.8 + rng.next() * 0.3), shade(mixCol(endGrain(WOOD.raw), trim, 0.4), 0.8 + rng.next() * 0.3));
    }
  });
  m.grainPush(1, 1, 0, 0);
  // the boards over them, from below
  quad(m, [xa, yw, 0], [xb, yw, 0], [xb, ye, ov], [xa, ye, ov], shade(WOOD.raw, 0.42), shade(WOOD.raw, 0.42), shade(WOOD.raw, 0.66), shade(WOOD.raw, 0.66));
  // the edge, and the frieze under the rafters
  const e = mixCol(trim, WOOD.grey, 0.3);
  pane(m, xa, xb, ye - 0.03, ye + 0.075, ov, shade(e, 0.84), shade(e, 1.08));
  slab(m, (xa + xb) / 2, yw - 0.26, 0.05, xb - xa - 0.1, 0.17, 0.05, shade(trim, 0.86), 'yYZ');
  m.grainPop();
}

/** The closed foot of a house between its floor and the ground: boards set upright, dusty and uneven, no two alike. */
export function plinth(m: MeshBuilder, xa: number, xb: number, fl: number, lie: (x: number) => number, seed: number): void {
  const lo = Math.min(lie(xa), lie((xa + xb) / 2), lie(xb)) - 0.18;
  const n = Math.max(1, Math.round((xb - xa) / 1));
  const c0 = mixCol(WOOD.grey, WOOD.dark, 0.42);
  m.grainPush(1, 0, 1, 0);
  for (let i = 0; i < n; i++) {
    const a = lerp(xa, xb, i / n);
    const b = lerp(xa, xb, (i + 1) / n);
    const k = 0.78 + 0.4 * hash1(seed * 37 + i * 7);
    const c = shade(c0, k);
    quad(m, [a, lo, 0.035], [b, lo, 0.035], [b, fl, 0.035], [a, fl, 0.035], shade(mixCol(c, DUST, 0.85), 0.86), shade(mixCol(c, DUST, 0.85), 0.86), mixCol(c, DUST, 0.12), shade(mixCol(c, DUST, 0.12), 0.9));
  }
  m.grainPop();
  // a water table over them, that throws the drip clear
  m.grainPush(1, 1, 0, 0);
  slab(m, (xa + xb) / 2, fl + 0.05, 0.05, xb - xa + 0.06, 0.1, 0.09, shade(c0, 1.12), 'xXyYZ');
  m.grainPop();
}

/**
 * Dust the wind has banked against a wall from (ax, az) to (bx, bz), the wall
 * on the left hand going that way: deep in one place, gone in the next. It
 * takes the straight line out of where a house meets the ground.
 */
export function drift(m: MeshBuilder, ax: number, az: number, bx: number, bz: number, lie: Lie, seed: number, deep = 0.13): void {
  // (a hand deep at most: at 0.24 it stood knee high in places, a faceted heap against the jail)
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(2, Math.round(len / 0.7));
  const ux = (bx - ax) / len;
  const uz = (bz - az) / len;
  // out from the wall: to the right hand
  const ox = -uz;
  const oz = ux;
  const ring = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    const v = noise(t * len * 0.42 + seed * 5.3, seed * 1.7);
    const end = Math.min(1, Math.min(i, n - i) / 1.2);
    const h = deep * Math.pow(Math.max(0, v - 0.4) / 0.6, 1.2) * 1.5 * end;
    const r = 0.06 + h * (1.8 + 1.4 * noise(t * len * 0.7 + seed * 3.1, seed * 2.9));
    const at = (d: number, y: number): V3 => {
      const px = x + ox * d;
      const pz = z + oz * d;
      return [px, lie(px, pz) + y, pz];
    };
    return { w: at(-0.02, h), k: at(r * 0.42, h * 0.5), f: at(r, -0.02), h };
  });
  // (the street's own earth, with grit in it: darker and redder than that, each was a plate laid on the ground)
  const c = (y: number, k: number): Col => shade(0xa66c4e, k * (0.92 + 0.5 * y));
  m.grainPush(4);
  for (let i = 0; i < n; i++) {
    const p = ring[i]!;
    const q = ring[i + 1]!;
    if (p.h + q.h < 0.02) continue;
    const j = 0.94 + 0.12 * hash1(seed * 23 + i * 3);
    quad(m, p.k, q.k, q.w, p.w, c(p.h, 0.96 * j), c(q.h, 0.96 * j), c(q.h, 0.8 * j), c(p.h, 0.8 * j));
    quad(m, p.f, q.f, q.k, p.k, c(0, 0.98), c(0, 0.98), c(q.h, 1.02 * j), c(p.h, 1.02 * j));
  }
  m.grainPop();
}

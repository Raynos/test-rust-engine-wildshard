// The guards along the deadly drops (rails-data.ts), as things one sees. The
// collider of a guard is a thin wall a hip high from a to b (rails-logic.ts);
// its body stands on that line and stays inside 0.35 m of it, so what blocks
// is what is seen: boulders and slabs set end to end on a far rim, a mortised
// post-and-rail on decks and in the workings, boards on posts in a yard,
// rope through posts at the Hanging Houses. All of it goes into the dresser's
// cell meshes: no mesh, material or draw of its own.
import type * as THREE from 'three';
import { MeshBuilder, mixCol, rgb, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { Rng } from '../../core/noise.ts';
import { storey } from '../cull-logic.ts';
import { bandAt } from '../places/crag.ts';
import type { GROUPS_RAIL } from '../../../cuts/types.ts';
import type { Dresser } from '../dress.ts';
import { RAILS } from '../rails-data.ts';
import type { RailKind, RailSegment } from '../rails-data.ts';
import { HAND_RAILS } from '../rails-hand.ts';
import { clearOfDecks, UNBUILT } from '../rails-logic.ts';
import { baulk, quad, rope } from './joinery.ts';
import type { endGrain, V3 } from './joinery.ts';
import { bedColour, rock } from './nature.ts';

type RGB = [number, number, number];

/**
 * Guards whose collider stands where no body belongs: on the roof of the
 * wrecked coach on Perdition's coach road, and on top of two great boulders
 * by the Boot Hill road. Reported (docs/look/guards/README.md), not dressed.
 */
export const LEFT_BARE: ReadonlySet<string> = new Set<string>(['draw-96', 'draw-98', 'mission-67', 'mission-101']);

/**
 * Guards drawn as another kind than the scan gave them. Perdition has its own
 * pole rail along its street and down the coach road; the scan's guards run
 * on the lip a pace outside it, where a second rail would read as a mistake
 * and a line of rim rock does not.
 */
const DRAWN_AS: Readonly<Record<string, RailKind>> = Object.fromEntries(
  ['perdition-10', 'perdition-11', 'perdition-12', 'perdition-13', 'perdition-14', 'perdition-15', 'perdition-20', 'perdition-21', 'perdition-22', 'perdition-23', 'perdition-24', 'perdition-25', 'perdition-26', 'draw-101', 'draw-102', 'draw-105', 'draw-106', 'draw-113', 'draw-114'].map((id) => [id, 'rocks' as RailKind]),
);

/** Hand-set ropes tied between posts that stand already (the place's own rail, broken through): no posts of their own. */
const NO_POSTS: ReadonlySet<string> = new Set<string>(['hand-perdition-breach']);

/** The wood of a place: what its decks, stairs and frames are sawn from. */
const WOOD_OF: Record<string, Col> = {
  sorrow: 0x5e4030,
  draw: 0x5e4030,
  gulch: 0x5e4030,
  needles: 0x5e4030,
  perdition: 0x5c4a3a,
  hanging_houses: 0x7a5c3e,
  mission: 0x4f3826,
  boot_hill: 0x7a6a56,
  brasscap: 0x7c7264,
  telegraph_hill: 0x7c7264,
  lazy_k: 0x8c8172,
  high_rim: 0x7a6a56,
  mother_lode: 0x6e5438,
  underhalt: 0x6e5438,
  hollow: 0x6e5438,
};
const WOOD_ELSE: Col = 0x5e4030;
const HEMP: Col = 0xb39a6c;
/** Perdition's rails are weathered poles with whitewashed kerb stones (places/perdition.ts). */
const POLE: Col = 0x756c60;
const KERB: Col = 0xb9ad98;
/** Where the place's guards are of its own poles: the town on its ledge and its coach road down from the Draw. */
const poles = (s: RailSegment): boolean => s.place === 'perdition' || (s.place === 'draw' && s.a[2] > 222 && s.a[0] > 205 && s.a[1] < 135);
const ROCK_TAN = rgb(0xb07d5c);
const DUST_FLOOR = rgb(0xc59a88);

/**
 * How far off a guard's body is still drawn (dress.ts `far`): a stone under a
 * metre is two pixels at 300 m, and a rail's members less than one, so past
 * that from the camera its cell, or the far block it is in, leaves it out and
 * it costs nothing at all. (At 200 m the rails along the far rims seen from
 * High Rim went from the picture: kept to 300.)
 */
const FAR = 300;
/**
 * The stone of a rim that stands alone, put as instances of one block. The
 * dresser models the instances into the cell each stands in, as content not
 * drawn past FAR (dress.ts `bakeStill`).
 */
const STONE = 'guard_stone';
/** A guard this far (m) above or below everything else in its cell stands alone. */
const ALONE = 12;

/** How far apart posts stand at most (m). */
const BAY = 2.5;

interface Ctx {
  d: Dresser;
  m: MeshBuilder;
  s: RailSegment;
  /** The ends, in the builder's frame (the middle of the segment is its origin). */
  A: V3;
  B: V3;
  /** Level run of the segment and its direction and left-hand normal in plan. */
  run: number;
  ux: number;
  uz: number;
  nx: number;
  nz: number;
  /** This segment builds the post or the stone that stands on its a end, its b end. */
  ownA: boolean;
  ownB: boolean;
  /** The line stops at this end (nothing joins it). */
  endA: boolean;
  endB: boolean;
  rng: Rng;
  wood: Col;
  /** The middle of the segment in the world. */
  mid: V3;
  /** Its stones are instances of STONE, not built into the cell. */
  alone: boolean;
}

/** A point t along the line of the guard, at its feet. */
const on = (c: Ctx, t: number): V3 => [c.A[0] + (c.B[0] - c.A[0]) * t, c.A[1] + (c.B[1] - c.A[1]) * t, c.A[2] + (c.B[2] - c.A[2]) * t];

/** The mesa's own ground under a point of the line, where the line runs on it (a deck or a ledge in the rock keeps the line's height). */
function seat(c: Ctx, x: number, y: number, z: number, reach = 0.5): number | null {
  const h = c.d.ground.heightAt(x + c.mid[0], z + c.mid[2]) - c.mid[1];
  return Math.abs(h - y) < reach ? h : null;
}

/** Which side of the line the yard is on: +1 the normal's, -1 the other; 0 where the mesa's ground does not say. */
function inside(c: Ctx): number {
  const p = on(c, 0.5);
  let v = 0;
  for (const r of [1.2, 2.2]) {
    const a = c.d.ground.heightAt(c.mid[0] + p[0] + c.nx * r, c.mid[2] + p[2] + c.nz * r);
    const b = c.d.ground.heightAt(c.mid[0] + p[0] - c.nx * r, c.mid[2] + p[2] - c.nz * r);
    v += a - b;
  }
  return Math.abs(v) < 0.6 ? 0 : v > 0 ? 1 : -1;
}

/**
 * How far under a point of the line a post goes that would stand `deep` in level ground, when the line is `drop` over the
 * land there: down to it, where the line runs straight over a dip or the shoulder of a slope. (With one length for all,
 * some stood with their cut feet in the air.) Past a cliff's edge the land is a canyon's floor, and no post goes to that.
 */
export function footDepth(drop: number, deep: number): number {
  return drop > 0.02 && drop < 2.6 ? drop + deep : deep;
}

const foot = (c: Ctx, p: V3, deep: number): number => footDepth(p[1] + c.mid[1] - c.d.ground.heightAt(p[0] + c.mid[0], p[2] + c.mid[2]), deep);

/** A post on the line at p: sawn square, dark at the foot where the damp is, its cut top pale. */
function post(c: Ctx, p: V3, w: number, h: number, k: number): void {
  const r = c.rng;
  baulk(c.m, [p[0], p[1] - foot(c, p, 0.3), p[2]], [p[0] + r.range(-0.03, 0.03), p[1] + h + r.range(-0.02, 0.06), p[2] + r.range(-0.03, 0.03)], w, w, shade(c.wood, 0.84 + 0.2 * r.next()), { k0: 0.5, k1: 1.1, caps: 2, seed: k * 7 + 3 });
}

/** Posts at the ends this segment owns and every bay between; returns where they stand. */
function posts(c: Ctx, w: number, h: number): V3[] {
  const n = Math.max(1, Math.ceil(c.run / BAY - 0.15));
  const at: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const p = on(c, i / n);
    at.push(p);
    if ((i > 0 && i < n) || (i === 0 && c.ownA) || (i === n && c.ownB)) post(c, p, w, h, i);
  }
  return at;
}

/**
 * A sawn rail or board on edge from a to b (its middle line), h tall and th
 * thick, set off the guard's line by `off`: its two faces and its top, which
 * is all a walker sees of it. Six triangles: every guard in the world is
 * drawn from far off as well as near, so each member is as cheap as it reads.
 */
function lath(c: Ctx, a: V3, b: V3, th: number, h: number, col: Col, off = 0, ea = 0, eb = 0, top = true): void {
  const ax = a[0] - c.ux * ea;
  const az = a[2] - c.uz * ea;
  const bx = b[0] + c.ux * eb;
  const bz = b[2] + c.uz * eb;
  const ox = c.nx * (off + th / 2);
  const oz = c.nz * (off + th / 2);
  const px = c.nx * (off - th / 2);
  const pz = c.nz * (off - th / 2);
  const lo = shade(col, 0.8);
  const hi = shade(col, 1.04);
  const y0 = -h / 2;
  const y1 = h / 2;
  quad(c.m, [bx + ox, b[1] + y0, bz + oz], [ax + ox, a[1] + y0, az + oz], [ax + ox, a[1] + y1, az + oz], [bx + ox, b[1] + y1, bz + oz], lo, lo, hi, hi);
  quad(c.m, [ax + px, a[1] + y0, az + pz], [bx + px, b[1] + y0, bz + pz], [bx + px, b[1] + y1, bz + pz], [ax + px, a[1] + y1, az + pz], shade(lo, 0.84), shade(lo, 0.84), shade(hi, 0.84), shade(hi, 0.84));
  if (!top) return;
  const t = shade(col, 1.16);
  quad(c.m, [ax + ox, a[1] + y1, az + oz], [ax + px, a[1] + y1, az + pz], [bx + px, b[1] + y1, bz + pz], [bx + ox, b[1] + y1, bz + oz], t);
}

/** Post-and-rail: two sawn rails let through the posts. */
function railBody(c: Ctx): void {
  const at = posts(c, 0.115, 1.09);
  for (let i = 0; i < at.length - 1; i++) {
    const a = at[i]!;
    const b = at[i + 1]!;
    lath(c, [a[0], a[1] + 0.95, a[2]], [b[0], b[1] + 0.95, b[2]], 0.05, 0.12, shade(c.wood, 0.96 + 0.2 * c.rng.next()));
    lath(c, [a[0], a[1] + 0.5, a[2]], [b[0], b[1] + 0.5, b[2]], 0.045, 0.11, shade(c.wood, 0.84 + 0.2 * c.rng.next()), 0, 0, 0, false);
  }
}

/** Perdition's own rail, as its street and coach road have it: weathered poles, two thin rails, a whitewashed kerb stone at a foot. */
function poleBody(c: Ctx): void {
  const r = c.rng;
  const n = Math.max(1, Math.ceil(c.run / BAY - 0.15));
  let a = on(c, 0);
  for (let i = 0; i <= n; i++) {
    const p = on(c, i / n);
    if ((i > 0 && i < n) || (i === 0 && c.ownA) || (i === n && c.ownB)) {
      const lean = r.range(-0.06, 0.06);
      c.m.rod([p[0], p[1] - foot(c, p, 0.4), p[2]], [p[0] + lean, p[1] + 1.12 + r.range(-0.03, 0.05), p[2] + lean * 0.5], 0.075, 0.06, 4, shade(POLE, 0.8 + 0.3 * r.next()), 0);
      if (r.chance(0.35) && seat(c, p[0], p[1], p[2], 0.3) !== null) c.m.blob(p[0] + c.ux * 0.2, p[1] + 0.06, p[2] + c.uz * 0.2, 0.19, 0.13, 0.16, 5, 2, shade(KERB, 0.82 + 0.22 * r.next()), 0);
    }
    if (i > 0) for (const h of [0.55, 1.0]) c.m.rod([a[0], a[1] + h, a[2]], [p[0], p[1] + h, p[2]], 0.04, 0.035, 3, shade(POLE, 0.8 + 0.25 * r.next()), 0);
    a = p;
  }
}

/** Rope through posts: two lines of hemp that hang between them, tied off where the line stops. */
function ropeBody(c: Ctx): void {
  if (NO_POSTS.has(c.s.id)) c.ownA = c.ownB = false;
  const at = posts(c, 0.13, 1.12);
  for (let i = 0; i < at.length - 1; i++) {
    const a = at[i]!;
    const b = at[i + 1]!;
    const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
    for (const [h, sag] of [
      [0.98, 0.07],
      [0.55, 0.09],
    ] as const) {
      const pts: V3[] = [];
      const hang = sag * Math.min(1.6, span) * c.rng.range(0.8, 1.3);
      for (let k = 0; k <= 3; k++) {
        const t = k / 3;
        pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + h - hang * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
      }
      rope(c.m, pts, 0.024, HEMP);
    }
  }
}

/** One board of a fence standing on the line from t0 to t1: its two faces. */
function board(c: Ctx, t0: number, t1: number, off: number, y0: number, h0: number, h1: number, col: RGB): void {
  const a = on(c, t0);
  const b = on(c, t1);
  const ox = c.nx * off;
  const oz = c.nz * off;
  const th = 0.022;
  const tx = c.nx * th;
  const tz = c.nz * th;
  const lo = shade(col, 0.66);
  const hi = shade(col, 1.06);
  const f0: V3 = [a[0] + ox + tx, a[1] + y0, a[2] + oz + tz];
  const f1: V3 = [b[0] + ox + tx, b[1] + y0, b[2] + oz + tz];
  const f2: V3 = [b[0] + ox + tx, b[1] + h1, b[2] + oz + tz];
  const f3: V3 = [a[0] + ox + tx, a[1] + h0, a[2] + oz + tz];
  const g0: V3 = [a[0] + ox - tx, a[1] + y0, a[2] + oz - tz];
  const g1: V3 = [b[0] + ox - tx, b[1] + y0, b[2] + oz - tz];
  const g2: V3 = [b[0] + ox - tx, b[1] + h1, b[2] + oz - tz];
  const g3: V3 = [a[0] + ox - tx, a[1] + h0, a[2] + oz - tz];
  // the normal's side, then the other; shaded across its width so the joint with the next board is a line
  quad(c.m, f1, f0, f3, f2, shade(lo, 1.06), shade(lo, 0.86), shade(hi, 0.86), shade(hi, 1.06));
  quad(c.m, g0, g1, g2, g3, shade(lo, 0.8), shade(lo, 1.0), shade(hi, 1.0), shade(hi, 0.8));
}

/** A town board fence: posts, two stringers on their yard face, upright boards sawn by eye nailed to those. */
function boardFence(c: Ctx): void {
  const side = inside(c) || 1;
  const at = posts(c, 0.12, 1.02);
  const so = side * 0.075;
  for (let i = 0; i < at.length - 1; i++) {
    const a = at[i]!;
    const b = at[i + 1]!;
    for (const h of [0.26, 0.82]) lath(c, [a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 0.04, 0.09, shade(c.wood, 0.8), so, 0, 0, false);
  }
  const n = Math.max(1, Math.round(c.run / 0.25));
  const gap = 0.007 / c.run;
  for (let i = 0; i < n; i++) {
    const r = c.rng.next();
    const r2 = c.rng.next();
    // most boards near the wood's tone, the odd one new and pale or old and dark; one in a dozen broken short
    const col = r > 0.93 ? mixCol(c.wood, 0xc2ae8e, 0.22) : r < 0.08 ? shade(c.wood, 0.72) : shade(c.wood, 0.88 + 0.26 * r2);
    const top = r2 < 0.08 ? 0.8 + 0.2 * r : 1.07 + 0.09 * r2;
    board(c, i / n + gap, (i + 1) / n - gap, side * 0.117, 0.03, top - 0.012 + 0.03 * r, top + 0.012, col);
  }
}

/** A ranch fence: three sawn boards nailed along the yard face of the posts. */
function ranchFence(c: Ctx): void {
  const side = inside(c) || 1;
  const at = posts(c, 0.13, 1.14);
  const off = side * 0.08;
  for (let i = 0; i < at.length - 1; i++) {
    const a = at[i]!;
    const b = at[i + 1]!;
    // boards run a hand past the post they end on, where the line stops
    const ea = i === 0 && c.endA ? -0.12 : 0;
    const eb = i === at.length - 2 && c.endB ? 0.12 : 0;
    for (const h of [0.28, 0.62, 0.97]) {
      const j = c.rng.range(-0.025, 0.025);
      const k = c.rng.range(-0.025, 0.025);
      lath(c, [a[0], a[1] + h + j, a[2]], [b[0], b[1] + h + k, b[2]], 0.03, 0.14, shade(c.wood, 0.84 + 0.3 * c.rng.next()), off, -ea, eb);
    }
  }
}

/** The colour of a loose rock lying at a height: the bed beside it, weathered toward the dust it lies in. */
function rockTone(y: number, r: Rng): RGB {
  return shade(mixCol(bedColour(y + r.range(-6, 3)), y < 60 ? DUST_FLOOR : ROCK_TAN, r.range(0.4, 0.62)), r.range(0.88, 1.08));
}

/**
 * One stone of a rim that runs over a slope (the draw road's do, up to 45 degrees): a boulder of the cliff's own colour,
 * leaning with the bank and laid by its lower edge. Set level at the height under its middle, each was a box with one
 * end in the air. (x, y, z) is the ground under its middle, `h` how far it stands out of it.
 */
function bankStone(c: Ctx, x: number, y: number, z: number, yaw: number, w: number, h: number, half: number): void {
  const r = c.rng;
  const [ux, uz] = [Math.sin(yaw), Math.cos(yaw)];
  const hx = half * 1.22;
  // (past the lip the ground is the canyon's: what lies more than a man's height under the stone is not its bed)
  const bed = (a: number, o: number): number | null => seat(c, x + ux * a + uz * o, y, z + uz * a - ux * o, 1.5);
  const [up, down] = [bed(hx * 0.8, 0) ?? y, bed(-hx * 0.8, 0) ?? y];
  const lean = Math.max(-1.25, Math.min(1.25, (up - down) / (hx * 1.6)));
  let gap = 0;
  for (const a of [-0.85, 0, 0.85]) for (const o of [-1, 1]) {
    const g = bed(a * hx, o * w);
    gap = Math.max(gap, g === null ? 0.5 : y + lean * a * hx - g);
  }
  const col = shade(mixCol(bandAt(c.mid[1] + y, 0), ROCK_TAN, r.range(0.12, 0.34)), r.range(0.86, 1.1));
  c.m.push();
  c.m.translate(x, y, z);
  c.m.rotate(0, yaw, 0);
  c.m.rotate(-Math.atan(lean) + r.range(-0.12, 0.12), 0, r.range(-0.12, 0.12));
  c.m.scale(w * 1.18, 1, hx);
  rock(c.m, r, 1, h, 1, col, { style: 'boulder', sink: Math.min(1.8, Math.max(0.3, (gap + 0.14) / h)) });
  c.m.pop();
}

/**
 * A line of rock: boulders, broken blocks and slabs set end to end along the
 * guard, long the way the line runs and no thicker than a man can lean over,
 * tall ones and low ones by turns, loose stones at the foot. Nothing regular
 * in it, and no way through.
 */
function rockLine(c: Ctx): void {
  const r = c.rng;
  const yaw = Math.atan2(c.ux, c.uz);
  const slope = (c.B[1] - c.A[1]) / (c.run || 1);
  let last = 0;
  const stone = (along: number, half: number, tier: number): void => {
    const p = on(c, along / c.run);
    const y0 = seat(c, p[0], p[1], p[2]) ?? p[1];
    const y = Math.min(y0, p[1] + 0.12);
    const h = tier === 2 ? r.range(0.82, 1.14) : tier === 1 ? r.range(0.52, 0.8) : r.range(0.3, 0.48);
    const w = tier === 2 ? r.range(0.27, 0.34) : tier === 1 ? r.range(0.23, 0.31) : r.range(0.25, 0.34);
    const u = r.next();
    // low ones lie flat (a slab, a cobble), the rest are broken blocks and boulders; nothing pointed
    const style = tier === 0 ? 'slab' : u < 0.9 ? 'block' : 'boulder';
    const col = rockTone(c.mid[1] + y, r);
    const off = r.range(-0.07, 0.07);
    if (c.alone) {
      const turn = r.chance(0.5) ? Math.PI : 0;
      c.d.put(STONE, c.mid[0] + p[0] + c.nx * off, c.mid[1] + y - Math.abs(slope) * half * 0.5, c.mid[2] + p[2] + c.nz * off, yaw + turn + r.range(-0.22, 0.22), half, col, h, r.range(-0.1, 0.1), r.range(-0.14, 0.14));
      return;
    }
    if (c.s.place === 'draw' && c.mid[1] > 240) return bankStone(c, p[0] + c.nx * off, y0, p[2] + c.nz * off, yaw + r.range(-0.2, 0.2), w, h, half);
    c.m.push();
    c.m.translate(p[0] + c.nx * off, y - Math.abs(slope) * half * 0.5, p[2] + c.nz * off);
    c.m.rotate(r.range(-0.1, 0.1), yaw + r.range(-0.22, 0.22), r.range(-0.14, 0.14));
    c.m.scale(w, 1, half);
    rock(c.m, r, 1, h, 1, col, { style, sink: tier === 0 ? 0.5 : 0.34, cheap: style !== 'boulder', seam: tier === 2 && u > 0.9 ? 0xdcb08a : undefined });
    c.m.pop();
    // a loose stone or two at its foot, where the mesa's ground is there to lie on
    if (r.chance(0.12)) {
      const sd = r.chance(0.5) ? 1 : -1;
      const q = r.range(0.38, 0.75);
      const sx = p[0] + c.nx * sd * q + c.ux * r.range(-0.4, 0.4);
      const sz = p[2] + c.nz * sd * q + c.uz * r.range(-0.4, 0.4);
      const sy = seat(c, sx, p[1], sz, 0.3);
      if (sy !== null) {
        const k = r.range(0.12, 0.24);
        c.m.push();
        c.m.translate(sx, sy, sz);
        c.m.rotate(r.range(-0.2, 0.2), 0, r.range(-0.2, 0.2));
        rock(c.m, r, k * r.range(0.9, 1.5), k * r.range(0.35, 0.6), k, mixCol(col, ROCK_TAN, 0.3), { style: 'slab', cheap: true, sink: 0.4 });
        c.m.pop();
      }
    }
  };
  // tall, middling and low by turns, never two tall ones together
  const pick = (): number => {
    const u = r.next();
    const t = last === 2 ? (u < 0.55 ? 0 : 1) : u < 0.3 ? 2 : u < 0.68 ? 1 : 0;
    last = t;
    return t;
  };
  const size = (t: number): number => (t === 2 ? r.range(0.58, 0.86) : t === 1 ? r.range(0.5, 0.74) : r.range(0.52, 0.84));
  // the stones of a piece run its whole length and meet the next piece's at the joint, and a little past where the line stops
  const end = c.run + (c.endB ? 0.2 : 0.08);
  let cur = c.endA ? -0.2 : -0.08;
  while (end - cur > 0.22) {
    const t = pick();
    let half = size(t);
    if (end - cur < half * 1.76) half = (end - cur) / 1.76 + 0.06;
    stone(cur + half * 0.88, half, half < 0.3 && t === 2 ? 1 : t);
    cur += half * 1.76;
  }
}

/**
 * The kind each guard is drawn as. The scan names a kind piece by piece, and
 * on a broken rim that gives a metre of rail, a metre of rock and a metre of
 * rail again. A run of rail or fence shorter than a wagon that stands on the
 * mesa's own ground and has more rock than timber for neighbours is drawn as
 * rock, so the rim reads as one line.
 */
function drawnKinds(d: Dresser, segs: readonly RailSegment[], nodes: ReadonlyMap<string, number[]>): RailKind[] {
  const kinds = segs.map((s) => DRAWN_AS[s.id] ?? s.kind);
  // runs: segments of one kind joined end to end
  const run = new Int32Array(segs.length).fill(-1);
  const runs: number[][] = [];
  segs.forEach((_, i0) => {
    if (run[i0]! >= 0 || !nodes.has(key(segs[i0]!.a))) return;
    const list: number[] = [];
    const st = [i0];
    run[i0] = runs.length;
    while (st.length) {
      const i = st.pop()!;
      list.push(i);
      for (const p of [segs[i]!.a, segs[i]!.b]) for (const j of nodes.get(key(p)) ?? []) if (run[j]! < 0 && kinds[j] === kinds[i]) (run[j] = runs.length), st.push(j);
    }
    runs.push(list);
  });
  const len = (i: number): number => Math.hypot(segs[i]!.b[0] - segs[i]!.a[0], segs[i]!.b[2] - segs[i]!.a[2]);
  const total = runs.map((l) => l.reduce((a, i) => a + len(i), 0));
  const onGround = (p: readonly number[]): boolean => Math.abs(d.ground.heightAt(p[0]!, p[2]!) - p[1]!) < 0.45;
  const near = (p: readonly number[], q: readonly number[]): boolean => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!) < 2.6;
  const out = kinds.slice();
  runs.forEach((list, k) => {
    const kind = kinds[list[0]!]!;
    if (kind === 'rocks' || kind === 'rope' || total[k]! > 4.6) return;
    if (!list.every((i) => onGround(segs[i]!.a) && onGround(segs[i]!.b))) return;
    const ends = list.flatMap((i) => [segs[i]!.a, segs[i]!.b]);
    let rock = 0;
    let same = total[k]!;
    runs.forEach((other, o) => {
      if (o === k) return;
      const ok = kinds[other[0]!]!;
      if (ok !== 'rocks' && ok !== kind) return;
      if (!other.some((j) => ends.some((p) => near(p, segs[j]!.a) || near(p, segs[j]!.b)))) return;
      if (ok === 'rocks') rock += total[o]!;
      else same += total[o]!;
    });
    if (rock > same) for (const i of list) out[i] = 'rocks';
  });
  return out;
}

/** The builder of a guard that builds nothing into a cell. */
const NOWHERE = new MeshBuilder();

/**
 * Does a guard with its middle at `p` stand alone in its cell: more than
 * ALONE above or below all that the cell holds, or in a cell that holds
 * nothing? A cell is drawn, and casts, by its box, and the far block it is
 * merged into by the box of all its cells. A line of stones on a butte's top
 * built into the cell of the canyon floor under it makes that box a hundred
 * metres taller, and the floor's whole cell is then drawn from wherever the
 * butte's top is in view: at Perdition that was 60 000 triangles a frame for
 * 600 of stone. Such a line is put as instances of one stone (STONE), whose
 * plainer look it keeps. (The dresser now keeps what is not drawn far out of
 * the reckoning of what a cell's box makes it draw, so the canyon cell no
 * longer pays for it: blocks.ts `banded`.)
 *
 * Returned is how far (m) a guard at `p` reaches past what the cell holds
 * that a prop at height `as` over the same spot is built into. Asked of the
 * cells as they stand before any guard is built, which is last (world.ts).
 */
function apart(d: Dresser, p: V3, as = p[1]): number {
  const sp = d.heights(p[0], p[2], as);
  return sp ? Math.max(sp[0] - (p[1] - 0.5), p[1] + 1.2 - sp[1], 0) : Infinity;
}

/** The heights just either side of where the dresser's storeys part (cull-logic.ts `storey`). */
const PARTS = [180, 300].flatMap((y) => (storey(y - 0.05) === storey(y) ? [] : [y - 0.05, y]));

const key = (p: readonly number[]): string => `${Math.round(p[0]! * 20)},${Math.round(p[1]! * 20)},${Math.round(p[2]! * 20)}`;

/**
 * Build the body of every guard into the dresser's cells, but those named in
 * `leave` (a collider that stands where no body can).
 */
export function dressGuards(d: Dresser, segs: readonly RailSegment[], leave: ReadonlySet<string> = new Set()): void {
  // the ends that segments share: one post or stone stands there, built by the first to come
  const nodes = new Map<string, number[]>();
  segs.forEach((s, i) => {
    if (leave.has(s.id)) return;
    for (const p of [s.a, s.b]) {
      const k = key(p);
      const l = nodes.get(k);
      if (l) l.push(i);
      else nodes.set(k, [i]);
    }
  });
  const kinds = drawnKinds(d, segs, nodes);
  // where each stands, and which stand alone, all asked of the cells before any guard is in them
  const where = segs.map((s, i) => {
    const mid: V3 = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, (s.a[2] + s.b[2]) / 2];
    if (leave.has(s.id) || Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]) < 0.05) return { mid, alone: false };
    const far = apart(d, mid);
    const alone = kinds[i] === 'rocks' && far > ALONE;
    // timber that stands apart from its cell is built into the storey over or under it, if that is where its neighbours are
    if (!alone && far > ALONE) {
      let best = far;
      let as = mid[1];
      for (const y of PARTS) {
        const k = Math.abs(y - mid[1]) < 40 ? apart(d, mid, y) : Infinity;
        if (k < best - 6) (best = k), (as = y);
      }
      mid[1] = as;
    }
    return { mid, alone };
  });
  segs.forEach((s, i) => {
    if (leave.has(s.id) || Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]) < 0.05) return;
    const { mid, alone } = where[i]!;
    // none of it is drawn far off: rails and stones a hand wide are a pixel or two there
    d.far(FAR, () => build(d, segs, i, mid, alone, kinds, nodes), 'guards');
  });
}

/** Model one guard's body: `mid` is where its cell is asked for (dressGuards). */
function build(d: Dresser, segs: readonly RailSegment[], i: number, mid: V3, alone: boolean, kinds: readonly RailKind[], nodes: ReadonlyMap<string, number[]>): void {
  const s = segs[i]!;
  const dx = s.b[0] - s.a[0];
  const dz = s.b[2] - s.a[2];
  const run = Math.hypot(dx, dz);
  const m = alone ? NOWHERE : d.at(mid[0], mid[2], 0, mid[1]);
  const na = nodes.get(key(s.a))!;
  const nb = nodes.get(key(s.b))!;
  // where rock meets timber at an end, each builds its own: the stone and the post stand together
  const stone = kinds[i] === 'rocks';
  const first = (l: number[]): number => l.find((j) => (kinds[j] === 'rocks') === stone)!;
  const c: Ctx = {
    d,
    m,
    s,
    A: [s.a[0] - mid[0], s.a[1] - mid[1], s.a[2] - mid[2]],
    B: [s.b[0] - mid[0], s.b[1] - mid[1], s.b[2] - mid[2]],
    run,
    ux: dx / run,
    uz: dz / run,
    nx: dz / run,
    nz: -dx / run,
    ownA: first(na) === i,
    ownB: first(nb) === i,
    endA: na.length === 1,
    endB: nb.length === 1,
    rng: new Rng(i * 7919 + 101),
    wood: WOOD_OF[s.place] ?? WOOD_ELSE,
    mid,
    alone,
  };
  const kind = kinds[i]!;
  if (kind === 'rocks') rockLine(c);
  else if (kind === 'rail') (poles(s) ? poleBody : railBody)(c);
  else if (kind === 'rope') ropeBody(c);
  else if (s.place === 'lazy_k') ranchFence(c);
  else boardFence(c);
  if (!alone) m.pop();
}

/**
 * The bodies of the guards: the scan's (their colliders are the dresser's
 * own, dress.ts `guards`) and those set by hand (rails-hand.ts), which get
 * the same collider here.
 */
export function buildGuards(d: Dresser): void {
  // (what lies over a bridge's deck is neither solid nor drawn: rails-logic.ts `clearOfDecks`)
  for (const h of HAND_RAILS) {
    const s = clearOfDecks(h);
    if (s) d.guard(s.a, s.b);
  }
  // ?natoff=guards leaves them bare, as scatter.ts leaves a layer unsown: the before picture, and what they cost
  if (typeof location !== 'undefined' && (new URLSearchParams(location.search).get('natoff') ?? '').split(',').includes('guards')) return;
  // a far stone for the rims that stand alone (see `apart`): one block, long the way its line runs
  d.kind(
    STONE,
    (m) => {
      m.push().scale(0.4, 1, 1);
      rock(m, new Rng(4177), 1, 1, 1, 0xffffff, { style: 'block', sink: 0.34 });
      m.pop();
    },
    'none',
    true,
    FAR,
    200,
    { far: true, source: 'guards' },
  );
  const all = [...RAILS.filter((s) => !UNBUILT.has(s.id)), ...HAND_RAILS];
  const over = all.filter((s) => !clearOfDecks(s)).map((s) => s.id);
  dressGuards(d, all.map((s) => clearOfDecks(s) ?? s), new Set([...LEFT_BARE, ...over]));
}

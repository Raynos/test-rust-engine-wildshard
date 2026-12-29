// Building blocks for the hills' dressing: walkways, ladders, decks round
// trunks, big trunks, hedges, low walls, pennants, rocks, reeds and little
// glowing things. Everything is placed in the PropSet's current frame (use
// `ps.at` to move it), and every walkable piece brings a collider that matches
// what the eye sees.
import * as THREE from 'three';
import { mulberry32 } from '../core/math.ts';
import type { Rng } from '../core/math.ts';
import { leafShelf } from './crown.ts';
import { oldOakBough } from './oak-crown.ts';
import { C } from '../art/kit.ts';
import type { PropSet } from '../art/kit.ts';

export type Ground = (x: number, z: number) => number;
export type V3 = [number, number, number];

export const BARK = 0x5c4630, BARK_TOP = 0x7d6447, BARK_DARK = 0x45352a;
export const GREENS: [number, number][] = [[0x2f6a2e, 0x7db548], [0x3b7c36, 0x86bd4c], [0x2a5e34, 0x6fae4a], [0x4a8a3a, 0xa8cf5c], [0x356f30, 0x9cc457]];
export const GOLDEN: [number, number] = [0xb07a26, 0xf0c85a];
export const RIBBON_RED = 0xd23a3a, RIBBON_CREAM = 0xf6ecd2;
export const FLAG_COLS = [C.cloth, C.clothGold, C.clothBlue, 0xf2ead8, C.clothGreen, 0xd8607a];

const _up = new THREE.Vector3(0, 1, 0);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Lowest ground under a small footprint: sit things here so no corner floats. */
export function seat(g: Ground, x: number, z: number, r: number): number {
  let m = g(x, z);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; m = Math.min(m, g(x + Math.cos(a) * r, z + Math.sin(a) * r)); }
  return m;
}

/** A plank walkway from A to B (world points on its top face), with optional sag, railings and legs. */
export interface WalkOpts {
  /** 'rope': posts + rope handrails with netting; 'wood': timber rails; 'none' */
  rails?: 'rope' | 'wood' | 'none';
  /** collide with the railings too (keeps you on a high bridge) */
  railWalls?: boolean;
  /** sag in the middle (rope bridges), metres */
  sag?: number;
  /** stilts down to this ground, every few metres */
  legs?: Ground;
  /** fraction of planks missing (broken boardwalk), visual only */
  gaps?: number;
  seed?: number;
  plankCol?: number;
  /** no collider at all (a visual stub) */
  ghost?: boolean;
}
export function walkway(ps: PropSet, a: V3, b: V3, hw: number, o: WalkOpts = {}): void {
  const W = ps.wood;
  const r = mulberry32(o.seed ?? 7);
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const lh = Math.hypot(dx, dz);
  const len = Math.hypot(lh, dy);
  const ry = -Math.atan2(dz, dx);
  const sx = -dz / lh, sz = dx / lh; // side vector
  const sag = o.sag ?? 0;
  const P = (t: number): V3 => [a[0] + dx * t, a[1] + dy * t - sag * 4 * t * (1 - t), a[2] + dz * t];
  const slope = (t: number) => Math.atan2(dy - sag * 4 * (1 - 2 * t), lh);
  const n = Math.max(2, Math.round(len / 0.34));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    if (o.gaps && r() < o.gaps) continue;
    const p = P(t);
    const col = o.plankCol ?? (i % 3 === 0 ? C.plankLight : i % 3 === 1 ? C.plank : 0xa07f55);
    W.box(len / n * 0.9, 0.08, hw * 2 * (0.94 + r() * 0.08), [p[0], p[1] - 0.04, p[2], 0, ry + (r() - 0.5) * 0.05, slope(t)], { color: col });
  }
  // stringers under the planks
  for (const s of [-1, 1]) {
    const k = sag > 0 ? 4 : 1;
    for (let j = 0; j < k; j++) {
      const p0 = P(j / k), p1 = P((j + 1) / k);
      W.limb(p0[0] + sx * s * hw * 0.8, p0[1] - 0.12, p0[2] + sz * s * hw * 0.8, p1[0] + sx * s * hw * 0.8, p1[1] - 0.12, p1[2] + sz * s * hw * 0.8, 0.07, 0.07, 4, { color: sag > 0 ? C.rope : C.timber });
    }
  }
  if (!o.ghost) {
    const k = sag > 0.05 ? 4 : 1;
    for (let j = 0; j < k; j++) { const p0 = P(j / k), p1 = P((j + 1) / k); ps.ramp(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], hw, 0.3); }
  }
  // railings
  const rails = o.rails ?? 'none';
  if (rails !== 'none') {
    const np = Math.max(1, Math.round(lh / 2.2));
    for (const s of [-1, 1]) {
      let prev: V3 | null = null;
      for (let i = 0; i <= np; i++) {
        const t = i / np, p = P(t);
        const bx = p[0] + sx * s * (hw + 0.04), bz = p[2] + sz * s * (hw + 0.04);
        const top: V3 = [bx, p[1] + 1.0, bz];
        W.limb(bx, p[1] - 0.25, bz, bx, top[1] + 0.08, bz, 0.06, 0.05, 4, { color: C.timber, colorTop: C.timberLight });
        if (prev) {
          W.limb(prev[0], prev[1], prev[2], top[0], top[1], top[2], rails === 'rope' ? 0.03 : 0.05, rails === 'rope' ? 0.03 : 0.05, rails === 'rope' ? 3 : 4, { color: rails === 'rope' ? C.rope : C.timberLight });
          if (rails === 'rope') {
            // netting: a zig-zag from the handrail down to the deck edge
            const mid = P(t - 0.5 / np);
            W.limb(prev[0], prev[1], prev[2], mid[0] + sx * s * (hw + 0.03), mid[1] + 0.02, mid[2] + sz * s * (hw + 0.03), 0.018, 0.018, 3, { color: C.rope });
            W.limb(top[0], top[1], top[2], mid[0] + sx * s * (hw + 0.03), mid[1] + 0.02, mid[2] + sz * s * (hw + 0.03), 0.018, 0.018, 3, { color: C.rope });
          } else {
            W.limb(prev[0], prev[1] - 0.5, prev[2], top[0], top[1] - 0.5, top[2], 0.04, 0.04, 4, { color: C.plank });
          }
        }
        prev = top;
      }
      if (o.railWalls && !o.ghost) {
        const k = sag > 0.05 ? 4 : 1;
        for (let j = 0; j < k; j++) {
          const p0 = P(j / k), p1 = P((j + 1) / k);
          ps.ramp(p0[0] + sx * s * (hw + 0.06), p0[1] + 1.0, p0[2] + sz * s * (hw + 0.06), p1[0] + sx * s * (hw + 0.06), p1[1] + 1.0, p1[2] + sz * s * (hw + 0.06), 0.06, 1.0);
        }
      }
    }
  }
  // stilts down to the ground
  if (o.legs) {
    const nl = Math.max(1, Math.round(lh / 3));
    for (let i = 0; i <= nl; i++) {
      const t = i / nl, p = P(t);
      for (const s of [-1, 1]) {
        const x = p[0] + sx * s * hw * 0.85, z = p[2] + sz * s * hw * 0.85;
        const gy = o.legs(x, z);
        if (p[1] - gy > 0.25) W.limb(x, gy - 0.3, z, x, p[1] - 0.1, z, 0.08, 0.07, 5, { color: C.timber, colorTop: C.timberLight });
      }
    }
  }
}

/** A ladder (a steep ramp) from foot A to top B: rails, rungs and a walkable slope collider. The slope holds people and they go through the rungs, as in the room: on rungs 0.29 m apart nobody got up. */
export function ladder(ps: PropSet, a: V3, b: V3, hw = 0.55): void {
  const W = ps.wood;
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const lh = Math.hypot(dx, dz), len = Math.hypot(lh, dy);
  const sx = -dz / lh, sz = dx / lh;
  for (const s of [-1, 1]) W.limb(a[0] + sx * s * hw, a[1] - 0.2, a[2] + sz * s * hw, b[0] + sx * s * hw, b[1] + 0.9, b[2] + sz * s * hw, 0.075, 0.065, 5, { color: C.timber, colorTop: C.timberLight });
  const n = Math.round(len / 0.38);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = a[0] + dx * t, y = a[1] + dy * t, z = a[2] + dz * t;
    ps.stays.limb(x - sx * hw, y, z - sz * hw, x + sx * hw, y, z + sz * hw, 0.04, 0.04, 4, { color: i % 2 ? C.plankLight : C.plank });
  }
  ps.ramp(a[0], a[1], a[2], b[0], b[1], b[2], hw, 0.35, true);
}

/** A rope net slung from A (foot) to B (top): a criss-cross of ropes over a slatted ramp. */
export function ropeNet(ps: PropSet, a: V3, b: V3, hw = 0.9): void {
  const W = ps.wood;
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const lh = Math.hypot(dx, dz), len = Math.hypot(lh, dy);
  const sx = -dz / lh, sz = dx / lh;
  const P = (t: number, u: number): V3 => [a[0] + dx * t + sx * u * hw, a[1] + dy * t - 0.25 * Math.sin(Math.PI * t), a[2] + dz * t + sz * u * hw];
  const n = Math.max(3, Math.round(len / 0.7));
  for (let i = 0; i < n; i++) {
    for (let j = -2; j < 2; j++) {
      const p0 = P(i / n, j / 2), p1 = P((i + 1) / n, (j + 1) / 2), p2 = P(i / n, (j + 1) / 2), p3 = P((i + 1) / n, j / 2);
      W.limb(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.025, 0.025, 3, { color: C.rope });
      W.limb(p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], 0.025, 0.025, 3, { color: C.rope });
    }
  }
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {
    const p0 = P(k / 4, s), p1 = P((k + 1) / 4, s);
    W.limb(p0[0], p0[1] + 0.9, p0[2], p1[0], p1[1] + 0.9, p1[2], 0.035, 0.035, 3, { color: C.rope });
    W.limb(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.05, 0.05, 3, { color: C.rope });
    W.limb(p1[0], p1[1], p1[2], p1[0], p1[1] + 0.9, p1[2], 0.025, 0.025, 3, { color: C.rope });
  }
  // the collider follows the net's dip in four pieces
  for (let k = 0; k < 4; k++) { const p0 = P(k / 4, 0), p1 = P((k + 1) / 4, 0); ps.ramp(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], hw, 0.3); }
}

/** A round plank deck round a trunk at (cx, top, cz), with railings except where bridges join (angles, radians, atan2(dz,dx)). */
export function roundDeck(ps: PropSet, cx: number, top: number, cz: number, R: number, trunkR: number, gaps: number[], seed = 1): void {
  const W = ps.wood;
  const r = mulberry32(seed);
  W.cyl(R, R * 0.97, 0.22, 14, [cx, top - 0.22, cz, 0, r(), 0], { color: C.plank, colorTop: C.plankLight, flat: true });
  // boards: a few darker radial strips
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + r() * 0.3;
    W.box(R - trunkR, 0.03, 0.12, [cx + Math.cos(a) * (R + trunkR) / 2, top + 0.005, cz + Math.sin(a) * (R + trunkR) / 2, 0, -a, 0], { color: 0x7a5a3c });
  }
  // rim beam and struts down to the trunk
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    W.limb(cx + Math.cos(a) * R * 0.85, top - 0.2, cz + Math.sin(a) * R * 0.85, cx + Math.cos(a) * (trunkR + 0.1), top - 2.8, cz + Math.sin(a) * (trunkR + 0.1), 0.1, 0.12, 5, { color: C.timber });
  }
  ps.cyl(cx, top - 0.15, cz, R, 0.15);
  // railings
  const n = 14;
  const open = (a: number) => gaps.some((g) => { let d = Math.abs(a - g) % (Math.PI * 2); if (d > Math.PI) d = Math.PI * 2 - d; return d < 0.62 * (4.4 / R); });
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
    if (open(am)) continue;
    const p0: V3 = [cx + Math.cos(a0) * (R - 0.1), top, cz + Math.sin(a0) * (R - 0.1)];
    const p1: V3 = [cx + Math.cos(a1) * (R - 0.1), top, cz + Math.sin(a1) * (R - 0.1)];
    for (const p of [p0, p1]) W.limb(p[0], p[1] - 0.2, p[2], p[0], p[1] + 1.05, p[2], 0.06, 0.05, 4, { color: C.timber, colorTop: C.timberLight });
    W.limb(p0[0], p0[1] + 1.0, p0[2], p1[0], p1[1] + 1.0, p1[2], 0.035, 0.035, 3, { color: C.rope });
    W.limb(p0[0], p0[1] + 0.5, p0[2], p1[0], p1[1] + 0.5, p1[2], 0.03, 0.03, 3, { color: C.rope });
    const mx = (p0[0] + p1[0]) / 2, mz = (p0[2] + p1[2]) / 2, cl = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
    ps.box(mx, top + 0.55, mz, cl / 2, 0.55, 0.06, -Math.atan2(p1[2] - p0[2], p1[0] - p0[0]));
  }
}

/** A big old trunk from the ground at (x, y0, z) up to `h`, with root flares and boughs; returns nothing, collides as a cylinder. */
export function bigTrunk(ps: PropSet, x: number, y0: number, z: number, h: number, r0: number, r1: number, seed: number, crown = true, crownFrom = 0.75): void {
  const W = ps.wood, L = ps.leaf;
  const r = mulberry32(seed);
  const lean = (r() - 0.5) * 0.6;
  W.sweep([[x,y0-0.6,z,r0*1.15],[x-lean,y0+h*0.16,z+lean,r0*0.97],
    [x+lean,y0+h*0.46,z-lean*0.7,r0*0.79+r1*0.21],
    [x+lean*1.32,y0+h*0.72,z+lean*0.32,r0*0.30+r1*0.70],[x+lean,y0+h,z+lean*0.5,r1]],
    9,{color:BARK,colorTop:BARK_TOP,speckle:0.09});
  // Low helical buttresses divide round the trunk and feed the high forks.
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3 + seed * 0.38;
    const rib: [number, number, number, number][] = [];
    for (let j = 0; j < 7; j++) {
      const t = j / 6, a = angle + 0.54*Math.sin(t*4+i) + t*0.54;
      const width = r0*(1-t)+r1*t;
      rib.push([x+lean*t+Math.cos(a)*width*.95, y0+h*t*.96,
        z+Math.sin(a)*width*.95, width*(.26+.08*Math.cos(t*8+i))]);
    }
    W.sweep(rib,5,{color:BARK_DARK,colorTop:i % 2 ? BARK : BARK_TOP});
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.5;
    W.limb(x + Math.cos(a) * r0 * 0.5, y0 + r0 * 1.2, z + Math.sin(a) * r0 * 0.5, x + Math.cos(a) * r0 * 2.1, y0 - 0.25, z + Math.sin(a) * r0 * 2.1, r0 * 0.42, r0 * 0.16, 5, { color: BARK_DARK, colorTop: BARK, seed: seed + i });
  }
  // moss collar
  L.cyl(r0 * 1.02, r0 * 1.06, 0.6, 9, [x, y0 + 0.1, z], { color: 0x3f7a2e, colorTop: 0x6fa83e, lumpy: 0.06 });
  ps.cyl(x, y0 + h / 2, z, Math.max(r0, r1) * 0.95, h / 2);
  if (!crown) return;
  const top = y0 + h;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + r() * 0.8, y = y0 + h * (crownFrom + r() * 0.15);
    const ex = x + Math.cos(a) * (3 + r() * 2), ez = z + Math.sin(a) * (3 + r() * 2), ey = top + 1 + r() * 2;
    const bendX=x+(ex-x)*0.48+Math.sin(a)*0.58, bendZ=z+(ez-z)*0.48-Math.cos(a)*0.58;
    W.sweep([[x+lean*0.8,y-.48,z,r1*.83],
      [x+(bendX-x)*.52,y+(ey-y)*.34,z+(bendZ-z)*.52,r1*.62],
      [bendX,y+(ey-y)*.56,bendZ,r1*.49],
      [ex-(ex-bendX)*.30,ey-.91,ez-(ez-bendZ)*.30,r1*.35],[ex,ey+.53,ez,r1*.15]],
      6,{color:BARK,colorTop:BARK_TOP});
    const spurX=bendX+Math.sin(a)*1.75, spurZ=bendZ-Math.cos(a)*1.75;
    W.limb(bendX,y+(ey-y)*0.56,bendZ,spurX,ey-0.3,spurZ,r1*0.24,r1*0.09,5,{color:BARK,colorTop:BARK_TOP});
    oldOakBough(ps.oldOak,spurX,ey+0.38,spurZ,2.65,0.91,a,seed+i,0x2d6344,0x86a84d,false,[0.05,0.25]);
    const gc = GREENS[Math.floor(r() * GREENS.length)];
    oldOakBough(ps.oldOak, ex, ey + 1.52, ez, 3.1 + r()*1.55, 0.98, r()*6, seed*13+i, gc[0], gc[1], true, [0.05,0.25]);
  }
  const gc = GREENS[Math.floor(r() * GREENS.length)];
  oldOakBough(ps.oldOak, x + lean, top + 4.3, z, 4.55, 1.05, r()*6, seed*7, gc[0], gc[1], true, [0.05,0.2]);
}

/** A pennant pole: a tall post with a swallow-tailed flag. */
export function pennant(ps: PropSet, x: number, y: number, z: number, h: number, col: number, ry = 0, collide = true): void {
  ps.wood.limb(x, y - 0.25, z, x, y + h, z, 0.07, 0.05, 5, { color: C.timber, colorTop: C.timberLight });
  ps.wood.ico(0.09, 0, [x, y + h + 0.05, z], { color: C.brass });
  // no two flags hang alike: each droops from its hoist by its own amount and stands a little off its neighbour's
  // bearing, so a pair of pennants at a gate reads as two cloths in the wind and not as one stamp
  const hq = Math.sin(x * 12.9898 + z * 78.233 + (col % 977) * 0.37 + ry * 3.1 + h * 1.7) * 43758.5453, hf = hq - Math.floor(hq);
  const hq2 = Math.sin(hf * 91.7 + 1.3) * 43758.5453, hf2 = hq2 - Math.floor(hq2);
  const droop = 0.05 + hf * 0.5, cd = Math.cos(droop), sd = Math.sin(droop);
  ps.at(x, y + h - 0.45, z, ry + (hf2 - 0.5) * 0.55, 1, () => {
    // the cloth is a quarter of the mast deep at the hoist and runs out to a point: big enough to name a place
    // from across a field
    // (and a touch brighter than the same dye on a stall, since it is always seen against the sky)
    const fh = Math.max(0.5, h * 0.24);
    const hi = (v: number) => Math.min(255, Math.round(v * 1.22 + 16));
    const lit = (hi((col >> 16) & 255) << 16) | (hi((col >> 8) & 255) << 8) | hi(col & 255);
    const fy = -fh * 0.5 + 0.25;
    ps.leaf.box(0.95, fh, 0.03, [0.52 * cd, fy - 0.52 * sd, 0, 0, 0, -droop], { color: lit, colorTop: lit, sway: [0.1, 0.6], flat: true });
    ps.leaf.cone(fh * 0.5, 1.0, 3, [0.985 * cd, fy - 0.985 * sd, 0, 0, 0, -Math.PI / 2 - droop, 1, 1, 0.08], { color: lit, sway: [0.6, 0.9] });
  });
  if (collide) ps.cyl(x, y + h / 2, z, 0.1, h / 2);
}

/** Bunting from A to B: a sagging line of little triangle flags. */
export function bunting(ps: PropSet, a: V3, b: V3, seed = 1, sag = 0.5): void {
  const r = mulberry32(seed);
  const d = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const n = Math.max(2, Math.round(d / 0.7));
  const ry = Math.atan2(b[0] - a[0], b[2] - a[2]) + Math.PI / 2;
  let prev: V3 = a;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const p: V3 = [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)];
    ps.wood.limb(prev[0], prev[1], prev[2], p[0], p[1], p[2], 0.015, 0.015, 3, { color: C.rope });
    if (i < n) ps.leaf.cone(0.17, 0.38, 3, [p[0], p[1] - 0.38, p[2], Math.PI, ry, 0, 1, 1, 0.12], { color: FLAG_COLS[Math.floor(r() * FLAG_COLS.length)], sway: [0.4, 0.15], flat: true });
    prev = p;
  }
}

/** A mossy rock. */
export function rock(ps: PropSet, x: number, y: number, z: number, s: number, seed: number, collide = true, squash = 0.7): void {
  const r = mulberry32(seed);
  ps.stone.ico(s, 1, [x, y, z, r(), r() * 6, r(), 1, squash, 1], { color: C.stoneDark, colorTop: C.stoneLight, lumpy: s * 0.18, flat: true, seed, speckle: 0.05 });
  if (collide && s > 0.35) ps.cyl(x, y + s * squash * 0.3, z, s * 0.85, s * squash * 0.75);
}

/** A clump of reeds and bulrushes (no collider). */
export function reeds(ps: PropSet, x: number, y: number, z: number, s: number, seed: number): void {
  // five stems to a clump, not a comb: the clump leans one way, each stem ten to twenty-five degrees off plumb
  // in its own direction, and no two are a height. Two carry a seed head, set on the stem's own line.
  const r = mulberry32(seed);
  const cl = (r() - 0.5) * 0.36, cb = r() * 6.283;
  for (let i = 0; i < 5; i++) {
    const ox = (r() - 0.5) * s, oz = (r() - 0.5) * s, h = (0.9 + r() * 1.3) * Math.max(0.7, s);
    const lx = cl + (0.17 + r() * 0.26) * (r() < 0.5 ? -1 : 1) * 0.8, ry = cb + (r() - 0.5) * 1.6, lz = (r() - 0.5) * 0.3;
    ps.leaf.cone(0.05, h, 3, [x + ox, y - 0.1, z + oz, lx, ry, lz], { color: 0x5d7a36, colorTop: 0xb4c46a, sway: [0, 0.9] });
    if (i % 3 === 0) {
      const d = h * 0.62, vx = -Math.sin(lz) * d, vy = Math.cos(lz) * Math.cos(lx) * d, vz = Math.cos(lz) * Math.sin(lx) * d;
      ps.leaf.cyl(0.06, 0.06, 0.32, 5, [x + ox + vx * Math.cos(ry) + vz * Math.sin(ry), y - 0.1 + vy, z + oz - vx * Math.sin(ry) + vz * Math.cos(ry), lx, ry, lz], { color: 0x5b3d24, sway: [0.6, 0.7] });
    }
  }
}

/**
 * A bed of tall reeds standing in shallow water at (x, z), its water line at y: bowed stems twice a hero's height,
 * long arching blades, cattails and nodding plumes, the whole leaning a little one way. No collider: it is walked through.
 */
export function reedBed(ps: PropSet, x: number, y: number, z: number, R: number, seed: number, ground?: Ground): void {
  const q = mulberry32(seed), L = ps.leaf;
  const mixHex = (a: number, b: number, t: number): number => (Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t)) << 16) | (Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t)) << 8) | Math.round(lerp(a & 255, b & 255, t));
  const lean = q() * 6.283, n = Math.round(12 + R * 9);
  for (let i = 0; i < n; i++) {
    const a = q() * 6.283, d = Math.sqrt(q()) * R, bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
    const by = (ground ? Math.min(ground(bx, bz), y) : y) - 0.15;
    const edge = d / R, h = (2.5 + q() * 2.0) * (1 - edge * 0.32);
    // each stem bows out from the heart of the bed, and all of them a little downwind
    const out = 0.05 + q() * 0.14 + edge * 0.12, oa = a + (q() - 0.5) * 0.9;
    const ox = Math.cos(oa) * out + Math.cos(lean) * 0.09, oz = Math.sin(oa) * out + Math.sin(lean) * 0.09;
    const P = (u: number, rr: number): [number, number, number, number] => [bx + ox * h * u * u, by + h * u, bz + oz * h * u * u, rr];
    const green = mixHex(0x47652f, 0x6c873a, q()), kind = q();
    L.sweep([P(0, 0.034), P(0.35, 0.03), P(0.7, 0.021), P(1, 0.007)], 4, { color: green, colorTop: 0xb9c273, sway: [0, 0.8] });
    if (kind < 0.3) {
      // a cattail: a brown club under the tip
      L.sweep([P(0.74, 0.02), P(0.765, 0.06), P(0.86, 0.064), P(0.885, 0.03), P(0.9, 0.012)], 6, { color: 0x452b1a, colorTop: 0x6e472b, sway: [0.55, 0.72] });
    } else if (kind < 0.66) {
      // a plume: a feathered head that leaves the stem's tip and nods over to one side
      const pa = oa + (q() - 0.5) * 0.7, pl = 0.55 + q() * 0.4, cx = Math.cos(pa), cz = Math.sin(pa), [tx, ty, tz] = P(1, 0);
      const col = mixHex(0xe6d6a6, 0xd0b4b0, q());
      // (a fox's brush in shape: thin where it leaves the stem, full past the bend, falling to a point)
      const arc: [number, number, number, number][] = [];
      for (let k = 0; k <= 5; k++) { const u = k / 5; arc.push([tx + cx * pl * u, ty - 0.1 + pl * (0.9 * u - 1.25 * u * u), tz + cz * pl * u, [0.01, 0.045, 0.075, 0.07, 0.045, 0.008][k]]); }
      L.sweep(arc, 5, { color: col, colorTop: mixHex(col, 0xfff6e0, 0.5), sway: [0.8, 1] }, 0.6);
    }
    // long blades from low on the stem, arching out and falling at the tip
    const nb = 2 + (q() < 0.4 ? 1 : 0);
    for (let k = 0; k < nb; k++) {
      const la = q() * 6.283, len = (0.9 + q() * 0.9) * (h / 3.4), [sx, sy, sz] = P(0.06 + q() * 0.32, 0), cx = Math.cos(la), cz = Math.sin(la);
      const arc: [number, number, number, number][] = [];
      for (let j = 0; j <= 5; j++) { const u = j / 5; arc.push([sx + cx * len * 0.8 * u, sy + len * (1.7 * u - 1.15 * u * u), sz + cz * len * 0.8 * u, [0.016, 0.036, 0.044, 0.038, 0.024, 0.005][j]]); }
      L.sweep(arc, 3, { color: green, colorTop: 0xa9b862, sway: [0.15, 0.9] }, 0.3);
    }
  }
}

/** A toadstool; glowing ones are self-lit (soft blue-green or warm). */
export function toadstool(ps: PropSet, x: number, y: number, z: number, s: number, glow: number | null, seed = 1): void {
  const r = mulberry32(seed);
  ps.wood.cyl(0.07 * s, 0.1 * s, 0.42 * s, 6, [x, y - 0.05, z, (r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3], { color: 0xf1e9d6, colorTop: 0xe0d4b8 });
  if (glow !== null) ps.glowG.lathe([[0, 0.16], [0.2, 0.13], [0.3, 0.04], [0.28, 0], [0, 0.02]], 7, [x, y + 0.36 * s, z, 0, 0, 0, s], { color: glow });
  else {
    ps.leaf.lathe([[0, 0.18], [0.2, 0.15], [0.32, 0.04], [0.3, 0], [0, 0.02]], 7, [x, y + 0.36 * s, z, 0, 0, 0, s], { color: 0xb4382c, colorTop: 0xe8553c });
    ps.leaf.ico(0.04 * s, 0, [x + 0.1 * s, y + 0.5 * s, z + 0.05 * s], { color: 0xffffff });
  }
}

/** A hanging lantern on a short chain from (x,y,z) (the hook). Self-lit glass. */
export function hangingLantern(ps: PropSet, x: number, y: number, z: number, drop = 0.6, lit = true): void {
  ps.wood.limb(x, y, z, x, y - drop, z, 0.012, 0.012, 3, { color: C.iron });
  ps.wood.cone(0.16, 0.14, 6, [x, y - drop - 0.02, z], { color: C.iron });
  if (lit) ps.glowG.cyl(0.1, 0.12, 0.26, 6, [x, y - drop - 0.3, z], { color: C.glowHot, colorTop: C.glowWarm });
  else ps.wood.cyl(0.1, 0.12, 0.26, 6, [x, y - drop - 0.3, z], { color: 0x3a3e44, colorTop: 0x50555c });
  ps.wood.cyl(0.13, 0.13, 0.04, 6, [x, y - drop - 0.34, z], { color: C.iron });
}

/** A cairn of stacked flat stones, `h` tall. */
export function cairn(ps: PropSet, x: number, y: number, z: number, h: number, seed: number, collide = true): void {
  const r = mulberry32(seed);
  let cy = y - 0.1;
  const n = Math.max(3, Math.round(h / 0.28));
  for (let i = 0; i < n; i++) {
    const t = i / n, s = (0.55 - t * 0.38) * (0.85 + r() * 0.3) * Math.max(0.6, h / 1.6);
    const th = s * 0.55;
    ps.stone.ico(s, 0, [x + (r() - 0.5) * 0.08, cy + th * 0.5, z + (r() - 0.5) * 0.08, r() * 0.3, r() * 6, r() * 0.3, 1, 0.5, 1], { color: C.stoneDark, colorTop: i % 2 ? C.stoneLight : C.stone, flat: true, seed: seed + i });
    cy += th;
  }
  if (collide) ps.cyl(x, y + h / 2, z, 0.45 * Math.max(0.6, h / 1.6), h / 2);
}

/** A leafy hedge from A to B following the ground; `collide` false leaves it burstable. */
export function hedge(ps: PropSet, ax: number, az: number, bx: number, bz: number, g: Ground, h: number, seed: number, collide = true, flowers = 0): void {
  const r = mulberry32(seed);
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(2, Math.round(len / 1.1));
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = lerp(ax, bx, t) + (r() - 0.5) * 0.3, z = lerp(az, bz, t) + (r() - 0.5) * 0.3;
    const gc = GREENS[Math.floor(r() * GREENS.length)];
    const rad = h * (0.55 + r() * 0.15);
    ps.leaf.ico(rad, 1, [x, g(x, z) + rad * 0.75, z, 0, r() * 6, 0, 1, 1.05, 0.85], { color: gc[0], colorTop: gc[1], lumpy: rad * 0.15, speckle: 0.08, sway: [0.05, 0.3], seed: seed + i });
    if (flowers && r() < flowers) ps.leaf.ico(0.09, 0, [x + (r() - 0.5) * 0.6, g(x, z) + h * (0.8 + r() * 0.5), z + (r() - 0.5) * 0.4], { color: [0xffffff, 0xf7b8cc, 0xffd93b][Math.floor(r() * 3)] });
  }
  if (collide) {
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    ps.box(mx, g(mx, mz) + h / 2, mz, len / 2, h / 2 + 0.3, 0.5, -Math.atan2(bz - az, bx - ax));
  }
}

/** A low dry-stone wall (a boar can clear it): top never more than `h` above the ground, colliders per stretch. */
export function lowWall(ps: PropSet, ax: number, az: number, bx: number, bz: number, g: Ground, h: number, seed: number): void {
  const r = mulberry32(seed);
  const len = Math.hypot(bx - ax, bz - az);
  const ry = -Math.atan2(bz - az, bx - ax);
  const n = Math.max(1, Math.round(len / 1.2));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = lerp(ax, bx, t), z = lerp(az, bz, t), y = g(x, z);
    const hh = h * (0.72 + r() * 0.12);
    ps.stone.box(len / n + 0.1, hh + 0.2, 0.7, [x, y + hh / 2 - 0.1, z, 0, ry + (r() - 0.5) * 0.06, 0], { color: C.stoneDark, colorTop: r() > 0.5 ? C.stone : C.stoneLight, lumpy: 0.07, seed: seed + i, speckle: 0.06 });
    ps.stone.box(0.32, 0.22, 0.6, [lerp(ax, bx, (i + 0.3) / n), y + hh + 0.04, lerp(az, bz, (i + 0.3) / n), 0, ry + (r() - 0.5) * 0.3, 0.15], { color: C.stone, colorTop: C.stoneLight, lumpy: 0.04, seed: seed + i + 50 });
    ps.box(x, y + (h - 0.05) / 2 - 0.2, z, len / n / 2, (h - 0.05) / 2 + 0.2, 0.36, ry);
  }
}

/** A flower tuft (no collider). */
export function flowers(ps: PropSet, x: number, y: number, z: number, seed: number, n = 5): void {
  const r = mulberry32(seed);
  const cols = [0xffffff, 0xffd93b, 0xf58fc0, 0xb07fd6, 0xf2452e];
  for (let i = 0; i < n; i++) {
    const ox = (r() - 0.5) * 0.9, oz = (r() - 0.5) * 0.9;
    ps.leaf.cone(0.05, 0.35, 3, [x + ox, y, z + oz], { color: 0x4f9038, colorTop: 0x93c552, sway: [0, 0.6] });
    ps.leaf.ico(0.08, 0, [x + ox, y + 0.38, z + oz], { color: cols[Math.floor(r() * cols.length)], sway: [0.6, 0.6] });
  }
}

/** A lumpy leaf mass. */
export function leafBall(ps: PropSet, x: number, y: number, z: number, rad: number, col: [number, number], seed: number, squash = 0.78, sway = 0.2): void {
  leafShelf(ps.leaf, x, y, z, rad, squash, seed * 1.7, seed, col[0], col[1], rad > 1, [sway*0.3,sway]);
}

/** A wooden post with a rag flag tied at the top. */
export function ragPost(ps: PropSet, x: number, y: number, z: number, h: number, col: number, seed: number): void {
  const r = mulberry32(seed);
  const lean = (r() - 0.5) * 0.2;
  ps.wood.limb(x, y - 0.4, z, x + lean, y + h, z, 0.07, 0.055, 5, { color: C.timber, colorTop: C.timberLight });
  ps.leaf.box(0.5, 0.26, 0.02, [x + lean + 0.25, y + h - 0.15, z, 0, r() * 6, -0.2], { color: col, sway: [0.1, 0.7], flat: true });
  ps.leaf.box(0.35, 0.18, 0.02, [x + lean + 0.18, y + h - 0.42, z, 0, r() * 6, 0.3], { color: col, sway: [0.3, 0.8], flat: true });
  ps.cyl(x, y + h / 2, z, 0.1, h / 2);
}

/** A log seat; a `seat:` spot is added at its middle. */
export function logSeat(ps: PropSet, x: number, y: number, z: number, ry: number, name: string, len = 1.6): void {
  ps.at(x, y, z, ry, 1, () => {
    ps.wood.cyl(0.24, 0.26, len, 7, [-len / 2, 0.24, 0, 0, 0, -Math.PI / 2], { color: 0x6b4e34, colorTop: 0x8a6a48, flat: true });
    ps.wood.cyl(0.2, 0.2, 0.02, 7, [len / 2 + 0.005, 0.24, 0, 0, 0, -Math.PI / 2], { color: 0xc9a46e });
    ps.box(0, 0.24, 0, len / 2, 0.24, 0.26);
    ps.spot(`seat:${name}`, 0, 0.48, 0.0);
  });
}

/** A plain wooden bench with a back; `seat:` spot on it. */
export function benchSeat(ps: PropSet, x: number, y: number, z: number, ry: number, name: string): void {
  ps.at(x, y, z, ry, 1, () => {
    const W = ps.wood;
    W.box(1.6, 0.1, 0.42, [0, 0.46, 0], { color: C.plankLight });
    W.box(1.6, 0.36, 0.08, [0, 0.82, -0.2, -0.12, 0, 0], { color: C.plank });
    for (const s of [-1, 1]) { W.box(0.1, 0.66, 0.4, [s * 0.68, 0.13, 0], { color: C.timber }); W.box(0.08, 0.5, 0.08, [s * 0.68, 0.72, -0.2, -0.12, 0, 0], { color: C.timber }); }
    ps.box(0, 0.3, 0, 0.8, 0.3, 0.25);
    ps.spot(`seat:${name}`, 0, 0.5, 0.05);
  });
}

/** Three cork floats mark the splash landing when the glide course is idle. */
export function splashFloats(ps: PropSet, x: number, y: number, z: number, radius: number): void {
  for (const angle of [0.64, 2.83, 4.91]) {
    const fx = x + Math.cos(angle) * radius, fz = z + Math.sin(angle) * radius;
    ps.wood.ico(0.19, 1, [fx, y + 0.04, fz, 0, angle, 0, 1.36, 0.65, 0.9], { color: 0x976739, colorTop: 0xd1ad68, flat: true });
    ps.wood.limb(fx, y - 0.2, fz, fx + 0.025, y + 0.37, fz, 0.018, 0.012, 5, { color: C.timber });
    ps.air.box(0.17, 0.09, 0.015, [fx + 0.085, y + 0.32, fz, 0.16, -0.14, -0.1], { color: RIBBON_RED, sway: [0.12, 0.05] });
  }
}

/** Ribbon-wrapped hoop suspended above the airborne section of the course. */
export function ribbonHoop(ps: PropSet, x: number, y: number, z: number, ry: number, R: number, seed: number): void {
  const r = mulberry32(seed);
  ps.at(x, y, z, ry, 1, () => {
    ps.air.add(new THREE.TorusGeometry(R, 0.3, 6, 30), { color: RIBBON_CREAM, glow: 0.3, sway: [0.05, 0.05] });
    const n = Math.round(R * 5);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.7, 0, a, 'ZXY')), new THREE.Vector3(1, 1, 1));
      ps.air.add(new THREE.BoxGeometry(0.2, 0.72, 0.68), { color: RIBBON_RED, glow: 0.22, flat: true, sway: [0.05, 0.05] }, m);
    }
    ps.air.ico(0.34, 0, [0, R + 0.1, 0], { color: C.clothGold });
    for (let i = 0; i < 4; i++) {
      const a = -Math.PI / 2 + (i - 1.5) * 0.32, len = 2.6 + r() * 1.6;
      const col = i % 2 ? RIBBON_RED : RIBBON_CREAM;
      ps.air.box(0.22, len, 0.02, [Math.cos(a) * R + (r() - 0.5) * 0.3, Math.sin(a) * R - len / 2, 0, 0, r() * 0.6, (r() - 0.5) * 0.15], { color: col, colorTop: col, sway: [0.9, 0.1], flat: true });
    }
  });
}

/** A straw archery butt facing local +z: boss of radius R with painted rings, on an A-frame. Centre at height cy. */
export function strawButt(ps: PropSet, cy: number, R: number, seed: number): void {
  const W = ps.wood, L = ps.leaf;
  const r = mulberry32(seed);
  const B = R * 1.25;
  W.cyl(B, B, 0.5, 14, [0, cy, -0.25, Math.PI / 2, 0, 0], { color: 0xc49a48, colorTop: 0xe6c768, lumpy: 0.03, seed });
  const rings: [number, number][] = [[1.0, 0xf2ead8], [0.8, 0x2f3238], [0.6, C.clothBlue], [0.4, 0xd23a3a], [0.2, C.clothGold]];
  rings.forEach(([f, col], i) => W.cyl(R * f, R * f, 0.02, 14, [0, cy, 0.25 + i * 0.012, Math.PI / 2, 0, 0], { color: col, flat: true }));
  // straw wisps round the edge
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + r(); L.cone(0.06, 0.35, 3, [Math.cos(a) * B, cy + Math.sin(a) * B, 0, 0, 0, a - Math.PI / 2], { color: 0xd9b860, sway: [0, 0.3] }); }
  // A-frame
  for (const s of [-1, 1]) {
    W.limb(s * B * 0.8, -0.2, 0.15, s * B * 0.55, cy + B * 0.85, -0.3, 0.07, 0.06, 4, { color: C.timber });
    W.limb(s * B * 0.7, -0.2, -1.1, s * B * 0.55, cy + B * 0.85, -0.35, 0.06, 0.05, 4, { color: C.timber });
  }
  W.limb(-B * 0.75, cy - B * 0.95, -0.1, B * 0.75, cy - B * 0.95, -0.1, 0.06, 0.06, 4, { color: C.timberLight });
  ps.box(0, cy, -0.25, B, B + 0.05, 0.3);
}

/** A hay rick: a thatched round stack with a pole through its top. */
export function hayRick(ps: PropSet, x: number, y: number, z: number, s: number, seed: number): void {
  const r = mulberry32(seed);
  ps.wood.lathe([[0, 0], [1.4, 0], [1.6, 0.9], [1.5, 1.6], [1.0, 2.5], [0.3, 3.1], [0, 3.2]], 10, [x, y - 0.1, z, 0, r() * 6, 0, s], { color: 0xb8913e, colorTop: 0xe6c768, lumpy: 0.07, seed, flat: true });
  ps.wood.limb(x, y + 2.9 * s, z, x, y + 3.9 * s, z, 0.06, 0.04, 4, { color: C.timber });
  ps.wood.lathe([[0, 2.9], [0.55, 2.75], [0.5, 2.7]], 8, [x, y, z, 0, 0, 0, s], { color: 0x8a6a3a });
  ps.cyl(x, y + 1.4 * s, z, 1.5 * s, 1.5 * s);
}

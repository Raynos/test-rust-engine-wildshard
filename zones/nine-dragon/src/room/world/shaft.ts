// What joins the levels: the cut edges of the slabs, the stairs inside the small wells, and the pagoda hung in the
// Throat. The original also built a cheap ring of houses for every level not yet loaded; the engine makes its
// own far look, so those are gone.
import * as THREE from 'three';
import { LevelCtx } from './ctx.ts';
import type { BoxCol, TriCol, Anchor, PropSpot } from './ctx.ts';
import { CABLE, PAGODA } from './rail.ts';
import { NEON } from './theme.ts';
import { walkFan } from './lmkit.ts';
import { THEMES } from './theme.ts';
import type { SignAtlas } from './signs.ts';
import { WELLS, LEVEL_COUNT, WORLD_HALF, floorY, SLAB_T, wellPierces } from '../core/constants.ts';
import type { WellDef } from '../core/constants.ts';
import { GeoBuilder, mul, rgb, type RGB } from './geo.ts';
import * as K from './kit.ts';

export interface ShaftBuild {
  /** what each level holds (index = level) */
  groups: (THREE.Group | null)[];
  /** colliders and grapple points */
  colliders: BoxCol[];
  tris: TriCol;
  anchors: Anchor[];
  spots: PropSpot[];
}

// ---- the well stairs: one helix of stone steps clinging to the inside of each minor well,
// flat for a few metres wherever it passes a street so you can step off.
const STAIR_TURN = Math.PI * 2 * 0.86;
const STAIR_W = 3.3;
const STAIR_LAND = 8; // metres of flat landing
const STAIR_BASE: Record<string, number> = { ink: 0.6, coin: 2.4, lantern: -2.2, rain: -0.9 };

export function hasStair(w: WellDef): boolean {
  return w.id in STAIR_BASE;
}
/** angle at which the flight up from `level` starts (the landing ends here) */
export function stairAngle(w: WellDef, level: number): number {
  return STAIR_BASE[w.id] + (level - w.from) * STAIR_TURN;
}
/** rim openings on `level` where the stair landing meets the street */
export function stairGaps(w: WellDef, level: number): { a: number; w: number }[] {
  if (!hasStair(w) || !wellPierces(w, level)) return [];
  const land = STAIR_LAND / w.r;
  return [{ a: stairAngle(w, level) - land / 2, w: land / 2 - 0.02 }];
}

/** The server pagoda: a drum of four halls hung in the Throat under the Crown, with a ramp winding down its outside. */
function buildPagoda(sk: LevelCtx) {
  const g = sk.g, th = THEMES[8], R = PAGODA.r, hubY = PAGODA.hubY;
  const dark = mul(th.roof, 0.5), red = mul(th.cinnabar, 0.55), gold = th.gold, stone = mul(th.stone, 0.8);
  const oct = (r: number, n = 16) => { const p: number[][] = []; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; p.push([Math.cos(a) * r, Math.sin(a) * r]); } return p; };
  const near = (a: number, b: number, w: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < w;
  // ---- the hub: where the Crown's three bridges meet
  g.cyl('ground', 0, hubY - 1.2, 0, R, R, 1.2, 16, stone, { params: [1, 0, 0, 0] });
  walkFan(sk, oct(R), hubY);
  g.cyl('solid', 0, hubY - 1.3, 0, R + 0.3, R + 0.3, 0.2, 16, gold, { caps: false, params: [0.3, 0, 0, 0] });
  const hubGaps = [-Math.PI / 2, Math.PI / 6, (Math.PI * 5) / 6, PAGODA.doors[0] + 0.1];
  for (let i = 0; i < 16; i++) {
    const a0 = (i / 16) * Math.PI * 2, a1 = ((i + 1) / 16) * Math.PI * 2;
    if (hubGaps.some((q) => near((a0 + a1) / 2, q, 0.24))) continue;
    K.balustrade(sk, [[Math.cos(a0) * (R - 0.3), Math.sin(a0) * (R - 0.3)], [Math.cos(a1) * (R - 0.3), Math.sin(a1) * (R - 0.3)]], hubY, false, 'iron');
  }
  // ---- four halls
  const ys = [hubY, ...PAGODA.tiers];
  for (let t = 0; t < 4; t++) {
    const yT = PAGODA.tiers[t], top = ys[t] - (t === 0 ? 1.2 : 0.6), h = top - yT, door = PAGODA.doors[t + 1];
    g.cyl('ground', 0, yT - 0.6, 0, R, R, 0.6, 16, mul(stone, 0.9), { params: [1, 0, 0, 0] });
    walkFan(sk, oct(R), yT);
    g.cyl('solid', 0, yT - 0.75, 0, R + 0.5, R + 0.5, 0.3, 16, gold, { caps: false, params: [0.3, 0, 0, 0] });
    for (let i = 0; i < 24; i++) {
      const a0 = (i / 24) * Math.PI * 2, a1 = ((i + 1) / 24) * Math.PI * 2, am = (a0 + a1) / 2;
      const ax = Math.cos(a0) * (R - 0.3), az = Math.sin(a0) * (R - 0.3), bx = Math.cos(a1) * (R - 0.3), bz = Math.sin(a1) * (R - 0.3);
      const len = Math.hypot(bx - ax, bz - az), rot = Math.atan2(-(bz - az), bx - ax), mx = (ax + bx) / 2, mz = (az + bz) / 2;
      g.box('solid', ax, yT + h / 2, az, 0.7, h, 0.7, red, { rotY: -a0 });
      if (near(am, door, 0.14)) {
        // the door: a lintel and a lit frame
        g.box('solid', mx, yT + h / 2 + 2, mz, len, h - 4, 0.5, dark, { rotY: rot });
        sk.col(mx, yT + h / 2 + 2, mz, len, h - 4, 0.5, rot);
        g.box('neon', mx, yT + 4, mz, len, 0.12, 0.6, NEON.violet, { rotY: rot, params: [2.6, 0, 0, 0] });
        continue;
      }
      g.box('solid', mx, yT + h / 2, mz, len, h, 0.5, dark, { rotY: rot, grad: 0.3 });
      sk.col(mx, yT + h / 2, mz, len, h, 0.5, rot);
      // server light bleeding through the lattice, inside and out
      const colN = (i + t) % 3 === 0 ? NEON.cyan : NEON.violet;
      for (let k = 0; k < 3; k++) g.box('neon', mx, yT + 1.6 + k * ((h - 3) / 2), mz, len * 0.55, 0.5, 0.62, colN, { rotY: rot, params: [1.1 + ((i * 7 + k * 3) % 5) * 0.25, 0, 0, 0.5] });
    }
    // racks: the abbot's congregation
    const nR = t === 3 ? 0 : 6;
    for (let i = 0; i < nR; i++) {
      const a = (i / nR) * Math.PI * 2 + t * 0.5 + 0.3;
      if (near(a, door, 0.5)) continue;
      const px = Math.cos(a) * 8.2, pz = Math.sin(a) * 8.2;
      g.box('solid', px, yT + 1.7, pz, 1.2, 3.4, 2.6, [0.05, 0.06, 0.09], { rotY: -a });
      for (let k = 0; k < 5; k++) g.box('neon', px - Math.cos(a) * 0.62, yT + 0.5 + k * 0.62, pz - Math.sin(a) * 0.62, 0.04, 0.1, 2.0, k % 2 ? NEON.cyan : NEON.jade, { rotY: -a, params: [1.8, 0, 0, 0.8] });
      sk.col(px, yT + 1.7, pz, 1.2, 3.4, 2.6, -a);
    }
    if (t < 3) {
      g.cyl('solid', 0, yT, 0, 1.3, 1.3, h, 8, [0.06, 0.07, 0.1]);
      g.cyl('neon', 0, yT, 0, 1.36, 1.36, h, 4, NEON.violet, { caps: false, params: [1.6, 0, 0, 0.2], rot: 0.4 });
      sk.col(0, yT + h / 2, 0, 2.3, h, 2.3);
    } else {
      // the root: the vein ends in a knot of light above the last hall
      g.ball('neon', 0, top - 1.8, 0, 1.5, 1.5, 1.5, NEON.violet, { params: [2.6, 0, 0, 0.3], seg: 8, rings: 6 });
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; K.cable(sk, [0, top - 1.2, 0], [Math.cos(a) * 12.6, yT + 5 + (i % 3), Math.sin(a) * 12.6], 2.2, 0.06); }
      sk.spot('arena', 0, yT, 0, 0, { id: 'pagoda_root', r: 12 });
    }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.78 + t; K.lantern(sk, Math.cos(a) * 11.6, yT + h - 1, Math.sin(a) * 11.6, 0.5, NEON.violet, 0); }
  }
  // tapering root under the last hall
  g.cyl('solid', 0, PAGODA.tiers[3] - 8, 0, 1.2, R, 7.4, 16, dark);
  // ---- the outside ramp, door to door
  const A0 = PAGODA.doors[0], A1 = PAGODA.doors[4] + 0.22, LW = 0.2, SPAN = 2.1;
  const yAt = (a: number) => {
    const k = Math.min(3, Math.max(0, Math.floor((a - A0) / SPAN)));
    const u = a - PAGODA.doors[k], f0 = k === 0 ? 0.12 : LW;
    return ys[k] - 10 * Math.min(1, Math.max(0, (u - f0) / (SPAN - LW - f0)));
  };
  const rIn = R + 0.15, rOut = R + 3.0;
  const P = (a: number, r: number, dy = 0) => [Math.cos(a) * r, yAt(a) + dy, Math.sin(a) * r];
  const N = Math.ceil((A1 - A0) / 0.085);
  const id = g.nextId();
  for (let i = 0; i < N; i++) {
    const t0 = A0 + ((A1 - A0) * i) / N, t1 = A0 + ((A1 - A0) * (i + 1)) / N;
    const i0 = P(t0, rIn), i1 = P(t1, rIn), o0 = P(t0, rOut), o1 = P(t1, rOut);
    g.quad('ground', i0, i1, o1, o0, stone, id, undefined, [1, 0, 0, 0]);
    sk.walkQuad(i0, i1, o1, o0);
    g.quad('solid', P(t0, rOut, -0.5), P(t1, rOut, -0.5), P(t1, rIn, -0.5), P(t0, rIn, -0.5), dark, id);
    g.beam('solid', P(t0, rOut, -0.3), P(t1, rOut, -0.3), 0.3, 0.7, dark, id);
    const p0 = P(t0, rOut - 0.12), p1 = P(t1, rOut - 0.12);
    g.box('solid', p0[0], p0[1] + 0.6, p0[2], 0.14, 1.2, 0.14, dark, { id });
    g.beam('solid', [p0[0], p0[1] + 1.1, p0[2]], [p1[0], p1[1] + 1.1, p1[2]], 0.12, 0.12, gold, id, [0.25, 0, 0, 0]);
    g.beam('solid', [p0[0], p0[1] + 0.55, p0[2]], [p1[0], p1[1] + 0.55, p1[2]], 0.05, 0.05, dark, id);
    const len = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]), lo = Math.min(p0[1], p1[1]), hi = Math.max(p0[1], p1[1]) + 1.2;
    sk.col((p0[0] + p1[0]) / 2, (lo + hi) / 2, (p0[2] + p1[2]) / 2, len + 0.1, hi - lo, 0.2, Math.atan2(-(p1[2] - p0[2]), p1[0] - p0[0]));
    if (i % 7 === 3) { K.lantern(sk, p0[0], p0[1] + 2.6, p0[2], 0.3, NEON.violet, 0); g.box('solid', p0[0], p0[1] + 1.9, p0[2], 0.08, 1.5, 0.08, dark, { id }); sk.anchor(p0[0], p0[1] + 3, p0[2]); }
    if (i % 5 === 0) g.beam('solid', P(t0, rOut, -0.5), [Math.cos(t0) * (R - 0.2), yAt(t0) - 3.4, Math.sin(t0) * (R - 0.2)], 0.2, 0.2, dark, id);
  }
  // end stop + gates
  { const e = P(A1, (rIn + rOut) / 2); sk.col(e[0], e[1] + 0.7, e[2], 0.3, 1.4, 3.2, -A1); g.box('solid', e[0], e[1] + 0.6, e[2], 0.2, 1.2, 3.0, dark, { rotY: -A1 }); }
  for (let k = 0; k < 4; k++) {
    const a = PAGODA.doors[k] + (k === 0 ? 0.1 : LW + 0.06);
    sk.spot('gate', Math.cos(a) * (rIn + rOut) / 2, yAt(a), Math.sin(a) * (rIn + rOut) / 2, -a, { id: k === 0 ? 'door_pagoda' : `pagoda_gate_${k}`, w: 3 });
  }
}

function buildStairs(sk: LevelCtx, builders: GeoBuilder[]) {
  for (const w of WELLS) {
    if (!hasStair(w)) continue;
    const rIn = w.r - STAIR_W - 0.1, rOut = w.r - 0.1;
    const land = STAIR_LAND / w.r;
    for (let L = w.from; L < w.to; L++) {
      const th = THEMES[L], g = (sk.g = builders[L]);
      const ya = floorY(L), yb = floorY(L + 1);
      const a0 = stairAngle(w, L), a1 = a0 + STAIR_TURN;
      const N = Math.ceil((STAIR_TURN * w.r) / 1.5);
      const id = g.nextId();
      const stone = mul(th.stone, 0.9), dark = mul(th.stone, 0.45);
      const yAt = (a: number) => ya + (yb - ya) * Math.min(1, (a - a0) / (STAIR_TURN - land));
      const P = (a: number, r: number, dy = 0) => [w.x + Math.cos(a) * r, yAt(a) + dy, w.z + Math.sin(a) * r];
      for (let i = 0; i < N; i++) {
        const t0 = a0 + (STAIR_TURN * i) / N, t1 = a0 + (STAIR_TURN * (i + 1)) / N;
        const flat = yAt(t0) >= yb - 0.001;
        const i0 = P(t0, rIn), i1 = P(t1, rIn), o0 = P(t0, rOut), o1 = P(t1, rOut);
        g.quad('ground', i0, i1, o1, o0, stone, id, undefined, [1, 0, 0, 0]);
        sk.walkQuad(i0, i1, o1, o0);
        // underside + stringers
        g.quad('solid', P(t0, rOut, -0.5), P(t1, rOut, -0.5), P(t1, rIn, -0.5), P(t0, rIn, -0.5), dark, id);
        g.beam('solid', P(t0, rIn, -0.3), P(t1, rIn, -0.3), 0.3, 0.7, dark, id);
        g.beam('solid', P(t0, rOut, -0.3), P(t1, rOut, -0.3), 0.3, 0.7, dark, id);
        // risers: a dark ruled line across every tread
        if (!flat) g.beam('solid', P(t0, rIn + 0.1, 0.02), P(t0, rOut - 0.1, 0.02), 0.12, 0.06, dark, id);
        // inner rail (cinnabar), always; outer rail except along the landing where you step off
        const rail = (r: number, col: readonly [number, number, number], open: boolean) => {
          if (open) return;
          const p0 = P(t0, r), p1 = P(t1, r);
          g.box('solid', p0[0], p0[1] + 0.6, p0[2], 0.16, 1.2, 0.16, col, { id });
          g.beam('solid', [p0[0], p0[1] + 1.1, p0[2]], [p1[0], p1[1] + 1.1, p1[2]], 0.12, 0.12, mul(col, 1.15), id);
          g.beam('solid', [p0[0], p0[1] + 0.55, p0[2]], [p1[0], p1[1] + 0.55, p1[2]], 0.05, 0.05, col, id);
          const len = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
          const lo = Math.min(p0[1], p1[1]), hi = Math.max(p0[1], p1[1]) + 1.15;
          sk.col((p0[0] + p1[0]) / 2, (lo + hi) / 2, (p0[2] + p1[2]) / 2, len + 0.1, hi - lo, 0.2, Math.atan2(-(p1[2] - p0[2]), p1[0] - p0[0]));
        };
        rail(rIn + 0.12, th.cinnabar, false);
        // the outer side is open along the landing, and for the first steps of the next flight (the street rail is there)
        rail(rOut - 0.12, mul(th.dark, 1.6), flat || yAt(t0) - ya < 0.05);
        // hangers up to the slab, lanterns and grapple points
        if (i % 6 === 3) {
          const p = P((t0 + t1) / 2, rIn + 0.12);
          g.beam('solid', [p[0], p[1] + 1.2, p[2]], [p[0], Math.min(p[1] + 16, yb - SLAB_T), p[2]], 0.05, 0.05, dark, id);
          K.lantern(sk, p[0], p[1] + 2.9, p[2], 0.3, undefined, 0);
          g.box('solid', p[0], p[1] + 2.0, p[2], 0.1, 1.9, 0.1, dark, { id });
          sk.anchor(p[0], p[1] + 3.4, p[2]);
        }
        if (i % 6 === 0) {
          // bracket back to the shaft wall
          const p = P(t0, rIn, -0.5), q = P(t0, rOut + 0.4, -3.2);
          g.beam('solid', p, q, 0.22, 0.22, dark, id);
        }
      }
      void a1;
    }
  }
}

export function buildShafts(atlas: SignAtlas): ShaftBuild {
  const builders = Array.from({ length: LEVEL_COUNT + 1 }, (_, L) => Object.assign(new GeoBuilder(250), { hidden: L < 5 }));
  const sk = new LevelCtx(5, THEMES[5], atlas, 'skeleton');
  const H = WORLD_HALF;
  for (let L = 1; L <= LEVEL_COUNT; L++) {
    const th = THEMES[L], g = builders[L], y0 = floorY(L), rimC = mul(th.stone, 0.5), low = mul(rimC, 0.7), tube = [2.2, 0, 0, 0];
    // The outer edge of the slab. The original left it open, so from the air a bright line of the sky screen below
    // showed under every street. That line carries the look from afar, so the edge glows in those colours.
    const under = L > 1 ? THEMES[L - 1] : null, h = under && rgb(under.skyHorizon), s0 = under && rgb(under.skyGlow);
    const band: RGB = h && s0 ? [h[0] + s0[0] * 0.4, h[1] + s0[1] * 0.4, h[2] + s0[2] * 0.4] : low, lit = under ? [1.5, 0, 0, 0] : undefined;
    for (const [ax, az, bx, bz] of [[-H, H, H, H], [H, H, H, -H], [H, -H, -H, -H], [-H, -H, -H, H]]) {
      const n = 4;
      for (let i = 0; i < n; i++) {
        const p = (t: number, y: number) => [ax + (bx - ax) * t, y, az + (bz - az) * t], s = i / n, e = (i + 1) / n;
        g.always(() => g.quad('solid', p(s, y0 - SLAB_T), p(e, y0 - SLAB_T), p(e, y0), p(s, y0), band, 0, undefined, lit, under ? undefined : rimC, [false, true]));
      }
      g.stay(() => g.beam('neon', [ax, y0 - 0.6, az], [bx, y0 - 0.6, bz], 0.16, 0.16, th.neon[0][0], undefined, tube));
    }
    for (const w of WELLS) {
      if (!wellPierces(w, L)) continue;
      const n = Math.max(28, Math.round(w.r * 1.5));
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        const p0 = [w.x + Math.cos(a0) * w.r, w.z + Math.sin(a0) * w.r], p1 = [w.x + Math.cos(a1) * w.r, w.z + Math.sin(a1) * w.r];
        // inner wall faces the well axis
        g.quad('solid', [p0[0], y0 - SLAB_T, p0[1]], [p1[0], y0 - SLAB_T, p1[1]], [p1[0], y0, p1[1]], [p0[0], y0, p0[1]], low, 0, undefined, undefined, rimC, [false, true]);
        // neon trim: one tube under the lip
        if (i % 2 === 0) {
          const rr = w.r - 0.12;
          g.beam('neon', [w.x + Math.cos(a0) * rr, y0 - 0.6, w.z + Math.sin(a0) * rr], [w.x + Math.cos(a1) * rr, y0 - 0.6, w.z + Math.sin(a1) * rr], 0.1, 0.1, th.neon[0][0], undefined, tube);
        }
        // girder ribs
        if (i % 4 === 0) g.box('solid', w.x + Math.cos(a0) * (w.r - 0.15), y0 - SLAB_T / 2, w.z + Math.sin(a0) * (w.r - 0.15), 0.5, SLAB_T, 0.5, mul(rimC, 0.6), { rotY: -a0 });
      }
    }
  }
  buildStairs(sk, builders);
  sk.g = builders[8];
  buildPagoda(sk);
  // the cable car line, top station to bottom
  for (const o of [-0.5, 0.5]) builders[5].beam('solid', [CABLE.a.x + o, CABLE.a.y + 2.2, CABLE.a.z], [CABLE.b.x + o, CABLE.b.y + 2.2, CABLE.b.z], 0.07, 0.07, [0.05, 0.06, 0.08]);
  return { groups: builders.map((g, L) => (L ? g.build(`shaft ${L} `) : null)), colliders: sk.colliders, tris: sk.tris, anchors: sk.anchors, spots: sk.spots };
}

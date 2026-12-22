// Hand-placed landmarks per level: the places with names, the set pieces, the things quests point at.
import type { LevelCtx } from './ctx.ts';
import type { WellDef } from '../core/constants.ts';
import { WELLS, WORLD_HALF, THROAT_BRIDGES } from '../core/constants.ts';
import { walkFan } from './lmkit.ts';
import { LOW } from './lm_low.ts';
import { HIGH } from './lm_high.ts';
import { mul, rgb } from './geo.ts';
import type { RGB } from './geo.ts';
import * as K from './kit.ts';
import { NEON } from './theme.ts';
import { travel } from '../../travel.ts';

export interface LandmarkDef {
  reserve?(c: LevelCtx): void;
  /** 0..1 — how much to keep buildings low and quiet around here */
  calm?(x: number, z: number): number;
  /** openings in a well's railing: angle + half-width (radians) */
  rimGaps?(w: WellDef): { a: number; w: number }[];
  build?(c: LevelCtx): void;
  /** replace the plain slab: flat [x, z] triangles (wound like slabTriangles) */
  ground?(c: LevelCtx): number[][];
  /** per megapillar: false = none here, or a tunnel through it */
  pillar?(x: number, z: number): false | { y: number; h: number; alongX: boolean } | undefined;
}

const THROAT = WELLS[0];

/** this level's bridges over the Dragon's Throat */
export function throatBridges(c: LevelCtx, style: 'red' | 'stone' | 'iron' = 'stone') {
  for (const [ax, az, bx, bz, bw] of THROAT_BRIDGES[c.level] ?? []) {
    const k = (THROAT.r + 0.4) / THROAT.r;
    const far = (x: number, z: number) => (Math.hypot(x, z) > THROAT.r - 2 ? [x * k, z * k] : [x, z]);
    const [x0, z0] = far(ax, az), [x1, z1] = far(bx, bz);
    bridge(c, x0, z0, x1, z1, bw, style);
  }
}

/** a bridge deck between two points at floor height, with lacquer rails, lantern posts and an arch below */
export function bridge(c: LevelCtx, ax: number, az: number, bx: number, bz: number, width = 5, style: 'red' | 'stone' | 'iron' = 'red', y = c.y0) {
  const dx = bx - ax, dz = bz - az;
  const len = Math.hypot(dx, dz);
  const ux = dx / len, uz = dz / len;
  const sx = -uz, sz = ux;
  const hw = width / 2;
  const id = c.g.nextId();
  const deckC = style === 'iron' ? c.theme.metal : mul(c.theme.stone, 0.95);
  const rot = Math.atan2(-dz, dx);
  const mx = (ax + bx) / 2, mz = (az + bz) / 2;
  c.g.box('ground', mx, y - 0.3, mz, len, 0.6, width, deckC, { rotY: rot, id, params: [1, 0, 0, 0] });
  c.col(mx, y - 0.3, mz, len, 0.6, width, rot);
  // edge beams
  for (const s of [-1, 1]) {
    c.g.beam('solid', [ax + sx * hw * s, y - 0.45, az + sz * hw * s], [bx + sx * hw * s, y - 0.45, bz + sz * hw * s], 0.5, 0.9, style === 'red' ? mul(c.theme.cinnabar, 0.7) : mul(deckC, 0.6), id);
    const n = Math.max(2, Math.round(len / 2.4));
    const pts: number[][] = [];
    for (let i = 0; i <= n; i++) pts.push([ax + dx * (i / n) + sx * (hw - 0.15) * s, az + dz * (i / n) + sz * (hw - 0.15) * s]);
    K.balustrade(c, pts, y, false, style);
    // lantern posts
    const np = Math.max(1, Math.round(len / 9));
    for (let i = 0; i < np; i++) {
      const t = (i + 0.5) / np;
      const px = ax + dx * t + sx * (hw - 0.15) * s, pz = az + dz * t + sz * (hw - 0.15) * s;
      c.g.box('solid', px, y + 1.9, pz, 0.12, 1.5, 0.12, c.theme.dark, { id });
      c.g.beam('solid', [px, y + 2.6, pz], [px - sx * 0.6 * s, y + 2.6, pz - sz * 0.6 * s], 0.06, 0.06, c.theme.dark, id);
      K.lantern(c, px - sx * 0.55 * s, y + 2.55, pz - sz * 0.55 * s, 0.26);
      c.anchor(px, y + 2.8, pz);
    }
  }
  // arch ribs under the deck
  const seg = 10;
  for (const s of [-0.7, 0.7]) {
    let prev: number[] | null = null;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const drop = 0.9 + 4.2 * Math.pow(2 * t - 1, 2);
      const p = [ax + dx * t + sx * hw * s, y - drop, az + dz * t + sz * hw * s];
      if (prev) c.g.beam('solid', prev, p, 0.4, 0.5, mul(deckC, 0.55), id);
      if (i > 0 && i < seg && i % 2 === 0) c.g.beam('solid', p, [p[0], y - 0.6, p[2]], 0.18, 0.18, mul(deckC, 0.5), id);
      prev = p;
    }
  }
  c.glow(mx, mz, c.theme.lantern, 1.2, len * 0.5 + 4);
}

/** city gate at the end of an avenue; dir = outward unit vector */
export function cityGate(c: LevelCtx, dirX: number, dirZ: number, placeId: string) {
  const y = c.y0, H = WORLD_HALF;
  const id = c.g.nextId();
  const gx = dirX * (H - 7), gz = dirZ * (H - 7);
  const sx = -dirZ, sz = dirX;
  const st = mul(c.theme.stone, 0.8);
  const alongX = dirX !== 0; // gate depth axis is x
  const box = (lx: number, ly: number, ld: number, w: number, h: number, d: number, col: RGB, kind = 'solid', opts: any = {}) => {
    const px = gx + sx * lx + dirX * ld, pz = gz + sz * lx + dirZ * ld;
    c.g.box(kind, px, y + ly, pz, alongX ? d : w, h, alongX ? w : d, col, { id, ...opts });
    return [px, pz];
  };
  // piers
  for (const s of [-1, 1]) {
    const [px, pz] = box(s * 15.5, 5, 0, 17, 10, 13, st, 'solid', { grad: 0.35 });
    c.col(px, y + 5, pz, alongX ? 13 : 17, 10, alongX ? 17 : 13);
    box(s * 15.5, 10.3, 0, 18, 0.6, 14, mul(st, 1.15));
    // crenel lanterns
    const [lx, lz] = [gx + sx * s * 8.3 - dirX * 6.9, gz + sz * s * 8.3 - dirZ * 6.9];
    K.lantern(c, lx, y + 6.5, lz, 0.6);
  }
  // lintel over the arch
  const [ax2, az2] = box(0, 9.2, 0, 14, 2.6, 13, mul(st, 0.9));
  c.col(ax2, y + 9.2, az2, alongX ? 13 : 14, 2.6, alongX ? 14 : 13);
  // arch reveal: cinnabar doors swung open
  for (const s of [-1, 1]) box(s * 6.6, 3.9, -6.0, 0.5, 7.8, 1.4, c.theme.cinnabar, 'solid', { grad: 0.3 });
  // tower
  box(0, 13.2, 0, 34, 5.2, 9, c.theme.plaster, 'solid', { grad: 0.2 });
  for (let i = -5; i <= 5; i++) {
    for (const d of [-4.6, 4.6]) {
      const px = gx + sx * i * 3.3 + dirX * d, pz = gz + sz * i * 3.3 + dirZ * d;
      c.g.cyl('solid', px, y + 10.6, pz, 0.26, 0.24, 5.2, 6, c.theme.cinnabar, { id });
    }
  }
  // windows of warm paper along the tower
  for (let i = -5; i < 5; i++) {
    const px = gx + sx * (i + 0.5) * 3.3 - dirX * 4.56, pz = gz + sz * (i + 0.5) * 3.3 - dirZ * 4.56;
    c.g.box('solid', px, y + 13.4, pz, alongX ? 0.1 : 2.3, 2.6, alongX ? 2.3 : 0.1, rgb(0xb89860), { id, params: [1.0, 0, 0, 0] });
  }
  const rot = alongX ? Math.PI / 2 : 0;
  c.g.roof(gx, y + 15.8, gz, 40, 14, 4.6, c.theme.roof, { rotY: rot, lift: 1.5, id });
  c.g.roof(gx, y + 10.6, gz, 38, 15.5, 1.3, c.theme.roof, { rotY: rot, lift: 0.8, ridge: 0, id });
  // name board facing the city
  const t = c.atlas.horizontal[0];
  K.boardSign(c, gx - dirX * 6.6, y + 9.2, gz - dirZ * 6.6, -dirX, -dirZ, 9, NEON.gold, t, 2.4);
  // bridge off the edge of the world, into mist; in the travel version the shared road begins here instead
  if (!travel.on) bridge(c, dirX * H, dirZ * H, dirX * (H + 60), dirZ * (H + 60), 13, 'stone');
  if (!travel.on) c.g.box('ground', dirX * (H - 3), y - 0.3, dirZ * (H - 3), alongX ? 8 : 14, 0.6, alongX ? 14 : 8, c.theme.ground, { id });
  c.glow(gx - dirX * 8, gz - dirZ * 8, NEON.gold, 2.4, 16);
  c.place(placeId, gx - dirX * 14, gz - dirZ * 14, 10);
}

// ---------------------------------------------------------------- level 5: Taiping Ward

const SQ = { x0: -46, x1: 46, z0: 52, z1: 132 };
const TEA = { x0: -86, z0: 68, x1: -54, z1: 110 };
const SHRINE = { x0: 54, z0: 62, x1: 80, z1: 92 };

const L5: LandmarkDef = {
  reserve(c) {
    c.markRect(SQ.x0, SQ.z0, SQ.x1, SQ.z1, 2);
    c.markRect(TEA.x0 - 6, TEA.z0 - 2, TEA.x1 + 8, TEA.z1 + 2, 2);
    c.markRect(SHRINE.x0 - 8, SHRINE.z0 - 3, SHRINE.x1 + 3, SHRINE.z1 + 10, 2);
    const H = WORLD_HALF;
    c.markRect(-25, H - 17, 25, H, 2);
    c.markRect(-25, -H, 25, -H + 17, 2);
    c.markRect(H - 17, -25, H, 25, 2);
    c.markRect(-H, -25, -H + 17, 25, 2);
  },
  calm(x, z) {
    const d = Math.hypot(x, z - 92);
    return Math.max(0, 1 - d / 150);
  },
  rimGaps(w) {
    if (w.id !== 'throat') return [];
    const hw = (travel.on ? 7.6 : 3.4) / w.r;
    return [{ a: 0, w: hw }, { a: Math.PI / 2, w: hw }, { a: Math.PI, w: hw }, { a: -Math.PI / 2, w: hw }];
  },
  build(c) {
    const y = c.y0, r = c.rng;
    const st = c.theme.stone;
    // --- Nine Dragon Square: pale stone dais with a gold-ringed medallion
    // A road crosses it in the travel version, so there it is paving a wheel does not feel.
    const idS = c.g.nextId(), k = travel.on ? 0.6 : 1;
    c.g.box('ground', 0, y + 0.06 * k, 92, 78, 0.12 * k, 70, mul(st, 1.05), { id: idS, params: [1, 0, 0, 0] });
    c.g.cyl('ground', 0, y + 0.12 * k, 92, 13, 13, 0.06 * k, 40, mul(st, 1.25), { id: idS, params: [1, 0, 0, 0] });
    c.g.cyl('solid', 0, y + 0.13 * k, 92, 13.4, 13.4, 0.06 * k, 40, c.theme.gold, { caps: false, params: [0.15, 0, 0, 0] });
    c.g.cyl('ground', 0, y + 0.18 * k, 92, 4.2, 4.2, 0.05 * k, 24, mul(st, 0.7), { id: idS, params: [1, 0, 0, 0] });
    c.g.cyl('solid', 0, y + 0.19 * k, 92, 4.4, 4.4, 0.05 * k, 24, c.theme.gold, { caps: false, params: [0.15, 0, 0, 0] });
    c.place('square', 0, 92, 30);
    c.place('spawn', 0, 106, 3);

    // --- paifang + lions on the south side
    K.paifang(c, 0, 131, 0, travel.on ? 37 : 18, c.atlas.horizontal[1], travel.on ? 0.5 : 0);
    K.stoneLion(c, travel.on ? -13 : -11.5, 126, Math.PI);
    K.stoneLion(c, travel.on ? 13 : 11.5, 126, Math.PI);

    // --- the wishing tree
    K.tree(c, -27, 88, 12, 9, true);
    const ring = c.g.nextId();
    c.g.cyl('solid', -27, y, 88, 3.2, 3.0, 0.7, 10, mul(st, 0.9), { id: ring });
    c.col(-27, y + 0.35, 88, 5.4, 0.7, 5.4);
    K.incenseBurner(c, -21.5, 93.5, 0.8);
    c.place('wishing_tree', -22, 92, 6);

    // --- bounty wall on the east side
    {
      const bx = 41.5, bz = 96, len = 16, id = c.g.nextId();
      c.solid('solid', bx, y + 2.1, bz, 0.8, 4.2, len, mul(c.theme.plaster, 0.92), { id, grad: 0.3 });
      c.g.roof(bx, y + 4.2, bz, 3.2, len + 1.6, 1.1, c.theme.roof, { lift: 0.5, id });
      for (const pz of [bz - len / 2, bz, bz + len / 2]) c.g.cyl('solid', bx - 0.45, y, pz, 0.22, 0.2, 4.2, 6, c.theme.cinnabar, { id });
      // pasted bounty notices
      for (let i = 0; i < 26; i++) {
        const pz = bz + r.range(-len / 2 + 0.6, len / 2 - 0.6), py = y + r.range(1.0, 3.5);
        const pw = r.range(0.45, 0.8), ph = pw * r.range(1.2, 1.5);
        const tone = r.chance(0.25) ? mul(c.theme.cinnabar, 1.1) : mul(rgb(0xd8cfb8), r.range(0.7, 1.05));
        c.g.box('solid', bx - 0.42, py, pz, 0.03, ph, pw, tone, { rotY: r.range(-0.06, 0.06) });
      }
      K.boardSign(c, bx - 0.42, y + 3.75, bz, -1, 0, 4.2, NEON.red, c.atlas.horizontal[11], 2.6);
      for (const pz of [bz - 5.5, bz + 5.5]) K.lantern(c, bx - 1.1, y + 3.7, pz, 0.34);
      c.place('bounty_wall', bx - 3, bz, 5);
    }

    // --- Jade Rabbit Teahouse (west)
    c.markRect(TEA.x0, TEA.z0, TEA.x1, TEA.z1, 1);
    K.shophouse(c, TEA, 3, { name: c.atlas.horizontal[2], grand: true });
    c.place('teahouse', TEA.x1 + 5, (TEA.z0 + TEA.z1) / 2, 6);
    for (let i = 0; i < 4; i++) {
      // tea tables under the eaves
      const tx = TEA.x1 + 3.2, tz = TEA.z0 + 6 + i * 9.6;
      c.g.cyl('solid', tx, y, tz, 0.08, 0.08, 0.7, 5, c.theme.timber);
      c.g.cyl('solid', tx, y + 0.7, tz, 0.75, 0.75, 0.07, 10, mul(c.theme.timber, 1.4));
      c.col(tx, y + 0.38, tz, 1.3, 0.76, 1.3);
      for (const a of [0.4, 2.5, 4.4]) c.g.cyl('solid', tx + Math.cos(a) * 1.15, y, tz + Math.sin(a) * 1.15, 0.2, 0.2, 0.42, 6, c.theme.timber);
      c.g.cyl('solid', tx + 0.1, y + 0.77, tz, 0.13, 0.1, 0.16, 6, rgb(0xd8d4c8));
      c.spot('seat', tx + Math.cos(0.4) * 1.15, y + 0.42, tz + Math.sin(0.4) * 1.15, 0.4 + Math.PI);
      K.lantern(c, tx, y + 3.6, tz, 0.3);
    }

    // --- Tin Hau shrine (east)
    c.markRect(SHRINE.x0, SHRINE.z0, SHRINE.x1, SHRINE.z1, 1);
    K.shophouse(c, SHRINE, 1, { name: c.atlas.horizontal[12], grand: true });
    K.incenseBurner(c, SHRINE.x0 - 4.5, (SHRINE.z0 + SHRINE.z1) / 2, 1.3);
    K.stoneLion(c, SHRINE.x0 - 2.2, SHRINE.z0 + 5, -Math.PI / 2);
    K.stoneLion(c, SHRINE.x0 - 2.2, SHRINE.z1 - 5, -Math.PI / 2);
    for (let i = 0; i < 5; i++) K.lantern(c, SHRINE.x0 - 1.2, y + 4.3, SHRINE.z0 + 3 + i * 6, 0.36);
    c.place('shrine', SHRINE.x0 - 6, (SHRINE.z0 + SHRINE.z1) / 2, 6);

    // --- lantern canopy over the square, strung from four masts
    const masts: number[][] = [[-40, 60], [40, 60], [40, 124], [-40, 124]];
    for (const [mx, mz] of masts) {
      c.g.cyl('solid', mx, y, mz, 0.3, 0.16, 11, 8, c.theme.cinnabar);
      c.g.cyl('solid', mx, y, mz, 0.6, 0.5, 0.8, 8, st);
      c.g.ball('solid', mx, y + 11.3, mz, 0.36, 0.36, 0.36, c.theme.gold, { params: [0.4, 0, 0, 0] });
      c.col(mx, y + 5.5, mz, 0.8, 11, 0.8);
      c.anchor(mx, y + 11.4, mz);
    }
    const top = (i: number) => [masts[i][0], y + 10.6, masts[i][1]];
    K.lanternString(c, top(0), top(1), 22, undefined, 0.34, 0.06);
    K.lanternString(c, top(3), top(2), 22, undefined, 0.34, 0.06);
    K.lanternString(c, top(0), top(2), 26, undefined, 0.3, 0.045);
    K.lanternString(c, top(1), top(3), 26, undefined, 0.3, 0.045);
    K.lanternString(c, top(0), top(3), 18, undefined, 0.3, 0.06);
    K.lanternString(c, top(1), top(2), 18, undefined, 0.3, 0.06);

    // --- stalls, benches, planters around the edge
    for (const [sx, sz, rot] of [[-34, 118, Math.PI / 2], [-34, 110, Math.PI / 2], [34, 118, -Math.PI / 2], [30, 70, -Math.PI / 2], [-12, 58, 0], [14, 58, 0]] as const) K.stall(c, sx, sz, rot, 3.4);
    for (const [bx, bz] of [[-10, 76], [10, 76], [-18, 104], [18, 108]] as const) {
      c.solid('solid', bx, y + 0.42, bz, 2.6, 0.14, 0.7, mul(c.theme.timber, 1.3));
      c.g.box('solid', bx - 1.0, y + 0.2, bz, 0.2, 0.4, 0.6, st);
      c.g.box('solid', bx + 1.0, y + 0.2, bz, 0.2, 0.4, 0.6, st);
    }
    for (const [px, pz] of [[-44, 80], [44, 80], [-44, 112], [44, 112], [travel.on ? -9 : -6, 54], [travel.on ? 9 : 6, 54]] as const) {
      c.solid('solid', px, y + 0.4, pz, 1.2, 0.8, 1.2, mul(st, 0.85), { grad: 0.3 });
      c.g.ball('solid_sway', px, y + 1.4, pz, 0.9, 0.9, 0.9, c.theme.foliage, { jitter: 0.15, params: [0, 0, 0, 0.15], cTop: mul(c.theme.foliage, 1.5) });
    }
    for (const lx of [-20, 20]) for (const lz of [64, 120]) K.lampPost(c, lx, lz, 5);

    // --- the Heart Pavilion, hung in the middle of the Dragon's Throat
    {
      // For travel both roads cross under it: twice the floor, four columns out of the way, and nothing in the middle.
      const big = travel.on, R = big ? 20 : 10.5, S = big ? 1.6 : 1, posts = big ? 4 : 8, id = c.g.nextId();
      c.g.cyl('ground', 0, y - 1.4, 0, R, R, 1.4, 8, mul(st, 1.0), { id, rot: Math.PI / 8, params: [1, 0, 0, 0] });
      c.g.cyl('solid', 0, y - 4.4, 0, 2.0, R - 1, 3.0, 8, mul(st, 0.6), { id, rot: Math.PI / 8 });
      const oct: number[][] = [];
      for (let i = 0; i < 8; i++) oct.push([Math.cos(Math.PI / 8 + (i / 8) * Math.PI * 2) * R, Math.sin(Math.PI / 8 + (i / 8) * Math.PI * 2) * R]);
      walkFan(c, oct, y);
      // railing between bridge mouths
      for (let i = 0; i < 8; i++) {
        const a = oct[i], b = oct[(i + 1) % 8];
        const mid = Math.atan2((a[1] + b[1]) / 2, (a[0] + b[0]) / 2);
        const isMouth = Math.abs(Math.sin(mid * 2)) < 0.3; // faces N/E/S/W
        if (!isMouth) K.balustrade(c, [[a[0] * 0.97, a[1] * 0.97], [(a[0] + b[0]) * 0.485, (a[1] + b[1]) * 0.485], [b[0] * 0.97, b[1] * 0.97]], y, false, 'red');
      }
      // columns + two-tier roof, which in the travel version clears 6 m over the crossing
      const up = big ? 1.2 : 0, top = y + up;
      for (let i = 0; i < posts; i++) {
        const a = (i / posts) * Math.PI * 2 + Math.PI / posts;
        const px = Math.cos(a) * (big ? 13.2 : 6.4), pz = Math.sin(a) * (big ? 13.2 : 6.4);
        c.g.cyl('solid', px, y, pz, 0.34, 0.3, 6.2 + up, 8, c.theme.cinnabar, { id });
        c.col(px, y + 3.1 + up / 2, pz, 0.7, 6.2 + up, 0.7);
        K.lantern(c, Math.cos(a) * (big ? 14.6 : 7.6), top + 5.6, Math.sin(a) * (big ? 14.6 : 7.6), 0.36);
      }
      c.g.cyl('solid', 0, top + 5.8, 0, 6.9 * S * (big ? 1.25 : 1), 6.9 * S * (big ? 1.25 : 1), 0.5, 8, mul(c.theme.cinnabar, 0.75), { id, rot: Math.PI / 8 });
      c.g.cyl('solid', 0, top + 5.5, 0, 7.0 * S * (big ? 1.25 : 1), 7.0 * S * (big ? 1.25 : 1), 0.14, 8, c.theme.gold, { id, rot: Math.PI / 8, params: [0.15, 0, 0, 0] });
      c.g.roof(0, top + 6.3, 0, 19.5 * S, 19.5 * S, 2.6, c.theme.roof, { lift: 1.5, ridge: 0, id });
      c.g.cyl('solid', 0, top + 7.6, 0, 3.6, 3.6, 2.6, 8, c.theme.plaster, { id, rot: Math.PI / 8 });
      c.g.cyl('solid', 0, top + 7.9, 0, 3.66, 3.66, 1.4, 8, rgb(0xb89860), { id, rot: Math.PI / 8, caps: false, params: [1.2, 0, 0, 0] });
      c.g.roof(0, top + 10.2, 0, 11.5, 11.5, 3.6, c.theme.roof, { lift: 1.1, ridge: 0, id });
      c.g.cyl('solid', 0, top + 13.6, 0, 0.3, 0.05, 3.4, 6, c.theme.gold, { id, params: [0.4, 0, 0, 0] });
      c.g.ball('solid', 0, top + 14.2, 0, 0.6, 0.6, 0.6, c.theme.gold, { id, params: [0.4, 0, 0, 0] });
      c.anchor(0, top + 17, 0);
      // the dragon seal altar
      if (!big) {
        c.g.cyl('solid', 0, y, 0, 1.6, 1.3, 1.0, 8, mul(st, 0.8), { id });
        c.col(0, y + 0.5, 0, 2.6, 1, 2.6);
      }
      c.g.ball('neon', 0, y + (big ? 6.6 : 2.0), 0, 0.42, 0.42, 0.42, NEON.jade, { params: [3.5, 0, 0, 0], seg: 8, rings: 5 });
      c.spot('seal', 0, y + 2.0, 0, 0, { level: 5 });
      c.glow(0, 0, NEON.jade, 3.0, 22);
      c.glow(0, 0, c.theme.lantern, 2.5, 26);
      // slender hangers to the slab above
      for (const [ax, az] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        c.g.beam('solid', [ax * 7.4 * S, y - 1, az * 7.4 * S], [ax * 27.6, c.y1 + 4, az * 27.6], 0.05, 0.05, c.theme.dark, id);
      }
      c.place('heart_pavilion', 0, 0, 9);
    }
    // four bridges out to the pavilion
    const R0 = THROAT.r + 0.4, R1 = travel.on ? 18.3 : 9.4, wide = travel.on ? 14.6 : 5.6;
    bridge(c, 0, R0, 0, R1, wide);
    bridge(c, 0, -R0, 0, -R1, wide);
    bridge(c, R0, 0, R1, 0, wide);
    bridge(c, -R0, 0, -R1, 0, wide);

    // --- the four gates
    cityGate(c, 0, 1, 'gate_south');
    cityGate(c, 0, -1, 'gate_north');
    cityGate(c, 1, 0, 'gate_east');
    cityGate(c, -1, 0, 'gate_west');
  },
};

export const LANDMARKS: Record<number, LandmarkDef> = { ...LOW, 5: L5, ...HIGH };

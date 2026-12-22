// Landmarks of the lower city: the Sump (1), Rust Foundry (2), Ghost Alleys (3), Lantern Market (4).
import * as THREE from 'three';
import type { LevelCtx } from './ctx.ts';
import { WORLD_HALF, WATER_Y } from '../core/constants.ts';
import { CELL_EDGE, LIFTS, travel } from '../../travel.ts';
import { mul, rgb } from './geo.ts';
import type { RGB } from './geo.ts';
import * as K from './kit.ts';
import { NEON } from './theme.ts';
import { bridge, throatBridges } from './landmarks.ts';
import type { LandmarkDef } from './landmarks.ts';
import { CABLE } from './rail.ts';
import { throatGaps, deck, stairs, wall, pool, liquid, dock, sealAltar, brazier, heap, banner, pavilion, teaTable, walkFan } from './lmkit.ts';

const H = WORLD_HALF;
const PAPER = rgb(0xe6e2d6);

/** ring of wall segments with openings (angles, radians) */
function ring(c: LevelCtx, x: number, z: number, r: number, h: number, th: number, n: number, gaps: number[], col: RGB, gapW = 0.2, y = c.y0, walk = false) {
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
    if (gaps.some((g) => Math.abs(Math.atan2(Math.sin(am - g), Math.cos(am - g))) < gapW)) continue;
    const ax = x + Math.cos(a0) * r, az = z + Math.sin(a0) * r, bx = x + Math.cos(a1) * r, bz = z + Math.sin(a1) * r;
    const len = Math.hypot(bx - ax, bz - az), rot = Math.atan2(-(bz - az), bx - ax);
    c.g.box(walk ? 'ground' : 'solid', (ax + bx) / 2, y + h / 2, (az + bz) / 2, len + 0.05, h, th, col, { rotY: rot, grad: walk ? 0 : 0.3, params: [1, 0, 0, 0] });
    c.col((ax + bx) / 2, y + h / 2, (az + bz) / 2, len + 0.05, h, th, rot);
  }
}

// ================================================================ level 4: Lantern Market

const L4: LandmarkDef = {
  reserve(c) {
    c.markRect(-13, -154, 13, -54, 2);
    c.markRect(-99, 52, -61, 94, 2);
    c.markCircle(140, 70, 19, 2);
    c.markRect(-225, 77, -176, 125, 2);
    c.markCircle(40, 150, 9, 2);
  },
  calm: (x, z) => Math.max(0, 1 - Math.hypot(x, z + 100) / 80) * 0.5,
  rimGaps: (w) => [...throatGaps(4, w), ...(w.id === 'throat' ? [{ a: Math.atan2(CABLE.b.z, CABLE.b.x), w: 0.09 }] : [])],
  build(c) {
    const y = c.y0, st = c.theme.stone, r = c.rng;
    throatBridges(c, 'stone');
    dock(c);

    // --- the Lantern Market: a street roofed with lanterns, stalls shoulder to shoulder
    K.paifang(c, 0, -55, 0, 20, c.atlas.horizontal[5]);
    K.paifang(c, 0, -153, 0, 20, c.atlas.horizontal[5]);
    let row = 0;
    for (let z = -149; z <= -59; z += 4.5, row++) {
      const col = row % 4 === 0 ? NEON.amber : row % 4 === 2 ? rgb(0xff5a3a) : undefined;
      K.lanternString(c, [-12.6, y + 8.4 + (row % 2) * 0.9, z], [12.6, y + 8.4 + (row % 2) * 0.9, z], 13, col, 0.3, 0.05);
    }
    for (let z = -144; z <= -64; z += 6.6) {
      if (Math.abs(z + 95) < 4) continue;
      K.stall(c, -10.2, z, Math.PI / 2, 3.6);
      K.stall(c, 10.2, z + 3.2, -Math.PI / 2, 3.6);
    }
    for (let z = -138; z <= -70; z += 17) {
      K.lantern(c, 0, y + 7.4, z, 0.85, NEON.amber);
      K.boardSign(c, -12.9, y + 11 + r.range(0, 3), z + 4, 1, 0, r.range(5, 8));
      K.boardSign(c, 12.9, y + 11 + r.range(0, 3), z - 4, -1, 0, r.range(5, 8));
    }
    c.glow(0, -100, NEON.amber, 5, 50);
    sealAltar(c, 0, -101);
    // sign gantry across the street: a way up to the lantern roof
    for (const s of [-1, 1]) {
      c.solid('solid', s * 12.4, y + 6.5, -95, 1.0, 13, 1.0, c.theme.dark, { grad: 0.3 });
      c.anchor(s * 12.4, y + 13.4, -95);
    }
    deck(c, 0, y + 12.6, -95, 25.8, 2.6, mul(c.theme.metal, 0.8), 0.3);
    K.balustrade(c, [[-12.4, -96.2], [12.4, -96.2]], y + 12.6, false, 'iron');
    K.boardSign(c, 0, y + 14.4, -93.8, 0, 1, 12, NEON.magenta, c.atlas.horizontal[5], 3.2);
    c.anchor(0, y + 14, -95);

    // --- cable car landing on the rim
    {
      const { x: sx, z: sz } = CABLE.b;
      deck(c, sx - 1, y, sz, 6.4, 6, mul(st, 1.05), 0.6);
      for (const s of [-1, 1]) c.solid('solid', sx + 1.6, y + 3.2, sz + s * 2.2, 0.4, 6.4, 0.4, c.theme.dark);
      c.g.box('solid', sx + 1.6, y + 6.5, sz, 0.6, 0.5, 5.2, c.theme.dark);
      K.boardSign(c, sx + 1.2, y + 7.4, sz, -1, 0, 4.6, NEON.amber, undefined, 2.6);
      K.lantern(c, sx - 3, y + 3.6, sz + 2.6, 0.4, NEON.amber); c.g.box('solid', sx - 3, y + 1.8, sz + 2.6, 0.1, 3.6, 0.1, c.theme.dark);
      c.spot('cablecar', CABLE.b.x, CABLE.b.y, CABLE.b.z, 0, { end: 'b' });
    }

    // --- Thirteen Orphans mahjong parlour
    K.shophouse(c, { x0: -97, z0: 54, x1: -63, z1: 80 }, 2, { name: c.atlas.horizontal[6], grand: true });
    for (const tx of [-90, -70]) teaTable(c, tx, 89);
    for (let i = 0; i < 5; i++) K.lantern(c, -94 + i * 7, y + 4.4, 81.6, 0.34);
    c.glow(-80, 86, NEON.amber, 3, 16);

    // --- the Cricket Pit: a ring of sand, a ring of benches, a ring of lanterns
    {
      const px = 140, pz = 70, gaps = [Math.PI / 2, -Math.PI / 2];
      c.g.cyl('ground', px, y + 0.02, pz, 9.4, 9.4, 0.08, 28, rgb(0xa89878), { params: [0, 0, 0, 0] });
      ring(c, px, pz, 9.7, 1.1, 0.4, 28, gaps, mul(c.theme.cinnabar, 0.85), 0.16);
      ring(c, px, pz, 11.6, 0.55, 1.5, 24, gaps, mul(c.theme.timber, 1.3), 0.2, y, true);
      ring(c, px, pz, 13.2, 1.1, 1.5, 24, gaps, mul(c.theme.timber, 1.2), 0.2, y, true);
      ring(c, px, pz, 14.8, 1.65, 1.5, 24, gaps, mul(c.theme.timber, 1.1), 0.2, y, true);
      const top: number[][] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.52;
        const mx = px + Math.cos(a) * 16.4, mz = pz + Math.sin(a) * 16.4;
        c.g.cyl('solid', mx, y, mz, 0.22, 0.14, 9, 6, c.theme.cinnabar);
        c.col(mx, y + 4.5, mz, 0.5, 9, 0.5);
        c.anchor(mx, y + 9.2, mz);
        top.push([mx, y + 8.8, mz]);
      }
      for (let i = 0; i < 6; i++) K.lanternString(c, top[i], [px, y + 7.2, pz], 7, i % 2 ? NEON.amber : undefined, 0.3, 0.05);
      K.lantern(c, px, y + 7.2, pz, 0.9, NEON.red);
      c.glow(px, pz, NEON.red, 4, 20);
    }

    // --- Auntie Seven's noodle stall on the Throat rim
    K.stall(c, -47.5, -24.5, 2.2, 4.2);
    for (const [tx, tz] of [[-43, -18], [-48, -15], [-41, -25]]) teaTable(c, tx, tz);
    K.lantern(c, -46, y + 3.6, -21, 0.4, NEON.amber);
    c.g.box('solid', -46, y + 1.8, -21, 0.1, 3.6, 0.1, c.theme.dark);
    // earth god shrine: a knee-high red box with a lamp
    c.solid('solid', -40, y + 0.45, -19.4, 0.9, 0.9, 0.7, c.theme.cinnabar);
    c.g.roof(-40, y + 0.9, -19.4, 1.5, 1.2, 0.5, c.theme.roof, { lift: 0.2 });
    K.lantern(c, -40, y + 0.75, -18.9, 0.12, NEON.red, 0);

    // --- Red Pole Den: a walled triad compound
    {
      const x0 = -223, x1 = -178, z0 = 79, z1 = 123, wc = mul(c.theme.plaster, 0.62);
      wall(c, x0, z0, x1, z0, 5.2, 0.9, wc, 0.9);
      wall(c, x0, z1, x1, z1, 5.2, 0.9, wc, 0.9);
      wall(c, x0, z0, x0, z1, 5.2, 0.9, wc, 0.9);
      wall(c, x1, z0, x1, 96.5, 5.2, 0.9, wc, 0.9);
      wall(c, x1, 105.5, x1, z1, 5.2, 0.9, wc, 0.9);
      // gate
      for (const gz of [96.5, 105.5]) c.solid('solid', x1, y + 3.4, gz, 1.3, 6.8, 1.3, c.theme.cinnabar, { grad: 0.3 });
      c.g.box('solid', x1, y + 6.6, 101, 1.5, 0.9, 10.4, mul(c.theme.cinnabar, 0.8));
      c.g.roof(x1, y + 7.0, 101, 4.4, 13, 1.6, c.theme.roof, { lift: 0.9 });
      K.boardSign(c, x1 + 0.8, y + 5.6, 101, 1, 0, 5, NEON.red, c.atlas.horizontal[8], 3);
      for (const gz of [95, 107]) { K.lantern(c, x1 + 1.3, y + 4.6, gz, 0.5, NEON.red); K.stoneLion(c, x1 + 2.4, gz, -Math.PI / 2); }
      K.shophouse(c, { x0: x0 + 2, z0: 88, x1: x0 + 18, z1: 114 }, 2, { grand: true });
      for (const [bx, bz] of [[-198, 86], [-198, 116], [-184, 86], [-184, 116]]) brazier(c, bx, bz, NEON.red);
      for (let i = 0; i < 5; i++) banner(c, x0 + 22 + i * 4.6, y + 4.8, z0 + 0.6, 0, 1, 1.5, 3.4, mul(c.theme.cinnabar, 0.9));
      for (let i = 0; i < 4; i++) { K.crate(c, -182 + r.range(-1, 1), 110 + i * 1.3, r.range(0.7, 1.1)); K.barrel(c, -200 + i * 1.1, 120.5); }
      // training posts
      for (const [tx, tz] of [[-196, 96], [-196, 106], [-190, 110]]) { c.g.cyl('solid', tx, y, tz, 0.16, 0.16, 1.9, 6, c.theme.timber); c.col(tx, y + 0.95, tz, 0.4, 1.9, 0.4); c.g.box('solid', tx, y + 1.3, tz, 1.1, 0.1, 0.1, c.theme.timber); }
      K.lanternString(c, [x0 + 1, y + 5.4, z0 + 1], [x1 - 1, y + 5.4, z1 - 1], 16, NEON.red, 0.28, 0.05);
      K.lanternString(c, [x0 + 1, y + 5.4, z1 - 1], [x1 - 1, y + 5.4, z0 + 1], 16, NEON.red, 0.28, 0.05);
      c.glow(-195, 101, NEON.red, 4, 26);
    }

    // --- the Blind Seer's booth
    pavilion(c, 40, 145.5, 5, 4.4, 3.2, { col: mul(c.theme.cinnabar, 0.8) });
    K.squareSign(c, 40, y + 4.6, 147.9, 0, 1, 2.2, NEON.violet);
    c.solid('solid', 40, y + 0.45, 146.6, 2.4, 0.9, 1.0, c.theme.timber);
    // the glowing abacus
    for (let i = 0; i < 7; i++) c.g.box('neon', 39.1 + i * 0.3, y + 1.05, 146.6, 0.12, 0.22, 0.12, i % 2 ? NEON.violet : NEON.cyan, { params: [2.4, 0, 0, 0] });
    c.glow(40, 148, NEON.violet, 2.4, 10);

    // --- the foot of the Lantern Well: a pool and the lantern tree
    {
      const px = 134, pz = 150;
      pool(c, px, pz, 9, y + 0.14, rgb(0x0a141c));
      c.g.cyl('solid', px, y, pz, 0.9, 0.5, 2.2, 8, mul(st, 0.8));
      c.g.cyl('solid', px, y + 2, pz, 0.3, 0.12, 17, 8, c.theme.cinnabar);
      c.col(px, y + 9, pz, 1.2, 19, 1.2);
      for (const [rr, hy, n] of [[5.5, 7, 12], [4, 11, 9], [2.4, 15, 6]] as const) {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + hy;
          c.g.beam('solid', [px, y + hy + 1.4, pz], [px + Math.cos(a) * rr, y + hy + 0.6, pz + Math.sin(a) * rr], 0.05, 0.05, c.theme.dark);
          K.lantern(c, px + Math.cos(a) * rr, y + hy + 0.5, pz + Math.sin(a) * rr, 0.42, i % 3 === 0 ? NEON.amber : undefined);
        }
        c.anchor(px, y + hy + 1.6, pz);
      }
      c.glow(px, pz, c.theme.lantern, 5, 26);
    }
  },
};

// ================================================================ level 3: Ghost Alleys

function paperFigure(c: LevelCtx, x: number, z: number, rot: number, s = 1) {
  const y = c.y0, id = c.g.nextId();
  c.g.cyl('solid', x, y, z, 0.3 * s, 0.16 * s, 1.15 * s, 6, PAPER, { id });
  c.g.ball('solid', x, y + 1.36 * s, z, 0.17 * s, 0.2 * s, 0.17 * s, PAPER, { id, seg: 6, rings: 4 });
  c.g.box('solid', x, y + 0.95 * s, z, 0.7 * s, 0.1 * s, 0.1 * s, PAPER, { id, rotY: rot });
  c.g.box('solid', x + Math.sin(rot) * 0.16 * s, y + 1.4 * s, z + Math.cos(rot) * 0.16 * s, 0.1 * s, 0.05 * s, 0.03, c.theme.cinnabar, { id, rotY: rot });
  c.col(x, y + 0.7 * s, z, 0.5 * s, 1.4 * s, 0.5 * s);
}
function paperHouse(c: LevelCtx, x: number, z: number, s: number, rot = 0) {
  const y = c.y0, id = c.g.nextId();
  c.solid('solid', x, y + s * 0.55, z, s * 1.4, s * 1.1, s, PAPER, { id, rotY: rot, grad: 0.15 });
  c.g.box('solid', x, y + s * 0.4, z, s * 1.42, s * 0.5, s * 0.4, c.theme.cinnabar, { id, rotY: rot });
  c.g.box('solid', x, y + s * 1.35, z, s * 1.0, s * 0.5, s * 0.8, PAPER, { id, rotY: rot });
  c.g.roof(x, y + s * 1.1, z, s * 1.9, s * 1.5, s * 0.3, mul(c.theme.cinnabar, 0.8), { rotY: rot, lift: 0.2 * s, ridge: 0, id });
  c.g.roof(x, y + s * 1.6, z, s * 1.4, s * 1.2, s * 0.45, mul(c.theme.cinnabar, 0.8), { rotY: rot, lift: 0.2 * s, id });
}

const L3: LandmarkDef = {
  reserve(c) {
    c.markRect(-12, 58, 12, 152, 2);
    c.markRect(-129, -59, -91, -21, 2);
    c.markRect(60, -83, 83, -60, 2);
    c.markRect(137, 41, 163, 76, 2);
    c.markCircle(-170, 80, 16, 2);
  },
  rimGaps: (w) => throatGaps(3, w),
  build(c) {
    const y = c.y0, st = c.theme.stone, r = c.rng;
    const bone = rgb(0xcfd6cc);
    throatBridges(c, 'stone');
    dock(c);

    // --- Paper Offering Street: everything the dead might need, in paper
    K.paifang(c, 0, 59, 0, 18);
    for (let z = 64; z <= 148; z += 7) {
      K.lanternString(c, [-11.6, y + 6.6, z], [11.6, y + 6.6, z + 1], 9, PAPER, 0.3, 0.07);
      const s = Math.round((z - 64) / 7) % 2 ? 1 : -1;
      if (Math.abs(z - 100) < 6) continue;
      K.stall(c, s * 9.6, z + 2, (-s * Math.PI) / 2, 3.4);
      paperHouse(c, -s * 9.2, z + 2.5, r.range(0.9, 1.5), r.range(-0.2, 0.2) + (s * Math.PI) / 2);
      paperFigure(c, -s * 7.4, z + 0.6, r.range(0, 6));
      paperFigure(c, -s * 7.6, z + 4.4, r.range(0, 6));
    }
    paperHouse(c, -9, 104, 3.2, Math.PI / 2); // the paper mansion
    for (const [fx, fz] of [[-6, 100], [-6, 108], [6.5, 97]]) paperFigure(c, fx, fz, r.range(0, 6), 1.25);
    brazier(c, 5, 103, NEON.jade);
    c.glow(0, 100, NEON.jade, 3.4, 40);

    // --- Coffin Row: homes stacked like drawers around a court
    {
      const cx = -110, cz = -40;
      for (const [wx, wz, len, alongX] of [[cx, cz - 17, 32, true], [cx - 17, cz, 30, false], [cx + 17, cz + 4, 22, false]] as const) {
        const n = Math.floor(len / 2.3);
        for (let i = 0; i < n; i++) for (let k = 0; k < 5; k++) {
          const o = -len / 2 + (i + 0.5) * (len / n);
          const bx = alongX ? wx + o : wx, bz = alongX ? wz : wz + o;
          const out = r.chance(0.2) ? 0.5 : 0;
          const sx = alongX ? 2.1 : 2.6, sz = alongX ? 2.6 : 2.1;
          const dir = alongX ? 1 : wx < cx ? 1 : -1;
          c.g.box('solid', bx + (alongX ? 0 : dir * out), y + 0.65 + k * 1.3, bz + (alongX ? dir * out : 0), sx, 1.2, sz, mul(k % 2 ? c.theme.timber : mul(c.theme.walls[1], 0.8), r.range(0.8, 1.2)), { grad: 0.2 });
          if (r.chance(0.3)) c.g.box('solid', bx + (alongX ? 0 : dir * 1.32), y + 0.65 + k * 1.3, bz + (alongX ? dir * 1.32 : 0), alongX ? 1.2 : 0.06, 0.7, alongX ? 0.06 : 1.2, rgb(0xb8c8a0), { params: [0.9, 0, 0, 0] });
        }
        c.col(wx, y + 3.25, wz, alongX ? len : 2.8, 6.5, alongX ? 2.8 : len);
        c.walkQuad([wx - (alongX ? len / 2 : 1.4), y + 6.55, wz + (alongX ? 1.4 : len / 2)], [wx + (alongX ? len / 2 : 1.4), y + 6.55, wz + (alongX ? 1.4 : len / 2)], [wx + (alongX ? len / 2 : 1.4), y + 6.55, wz - (alongX ? 1.4 : len / 2)], [wx - (alongX ? len / 2 : 1.4), y + 6.55, wz - (alongX ? 1.4 : len / 2)]);
        c.anchor(wx, y + 7.2, wz);
      }
      for (let i = 0; i < 5; i++) K.lantern(c, cx - 12 + i * 6, y + 5.2, cz - 15, 0.3, PAPER);
      brazier(c, cx, cz + 2, NEON.jade);
      c.glow(cx, cz, NEON.jade, 2.6, 22);
    }

    // --- the Altar of Wires, at the foot of the megapillar
    {
      const ax = 78.5, az = -78.5;
      c.solid('solid', ax, y + 0.6, az, 5, 1.2, 5, mul(st, 0.8), { rotY: Math.PI / 4, grad: 0.3 });
      c.g.cyl('solid', ax, y + 1.2, az, 0.9, 0.7, 0.8, 8, c.theme.gold, { params: [0.25, 0, 0, 0] });
      c.g.ball('neon', ax, y + 2.6, az, 0.4, 0.4, 0.4, NEON.jade, { params: [3, 0, 0, 0], seg: 6, rings: 4 });
      // wires climbing the megapillar
      for (let i = 0; i < 9; i++) {
        const tx = 84 + r.range(0, 4), tz = -84 - r.range(0, 4);
        K.cable(c, [ax + r.range(-1, 1), y + 2.2, az + r.range(-1, 1)], [tx, y + r.range(12, 30), tz], r.range(0.5, 2), 0.05);
      }
      for (let i = 0; i < 7; i++) banner(c, 64 + i * 2.6, y + 4.2 - (i % 2) * 0.4, -81.6, 0, 1, 0.5, 1.5, i % 2 ? rgb(0xd8c860) : c.theme.cinnabar);
      K.cable(c, [62, y + 4.3, -81.6], [82, y + 4.3, -81.6], 0.1, 0.04);
      K.incenseBurner(c, 72, -70, 1.1);
      for (const [bx, bz] of [[66, -76], [76, -66]]) brazier(c, bx, bz, NEON.jade);
      c.glow(74, -72, NEON.jade, 3.4, 16);
    }

    // --- Black Lotus Clinic
    K.shophouse(c, { x0: 139, z0: 43, x1: 161, z1: 59 }, 2, { name: c.atlas.horizontal[8] });
    K.squareSign(c, 150, y + 6, 59.6, 0, 1, 2.6, NEON.jade);
    for (const lx of [142, 158]) K.lampPost(c, lx, 70, 4.6);
    c.solid('solid', 145, y + 0.5, 62, 2.2, 1.0, 0.9, mul(c.theme.metal, 0.8));
    c.glow(150, 64, NEON.jade, 3, 14);

    // --- the Ossuary: shelves of urns around a bone-white dais
    {
      const ox = -170, oz = 80;
      ring(c, ox, oz, 14.6, 4.6, 1.0, 22, [0, Math.PI], mul(st, 0.6), 0.2);
      for (let k = 0; k < 3; k++) ring(c, ox, oz, 13.4 - k * 0.1, 0.12, 0.9, 22, [0, Math.PI], mul(c.theme.timber, 1.2), 0.2, y + 1.1 + k * 1.1);
      for (let i = 0; i < 22; i++) {
        const a = ((i + 0.5) / 22) * Math.PI * 2;
        if (Math.abs(Math.sin(a)) < 0.2) continue;
        for (let k = 0; k < 3; k++) for (const o of [-0.07, 0.07]) {
          if (r.chance(0.2)) continue;
          c.g.cyl('solid', ox + Math.cos(a + o) * 13.4, y + 1.22 + k * 1.1, oz + Math.sin(a + o) * 13.4, 0.2, 0.26, 0.5, 6, mul(bone, r.range(0.6, 1)));
        }
      }
      c.g.cyl('ground', ox + 6, y, oz, 4.2, 4.6, 0.5, 10, mul(bone, 0.7), { params: [1, 0, 0, 0] });
      c.col(ox + 6, y + 0.25, oz, 7.6, 0.5, 7.6);
      for (const s of [-1, 1]) { K.lantern(c, ox + 6, y + 4.4, oz + s * 4, 0.5, PAPER); c.g.box('solid', ox + 6, y + 2.2, oz + s * 4.6, 0.12, 4.4, 0.12, c.theme.dark); brazier(c, ox - 9, oz + s * 7, NEON.jade); }
      sealAltar(c, ox - 4, oz);
      c.glow(ox, oz, NEON.jade, 3, 20);
    }

    // --- the Ink Pool at the bottom of the Inkwell, and its drowned shrine
    {
      const px = -146, pz = -124;
      pool(c, px, pz, 14.5, y + 0.1, rgb(0x04070a));
      c.g.cyl('ground', px, y, pz, 8.2, 8.8, 0.45, 12, mul(st, 0.75), { params: [1, 0, 0, 0] });
      c.col(px, y + 0.22, pz, 14.4, 0.45, 14.4);
      for (const a of [0.9, 0.9 + Math.PI]) {
        for (let k = 0; k < 3; k++) {
          const d = 9.6 + k * 1.9;
          c.g.cyl('ground', px + Math.cos(a) * d, y, pz + Math.sin(a) * d, 0.8, 0.9, 0.36, 7, mul(st, 0.7), { params: [1, 0, 0, 0] });
          c.col(px + Math.cos(a) * d, y + 0.18, pz + Math.sin(a) * d, 1.5, 0.36, 1.5);
        }
      }
      pavilion(c, px, pz, 6, 6, 4.2, { y: y + 0.45, col: mul(c.theme.cinnabar, 0.5), tiers: 2 });
      c.g.cyl('solid', px, y + 0.45, pz, 0.8, 0.6, 1.1, 8, mul(st, 0.6));
      c.g.ball('neon', px, y + 2.1, pz, 0.3, 0.3, 0.3, NEON.violet, { params: [2.6, 0, 0, 0], seg: 6, rings: 4 });
      c.glow(px, pz, NEON.violet, 2.6, 18);
    }
  },
};

// ================================================================ level 2: Rust Foundry

const MOLTEN = rgb(0xff6a1c), COOLANT = rgb(0x20d8e8);

function pipe(c: LevelCtx, a: number[], b: number[], rad: number, col: RGB) {
  c.g.beam('solid', a, b, rad * 2, rad * 2, col);
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 5));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    c.g.box('solid', a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, rad * 2.5, rad * 2.5, rad * 2.5, mul(col, 0.7));
  }
}

const L2: LandmarkDef = {
  reserve(c) {
    c.markCircle(-124, -60, 17, 2);
    c.markRect(-114, -78, -86, -42, 2);
    c.markRect(102, 48, 152, 94, 2);
    c.markRect(-86, 126, -34, 174, 2);
    c.markRect(27, -82, 53, -50, 2);
    c.markRect(132, -86, 170, 22, 2);
    c.markCircle(-180, -170, 19, 2);
  },
  rimGaps: (w) => throatGaps(2, w),
  build(c) {
    const y = c.y0, st = c.theme.stone, r = c.rng, iron = mul(c.theme.metal, 0.75), rust = rgb(0x7a4a30);
    throatBridges(c, 'iron');
    dock(c);

    // --- the Great Furnace
    {
      const fx = -124, fz = -60;
      c.g.cyl('solid', fx, y, fz, 12, 10.5, 30, 12, mul(rust, 0.55), { smooth: true });
      for (const hy of [3.6, 10, 17, 24, 29.6]) c.g.cyl('solid', fx, y + hy, fz, 11.9 - hy * 0.045, 11.9 - hy * 0.045, 0.7, 12, mul(iron, 0.8), { caps: false });
      c.col(fx, y + 15, fz, 19, 30, 19);
      c.col(fx, y + 15, fz, 19, 30, 19, Math.PI / 4);
      // the mouth, facing east
      c.g.box('neon', fx + 10.9, y + 3.2, fz, 1.2, 5.2, 6.4, MOLTEN, { params: [3.2, 0, 0, 0.5] });
      c.g.box('solid', fx + 11.4, y + 6.4, fz, 1.6, 1.4, 8.4, iron);
      for (const s of [-1, 1]) c.g.box('solid', fx + 11.4, y + 3, fz + s * 3.8, 1.6, 6, 1.2, iron);
      liquid(c, fx + 17, y + 0.12, fz, 11, 2.2, MOLTEN, 2.2);
      for (const s of [-1, 1]) wall(c, fx + 11.6, fz + s * 1.4, fx + 22.6, fz + s * 1.4, 0.5, 0.5, iron);
      // chimneys into the slab
      for (const [ox, oz, rr] of [[-3, -3, 2.4], [3.6, 2, 1.8], [-1, 4.4, 1.5]]) c.g.cyl('solid', fx + ox, y + 30, fz + oz, rr, rr * 0.8, c.y1 - y - 30, 8, mul(rust, 0.4));
      // catwalk ring at +4 with a stair from the court
      ring(c, fx, fz, 12.9, 0.3, 2.6, 16, [0], iron, 0.34, y + 3.7, true);
      const rail: number[][] = [];
      for (let i = 2; i <= 30; i++) { const a = (i / 32) * Math.PI * 2; rail.push([fx + Math.cos(a) * 14, fz + Math.sin(a) * 14]); }
      K.balustrade(c, rail, y + 4, false, 'iron');
      stairs(c, fx + 21.5, y, fz + 7.6, fx + 13.2, y + 4, fz + 5.2, 2.2, iron);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.5; c.anchor(fx + Math.cos(a) * 13, y + 5.6, fz + Math.sin(a) * 13); }
      c.glow(fx + 16, fz, MOLTEN, 6, 30);
      sealAltar(c, -106, -54);
      brazier(c, -92, -50, NEON.amber);
    }

    // --- the Pump Hall: three colossal pumps holding the black water down
    for (let i = 0; i < 3; i++) {
      const px = 112 + i * 15, pz = 58;
      c.g.cyl('solid', px, y, pz, 5.6, 5.2, 22, 12, mul(iron, 0.9), { smooth: true });
      c.g.cyl('solid', px, y + 22, pz, 3.2, 2.6, c.y1 - y - 22, 8, mul(iron, 0.6));
      for (const hy of [2, 9, 16, 21.6]) c.g.cyl('solid', px, y + hy, pz, 5.9, 5.9, 0.6, 12, rust, { caps: false });
      c.col(px, y + 11, pz, 10, 22, 10);
      // flywheel
      c.g.cyl('solid', px, y + 5.5, pz + 5.9, 3.4, 3.4, 0.5, 14, mul(rust, 0.8), { caps: true });
      c.g.box('neon', px, y + 12, pz + 5.5, 1.6, 0.5, 0.2, i === 1 ? NEON.red : NEON.amber, { params: [2.4, 0, 0, 0.6] });
      pipe(c, [px, y + 3, pz + 6], [px, y + 0.4, pz + 14], 0.7, mul(rust, 0.7));
      c.anchor(px, y + 23, pz);
      // valve wheel on a post
      const [vx, vz] = [[112, 76], [126, 70], [124, 84]][i];
      c.g.cyl('solid', vx, y, vz, 0.14, 0.14, 1.1, 6, iron);
      c.g.cyl('solid', vx, y + 1.1, vz, 0.5, 0.5, 0.1, 10, c.theme.cinnabar);
      c.col(vx, y + 0.6, vz, 0.5, 1.2, 0.5);
    }
    pipe(c, [104, y + 8, 58], [150, y + 8, 58], 0.9, mul(rust, 0.6));
    for (const lx of [106, 148]) K.lampPost(c, lx, 88, 5);
    c.glow(126, 72, NEON.amber, 3.4, 30);

    // --- the Scrapyard
    {
      const cols = [rust, iron, mul(c.theme.walls[0], 0.8), rgb(0x3a3a40)];
      heap(c, -69, 151, 6.5, 6, cols);
      heap(c, -46, 164, 8, 8, cols);
      heap(c, -76, 134, 6, 5, cols);
      heap(c, -42, 134, 5, 4, cols);
      heap(c, -64, 168, 4.5, 3.5, cols);
      // crane
      c.solid('solid', -84, y + 9, 170, 1.6, 18, 1.6, mul(iron, 0.8));
      c.g.beam('solid', [-84, y + 17.5, 170], [-58, y + 19.5, 158], 0.8, 0.9, mul(c.theme.cinnabar, 0.6));
      c.g.beam('solid', [-58, y + 19.5, 158], [-58, y + 10, 158], 0.06, 0.06, c.theme.dark);
      c.g.box('solid', -58, y + 9.6, 158, 1.6, 0.8, 1.6, iron);
      c.anchor(-58, y + 19.5, 158); c.anchor(-84, y + 18.4, 170);
      for (const [ax, az, bx, bz] of [[-85, 127, -35, 127], [-85, 173, -35, 173], [-85, 127, -85, 173], [-35, 127, -35, 144], [-35, 156, -35, 173]]) wall(c, ax, az, bx, bz, 2.6, 0.2, mul(rust, 0.5));
      for (const lx of [-80, -40]) K.lampPost(c, lx, 130, 5.4);
      c.glow(-60, 150, NEON.amber, 2.4, 28);
    }

    // --- Old Tie's Forge
    K.shophouse(c, { x0: 29, z0: -80, x1: 51, z1: -64 }, 1, { grand: true });
    c.solid('solid', 34, y + 0.45, -57, 1.2, 0.9, 0.7, rgb(0x2a2a30)); // anvil block
    c.g.box('solid', 34, y + 1.0, -57, 1.5, 0.22, 0.5, rgb(0x50545c));
    brazier(c, 46, -58, MOLTEN, y, 1.4);
    for (let i = 0; i < 5; i++) c.g.box('solid', 38.4 + i * 0.5, y + 1.1, -62.6, 0.08, 2.2, 0.08, i % 2 ? rgb(0x9098a8) : c.theme.cinnabar, { rotY: 0.3 });
    c.solid('solid', 39.4, y + 0.5, -62.8, 3.2, 1.0, 0.5, c.theme.timber);
    K.boardSign(c, 40, y + 5.4, -63.4, 0, 1, 6, NEON.amber, c.atlas.horizontal[14], 2.8);
    c.glow(40, -58, MOLTEN, 3.4, 14);

    // --- the Coolant Canal
    {
      liquid(c, 160, y + 0.1, -32, 8, 104, COOLANT, 1.5);
      for (const s of [-1, 1]) wall(c, 160 + s * 4.3, -84, 160 + s * 4.3, 20, 0.7, 0.6, mul(st, 0.8));
      for (const [pz, hy, rr] of [[-74, 3, 0.8], [-58, 5.5, 0.6], [-22, 4, 1.0], [-6, 7, 0.5], [8, 3.2, 0.7]]) {
        pipe(c, [136, y + hy, pz], [168, y + hy, pz], rr, mul(rust, 0.7));
        c.col(152, y + hy, pz, 32, rr * 2, rr * 2);
        c.anchor(160, y + hy + rr, pz);
      }
      deck(c, 160, y + 1.0, -40, 12, 3.2, iron, 0.3);
      stairs(c, 151.6, y, -40, 154, y + 1, -40, 3.2, iron, false);
      stairs(c, 168.4, y, -40, 166, y + 1, -40, 3.2, iron, false);
      K.balustrade(c, [[154, -41.5], [166, -41.5]], y + 1, false, 'iron');
      K.balustrade(c, [[154, -38.5], [166, -38.5]], y + 1, false, 'iron');
      // pipe gantry
      deck(c, 144, y + 6, -40, 3.4, 12, iron, 0.3);
      for (const s of [-1, 1]) c.solid('solid', 144, y + 3, -40 + s * 5.4, 0.5, 6, 0.5, mul(iron, 0.7));
      c.anchor(144, y + 7.2, -40);
      for (let z = -78; z <= 14; z += 13) c.glow(160, z, COOLANT, 3, 14);
    }

    // --- the Slag Pit
    {
      const px = -180, pz = -170;
      c.g.cyl('ground', px, y + 0.02, pz, 15, 15, 0.1, 28, rgb(0x2a2426), { params: [1, 0, 0, 0] });
      ring(c, px, pz, 15.6, 1.2, 0.9, 26, [0.78, 0.78 + Math.PI], mul(iron, 0.7), 0.2);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.26;
        const sx = px + Math.cos(a) * 17.6, sz = pz + Math.sin(a) * 17.6;
        c.g.cyl('solid', sx, y, sz, 1.5, 1.9, 2.4, 8, mul(rust, 0.6));
        c.g.cyl('neon', sx, y + 2.3, sz, 1.7, 1.7, 0.12, 8, MOLTEN, { params: [2.8, 0, 0, 0.5] });
        c.col(sx, y + 1.2, sz, 3.2, 2.4, 3.2);
        c.glow(sx, sz, MOLTEN, 2.2, 10);
      }
      // cracks in the cooled slag
      for (let i = 0; i < 14; i++) {
        const a = r.range(0, 6.28), d = r.range(2, 13), l = r.range(2, 5), b = a + r.range(-1, 1);
        c.g.beam('neon', [px + Math.cos(a) * d, y + 0.13, pz + Math.sin(a) * d], [px + Math.cos(a) * d + Math.cos(b) * l, y + 0.13, pz + Math.sin(a) * d + Math.sin(b) * l], 0.16, 0.03, MOLTEN, undefined, [1.8, 0, 0, 0.5]);
      }
      c.glow(px, pz, MOLTEN, 3, 22);
    }
  },
};

// ================================================================ level 1: the Sump

const LAGOON_R = 50;
const FORT = { x0: -188, z0: -188, x1: -78, z1: -78 };
const MOAT = { x0: -200, z0: -200, x1: -66, z1: -66 };
const CARP = { x0: 64, z0: 120, x1: 200, z1: 215 };
const SHANTY = { x0: 100, z0: -84, x1: 190, z1: -14 };

function sumpPolys(): { contour: number[][]; holes: number[][][] }[] {
  const a = Math.sqrt(LAGOON_R * LAGOON_R - 49);
  const out: { contour: number[][]; holes: number[][][] }[] = [];
  for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    const pts: number[][] = [[a, 7], [H, 7], [H, H], [7, H], [7, a]];
    const a0 = Math.atan2(a, 7), a1 = Math.atan2(7, a);
    for (let i = 1; i < 10; i++) { const t = a0 + ((a1 - a0) * i) / 10; pts.push([Math.cos(t) * LAGOON_R, Math.sin(t) * LAGOON_R]); }
    const contour = pts.map((p) => [p[0] * sx, p[1] * sz]);
    const holes: number[][][] = [];
    const rect = (q: { x0: number; z0: number; x1: number; z1: number }) => [[q.x0, q.z0], [q.x1, q.z0], [q.x1, q.z1], [q.x0, q.z1]];
    if (sx < 0 && sz < 0) holes.push(rect(MOAT));
    if (sx > 0 && sz > 0) holes.push(rect(CARP));
    if (sx > 0 && sz < 0) holes.push(rect(SHANTY));
    out.push({ contour, holes });
  }
  return out;
}

function sampan(c: LevelCtx, x: number, z: number, rot: number, lit = true) {
  const y = WATER_Y, id = c.g.nextId(), tb = mul(c.theme.timber, 1.2);
  c.g.box('solid', x, y + 0.25, z, 5.6, 0.7, 1.7, tb, { rotY: rot, id, grad: 0.4 });
  c.g.box('solid', x + Math.cos(rot) * 3.1, y + 0.45, z - Math.sin(rot) * 3.1, 1.2, 0.5, 1.2, tb, { rotY: rot + 0.4, id });
  c.g.box('solid', x - Math.cos(rot) * 3.1, y + 0.45, z + Math.sin(rot) * 3.1, 1.2, 0.5, 1.2, tb, { rotY: rot - 0.4, id });
  c.g.cyl('solid', x, y + 0.6, z, 1.0, 1.0, 2.4, 8, mul(c.rng.pick(c.theme.cloth), 0.7), { id, rot });
  c.col(x, y + 0.3, z, 5.6, 0.8, 1.7, rot);
  if (lit) { K.lantern(c, x + Math.cos(rot) * 2.4, y + 2.2, z - Math.sin(rot) * 2.4, 0.26, NEON.amber); c.g.box('solid', x + Math.cos(rot) * 2.4, y + 1.2, z - Math.sin(rot) * 2.4, 0.06, 2, 0.06, c.theme.dark, { id }); c.glow(x, z, NEON.amber, 1.2, 8); }
}

const L1: LandmarkDef = {
  reserve(c) {
    // the avenues are canals; the Throat ends in a lagoon
    c.markRect(-7, -H, 7, H, 3);
    c.markRect(-H, -7, H, 7, 3);
    c.markCircle(0, 0, LAGOON_R + 5, 2);
    c.markCircle(0, 0, LAGOON_R, 3);
    for (const q of [MOAT, CARP, SHANTY]) c.markRect(q.x0, q.z0, q.x1, q.z1, 3);
    c.markRect(FORT.x0, FORT.z0, FORT.x1, FORT.z1, 2);
    c.markRect(-100.5, -100.5, -83.5, -83.5, 0); // the megapillar the fort was built around
    c.markRect(-216, -146, -200, -120, 2);
    c.markRect(-66, -146, -48, -120, 2);
    c.markRect(100, 104, 124, 120, 2);
    c.markRect(18, 52, 40, 72, 2);
  },
  rimGaps: () => [],
  ground() {
    const out: number[][] = [];
    for (const { contour, holes } of sumpPolys()) {
      const cv = contour.map((p) => new THREE.Vector2(p[0], p[1]));
      const hv = holes.map((h) => h.map((p) => new THREE.Vector2(p[0], p[1])));
      const all = cv.concat(...hv);
      for (const f of THREE.ShapeUtils.triangulateShape(cv, hv)) {
        const A = all[f[0]], B = all[f[1]], C = all[f[2]];
        const ccw = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) > 0;
        out.push([A.x, A.y], ccw ? [B.x, B.y] : [C.x, C.y], ccw ? [C.x, C.y] : [B.x, B.y]);
      }
    }
    return out;
  },
  build(c) {
    const y = c.y0, st = c.theme.stone, r = c.rng;
    const water = rgb(0x05090c), moss = mul(st, 0.55);
    // --- the black water, and the quay walls going down into it
    const sea = travel.on ? CELL_EDGE * 2 : H * 2 + 120;
    c.g.box('ground', 0, WATER_Y - 0.1, 0, sea, 0.2, sea, water, { params: [0, 1, 0, 0], skip: 47 });
    const qid = c.g.nextId();
    for (const { contour, holes } of sumpPolys()) {
      for (const poly of [contour, ...holes]) {
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i], b = poly[(i + 1) % poly.length];
          if (Math.abs(a[0]) >= H && Math.abs(b[0]) >= H) continue;
          if (Math.abs(a[1]) >= H && Math.abs(b[1]) >= H) continue;
          c.g.quad('solid_ds', [a[0], WATER_Y - 0.6, a[1]], [b[0], WATER_Y - 0.6, b[1]], [b[0], y, b[1]], [a[0], y, a[1]], moss, qid, undefined, undefined, mul(st, 0.9));
          c.g.beam('solid', [a[0], y + 0.06, a[1]], [b[0], y + 0.06, b[1]], 0.9, 0.16, mul(st, 1.05));
        }
      }
    }
    dock(c, 43, -43);

    // --- from the travel lifts, which stop over the water, to the quay
    if (travel.on) for (const l of LIFTS) { const k = 1 / Math.hypot(l.x, l.z), far = 50.8 * k, near = 39.6 * k; bridge(c, l.x * near, l.z * near, l.x * far, l.z * far, 5, 'stone'); }
    // --- bridges over the canals
    for (const d of [64, 130, 205]) {
      bridge(c, -7.4, -d, 7.4, -d, 4.4, 'stone');
      bridge(c, -d, -7.4, -d, 7.4, 4.4, 'stone');
      bridge(c, d, -7.4, d, 7.4, 4.4, 'stone');
      if (d > 100) bridge(c, -7.4, d, 7.4, d, 4.4, 'stone');
    }

    // --- Sump Dock: a stone pier at the foot of the Throat
    deck(c, 0, y, 68, 14.6, 40, mul(st, 0.95), 0.9);
    deck(c, 0, y, 44, 9, 10, mul(st, 0.95), 0.9);
    for (const [px, pz] of [[-6.6, 50], [6.6, 50], [-4, 39.6], [4, 39.6], [-6.6, 86], [6.6, 86]]) {
      c.g.cyl('solid', px, WATER_Y - 1, pz, 0.5, 0.5, y - WATER_Y + 2.1, 8, mul(st, 0.6));
      K.lantern(c, px, y + 3.4, pz, 0.36, NEON.amber);
      c.g.box('solid', px, y + 1.8, pz, 0.1, 3.4, 0.1, c.theme.dark);
      c.anchor(px, y + 3.7, pz);
    }
    for (let i = 0; i < 8; i++) c.g.cyl('solid', -6.4 + (i % 2) * 12.8, WATER_Y - 1, 56 + Math.floor(i / 2) * 9, 0.4, 0.4, y - WATER_Y + 0.6, 6, mul(c.theme.timber, 0.8));
    for (const [sx, sz, rot] of [[-12, 44, 0.4], [11, 40, -0.9], [-16, 30, 1.9], [20, 26, 0.2], [-3, 22, 2.6], [-30, 10, 1.2], [28, -8, 0.5], [-14, -26, 2.2], [10, -34, -0.3]]) sampan(c, sx, sz, rot, r.chance(0.7));
    for (const [cx, cz] of [[-4, 62], [4.4, 78], [-5, 80]]) K.crate(c, cx, cz, r.range(0.7, 1.1));
    c.glow(0, 60, NEON.amber, 3, 30);
    // nine drowned pillars in the lagoon, each with a green flame: the dragons' old moorings
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.35, d = 30;
      const px = Math.cos(a) * d, pz = Math.sin(a) * d;
      if (Math.abs(px) < 9 && pz > 0) continue;
      c.g.cyl('solid', px, WATER_Y - 1, pz, 1.3, 1.0, 5 + (i % 3) * 1.6, 8, mul(st, 0.5));
      c.g.cyl('neon', px, WATER_Y + 4 + (i % 3) * 1.6, pz, 0.5, 0.05, 0.9, 6, NEON.jade, { params: [3, 0, 0, 0.6] });
      c.glow(px, pz, NEON.jade, 1.8, 12);
      c.anchor(px, WATER_Y + 5 + (i % 3) * 1.6, pz);
    }
    // the ferryman's jetty
    deck(c, 30, y, 50, 3, 8, mul(c.theme.timber, 1.2), 0.3);
    sampan(c, 34.5, 47.5, Math.PI / 2);
    K.lampPost(c, 26, 60, 4.4);

    // --- the old stone fort, in its moat
    {
      const F = FORT, fs = mul(st, 0.7), hW = 9, cz = -133;
      deck(c, (F.x0 + F.x1) / 2, y, (F.z0 + F.z1) / 2, F.x1 - F.x0, F.z1 - F.z0, mul(st, 0.8), y - WATER_Y + 0.8);
      // curtain walls: breach in the west, gate in the east
      wall(c, F.x0 + 1.5, F.z0 + 1.5, F.x1 - 1.5, F.z0 + 1.5, hW, 3, fs, 1.4);
      wall(c, F.x0 + 1.5, F.z1 - 1.5, -101, F.z1 - 1.5, hW, 3, fs, 1.4);
      wall(c, F.x0 + 1.5, F.z0 + 1.5, F.x0 + 1.5, cz - 7, hW, 3, fs, 1.4);
      wall(c, F.x0 + 1.5, cz + 7, F.x0 + 1.5, F.z1 - 1.5, hW, 3, fs, 1.4);
      wall(c, F.x1 - 1.5, F.z0 + 1.5, F.x1 - 1.5, cz - 4.5, hW, 3, fs, 1.4);
      wall(c, F.x1 - 1.5, cz + 4.5, F.x1 - 1.5, -101, hW, 3, fs, 1.4);
      // the breach: a spill of fallen stone into the moat
      heap(c, F.x0 - 5, cz, 8, 3.2, [fs, mul(fs, 0.8), moss], WATER_Y);
      deck(c, F.x0 - 5, y, cz, 13, 7, mul(fs, 0.9), 0.8, 0.12);
      for (const s of [-1, 1]) c.g.box('solid', F.x0 + 1.5, y + 3 + s, cz + s * 6.2, 3.4, 5 + s * 2, 2.4, mul(fs, 0.9), { rotY: s * 0.2 });
      // corner towers
      for (const [tx, tz] of [[F.x0 + 5, F.z0 + 5], [F.x1 - 5, F.z0 + 5], [F.x0 + 5, F.z1 - 5]]) {
        c.solid('solid', tx, y + 7, tz, 10, 14, 10, mul(fs, 0.92), { grad: 0.4 });
        c.g.roof(tx, y + 14, tz, 14, 14, 3.4, mul(c.theme.roof, 0.7), { lift: 1.2, ridge: 0 });
        c.g.cyl('neon', tx, y + 12, tz, 0.5, 0.05, 1, 6, NEON.jade, { params: [2.6, 0, 0, 0.6] });
        c.anchor(tx, y + 18, tz);
      }
      // the gatehouse and its bridge
      for (const s of [-1, 1]) c.solid('solid', F.x1 - 1.5, y + 6.5, cz + s * 6.5, 5, 13, 4, fs, { grad: 0.4 });
      c.solid('solid', F.x1 - 1.5, y + 10.6, cz, 5, 4.8, 9, mul(fs, 0.9));
      c.g.roof(F.x1 - 1.5, y + 13, cz, 9, 20, 3, mul(c.theme.roof, 0.7), { lift: 1.1 });
      K.boardSign(c, F.x1 + 1.1, y + 9.4, cz, 1, 0, 6, NEON.jade, c.atlas.horizontal[0], 2.2);
      bridge(c, F.x1, cz, MOAT.x1 + 0.4, cz, 7, 'stone');
      for (const s of [-1, 1]) brazier(c, -60, cz + s * 6, NEON.jade, y, 1.3);
      // inner walls: three wards, west to east
      const iw = mul(fs, 0.85);
      wall(c, -152, F.z0 + 12, -152, F.z1 - 3, 6.5, 2, iw, 1.1);
      wall(c, -116, F.z0 + 3, -116, -104, 6.5, 2, iw, 1.1);
      // outer ward: ruined barracks
      for (const [bx, bz, w, d] of [[-176, -172, 12, 8], [-170, -100, 14, 9], [-178, -150, 8, 6]]) {
        wall(c, bx - w / 2, bz - d / 2, bx + w / 2, bz - d / 2, r.range(1.5, 3.5), 0.8, iw);
        wall(c, bx - w / 2, bz - d / 2, bx - w / 2, bz + d / 2, r.range(1.5, 3.5), 0.8, iw);
        wall(c, bx + w / 2, bz - d / 2 + 2.4, bx + w / 2, bz + d / 2, r.range(1, 2.6), 0.8, iw);
      }
      for (const [bx, bz] of [[-160, -180], [-160, -92], [-182, -120], [-144, -176], [-124, -120], [-144, -96], [-124, -180]]) brazier(c, bx, bz, NEON.jade, y, 1.2);
      // middle ward: the drill yard and its drowned pit
      pool(c, -134, -146, 7, y + 0.1, water);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; c.g.cyl('solid', -134 + Math.cos(a) * 9.4, y, -146 + Math.sin(a) * 9.4, 0.5, 0.42, 4 + (i % 2) * 2, 6, mul(fs, 0.8)); c.col(-134 + Math.cos(a) * 9.4, y + 2.5, -146 + Math.sin(a) * 9.4, 0.9, 5, 0.9); }
      // inner ward: the General's hall, open to the dark
      for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
        const px = -98 + s * 13, pz = -180 + i * 13;
        c.g.cyl('solid', px, y, pz, 0.9, 0.75, 11, 8, mul(c.theme.cinnabar, 0.45));
        c.g.box('solid', px, y + 11.2, pz, 2.4, 0.5, 2.4, mul(fs, 0.8));
        c.col(px, y + 5.5, pz, 1.6, 11, 1.6);
        c.anchor(px, y + 11.6, pz);
        if (i % 2 === 0) K.lantern(c, px - s * 1.4, y + 7.4, pz, 0.5, NEON.jade);
      }
      c.g.box('ground', -98, y + 0.3, -180, 16, 0.6, 7, mul(fs, 1.1), { params: [1, 0, 0, 0] });
      c.col(-98, y + 0.3, -180, 16, 0.6, 7);
      c.solid('solid', -98, y + 2.2, -182.4, 4, 3.2, 1.6, mul(c.theme.cinnabar, 0.5)); // the throne
      c.spot('arena', -98, y, -148, 0, { id: 'fort_hall', r: 15 });
      c.glow(-98, -150, NEON.jade, 3, 40);
      c.glow(-134, -140, NEON.jade, 2, 40);
      c.glow(-170, -135, NEON.jade, 2, 40);
    }

    // --- the Golden Carp: a gilded palace that floats
    {
      const gold = c.theme.gold, red = c.theme.cinnabar, bx = 130, bz = 172;
      const d1 = y + 0.6, d2 = y + 7.2;
      // hull
      c.g.box('solid', bx, WATER_Y + 1.2, bz, 74, 4.2, 37, mul(red, 0.45), { grad: 0.5 });
      c.g.box('solid', bx, d1 - 0.1, bz, 75, 0.3, 38, gold, { params: [0.2, 0, 0, 0] });
      deck(c, bx, d1, bz, 72, 35, mul(c.theme.timber, 1.5), 0.3);
      // lower hall: a forest of red columns under the terrace
      for (let i = 0; i <= 8; i++) for (const s of [-1, 1]) {
        const px = bx - 26 + i * 6.5, pz = bz + s * 12.4;
        c.g.cyl('solid', px, d1, pz, 0.42, 0.36, d2 - d1 - 0.5, 8, red);
        c.col(px, (d1 + d2) / 2, pz, 0.8, d2 - d1, 0.8);
        K.lantern(c, px, d2 - 1.3, pz + s * 1.2, 0.4, i % 2 ? NEON.amber : undefined);
      }
      deck(c, bx, d2, bz, 56, 27, mul(c.theme.timber, 1.6), 0.5);
      c.g.box('solid', bx, d2 - 0.55, bz, 57, 0.2, 28, gold, { params: [0.25, 0, 0, 0] });
      c.g.roof(bx, d2 - 0.4, bz, 64, 35, 0.1, mul(c.theme.roof, 0.9), { lift: 1.6, ridge: 0.8 });
      K.balustrade(c, [[bx - 27.6, bz + 13.2], [bx - 27.6, bz - 13.2], [bx + 20, bz - 13.2]], d2, false, 'red');
      K.balustrade(c, [[bx - 27.6, bz + 13.2], [bx + 27.6, bz + 13.2], [bx + 27.6, bz - 13.2], [bx + 25.6, bz - 13.2]], d2, false, 'red');
      stairs(c, bx + 22.8, d1, bz - 26 + 9.2, bx + 22.8, d2, bz - 13.6, 4.4, mul(c.theme.timber, 1.4));
      // the crown pavilion over the terrace: Madam Xu holds court under it
      for (const [px, pz] of [[-17, -8.5], [17, -8.5], [17, 8.5], [-17, 8.5], [0, -8.5], [0, 8.5]]) {
        c.g.cyl('solid', bx + px, d2, bz + pz, 0.5, 0.42, 8, 8, red);
        c.col(bx + px, d2 + 4, bz + pz, 0.9, 8, 0.9);
        c.anchor(bx + px, d2 + 8.4, bz + pz);
      }
      c.g.box('solid', bx, d2 + 8.2, bz, 36, 0.5, 19, mul(red, 0.7));
      c.g.box('solid', bx, d2 + 7.9, bz, 36.4, 0.14, 19.4, gold, { params: [0.3, 0, 0, 0] });
      c.g.roof(bx, d2 + 8.4, bz, 44, 26, 4.2, mul(gold, 0.75), { lift: 2.2 });
      c.g.box('solid', bx, d2 + 13.6, bz, 14, 2.4, 8, c.theme.plaster);
      c.g.box('solid', bx, d2 + 13.6, bz, 14.1, 1.4, 8.1, rgb(0xd8a850), { params: [1.4, 0, 0, 0], skip: 48 });
      c.g.roof(bx, d2 + 14.8, bz, 20, 13, 3.4, mul(gold, 0.75), { lift: 1.6 });
      for (let i = 0; i < 4; i++) K.lanternString(c, [bx - 27, d2 + 5.4, bz - 13 + i * 8.7], [bx + 27, d2 + 5.4, bz - 13 + i * 8.7], 18, NEON.amber, 0.34, 0.03);
      K.boardSign(c, bx - 18, d1 + 5.4, bz - 17.7, 0, -1, 12, NEON.gold, c.atlas.horizontal[13], 3.2);
      for (let i = 0; i < 6; i++) teaTable(c, bx - 22 + i * 7 + (i > 2 ? 6 : 0), bz + (i % 2 ? 6 : -5), d1);
      c.spot('arena', bx, d2, bz, 0, { id: 'carp_terrace', r: 12 });
      // the gangway
      bridge(c, 112, CARP.z0 - 0.4, 112, bz - 17.4, 5, 'red');
      K.paifang(c, 112, 116.5, 0, 10, c.atlas.horizontal[13]);
      for (const s of [-1, 1]) K.lantern(c, 112 + s * 5, y + 4, 113, 0.6, NEON.gold);
      c.glow(bx, bz, NEON.amber, 6, 60);
      c.glow(bx, bz - 22, NEON.gold, 4, 30);
      for (const [sx, sz, rot] of [[84, 140, 0.4], [176, 150, 2], [90, 200, 1.2], [180, 204, -0.4]]) sampan(c, sx, sz, rot);
    }

    // --- the Stilt Village
    {
      const tb = mul(c.theme.timber, 1.3);
      const plat = (px: number, pz: number, w: number, d: number) => {
        deck(c, px, y, pz, w, d, tb, 0.3);
        for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) c.g.cyl('solid', px + ox * (w / 2 - 0.4), WATER_Y - 1, pz + oz * (d / 2 - 0.4), 0.22, 0.22, y - WATER_Y + 0.8, 6, mul(tb, 0.6));
      };
      const hut = (px: number, pz: number, rot: number) => {
        const col = mul(r.pick(c.theme.walls), 0.9), w = r.range(4.4, 5.6), d = r.range(3.6, 4.4), h = r.range(2.6, 3.2);
        c.solid('solid', px, y + h / 2, pz, w, h, d, col, { rotY: rot, grad: 0.3 });
        c.g.roof(px, y + h, pz, w + 1.6, d + 1.6, 1.2, mul(c.theme.roof, r.range(0.7, 1)), { rotY: rot, lift: 0.4 });
        c.g.box('solid', px + Math.sin(rot) * (d / 2 + 0.03), y + 1.5, pz + Math.cos(rot) * (d / 2 + 0.03), 1.3, 1.1, 0.06, rgb(0xc8a060), { rotY: rot, params: [1.1, 0, 0, 0] });
        K.lantern(c, px + Math.sin(rot) * (d / 2 + 0.7), y + h - 0.2, pz + Math.cos(rot) * (d / 2 + 0.7), 0.26, NEON.amber);
        c.glow(px, pz, NEON.amber, 1.2, 9);
        c.anchor(px, y + h + 1.4, pz);
      };
      plat(143, -49, 86, 3.4); // the main boardwalk
      plat(98, -49, 6, 6);
      plat(140, -42, 20, 14);
      K.lampPost(c, 132, -37, 4.4);
      K.lampPost(c, 148, -37, 4.4);
      for (const [px, pz, s] of [[112, -62, 1], [124, -36, -1], [160, -62, 1], [172, -36, -1], [184, -62, 1], [108, -30, -1], [176, -74, 1]]) {
        plat(px, pz, 9, 9);
        hut(px, pz - s * 1.2, s > 0 ? 0 : Math.PI);
        plat(px, (pz + -49) / 2 + s * 0.5, 2.2, Math.abs(pz + 49) - 8);
      }
      for (const [sx, sz, rot] of [[118, -22, 0.2], [150, -22, 1.4], [150, -76, -0.3], [188, -24, 2.2]]) sampan(c, sx, sz, rot);
      // nets drying
      for (const px of [128, 152]) { c.g.box('solid_ds', px, y + 2.2, -47.4, 5, 2.6, 0.03, mul(rgb(0x8a9080), 0.6), { params: [0, 0, 0, 0.3] }); for (const s of [-1, 1]) c.g.box('solid', px + s * 2.6, y + 1.8, -47.4, 0.1, 3.6, 0.1, c.theme.timber); }
    }

    // --- the Drowned Shrine, under the Rain Well
    {
      const px = -152, pz = 142;
      pool(c, px, pz, 11, y + 0.05, water);
      pavilion(c, px, pz, 6.4, 6.4, 4.4, { col: mul(c.theme.cinnabar, 0.55), tiers: 2, lanterns: false });
      c.g.cyl('solid', px, y, pz, 1.1, 0.9, 1.0, 8, mul(st, 0.7));
      c.col(px, y + 0.5, pz, 1.8, 1, 1.8);
      c.g.ball('neon', px, y + 1.7, pz, 0.26, 0.26, 0.26, NEON.cyan, { params: [2.6, 0, 0, 0.3], seg: 6, rings: 4 });
      for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.78; K.stoneLion(c, px + Math.cos(a) * 8, pz + Math.sin(a) * 8, -a + Math.PI / 2); }
      c.spot('rain_column', px, y, pz, 0, { r: 15 });
      c.glow(px, pz, NEON.cyan, 2.6, 18);
    }
    void walkFan;
  },
};

export const LOW: Record<number, LandmarkDef> = { 1: L1, 2: L2, 3: L3, 4: L4 };

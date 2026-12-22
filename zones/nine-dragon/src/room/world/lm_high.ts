// Landmarks of the upper city: Teahouse Terraces (6), Rail City (7), Cloud Pavilions (8), the Crown (9).
import type { LevelCtx } from './ctx.ts';
import { mul, rgb } from './geo.ts';
import type { RGB } from './geo.ts';
import * as K from './kit.ts';
import { NEON } from './theme.ts';
import { throatBridges } from './landmarks.ts';
import type { LandmarkDef } from './landmarks.ts';
import { throatGaps, deck, stairs, wall, pool, dock, sealAltar, brazier, mast, banner, pavilion, teaTable, walkFan } from './lmkit.ts';
import { RAIL, RAIL_LEN, railAt, CABLE, PAGODA } from './rail.ts';
import type { RailPt } from './rail.ts';

const WHITE = rgb(0xdfe4e8);

/** a platform on four legs with grapple points: something worth climbing to */
function perch(c: LevelCtx, x: number, z: number, h: number, s = 4, col?: RGB) {
  const y = c.y0, dk = col ?? mul(c.theme.metal, 0.7);
  deck(c, x, y + h, z, s, s, dk, 0.25);
  for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    c.g.beam('solid', [x + ox * (s / 2 + 0.5), y, z + oz * (s / 2 + 0.5)], [x + ox * (s / 2 - 0.2), y + h - 0.2, z + oz * (s / 2 - 0.2)], 0.16, 0.16, dk);
    c.g.box('solid', x + ox * (s / 2 - 0.1), y + h + 0.55, z + oz * (s / 2 - 0.1), 0.08, 1.1, 0.08, dk);
  }
  for (const [ox, oz] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) c.g.beam('solid', [x + (ox - oz) * s / 2, y + h + 1.05, z + (oz - ox) * s / 2], [x + (ox + oz) * s / 2, y + h + 1.05, z + (oz + ox) * s / 2], 0.06, 0.06, dk);
  c.anchor(x, y + h + 1.6, z);
  c.anchor(x + s / 2, y + h + 0.2, z);
  c.anchor(x - s / 2, y + h + 0.2, z);
}

/** a bronze bell in a timber frame */
function bell(c: LevelCtx, x: number, z: number, y = c.y0, s = 1) {
  const tb = mul(c.theme.cinnabar, 0.8);
  for (const o of [-1, 1]) { c.g.box('solid', x + o * 1.3 * s, y + 1.6 * s, z, 0.22 * s, 3.2 * s, 0.22 * s, tb); }
  c.g.box('solid', x, y + 3.2 * s, z, 3.2 * s, 0.26 * s, 0.3 * s, tb);
  c.g.roof(x, y + 3.3 * s, z, 4.2 * s, 1.8 * s, 0.7 * s, c.theme.roof, { lift: 0.4 * s });
  c.g.cyl('solid', x, y + 1.3 * s, z, 0.75 * s, 0.5 * s, 1.5 * s, 10, rgb(0x8a6a30), { params: [0.12, 0, 0, 0], smooth: true });
  c.col(x, y + 1.6 * s, z, 2.8 * s, 3.2 * s, 0.6 * s);
}

// ================================================================ level 6: Teahouse Terraces

const L6: LandmarkDef = {
  reserve(c) {
    c.markRect(-17, -136, 17, -92, 2);
    c.markCircle(-140, 60, 17, 2);
    c.markRect(93, -69, 127, -27, 2);
    c.markRect(-75, -171, -45, -139, 2);
    c.markRect(162, -188, 198, -152, 2);
  },
  calm: (x, z) => Math.max(0, 1 - Math.hypot(x, z) / 170) * 0.45,
  rimGaps: (w) => [...throatGaps(6, w), ...(w.id === 'throat' ? [{ a: Math.atan2(CABLE.a.z, CABLE.a.x), w: 0.09 }, { a: -Math.PI * 0.75, w: 0.05 }] : [])],
  build(c) {
    const y = c.y0, st = c.theme.stone, r = c.rng, red = c.theme.cinnabar, gold = c.theme.gold;
    throatBridges(c, 'red');
    dock(c);

    // --- the Opera Stage, straddling the north avenue
    {
      const sz = -124, top = y + 1.5;
      deck(c, 0, top, sz, 22, 13, mul(c.theme.timber, 1.5), 1.5);
      c.g.box('solid', 0, top - 0.75, sz + 6.56, 22.2, 1.5, 0.1, red, { params: [0, 0, 0, 0] });
      stairs(c, -13.4, y, sz + 4, -11, top, sz + 4, 3, undefined, false);
      stairs(c, 13.4, y, sz + 4, 11, top, sz + 4, 3, undefined, false);
      for (const [px, pz] of [[-10, sz + 5.6], [10, sz + 5.6], [-10, sz - 5.6], [10, sz - 5.6]]) {
        c.g.cyl('solid', px, top, pz, 0.5, 0.42, 9, 8, red);
        c.col(px, top + 4.5, pz, 0.9, 9, 0.9);
      }
      // painted backdrop and wings
      c.solid('solid', 0, top + 4.2, sz - 6.2, 20, 8.4, 0.5, mul(c.theme.plaster, 0.9));
      for (let i = 0; i < 5; i++) c.g.box('solid', -8 + i * 4, top + 4.4, sz - 5.9, 3.4, 6.6, 0.1, [gold, red, rgb(0x2a5a6a), red, gold][i], { params: [0.35, 0, 0, 0] });
      for (const s of [-1, 1]) c.solid('solid', s * 10.4, top + 4, sz - 3.6, 0.4, 8, 4.4, mul(red, 0.7));
      c.g.box('solid', 0, top + 9.2, sz, 22, 0.6, 13, mul(red, 0.7));
      c.g.box('solid', 0, top + 8.85, sz, 22.4, 0.14, 13.4, gold, { params: [0.3, 0, 0, 0] });
      c.g.roof(0, top + 9.5, sz, 28, 18, 4.4, c.theme.roof, { lift: 2 });
      // rafter walk
      deck(c, 0, y + 10.5, sz, 20, 1.3, mul(c.theme.timber, 1.2), 0.25);
      c.anchor(0, y + 11.4, sz); c.anchor(-9, y + 11.4, sz); c.anchor(9, y + 11.4, sz);
      K.boardSign(c, 0, top + 10.4, sz + 6.7, 0, 1, 10, NEON.gold, undefined, 3);
      for (let i = 0; i < 7; i++) K.lantern(c, -9 + i * 3, top + 8.2, sz + 6.3, 0.42, i % 2 ? NEON.amber : undefined);
      // the audience
      for (let row = 0; row < 3; row++) for (const s of [-1, 1]) {
        c.solid('solid', s * 6.4, y + 0.42, -111 + row * 4.4, 8.4, 0.14, 0.7, mul(c.theme.timber, 1.3));
        for (const o of [-3.6, 3.6]) c.g.box('solid', s * 6.4 + o, y + 0.2, -111 + row * 4.4, 0.2, 0.4, 0.6, st);
      }
      for (const s of [-1, 1]) { K.lanternString(c, [s * 15.5, y + 8, -134], [s * 15.5, y + 7, -94], 14, undefined, 0.3, 0.04); banner(c, s * 12.6, top + 8.4, sz + 6.4, 0, 1, 1.6, 6, red); }
      c.glow(0, -116, NEON.amber, 5, 30);
    }

    // --- the Songbird Garden
    {
      const gx = -140, gz = 60;
      c.g.cyl('ground', gx, y + 0.02, gz, 16, 16, 0.08, 28, mul(rgb(0x5a7060), 0.9), { params: [0, 0, 0, 0] });
      pool(c, gx - 4, gz + 5, 4.2, y + 0.16, rgb(0x0c1c22));
      for (const [tx, tz, h] of [[-150, 52, 8], [-131, 51, 9], [-128, 68, 7], [-149, 70, 9.5], [-140, 47, 6]]) K.tree(c, tx, tz, h, h * 0.55);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + 0.2, d = r.range(5, 13);
        const px = gx + Math.cos(a) * d, pz = gz + Math.sin(a) * d, h = r.range(2.2, 3);
        c.g.cyl('solid', px, y, pz, 0.05, 0.05, h, 5, rgb(0x8a8050));
        c.g.beam('solid', [px, y + h, pz], [px + 0.7, y + h, pz], 0.04, 0.04, rgb(0x8a8050));
        // bamboo cage with a little clockwork bird glowing in it
        c.g.cyl('solid_sway', px + 0.7, y + h - 0.75, pz, 0.26, 0.26, 0.6, 8, rgb(0xa89860), { caps: false, params: [0, 0, 0, 0.6] });
        c.g.ball('solid_sway', px + 0.7, y + h - 0.12, pz, 0.26, 0.14, 0.26, rgb(0xa89860), { params: [0, 0, 0, 0.6], seg: 6, rings: 3 });
        c.g.ball('neon', px + 0.7, y + h - 0.5, pz, 0.07, 0.07, 0.1, i % 3 ? NEON.amber : NEON.cyan, { params: [2.4, 0, 0, 0.8], seg: 4, rings: 3 });
        c.spot('bird', px + 0.7, y + h - 0.5, pz);
      }
      for (const [bx, bz] of [[-136, 64], [-146, 58]]) { c.solid('solid', bx, y + 0.42, bz, 2.6, 0.14, 0.7, mul(c.theme.timber, 1.3)); }
      // garden spirit shrine
      c.solid('solid', gx - 6, y + 0.5, gz, 1.0, 1.0, 0.8, st);
      c.g.roof(gx - 6, y + 1.0, gz, 1.8, 1.5, 0.6, c.theme.roof, { lift: 0.25 });
      K.lantern(c, gx - 6, y + 0.8, gz + 0.5, 0.12, NEON.amber, 0);
      for (const a of [0.4, 1.9, 3.5, 5.1]) K.lampPost(c, gx + Math.cos(a) * 15, gz + Math.sin(a) * 15, 4);
      c.glow(gx, gz, NEON.amber, 2.4, 22);
    }

    // --- cable car station on the Throat rim
    {
      const { x: sx, z: sz } = CABLE.a;
      deck(c, sx, y, sz + 1, 6, 6.4, mul(st, 1.05), 0.6);
      pavilion(c, sx, sz + 4.4, 7, 5, 4.6, { tiers: 1 });
      for (const s of [-1, 1]) { c.solid('solid', sx + s * 2.2, y + 3.2, sz - 1.6, 0.4, 6.4, 0.4, c.theme.dark); }
      c.g.box('solid', sx, y + 6.5, sz - 1.6, 5.2, 0.5, 0.6, c.theme.dark);
      c.g.cyl('solid', sx, y + 5.8, sz - 1.6, 0.9, 0.9, 0.3, 12, mul(c.theme.metal, 0.9), { rot: 0 });
      K.boardSign(c, sx, y + 7.4, sz - 1.2, 0, 1, 4.6, NEON.amber, undefined, 2.6);
      K.balustrade(c, [[sx - 3, sz - 2.1], [sx - 3, sz + 1]], y, false, 'red');
      K.balustrade(c, [[sx + 3, sz - 2.1], [sx + 3, sz + 1]], y, false, 'red');
      c.spot('cablecar', CABLE.a.x, CABLE.a.y, CABLE.a.z, 0, { end: 'a' });
    }
    // the leap: a plank out over the Throat, for the brave
    {
      const a = -Math.PI * 0.75, ux = Math.cos(a), uz = Math.sin(a);
      deck(c, ux * 37.5, y, uz * 37.5, 2.2, 7, mul(c.theme.timber, 1.4), 0.25, -a + Math.PI / 2);
      for (const s of [-1, 1]) { const px = ux * 41 - uz * 1.6 * s, pz = uz * 41 + ux * 1.6 * s; c.g.cyl('solid', px, y, pz, 0.14, 0.1, 5, 6, red); banner(c, px, y + 5, pz, ux, uz, 0.9, 3.4, red); K.lantern(c, px, y + 5.4, pz, 0.3, NEON.red); }
      c.glow(ux * 40, uz * 40, NEON.red, 1.6, 10);
    }

    // --- Cloud-Mist Teahouse: Master Lu and his umbrellas
    K.shophouse(c, { x0: 95, z0: -67, x1: 125, z1: -47 }, 2, { name: c.atlas.horizontal[2], grand: true });
    for (const [tx, tz] of [[101, -40], [110, -34], [119, -40]]) teaTable(c, tx, tz);
    for (let i = 0; i < 5; i++) {
      // paper umbrellas drying, open, in a row
      const ux = 97 + i * 6.5, uz = -30.5;
      c.g.cyl('solid', ux, y, uz, 0.04, 0.04, 2.0, 5, c.theme.timber);
      c.g.cyl('solid', ux, y + 1.8, uz, 1.25, 0.06, 0.45, 12, i % 2 ? red : rgb(0xd8c8a0), { caps: false });
    }
    for (let i = 0; i < 6; i++) K.lantern(c, 97 + i * 5.2, y + 4.6, -45.6, 0.36);
    c.glow(110, -38, NEON.amber, 3.4, 20);

    // --- the Calligrapher's Studio
    K.shophouse(c, { x0: -73, z0: -169, x1: -49, z1: -155 }, 1, { grand: true });
    for (let i = 0; i < 6; i++) {
      // scrolls hung out to dry
      banner(c, -71 + i * 4.2, y + 3.6, -146.5 + (i % 2) * 1.6, 0, 1, 1.3, 3.0, WHITE);
      c.g.box('solid_sway', -71 + i * 4.2, y + 2.2, -146.46 + (i % 2) * 1.6, 0.5, 1.9, 0.02, rgb(0x15181c), { params: [0, 0, 0, 0.5] });
    }
    K.cable(c, [-73, y + 3.7, -146.5], [-47, y + 3.7, -144.9], 0.1, 0.03);
    c.solid('solid', -56, y + 0.4, -150, 1.6, 0.8, 1.0, mul(st, 0.6)); // the ink stone
    c.g.box('ground', -56, y + 0.81, -150, 1.2, 0.02, 0.7, rgb(0x040506), { params: [0, 1, 0, 0] });
    c.glow(-60, -150, c.theme.lantern, 2, 14);

    // --- Visor Roost: a triad nest on a rooftop, sixteen metres up
    {
      const x0 = 164, x1 = 196, z0 = -186, z1 = -154, h = 16, cx = 180, cz = -170;
      const seed = r.range(1, 900), base = mul(c.theme.walls[3], 0.8);
      c.g.box('facade', cx, y + h / 2, cz, x1 - x0, h, z1 - z0, base, { v0: y, u0: seed, params: [seed, c.theme.litFrac, 0, 0], grad: 0.4, skip: 48 });
      c.col(cx, y + h / 2, cz, x1 - x0, h, z1 - z0);
      c.g.box('ground', cx, y + h - 0.1, cz, x1 - x0, 0.2, z1 - z0, mul(st, 0.7), { params: [1, 0, 0, 0], skip: 47 });
      for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x0, z0, x0, z1], [x0, z1, x0 + 12, z1], [x0 + 16, z1, x1, z1]]) wall(c, ax, az, bx, bz, 1.1, 0.4, mul(base, 0.8), 0, y + h);
      // the way up: two flights on the south face
      deck(c, x0 + 26, y + 8, z1 + 1.6, 6, 3.2, mul(c.theme.metal, 0.8), 0.3);
      stairs(c, x0 + 8, y, z1 + 1.6, x0 + 23, y + 8, z1 + 1.6, 2.6, mul(c.theme.metal, 0.8));
      stairs(c, x0 + 26, y + 8, z1 + 4.4, x0 + 14, y + h, z1 + 4.4, 2.6, mul(c.theme.metal, 0.8));
      deck(c, x0 + 28, y + 8, z1 + 4.4, 4, 2.6, mul(c.theme.metal, 0.8), 0.3);
      deck(c, x0 + 14, y + h, z1 + 2.4, 4, 5, mul(c.theme.metal, 0.8), 0.3);
      // tents, crates, the hawk's perch
      for (const [tx, tz, rot] of [[170, -180, 0.3], [190, -178, -0.4], [171, -160, 0.1]]) {
        c.g.roof(tx, y + h + 1.4, tz, 5, 4, 1.5, mul(r.pick(c.theme.cloth), 0.7), { rotY: rot, lift: 0 });
        for (const [ox, oz] of [[-2, -1.6], [2, -1.6], [2, 1.6], [-2, 1.6]]) c.g.box('solid', tx + ox, y + h + 0.7, tz + oz, 0.08, 1.4, 0.08, c.theme.timber);
        K.lantern(c, tx, y + h + 1.5, tz, 0.26, NEON.magenta);
      }
      for (let i = 0; i < 6; i++) K.crate(c, 186 + r.range(-3, 3), -160 + r.range(-3, 3), r.range(0.7, 1.1), y + h, r.range(0, 1));
      mast(c, 192, -182, 12, y + h, true);
      K.boardSign(c, cx, y + h + 4.2, z1 - 0.3, 0, 1, 12, NEON.magenta, c.atlas.horizontal[8], 3.2);
      for (const s of [-1, 1]) c.g.box('solid', cx + s * 5, y + h + 2.1, z1 - 0.3, 0.2, 4.2, 0.2, c.theme.dark);
      for (const [ax, az] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [cx, z1], [x1, cz], [x0, cz], [cx, z0]]) c.anchor(ax, y + h + 1.2, az);
      c.glow(cx, cz, NEON.magenta, 4, 26);
    }
  },
};

// ================================================================ level 7: Rail City

const L7: LandmarkDef = {
  reserve(c) {
    // the monorail corridor
    const p: RailPt = { x: 0, z: 0, tx: 0, tz: 0 };
    for (let s = 0; s < RAIL_LEN; s += 2) { railAt(s, p); c.markCircle(p.x, p.z, 5, 2); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) c.markRect(sx * 92 - 8.5, sz * 92 - 8.5, sx * 92 + 8.5, sz * 92 + 8.5, 0);
    c.markRect(-46, 84, 46, 104, 2);
    c.markRect(-46, -104, 46, -84, 2);
    c.markRect(-192, 128, -128, 174, 2);
    c.markCircle(170, -56, 15, 2);
    c.markRect(38, -194, 86, -150, 2);
    c.markRect(80, -82, 104, -66, 2);
  },
  rimGaps: (w) => throatGaps(7, w),
  pillar: (x, z) => (Math.abs(Math.abs(x) - 92) < 1 && Math.abs(Math.abs(z) - 92) < 1 ? { y: RAIL.y - 1.4, h: 7.4, alongX: true } : undefined),
  build(c) {
    const y = c.y0, st = c.theme.stone, r = c.rng, iron = mul(c.theme.metal, 0.8), ry = y + RAIL.y;
    throatBridges(c, 'iron');
    dock(c, 44.4, -31.6);

    // --- the monorail: a deck on pylons with a glowing guide rail
    {
      const a: RailPt = { x: 0, z: 0, tx: 0, tz: 0 }, b: RailPt = { x: 0, z: 0, tx: 0, tz: 0 };
      const step = 6, n = Math.round(RAIL_LEN / step), hw = RAIL.deckW / 2;
      for (let i = 0; i < n; i++) {
        railAt((i * RAIL_LEN) / n, a); railAt(((i + 1) * RAIL_LEN) / n, b);
        const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, len = Math.hypot(b.x - a.x, b.z - a.z), rot = Math.atan2(-(b.z - a.z), b.x - a.x);
        c.g.box('ground', mx, ry - 0.3, mz, len + 0.3, 0.6, RAIL.deckW, mul(iron, 0.9), { rotY: rot, params: [1, 0, 0, 0] });
        c.col(mx, ry - 0.3, mz, len + 0.3, 0.6, RAIL.deckW, rot);
        c.g.beam('solid', [a.x, ry - 1.1, a.z], [b.x, ry - 1.1, b.z], 1.1, 1.0, mul(iron, 0.6));
        c.g.beam('neon', [a.x, ry + 0.06, a.z], [b.x, ry + 0.06, b.z], 0.16, 0.08, NEON.cyan, undefined, [2.2, 0, 0, 0]);
        for (const s of [-1, 1]) c.g.beam('solid', [a.x - a.tz * hw * s, ry + 0.08, a.z + a.tx * hw * s], [b.x - b.tz * hw * s, ry + 0.08, b.z + b.tx * hw * s], 0.12, 0.16, mul(iron, 0.5));
        const inPillar = Math.abs(Math.abs(a.x) - 92) < 11 && Math.abs(Math.abs(a.z) - 92) < 11;
        if (i % 4 === 0 && !inPillar && c.occAt(a.x, a.z) !== 3) {
          c.solid('solid', a.x, y + (RAIL.y - 1.6) / 2, a.z, 1.3, RAIL.y - 1.6, 1.3, mul(st, 0.75), { rotY: rot, grad: 0.4 });
          c.g.box('solid', a.x, ry - 1.9, a.z, 1.6, 0.7, 3.6, mul(st, 0.7), { rotY: rot });
          c.g.box('neon', a.x - a.tz * 0.7, y + 3, a.z + a.tx * 0.7, 0.1, 1.6, 0.1, NEON.cyan, { params: [2, 0, 0, 0.4] });
          c.anchor(a.x, ry + 0.3, a.z);
          c.glow(a.x, a.z, NEON.cyan, 1.2, 9);
        }
      }
    }
    // --- the two stations
    for (const sz of [1, -1]) {
      const zc = sz * (RAIL.hz + RAIL.deckW / 2 + 4.1), py = ry;
      deck(c, 0, py, zc, 38, 8, mul(st, 1.05), 0.5);
      for (const px of [-17, -8, 8, 17]) {
        c.solid('solid', px, y + (RAIL.y - 0.5) / 2, zc + sz * 2.6, 0.9, RAIL.y - 0.5, 0.9, mul(st, 0.75), { grad: 0.4 });
        c.g.cyl('solid', px, py, zc + sz * 3.2, 0.2, 0.2, 4.2, 6, iron);
      }
      c.g.box('solid', 0, py + 4.3, zc + sz * 1.2, 39, 0.25, 7.5, mul(iron, 0.7));
      c.g.beam('neon', [-19.5, py + 4.1, zc - sz * 2.5], [19.5, py + 4.1, zc - sz * 2.5], 0.1, 0.1, NEON.cyan, undefined, [2.4, 0, 0, 0]);
      K.boardSign(c, 0, py + 5.3, zc - sz * 2.4, 0, -sz, 9, NEON.cyan, c.atlas.horizontal[7], 3);
      K.balustrade(c, [[-19, zc + sz * 3.9], [19, zc + sz * 3.9]], py, false, 'iron');
      for (const sx of [-1, 1]) {
        stairs(c, sx * 43, y, zc, sx * 19, py, zc, 3.4, mul(st, 0.9));
        K.balustrade(c, [[sx * 19, zc + sz * 3.9], [sx * 19, zc + sz * 1.9]], py, false, 'iron');
        c.solid('solid', sx * 12, py + 0.42, zc + sz * 2.6, 3, 0.14, 0.7, mul(c.theme.timber, 1.3));
        K.lantern(c, sx * 14, py + 3.7, zc, 0.4, NEON.cyan);
      }
      // conductors' shrine
      c.solid('solid', -6, py + 0.5, zc + sz * 3.2, 0.9, 1.0, 0.7, c.theme.cinnabar);
      K.lantern(c, -6, py + 1.5, zc + sz * 3.2, 0.14, NEON.red, 0);
      c.spot('station', 0, py, sz * RAIL.hz, 0, { i: sz > 0 ? 0 : 1 });
      c.glow(0, zc, NEON.cyan, 4, 30);
    }
    // --- the Needle Tower: the megapillar the line runs straight through
    {
      const nx = 92, nz = -92;
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) K.bladeSign(c, nx + s * 7.6, y + 22 + k * 9, nz + 7.6, 0, 1, 7, NEON.cyan);
      c.g.box('neon', nx, c.y1 - 9, nz + 7.7, 0.3, 14, 0.3, NEON.white, { params: [3, 0, 0, 0.3] });
      K.boardSign(c, nx, y + RAIL.y + 7.2, nz + 7.8, 0, 1, 10, NEON.cyan, c.atlas.horizontal[7], 3.2);
      // the seal is set into the track bed itself: trains pass over it
      {
        const sid = c.g.nextId(), sy = y + RAIL.y;
        c.g.cyl('solid', nx, sy, nz, 1.3, 1.3, 0.05, 12, c.theme.gold, { id: sid, params: [0.3, 0, 0, 0] });
        c.g.cyl('neon', nx, sy + 0.05, nz, 0.95, 0.95, 0.02, 12, NEON.jade, { params: [2, 0, 0, 0.3] });
        c.spot('seal', nx, sy + 1.3, nz, 0, { level: c.level });
        c.glow(nx, nz, NEON.jade, 2.2, 14);
      }
      for (const lx of [84, 100]) K.lampPost(c, lx, -74, 5);
      c.glow(nx, -76, NEON.cyan, 4, 20);
    }

    // --- the Rail Depot
    {
      const car = (cx: number, cz: number, col: RGB) => {
        c.solid('solid', cx, y + 2.2, cz, 15, 3.2, 2.9, col, { grad: 0.2 });
        c.g.box('solid', cx, y + 2.6, cz, 15.06, 1.0, 2.96, rgb(0x1a2230), { params: [0.25, 0, 0, 0] });
        c.g.box('neon', cx, y + 1.3, cz, 15.08, 0.12, 2.98, NEON.cyan, { params: [1.8, 0, 0, 0] });
        c.g.box('solid', cx, y + 0.3, cz, 13, 0.6, 1.2, mul(iron, 0.5));
        c.walkQuad([cx - 7.5, y + 3.82, cz + 1.45], [cx + 7.5, y + 3.82, cz + 1.45], [cx + 7.5, y + 3.82, cz - 1.45], [cx - 7.5, y + 3.82, cz - 1.45]);
      };
      car(-168, 140, mul(WHITE, 0.8)); car(-150, 148, mul(WHITE, 0.7)); car(-170, 156, mul(c.theme.cinnabar, 0.8));
      // a stripped car on jacks
      c.g.box('solid', -146, y + 2.4, 164, 15, 0.3, 2.9, mul(iron, 0.6)); c.g.box('solid', -146, y + 1.2, 164, 13, 0.5, 1.2, mul(iron, 0.5));
      for (const ox of [-6, 6]) c.solid('solid', -146 + ox, y + 0.5, 164, 0.8, 1.0, 2.4, c.theme.cinnabar);
      // shed
      for (const px of [-186, -166, -146, -134]) for (const pz of [133, 170]) { c.g.cyl('solid', px, y, pz, 0.3, 0.3, 9, 6, iron); c.col(px, y + 4.5, pz, 0.6, 9, 0.6); c.anchor(px, y + 9.4, pz); }
      c.g.roof(-160, y + 9, 151.5, 58, 42, 3, mul(c.theme.roof, 0.8), { lift: 0.3, ridge: 0.8 });
      for (const px of [-178, -158, -140]) K.lantern(c, px, y + 8, 151, 0.5, NEON.cyan);
      for (const [ax, az, bx, bz] of [[-191, 129, -129, 129], [-191, 129, -191, 173], [-191, 173, -129, 173], [-129, 129, -129, 146], [-129, 158, -129, 173]]) wall(c, ax, az, bx, bz, 2.8, 0.25, mul(iron, 0.55));
      for (let i = 0; i < 7; i++) K.crate(c, -136 + r.range(-3, 3), 136 + r.range(0, 6), r.range(0.7, 1.2));
      K.boardSign(c, -128.6, y + 5, 152, 1, 0, 8, NEON.amber, undefined, 2.6);
      c.glow(-160, 150, NEON.cyan, 3, 34);
    }

    // --- the Signal Tower
    {
      const tx = 170, tz = -58;
      c.solid('solid', tx, y + 3, tz, 5, 6, 5, mul(st, 0.8), { grad: 0.4 });
      deck(c, tx, y + 6, tz, 10, 10, mul(iron, 0.9), 0.3);
      K.balustrade(c, [[tx - 1.8, tz + 5], [tx - 5, tz + 5], [tx - 5, tz - 5], [tx + 5, tz - 5], [tx + 5, tz + 5], [tx + 1.8, tz + 5]], y + 6, false, 'iron');
      stairs(c, tx, y, tz + 17, tx, y + 6, tz + 5, 3.2, iron);
      // the great brass lever
      c.solid('solid', tx, y + 6.4, tz + 2, 1.4, 0.8, 0.8, mul(iron, 0.6));
      c.g.beam('solid', [tx, y + 6.6, tz + 2], [tx + 0.5, y + 8.4, tz + 2], 0.14, 0.14, c.theme.gold, undefined, [0.3, 0, 0, 0]);
      c.g.ball('solid', tx + 0.5, y + 8.5, tz + 2, 0.2, 0.2, 0.2, c.theme.cinnabar);
      // lattice mast to the top
      for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) c.g.beam('solid', [tx + ox * 1.8, y + 6, tz - 2 + oz * 1.8], [tx + ox * 0.6, y + 18, tz - 2 + oz * 0.6], 0.14, 0.14, iron);
      for (let k = 0; k < 4; k++) { const hy = y + 8 + k * 2.8, e = 1.6 - k * 0.3; c.g.box('solid', tx, hy, tz - 2, e * 2, 0.1, e * 2, iron); c.anchor(tx, hy, tz - 2 + e); }
      deck(c, tx, y + 18, tz - 2, 3.2, 3.2, iron, 0.25);
      c.col(tx, y + 12, tz - 2, 1.8, 11.4, 1.8);
      for (const [k, col] of [[0, NEON.red], [1, NEON.amber], [2, NEON.cyan]] as const) c.g.ball('neon', tx + 2.4, y + 15 - k * 1.3, tz - 2, 0.36, 0.36, 0.36, col, { params: [3, 0, 0, k === 0 ? 0.9 : 0.2], seg: 6, rings: 4 });
      c.g.box('solid', tx + 2.4, y + 13.7, tz - 2.3, 0.9, 4.2, 0.3, rgb(0x15181c));
      c.g.beam('solid', [tx + 0.6, y + 16, tz - 2], [tx + 2.4, y + 16, tz - 2], 0.1, 0.1, iron);
      // jammed signal board at the foot
      c.solid('solid', tx + 3, y + 1.1, tz + 9.5, 1.6, 2.2, 0.4, mul(iron, 0.7));
      c.g.box('neon', tx + 3, y + 1.5, tz + 9.72, 1.2, 0.8, 0.04, NEON.amber, { params: [1.6, 0, 0, 0.8] });
      c.glow(tx, tz + 6, NEON.amber, 3, 18);
    }

    // --- Iron Rail Hall
    {
      const x0 = 40, x1 = 84, z0 = -192, z1 = -152, wc = mul(c.theme.walls[3], 0.7);
      wall(c, x0, z0, x1, z0, 5.5, 0.9, wc, 0.9);
      wall(c, x0, z0, x0, z1, 5.5, 0.9, wc, 0.9);
      wall(c, x1, z0, x1, z1, 5.5, 0.9, wc, 0.9);
      wall(c, x0, z1, 57, z1, 5.5, 0.9, wc, 0.9);
      wall(c, 67, z1, x1, z1, 5.5, 0.9, wc, 0.9);
      for (const gx of [57, 67]) c.solid('solid', gx, y + 3.6, z1, 1.3, 7.2, 1.3, iron, { grad: 0.3 });
      // the gate lintel is a length of rail
      c.g.box('solid', 62, y + 7.1, z1, 12, 0.7, 1.0, mul(iron, 0.6));
      c.g.beam('neon', [56.5, y + 6.6, z1 + 0.6], [67.5, y + 6.6, z1 + 0.6], 0.12, 0.12, NEON.cyan, undefined, [2.4, 0, 0, 0]);
      K.boardSign(c, 62, y + 8.6, z1 + 0.6, 0, 1, 8, NEON.cyan, undefined, 3);
      K.shophouse(c, { x0: x0 + 3, z0: z0 + 3, x1: x1 - 3, z1: z0 + 19 }, 2, { grand: true });
      for (const [bx, bz] of [[46, -160], [78, -160], [46, -172], [78, -172]]) brazier(c, bx, bz, NEON.cyan);
      for (let i = 0; i < 6; i++) { K.crate(c, 44 + r.range(0, 3), -168 + i * 1.6, r.range(0.8, 1.2)); if (i % 2) K.barrel(c, 80, -164 - i * 1.4); }
      for (let i = 0; i < 4; i++) banner(c, x0 + 0.6, y + 5, -186 + i * 8, 1, 0, 1.6, 3.6, mul(rgb(0x1c3a4c), 1));
      c.glow(62, -166, NEON.cyan, 3.4, 26);
    }
  },
};

// ================================================================ level 8: Cloud Pavilions

function android(c: LevelCtx, x: number, z: number, rot: number) {
  const y = c.y0, id = c.g.nextId();
  c.g.cyl('solid', x, y, z, 0.2, 0.3, 1.0, 6, WHITE, { id });
  c.g.cyl('solid', x, y + 1.0, z, 0.32, 0.26, 0.55, 6, WHITE, { id });
  c.g.ball('solid', x, y + 1.78, z, 0.16, 0.19, 0.16, WHITE, { id, seg: 6, rings: 4 });
  c.g.box('neon', x + Math.sin(rot) * 0.15, y + 1.8, z + Math.cos(rot) * 0.15, 0.18, 0.03, 0.03, NEON.cyan, { rotY: rot, params: [2.2, 0, 0, 0] });
  c.g.cyl('solid', x, y + 2.0, z, 0.34, 0.02, 0.16, 8, mul(c.theme.gold, 0.9), { id });
  c.col(x, y + 1, z, 0.6, 2, 0.6);
}

const L8: LandmarkDef = {
  reserve(c) {
    c.markCircle(0, 112, 22, 2);
    c.markRect(-113, 23, -87, 60, 2);
    c.markCircle(114, -114, 11.5, 2);
    c.markRect(-193, -63, -149, -19, 2);
    c.markRect(133, 31, 167, 72, 2);
  },
  calm: () => 0.25,
  rimGaps: (w) => throatGaps(8, w),
  build(c) {
    const y = c.y0, st = c.theme.stone, r = c.rng, gold = c.theme.gold;
    const glass = rgb(0xa8e0f0);
    throatBridges(c, 'stone');
    dock(c);
    /** a wall of glass: a faintly lit pane in a white frame */
    const pane = (ax: number, az: number, bx: number, bz: number, h: number, y0 = y) => {
      const len = Math.hypot(bx - ax, bz - az), rot = Math.atan2(-(bz - az), bx - ax), mx = (ax + bx) / 2, mz = (az + bz) / 2;
      c.g.box('solid_ds', mx, y0 + h / 2, mz, len, h, 0.04, mul(glass, 0.35), { rotY: rot, params: [0.55, 0, 0, 0] });
      c.g.box('solid', mx, y0 + h, mz, len, 0.14, 0.2, WHITE, { rotY: rot });
      c.g.box('solid', mx, y0 + 0.1, mz, len, 0.2, 0.24, WHITE, { rotY: rot });
      for (const [px, pz] of [[ax, az], [bx, bz]]) c.g.box('solid', px, y0 + h / 2, pz, 0.18, h, 0.18, WHITE);
      c.col(mx, y0 + h / 2, mz, len, h, 0.2, rot);
    };

    // --- the Jade Garden: koi pond, moon bridge, glass houses
    {
      const gx = 0, gz = 112;
      c.g.cyl('ground', gx, y + 0.02, gz, 21, 21, 0.08, 32, rgb(0x54786a), { params: [0, 0, 0, 0] });
      pool(c, gx, gz, 8, y + 0.16, rgb(0x0a2a2c), 0.12, 24);
      // koi: slow gold commas under the surface
      for (let i = 0; i < 9; i++) { const a = r.range(0, 6.28), d = r.range(1, 6.5); c.g.box('neon', gx + Math.cos(a) * d, y + 0.19, gz + Math.sin(a) * d, 0.5, 0.02, 0.16, i % 3 ? NEON.amber : NEON.white, { rotY: r.range(0, 3), params: [1.4, 0, 0, 0.4] }); }
      // the moon bridge, north to south
      const top = y + 3.1, br = mul(WHITE, 0.92);
      stairs(c, gx, y, gz - 11, gx, top, gz - 4.5, 3, br);
      stairs(c, gx, y, gz + 11, gx, top, gz + 4.5, 3, br);
      deck(c, gx, top, gz, 3, 9.2, br, 0.4);
      K.balustrade(c, [[gx - 1.4, gz - 4.5], [gx - 1.4, gz + 4.5]], top, false, 'stone');
      K.balustrade(c, [[gx + 1.4, gz - 4.5], [gx + 1.4, gz + 4.5]], top, false, 'stone');
      for (let i = 0; i <= 8; i++) { const t = i / 8, a = Math.PI * t; for (const s of [-1.4, 1.4]) if (i < 8) c.g.beam('solid', [gx + s, y + Math.sin(a) * 2.6, gz - 4.6 + t * 9.2], [gx + s, y + Math.sin(Math.PI * (i + 1) / 8) * 2.6, gz - 4.6 + (i + 1) / 8 * 9.2], 0.2, 0.3, mul(br, 0.8)); }
      sealAltar(c, gx + 4.6, gz);
      for (const [tx, tz, h] of [[-13, 102, 7], [12, 101, 8], [15, 121, 6.5], [-14, 123, 8], [-18, 112, 6]]) K.tree(c, tx, tz, h, h * 0.6);
      // two glass houses
      for (const s of [-1, 1]) {
        const hx = gx + s * 12, hz = gz + 14;
        pane(hx - 3, hz - 2.5, hx + 3, hz - 2.5, 3.4); pane(hx - 3, hz + 2.5, hx + 3, hz + 2.5, 3.4); pane(hx + s * 3, hz - 2.5, hx + s * 3, hz + 2.5, 3.4);
        c.g.roof(hx, y + 3.4, hz, 7.4, 6.4, 1.6, mul(glass, 0.5), { lift: 0.2 });
        c.g.ball('solid_sway', hx, y + 1.3, hz, 1.6, 1.2, 1.4, c.theme.foliage, { jitter: 0.2, params: [0, 0, 0, 0.15], cTop: mul(c.theme.foliage, 1.6) });
        c.glow(hx, hz, NEON.jade, 1.4, 9);
      }
      // stone lanterns
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.39; const lx = gx + Math.cos(a) * 19, lz = gz + Math.sin(a) * 19; c.g.cyl('solid', lx, y, lz, 0.22, 0.16, 1.2, 6, st); c.g.box('solid', lx, y + 1.45, lz, 0.5, 0.5, 0.5, WHITE, { params: [1.3, 0, 0, 0] }); c.g.roof(lx, y + 1.7, lz, 1.1, 1.1, 0.4, st, { lift: 0.15, ridge: 0 }); c.col(lx, y + 0.9, lz, 0.5, 1.8, 0.5); }
      c.glow(gx, gz, NEON.jade, 3, 26);
    }

    // --- the Glass Teahouse
    {
      const tx = -100, tz = 34;
      deck(c, tx, y + 0.3, tz, 20, 14, WHITE, 0.3);
      pane(tx - 9.6, tz - 6.6, tx + 9.6, tz - 6.6, 5, y + 0.3);
      pane(tx - 9.6, tz - 6.6, tx - 9.6, tz + 6.6, 5, y + 0.3);
      pane(tx + 9.6, tz - 6.6, tx + 9.6, tz + 6.6, 5, y + 0.3);
      pane(tx - 9.6, tz + 6.6, tx - 3, tz + 6.6, 5, y + 0.3);
      pane(tx + 3, tz + 6.6, tx + 9.6, tz + 6.6, 5, y + 0.3);
      c.g.box('solid', tx, y + 5.5, tz, 21, 0.3, 15, WHITE);
      c.g.roof(tx, y + 5.6, tz, 24, 18, 2.4, mul(glass, 0.55), { lift: 1.4 });
      c.g.box('neon', tx, y + 5.25, tz + 6.7, 6, 0.06, 0.06, NEON.white, { params: [2.2, 0, 0, 0] });
      for (const [ox, oz] of [[-5, -2], [5, -2], [0, 2.4]]) teaTable(c, tx + ox, tz + oz, y + 0.3);
      for (const ox of [-6, 6]) teaTable(c, tx + ox, 52);
      for (const s of [-1, 1]) K.lampPost(c, tx + s * 11, 56, 4.4);
      c.glow(tx, tz, NEON.white, 3.4, 20);
    }

    // --- the Star Observatory
    {
      const ox = 114, oz = -118;
      c.g.cyl('ground', 114, y, -114, 10.4, 11, 0.5, 24, mul(st, 1.05), { params: [1, 0, 0, 0] });
      c.col(114, y + 0.25, -114, 19, 0.5, 19); c.col(114, y + 0.25, -114, 19, 0.5, 19, Math.PI / 4);
      c.g.cyl('solid', ox, y + 0.5, oz, 1.6, 1.2, 1.6, 8, mul(st, 0.8));
      c.col(ox, y + 1.3, oz, 2.6, 1.6, 2.6);
      const cy = y + 6.2;
      c.g.ball('neon', ox, cy, oz, 0.7, 0.7, 0.7, NEON.violet, { params: [3, 0, 0, 0.3], seg: 8, rings: 5 });
      // armillary rings
      for (const [R, tiltX, tiltZ] of [[4, 0, 0], [3.6, 1.1, 0.2], [3.2, 0.5, 1.2], [2.6, 1.57, 0.6]] as const) {
        const N = 28;
        let prev: number[] | null = null;
        for (let i = 0; i <= N; i++) {
          const a = (i / N) * Math.PI * 2;
          let px = Math.cos(a) * R, py = 0, pz = Math.sin(a) * R;
          const y1 = py * Math.cos(tiltX) - pz * Math.sin(tiltX), z1 = py * Math.sin(tiltX) + pz * Math.cos(tiltX);
          const x2 = px * Math.cos(tiltZ) - y1 * Math.sin(tiltZ), y2 = px * Math.sin(tiltZ) + y1 * Math.cos(tiltZ);
          px = x2; py = y2; pz = z1;
          const p = [ox + px, cy + py, oz + pz];
          if (prev) c.g.beam('solid', prev, p, 0.16, 0.16, gold, undefined, [0.35, 0, 0, 0]);
          prev = p;
        }
      }
      for (const a of [0.5, 2.6, 4.7]) c.g.beam('solid', [ox + Math.cos(a) * 1.2, y + 2.1, oz + Math.sin(a) * 1.2], [ox + Math.cos(a) * 3.9, cy, oz + Math.sin(a) * 3.9], 0.14, 0.14, gold, undefined, [0.3, 0, 0, 0]);
      c.anchor(ox, cy + 4.4, oz);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; brazier(c, 114 + Math.cos(a) * 9.4, -114 + Math.sin(a) * 9.4, NEON.violet, y + 0.5, 0.8); }
      c.glow(ox, oz, NEON.violet, 4, 22);
    }

    // --- the Porcelain Barracks
    {
      const x0 = -192, x1 = -150, z0 = -62, z1 = -20;
      for (const [hx, hz, w, d] of [[-171, -56, 40, 9], [-187, -37, 8, 28]]) {
        c.solid('solid', hx, y + 3, hz, w, 6, d, WHITE, { grad: 0.25 });
        c.g.box('solid', hx, y + 3.4, hz, w + 0.1, 1.2, d + 0.1, rgb(0x1c2a40), { params: [0.3, 0, 0, 0] });
        c.g.roof(hx, y + 6, hz, w + 4, d + 4, 2.6, mul(c.theme.roof, 1.2), { lift: 1.2 });
      }
      // ranks of sleeping guards
      for (let i = 0; i < 7; i++) android(c, -180.5, -48 + i * 3.6, Math.PI / 2);
      for (let i = 0; i < 8; i++) android(c, -176 + i * 3.4, -50, 0);
      wall(c, x0, z1, -176, z1, 3.2, 0.5, WHITE, 0); wall(c, -164, z1, x1, z1, 3.2, 0.5, WHITE, 0);
      wall(c, x1, z0, x1, z1, 3.2, 0.5, WHITE, 0);
      for (const gx of [-176, -164]) { c.solid('solid', gx, y + 2.4, z1, 0.8, 4.8, 0.8, WHITE); c.g.box('neon', gx, y + 4.9, z1, 0.5, 0.2, 0.5, NEON.cyan, { params: [2.4, 0, 0, 0] }); }
      for (const [px, pz] of [[-158, -30], [-158, -44]]) { c.g.cyl('solid', px, y, pz, 0.12, 0.1, 6.5, 6, WHITE); banner(c, px + 0.8, y + 6.4, pz, 0, 1, 1.4, 3.6, rgb(0x2a4a7a)); }
      c.glow(-170, -40, NEON.cyan, 3, 26);
    }

    // --- the Hall of Records
    K.shophouse(c, { x0: 135, z0: 33, x1: 165, z1: 53 }, 3, { grand: true });
    for (const s of [-1, 1]) { K.stoneLion(c, 150 + s * 6, 56.5, 0); K.lampPost(c, 150 + s * 14, 66, 4.6); }
    for (let i = 0; i < 4; i++) c.solid('solid', 139 + i * 2.2, y + 0.9, 68, 1.6, 1.8, 0.6, mul(c.theme.timber, 1.2)); // record cabinets put out to air
    c.glow(150, 62, NEON.white, 2.6, 18);

    // --- under the pagoda: root cables coming down around the south end of the bridge
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, d = r.range(3, 9);
      K.cable(c, [Math.cos(a) * d, PAGODA.tiers[3] - 1, Math.sin(a) * d], [Math.cos(a) * (d + r.range(2, 8)), y + r.range(3, 9), Math.sin(a) * (d + r.range(2, 8))], r.range(0.2, 1.5), 0.06);
    }
    for (const s of [-1, 1]) { c.g.box('neon', s * 2.6, y + 1.4, 46, 0.14, 2.8, 0.14, NEON.violet, { params: [2.6, 0, 0, 0.3] }); c.solid('solid', s * 2.6, y + 0.2, 46, 0.7, 0.4, 0.7, st); }
    c.glow(0, 46, NEON.violet, 3, 14);
    c.glow(0, 0, NEON.violet, 4, 40);
    void walkFan;
  },
};

// ================================================================ level 9: the Crown

const L9: LandmarkDef = {
  reserve(c) {
    c.markCircle(134, 110, 13, 2);
    c.markCircle(-100, 80, 25, 2);
    c.markCircle(110, -104, 21, 2);
    c.markCircle(-200, -200, 16, 2);
  },
  rimGaps: (w) => throatGaps(9, w),
  pillar: (x, z) => ((x === 92 && z === -92) || (x === -92 && z === 92) || (x === -212 && z === -212) ? false : undefined),
  build(c) {
    const y = c.y0, st = c.theme.stone, r = c.rng, iron = mul(c.theme.metal, 0.7), red = c.theme.cinnabar, gold = c.theme.gold;
    throatBridges(c, 'iron');
    dock(c);

    // --- Crown Landing: the relay station where the Lantern Well stair comes up
    perch(c, 128, 110, 8, 4.4);
    mast(c, 128, 110, 22, y, true);
    stairs(c, 137, y, 114, 130.4, y + 8, 111.2, 2, iron);
    c.solid('solid', 138, y + 1.2, 104, 3.2, 2.4, 2.2, mul(c.theme.walls[1], 0.9), { grad: 0.3 });
    c.g.box('neon', 138, y + 1.4, 105.12, 1.6, 0.7, 0.04, NEON.cyan, { params: [1.8, 0, 0, 0.6] });
    for (const [lx, lz] of [[126, 118], [142, 116], [140, 100]]) K.lampPost(c, lx, lz, 4.4);
    c.glow(134, 110, NEON.cyan, 3, 18);

    // --- the Antenna Forest
    {
      const fx = -100, fz = 80;
      const tops: number[][] = [];
      for (let i = 0; i < 44; i++) {
        const a = r.range(0, Math.PI * 2), d = 4 + Math.sqrt(r.next()) * 20;
        const px = fx + Math.cos(a) * d, pz = fz + Math.sin(a) * d;
        if (Math.hypot(px - fx, pz - fz) < 4.5 || Math.hypot(px + 92, pz - 80) < 4 || Math.hypot(px + 110, pz - 80) < 4) continue;
        const h = r.range(8, 28);
        mast(c, px, pz, h, y, r.chance(0.3));
        tops.push([px, y + h * 0.8, pz]);
      }
      for (let i = 0; i < tops.length - 1; i += 2) K.cable(c, tops[i], tops[i + 1], r.range(0.5, 2.5), 0.04);
      perch(c, fx, fz, 12, 4.6);
      bell(c, fx, fz, y + 12, 0.8);
      perch(c, -92, 80, 20, 3.6);
      perch(c, -110, 80, 15, 3.6);
      c.glow(fx, fz, NEON.red, 3, 30);
    }

    // --- the Storm Temple: lightning rods, prayer flags, and the storm bell
    {
      const tx = 110, tz = -100;
      pavilion(c, tx, tz - 13, 16, 9, 5.6, { tiers: 2, col: mul(red, 0.8) });
      deck(c, tx, y + 0.4, tz - 13, 18, 11, mul(st, 1.05), 0.4);
      bell(c, tx, tz, y, 1.5);
      const rods: number[][] = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.39;
        const px = tx + Math.cos(a) * 17, pz = tz - 4 + Math.sin(a) * 17;
        c.g.cyl('solid', px, y, pz, 0.26, 0.05, 15, 6, mul(gold, 0.7), { params: [0.2, 0, 0, 0] });
        c.g.cyl('solid', px, y, pz, 0.6, 0.5, 1, 6, st);
        c.col(px, y + 7.5, pz, 0.6, 15, 0.6);
        c.anchor(px, y + 15, pz);
        c.spot('rod', px, y + 15, pz);
        rods.push([px, y + 9, pz]);
      }
      for (let i = 0; i < 8; i++) {
        const a = rods[i], b = rods[(i + 1) % 8];
        K.cable(c, a, b, 1.6, 0.03);
        for (let k = 1; k < 9; k++) { const t = k / 9, sag = 1.6 * 4 * t * (1 - t); c.g.box('solid_sway', a[0] + (b[0] - a[0]) * t, a[1] - sag - 0.35, a[2] + (b[2] - a[2]) * t, 0.5, 0.6, 0.03, [red, gold, rgb(0x2a5a8a), WHITE, rgb(0x2a7a4a)][k % 5], { rotY: Math.atan2(-(b[2] - a[2]), b[0] - a[0]), params: [0, 0, 0, 0.9] }); }
      }
      for (const s of [-1, 1]) brazier(c, tx + s * 6, tz + 4, NEON.cyan, y, 1.3);
      c.glow(tx, tz, NEON.cyan, 3.4, 26);
    }

    // --- the Typhoon Wall: the edge of the Crown
    {
      const vx = -200, vz = -200;
      c.g.cyl('ground', vx, y, vz, 12, 13, 0.6, 20, mul(st, 1.0), { params: [1, 0, 0, 0] });
      c.col(vx, y + 0.3, vz, 22, 0.6, 22); c.col(vx, y + 0.3, vz, 22, 0.6, 22, Math.PI / 4);
      bell(c, vx + 4, vz, y + 0.6, 1.3);
      const pts: number[][] = [];
      for (let i = 0; i <= 12; i++) { const a = Math.PI * 0.6 + (i / 12) * Math.PI * 1.3; pts.push([vx + Math.cos(a) * 11.6, vz + Math.sin(a) * 11.6]); }
      K.balustrade(c, pts, y + 0.6, false, 'stone');
      for (const [mx, mz, h] of [[-212, -196, 18], [-196, -212, 22], [-210, -210, 30]]) mast(c, mx, mz, h, y);
      for (let i = 0; i < 12; i++) banner(c, -211 + i * 1.3, y + 9 - Math.abs(i - 6) * 0.3, -197 - i * 1.3, 0.7, 0.7, 0.6, 1.3, [red, gold, WHITE][i % 3]);
      K.cable(c, [-212, y + 9.6, -196], [-196, y + 9.6, -212], 1.2, 0.03);
      // the kite line: something is flying out there
      c.g.beam('solid', [vx - 2, y + 1.6, vz - 2], [vx - 40, y + 30, vz - 40], 0.03, 0.03, WHITE);
      c.glow(vx, vz, NEON.cyan, 2.4, 18);
    }

    // --- the Pagoda Cradle (the hub itself is part of the pagoda) and the spire to the Dragon Crown
    {
      const R = PAGODA.r, cy = PAGODA.crownY, CR = PAGODA.crownR;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const px = Math.cos(a) * 9.5, pz = Math.sin(a) * 9.5;
        c.g.cyl('solid', px, y, pz, 0.5, 0.42, 7, 8, mul(red, 0.85));
        c.col(px, y + 3.5, pz, 0.9, 7, 0.9);
        K.lantern(c, Math.cos(a) * 11, y + 6.2, Math.sin(a) * 11, 0.42, NEON.violet);
      }
      c.g.cyl('solid', 0, y + 7, 0, 10.4, 10.4, 0.6, 8, mul(red, 0.7), { rot: Math.PI / 8 });
      c.g.cyl('solid', 0, y + 6.7, 0, 10.6, 10.6, 0.16, 8, gold, { rot: Math.PI / 8, params: [0.3, 0, 0, 0] });
      c.g.roof(0, y + 7.6, 0, R * 2 + 2, R * 2 + 2, 3.2, c.theme.roof, { lift: 2, ridge: 0 });
      // the spire: the city's last conduit, a vein of light climbing into the storm
      c.g.cyl('solid', 0, y, 0, 2.2, 1.5, 12, 8, mul(st, 0.6));
      c.g.cyl('solid', 0, y + 12, 0, 1.5, 0.9, cy - y - 12, 8, mul(iron, 0.8));
      c.g.cyl('neon', 0, y + 1, 0, 2.3, 0.95, cy - y - 1.9, 4, NEON.violet, { params: [1.6, 0, 0, 0.2], caps: false, rot: 0.4 });
      c.col(0, y + (cy - y - 0.8) / 2, 0, 3.4, cy - y - 0.8, 3.4);
      c.g.cyl('neon', 0, cy + 0.02, 0, 2.4, 2.4, 0.03, 16, NEON.violet, { params: [1.3, 0, 0, 0.3] });
      c.g.cyl('solid', 0, cy + 0.02, 0, 2.9, 2.9, 0.05, 16, gold, { caps: false, params: [0.3, 0, 0, 0] });
      for (let k = 1; k <= 5; k++) { const hy = y + 7 + k * 5; c.g.cyl('solid', 0, hy, 0, 2.6 - k * 0.2, 2.6 - k * 0.2, 0.3, 8, gold, { params: [0.3, 0, 0, 0] }); for (let j = 0; j < 3; j++) { const a = k * 1.3 + j * 2.1; c.anchor(Math.cos(a) * 2.8, hy + 0.4, Math.sin(a) * 2.8); } }
      c.spot('lift', 10.9, y, -6.3, 0, { to: cy });
      // the Dragon Crown: a ring in the sky
      const oct = (rr: number) => { const p: number[][] = []; for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; p.push([Math.cos(a) * rr, Math.sin(a) * rr]); } return p; };
      c.g.cyl('ground', 0, cy - 0.8, 0, CR, CR - 1.4, 0.8, 16, mul(st, 0.95), { params: [1, 0, 0, 0] });
      walkFan(c, oct(CR), cy);
      c.g.cyl('solid', 0, cy + 0.02, 0, CR - 0.6, CR - 0.6, 0.05, 16, gold, { caps: false, params: [0.3, 0, 0, 0] });
      c.g.cyl('solid', 0, cy + 0.02, 0, 7, 7, 0.05, 16, gold, { caps: false, params: [0.3, 0, 0, 0] });
      c.g.cyl('solid', 0, cy - 5, 0, 1.0, CR - 3, 4.2, 16, mul(st, 0.5));
      for (let i = 0; i < 9; i++) {
        // nine horns of the crown, each a conduit
        const a = (i / 9) * Math.PI * 2;
        const px = Math.cos(a) * (CR - 0.8), pz = Math.sin(a) * (CR - 0.8);
        c.g.beam('solid', [px, cy, pz], [px * 1.12, cy + 9, pz * 1.12], 0.7, 0.7, mul(iron, 0.7));
        c.g.beam('neon', [px * 0.99, cy + 0.5, pz * 0.99], [px * 1.105, cy + 9.4, pz * 1.105], 0.16, 0.16, NEON.violet, undefined, [2.6, 0, 0, 0.3]);
        c.col(px * 1.03, cy + 2, pz * 1.03, 1.2, 4, 1.2, -a);
        c.anchor(px * 1.12, cy + 9.2, pz * 1.12);
        c.spot('horn', px * 1.12, cy + 9.4, pz * 1.12, 0, { i });
        const b = ((i + 1) / 9) * Math.PI * 2;
        const pts: number[][] = [];
        for (let k = 0; k <= 4; k++) { const t = a + ((b - a) * (0.14 + 0.72 * k / 4)); pts.push([Math.cos(t) * (CR - 0.5), Math.sin(t) * (CR - 0.5)]); }
        K.balustrade(c, pts, cy, false, 'iron');
      }
      c.spot('arena', 0, cy, 0, 0, { id: 'dragon_crown', r: CR - 1 });
      c.glow(0, 0, NEON.violet, 5, 40);
    }
  },
};

export const HIGH: Record<number, LandmarkDef> = { 6: L6, 7: L7, 8: L8, 9: L9 };

// Shared pieces for the hand-placed landmarks: stairs, decks, walls, pools, docks, heaps, masts.
import type { LevelCtx } from './ctx.ts';
import { THROAT_BRIDGES, WELLS } from '../core/constants.ts';
import type { WellDef } from '../core/constants.ts';
import { mul, rgb } from './geo.ts';
import type { RGB } from './geo.ts';
import * as K from './kit.ts';
import { NEON } from './theme.ts';

export const THROAT = WELLS[0];

/** push a flat walkable polygon (fan) into the collider soup */
export function walkFan(c: LevelCtx, pts: number[][], y: number) {
  const b = c.tris.verts.length / 3;
  for (const p of pts) c.tris.verts.push(p[0], y, p[1]);
  for (let i = 1; i < pts.length - 1; i++) c.tris.idx.push(b, b + i + 1, b + i);
}

/** openings in the Throat railing where this level's bridges leave */
export function throatGaps(level: number, w: WellDef): { a: number; w: number }[] {
  if (w.id !== 'throat') return [];
  const out: { a: number; w: number }[] = [];
  for (const [ax, az, bx, bz, bw] of THROAT_BRIDGES[level] ?? []) {
    for (const [x, z] of [[ax, az], [bx, bz]]) if (Math.hypot(x, z) > w.r - 2) out.push({ a: Math.atan2(z, x), w: (bw / 2 + 0.5) / w.r });
  }
  return out;
}

/** a raised walkable slab */
export function deck(c: LevelCtx, x: number, yTop: number, z: number, sx: number, sz: number, col: RGB, th = 0.4, rot = 0, paving = 1) {
  c.g.box('ground', x, yTop - th / 2, z, sx, th, sz, col, { rotY: rot, params: [paving, 0, 0, 0] });
  c.col(x, yTop - th / 2, z, sx, th, sz, rot);
}

/** a straight flight of steps from a (low) to b (high), walkable as a ramp */
export function stairs(c: LevelCtx, ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number, col?: RGB, rails = true) {
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  const ux = dx / len, uz = dz / len, sx = -uz * width / 2, sz = ux * width / 2;
  const st = col ?? mul(c.theme.stone, 0.92);
  const id = c.g.nextId();
  const n = Math.max(2, Math.round(Math.abs(by - ay) / 0.3));
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const y = ay + (by - ay) * t1;
    const mx = ax + dx * (t0 + t1) / 2, mz = az + dz * (t0 + t1) / 2;
    c.g.box('solid', mx, y - 0.25, mz, len / n + 0.02, 0.5, width, st, { rotY: Math.atan2(-dz, dx), id, top: mul(st, 1.12) });
  }
  c.walkQuad([ax + sx, ay, az + sz], [ax - sx, ay, az - sz], [bx - sx, by, bz - sz], [bx + sx, by, bz + sz]);
  c.walkQuad([ax + sx, ay, az + sz], [bx + sx, by, bz + sz], [bx - sx, by, bz - sz], [ax - sx, ay, az - sz]);
  for (const s of [-1, 1]) {
    const k = s * (1 - 0.14 / width);
    c.g.beam('solid', [ax + sx * s, ay - 0.5, az + sz * s], [bx + sx * s, by - 0.5, bz + sz * s], 0.25, 0.9, mul(st, 0.55), id);
    if (!rails) continue;
    const m = Math.max(1, Math.round(len / 2.2));
    for (let i = 0; i <= m; i++) {
      const t = i / m;
      c.g.box('solid', ax + dx * t + sx * k, ay + (by - ay) * t + 0.55, az + dz * t + sz * k, 0.12, 1.1, 0.12, c.theme.dark, { id });
    }
    c.g.beam('solid', [ax + sx * k, ay + 1.1, az + sz * k], [bx + sx * k, by + 1.1, bz + sz * k], 0.1, 0.1, c.theme.cinnabar, id);
    c.col((ax + bx) / 2 + sx * k, (ay + by) / 2 + 0.6, (az + bz) / 2 + sz * k, len, Math.abs(by - ay) + 1.2, 0.16, Math.atan2(-dz, dx));
  }
}

/** a straight wall with a collider; crenel > 0 adds battlements */
export function wall(c: LevelCtx, ax: number, az: number, bx: number, bz: number, h: number, th: number, col: RGB, crenel = 0, y = c.y0) {
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  if (len < 0.05) return;
  const rot = Math.atan2(-dz, dx), mx = (ax + bx) / 2, mz = (az + bz) / 2;
  c.g.box('solid', mx, y + h / 2, mz, len, h, th, col, { rotY: rot, grad: 0.4 });
  c.col(mx, y + h / 2, mz, len, h, th, rot);
  if (crenel > 0) {
    const n = Math.max(1, Math.round(len / (crenel * 2)));
    const id = c.g.nextId();
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      c.g.box('solid', ax + dx * t, y + h + crenel * 0.4, az + dz * t, len / n * 0.5, crenel * 0.8, th, mul(col, 1.08), { rotY: rot, id });
    }
    c.g.box('solid', mx, y + h - 0.2, mz, len, 0.3, th + 0.5, mul(col, 0.8), { rotY: rot, id });
  }
}

/** a disc of still liquid; glow > 0 makes it emissive (coolant, slag) */
export function pool(c: LevelCtx, x: number, z: number, r: number, y: number, col: RGB, glow = 0, sides = 28) {
  c.g.cyl('ground', x, y - 0.05, z, r, r, 0.05, sides, col, { params: [0, 1, glow, 0] });
  c.g.cyl('solid', x, y - 0.3, z, r + 0.5, r + 0.5, 0.42, sides, mul(c.theme.stone, 0.8), { caps: false });
}

/** rectangular liquid surface */
export function liquid(c: LevelCtx, x: number, y: number, z: number, sx: number, sz: number, col: RGB, glow = 0) {
  c.g.box('ground', x, y - 0.1, z, sx, 0.2, sz, col, { params: [0, 1, glow, 0], skip: 47 });
}

/** the Dragon Line dock: a jade conduit rising from a small dais; fast travel + checkpoint */
export function dock(c: LevelCtx, x = 38, z = -38) {
  const y = c.y0, st = c.theme.stone, id = c.g.nextId();
  c.g.cyl('ground', x, y, z, 3.2, 3.4, 0.24, 8, mul(st, 1.15), { id, rot: Math.PI / 8, params: [1, 0, 0, 0] });
  c.g.cyl('solid', x, y + 0.24, z, 3.25, 3.25, 0.05, 8, c.theme.gold, { caps: false, rot: Math.PI / 8, params: [0.2, 0, 0, 0] });
  c.col(x, y + 0.12, z, 5.6, 0.24, 5.6);
  // the conduit: a glowing vein between two dragon-coil brackets, running up to the slab
  c.g.cyl('neon', x, y + 0.24, z, 0.14, 0.14, c.y1 - y, 6, NEON.jade, { params: [2.6, 0, 0, 0], caps: false });
  c.g.cyl('solid', x, y + 0.24, z, 0.55, 0.42, 1.25, 8, mul(st, 0.7), { id });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    c.g.box('solid', x + Math.cos(a) * 0.6, y + 2.2, z + Math.sin(a) * 0.6, 0.16, 2.2, 0.16, c.theme.gold, { id, rotY: -a, params: [0.25, 0, 0, 0] });
    K.lantern(c, x + Math.cos(a) * 2.5, y + 2.4, z + Math.sin(a) * 2.5, 0.26, NEON.jade);
    c.g.box('solid', x + Math.cos(a) * 2.5, y + 1.2, z + Math.sin(a) * 2.5, 0.1, 2.4, 0.1, c.theme.dark, { id });
  }
  c.g.cyl('solid', x, y + 3.3, z, 0.9, 0.9, 0.16, 8, c.theme.gold, { id, params: [0.25, 0, 0, 0] });
  c.col(x, y + 1, z, 1, 2, 1);
  c.glow(x, z, NEON.jade, 2.6, 12);
  c.spot('dock', x, y + 1.4, z, 0, { level: c.level });
  c.place(`dock_${c.level}`, x + 2.6, z + 2.6, 5);
}

/** the level's dragon seal on a low altar */
export function sealAltar(c: LevelCtx, x: number, z: number, y = c.y0) {
  const st = c.theme.stone, id = c.g.nextId();
  c.g.cyl('solid', x, y, z, 1.6, 1.3, 1.0, 8, mul(st, 0.8), { id });
  c.g.cyl('solid', x, y + 1.0, z, 1.35, 1.35, 0.06, 8, c.theme.gold, { id, caps: false, params: [0.2, 0, 0, 0] });
  c.col(x, y + 0.5, z, 2.6, 1, 2.6);
  c.spot('seal', x, y + 2.0, z, 0, { level: c.level });
  c.glow(x, z, NEON.jade, 2.2, 14);
}

/** fire bowl on a tripod */
export function brazier(c: LevelCtx, x: number, z: number, col: RGB = NEON.amber, y = c.y0, s = 1) {
  const id = c.g.nextId();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    c.g.beam('solid', [x + Math.cos(a) * 0.5 * s, y, z + Math.sin(a) * 0.5 * s], [x, y + 1.0 * s, z], 0.07, 0.07, c.theme.dark, id);
  }
  c.g.cyl('solid', x, y + 0.95 * s, z, 0.3 * s, 0.55 * s, 0.32 * s, 8, c.theme.dark, { id });
  c.g.cyl('neon', x, y + 1.24 * s, z, 0.45 * s, 0.1 * s, 0.5 * s, 6, col, { params: [3, 0, 0, 0.6] });
  c.col(x, y + 0.6 * s, z, 0.8 * s, 1.2 * s, 0.8 * s);
  c.glow(x, z, col, 2.0, 9);
  c.spot('fire', x, y + 1.4 * s, z, 0, { col });
}

/** heap of scrap / rubble: tumbled boxes, roughly conical, climbable */
export function heap(c: LevelCtx, x: number, z: number, r: number, h: number, cols: RGB[], y = c.y0) {
  const rg = c.rng, id = c.g.nextId();
  const n = Math.round(r * r * 1.1);
  for (let i = 0; i < n; i++) {
    const a = rg.range(0, Math.PI * 2), d = Math.sqrt(rg.next()) * r;
    const hh = h * (1 - d / r) * rg.range(0.5, 1.1);
    const s = rg.range(0.7, 2.2);
    c.g.box('solid', x + Math.cos(a) * d, y + hh * 0.5 + rg.range(0, 0.4), z + Math.sin(a) * d, s, Math.max(0.5, hh) + rg.range(0.2, 1.2), s * rg.range(0.6, 1.4), mul(rg.pick(cols), rg.range(0.6, 1.1)), { rotY: rg.range(0, 3), id, grad: 0.3 });
  }
  // stepped collider
  for (let k = 0; k < 4; k++) {
    const rr = r * (1 - k / 4.4), hh = (h * (k + 1)) / 4.6;
    c.col(x, y + hh / 2, z, rr * 1.5, hh, rr * 1.5, k * 0.5);
  }
}

/** antenna mast with cross arms, a red beacon and a grapple point */
export function mast(c: LevelCtx, x: number, z: number, h: number, y = c.y0, dish = false) {
  const id = c.g.nextId(), dk = mul(c.theme.metal, 0.7);
  c.g.cyl('solid', x, y, z, 0.5, 0.34, 1.2, 6, mul(c.theme.stone, 0.7), { id });
  c.g.cyl('solid', x, y, z, 0.18, 0.07, h, 6, dk, { id });
  const n = Math.max(2, Math.round(h / 5));
  for (let i = 1; i <= n; i++) {
    const hy = y + (h * i) / (n + 0.6), w = 2.6 * (1 - i / (n + 2)), a = i * 1.1;
    c.g.beam('solid', [x - Math.cos(a) * w, hy, z - Math.sin(a) * w], [x + Math.cos(a) * w, hy, z + Math.sin(a) * w], 0.07, 0.07, dk, id);
    for (const s of [-1, 1]) c.g.box('solid', x + Math.cos(a) * w * s, hy + 0.35, z + Math.sin(a) * w * s, 0.05, 0.7, 0.05, dk, { id });
    if (i % 2 === 0) c.anchor(x, hy, z);
  }
  if (dish) c.g.cyl('solid', x + 0.7, y + h * 0.55, z, 1.3, 0.3, 0.5, 10, mul(c.theme.plaster, 0.8), { id, caps: false });
  c.g.ball('neon', x, y + h + 0.15, z, 0.2, 0.2, 0.2, NEON.red, { params: [3.5, 0, 0, 0.9], seg: 6, rings: 4 });
  c.anchor(x, y + h, z);
  c.col(x, y + h / 2, z, 0.5, h, 0.5);
  c.glow(x, z, NEON.red, 0.7, 8);
}

/** a hanging banner: cloth strip with a gold hem */
export function banner(c: LevelCtx, x: number, yTop: number, z: number, nx: number, nz: number, w: number, h: number, col: RGB) {
  const rot = Math.atan2(-nz, nx) + Math.PI / 2;
  c.g.box('solid_sway', x, yTop - h / 2, z, w, h, 0.05, col, { rotY: rot, params: [0, 0, 0, 0.5], grad: 0.25 });
  c.g.box('solid_sway', x, yTop - h + 0.08, z, w, 0.16, 0.07, c.theme.gold, { rotY: rot, params: [0.2, 0, 0, 0.6] });
  c.g.box('solid', x, yTop + 0.05, z, w + 0.3, 0.1, 0.1, c.theme.dark, { rotY: rot });
}

/** an open pavilion: columns, tiled roof, optional second tier. Returns nothing; walk straight through. */
export function pavilion(c: LevelCtx, x: number, z: number, w: number, d: number, h: number, o: { y?: number; col?: RGB; tiers?: number; rot?: number; lanterns?: boolean } = {}) {
  const y = o.y ?? c.y0, col = o.col ?? c.theme.cinnabar, id = c.g.nextId(), rot = o.rot ?? 0;
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const nx = Math.max(2, Math.round(w / 4.5)), nz = Math.max(2, Math.round(d / 4.5));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    if (i > 0 && i < nx && j > 0 && j < nz) continue;
    const lx = -w / 2 + (w * i) / nx, lz = -d / 2 + (d * j) / nz;
    const px = x + lx * cs + lz * sn, pz = z - lx * sn + lz * cs;
    c.g.cyl('solid', px, y, pz, 0.3, 0.26, h, 8, col, { id });
    c.g.cyl('solid', px, y, pz, 0.42, 0.42, 0.3, 8, mul(c.theme.stone, 0.8), { id });
    c.col(px, y + h / 2, pz, 0.6, h, 0.6);
    if (o.lanterns !== false && (i + j) % 2 === 0) K.lantern(c, px + (lx / (w / 2)) * 0.9 * cs, y + h - 0.5, pz + (lz / (d / 2)) * 0.9 * cs, 0.3);
  }
  c.g.box('solid', x, y + h + 0.2, z, w + 0.6, 0.4, d + 0.6, mul(col, 0.75), { id, rotY: rot });
  c.g.box('solid', x, y + h - 0.05, z, w + 0.7, 0.12, d + 0.7, c.theme.gold, { id, rotY: rot, params: [0.15, 0, 0, 0] });
  c.g.roof(x, y + h + 0.4, z, w + 4.5, d + 4.5, Math.min(w, d) * 0.22 + 1, c.theme.roof, { rotY: rot, lift: 1.3, id });
  if ((o.tiers ?? 1) > 1) {
    const hh = y + h + 0.4 + Math.min(w, d) * 0.22 + 0.6;
    c.g.box('solid', x, hh + 0.9, z, w * 0.5, 1.8, d * 0.5, c.theme.plaster, { id, rotY: rot });
    c.g.box('solid', x, hh + 0.9, z, w * 0.5 + 0.06, 1.0, d * 0.5 + 0.06, rgb(0xb89860), { id, rotY: rot, params: [1.1, 0, 0, 0], skip: 48 });
    c.g.roof(x, hh + 1.8, z, w * 0.5 + 4, d * 0.5 + 4, Math.min(w, d) * 0.2 + 1, c.theme.roof, { rotY: rot, lift: 1.1, id });
    c.anchor(x, hh + 4.5, z);
  }
  c.glow(x, z, c.theme.lantern, 1.8, Math.max(w, d) * 0.7 + 4);
}

/** a round stone table with stools and a place to sit */
export function teaTable(c: LevelCtx, x: number, z: number, y = c.y0) {
  c.g.cyl('solid', x, y, z, 0.08, 0.08, 0.7, 5, c.theme.timber);
  c.g.cyl('solid', x, y + 0.7, z, 0.75, 0.75, 0.07, 10, mul(c.theme.timber, 1.4));
  c.col(x, y + 0.38, z, 1.3, 0.76, 1.3);
  for (const a of [0.4, 2.5, 4.4]) c.g.cyl('solid', x + Math.cos(a) * 1.15, y, z + Math.sin(a) * 1.15, 0.2, 0.2, 0.42, 6, c.theme.timber);
  c.g.cyl('solid', x + 0.1, y + 0.77, z, 0.13, 0.1, 0.16, 6, rgb(0xd8d4c8));
  c.spot('seat', x + Math.cos(0.4) * 1.15, y + 0.42, z + Math.sin(0.4) * 1.15, 0.4 + Math.PI);
}

/** a treasure cache: the runtime puts a chest here */
export function cache(c: LevelCtx, id: string, x: number, y: number, z: number, rot = 0) {
  c.spot('chest', x, y, z, rot, { id });
}

// The building + prop kit. Every piece draws into ctx.g, registers colliders, grapple anchors and neon light.
import { Matrix4, Vector3 } from 'three';
import { Rng } from '../core/rng.ts';
import type { LevelCtx, Lot } from './ctx.ts';
import { HIDE, hue, mul, mix3, rgb, ridgeOf } from './geo.ts';
import type { GeoBuilder, RGB } from './geo.ts';
import type { SignTile } from './signs.ts';
import { NEON } from './theme.ts';
import type { Theme } from './theme.ts';
import { overRoad, ROAD_AIR, roadRoom } from '../../travel.ts';

const UP = [0, 1, 0];
export const SIDES = [
  { nx: 1, nz: 0 }, { nx: -1, nz: 0 }, { nx: 0, nz: 1 }, { nx: 0, nz: -1 },
] as const;

export function sideOf(l: Lot, s: number) {
  const { nx, nz } = SIDES[s];
  const cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2;
  const w = l.x1 - l.x0, d = l.z1 - l.z0;
  const len = nx !== 0 ? d : w;
  return { nx, nz, tx: -nz, tz: nx, x: cx + (nx * w) / 2, z: cz + (nz * d) / 2, len };
}

const WARM = rgb(0xffb060), PAPER = rgb(0xffd9a0), TEAL = rgb(0x70e0d0), PINK = rgb(0xff80a0);

// ------------------------------------------------------------------ signs

function signUV(t: SignTile): number[] {
  return [t.u0, t.v0, t.u1, t.v0, t.u1, t.v1, t.u0, t.v1];
}

/** vertical neon blade sticking out of a wall at (x,y,z) [y = bottom], along normal n */
export function bladeSign(c: LevelCtx, x: number, y: number, z: number, nx: number, nz: number, h: number, col?: RGB, tile?: SignTile) {
  const t = tile ?? c.rng.pick(c.atlas.vertical);
  const w = h * t.aspect;
  const gap = c.rng.range(0.25, 0.9);
  if (gap + w > roadRoom(c.level, x, z, nx, nz)) y = Math.max(y, c.y0 + ROAD_AIR);
  const tx = -nz, tz = nx;
  const color = col ?? c.neonColor();
  const x0 = x + nx * gap, z0 = z + nz * gap, x1 = x + nx * (gap + w), z1 = z + nz * (gap + w);
  const id = c.g.nextId();
  const flick = c.rng.chance(0.07) ? c.rng.range(0.6, 1) : 0;
  const prm = [c.rng.range(2.2, 3.4), flick, 0, 0];
  const th = 0.09;
  // housing
  c.g.box('solid', (x0 + x1) / 2, y + h / 2, (z0 + z1) / 2, nx !== 0 ? w + 0.1 : 0.16, h + 0.1, nz !== 0 ? w + 0.1 : 0.16, c.theme.dark, { id });
  c.g.quad('sign', [x0 + tx * th, y, z0 + tz * th], [x1 + tx * th, y, z1 + tz * th], [x1 + tx * th, y + h, z1 + tz * th], [x0 + tx * th, y + h, z0 + tz * th], color, id, signUV(t), prm);
  c.g.quad('sign', [x1 - tx * th, y, z1 - tz * th], [x0 - tx * th, y, z0 - tz * th], [x0 - tx * th, y + h, z0 - tz * th], [x1 - tx * th, y + h, z1 - tz * th], color, id, signUV(t), prm);
  // brackets
  c.g.place(`bracket|${hue(c.theme.dark)}`, { x, y, z, rot: Math.atan2(-nz, nx), sx: gap + w, sy: h / 5 }, (q) => {
    q.beam('solid', [0, 4.8, 0], [1, 4.8, 0], 0.07, 0.07, c.theme.dark);
    q.beam('solid', [0, 0.2, 0], [1, 0.2, 0], 0.07, 0.07, c.theme.dark);
    q.beam('solid', [0, 5.9, 0], [1, 4.8, 0], 0.04, 0.04, c.theme.dark);
  });
  c.anchor(x1, y + h + 0.1, z1);
  c.glow((x0 + x1) / 2, (z0 + z1) / 2, color, 0.5 * h, 9 + h);
}

/** flat sign board on a wall. (x,y,z) centre, facing n */
export function boardSign(c: LevelCtx, x: number, y: number, z: number, nx: number, nz: number, w: number, col?: RGB, tile?: SignTile, power = 2.6) {
  const t = tile ?? c.rng.pick(c.atlas.horizontal);
  const h = w / t.aspect;
  const rx = nz, rz = -nx;
  const color = col ?? c.neonColor();
  const id = c.g.nextId();
  const ox = x + nx * 0.14, oz = z + nz * 0.14;
  c.g.box('solid', x + nx * 0.06, y, z + nz * 0.06, nx !== 0 ? 0.12 : w + 0.12, h + 0.12, nz !== 0 ? 0.12 : w + 0.12, c.theme.dark, { id });
  c.g.quad('sign', [ox - rx * w / 2, y - h / 2, oz - rz * w / 2], [ox + rx * w / 2, y - h / 2, oz + rz * w / 2], [ox + rx * w / 2, y + h / 2, oz + rz * w / 2], [ox - rx * w / 2, y + h / 2, oz - rz * w / 2], color, id, signUV(t), [power, c.rng.chance(0.05) ? 0.8 : 0, 0, 0]);
  c.glow(x + nx * 2, z + nz * 2, color, 0.35 * w, 8);
}

/** square single-glyph sign, either flat on a wall or free-standing on a roof */
export function squareSign(c: LevelCtx, x: number, y: number, z: number, nx: number, nz: number, size: number, col?: RGB) {
  boardSign(c, x, y, z, nx, nz, size, col, c.rng.pick(c.atlas.square), 3.0);
}

// ------------------------------------------------------------------ small props

/** The turn that makes a shape's +z point along a wall's outward normal. */
const facing = (nx: number, nz: number): number => Math.atan2(nx, nz);

/** A lantern on any builder: in the street, or as part of a bigger shape. */
function hang(g: GeoBuilder, th: Theme, x: number, y: number, z: number, s: number, col: RGB, sway: number): void {
  g.place(`lantern|${hue(col)}|${sway}`, { x, y, z, sx: s, sy: s, sz: s }, (q) => {
    const k = sway ? 'solid_sway' : 'solid', lit = [1.9, 0, 0, sway], off = [0, 0, 0, sway];
    q.cyl(k, 0, -1.2, 0, 0.55, 1, 0.6, 6, col, { params: lit, caps: false });
    q.cyl(k, 0, -0.6, 0, 1, 0.55, 0.6, 6, col, { params: lit, caps: false });
    q.cyl(k, 0, 0, 0, 0.4, 0.4, 0.12, 6, th.dark, { params: off, caps: 'top' });
    q.cyl(k, 0, -1.32, 0, 0.4, 0.4, 0.12, 6, th.dark, { params: off, caps: 'bottom' });
    q.box(k, 0, -1.75, 0, 0.1, 0.75, 0.1, th.gold, { params: [0.3, 0, 0, sway * 1.4], skip: HIDE.top });
  });
}
export function lantern(c: LevelCtx, x: number, y: number, z: number, s = 0.3, col?: RGB, sway = 1) {
  hang(c.g, c.theme, x, y, z, s, col ?? c.theme.lantern, sway);
}

/** string of lanterns sagging between two points */
export function lanternString(c: LevelCtx, a: number[], b: number[], n: number, col?: RGB, size = 0.26, sagK = 0.09) {
  let sag = Math.hypot(b[0] - a[0], b[2] - a[2]) * sagK;
  [a, b, sag] = clearRoad(c, a, b, sag, size * 2.2);
  cable(c, a, b, sag, 0.03);
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1);
    lantern(c, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t, size, col, 0.6);
  }
  const cl = col ?? c.theme.lantern;
  c.glow((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, cl, 0.22 * n, 10);
}

/** Over a road of the travel version a line hangs less deep, and higher if that isn't enough. `below` is what hangs from it. */
function clearRoad(c: LevelCtx, a: number[], b: number[], sag: number, below: number): [number[], number[], number] {
  if (!overRoad(c.level, a, b)) return [a, b, sag];
  const spare = Math.min(a[1], b[1]) - (c.y0 + ROAD_AIR + below), less = Math.min(sag, Math.max(spare, 0.3)), up = Math.max(0, less - spare);
  return up > 0 ? [[a[0], a[1] + up, a[2]], [b[0], b[1] + up, b[2]], less] : [a, b, less];
}

/** sagging cable (bundle) between two points */
export function cable(c: LevelCtx, a: number[], b: number[], sag = 1.2, w = 0.05) {
  [a, b, sag] = clearRoad(c, a, b, sag, w);
  const along = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = along.length();
  if (len < 0.05) return;
  if (Math.hypot(along.x, along.z) < 0.05 * len) { c.g.beam('solid', a, b, w, w, c.theme.dark); return; }
  // One hanging curve, stretched: its length along x, its sag along y, its thickness along z. The thickness
  // seen from the side is stretched with the sag, so there is a curve for each rough ratio of the two.
  const hangs = Math.max(sag, 0.05), step = Math.round(Math.log2(w / hangs) * 2) / 2, thick = 2 ** step / 2;
  along.divideScalar(len);
  const side = new Vector3().crossVectors(along, new Vector3(0, 1, 0)).normalize(), top = new Vector3().crossVectors(side, along);
  const m = new Matrix4().makeBasis(along.multiplyScalar(len), top.multiplyScalar(hangs), side.multiplyScalar(w)).setPosition(a[0], a[1], a[2]);
  c.g.place(`cable|${step}|${hue(c.theme.dark)}`, m, (q) => {
    const n = 5, y = (t: number) => -Math.sin(t * Math.PI), l = [false, true] as const;
    for (let i = 0; i < n; i++) {
      const s = i / n, e = (i + 1) / n, y0 = y(s), y1 = y(e), h = thick;
      const face = (p0: number[], p1: number[], p2: number[], p3: number[]) => q.quad('solid', p0, p1, p2, p3, c.theme.dark, 0, undefined, undefined, undefined, l);
      face([s, y0 + h, 0.5], [e, y1 + h, 0.5], [e, y1 + h, -0.5], [s, y0 + h, -0.5]);
      face([s, y0 - h, -0.5], [e, y1 - h, -0.5], [e, y1 - h, 0.5], [s, y0 - h, 0.5]);
      face([s, y0 - h, 0.5], [e, y1 - h, 0.5], [e, y1 + h, 0.5], [s, y0 + h, 0.5]);
      face([e, y1 - h, -0.5], [s, y0 - h, -0.5], [s, y0 + h, -0.5], [e, y1 + h, -0.5]);
    }
  });
}

export function lampPost(c: LevelCtx, x: number, z: number, h = 4.6) {
  const y = c.y0, th = c.theme;
  c.g.place(`lamp|${h}|${hue(th.stone, th.dark)}`, { x, y, z }, (q) => {
    q.cyl('solid', 0, 0, 0, 0.16, 0.1, 0.5, 6, th.stone, { caps: 'top' });
    q.cyl('solid', 0, 0.5, 0, 0.07, 0.06, h - 0.5, 6, th.dark, { caps: 'top' });
    q.beam('solid', [-0.7, h, 0], [0.7, h, 0], 0.07, 0.07, th.dark);
    hang(q, th, -0.6, h - 0.1, 0, 0.24, PAPER, 0.25);
    hang(q, th, 0.6, h - 0.1, 0, 0.24, PAPER, 0.25);
  });
  c.col(x, y + h / 2, z, 0.3, h, 0.3);
  c.glow(x, z, WARM, 1.1, 9);
  c.anchor(x, y + h + 0.1, z);
}

export function crate(c: LevelCtx, x: number, z: number, s = 0.8, y = c.y0, rot = 0) {
  const col = mix3(c.theme.timber, c.theme.plaster, c.rng.range(0.1, 0.5));
  c.g.place('crate', { x, y, z, rot, sx: s, sy: s, sz: s }, (q) => q.box('solid', 0, 0.5, 0, 1, 1, 1, [1, 1, 1], { grad: 0.2, skip: HIDE.bottom }), col);
  c.col(x, y + s / 2, z, s, s, s, rot);
}

export function barrel(c: LevelCtx, x: number, z: number, y = c.y0) {
  const col = c.rng.chance(0.5) ? mul(c.theme.cinnabar, 0.7) : c.theme.metal;
  c.g.place(`barrel|${hue(col)}`, { x, y, z }, (q) => q.cyl('solid', 0, 0, 0, 0.36, 0.36, 0.95, 8, col, { caps: 'top' }));
  c.col(x, y + 0.48, z, 0.7, 0.95, 0.7);
}

/** street stall with a striped awning, counter and hanging bulb */
export function stall(c: LevelCtx, x: number, z: number, rot: number, w = 3.2) {
  const y = c.y0, r = c.rng, th = c.theme, d = 1.9, h = 2.5;
  const cloth = r.pick(th.cloth), cloth2 = mix3(cloth, th.plaster, 0.75);
  const goods = [rgb(0xd88a3a), rgb(0xb5382a), rgb(0x6f9a5a), rgb(0xd8d0b8), rgb(0x8a5a8a)];
  // The same throws of the dice as the original, or every street after this one would come out different.
  let first = 0;
  for (let i = 0; i < 6; i++) { r.range(-0.12, 0.12); const s = r.range(0.22, 0.4); r.pick(goods); r.range(-0.3, 0.3); if (i === 0) first = s; }
  const wares = first < 0.31 ? 0 : 1;
  c.g.place(`stall|${w}|${wares}|${hue(cloth, th.plaster)}`, { x, y, z, rot }, (q) => {
    const own = new Rng(`stall-${wares}`);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) q.box('solid', (sx * w) / 2, h / 2, (sz * d) / 2, 0.08, h, 0.08, th.timber, { skip: HIDE.top | HIDE.bottom });
    q.box('solid', 0, 0.45, d / 2 - 0.35, w, 0.9, 0.7, mul(th.timber, 1.2), { grad: 0.3, skip: HIDE.bottom });
    for (let i = 0; i < 6; i++) {
      const s = own.range(0.22, 0.4);
      q.box('solid', -w / 2 + 0.3 + (i * (w - 0.6)) / 5, 0.9 + s / 2, d / 2 - 0.35 + own.range(-0.12, 0.12), s, s, s, own.pick(goods), { rotY: own.range(-0.3, 0.3), skip: HIDE.bottom });
    }
    const strips = 6;
    for (let i = 0; i < strips; i++) {
      const a0 = -w / 2 - 0.25 + (i * (w + 0.5)) / strips, a1 = a0 + (w + 0.5) / strips, f = d / 2 + 0.7, b = -d / 2 - 0.2;
      q.quad('solid_ds', [a0, h - 0.45, f], [a1, h - 0.45, f], [a1, h + 0.25, b], [a0, h + 0.25, b], i % 2 ? cloth : cloth2, 0);
    }
    q.ball('neon', 0, h - 0.5, 0.3, 0.09, 0.11, 0.09, WARM, { params: [4, 0, 0, 0], seg: 5, rings: 3 });
  });
  const cs = Math.cos(rot), sn = Math.sin(rot), at = (lz: number): [number, number] => [x + lz * sn, z + lz * cs];
  const [cx, cz] = at(d / 2 - 0.35), [bx, bz] = at(0.3);
  c.col(cx, y + 0.45, cz, w, 0.9, 0.7, rot);
  c.glow(bx, bz, WARM, 0.9, 7);
  c.spot('stall', x, y, z, rot);
}

/** low stone balustrade along a polyline (closed optional). Returns nothing; adds colliders. */
export function balustrade(c: LevelCtx, pts: number[][], y: number, closed = false, style: 'stone' | 'iron' | 'red' = 'stone') {
  const col = style === 'stone' ? c.theme.stone : style === 'red' ? c.theme.cinnabar : c.theme.dark;
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.01) continue;
    const rot = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    // Lengths come in half metres and stretch to fit, so a whole ring is one panel stood many times.
    const half = Math.max(1, Math.round(len / 0.5)), L = half / 2;
    c.g.place(`rail|${style}|${half}|${hue(col)}`, { x: a[0], y, z: a[1], rot, sx: len / L }, (q) => {
      q.box('solid', 0, 0.6, 0, 0.22, 1.2, 0.22, col, { grad: 0.25, skip: HIDE.top | HIDE.bottom });
      q.box('solid', 0, 1.26, 0, 0.3, 0.12, 0.3, mul(col, 1.15));
      q.beam('solid', [0, 1.05, 0], [L, 1.05, 0], 0.14, 0.12, mul(col, 1.1));
      if (style === 'stone') {
        q.beam('solid', [0, 0.2, 0], [L, 0.2, 0], 0.16, 0.14, mul(col, 0.82));
        for (let k = 1; k < half; k++) q.box('solid', (L * k) / half, 0.62, 0, 0.09, 0.76, 0.09, mul(col, 0.9), { skip: HIDE.top | HIDE.bottom });
      } else for (const ry of [0.25, 0.65]) q.beam('solid', [0, ry, 0], [L, ry, 0], 0.05, 0.05, col);
    });
    c.col((a[0] + b[0]) / 2, y + 0.6, (a[1] + b[1]) / 2, len, 1.2, 0.22, rot);
  }
}

/** tree: gnarled trunk, ink-wash canopy blobs, optional red wishing ribbons */
export function tree(c: LevelCtx, x: number, z: number, h = 7, spread = 4.5, ribbons = false) {
  const y = c.y0;
  const id = c.g.nextId();
  const bark = mul(c.theme.timber, 0.8);
  const r = c.rng.fork(`${x}|${z}`);
  let px = x, pz = z, py = y;
  const segs = 4;
  for (let i = 0; i < segs; i++) {
    const nx2 = px + r.range(-0.5, 0.5), nz2 = pz + r.range(-0.5, 0.5), ny = py + (h * 0.55) / segs;
    const w = 0.7 * (1 - i / (segs + 1)) * (h / 7);
    c.g.beam('solid', [px, py, pz], [nx2, ny + 0.1, nz2], w, w, bark, id);
    px = nx2; pz = nz2; py = ny;
  }
  c.col(x, y + h * 0.3, z, 0.8, h * 0.6, 0.8);
  const blobs = Math.round(5 + spread);
  for (let i = 0; i < blobs; i++) {
    const a = r.range(0, Math.PI * 2), rr = r.range(0, spread * 0.7);
    const bx = px + Math.cos(a) * rr, bz = pz + Math.sin(a) * rr, by = py + r.range(0.2, h * 0.4);
    const s = r.range(spread * 0.32, spread * 0.55);
    c.g.beam('solid', [px, py - 0.3, pz], [bx, by - s * 0.2, bz], 0.16, 0.16, bark, id);
    const k = r.range(0.75, 1.25) / 1.25, fol = mul(c.theme.foliage, 1.25);
    c.g.place(`leaves|${i % 3}|${hue(fol)}`, { x: bx, y: by, z: bz, rot: i, sx: s, sy: s * 0.62, sz: s },
      (q) => q.ball('solid_sway', 0, 0, 0, 1, 1, 1, fol, { seg: 7 + (i % 3), rings: 4, cTop: mul(fol, 1.5), jitter: 0.12, params: [0, 0, 0, 0.35] }), [k, k, k]);
    if (ribbons && i % 2 === 0) {
      for (let k = 0; k < 3; k++) {
        const rx = bx + r.range(-s, s) * 0.7, rz = bz + r.range(-s, s) * 0.7, ry = by - s * 0.45;
        const len = r.range(0.7, 1.6);
        c.g.quad('solid_sway_ds', [rx - 0.05, ry - len, rz], [rx + 0.05, ry - len, rz], [rx + 0.05, ry, rz], [rx - 0.05, ry, rz], c.theme.cinnabar, id, undefined, [0.25, 0, 0, 1.6]);
      }
      if (i % 4 === 0) lantern(c, bx + r.range(-1, 1), by - s * 0.55, bz + r.range(-1, 1), 0.22, undefined, 1);
    }
  }
  c.anchor(px, py + h * 0.2, pz);
}

/** stone guardian lion on a plinth */
export function stoneLion(c: LevelCtx, x: number, z: number, rot: number) {
  const y = c.y0, st = c.theme.stone, id = c.g.nextId();
  c.solid('solid', x, y + 0.5, z, 1.1, 1.0, 1.5, mul(st, 0.85), { rotY: rot, id, grad: 0.3 });
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const L = (lx: number, lz: number): [number, number] => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
  const [bx, bz] = L(0, -0.1);
  c.g.ball('solid', bx, y + 1.5, bz, 0.42, 0.52, 0.55, st, { id });
  const [hx, hz] = L(0, 0.32);
  c.g.ball('solid', hx, y + 2.1, hz, 0.36, 0.34, 0.36, mul(st, 1.1), { id, jitter: 0.1 });
  const [lx, lz] = L(0, 0.45);
  c.g.box('solid', lx, y + 1.2, lz, 0.5, 0.5, 0.2, st, { rotY: rot, id });
}

/** bronze incense burner with glowing coals */
export function incenseBurner(c: LevelCtx, x: number, z: number, s = 1) {
  const y = c.y0, id = c.g.nextId();
  const br = rgb(0x5a5040);
  for (const a of [0.5, 2.6, 4.7]) c.g.cyl('solid', x + Math.cos(a) * 0.45 * s, y, z + Math.sin(a) * 0.45 * s, 0.08 * s, 0.1 * s, 0.6 * s, 5, br, { id });
  c.g.cyl('solid', x, y + 0.55 * s, z, 0.45 * s, 0.75 * s, 0.5 * s, 8, br, { id });
  c.g.cyl('solid', x, y + 1.05 * s, z, 0.8 * s, 0.8 * s, 0.1 * s, 8, mul(br, 1.3), { id });
  c.g.cyl('neon', x, y + 1.15 * s, z, 0.6 * s, 0.6 * s, 0.03, 8, rgb(0xff5a20), { params: [1.6, 0, 0, 0] });
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9, r = 0.1 + (i % 3) * 0.15;
    c.g.box('solid', x + Math.cos(a) * r * s, y + 1.45 * s, z + Math.sin(a) * r * s, 0.025, 0.6 * s, 0.025, c.theme.cinnabar, { id });
  }
  c.col(x, y + 0.6 * s, z, 1.5 * s, 1.2 * s, 1.5 * s);
  c.glow(x, z, rgb(0xff6a30), 0.7, 6);
  c.spot('incense', x, y + 1.8 * s, z);
}

// ------------------------------------------------------------------ buildings

function shopfront(c: LevelCtx, wx: number, wz: number, nx: number, nz: number, w: number, y: number, street: number) {
  // (wx,wz) = wall point at the bay centre; n = outward normal
  const tx = -nz, tz = nx, r = c.rng, th = c.theme, rot = facing(nx, nz);
  const kind = r.weighted([['shop', 5], ['shutter', 2], ['door', 2]] as const);
  const h = 3.1;
  const sx = (a: number) => (nx !== 0 ? 0.14 : a), sz = (a: number) => (nz !== 0 ? 0.14 : a);
  if (kind === 'shop') {
    const glowC = r.weighted([[WARM, 5], [PAPER, 3], [TEAL, 2], [PINK, 1.5]] as const);
    const iw = w - 0.6, bright = r.range(0.9, 1.6);
    // Which of the three shelves are there. What stands on them follows from that, so there are 8 shops, not thousands.
    let shelves = 0;
    for (let i = 0; i < 3; i++) {
      if (r.chance(0.3)) continue;
      shelves |= 1 << i;
      for (let k = 0; k < 4; k++) { r.range(0, 1); r.range(0, 1); }
    }
    const m = Math.min(5, Math.max(2, Math.round(iw / 1.3))), W = m * 1.3, k = bright / 1.6;
    c.g.place(`shop|${m}|${shelves}|${hue(glowC, th.dark)}`, { x: wx, y, z: wz, rot, sx: iw / W }, (q) => {
      const own = new Rng(`shelf-${shelves}`), top = HIDE.back | HIDE.bottom;
      q.box('solid', 0, h / 2 + 0.1, 0.07, W, h - 0.3, 0.14, mul(glowC, 0.55), { params: [1.6, 0, 0, 0], grad: 0.55, skip: HIDE.bottom });   // some shops stand free of their wall
      for (let i = 0; i <= m; i++) q.box('solid', -W / 2 + (i * W) / m, h / 2 + 0.1, 0.16, 0.09, h - 0.3, 0.14, th.dark, { skip: (i === 0 || i === m ? 0 : HIDE.back) | HIDE.bottom | HIDE.top });
      [0.9, 1.6, 2.3].forEach((sy, i) => {
        if (!(shelves & (1 << i))) return;
        q.box('solid', 0, sy, 0.15, W, 0.06, 0.14, th.dark, { skip: HIDE.back | HIDE.left | HIDE.right });
        for (let j = 0; j < 4; j++) { const s = own.range(0.15, 0.35); q.box('solid', own.range(-W / 2 + 0.2, W / 2 - 0.2), sy + s / 2, 0.15, s, s, 0.14, mul(th.dark, 1.5), { skip: top }); }
      });
    }, [k, k, k]);
    // One bright face inside the shop's body, for the far city: from afar the street keeps this light.
    c.g.farLight(wx + nx * 0.12, y + h / 2 + 0.1, wz + nz * 0.12, nx, nz, iw - 0.1, h - 0.5, mul(glowC, 0.36 * k), 1.6);
    c.glow(wx + nx * 2.5, wz + nz * 2.5, glowC, 1.1, 8);
    if (street >= 3 && r.chance(0.75)) awning(c, wx, wz, nx, nz, w - 0.2, y + h + 0.15, Math.min(2.2, street * 0.3));
    if (r.chance(0.8 * c.theme.signDensity)) boardSign(c, wx, y + h + 0.85, wz, nx, nz, Math.min(w - 0.5, r.range(2.2, 3.6)));
  } else if (kind === 'shutter') {
    const hw2 = w / 2 - 0.3, qx = wx + nx * 0.1, qz = wz + nz * 0.1;
    c.g.quad('solid', [qx - tx * hw2, y + 0.1, qz - tz * hw2], [qx + tx * hw2, y + 0.1, qz + tz * hw2], [qx + tx * hw2, y + h, qz + tz * hw2], [qx - tx * hw2, y + h, qz - tz * hw2], mul(th.metal, 1.2), 0, undefined, [0, 0, 1, 0]);
    if (r.chance(0.5)) c.g.box('solid', wx + nx * 0.12 + tx * r.range(-0.8, 0.8), y + r.range(1.2, 2.2), wz + nz * 0.12 + tz * r.range(-0.8, 0.8), sx(0.5), 0.7, sz(0.5), th.plaster); // pasted notice
  } else {
    const dw = 1.15;
    if (r.chance(0.6)) lantern(c, wx + nx * 0.5 + tx * 0.95, y + 2.9, wz + nz * 0.5 + tz * 0.95, 0.22);
    const window = w > 3.4 ? (r.chance(0.5) ? 'lit' : 'dark') : 'none';
    c.g.place(`door|${window}|${hue(th.dark)}`, { x: wx, y, z: wz, rot }, (q) => {
      q.box('solid', 0, 1.2, 0.06, dw, 2.4, 0.14, th.cinnabar, { grad: 0.35, skip: HIDE.bottom });
      q.box('solid', 0, 2.55, 0.1, dw + 0.3, 0.14, 0.14, th.dark, { skip: HIDE.back });
      q.box('solid', 0, 1.9, 0.12, 0.34, 0.5, 0.14, th.gold, { params: [0.25, 0, 0, 0], skip: HIDE.back }); // fu charm
      if (window === 'none') return;
      const o = -(dw / 2 + 0.9);
      q.box('solid', o, 1.7, 0.06, 1, 1.1, 0.14, mul(PAPER, 0.5), { params: [window === 'lit' ? 0.9 : 0.05, 0, 0, 0] });
      for (let i = -2; i <= 2; i++) q.box('solid', o + i * 0.2, 1.7, 0.14, 0.04, 1.1, 0.14, th.dark, { skip: HIDE.back | HIDE.top | HIDE.bottom });
    });
  }
}

function awning(c: LevelCtx, wx: number, wz: number, nx: number, nz: number, w: number, y: number, depth: number) {
  const th = c.theme, cloth = c.rng.pick(th.cloth), cloth2 = c.rng.chance(0.6) ? mix3(cloth, th.plaster, 0.75) : cloth;
  depth = Math.min(depth, roadRoom(c.level, wx, wz, nx, nz));
  const strips = Math.min(13, Math.max(3, Math.round(w / 0.6) | 1)), D = depth < 1.3 ? 1.1 : depth < 1.8 ? 1.55 : 2.2, k = depth / D;
  c.g.place(`awning|${strips}|${D}|${hue(cloth, cloth2)}`, { x: wx, y, z: wz, rot: facing(nx, nz), sx: w, sy: k, sz: k }, (q) => {
    const drop = D * 0.42;
    for (let i = 0; i < strips; i++) {
      const a0 = -0.5 + i / strips, a1 = a0 + 1 / strips, col = i % 2 ? cloth : cloth2;
      q.quad('solid_ds', [a0, -drop, D], [a1, -drop, D], [a1, 0, 0], [a0, 0, 0], col, 0);
      q.quad('solid_sway_ds', [a0, -drop - 0.3, D], [a1, -drop - 0.3, D], [a1, -drop, D], [a0, -drop, D], mul(col, 0.8), 0, undefined, [0, 0, 0, 0.25]);
    }
  });
  const tx = -nz, tz = nx, drop = depth * 0.42;
  for (const s of [-1, 1]) c.g.beam('solid', [wx + tx * (w / 2) * s, y - 1.1, wz + tz * (w / 2) * s], [wx + nx * depth + tx * (w / 2) * s, y - drop, wz + nz * depth + tz * (w / 2) * s], 0.04, 0.04, th.dark);
}

function balcony(c: LevelCtx, wx: number, y: number, wz: number, nx: number, nz: number, w: number) {
  const tx = -nz, tz = nx, r = c.rng, th = c.theme, d = 0.95;
  const caged = r.chance(0.55), rh = caged ? 2.3 : 1.0, k = r.int(0, 3), rot = facing(nx, nz);
  c.g.place(`balcony|${caged}|${k === 2}|${w}|${hue(th.metal, th.plaster)}`, { x: wx, y, z: wz, rot }, (q) => {
    const ends = HIDE.left | HIDE.right;
    q.box('solid', 0, 0, d / 2, w, 0.12, d, mul(th.metal, 0.9));
    for (const s of [-1, 1]) q.box('solid', (w / 2) * s, rh / 2, d, 0.05, rh, 0.05, th.dark, { skip: HIDE.bottom });
    for (const by of caged ? [0.35, 0.7, 1.05, 1.4, 1.75, 2.1, 2.3] : [0.5, 1.0]) q.box('solid', 0, by, d, w, 0.035, 0.035, th.dark, { skip: ends });
    if (k === 2) q.box('solid', 0, 0.4, 0.45, 0.8, 0.6, 0.8, mul(th.plaster, 0.8), { grad: 0.2 });
  });
  // clutter: laundry, plants
  if (k === 0) {
    const n = r.int(2, 4), out = Math.min(d + 0.08, roadRoom(c.level, wx, wz, nx, nz));
    for (let i = 0; i < n; i++) {
      const o = -w / 2 + 0.3 + (i * (w - 0.6)) / Math.max(1, n - 1);
      const lw = r.range(0.35, 0.55), lh = r.range(0.5, 0.95);
      const col = r.chance(0.3) ? r.pick(th.cloth) : mul(th.plaster, r.range(0.8, 1.1));
      const px = wx + nx * out + tx * o, pz = wz + nz * out + tz * o;
      c.g.quad('solid_sway_ds', [px - tx * lw / 2, y + rh - lh, pz - tz * lw / 2], [px + tx * lw / 2, y + rh - lh, pz + tz * lw / 2], [px + tx * lw / 2, y + rh, pz + tz * lw / 2], [px - tx * lw / 2, y + rh, pz - tz * lw / 2], col, 0, undefined, [0, 0, 0, 0.5]);
    }
  } else if (k === 1) {
    for (let i = 0; i < 2; i++) {
      const o = r.range(-w / 2 + 0.3, w / 2 - 0.3);
      c.g.place(`pot|${hue(th.foliage)}`, { x: wx + nx * 0.6 + tx * o, y, z: wz + nz * 0.6 + tz * o, rot }, (q) => {
        q.box('solid', 0, 0.2, 0, 0.3, 0.3, 0.3, th.cinnabar, { skip: HIDE.bottom });
        q.ball('solid', 0, 0.6, 0, 0.3, 0.32, 0.3, th.foliage, { seg: 5, rings: 3, jitter: 0.15 });
      });
    }
  }
  if (r.chance(0.3)) c.anchor(wx + nx * d, y + rh, wz + nz * d);
}

function acUnit(c: LevelCtx, wx: number, y: number, wz: number, nx: number, nz: number) {
  const k = c.rng.range(0.55, 0.85) / 0.85, th = c.theme;
  c.g.place(`ac|${hue(th.plaster)}`, { x: wx, y, z: wz, rot: facing(nx, nz) }, (q) => {
    q.box('solid', 0, 0, 0.28, 0.85, 0.6, 0.5, mul(th.plaster, 0.85), { grad: 0.25, skip: HIDE.back });
    q.box('solid', 0, -0.38, 0.2, 0.9, 0.05, 0.45, th.dark, { skip: HIDE.back });
  }, [k, k, k]);
}

export interface BuildOpts { h?: number; openness?: number[]; }

/** Kowloon tenement: stacked, offset slabs of flats over shopfronts, crusted with signs, cages and pipes. */
export function tenement(c: LevelCtx, lot: Lot, hIn?: number): number {
  const r = c.rng;
  const y0 = c.y0, ceil = c.y1;
  const w = lot.x1 - lot.x0, d = lot.z1 - lot.z0;
  const cx = (lot.x0 + lot.x1) / 2, cz = (lot.z0 + lot.z1) / 2;
  let h = hIn ?? r.range(c.theme.hRange[0], c.theme.hRange[1]);
  h = Math.round(h / 3) * 3;
  const full = h >= ceil - y0 - 3;
  if (full) h = ceil - y0;
  const seed = r.range(1, 900);
  const lit = c.theme.litFrac * r.range(0.5, 1.5);
  const base = c.wallColor();
  const id0 = c.g.nextId();
  // stacked segments
  let y = y0;
  let seg = 0;
  const segTops: { y: number; inset: number }[] = [];
  while (y < y0 + h - 0.1) {
    let sh = Math.min(y0 + h - y, Math.round(r.range(9, 21) / 3) * 3);
    if (y0 + h - (y + sh) < 6) sh = y0 + h - y;
    const inset = seg === 0 ? 0 : r.range(-0.5, 0.9);
    const col = seg === 0 ? base : mul(base, r.range(0.85, 1.15));
    c.g.box('facade', cx, y + sh / 2, cz, w - inset * 2, sh, d - inset * 2, col, { v0: y0, u0: seed, params: [seed, lit, 0, 0], grad: seg === 0 ? 0.42 : 0.12, id: seg === 0 ? id0 : undefined, skip: 32 | (full && y + sh >= y0 + h - 0.1 ? 16 : 0) });
    y += sh;
    segTops.push({ y, inset });
    if (y < y0 + h - 0.1) {
      // ledge course between segments: a strong ruled line
      c.g.box('solid', cx, y, cz, w + 0.5, 0.4, d + 0.5, mul(base, 0.6), { near: true });
    }
    seg++;
  }
  c.col(cx, y0 + h / 2, cz, w, h, d);

  // per side dressing
  for (let s = 0; s < 4; s++) {
    const sd = sideOf(lot, s);
    const run = c.freeRun(sd.x + sd.nx * 0.6, sd.z + sd.nz * 0.6, sd.nx, sd.nz, 14);
    if (run < 1.5) continue; // party wall
    const isStreet = run >= 3.5;
    // ground floor bays
    if (isStreet) {
      const bays = Math.max(1, Math.floor(sd.len / 4.2));
      const bw = sd.len / bays;
      for (let i = 0; i < bays; i++) {
        const o = -sd.len / 2 + bw * (i + 0.5);
        shopfront(c, sd.x + sd.tx * o, sd.z + sd.tz * o, sd.nx, sd.nz, bw, y0, run);
      }
      // ground floor fascia line
      c.g.box('solid', sd.x + sd.nx * 0.1, y0 + 3.45, sd.z + sd.nz * 0.1, sd.nx !== 0 ? 0.2 : sd.len, 0.22, sd.nz !== 0 ? 0.2 : sd.len, mul(base, 0.55));
    }
    // blade signs
    if (isStreet) {
      const n = Math.round((sd.len / 7) * c.theme.signDensity * r.range(0.4, 1.5));
      for (let i = 0; i < n; i++) {
        const o = r.range(-sd.len / 2 + 0.6, sd.len / 2 - 0.6);
        const sh = r.range(3.2, Math.min(7.5, 3 + run * 0.6));
        const sy = y0 + r.range(4.6, Math.max(5, Math.min(h - sh - 1, 22)));
        if (sy + sh > y0 + h) continue;
        bladeSign(c, sd.x + sd.tx * o, sy, sd.z + sd.tz * o, sd.nx, sd.nz, sh);
      }
      if (h > 20 && r.chance(0.22 * c.theme.signDensity)) squareSign(c, sd.x, y0 + r.range(12, Math.min(h - 4, 30)), sd.z, sd.nx, sd.nz, r.range(3, 5));
    }
    // balconies + AC on the window grid (2.4 x 3.0 cells)
    const cols = Math.floor(sd.len / 2.4);
    const rows = Math.floor(h / 3) - 1;
    const nb = Math.round(cols * rows * (isStreet ? 0.1 : 0.05));
    for (let i = 0; i < nb; i++) {
      const ci = r.int(0, Math.max(0, cols - 1)), ri = r.int(1, Math.max(1, rows));
      const o = -sd.len / 2 + (ci + 0.5) * (sd.len / Math.max(1, cols));
      const by = y0 + ri * 3 + 0.5;
      if (by > y0 + h - 2.5) continue;
      if (r.chance(0.55) && run >= 2.5) balcony(c, sd.x + sd.tx * o, by, sd.z + sd.tz * o, sd.nx, sd.nz, 2.1);
      else acUnit(c, sd.x + sd.tx * o, by + 0.4, sd.z + sd.tz * o, sd.nx, sd.nz);
    }
    // pipes
    const np = r.int(0, 2);
    for (let i = 0; i < np; i++) {
      const o = r.range(-sd.len / 2 + 0.3, sd.len / 2 - 0.3);
      const ph = r.range(h * 0.5, h);
      c.g.box('solid', sd.x + sd.nx * 0.14 + sd.tx * o, y0 + ph / 2, sd.z + sd.nz * 0.14 + sd.tz * o, 0.16, ph, 0.16, mul(base, 0.5), { skip: HIDE.top | HIDE.bottom });
    }
  }

  // roof
  if (!full) {
    const ty = y0 + h;
    const top = segTops[segTops.length - 1];
    const rw = w - top.inset * 2, rd = d - top.inset * 2;
    const pc = mul(base, 0.7);
    c.g.box('solid', cx, ty + 0.35, cz + rd / 2 - 0.1, rw, 0.7, 0.2, pc);
    c.g.box('solid', cx, ty + 0.35, cz - rd / 2 + 0.1, rw, 0.7, 0.2, pc);
    c.g.box('solid', cx + rw / 2 - 0.1, ty + 0.35, cz, 0.2, 0.7, rd, pc);
    c.g.box('solid', cx - rw / 2 + 0.1, ty + 0.35, cz, 0.2, 0.7, rd, pc);
    const k = r.int(1, 3);
    for (let i = 0; i < k; i++) {
      const px = cx + r.range(-rw / 2 + 1.2, rw / 2 - 1.2), pz = cz + r.range(-rd / 2 + 1.2, rd / 2 - 1.2);
      const what = r.int(0, 3);
      if (what === 0) {
        // water tank on legs
        const tr = r.range(0.8, 1.3);
        // Against the open sky a plain box inside the tank stays longer than the tank.
        if (c.g.skyline) c.g.box('solid', px, ty + 1.75, pz, tr * 1.38, 1.15, tr * 1.38, mul(c.theme.metal, 1.1), { near: false, skip: 32 });
        c.g.place(`tank|${hue(c.theme.metal)}`, { x: px, y: ty, z: pz, sx: tr, sy: (1 + r.range(1.4, 2.2)) / 2.8, sz: tr }, (q) => {
          for (const ax of [-1, 1]) for (const az of [-1, 1]) q.box('solid', ax * 0.6, 0.5, az * 0.6, 0.1, 1, 0.1, c.theme.dark, { skip: HIDE.top | HIDE.bottom });
          q.cyl('solid', 0, 1, 0, 1, 1, 1.8, 8, mul(c.theme.metal, 1.1), { caps: 'bottom' });
          q.cyl('solid', 0, 2.8, 0, 1.05, 0.1, 0.5, 8, mul(c.theme.metal, 0.8), { caps: 'bottom' });
        });
      } else if (what === 1) {
        const ah = r.range(3, 7);
        c.g.place(`aerial|${hue(c.theme.dark)}`, { x: px, y: ty, z: pz, sy: ah / 5 }, (q) => {
          q.box('solid', 0, 2.5, 0, 0.08, 5, 0.08, c.theme.dark, { skip: HIDE.bottom });
          for (let j = 0; j < 4; j++) q.box('solid', 0, 4.6 - j * 0.45, 0, 1.4 - j * 0.25, 0.04, 0.04, c.theme.dark, { rotY: j * 0.7 });
        });
        if (r.chance(0.5)) c.g.ball('neon', px, ty + ah + 0.1, pz, 0.1, 0.1, 0.1, NEON.red, { params: [5, 0.7, 0, 0], seg: 4, rings: 2 });
        c.anchor(px, ty + ah, pz);
      } else if (what === 2) {
        const hw = r.range(2, 3.5), hd = r.range(2, 3);
        c.g.box('facade', px, ty + 1.3, pz, hw, 2.6, hd, mul(base, 1.1), { params: [seed + 3, lit * 1.5, 0, 0], v0: ty - 0.4 });
        c.g.box('solid', px, ty + 2.7, pz, hw + 0.5, 0.14, hd + 0.5, mul(c.theme.metal, 0.8));
        c.col(px, ty + 1.3, pz, hw, 2.6, hd);
      } else if (h > 14) {
        // rooftop billboard facing a random way
        const s = r.int(0, 3);
        const sd = SIDES[s];
        const bw = Math.min(nxLen(sd, rw, rd) - 1, r.range(4, 8));
        const bx = cx + sd.nx * (rw / 2 - 0.2), bz = cz + sd.nz * (rd / 2 - 0.2);
        for (const o of [-bw / 2 + 0.3, bw / 2 - 0.3]) c.g.box('solid', bx - sd.nz * o, ty + 1.2, bz + sd.nx * o, 0.12, 2.4, 0.12, c.theme.dark);
        boardSign(c, bx, ty + 2.4 + bw / 8, bz, sd.nx, sd.nz, bw, undefined, undefined, 3.2);
        break;
      }
    }
    // walkable roof
    c.walkQuad([cx - rw / 2, ty, cz + rd / 2], [cx + rw / 2, ty, cz + rd / 2], [cx + rw / 2, ty, cz - rd / 2], [cx - rw / 2, ty, cz - rd / 2]);
    if (r.chance(0.4)) c.anchor(cx + (r.chance(0.5) ? 1 : -1) * rw / 2, ty + 0.8, cz + (r.chance(0.5) ? 1 : -1) * rd / 2);
  }
  return h;
}
const nxLen = (sd: { nx: number; nz: number }, rw: number, rd: number) => (sd.nx !== 0 ? rd : rw);

/** timber shophouse / teahouse with upturned tiled roofs, cinnabar columns and paper screens */
export function shophouse(c: LevelCtx, lot: Lot, floorsIn?: number, o: { name?: SignTile; grand?: boolean } = {}): number {
  const r = c.rng;
  const y0 = c.y0;
  const w = lot.x1 - lot.x0, d = lot.z1 - lot.z0;
  const cx = (lot.x0 + lot.x1) / 2, cz = (lot.z0 + lot.z1) / 2;
  const floors = floorsIn ?? r.int(2, 3);
  const fh = o.grand ? 4.2 : 3.5;
  const id = c.g.nextId();
  const over = o.grand ? 1.7 : 1.15;
  const bw0 = w - over * 2 + 0.6, bd0 = d - over * 2 + 0.6;
  const wall = r.chance(0.5) ? c.theme.plaster : mix3(c.theme.timber, c.theme.plaster, 0.2);
  const roofC = mul(c.theme.roof, r.range(0.9, 1.15));
  let y = y0;
  let bw = bw0, bd = bd0;
  // stone plinth
  c.g.box('solid', cx, y0 + 0.2, cz, bw + 0.7, 0.4, bd + 0.7, c.theme.stone, { id, grad: 0.2, near: true });
  y += 0.4;
  for (let f = 0; f < floors; f++) {
    const isTop = f === floors - 1;
    // walls
    const paint = mul(wall, f === 0 ? 0.9 : 1);
    c.g.box('solid', cx, y + fh / 2, cz, bw, fh, bd, paint, { grad: 0.25, skip: 48, near: true });
    // columns + paper screens on each side
    for (let s = 0; s < 4; s++) {
      const sd = SIDES[s];
      const len = sd.nx !== 0 ? bd : bw;
      const wxp = cx + (sd.nx * bw) / 2, wzp = cz + (sd.nz * bd) / 2;
      const tx = -sd.nz, tz = sd.nx;
      const bays = Math.max(1, Math.round(len / 2.6));
      let lamps = 0;   // square metres of lit screen, times their brightness
      for (let i = 0; i <= bays; i++) {
        const oo = -len / 2 + (i * len) / bays;
        c.g.place(`column|${hue(c.theme.cinnabar)}`, { x: wxp + tx * oo + sd.nx * 0.05, y, z: wzp + tz * oo + sd.nz * 0.05, sy: fh / 3.5 },
          (q) => q.cyl('solid', 0, 0, 0, 0.17, 0.15, 3.5, 6, c.theme.cinnabar, { caps: false }));
      }
      const run = f === 0 ? c.freeRun(wxp + sd.nx, wzp + sd.nz, sd.nx, sd.nz, 8) : 8;
      for (let i = 0; i < bays; i++) {
        const oo = -len / 2 + ((i + 0.5) * len) / bays;
        const sw = len / bays - 0.5;
        const px = wxp + tx * oo + sd.nx * 0.04, pz = wzp + tz * oo + sd.nz * 0.04;
        if (f === 0 && run >= 3 && (i === Math.floor(bays / 2))) {
          // doorway: dark opening with warm light inside
          c.g.box('solid', px, y + 1.3, pz, sd.nx !== 0 ? 0.1 : sw, 2.6, sd.nz !== 0 ? 0.1 : sw, mul(WARM, 0.5), { id, params: [1.5, 0, 0, 0], grad: 0.7 });
          c.glow(px + sd.nx * 2.5, pz + sd.nz * 2.5, WARM, 1.4, 8);
          continue;
        }
        const litS = r.chance(0.72);
        const sy = f === 0 ? 1.0 : 0.9, shh = fh - sy - 0.55;
        const bright = litS ? r.range(0.7, 1.3) / 1.3 : 1;
        // lattice
        const lat = Math.max(2, Math.round(sw / 0.5));
        c.g.place(`screen|${lat}|${litS}|${hue(c.theme.timber)}`, { x: px, y: y + sy + shh / 2, z: pz, rot: facing(sd.nx, sd.nz), sx: sw / (lat / 2), sy: shh / 2 }, (q) => {
          const W = lat / 2, flat = HIDE.back | HIDE.top | HIDE.bottom;
          q.box('solid', 0, 0, 0, W, 2, 0.1, mul(PAPER, litS ? 0.6 : 0.22), { params: [litS ? 1.3 : 0, 0, 0, 0], grad: 0.3, skip: flat });
          for (let k = 1; k < lat; k++) q.box('solid', -W / 2 + k / 2, 0, 0.06, 0.045, 2, 0.03, c.theme.timber, { skip: flat });
          for (const ly of [-0.34, 0.32]) q.box('solid', 0, ly, 0.06, W, 0.045, 0.03, c.theme.timber, { skip: HIDE.back | HIDE.left | HIDE.right });
        }, [bright, bright, bright]);
        // Every other lit screen keeps a bright face from afar, so the windows still glimmer. The wall has the light of the rest.
        if (litS && (i + f + s) % 2 === 0) c.g.farLight(px + sd.nx * 0.03, y + sy + shh / 2, pz + sd.nz * 0.03, sd.nx, sd.nz, sw - 0.04, shh - 0.04, mul(PAPER, 0.54 * bright), 1.3);
        else if (litS) lamps += sw * shh * bright;
        if (litS) c.glow(px + sd.nx * 2, pz + sd.nz * 2, PAPER, 0.35, 6);
      }
      c.g.farWall(1 << s, cx, y + fh / 2, cz, bw, fh, bd, mul(paint, 0.87), mul(PAPER, (0.6 * 1.3 * 0.75 * lamps) / (len * fh)));
      // beam under eave
      c.g.place(`eave|${hue(c.theme.cinnabar)}`, { x: wxp, y: y + fh, z: wzp, rot: facing(sd.nx, sd.nz), sx: len + 0.3 }, (q) => {
        q.box('solid', 0, -0.22, 0.06, 1, 0.36, 0.24, mul(c.theme.cinnabar, 0.75), { skip: HIDE.back | HIDE.top });
        q.box('solid', 0, -0.5, 0.1, 1, 0.1, 0.1, c.theme.gold, { params: [0.12, 0, 0, 0], skip: HIDE.back });
      });
    }
    y += fh;
    // roof: skirt roofs on lower floors, full hip on top
    const rw = bw + over * 2, rd = bd + over * 2;
    if (isTop) {
      c.g.roof(cx, y, cz, rw, rd, o.grand ? 3.6 : 2.6, roofC, { lift: o.grand ? 1.1 : 0.75, id });
      // ridge finials
      const long = rw >= rd;
      const rl = (Math.max(rw, rd) * ridgeOf(rw, rd)) / 2 + 0.3;
      for (const s of [-1, 1]) c.g.box('solid', cx + (long ? rl * s : 0), y + (o.grand ? 3.6 : 2.6) + 0.5, cz + (long ? 0 : rl * s), 0.3, 0.7, 0.3, c.theme.gold, { id, params: [0.1, 0, 0, 0] });
      c.anchor(cx, y + (o.grand ? 3.6 : 2.6) + 0.9, cz);
    } else {
      // skirt: a short roof ring, body continues above slightly inset
      c.g.roof(cx, y, cz, rw, rd, 1.1, roofC, { lift: 0.55, ridge: 0, id, seg: 5 });
      bw -= 0.9; bd -= 0.9;
      // upper balcony rail
      const rpts = [[cx - bw / 2 - 0.5, cz - bd / 2 - 0.5], [cx + bw / 2 + 0.5, cz - bd / 2 - 0.5], [cx + bw / 2 + 0.5, cz + bd / 2 + 0.5], [cx - bw / 2 - 0.5, cz + bd / 2 + 0.5]];
      for (let i = 0; i < 4; i++) {
        const a = rpts[i], b = rpts[(i + 1) % 4];
        c.g.place(`handrail|${hue(c.theme.cinnabar)}`, { x: a[0], y, z: a[1], rot: Math.atan2(-(b[1] - a[1]), b[0] - a[0]), sx: Math.hypot(b[0] - a[0], b[1] - a[1]) }, (q) => {
          q.beam('solid', [0, 1.25, 0], [1, 1.25, 0], 0.07, 0.07, c.theme.cinnabar);
          q.beam('solid', [0, 0.85, 0], [1, 0.85, 0], 0.05, 0.05, c.theme.cinnabar);
        });
      }
      y += 0.55;
    }
    // corner lanterns under the eave
    if (r.chance(0.8)) for (const [sx2, sz2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      if (r.chance(0.3)) continue;
      lantern(c, cx + sx2 * (rw / 2 - 0.5), y - (isTop ? 0.1 : 0.7), cz + sz2 * (rd / 2 - 0.5), 0.26);
    }
    if (isTop) c.glow(cx, cz, c.theme.lantern, 1.6, Math.max(rw, rd) * 0.9 + 5);
  }
  // name plaque over the best street side
  let best = -1, bestRun = 2.5;
  for (let s = 0; s < 4; s++) {
    const sd = sideOf(lot, s);
    const run = c.freeRun(sd.x + sd.nx, sd.z + sd.nz, sd.nx, sd.nz, 12);
    if (run > bestRun) { bestRun = run; best = s; }
  }
  if (best >= 0) {
    const sd = SIDES[best];
    const len = sd.nx !== 0 ? bd0 : bw0;
    boardSign(c, cx + sd.nx * (bw0 / 2 + 0.22), y0 + 0.4 + fh - 0.75, cz + sd.nz * (bd0 / 2 + 0.22), sd.nx, sd.nz, Math.min(len * 0.6, o.grand ? 5 : 3.4), NEON.gold, o.name, 2.2);
  }
  c.col(cx, y0 + (y - y0) / 2, cz, bw0, y - y0, bd0);
  return y - y0;
}

/** megapillar: one of the towers that carries the city above. Floor to sky screen. */
export function megapillar(c: LevelCtx, x: number, z: number, s: number, tun?: { y: number; h: number; alongX: boolean }) {
  const r = c.rng, y0 = c.y0, h = c.y1 - c.y0;
  const base = mul(c.rng.pick(c.theme.walls), 0.72);
  const seed = r.range(1, 900);
  const id = c.g.nextId();
  const fprm = [seed, c.theme.litFrac * 1.3, 0, 0] as const;
  if (!tun) c.g.box('facade', x, y0 + h / 2, z, s, h, s, base, { v0: y0, u0: seed, params: fprm, grad: 0.4, id, skip: 48 });
  else {
    // a tunnel straight through: the monorail runs here
    const t0 = tun.y, t1 = tun.y + tun.h, gw = 6.4, side = (s - gw) / 2;
    c.g.box('facade', x, y0 + t0 / 2, z, s, t0, s, base, { v0: y0, u0: seed, params: fprm, grad: 0.4, id, skip: 32 });
    c.g.box('facade', x, y0 + (t1 + h) / 2, z, s, h - t1, s, base, { v0: y0, u0: seed, params: fprm, id, skip: 16 });
    for (const sd of [-1, 1]) {
      const o = sd * (gw / 2 + side / 2);
      c.g.box('solid', x + (tun.alongX ? 0 : o), y0 + (t0 + t1) / 2, z + (tun.alongX ? o : 0), tun.alongX ? s : side, tun.h, tun.alongX ? side : s, mul(base, 0.8), { id });
      // portal frame in signal cyan
      for (const e of [-1, 1]) {
        const px = x + (tun.alongX ? e * (s / 2 + 0.1) : sd * gw / 2), pz = z + (tun.alongX ? sd * gw / 2 : e * (s / 2 + 0.1));
        c.g.box('neon', px, y0 + (t0 + t1) / 2, pz, 0.14, tun.h, 0.14, c.theme.neon[0][0], { params: [2.6, 0, 0, 0] });
      }
    }
  }
  // corner buttresses
  for (const [ax, az] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    c.g.box('solid', x + (ax * s) / 2, y0 + h / 2, z + (az * s) / 2, 2.2, h, 2.2, mul(base, 0.72), { grad: 0.4 });
    // dragon vein: a neon conduit climbing each corner
    const nc = c.neonColor();
    c.g.box('neon', x + ax * (s / 2 + 1.12), y0 + h / 2, z + az * (s / 2 + 1.12), 0.12, h, 0.12, nc, { params: [2.6, 0, 0, 0] });
    c.glow(x + ax * (s / 2 + 2), z + az * (s / 2 + 2), nc, 1.4, 12);
  }
  // capital flaring into the slab above
  for (let i = 0; i < 3; i++) c.g.box('solid', x, c.y1 - 1.2 - i * 2.2, z, s + 7 - i * 2.2, 2.2, s + 7 - i * 2.2, mul(base, 0.6 + i * 0.08), { grad: 0.1 });
  // gallery rings
  for (const gy of [9, 21, 33]) {
    c.g.box('solid', x, y0 + gy, z, s + 3.2, 0.3, s + 3.2, mul(base, 0.6));
    const e = s / 2 + 1.6;
    const pts = [[x - e, z - e], [x + e, z - e], [x + e, z + e], [x - e, z + e]];
    for (let i = 0; i < 4; i++) {
      const a = pts[i], b = pts[(i + 1) % 4];
      c.g.beam('solid', [a[0], y0 + gy + 1.1, a[1]], [b[0], y0 + gy + 1.1, b[1]], 0.07, 0.07, c.theme.dark, id);
      c.g.beam('neon', [a[0], y0 + gy - 0.2, a[1]], [b[0], y0 + gy - 0.2, b[1]], 0.08, 0.08, c.theme.lantern, undefined, [1.8, 0, 0, 0]);
      c.anchor((a[0] + b[0]) / 2, y0 + gy + 1.1, (a[1] + b[1]) / 2);
    }
    c.walkQuad([x - e, y0 + gy + 0.15, z + e], [x + e, y0 + gy + 0.15, z + e], [x + e, y0 + gy + 0.15, z - e], [x - e, y0 + gy + 0.15, z - e]);
  }
  // giant signs on each face
  for (let sI = 0; sI < 4; sI++) {
    const sd = SIDES[sI];
    if (r.chance(0.8)) bladeSign(c, x + (sd.nx * s) / 2 - sd.nz * r.range(-s / 3, s / 3), y0 + r.range(8, 20), z + (sd.nz * s) / 2 + sd.nx * r.range(-s / 3, s / 3), sd.nx, sd.nz, r.range(8, 13));
    if (r.chance(0.6)) squareSign(c, x + (sd.nx * s) / 2, y0 + r.range(26, 40), z + (sd.nz * s) / 2, sd.nx, sd.nz, r.range(5, 8));
  }
  if (!tun) c.col(x, y0 + h / 2, z, s + 1.2, h, s + 1.2);
  else {
    const t0 = tun.y, t1 = tun.y + tun.h, gw = 6.4, side = (s - gw) / 2 + 0.6;
    c.col(x, y0 + t0 / 2, z, s + 1.2, t0, s + 1.2);
    c.col(x, y0 + (t1 + h) / 2, z, s + 1.2, h - t1, s + 1.2);
    for (const sd of [-1, 1]) {
      const o = sd * (gw / 2 + side / 2);
      c.col(x + (tun.alongX ? 0 : o), y0 + (t0 + t1) / 2, z + (tun.alongX ? o : 0), tun.alongX ? s + 1.2 : side, tun.h, tun.alongX ? side : s + 1.2);
    }
  }
}

/** paifang: the ceremonial gate. Runs along local X, you walk through along Z. */
export function paifang(c: LevelCtx, x: number, z: number, rot: number, span = 16, name?: SignTile, up = 0) {
  const y = c.y0, id = c.g.nextId();
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const L = (lx: number, lz: number): [number, number] => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
  const cols = [-span / 2, -span / 5, span / 5, span / 2];
  const hs = [7.2 + up, 9.6 + up, 9.6 + up, 7.2 + up], top = y + up;
  cols.forEach((lx, i) => {
    const [px, pz] = L(lx, 0);
    c.g.box('solid', px, y + 0.6, pz, 1.3, 1.2, 1.3, c.theme.stone, { rotY: rot, id, grad: 0.3 });
    c.g.cyl('solid', px, y + 1.2, pz, 0.42, 0.36, hs[i] - 1.2, 8, c.theme.cinnabar, { id });
    c.col(px, y + hs[i] / 2, pz, 1.3, hs[i], 1.3, rot);
    c.anchor(px, y + hs[i] + 1.6, pz);
  });
  const beam = (l0: number, l1: number, by: number, th: number, col: RGB) => {
    const [ax, az] = L(l0, 0), [bx, bz] = L(l1, 0);
    c.g.beam('solid', [ax, by, az], [bx, by, bz], 0.55, th, col, id);
  };
  beam(-span / 2 - 0.8, span / 2 + 0.8, top + 6.3, 0.6, mul(c.theme.cinnabar, 0.8));
  beam(-span / 5 - 0.6, span / 5 + 0.6, top + 8.6, 0.7, mul(c.theme.cinnabar, 0.8));
  beam(-span / 2 - 0.8, span / 2 + 0.8, top + 5.7, 0.14, c.theme.gold);
  beam(-span / 5 - 0.6, span / 5 + 0.6, top + 8.0, 0.14, c.theme.gold);
  // roofs
  const [cx0, cz0] = L(0, 0);
  c.g.roof(cx0, top + 9.6, cz0, span * 0.4 + 3.4, 3.6, 1.7, c.theme.roof, { rotY: rot, lift: 0.9, id });
  for (const s of [-1, 1]) {
    const [rx, rz] = L(s * span * 0.35, 0);
    c.g.roof(rx, top + 7.2, rz, span * 0.3 + 2.6, 3.2, 1.4, c.theme.roof, { rotY: rot, lift: 0.8, id });
  }
  // plaque, both faces
  const t = name ?? c.atlas.horizontal[1];
  for (const s of [-1, 1]) {
    const [px, pz] = L(0, s * 0.3);
    const nx = sn * s, nz = cs * s;
    c.g.box('solid', px, top + 7.35, pz, Math.abs(cs) * 5.4 + 0.2, 1.5, Math.abs(sn) * 5.4 + 0.2, c.theme.dark, { id });
    const pw = 5, ph = pw / t.aspect;
    const rx = nz, rz = -nx;
    const ox = px + nx * 0.14, oz = pz + nz * 0.14;
    c.g.quad('sign', [ox - rx * pw / 2, top + 7.35 - ph / 2, oz - rz * pw / 2], [ox + rx * pw / 2, top + 7.35 - ph / 2, oz + rz * pw / 2], [ox + rx * pw / 2, top + 7.35 + ph / 2, oz + rz * pw / 2], [ox - rx * pw / 2, top + 7.35 + ph / 2, oz - rz * pw / 2], NEON.gold, id, [t.u0, t.v0, t.u1, t.v0, t.u1, t.v1, t.u0, t.v1], [2.4, 0, 0, 0]);
  }
  c.glow(x, z, NEON.gold, 2.2, 14);
  for (const lx of [-span / 2, span / 2]) { const [px, pz] = L(lx, 0); lantern(c, px + sn * 1.0, y + 5.3, pz + cs * 1.0, 0.42); lantern(c, px - sn * 1.0, y + 5.3, pz - cs * 1.0, 0.42); }
}

export { UP };

// Level generator: one whole district on one slab. Deterministic per level.
import { edge } from './edge.ts';
import { silhouette } from './silhouette.ts';
import * as THREE from 'three';
import { LevelCtx } from './ctx.ts';
import type { LevelBuild, Lot } from './ctx.ts';
import { THEMES } from './theme.ts';
import type { SignAtlas } from './signs.ts';
import { WELLS, WORLD_HALF, wellPierces, wellTouches, SLAB_T } from '../core/constants.ts';
import type { WellDef } from '../core/constants.ts';
import { fbm } from '../core/rng.ts';
import { CITY, deep, goes, material, mul, rgb } from './geo.ts';
import * as K from './kit.ts';
import { LANDMARKS } from './landmarks.ts';
import { stairGaps } from './shaft.ts';
import { PLACES } from '../game/data/places.ts';
import { LIFT_R, LIFTS, onRoad, travel } from '../../travel.ts';

const AVE = 7; // avenue half width
export const RING = 13; // plaza ring width around the Throat

/** megapillar grid: the same on every level, so towers stand on towers */
export const PILLARS: [number, number][] = [
  [-92, -92], [92, -92], [92, 92], [-92, 92],
  [-205, -46], [-205, 52], [205, -46], [205, 52],
  [-46, -205], [52, -205], [-46, 205], [52, 205],
  [-212, -212], [212, -212], [212, 212], [-212, 212],
];
const PILLAR_S = 15;

function wellsFloor(level: number): WellDef[] {
  return WELLS.filter((w) => wellPierces(w, level));
}
function wellsCeil(level: number): WellDef[] {
  return WELLS.filter((w) => wellPierces(w, level + 1));
}

export function circlePts(cx: number, cz: number, r: number, n: number, rot = 0): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  return out;
}

/** triangulate the level square minus circular holes; returns flat [x,z] triangles */
export function slabTriangles(holes: { x: number; z: number; r: number }[], extraHoles: number[][][] = []): number[][] {
  const H = WORLD_HALF;
  const contour = [new THREE.Vector2(-H, -H), new THREE.Vector2(H, -H), new THREE.Vector2(H, H), new THREE.Vector2(-H, H)];
  const hs: THREE.Vector2[][] = holes.map((h) => circlePts(h.x, h.z, h.r, Math.max(24, Math.round(h.r * 1.4))).reverse().map((p) => new THREE.Vector2(p[0], p[1])));
  for (const e of extraHoles) hs.push(e.map((p) => new THREE.Vector2(p[0], p[1])));
  const faces = THREE.ShapeUtils.triangulateShape(contour, hs);
  const all = contour.concat(...hs);
  const out: number[][] = [];
  for (const f of faces) out.push([all[f[0]].x, all[f[0]].y], [all[f[1]].x, all[f[1]].y], [all[f[2]].x, all[f[2]].y]);
  return out;
}

function bsp(c: LevelCtx, r: Lot, out: Lot[], depth: number) {
  const w = r.x1 - r.x0, d = r.z1 - r.z0;
  const rng = c.rng;
  const maxLot = rng.range(13, 24);
  if ((w <= maxLot && d <= maxLot) || depth > 12) {
    if (w >= 5 && d >= 5) out.push(r);
    return;
  }
  const splitX = w > d * 1.25 ? true : d > w * 1.25 ? false : rng.chance(0.5);
  const size = splitX ? w : d;
  const minSide = Math.min(w, d);
  let gap: number;
  if (size > 150) gap = rng.range(8, 9.5);
  else if (size > 70) gap = rng.range(6, 7.5);
  else if (size > 38) gap = rng.range(3.6, 5);
  else if (size > 20) gap = rng.chance(0.6) ? rng.range(2.4, 3.2) : 0;
  else gap = 0;
  if (minSide < 9 && gap > 3) gap = 3;
  const t = rng.range(0.36, 0.64);
  const cut = (splitX ? r.x0 : r.z0) + size * t;
  // snap so lots stay a multiple of the window grid-ish
  const a0 = cut - gap / 2, a1 = cut + gap / 2;
  if (splitX) {
    bsp(c, { x0: r.x0, z0: r.z0, x1: a0, z1: r.z1 }, out, depth + 1);
    bsp(c, { x0: a1, z0: r.z0, x1: r.x1, z1: r.z1 }, out, depth + 1);
  } else {
    bsp(c, { x0: r.x0, z0: r.z0, x1: r.x1, z1: a0 }, out, depth + 1);
    bsp(c, { x0: r.x0, z0: a1, x1: r.x1, z1: r.z1 }, out, depth + 1);
  }
}

function lotFree(c: LevelCtx, l: Lot): boolean {
  for (let z = l.z0 + 1; z < l.z1; z += 2) for (let x = l.x0 + 1; x < l.x1; x += 2) if (c.occAt(x, z) !== 0) return false;
  // corners too
  return c.occAt(l.x0 + 0.5, l.z0 + 0.5) === 0 && c.occAt(l.x1 - 0.5, l.z0 + 0.5) === 0 && c.occAt(l.x0 + 0.5, l.z1 - 0.5) === 0 && c.occAt(l.x1 - 0.5, l.z1 - 0.5) === 0;
}

export type Yield = () => Promise<void>;

export async function buildLevel(level: number, atlas: SignAtlas, pause: Yield): Promise<LevelBuild> {
  const theme = THEMES[level];
  const c = new LevelCtx(level, theme, atlas, `nine-dragon-level-${level}`);
  const r = c.rng;
  const y0 = c.y0;
  const H = WORLD_HALF;
  const fw = wellsFloor(level);
  const lm = LANDMARKS[level];

  // ---- 1. reservations
  for (const w of WELLS) {
    if (!wellTouches(w, level)) continue;
    const ring = w.id === 'throat' ? RING : 7;
    c.markCircle(w.x, w.z, w.r + ring, 2);
    if (wellPierces(w, level)) c.markCircle(w.x, w.z, w.r, 3);
  }
  c.markRect(-AVE, -H, AVE, H, 2);
  c.markRect(-H, -AVE, H, AVE, 2);
  lm?.reserve?.(c);

  // ---- 2. megapillars
  const pillars: [number, number][] = [];
  for (const [px, pz] of PILLARS) {
    const lot = { x0: px - PILLAR_S / 2 - 1, z0: pz - PILLAR_S / 2 - 1, x1: px + PILLAR_S / 2 + 1, z1: pz + PILLAR_S / 2 + 1 };
    if (lm?.pillar?.(px, pz) === false || !lotFree(c, lot)) continue;
    c.markRect(lot.x0, lot.z0, lot.x1, lot.z1, 1);
    pillars.push([px, pz]);
  }

  // ---- 3. lots
  const raw: Lot[] = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const q: Lot = { x0: sx < 0 ? -H : AVE, z0: sz < 0 ? -H : AVE, x1: sx < 0 ? -AVE : H, z1: sz < 0 ? -AVE : H };
    bsp(c, q, raw, 0);
  }
  const lots: Lot[] = [];
  for (const l of raw) {
    if (!lotFree(c, l)) continue;
    lots.push(l);
  }
  for (const l of lots) c.markRect(l.x0, l.z0, l.x1, l.z1, 1);
  await pause();

  // ---- 4. buildings
  let n = 0;
  for (const l of lots) {
    const cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2;
    const w = l.x1 - l.x0, d = l.z1 - l.z0;
    // height field: tall clusters and low neighbourhoods
    const hf = fbm(cx * 0.012 + level * 7.1, cz * 0.012 - level * 3.3, 3, level);
    const calm = lm?.calm?.(cx, cz) ?? 0; // 0..1: keep low near landmarks so the sky screen shows
    const [h0, h1] = theme.hRange;
    let h = h0 + (h1 - h0) * Math.pow(Math.min(1, Math.max(0, (hf - 0.28) * 2.1)), 1.3) * r.range(0.6, 1.25);
    h = Math.min(h, c.y1 - c.y0);
    h *= 1 - calm * 0.6;
    const kind = r.weighted([['ten', theme.mix[0]], ['shop', theme.mix[1] * (1 + calm * 1.5) * (Math.min(w, d) >= 8 ? 1 : 0.1)], ['pillar', theme.mix[2] * (Math.min(w, d) >= 11 ? 1 : 0)]] as const);
    if (kind === 'shop') K.shophouse(c, l);
    else if (kind === 'pillar') K.tenement(c, l, c.y1 - c.y0);
    else K.tenement(c, l, Math.max(9, h));
    if (++n % 60 === 0) await pause();
  }
  for (const [px, pz] of pillars) K.megapillar(c, px, pz, PILLAR_S, lm?.pillar?.(px, pz) || undefined);
  await pause();

  // ---- 5. ground slab + walk mesh
  const gcol = theme.ground;
  const tris = lm?.ground?.(c) ?? slabTriangles(fw);
  const gid = c.g.nextId();
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i], b = tris[i + 1], cc = tris[i + 2];
    // triangulateShape winds CCW in (x, z) which is clockwise seen from +y; flip
    // (from afar one looks down on the top level's floor only)
    const lay = (): void => c.g.triangle('ground', [a[0], y0, a[1]], [cc[0], y0, cc[1]], [b[0], y0, b[1]], gcol, gid, [theme.paving, 0, 0, 0]);
    if (level === 9) c.g.always(lay); else lay();
    const base = c.tris.verts.length / 3;
    c.tris.verts.push(a[0], y0, a[1], cc[0], y0, cc[1], b[0], y0, b[1]);
    c.tris.idx.push(base, base + 1, base + 2);
  }
  // well rims: railing + inner wall of the slab
  for (const w of fw) {
    const nseg = Math.max(28, Math.round(w.r * 1.5));
    const pts = circlePts(w.x, w.z, w.r + 0.25, nseg);
    const gaps = [...(lm?.rimGaps?.(w) ?? []), ...stairGaps(w, level), ...(travel.on && w.id === 'throat' ? LIFTS.map((l) => ({ a: Math.atan2(l.z, l.x), w: (LIFT_R + 0.4) / w.r })) : [])];
    // split the ring where bridges leave
    let runPts: number[][] = [];
    const flush = () => {
      if (runPts.length > 1) K.balustrade(c, runPts, y0, false, 'stone');
      runPts = [];
    };
    for (let i = 0; i <= nseg; i++) {
      const p = pts[i % nseg];
      const ang = Math.atan2(p[1] - w.z, p[0] - w.x);
      const blocked = gaps.some((g: { a: number; w: number }) => Math.abs(Math.atan2(Math.sin(ang - g.a), Math.cos(ang - g.a))) < g.w);
      if (blocked) flush();
      else runPts.push(p);
    }
    flush();
    // curb ring of pale stone
    for (let i = 0; i < nseg; i++) {
      const a = pts[i], b = pts[(i + 1) % nseg];
      c.g.beam('solid', [a[0], y0 + 0.05, a[1]], [b[0], y0 + 0.05, b[1]], 1.3, 0.14, mul(theme.stone, 1.12), gid);
    }
  }
  await pause();

  // ---- 6. landmarks (hand placed)
  lm?.build?.(c);
  for (const pl of PLACES) if (pl.level === level && !c.places.has(pl.id)) c.place(pl.id, pl.x, pl.z, pl.r, y0 + (pl.dy ?? 0));
  await pause();

  // ---- 7. street dressing
  dressStreets(c, lm?.calm);
  await pause();

  edge(c);
  silhouette(c);

  // ---- 8. assemble
  const group = c.g.build(`level ${level} `);
  group.name = `level-${level}`;
  // sky screen = underside of the slab above
  if (level < 9) {
    const ct = slabTriangles(wellsCeil(level)), at: number[] = [];
    for (let i = 0; i < ct.length; i += 3) {
      const [a, b, d] = [ct[i], ct[i + 1], ct[i + 2]], down = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) > 0;
      for (const p of down ? [a, b, d] : [a, d, b]) at.push(p[0], c.y1, p[1]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(at), 3));
    geo.computeVertexNormals();
    const sky = new THREE.Mesh(geo, material(`screen#${level}`));
    sky.name = `level ${level} sky screen`;
    if (level < 5) deep(sky); else goes(sky, CITY);
    group.add(sky);
  }
  return { level, group, colliders: c.colliders, tris: c.tris, anchors: c.anchors, places: c.places, streetPts: c.streetPts, spots: c.spots, light: c.light };
}

/** Walk the free space and fill it: lantern strings, cables, lamps, stalls, crates. */
function dressStreets(c: LevelCtx, calm?: (x: number, z: number) => number) {
  const r = c.rng;
  const y0 = c.y0;
  const H = WORLD_HALF;
  /** Street clutter, unless it would stand on a through road of the travel version. */
  const put = (x: number, z: number, make: (x: number, z: number) => void) => { c.g.muted = onRoad(c.level, x, z); make(x, z); c.g.muted = false; };
  const step = 6;
  for (let z = -H + 3; z < H; z += step) {
    for (let x = -H + 3; x < H; x += step) {
      const px = x + r.range(-2, 2), pz = z + r.range(-2, 2);
      const occ = c.occAt(px, pz);
      if (occ === 1 || occ === 3) continue;
      const e = c.freeRun(px, pz, 1, 0, 16), w = c.freeRun(px, pz, -1, 0, 16);
      const s = c.freeRun(px, pz, 0, 1, 16), nn = c.freeRun(px, pz, 0, -1, 16);
      const wx = e + w, wz = s + nn;
      const width = Math.min(wx, wz);
      const alongX = wz < wx; // street runs along x when the z gap is the narrow one
      if (width >= 3) c.streetPts.push({ x: px, z: pz, w: width });
      const quiet = calm?.(px, pz) ?? 0;
      if (occ === 2 && width > 13) {
        // open plaza: handled by landmarks; a few lamps keep it lit
        if (r.chance(0.1) && quiet < 0.5) put(px, pz, (x, z) => K.lampPost(c, x, z));
        continue;
      }
      if (width < 2) continue;
      // overhead cables: the Kowloon tangle
      const nc = width < 5 ? r.int(1, 3) : r.int(0, 2);
      for (let i = 0; i < nc; i++) {
        const hy = y0 + r.range(6, 26);
        const o = r.range(-3, 3);
        if (alongX) K.cable(c, [px + o, hy, pz - nn], [px + o + r.range(-2, 2), hy + r.range(-2, 2), pz + s], r.range(0.3, 1.4), r.range(0.03, 0.07));
        else K.cable(c, [px - w, hy, pz + o], [px + e, hy + r.range(-2, 2), pz + o + r.range(-2, 2)], r.range(0.3, 1.4), r.range(0.03, 0.07));
      }
      if (width >= 3.2 && width <= 12 && r.chance(0.36)) {
        // lantern string across the street
        const hy = y0 + r.range(5.2, 7.5);
        const nl = Math.max(3, Math.round(width / 1.4));
        if (alongX) K.lanternString(c, [px, hy, pz - nn], [px + r.range(-1.5, 1.5), hy + r.range(-0.6, 0.6), pz + s], nl);
        else K.lanternString(c, [px - w, hy, pz], [px + e, hy + r.range(-0.6, 0.6), pz + r.range(-1.5, 1.5)], nl);
      }
      if (width >= 5.5 && r.chance(0.2)) {
        // stall against the nearer wall
        if (alongX) {
          const side = s < nn ? 1 : -1;
          put(px, pz + side * (Math.min(s, nn) - 1.3), (x, z) => K.stall(c, x, z, side > 0 ? Math.PI : 0));
        } else {
          const side = e < w ? 1 : -1;
          put(px + side * (Math.min(e, w) - 1.3), pz, (x, z) => K.stall(c, x, z, side > 0 ? -Math.PI / 2 : Math.PI / 2));
        }
      } else if (width >= 4.5 && r.chance(0.12)) {
        const side = r.sign();
        if (alongX) put(px, pz + (side > 0 ? s - 0.7 : -nn + 0.7), (x, z) => K.lampPost(c, x, z));
        else put(px + (side > 0 ? e - 0.7 : -w + 0.7), pz, (x, z) => K.lampPost(c, x, z));
      } else if (r.chance(0.22)) {
        // crates and barrels shoved against a wall
        const side = r.sign();
        const bx = alongX ? px : px + (side > 0 ? e - 0.6 : -w + 0.6);
        const bz = alongX ? pz + (side > 0 ? s - 0.6 : -nn + 0.6) : pz;
        const k = r.int(1, 3);
        for (let i = 0; i < k; i++) {
          const ox = alongX ? i * 0.95 : 0, oz = alongX ? 0 : i * 0.95;
          if (r.chance(0.6)) {
            const sz = r.range(0.6, 1.0);
            put(bx + ox, bz + oz, (x, z) => K.crate(c, x, z, sz, y0, r.range(-0.2, 0.2)));
            if (r.chance(0.3)) put(bx + ox, bz + oz, (x, z) => K.crate(c, x, z, sz * 0.8, y0 + sz, r.range(-0.4, 0.4)));
          } else put(bx + ox, bz + oz, (x, z) => K.barrel(c, x, z));
        }
      }
      // steam vents + puddle glints are runtime FX
      if (width >= 2.5 && r.chance(0.035)) c.spot('steam', px, y0, pz);
    }
  }
  void rgb;
  void SLAB_T;
}

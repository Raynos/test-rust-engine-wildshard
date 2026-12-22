// Perdition: the ghost town on the bench, its gallows, the coach road down.
//
// The bench is a tilted shelf halfway down the north wall (y 121–125), sixteen
// metres deep: the north row of buildings backs onto the cliff, the south row
// stands half out over the drop on stilts. The sun sets down the street, so the
// gallows pier is on the south rim where the arriving rider sees it in the sun.
import { mbox, tbox, trod } from '../props/joinery.ts';
import type { MeshBuilder } from '../../chars/build.ts';
import { mixCol, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { Rng, hash1, noise2 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import type { KeepOut } from '../scatter.ts';
import { campfire, lanternBody, wagon } from '../props/town.ts';
import { stairs } from './canyon.ts';
import { gangway, stairTower } from './crossings.ts';

const E = Math.PI / 2; // facing east (+x)
const S = 0; // facing south (+z)
const N = Math.PI;

// Sun-bleached wood, bone and the odd faded paint.
const BONE: Col = 0xa6957a;
const ASH: Col = 0x8d8576;
const SILVER: Col = 0xa29c8e;
const WEATHER: Col = 0x756c60;
const DARK: Col = 0x3d332b;
const TIMBER: Col = 0x5c4a3a;
const FADED = { red: 0x94604f, green: 0x71806c, blue: 0x6b7c8c, ochre: 0xa88e5a, white: 0xb3a488 };
const IRON: Col = 0x33302e;
const RUST: Col = 0x744a31;
const ROPE: Col = 0xb09a6c;
const SAND: Col = 0xe29562;
const STONE: Col = 0x988268;
const SHINGLE: Col = 0x62564c;
const GLASS: Col = 0x26303a;
/** The corpse-light that burns in Perdition's windows. */
const GHOST: Col = [0.55, 1.7, 1.05];
const GHOST_LIGHT = 0x9fe0b0;

type P3 = [number, number, number];

/** World position of a point given in a frame's local space (x right of facing, z along it). */
function loc(f: { x: number; z: number; yaw: number }, lx: number, lz: number): [number, number] {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  return [f.x + lx * c + lz * s, f.z - lx * s + lz * c];
}

/**
 * Spots that must stay free of anything solid (1.5 m): spawn points, pickups,
 * the happening site, the POIs and the travel post the game stands by one.
 */
const CLEAR: [number, number, number][] = [
  // Tin Hand squatters round their fire, dust wyrms, scorpions, riflemen, the cougar
  [166, 278, 1.2], [165, 280.8, 1.5], [164, 275.7, 1.5], [168.9, 277.4, 1.5],
  [151.2, 277.7, 1.5], [152.2, 275.2, 1.5],
  [179.1, 285.3, 1.5], [176.4, 285.8, 1.5],
  [209, 268, 1.5], [210, 274, 1.5], [205, 265, 1.5], [212, 228, 1.5],
  // bank chest, gallows strongbox, dime novel, vista, the Perdition card, the happening site
  [192, 268, 1.5], [180, 275, 1.5], [186, 282, 1.5], [175, 285, 1.5], [195, 272, 1.5], [180, 276, 1.5],
  // fast travel (and its hitching rail), the gallows POI
  [196, 278, 3], [193, 281, 1.6], [178, 279, 1.5],
];

/** A solid box that complains (in the console) if it crowds one of the CLEAR spots. */
function solid(d: Dresser, x: number, z: number, yaw: number, y: number, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number): void {
  d.solid(x, z, yaw, y, cx, cy, cz, hx, hy, hz);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  for (const [px, pz, r] of CLEAR) {
    const dx = px - x;
    const dz = pz - z;
    const lx = dx * c - dz * s - cx;
    const lz = dx * s + dz * c - cz;
    const ox = Math.max(0, Math.abs(lx) - hx);
    const oz = Math.max(0, Math.abs(lz) - hz);
    if (ox * ox + oz * oz < r * r - 1e-6) console.warn(`perdition: a solid crowds (${px}, ${pz}) by ${(r - Math.hypot(ox, oz)).toFixed(2)} m`);
  }
}

/** A quad seen from both sides (thin boards, canvas, shingles). */
function quad2(m: MeshBuilder, a: P3, b: P3, c: P3, e: P3, col: Col, col2: Col = col, gloss = 0): void {
  const i0 = m.vert(a[0], a[1], a[2], col, gloss);
  const i1 = m.vert(b[0], b[1], b[2], col, gloss);
  const i2 = m.vert(c[0], c[1], c[2], col2, gloss);
  const i3 = m.vert(e[0], e[1], e[2], col2, gloss);
  m.tri(i0, i1, i2).tri(i0, i2, i3).tri(i0, i2, i1).tri(i0, i3, i2);
}

/** A low faceted mound of blown sand. */
function drift(m: MeshBuilder, x: number, y: number, z: number, rx: number, rz: number, h: number, yaw = 0): void {
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  m.blob(0, -h * 0.25, 0, rx, h * 1.25, rz, 7, 2, SAND, 0);
  m.pop();
}

// ====================================================================== carpentry

interface Hole {
  a: number;
  b: number;
  y0: number;
  y1: number;
}
interface PlankOpt {
  bw?: number;
  /** Chance a board is gone (or snapped off short). */
  miss?: number;
  top?: (u: number) => number;
  /** How far the tops are broken down, at most. */
  ragged?: number;
  holes?: Hole[];
  /** Spans where the wall is down to stubs. */
  gaps?: [number, number][];
}

/** Upright boards along local x at z = 0, seen from both sides, cut round `holes`. */
function planks(m: MeshBuilder, rng: Rng, u0: number, u1: number, y0: number, y1: number, col: Col, o: PlankOpt = {}): void {
  const bw = o.bw ?? 0.3;
  const holes = o.holes ?? [];
  const gaps = o.gaps ?? [];
  const cuts = [u0, u1];
  for (const h of holes) for (const u of [h.a, h.b]) if (u > u0 + 0.02 && u < u1 - 0.02) cuts.push(u);
  for (const g of gaps) for (const u of g) if (u > u0 + 0.02 && u < u1 - 0.02) cuts.push(u);
  cuts.sort((p, q) => p - q);
  for (let c = 0; c < cuts.length - 1; c++) {
    const ca = cuts[c]!;
    const cb = cuts[c + 1]!;
    if (cb - ca < 0.03) continue;
    const n = Math.max(1, Math.round((cb - ca) / bw));
    const w = (cb - ca) / n;
    for (let i = 0; i < n; i++) {
      const a = ca + i * w;
      const b = a + w;
      const mid = (a + b) / 2;
      let ta = o.top ? o.top(a) : y1;
      let tb = o.top ? o.top(b) : y1;
      if (gaps.some((g) => mid > g[0] && mid < g[1])) {
        if (rng.chance(0.4)) continue;
        ta = y0 + rng.range(0.5, 1.6);
        tb = ta + rng.range(-0.25, 0.25);
      } else if (o.miss && rng.chance(o.miss)) {
        if (rng.chance(0.55)) continue;
        ta = y0 + (ta - y0) * rng.range(0.25, 0.75);
        tb = ta + rng.range(-0.2, 0.2);
      } else if (o.ragged) {
        const r = rng.next() * o.ragged;
        ta -= r;
        tb -= r + rng.range(-0.15, 0.15);
      }
      // every board weathers its own way: some stained dark, some bleached, most gone grey
      const kk = rng.next();
      const col1 = shade(mixCol(col, ASH, rng.next() * 0.55), kk < 0.1 ? 0.55 : kk > 0.9 ? 1.24 : 0.74 + rng.next() * 0.4);
      const col0 = shade(col1, 0.72);
      const b2 = b - (rng.chance(0.4) ? 0.03 : 0.006);
      let cur = y0;
      const seg = (ya: number, ua: number, ub: number) => {
        if (Math.min(ua, ub) - ya < 0.03) return;
        quad2(m, [a, ya, 0], [b2, ya, 0], [b2, ub, 0], [a, ua, 0], ya === y0 ? col0 : col1, col1);
      };
      for (const h of holes.filter((q) => mid > q.a && mid < q.b).sort((p, q) => p.y0 - q.y0)) {
        if (h.y0 > cur) seg(cur, Math.min(h.y0, ta), Math.min(h.y0, tb));
        cur = Math.max(cur, h.y1);
      }
      seg(cur, ta, tb);
    }
  }
}

interface Win {
  u: number;
  /** Centre height above the building's base. */
  y?: number;
  w?: number;
  h?: number;
  kind?: 'open' | 'boards' | 'shutter' | 'glass' | 'glow';
}
interface Door {
  u: number;
  w?: number;
  h?: number;
  kind?: 'open' | 'hang' | 'boarded' | 'shut' | 'batwing' | 'barn';
}
interface WallSpec {
  wins?: Win[];
  doors?: Door[];
  miss?: number;
  ragged?: number;
  gaps?: [number, number][];
  col?: Col;
}

function windowDress(m: MeshBuilder, rng: Rng, wn: Win, fl: number, trim: Col): void {
  const w = wn.w ?? 1.0;
  const h = wn.h ?? 1.3;
  const y = wn.y ?? fl + 1.55;
  const kind = wn.kind ?? 'open';
  for (const sx of [-1, 1]) m.box(wn.u + sx * (w / 2 + 0.04), y, 0, 0.1, h + 0.18, 0.16, trim, 0);
  m.box(wn.u, y + h / 2 + 0.05, 0, w + 0.2, 0.1, 0.16, trim, 0);
  m.box(wn.u, y - h / 2 - 0.06, 0.05, w + 0.34, 0.08, 0.26, trim, 0);
  if (kind === 'glow') m.box(wn.u, y, -0.12, w, h, 0.03, GHOST, 0); // the light behind the boards
  if (kind === 'glass') {
    m.box(wn.u, y, 0, w, h, 0.04, GLASS, 0.8);
    m.box(wn.u, y, 0, 0.05, h, 0.07, trim, 0);
    m.box(wn.u, y, 0, w, 0.05, 0.07, trim, 0);
  } else if (kind === 'boards' || kind === 'glow') {
    const n = h > 1.6 ? 4 : 3;
    for (let i = 0; i < n; i++) {
      m.push().translate(wn.u + rng.range(-0.06, 0.06), y - h / 2 + (h * (i + 0.5)) / n, 0.1).rotate(0, 0, rng.range(-0.16, 0.16));
      m.box(0, 0, 0, w + 0.36, (h / n) * (kind === 'glow' ? 0.74 : 0.62), 0.035, shade(ASH, 0.7 + rng.next() * 0.4), 0);
      m.pop();
    }
  } else if (kind === 'shutter') {
    const sx = rng.chance(0.5) ? -1 : 1;
    m.push().translate(wn.u + sx * (w / 2 + 0.06), y + h / 2, 0.11).rotate(0, 0, sx * rng.range(0.12, 0.3));
    m.box((sx * w) / 4, -h / 2, 0, w / 2, h, 0.035, shade(trim, 0.9), 0);
    for (let i = 0; i < 4; i++) m.box((sx * w) / 4, -h * (0.14 + i * 0.24), 0.02, w / 2 - 0.1, 0.05, 0.02, shade(trim, 0.6), 0);
    m.pop();
  } else {
    // a splinter of sash, a shard of glass in the corner
    if (rng.chance(0.6)) m.box(wn.u + rng.range(-0.1, 0.1), y + h * 0.22, 0, 0.045, h * 0.5, 0.045, trim, 0);
    if (rng.chance(0.7)) {
      const sx = rng.chance(0.5) ? -1 : 1;
      m.poly(
        [
          [wn.u + (sx * w) / 2, y - h / 2, 0.01],
          [wn.u + sx * (w / 2 - 0.34), y - h / 2, 0.01],
          [wn.u + (sx * w) / 2, y - h / 2 + 0.42, 0.01],
        ],
        GLASS,
        0.85,
        0,
        true,
      );
    }
  }
}

function doorSize(dr: Door): [number, number] {
  const kind = dr.kind ?? 'open';
  return [dr.w ?? (kind === 'barn' ? 3.0 : kind === 'batwing' ? 1.5 : 1.05), dr.h ?? (kind === 'barn' ? 3.1 : 2.2)];
}

function doorDress(m: MeshBuilder, rng: Rng, dr: Door, fl: number, wall: Col, trim: Col): void {
  const kind = dr.kind ?? 'open';
  const [w, h] = doorSize(dr);
  for (const sx of [-1, 1]) m.box(dr.u + sx * (w / 2 + 0.05), fl + h / 2, 0, 0.12, h + 0.1, 0.18, trim, 0);
  m.box(dr.u, fl + h + 0.06, 0, w + 0.24, 0.12, 0.18, trim, 0);
  const leaf = (lw: number, lh: number) => {
    m.box(lw / 2, lh / 2, 0, lw, lh, 0.05, shade(wall, 0.62), 0);
    m.box(lw / 2, lh * 0.72, 0.03, lw * 0.7, lh * 0.3, 0.02, shade(wall, 0.48), 0);
    m.box(lw / 2, lh * 0.28, 0.03, lw * 0.7, lh * 0.36, 0.02, shade(wall, 0.48), 0);
  };
  if (kind === 'shut' || kind === 'boarded') {
    m.push().translate(dr.u - w / 2, fl, 0.03);
    leaf(w, h - 0.04);
    m.pop();
    if (kind === 'boarded') {
      for (const a of [0.5, -0.42, 0.08]) {
        m.push().translate(dr.u, fl + h * (0.5 + a * 0.5), 0.1).rotate(0, 0, a);
        m.box(0, 0, 0, w + 0.5, 0.17, 0.035, shade(ASH, 0.75 + rng.next() * 0.35), 0);
        m.pop();
      }
    }
  } else if (kind === 'hang') {
    // off its top hinge, swung out and sagging
    m.push().translate(dr.u - w / 2, fl - 0.06, 0.08).rotate(0, -1.15, 0).rotate(0, 0, -0.09);
    leaf(w - 0.06, h - 0.06);
    m.pop();
  } else if (kind === 'batwing') {
    m.push().translate(dr.u - w / 2, fl + 0.62, 0.06).rotate(0, -0.7, 0).rotate(0, 0, -0.2);
    m.box(w * 0.23, 0.42, 0, w * 0.46, 0.85, 0.04, shade(wall, 0.7), 0);
    for (let i = 0; i < 3; i++) m.box(w * 0.23, 0.18 + i * 0.24, 0.025, w * 0.38, 0.05, 0.02, shade(wall, 0.5), 0);
    m.pop();
  } else if (kind === 'barn') {
    // one leaf hangs wide, the other lies where it fell
    const bleaf = () => {
      m.box(w / 4, h / 2, 0, w / 2, h * 0.96, 0.05, shade(wall, 0.8), 0);
      m.push().translate(w / 4, h / 2, 0.03).rotate(0, 0, 0.84);
      m.box(0, 0, 0, 0.12, h * 1.02, 0.03, trim, 0);
      m.pop();
      m.box(w / 4, h * 0.94, 0.03, w / 2, 0.12, 0.03, trim, 0);
      m.box(w / 4, h * 0.06, 0.03, w / 2, 0.12, 0.03, trim, 0);
    };
    m.push().translate(dr.u - w / 2, fl - 0.04, 0.08).rotate(0, -1.9, 0).rotate(0, 0, -0.05);
    bleaf();
    m.pop();
    m.push().translate(dr.u + w / 2 + 0.3, 0.2, 1.4).rotate(-1.44, 0.3, 0);
    bleaf();
    m.pop();
  }
}

/** One wall, in its own frame (along x, outside toward +z). Returns the spans a body can pass through. */
function wallFace(m: MeshBuilder, rng: Rng, len: number, y0: number, h: number, fl: number, wall: Col, trim: Col, ws: WallSpec, top?: (u: number) => number): [number, number][] {
  const holes: Hole[] = [];
  const pass: [number, number][] = [];
  for (const wn of ws.wins ?? []) {
    const w = wn.w ?? 1.0;
    const wh = wn.h ?? 1.3;
    const y = wn.y ?? fl + 1.55;
    holes.push({ a: wn.u - w / 2, b: wn.u + w / 2, y0: y - wh / 2, y1: y + wh / 2 });
  }
  for (const dr of ws.doors ?? []) {
    const kind = dr.kind ?? 'open';
    if (kind === 'shut' || kind === 'boarded') continue;
    const [w, dh] = doorSize(dr);
    holes.push({ a: dr.u - w / 2, b: dr.u + w / 2, y0: y0 - 0.01, y1: fl + dh });
    pass.push([dr.u - w / 2, dr.u + w / 2]);
  }
  for (const g of ws.gaps ?? []) pass.push(g);
  planks(m, rng, -len / 2, len / 2, y0, h, ws.col ?? wall, { miss: ws.miss, ragged: ws.ragged, holes, gaps: ws.gaps, top });
  for (const wn of ws.wins ?? []) windowDress(m, rng, wn, fl, trim);
  for (const dr of ws.doors ?? []) doorDress(m, rng, dr, fl, ws.col ?? wall, trim);
  return pass;
}

interface RuinSpec {
  w: number;
  d: number;
  /** Wall height to the eave. */
  h: number;
  wall: Col;
  trim: Col;
  /** False front: how far it rises above the eave. */
  front?: number;
  frontStyle?: 'square' | 'stepped' | 'peak';
  /** How much of the cornice is left, as a span of the half width (-1..1). */
  cornice?: [number, number];
  pitch?: number;
  /** Shingle cover left on each slope (0..1) and the share of rafters still up; null = no roof frame at all. */
  roof?: { l: number; r: number; col?: Col; rafters?: number; gloss?: number } | null;
  f?: WallSpec;
  b?: WallSpec;
  l?: WallSpec;
  r?: WallSpec;
  porch?: { depth: number; cover: number; lean?: number; drop?: -1 | 0 | 1; h?: number; balcony?: boolean };
  /** Boardwalk depth (defaults to the porch's). */
  deck?: number;
  deckMiss?: number;
  /** Plank floor on a foundation, or the bare ground. */
  floor?: 'planks' | 'dirt';
  floorMiss?: number;
  skirt?: number;
  skirtCol?: Col;
  /** Depth (from the front wall back) of a deep footing, for a building whose back hangs in the air. */
  footing?: number;
  sign?: { text: string; mode: 'front' | 'hang' | 'fallen'; sub?: string; bg?: string; ink?: string; u?: number; tilt?: number; w?: number };
  /** One block, or walls you can walk between. */
  solid?: 'box' | 'walls';
  seed?: number;
}

const SIGN_BG = '#a79d8a';
const SIGN_INK = '#463a30';

/**
 * A derelict frame building. Local frame as `building()`: origin at the middle
 * of the front wall, front facing +z, the body running back along -z.
 */
function ruin(d: Dresser, x: number, z: number, yaw: number, s: RuinSpec, y?: number): void {
  const rng = new Rng((s.seed ?? 1) * 7919 + 13);
  const gy = y ?? d.ground.heightAt(x, z);
  const w = s.w;
  const dep = s.d;
  const h = s.h;
  const dirt = s.floor === 'dirt';
  const fl = dirt ? 0 : 0.34;
  const y0 = dirt ? -1.4 : fl - 0.06;
  const ridge = h + w * (s.pitch ?? 0.2);
  const deck = s.deck ?? s.porch?.depth ?? 0;
  const hasRoof = s.roof !== null;
  const gable = (u: number) => h + (1 - Math.abs(u) / (w / 2)) * (ridge - h);
  const top = h + (s.front ?? 0);
  const frontTop = s.front
    ? s.frontStyle === 'stepped'
      ? (u: number) => (Math.abs(u) < w * 0.24 ? top + 0.7 : top)
      : s.frontStyle === 'peak'
        ? (u: number) => top + Math.max(0, 1 - Math.abs(u) / (w * 0.5)) * 1.3
        : (_u: number) => top
    : hasRoof
      ? gable
      : undefined;
  const pass: { f: [number, number][]; b: [number, number][]; l: [number, number][]; r: [number, number][] } = { f: [], b: [], l: [], r: [] };
  d.place(
    x,
    z,
    yaw,
    (m) => {
      // ---- foundation and floor
      if (!dirt) {
        const sk = s.skirt ?? 1.3;
        m.box(0, fl - 0.08 - sk / 2, -dep / 2, w + 0.1, sk, dep + 0.1, s.skirtCol ?? shade(DARK, 0.85), 0);
        if (s.footing) m.box(0, fl - 1.6, -s.footing / 2, w + 0.06, 3.0, s.footing, shade(DARK, 0.75), 0);
        const nb = Math.round(dep / 0.5);
        for (let i = 0; i < nb; i++) {
          if (rng.chance(s.floorMiss ?? 0.05)) continue;
          const za = (-dep * i) / nb - 0.02;
          const zb = (-dep * (i + 1)) / nb + 0.02;
          const c = shade(ASH, 0.6 + rng.next() * 0.3);
          const i0 = m.vert(-w / 2 + 0.04, fl, za, c, 0);
          const i1 = m.vert(w / 2 - 0.04, fl, za, c, 0);
          const i2 = m.vert(w / 2 - 0.04, fl, zb, c, 0);
          const i3 = m.vert(-w / 2 + 0.04, fl, zb, c, 0);
          m.tri(i0, i1, i2).tri(i0, i2, i3);
        }
      }
      // ---- boardwalk: sprung and missing boards over a dark frame
      if (deck > 0) {
        const n = Math.round((w + 1) / 0.55);
        const bw = (w + 1) / n;
        for (let i = 0; i < n; i++) {
          if (rng.chance(s.deckMiss ?? 0.12)) continue;
          m.push().translate(-w / 2 - 0.5 + bw * (i + 0.5), fl - 0.06, deck / 2);
          if (rng.chance(0.14)) m.rotate(rng.range(-0.09, 0.03), rng.range(-0.05, 0.05), 0);
          m.box(0, 0, rng.range(-0.08, 0.08), bw - 0.04, 0.1, deck + rng.range(-0.25, 0.08), shade(ASH, 0.7 + rng.next() * 0.4), 0);
          m.pop();
        }
        m.box(0, fl / 2 - 0.55, deck / 2 - 0.06, w + 0.86, fl + 0.8, deck - 0.2, shade(DARK, 0.7), 0);
      }
      // ---- walls
      pass.f = wallFace(m, rng, w, y0, top, fl, s.wall, s.trim, s.f ?? {}, frontTop);
      m.push().translate(0, 0, -dep).rotate(0, Math.PI, 0);
      pass.b = wallFace(m, rng, w, y0, h, fl, shade(s.wall, 0.9), s.trim, s.b ?? {}, hasRoof ? gable : undefined);
      m.pop();
      m.push().translate(w / 2, 0, -dep / 2).rotate(0, Math.PI / 2, 0);
      pass.r = wallFace(m, rng, dep, y0, h, fl, shade(s.wall, 0.94), s.trim, s.r ?? {});
      m.pop();
      m.push().translate(-w / 2, 0, -dep / 2).rotate(0, -Math.PI / 2, 0);
      pass.l = wallFace(m, rng, dep, y0, h, fl, shade(s.wall, 0.94), s.trim, s.l ?? {});
      m.pop();
      // corner posts and wall plates (where the wall under them still stands)
      const gone = (ws: WallSpec | undefined, u: number) => (ws?.gaps ?? []).some((g) => u > g[0] - 0.3 && u < g[1] + 0.3);
      if (!gone(s.f, -w / 2) && !gone(s.l, dep / 2)) m.box(-w / 2, (y0 + h) / 2, 0, 0.2, h - y0, 0.2, s.trim, 0);
      if (!gone(s.f, w / 2) && !gone(s.r, -dep / 2)) m.box(w / 2, (y0 + h) / 2, 0, 0.2, h - y0, 0.2, s.trim, 0);
      if (!gone(s.b, w / 2) && !gone(s.l, -dep / 2)) m.box(-w / 2, (y0 + h) / 2, -dep, 0.2, h - y0, 0.2, s.trim, 0);
      if (!gone(s.b, -w / 2) && !gone(s.r, dep / 2)) m.box(w / 2, (y0 + h) / 2, -dep, 0.2, h - y0, 0.2, s.trim, 0);
      if (!s.l?.gaps && !s.l?.ragged) m.box(-w / 2, h, -dep / 2, 0.16, 0.14, dep, shade(s.trim, 0.85), 0);
      if (!s.r?.gaps && !s.r?.ragged) m.box(w / 2, h, -dep / 2, 0.16, 0.14, dep, shade(s.trim, 0.85), 0);
      if (s.front) {
        const [ca, cb] = s.cornice ?? [-1, 1];
        if (cb > ca && s.frontStyle !== 'peak') {
          const xa = (ca * (w + 0.36)) / 2;
          const xb = (cb * (w + 0.36)) / 2;
          m.box((xa + xb) / 2, top + 0.09, 0.06, xb - xa, 0.18, 0.42, s.trim, 0);
          m.box((xa + xb) / 2, top - 0.14, 0.1, xb - xa - 0.16, 0.1, 0.3, shade(s.trim, 0.8), 0);
          if (s.frontStyle === 'stepped') m.box(0, top + 0.79, 0.06, w * 0.48 + 0.3, 0.18, 0.42, s.trim, 0);
        }
        // props behind the false front
        for (const sx of [-0.3, 0.3]) m.rod([sx * w, top - 0.3, -0.05], [sx * w, h + (ridge - h) * 0.4, -1.6], 0.05, 0.05, 4, shade(s.trim, 0.8), 0);
      }

      // ---- roof: rafters, a ridge, and what shingle the wind has left
      if (s.roof) {
        const rf = s.roof;
        const rc = rf.col ?? SHINGLE;
        const keepR = rf.rafters ?? 0.85;
        const nr = Math.max(2, Math.round((dep - 0.5) / 1.15));
        const zk = (k: number) => -0.25 - ((dep - 0.5) * k) / nr;
        const ex = w / 2 + 0.3;
        const ey = h - 0.1 - (0.3 * (ridge - h)) / (w / 2);
        const up: boolean[][] = [];
        for (let k = 0; k <= nr; k++) {
          up[k] = [];
          for (const sx of [-1, 1]) {
            const cov = sx < 0 ? rf.l : rf.r;
            const stands = k === 0 || k === nr || cov > 0.75 || rng.chance(keepR);
            up[k]!.push(stands);
            const c = shade(TIMBER, 0.8 + rng.next() * 0.4);
            if (stands) m.rod([sx * ex, ey, zk(k)], [0, ridge, zk(k)], 0.065, 0.065, 4, c, 0);
            else if (rng.chance(0.6)) {
              // snapped: a stub at the plate, the rest fallen inside
              m.rod([sx * ex, ey, zk(k)], [sx * ex * 0.62, ey + (ridge - ey) * 0.38, zk(k)], 0.065, 0.065, 4, c, 0);
              if (s.solid === 'walls') m.rod([sx * w * 0.12, fl + 0.06, zk(k) + rng.range(-0.5, 0.5)], [sx * (w / 2 - 0.12), h * rng.range(0.35, 0.8), zk(k) + rng.range(-0.3, 0.3)], 0.06, 0.06, 4, c, 0);
            }
          }
          if (up[k]![0] && up[k]![1] && k % 2 === 1) tbox(m, 0, h + (ridge - h) * 0.55, zk(k), w * 0.45 + 0.1, 0.1, 0.07, shade(TIMBER, 0.9));
        }
        tbox(m, 0, ridge + 0.02, -dep / 2, 0.14, 0.18, dep - 0.3, shade(TIMBER, 0.8));
        const C = 4;
        const seed = (s.seed ?? 1) * 3.7;
        for (let si = 0; si < 2; si++) {
          const sx = si ? 1 : -1;
          const cov = si ? rf.r : rf.l;
          if (cov <= 0) continue;
          for (let k = 0; k < nr; k++) {
            for (let c = 0; c < C; c++) {
              const n = 0.5 + 0.55 * noise2(k * 0.62 + seed + si * 17.3, c * 0.8 + seed * 1.3) + (hash1(k * 31 + c * 7 + si * 131 + (s.seed ?? 1) * 977) - 0.5) * 0.3;
              if (cov < 1 && n > cov) continue;
              const u0 = c / C;
              const u1 = (c + 1) / C + 0.03;
              const col = shade(rc, 0.76 + 0.4 * hash1(k * 13 + c * 5 + si * 71));
              const za = k === 0 ? (s.front ? -0.14 : 0.3) : zk(k) + 0.02;
              const zb = k === nr - 1 ? -dep - 0.3 : zk(k + 1) - 0.02;
              const xa = sx * ex * (1 - u0);
              const xb = sx * ex * (1 - u1);
              const ya = ey + (ridge - ey) * u0 + 0.07 - (c === 0 ? 0.08 : 0);
              const yb = ey + (ridge - ey) * u1 + 0.1;
              quad2(m, [xa, ya, za], [xb, yb, za], [xb, yb, zb], [xa, ya, zb], col, shade(col, 0.9), rf.gloss ?? 0);
            }
          }
        }
      }

      // ---- porch: leaning posts, a sagging beam, a roof in tatters
      if (s.porch) {
        const p = s.porch;
        const pd = p.depth;
        const py = (p.h ?? (h > 5 ? 3.25 : Math.min(3.0, h - 0.5))) + fl;
        const n = Math.max(2, Math.round(w / 2.6));
        const lean = p.lean ?? 0.08;
        const tops: P3[] = [];
        const feet: number[] = [];
        for (let i = 0; i <= n; i++) {
          const px = -w / 2 + 0.12 + ((w - 0.24) * i) / n;
          const dropped = (p.drop === -1 && i === 0) || (p.drop === 1 && i === n);
          const t: P3 = dropped ? [px, fl + 0.22, pd + 0.25] : [px + rng.range(-1, 1) * lean * 3, py - rng.next() * lean, pd - 0.16 + rng.range(-0.4, 1) * lean * 3];
          if (dropped) m.rod([px + (i === 0 ? 0.3 : -0.3), fl + 0.08, pd - 0.5], [px + (i === 0 ? 2.7 : -2.7), fl + 0.1, pd - 0.1], 0.075, 0.075, 4, s.trim, 0);
          else m.rod([px, fl - 0.05, pd - 0.16], t, 0.075, 0.075, 4, shade(s.trim, 0.85 + rng.next() * 0.3), 0);
          tops.push(t);
          feet.push(px);
        }
        for (let i = 0; i < n; i++) m.rod(tops[i]!, tops[i + 1]!, 0.075, 0.075, 4, shade(s.trim, 0.9), 0);
        const yb = py + 0.72;
        for (let i = 0; i < n; i++) {
          const a = tops[i]!;
          const b = tops[i + 1]!;
          // joists back to the wall
          for (const [t, px] of [
            [a, feet[i]!],
            [b, feet[i + 1]!],
          ] as [P3, number][])
            m.rod([t[0], t[1] + 0.05, t[2]], [px, yb, 0.04], 0.045, 0.045, 4, shade(s.trim, 0.8), 0);
          if (p.balcony) continue;
          for (let c = 0; c < 3; c++) {
            const nz = 0.5 + 0.55 * noise2(i * 0.9 + (s.seed ?? 1) * 5.1, c * 0.7 + 3.3) + (rng.next() - 0.5) * 0.3;
            if (nz > p.cover) continue;
            const t0 = c / 3;
            const t1 = (c + 1) / 3 + 0.04;
            const col = shade(SHINGLE, 0.8 + rng.next() * 0.4);
            const f = (q: P3, px: number, t: number): P3 => [q[0] + (px - q[0]) * t, q[1] + 0.12 + (yb - q[1]) * t, (q[2] + 0.3) * (1 - t) + 0.04 * t];
            quad2(m, f(a, feet[i]!, t0), f(b, feet[i + 1]!, t0), f(b, feet[i + 1]!, t1), f(a, feet[i]!, t1), col, shade(col, 0.9));
          }
        }
        if (p.balcony) {
          // the gallery floor and what is left of its rail
          const nb = Math.round(w / 0.55);
          for (let i = 0; i < nb; i++) {
            if (rng.chance(1 - p.cover)) continue;
            const bx = -w / 2 + (w * (i + 0.5)) / nb;
            m.box(bx, py + 0.12, pd / 2, w / nb - 0.04, 0.09, pd + rng.range(-0.3, 0.1), shade(ASH, 0.7 + rng.next() * 0.4), 0);
          }
          for (let i = 0; i < n; i++) {
            if (rng.chance(0.4)) continue;
            const xa = feet[i]!;
            const xb = feet[i + 1]!;
            const sag = rng.range(0, 0.25);
            m.rod([xa, py + 1.1, pd - 0.12], [xb, py + 1.1 - sag, pd - 0.12], 0.04, 0.04, 4, s.trim, 0);
            const nbal = Math.round((xb - xa) / 0.4);
            for (let k = 1; k < nbal; k++) if (rng.chance(0.75)) m.box(xa + ((xb - xa) * k) / nbal, py + 0.62, pd - 0.12, 0.045, 0.9, 0.045, shade(s.trim, 0.9), 0);
          }
          for (let i = 0; i <= n; i++) if (tops[i]![1] > py - 0.5) m.box(feet[i]!, py + 0.6, pd - 0.14, 0.1, 1.1, 0.1, s.trim, 0);
        }
      }

      // ---- the sign: faded on the front, swinging by one chain, or face up in the dust
      if (s.sign) {
        const sg = s.sign;
        const sw = sg.w ?? Math.min(w * 0.82, Math.max(3.0, sg.text.length * 0.4));
        const sh = sw / 4;
        const st = { bg: sg.bg ?? SIGN_BG, ink: sg.ink ?? SIGN_INK, border: sg.ink ?? SIGN_INK, sub: sg.sub };
        const board = () => {
          m.box(0, 0, -0.04, sw + 0.14, sh + 0.14, 0.06, shade(WEATHER, 0.8), 0);
          d.sign(m, sg.text, 0, 0, 0.005, sw, sh, st);
        };
        if (sg.mode === 'front') {
          m.push().translate(sg.u ?? 0, s.front ? h + ((s.front ?? 0) - sh) / 2 + 0.1 : h - sh / 2 - 0.25, 0.12).rotate(0, 0, sg.tilt ?? 0);
          board();
          m.pop();
        } else if (sg.mode === 'hang') {
          const hy = s.porch ? (s.porch.h ?? (h > 5 ? 3.25 : Math.min(3.0, h - 0.5))) + fl - 0.1 : h - 0.2;
          const hz = s.porch ? s.porch.depth - 0.16 : 1.0;
          const hx = (sg.u ?? 0) - sw / 2;
          if (!s.porch) {
            // a bracket arm off the wall
            m.rod([hx - 0.2, hy + 0.08, hz], [hx - 0.2, hy + 0.08, 0], 0.05, 0.05, 4, s.trim, 0);
            m.rod([hx + sw + 0.2, hy + 0.08, hz], [hx + sw + 0.2, hy + 0.08, 0], 0.05, 0.05, 4, s.trim, 0);
            m.box(hx + sw / 2, hy + 0.08, hz, sw + 0.5, 0.12, 0.12, s.trim, 0);
          }
          m.rod([hx, hy, hz], [hx, hy - 0.3, hz], 0.015, 0.015, 3, IRON, 0.4);
          m.rod([hx + sw, hy, hz], [hx + sw, hy - 0.55, hz], 0.015, 0.015, 3, IRON, 0.4);
          m.push().translate(hx, hy - 0.3, hz).rotate(0, 0.14, -(sg.tilt ?? 0.5));
          m.translate(sw / 2, -sh / 2, 0);
          board();
          m.pop();
        } else {
          const [wx, wz] = loc({ x, z, yaw }, sg.u ?? 0, deck + 1.0);
          m.push().translate(sg.u ?? 0, d.ground.heightAt(wx, wz) - gy + 0.06, deck + 1.0).rotate(-1.0, sg.tilt ?? 0.3, 0);
          m.translate(0, sh / 2, 0);
          board();
          m.pop();
        }
      }
    },
    gy,
  );

  // ---- collision
  if (s.solid !== 'walls') {
    solid(d, x, z, yaw, gy, 0, h / 2, -dep / 2, w / 2, h / 2 + 1, dep / 2);
  } else {
    const T = 0.13;
    const hh = (h - y0) / 2;
    const cy = (h + y0) / 2;
    const spans = (len: number, holes: [number, number][]): [number, number][] => {
      const out: [number, number][] = [];
      let cur = -len / 2;
      for (const [a, b] of holes.slice().sort((p, q) => p[0] - q[0])) {
        if (a > cur + 0.05) out.push([cur, a]);
        cur = Math.max(cur, b);
      }
      if (len / 2 > cur + 0.05) out.push([cur, len / 2]);
      return out;
    };
    for (const [a, b] of spans(w, pass.f)) solid(d, x, z, yaw, gy, (a + b) / 2, cy, 0, (b - a) / 2, hh, T);
    for (const [a, b] of spans(w, pass.b)) solid(d, x, z, yaw, gy, -(a + b) / 2, cy, -dep, (b - a) / 2, hh, T);
    for (const [a, b] of spans(dep, pass.r)) solid(d, x, z, yaw, gy, w / 2, cy, -dep / 2 - (a + b) / 2, T, hh, (b - a) / 2);
    for (const [a, b] of spans(dep, pass.l)) solid(d, x, z, yaw, gy, -w / 2, cy, -dep / 2 + (a + b) / 2, T, hh, (b - a) / 2);
    if (!dirt) solid(d, x, z, yaw, gy, 0, fl - 0.6, -dep / 2, w / 2, 0.6, dep / 2);
  }
  if (deck > 0) solid(d, x, z, yaw, gy, 0, fl / 2 - 0.3, deck / 2, w / 2 + 0.45, fl / 2 + 0.3, deck / 2);
}

/**
 * Timber legs under a floor that hangs out over the drop. `xs` × `zs` are the
 * leg positions in the building's frame, `y` the underside of the floor.
 * Legs stand where there is rock within reach; the rest are strutted back.
 */
function stilts(d: Dresser, x: number, z: number, yaw: number, y: number, xs: number[], zs: number[], reach = 30): void {
  const g = d.ground;
  const fr = { x, z, yaw };
  d.place(
    x,
    z,
    yaw,
    (m) => {
      const foot: (number | null)[][] = [];
      for (let iz = 0; iz < zs.length; iz++) {
        foot[iz] = [];
        for (let ix = 0; ix < xs.length; ix++) {
          const [wx, wz] = loc(fr, xs[ix]!, zs[iz]!);
          const gh = g.heightAt(wx, wz) - y;
          if (gh > -0.4) {
            foot[iz]!.push(0);
            continue;
          }
          if (gh < -reach) {
            foot[iz]!.push(null);
            continue;
          }
          const f = gh - 1.4;
          foot[iz]!.push(f);
          const k = hash1(ix * 7 + iz * 13 + Math.round(x * 3));
          trod(m, [xs[ix]!, 0, zs[iz]!], [xs[ix]! + (k - 0.5) * 0.3, f, zs[iz]! + (hash1(ix * 3 + iz * 5) - 0.5) * 0.3], 0.14, 0.19, shade(TIMBER, 0.75 + k * 0.4));
        }
      }
      const brace = (ax: number, az: number, af: number | null, bx: number, bz: number, bf: number | null) => {
        if (af === null || bf === null) return;
        const deep = Math.max(af, bf) + 1.2;
        const P = 4.6;
        for (let t = -0.35; t - 1.6 > deep; t -= P) {
          const t2 = Math.max(t - P, deep);
          trod(m, [ax, t2, az], [bx, t2, bz], 0.07, 0.07, shade(TIMBER, 0.95));
          trod(m, [ax, t, az], [bx, t2, bz], 0.055, 0.055, shade(TIMBER, 0.8));
          if (hash1(Math.round(t * 3 + ax * 11 + az * 7)) > 0.3) trod(m, [bx, t, bz], [ax, t2, az], 0.055, 0.055, shade(TIMBER, 0.8));
        }
      };
      for (let iz = 0; iz < zs.length; iz++) {
        for (let ix = 0; ix < xs.length; ix++) {
          const f = foot[iz]![ix]!;
          if (ix + 1 < xs.length) brace(xs[ix]!, zs[iz]!, f, xs[ix + 1]!, zs[iz]!, foot[iz]![ix + 1]!);
          if (iz + 1 < zs.length) brace(xs[ix]!, zs[iz]!, f, xs[ix]!, zs[iz + 1]!, foot[iz + 1]![ix]!);
          if (foot[iz]![ix] === null) {
            // nothing under it: a raking strut back to the nearest leg that has a footing
            for (let k = iz - 1; k >= 0; k--) {
              const pf = foot[k]![ix];
              if (pf === null || pf === undefined) continue;
              trod(m, [xs[ix]!, -0.1, zs[iz]!], [xs[ix]!, Math.max(pf + 1, -9), zs[k]!], 0.12, 0.14, shade(TIMBER, 0.85));
              break;
            }
          }
        }
      }
      // the sill beams the floor sits on
      for (const lx of xs) tbox(m, lx, -0.12, (zs[0]! + zs[zs.length - 1]!) / 2, 0.22, 0.24, Math.abs(zs[zs.length - 1]! - zs[0]!) + 0.4, shade(TIMBER, 0.9));
    },
    y,
  );
}

/** Courses of dressed stone along local x, `t` thick, with square openings and a blast hole. */
function stoneWall(m: MeshBuilder, rng: Rng, len: number, y0: number, h: number, t: number, col: Col, holes: Hole[] = [], blown?: (u: number, y: number) => boolean): void {
  const CH = 0.46;
  const rows = Math.ceil((h - y0) / CH);
  for (let r = 0; r < rows; r++) {
    const ya = y0 + r * CH;
    const yb = Math.min(h, ya + CH);
    const yc = (ya + yb) / 2;
    const cuts = [-len / 2, len / 2];
    const hs = holes.filter((q) => yc > q.y0 && yc < q.y1);
    for (const q of hs) cuts.push(q.a, q.b);
    cuts.sort((p, q) => p - q);
    for (let c = 0; c < cuts.length - 1; c++) {
      const ca = cuts[c]!;
      const cb = cuts[c + 1]!;
      const cm = (ca + cb) / 2;
      if (cb - ca < 0.05 || hs.some((q) => cm > q.a && cm < q.b)) continue;
      let u = ca - (r % 2 ? rng.range(0.3, 0.6) : 0);
      while (u < cb) {
        const bl = rng.range(0.7, 1.15);
        const a = Math.max(ca, u);
        const b = Math.min(cb, u + bl);
        u += bl;
        if (b - a < 0.06) continue;
        if (blown && blown((a + b) / 2, yc)) continue;
        // each stone lit along its top and dark in its bed joint; the low courses carry the red of the ground
        mbox(m, (a + b) / 2, yc, 0, b - a, yb - ya, t * rng.range(0.9, 1.08), mixCol(shade(col, 0.84 + rng.next() * 0.22), 0x8a4a30, 0.42 * Math.max(0, 1 - (ya - y0) / 1.4)));
      }
    }
  }
}

// ====================================================================== the street

/** The chapel at the dead end: roofless on a stone plinth, the sunset in its west window. */
function chapel(d: Dresser, keep: KeepOut[]): void {
  const X = 160.8;
  const Z = 276.3;
  const Wd = 6.2;
  const D = 7;
  const FLOOR = 124.95;
  const y = FLOOR - 0.34;
  const H = 4.1;
  const rng = new Rng(4104);
  ruin(
    d,
    X,
    Z,
    E,
    {
      w: Wd,
      d: D,
      h: H,
      wall: FADED.white,
      trim: SILVER,
      pitch: 0.46,
      roof: { l: 0.22, r: 0.34, rafters: 0.7 },
      f: { doors: [{ u: 0, w: 1.5, h: 2.5, kind: 'open' }], wins: [{ u: 0, y: 4.5, w: 0.8, h: 0.9 }], miss: 0.05 },
      b: { wins: [{ u: 0, y: 2.75, w: 1.1, h: 2.5 }], miss: 0.04 },
      l: { wins: [-2.1, 0, 2.1].map((u) => ({ u, y: 2.3, w: 0.7, h: 1.9 })), miss: 0.08 },
      r: { wins: [-2.1, 0, 2.1].map((u, i) => ({ u, y: 2.3, w: 0.7, h: 1.9, kind: i === 1 ? ('boards' as const) : ('open' as const) })), miss: 0.05 },
      floor: 'planks',
      floorMiss: 0.1,
      skirt: 3.2,
      skirtCol: shade(STONE, 0.8),
      solid: 'walls',
      seed: 41,
    },
    y,
  );
  const ridge = H + Wd * 0.46;
  d.place(
    X,
    Z,
    E,
    (m) => {
      // ---- the plinth's stone face on the downhill side and the front, and the stoop
      m.push().translate(-Wd / 2 - 0.08, 0, -D / 2).rotate(0, -Math.PI / 2, 0);
      stoneWall(m, rng, D + 0.3, -2.9, 0.3, 0.2, STONE);
      m.pop();
      m.push().translate(0, 0, 0.08);
      stoneWall(m, rng, Wd + 0.3, -2.4, 0.3, 0.2, STONE);
      m.pop();
      for (let i = 0; i < 3; i++) mbox(m, 0, 0.34 - 0.11 - i * 0.22, 0.25 + i * 0.3, 2.3, 0.22, 0.34 + i * 0.6, shade(STONE, 0.86 + 0.1 * i));

      // ---- the belfry on the front gable: boarded base, open stage, a spire of bare hips, a leaning cross
      const B = 0.72;
      const by = ridge - 0.9;
      const bz = -1.05;
      m.push().translate(0, by, bz);
      for (let k = 0; k < 4; k++) {
        m.push().rotate(0, (k * Math.PI) / 2, 0).translate(0, 0, B);
        planks(m, rng, -B, B, 0, 2.3, FADED.white, { bw: 0.24, miss: 0.22, ragged: 0.12 });
        m.pop();
      }
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        m.box(sx * B, 2.1, sz * B, 0.14, 4.2, 0.14, SILVER, 0);
        trod(m, [sx * (B + 0.12), 4.2, sz * (B + 0.12)], [0.08, 6.5, 0.05], 0.05, 0.05, shade(TIMBER, 1.1));
      }
      m.box(0, 2.34, 0, 2 * B + 0.3, 0.1, 2 * B + 0.3, SILVER, 0);
      m.box(0, 4.2, 0, 2 * B + 0.36, 0.14, 2 * B + 0.36, SILVER, 0);
      // two faces of the spire still shingled
      quad2(m, [-B - 0.12, 4.22, B + 0.12], [B + 0.12, 4.22, B + 0.12], [0.3, 5.6, 0.3], [-0.2, 5.6, 0.3], shade(SHINGLE, 0.95));
      quad2(m, [B + 0.12, 4.22, -B - 0.12], [B + 0.12, 4.22, B + 0.12], [0.3, 5.4, 0.25], [0.3, 5.4, -0.2], shade(SHINGLE, 0.8));
      // the beam the bell hung from, and its rope still swinging
      tbox(m, 0, 3.9, 0, 2 * B, 0.12, 0.12, TIMBER);
      m.rod([0, 3.9, 0], [0.12, 1.4, 0.1], 0.02, 0.02, 3, ROPE, 0);
      m.push().translate(0.08, 6.4, 0.05).rotate(0.1, 0, 0.2);
      tbox(m, 0, 0.8, 0, 0.11, 1.9, 0.11, shade(TIMBER, 0.8));
      tbox(m, 0, 1.15, 0, 0.9, 0.11, 0.11, shade(TIMBER, 0.8));
      m.pop();
      m.pop();

      // ---- inside: pews, some thrown down; the altar and its candles
      const fl = 0.34;
      const pew = (px: number, pz: number, fallen: number) => {
        m.push().translate(px, fl, pz).rotate(fallen * 1.3, fallen * 0.4, 0);
        m.box(0, 0.42, 0, 2.0, 0.06, 0.4, shade(WEATHER, 1.05), 0);
        m.box(0, 0.72, -0.2, 2.0, 0.6, 0.05, WEATHER, 0);
        for (const sx of [-0.95, 0.95]) m.box(sx, 0.4, -0.02, 0.06, 0.9, 0.46, shade(WEATHER, 0.8), 0);
        m.pop();
      };
      // (pews face the altar at the back: local -z)
      for (let r = 0; r < 4; r++) {
        for (const sx of [-1, 1]) {
          const fallen = (r === 1 && sx === 1) || (r === 3 && sx === -1) ? 1 : 0;
          m.push().translate(sx * 1.75, 0, -1.5 - r * 1.05).rotate(0, Math.PI, 0);
          pew(0, 0, fallen);
          m.pop();
        }
      }
      m.box(0, fl + 0.5, -D + 1.0, 1.7, 1.0, 0.7, shade(FADED.white, 0.9), 0);
      m.box(0, fl + 1.03, -D + 1.0, 1.9, 0.07, 0.84, SILVER, 0);
      for (const sx of [-0.6, -0.2, 0.25, 0.62]) {
        const ch = 0.16 + 0.2 * hash1(sx * 77);
        m.box(sx, fl + 1.07 + ch / 2, -D + 1.0, 0.06, ch, 0.06, 0xd8d0b8, 0);
        m.box(sx, fl + 1.11 + ch, -D + 1.0, 0.05, 0.09, 0.05, GHOST, 0);
      }
      d.lamps.push({ pos: m.xf(0, fl + 1.9, -D + 1.3), color: GHOST_LIGHT, radius: 13, flicker: 0.16 });
      // a cross of two rafters over the west window, hymn boards, a drift blown in through the door
      tbox(m, 0, 4.6, -D + 0.12, 0.12, 1.5, 0.08, TIMBER);
      tbox(m, 0, 4.9, -D + 0.12, 0.8, 0.12, 0.08, TIMBER);
      drift(m, 1.2, fl, -0.9, 1.5, 1.0, 0.3, 0.4);
      drift(m, -2.2, fl, -5.6, 1.2, 1.6, 0.35);
    },
    y,
  );
  // the stoop and the pews that still stand
  for (let i = 0; i < 3; i++) solid(d, X, Z, E, y, 0, 0.34 - 0.11 - i * 0.22 - 0.3, 0.25 + i * 0.3, 1.15, 0.41, 0.17 + i * 0.3);
  for (let r = 0; r < 4; r++) for (const sx of [-1, 1]) if (!((r === 1 && sx === 1) || (r === 3 && sx === -1))) solid(d, X, Z, E, y, sx * 1.75, 0.34 + 0.45, -1.5 - r * 1.05, 1.0, 0.45, 0.22);
  solid(d, X, Z, E, y, 0, 0.34 + 0.5, -D + 1.0, 0.9, 0.55, 0.4);
  // the plinth itself
  solid(d, X, Z, E, y, 0, -1.6, -D / 2, Wd / 2 + 0.1, 1.6, D / 2 + 0.1);
  keep.push({ x: X - D / 2, z: Z, r: 0, hx: D / 2 + 1.6, hz: Wd / 2 + 1, yaw: 0 });
}

/** The stone jail: its west wall blown out from the inside, the cell standing open. */
function jail(d: Dresser, keep: KeepOut[]): void {
  const X = 185;
  const Z = 275.5;
  const Wd = 5.2;
  const D = 4.8;
  const H = 3.4;
  const T = 0.42;
  const gy = d.ground.heightAt(X, Z + 0.4);
  const rng = new Rng(1877);
  const fr = { x: X, z: Z, yaw: S };
  const DOOR = -1.25;
  // the breach in the west wall (the wall's own u runs along building z = -D/2 + u)
  const BR = -0.5;
  const blown = (u: number, yy: number) => ((u - BR) / 1.75) ** 2 + ((yy + 0.6) / 4.6) ** 2 < 1 + 0.25 * (hash1(Math.round(u * 5) + Math.round(yy * 7) * 31) - 0.5);
  d.place(
    X,
    Z,
    S,
    (m) => {
      m.push().translate(0, 0, -T / 2);
      stoneWall(m, rng, Wd, -1.5, H, T, STONE, [
        { a: DOOR - 0.55, b: DOOR + 0.55, y0: -1.6, y1: 2.2 },
        { a: 0.9, b: 1.8, y0: 1.25, y1: 2.2 },
      ]);
      m.pop();
      m.push().translate(0, 0, -D + T / 2).rotate(0, Math.PI, 0);
      stoneWall(m, rng, Wd, -1.5, H, T, shade(STONE, 0.92), [{ a: -1.7, b: -1.0, y0: 2.0, y1: 2.7 }]);
      m.pop();
      m.push().translate(Wd / 2 - T / 2, 0, -D / 2).rotate(0, Math.PI / 2, 0);
      stoneWall(m, rng, D - 2 * T, -1.5, H, T, shade(STONE, 0.95));
      m.pop();
      m.push().translate(-Wd / 2 + T / 2, 0, -D / 2).rotate(0, -Math.PI / 2, 0);
      stoneWall(m, rng, D - 2 * T, -1.5, H, T, shade(STONE, 0.95), [], blown);
      m.pop();
      // lintels, the barred windows, the iron door hanging off one strap
      tbox(m, DOOR, 2.3, -T / 2, 1.5, 0.22, T + 0.06, TIMBER);
      tbox(m, 1.35, 2.3, -T / 2, 1.3, 0.2, T + 0.06, TIMBER);
      for (let i = 0; i < 5; i++) m.cyl(0.98 + i * 0.185, 1.2, 2.25, -T / 2, 0.022, 0.022, 4, IRON, 0.4);
      for (let i = 0; i < 4; i++) m.cyl(1.08 + i * 0.18, 1.95, 2.75, -D + T / 2, 0.022, 0.022, 4, IRON, 0.4);
      m.push().translate(DOOR - 0.5, -0.1, 0.02).rotate(0, -1.9, 0).rotate(0, 0, -0.06);
      // (three plates between straps on both faces, a rim, rivets and the hatch: seen from behind it
      // was one flat red slab)
      for (let i = 0; i < 3; i++) m.box(0.18 + i * 0.32, 1.1, 0, 0.31, 2.15, 0.05, shade(RUST, 0.62 + 0.14 * ((i * 7) % 3)), 0.25);
      for (const sz of [-0.03, 0.03]) {
        for (const yy of [0.35, 1.1, 1.85]) {
          m.box(0.5, yy, sz, 1.0, 0.09, 0.02, IRON, 0.4);
          for (let k = 0; k < 5; k++) m.box(0.1 + k * 0.2, yy, sz * 1.5, 0.035, 0.035, 0.02, shade(IRON, 1.5), 0.5);
        }
        for (const sx of [0.02, 0.98]) m.box(sx, 1.1, sz, 0.05, 2.15, 0.02, IRON, 0.4);
        for (const yy of [0.04, 2.16]) m.box(0.5, yy, sz, 1.0, 0.05, 0.02, IRON, 0.4);
        m.box(0.5, 1.5, sz, 0.4, 0.3, 0.02, 0x15110f, 0);
        for (const bx of [0.4, 0.5, 0.6]) m.box(bx, 1.5, sz * 1.4, 0.018, 0.3, 0.018, IRON, 0.4);
      }
      m.pop();
      // ---- the roof: vigas, the west ones burnt through; planks left over the east end
      for (let k = 0; k < 5; k++) {
        const vz = -0.5 - k * 0.95;
        const burnt = k >= 1 && k <= 3;
        trod(m, [burnt ? -0.4 - 0.5 * hash1(k * 7) : -Wd / 2 - 0.45, H + 0.08, vz], [Wd / 2 + 0.5, H + 0.08, vz], 0.11, 0.1, burnt ? shade(TIMBER, 0.6) : TIMBER);
        if (burnt && k !== 2) trod(m, [-Wd / 2 + 0.5, hash1(k) * 0.3, vz + 0.2], [-0.7, 1.5 + k * 0.2, vz - 0.1], 0.1, 0.1, shade(TIMBER, 0.5));
      }
      for (let i = 0; i < 7; i++) {
        if (i === 2 || i === 5) continue;
        const px = 0.25 + i * 0.36;
        quad2(m, [px, H + 0.2, 0.2 - 0.3 * hash1(i)], [px + 0.33, H + 0.2, 0.2 - 0.3 * hash1(i)], [px + 0.33, H + 0.2, -D - 0.2 + 0.5 * hash1(i * 3)], [px, H + 0.2, -D - 0.2 + 0.5 * hash1(i * 3)], shade(ASH, 0.7 + 0.4 * hash1(i * 11)));
      }
      // ---- the cell: bars across the room, the gate open
      const CZ = -1.75;
      m.box(0, 2.62, CZ, Wd - 2 * T, 0.07, 0.07, IRON, 0.4);
      m.box(-0.45, 0.15, CZ, Wd - 2 * T - 1.1, 0.07, 0.07, IRON, 0.4);
      for (let px = -Wd / 2 + T + 0.12; px < Wd / 2 - T; px += 0.19) {
        if (px > 0.95 && px < 1.9) continue;
        m.cyl(px, -0.9, 2.62, CZ, 0.02, 0.02, 3, IRON, 0.4);
      }
      m.push().translate(1.92, 0, CZ).rotate(0, 1.2, 0);
      for (let i = 0; i < 6; i++) m.cyl(-0.08 - i * 0.17, 0.1, 2.3, 0, 0.02, 0.02, 3, IRON, 0.4);
      m.box(-0.5, 2.3, 0, 1.0, 0.06, 0.06, IRON, 0.4);
      m.box(-0.5, 0.12, 0, 1.0, 0.06, 0.06, IRON, 0.4);
      m.pop();
      // a bunk on chains, a bucket, shackles on the back wall
      const bunkY = d.ground.heightAt(X + 1.4, Z - 3.9) - gy + 0.55;
      m.box(1.35, bunkY, -D + T + 0.45, 1.9, 0.07, 0.75, WEATHER, 0);
      for (const sx of [0.45, 2.25]) m.rod([sx, bunkY, -D + T + 0.8], [sx, bunkY + 0.9, -D + T + 0.05], 0.015, 0.015, 3, IRON, 0.4);
      for (const sx of [-0.9, -0.3]) m.rod([sx, 2.3, -D + T + 0.03], [sx + 0.05, 1.5, -D + T + 0.07], 0.018, 0.018, 3, IRON, 0.4);
      // ---- the board over the door
      m.box(DOOR, 2.82, 0.04, 2.3, 0.62, 0.06, shade(WEATHER, 0.8), 0);
      d.sign(m, 'Jail', DOOR, 2.82, 0.075, 2.2, 0.55, { bg: SIGN_BG, ink: SIGN_INK, border: SIGN_INK, sub: 'Hon. A. Whitcomb · Presiding' });
      // ---- rubble thrown west out of the breach
      for (let i = 0; i < 16; i++) {
        const lx = -Wd / 2 - 0.25 - rng.next() ** 1.6 * 1.6;
        const lz = -D / 2 + BR + rng.range(-1.7, 1.7);
        const [wx, wz] = loc(fr, lx, lz);
        m.push().translate(lx, d.ground.heightAt(wx, wz) - gy + 0.1, lz).rotate(rng.range(-0.5, 0.5), rng.range(0, 3), rng.range(-0.4, 0.4));
        mbox(m, 0, 0, 0, rng.range(0.4, 0.95), rng.range(0.28, 0.46), rng.range(0.3, 0.45), shade(STONE, 0.7 + rng.next() * 0.4));
        m.pop();
      }
      for (let i = 0; i < 6; i++) {
        const lx = -Wd / 2 + 0.5 + rng.next() * 1.2;
        const lz = -D / 2 + BR + rng.range(-1.3, 1.3);
        const [wx, wz] = loc(fr, lx, lz);
        m.push().translate(lx, d.ground.heightAt(wx, wz) - gy + 0.08, lz).rotate(rng.range(-0.4, 0.4), rng.range(0, 3), 0);
        mbox(m, 0, 0, 0, rng.range(0.3, 0.7), 0.3, rng.range(0.25, 0.4), shade(STONE, 0.7 + rng.next() * 0.3));
        m.pop();
      }
    },
    gy,
  );
  const hh = (H + 1.5) / 2;
  const cy = (H - 1.5) / 2;
  solid(d, X, Z, S, gy, (-Wd / 2 + DOOR - 0.55) / 2, cy, -T / 2, (DOOR - 0.55 + Wd / 2) / 2, hh, T / 2);
  solid(d, X, Z, S, gy, (DOOR + 0.55 + Wd / 2) / 2, cy, -T / 2, (Wd / 2 - DOOR - 0.55) / 2, hh, T / 2);
  solid(d, X, Z, S, gy, 0, cy, -D + T / 2, Wd / 2, hh, T / 2);
  solid(d, X, Z, S, gy, Wd / 2 - T / 2, cy, -D / 2, T / 2, hh, D / 2);
  // west wall either side of the breach
  const b0 = -D / 2 + BR - 1.45;
  const b1 = -D / 2 + BR + 1.45;
  solid(d, X, Z, S, gy, -Wd / 2 + T / 2, cy, (-D + b0) / 2, T / 2, hh, (b0 + D) / 2);
  solid(d, X, Z, S, gy, -Wd / 2 + T / 2, cy, b1 / 2, T / 2, hh, -b1 / 2);
  // the bars, either side of the gate
  solid(d, X, Z, S, gy, (-Wd / 2 + 0.95) / 2, 1.2, -1.75, (0.95 + Wd / 2) / 2, 1.5, 0.05);
  solid(d, X, Z, S, gy, (1.9 + Wd / 2) / 2, 1.2, -1.75, (Wd / 2 - 1.9) / 2, 1.5, 0.05);
  keep.push({ x: X - 0.6, z: Z - D / 2, r: 0, hx: Wd / 2 + 1.6, hz: D / 2 + 0.8, yaw: 0 });
}

/** The bank: roofless, its east wall down, the safe blown and empty. */
function bank(d: Dresser, keep: KeepOut[]): void {
  const X = 191.25;
  const Z = 273.5;
  const Wd = 5.5;
  const D = 8;
  const gy = d.ground.heightAt(X, Z + 0.3);
  const fr = { x: X, z: Z, yaw: S };
  ruin(
    d,
    X,
    Z,
    S,
    {
      w: Wd,
      d: D,
      h: 4.3,
      wall: FADED.blue,
      trim: FADED.white,
      front: 1.7,
      frontStyle: 'stepped',
      cornice: [-1, 0.2],
      roof: { l: 0.16, r: 0, rafters: 0.45 },
      f: { doors: [{ u: 0, w: 1.5, h: 2.4, kind: 'open' }], wins: [{ u: -1.8, w: 0.9, h: 1.5, kind: 'boards' }, { u: 1.8, w: 0.9, h: 1.5 }], miss: 0.06, ragged: 0.5 },
      r: { gaps: [[-4, -0.9]], wins: [{ u: 1.8, w: 0.9, h: 1.4 }], miss: 0.1, ragged: 0.9 },
      l: { wins: [{ u: 1.2, w: 0.9, h: 1.4, kind: 'boards' }], miss: 0.06 },
      b: { miss: 0.04 },
      floor: 'dirt',
      sign: { text: 'Perdition Silver Bank', mode: 'fallen', u: -2.3, tilt: 0.35, bg: '#8f9aa3', ink: '#2c2f33' },
      solid: 'walls',
      seed: 52,
    },
    gy,
  );
  const hAt = (lx: number, lz: number) => {
    const [wx, wz] = loc(fr, lx, lz);
    return d.ground.heightAt(wx, wz) - gy;
  };
  const rng = new Rng(5252);
  d.place(
    X,
    Z,
    S,
    (m) => {
      // ---- the teller's counter and its cage, west half of the room
      const cz = -3.0;
      const cy = hAt(-1.3, cz);
      m.box(-1.35, cy + 0.5, cz, 2.6, 1.1, 0.6, shade(WEATHER, 0.9), 0);
      m.box(-1.35, cy + 1.08, cz, 2.8, 0.07, 0.76, SILVER, 0);
      for (let i = 0; i < 12; i++) {
        if (i === 4 || i === 5) continue; // the wicket
        m.cyl(-2.55 + i * 0.22, cy + 1.1, cy + 2.2 - 0.3 * hash1(i * 5), cz + 0.25, 0.016, 0.016, 3, 0xb89b68, 0.6);
      }
      m.box(-1.35, cy + 2.2, cz + 0.25, 2.6, 0.05, 0.05, 0xb89b68, 0.6);
      // ---- the safe in the back corner, its door on the floor in front of it
      const sx = -1.75;
      const sz = -D + 0.95;
      const sy = hAt(sx, sz) - 0.1;
      m.box(sx, sy + 0.85, sz, 1.3, 1.7, 1.1, 0x2e3236, 0.35);
      m.box(sx, sy + 0.9, sz + 0.5, 0.95, 1.3, 0.12, 0x0c0b0b, 0);
      m.box(sx, sy + 1.72, sz, 1.4, 0.08, 1.2, 0x23262a, 0.35);
      for (const yy of [0.55, 1.05]) m.box(sx, sy + yy, sz + 0.42, 0.95, 0.04, 0.3, 0x3a3f44, 0.3);
      m.push().translate(sx + 1.5, hAt(sx + 1.5, sz + 1.7) + 0.08, sz + 1.7).rotate(-1.48, 0.5, 0);
      m.box(0, 0.65, 0, 1.0, 1.35, 0.12, 0x2e3236, 0.35);
      m.cyl(0, 0.6, 0.72, 0.1, 0.16, 0.16, 8, 0xb89b68, 0.7);
      m.pop();
      // banknotes and ledgers on the floor
      for (let i = 0; i < 26; i++) {
        const lx = rng.range(-2.4, 2.4);
        const lz = rng.range(-D + 0.6, -0.5);
        const hy = hAt(lx, lz) + 0.03;
        m.push().translate(lx, hy, lz).rotate(0, rng.range(0, 3), 0);
        const c = rng.chance(0.3) ? 0x8fa58a : 0xd8ceb4;
        quad2(m, [-0.09, 0, -0.045], [0.09, 0, -0.045], [0.09, 0.015, 0.045], [-0.09, 0, 0.045], shade(c, 0.8 + rng.next() * 0.3));
        m.pop();
      }
      for (const [lx, lz, a] of [
        [1.5, -1.6, 0.4],
        [0.3, -4.3, 1.2],
      ] as const) {
        m.push().translate(lx, hAt(lx, lz) + 0.04, lz).rotate(0, a, 0);
        m.box(0, 0, 0, 0.34, 0.07, 0.44, 0x5a2e22, 0.1);
        m.box(0, 0.04, 0, 0.3, 0.02, 0.4, 0xd8ceb4, 0);
        m.pop();
      }
      // ---- the east wall where it fell: boards flat on the ground outside, studs still leaning
      for (let i = 0; i < 7; i++) {
        const lx = Wd / 2 + 0.5 + rng.next() * 2.0;
        const lz = -0.9 - rng.next() * 2.6;
        m.push().translate(lx, hAt(lx, lz) + 0.05, lz).rotate(rng.range(-0.08, 0.08), rng.range(1.2, 1.9), 0);
        m.box(0, 0, 0, 0.36, 0.04, rng.range(1.6, 3.2), shade(FADED.blue, 0.7 + rng.next() * 0.4), 0);
        m.pop();
      }
      trod(m, [Wd / 2, hAt(Wd / 2, -2.6), -2.6], [Wd / 2 + 0.9, 2.9, -2.9], 0.07, 0.07, TIMBER);
      trod(m, [Wd / 2, hAt(Wd / 2, -1.4), -1.4], [Wd / 2 - 0.3, 3.6, -1.2], 0.07, 0.07, TIMBER);
      // a stone stoop, sand drifted against the walls
      mbox(m, 0, -0.12, 0.45, 2.2, 0.4, 0.8, shade(STONE, 0.9));
      drift(m, 2.0, hAt(2, -5.5), -5.6, 1.3, 2.0, 0.45);
      drift(m, -2.2, hAt(-2.2, -0.9), -0.8, 1.0, 1.4, 0.3);
    },
    gy,
  );
  solid(d, X, Z, S, gy, -1.35, hAt(-1.3, -3) + 0.55, -3.0, 1.35, 0.6, 0.32);
  solid(d, X, Z, S, gy, -1.75, hAt(-1.75, -7) + 0.8, -D + 0.95, 0.68, 0.95, 0.58);
  keep.push({ x: X, z: Z - D / 2, r: 0, hx: Wd / 2 + 2.6, hz: D / 2 + 1.2, yaw: 0 });
}

/** The water tower that stood over the bank, down across the back of the lot. */
function fallenTower(d: Dresser, keep: KeepOut[]): void {
  const X = 196.9;
  const Z = 265.6;
  const gy = d.ground.heightAt(X, Z);
  const rng = new Rng(77);
  d.place(
    X,
    Z,
    0.25,
    (m) => {
      // the tank on its side, staves sprung where it hit
      const R = 1.7;
      const L = 3.3;
      m.push().translate(0, R - 0.35, 0).rotate(0, 0, Math.PI / 2);
      // (now local y runs along the tank's axis: world x)
      const N2 = 14;
      for (let i = 0; i < N2; i++) {
        if (i === 3 || i === 4 || i === 9) continue;
        const a0 = (i / N2) * Math.PI * 2;
        const a1 = ((i + 1) / N2) * Math.PI * 2;
        const c = shade(WEATHER, 0.8 + rng.next() * 0.4);
        const l0 = -L / 2 + (i % 5 === 0 ? 0.5 : 0);
        quad2(m, [Math.cos(a0) * R, l0, Math.sin(a0) * R], [Math.cos(a1) * R, l0, Math.sin(a1) * R], [Math.cos(a1) * R, L / 2, Math.sin(a1) * R], [Math.cos(a0) * R, L / 2, Math.sin(a0) * R], shade(c, 0.8), c);
      }
      m.cyl(0, -0.9, -0.82, 0, R + 0.04, R + 0.04, 14, RUST, 0.4);
      m.cyl(0, 0.75, 0.83, 0, R + 0.04, R + 0.04, 14, RUST, 0.4);
      // the bottom still in it, the dark inside
      m.cyl(0, L / 2 - 0.12, L / 2 - 0.04, 0, R - 0.03, R - 0.03, 14, shade(WEATHER, 0.7), 0);
      m.cyl(0, -L / 2 + 0.7, -L / 2 + 0.74, 0, R - 0.06, R - 0.06, 14, 0x15110f, 0);
      m.pop();
      // sprung staves on the ground
      for (let i = 0; i < 5; i++) {
        m.push().translate(rng.range(-1.6, 1.2), 0.05, 2.1 + rng.next() * 1.3).rotate(0, rng.range(-0.5, 0.5), rng.range(-0.1, 0.1));
        m.box(0, 0, 0, 3.2, 0.05, 0.3, shade(WEATHER, 0.8 + rng.next() * 0.4), 0);
        m.pop();
      }
      // the legs: two stumps still standing, the rest thrown down with their bracing
      trod(m, [3.3, -0.4, -1.6], [3.1, 2.6, -1.5], 0.14, 0.13, TIMBER);
      trod(m, [3.4, -0.4, 1.3], [3.6, 1.5, 1.4], 0.14, 0.13, TIMBER);
      trod(m, [3.2, 0.12, -1.2], [-1.8, 0.5, -2.4], 0.13, 0.12, shade(TIMBER, 0.9));
      trod(m, [3.5, 0.12, 1.0], [-1.2, 0.2, 2.3], 0.13, 0.12, shade(TIMBER, 0.8));
      trod(m, [2.2, 0.2, -1.8], [0.9, 0.25, 2.0], 0.05, 0.05, shade(TIMBER, 1.1));
      trod(m, [3.1, 2.4, -1.5], [2.1, 0.2, 0.6], 0.05, 0.05, shade(TIMBER, 1.1));
      // the platform, on edge against the tank
      m.push().translate(1.75, 1.2, 0.2).rotate(0, 0.1, 1.25);
      tbox(m, 0, 0, 0, 3.2, 0.16, 3.2, shade(TIMBER, 0.9));
      m.pop();
      drift(m, -0.4, 0, 1.9, 2.2, 1.0, 0.4);
    },
    gy,
  );
  solid(d, X, Z, 0.25, gy, 0, 1.4, 0, 1.75, 1.6, 1.6);
  keep.push({ x: X + 0.5, z: Z, r: 5 });
}

// ====================================================================== the gallows

/** A crow, perched: about a foot long, facing local +z. */
function crow(m: MeshBuilder, x: number, y: number, z: number, yaw: number, look = 0): void {
  const C: Col = 0x15141a;
  m.push().translate(x, y, z).rotate(0, yaw, 0);
  m.blob(0, 0.15, 0, 0.075, 0.085, 0.15, 5, 2, C, 0.25);
  m.push().translate(0, 0.25, 0.11).rotate(0, look, 0);
  m.blob(0, 0, 0, 0.05, 0.05, 0.06, 5, 2, C, 0.25);
  m.taper(0, -0.005, 0.085, 0.03, 0.03, 0.09, 0.2, 0.2, 0x2a2622, 0.4);
  m.pop();
  m.push().translate(0, 0.13, -0.14).rotate(0.5, 0, 0);
  m.box(0, 0, -0.07, 0.07, 0.02, 0.18, C, 0.2);
  m.pop();
  for (const sx of [-0.03, 0.03]) m.box(sx, 0.035, 0, 0.012, 0.08, 0.012, 0x2a2622, 0);
  m.pop();
}

/** A hangman's noose from (0, 0, 0) down: `len` of rope, the coil, the loop. */
function noose(m: MeshBuilder, len: number, turn: number): void {
  m.rod([0, 0.05, 0], [0, -len, 0], 0.045, 0.045, 5, ROPE, 0);
  m.cyl(0, -len - 0.04, -len + 0.34, 0, 0.09, 0.08, 6, shade(ROPE, 0.85), 0);
  m.push().translate(0, -len, 0).rotate(0, turn, 0);
  const K = 9;
  let prev: P3 | null = null;
  for (let k = 0; k <= K; k++) {
    const a = (k / K) * Math.PI * 2;
    const p: P3 = [0, -0.3 + Math.cos(a) * 0.3, Math.sin(a) * 0.19];
    if (prev) m.rod(prev, p, 0.043, 0.043, 5, shade(ROPE, 0.92), 0);
    prev = p;
  }
  m.pop();
}

/** Where the gallows stands: the deck's centre line, its root and tip, and (once built) its height. */
export const GALLOWS = { x: 172.5, z0: 287.4, z1: 299.8, deck: 125.2 };

/**
 * The Perdition gallows: thirteen steps up from the street, then a pier out
 * over the canyon with the beam along it, so the three traps open on a
 * hundred metres of air. Seen from the east end of the street it stands in
 * the setting sun.
 */
function gallows(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const X = GALLOWS.x;
  const Z0 = GALLOWS.z0;
  const L = GALLOWS.z1 - Z0;
  const HW = 2.1;
  const STEPS = 13;
  const DECK = g.heightAt(X, Z0 - STEPS * 0.34 + 0.2) + STEPS * 0.24 + 0.03;
  GALLOWS.deck = DECK;
  stairs(d, X, Z0, N, DECK, 1.8, STEPS);
  const TRAPS = [4.8, 7.4, 10.0];
  const TH = 0.62;
  const P0 = 3.2; // the frame's posts, along the pier
  const P1 = 11.6;
  const BEAM = 4.7;
  const gh = (lx: number, lz: number) => g.heightAt(X + lx, Z0 + lz) - DECK;
  d.place(
    X,
    Z0,
    0,
    (m) => {
      // ---- the deck: planks across two great stringers, cut round the traps
      const np = Math.round(L / 0.31);
      for (let k = 0; k < np; k++) {
        const z = (k + 0.5) * (L / np);
        const c = shade(mixCol(ASH, TIMBER, hash1(k * 3.3) * 0.6), 0.72 + 0.42 * hash1(k * 7.1 + 2));
        const over = 0.12 * hash1(k * 5.7);
        const trap = TRAPS.find((t) => Math.abs(z - t) < TH + 0.04);
        if (trap === undefined) m.box(0, -0.05, z, 2 * HW + over, 0.1, L / np - 0.025, c, 0);
        else for (const sx of [-1, 1]) m.box(sx * (HW + TH + 0.04) * 0.5, -0.05, z, HW - TH - 0.04 + over, 0.1, L / np - 0.025, c, 0);
      }
      for (const sx of [-1, 1]) tbox(m, sx * 1.55, -0.32, L / 2, 0.3, 0.44, L + 0.2, shade(TIMBER, 0.9));
      for (let z = 0.4; z < L; z += 1.6) tbox(m, 0, -0.2, z, 2 * HW - 0.2, 0.18, 0.16, shade(TIMBER, 0.75));
      // ---- the traps: two closed, the far one sprung and planked over
      TRAPS.forEach((t, i) => {
        tbox(m, 0, -0.13, t - TH - 0.06, 2 * TH + 0.3, 0.16, 0.14, TIMBER);
        tbox(m, 0, -0.13, t + TH + 0.06, 2 * TH + 0.3, 0.16, 0.14, TIMBER);
        if (i < 2) {
          for (const sx of [-1, 1]) {
            m.box(sx * (TH / 2 + 0.01), -0.06 - (i === 1 && sx > 0 ? 0.03 : 0), t, TH - 0.03, 0.08, 2 * TH - 0.03, shade(WEATHER, 0.62 + 0.1 * i), 0);
            for (const dz of [-0.4, 0.4]) m.box(sx * (TH - 0.12), -0.012, t + dz, 0.42, 0.02, 0.07, IRON, 0.4);
          }
          m.box(0, -0.005, t, 0.5, 0.03, 0.06, IRON, 0.5);
        } else {
          for (const sx of [-1, 1]) {
            m.push().translate(sx * TH, -0.1, t).rotate(0, 0, sx * 0.12);
            m.box(0, -TH / 2 - 0.03, 0, 0.07, TH, 2 * TH - 0.03, shade(WEATHER, 0.7), 0);
            m.pop();
          }
          for (const a of [0.5, -0.62]) {
            m.push().translate(0.05 * a, 0.03, t + a * 0.3).rotate(0, a, 0);
            m.box(0, 0, 0, 2.0, 0.045, 0.26, shade(BONE, 0.9), 0);
            m.pop();
          }
        }
      });
      // ---- rails: posts gone out of true, one top rail snapped and hanging
      for (const sx of [-1, 1]) {
        const n = 6;
        for (let i = 0; i <= n; i++) {
          const z = 0.15 + ((L - 0.3) * i) / n;
          const lean = (hash1(i * 9 + (sx > 0 ? 3 : 0)) - 0.5) * 0.18;
          trod(m, [sx * (HW - 0.08), -0.2, z], [sx * (HW - 0.08 + lean), 1.1, z + lean * 0.5], 0.055, 0.055, shade(TIMBER, 0.85 + 0.3 * hash1(i * 5)));
          if (i === n) continue;
          const z2 = 0.15 + ((L - 0.3) * (i + 1)) / n;
          const lean2 = (hash1((i + 1) * 9 + (sx > 0 ? 3 : 0)) - 0.5) * 0.18;
          const snapped = sx < 0 && i === 3;
          if (snapped) trod(m, [sx * (HW - 0.08 + lean), 1.06, z], [sx * (HW + 0.25), 0.1, z + 1.3], 0.04, 0.04, TIMBER);
          else trod(m, [sx * (HW - 0.08 + lean), 1.06, z], [sx * (HW - 0.08 + lean2), 1.06, z2], 0.045, 0.045, shade(TIMBER, 1.15));
          trod(m, [sx * (HW - 0.08 + lean * 0.5), 0.55, z], [sx * (HW - 0.08 + lean2 * 0.5), 0.55, z2], 0.035, 0.035, shade(TIMBER, 0.9));
        }
      }
      trod(m, [-HW + 0.08, 1.06, L - 0.15], [HW - 0.08, 1.06, L - 0.15], 0.045, 0.045, shade(TIMBER, 1.15));
      trod(m, [-HW + 0.08, 0.55, L - 0.15], [HW - 0.08, 0.55, L - 0.15], 0.035, 0.035, shade(TIMBER, 0.9));

      // ---- the frame: two posts, the beam, knee braces; the north post carried up for the bell
      const POSTC = shade(TIMBER, 0.7);
      m.box(0, (BEAM + 2.6) / 2 - 0.3, P0, 0.26, BEAM + 2.6 + 0.6, 0.26, POSTC, 0);
      m.box(0, BEAM / 2 - 0.3, P1, 0.26, BEAM + 0.6, 0.26, POSTC, 0);
      tbox(m, 0, BEAM + 0.16, (P0 + P1) / 2 + 0.1, 0.28, 0.32, P1 - P0 + 1.8, shade(TIMBER, 0.62));
      trod(m, [0, BEAM - 1.5, P0], [0, BEAM, P0 + 1.5], 0.09, 0.09, POSTC);
      trod(m, [0, BEAM - 1.5, P1], [0, BEAM, P1 - 1.5], 0.09, 0.09, POSTC);
      for (const sx of [-1, 1]) {
        trod(m, [sx * 1.3, 0, P0], [0, 1.9, P0], 0.07, 0.07, POSTC);
        trod(m, [sx * 1.3, 0, P1], [0, 1.9, P1], 0.07, 0.07, POSTC);
      }
      // iron straps where beam meets post
      for (const z of [P0, P1]) m.box(0, BEAM + 0.1, z, 0.32, 0.5, 0.08, IRON, 0.4);
      // ---- three nooses, the wind in the middle one
      const NOOSE: [number, number, number, number][] = [
        [1.75, 0.5, 0, 0.03],
        [1.95, -0.35, 0.1, -0.12],
        [1.6, 0.7, -0.03, 0.05],
      ];
      TRAPS.forEach((t, i) => {
        const [len, turn, rx, rz] = NOOSE[i]!;
        m.push().translate(0, BEAM, t).rotate(rx, 0, rz);
        noose(m, len, turn);
        m.pop();
        m.cyl(0, BEAM - 0.03, BEAM + 0.35, t, 0.05, 0.05, 6, shade(ROPE, 0.8), 0); // the hitch round the beam
      });
      // ---- the bell: the chapel's, slung off the north post over the head of the steps
      const BY = BEAM + 2.2;
      m.box(0, BY, P0 - 0.75, 0.2, 0.2, 1.9, POSTC, 0);
      trod(m, [0, BY - 1.3, P0], [0, BY - 0.05, P0 - 1.3], 0.07, 0.07, POSTC);
      m.box(0, BY + 0.5, P0, 0.5, 0.08, 0.5, shade(SHINGLE, 0.8), 0);
      const bz = P0 - 1.25;
      m.box(0, BY - 0.2, bz, 0.5, 0.12, 0.12, IRON, 0.4);
      const BR: Col = 0x9a7a3a;
      m.loft(
        [
          { p: [0, BY - 0.26, bz], rx: 0.1, rz: 0.1, col: shade(BR, 0.8), gloss: 0.5 },
          { p: [0, BY - 0.36, bz], rx: 0.2, rz: 0.2, col: BR, gloss: 0.6 },
          { p: [0, BY - 0.62, bz], rx: 0.25, rz: 0.25, col: shade(BR, 1.15), gloss: 0.6 },
          { p: [0, BY - 0.86, bz], rx: 0.36, rz: 0.36, col: BR, gloss: 0.6 },
          { p: [0, BY - 0.92, bz], rx: 0.39, rz: 0.39, col: shade(BR, 0.7), gloss: 0.5 },
        ],
        8,
        true,
        false,
      );
      m.rod([0, BY - 0.5, bz], [0.05, BY - 1.02, bz + 0.04], 0.03, 0.045, 4, IRON, 0.4);
      m.rod([0.05, BY - 1.02, bz + 0.04], [0.35, 1.5, bz + 0.5], 0.018, 0.018, 3, ROPE, 0);
      // ---- a corpse-light on the beam's north end
      const lz = P0 - 0.75;
      m.rod([0, BEAM, lz], [0, BEAM - 0.45, lz], 0.012, 0.012, 3, IRON, 0.4);
      m.box(0, BEAM - 0.47, lz, 0.2, 0.03, 0.2, IRON, 0.4);
      m.box(0, BEAM - 0.76, lz, 0.18, 0.03, 0.18, IRON, 0.4);
      m.box(0, BEAM - 0.62, lz, 0.13, 0.26, 0.13, GHOST, 0);
      d.lamps.push({ pos: m.xf(0, BEAM - 0.7, lz + 0.3), color: GHOST_LIGHT, radius: 13, flicker: 0.2 });
      // ---- the lever, in its iron quadrant by the first trap
      m.box(-1.45, 0.05, TRAPS[0]! - 0.9, 0.16, 0.1, 0.6, IRON, 0.4);
      m.rod([-1.45, 0.05, TRAPS[0]! - 0.9], [-1.45, 1.2, TRAPS[0]! - 1.25], 0.03, 0.025, 5, IRON, 0.5);
      m.blob(-1.45, 1.24, TRAPS[0]! - 1.26, 0.05, 0.07, 0.05, 5, 2, 0x5a2e22, 0.2);
      m.poly(
        [
          [-1.5, 0.1, TRAPS[0]! - 1.25],
          [-1.5, 0.5, TRAPS[0]! - 1.15],
          [-1.5, 0.55, TRAPS[0]! - 0.75],
          [-1.5, 0.1, TRAPS[0]! - 0.55],
        ],
        IRON,
        0.4,
        0,
        true,
      );
      // ---- crows
      crow(m, 0, BEAM + 0.32, 6.1, 1.4, 0.5);
      crow(m, 0, BEAM + 0.32, 8.7, -1.7, -0.6);
      crow(m, 0, BEAM + 0.32, 9.15, 1.2, 0.2);
      crow(m, 0, BEAM + 0.32, P1 + 0.7, 2.6, 0.7);
      crow(m, 0.05, BY + 0.54, P0, -0.6, 0.4);
      crow(m, HW - 0.1, 1.08, 6.7, 1.9, -0.4);

      // ---- what holds it up: short posts on the rim, tall legs on the bulge below, a fan of rakers to the tip
      const leg = (lx: number, lz: number, fx = lx, fz = lz): P3 | null => {
        const y = gh(fx, fz);
        if (y < -32 || y > -0.6) return null;
        trod(m, [lx, -0.3, lz], [fx, y - 1.4, fz], 0.16, 0.22, shade(TIMBER, 0.78 + 0.3 * hash1(Math.round(lx * 7 + lz * 13))));
        return [fx, y, fz];
      };
      for (const sx of [-1, 1]) {
        const y = gh(sx * 1.9, 0.5);
        tbox(m, sx * 1.9, (y - 0.3) / 2 - 0.4, 0.5, 0.22, -y + 0.5 + 0.8, 0.22, shade(TIMBER, 0.85));
        trod(m, [sx * 1.9, -0.4, 0.5], [sx * 0.9, y + 0.3, 0.5], 0.05, 0.05, shade(TIMBER, 0.8));
      }
      const feet: (P3 | null)[] = [leg(-1.75, 2.9, -1.6, 2.8), leg(1.75, 2.9, 1.9, 2.8), leg(1.75, 4.9, 2.1, 4.5)];
      const fw = feet[0];
      const fe = feet[2] ?? feet[1];
      const ties: [P3, P3][] = [];
      for (const [f, sx] of [
        [fw, -1],
        [fe, 1],
      ] as [P3 | null | undefined, number][]) {
        if (!f) continue;
        const base: P3 = [f[0], f[1] + 1.2, f[2]];
        for (const tz of [6.6, 9.3, L - 0.5]) {
          const tip: P3 = [sx * 1.55, -0.5, tz];
          trod(m, base, tip, 0.17, 0.13, shade(TIMBER, 0.72 + 0.3 * hash1(tz * 3 + sx)));
          for (const u of [0.45, 0.78]) {
            const q: P3 = [base[0] + (tip[0] - base[0]) * u, base[1] + (tip[1] - base[1]) * u, base[2] + (tip[2] - base[2]) * u];
            ties.push([q, [-q[0], q[1], q[2]]]);
          }
        }
      }
      // cross ties and a few diagonals between the two fans, the two legs
      if (fw && fe) {
        for (let i = 0; i < ties.length / 2; i++) {
          const a = ties[i]![0];
          const b = ties[i + ties.length / 2]![0];
          trod(m, a, b, 0.06, 0.06, shade(TIMBER, 0.95));
          if (i % 2 === 0 && i + 1 < ties.length / 2) trod(m, a, ties[i + 1 + ties.length / 2]![0], 0.045, 0.045, shade(TIMBER, 0.8));
        }
        const a = feet[0]!;
        const b = feet[1] ?? fe;
        for (let t = -1.2; t - 3 > Math.max(a[1], b[1]); t -= 4.4) {
          const t2 = Math.max(t - 4.4, Math.max(a[1], b[1]) + 1);
          trod(m, [-1.75, t2, 2.9], [1.75, t2, 2.9], 0.07, 0.07, shade(TIMBER, 0.95));
          trod(m, [-1.75, t, 2.9], [1.75, t2, 2.9], 0.055, 0.055, shade(TIMBER, 0.8));
          trod(m, [1.75, t, 2.9], [-1.75, t2, 2.9], 0.055, 0.055, shade(TIMBER, 0.8));
        }
      }
      // a raker that let go, hanging by its bolt
      trod(m, [-1.55, -0.5, 4.4], [-1.9, -5.2, 4.9], 0.13, 0.11, shade(TIMBER, 0.6));
    },
    DECK,
  );
  // the deck, its rails, the two posts
  d.solid(X, Z0, 0, DECK, 0, -0.15, L / 2, HW, 0.15, L / 2);
  for (const sx of [-1, 1]) d.solid(X, Z0, 0, DECK, sx * (HW - 0.06), 0.55, L / 2, 0.07, 0.6, L / 2);
  d.solid(X, Z0, 0, DECK, 0, 0.55, L - 0.1, HW, 0.6, 0.07);
  d.solid(X, Z0, 0, DECK, 0, 2.4, P0, 0.15, 2.4, 0.15);
  d.solid(X, Z0, 0, DECK, 0, 2.4, P1, 0.15, 2.4, 0.15);
  // the rim posts under the deck's root
  for (const sx of [-1, 1]) solid(d, X, Z0, 0, DECK, sx * 1.9, -2.2, 0.5, 0.13, 2.2, 0.13);

  // ---- the condemned man's cart, left where it stopped at the foot of the steps
  const CX = 175.6;
  const CZ = 281.3;
  const cy = g.heightAt(CX, CZ);
  d.place(
    CX,
    CZ,
    0.55,
    (m) => {
      for (const sx of [-1, 1]) {
        m.push().translate(sx * 0.82, 0.62, 0).rotate(0, 0, Math.PI / 2);
        m.cyl(0, -0.05, 0.05, 0, 0.64, 0.64, 12, shade(WEATHER, 0.7), 0);
        m.cyl(0, -0.1, 0.1, 0, 0.13, 0.13, 6, IRON, 0.4);
        m.pop();
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI;
          m.rod([sx * 0.89, 0.62 + Math.cos(a) * 0.58, Math.sin(a) * 0.58], [sx * 0.89, 0.62 - Math.cos(a) * 0.58, -Math.sin(a) * 0.58], 0.03, 0.03, 3, BONE, 0);
        }
      }
      m.rod([-0.9, 0.62, 0], [0.9, 0.62, 0], 0.05, 0.05, 5, IRON, 0.4);
      // the bed tips back onto its tail, the shafts in the air
      m.push().translate(0, 0.74, 0).rotate(0.2, 0, 0);
      for (let i = 0; i < 5; i++) m.box(-0.56 + i * 0.28, 0, 0, 0.26, 0.07, 2.3, shade(ASH, 0.7 + 0.4 * hash1(i * 3)), 0);
      for (const sx of [-1, 1]) {
        for (const z of [-1.05, -0.35, 0.35, 1.05]) m.box(sx * 0.7, 0.5, z, 0.07, 1.0, 0.07, WEATHER, 0);
        m.box(sx * 0.7, 0.95, 0, 0.06, 0.09, 2.3, shade(WEATHER, 1.1), 0);
        m.box(sx * 0.7, 0.5, 0, 0.05, 0.08, 2.3, shade(WEATHER, 0.9), 0);
        m.rod([sx * 0.62, 0, 1.1], [sx * 0.5, 0.05, 3.3], 0.045, 0.04, 4, WEATHER, 0);
      }
      m.box(0, 0.5, 1.12, 1.4, 1.0, 0.06, shade(WEATHER, 0.85), 0);
      // leg irons and their ball, left on the boards
      m.blob(0.25, 0.2, -0.5, 0.15, 0.15, 0.15, 6, 3, IRON, 0.5);
      m.rod([0.25, 0.1, -0.4], [-0.2, 0.06, 0.2], 0.02, 0.02, 3, IRON, 0.4);
      m.cyl(-0.25, 0.04, 0.09, 0.3, 0.08, 0.08, 6, IRON, 0.4);
      m.pop();
    },
    cy,
  );
  solid(d, CX, CZ, 0.55, cy, 0, 0.8, 0, 0.9, 0.8, 1.2);
  keep.push({ x: X + 1.6, z: 284.4, r: 0, hx: 4.6, hz: 4.6, yaw: 0 });
}

// ====================================================================== the bench trail

/**
 * The bench trail: the only way up to Perdition from the river. Two stair
 * towers against the north wall below the east end of the street: thirty
 * metres off the canyon floor to a shelf, a gangway, then seventy more to a
 * second gangway onto the bench.
 */
function benchTrail(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const ZF = 276.4; // the towers' south ends
  const YM = 50.0; // the shelf deck
  const LX = 230.6;
  const UX = 222.6;
  const WX = 209.4; // where the top gangway lands on the bench
  const ZG = ZF + 0.75;
  const YT = g.heightAt(WX, ZG) + 0.08;
  stairTower(d, LX, ZF, 0, { n: 10, yTop: YM, exit: 'left', lamps: [10] });
  stairTower(d, UX, ZF, 0, { n: 24, yBase: YM, yTop: YT, baseDeck: 'right', exit: 'left', tie: 'left', lamps: [8, 16, 24] });
  gangway(d, [LX - 2.3, YM, ZG], [UX + 2.3, YM, ZG]);
  gangway(d, [UX - 2.3, YT, ZG], [WX, YT, ZG]);
  d.place(
    UX,
    ZG,
    0,
    (m) => {
      // struts under the long gangway, raked into the wall
      for (const x of [-4.2, -7.0]) {
        for (const sz of [-0.62, 0.62]) {
          let drop = 2;
          while (drop < 16 && g.heightAt(UX + x - drop * 0.55, ZG + sz) < YT - drop) drop += 0.5;
          trod(m, [x, YT - 0.2, sz], [x - drop * 0.55 - 0.3, YT - drop - 0.3, sz], 0.09, 0.09, shade(TIMBER, 0.85));
        }
        tbox(m, x, YT - 0.24, 0, 0.14, 0.16, 1.7, TIMBER);
      }
      // a rope rail with rags from the gangway head up to the street, and the old town's warning
      const gy = g.heightAt(WX - 1.2, ZG - 1.4);
      m.rod([WX - UX - 1.2, gy - 0.4, -1.4], [WX - UX - 1.2, gy + 2.3, -1.4], 0.09, 0.07, 5, WEATHER, 0);
      m.push()
        .translate(WX - UX - 1.2, gy + 1.75, -1.4)
        .rotate(0, E, 0.05);
      m.box(0, 0, -0.03, 1.5, 0.46, 0.04, shade(ASH, 0.9), 0);
      d.sign(m, 'River Stair', 0, 0, 0.002, 1.44, 0.4, { bg: SIGN_BG, ink: SIGN_INK, border: SIGN_INK, sub: 'Mind the ninth flight' });
      m.pop();
      // a davit over the shelf gangway with a crate on its fall (how the squatters get their whiskey up)
      const dv = [UX + 2.3 - UX + 0.2, YM, -1.0] as P3;
      trod(m, [dv[0], YM, dv[2]], [dv[0], YM + 3.2, dv[2]], 0.09, 0.07, TIMBER);
      trod(m, [dv[0], YM + 3.1, dv[2]], [dv[0] + 1.9, YM + 3.5, dv[2] - 0.6], 0.07, 0.05, TIMBER);
      trod(m, [dv[0], YM + 1.6, dv[2]], [dv[0] + 1.2, YM + 3.36, dv[2] - 0.38], 0.04, 0.04, TIMBER);
      m.rod([dv[0] + 1.9, YM + 3.5, dv[2] - 0.6], [dv[0] + 1.9, YM - 9, dv[2] - 0.6], 0.014, 0.014, 3, ROPE, 0);
      m.box(dv[0] + 1.9, YM - 9.3, dv[2] - 0.6, 0.6, 0.6, 0.6, shade(WEATHER, 1.1), 0);
      for (const s of [-0.3, 0.3]) m.rod([dv[0] + 1.9, YM - 8.6, dv[2] - 0.6], [dv[0] + 1.9 + s, YM - 9.0, dv[2] - 0.6 + s], 0.01, 0.01, 3, ROPE, 0);
    },
    0,
  );
  solid(d, WX - 1.2, ZG - 1.4, 0, g.heightAt(WX - 1.2, ZG - 1.4), 0, 1.2, 0, 0.14, 1.2, 0.14);
  // ---- at the foot, by the line: the fingerpost, a lamp, what was carried this far and no farther
  const FX = 235.2;
  const FZ = 280.6;
  d.place(FX, FZ, 2.36, (m) => {
    m.rod([0, -0.5, 0], [0.08, 3.0, 0], 0.1, 0.08, 5, WEATHER, 0);
    for (let k = 0; k < 5; k++) m.blob(Math.cos(k * 1.3) * 0.3, 0.07, Math.sin(k * 1.3) * 0.3, 0.2, 0.15, 0.18, 5, 2, shade(STONE, 0.8 + 0.2 * hash1(k)), 0);
    m.push().translate(0.05, 2.2, 0.08).rotate(0, 0, -0.06);
    m.box(0, 0, -0.03, 1.9, 0.6, 0.04, shade(ASH, 0.9), 0);
    m.poly(
      [
        [0.95, 0.3, -0.03],
        [0.95, -0.3, -0.03],
        [1.3, 0, -0.03],
      ],
      shade(ASH, 0.85),
      0,
      0,
      true,
    );
    d.sign(m, 'Perdition', 0, 0, 0.002, 1.84, 0.54, { bg: SIGN_BG, ink: SIGN_INK, border: SIGN_INK, sub: '1 mile · No law' });
    m.pop();
    m.box(-0.3, 2.85, 0, 0.6, 0.05, 0.05, IRON, 0.4);
    // a lantern on the arm
    lanternBody(m, -0.55, 2.42, 0, true, 0.07);
    d.lamps.push({ pos: m.xf(-0.55, 2.42, 0), color: 0xffa040, radius: 12, flicker: 0.12 });
    // a steer skull nailed under the board
    m.blob(0.05, 1.62, 0.1, 0.14, 0.11, 0.12, 6, 2, 0xd8d0bc, 0);
    m.taper(0.05, 1.44, 0.13, 0.16, 0.26, 0.12, 0.5, 0.7, 0xcfc6b0, 0);
    for (const sx of [-1, 1]) m.rod([0.05 + sx * 0.1, 1.66, 0.1], [0.05 + sx * 0.44, 1.84, 0.08], 0.035, 0.012, 4, 0xbfb6a0, 0);
  });
  solid(d, FX, FZ, 0, g.heightAt(FX, FZ), 0, 1.4, 0, 0.14, 1.4, 0.14);
  d.place(234.2, 277.2, 0.4, (m) => {
    // planks and a keg left at the foot, a broken ladder against the leg
    for (let k = 0; k < 7; k++) m.box((hash1(k * 3.3) - 0.5) * 0.1, 0.04 + Math.floor(k / 3) * 0.06, (k % 3) * 0.27 - 0.27, 2.2 + (hash1(k) - 0.5) * 0.3, 0.05, 0.24, shade(WEATHER, 0.9 + 0.3 * hash1(k * 2.1)), 0);
    m.cyl(1.7, 0, 0.7, 0.6, 0.26, 0.26, 8, shade(TIMBER, 1.1), 0);
    m.cyl(1.7, 0.2, 0.26, 0.6, 0.275, 0.275, 8, IRON, 0.3);
    m.cyl(1.7, 0.5, 0.56, 0.6, 0.275, 0.275, 8, IRON, 0.3);
  });
  solid(d, 234.2, 277.2, 0.4, g.heightAt(234.2, 277.2), 0, 0.12, 0, 1.2, 0.14, 0.45);
  keep.push({ x: LX, z: ZF - 1.4, r: 0, hx: 3.2, hz: 5.2, yaw: 0 });
  keep.push({ x: UX, z: ZF - 1.4, r: 0, hx: 3.2, hz: 5.2, yaw: 0 });
  keep.push({ x: 226.6, z: ZG, r: 2.4 });
  keep.push({ x: 214, z: ZG, r: 0, hx: 6, hz: 1.4, yaw: 0 });
  keep.push({ x: FX, z: FZ, r: 1.5 });
}

// ====================================================================== the coach road and the street's leavings

/** A hanging lantern with its light (or a cold one). */
function hangLamp(d: Dresser, m: MeshBuilder, x: number, y: number, z: number, lit: boolean): void {
  lanternBody(m, x, y, z, lit, 0.05);
  if (lit) d.lamps.push({ pos: m.xf(x, y, z), color: 0xffa040, radius: 12, flicker: 0.12 });
}

/** A spoked wheel in the builder's y-z plane, centred on the origin. */
function spokeWheel(m: MeshBuilder, r: number, col: Col): void {
  const K = 10;
  for (let k = 0; k < K; k++) {
    const a0 = (k / K) * Math.PI * 2;
    const a1 = ((k + 1) / K) * Math.PI * 2;
    m.rod([0, Math.cos(a0) * r, Math.sin(a0) * r], [0, Math.cos(a1) * r, Math.sin(a1) * r], 0.04, 0.04, 4, col, 0);
    if (k % 2 === 0) m.rod([0, 0, 0], [0, Math.cos(a0) * r, Math.sin(a0) * r], 0.022, 0.022, 3, shade(col, 1.2), 0);
  }
  m.box(0, 0, 0, 0.16, 0.14, 0.14, IRON, 0.3);
}

/** A toe-pincher coffin standing on its foot at the origin, its lid toward +z. */
function coffin(m: MeshBuilder, col: Col, open = false): void {
  m.taper(0, 0.7, 0, 0.3, 1.4, 0.28, 1.95, 1, col, 0);
  m.taper(0, 1.62, 0, 0.585, 0.44, 0.28, 0.62, 1, shade(col, 0.95), 0);
  if (open) {
    m.taper(0, 0.72, 0.13, 0.24, 1.3, 0.03, 1.95, 1, 0x1c1714, 0);
    m.taper(0, 1.6, 0.13, 0.47, 0.36, 0.03, 0.62, 1, 0x1c1714, 0);
  } else {
    m.box(0, 1.0, 0.145, 0.035, 0.9, 0.012, shade(col, 0.6), 0);
    m.box(0, 1.25, 0.145, 0.3, 0.035, 0.012, shade(col, 0.6), 0);
  }
}

/** The coach road down the wall from the Draw's mouth: a rail on the drop side, lamps, and the coach that missed the bend. */
function coachRoad(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  const EDGE: [number, number][] = [
    [219.3, 227],
    [217.4, 231],
    [217.4, 235],
    [217.4, 237.4],
    [215.4, 239.4],
    [215.4, 243],
    [215.4, 247.4],
    [213.4, 250.6],
    [213.4, 253],
    [211.4, 255.4],
    [211.4, 259],
    [211.4, 263],
  ];
  const BROKEN = new Set([1, 6, 9]);
  for (let i = 0; i < EDGE.length; i++) {
    const [x, z] = EDGE[i]!;
    const y = g.heightAt(x, z);
    const nx = EDGE[i + 1];
    d.place(
      x,
      z,
      0,
      (m) => {
        const lean = (hash1(i * 3.7) - 0.5) * 0.14;
        m.rod([0, -0.6, 0], [lean, 1.15, lean * 0.5], 0.08, 0.065, 5, shade(WEATHER, 0.8 + 0.3 * hash1(i * 1.9)), 0);
        m.blob(0.2, 0.06, 0.15, 0.2, 0.14, 0.18, 5, 2, shade(BONE, 0.9), 0);
        if (!nx) return;
        const dx = nx[0] - x;
        const dz = nx[1] - z;
        const dy = g.heightAt(nx[0], nx[1]) - y;
        if (BROKEN.has(i)) {
          // the rails gone through: one hangs from its nail, one lies below
          m.rod([lean, 1.0, 0], [dx * 0.55, dy * 0.55 + 0.1, dz * 0.55], 0.04, 0.035, 4, shade(WEATHER, 0.9), 0);
          m.rod([dx * 0.3, dy * 0.3 + 0.05, dz * 0.3 + 0.2], [dx * 0.8, dy * 0.8 + 0.08, dz * 0.8 - 0.1], 0.04, 0.035, 4, shade(WEATHER, 0.75), 0);
          return;
        }
        for (const h of [0.55, 1.0]) m.rod([0, h, 0], [dx, dy + h, dz], 0.04, 0.035, 4, shade(WEATHER, 0.8 + 0.25 * hash1(i + h)), 0);
        // whitewashed kerb stones along the lip
        const n = Math.max(1, Math.round(Math.hypot(dx, dz) / 1.3));
        for (let k = 1; k < n; k++) m.blob((dx * k) / n + 0.25, (dy * k) / n + 0.07, (dz * k) / n, 0.2, 0.14, 0.17, 5, 2, shade(BONE, 0.8 + 0.25 * hash1(k * 3.1 + i)), 0);
      },
      y,
    );
    d.post(x, y - 0.2, z, 0.1, 1.4);
    if (nx && !BROKEN.has(i)) {
      const len = Math.hypot(nx[0] - x, nx[1] - z);
      const y1 = g.heightAt(nx[0], nx[1]);
      solid(d, (x + nx[0]) / 2, (z + nx[1]) / 2, Math.atan2(nx[0] - x, nx[1] - z), Math.min(y, y1), 0, 0.7 + Math.abs(y1 - y) / 2, 0, 0.05, 0.7 + Math.abs(y1 - y) / 2, len / 2);
    }
  }
  // lamp posts on the wall side: two still tended, one dead
  for (const [x, z, lit, yaw] of [
    [213.8, 234.8, true, E],
    [207.0, 261.4, true, 2.2],
    [213.4, 245.8, false, E],
  ] as [number, number, boolean, number][]) {
    d.place(x, z, yaw, (m) => {
      m.rod([0, -0.6, 0], [lit ? 0.04 : 0.3, 2.9, 0], 0.09, 0.07, 5, WEATHER, 0);
      m.push().translate(lit ? 0.04 : 0.3, 2.8, 0).rotate(0, 0, lit ? 0 : -0.12);
      m.box(0, 0, 0.32, 0.05, 0.05, 0.7, IRON, 0.4);
      m.rod([0, -0.5, 0.02], [0, -0.03, 0.4], 0.018, 0.018, 3, IRON, 0.4);
      hangLamp(d, m, 0, -0.4, 0.6, lit);
      m.pop();
      for (let k = 0; k < 4; k++) m.blob(Math.cos(k * 1.6) * 0.28, 0.07, Math.sin(k * 1.6) * 0.28, 0.2, 0.15, 0.18, 5, 2, shade(STONE, 0.8 + 0.2 * hash1(k + x)), 0);
    });
    d.post(x, g.heightAt(x, z) - 0.2, z, 0.11, 2.8);
  }
  // ---- the Brasscap coach, through the rail and hung up on the lip
  const CX = 216.7;
  const CZ = 233.1;
  const cy = g.heightAt(CX, CZ);
  d.place(
    CX,
    CZ,
    0.5,
    (m) => {
      m.push().translate(0, 0.62, 0).rotate(0.07, 0, -0.4);
      const RED = FADED.red;
      m.box(0, 0.55, 0, 1.3, 0.7, 2.3, shade(RED, 0.9), 0);
      m.taper(0, 0.14, 0, 1.0, 0.14, 1.9, 1.3, 1.2, shade(RED, 0.7), 0);
      m.box(0, 1.2, -0.05, 1.36, 0.62, 2.0, shade(FADED.ochre, 0.9), 0);
      m.box(0, 1.56, 0, 1.5, 0.08, 2.5, DARK, 0);
      for (const sx of [-1, 1]) {
        for (const wz of [-0.6, 0.05, 0.62]) m.box(sx * 0.685, 1.24, wz, 0.02, 0.4, wz === 0.05 ? 0.5 : 0.36, GLASS, 0.3);
        m.rod([sx * 0.7, 1.64, -1.15], [sx * 0.7, 1.74, 1.15], 0.015, 0.015, 3, IRON, 0.4);
        m.box(sx * 0.69, 0.75, 0.05, 0.02, 0.62, 0.56, shade(RED, 0.7), 0);
      }
      // the door on the road side swung open and hanging
      m.push().translate(-0.68, 0.9, 0.33).rotate(0, -1.1, 0);
      m.box(0, 0, -0.28, 0.03, 1.1, 0.56, shade(RED, 0.8), 0);
      m.pop();
      // the box seat and the boot
      m.box(0, 1.18, 1.3, 1.2, 0.08, 0.5, DARK, 0);
      m.box(0, 0.9, 1.5, 1.1, 0.5, 0.1, shade(RED, 0.75), 0);
      m.box(0, 0.6, -1.4, 1.2, 0.6, 0.5, shade(0x4a3a2e, 0.9), 0);
      // axles, three wheels, the pole
      for (const az of [-0.85, 0.95]) m.rod([-0.92, 0.0, az], [0.92, 0.0, az], 0.05, 0.05, 4, IRON, 0.3);
      for (const [sx, az, r] of [
        [1, -0.85, 0.62],
        [-1, -0.85, 0.62],
        [1, 0.95, 0.5],
      ] as [number, number, number][]) {
        m.push().translate(sx * 0.9, 0, az);
        spokeWheel(m, r, 0x5a3a2a);
        m.pop();
      }
      m.rod([0, 0.05, 1.1], [0.25, -0.35, 3.6], 0.05, 0.04, 4, WEATHER, 0);
      m.pop();
      // the fourth wheel flat on the road, a trunk burst open, the mail
      m.push().translate(-2.2, 0.08, 1.5).rotate(0, 0.3, Math.PI / 2 - 0.08);
      spokeWheel(m, 0.5, 0x5a3a2a);
      m.pop();
      m.push().translate(-1.9, 0, -1.3).rotate(0, 0.7, 0);
      m.box(0, 0.2, 0, 0.8, 0.4, 0.5, 0x4a3a2e, 0);
      m.box(0, 0.5, -0.3, 0.8, 0.5, 0.05, shade(0x4a3a2e, 0.8), 0);
      m.box(0.1, 0.42, 0.02, 0.5, 0.06, 0.3, FADED.white, 0);
      m.pop();
      for (let k = 0; k < 9; k++) m.box(-1.4 - hash1(k * 3.1) * 2.2, 0.02, -0.6 + (hash1(k * 5.7) - 0.5) * 3.4, 0.18, 0.005, 0.12, shade(FADED.white, 0.85 + 0.2 * hash1(k)), 0);
      crow(m, 0.1, 2.05, -0.6, 2.4, 0.5);
    },
    cy,
  );
  solid(d, CX, CZ, 0.5, cy, 0.1, 1.0, 0, 1.0, 1.0, 1.5);
  keep.push({ x: CX - 0.8, z: CZ, r: 3 });
  // ---- a rockfall off the wall where the road widens, a way trodden round it
  const RX = 203.6;
  const RZ = 259.4;
  d.place(RX, RZ, 0, (m) => {
    const rng = new Rng(4411);
    for (let k = 0; k < 13; k++) {
      const r = 0.35 + rng.next() * (k < 4 ? 0.9 : 0.4);
      const a = rng.next() * Math.PI * 2;
      const q = k < 4 ? rng.next() * 0.8 : 0.8 + rng.next() * 1.9;
      m.blob(Math.cos(a) * q, r * 0.45, Math.sin(a) * q * 0.8, r, r * 0.75, r * 0.9, 5, 3, shade(k % 3 ? STONE : SAND, 0.7 + 0.3 * rng.next()), 0);
    }
    m.rod([-0.8, 0.3, 0.9], [1.5, 0.9, 1.5], 0.045, 0.04, 4, WEATHER, 0); // a rail post it took with it
  });
  d.post(RX, g.heightAt(RX, RZ), RZ, 1.5, 1.2);
  keep.push({ x: RX, z: RZ, r: 3.2 });
}

/** What was left in the street, and who lives in it now. */
/**
 * The street's south lip where no building stands over it: a post and rail the
 * town put up when it still buried its own. Sagged, not gone: the lower rail
 * holds everywhere, so a roll in a fight stops at it and not a hundred metres down.
 */
function rimRail(d: Dresser): void {
  const g = d.ground;
  const RUNS: { pts: [number, number][]; sag: number[] }[] = [
    // west of the Last Drop, behind the chapel's side of the street
    { pts: [[147.0, 279.0], [149.6, 281.0], [152.6, 281.1], [155.4, 283.0], [158.6, 283.1]], sag: [1] },
    // between the gallows pier and the Grand Hotel
    { pts: [[175.3, 287.3], [178.4, 289.0], [181.6, 289.2], [184.8, 289.2], [187.8, 289.0], [189.3, 287.5]], sag: [2] },
  ];
  RUNS.forEach((run, r) => {
    for (let i = 0; i < run.pts.length; i++) {
      const [x, z] = run.pts[i]!;
      const y = g.heightAt(x, z);
      const nx = run.pts[i + 1];
      const k = r * 17 + i;
      d.place(
        x,
        z,
        0,
        (m) => {
          const lean = (hash1(k * 3.7 + 0.4) - 0.5) * 0.16;
          m.rod([0, -0.6, 0], [lean, 1.15, lean * 0.6], 0.08, 0.065, 5, shade(WEATHER, 0.78 + 0.3 * hash1(k * 1.9)), 0);
          m.blob(0.18, 0.06, -0.14, 0.2, 0.14, 0.18, 5, 2, shade(BONE, 0.88), 0);
          if (!nx) return;
          const dx = nx[0] - x;
          const dz = nx[1] - z;
          const dy = g.heightAt(nx[0], nx[1]) - y;
          m.rod([0, 0.55, 0], [dx, dy + 0.55, dz], 0.04, 0.035, 4, shade(WEATHER, 0.8 + 0.25 * hash1(k + 0.55)), 0);
          if (run.sag.includes(i)) {
            // the top rail let go at the far post: it hangs from this one, its end in the dust
            m.rod([lean, 1.0, 0], [dx * 0.62, dy * 0.62 + 0.12, dz * 0.62 - 0.25], 0.04, 0.035, 4, shade(WEATHER, 0.9), 0);
          } else {
            m.rod([0, 1.0, 0], [dx, dy + 1.0, dz], 0.04, 0.035, 4, shade(WEATHER, 0.8 + 0.25 * hash1(k + 1)), 0);
          }
          // whitewashed kerb stones on the street side
          const n = Math.max(1, Math.round(Math.hypot(dx, dz) / 1.4));
          for (let j = 1; j < n; j++) m.blob((dx * j) / n, (dy * j) / n + 0.07, (dz * j) / n - 0.26, 0.2, 0.14, 0.17, 5, 2, shade(BONE, 0.8 + 0.25 * hash1(j * 3.1 + k)), 0);
        },
        y,
      );
      d.post(x, y - 0.2, z, 0.1, 1.4);
      if (nx) {
        const len = Math.hypot(nx[0] - x, nx[1] - z);
        const y1 = g.heightAt(nx[0], nx[1]);
        solid(d, (x + nx[0]) / 2, (z + nx[1]) / 2, Math.atan2(nx[0] - x, nx[1] - z), Math.min(y, y1), 0, 0.7 + Math.abs(y1 - y) / 2, 0, 0.05, 0.7 + Math.abs(y1 - y) / 2, len / 2);
      }
    }
  });
}

function leavings(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  // ---- the squatters' camp between the chapel and the assay office
  d.place(166, 278, 0, (m) => {
    campfire(d, m, 0, 0);
    // a coffee pot on a flat stone, a skillet, a spit
    m.cyl(0.62, 0.06, 0.3, 0.2, 0.1, 0.075, 6, 0x3a3e44, 0.6);
    m.cyl(-0.5, 0.05, 0.08, -0.5, 0.17, 0.17, 7, IRON, 0.5);
    for (const sx of [-0.75, 0.75]) m.rod([sx, 0, -0.1], [sx * 0.93, 0.75, -0.05], 0.025, 0.02, 4, WEATHER, 0);
    m.rod([-0.74, 0.72, -0.05], [0.74, 0.72, -0.05], 0.014, 0.014, 3, IRON, 0.4);
    // bedrolls, saddlebags, rifles stacked
    for (const [bx, bz, yaw, col] of [
      [-1.9, -1.1, 0.4, 0x7a3a2c],
      [1.8, 1.5, -0.7, 0x4f6478],
      [-1.2, 1.9, 1.3, 0x6a6a4c],
    ] as [number, number, number, number][]) {
      m.push().translate(bx, 0, bz).rotate(0, yaw, 0);
      m.box(0, 0.035, 0, 0.75, 0.07, 1.8, shade(col, 0.8), 0);
      m.rod([-0.36, 0.15, -0.8], [0.36, 0.15, -0.8], 0.14, 0.14, 6, col, 0);
      m.pop();
    }
    for (let k = 0; k < 3; k++) m.rod([-1.4 + Math.cos(k * 2.1) * 0.3, 0, 0.9 + Math.sin(k * 2.1) * 0.3], [-1.4, 1.2, 0.9], 0.02, 0.016, 4, k ? 0x3a2c22 : IRON, 0.3);
    m.box(1.4, 0.2, -1.0, 0.6, 0.4, 0.45, shade(WEATHER, 1.15), 0);
    for (let k = 0; k < 4; k++) m.cyl(1.2 + (k % 2) * 0.3, 0.4, 0.66, -1.1 + Math.floor(k / 2) * 0.2, 0.04, 0.03, 5, k % 2 ? 0x4a5a3a : 0x6a4a2a, 0.7);
    // a tarp off the assay office's deck
    m.poly(
      [
        [-1.6, 1.9, -2.6],
        [0.4, 1.95, -2.7],
        [0.5, 0.5, -1.2],
        [-1.7, 0.45, -1.3],
      ],
      0x8a7c62,
      0,
      0,
      true,
    );
    for (const sx of [-1.6, 0.4]) m.rod([sx, 0, -2.65], [sx, 1.95, -2.65], 0.03, 0.03, 4, WEATHER, 0);
  });
  keep.push({ x: 166, z: 278, r: 2.8 });

  // ---- coffins: two against the undertaker's front, one on trestles out in the street
  const uy = g.heightAt(173.9, 277.6) - 0.24;
  d.place(
    173.9,
    276.0,
    S,
    (m) => {
      for (const [u, open, col] of [
        [-0.98, false, 0x5c4630],
        [0.98, true, 0x6e5a40],
      ] as [number, boolean, number][]) {
        m.push().translate(u, 0.34, 0.3).rotate(-0.13, 0, u * 0.03);
        coffin(m, col, open);
        m.pop();
      }
      // a child's one, unsold, on the porch boards
      m.push().translate(2.1, 0.5, 1.0).rotate(Math.PI / 2, 0.3, 0).scale(0.55, 0.55, 0.55);
      coffin(m, 0x7a6850);
      m.pop();
    },
    uy,
  );
  d.place(175.2, 279.8, 0.35, (m) => {
    for (const sz of [-0.55, 0.55]) {
      m.box(0, 0.5, sz, 0.8, 0.06, 0.08, WEATHER, 0);
      for (const sx of [-0.34, 0.34]) m.rod([sx, 0.5, sz], [sx * 1.25, 0, sz], 0.03, 0.03, 4, WEATHER, 0);
    }
    m.push().translate(0, 0.68, -0.95).rotate(Math.PI / 2, 0, 0);
    coffin(m, 0x5c4630, true);
    m.pop();
    // its lid slid off against the trestle
    m.push().translate(0.75, 0.02, -0.9).rotate(Math.PI / 2 - 0.5, 0, 0.3);
    m.taper(0, 0.7, 0, 0.3, 1.4, 0.03, 1.95, 1, 0x6e5a40, 0);
    m.pop();
  });
  solid(d, 175.2, 279.8, 0.35, g.heightAt(175.2, 279.8), 0, 0.4, 0, 0.4, 0.42, 1.0);

  // ---- the board of the wanted, on the south side where the hanged could read it
  const WX = 184.6;
  const WZ = 284.9;
  d.place(WX, WZ, N, (m) => {
    for (const sx of [-1.5, 0, 1.5]) m.rod([sx, -0.5, -0.06], [sx + (sx ? 0 : 0.03), 2.5, -0.06], 0.07, 0.06, 5, WEATHER, 0);
    for (let k = 0; k < 9; k++) m.box(-1.36 + k * 0.34, 1.4 + (hash1(k * 3.1) - 0.5) * 0.08, 0, 0.32, 1.7 + (hash1(k * 5.3) - 0.5) * 0.2, 0.035, shade(k % 3 ? ASH : SILVER, 0.75 + 0.3 * hash1(k * 1.7)), 0);
    m.taper(0, 2.36, 0, 3.3, 0.08, 0.3, 0.9, 1, DARK, 0);
    d.sign(m, 'Wanted', 0, 2.02, 0.022, 1.7, 0.42, { bg: '#cbbf9f', ink: '#5a1c16', border: '#463a30', sub: 'Dead · Or dead' });
    // the bills: paper, a dark head on each, most of them torn
    const rng = new Rng(977);
    for (let k = 0; k < 11; k++) {
      const px = -1.25 + (k % 6) * 0.5 + (rng.next() - 0.5) * 0.1;
      const py = k < 6 ? 1.42 : 0.86;
      const torn = rng.next() < 0.4;
      m.push()
        .translate(px, py + (rng.next() - 0.5) * 0.08, 0.022)
        .rotate(0, 0, (rng.next() - 0.5) * 0.22);
      m.box(0, torn ? 0.08 : 0, 0, 0.36, torn ? 0.32 : 0.48, 0.006, shade(0xcbbf9f, 0.75 + 0.25 * rng.next()), 0);
      m.box(0, 0.09, 0.004, 0.16, 0.18, 0.004, shade(0x463a30, 0.8 + 0.4 * rng.next()), 0);
      if (!torn) for (const ly of [-0.1, -0.16]) m.box(0, ly, 0.004, 0.26, 0.022, 0.004, 0x463a30, 0);
      m.pop();
    }
    // a knife through one of them
    m.rod([0.9, 1.46, 0.02], [0.96, 1.5, 0.26], 0.012, 0.02, 4, IRON, 0.7);
  });
  solid(d, WX, WZ, N, g.heightAt(WX, WZ), 0, 1.25, 0, 1.6, 1.25, 0.08);

  // ---- the town well, dry: the windlass down, a plank across the mouth
  const DX = 188.6;
  const DZ = 279.5;
  d.place(DX, DZ, 0.3, (m) => {
    for (let c = 0; c < 2; c++) {
      for (let k = 0; k < 9; k++) {
        if (c === 1 && (k === 3 || k === 4)) continue; // the coping knocked off
        const a = (k / 9) * Math.PI * 2 + c * 0.35;
        m.taper(Math.cos(a) * 0.82, 0.2 + c * 0.38, Math.sin(a) * 0.82, 0.5, 0.36, 0.36, 0.92, 0.92, shade(STONE, 0.7 + 0.3 * hash1(k * 3.3 + c)), 0);
      }
    }
    m.cyl(0, 0.02, 0.06, 0, 0.66, 0.66, 9, 0x14110f, 0);
    m.box(0.1, 0.8, -0.15, 0.3, 0.05, 2.0, shade(WEATHER, 1.1), 0);
    for (const sx of [-1, 1]) m.rod([sx * 0.95, -0.3, 0], [sx * 0.95 + (sx > 0 ? 0.5 : 0), sx > 0 ? 1.5 : 2.3, sx > 0 ? 0.4 : 0], 0.07, 0.06, 5, WEATHER, 0);
    // the roller and its crank lying where they fell, the bucket staved in
    m.rod([-0.9, 0.12, 1.3], [0.9, 0.2, 1.7], 0.09, 0.09, 6, shade(WEATHER, 0.9), 0);
    m.rod([0.9, 0.2, 1.7], [1.15, 0.45, 1.75], 0.02, 0.02, 4, IRON, 0.4);
    m.push().translate(-1.5, 0.16, 0.6).rotate(0, 0.4, 1.35);
    m.cyl(0, -0.17, 0.17, 0, 0.17, 0.14, 7, shade(WEATHER, 1.05), 0);
    m.pop();
    m.rod([-0.3, 0.83, 0.3], [-1.3, 0.05, 1.2], 0.014, 0.014, 3, ROPE, 0);
  });
  d.post(DX, g.heightAt(DX, DZ), DZ, 1.05, 0.9);
  keep.push({ x: DX, z: DZ, r: 2.2 });

  // ---- a freight wagon down on one axle at the foot of the coach road
  const BX = 200.6;
  const BZ = 272.4;
  d.place(BX, BZ, 1.25, (m) => {
    m.push().translate(0, -0.12, 0).rotate(0, 0, 0.2);
    wagon(m, 0, 0, 0);
    m.pop();
    m.push().translate(1.7, 0.08, 0.9).rotate(0, 0.5, Math.PI / 2 - 0.1);
    spokeWheel(m, 0.55, 0x5a3a2a);
    m.pop();
    for (let k = 0; k < 3; k++) m.box(-1.5 - k * 0.5, 0.2, -1.0 + (hash1(k) - 0.5) * 0.8, 0.5, 0.4, 0.45, shade(WEATHER, 0.9 + 0.3 * hash1(k * 3)), 0);
  });
  solid(d, BX, BZ, 1.25, g.heightAt(BX, BZ), 0, 0.6, 0, 0.9, 0.6, 1.8);
  keep.push({ x: BX, z: BZ, r: 2.8 });

  // ---- tumbleweed, fetched up wherever the wind left it
  for (const [x, z, r] of [
    [171.2, 281.6, 0.42],
    [181.3, 278.2, 0.5],
    [190.4, 283.3, 0.36],
    [198.4, 280.6, 0.46],
    [177.4, 273.2, 0.38],
    [205.6, 269.4, 0.5],
    [158.6, 281.8, 0.4],
  ] as [number, number, number][]) {
    d.place(x, z, hash1(x) * 6, (m) => {
      const rng = new Rng(Math.round(x * 17 + z));
      m.blob(0, r * 0.85, 0, r, r * 0.82, r * 0.92, 6, 3, shade(0x8a7350, 0.8 + 0.3 * rng.next()), 0);
      for (let k = 0; k < 14; k++) {
        const a = rng.next() * Math.PI * 2;
        const e = (rng.next() - 0.3) * 1.4;
        const q: P3 = [Math.cos(a) * Math.cos(e) * r * 1.2, r * 0.85 + Math.sin(e) * r * 1.15, Math.sin(a) * Math.cos(e) * r * 1.2];
        m.rod([q[0] * 0.3, r * 0.85 + (q[1] - r * 0.85) * 0.3, q[2] * 0.3], q, 0.012, 0.006, 3, shade(0x6f5a3c, 0.8 + 0.4 * rng.next()), 0);
      }
    });
  }

  // ---- the old river stair off the east end: five steps and then air
  const SX = 208.5;
  const SZ = 278.3;
  const sy = g.heightAt(SX, SZ - 0.4);
  d.place(
    SX,
    SZ,
    0,
    (m) => {
      for (let k = 0; k < 5; k++) {
        m.push()
          .translate((hash1(k * 3.1) - 0.5) * 0.08, -0.1 - k * 0.24, 0.35 + k * 0.36)
          .rotate((hash1(k * 5.3) - 0.5) * 0.08 + k * 0.03, 0, (hash1(k * 7.7) - 0.5) * 0.08);
        m.box(0, 0, 0, 1.6 - (k === 4 ? 0.7 : 0), 0.07, 0.34, shade(WEATHER, 0.75 + 0.35 * hash1(k * 2.3)), 0);
        m.pop();
      }
      for (const sx of [-1, 1]) {
        trod(m, [sx * 0.78, -0.05, 0.1], [sx * 0.78, -1.9 - sx * 0.5, 2.6 + sx * 0.6], 0.07, 0.05, TIMBER);
        m.rod([sx * 0.85, -0.5, -0.05], [sx * 0.85, 1.15, -0.05], 0.07, 0.06, 5, WEATHER, 0);
      }
      // barred with two boards and a rag
      m.rod([-0.85, 0.3, -0.02], [0.85, 1.0, -0.02], 0.045, 0.045, 4, shade(ASH, 0.9), 0);
      m.rod([-0.85, 1.0, 0.0], [0.85, 0.35, 0.0], 0.045, 0.045, 4, shade(ASH, 1.0), 0);
      m.poly(
        [
          [0, 0.7, 0.03],
          [0.2, 0.68, 0.03],
          [0.14, 0.3, 0.1],
        ],
        FADED.red,
        0,
        0,
        true,
      );
      // what is left of the rest, on the ledge below
      const by = g.heightAt(SX + 0.4, SZ + 3.4) - sy;
      const rng = new Rng(31337);
      for (let k = 0; k < 9; k++) {
        const x0 = (rng.next() - 0.5) * 2.6;
        const z0 = 2.6 + rng.next() * 2.2;
        const a = rng.next() * Math.PI;
        const l = 0.6 + rng.next() * 1.0;
        trod(m, [x0 - Math.cos(a) * l, by + 0.06 + rng.next() * 0.3, z0 - Math.sin(a) * l * 0.5], [x0 + Math.cos(a) * l, by + 0.06 + rng.next() * 0.5, z0 + Math.sin(a) * l * 0.5], 0.05, 0.05, shade(k % 2 ? WEATHER : TIMBER, 0.7 + 0.4 * rng.next()));
      }
    },
    sy,
  );
  solid(d, SX, SZ, 0, sy, 0, 0.6, -0.02, 0.95, 0.65, 0.07);

  // ---- inside the Last Drop: the bar, the piano, a game nobody finished
  const LX = 164.9;
  const LZ = 284.5;
  const ly = g.heightAt(LX, LZ - 2.0) - 0.24;
  const FL = 0.34;
  d.place(
    LX,
    LZ,
    N,
    (m) => {
      // the bar down the west side, its rail, the back shelf and what is left on it
      tbox(m, 3.1, FL + 0.52, -3.6, 0.6, 1.04, 4.4, shade(TIMBER, 0.9));
      m.box(3.05, FL + 1.07, -3.6, 0.8, 0.06, 4.6, shade(FADED.ochre, 0.7), 0.3);
      m.rod([2.72, FL + 0.2, -5.7], [2.72, FL + 0.2, -1.5], 0.022, 0.022, 4, 0x8a6a2a, 0.7);
      m.box(4.18, FL + 1.6, -3.6, 0.22, 0.05, 4.0, WEATHER, 0);
      m.box(4.18, FL + 2.05, -3.6, 0.22, 0.05, 4.0, WEATHER, 0);
      const rng = new Rng(8086);
      for (let k = 0; k < 13; k++) {
        const z = -5.4 + rng.next() * 3.6;
        const sh = rng.next() < 0.5 ? 1.63 : 2.08;
        m.cyl(4.16, FL + sh, FL + sh + 0.2 + rng.next() * 0.08, z, 0.04, 0.035, 5, [0x4a5a3a, 0x6a4a2a, 0x8a9a9a][k % 3]!, 0.7);
      }
      m.box(4.3, FL + 2.75, -3.6, 0.04, 0.9, 1.6, GLASS, 0.6); // the mirror, cracked black
      // the upright against the back wall, lid up, the stool on its side
      m.push().translate(-2.3, FL, -6.45).rotate(0, 0.06, 0);
      m.box(0, 0.62, 0, 1.5, 1.24, 0.5, shade(0x3a2a22, 1.0), 0.25);
      m.box(0, 0.72, 0.36, 1.4, 0.07, 0.26, shade(0x3a2a22, 0.9), 0.25);
      m.box(0, 0.765, 0.38, 1.26, 0.02, 0.2, FADED.white, 0.4);
      for (let k = 0; k < 11; k++) if (k % 7 !== 2 && k % 7 !== 6) m.box(-0.58 + k * 0.116, 0.78, 0.33, 0.05, 0.02, 0.11, 0x1c1714, 0.4);
      for (const sx of [-0.68, 0.68]) m.box(sx, 0.36, 0.34, 0.07, 0.7, 0.07, 0x3a2a22, 0.2);
      m.push().translate(0, 1.24, -0.2).rotate(-0.5, 0, 0);
      m.box(0, 0, 0.25, 1.5, 0.04, 0.5, 0x3a2a22, 0.25);
      m.pop();
      m.box(0.2, 1.04, 0.24, 0.5, 0.36, 0.02, FADED.white, 0); // the sheet music still up
      m.pop();
      m.push().translate(-1.3, FL + 0.2, -5.5).rotate(0, 0.5, Math.PI / 2);
      m.cyl(0, -0.25, 0.25, 0, 0.17, 0.17, 7, 0x3a2a22, 0.2);
      m.pop();
      // one table standing with the hand still on it, one thrown over
      m.cyl(-1.4, FL + 0.7, FL + 0.75, -2.7, 0.55, 0.55, 9, shade(WEATHER, 1.1), 0);
      m.cyl(-1.4, FL, FL + 0.7, -2.7, 0.07, 0.1, 5, TIMBER, 0);
      for (let k = 0; k < 6; k++) m.box(-1.4 + Math.cos(k * 1.1) * 0.3, FL + 0.756, -2.7 + Math.sin(k * 1.1) * 0.3, 0.06, 0.004, 0.09, FADED.white, 0);
      m.cyl(-1.15, FL + 0.75, FL + 0.99, -2.5, 0.04, 0.035, 5, 0x6a4a2a, 0.7);
      m.push().translate(0.7, FL + 0.5, -4.9).rotate(0, 0.3, 1.45);
      m.cyl(0, 0.2, 0.25, 0, 0.55, 0.55, 9, shade(WEATHER, 1.0), 0);
      m.cyl(0, -0.5, 0.2, 0, 0.07, 0.1, 5, TIMBER, 0);
      m.pop();
      for (const [cx, cz, yaw, down] of [
        [-2.2, -2.4, 1.3, false],
        [-0.9, -3.5, -2.6, false],
        [1.3, -3.9, 0.4, true],
      ] as [number, number, number, boolean][]) {
        m.push().translate(cx, FL, cz).rotate(down ? 1.5 : 0, yaw, 0);
        m.box(0, 0.44, 0, 0.4, 0.04, 0.4, WEATHER, 0);
        for (const sx of [-0.17, 0.17]) for (const sz of [-0.17, 0.17]) tbox(m, sx, sz < 0 ? 0.5 : 0.22, sz, 0.04, sz < 0 ? 1.0 : 0.44, 0.04, TIMBER);
        m.box(0, 0.86, -0.17, 0.38, 0.2, 0.03, WEATHER, 0);
        m.pop();
      }
      // the wheel of lamps hanging by one chain
      m.push().translate(-0.2, FL + 2.9, -3.6).rotate(0.3, 0, 0.22);
      for (let k = 0; k < 10; k++) {
        const a0 = (k / 10) * Math.PI * 2;
        const a1 = ((k + 1) / 10) * Math.PI * 2;
        trod(m, [Math.cos(a0) * 0.8, 0, Math.sin(a0) * 0.8], [Math.cos(a1) * 0.8, 0, Math.sin(a1) * 0.8], 0.04, 0.04, TIMBER);
        if (k % 2) m.rod([0, 0, 0], [Math.cos(a0) * 0.8, 0, Math.sin(a0) * 0.8], 0.02, 0.02, 3, TIMBER, 0);
        if (k % 3 === 0) m.cyl(Math.cos(a0) * 0.8, 0.02, 0.14, Math.sin(a0) * 0.8, 0.035, 0.03, 5, FADED.white, 0);
      }
      m.rod([0.6, 0, 0], [0.1, 1.2, 0.2], 0.012, 0.012, 3, IRON, 0.4);
      m.pop();
    },
    ly,
  );
  solid(d, LX, LZ, N, ly, 3.1, FL + 0.55, -3.6, 0.36, 0.55, 2.25);
  solid(d, LX, LZ, N, ly, -2.3, FL + 0.62, -6.45, 0.78, 0.62, 0.34);
}

export function buildPerdition(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  benchTrail(d, keep);
  coachRoad(d, keep);
  rimRail(d);
  leavings(d, keep);

  // ------------------------------------------------ north side, backs to the cliff, west to east
  chapel(d, keep);
  // the assay office: a boarded shack the squatters have backed their camp against
  ruin(
    d,
    168.6,
    274.2,
    S,
    {
      w: 4.6,
      d: 4.0,
      h: 3.0,
      wall: BONE,
      trim: WEATHER,
      front: 1.25,
      frontStyle: 'square',
      cornice: [-0.5, 1],
      roof: { l: 0.9, r: 0.55, rafters: 0.9 },
      f: { doors: [{ u: -0.7, kind: 'boarded' }], wins: [{ u: 1.2, w: 0.9, h: 1.1, kind: 'boards' }], miss: 0.04 },
      l: { miss: 0.12 },
      r: { miss: 0.08 },
      deck: 1.3,
      deckMiss: 0.25,
      sign: { text: 'Assay Office', mode: 'front', tilt: -0.07 },
      seed: 61,
    },
    g.heightAt(168.6, 275.5) - 0.2,
  );
  keep.push({ x: 168.6, z: 272.8, r: 0, hx: 3.2, hz: 3.6, yaw: 0 });
  // the undertaker's: the one business that never wanted for trade, and the one roof still whole
  ruin(
    d,
    173.9,
    276.0,
    S,
    {
      w: 5.4,
      d: 5.8,
      h: 3.6,
      wall: WEATHER,
      trim: DARK,
      front: 1.8,
      frontStyle: 'stepped',
      roof: { l: 1, r: 0.9, rafters: 1 },
      f: { doors: [{ u: 0, kind: 'shut' }], wins: [{ u: -1.75, w: 1.0, h: 1.4, kind: 'glass' }, { u: 1.75, w: 1.0, h: 1.4, kind: 'glow' }], miss: 0 },
      l: { wins: [{ u: 0.5, kind: 'glass' }] },
      r: { wins: [{ u: -0.5, kind: 'boards' }], miss: 0.04 },
      porch: { depth: 1.6, cover: 0.8, lean: 0.05 },
      sign: { text: 'Undertaker', mode: 'front', sub: 'A. Crane · Coffins made to measure', bg: '#3a3430', ink: '#b9ad98' },
      seed: 63,
    },
    g.heightAt(173.9, 277.6) - 0.24,
  );
  keep.push({ x: 173.9, z: 273.9, r: 0, hx: 3.6, hz: 4.6, yaw: 0 });
  jail(d, keep);
  bank(d, keep);
  fallenTower(d, keep);
  gallows(d, keep);

  // ------------------------------------------------ south side, out over the drop on stilts
  // The Last Drop saloon
  {
    const X = 164.9;
    const Z = 284.5;
    const y = g.heightAt(X, Z - 2.0) - 0.24;
    ruin(
      d,
      X,
      Z,
      N,
      {
        w: 8.8,
        d: 7,
        h: 4.2,
        wall: FADED.red,
        trim: FADED.ochre,
        front: 2.2,
        frontStyle: 'stepped',
        cornice: [-1, 0.45],
        roof: { l: 0.25, r: 0.8, rafters: 0.8 },
        f: { doors: [{ u: 0, kind: 'batwing' }], wins: [{ u: -2.7, w: 1.4, h: 1.5 }, { u: 2.7, w: 1.4, h: 1.5, kind: 'boards' }], miss: 0.05, ragged: 0.25 },
        l: { wins: [{ u: 0.5, w: 1.1 }], miss: 0.1 },
        r: { wins: [{ u: -0.5, w: 1.1, kind: 'shutter' }], miss: 0.08 },
        b: { wins: [{ u: -2.4, w: 1.2, h: 1.5 }, { u: 2.4, w: 1.2, h: 1.5 }], miss: 0.03 },
        porch: { depth: 2.0, cover: 0.5, lean: 0.12, drop: 1, h: 3.4 },
        floor: 'planks',
        floorMiss: 0.07,
        skirt: 0.5,
        footing: 2.6,
        sign: { text: 'The Last Drop', mode: 'hang', sub: 'Saloon · Whiskey · Faro', u: -2.8, w: 2.8, tilt: 0.6, bg: '#7a4a3c', ink: '#e6d8b4' },
        solid: 'walls',
        seed: 71,
      },
      y,
    );
    stilts(d, X, Z, N, y + 0.34 - 0.5, [-4.2, -1.4, 1.4, 4.2], [-2.6, -4.6, -6.8]);
    keep.push({ x: X, z: Z + 2.4, r: 0, hx: 5.4, hz: 6.4, yaw: 0 });
  }
  // the Grand Hotel
  {
    const X = 194.75;
    const Z = 284.6;
    const y = g.heightAt(X, Z - 1.8) - 0.24;
    ruin(
      d,
      X,
      Z,
      N,
      {
        w: 8.5,
        d: 7.4,
        h: 6.5,
        wall: FADED.green,
        trim: FADED.white,
        front: 1.6,
        frontStyle: 'stepped',
        roof: { l: 0.85, r: 0.5, rafters: 0.9 },
        f: {
          doors: [{ u: 0, w: 1.6, kind: 'boarded' }],
          wins: [
            { u: -2.7, w: 1.2, h: 1.4, kind: 'boards' },
            { u: 2.7, w: 1.2, h: 1.4, kind: 'boards' },
            { u: -2.9, y: 4.8, kind: 'shutter' },
            { u: 0, y: 4.8, w: 1.0, h: 1.9 },
            { u: 2.9, y: 4.8, kind: 'glow' },
          ],
          miss: 0.03,
        },
        l: { wins: [{ u: 0, kind: 'boards' }, { u: -1.6, y: 4.8 }, { u: 1.6, y: 4.8, kind: 'glass' }], miss: 0.06 },
        r: { wins: [{ u: 0, kind: 'boards' }, { u: -1.6, y: 4.8, kind: 'shutter' }, { u: 1.6, y: 4.8 }], miss: 0.06 },
        b: { wins: [{ u: -2.4, y: 4.8 }, { u: 0, y: 4.8, kind: 'glass' }, { u: 2.4, y: 4.8 }, { u: -2.4 }, { u: 2.4, kind: 'boards' }], miss: 0.03 },
        porch: { depth: 1.8, cover: 0.65, lean: 0.07, balcony: true },
        skirt: 0.9,
        footing: 1.4,
        sign: { text: 'Grand Hotel', mode: 'front', sub: 'Perdition · Rooms by the night or the week', tilt: 0.05, bg: '#8a927f', ink: '#2f3329' },
        seed: 81,
      },
      y,
    );
    stilts(d, X, Z, N, y + 0.34 - 0.9, [-4.05, -1.35, 1.35, 4.05], [-1.2, -3.4, -5.4, -7.2]);
    keep.push({ x: X, z: Z + 2.6, r: 0, hx: 5.2, hz: 6.4, yaw: 0 });
  }
  // the livery, square across the foot of the coach road
  {
    const X = 203.05;
    const Z = 276.8;
    const y = g.heightAt(X, Z - 0.6) - 0.26;
    ruin(
      d,
      X,
      Z,
      N,
      {
        w: 6.5,
        d: 6,
        h: 4.4,
        wall: ASH,
        trim: WEATHER,
        pitch: 0.3,
        roof: { l: 0.75, r: 0.4, rafters: 0.85, col: 0x8a7468, gloss: 0.3 },
        f: { doors: [{ u: 0, kind: 'barn' }], wins: [{ u: 0, y: 4.75, w: 1.2, h: 1.1 }], miss: 0.08 },
        l: { wins: [{ u: 0.4, w: 0.9, h: 0.9 }], miss: 0.16 },
        r: { miss: 0.14 },
        b: { wins: [{ u: 1.2, w: 1.4, h: 1.2 }], miss: 0.08 },
        floor: 'planks',
        floorMiss: 0.08,
        skirt: 0.5,
        footing: 1.6,
        sign: { text: 'Livery', mode: 'hang', u: 1.9, w: 2.6, tilt: 0.5 },
        solid: 'walls',
        seed: 91,
      },
      y,
    );
    stilts(d, X, Z, N, y + 0.34 - 0.5, [-3.1, 0, 3.1], [-1.6, -3.6, -5.8]);
    keep.push({ x: X, z: Z + 2.4, r: 0, hx: 4.2, hz: 5, yaw: 0 });
  }
}

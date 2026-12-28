// Perdition: the ghost town on the bench, its gallows, the coach road down.
//
// The bench is a tilted shelf halfway down the north wall (y 121–125), sixteen
// metres deep: the north row of buildings backs onto the cliff, the south row
// stands half out over the drop on stilts. The sun sets down the street, so the
// gallows pier is on the south rim where the arriving rider sees it in the sun.
import { fieldStone } from '../props/nature.ts';
import { baulk, mbox, plate, quad, slab, tbox, trod } from '../props/joinery.ts';
import { levelOf } from '../props/packs.ts';
import { GHOST, lapped, mound, oldDeck, oldLeaf, oldPorch, oldRoof, oldWindow } from './derelict.ts';
import type { Hole } from './derelict.ts';
import { casing, drift as banked } from './facade.ts';
import type { Near } from './facade.ts';
import type { MeshBuilder } from '../../chars/build.ts';
import { mixCol, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { Rng, hash1 } from '../../core/noise.ts';
import type { Dresser } from '../dress.ts';
import type { KeepOut } from '../scatter.ts';
import { campfire, lanternBody, made, wagon } from '../props/town.ts';
import { ashlar, bedding, boot, chain, chalkTally, tautChain } from './used.ts';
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

/** A low mound of blown sand, the red of the street (the pale SAND stood out on it as if painted). */
const drift = (m: MeshBuilder, x: number, y: number, z: number, rx: number, rz: number, h: number, yaw = 0): void => mound(m, x, y, z, rx, rz, h, yaw, 0x9a5634);

// ====================================================================== carpentry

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
  m.grainPush(1, 0, 1, 0);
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
      const col0 = shade(col1, 0.49);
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
  m.grainPop();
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

function doorSize(dr: Door): [number, number] {
  const kind = dr.kind ?? 'open';
  return [dr.w ?? (kind === 'barn' ? 3.0 : kind === 'batwing' ? 1.5 : 1.05), dr.h ?? (kind === 'barn' ? 3.1 : 2.2)];
}

function doorDress(m: MeshBuilder, rng: Rng, dr: Door, fl: number, wall: Col, trim: Col): void {
  const kind = dr.kind ?? 'open';
  const [w, h] = doorSize(dr);
  casing(m, { x0: dr.u - w / 2, x1: dr.u + w / 2, y0: fl, y1: fl + h }, shade(mixCol(trim, ASH, 0.35), 0.9), -0.12, shade(trim, 0.26), 'sawn', false);
  tbox(m, dr.u, fl + 0.02, -0.02, w, 0.05, 0.24, shade(ASH, 0.7));
  const plank = (x: number, y: number, z: number, len: number, wide: number, tilt: number, c: Col): void => {
    m.push().translate(x, y, z).rotate(0, 0, tilt);
    tbox(m, 0, 0, 0, len, wide, 0.035, c);
    m.pop();
  };
  if (kind === 'shut' || kind === 'boarded') {
    m.push().translate(dr.u - w / 2, fl + 0.03, -0.05);
    oldLeaf(m, w, h - 0.03, shade(wall, 0.62));
    m.pop();
    if (kind === 'boarded') for (const a of [0.5, -0.42, 0.08]) plank(dr.u, fl + h * (0.5 + a * 0.5), 0.085 + 0.012 * a, w + 0.5, 0.17, a, shade(ASH, 0.66 + rng.next() * 0.35));
  } else if (kind === 'hang') {
    // off its top hinge, swung out and sagging
    m.push().translate(dr.u - w / 2, fl - 0.03, 0.08).rotate(0, -1.15, 0).rotate(0, 0, -0.09);
    oldLeaf(m, w - 0.06, h - 0.06, shade(wall, 0.7));
    m.pop();
  } else if (kind === 'batwing') {
    m.push().translate(dr.u - w / 2, fl + 0.62, 0.0).rotate(0, -0.7, 0).rotate(0, 0, -0.2);
    const c = shade(wall, 0.72);
    for (const bx of [0.04, w * 0.46 - 0.04]) tbox(m, bx, 0.42, 0, 0.08, 0.88, 0.045, c);
    for (const by of [0.04, 0.42, 0.8]) tbox(m, w * 0.23, by, 0, w * 0.46 - 0.16, 0.08, 0.04, c);
    for (let i = 0; i < 7; i++) if (i !== 4) plank(w * 0.23, 0.13 + i * 0.1 - (i > 2 ? 0.02 : 0), 0, w * 0.46 - 0.16, 0.05, 0.02 * (i % 3), shade(c, 0.7));
    m.pop();
  } else if (kind === 'barn') {
    // one leaf hangs wide, the other lies where it fell
    const bleaf = () => {
      const c = shade(wall, 0.8);
      const n = 6;
      for (let i = 0; i < n; i++) tbox(m, ((i + 0.5) * w) / 2 / n, h / 2, 0, w / 2 / n - 0.012, h * (0.93 + 0.04 * hash1(i * 7)), 0.03, shade(c, 0.82 + 0.3 * hash1(i * 3 + 1)));
      for (const by of [h * 0.08, h * 0.5, h * 0.92]) tbox(m, w / 4, by, 0.035, w / 2, 0.14, 0.035, trim);
      for (const [a, b] of [[0.08, 0.5], [0.5, 0.92]] as const) baulk(m, [0.08, h * a, 0.04], [w / 2 - 0.08, h * b, 0.04], 0.12, 0.03, shade(trim, 0.94), { caps: 0, seed: a, up: [0, 0, 1] });
    };
    m.push().translate(dr.u - w / 2, fl - 0.04, 0.08).rotate(0, -1.9, 0).rotate(0, 0, -0.05);
    bleaf();
    m.pop();
    m.push().translate(dr.u + w / 2 + 0.3, 0.2, 1.4).rotate(-1.44, 0.3, 0);
    bleaf();
    m.pop();
  }
}

interface FaceOpt {
  upright?: boolean;
  top?: (u: number) => number;
  breaks?: number[];
}

/** One wall, in its own frame (along x, outside toward +z). Returns the spans a body can pass through. */
function wallFace(m: MeshBuilder, rng: Rng, len: number, y0: number, h: number, fl: number, wall: Col, trim: Col, ws: WallSpec, near: Near, o: FaceOpt): [number, number][] {
  const holes: Hole[] = [];
  const pass: [number, number][] = [];
  const wins = (ws.wins ?? []).map((wn) => ({ u: wn.u, y: wn.y ?? fl + 1.55, w: wn.w ?? 1.0, h: wn.h ?? 1.3, kind: wn.kind ?? 'open' }));
  for (const q of wins) holes.push({ a: q.u - q.w / 2, b: q.u + q.w / 2, y0: q.y - q.h / 2, y1: q.y + q.h / 2 });
  for (const dr of ws.doors ?? []) {
    const kind = dr.kind ?? 'open';
    const [w, dh] = doorSize(dr);
    holes.push({ a: dr.u - w / 2, b: dr.u + w / 2, y0: y0 - 0.01, y1: fl + dh });
    if (kind !== 'shut' && kind !== 'boarded') pass.push([dr.u - w / 2, dr.u + w / 2]);
  }
  for (const g of ws.gaps ?? []) pass.push(g);
  const col = ws.col ?? wall;
  if (o.upright) planks(m, rng, -len / 2, len / 2, y0, h, col, { miss: ws.miss, ragged: ws.ragged, holes, gaps: ws.gaps, top: o.top });
  else lapped(m, rng, -len / 2, len / 2, y0, h, col, { miss: ws.miss, ragged: ws.ragged, holes, gaps: ws.gaps, top: o.top, breaks: o.breaks }, near);
  for (const q of wins) {
    if (q.kind === 'boards' && levelOf('dead_sash', 0) && made(m, 'dead_sash', q.u, q.y - q.h / 2, 0, 0, [q.w, q.h / 1.3, 1])) continue;
    oldWindow(m, rng, q.u, q.y, q.w, q.h, q.kind, trim, near);
  }
  for (const dr of ws.doors ?? []) doorDress(m, rng, dr, fl, col, trim);
  return pass;
}

/** How high a porch's beam stands over its deck. */
const porchY = (s: { h: number; porch?: { h?: number } }): number => s.porch?.h ?? (s.h > 5 ? 3.25 : Math.min(3.0, s.h - 0.5));

interface RuinSpec {
  /** Boards set upright, a shack's or a barn's, not lapped. */
  upright?: boolean;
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
      const near: Near = (dist, fn) => d.far(dist, fn);
      // ---- foundation and floor
      if (!dirt) {
        const sk = s.skirt ?? 1.3;
        tbox(m, 0, fl - 0.08 - sk / 2, -dep / 2, w + 0.1, sk, dep + 0.1, s.skirtCol ?? shade(DARK, 0.85));
        if (s.footing) tbox(m, 0, fl - 1.6, -s.footing / 2, w + 0.06, 3.0, s.footing, shade(DARK, 0.75));
        const nb = Math.round(dep / 0.5);
        m.grainPush(1, 1, 0, 0);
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
        m.grainPop();
      }
      if (deck > 0) oldDeck(m, rng, w, deck, fl, s.deckMiss ?? 0.09);
      // ---- walls
      const face = (len: number, head: number, wall: Col, ws: WallSpec, topOf?: (u: number) => number, breaks?: number[]) =>
        wallFace(m, rng, len, y0, head, fl, wall, s.trim, ws, near, { upright: s.upright, top: topOf, breaks });
      pass.f = face(w, top, s.wall, s.f ?? {}, frontTop, s.frontStyle === 'stepped' && s.front ? [-w * 0.24, w * 0.24] : [0]);
      m.push().translate(0, 0, -dep).rotate(0, Math.PI, 0);
      pass.b = face(w, h, shade(s.wall, 0.9), s.b ?? {}, hasRoof ? gable : undefined, [0]);
      m.pop();
      m.push().translate(w / 2, 0, -dep / 2).rotate(0, Math.PI / 2, 0);
      pass.r = face(dep, h, shade(s.wall, 0.94), s.r ?? {});
      m.pop();
      m.push().translate(-w / 2, 0, -dep / 2).rotate(0, -Math.PI / 2, 0);
      pass.l = face(dep, h, shade(s.wall, 0.94), s.l ?? {});
      m.pop();
      // corner boards and wall plates (where the wall under them still stands)
      const gone = (ws: WallSpec | undefined, u: number) => (ws?.gaps ?? []).some((g) => u > g[0] - 0.3 && u < g[1] + 0.3);
      const stile = shade(mixCol(s.trim, ASH, 0.35), 0.92);
      const corner = (sx: number, z0: number, sz: number, to: number): void =>
        baulk(m, [sx * (w / 2), y0, z0], [sx * (w / 2), to, z0], 0.17, 0.17, stile, { seed: sx + z0 + sz, caps: 2, arris: true, k0: 0.62, k1: 1 });
      if (!gone(s.f, -w / 2) && !gone(s.l, dep / 2)) corner(-1, 0, 1, top);
      if (!gone(s.f, w / 2) && !gone(s.r, -dep / 2)) corner(1, 0, 1, top);
      if (!gone(s.b, w / 2) && !gone(s.l, -dep / 2)) corner(-1, -dep, -1, h);
      if (!gone(s.b, -w / 2) && !gone(s.r, dep / 2)) corner(1, -dep, -1, h);
      if (!s.l?.gaps && !s.l?.ragged) tbox(m, -w / 2, h, -dep / 2, 0.16, 0.14, dep, shade(s.trim, 0.8));
      if (!s.r?.gaps && !s.r?.ragged) tbox(m, w / 2, h, -dep / 2, 0.16, 0.14, dep, shade(s.trim, 0.8));
      if (s.front) {
        const [ca, cb] = s.cornice ?? [-1, 1];
        // a length of cornice from xa to xb: the crown board, the bed moulding under it, blocks to carry them
        const crown = (xa: number, xb: number, y1: number): void => {
          tbox(m, (xa + xb) / 2, y1 + 0.1, 0.09, xb - xa, 0.07, 0.4, stile);
          tbox(m, (xa + xb) / 2, y1 + 0.02, 0.07, xb - xa - 0.06, 0.1, 0.28, shade(stile, 0.86));
          tbox(m, (xa + xb) / 2, y1 - 0.26, 0.05, xb - xa - 0.12, 0.05, 0.08, shade(stile, 0.9));
          const n = Math.max(2, Math.round((xb - xa) / 0.62));
          near(60, () => {
            for (let i = 0; i <= n; i++) if (hash1((s.seed ?? 1) * 3 + i * 7) > 0.16) tbox(m, xa + 0.12 + ((xb - xa - 0.24) * i) / n, y1 - 0.12, 0.11, 0.08, 0.2, 0.14, shade(stile, 0.95));
          });
        };
        if (cb > ca && s.frontStyle !== 'peak') {
          const W = w + 0.36;
          const step = w * 0.24;
          if (s.frontStyle === 'stepped') {
            // (it breaks round the step, and goes over it)
            if (ca * W < -2 * step) crown((ca * W) / 2, Math.min((cb * W) / 2, -step), top);
            if (cb * W > 2 * step) crown(Math.max((ca * W) / 2, step), (cb * W) / 2, top);
            crown(-step - 0.15, step + 0.15, top + 0.7);
            for (const sx of [-1, 1]) tbox(m, sx * step, top + 0.35, 0.02, 0.14, 0.72, 0.12, stile);
          } else crown((ca * W) / 2, (cb * W) / 2, top);
        }
        // what holds the false front up from behind
        for (const sx of [-0.32, 0, 0.32]) baulk(m, [sx * w, top - 0.3, -0.1], [sx * w, h + (ridge - h) * 0.4, -1.7], 0.07, 0.12, shade(TIMBER, 0.8), { seed: sx });
      }
      if (s.roof) {
        const rf = s.roof;
        oldRoof(m, rng, { w, d: dep, h, ridge, front: !!s.front, l: rf.l, r: rf.r, rafters: rf.rafters ?? 0.85, col: rf.col ?? SHINGLE, gloss: rf.gloss ?? 0, seed: s.seed ?? 1, ...(s.solid === 'walls' ? { floor: fl } : {}) }, near);
      }
      if (s.porch) {
        const p = s.porch;
        oldPorch(m, rng, { w, depth: p.depth, fl, y: porchY(s) + fl, cover: p.cover, lean: p.lean ?? 0.08, drop: p.drop ?? 0, balcony: !!p.balcony, upper: h - 0.05, trim: s.trim, seed: s.seed ?? 1 }, near);
      }
      // what the wind has banked against the foot of it
      if (!s.footing || deck > 0) {
        const lie = (lx: number, lz: number): number => {
          const [wx, wz] = loc({ x, z, yaw }, lx, lz);
          return d.ground.heightAt(wx, wz) - gy;
        };
        banked(m, -w / 2 - 0.6, deck, w / 2 + 0.6, deck, lie, s.seed ?? 1, 0.17);
      }

      // ---- the sign: faded on the front, swinging by one chain, or face up in the dust
      if (s.sign) {
        const sg = s.sign;
        const sw = sg.w ?? Math.min(w * 0.82, Math.max(3.0, sg.text.length * 0.4));
        const sh = sw / 4;
        const st = { bg: sg.bg ?? SIGN_BG, ink: sg.ink ?? SIGN_INK, border: sg.ink ?? SIGN_INK, sub: sg.sub };
        const board = () => {
          tbox(m, 0, 0, -0.04, sw + 0.14, sh + 0.14, 0.06, shade(WEATHER, 0.8));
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
            tbox(m, hx + sw / 2, hy + 0.08, hz, sw + 0.5, 0.12, 0.12, s.trim);
          }
          // One sound chain, one broken off short. A few links still
          // hang from the far corner of the weathered board.
          const links = (x: number, y: number, z: number, n: number) => {
            for (let i = 0; i < n; i++) {
              m.push().translate(x, y - i * 0.097, z).rotate(0, i % 2 ? 1.16 : 0, 0);
              for (const side of [-1, 1]) {
                m.rod([0, 0, 0], [side * 0.042, -0.06, 0], 0.014, 0.014, 3, IRON, 0.42);
                m.rod([side * 0.042, -0.06, 0], [0, -0.12, 0], 0.014, 0.014, 3, IRON, 0.42);
              }
              m.pop();
            }
          };
          links(hx, hy, hz, 3);
          links(hx + sw, hy, hz, 2);
          m.push().translate(hx, hy - 0.3, hz).rotate(0, 0.14, -(sg.tilt ?? 0.5));
          m.translate(sw / 2, -sh / 2, 0);
          board();
          for (const s of [-1, 1]) tbox(m, 0, s * (sh / 2 + 0.037), 0.014, sw + 0.19, 0.069, 0.059, TIMBER);
          m.translate(sw / 2, -sh / 2, 0).rotate(0, 0, sg.tilt ?? 0.5);
          links(0, 0, 0, 3);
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
        const depth = t * rng.range(0.9, 1.08);
        const rock = mixCol(shade(col, 0.66 + rng.next() * 0.52), 0x8a4a30, 0.42 * Math.max(0, 1 - (ya - y0) / 1.4));
        mbox(m, (a + b) / 2, yc, 0, b - a, yb - ya, depth, rock);
        // (up to a hand over the eye each face is dressed: a drawn edge, a rough middle, the break across it)
        if (ya > -0.6 && ya < 2.4 && b - a > 0.2) ashlar(m, (a + b) / 2, yc, 0, b - a - 0.012, yb - ya - 0.012, depth + 0.012, rock, r * 7.3 + a * 3.1 + len, 'Zz', false);
        else if (ya > -0.6 && b - a > 0.12) {
          const f = depth / 2 + 0.003;
          quad(m, [a, ya, f], [b, ya, f], [b - 0.02, ya + 0.028, f], [a + 0.04, ya + 0.052, f], shade(rock, 0.32));
          quad(m, [a, ya, f], [a + 0.028, ya + 0.04, f], [a + 0.017, yb - 0.038, f], [a, yb, f], shade(rock, 0.49));
        }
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
  const D = 6.96; // (at 7 its back wall stood 3 cm into the space round the spawn at 152.2, 275.2)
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
      // The stoop keeps its open doorway. A second, smaller gable
      // shelters it, with a pointed light over the lintel.
      for (const s of [-1, 1]) {
        baulk(m, [s * 3.27,H-0.16,0.13],[0,ridge+0.03,0.13],0.19,0.18,TIMBER,{up:[0,0,1]});
        baulk(m, [s * 1.19,2.72,0.32],[0,3.58,0.32],0.14,0.72,WEATHER,{up:[0,0,1]});
        baulk(m, [s * 1.22,2.72,0.704],[0,3.6,0.704],0.15,0.09,BONE,{up:[0,0,1]});
        tbox(m,s*0.89,1.54,0.32,0.167,2.4,0.17,TIMBER);
        tbox(m,s*0.89,2.71,0.32,0.24,0.14,0.62,SILVER);
        tbox(m,s*0.89,0.54,0.32,0.245,0.4,0.245,WEATHER);
        baulk(m,[s*0.45,4.83,0.1],[0,5.35,0.1],0.103,0.107,TIMBER,{up:[0,0,1]});
        tbox(m,s*0.445,4.42,0.095,0.089,0.88,0.095,TIMBER);
        tbox(m,s*2.11,2.06,0.066,0.72,1.72,0.044,0x272129);
        for(const edge of [-1,1]) {
          tbox(m,s*2.11+edge*0.41,2.06,0.1,0.103,1.8,0.086,TIMBER);
          baulk(m,[s*2.11+edge*0.41,2.93,0.10],[s*2.11,3.43,0.10],0.103,0.087,TIMBER,{up:[0,0,1]});
        }
        m.poly([[s*2.11-0.36,2.9,0.08],[s*2.11+0.36,2.9,0.08],[s*2.11,3.375,0.08]],0x272129);
        tbox(m,s*2.11,1.17,0.105,1.04,0.098,0.226,WEATHER);
        tbox(m,s*2.11,2.2,0.107,0.051,2.04,0.06,WEATHER);
      }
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
        tbox(m, sx * B, 2.1, sz * B, 0.14, 4.2, 0.14, SILVER);
        trod(m, [sx * (B + 0.12), 4.2, sz * (B + 0.12)], [0.08, 6.5, 0.05], 0.05, 0.05, shade(TIMBER, 1.1));
      }
      tbox(m, 0, 2.34, 0, 2 * B + 0.3, 0.1, 2 * B + 0.3, SILVER);
      tbox(m, 0, 4.2, 0, 2 * B + 0.36, 0.14, 2 * B + 0.36, SILVER);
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
        tbox(m, 0, 0.42, 0, 2.0, 0.06, 0.4, shade(WEATHER, 1.05));
        tbox(m, 0, 0.72, -0.2, 2.0, 0.6, 0.05, WEATHER);
        for (const sx of [-0.95, 0.95]) tbox(m, sx, 0.4, -0.02, 0.06, 0.9, 0.46, shade(WEATHER, 0.8));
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
      tbox(m, 0, fl + 0.5, -D + 1.0, 1.7, 1.0, 0.7, shade(FADED.white, 0.9));
      tbox(m, 0, fl + 1.03, -D + 1.0, 1.9, 0.07, 0.84, SILVER);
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
      stoneWall(m, rng, Wd, -1.5, H, T, 0x88604c, [
        { a: DOOR - 0.55, b: DOOR + 0.55, y0: -1.6, y1: 2.2 },
        { a: 0.9, b: 1.8, y0: 1.25, y1: 2.2 },
      ]);
      m.pop();
      m.push().translate(0, 0, -D + T / 2).rotate(0, Math.PI, 0);
      stoneWall(m, rng, Wd, -1.5, H, T, 0x765444, [{ a: -1.7, b: -1.0, y0: 2.0, y1: 2.7 }]);
      m.pop();
      m.push().translate(Wd / 2 - T / 2, 0, -D / 2).rotate(0, Math.PI / 2, 0);
      stoneWall(m, rng, D - 2 * T, -1.5, H, T, 0x715145);
      m.pop();
      m.push().translate(-Wd / 2 + T / 2, 0, -D / 2).rotate(0, -Math.PI / 2, 0);
      stoneWall(m, rng, D - 2 * T, -1.5, H, T, 0x7a5948, [], blown);
      m.pop();
      // lintels, the barred windows, the iron door hanging off one strap
      for (const i of [-3, -2, -1, 0, 2, 3]) {
        const height = 0.19 + 0.18 * hash1(16 + i);
        mbox(m, i*0.74,H+height/2,-T/2,0.716,height,0.414,shade(0x895e49, 0.68+0.48*hash1(11+i)));
        if(i === -2 || i === 3) mbox(m,i*0.74+0.06,H+height+0.09,-T/2,0.51,0.18,0.376,0x694737);
      }
      mbox(m,1.35,1.23,-0.176,1.29,0.135,0.544,0xa87957);
      tbox(m,1.35,1.75,-0.174,0.94,0.073,0.074,IRON);
      for(const x of [0.955,1.745]) plate(m,[x,1.75,-0.136],[0,0,1],[1,0,0],0.134,0.126,1);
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
      tbox(m, 1.35, bunkY, -D + T + 0.45, 1.9, 0.07, 0.75, WEATHER);
      for (const sx of [0.45, 2.25]) tautChain(m, [sx, bunkY + 0.03, -D + T + 0.8], [sx, bunkY + 0.9, -D + T + 0.05]);
      // (somebody counted the days over it, and the last to sleep there left the blanket and one boot)
      m.push().translate(1.35, bunkY + 0.035, -D + T + 0.45);
      bedding(m, 1.8, 0.7, 41, 0x5a5648);
      m.pop();
      boot(m, 1.9, bunkY - 0.55, -D + T + 1.05, 2.2, 0x33231b, true);
      chalkTally(m, 0.62, bunkY + 0.62, -D + T + 0.062, 47, 1.0, 5, 0xc8c0ae);
      for (const sx of [-0.9, -0.3]) {
        plate(m, [sx, 1.62, -D + T + 0.03], [0, 0, 1], [1, 0, 0], 0.13, 0.13, 1);
        chain(m, [sx, 1.6, -D + T + 0.06], 12, sx < -0.5 ? 0.35 : -0.2);
      }
      // ---- the board over the door
      tbox(m, DOOR, 2.82, 0.04, 2.3, 0.62, 0.06, shade(WEATHER, 0.8));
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
      tbox(m, -1.35, cy + 0.5, cz, 2.6, 1.1, 0.6, shade(WEATHER, 0.9));
      tbox(m, -1.35, cy + 1.08, cz, 2.8, 0.07, 0.76, SILVER);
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
        tbox(m, 0, 0, 0, 0.36, 0.04, rng.range(1.6, 3.2), shade(FADED.blue, 0.7 + rng.next() * 0.4));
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
        tbox(m, 0, 0, 0, 3.2, 0.05, 0.3, shade(WEATHER, 0.8 + rng.next() * 0.4));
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
      m.grainPush(1, 1, 0, 0);
      for (let k = 0; k < np; k++) {
        const z = (k + 0.5) * (L / np);
        const c = shade(mixCol(0x86624a, TIMBER, hash1(k * 3.3) * 0.75), 0.68 + 0.52 * hash1(k * 7.1 + 2));
        const over = 0.12 * hash1(k * 5.7);
        const trap = TRAPS.find((t) => Math.abs(z - t) < TH + 0.04);
        if (trap === undefined) slab(m, 0, -0.05, z, 2 * HW + over, 0.1, L / np - 0.025, c);
        else for (const sx of [-1, 1]) slab(m, sx * (HW + TH + 0.04) * 0.5, -0.05, z, HW - TH - 0.04 + over, 0.1, L / np - 0.025, c);
        for (const sx of [-1, 1]) {
          slab(m, sx * 1.55, 0.002, z, 0.037, 0.003, 0.037, IRON, 'Y');
          if (k % 3 === 1) {
            const x = sx * (HW + over * 0.45);
            m.poly([[x, 0.004, z], [x, 0.004, z + 0.026], [x - sx * (0.18 + over * 3), 0.004, z + 0.012]], DARK, 0, 0, true);
          }
        }
      }
      m.grainPop();
      for (const sx of [-1, 1]) tbox(m, sx * 1.55, -0.32, L / 2, 0.3, 0.44, L + 0.2, shade(TIMBER, 0.9));
      for (let z = 0.4; z < L; z += 1.6) tbox(m, 0, -0.2, z, 2 * HW - 0.2, 0.18, 0.16, shade(TIMBER, 0.75));
      // ---- the traps: two closed, the far one sprung and planked over
      TRAPS.forEach((t, i) => {
        tbox(m, 0, -0.13, t - TH - 0.06, 2 * TH + 0.3, 0.16, 0.14, TIMBER);
        tbox(m, 0, -0.13, t + TH + 0.06, 2 * TH + 0.3, 0.16, 0.14, TIMBER);
        if (i < 2) {
          for (const sx of [-1, 1]) {
            const y = -0.06 - (i === 1 && sx > 0 ? 0.03 : 0);
            m.grainPush(1, 0, 0, 1);
            for (const edge of [-1, 1]) slab(m, sx * (TH / 2 + 0.01) + edge * 0.15, y, t, 0.29, 0.08, 2 * TH - 0.03, shade(0x55443d, 0.8 + edge * 0.13 + i * 0.1));
            m.grainPop();
            for (const dz of [-0.4, 0.4]) m.box(sx * (TH - 0.12), -0.012, t + dz, 0.42, 0.02, 0.07, IRON, 0.4);
          }
          m.box(0, -0.005, t, 0.5, 0.03, 0.06, IRON, 0.5);
        } else {
          for (const sx of [-1, 1]) {
            m.push().translate(sx * TH, -0.1, t).rotate(0, 0, sx * 0.12);
            tbox(m, 0, -TH / 2 - 0.03, 0, 0.07, TH, 2 * TH - 0.03, shade(WEATHER, 0.7));
            m.pop();
          }
          for (const a of [0.5, -0.62]) {
            m.push().translate(0.05 * a, a > 0 ? 0.069 : 0.023, t + a * 0.3).rotate(0, a, 0);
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
      // (and from the head of the steps to the corners)
      for (const sx of [-1, 1]) for (const [y, r] of [[1.0, 0.045], [0.5, 0.035]] as const) trod(m, [sx * 0.9, y, 0.02], [sx * (HW - 0.08), y + 0.06, 0.15], r, r, shade(TIMBER, 1.05));
      trod(m, [-HW + 0.08, 1.06, L - 0.15], [HW - 0.08, 1.06, L - 0.15], 0.045, 0.045, shade(TIMBER, 1.15));
      trod(m, [-HW + 0.08, 0.55, L - 0.15], [HW - 0.08, 0.55, L - 0.15], 0.035, 0.035, shade(TIMBER, 0.9));

      const BY = BEAM + 2.2;
      if (!levelOf('gallows_frame', 0) || !made(m, 'gallows_frame', 0, 0, (P0 + P1) / 2, -Math.PI / 2)) {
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
      }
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
  // (in three runs: the middle one of the west side has lost its top rail, and a bullet goes through there)
  for (const sx of [-1, 1])
    for (const [z0, z1] of [[0, L / 2], [L / 2, (L * 2) / 3], [(L * 2) / 3, L]] as const)
      d.rails(X, Z0, 0, DECK, sx * (HW - 0.06), 0.55, (z0 + z1) / 2, 0.07, 0.6, (z1 - z0) / 2, sx < 0 && z0 === L / 2 ? [0.6] : [0.6, 1.11], 0.042);
  d.rails(X, Z0, 0, DECK, 0, 0.55, L - 0.1, HW, 0.6, 0.07, [0.6, 1.11], 0.042);
  // (whoever runs on with the stick held goes over none of them, nor off the side of the steps: from up there he
  // cleared the guards along the rim)
  for (const sx of [-1, 1]) {
    const at = (lx: number, y: number, lz: number): [number, number, number] => [X + sx * lx, DECK + y, Z0 + lz];
    d.guard(at(0.9, -(STEPS - 1) * 0.24, -(STEPS - 1) * 0.34), at(0.9, 0, 0));
    d.guard(at(0.9, 0, 0), at(HW - 0.06, 0, 0.1));
    d.guard(at(HW - 0.06, 0, 0.1), at(HW - 0.06, 0, L - 0.1));
  }
  d.guard([X - HW, DECK, Z0 + L - 0.1], [X + HW, DECK, Z0 + L - 0.1]);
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
      for (let i = 0; i < 5; i++) tbox(m, -0.56 + i * 0.28, 0, 0, 0.26, 0.07, 2.3, shade(ASH, 0.7 + 0.4 * hash1(i * 3)));
      for (const sx of [-1, 1]) {
        for (const z of [-1.05, -0.35, 0.35, 1.05]) tbox(m, sx * 0.7, 0.5, z, 0.07, 1.0, 0.07, WEATHER);
        tbox(m, sx * 0.7, 0.95, 0, 0.06, 0.09, 2.3, shade(WEATHER, 1.1));
        tbox(m, sx * 0.7, 0.5, 0, 0.05, 0.08, 2.3, shade(WEATHER, 0.9));
        m.rod([sx * 0.62, 0, 1.1], [sx * 0.5, 0.05, 3.3], 0.045, 0.04, 4, WEATHER, 0);
      }
      tbox(m, 0, 0.5, 1.12, 1.4, 1.0, 0.06, shade(WEATHER, 0.85));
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
      tbox(m, 0, 0, -0.03, 1.5, 0.46, 0.04, shade(ASH, 0.9));
      d.sign(m, 'River Stair', 0, 0, 0.002, 1.44, 0.4, { bg: SIGN_BG, ink: SIGN_INK, border: SIGN_INK, sub: 'Mind the ninth flight' });
      m.pop();
      // a davit over the shelf gangway with a crate on its fall (how the squatters get their whiskey up)
      const dv = [UX + 2.3 - UX + 0.2, YM, -1.0] as P3;
      trod(m, [dv[0], YM, dv[2]], [dv[0], YM + 3.2, dv[2]], 0.09, 0.07, TIMBER);
      trod(m, [dv[0], YM + 3.1, dv[2]], [dv[0] + 1.9, YM + 3.5, dv[2] - 0.6], 0.07, 0.05, TIMBER);
      trod(m, [dv[0], YM + 1.6, dv[2]], [dv[0] + 1.2, YM + 3.36, dv[2] - 0.38], 0.04, 0.04, TIMBER);
      m.rod([dv[0] + 1.9, YM + 3.5, dv[2] - 0.6], [dv[0] + 1.9, YM - 9, dv[2] - 0.6], 0.014, 0.014, 3, ROPE, 0);
      tbox(m, dv[0] + 1.9, YM - 9.3, dv[2] - 0.6, 0.6, 0.6, 0.6, shade(WEATHER, 1.1));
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
    for (let k = 0; k < 5; k++) fieldStone(m, Math.cos(k * 1.3) * 0.3, 0.07, Math.sin(k * 1.3) * 0.3, 0.2, 0.15, 0.18, shade(STONE, 0.8 + 0.2 * hash1(k)));
    m.push().translate(0.05, 2.2, 0.08).rotate(0, 0, -0.06);
    tbox(m, 0, 0, -0.03, 1.9, 0.6, 0.04, shade(ASH, 0.9));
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
    for (let k = 0; k < 7; k++) tbox(m, (hash1(k * 3.3) - 0.5) * 0.1, 0.04 + Math.floor(k / 3) * 0.06, (k % 3) * 0.27 - 0.27, 2.2 + (hash1(k) - 0.5) * 0.3, 0.05, 0.24, shade(WEATHER, 0.9 + 0.3 * hash1(k * 2.1)));
    m.cyl(1.7, 0, 0.7, 0.6, 0.26, 0.26, 8, shade(TIMBER, 1.1), 0);
    m.cyl(1.7, 0.2, 0.26, 0.6, 0.275, 0.275, 8, IRON, 0.3);
    m.cyl(1.7, 0.5, 0.56, 0.6, 0.275, 0.275, 8, IRON, 0.3);
  });
  solid(d, 234.2, 277.2, 0.4, g.heightAt(234.2, 277.2), 0, 0.12, 0, 1.2, 0.14, 0.45);
  keep.push({ x: LX, z: ZF - 1.4, r: 0, hx: 3.2, hz: 5.2, yaw: 0 });
  keep.push({ x: UX, z: ZF - 1.4, r: 0, hx: 3.2, hz: 5.2, yaw: 0 });
  keep.push({ x: 226.6, z: ZG, r: 2.4 });
  keep.push({ x: 214, z: ZG, r: 0, hx: 6, hz: 1.4, yaw: 0 });
  // (the walk along the terrace's edge is five metres wide: no boulder in it)
  keep.push({ x: 209.6, z: 270.5, r: 0, hx: 2.6, hz: 5, yaw: 0 });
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
    tbox(m, 0, 1.0, 0.145, 0.035, 0.9, 0.012, shade(col, 0.6));
    tbox(m, 0, 1.25, 0.145, 0.3, 0.035, 0.012, shade(col, 0.6));
  }
}

/** The coach road down the wall from the Draw's mouth: a rail on the drop side, lamps, and the coach that missed the bend. */
function coachRoad(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  // Along the crest of the bank, and not at its foot two metres down: whoever ran at it came off the brow into the air,
  // down on top of the rail, and 30 m on. Nor just past the crest: where the ground rose inside it, whoever ran along
  // it was lifted over. (x, z, and the height where the rock hangs over the road: `heightAt` is the top of that, ten
  // metres up.)
  const EDGE: [number, number, number?][] = [
    [217.4, 224.4],
    [216.3, 227.2],
    [215.1, 230.4],
    [214.5, 233.6],
    [213.9, 235.2],
    [213.4, 236.6, 126.2],
    [212.5, 238.6, 126.3],
    [212.2, 240.2, 126.25],
    [212.0, 241.8, 126.1],
    [212.1, 243.0, 124.95],
    [211.8, 245.0, 124.4],
    [210.7, 247.8, 124.1],
    [210.2, 250.0, 123.95],
    [209.6, 251.6, 123.3],
    [209.3, 254.2, 123.0],
    [209.1, 256.0, 123.05],
    [208.6, 258.0, 123.75],
    [208.5, 259.8, 123.7],
    [208.9, 261.8],
    [209.1, 264.0],
    [209.9, 266.0],
    [210.6, 267.2],
    [211.3, 268.2],
  ];
  // (where the coach went through)
  const BROKEN = new Set([2]);
  const foot = ([x, z, y]: [number, number, number?]): number => y ?? g.heightAt(x, z);
  for (let i = 0; i < EDGE.length; i++) {
    const [x, z] = EDGE[i]!;
    const y = foot(EDGE[i]!);
    const nx = EDGE[i + 1];
    const y1 = nx ? foot(nx) : y;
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
        const dy = y1 - y;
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
    // (a guard's solid, which nobody vaults with the stick held; where the rail is gone the coach fills the gap but for
    // its corners, and he went over those)
    if (nx) d.guard([x, y, z], [nx[0], y1, nx[1]]);
  }
  // lamp posts on the wall side: two still tended, one dead
  // (the last with its height, under the overhang: it stood on the rock five metres over the road)
  for (const [x, z, lit, yaw, y = g.heightAt(x, z)] of [
    [213.8, 234.8, true, E],
    [207.0, 261.4, true, 2.2],
    [211.6, 245.8, false, E, 124.2],
  ] as [number, number, boolean, number, number?][]) {
    d.place(x, z, yaw, (m) => {
      m.rod([0, -0.6, 0], [lit ? 0.04 : 0.3, 2.9, 0], 0.09, 0.07, 5, WEATHER, 0);
      m.push().translate(lit ? 0.04 : 0.3, 2.8, 0).rotate(0, 0, lit ? 0 : -0.12);
      m.box(0, 0, 0.32, 0.05, 0.05, 0.7, IRON, 0.4);
      m.rod([0, -0.5, 0.02], [0, -0.03, 0.4], 0.018, 0.018, 3, IRON, 0.4);
      hangLamp(d, m, 0, -0.4, 0.6, lit);
      m.pop();
      for (let k = 0; k < 4; k++) fieldStone(m, Math.cos(k * 1.6) * 0.28, 0.07, Math.sin(k * 1.6) * 0.28, 0.2, 0.15, 0.18, shade(STONE, 0.8 + 0.2 * hash1(k + x)));
    }, y);
    d.post(x, y - 0.2, z, 0.11, 2.8);
  }
  // ---- the Brasscap coach, through the rail and hung up on the lip (it fills the gap it made)
  const CX = 215.2;
  const CZ = 232.5;
  const cy = g.heightAt(CX, CZ);
  d.place(
    CX,
    CZ,
    0.5,
    (m) => {
      m.push().translate(0, 0.62, 0).rotate(0.07, 0, -0.4);
      const RED = FADED.red;
      tbox(m, 0, 0.55, 0, 1.3, 0.7, 2.3, shade(RED, 0.9));
      m.taper(0, 0.14, 0, 1.0, 0.14, 1.9, 1.3, 1.2, shade(RED, 0.7), 0);
      tbox(m, 0, 1.2, -0.05, 1.36, 0.62, 2.0, shade(FADED.ochre, 0.9));
      tbox(m, 0, 1.56, 0, 1.5, 0.08, 2.5, DARK);
      for (const sx of [-1, 1]) {
        for (const wz of [-0.6, 0.05, 0.62]) m.box(sx * 0.685, 1.24, wz, 0.02, 0.4, wz === 0.05 ? 0.5 : 0.36, GLASS, 0.3);
        m.rod([sx * 0.7, 1.64, -1.15], [sx * 0.7, 1.74, 1.15], 0.015, 0.015, 3, IRON, 0.4);
        tbox(m, sx * 0.69, 0.75, 0.05, 0.02, 0.62, 0.56, shade(RED, 0.7));
      }
      // the door on the road side swung open and hanging
      m.push().translate(-0.68, 0.9, 0.33).rotate(0, -1.1, 0);
      tbox(m, 0, 0, -0.28, 0.03, 1.1, 0.56, shade(RED, 0.8));
      m.pop();
      // the box seat and the boot
      tbox(m, 0, 1.18, 1.3, 1.2, 0.08, 0.5, DARK);
      tbox(m, 0, 0.9, 1.5, 1.1, 0.5, 0.1, shade(RED, 0.75));
      tbox(m, 0, 0.6, -1.4, 1.2, 0.6, 0.5, shade(0x4a3a2e, 0.9));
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
      tbox(m, 0, 0.2, 0, 0.8, 0.4, 0.5, 0x4a3a2e);
      tbox(m, 0, 0.5, -0.3, 0.8, 0.5, 0.05, shade(0x4a3a2e, 0.8));
      tbox(m, 0.1, 0.42, 0.02, 0.5, 0.06, 0.3, FADED.white);
      m.pop();
      for (let k = 0; k < 9; k++) tbox(m, -1.4 - hash1(k * 3.1) * 2.2, 0.02, -0.6 + (hash1(k * 5.7) - 0.5) * 3.4, 0.18, 0.005, 0.12, shade(FADED.white, 0.85 + 0.2 * hash1(k)));
      crow(m, 0.1, 2.05, -0.6, 2.4, 0.5);
    },
    cy,
  );
  // (as high as its roof stands, tilted: from the crest of the bank a lower one was a thing to hop over)
  solid(d, CX, CZ, 0.5, cy, 0.1, 1.2, 0, 1.0, 1.2, 1.5);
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
      fieldStone(m, Math.cos(a) * q, r * 0.45, Math.sin(a) * q * 0.8, r, r * 0.75, r * 0.9, shade(k % 3 ? STONE : SAND, 0.7 + 0.3 * rng.next()));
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
  const RUNS: { pts: [number, number][]; sag: number[]; deck?: number; tall?: number }[] = [
    // west of the Last Drop, behind the chapel's side of the street
    { pts: [[147.0, 279.0], [149.6, 281.0], [152.6, 281.1], [155.4, 283.0], [158.6, 283.1]], sag: [1] },
    // between the gallows pier and the Grand Hotel
    { pts: [[175.3, 287.3], [178.4, 289.0], [181.6, 289.2], [184.8, 289.2], [187.8, 289.0], [189.3, 287.5]], sag: [2] },
    // between the Grand Hotel and the livery: the ground ends under both, and the way between them went 73 m down
    { pts: [[198.05, 282.6], [198.25, 280.35], [199.0, 279.9], [199.75, 279.8]], sag: [], tall: 1.2 },
    // and the open corner of the hotel's porch beside it
    { pts: [[198.05, 282.72], [199.15, 282.72], [199.15, 283.4]], sag: [], deck: 121.6, tall: 1.2 },
  ];
  RUNS.forEach((run, r) => {
    for (let i = 0; i < run.pts.length; i++) {
      const [x, z] = run.pts[i]!;
      const y = run.deck ?? g.heightAt(x, z);
      const nx = run.pts[i + 1];
      const k = r * 17 + i;
      d.place(
        x,
        z,
        0,
        (m) => {
          const lean = (hash1(k * 3.7 + 0.4) - 0.5) * 0.16;
          const grey = (n: number): Col => shade(mixCol(WEATHER, SILVER, 0.35), 0.8 + 0.32 * hash1(n));
          /** A kerb stone, whitewashed once, half sunk in what has blown against it. */
          const kerb = (cx: number, cy: number, cz: number, q: number): void => {
            m.push().translate(cx, cy + 0.05, cz).rotate(0.2 * (hash1(q) - 0.5), hash1(q * 1.7) * 2, 0.24 * (hash1(q * 2.3) - 0.5));
            mbox(m, 0, 0, 0, 0.36 + 0.12 * hash1(q * 3.1), 0.22, 0.27, shade(BONE, 0.82 + 0.26 * hash1(q * 4.3)));
            m.pop();
          };
          // a squared post gone round at the head, a cap of tin nailed on one in three
          const head: P3 = [lean, 1.17 + 0.07 * hash1(k * 5.1), lean * 0.6];
          baulk(m, [0, -0.6, 0], head, 0.155, 0.155, grey(k * 1.9), { caps: 2, arris: true, seed: k + 3, k0: 0.62, k1: 1.12 });
          if (hash1(k * 2.9) < 0.34) tbox(m, head[0], head[1] + 0.012, head[2], 0.2, 0.024, 0.2, RUST, 0.25);
          kerb(0.24, 0, -0.2, k + 0.5);
          if (!nx) return;
          const dx = nx[0] - x;
          const dz = nx[1] - z;
          const dy = (run.deck ?? g.heightAt(nx[0], nx[1])) - y;
          const len = Math.hypot(dx, dz);
          const [ux, uz] = [dx / len, dz / len];
          // two split rails let through the posts, each a little past the far side, bowed under their own years
          const rail = (h: number, q: number): void => {
            const at = (u: number, d: number): P3 => [dx * u + ux * d, dy * u + h - 0.05 * Math.sin(u * Math.PI) * (0.5 + hash1(q)), dz * u + uz * d];
            baulk(m, at(0, -0.16), at(0.5, 0), 0.055, 0.125, grey(q), { caps: 1, arris: true, seed: q });
            baulk(m, at(0.5, 0), at(1, 0.16), 0.055, 0.125, grey(q + 0.1), { caps: 2, arris: true, seed: q });
          };
          rail(0.55, k + 0.55);
          if (run.sag.includes(i)) {
            // the top rail let go at the far post: it hangs from this one, its end in the dust
            baulk(m, [lean - ux * 0.16, 1.02, -uz * 0.16], [dx * 0.62, dy * 0.62 + 0.12, dz * 0.62 - 0.25], 0.055, 0.125, grey(k + 0.9), { caps: 3, arris: true, seed: k + 40 });
          } else rail(1.0, k + 1);
          // whitewashed kerb stones on the street side
          const n = Math.max(1, Math.round(len / 1.4));
          for (let j = 1; j < n; j++) kerb((dx * j) / n, (dy * j) / n, (dz * j) / n - 0.26, j * 3.1 + k);
        },
        y,
      );
      d.post(x, y - 0.2, z, 0.1, 1.4);
      if (nx) {
        const len = Math.hypot(nx[0] - x, nx[1] - z);
        // (half its height; `tall` where the ground slopes to it and he would vault it, into the air)
        const hold = run.tall ?? 0.7;
        const y1 = run.deck ?? g.heightAt(nx[0], nx[1]);
        solid(d, (x + nx[0]) / 2, (z + nx[1]) / 2, Math.atan2(nx[0] - x, nx[1] - z), Math.min(y, y1), 0, hold + Math.abs(y1 - y) / 2, 0, 0.05, hold + Math.abs(y1 - y) / 2, len / 2);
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
    if (!made(m, 'coffee_pot', 0.62, 0.02, 0.2, 0.5)) m.cyl(0.62, 0.06, 0.3, 0.2, 0.1, 0.075, 6, 0x3a3e44, 0.6);
    // (the ground rises on that side)
    const up = d.ground.heightAt(165.5, 277.5) - d.ground.heightAt(166, 278) + 0.04;
    if (!made(m, 'skillet', -0.5, up, -0.5, 2.2)) m.cyl(-0.5, up, up + 0.03, -0.5, 0.17, 0.17, 7, IRON, 0.5);
    for (const sx of [-0.75, 0.75]) m.rod([sx, 0, -0.1], [sx * 0.93, 0.75, -0.05], 0.025, 0.02, 4, WEATHER, 0);
    m.rod([-0.74, 0.72, -0.05], [0.74, 0.72, -0.05], 0.014, 0.014, 3, IRON, 0.4);
    // bedrolls, saddlebags, rifles stacked
    const lie = d.lie(166, 278, 0, d.ground.heightAt(166, 278));
    const stack = lie(-1.4, 0.9, 0.2);
    const box = lie(1.4, -1.0, 0.3, 0.2);
    for (const [bx, bz, yaw, col] of [
      [-1.9, -1.1, 0.4, 0x7a3a2c],
      [1.8, 1.5, -0.7, 0x4f6478],
      [-1.2, 1.9, 1.3, 0x6a6a4c],
    ] as [number, number, number, number][]) {
      m.push().translate(bx, lie(bx, bz, 0.4), bz).rotate(0, yaw, 0);
      tbox(m, 0, 0.035, 0, 0.75, 0.07, 1.8, shade(col, 0.8));
      m.rod([-0.36, 0.15, -0.8], [0.36, 0.15, -0.8], 0.14, 0.14, 6, col, 0);
      m.pop();
    }
    for (let k = 0; k < 3; k++) m.rod([-1.4 + Math.cos(k * 2.1) * 0.3, stack, 0.9 + Math.sin(k * 2.1) * 0.3], [-1.4, stack + 1.2, 0.9], 0.02, 0.016, 4, k ? 0x3a2c22 : IRON, 0.3);
    tbox(m, 1.4, box + 0.2, -1.0, 0.6, 0.4, 0.45, shade(WEATHER, 1.15));
    for (let k = 0; k < 4; k++) m.cyl(1.2 + (k % 2) * 0.3, box + 0.4, box + 0.66, -1.1 + Math.floor(k / 2) * 0.2, 0.04, 0.03, 5, k % 2 ? 0x4a5a3a : 0x6a4a2a, 0.7);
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
      tbox(m, 0, 0.5, sz, 0.8, 0.06, 0.08, WEATHER);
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
    for (let k = 0; k < 9; k++) tbox(m, -1.36 + k * 0.34, 1.4 + (hash1(k * 3.1) - 0.5) * 0.08, 0, 0.32, 1.7 + (hash1(k * 5.3) - 0.5) * 0.2, 0.035, shade(k % 3 ? ASH : SILVER, 0.75 + 0.3 * hash1(k * 1.7)));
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
    if (!levelOf('dry_well', 0) || !made(m, 'dry_well', 0, 0, 0, 0)) {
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
    }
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
    for (let k = 0; k < 3; k++) tbox(m, -1.5 - k * 0.5, 0.2, -1.0 + (hash1(k) - 0.5) * 0.8, 0.5, 0.4, 0.45, shade(WEATHER, 0.9 + 0.3 * hash1(k * 3)));
  });
  solid(d, BX, BZ, 1.25, g.heightAt(BX, BZ), 0, 0.6, 0, 0.9, 0.6, 1.8);
  keep.push({ x: BX, z: BZ, r: 2.8 });

  // ---- tumbleweed, fetched up wherever the wind left it
  for (const [x, z, r] of [
    [171.2, 281.6, 0.42],
    [181.3, 278.2, 0.5],
    [190.4, 283.3, 0.36],
    // (off the very lip, where the ground's height is read half a metre low and it lay sunk)
    [196.7, 279.3, 0.46],
    [177.4, 273.2, 0.38],
    [205.6, 269.4, 0.5],
    [158.6, 281.8, 0.4],
  ] as [number, number, number][]) {
    // (the pack's: made here of one six-sided lump with spines on it, it was a mine by Jubal's feet)
    d.packs.place('tumbleweed', x, z, hash1(x) * 6, undefined, r / 0.34, { solid: false });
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
        tbox(m, 0, 0, 0, 1.6 - (k === 4 ? 0.7 : 0), 0.07, 0.34, shade(WEATHER, 0.75 + 0.35 * hash1(k * 2.3)));
        m.pop();
      }
      for (const sx of [-1, 1]) {
        trod(m, [sx * 0.78, 0.02, -0.55], [sx * 0.78, -1.9 - sx * 0.5, 2.6 + sx * 0.6], 0.07, 0.05, TIMBER);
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
      // (each timber on the ground under its own two ends: at one height for all they hung in front of the cliff)
      const by = (x: number, z: number): number => g.heightAt(SX + x, SZ + z) - sy;
      const rng = new Rng(31337);
      for (let k = 0; k < 9; k++) {
        const x0 = (rng.next() - 0.5) * 2.6;
        const z0 = 2.6 + rng.next() * 2.2;
        const a = rng.next() * Math.PI;
        const l = 0.6 + rng.next() * 1.0;
        const [xa, za, xb, zb] = [x0 - Math.cos(a) * l, z0 - Math.sin(a) * l * 0.5, x0 + Math.cos(a) * l, z0 + Math.sin(a) * l * 0.5];
        const [ya, yb] = [by(xa, za) + 0.02 + rng.next() * 0.05, by(xb, zb) + 0.02 + rng.next() * 0.05];
        const col = shade(k % 2 ? WEATHER : TIMBER, 0.7 + 0.4 * rng.next());
        // (one that would stand on end is one that slid off)
        if (Math.abs(ya - yb) < 1.6 * l) trod(m, [xa, ya, za], [xb, yb, zb], 0.05, 0.05, col);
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
      tbox(m, 4.18, FL + 1.6, -3.6, 0.22, 0.05, 4.0, WEATHER);
      tbox(m, 4.18, FL + 2.05, -3.6, 0.22, 0.05, 4.0, WEATHER);
      const rng = new Rng(8086);
      for (let k = 0; k < 13; k++) {
        const z = -5.4 + rng.next() * 3.6;
        const sh = rng.next() < 0.5 ? 1.63 : 2.08;
        m.cyl(4.16, FL + sh, FL + sh + 0.2 + rng.next() * 0.08, z, 0.04, 0.035, 5, [0x4a5a3a, 0x6a4a2a, 0x8a9a9a][k % 3]!, 0.7);
      }
      m.box(4.3, FL + 2.75, -3.6, 0.04, 0.9, 1.6, GLASS, 0.6); // the mirror, cracked black
      // the upright against the back wall, lid up, the stool on its side
      if (!levelOf('broken_upright', 0) || !made(m, 'broken_upright', -2.3, FL, -6.45, 0.06)) {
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
      }
      m.push().translate(-1.3, FL + 0.2, -5.5).rotate(0, 0.5, Math.PI / 2);
      m.cyl(0, -0.25, 0.25, 0, 0.17, 0.17, 7, 0x3a2a22, 0.2);
      m.pop();
      // one table standing with the hand still on it, one thrown over
      m.cyl(-1.4, FL + 0.7, FL + 0.75, -2.7, 0.55, 0.55, 9, shade(WEATHER, 1.1), 0);
      m.cyl(-1.4, FL, FL + 0.7, -2.7, 0.07, 0.1, 5, TIMBER, 0);
      for (let k = 0; k < 6; k++) tbox(m, -1.4 + Math.cos(k * 1.1) * 0.3, FL + 0.756, -2.7 + Math.sin(k * 1.1) * 0.3, 0.06, 0.004, 0.09, FADED.white);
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
        tbox(m, 0, 0.44, 0, 0.4, 0.04, 0.4, WEATHER);
        for (const sx of [-0.17, 0.17]) for (const sz of [-0.17, 0.17]) tbox(m, sx, sz < 0 ? 0.5 : 0.22, sz, 0.04, sz < 0 ? 1.0 : 0.44, 0.04, TIMBER);
        tbox(m, 0, 0.86, -0.17, 0.38, 0.2, 0.03, WEATHER);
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
      upright: true, wall: BONE,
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
        upright: true, wall: ASH,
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

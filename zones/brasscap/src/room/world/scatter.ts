// Sows the country between the set pieces.
//
// First it reads the land into fields on a 2 m grid: height and slope, which
// country a spot is (mesa top, bench, canyon floor, talus), how far it is to
// the foot of a wall, to a rim, to the river, to a road and to what people
// built, and whether the low sun reaches it. Then it sows in layers, big
// things first: landmarks, trees and cactus, rock and talus, scrub, and last
// the grass and stones. Each layer is a jittered grid thinned by a density
// that the fields decide; big things claim their ground, so later layers keep
// off them, and they gather a skirt of grass and stones at their feet.
// Thickets, clearings and meadows come from noise; clumps from parents that
// drop children beside them.
//
// Every spot has a chance of its own, made from its layer and its place on the
// grid (`spot`): a keep-out, a house or a new bake changes what is sown there and
// beside it, and nothing further off. (All layers drew from one stream before, so
// a keep-out in the north rolled a boulder across a path in the south.)
import { Rng, fbm2, hash3, noise2, smoothstep } from '../core/noise.ts';
import { COLLECTIBLES } from '../game/data/collectibles.ts';
import { CONTAINERS } from '../game/data/containers.ts';
import { SPAWNS } from '../game/data/spawns.ts';
import { dressHerd } from '../chars/creaturesHerd.ts';
import type { Stock } from '../chars/creaturesHerd.ts';
import { MeshBuilder } from '../chars/build.ts';
import { mixCol, rgb, shade } from '../chars/build.ts';
import type { Dresser } from './dress.ts';
import { RIVER_Y, ZONE } from './layout.ts';
import { POIS } from './pois.ts';
import { findKitGround, layKit } from './props/kit-sheet.ts';
import { balancedRock, barrelCactus, bedColour, cairn, cholla, log, pricklyPear, rock, saguaro, snag, steerSkull, stump } from './props/nature.ts';
import type { RockOpts } from './props/nature.ts';
import { notePlant } from './lens-logic.ts';
import { roadEdge } from './roads.ts';

export interface KeepOut {
  x: number;
  z: number;
  r: number;
  /** Rectangular (half extents, yaw) instead of round when given. */
  hx?: number;
  hz?: number;
  yaw?: number;
}

type RGB = [number, number, number];
/** Layered noise brought to 0..1 (it gathers about 0.5: 0.35 is a low patch, 0.65 a high one). */
const f01 = (x: number, y: number, octaves: number): number => fbm2(x, y, octaves) * 0.5 + 0.5;
/**
 * Where the golden frames are taken from (tools/media/shots.js and the look
 * lenses), x then z: nothing solid stands within a few strides, so no frame
 * is shot from inside a boulder or through a trunk.
 */
const LOOKOUTS = [
  430, 228, 228, 28, 365, 203, 440, 24, 411, 489, 244, 130, 97, 374, 197, 279, 276, 152, 343, 309, 192, 214, 247, 144, 400, 478, 178, 279, 356, 332, 264, 206, 236, 282, 227, 277, 336, 300,
  344, 300, 376, 196, 392, 186, 250, 252, 447, 191, 97, 396, 150, 60, 140, 58, 300, 60, 330, 470,
];
/** The layers, by the number their spots draw from: a new one takes a new number, and the others stay as they are. */
const LAYER = { sentinel: 1, mark: 2, markSet: 3, tree: 4, rock: 5, talus: 6, scrub: 7, ground: 8, bone: 9, bar: 10, wood: 11, bank: 12, steer: 13, bunch: 14, clump: 15, dung: 16 };
/** Where a giant saguaro is wanted by name (x then z pairs): by the Lazy K's hay rack. */
const SENTINELS = [436, 248];
const ROCK_TAN = rgb(0xb07d5c);
const DUST_TOP = rgb(0xc08e62);
const DUST_FLOOR = rgb(0xc59a88);

/**
 * A fallen rock in the tone the base draws the wall it fell from. The base darkens a bed's colour
 * and turns it toward red-violet for rock (base/mat.ts); a fallen rock kept the bed's raw colour,
 * so in a cliff's shade a boulder was twice as bright and far more orange than the slope under it,
 * as if the sun were on it alone.
 */
// (0.38, 0.31, 0.46 till the walls were painted brighter: from then on every loose rock was a dark violet box on orange sand)
const fallen = (c: RGB): RGB => [c[0] * 0.92, c[1] * 0.68, c[2] * 0.62];

/** How far outside a keep-out a point is (0 or less: inside it). */
function keepDist(k: KeepOut, x: number, z: number): number {
  const dx = x - k.x;
  const dz = z - k.z;
  if (k.hx !== undefined) {
    const c = Math.cos(k.yaw ?? 0);
    const s = Math.sin(k.yaw ?? 0);
    const lx = Math.abs(dx * c - dz * s) - k.hx;
    const lz = Math.abs(dx * s + dz * c) - k.hz!;
    return lx <= 0 && lz <= 0 ? Math.max(lx, lz) : Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
  }
  return Math.hypot(dx, dz) - k.r;
}

// ---------------------------------------------------------------- the fields

const STEP = 2;
/** Sown a little beyond the cube so the edge is not a line. */
const M = 30;
const N = Math.floor((ZONE + 2 * M) / STEP) + 1;

const WATER = 0;
const CLIFF = 1;
const STEEP = 2; // talus and ledges: 0.55 < slope < 1.1
const FLOOR = 3; // the canyon floor
const BENCH = 4;
const TOP = 5; // the mesa tops
const HIGH = 6; // caps of the buttes and the high rim
const DRAW = 7; // the side canyons and ramps between levels

interface Fields {
  H: Float32Array;
  SL: Float32Array;
  GX: Float32Array;
  GZ: Float32Array;
  ZN: Uint8Array;
  /** Metres to the foot of a wall that rises above this spot (99: none near). */
  FOOT: Float32Array;
  /** The height that wall reaches. */
  WALL: Float32Array;
  /** Metres to an edge that drops away below this spot. */
  RIM: Float32Array;
  /** Metres to open water. */
  WET: Float32Array;
  /** Metres outside the nearest keep-out (0: inside one). */
  KEEP: Float32Array;
  /** No big thing with a collider here: a spawn, a chest, a named place. */
  CLR: Uint8Array;
  /** 1 where the wall or a butte shades the spot from the sun. */
  SHADE: Uint8Array;
  MEADOW: Float32Array;
  STONY: Float32Array;
}

/** How much of the way out of a place is kept clear, m. */
const WAY_OUT = 40;
/**
 * The way out of each place on foot: the shortest over ground one can walk to the nearest road, its first WAY_OUT
 * metres, as x, z pairs. (A boulder 2.7 m wide lay across the only way out of the Needles camp.)
 */
function waysOut(F: Fields, from: { x: number; z: number; y?: number }[]): number[] {
  // from every road outward: what it costs to come from there (5 a cell, 7 across a corner), and the cell before
  const cost = new Int32Array(N * N).fill(1e9);
  const back = new Int32Array(N * N).fill(-1);
  const due: number[][] = [[]];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      if (F.ZN[k]! < STEEP || roadEdge(i * STEP - M, j * STEP - M) > 0.5) continue;
      cost[k] = 0;
      due[0]!.push(k);
    }
  }
  for (let c = 0; c < due.length; c++) {
    for (const k of due[c] ?? []) {
      if (cost[k] !== c) continue;
      const i = k % N;
      const j = (k - i) / N;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const ii = i + di;
          const jj = j + dj;
          if ((!di && !dj) || ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
          const q = jj * N + ii;
          const step = c + (di && dj ? 7 : 5);
          if (step >= cost[q]! || F.ZN[q]! < STEEP || Math.abs(F.H[q]! - F.H[k]!) > 2) continue;
          cost[q] = step;
          back[q] = k;
          (due[step] ??= []).push(q);
        }
      }
    }
  }
  const out: number[] = [];
  for (const p of from) {
    let k = Math.round((p.z + M) / STEP) * N + Math.round((p.x + M) / STEP);
    // (one that lies under the ground is no camp of the open country)
    if (F.H[k] === undefined || (p.y !== undefined && Math.abs(F.H[k]! - p.y) > 3)) continue;
    for (let n = 0; n < WAY_OUT / STEP && k >= 0 && cost[k]! < 1e9; n++, k = back[k]!) out.push((k % N) * STEP - M, Math.floor(k / N) * STEP - M);
  }
  return out;
}

function readLand(g: { heightAt(x: number, z: number): number }, keep: KeepOut[]): Fields {
  const n2 = N * N;
  const F: Fields = {
    H: new Float32Array(n2),
    SL: new Float32Array(n2),
    GX: new Float32Array(n2),
    GZ: new Float32Array(n2),
    ZN: new Uint8Array(n2),
    FOOT: new Float32Array(n2).fill(99),
    WALL: new Float32Array(n2),
    RIM: new Float32Array(n2).fill(99),
    WET: new Float32Array(n2).fill(99),
    KEEP: new Float32Array(n2).fill(99),
    CLR: new Uint8Array(n2),
    SHADE: new Uint8Array(n2),
    MEADOW: new Float32Array(n2),
    STONY: new Float32Array(n2),
  };
  const { H, SL, GX, GZ, ZN } = F;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = g.heightAt(i * STEP - M, j * STEP - M);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(N - 1, i + 1);
      const j0 = Math.max(0, j - 1);
      const j1 = Math.min(N - 1, j + 1);
      const gx = (H[j * N + i1]! - H[j * N + i0]!) / ((i1 - i0) * STEP);
      const gz = (H[j1 * N + i]! - H[j0 * N + i]!) / ((j1 - j0) * STEP);
      GX[k] = gx;
      GZ[k] = gz;
      const sl = Math.hypot(gx, gz);
      SL[k] = sl;
      const y = H[k]!;
      ZN[k] = y < RIVER_Y + 0.25 ? WATER : sl > 1.1 ? CLIFF : sl > 0.55 ? STEEP : y < 44 ? FLOOR : y > 96 && y < 152 ? BENCH : y > 300 ? HIGH : y > 226 ? TOP : DRAW;
      const x = i * STEP - M;
      const z = j * STEP - M;
      F.MEADOW[k] = f01(x / 46 + 11, z / 46 - 3, 3);
      F.STONY[k] = f01(x / 28 + 31, z / 28 + 5, 2);
    }
  }
  // walls and water reach out over the ground beside them
  const R = 8;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const zn = ZN[k]!;
      if (zn !== CLIFF && zn !== WATER) continue;
      const hc = H[k]!;
      for (let dj = -R; dj <= R; dj++) {
        const jj = j + dj;
        if (jj < 0 || jj >= N) continue;
        for (let di = -R; di <= R; di++) {
          const ii = i + di;
          if (ii < 0 || ii >= N) continue;
          const q = jj * N + ii;
          const zq = ZN[q]!;
          if (zq === CLIFF || zq === WATER) continue;
          const dist = Math.hypot(di, dj) * STEP;
          if (dist > R * STEP) continue;
          if (zn === WATER) {
            if (dist < F.WET[q]!) F.WET[q] = dist;
            continue;
          }
          const dh = hc - H[q]!;
          if (dh > 2.5) {
            if (dist < F.FOOT[q]!) F.FOOT[q] = dist;
            if (hc > F.WALL[q]!) F.WALL[q] = hc;
          } else if (dh < -2.5 && dist < F.RIM[q]!) F.RIM[q] = dist;
        }
      }
    }
  }
  // what people built
  for (const kp of keep) {
    const reach = (kp.hx !== undefined ? Math.hypot(kp.hx, kp.hz!) : kp.r) + 8;
    const i0 = Math.max(0, Math.floor((kp.x - reach + M) / STEP));
    const i1 = Math.min(N - 1, Math.ceil((kp.x + reach + M) / STEP));
    const j0 = Math.max(0, Math.floor((kp.z - reach + M) / STEP));
    const j1 = Math.min(N - 1, Math.ceil((kp.z + reach + M) / STEP));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        // (the railway's right of way is a string of rounds: its ballast and bank reach past them)
        const dd = Math.max(0, keepDist(kp, i * STEP - M, j * STEP - M) - (kp.hx === undefined && kp.r === 5.2 ? 2.6 : 0));
        if (dd < F.KEEP[j * N + i]!) F.KEEP[j * N + i] = dd;
      }
    }
  }
  // where the game puts things: nothing solid may stand there
  const clear = (x: number, z: number, r: number): void => {
    const c = Math.ceil(r / STEP);
    const ci = Math.round((x + M) / STEP);
    const cj = Math.round((z + M) / STEP);
    for (let j = cj - c; j <= cj + c; j++) for (let i = ci - c; i <= ci + c; i++) if (i >= 0 && j >= 0 && i < N && j < N) F.CLR[j * N + i] = 1;
  };
  for (const s of SPAWNS) clear(s.x, s.z, 3);
  for (const s of COLLECTIBLES) clear(s.x, s.z, 3);
  for (const s of CONTAINERS) clear(s.x, s.z, 3);
  for (const p of POIS) clear(p.x, p.z, 7);
  for (let i = 0; i < LOOKOUTS.length; i += 2) clear(LOOKOUTS[i]!, LOOKOUTS[i + 1]!, 6);
  const camps = new Map<string, { x: number; z: number; y?: number }>();
  for (const s of SPAWNS) if (s.camp && !camps.has(s.camp)) camps.set(s.camp, s);
  const ways = waysOut(F, [...camps.values(), ...POIS]);
  for (let i = 0; i < ways.length; i += 2) clear(ways[i]!, ways[i + 1]!, 3);
  // the low sun: 14.4 degrees up in the west-south-west, and it never moves
  const sx = -0.8 / Math.hypot(0.8, 0.45);
  const sz = 0.45 / Math.hypot(0.8, 0.45);
  const rise = 0.235 / Math.hypot(0.8, 0.45);
  for (let j = 0; j < N; j += 2) {
    for (let i = 0; i < N; i += 2) {
      const k = j * N + i;
      let sh = 0;
      if (ZN[k] === FLOOR || ZN[k] === WATER) sh = 1;
      else {
        const y = H[k]! + 1;
        for (let dist = 6; dist < 520; dist += 6) {
          const hr = y + dist * rise;
          if (hr > 500) break;
          const ii = Math.round((i * STEP + sx * dist) / STEP);
          const jj = Math.round((j * STEP + sz * dist) / STEP);
          const hh = ii >= 0 && jj >= 0 && ii < N && jj < N ? H[jj * N + ii]! : g.heightAt(i * STEP - M + sx * dist, j * STEP - M + sz * dist);
          if (hh > hr) {
            sh = 1;
            break;
          }
        }
      }
      for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) if (i + di < N && j + dj < N) F.SHADE[(j + dj) * N + i + di] = sh;
    }
  }
  return F;
}

// ---------------------------------------------------------------- the sowing

/** Counts of what was sown; `?natlog` leaves them on `window.__country`. */
const TALLY: Record<string, number> = {};

export function scatterNature(d: Dresser, keep: KeepOut[]): void {
  const g = d.ground;
  for (const k in TALLY) delete TALLY[k];
  // ?kit: the whole kit stood in rows on a cleared flat of the North Mesa, for looking at
  const kit = typeof location !== 'undefined' && new URLSearchParams(location.search).has('kit');
  if (kit) {
    const at = findKitGround(g);
    keep = [...keep, { x: at.x, z: at.z, r: 0, hx: 36, hz: 22, yaw: 0 }];
    layKit(d, at.x, at.z);
  }
  const F = readLand(g, keep);
  // ?natoff=trees,rock,scrub,ground: leave a layer unsown, to weigh what each costs
  const off = typeof location !== 'undefined' ? (new URLSearchParams(location.search).get('natoff') ?? '').split(',') : [];
  // The pair in the view from the yard gate. Keep the feed ground free
  // of scrub without changing the random stream for the rest of the map.
  const yardCattle = off.includes('sib') ? [] : [
    [425.45, 258.3, 2.02, 1.052, 0x924024, 2],
    [429.65, 271.95, Math.PI, 1, 0x46251d, 0],
  ] as const;
  let rng = new Rng(1);
  const R = (a: number, b: number): number => rng.range(a, b);
  /** Begin the draws of one spot: all that is drawn until the next call depends on its layer and its number alone. */
  const spot = (layer: number, i: number, j = 0): void => {
    rng = new Rng(hash3(layer, i, j) * 4294967296);
  };
  /** The number of a grid line. */
  const nth = (v: number, step: number): number => Math.floor(v / step + 0.5);
  const at = (x: number, z: number): number => {
    const i = Math.min(N - 1, Math.max(0, Math.round((x + M) / STEP)));
    const j = Math.min(N - 1, Math.max(0, Math.round((z + M) / STEP)));
    return j * N + i;
  };
  // triangles modelled into the cells since the last count: `count` books them to the thing just built
  let built = 0;
  const count = (name: string, n = 1): void => {
    TALLY[name] = (TALLY[name] ?? 0) + n;
    if (built) TALLY[`${name} tris`] = (TALLY[`${name} tris`] ?? 0) + built;
    built = 0;
  };

  // ---- claimed ground: big things, so later ones keep off
  const claims = new Map<number, number[]>();
  const bucket = (x: number, z: number): number => (Math.floor(x / 4) + 64) * 1024 + Math.floor(z / 4) + 64;
  const claim = (x: number, z: number, r: number): void => {
    const b = bucket(x, z);
    let a = claims.get(b);
    if (!a) claims.set(b, (a = []));
    a.push(x, z, r);
  };
  const taken = (x: number, z: number, r: number): boolean => {
    for (let dz = -8; dz <= 8; dz += 4) {
      for (let dx = -8; dx <= 8; dx += 4) {
        const a = claims.get(bucket(x + dx, z + dz));
        if (!a) continue;
        for (let i = 0; i < a.length; i += 3) {
          const rr = r + a[i + 2]!;
          const ex = a[i]! - x;
          const ez = a[i + 1]! - z;
          if (ex * ex + ez * ez < rr * rr) return true;
        }
      }
    }
    return false;
  };

  /** Ground a small thing may stand on: off the roads, out of the keep-outs, not a wall, not water. */
  const open = (x: number, z: number, roadPad = 0.4, keepPad = 0.3): boolean => {
    const k = at(x, z);
    const zn = F.ZN[k]!;
    if (zn === WATER || zn === CLIFF) return false;
    if (F.KEEP[k]! < keepPad + 2.5) {
      // near something built: ask exactly
      for (const kp of keep) if (keepDist(kp, x, z) < keepPad) return false;
    }
    return roadEdge(x, z) >= roadPad;
  };
  /**
   * Is this the middle of a path less than PATH metres wide? A path: one can walk on through it, and to both sides,
   * nearer together than that, there is a wall, a drop, the river or something built. (The foot of a wall is none,
   * nor is a blind corner: rock may lie there.)
   */
  const PATH = 6;
  const free = new Float64Array(16);
  const narrow = (x: number, z: number): boolean => {
    const y0 = g.heightAt(x, z);
    for (let a = 0; a < 16; a++) {
      const dx = Math.cos((a * Math.PI) / 8);
      const dz = Math.sin((a * Math.PI) / 8);
      let y = y0;
      let n = 0;
      for (; n < PATH; n++) {
        const px = x + dx * (n + 1);
        const pz = z + dz * (n + 1);
        const h = g.heightAt(px, pz);
        if (Math.abs(h - y) > 1 || h < RIVER_Y + 0.25 || F.KEEP[at(px, pz)]! <= 0) break;
        y = h;
      }
      free[a] = n;
    }
    for (let a = 0; a < 8; a++) if (free[a]! + free[a + 8]! < PATH && free[a + 4]! >= 3 && free[(a + 12) % 16]! >= 3) return true;
    return false;
  };
  /** Does the ground fall away beside a trunk here, so that it would stand over an edge? (A hollow of 60 cm it can be sunk into.) */
  const hangs = (x: number, z: number): boolean => {
    const y = g.heightAt(x, z) - 0.62;
    for (let a = 0; a < 8; a++) if (g.heightAt(x + 0.8 * Math.cos((a * Math.PI) / 4), z + 0.8 * Math.sin((a * Math.PI) / 4)) < y) return true;
    return false;
  };
  /** Ground a solid thing may stand on. */
  const openBig = (x: number, z: number, r: number, roadPad: number): boolean => {
    const k = at(x, z);
    if (F.CLR[k]) return false;
    if (!open(x, z, roadPad + Math.min(r, 1), 1.5 + Math.min(r, 1.5))) return false;
    return !taken(x, z, r) && !(r >= 0.9 && narrow(x, z));
  };

  // ---- colours
  const tuftTint = (k: number, y: number): RGB => {
    const zn = F.ZN[k]!;
    const wet = zn === FLOOR ? Math.max(1 - F.WET[k]! / 12, y - RIVER_Y < 2.4 ? 1 : 0) : y - RIVER_Y < 4.5 ? 1 : 0;
    const lush = Math.max(wet, F.SHADE[k] && zn !== FLOOR ? 0.3 : 0) * R(0.6, 1);
    const v = R(0.82, 1.14);
    const dead = rng.chance(0.14) ? 1 : 0;
    // straw to dusty green; a few gone grey
    return [v * (1 - 0.3 * lush) * (dead ? 0.88 : 1), v * (1 - 0.04 * lush) * (dead ? 0.86 : 1), v * (1 - 0.3 * lush + (dead ? 0.25 : 0)) * (zn === BENCH ? 1.12 : 1)];
  };
  const rockCol = (k: number, y: number, dust = 0): RGB => {
    const zn = F.ZN[k]!;
    const wall = F.WALL[k]!;
    // a rock lies under the bed it fell from: somewhere up the wall beside it, or the cap rock of the flat it sits on
    const up = wall > y + 4 ? R(0, 1) ** 1.6 * Math.min(wall - y, 90) : zn === FLOOR ? R(0, 60) : R(-6, 3);
    // weathered: a fallen rock is duller and dustier than the fresh face of its bed
    const c = shade(mixCol(bedColour(y + up), zn === FLOOR ? DUST_FLOOR : ROCK_TAN, R(0.4, 0.62)), R(0.9, 1.1));
    // small stones have weathered further, toward the dust they lie in
    return dust ? mixCol(fallen(c), zn === FLOOR ? DUST_FLOOR : DUST_TOP, dust * R(0.7, 1.1)) : fallen(c);
  };

  // ---- small things, used by every layer for skirts
  const putTuft = (x: number, z: number, big = 1): void => {
    if (!open(x, z)) return;
    const k = at(x, z);
    const y = g.heightAt(x, z);
    const u = rng.next();
    // three sizes: seedlings, the common run, a few old ones
    const s = (u < 0.25 ? R(0.45, 0.7) : u < 0.9 ? R(0.75, 1.15) : R(1.2, 1.6)) * big;
    d.put('grass_a', x, y - F.SL[k]! * 0.12, z, R(0, 6.3), s, tuftTint(k, y), s * R(0.75, 1.3), R(-0.12, 0.12));
    count('tuft');
  };
  const putStones = (x: number, z: number, big = 1): void => {
    if (!open(x, z, 0.1)) return;
    const k = at(x, z);
    const y = g.heightAt(x, z);
    const sl = F.SL[k]!;
    const s = R(0.7, 1.5) * big;
    // lie along the slope: turn so the kind's x axis points uphill, then roll by the slope
    const flip = rng.chance(0.5);
    const yaw = sl > 0.06 ? Math.atan2(-F.GZ[k]!, F.GX[k]!) + (flip ? Math.PI : 0) : R(0, 6.3);
    d.put('stones', x, y - 0.01 - sl * 0.04, z, yaw, s, rockCol(k, y, 0.7), s * R(0.8, 1.4), 0, sl > 0.06 ? Math.atan(sl) * (flip ? -1 : 1) : 0);
    count('stones');
  };
  /** Where a small stone `r` across lies: low enough for its lower side, or null on the lip of a drop. */
  const bedOf = (x: number, z: number, y: number, r: number): number | null => {
    let low = y;
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) low = Math.min(low, g.heightAt(x + i * r, z + j * r));
    return y - low > r * 1.6 ? null : low + r * 0.12;
  };
  const putStone = (x: number, z: number, big = 1): void => {
    if (!open(x, z, 0.5)) return;
    const k = at(x, z);
    const y = g.heightAt(x, z);
    const s = R(0.6, 1.5) * big;
    // modelled into the cell, not a kind of its own: a still thing costs no draw there
    const col = rockCol(k, y, 0.3);
    const flat = rng.chance(0.6);
    const bed = bedOf(x, z, y, 0.3 * s);
    build(x, z, Math.min(y - F.SL[k]! * 0.15, bed ?? y), (m) => rock(bed === null ? new MeshBuilder() : m, rng, 0.34 * s, (flat ? 0.16 : 0.27) * s * R(0.8, 1.25), 0.27 * s, col, { style: flat && !clumped ? 'slab' : 'boulder', sink: 0.35, cheap: true }), 0.7);
    count('stone');
  };
  const putBunch = (x: number, z: number): void => {
    if (!open(x, z, 0.8)) return;
    const k = at(x, z);
    const y = g.heightAt(x, z);
    const s = R(0.75, 1.4);
    d.put('bunch', x, y - F.SL[k]! * 0.15, z, R(0, 6.3), s, tuftTint(k, y), s * R(0.8, 1.2), R(-0.1, 0.1));
    count('bunch');
  };
  /** Grass and stones gathered at the foot of something. */
  const skirt = (x: number, z: number, r: number, tufts: number, stones: number): void => {
    for (let i = 0; i < tufts; i++) {
      const a = R(0, 6.3);
      const dd = r + R(0.05, 0.55);
      putTuft(x + Math.cos(a) * dd, z + Math.sin(a) * dd, R(0.9, 1.3));
    }
    for (let i = 0; i < stones; i++) {
      const a = R(0, 6.3);
      const dd = r + R(0.1, 0.9);
      putStones(x + Math.cos(a) * dd, z + Math.sin(a) * dd);
    }
  };

  const SCRUB_TINT: Record<string, RGB> = {
    // (dusty: at its full tone the low sun made paper of every bush)
    sage: [0.58, 0.66, 0.62],
    pale: [0.74, 0.77, 0.66],
    rabbit: [1.14, 1.04, 0.6],
    grease: [0.84, 0.95, 0.7],
    black: [0.8, 0.8, 0.6],
    dry: [1.08, 0.98, 0.7],
  };
  const putScrub = (x: number, z: number, kind: 'sage_a' | 'sage_b' | 'sage_c', tint: RGB, big = 1): boolean => {
    if (!open(x, z, 1.1, 1.0) || taken(x, z, 0.3)) return false;
    const k = at(x, z);
    const y = g.heightAt(x, z);
    const s = R(0.8, 1.5) * big;
    const v = R(0.86, 1.12);
    const t: RGB = [tint[0] * v, tint[1] * v, tint[2] * v];
    const yaw = R(0, 6.3);
    const tall = s * R(0.8, 1.25), lean = R(-0.1, 0.1);
    // Still seed the rest of the clump beyond the feet of the steer.
    if (yardCattle.some(([cx, cz]) => (cx - x) ** 2 + (cz - z) ** 2 < 1.55 ** 2)) return true;
    d.put(kind, x, y - F.SL[k]! * 0.2, z, yaw, s, t, tall, lean);
    count(kind);
    // (a bush claims no ground, but what is set down last should not stand in one)
    const b = bucket(x, z);
    let a = brush.get(b);
    if (!a) brush.set(b, (a = []));
    a.push(x, z);
    return true;
  };
  const brush = new Map<number, number[]>();
  const inBrush = (x: number, z: number, r: number): boolean => {
    for (let dz = -4; dz <= 4; dz += 4) {
      for (let dx = -4; dx <= 4; dx += 4) {
        const a = brush.get(bucket(x + dx, z + dz));
        if (!a) continue;
        for (let i = 0; i < a.length; i += 2) if (Math.hypot(a[i]! - x, a[i + 1]! - z) < r) return true;
      }
    }
    return false;
  };

  // ---- static things, modelled afresh each time into the cell's mesh
  /** Model a plant into its cell and note what it drew for the camera's arm (lens-logic.ts); draws nothing random. */
  const plant = (m: MeshBuilder, fn: () => void): void => {
    const from = m.count;
    fn();
    notePlant(m.pos, from);
  };
  const build = (x: number, z: number, y: number, fn: (m: MeshBuilder) => void, tiltToSlope = 0, yaw = R(0, 6.3)): void => {
    const k = at(x, z);
    d.place(
      x,
      z,
      yaw,
      (m) => {
        if (tiltToSlope) {
          // lean with the ground: the cell frame is already turned by yaw, so turn the gradient into it
          const c = Math.cos(yaw);
          const s = Math.sin(yaw);
          const gx = F.GX[k]! * c - F.GZ[k]! * s;
          const gz = F.GX[k]! * s + F.GZ[k]! * c;
          m.rotate(Math.atan(gz) * tiltToSlope, 0, -Math.atan(gx) * tiltToSlope);
        }
        const before = m.idx.length;
        fn(m);
        built += (m.idx.length - before) / 3;
      },
      y,
    );
  };
  /**
   * A big rock as a body meets it: an upright drum of radius `r` about (x, z), its top cut to the rock
   * drawn in `m` from the index `from` on, and drawn in where the rock is narrower. (Under a flat top he
   * stood up to 0.7 m over the block's low side.) Draws nothing random.
   */
  const rockSolid = (m: MeshBuilder, from: number, x: number, y: number, z: number, r: number): void => {
    /** The top of the drawing over (dx, dz), over the foot; -Infinity beside it. */
    const topAt = (dx: number, dz: number): number => {
      let top = -Infinity;
      for (let i = from; i < m.idx.length; i += 3) {
        const [a, b, c] = [m.idx[i]! * 3, m.idx[i + 1]! * 3, m.idx[i + 2]! * 3];
        const [ax, az, bx, bz, cx, cz] = [m.pos[a]! - x - dx, m.pos[a + 2]! - z - dz, m.pos[b]! - x - dx, m.pos[b + 2]! - z - dz, m.pos[c]! - x - dx, m.pos[c + 2]! - z - dz];
        const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
        if (Math.abs(area) < 1e-7) continue;
        const u = (bx * cz - bz * cx) / area;
        const v = (cx * az - cz * ax) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        top = Math.max(top, u * m.pos[a + 1]! + v * m.pos[b + 1]! + (1 - u - v) * m.pos[c + 1]! - y);
      }
      return top;
    };
    const pts: [number, number, number][] = [];
    for (let i = 0; i < 12; i++) {
      const [c, s] = [Math.cos((i / 6) * Math.PI), Math.sin((i / 6) * Math.PI)];
      let k = r;
      while (k > r * 0.4 && topAt(c * k, s * k) < 0.2) k -= r * 0.05;
      pts.push([c * k, -0.5, s * k], [c * k, Math.max(0.2, topAt(c * k, s * k)), s * k]);
    }
    // its own corners, where they stand inside the drum
    const seen = new Set<string>();
    for (let i = from; i < m.idx.length; i++) {
      const a = m.idx[i]! * 3;
      const p: [number, number, number] = [m.pos[a]! - x, m.pos[a + 1]! - y, m.pos[a + 2]! - z];
      const key = p.map((v) => v.toFixed(2)).join();
      if (p[1] < 0.2 || Math.hypot(p[0], p[2]) > r || seen.has(key)) continue;
      seen.add(key);
      pts.push(p);
    }
    d.hull(x, z, 0, y, pts);
  };
  const putRock = (x0: number, z0: number, r: number, o: RockOpts & { flat?: number; col?: RGB; solid?: boolean } = {}): void => {
    let [x, z] = [x0, z0];
    const k = at(x, z);
    let y = g.heightAt(x, z);
    const sl = F.SL[k]!;
    const style = o.style ?? 'boulder';
    const ry = r * (o.flat ?? (style === 'slab' ? R(0.3, 0.5) : style === 'block' ? R(0.8, 1.5) : style === 'cobble' ? R(0.7, 1.0) : R(0.95, 1.6)));
    // On a slope it lies as deep as its lower edge asks. (Set by the ground under its middle, a boulder on a bank stood
    // half in the air like a shelf.) Never more than half its height deeper, and never left out: one by the Needles is all that
    // stands between a runner and the edge (rails.world.test.ts).
    let low = y;
    /** How many of eight points round its foot have nothing under them, and which way they lie. */
    const over = { n: 0, x: 0, z: 0 };
    const feel = (): number => {
      low = y;
      const under: number[] = [];
      for (let i = 0; i < 8; i++) low = Math.min(low, (under[i] = g.heightAt(x + Math.cos(i * 0.785) * r * 0.85, z + Math.sin(i * 0.785) * r * 0.85)));
      const set = Math.max(Math.min(y - sl * r * 0.5, low + 0.28 * ry), y - sl * r * 0.5 - ry * 0.5);
      over.n = over.x = over.z = 0;
      under.forEach((h, i) => {
        if (h > set - 0.32 * ry - 0.1) return;
        over.n++;
        over.x += Math.cos(i * 0.785);
        over.z += Math.sin(i * 0.785);
      });
      return set;
    };
    let lie = feel();
    // (On the lip of a drop it hung over it, whole boulders of it in the air. One nobody can stand on is drawn back to where
    // the ground carries it; and one that has no such place is not drawn. All it draws from the stream is drawn all the same.)
    const firm = !!o.solid && r >= 0.95;
    for (let i = 0; i < 3 && over.n && !firm; i++) {
      const l = Math.hypot(over.x, over.z) || 1;
      x -= (over.x / l) * r * 0.6;
      z -= (over.z / l) * r * 0.6;
      y = g.heightAt(x, z);
      lie = feel();
    }
    const gone = !firm && (over.n > 2 || (x !== x0 && (roadEdge(x, z) < 1.5 + r || keep.some((q) => keepDist(q, x, z) < r))));
    const col = o.col ?? rockCol(k, y, r < 0.4 ? 0.4 : r < 0.8 ? 0.15 : 0);
    const drawn: { m: MeshBuilder | null; from: number } = { m: null, from: 0 };
    build(
      x,
      z,
      lie,
      (m) => {
        drawn.m = m;
        drawn.from = m.idx.length;
        m.rotate(R(-0.16, 0.16), 0, R(-0.16, 0.16));
        rock(gone ? new MeshBuilder() : m, rng, r * R(0.85, 1.2), ry, r * R(0.75, 1.1), col, { style, sink: o.sink ?? 0.32, cheap: o.cheap ?? r < 0.4, seam: o.seam ?? (r > 0.7 && rng.chance(0.3) ? 0xdcb08a : undefined) });
      },
      0.7,
    );
    claim(x0, z0, r * 0.9);
    if (o.solid && r >= 0.95 && ry > 0.9 && drawn.m) rockSolid(drawn.m, drawn.from, x, y, z, r * 0.78);
    count(r < 0.4 ? 'scree' : 'rock');
  };
  /** A block pile: one rock, smaller ones leaning on it, stones and grass at its foot. */
  const rockGroup = (x: number, z: number, r: number, o: RockOpts & { solid?: boolean; roadPad?: number; col?: RGB } = {}): void => {
    putRock(x, z, r, o);
    const kids = r > 0.5 ? rng.int(2, 4) + (r > 1.2 ? 2 : 0) : rng.int(0, 2);
    const a0 = R(0, 6.3);
    for (let i = 0; i < kids; i++) {
      const a = a0 + i * R(1.2, 2.6);
      const cr = r * R(0.28, 0.6);
      const dd = r * 0.8 + cr * R(0.5, 1.0);
      const cx = x + Math.cos(a) * dd;
      const cz = z + Math.sin(a) * dd;
      if (!open(cx, cz, (o.roadPad ?? 2) + cr, 1 + cr)) continue;
      putRock(cx, cz, cr, { style: o.style === 'cobble' ? 'cobble' : rng.chance(0.5) ? 'block' : 'boulder' });
    }
    if (r > 0.45) skirt(x, z, r, rng.int(1, 3 + Math.floor(r * 2)), rng.int(2, 4 + Math.floor(r * 3)));
  };

  // ================================================================ landmarks
  // A few findable things, set before anything else: balanced rocks off the
  // roads, cairns beside them, a great fallen block here and there at a wall's foot.
  const marks: number[] = [];
  const farFromMarks = (x: number, z: number, r: number): boolean => {
    for (let i = 0; i < marks.length; i += 2) if (Math.hypot(marks[i]! - x, marks[i + 1]! - z) < r) return false;
    return true;
  };
  // a giant saguaro stands sentinel where a yard wants one, a young one in its lee: the nearest open ground to each spot
  for (let i = 0; i < SENTINELS.length && !off.includes('trees'); i += 2) {
    spot(LAYER.sentinel, i);
    for (let t = 0; t < 90; t++) {
      const a = t * 2.4;
      const dd = 0.2 * t;
      const x = SENTINELS[i]! + Math.cos(a) * dd;
      const z = SENTINELS[i + 1]! + Math.sin(a) * dd;
      if (F.SL[at(x, z)]! > 0.4 || !openBig(x, z, 1.1, 3)) continue;
      const y = g.heightAt(x, z);
      const h = R(6.6, 7.6);
      build(x, z, y, (m) => plant(m, () => saguaro(m, rng, h, 3)));
      d.post(x, y, z, 0.45, 3);
      claim(x, z, 0.9);
      skirt(x, z, 0.4, 3, 3);
      const cx = x + Math.cos(a + 2) * 2.6;
      const cz = z + Math.sin(a + 2) * 2.6;
      if (openBig(cx, cz, 0.6, 3)) {
        const ch = R(1.8, 2.6);
        const cy = g.heightAt(cx, cz);
        build(cx, cz, cy, (m) => plant(m, () => saguaro(m, rng, ch, 0)));
        d.post(cx, cy, cz, 0.3, ch);
        claim(cx, cz, 0.6);
      }
      count('sentinel');
      break;
    }
  }
  // Their places are found first and set in the order of a chance each has of its own. (Set from north to
  // south, each kept the next one off: one more in the north could move every one down the map.)
  const finds: { x: number; z: number; i: number; j: number; kind: 'cairn' | 'balanced' | 'fall'; turn: number }[] = [];
  for (let gz = 0; gz < (off.includes('rock') ? 0 : ZONE); gz += 9) {
    for (let gx = 0; gx < ZONE; gx += 9) {
      const i = nth(gx, 9);
      const j = nth(gz, 9);
      spot(LAYER.mark, i, j);
      const x = gx + R(0, 9);
      const z = gz + R(0, 9);
      const u = rng.next();
      const turn = rng.next();
      const k = at(x, z);
      const zn = F.ZN[k]!;
      if (zn < FLOOR || F.SL[k]! > 0.28) continue;
      const edge = roadEdge(x, z);
      if (edge > 1.3 && edge < 2.8 && u < 0.5 && F.KEEP[k]! > 4) finds.push({ x, z, i, j, kind: 'cairn', turn });
      else if ((zn === TOP || zn === BENCH || zn === HIGH) && edge > 7 && edge < 13.9 && u < 0.35 && F.KEEP[k]! > 12 && F.RIM[k]! > 9 && F.FOOT[k]! > 12) finds.push({ x, z, i, j, kind: 'balanced', turn });
      else if (F.FOOT[k]! > 5 && F.FOOT[k]! < 11 && F.WALL[k]! - F.H[k]! > 25 && u < 0.3 && edge > 9 && F.KEEP[k]! > 10) finds.push({ x, z, i, j, kind: 'fall', turn });
    }
  }
  finds.sort((a, b) => a.turn - b.turn);
  for (const { x, z, i, j, kind } of finds) {
    spot(LAYER.markSet, i, j);
    if (kind === 'cairn') {
      // a trail cairn at the roadside
      if (!farFromMarks(x, z, 70) || !openBig(x, z, 0.5, 0.6)) continue;
      const k = at(x, z);
      const y = g.heightAt(x, z);
      const h = R(0.65, 1.05);
      build(x, z, y, (m) => cairn(m, rng, h, rockCol(k, y)));
      d.post(x, y, z, h * 0.26, h * 0.8);
      claim(x, z, h * 0.35);
      skirt(x, z, h * 0.3, 3, 3);
    } else if (kind === 'balanced') {
      // a balanced rock, in sight of the road but not on it
      if (!farFromMarks(x, z, 85) || !openBig(x, z, 2, 4)) continue;
      const y = g.heightAt(x, z);
      const h = R(3.4, 5.6);
      build(x, z, y, (m) => balancedRock(m, rng, h, y));
      d.post(x, y, z, h * 0.22, h);
      // and its foot: the two lowest beds stand out to 0.4 h, twice the waist (a body walked into them)
      d.post(x, y - 0.3, z, h * 0.36, h * 0.27 + 0.3);
      claim(x, z, h * 0.34);
      for (let n = 0; n < 5; n++) {
        const a = R(0, 6.3);
        const dd = h * R(0.35, 0.8);
        if (open(x + Math.cos(a) * dd, z + Math.sin(a) * dd, 3, 2)) rockGroup(x + Math.cos(a) * dd, z + Math.sin(a) * dd, R(0.3, 0.8), { style: 'block' });
      }
      skirt(x, z, h * 0.3, 6, 5);
    } else {
      // a great block come down off the wall, its litter round it
      if (!farFromMarks(x, z, 95) || !openBig(x, z, 3, 5)) continue;
      rockGroup(x, z, R(2.0, 3.1), { style: 'block', solid: true, sink: 0.25, roadPad: 4 });
      for (let n = 0; n < 4; n++) {
        const a = R(0, 6.3);
        const dd = R(3, 6.5);
        const cx = x + Math.cos(a) * dd;
        const cz = z + Math.sin(a) * dd;
        const cr = R(0.6, 1.3);
        if (openBig(cx, cz, cr, 4)) rockGroup(cx, cz, cr, { style: 'block', solid: true, roadPad: 4 });
      }
    }
    marks.push(x, z);
    count(kind);
  }

  // ================================================================ trees and cactus
  const TREE_STEP = 4;
  const trees = (name: string, x: number, z: number, y: number, s: number, trunkR: number, trunkH: number, crown: number): void => {
    if (hangs(x, z)) return;
    const v = R(0.9, 1.1);
    // (drawn in the same order as ever: the turn is the first draw after v)
    const yaw = R(0, 6.3);
    d.put(name, x, y, z, yaw, s, [v * R(0.94, 1.06), v, v * R(0.92, 1.05)], s * R(0.88, 1.15), R(-0.05, 0.05));
    d.post(x, y, z, trunkR * s, trunkH * s);
    // (the camera's arm keeps out of its crown by what it draws, as of every plant: game/lens.ts)
    claim(x, z, trunkR * s + 0.5);
    // the litter under a tree: grass in its lee, a stone or two
    skirt(x, z, 0.4, rng.int(2, 5), 1);
    for (let i = 0; i < 3; i++) {
      const a = R(0, 6.3);
      putTuft(x + Math.cos(a) * R(1, crown * s), z + Math.sin(a) * R(1, crown * s));
    }
    count(name.replace(/_.$/, ''));
  };
  for (let gz = -M; gz < (off.includes('trees') ? -M : ZONE + M); gz += TREE_STEP) {
    for (let gx = -M; gx < ZONE + M; gx += TREE_STEP) {
      spot(LAYER.tree, nth(gx, TREE_STEP), nth(gz, TREE_STEP));
      const x = gx + R(0, TREE_STEP);
      const z = gz + R(0, TREE_STEP);
      const u = rng.next() / (TREE_STEP * TREE_STEP); // compare against densities per square metre
      const k = at(x, z);
      const zn = F.ZN[k]!;
      if (zn < STEEP) continue;
      const sl = F.SL[k]!;
      const y = F.H[k]!;
      const grove = f01(x / 60 + 3, z / 60 + 40, 2);
      const garden = f01(x / 70 - 7, z / 70 + 19, 3);
      const stony = F.STONY[k]!;
      const shadeK = F.SHADE[k]!;
      const rim = F.RIM[k]!;
      const foot = F.FOOT[k]!;
      const wet = F.WET[k]!;
      const bank = y - RIVER_Y;
      // densities per square metre, in the order they are tried
      let juniper = 0;
      let cotton = 0;
      let mesq = 0;
      let will = 0;
      let dead = 0;
      let sag = 0;
      let pear = 0;
      let barrel = 0;
      let cho = 0;
      let yuc = 0;
      let aga = 0;
      let oco = 0;
      if (zn === TOP || zn === HIGH) {
        juniper = (0.0003 + 0.0033 * smoothstep(0.56, 0.72, grove)) * (rim < 12 ? 2.2 : 1) * (foot < 14 ? 2.5 : 1) * (shadeK ? 1.5 : 1) * (zn === HIGH ? 2.5 : 1);
        mesq = 0.00025 + 0.0012 * smoothstep(0.6, 0.75, grove) * (shadeK ? 1 : 0.4);
        dead = 0.0003 + (rim < 8 ? 0.0012 : 0);
        sag = (zn === HIGH ? 0.1 : shadeK ? 0.55 : 1) * (0.0004 + 0.0035 * smoothstep(0.5, 0.7, garden));
        pear = 0.0007 + 0.0045 * smoothstep(0.45, 0.68, garden);
        barrel = 0.0003 + 0.0025 * smoothstep(0.5, 0.7, garden);
        cho = 0.0012 * smoothstep(0.5, 0.7, garden);
        yuc = 0.0016 + 0.002 * smoothstep(0.5, 0.75, stony);
        aga = rim < 10 ? 0.004 : 0.0004;
        oco = 0.0002 + 0.0015 * smoothstep(0.55, 0.75, garden);
      } else if (zn === BENCH) {
        juniper = 0.0004;
        dead = 0.0016;
        pear = 0.003;
        barrel = 0.0015;
        cho = 0.002;
        aga = 0.0035;
        oco = 0.0028;
        yuc = 0.001;
      } else if (zn === FLOOR) {
        const near = wet < 9 || bank < 2.4;
        cotton = near ? 0.02 * (bank > 0.5 ? 1 : 0) : bank < 7 ? 0.003 : 0.0003;
        will = wet < 6 || bank < 1.8 ? 0.022 : 0.0008;
        mesq = near ? 0.001 : 0.0016 + 0.003 * smoothstep(0.55, 0.72, grove);
        dead = 0.0011;
        yuc = 0.0006;
        pear = 0.0007;
      } else if (zn === STEEP) {
        juniper = y > 200 ? 0.0012 : 0.0002;
        dead = 0.0008;
        aga = 0.002;
        oco = 0.0012;
        yuc = 0.0008;
        // the cut bank of the river: willows hold it
        if (bank < 4.5) will = 0.03;
      } else {
        // the draws and ramps
        juniper = 0.0018;
        mesq = 0.0008;
        dead = 0.0008;
        pear = 0.001;
        yuc = 0.0012;
        aga = 0.001;
      }
      let acc = 0;
      if (u < (acc += juniper)) {
        if (sl > 0.75 || !openBig(x, z, 1.6, 4)) continue;
        const giant = rng.chance(0.06);
        trees(`juniper_${rng.pick(['a', 'b', 'c'])}`, x, z, g.heightAt(x, z) - sl * 0.3, (giant ? 1.5 : 1) * R(0.75, 1.2), 0.24, 3, 2.2);
      } else if (u < (acc += cotton)) {
        if (sl > 0.5 || !openBig(x, z, 2.6, 4)) continue;
        const giant = rng.chance(0.08);
        // (the yellow crown is the one bright note of the country: by the water, and nowhere else)
        const gold = rng.pick(['a', 'b', 'b']);
        trees(`cottonwood_${wet < 9 || bank < 2.4 ? gold : 'a'}`, x, z, g.heightAt(x, z), (giant ? 1.45 : 1) * R(0.72, 1.15), 0.34, 4.5, 3.5);
      } else if (u < (acc += mesq)) {
        if (sl > 0.45 || !openBig(x, z, 2, 4.5)) continue;
        trees(`mesquite_${rng.pick(['a', 'b', 'c'])}`, x, z, g.heightAt(x, z), R(0.8, 1.3), 0.3, 2.4, 2.6);
      } else if (u < (acc += will)) {
        if (sl > 1.1 || !open(x, z, 3, 1.5) || taken(x, z, 1)) continue;
        const v = R(0.88, 1.1);
        // thickets: a willow rarely stands alone
        const nn = rng.int(1, 3);
        for (let i = 0; i < nn; i++) {
          const wx = x + (i ? R(-2.2, 2.2) : 0);
          const wz = z + (i ? R(-2.2, 2.2) : 0);
          if (!open(wx, wz, 3, 1.5) || F.ZN[at(wx, wz)]! === WATER) continue;
          const s = R(0.7, 1.35);
          d.put('willow_a', wx, g.heightAt(wx, wz), wz, R(0, 6.3), s, [v, v * R(0.95, 1.05), v * R(0.85, 1.1)], s * R(0.85, 1.2), R(-0.06, 0.06));
          claim(wx, wz, 0.5);
          count('willow');
        }
        skirt(x, z, 0.5, 3, 1);
      } else if (u < (acc += dead)) {
        if (sl > 0.7 || !openBig(x, z, 0.9, 3.5)) continue;
        const yy = g.heightAt(x, z);
        const h = R(2.4, 4.4) * (rng.chance(0.08) ? 1.4 : 1);
        const what = rng.next();
        if (what < 0.62) {
          build(x, z, yy - sl * 0.2, (m) => plant(m, () => snag(m, rng, h)));
          d.post(x, yy, z, h * 0.07, h * 0.8);
          claim(x, z, 0.6);
          skirt(x, z, 0.3, 2, 2);
          count('snag');
        } else if (what < 0.84) {
          const L = R(1.6, 3.4);
          build(x, z, yy - 0.04, (m) => log(m, rng, L), 1);
          claim(x, z, L * 0.4);
          skirt(x, z, 0.4, 3, 1);
          count('log');
        } else {
          build(x, z, yy, (m) => stump(m, rng, R(0.35, 0.7)));
          claim(x, z, 0.4);
          skirt(x, z, 0.25, 2, 1);
          count('stump');
        }
      } else if (u < (acc += sag)) {
        if (sl > 0.4 || !openBig(x, z, 1.1, 3.5) || hangs(x, z)) continue;
        const yy = g.heightAt(x, z);
        const h = rng.chance(0.07) ? R(7, 8.6) : R(0, 1) < 0.3 ? R(1.6, 3.2) : R(3.6, 6.4);
        build(x, z, yy, (m) => plant(m, () => saguaro(m, rng, h)));
        d.post(x, yy, z, 0.3 + h * 0.02, Math.min(h, 3));
        claim(x, z, 0.8);
        // a young one or two in the lee of an old one
        if (h > 5 && rng.chance(0.5)) {
          const a = R(0, 6.3);
          const cx = x + Math.cos(a) * R(1.8, 3.5);
          const cz = z + Math.sin(a) * R(1.8, 3.5);
          if (openBig(cx, cz, 0.6, 3.5) && !hangs(cx, cz)) {
            const ch = R(1.2, 2.6);
            const cy = g.heightAt(cx, cz);
            build(cx, cz, cy, (m) => plant(m, () => saguaro(m, rng, ch, 0)));
            d.post(cx, cy, cz, 0.3, ch);
            claim(cx, cz, 0.6);
            count('saguaro');
          }
        }
        skirt(x, z, 0.35, 2, 2);
        count('saguaro');
      } else if (u < (acc += pear + barrel + cho)) {
        if (sl > 0.6 || !open(x, z, 2, 1.2) || F.CLR[k] || taken(x, z, 0.7)) continue;
        const pick = R(0, pear + barrel + cho);
        // a colony: cactus comes in patches
        const nn = pick < pear ? rng.int(1, 4) : rng.int(1, 2);
        for (let i = 0; i < nn; i++) {
          const cx = x + (i ? R(-2.4, 2.4) : 0);
          const cz = z + (i ? R(-2.4, 2.4) : 0);
          if (i && (!open(cx, cz, 2, 1.2) || taken(cx, cz, 0.6))) continue;
          const cy = g.heightAt(cx, cz) - F.SL[at(cx, cz)]! * 0.15;
          if (pick < pear) build(cx, cz, cy, (m) => plant(m, () => pricklyPear(m, rng, R(0.85, 1.5))));
          else if (pick < pear + barrel) build(cx, cz, cy, (m) => plant(m, () => barrelCactus(m, rng, R(0.45, 0.95))));
          else build(cx, cz, cy, (m) => plant(m, () => cholla(m, rng, R(0.9, 1.7))));
          claim(cx, cz, 0.55);
          if (rng.chance(0.6)) skirt(cx, cz, 0.4, 1, 1);
          count(pick < pear ? 'pear' : pick < pear + barrel ? 'barrel' : 'cholla');
        }
      } else if (u < (acc += yuc + aga + oco)) {
        if (sl > 0.75 || !open(x, z, 1.8, 1) || taken(x, z, 0.6)) continue;
        const pick = R(0, yuc + aga + oco);
        const name = pick < yuc ? 'yucca' : pick < yuc + aga ? 'agave' : 'ocotillo';
        const nn = name === 'agave' ? rng.int(1, 3) : 1;
        for (let i = 0; i < nn; i++) {
          const cx = x + (i ? R(-1.4, 1.4) : 0);
          const cz = z + (i ? R(-1.4, 1.4) : 0);
          if (i && (!open(cx, cz, 1.8, 1) || taken(cx, cz, 0.5))) continue;
          const s = R(0.75, 1.3) * (i ? 0.7 : 1);
          const v = R(0.9, 1.1);
          d.put(name, cx, g.heightAt(cx, cz) - F.SL[at(cx, cz)]! * 0.15, cz, R(0, 6.3), s, [v, v, v * R(0.9, 1.05)], s * R(0.85, 1.2), R(-0.08, 0.08));
          claim(cx, cz, 0.45);
          count(name);
        }
        if (rng.chance(0.5)) skirt(x, z, 0.4, 2, 1);
      }
    }
  }

  // ================================================================ rock
  // Boulders on the flats, in sizes; talus under every wall.
  const ROCK_STEP = 3;
  for (let gz = -M; gz < (off.includes('rock') ? -M : ZONE + M); gz += ROCK_STEP) {
    for (let gx = -M; gx < ZONE + M; gx += ROCK_STEP) {
      spot(LAYER.rock, nth(gx, ROCK_STEP), nth(gz, ROCK_STEP));
      const x = gx + R(0, ROCK_STEP);
      const z = gz + R(0, ROCK_STEP);
      const u = rng.next() / (ROCK_STEP * ROCK_STEP);
      const k = at(x, z);
      const zn = F.ZN[k]!;
      if (zn < STEEP) continue;
      const stony = smoothstep(0.5, 0.72, F.STONY[k]!);
      const rim = F.RIM[k]!;
      const y = F.H[k]!;
      const bank = y - RIVER_Y;
      const dens = zn === STEEP ? 0.014 : zn === TOP ? 0.0006 + 0.006 * stony + (rim < 7 ? 0.008 : 0) : zn === BENCH ? 0.003 + 0.008 * stony : zn === FLOOR ? 0.0012 + 0.007 * stony + (bank < 1.6 ? 0.012 : 0) : zn === HIGH ? 0.005 : 0.003 + 0.008 * stony;
      if (u >= dens) continue;
      // sizes by a power law: many small, a few great
      const p = rng.next();
      const r = Math.min(2.3, 0.4 / Math.pow(1 - p * 0.985, 0.55));
      const style = zn === FLOOR && bank < 2.2 ? 'cobble' : zn === TOP && rim < 7 ? 'slab' : rng.chance(0.2) ? 'slab' : rng.chance(0.45) ? 'block' : 'boulder';
      const solid = r >= 0.95;
      if (solid ? !openBig(x, z, r, 3.5) : !open(x, z, 1.5 + r, 1 + r) || taken(x, z, r * 0.6)) continue;
      rockGroup(x, z, r, { style, solid, col: style === 'cobble' ? mixCol(rockCol(k, y), [0.42, 0.36, 0.36], 0.45) : undefined });
    }
  }
  // talus: an apron of fallen rock under every wall, dense scree against it, the big blocks rolled furthest
  const TALUS_STEP = 1.7;
  for (let gz = -M; gz < (off.includes('rock') ? -M : ZONE + M); gz += TALUS_STEP) {
    for (let gx = -M; gx < ZONE + M; gx += TALUS_STEP) {
      spot(LAYER.talus, nth(gx, TALUS_STEP), nth(gz, TALUS_STEP));
      const x = gx + R(0, TALUS_STEP);
      const z = gz + R(0, TALUS_STEP);
      const u = rng.next();
      const k = at(x, z);
      const foot = F.FOOT[k]!;
      if (foot > 14 || F.ZN[k]! < STEEP) continue;
      const tall = F.WALL[k]! - F.H[k]!;
      const apron = Math.min(13, 3.5 + tall * 0.09);
      const t = (foot - 1) / apron;
      if (t > 1) continue;
      // patchy along the wall: chutes shed more than buttresses
      const chute = 0.35 + 1.3 * smoothstep(0.35, 0.7, noise2(x / 9 + 50, z / 9 - 20) * 0.5 + 0.5);
      if (u > 0.5 * Math.pow(1 - t, 1.5) * chute) continue;
      const p = rng.next();
      // the great blocks lie against the wall, and it fines outward to cobbles
      const big = 0.16 * (1 - t) * (1 - t);
      const r = p < big ? R(0.9, 2.3) : p < big + 0.4 * (1 - t * 0.6) ? R(0.4, 0.9) : R(0.18, 0.4);
      const solid = r >= 0.95;
      if (solid ? !openBig(x, z, r, 3.5) : !open(x, z, 1.2 + r, 0.8 + r) || taken(x, z, r * 0.5)) continue;
      if (r > 0.6) rockGroup(x, z, r, { style: 'block', solid, sink: 0.4 });
      else putRock(x, z, r, { style: rng.chance(0.75) ? 'block' : 'boulder', sink: 0.4 });
    }
  }

  // ================================================================ clumps
  // What grows in the open grows together, with bare ground between: a big sage, tall dry grass behind it, a prickly
  // pear beside, a tuft of green in front and stones at the foot (docs/v3/art/packs/c06-plants.jpg). Sown one by one
  // and evenly they were a spotted cloth. Nothing in a clump is solid. (`?natoff=clump`: the even sowing, to compare.)
  const CLUMP_STEP = 5.5;
  const clumped = !off.includes('clump');
  /** Where the loose cattle graze (x, z, head count, how far they have spread): it is cropped, and no clump stands there. */
  const RANGES = [
    [425, 254, 5, 7],
    [438, 265, 4, 6],
    [491, 262, 5, 10],
  ] as const;
  const grazed = (x: number, z: number): boolean =>
    RANGES.some(([cx, cz, , r]) => (cx - x) ** 2 + (cz - z) ** 2 < (r + 3) ** 2) || yardCattle.some(([cx, cz]) => (cx - x) ** 2 + (cz - z) ** 2 < 3.5 ** 2);
  const clumps = new Map<number, number[]>();
  /** Metres to the middle of the nearest clump (99: none within four). */
  const toClump = (x: number, z: number): number => {
    let best = 99;
    for (let dz = -4; dz <= 4; dz += 4) {
      for (let dx = -4; dx <= 4; dx += 4) {
        const a = clumps.get(bucket(x + dx, z + dz));
        if (a) for (let i = 0; i < a.length; i += 2) best = Math.min(best, Math.hypot(a[i]! - x, a[i + 1]! - z));
      }
    }
    return best;
  };
  const ringOfStones = (x: number, z: number, yaw: number, s: number): void => {
    if (!open(x, z, 0.8)) return;
    const v = R(0.85, 1.05);
    build(x, z, g.heightAt(x, z), (m) => void (m.push().scale(s), m.field?.add('skirt', m.matrix(), { tint: [v, v, v], bare: true, low: true }), m.pop()), 1, yaw);
    count('skirt');
  };
  /** One clump: `fx, fz` is the way it shows its face. */
  const clump = (x: number, z: number, fx: number, fz: number, dry: boolean, tint: RGB): void => {
    const side = rng.chance(0.5) ? 1 : -1;
    const big = R(0.85, 1.15);
    /** `a` to its right, `b` toward whoever looks. */
    const to = (a: number, b: number): [number, number] => [x + (fz * a * side + fx * b) * big, z + (-fx * a * side + fz * b) * big];
    const face = Math.atan2(fx, fz);
    const [sx, sz] = to(-0.5, -0.05);
    if (!putScrub(sx, sz, 'sage_a', tint, 1.12 * big)) return;
    if (rng.chance(0.55)) putScrub(...to(-1.45 + R(-0.2, 0.2), -0.4 + R(-0.3, 0.3)), rng.chance(0.5) ? 'sage_a' : 'sage_c', tint, 0.66 * big);
    const tall = (a: number, b: number, s: number): void => {
      const [bx, bz] = to(a, b);
      if (!open(bx, bz, 0.8)) return;
      const k = at(bx, bz);
      const v = R(0.95, 1.12);
      d.put('bunch', bx, g.heightAt(bx, bz) - F.SL[k]! * 0.15, bz, R(0, 6.3), s, [v * 1.04, v, v * 0.86], s * R(1, 1.25), R(-0.08, 0.08));
      count('bunch');
    };
    tall(0.25, -0.5, R(1.05, 1.4) * big);
    if (rng.chance(0.3)) tall(R(0.8, 1.2), -0.6, R(0.75, 1) * big);
    const pear = dry && rng.chance(0.42);
    const [px, pz] = to(0.85, 0.05);
    if (pear && open(px, pz, 1.6, 1) && !taken(px, pz, 0.5)) {
      const size = R(0.95, 1.4) * big;
      build(px, pz, g.heightAt(px, pz) - F.SL[at(px, pz)]! * 0.15, (m) => plant(m, () => pricklyPear(m, rng, size)));
      claim(px, pz, 0.5);
      count('pear');
    } else if (!pear && rng.chance(0.5)) putScrub(px, pz, 'sage_c', tint, 0.8 * big);
    // the green one, low and in front
    const tufts = rng.int(1, 2);
    for (let i = 0; i < tufts; i++) {
      const [tx, tz] = to(0.1 + i * 0.5 + R(-0.15, 0.15), 0.6 + R(-0.1, 0.15));
      if (!open(tx, tz)) continue;
      const v = R(0.85, 1.05);
      const s = R(0.95, 1.35) * big;
      d.put('grass_a', tx, g.heightAt(tx, tz) - F.SL[at(tx, tz)]! * 0.12, tz, R(0, 6.3), s, [v * 0.66, v * 0.92, v * 0.5], s * R(0.9, 1.15), R(-0.1, 0.1));
      count('tuft');
    }
    // the ground it holds together
    ringOfStones(sx, sz, face + R(-0.5, 0.5), R(1.2, 1.5) * big);
    if (rng.chance(0.6)) ringOfStones(px, pz, face + R(-0.7, 0.7) + 0.5 * side, R(0.9, 1.2) * big);
    // (one stone the size of a hat, modelled; the small ones are a kind, for five modelled to a clump were 9 MB)
    const [qx, qz] = to(R(-1.2, 1.4), R(0.6, 1.1));
    if (open(qx, qz, 0.8)) {
      const k = at(qx, qz);
      const y = g.heightAt(qx, qz);
      const r = R(0.14, 0.27);
      const c = rockCol(k, y, 0.35);
      const col: RGB = [c[0], c[1] * 1.04, c[2] * 1.25];
      const bed = bedOf(qx, qz, y, r);
      build(qx, qz, Math.min(y - F.SL[k]! * 0.1, bed ?? y), (m) => rock(bed === null ? new MeshBuilder() : m, rng, r * R(0.95, 1.35), r * R(0.6, 0.9), r * R(0.8, 1.1), col, { style: 'boulder', sink: 0.35, cheap: true }), 0.7);
      count('stone');
    }
    if (rng.chance(0.6)) putStones(...to(R(-1, 1.2), R(0.5, 0.9)), 0.9);
  };
  for (let gz = -M; gz < (clumped && !off.includes('scrub') ? ZONE + M : -M); gz += CLUMP_STEP) {
    for (let gx = -M; gx < ZONE + M; gx += CLUMP_STEP) {
      spot(LAYER.clump, nth(gx, CLUMP_STEP), nth(gz, CLUMP_STEP));
      const x = gx + R(0.5, CLUMP_STEP - 0.5);
      const z = gz + R(0.5, CLUMP_STEP - 0.5);
      const u = rng.next();
      const k = at(x, z);
      const zn = F.ZN[k]!;
      if (zn < FLOOR || F.SL[k]! > 0.45 || F.CLR[k]) continue;
      const edge = roadEdge(x, z);
      const keepD = F.KEEP[k]!;
      if (edge < 2.4 || keepD < 1.8 || grazed(x, z) || taken(x, z, 0.9)) continue;
      const wet = F.WET[k]! < 7;
      // thick stretches and empty ones, a long stone's throw across; and it grows where something holds the ground or
      // the water runs: at a rock's foot, along the track, by a fence, at the rim, under a wall
      const patch = smoothstep(0.38, 0.62, f01(x / 34 + 80, z / 34 - 33, 2));
      const pull = 1 + (taken(x, z, 2.2) ? 1.3 : 0) + (edge < 7 ? 0.8 : 0) + (keepD < 5 ? 0.6 : 0) + (F.RIM[k]! < 8 ? 0.5 : 0) + (F.FOOT[k]! < 12 ? 0.6 : 0) + (wet ? 0.5 : 0);
      const most = zn === TOP ? 0.62 : zn === FLOOR ? 0.58 : zn === HIGH ? 0.4 : 0.52;
      if (u >= most * (0.2 + 0.8 * patch) * pull) continue;
      // it shows its face to whoever comes by the road, and off the road to anyone
      let fx = roadEdge(x - 1, z) - roadEdge(x + 1, z);
      let fz = roadEdge(x, z - 1) - roadEdge(x, z + 1);
      const len = Math.hypot(fx, fz);
      const a = R(0, 6.3);
      if (edge > 14 || len < 0.2) (fx = Math.cos(a)), (fz = Math.sin(a));
      else (fx /= len), (fz /= len);
      const b = bucket(x, z);
      let at4 = clumps.get(b);
      if (!at4) clumps.set(b, (at4 = []));
      at4.push(x, z);
      const tint = zn === FLOOR ? SCRUB_TINT[rng.chance(0.5) ? 'sage' : 'grease']! : zn === BENCH ? SCRUB_TINT.pale! : SCRUB_TINT[rng.chance(0.7) ? 'sage' : 'pale']!;
      clump(x, z, fx, fz, zn !== FLOOR && !wet, tint);
      count('clump');
    }
  }

  // ---- what horses leave, on the riding trails
  for (let gz = 0; gz < (clumped ? ZONE : 0); gz += 5) {
    for (let gx = 0; gx < ZONE; gx += 5) {
      spot(LAYER.dung, nth(gx, 5), nth(gz, 5));
      const x = gx + R(0, 5);
      const z = gz + R(0, 5);
      const k = at(x, z);
      if (!rng.chance(0.16) || F.ZN[k]! < FLOOR || F.KEEP[k]! < 0.8 || F.SL[k]! > 0.4 || roadEdge(x, z) > 0.4) continue;
      build(x, z, g.heightAt(x, z), (m) => void m.field?.add('dung', m.matrix(), { low: true }), 1);
      count('dung');
    }
  }

  // ================================================================ scrub
  const SCRUB_STEP = 1.6;
  for (let gz = -M; gz < (off.includes('scrub') ? -M : ZONE + M); gz += SCRUB_STEP) {
    for (let gx = -M; gx < ZONE + M; gx += SCRUB_STEP) {
      spot(LAYER.scrub, nth(gx, SCRUB_STEP), nth(gz, SCRUB_STEP));
      const x = gx + R(0, SCRUB_STEP);
      const z = gz + R(0, SCRUB_STEP);
      const u = rng.next() / (SCRUB_STEP * SCRUB_STEP);
      const v = rng.next();
      const k = at(x, z);
      const zn = F.ZN[k]!;
      if (zn < STEEP) continue;
      const meadow = F.MEADOW[k]!;
      // thickets and clearings, at the scale of a stone's throw
      const patch = f01(x / 17 + 80, z / 17 - 33, 2);
      const thick = smoothstep(0.52, 0.7, patch);
      const clear = smoothstep(0.42, 0.3, patch);
      const keepD = F.KEEP[k]!;
      const edge = roadEdge(x, z);
      const road = smoothstep(1.1, 6.5, edge);
      const fence = keepD > 0.4 && keepD < 3.5 ? 2.2 : 1;
      const foot = F.FOOT[k]! < 10 ? 1.6 : 1;
      let dens: number;
      if (zn === TOP) dens = (0.012 + 0.085 * thick) * (1 - 0.92 * clear) * (1 - 0.5 * smoothstep(0.55, 0.75, meadow));
      else if (zn === BENCH) dens = (0.02 + 0.05 * thick) * (1 - 0.9 * clear);
      else if (zn === FLOOR) dens = (0.014 + 0.07 * thick) * (1 - 0.9 * clear) * (F.WET[k]! < 7 ? 1.6 : 1);
      else if (zn === STEEP) dens = 0.016;
      else if (zn === HIGH) dens = 0.012 + 0.03 * thick;
      else dens = 0.02 + 0.05 * thick;
      dens *= (0.12 + 0.88 * road) * fence * foot;
      if (u >= dens) continue;
      // (between the clumps a few that stand alone, and none in the bare ring round one)
      if (clumped && !grazed(x, z) && (u >= dens * 0.2 || toClump(x, z) < 3.4)) continue;
      let kind: 'sage_a' | 'sage_b' | 'sage_c';
      let tint: RGB;
      if (zn === TOP || zn === HIGH) {
        // sage on the flats; rabbitbrush where the ground is disturbed (roadsides, fence lines); low mats on stony ground
        const disturbed = edge < 5 || fence > 1 ? 0.5 : 0.14;
        if (v < disturbed) (kind = 'sage_b'), (tint = SCRUB_TINT.rabbit!);
        else if (v < disturbed + 0.2 + 0.3 * smoothstep(0.5, 0.7, F.STONY[k]!)) (kind = 'sage_c'), (tint = rng.chance(0.5) ? SCRUB_TINT.pale! : SCRUB_TINT.dry!);
        else (kind = 'sage_a'), (tint = SCRUB_TINT.sage!);
      } else if (zn === BENCH || zn === STEEP) {
        if (v < 0.5) (kind = 'sage_c'), (tint = SCRUB_TINT.black!);
        else if (v < 0.75) (kind = 'sage_b'), (tint = SCRUB_TINT.dry!);
        else (kind = 'sage_a'), (tint = SCRUB_TINT.pale!);
      } else if (zn === FLOOR) {
        // (two kinds down here, not three: every kind in a cell is a draw)
        if (v < 0.45) (kind = 'sage_b'), (tint = SCRUB_TINT.grease!);
        else if (v < 0.8) (kind = 'sage_a'), (tint = SCRUB_TINT.sage!);
        else (kind = 'sage_a'), (tint = SCRUB_TINT.black!);
      } else {
        if (v < 0.35) (kind = 'sage_b'), (tint = SCRUB_TINT.rabbit!);
        else (kind = 'sage_a'), (tint = SCRUB_TINT.sage!);
      }
      if (!putScrub(x, z, kind, tint)) continue;
      // clumps: a bush drops children beside it
      if (rng.chance(0.3 + 0.3 * thick)) {
        const nn = rng.int(1, 3);
        for (let i = 0; i < nn; i++) {
          const a = R(0, 6.3);
          const dd = R(0.7, 1.5);
          putScrub(x + Math.cos(a) * dd, z + Math.sin(a) * dd, kind, tint, R(0.5, 0.85));
        }
      }
      if (rng.chance(0.55)) skirt(x, z, 0.35, rng.int(1, 3), rng.chance(0.3) ? 1 : 0);
    }
  }

  // ================================================================ grass and stones
  // The cover: dense where the rules say, bare where feet and wheels go.
  const G_STEP = 0.85;
  const GM = 14;
  for (let gz = -GM; gz < (off.includes('ground') ? -GM : ZONE + GM); gz += G_STEP) {
    for (let gx = -GM; gx < ZONE + GM; gx += G_STEP) {
      spot(LAYER.ground, nth(gx, G_STEP), nth(gz, G_STEP));
      const x = gx + R(0, G_STEP);
      const z = gz + R(0, G_STEP);
      const u = rng.next() / (G_STEP * G_STEP);
      const k = at(x, z);
      const zn = F.ZN[k]!;
      if (zn < STEEP) continue;
      const keepD = F.KEEP[k]!;
      if (keepD <= 0) continue;
      const y = F.H[k]!;
      const meadow = smoothstep(0.4, 0.68, F.MEADOW[k]!);
      const stony = smoothstep(0.48, 0.74, F.STONY[k]!);
      // bare patches and thick ones inside a meadow, a few strides across
      const fine = 0.3 + 1.4 * smoothstep(-0.25, 0.45, noise2(x / 6.5 + 7, z / 6.5 + 91));
      const edge = roadEdge(x, z);
      if (edge < 0.1) continue;
      // grass keeps off the road, then grows best on its verge where the run-off goes
      const verge = edge < 0.5 ? 0 : edge < 3.2 ? 1.7 : 1;
      const shoulder = edge < 1.8 ? 0.22 : 0;
      const fence = keepD < 3 ? 1.5 : 1;
      const foot = F.FOOT[k]!;
      const talus = foot < 12 ? 1 - foot / 12 : 0;
      const rim = F.RIM[k]! < 6 ? 1 : 0;
      const shadeK = F.SHADE[k]!;
      let tuft: number;
      let bunch: number;
      let stonesD: number;
      let stoneD: number;
      let reed = 0;
      let tumble = 0;
      if (zn === TOP || zn === HIGH) {
        tuft = (0.2 + 1.3 * meadow) * fine * (shadeK ? 1.35 : 1) * (1 - 0.6 * rim);
        bunch = 0.03 + 0.2 * meadow * fine;
        stonesD = 0.045 + 0.5 * stony + 0.6 * rim + 0.7 * talus;
        stoneD = 0.006 + 0.05 * stony + 0.05 * rim + 0.08 * talus;
        tumble = keepD < 2.5 ? 0.012 : 0.0006;
      } else if (zn === BENCH) {
        tuft = (0.14 + 0.6 * meadow) * fine;
        bunch = 0.025 + 0.08 * meadow;
        stonesD = 0.2 + 0.4 * stony + 0.7 * talus;
        stoneD = 0.025 + 0.05 * stony + 0.08 * talus;
        tumble = 0.002;
      } else if (zn === FLOOR) {
        const bank = y - RIVER_Y;
        const wet = Math.max(1 - F.WET[k]! / 10, bank < 2.2 ? 1 : 0);
        tuft = (0.22 + 1.0 * meadow + 1.1 * wet) * fine;
        bunch = 0.04 + 0.15 * meadow + 0.15 * wet;
        stonesD = 0.1 + 0.35 * stony + 0.7 * talus + (bank < 1.2 ? 0.5 : 0);
        stoneD = 0.012 + 0.04 * stony + 0.08 * talus + (bank < 1.2 ? 0.05 : 0);
        reed = bank < 1.5 && F.SL[k]! < 0.5 ? 0.3 : 0;
      } else if (zn === STEEP) {
        tuft = 0.05 * fine;
        bunch = 0.01;
        stonesD = 0.4;
        stoneD = 0.07;
        const bank = y - RIVER_Y;
        if (bank < 4.5) {
          // the cut bank of the river: green to the water, reeds at its edge
          tuft = 0.9 * fine;
          bunch = 0.12;
          reed = bank < 1.6 ? 0.45 : 0;
        }
      } else {
        tuft = (0.2 + 0.7 * meadow) * fine;
        bunch = 0.03 + 0.1 * meadow;
        stonesD = 0.15 + 0.4 * stony + 0.7 * talus;
        stoneD = 0.02 + 0.05 * stony + 0.08 * talus;
      }
      tuft *= verge * fence;
      bunch *= (edge < 1.2 ? 0 : 1) * (fence > 1 ? 1.6 : 1);
      // gravel lies in patches a few strides across, with bare sand between
      const gravel = smoothstep(0.05, 0.5, noise2(x / 4.5 + 31, z / 4.5 - 17));
      stonesD = stonesD * (0.15 + 2.2 * gravel) + shoulder;
      stoneD *= 0.1 + 2.2 * gravel;
      if (clumped && u < 1.6 * (tuft + bunch + stonesD + stoneD) && !grazed(x, z)) {
        // grass and stones gather to a clump and leave the ground round it bare
        const near = toClump(x, z);
        const lone = near < 1.7 ? 1.5 : near < 3 ? 0.1 : 0.3;
        tuft *= zn === FLOOR && F.WET[k]! < 10 ? Math.max(lone, 0.8) : lone;
        bunch *= near < 3.4 ? 0 : 0.14;
        stonesD *= near < 1.7 ? 1.2 : 0.42;
        // (these had what room the grass left them)
        stoneD *= 0.5;
        reed *= 0.45;
      }
      let acc = 0;
      if (u < (acc += tuft)) {
        if (taken(x, z, 0)) continue;
        putTuft(x, z);
        // a tuft seeds its neighbours: small ones close by
        if (rng.chance(0.25)) putTuft(x + R(-0.5, 0.5), z + R(-0.5, 0.5), 0.7);
      } else if (u < (acc += bunch)) {
        if (!taken(x, z, 0.2)) putBunch(x, z);
      } else if (u < (acc += stonesD)) {
        if (F.SL[k]! < 0.9) putStones(x, z);
      } else if (u < (acc += stoneD)) {
        if (!taken(x, z, 0.2)) putStone(x, z);
      } else if (u < (acc += reed)) {
        if (open(x, z, 1)) {
          const s = R(0.75, 1.3);
          const v = R(0.85, 1.1);
          d.put('reeds', x, g.heightAt(x, z), z, R(0, 6.3), s, [v, v, v], s * R(0.8, 1.3));
          count('reeds');
        }
      } else if (u < (acc += tumble)) {
        if (open(x, z, 1.5, 0.4) && !taken(x, z, 0.4)) {
          const s = R(0.7, 1.4);
          const v = R(0.85, 1.1);
          d.put('tumble', x, g.heightAt(x, z) - 0.04, z, R(0, 6.3), s, [v, v, v], s * R(0.8, 1.0), R(-0.4, 0.4));
          count('tumble');
        }
      }
    }
  }

  // ---- bones: a steer's skull here and there on the dry ground
  for (let i = 0; i < 260; i++) {
    spot(LAYER.bone, i);
    const x = R(0, ZONE);
    const z = R(0, ZONE);
    const k = at(x, z);
    const zn = F.ZN[k]!;
    if ((zn !== TOP && zn !== BENCH) || F.SL[k]! > 0.3 || !open(x, z, 2, 2) || taken(x, z, 0.5)) continue;
    const y = g.heightAt(x, z);
    build(x, z, y - 0.02, (m) => steerSkull(m), 1);
    skirt(x, z, 0.3, 2, 1);
    count('skull');
  }

  // ================================================================ after the sibling rooms
  // What three sibling rooms do that this country lacked (docs/look/siblings): a dressed water's edge
  // (Driftwood), fallen rock banked up the foot of the wall itself (Signal Dunes), and a herd (Nalati).
  // All of it is sown last, after every number the layers above draw, so nothing above moves by a hair.
  const sib = !off.includes('sib');

  // ---- the river's bars: worn cobbles in drifts along the water's edge and out into the shallows,
  // wet and dark at the waterline, and above them the strand line where the last flood left its wood
  const shoal = (i: number, j: number): boolean => {
    for (let dj = -2; dj <= 2; dj++) {
      for (let di = -2; di <= 2; di++) {
        const ii = i + di;
        const jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
        const zq = F.ZN[jj * N + ii]!;
        if (zq !== WATER && zq !== CLIFF) return true;
      }
    }
    return false;
  };
  const WORN: RGB[] = [
    [0.56, 0.52, 0.5],
    [0.36, 0.34, 0.37],
    [0.68, 0.61, 0.52],
    [0.47, 0.4, 0.36],
  ];
  const BAR_STEP = 0.5;
  for (let gz = 0; gz < (sib ? ZONE : 0); gz += BAR_STEP) {
    for (let gx = 0; gx < ZONE; gx += BAR_STEP) {
      const i = Math.round((gx + M) / STEP);
      const j = Math.round((gz + M) / STEP);
      const k = j * N + i;
      const zn = F.ZN[k]!;
      const wet = zn === WATER;
      if (wet ? !shoal(i, j) : zn === CLIFF || F.WET[k]! > 5 || F.H[k]! - RIVER_Y > 4) continue;
      spot(LAYER.bar, nth(gx, BAR_STEP), nth(gz, BAR_STEP));
      const x = gx + R(0, BAR_STEP);
      const z = gz + R(0, BAR_STEP);
      const u = rng.next();
      const p = rng.next();
      // bars, a dozen strides long, with bare sand between them
      const bar = smoothstep(0.4, 0.6, f01(x / 13 + 5, z / 13 - 9, 2));
      if (bar <= 0 || F.KEEP[at(x, z)]! < 1.5 || roadEdge(x, z) < 1) continue;
      const y = g.heightAt(x, z);
      const bank = y - RIVER_Y;
      if (bank < -0.5 || bank > 1.5 || F.SL[at(x, z)]! > 1.1) continue;
      // thickest at the waterline, thinning up the bank and out under the water
      const dens = bar * (bank < 0 ? 2.4 * (1 + bank / 0.5) : 3.4 * (1 - bank / 1.5));
      if (u > dens * 1.5 * BAR_STEP * BAR_STEP) continue;
      // many the size of a fist, a few the size of a saddle
      const r = Math.min(0.7, 0.13 / Math.pow(1 - p * 0.975, 0.5));
      const damp = bank < 0.12 ? 0.62 : bank < 0.3 ? 0.82 : 1;
      const col = shade(mixCol(bedColour(y + R(0, 70)), rng.pick(WORN), R(0.5, 0.8)), damp * R(0.9, 1.1));
      const bed = bedOf(x, z, y, r);
      build(x, z, Math.min(y - r * 0.12, bed ?? y), (m) => rock(bed === null ? new MeshBuilder() : m, rng, r * R(0.9, 1.25), r * R(0.5, 0.8), r * R(0.8, 1.1), col, { style: 'cobble', sink: 0.35, cheap: r < 0.3 }), 0.5);
      count('cobble');
    }
  }
  for (let gz = 0; gz < (sib ? ZONE : 0); gz += 3) {
    for (let gx = 0; gx < ZONE; gx += 3) {
      spot(LAYER.wood, nth(gx, 3), nth(gz, 3));
      const x = gx + R(0, 3);
      const z = gz + R(0, 3);
      const u = rng.next();
      const k = at(x, z);
      const zn = F.ZN[k]!;
      if (zn === WATER || zn === CLIFF || F.WET[k]! > 7 || F.SL[k]! > 0.9 || F.KEEP[k]! < 2 || F.CLR[k]) continue;
      const y = g.heightAt(x, z);
      const bank = y - RIVER_Y;
      if (bank < 0.3 || bank > 2.2 || roadEdge(x, z) < 2) continue;
      if (u > 0.12 + 0.3 * smoothstep(0.45, 0.65, f01(x / 21 - 14, z / 21 + 6, 2))) continue;
      // a jam: a few logs left lying along the bank where the water dropped them, now and then a whole snag
      const along = Math.atan2(-F.GZ[k]!, F.GX[k]!) + Math.PI / 2;
      const nn = rng.int(1, 4);
      for (let n = 0; n < nn; n++) {
        const yaw = along + R(-0.4, 0.4) + (rng.chance(0.5) ? Math.PI : 0);
        const lx = x + (n ? R(-1.3, 1.3) : 0);
        const lz = z + (n ? R(-1.3, 1.3) : 0);
        const kk = at(lx, lz);
        if (F.ZN[kk]! === WATER || F.ZN[kk]! === CLIFF || taken(lx, lz, 0.15)) continue;
        const ly = g.heightAt(lx, lz);
        if (ly - RIVER_Y < 0.15 || ly - RIVER_Y > 2.6) continue;
        if (n === 0 && rng.chance(0.3)) {
          const h = R(2.6, 4.4);
          build(lx, lz, ly + h * 0.05, (m) => (m.rotate(0, 0, 1.42), snag(m, rng, h)), 1, yaw);
        } else {
          const L = R(2.2, 5.4);
          build(lx, lz, ly - 0.03 + n * 0.02, (m) => log(m, rng, L), 1, yaw);
        }
        count('driftwood');
      }
    }
  }

  // ---- talus banked up the wall: the fallen rock does not stop where the ground turns steep. Blocks
  // lie on the lowest few metres of the face itself, thick at its foot and thinning upward, heaviest
  // under the chutes, so the wall rises out of its own rubble and not out of swept sand.
  const BANK_STEP = 1.3;
  for (let gz = -M; gz < (sib ? ZONE + M : -M); gz += BANK_STEP) {
    for (let gx = -M; gx < ZONE + M; gx += BANK_STEP) {
      spot(LAYER.bank, nth(gx, BANK_STEP), nth(gz, BANK_STEP));
      const x = gx + R(0, BANK_STEP);
      const z = gz + R(0, BANK_STEP);
      const u = rng.next();
      const p = rng.next();
      const k = at(x, z);
      const zc = F.ZN[k]!;
      if (!(zc === CLIFF || (zc === STEEP && F.SL[k]! > 0.8)) || F.KEEP[k]! < 3 || F.CLR[k]) continue;
      // down the fall line to the ground at the wall's foot
      const sl = F.SL[k]!;
      const ux = -F.GX[k]! / sl;
      const uz = -F.GZ[k]! / sl;
      let foot = -1;
      for (let s = 1; s <= 5 && foot < 0; s++) {
        const q = at(x + ux * s * STEP, z + uz * s * STEP);
        if (F.ZN[q]! === WATER) break;
        if (F.ZN[q]! >= FLOOR) foot = q;
      }
      if (foot < 0 || F.KEEP[foot]! < 2.5) continue;
      const tall = Math.max(F.WALL[foot]!, F.H[at(x - ux * 24, z - uz * 24)]!) - F.H[foot]!;
      if (tall < 9) continue;
      const y = g.heightAt(x, z);
      const reach = Math.min(4, 1.2 + tall * 0.04);
      const t = (y - F.H[foot]! - 0.2) / reach;
      if (t < 0 || t > 1 || sl > 2.3 || roadEdge(x, z) < 3) continue;
      const chute = 0.35 + 1.3 * smoothstep(0.35, 0.7, noise2(x / 9 + 50, z / 9 - 20) * 0.5 + 0.5);
      if (u > 0.8 * Math.pow(1 - t, 2) * chute) continue;
      const big = 0.12 * (1 - t) * (1 - t);
      const r = p < big ? R(0.8, 1.5) : p < big + 0.36 ? R(0.38, 0.8) : R(0.16, 0.38);
      if (taken(x, z, r * 0.5)) continue;
      if (r >= 0.95 && (F.CLR[foot] || narrow((foot % N) * STEP - M, Math.floor(foot / N) * STEP - M))) continue;
      // under the bed it fell from, dusted more the smaller it has broken
      const col = fallen(shade(mixCol(bedColour(y + R(0, 1) ** 1.6 * Math.min(tall, 90)), F.ZN[foot]! === FLOOR ? DUST_FLOOR : ROCK_TAN, R(0.35, 0.6) + (r < 0.4 ? 0.12 : 0)), R(0.88, 1.08)));
      build(
        x,
        z,
        // (and deeper the steeper it is: by the ground under its middle alone the lower side of it hung in the air)
        y - r * (0.35 + 0.25 * t + 0.5 * Math.max(0, sl - 0.6)),
        (m) => {
          m.rotate(R(-0.2, 0.2), 0, R(-0.2, 0.2));
          rock(m, rng, r * R(0.85, 1.25), r * R(0.6, 1.05), r * R(0.75, 1.1), col, { style: rng.chance(0.75) ? 'block' : 'boulder', sink: 0.45, cheap: r < 0.45 });
        },
        0.5,
      );
      claim(x, z, r * 0.8);
      if (r >= 0.95) d.post(x, y - 0.6, z, r * 0.75, r + 0.6);
      count('banked');
    }
  }

  // ---- cattle: the Lazy K's longhorns, at the feed in the pen and loose on the range beside the yard.
  const cattle: Stock[] = [];
  const steer = (x: number, z: number, yaw: number, pose: 'graze' | 'stand' | 'lie'): void => {
    spot(LAYER.steer, cattle.length);
    const y = g.heightAt(x, z);
    const old = cattle.length === 1 || (cattle.length > 2 && rng.chance(0.09));
    const hide = rng.pick([0xa65b34, 0x88482b, 0xa95129, 0x914529, 0x743823]);
    cattle.push({ x, y, z, yaw, scale: old ? 1.04 : R(0.93, 1.04), pose, old, hide });
    claim(x, z, 1.1);
    count('steer');
  };
  if (sib) {
    // in the pen (x 424.5..436.6, z 230.5..236): one at the trough, one at the rack, one lying by the gate
    steer(431.6, 233.2, Math.PI * 0.96, 'graze');
    steer(435.1, 233.5, -1.9, 'stand');
    steer(429.82, 234.2, 2.94, 'lie');
    // Authored coats by the hitching rail and in the first shaded stall.
    const yard: Stock[] = [];
    for (const [x, z, yaw, scale, hide, pattern] of yardCattle) {
      yard.push({ x, y: g.heightAt(x, z), z, yaw, scale, pose: 'stand', old: false, hide, pattern });
      claim(x, z, 1.55);
    }
    // bunches on open ground: x, z, head count, how far they have spread
    for (const [bx, bz, n, spread] of RANGES) {
      // a bunch grazes one way, more or less
      spot(LAYER.bunch, bx, bz);
      const face = R(0, 6.3);
      let got = 0;
      for (let t = 0; t < 140 && got < n; t++) {
        spot(LAYER.bunch, bx * 1000 + t, bz);
        const a = R(0, 6.3);
        const dd = spread * Math.sqrt(R(0.02, 1));
        const x = bx + Math.cos(a) * dd;
        const z = bz + Math.sin(a) * dd;
        const k = at(x, z);
        if (F.ZN[k]! !== TOP || F.SL[k]! > 0.25 || F.RIM[k]! < 4 || !openBig(x, z, 1.3, 2.5) || inBrush(x, z, 1.1)) continue;
        const w = rng.next();
        steer(x, z, face + R(-0.9, 0.9), w < 0.55 ? 'graze' : w < 0.8 ? 'stand' : 'lie');
        got++;
      }
    }
    cattle.push(...yard);
    count('steer', yard.length);
  }

  dressHerd(d, cattle);

  if (typeof location !== 'undefined' && location.search.includes('natlog')) {
    (globalThis as unknown as { __country: unknown }).__country = TALLY;
    console.warn(`country: ${JSON.stringify(TALLY)}`);
  }
}

// What grows and what lies about: grass, scrub, cactus, trees, rock.
//
// Two ways to stand in the world. The many small things and whatever sways
// (grass, stones, scrub, trees) are modelled once here as a kind and instanced
// by the Dresser. The few big still things (cactus, rock, dead wood) are
// modelled afresh from a seed for every one that stands, straight into the
// cell's own mesh: no two match and none costs a draw (see scatter.ts).
//
// Style: faceted. Big flat planes, bevels at the shoulders, many small
// secondary shapes; colour runs dark at the root to pale at the tip so a
// shape reads without a texture. Greens stay dusty.
import { MeshBuilder, mixCol, rgb, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { Rng, hash3 } from '../../core/noise.ts';
import { BEDS, bedAt } from '../beds.ts';
import { CELL } from '../dress.ts';
import type { Dresser } from '../dress.ts';
import { notePlant } from '../lens-logic.ts';
import { PIECES } from './packs.ts';

type V3 = [number, number, number];
type RGB = [number, number, number];

const CACTUS = 0x5e6e4a;
const CACTUS_D = 0x3d5634;
const CACTUS_L = 0x868e6c;
const PEAR = 0x6c7858;
const SAGE = 0x8a8a76; // (greyer: under the gold sun the greens came out lime, 129,126,51 where the paintings' brush is 127,78,57)
const SAGE_D = 0x4d5840;
const SAGE_L = 0xb0ae96;
const GRASS = 0xb8a268; // (dry straw: at 0xd0bd84 with tips of 0xe8ddb0 a tuft in the evening light on red earth read as lit from inside)
const GRASS_D = 0x75633f;
const GRASS_L = 0xcdbb84;
const ROCK = 0x9b5a3a;
const ROCK_D = 0x71402b;
const BARK = 0x5a4232;
const BARK_J = 0x7b5c49;
const BARK_C = 0x8f7f6a;
const DEADWOOD = 0x8f8172;
const BLEACHED = 0xab9c86;
const JUNIPER = 0x4c543c;
const LEAF = 0x7a7652;
const LEAF_GOLD = 0xa88f4c;
const MESQUITE = 0x74745a;
const WILLOW = 0x626848;
const BONE = 0xd9cdb4;
const DUST = 0xc98f62;

// ---------------------------------------------------------------- strata

// The beds of the canyon wall by height, the same rows the wall is carved and
// painted from: a rock that fell takes the colour of the bed it fell from.
const BED_RGB = BEDS.map((b) => rgb(b.c));

/** The colour of the wall's bed at a height (linear RGB). */
export function bedColour(y: number): RGB {
  return BED_RGB[bedAt(y)]!;
}

// ---------------------------------------------------------------- shapes

/** Knock a builder's recent vertices about so nothing looks turned on a lathe. */
function jitter(m: MeshBuilder, from: number, amt: number, seed: number, ky = 0.7): void {
  for (let i = from; i < m.count; i++) {
    const x = m.pos[i * 3]!;
    const y = m.pos[i * 3 + 1]!;
    const z = m.pos[i * 3 + 2]!;
    // hash on quantised position so welded duplicates move together
    const qx = Math.round(x * 50);
    const qy = Math.round(y * 50);
    const qz = Math.round(z * 50);
    m.pos[i * 3] = x + (hash3(qx + seed, qy, qz) - 0.5) * amt;
    m.pos[i * 3 + 1] = y + (hash3(qx, qy + seed, qz) - 0.5) * amt * ky;
    m.pos[i * 3 + 2] = z + (hash3(qx, qy, qz + seed) - 0.5) * amt;
  }
}

interface TubeOpts {
  /** Every other vertex of a ring sits at this share of the radius (ribs, flutes, root flare); one number or one per ring. */
  star?: number | number[];
  /** How much darker the inner vertices of a star are. */
  dark?: number;
  /** Turn of each ring against the one before, radians. */
  twist?: number;
  /** Close the far end, pushed out along the path by this share of the last radius. */
  dome?: number;
  open?: boolean;
  gloss?: number;
}

/**
 * A skin along a path: rings of `sides` vertices, each square to the path
 * where it stands, so a limb can bend and an arm can turn its elbow.
 */
function tube(m: MeshBuilder, pts: V3[], rad: number[], sides: number, cols: Col[], o: TubeOpts = {}): void {
  const n = pts.length;
  const start = m.count;
  const gloss = o.gloss ?? 0;
  let ux = 0;
  let uy = 0;
  let uz = 0;
  let tx = 0;
  let ty = 1;
  let tz = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(n - 1, i + 1)]!;
    tx = b[0] - a[0];
    ty = b[1] - a[1];
    tz = b[2] - a[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;
    if (i === 0) {
      if (Math.abs(tx) < 0.9) ux = 1;
      else uz = 1;
    }
    const dot = ux * tx + uy * ty + uz * tz;
    ux -= dot * tx;
    uy -= dot * ty;
    uz -= dot * tz;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    const vx = uy * tz - uz * ty;
    const vy = uz * tx - ux * tz;
    const vz = ux * ty - uy * tx;
    const p = pts[i]!;
    const r = rad[Math.min(rad.length - 1, i)]!;
    const st = typeof o.star === 'number' ? o.star : (o.star?.[Math.min(o.star.length - 1, i)] ?? 1);
    const col = cols[Math.min(cols.length - 1, i)]!;
    for (let k = 0; k < sides; k++) {
      const ang = (k / sides) * Math.PI * 2 + (o.twist ?? 0) * i;
      const inner = k % 2 === 1 && st !== 1;
      const rr = r * (inner ? st : 1);
      const c = Math.cos(ang) * rr;
      const s = Math.sin(ang) * rr;
      m.vert(p[0] + ux * c + vx * s, p[1] + uy * c + vy * s, p[2] + uz * c + vz * s, inner ? shade(col, o.dark ?? 0.8) : col, gloss);
    }
  }
  for (let k = 0; k < n - 1; k++) {
    for (let i = 0; i < sides; i++) {
      const a = start + k * sides + i;
      const b = start + k * sides + ((i + 1) % sides);
      m.idx.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  if (!o.open) {
    const p = pts[n - 1]!;
    const d = (o.dome ?? 0) * rad[Math.min(rad.length - 1, n - 1)]!;
    const c = m.vert(p[0] + tx * d, p[1] + ty * d, p[2] + tz * d, cols[Math.min(cols.length - 1, n - 1)]!, gloss);
    const k = n - 1;
    for (let i = 0; i < sides; i++) m.idx.push(c, start + k * sides + ((i + 1) % sides), start + k * sides + i);
  }
}

/** One flat blade: two root vertices, one tip. Drawn two-sided by the leaf material. */
function shard(m: MeshBuilder, b: V3, t: V3, w: number, root: Col, tip: Col): void {
  // across the blade: level, and square to the way it leans
  let px = -(t[2] - b[2]);
  let pz = t[0] - b[0];
  const l = Math.hypot(px, pz);
  if (l < 1e-4) {
    px = 1;
    pz = 0;
  } else {
    px /= l;
    pz /= l;
  }
  const i0 = m.vert(b[0] - px * w, b[1], b[2] - pz * w, root, 0);
  const i1 = m.vert(b[0] + px * w, b[1], b[2] + pz * w, root, 0);
  const i2 = m.vert(t[0], t[1], t[2], tip, 0);
  m.tri(i0, i1, i2);
}

/** A spindle from a base point to a tip, three-sided: a leaf cluster, a bud, a spike. Six triangles. */
function bud(m: MeshBuilder, b: V3, t: V3, w: number, cBase: Col, cMid: Col, cTip: Col, at = 0.55, spin = 0): void {
  const dx = t[0] - b[0];
  const dy = t[1] - b[1];
  const dz = t[2] - b[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const ax = dx / len;
  const ay = dy / len;
  const az = dz / len;
  // two axes square to the spindle
  let ux = Math.abs(ay) < 0.9 ? -az : 1;
  let uy = 0;
  let uz = Math.abs(ay) < 0.9 ? ax : 0;
  const d = ux * ax + uy * ay + uz * az;
  ux -= d * ax;
  uy -= d * ay;
  uz -= d * az;
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul;
  uy /= ul;
  uz /= ul;
  const vx = uy * az - uz * ay;
  const vy = uz * ax - ux * az;
  const vz = ux * ay - uy * ax;
  const i0 = m.vert(b[0], b[1], b[2], cBase, 0);
  const ring: number[] = [];
  for (let k = 0; k < 3; k++) {
    const a = spin + (k / 3) * Math.PI * 2;
    const c = Math.cos(a) * w;
    const s = Math.sin(a) * w;
    ring.push(m.vert(b[0] + dx * at + ux * c + vx * s, b[1] + dy * at + uy * c + vy * s, b[2] + dz * at + uz * c + vz * s, cMid, 0));
  }
  const i4 = m.vert(t[0], t[1], t[2], cTip, 0);
  for (let k = 0; k < 3; k++) {
    const a = ring[k]!;
    const c = ring[(k + 1) % 3]!;
    m.tri(i0, a, c);
    m.tri(i4, c, a);
  }
}

// ---------------------------------------------------------------- rock

export interface RockOpts {
  /** 'boulder' chunky, 'block' square-broken as it fell from a wall, 'slab' a flat plate, 'cobble' river-worn. */
  style?: 'boulder' | 'block' | 'slab' | 'cobble';
  /** How much of its height is under the ground, 0..1. */
  sink?: number;
  /** A pale seam of another bed through it. */
  seam?: Col;
  /** Fewer faces, for scree. */
  cheap?: boolean;
}

// a twenty-faced solid to start a rock from, and an eight-faced one for scree
const T = (1 + Math.sqrt(5)) / 2;
const ICO_V: V3[] = ([[-1, T, 0], [1, T, 0], [-1, -T, 0], [1, -T, 0], [0, -1, T], [0, 1, T], [0, -1, -T], [0, 1, -T], [T, 0, -1], [T, 0, 1], [-T, 0, -1], [-T, 0, 1]] as V3[]).map((v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
});
const ICO_F = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
const OCT_V: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const OCT_F = [0, 2, 4, 4, 2, 1, 1, 2, 5, 5, 2, 0, 4, 3, 0, 1, 3, 4, 5, 3, 1, 0, 3, 5];

/** Flat polygons into the builder, each with vertices and a tone of its own, turned to face away from `c`. */
function facets(m: MeshBuilder, polys: { p: V3[]; col: Col[] }[], c: V3): void {
  for (const f of polys) {
    const p = f.p;
    // which way it faces, by its first corner
    const ux = p[1]![0] - p[0]![0];
    const uy = p[1]![1] - p[0]![1];
    const uz = p[1]![2] - p[0]![2];
    const vx = p[2]![0] - p[0]![0];
    const vy = p[2]![1] - p[0]![1];
    const vz = p[2]![2] - p[0]![2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    let mx = 0;
    let my = 0;
    let mz = 0;
    for (const q of p) {
      mx += q[0] / p.length;
      my += q[1] / p.length;
      mz += q[2] / p.length;
    }
    const flip = nx * (mx - c[0]) + ny * (my - c[1]) + nz * (mz - c[2]) < 0;
    const i0 = m.count;
    for (let i = 0; i < p.length; i++) m.vert(p[i]![0], p[i]![1], p[i]![2], f.col[Math.min(i, f.col.length - 1)]!, 0);
    for (let i = 1; i < p.length - 1; i++) {
      if (flip) m.tri(i0, i0 + i + 1, i0 + i);
      else m.tri(i0, i0 + i, i0 + i + 1);
    }
  }
}

const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * A block broken from a bed: four walls a little out of square, a flat top
 * that carries dust and tilts as it came to rest, one corner knocked off, its
 * foot buried and dark where it meets the ground. `bedded` gives it a second
 * bed: a step round its waist, the upper bed of another tone.
 */
function block(m: MeshBuilder, rng: Rng, rx: number, ry: number, rz: number, col: Col, o: { sink?: number; chip?: boolean; bedded?: boolean; over?: Col } = {}): void {
  const base = typeof col === 'number' ? rgb(col) : col;
  const sink = o.sink ?? 0.3;
  const yaw = rng.range(0, 6.3);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const tx = rng.range(-0.22, 0.22);
  const tz = rng.range(-0.22, 0.22);
  const shx = rng.range(-0.14, 0.14) * rx;
  const shz = rng.range(-0.14, 0.14) * rz;
  const SX = [-1, 1, 1, -1];
  const SZ = [-1, -1, 1, 1];
  const ring = (y: number, k: number, lean: number, tilt: number): V3[] =>
    SX.map((sx, i) => {
      const x = sx * rx * k * rng.range(0.88, 1.1) + shx * lean;
      const z = SZ[i]! * rz * k * rng.range(0.88, 1.1) + shz * lean;
      return [x * c + z * s, y + (sx * tx + SZ[i]! * tz) * ry * tilt, -x * s + z * c] as V3;
    });
  const B = ring(-ry * sink, 1.1, 0, 0);
  const T = ring(ry, rng.range(0.82, 0.98), 1, 1);
  const W = o.bedded ? ring(ry * rng.range(0.4, 0.58), 1.02, 0.5, 0.5) : null;
  // the upper bed stands a little in from the lower: a ledge
  const W2 = W ? W.map((p) => [p[0] * 0.9, p[1], p[2] * 0.9] as V3) : null;
  const dusty = mixCol(base, DUST, 0.45);
  // the upper bed: a neighbour of the lower, never a stranger to it
  const upper = o.over ? mixCol(base, o.over, 0.35) : shade(base, 1.06);
  const foot = shade(base, 0.5);
  const polys: { p: V3[]; col: Col[] }[] = [];
  const k = o.chip === false ? -1 : rng.int(0, 3);
  const f = rng.range(0.28, 0.5);
  const low = W2 ?? B;
  const kn = (k + 1) % 4;
  const kp = (k + 3) % 4;
  const pA = k < 0 ? T[0]! : mix3(T[k]!, T[kn]!, f);
  const pB = k < 0 ? T[0]! : mix3(T[k]!, T[kp]!, f * rng.range(0.7, 1.2));
  const pD = k < 0 ? T[0]! : mix3(T[k]!, low[k]!, f * rng.range(0.8, 1.4));
  // the top, dust on it
  const top: V3[] = [];
  for (let i = 0; i < 4; i++) {
    if (i === k) top.push(pB, pA);
    else top.push(T[i]!);
  }
  polys.push({ p: top, col: [shade(dusty, rng.range(0.98, 1.08))] });
  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    const tone = rng.range(0.82, 1.06);
    const hi = shade(upper, tone);
    const lo = shade(base, tone * 0.94);
    const wall: V3[] = i === k ? [low[i]!, low[n]!, T[n]!, pA, pD] : n === k ? [low[i]!, low[n]!, pD, pB, T[i]!] : [low[i]!, low[n]!, T[n]!, T[i]!];
    polys.push({ p: wall, col: W ? [hi] : [mixCol(foot, lo, 0.25), mixCol(foot, lo, 0.25), lo, lo, lo] });
    if (W && W2) {
      // the ledge between the beds, then the lower bed down into the ground
      polys.push({ p: [W[i]!, W[n]!, W2[n]!, W2[i]!], col: [shade(dusty, 0.95)] });
      polys.push({ p: [B[i]!, B[n]!, W[n]!, W[i]!], col: [foot, foot, lo, lo] });
    }
  }
  if (k >= 0) polys.push({ p: [pA, pB, pD], col: [shade(mixCol(base, upper, 0.5), 1.06)] });
  facets(m, polys, [0, ry * 0.3, 0]);
}

/**
 * A rock: an irregular solid of flat faces, broken by a few planes, its foot
 * under the ground. Half extents (rx, rz) and the height it stands above
 * ground (ry). Every face has vertices of its own and a tone of its own, so
 * it reads by its planes in shade as much as in sun: dark at the foot, dusty
 * on top.
 */
export function rock(m: MeshBuilder, rng: Rng, rx: number, ry: number, rz: number, col: Col, o: RockOpts = {}): void {
  m.grainPush(6);
  shapeRock(m, rng, rx, ry, rz, col, o);
  m.grainPop();
}

/**
 * A stone somebody set at a post's foot, round a fire or on a heap: middle and half sizes as a blob's, its shape by where
 * it lies. (As blobs of five sides they were little double pyramids.)
 */
export function fieldStone(m: MeshBuilder, x: number, y: number, z: number, rx: number, ry: number, rz: number, col: Col): void {
  m.push().translate(x, y - 0.515 * ry, z);
  rock(m, new Rng(1 + Math.round(Math.abs(x * 1310 + y * 570 + z * 3110 + rx * 9770))), rx, 1.515 * ry, rz, col, { sink: 0.32 });
  m.pop();
}

function shapeRock(m: MeshBuilder, rng: Rng, rx: number, ry: number, rz: number, col: Col, o: RockOpts): void {
  const style = o.style ?? 'boulder';
  if (style === 'block' || style === 'slab') {
    block(m, rng, rx, ry, rz, col, { sink: o.sink, chip: !o.cheap, bedded: !o.cheap && rx > 0.8 && ry > 0.8, over: o.seam });
    return;
  }
  const V0 = o.cheap ? OCT_V : ICO_V;
  const F = o.cheap ? OCT_F : ICO_F;
  const rough = style === 'cobble' ? 0.1 : 0.3;
  // a random turn, so no two show the same faces
  const ya = rng.range(0, 6.3);
  const pa = rng.range(-0.5, 0.5);
  const cy = Math.cos(ya);
  const sy = Math.sin(ya);
  const cp = Math.cos(pa);
  const sp = Math.sin(pa);
  const P: V3[] = V0.map((v) => {
    const k = 1 + rng.range(-rough, rough);
    const x = v[0] * cy + v[2] * sy;
    const z0 = -v[0] * sy + v[2] * cy;
    const y = v[1] * cp - z0 * sp;
    const z = v[1] * sp + z0 * cp;
    return [x * k, y * k, z * k];
  });
  // break it: planes that cut corners off (a cobble has none). The first is the bed it lay in: a flat top
  const cuts = style === 'cobble' ? 0 : o.cheap ? 1 : rng.int(3, 4);
  for (let c = 0; c < cuts; c++) {
    let nx = c === 0 ? rng.range(-0.2, 0.2) : rng.range(-1, 1);
    let ny = c === 0 ? 1 : rng.range(-0.2, 0.6);
    let nz = c === 0 ? rng.range(-0.2, 0.2) : rng.range(-1, 1);
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const dCut = c === 0 ? rng.range(0.45, 0.62) : rng.range(0.5, 0.75);
    for (const p of P) {
      const over = p[0] * nx + p[1] * ny + p[2] * nz - dCut;
      if (over > 0) {
        p[0] -= nx * over;
        p[1] -= ny * over;
        p[2] -= nz * over;
      }
    }
  }
  // to size: the solid spans -1..1; lift it so `sink` of its height is underground, and flatten what is below that
  let lo = 1;
  let hi = -1;
  for (const p of P) {
    lo = Math.min(lo, p[1]);
    hi = Math.max(hi, p[1]);
  }
  const sink = o.sink ?? 0.3;
  const full = ry * (1 + sink);
  for (const p of P) {
    p[0] *= rx;
    p[2] *= rz;
    p[1] = ((p[1] - lo) / (hi - lo)) * full - ry * sink;
    if (p[1] < -ry * sink * 0.6) {
      // the buried foot spreads a little: it sits in the ground, not on it
      p[0] *= 1.08;
      p[2] *= 1.08;
    }
  }
  const base = typeof col === 'number' ? rgb(col) : col;
  const dusty = mixCol(base, DUST, 0.35);
  const seamY = ry * rng.range(0.3, 0.6);
  for (let f = 0; f < F.length; f += 3) {
    const a = P[F[f]!]!;
    const b = P[F[f + 1]!]!;
    const c = P[F[f + 2]!]!;
    // which way the face looks: up-facing planes carry dust, down-facing ones are in their own shade
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const ny = uz * vx - ux * vz;
    const nl = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx) || 1;
    const up = ny / nl;
    const my = (a[1] + b[1] + c[1]) / 3;
    let tone: RGB = shade(mixCol(base, dusty, Math.max(0, up) * 0.9), (0.88 + 0.14 * up) * rng.range(0.9, 1.1));
    if (o.seam !== undefined && Math.abs(my - seamY) < ry * 0.14) tone = mixCol(tone, o.seam, 0.4);
    for (const p of [a, b, c]) {
      // darker toward the ground it stands in
      const g = Math.min(1, Math.max(0, (p[1] + ry * 0.05) / (ry * 0.45)));
      m.vert(p[0], p[1], p[2], shade(tone, 0.62 + 0.38 * g), 0);
    }
    const i = m.count - 3;
    m.tri(i, i + 1, i + 2);
  }
}

/** A trail cairn, `h` tall: flat stones stacked off plumb, each a little smaller than the one under it. */
export function cairn(m: MeshBuilder, rng: Rng, h: number, col: Col): void {
  const n = rng.int(6, 8);
  let y = -0.06;
  let r = h * 0.34;
  let x = 0;
  let z = 0;
  for (let i = 0; i < n; i++) {
    const t = (h / n) * rng.range(0.85, 1.2);
    m.push().translate(x, y, z).rotate(rng.range(-0.1, 0.1), 0, rng.range(-0.1, 0.1));
    block(m, rng, r * rng.range(0.9, 1.15), t, r * rng.range(0.75, 1.0), shade(col, rng.range(0.82, 1.12)), { sink: 0.04, chip: i < 3 });
    m.pop();
    y += t * 0.96;
    x += rng.range(-0.12, 0.12) * r;
    z += rng.range(-0.12, 0.12) * r;
    r *= rng.range(0.82, 0.92);
  }
}

/** A balanced rock, `h` tall: soft beds worn to a waist in a stack of slabs, hard ledges standing proud of them, a caprock wider than its neck. */
export function balancedRock(m: MeshBuilder, rng: Rng, h: number, y0: number): void {
  const r = h * rng.range(0.24, 0.3);
  const lx = rng.range(-0.1, 0.1) * h;
  const lz = rng.range(-0.1, 0.1) * h;
  const soft = mixCol(bedColour(y0 - 120), DUST, 0.25);
  const hard = bedColour(y0 - 2);
  // [share of the height, half width against r, hard bed?] from the foot up: the last is the cap
  const beds = [
    [0.2, 1.3, 0],
    [0.07, 1.45, 1],
    [0.2, 0.85, 0],
    [0.06, 1.0, 1],
    [0.16, 0.55, 0],
    [0.31, 1.25, 1],
  ];
  let y = 0;
  beds.forEach(([t, k, hd], i) => {
    const th = h * t!;
    const f = y / h;
    m.push().translate(lx * f + rng.range(-0.06, 0.06) * r, y, lz * f + rng.range(-0.06, 0.06) * r);
    block(m, rng, r * k! * rng.range(0.92, 1.08), th, r * k! * rng.range(0.82, 1.0), shade(hd ? hard : soft, rng.range(0.9, 1.08)), { sink: i === 0 ? 0.3 : 0.04, chip: !!hd, bedded: i === beds.length - 1 });
    m.pop();
    y += th * 0.97;
  });
}

// ---------------------------------------------------------------- cactus

/** The made saguaros (art/plants) by arms, and how tall each was made. */
const SAGUAROS: readonly (readonly [string, number])[] = [
  ['saguaro_1', 2.6],
  ['saguaro_2', 4.2],
  ['saguaro_3', 5.4],
  ['saguaro_4', 6.6],
];

/**
 * Stand a made plant where the builder is, and note it for the camera, which keeps clear of what the
 * scatter models (lens-logic.ts).
 */
function stand(m: MeshBuilder, name: string, scale: number, turn: number): void {
  const { lo, hi } = PIECES.get(name)!;
  m.push().rotate(0, turn, 0).scale(scale);
  m.field!.add(name, m.matrix());
  const pos: number[] = [];
  for (const x of [lo[0]!, hi[0]!]) for (const y of [lo[1]!, hi[1]!]) for (const z of [lo[2]!, hi[2]!]) pos.push(...m.xf(x * 0.8, y, z * 0.8).toArray());
  notePlant(pos, 0);
  m.pop();
}

/**
 * A saguaro `h` metres tall: a made one, or where the packs are not here one modelled on the spot. (The
 * old shape is modelled either way, and let go: the whole country is sown off one stream of chance, and
 * a plant that drew less of it would move all the rest.)
 */
export function saguaro(m: MeshBuilder, rng: Rng, h: number, arms = -1): void {
  if (!m.field?.ready) return void saguaroShape(m, rng, h, arms);
  const n = saguaroShape(new MeshBuilder(), rng, h, arms);
  const [name, tall] = SAGUAROS[Math.min(3, n)]!;
  stand(m, name, h / tall, h * 17.3);
}

/** A ribbed column with a bevelled crown, arms that each turn their own elbow. Returns how many arms. */
function saguaroShape(m: MeshBuilder, rng: Rng, h: number, arms: number): number {
  const r = 0.24 + h * 0.024;
  const hue = rng.next();
  const C = mixCol(CACTUS, 0x6c7a4e, hue * 0.6);
  const D = mixCol(CACTUS_D, 0x4c5a34, hue * 0.6);
  const L = mixCol(CACTUS_L, 0x9da35c, hue * 0.6);
  const lx = rng.range(-0.03, 0.03) * h;
  const lz = rng.range(-0.03, 0.03) * h;
  tube(
    m,
    [
      [0, -0.3, 0],
      [lx * 0.3, h * 0.28, lz * 0.3],
      [lx * 0.75, h * 0.74, lz * 0.75],
      [lx, h * 0.95, lz],
      [lx, h, lz],
    ],
    [r * 0.9, r * 1.07, r, r * 0.9, r * 0.6],
    10,
    [shade(D, 0.7), D, C, mixCol(C, L, 0.5), L],
    { star: 0.76, dark: 0.66, dome: 0.3, gloss: 0.05 },
  );
  const drawn = arms >= 0 ? arms : h < 3.4 ? 0 : h < 4.8 ? rng.int(0, 2) : h < 6.4 ? rng.int(1, 3) : rng.int(2, 4);
  let ang = rng.range(0, Math.PI * 2);
  // Past a young spear's height a saguaro always carries an arm (a tall bare column read as a dark
  // post). The arm it was not dealt is drawn from a stream of its own: every plant in the world is
  // scattered off the one stream, and a single extra draw here moved them all.
  const forced = arms < 0 && drawn === 0 && h >= 3.4;
  const n = forced ? 1 : drawn;
  const shared = rng;
  if (forced) rng = new Rng(Math.floor(h * 7919) + 13);
  for (let i = 0; i < n; i++) {
    ang += rng.range(1.5, 2.9);
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const ar = r * rng.range(0.56, 0.7);
    const y0 = h * rng.range(0.36, 0.64);
    const reach = r + ar + rng.range(0.25, 0.6);
    const rise = Math.min(h * 1.02 - y0, rng.range(0.7, 0.42 * h));
    const droop = rng.range(-0.18, 0.12);
    const out = rng.range(-0.08, 0.14);
    tube(
      m,
      [
        [c * r * 0.4, y0, s * r * 0.4],
        [c * (reach - ar * 0.9), y0 + droop, s * (reach - ar * 0.9)],
        [c * reach, y0 + droop + ar * 0.9, s * reach],
        [c * (reach + out * 0.6), y0 + rise * 0.65, s * (reach + out * 0.6)],
        [c * (reach + out), y0 + rise, s * (reach + out)],
      ],
      [ar * 0.95, ar, ar * 1.04, ar * 0.96, ar * 0.62],
      6,
      [D, D, C, mixCol(C, L, 0.5), L],
      { star: 0.74, dark: 0.66, dome: 0.3, gloss: 0.05 },
    );
  }
  rng = shared;
  if (rng.chance(0.35)) {
    // a few pale buds at the crown
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1 + ang;
      bud(m, [lx + Math.cos(a) * r * 0.3, h + r * 0.1, lz + Math.sin(a) * r * 0.3], [lx + Math.cos(a) * r * 0.5, h + r * 0.38, lz + Math.sin(a) * r * 0.5], 0.05, L, 0xe9e2c0, 0xf2ecd2, 0.6);
    }
  }
  return n;
}

/** One pad of a prickly pear in the builder's frame: it stands on its base, flat face toward z. */
function pad(m: MeshBuilder, rng: Rng, r: number, col: Col): void {
  const t = r * 0.2;
  const rim: number[] = [];
  const edge = mixCol(col, CACTUS_L, 0.55);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.52;
    const up = Math.sin(a);
    // an egg: narrow at the base it grows from
    const w = 0.62 + 0.38 * (up * 0.5 + 0.5);
    rim.push(m.vert(Math.cos(a) * r * 0.8 * w * rng.range(0.9, 1.08), r * 1.08 + up * r * 1.08, 0, up < -0.5 ? shade(col, 0.7) : edge, 0.05));
  }
  const f = m.vert(0, r * 1.05, t, col, 0.05);
  const b = m.vert(0, r * 1.05, -t, shade(col, 0.82), 0.05);
  for (let k = 0; k < 6; k++) {
    m.tri(f, rim[k]!, rim[(k + 1) % 6]!);
    m.tri(b, rim[(k + 1) % 6]!, rim[k]!);
  }
}

/** A prickly pear: a made one, or one modelled on the spot (see `saguaro`). */
export function pricklyPear(m: MeshBuilder, rng: Rng, size = 1): void {
  if (!m.field?.ready) return pearShape(m, rng, size);
  const b = new MeshBuilder();
  pearShape(b, rng, size);
  // (which one, and how it stands, by the shape it was dealt: the same plant each time)
  const n = b.count;
  stand(m, `pear_${1 + (n % 3)}`, size * (0.86 + (n % 7) * 0.05), n * 0.7);
}

/** Pads growing from pads, a few fruits on the top rims. */
function pearShape(m: MeshBuilder, rng: Rng, size: number): void {
  const grow = (r: number, depth: number): void => {
    pad(m, rng, r, depth % 2 ? PEAR : mixCol(PEAR, CACTUS, 0.6));
    const kids = depth >= 2 ? 0 : depth === 0 ? rng.int(1, 2) : rng.int(0, 1);
    for (let i = 0; i < kids; i++) {
      const side = kids === 1 ? rng.range(-0.5, 0.5) : i === 0 ? rng.range(-0.75, -0.3) : rng.range(0.3, 0.75);
      m.push()
        .translate(side * r * 0.7, r * (2.0 - Math.abs(side) * 0.5), 0)
        .rotate(rng.range(-0.35, 0.35), rng.range(-1.1, 1.1), -side * rng.range(0.5, 0.9));
      grow(r * rng.range(0.7, 0.9), depth + 1);
      m.pop();
    }
    if (kids === 0 && rng.chance(0.55)) {
      const x = rng.range(-0.3, 0.3) * r;
      bud(m, [x, r * 2.05, 0], [x * 1.3, r * 2.05 + 0.13, 0.01], 0.045, 0x7a2848, 0xa23a5c, 0xb8506a, 0.5);
    }
  };
  const base = rng.int(2, 4);
  let a = rng.range(0, 6.3);
  for (let i = 0; i < base; i++) {
    a += (Math.PI * 2) / base + rng.range(-0.5, 0.5);
    const d = rng.range(0.05, 0.3) * size;
    m.push()
      .translate(Math.cos(a) * d, -0.05, Math.sin(a) * d)
      .rotate(rng.range(0.15, 0.6), -a + Math.PI / 2 + rng.range(-0.5, 0.5), rng.range(-0.25, 0.25));
    grow(rng.range(0.2, 0.3) * size, i === 0 ? 0 : 1);
    m.pop();
  }
}

/** A barrel cactus: a fat ribbed keg with a ring of flowers. */
export function barrelCactus(m: MeshBuilder, rng: Rng, h = 0.7): void {
  const r = h * rng.range(0.42, 0.52);
  const lean = rng.range(-0.12, 0.12) * h;
  tube(
    m,
    [
      [0, -0.06, 0],
      [lean * 0.3, h * 0.35, 0],
      [lean * 0.8, h * 0.8, 0],
      [lean, h, 0],
    ],
    [r * 0.78, r, r * 0.88, r * 0.42],
    10,
    [shade(CACTUS_D, 0.75), CACTUS_D, CACTUS, CACTUS_L],
    { star: 0.74, dark: 0.62, dome: 0.15, gloss: 0.05 },
  );
  const F = rng.chance(0.5) ? 0xd9a13a : 0xc8542e;
  for (let k = 0; k < 4; k++) {
    const a = k * 1.57 + rng.range(-0.3, 0.3);
    bud(m, [lean + Math.cos(a) * r * 0.2, h, Math.sin(a) * r * 0.2], [lean + Math.cos(a) * r * 0.42, h + r * 0.3, Math.sin(a) * r * 0.42], 0.05, shade(F, 0.7), F, shade(F, 1.2), 0.6);
  }
}

/** A cholla: a dark stem and stubby pale joints that fork. */
export function cholla(m: MeshBuilder, rng: Rng, h = 1.3): void {
  const J = 0xa9a468;
  const JD = 0x6c7046;
  const joint = (a: V3, dir: V3, len: number, r: number, depth: number): void => {
    const b: V3 = [a[0] + dir[0] * len, a[1] + dir[1] * len, a[2] + dir[2] * len];
    tube(m, [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], b], [r * 0.8, r * 1.1, r * 0.6], 4, [depth > 1 ? BARK : JD, depth > 1 ? JD : J, mixCol(J, 0xe2d9a0, 0.5)], { dome: 0.5, twist: 0.4 });
    if (depth <= 0) return;
    const kids = rng.int(2, 3);
    const a0 = rng.range(0, 6.3);
    for (let i = 0; i < kids; i++) {
      const ang = a0 + (i / kids) * Math.PI * 2 + rng.range(-0.4, 0.4);
      const up = rng.range(0.3, 0.9);
      const d: V3 = [Math.cos(ang) * Math.cos(up), Math.sin(up), Math.sin(ang) * Math.cos(up)];
      const from: V3 = [a[0] + dir[0] * len * 0.85, a[1] + dir[1] * len * 0.85, a[2] + dir[2] * len * 0.85];
      joint(from, d, len * rng.range(0.5, 0.7), r * 0.85, depth - 1);
    }
  };
  joint([0, -0.1, 0], [rng.range(-0.1, 0.1), 1, rng.range(-0.1, 0.1)], h * 0.55, h * 0.07, 2);
}

// ---------------------------------------------------------------- grass and scrub

/** A bunchgrass tuft: a fan of flat blades, dark at the root. */
function grassTuft(m: MeshBuilder, rng: Rng, h: number, n: number, col: Col, dark: Col, light: Col, sprigs = 2): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const lean = rng.range(0.1, 0.75);
    const hh = h * rng.range(0.55, 1.12) * (1 - lean * 0.25);
    const c = Math.cos(a);
    const s = Math.sin(a);
    shard(m, [c * 0.03, -0.05, s * 0.03], [c * (0.04 + lean * hh), hh, s * (0.04 + lean * hh)], h * rng.range(0.028, 0.046), dark, i % 3 === 0 ? light : col);
  }
  // a few strays beside it, so it has no single point it all springs from
  for (let i = 0; i < sprigs; i++) {
    const a = rng.range(0, 6.3);
    const d = h * rng.range(0.45, 0.9);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const hh = h * rng.range(0.35, 0.6);
    shard(m, [x, -0.04, z], [x + rng.range(-0.1, 0.1), hh, z + rng.range(-0.1, 0.1)], h * 0.05, dark, col);
  }
}

/** A big old bunch of grass with a thatch heart: what a meadow looks like from across it. */
function grassBunch(m: MeshBuilder, rng: Rng): void {
  const from = m.count;
  m.loft(
    [
      { p: [0, -0.05, 0], rx: 0.17, rz: 0.17, col: shade(GRASS_D, 0.9) },
      { p: [0, 0.13, 0], rx: 0.09, rz: 0.09, col: mixCol(GRASS_D, GRASS, 0.5) },
    ],
    5,
    false,
    true,
  );
  jitter(m, from, 0.06, 3);
  grassTuft(m, rng, 0.66, 13, GRASS, GRASS_D, GRASS_L, 0);
}

/**
 * A lump of small leaf: a faceted dome open underneath, dark at the skirt and
 * pale on the crown, its top knocked off centre. Three faces a side.
 */
function lump(m: MeshBuilder, rng: Rng, x: number, y: number, z: number, rx: number, ry: number, rz: number, col: Col, dark: Col, light: Col, sides = 5, closed = false): void {
  const start = m.count;
  const a0 = rng.range(0, 6.3);
  for (let ri = 0; ri < 2; ri++) {
    for (let k = 0; k < sides; k++) {
      const a = a0 + ((k + ri * 0.5) / sides) * Math.PI * 2;
      const rr = (ri === 0 ? 1 : 0.7) * rng.range(0.78, 1.2);
      const yy = ri === 0 ? rng.range(-0.06, 0.14) : rng.range(0.5, 0.74);
      m.vert(x + Math.cos(a) * rx * rr, y + yy * ry, z + Math.sin(a) * rz * rr, ri === 0 ? shade(dark, rng.range(0.85, 1.1)) : shade(col, rng.range(0.86, 1.12)), 0);
    }
  }
  for (let i = 0; i < sides; i++) {
    const a = start + i;
    const b = start + ((i + 1) % sides);
    m.idx.push(a, a + sides, b, b, a + sides, b + sides);
  }
  const top = m.vert(x + rng.range(-0.3, 0.3) * rx, y + ry * rng.range(0.9, 1.06), z + rng.range(-0.3, 0.3) * rz, light, 0);
  for (let i = 0; i < sides; i++) m.idx.push(top, start + sides + ((i + 1) % sides), start + sides + i);
  if (closed) {
    // seen from below (a crown overhead): a dark belly
    const bot = m.vert(x, y - ry * 0.22, z, shade(dark, 0.8), 0);
    for (let i = 0; i < sides; i++) m.idx.push(bot, start + i, start + ((i + 1) % sides));
  }
}

/**
 * A bush: two faceted heads of unequal size grown into each other on a few
 * woody stems, and all over them small pale leaves standing a little proud,
 * so the outline is soft and broken and never a stone's. `r`, `h` its half
 * width and height; `lift` shows the stems under it (a broom); `up` turns
 * the leaves from outward to upright.
 */
function scrub(m: MeshBuilder, rng: Rng, o: { r: number; h: number; lift: number; leaves: number; len: number; up: number; col: Col; dark: Col; tip: Col; stems?: number }): void {
  const a0 = rng.range(0, 6.3);
  // the second head: smaller, lower, off to one side
  const sx = Math.cos(a0) * o.r * 0.55;
  const sz = Math.sin(a0) * o.r * 0.55;
  const body = mixCol(o.dark, o.col, 0.8);
  lump(m, rng, -sx * 0.35, o.lift, -sz * 0.35, o.r * 0.78, o.h * 0.92, o.r * 0.78, body, mixCol(o.dark, o.col, 0.25), o.col, 4);
  lump(m, rng, sx, o.lift, sz, o.r * 0.52, o.h * rng.range(0.55, 0.72), o.r * 0.52, shade(body, 0.94), mixCol(o.dark, o.col, 0.25), o.col, 4);
  let a = a0;
  for (let i = 0; i < o.leaves; i++) {
    a += 2.4 + rng.range(-0.25, 0.25);
    // every third leaf belongs to the small head
    const small = i % 3 === 2;
    const cx = small ? sx : -sx * 0.35;
    const cz = small ? sz : -sz * 0.35;
    const rr = o.r * (small ? 0.52 : 0.78);
    const hh = o.h * (small ? 0.62 : 0.92);
    const el = 0.1 + Math.pow(rng.next(), 0.7) * 1.3;
    const c = Math.cos(el);
    const sn = Math.sin(el);
    const k = rng.range(0.7, 0.9);
    const bx = cx + Math.cos(a) * c * rr * k;
    const bz = cz + Math.sin(a) * c * rr * k;
    const by = o.lift + hh * (0.08 + 0.7 * sn);
    const len = o.len * rng.range(0.75, 1.3);
    const out = c * (1 - o.up) + 0.15;
    shard(m, [bx, by, bz], [bx + Math.cos(a) * out * len, by + (sn * (1 - o.up) + o.up + 0.25) * len, bz + Math.sin(a) * out * len], len * rng.range(0.42, 0.58), o.col, i % 4 === 0 ? mixCol(o.col, o.tip, 0.5) : o.tip);
  }
  // the woody stems that show under the skirt
  for (let i = 0; i < (o.stems ?? 2); i++) {
    const sa = a0 + 1 + i * 2.2;
    shard(m, [rng.range(-0.04, 0.04), -0.05, rng.range(-0.04, 0.04)], [Math.cos(sa) * o.r * 0.4, o.lift + 0.12, Math.sin(sa) * o.r * 0.4], 0.04, shade(BARK, 0.8), BARK);
  }
}

function yucca(m: MeshBuilder, rng: Rng): void {
  const n = 13;
  const D = 0x55653a;
  const C = 0x8a8e62;
  const trunk = 0.28;
  tube(m, [[0, -0.1, 0], [0.02, trunk, 0.01]], [0.12, 0.07], 5, [0x6e5c3c, 0x8f7c50], { open: true, star: 0.7 });
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + rng.range(-0.2, 0.2);
    const up = 0.15 + (i / n) * 1.15 + rng.range(-0.1, 0.1);
    const L = rng.range(0.55, 0.82);
    const c = Math.cos(a);
    const s = Math.sin(a);
    shard(m, [c * 0.03, trunk - 0.06, s * 0.03], [c * Math.cos(up) * L, trunk + Math.sin(up) * L, s * Math.cos(up) * L], 0.05, D, i % 2 ? C : mixCol(C, 0xc2c890, 0.5));
  }
  // the flower stalk
  tube(m, [[0, trunk, 0], [0.04, 1.2, 0.02], [0.07, 1.95, 0.03]], [0.028, 0.022, 0.016], 3, [0x77783f, 0x8a8a52], { open: true });
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1;
    const y = 1.55 + i * 0.17;
    bud(m, [0.06, y, 0.03], [0.07 + Math.cos(a) * 0.12, y + 0.34, 0.03 + Math.sin(a) * 0.12], 0.07, 0xa9a47c, 0xd2cba4, 0xe2dbb8, 0.45, a);
  }
}

function agave(m: MeshBuilder, rng: Rng): void {
  const D = 0x4f6452;
  const C = 0x7d937c;
  const Lc = 0xa9b99c;
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + rng.range(-0.15, 0.15);
    const up = 0.25 + (i / n) * 1.0;
    const L = rng.range(0.45, 0.62);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const w = 0.09;
    // a fat leaf folded along its spine: two faces
    const b0 = m.vert(-s * w * 0.6, 0.0, c * w * 0.6, D, 0.1);
    const b1 = m.vert(s * w * 0.6, 0.0, -c * w * 0.6, D, 0.1);
    const mx = c * Math.cos(up) * L * 0.5;
    const mz = s * Math.cos(up) * L * 0.5;
    const my = Math.sin(up) * L * 0.5;
    const m0 = m.vert(mx - s * w, my + 0.05, mz + c * w, C, 0.1);
    const m1 = m.vert(mx + s * w, my + 0.05, mz - c * w, C, 0.1);
    const spine = m.vert(mx, my - 0.03, mz, shade(C, 0.8), 0.1);
    const tip = m.vert(c * Math.cos(up) * L, Math.sin(up) * L + 0.04, s * Math.cos(up) * L, Lc, 0.1);
    m.tri(b0, spine, m0).tri(b1, m1, spine).tri(b0, b1, spine);
    m.tri(m0, spine, tip).tri(spine, m1, tip);
  }
}

function ocotillo(m: MeshBuilder, rng: Rng): void {
  const n = 8;
  const D = 0x5a5a40;
  const C = 0x7f8454;
  let a = rng.range(0, 6.3);
  for (let i = 0; i < n; i++) {
    a += 2.4 + rng.range(-0.4, 0.4);
    const out = rng.range(0.25, 0.75);
    const h = rng.range(2.0, 3.4);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const k = rng.range(-0.25, 0.25);
    const tip: V3 = [c * out * h * 0.5 + s * k, h, s * out * h * 0.5 - c * k];
    tube(m, [[c * 0.05, -0.1, s * 0.05], [c * out * h * 0.16 - s * k * 0.5, h * 0.45, s * out * h * 0.16 + c * k * 0.5], tip], [0.04, 0.032, 0.012], 3, [D, C, mixCol(C, 0xb9b070, 0.5)], { open: true, twist: 0.5 });
    if (i % 2 === 0) bud(m, tip, [tip[0] + c * 0.08, tip[1] + 0.26, tip[2] + s * 0.08], 0.045, 0x9c3a22, 0xc8502a, 0xe0703a, 0.4);
  }
}

function tumbleweed(m: MeshBuilder, rng: Rng): void {
  const C = 0xa8946a;
  const D = 0x6e5c40;
  const r = 0.38;
  // hoops of dry stalk, each a flat sliver, crossing through a ball
  for (let i = 0; i < 12; i++) {
    const a = rng.range(0, 6.3);
    const el = rng.range(-0.9, 1.3);
    const b = rng.range(0, 6.3);
    const el2 = rng.range(-0.6, 1.4);
    const p: V3 = [Math.cos(a) * Math.cos(el) * r, r * 0.95 + Math.sin(el) * r, Math.sin(a) * Math.cos(el) * r];
    const q: V3 = [Math.cos(b) * Math.cos(el2) * r, r * 0.95 + Math.sin(el2) * r, Math.sin(b) * Math.cos(el2) * r];
    const i0 = m.vert(p[0], p[1], p[2], D, 0);
    const i1 = m.vert(p[0] * 0.8 + rng.range(-0.06, 0.06), p[1] + 0.07, p[2] * 0.8, C, 0);
    const i2 = m.vert(q[0], q[1], q[2], i % 2 ? C : mixCol(C, 0xd8c48e, 0.5), 0);
    m.tri(i0, i1, i2);
  }
}

function reeds(m: MeshBuilder, rng: Rng): void {
  for (let i = 0; i < 11; i++) {
    const x = rng.range(-0.45, 0.45);
    const z = rng.range(-0.45, 0.45);
    const h = rng.range(0.9, 1.8);
    const lx = rng.range(-0.25, 0.25);
    const lz = rng.range(-0.25, 0.25);
    shard(m, [x, -0.2, z], [x + lx, h, z + lz], 0.035, 0x5c6840, i % 2 ? 0x8e9258 : 0xa6a66a);
    if (i % 4 === 0) bud(m, [x + lx * 0.85, h * 0.85, z + lz * 0.85], [x + lx * 1.05, h + 0.2, z + lz * 1.05], 0.04, 0x4a2e1c, 0x5a3a22, 0x6e4a2c, 0.5);
  }
}

// ---------------------------------------------------------------- stones

/** A handful of small stones on the ground: grey, so the instance's tint is their colour. */
function stones(m: MeshBuilder, rng: Rng, n: number, spread: number, size: number): void {
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, 6.3);
    const d = i === 0 ? rng.range(0, 0.15) * spread : Math.sqrt(rng.range(0.05, 1)) * spread;
    const r = (i === 0 ? rng.range(0.85, 1.2) : rng.range(0.35, 0.8)) * size;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const yaw = rng.range(0, 6.3);
    const base: number[] = [];
    for (let k = 0; k < 4; k++) {
      const b = yaw + (k / 4) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const rr = r * rng.range(0.75, 1.15) * (k % 2 ? 0.75 : 1);
      base.push(m.vert(x + Math.cos(b) * rr, -0.03, z + Math.sin(b) * rr, GREY_LO, 0));
    }
    const h = r * rng.range(0.3, 0.5);
    if (i < 1) {
      // a ridge: two top vertices, six faces
      const t0 = m.vert(x + Math.cos(yaw) * r * 0.35, h, z + Math.sin(yaw) * r * 0.35, GREY_HI, 0);
      const t1 = m.vert(x - Math.cos(yaw) * r * 0.3, h * 0.8, z - Math.sin(yaw) * r * 0.3, GREY_TOP, 0);
      m.tri(t0, base[1]!, base[0]!).tri(t0, base[0]!, base[3]!);
      m.tri(t1, base[3]!, base[2]!).tri(t1, base[2]!, base[1]!);
      m.tri(t0, t1, base[1]!).tri(t0, base[3]!, t1);
    } else {
      const t = m.vert(x + rng.range(-0.5, 0.5) * r, h, z + rng.range(-0.5, 0.5) * r, GREY_HI, 0);
      for (let k = 0; k < 4; k++) m.tri(t, base[(k + 1) % 4]!, base[k]!);
    }
  }
}
const GREY_LO: RGB = [0.52, 0.5, 0.5];
const GREY_TOP: RGB = [0.92, 0.9, 0.88];
const GREY_HI: RGB = [1.06, 1.03, 0.98];

/** One stone the size of a hat or a saddle, grey for tinting, its foot buried. */
function stone(m: MeshBuilder, rng: Rng): void {
  // five buried corners, a tilted three-cornered top: nine faces
  const yaw = rng.range(0, 6.3);
  const base: number[] = [];
  for (let k = 0; k < 5; k++) {
    const a = yaw + (k / 5) * Math.PI * 2 + rng.range(-0.25, 0.25);
    const r = rng.range(0.26, 0.4) * (k % 2 ? 0.8 : 1);
    base.push(m.vert(Math.cos(a) * r, -0.08, Math.sin(a) * r * 0.8, GREY_LO, 0));
  }
  const top: number[] = [];
  const h = rng.range(0.2, 0.32);
  for (let k = 0; k < 3; k++) {
    const a = yaw + 0.4 + (k / 3) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const r = rng.range(0.1, 0.2);
    top.push(m.vert(Math.cos(a) * r, h * (k === 0 ? 1 : rng.range(0.7, 0.9)), Math.sin(a) * r * 0.8, k === 0 ? GREY_HI : GREY_TOP, 0));
  }
  m.tri(top[0]!, top[2]!, top[1]!);
  // sides: base corner k stands under top corner floor(k * 3 / 5)
  const under = [0, 0, 1, 1, 2];
  for (let k = 0; k < 5; k++) {
    const n = (k + 1) % 5;
    m.tri(top[under[k]!]!, base[n]!, base[k]!);
    if (under[n] !== under[k]) m.tri(top[under[k]!]!, top[under[n]!]!, base[n]!);
  }
}

// ---------------------------------------------------------------- trees

/** A trunk with a flare of roots at the foot, along a path. */
function trunk(m: MeshBuilder, pts: V3[], r0: number, r1: number, sides: number, col: Col, twist = 0): void {
  const n = pts.length;
  const p: V3[] = [[pts[0]![0], pts[0]![1] - 0.3, pts[0]![2]], [pts[0]![0], pts[0]![1] + 0.2, pts[0]![2]], ...pts.slice(1)];
  const rad = [r0 * 2.1, r0 * 1.2];
  const cols: Col[] = [shade(col, 0.55), shade(col, 0.82)];
  const star = [0.5, 0.8];
  for (let i = 1; i < n; i++) {
    const t = i / (n - 1);
    rad.push(r0 + (r1 - r0) * t);
    cols.push(shade(col, i % 2 ? 1.08 : 0.94));
    star.push(0.88);
  }
  tube(m, p, rad, sides, cols, { star, dark: 0.68, twist, open: true });
}

function limb(m: MeshBuilder, a: V3, b: V3, r0: number, r1: number, col: Col, bend = 0.12, sides = 4): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const mid: V3 = [(a[0] + b[0]) / 2 + bend * len * 0.6, (a[1] + b[1]) / 2 + bend * len, (a[2] + b[2]) / 2 - bend * len * 0.5];
  tube(m, [a, mid, b], [r0, (r0 + r1) / 2, r1], sides, [shade(col, 0.9), col, shade(col, 1.1)], { open: true });
}

/** Sprays of leaf standing out of a mass at (x, y, z): they break its outline. `drop` hangs them instead. */
function sprays(m: MeshBuilder, rng: Rng, x: number, y: number, z: number, r: number, n: number, len: number, col: Col, tip: Col, drop = 0): void {
  let a = rng.range(0, 6.3);
  for (let i = 0; i < n; i++) {
    a += 2.4 + rng.range(-0.5, 0.5);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const d = r * rng.range(0.6, 0.95);
    const l = len * rng.range(0.7, 1.3);
    const by = y + (drop ? rng.range(-0.1, 0.25) * r : rng.range(0.2, 0.6) * r);
    const up = drop ? -l : l * rng.range(0.5, 0.9);
    const out = drop ? l * 0.22 : l * 0.6;
    shard(m, [x + c * d, by, z + s * d], [x + c * (d + out), by + up, z + s * (d + out)], l * (drop ? 0.13 : 0.3), col, tip);
  }
}

/** A juniper: a short twisted trunk, a dead grey limb, a dense dark ragged crown of small masses that starts near the ground. */
function juniper(m: MeshBuilder, rng: Rng): void {
  const lean = rng.range(0.1, 0.4);
  const la = rng.range(0, 6.3);
  const lx = Math.cos(la) * lean;
  const lz = Math.sin(la) * lean;
  const h = rng.range(0.8, 1.15);
  const pts: V3[] = [
    [0, 0, 0],
    [lx * 0.6 - lz * 0.45, h * 0.55, lz * 0.6 + lx * 0.45],
    [lx * 1.3, h, lz * 1.3],
  ];
  trunk(m, pts, 0.27, 0.17, 6, BARK_J, 0.7);
  const top = pts[2]!;
  const G = mixCol(JUNIPER, 0x5d6a3a, rng.next() * 0.5);
  const D = shade(G, 0.5);
  const L = mixCol(shade(G, 1.3), 0xb5ad62, 0.25);
  const a0 = rng.range(0, 6.3);
  // the skirt: masses out on the low limbs, one side heavier than the other
  const low = rng.int(4, 5);
  for (let i = 0; i < low; i++) {
    const a = a0 + (i / low) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const d = rng.range(0.55, 0.85) * (i === 0 ? 1.25 : 1);
    const e: V3 = [top[0] + Math.cos(a) * d, top[1] + rng.range(-0.3, 0.25), top[2] + Math.sin(a) * d];
    if (i < 2) tube(m, [[top[0], top[1] - 0.15, top[2]], e], [0.1, 0.05], 3, [shade(BARK_J, 0.9), BARK_J], { open: true });
    const r = rng.range(0.62, 0.86);
    lump(m, rng, e[0], e[1] - 0.25, e[2], r, r * rng.range(1.2, 1.5), r * rng.range(0.85, 1.1), shade(G, rng.range(0.8, 1.0)), D, L);
    sprays(m, rng, e[0], e[1] + r * 0.2, e[2], r, 2, 0.3, G, L);
  }
  // the shoulders, then the leader off centre: an old juniper has no clean cone
  const mid = rng.int(2, 3);
  const ox = rng.range(-0.25, 0.25);
  const oz = rng.range(-0.25, 0.25);
  let crown = 0;
  for (let i = 0; i < mid; i++) {
    const a = a0 + 0.9 + (i / mid) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const d = rng.range(0.3, 0.55);
    const r = rng.range(0.6, 0.78);
    const y = top[1] + rng.range(0.55, 0.9);
    crown = Math.max(crown, y);
    lump(m, rng, top[0] + ox + Math.cos(a) * d, y, top[2] + oz + Math.sin(a) * d, r, r * rng.range(1.0, 1.3), r, shade(G, rng.range(0.95, 1.1)), D, L);
    sprays(m, rng, top[0] + ox + Math.cos(a) * d, y + r * 0.3, top[2] + oz + Math.sin(a) * d, r, 2, 0.3, G, L);
  }
  // (the leader sits down into the shoulders: set by the trunk alone it hung in the air over a low crown)
  const ty = crown + rng.range(1.5, 1.8) * 0.36;
  lump(m, rng, top[0] + ox * 2, ty, top[2] + oz * 2, 0.5, rng.range(0.7, 0.95), 0.48, shade(G, 1.12), D, L);
  sprays(m, rng, top[0] + ox * 2, ty + 0.3, top[2] + oz * 2, 0.4, 2, 0.3, G, L);
  // the dead limb every old juniper carries
  const da = a0 + 1.0;
  const from = pts[1]!;
  tube(m, [from, [from[0] + Math.cos(da) * 0.8, from[1] + 0.3, from[2] + Math.sin(da) * 0.8], [from[0] + Math.cos(da) * 1.7, from[1] + 0.85, from[2] + Math.sin(da) * 1.5]], [0.08, 0.055, 0.012], 3, [DEADWOOD, BLEACHED], { open: true });
}

/** A cottonwood: a stout grey trunk with a wide root flare, three boughs, a tall loose crown with sky between its masses. */
function cottonwood(m: MeshBuilder, rng: Rng, leaf: Col): void {
  const h = rng.range(2.6, 3.3);
  const lx = rng.range(-0.3, 0.3);
  const lz = rng.range(-0.3, 0.3);
  const fork: V3 = [lx, h, lz];
  trunk(m, [[0, 0, 0], [lx * 0.3 + 0.1, h * 0.5, lz * 0.3], fork], 0.44, 0.3, 6, BARK_C, 0.15);
  const D = shade(leaf, 0.5);
  const L = mixCol(shade(leaf, 1.25), 0xd8c46a, 0.25);
  const a0 = rng.range(0, 6.3);
  for (let i = 0; i < 3; i++) {
    const a = a0 + (i / 3) * Math.PI * 2 + rng.range(-0.35, 0.35);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const d = rng.range(1.3, 1.8);
    // a bough out and up, a mass at its end, a smaller one hung below and beyond it
    const e: V3 = [fork[0] + c * d, fork[1] + rng.range(1.5, 2.3), fork[2] + s * d];
    limb(m, fork, e, 0.2, 0.08, BARK_C, 0.1, 4);
    const r = rng.range(1.25, 1.6);
    lump(m, rng, e[0] + c * 0.3, e[1] - 0.3, e[2] + s * 0.3, r, r * rng.range(1.3, 1.6), r, shade(leaf, rng.range(0.86, 1.02)), D, L, 5, true);
    const r2 = rng.range(0.95, 1.2);
    const lowY = fork[1] + rng.range(0.1, 0.6);
    const fx = fork[0] + Math.cos(a + 0.7) * (d + 0.5);
    const fz = fork[2] + Math.sin(a + 0.7) * (d + 0.5);
    tube(m, [[fork[0], fork[1] - 0.4, fork[2]], [fx, lowY + 0.3, fz]], [0.11, 0.04], 3, [BARK_C], { open: true });
    lump(m, rng, fx, lowY, fz, r2, r2 * 1.2, r2, shade(leaf, 0.8), D, L, 5, true);
    sprays(m, rng, fx, lowY, fz, r2, 2, 0.8, shade(leaf, 0.8), leaf, 1);
    // and one higher, nearer the middle
    const r3 = rng.range(1.05, 1.35);
    lump(m, rng, fork[0] + Math.cos(a + 1.1) * 0.8, fork[1] + rng.range(2.6, 3.2), fork[2] + Math.sin(a + 1.1) * 0.8, r3, r3 * 1.5, r3, shade(leaf, rng.range(1.0, 1.12)), D, L, 5, true);
  }
  // the leader
  const ty = fork[1] + rng.range(4.5, 5.1);
  tube(m, [fork, [fork[0] + rng.range(-0.3, 0.3), ty, fork[2] + rng.range(-0.3, 0.3)]], [0.16, 0.05], 3, [BARK_C], { open: true });
  lump(m, rng, fork[0] + rng.range(-0.3, 0.3), ty - 0.6, fork[2] + rng.range(-0.3, 0.3), 1.05, 1.6, 1.05, shade(leaf, 1.15), D, L, 5, true);
}

/** A mesquite: two or three leaning trunks under a low, wide, flat crown with a fringe of hanging leaf. */
function mesquite(m: MeshBuilder, rng: Rng): void {
  const n = rng.int(2, 3);
  const a0 = rng.range(0, 6.3);
  const G = mixCol(MESQUITE, 0x8a8f4e, rng.next() * 0.5);
  const D = shade(G, 0.5);
  const L = mixCol(shade(G, 1.25), 0xcfc27a, 0.25);
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const d = rng.range(0.9, 1.5);
    const h = rng.range(1.1, 1.6);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const top: V3 = [c * d, h, s * d];
    trunk(m, [[c * 0.12, 0, s * 0.12], [c * d * 0.35 - s * 0.25, h * 0.5, s * d * 0.35 + c * 0.25], top], 0.15, 0.08, 5, BARK, 0.3);
    const r = rng.range(1.0, 1.3);
    lump(m, rng, top[0] + c * 0.3, top[1] + 0.1, top[2] + s * 0.3, r, r * 0.85, r, shade(G, rng.range(0.88, 1.05)), D, L, 5, true);
    sprays(m, rng, top[0] + c * 0.3, top[1] + 0.25, top[2] + s * 0.3, r, 3, 0.7, shade(G, 0.8), G, 1);
    // a second plate, further out and lower
    const e: V3 = [top[0] + c * 1.1 - s * 0.7, top[1] + rng.range(-0.3, 0.15), top[2] + s * 1.1 + c * 0.7];
    tube(m, [top, e], [0.06, 0.025], 3, [BARK], { open: true });
    const r2 = rng.range(0.7, 0.95);
    lump(m, rng, e[0], e[1], e[2], r2, r2 * 0.8, r2, shade(G, rng.range(0.8, 0.98)), D, L, 5, true);
    sprays(m, rng, e[0], e[1] + 0.1, e[2], r2, 2, 0.6, shade(G, 0.8), G, 1);
  }
  lump(m, rng, rng.range(-0.3, 0.3), 1.8, rng.range(-0.3, 0.3), 1.15, 1.0, 1.1, shade(G, 1.1), D, L, 5, true);
}

/** A river willow: a vase of thin stems, each with a narrow head of leaf that hangs long streamers. */
function willow(m: MeshBuilder, rng: Rng): void {
  const n = 5;
  const a0 = rng.range(0, 6.3);
  const G = mixCol(WILLOW, 0x7c7c50, rng.next() * 0.6);
  const D = shade(G, 0.55);
  const L = mixCol(shade(G, 1.2), 0xb8b48c, 0.3);
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const d = i === 0 ? 0.15 : rng.range(0.7, 1.2);
    const h = i === 0 ? rng.range(2.6, 3.2) : rng.range(1.6, 2.5);
    const c = Math.cos(a);
    const s = Math.sin(a);
    tube(m, [[c * 0.1, -0.2, s * 0.1], [c * d * 0.35, h * 0.55, s * d * 0.35], [c * d, h, s * d]], [0.06, 0.045, 0.02], 3, [shade(BARK, 0.9), 0x7a5a3c], { open: true });
    const r = rng.range(0.45, 0.62);
    lump(m, rng, c * (d + 0.15), h - 0.2, s * (d + 0.15), r, r * rng.range(1.5, 1.9), r, shade(G, rng.range(0.88, 1.08)), D, L, 4);
    sprays(m, rng, c * (d + 0.15), h - 0.1, s * (d + 0.15), r, 4, rng.range(0.9, 1.4), G, L, 1);
  }
}

// ---------------------------------------------------------------- dead wood and bone

/** A dead tree: a flared, fluted trunk broken off at the top, crooked limbs down to points. */
export function snag(m: MeshBuilder, rng: Rng, h = 3.4): void {
  const C = mixCol(0x7f6e5e, 0x66513f, rng.next());
  const r = h * 0.07;
  const la = rng.range(0, 6.3);
  const lean = rng.range(0.05, 0.22) * h;
  const lx = Math.cos(la) * lean;
  const lz = Math.sin(la) * lean;
  const pts: V3[] = [
    [0, 0, 0],
    [lx * 0.25 - lz * 0.5, h * 0.34, lz * 0.25 + lx * 0.5],
    [lx * 0.6 + lz * 0.35, h * 0.68, lz * 0.6 - lx * 0.35],
    [lx, h, lz],
  ];
  // the trunk, to a snapped end
  const p: V3[] = [[0, -0.3, 0], [0, 0.18, 0], pts[1]!, pts[2]!, pts[3]!];
  tube(m, p, [r * 1.9, r * 1.2, r * 0.98, r * 0.78, r * 0.4], 5, [shade(C, 0.55), shade(C, 0.8), C, shade(C, 1.1), mixCol(C, BLEACHED, 0.5)], { star: [0.6, 0.8, 0.9, 1, 1], dark: 0.7, twist: 0.45, dome: 1.6 });
  const n = rng.int(2, 3);
  let a = la + rng.range(1, 2);
  for (let i = 0; i < n; i++) {
    a += rng.range(1.6, 2.6);
    const t = 0.42 + (i / n) * 0.4 + rng.range(-0.05, 0.05);
    const seg = t < 0.68 ? 1 : 2;
    const u = t < 0.68 ? (t - 0.34) / 0.34 : (t - 0.68) / 0.32;
    const f: V3 = [pts[seg]![0] + (pts[seg + 1]![0] - pts[seg]![0]) * u, pts[seg]![1] + (pts[seg + 1]![1] - pts[seg]![1]) * u, pts[seg]![2] + (pts[seg + 1]![2] - pts[seg]![2]) * u];
    const L = h * rng.range(0.34, 0.56) * (1.1 - t * 0.4);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const k: V3 = [f[0] + c * L * 0.6, f[1] + L * rng.range(0.1, 0.35), f[2] + s * L * 0.6];
    const e: V3 = [k[0] + c * L * 0.35 - s * L * 0.2, k[1] + L * rng.range(0.4, 0.7), k[2] + s * L * 0.35 + c * L * 0.2];
    tube(m, [f, k, e], [r * 0.62, r * 0.42, r * 0.07], 4, [C, shade(C, 1.1), mixCol(C, BLEACHED, 0.5)], { open: true });
    // a twig off the elbow
    tube(m, [k, [k[0] + s * L * 0.3 + c * L * 0.15, k[1] + L * 0.3, k[2] - c * L * 0.3 + s * L * 0.15]], [r * 0.26, r * 0.04], 3, [C, mixCol(C, BLEACHED, 0.5)], { open: true });
  }
}

/** A bleached log lying where it fell, one stub of a branch left on it. */
export function log(m: MeshBuilder, rng: Rng, len = 2.4): void {
  const C = mixCol(BLEACHED, DEADWOOD, rng.next() * 0.6);
  const r = len * rng.range(0.06, 0.085);
  const pts: V3[] = [
    [-len / 2, r * 0.6, 0],
    [-len * 0.1, r * 0.72, rng.range(-0.1, 0.1) * len],
    [len * 0.25, r * 0.66, rng.range(-0.06, 0.06) * len],
    [len / 2, r * 0.5, 0],
  ];
  tube(m, pts, [r * 1.15, r, r * 0.85, r * 0.6], 5, [shade(C, 0.8), C, shade(C, 1.06), C], { star: 0.9, dark: 0.75, dome: 0.8 });
  // the root end, snapped
  const b = pts[0]!;
  const c = m.vert(b[0] - r * 0.5, b[1], b[2], shade(C, 0.5), 0);
  const s0 = m.count - 1 - 5 * 4 - 1;
  for (let i = 0; i < 5; i++) m.tri(c, s0 + i, s0 + ((i + 1) % 5));
  const f = pts[1]!;
  tube(m, [f, [f[0] + 0.15, f[1] + len * 0.2, f[2] + len * 0.12]], [r * 0.4, r * 0.1], 3, [C, BLEACHED], { open: true });
}

/** A stump with a splintered top. */
export function stump(m: MeshBuilder, rng: Rng, h = 0.5): void {
  const C = mixCol(DEADWOOD, BARK, rng.next() * 0.5);
  const r = rng.range(0.16, 0.24);
  tube(m, [[0, -0.2, 0], [0, 0.08, 0], [rng.range(-0.04, 0.04), h, rng.range(-0.04, 0.04)]], [r * 1.7, r * 1.15, r * 0.9], 6, [shade(C, 0.55), shade(C, 0.85), C], { star: [0.62, 0.84, 0.94], dark: 0.72, open: true });
  // the break: a splinter up one side
  const top = m.count - 6;
  const sp = m.vert(r * 0.4, h + rng.range(0.15, 0.35), r * 0.2, BLEACHED, 0);
  const lo = m.vert(-r * 0.2, h - 0.06, -r * 0.1, shade(BLEACHED, 0.7), 0);
  for (let i = 0; i < 6; i++) m.tri(i < 3 ? sp : lo, top + ((i + 1) % 6), top + i);
  m.tri(sp, lo, top).tri(sp, top + 3, lo);
}

export function steerSkull(m: MeshBuilder): void {
  m.taper(0, 0.12, 0, 0.2, 0.16, 0.34, 0.6, 0.5, BONE, 0.1, 0, 0, 0.08);
  m.box(0.07, 0.15, 0.02, 0.05, 0.05, 0.05, 0x1c1410, 0);
  m.box(-0.07, 0.15, 0.02, 0.05, 0.05, 0.05, 0x1c1410, 0);
  m.rod([0.1, 0.2, -0.1], [0.42, 0.3, -0.16], 0.035, 0.02, 4, BONE, 0.1);
  m.rod([0.42, 0.3, -0.16], [0.55, 0.46, -0.1], 0.02, 0.004, 4, shade(BONE, 0.9), 0.1);
  m.rod([-0.1, 0.2, -0.1], [-0.42, 0.3, -0.16], 0.035, 0.02, 4, BONE, 0.1);
  m.rod([-0.42, 0.3, -0.16], [-0.55, 0.46, -0.1], 0.02, 0.004, 4, shade(BONE, 0.9), 0.1);
}

const HIDES: [number, number][] = [
  [0x8a5a3a, 0xd8cbb0],
  [0x5a3a26, 0x9a6a46],
  [0xb08a5c, 0xe2d6bc],
  [0x6e4630, 0xd8cbb0],
  [0x3a2a22, 0x6a5240],
  [0x2e2420, 0xd8cbb0],
];

/**
 * A longhorn at rest, facing +z, modelled into the ground it stands on: the
 * stampede's steer (src/game/extras/art.ts) in three still poses. It grazes
 * with its head in the grass, stands with its head up, or lies with its legs
 * folded under it. Hides differ, and most carry a pale patch. About 200
 * triangles; nothing in it moves (a herd that walks wants the gait in the
 * vertex shader: docs/look/siblings, "For the lead" 5).
 */
export function longhorn(m: MeshBuilder, rng: Rng, pose: 'graze' | 'stand' | 'lie'): void {
  const [hide, pale] = rng.pick(HIDES);
  const lie = pose === 'lie';
  const by = lie ? 0.4 : 1.0;
  const leg = shade(hide, 0.76);
  m.push().scale(rng.range(0.9, 1.08));
  // the barrel, a deeper chest, the ridge of the shoulder, the hips
  m.box(0, by, 0, 0.66, 0.58, 1.5, hide, 0.1);
  m.box(0, by - 0.05, 0.42, 0.7, 0.64, 0.62, shade(hide, 0.93), 0.1);
  m.box(0, by + 0.3, 0.46, 0.3, 0.12, 0.56, shade(hide, 1.06), 0.1);
  m.box(0, by + 0.22, -0.62, 0.56, 0.2, 0.3, shade(hide, 0.97), 0.1);
  // most carry a pale belt over the back, or a blaze of it on the flank
  if (rng.chance(0.7)) {
    const soft = mixCol(hide, pale, rng.range(0.55, 0.9));
    const pz = rng.range(-0.45, 0.05);
    const pl = rng.range(0.3, 0.62);
    if (rng.chance(0.55)) m.box(0, by + 0.12, pz, 0.69, 0.38, pl, soft, 0.1);
    else m.box(rng.chance(0.5) ? 0.02 : -0.02, by + rng.range(-0.1, 0.04), pz, 0.66, rng.range(0.3, 0.44), pl, soft, 0.1);
  }
  // legs: four under it, or folded alongside
  if (lie) {
    for (const sx of [-1, 1]) {
      m.box(sx * 0.37, 0.11, 0.5, 0.13, 0.2, 0.56, leg, 0);
      m.box(sx * 0.39, 0.13, -0.46, 0.15, 0.24, 0.6, leg, 0);
    }
  } else {
    for (const [x, z] of [
      [0.22, 0.56],
      [-0.22, 0.56],
      [0.23, -0.6],
      [-0.23, -0.6],
    ] as const) {
      const dz = rng.range(-0.12, 0.12);
      m.rod([x, by - 0.2, z], [x, 0.36, z + dz * 0.6], 0.085, 0.06, 4, leg, 0);
      m.rod([x, 0.36, z + dz * 0.6], [x, 0, z + dz], 0.058, 0.066, 4, shade(leg, 0.8), 0);
    }
  }
  // the tail: hanging, or laid out behind
  const sw = rng.range(-0.12, 0.12);
  m.rod([0, by + 0.2, -0.76], [sw, lie ? 0.06 : by - 0.56, lie ? -1.25 : -0.84], 0.035, 0.022, 3, hide, 0);
  m.box(sw, lie ? 0.07 : by - 0.64, lie ? -1.32 : -0.85, 0.07, lie ? 0.07 : 0.2, lie ? 0.2 : 0.07, shade(hide, 0.5), 0);
  // neck and head, by what it is doing
  const down = pose === 'graze';
  const turn = down ? rng.range(-0.25, 0.25) : rng.range(-0.7, 0.7);
  const hx = Math.sin(turn) * 0.3;
  const head: V3 = down ? [hx, 0.34, 1.18] : [hx, by + 0.4, 1.08];
  m.rod([0, by + 0.08, 0.66], head, 0.21, 0.14, 5, shade(hide, 0.98), 0.1);
  m.push().translate(head[0], head[1], head[2]).rotate(down ? 1.0 : 0.3, turn, 0);
  m.box(0, 0, 0.16, 0.25, 0.27, 0.46, hide, 0.1);
  m.box(0, -0.03, 0.42, 0.2, 0.18, 0.1, pale, 0.1);
  for (const sx of [-1, 1]) {
    // the horns: out, then up and a little forward
    m.rod([sx * 0.1, 0.12, -0.02], [sx * 0.62, 0.2, 0.0], 0.045, 0.032, 4, 0xe8dcc0, 0.4);
    m.rod([sx * 0.62, 0.2, 0.0], [sx * 0.88, 0.42, 0.08], 0.032, 0.006, 4, 0xd9cdb4, 0.4);
    m.box(sx * 0.19, 0.04, -0.06, 0.13, 0.05, 0.08, shade(hide, 0.85), 0);
  }
  m.pop();
  m.pop();
}

// ---------------------------------------------------------------- the kinds

/** How far each ring of the ground cover is drawn, metres from the camera to the near side of its square. */
const NEAR = 42;
const MID = 100;
const SCRUB = 125;
// How far the first and the second level of a made kind reach, metres on the phone, to the nearest point
// of the square (so the first of these is for the square he stands in and what is hard by it).
const GRASS_AT = [2, 18] as const;
// (the box round the plants ends at their tops, and the phone's camera hangs a metre over it: at 0.01 the near shape
// was never drawn, and a sage at his feet had 30 big leaves)
const SAGE_AT = [4, 26] as const;
const TREE_AT = [14, 60] as const;
const BLADE_AT = [6, 36] as const;

/**
 * Register every natural kind on the dresser.
 *
 * What a kind costs is one draw for every square of ground it stands in, so
 * the sown country (scatter.ts) uses few: dense near cover in small squares
 * that leave by pieces, scrub in the cell's square, trees and the sparse
 * kinds in wide ones. The other names are kept for the places that set a
 * bush or a rock by hand.
 */
export function registerNature(d: Dresser): void {
  const rng = new Rng(4242);
  // ---- ground cover, near ring: no shadows, gone past a stone's throw
  d.kind('grass_a', (m) => grassTuft(m, rng, 0.5, 11, GRASS, GRASS_D, GRASS_L, 1), 'grass', false, NEAR, 25, { reach: GRASS_AT });
  // (the sown country uses grass_a alone, and bunches past it: the other two are for a place that wants a short or a green tuft)
  // (dry straw, not cream: at 0xd8c890 with tips of 0xece2b8 it was the palest thing on the ground,
  // and where the evening's rose light fell on red earth a tuft of it read as lit from inside)
  d.kind('grass_b', (m) => grassTuft(m, rng, 0.34, 10, 0xb39a5e, 0x7a6238, 0xc9b177, 1), 'grass', false, NEAR, 25, { reach: GRASS_AT });
  d.kind('grass_c', (m) => grassTuft(m, rng, 0.6, 7, 0x9aa04e, 0x5f6a30, 0xbcbf6c, 1), 'grass', false, NEAR, 25, { reach: GRASS_AT });
  d.kind('stones', (m) => stones(m, rng, 4, 0.5, 0.12), 'none', false, NEAR, 25);
  // ---- mid ring
  d.kind('bunch', (m) => grassBunch(m, rng), 'grass', false, MID, CELL, { reach: GRASS_AT });
  // (a hat-sized stone, for a place to set by hand; the sown ones are modelled into the cells)
  d.kind('stone', (m) => stone(m, rng), 'none', false, MID);
  d.kind('tumble', (m) => tumbleweed(m, rng), 'leaf', false, 110, 100, { reach: SAGE_AT });
  d.kind('reeds', (m) => reeds(m, rng), 'leaf', false, 130);
  // ---- scrub: the dome, the broom, the mat. Sage by default; the tint makes rabbitbrush, greasewood, blackbrush
  // (no shadow of their own: a bush is too small for the map, and each kind in a cell would be drawn again by it)
  d.kind('sage_a', (m) => scrub(m, rng, { r: 0.5, h: 0.56, lift: 0.07, leaves: 18, len: 0.16, up: 0.25, col: SAGE, dark: SAGE_D, tip: SAGE_L }), 'grass', false, SCRUB, CELL, { reach: SAGE_AT });
  d.kind('sage_b', (m) => scrub(m, rng, { r: 0.36, h: 0.64, lift: 0.2, leaves: 16, len: 0.2, up: 0.7, col: SAGE, dark: SAGE_D, tip: 0xc4c08e, stems: 3 }), 'grass', false, SCRUB, CELL, { reach: SAGE_AT });
  d.kind('sage_c', (m) => scrub(m, rng, { r: 0.56, h: 0.3, lift: 0.02, leaves: 16, len: 0.13, up: 0.35, col: SAGE, dark: SAGE_D, tip: SAGE_L, stems: 1 }), 'grass', false, SCRUB, CELL, { reach: SAGE_AT });
  d.kind('yucca', (m) => yucca(m, rng), 'leaf', true, 200, CELL, { reach: BLADE_AT });
  d.kind('agave', (m) => agave(m, rng), 'leaf', false, 130, 100, { reach: BLADE_AT });
  d.kind('ocotillo', (m) => ocotillo(m, rng), 'leaf', true, 220, CELL, { reach: BLADE_AT });
  // ---- trees: they sway, so they are instanced. In the cell's own square: a wide one would put a whole
  // grove in the near shadow map for one tree in reach (far ones are merged by the Dresser's far blocks)
  for (const v of ['a', 'b', 'c']) d.kind(`juniper_${v}`, (m) => juniper(m, rng), 'leaf', true, 1e9, CELL, { reach: TREE_AT });
  d.kind('cottonwood_a', (m) => cottonwood(m, rng, LEAF), 'leaf', true, 1e9, CELL, { reach: TREE_AT });
  d.kind('cottonwood_b', (m) => cottonwood(m, rng, LEAF_GOLD), 'leaf', true, 1e9, CELL, { reach: TREE_AT });
  d.kind('cottonwood_c', (m) => cottonwood(m, rng, mixCol(LEAF, LEAF_GOLD, 0.45)), 'leaf', true, 1e9, CELL, { reach: TREE_AT });
  d.kind('mesquite_a', (m) => mesquite(m, rng), 'leaf', true, 1e9, CELL, { reach: TREE_AT });
  d.kind('mesquite_b', (m) => mesquite(m, rng), 'leaf', true, 1e9, CELL, { reach: TREE_AT });
  d.kind('willow_a', (m) => willow(m, rng), 'leaf', true, 260);
  d.kind('willow_b', (m) => willow(m, rng), 'leaf', true, 260);
  // ---- kept for the places: what the sown country models afresh each time, as fixed kinds
  d.kind('saguaro_a', (m) => saguaro(m, rng, 5.4, 2), 'stiff');
  d.kind('saguaro_b', (m) => saguaro(m, rng, 4.2, 1), 'stiff');
  d.kind('saguaro_c', (m) => saguaro(m, rng, 6.6, 3), 'stiff');
  d.kind('saguaro_d', (m) => saguaro(m, rng, 2.6, 0), 'stiff');
  d.kind('pear_a', (m) => pricklyPear(m, rng), 'none');
  d.kind('pear_b', (m) => pricklyPear(m, rng), 'none');
  d.kind('barrel', (m) => barrelCactus(m, rng));
  d.kind('dead_a', (m) => snag(m, rng, 3.4), 'stiff');
  d.kind('dead_b', (m) => snag(m, rng, 2.8), 'stiff');
  // (`dealt` keeps the stream as it was. As boulders these two were balls of twenty flat sides, man high on Boot Hill)
  const dealt = (rx: number, ry: number, rz: number): void => rock(new MeshBuilder(), rng, rx, ry, rz, ROCK);
  d.kind('boulder_a', (m) => {
    dealt(0.9, 0.8, 0.7);
    rock(m, new Rng(71), 0.92, 0.84, 0.74, ROCK, { style: 'block' });
  });
  d.kind('boulder_b', (m) => rock(m, rng, 1.2, 0.6, 0.9, ROCK_D, { style: 'block' }));
  d.kind('boulder_c', (m) => {
    dealt(0.7, 1.1, 0.75);
    rock(m, new Rng(94), 0.74, 1.12, 0.78, 0xa8663f, { style: 'block' });
  });
  d.kind('slab', (m) => rock(m, rng, 1.6, 0.35, 1.1, 0x8a4f34, { style: 'slab' }));
  d.kind('pebbles', (m) => {
    for (let i = 0; i < 4; i++) {
      const a = rng.range(0, 6.3);
      const r = rng.range(0.15, 0.7);
      m.push().translate(Math.cos(a) * r, 0, Math.sin(a) * r);
      rock(m, rng, rng.range(0.07, 0.18), rng.range(0.05, 0.12), rng.range(0.07, 0.16), i % 2 ? ROCK : ROCK_D, { cheap: true });
      m.pop();
    }
  }, 'none', false, 70);
  d.kind('skull', (m) => steerSkull(m), 'none', false, 90);
  // (off a stream of its own, so the kinds above stay as they were dealt)
  d.kind('mesquite_c', (m) => mesquite(m, new Rng(63)), 'leaf', true, 1e9, CELL, { reach: TREE_AT });
}

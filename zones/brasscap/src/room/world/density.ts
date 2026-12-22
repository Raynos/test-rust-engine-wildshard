// The solid/air function of the whole zone. density > 0 is rock.
// Evaluated a column (fixed x,z) at a time so the per-(x,z) work is shared.

import { clamp, fbm2, fbm3, hash1, hash2, noise2, smax, smin, smoothstep } from '../core/noise.ts';
import {
  APRON,
  BASINS,
  CANYONS,
  MAT,
  MESA_Y,
  PADS,
  RISERS,
  RIVER_Y,
  RIVER_POOLS,
  ZONE,
  riverPath,
  worldOps,
  type Op,
} from './layout.ts';
import { sampleSpline } from './spline.ts';

// ------------------------------------------------------------ strata ledges

const LEDGE_RES = 4; // samples per metre
const LEDGE_N = 560 * LEDGE_RES;
const ledgeTable = new Float32Array(LEDGE_N);
{
  const n1 = (y: number, seed: number) => noise2(y, seed * 7.31 + 0.5);
  for (let i = 0; i < LEDGE_N; i++) {
    const y = i / LEDGE_RES - 20;
    let a = n1(y / 9.5, 1);
    a = Math.sign(a) * Math.pow(Math.abs(a), 0.55); // plateaus: distinct hard / soft beds
    let b = n1(y / 3.1, 2);
    b = Math.sign(b) * Math.pow(Math.abs(b), 0.7);
    const c = n1(y / 1.1, 3);
    ledgeTable[i] = 2.3 * a + 1.15 * b + 0.3 * c;
  }
}
/** Horizontal push of the rock face at height y (+ = rock stands proud). */
export function ledge(y: number): number {
  const f = (y + 20) * LEDGE_RES;
  const i = clamp(Math.floor(f), 0, LEDGE_N - 2);
  const t = f - i;
  return ledgeTable[i]! * (1 - t) + ledgeTable[i + 1]! * t;
}

// ------------------------------------------------------------ jointing

/**
 * Sandstone breaks along vertical joints: each Voronoi column of rock stands a
 * little proud of or behind its neighbours, re-rolled every few storeys.
 */
function joint(x: number, y: number, z: number): number {
  const J = 8.5;
  const gx = x / J;
  const gz = z / J;
  const cx = Math.floor(gx);
  const cz = Math.floor(gz);
  let best = Infinity;
  let second = Infinity;
  let id = 0;
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      const ix = cx + a;
      const iz = cz + b;
      const px = ix + hash2(ix, iz);
      const pz = iz + hash2(ix + 71, iz - 113);
      const d = (gx - px) * (gx - px) + (gz - pz) * (gz - pz);
      if (d < best) {
        second = best;
        best = d;
        id = ix * 7349 + iz * 9151;
      } else if (d < second) second = d;
    }
  }
  const band = Math.floor((y + hash1(id) * 40) / 30);
  const off = hash1(id * 31 + band * 1013) - 0.5;
  // a shallow groove along each joint line
  const edge = Math.sqrt(second) - Math.sqrt(best);
  return off * 3.4 - Math.max(0, 0.22 - edge) * 3.0;
}

// ------------------------------------------------------------ dense polylines

interface Poly2 {
  /** flat [x, z, a0, a1, ...] * n */
  data: Float32Array;
  stride: number;
  n: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function poly2(ctrl: number[][], step: number): Poly2 {
  const pts = sampleSpline(ctrl, step);
  const stride = ctrl[0]!.length;
  const data = new Float32Array(pts.length * stride);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  pts.forEach((p, i) => {
    for (let c = 0; c < stride; c++) data[i * stride + c] = p[c]!;
    minX = Math.min(minX, p[0]!);
    maxX = Math.max(maxX, p[0]!);
    minZ = Math.min(minZ, p[1]!);
    maxZ = Math.max(maxZ, p[1]!);
  });
  return { data, stride, n: pts.length, minX, maxX, minZ, maxZ };
}

// Scratch result of nearest(): distance, attrs interpolated, side.
const nr = { dist: 0, side: 1, a: new Float32Array(8) };
function nearest(poly: Poly2, x: number, z: number): void {
  const { data, stride, n } = poly;
  let best = Infinity;
  let bi = 0;
  let bt = 0;
  let bside = 1;
  for (let i = 0; i < n - 1; i++) {
    const o = i * stride;
    const ax = data[o]!;
    const az = data[o + 1]!;
    const ex = data[o + stride]! - ax;
    const ez = data[o + stride + 1]! - az;
    const l2 = ex * ex + ez * ez;
    let t = l2 > 0 ? ((x - ax) * ex + (z - az) * ez) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = x - (ax + ex * t);
    const dz = z - (az + ez * t);
    const d2 = dx * dx + dz * dz;
    if (d2 < best) {
      best = d2;
      bi = i;
      bt = t;
      bside = ex * dz - ez * dx >= 0 ? 1 : -1;
    }
  }
  nr.dist = Math.sqrt(best);
  nr.side = bside;
  const o = bi * stride;
  for (let c = 2; c < stride; c++) nr.a[c - 2] = data[o + c]! * (1 - bt) + data[o + stride + c]! * bt;
}

const canyonPolys = CANYONS.map((c) => poly2(c.ctrl, 5));
const riserPolys = RISERS.map((r) => (r.spine.length > 1 ? poly2(r.spine, 4) : null));
const riverPoly = (() => {
  const p = riverPath().pts;
  const data = new Float32Array(p.length * 2);
  p.forEach((q, i) => {
    data[i * 2] = q[0];
    data[i * 2 + 1] = q[2];
  });
  return { data, stride: 2, n: p.length, minX: 0, maxX: 0, minZ: 0, maxZ: 0 } as Poly2;
})();

// ------------------------------------------------------------ profiles

/** Signed distance to a (t, y) polyline; positive below it (inside rock). */
function profileSD(pt: Float64Array, py: Float64Array, n: number, t: number, y: number): number {
  let best = Infinity;
  let yAt = py[n - 1]!;
  let found = false;
  for (let i = 0; i < n - 1; i++) {
    const ax = pt[i]!;
    const ay = py[i]!;
    const bx = pt[i + 1]!;
    const by = py[i + 1]!;
    const ex = bx - ax;
    const ey = by - ay;
    const l2 = ex * ex + ey * ey;
    let s = l2 > 0 ? ((t - ax) * ex + (y - ay) * ey) / l2 : 0;
    s = s < 0 ? 0 : s > 1 ? 1 : s;
    const dx = t - (ax + ex * s);
    const dy = y - (ay + ey * s);
    const d2 = dx * dx + dy * dy;
    if (d2 < best) best = d2;
    if (!found && t >= ax && t <= bx) {
      found = true;
      yAt = ex > 1e-6 ? ay + (ey * (t - ax)) / ex : Math.max(ay, by);
    }
  }
  if (!found) yAt = t < pt[0]! ? py[0]! : py[n - 1]!;
  const d = Math.sqrt(best);
  return y < yAt ? d : -d;
}

const MAXP = 12;

interface Entry {
  t: number;
  /** How strongly ledges / joints bite (slender spires take less). */
  k: number;
  n: number;
  pt: Float64Array;
  py: Float64Array;
}

function canyonProfile(e: Entry, top: number, floor: number, bench: number): void {
  const raw: [number, number][] = [
    [-1e4, top],
    [0, top],
    [4, top - 50],
    [10, top - 85],
    [13, top - 122],
    [13 + bench, top - 127],
    [16 + bench, 60],
    [24 + bench, 24],
    [28 + bench, floor],
  ];
  let n = 0;
  for (let i = 0; i < raw.length; i++) {
    const [t, y] = raw[i]!;
    if (y <= floor && i > 1) {
      const [pt, pyv] = raw[i - 1]!;
      const k = pyv - y > 1e-6 ? (pyv - floor) / (pyv - y) : 1;
      e.pt[n] = pt + (t - pt) * k;
      e.py[n] = floor;
      n++;
      break;
    }
    e.pt[n] = t;
    e.py[n] = y;
    n++;
  }
  e.pt[n] = 1e4;
  e.py[n] = floor;
  n++;
  e.n = n;
}

function riserProfile(e: Entry, base: number, top: number, talus: number, radius: number): void {
  const h = top - base;
  const s = clamp(radius / 9, 0.45, 1);
  const P: [number, number][] = [
    [-talus - 0.02, -1e4],
    [-talus, base - 1.5],
    [-2.5, base + 0.3 * h],
    [0, base + 0.37 * h],
    [1.4 * s, top - 0.2 * h],
    [1.9 * s, top - 2.5],
    [2.6 * s, top],
    [1e4, top],
  ];
  for (let i = 0; i < P.length; i++) {
    e.pt[i] = P[i]![0];
    e.py[i] = P[i]![1];
  }
  e.n = P.length;
}

// ------------------------------------------------------------ ops binning

const BIN = 20;
const BIN0 = -APRON - 40;
const BINS = Math.ceil((ZONE + 2 * APRON + 80) / BIN);

interface SegRef {
  op: number;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
}
interface OpIndex {
  ops: Op[];
  segBins: SegRef[][];
  opBins: number[][];
}
let _opIndex: OpIndex | null = null;

function opIndex(): OpIndex {
  if (_opIndex) return _opIndex;
  const ops = worldOps();
  const segBins: SegRef[][] = Array.from({ length: BINS * BINS }, () => []);
  const opBins: number[][] = Array.from({ length: BINS * BINS }, () => []);
  const addBox = (x0: number, x1: number, z0: number, z1: number, f: (b: number) => void) => {
    const i0 = clamp(Math.floor((x0 - BIN0) / BIN), 0, BINS - 1);
    const i1 = clamp(Math.floor((x1 - BIN0) / BIN), 0, BINS - 1);
    const k0 = clamp(Math.floor((z0 - BIN0) / BIN), 0, BINS - 1);
    const k1 = clamp(Math.floor((z1 - BIN0) / BIN), 0, BINS - 1);
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) f(k * BINS + i);
  };
  ops.forEach((op, oi) => {
    if (op.kind === 'tube') {
      const m = op.w / 2 + op.fill * 0.9 + 3;
      for (let i = 0; i < op.pts.length - 1; i++) {
        const a = op.pts[i]!;
        const b = op.pts[i + 1]!;
        const ref: SegRef = { op: oi, ax: a[0], ay: a[1], az: a[2], bx: b[0], by: b[1], bz: b[2] };
        addBox(Math.min(a[0], b[0]) - m, Math.max(a[0], b[0]) + m, Math.min(a[2], b[2]) - m, Math.max(a[2], b[2]) + m, (bn) =>
          segBins[bn]!.push(ref),
        );
      }
    } else if (op.kind === 'cavern') {
      const m = op.noise + 2;
      addBox(op.c[0] - op.r[0] - m, op.c[0] + op.r[0] + m, op.c[2] - op.r[2] - m, op.c[2] + op.r[2] + m, (bn) =>
        opBins[bn]!.push(oi),
      );
    } else {
      addBox(op.x - op.r - 3, op.x + op.r + 3, op.z - op.r - 3, op.z + op.r + 3, (bn) => opBins[bn]!.push(oi));
    }
  });
  _opIndex = { ops, segBins, opBins };
  return _opIndex;
}

// ------------------------------------------------------------ column eval

const entries: Entry[] = Array.from({ length: 8 }, () => ({
  t: 0,
  k: 1,
  n: 0,
  pt: new Float64Array(MAXP),
  py: new Float64Array(MAXP),
}));
const riserEntries: Entry[] = Array.from({ length: 6 }, () => ({
  t: 0,
  k: 1,
  n: 0,
  pt: new Float64Array(MAXP),
  py: new Float64Array(MAXP),
}));

// Per-column tube candidates: [u, pathY, opIndex] triples.
const segU = new Float32Array(256);
const segY = new Float32Array(256);
const segOp = new Int32Array(256);

/** Height of the mesa top (before canyons and risers) at x, z. */
export function mesaTop(x: number, z: number): number {
  let top = MESA_Y + 4.2 * fbm2(x / 95, z / 95, 3) + 1.1 * noise2(x / 19, z / 19) + 0.35 * noise2(x / 6, z / 6);
  for (const p of PADS) {
    const d = Math.hypot(x - p[0]!, z - p[1]!);
    const w = 1 - smoothstep(p[2]! * 0.72, p[2]!, d);
    if (w > 0) top = top + (p[3]! - top) * w;
  }
  return top;
}

/**
 * Evaluate the density of a whole column. `out[j]` is the density at
 * y = y0 + j * dy, `mats[j]` the material the rock would show there.
 */
export function densityColumn(
  x: number,
  z: number,
  y0: number,
  dy: number,
  ny: number,
  out: Float32Array,
  mats: Uint8Array,
  off = 0,
): void {
  const warp = 9 * fbm2(x / 70 + 3.1, z / 70 - 1.7, 3) + 3 * fbm2(x / 23, z / 23, 2);
  const tilt = 3.5 * noise2(x / 130, z / 130) + 0.8 * noise2(x / 31, z / 31);
  const top = mesaTop(x, z);

  // --- canyons this column can feel
  let ne = 0;
  for (let c = 0; c < canyonPolys.length; c++) {
    const poly = canyonPolys[c]!;
    if (x < poly.minX - 110 || x > poly.maxX + 110 || z < poly.minZ - 110 || z > poly.maxZ + 110) continue;
    nearest(poly, x, z);
    const hw = nr.a[0]!;
    const t = hw - nr.dist + warp * (hw > 50 ? 1 : 0.45);
    if (t < -16) continue;
    const e = entries[ne++]!;
    e.t = t;
    canyonProfile(e, top, nr.a[1]!, nr.side > 0 ? nr.a[3]! : nr.a[2]!);
  }
  for (const b of BASINS) {
    const t = b.r - Math.hypot(x - b.x, z - b.z) + warp;
    if (t < -16) continue;
    const e = entries[ne++]!;
    e.t = t;
    canyonProfile(e, top, b.floorY, 0);
  }

  // --- risers
  let nrz = 0;
  for (let r = 0; r < RISERS.length; r++) {
    const def = RISERS[r]!;
    const poly = riserPolys[r];
    let rd: number;
    let radius: number;
    if (poly) {
      if (x < poly.minX - 70 || x > poly.maxX + 70 || z < poly.minZ - 70 || z > poly.maxZ + 70) continue;
      nearest(poly, x, z);
      radius = nr.a[0]!;
      rd = nr.dist - radius;
    } else {
      const s = def.spine[0]!;
      radius = s[2]!;
      rd = Math.hypot(x - s[0]!, z - s[1]!) - radius;
    }
    const talus = def.talus ?? 10;
    const tb = -rd + warp * 0.22 + 1.6 * noise2(x / 8 + r * 3.3, z / 8);
    if (tb < -talus - 9) continue;
    if (nrz >= riserEntries.length) break;
    const e = riserEntries[nrz++]!;
    e.t = tb;
    e.k = clamp(radius / 22, 0.3, 1);
    riserProfile(e, def.base, def.top, talus, radius);
  }

  // --- river
  nearest(riverPoly, x, z);
  let riverLat = nr.dist + 1.5 * noise2(x / 14, z / 14);
  for (const p of RIVER_POOLS) {
    const pd = Math.hypot(x - p[0]!, z - p[1]!);
    if (pd < p[2]!) riverLat -= p[3]! * (1 - smoothstep(p[2]! * 0.35, p[2]!, pd));
  }
  const nearRiver = riverLat < 26;

  // --- ops
  const idx = opIndex();
  const bi = clamp(Math.floor((x - BIN0) / BIN), 0, BINS - 1);
  const bk = clamp(Math.floor((z - BIN0) / BIN), 0, BINS - 1);
  const segs = idx.segBins[bk * BINS + bi]!;
  const colOps = idx.opBins[bk * BINS + bi]!;
  let ns = 0;
  let segYMin = Infinity;
  let segYMax = -Infinity;
  for (let i = 0; i < segs.length && ns < 256; i++) {
    const s = segs[i]!;
    const op = idx.ops[s.op]! as Extract<Op, { kind: 'tube' }>;
    const ex = s.bx - s.ax;
    const ez = s.bz - s.az;
    const l2 = ex * ex + ez * ez;
    let t = l2 > 0 ? ((x - s.ax) * ex + (z - s.az) * ez) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const u = Math.hypot(x - (s.ax + ex * t), z - (s.az + ez * t));
    if (u > op.w / 2 + op.fill * 0.9 + 3) continue;
    const py = s.ay + (s.by - s.ay) * t;
    segU[ns] = u;
    segY[ns] = py;
    segOp[ns] = s.op;
    ns++;
    segYMin = Math.min(segYMin, py - op.fill - 3);
    segYMax = Math.max(segYMax, py + op.h + 3);
  }

  const simple = ne === 0 && nrz === 0;

  for (let j = 0; j < ny; j++) {
    const y = y0 + j * dy;
    let d: number;
    let mat: number = MAT.ROCK;

    if (simple) {
      d = top - y;
    } else {
      const yy = y + tilt;
      const L = ledge(yy);
      const n3 = 1.2 * fbm3(x / 15, y / 10, z / 15, 2);
      const jt = joint(x, y, z);
      const push = L + n3 + jt;
      d = 1e9;
      for (let i = 0; i < ne; i++) {
        const e = entries[i]!;
        // Ledges fade out on the flats so floors and rims stay walkable.
        const sd = profileSD(e.pt, e.py, e.n, e.t - push, y);
        d = d > 1e8 ? sd : smin(d, sd, 5);
      }
      if (ne === 0) d = top - y;
      for (let i = 0; i < nrz; i++) {
        const e = riserEntries[i]!;
        const sd = profileSD(e.pt, e.py, e.n, e.t + (L * 0.8 + n3 + jt * 0.8) * e.k, y);
        d = -smin(-d, -sd, 2);
      }
    }

    if (nearRiver && y < 30) {
      // Trapezoid channel: bed half-width 5.5, banks out to ~15 at floor level.
      const bank = clamp(y - (RIVER_Y - 4.2), 0, 9.5);
      const c = Math.max((riverLat - (5.5 + 1.05 * bank)) * 0.69, RIVER_Y - 4.2 - y);
      if (c < d) mat = MAT.RIVERBED;
      // rounded banks: a hard crease here turns into saw teeth in the mesh
      d = smin(d, c, 3.2);
    }

    if (ns > 0 && y > segYMin && y < segYMax) {
      // fills first, then carves
      for (let i = 0; i < ns; i++) {
        const op = idx.ops[segOp[i]!]! as Extract<Op, { kind: 'tube' }>;
        if (op.fill <= 0) continue;
        const v = y - segY[i]!;
        if (v > 1 || v < -op.fill - 2) continue;
        if (nearRiver && riverLat < 17) continue; // bridges, not dams
        const f = Math.min(-v, v + op.fill, (op.w / 2 + 0.8 * -v - segU[i]!) * 0.78);
        if (f > d) mat = MAT.DIRT;
        if (f > d - 2.5) d = smax(d, f, 2.2);
      }
      for (let i = 0; i < ns; i++) {
        const op = idx.ops[segOp[i]!]! as Extract<Op, { kind: 'tube' }>;
        const v = y - segY[i]!;
        if (v < -2 || v > op.h + 3) continue;
        const r = op.arch ? Math.min(op.w * 0.5, op.h * 0.48) : 0.6;
        const hh = (op.h + r) / 2;
        const qx = Math.abs(segU[i]!) - (op.w / 2 - r);
        const qy = Math.abs(v - (op.h - r) / 2) - (hh - r);
        const box = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
        const c = Math.max(box, -v);
        if (c < d) {
          // only rock that was well under ground becomes tunnel wall; a grade
          // in the open keeps the colour of its fill
          if (c > -0.01 && d > 1.6) mat = op.mat;
          d = c;
        }
      }
    }

    for (let i = 0; i < colOps.length; i++) {
      const op = idx.ops[colOps[i]!]!;
      let c: number;
      if (op.kind === 'cavern') {
        const kx = (x - op.c[0]) / op.r[0];
        const ky = (y - op.c[1]) / op.r[1];
        const kz = (z - op.c[2]) / op.r[2];
        const k = Math.sqrt(kx * kx + ky * ky + kz * kz);
        if (k > 1.6) continue;
        c = (k - 1) * Math.min(op.r[0], op.r[1], op.r[2]) + op.noise * fbm3(x / 9, y / 9, z / 9, 2);
        if (op.floorY !== undefined) c = Math.max(c, op.floorY - y);
      } else if (op.kind === 'shaft') {
        c = Math.max(Math.hypot(x - op.x, z - op.z) - op.r, op.y0 - y, y - op.y1);
      } else continue;
      if (c < d) {
        d = c;
        if (c > -0.01) mat = op.mat;
      }
    }

    // bedrock
    if (1.0 - y > d) d = 1.0 - y;

    out[off + j] = d;
    mats[off + j] = mat;
  }
}

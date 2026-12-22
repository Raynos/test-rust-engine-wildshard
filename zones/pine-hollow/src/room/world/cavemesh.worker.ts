// Surface-nets mesher core for SDF cave fields (three.js-free so it runs in a Worker), plus the
// Worker message glue (only installed when this module is loaded as a dedicated worker).
//
// Lattice: global points at min + i*cell. A chunk owns N^3 cells; it samples (N+2)^3 points
// (one cell of overlap on the + side) and emits one vertex per surface cell in [0, N]^3 and one
// quad per sign-changing lattice edge it owns (x-edges with i in [0,N), j,k in [1,N], etc.).
// Shared border vertices are computed from the same global lattice by the same code in both
// chunks, so they match bit-for-bit: no cracks, no T-junctions.
// Vertices start at the edge-crossing mass point, then get two Newton projections onto the
// true isosurface (clamped to their cell), so planes come out exact and curves smooth.

import { fieldFromJSON } from './sdf.ts';
import type { SdfField, SdfSceneJSON, V3 } from './sdf.ts';

export interface CaveChunk {
  key: string;
  /** chunk min corner (positions are WORLD space) */
  origin: V3;
  positions: Float32Array;
  /** unit normals pointing INTO the air (from the SDF gradient) */
  normals: Float32Array;
  /** per vertex: material id 0..7 in .x, ambient occlusion 0..1 in .y */
  attrs: Float32Array;
  indices: Uint32Array;
  bounds: { min: V3; max: V3 };
}

export interface Lattice {
  min: V3;
  cell: number;
  /** cells per chunk side */
  chunk: number;
  /** chunk counts per axis */
  dims: V3;
  ao: boolean;
}

export function makeLattice(field: SdfField, cell: number, chunk: number, ao: boolean): Lattice {
  const b = field.bounds;
  const min: V3 = [Math.floor(b.min[0] / cell) * cell, Math.floor(b.min[1] / cell) * cell, Math.floor(b.min[2] / cell) * cell];
  const dims: V3 = [0, 0, 0];
  for (let a = 0; a < 3; a++) dims[a] = Math.max(1, Math.ceil((b.max[a] - min[a]) / (cell * chunk)));
  return { min, cell, chunk, dims, ao };
}

/** chunk coordinates (flat triples) whose region touches the acceleration grid's carved cells */
export function candidateChunks(field: SdfField, L: Lattice): Int32Array {
  const out: number[] = [];
  const span = L.cell * L.chunk;
  const pad = L.cell * 2 + field.noiseAmp;
  for (let cz = 0; cz < L.dims[2]; cz++)
    for (let cy = 0; cy < L.dims[1]; cy++)
      for (let cx = 0; cx < L.dims[0]; cx++) {
        const x0 = L.min[0] + cx * span, y0 = L.min[1] + cy * span, z0 = L.min[2] + cz * span;
        if (field.occupied([x0 - pad, y0 - pad, z0 - pad], [x0 + span + pad, y0 + span + pad, z0 + span + pad])) out.push(cx, cy, cz);
      }
  return Int32Array.from(out);
}

// cube corner offsets (bit0 = +x, bit1 = +y, bit2 = +z) and the 12 edges as corner pairs
const EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
// Per cube mask (bit c = corner c is air): component id of each air corner, where air corners
// connect only along cube edges (rock connects across face diagonals). One vertex per component
// keeps the output 2-manifold where a cell holds two sheets (thin walls / pinched gaps). The rule
// only depends on the shared face's corners, so neighbouring cells agree.
const COMP = new Int8Array(256 * 8).fill(-1);
const NCOMP = new Uint8Array(256);
for (let m = 0; m < 256; m++) {
  const par = [0, 1, 2, 3, 4, 5, 6, 7];
  const find = (x: number): number => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
  for (let e = 0; e < 24; e += 2) {
    const a = EDGES[e], b = EDGES[e + 1];
    if (m & (1 << a) && m & (1 << b)) par[find(a)] = find(b);
  }
  const ids = [-1, -1, -1, -1, -1, -1, -1, -1];
  let n = 0;
  for (let c = 0; c < 8; c++) {
    if (!(m & (1 << c))) continue;
    const r = find(c);
    if (ids[r] < 0) ids[r] = n++;
    COMP[m * 8 + c] = ids[r];
  }
  NCOMP[m] = n;
}
// for each owned edge direction: the air-endpoint corner in each of the 4 ring cells
const XS = [6, 4, 0, 2], XE = [7, 5, 1, 3];
const YS = [5, 1, 0, 4], YE = [7, 3, 2, 6];
const ZS = [3, 2, 0, 1], ZE = [7, 6, 4, 5];
/** crossing-normal cosine below which a cell is treated as a sharp feature (QEF placement) */
const SHARP = 0.6;
/** QEF Tikhonov weight pulling towards the mass point */
const QEF_REG = 0.05;
const AO_T = [0.45, 1.1, 2.3];
const AO_W = [0.45, 0.33, 0.22];

class Grow {
  f32: Float32Array;
  n = 0;
  constructor(cap: number) { this.f32 = new Float32Array(cap); }
  ensure(extra: number): void {
    if (this.n + extra <= this.f32.length) return;
    const nb = new Float32Array(Math.max(this.f32.length * 2, this.n + extra));
    nb.set(this.f32.subarray(0, this.n));
    this.f32 = nb;
  }
}

export class ChunkMesher {
  readonly field: SdfField;
  readonly L: Lattice;
  private readonly NP: number;
  private readonly samples: Float32Array;
  private readonly vid: Int32Array;
  private pos = new Grow(1 << 14);
  private nrm = new Grow(1 << 14);
  private att = new Grow(1 << 13);
  private idx = new Uint32Array(1 << 15);
  private ni = 0;
  private bx = 0; private by = 0; private bz = 0;
  private readonly cv = new Float64Array(8);
  private readonly cp = new Float64Array(36);
  private readonly cn = new Float64Array(36);
  /** gradAt output: gx, gy, gz, value */
  private readonly gv = new Float64Array(4);

  /** tetrahedral gradient + value of the field at a point */
  private gradAt(x: number, y: number, z: number): void {
    const f = this.field, e = 0.015 * this.L.cell;
    const v1 = f.eval(x + e, y - e, z - e), v2 = f.eval(x - e, y - e, z + e);
    const v3 = f.eval(x - e, y + e, z - e), v4 = f.eval(x + e, y + e, z + e);
    const k4 = 1 / (4 * e), G = this.gv;
    G[0] = (v1 - v2 - v3 + v4) * k4; G[1] = (-v1 - v2 + v3 + v4) * k4; G[2] = (-v1 + v2 - v3 + v4) * k4;
    G[3] = (v1 + v2 + v3 + v4) * 0.25;
    this.evals += 4;
  }
  private readonly skipR: number;
  /** samples evaluated in the last chunk (stats) */
  evals = 0;

  constructor(field: SdfField, L: Lattice) {
    this.field = field;
    this.L = L;
    const N = L.chunk;
    this.NP = N + 2;
    this.samples = new Float32Array(this.NP * this.NP * this.NP);
    this.vid = new Int32Array((N + 1) * (N + 1) * (N + 1) * 4);
    this.skipR = field.lipschitz;
  }

  /** mesh one chunk; null if it contains no surface */
  mesh(cx: number, cy: number, cz: number): CaveChunk | null {
    const g = this.steps(cx, cy, cz);
    let r = g.next();
    while (!r.done) r = g.next();
    return r.value;
  }

  /** resumable form of mesh(): yields every slice of work (well under a millisecond) so a
   *  main-thread driver can keep each task short */
  *steps(cx: number, cy: number, cz: number): Generator<void, CaveChunk | null, void> {
    const L = this.L, N = L.chunk, NP = this.NP, cell = L.cell;
    const gi = cx * N, gj = cy * N, gk = cz * N;
    this.bx = gi; this.by = gj; this.bz = gk;
    this.evals = 0;
    // 1) sample the lattice, culling blocks that are certainly one sign
    if (this.uniform(0, 0, 0, NP, NP, NP)) return null;
    const cut = [0, Math.floor(NP / 3), Math.floor((2 * NP) / 3), NP];
    let any = 0;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 3; c++) {
      any |= this.fill(cut[c], cut[b], cut[a], cut[c + 1], cut[b + 1], cut[a + 1]);
      yield;
    }
    if (any !== 3) return null;
    const S = this.samples;
    const NP2 = NP * NP;
    // 2) quads for owned sign-changing edges
    this.vid.fill(-1);
    this.pos.n = 0; this.nrm.n = 0; this.att.n = 0; this.ni = 0;
    const N1 = N + 1;
    for (let k = 0; k <= N; k++) {
      if (k > 0) yield;
      for (let j = 0; j <= N; j++)
        for (let i = 0; i <= N; i++) {
          const p = i + j * NP + k * NP2;
          const s0 = S[p] < 0;
          // x-edge (i,j,k)-(i+1,j,k): cells (i, j-1..j, k-1..k)
          if (i < N && j >= 1 && k >= 1 && s0 !== S[p + 1] < 0) {
            const c = i + j * N1 + k * N1 * N1;
            this.quad(c - N1 - N1 * N1, c - N1 * N1, c, c - N1, s0, s0 ? XS : XE);
          }
          // y-edge: cells (i-1..i, j, k-1..k); ring order in (z, x)
          if (j < N && i >= 1 && k >= 1 && s0 !== S[p + NP] < 0) {
            const c = i + j * N1 + k * N1 * N1;
            this.quad(c - 1 - N1 * N1, c - 1, c, c - N1 * N1, s0, s0 ? YS : YE);
          }
          // z-edge: cells (i-1..i, j-1..j, k); ring order in (x, y)
          if (k < N && i >= 1 && j >= 1 && s0 !== S[p + NP2] < 0) {
            const c = i + j * N1 + k * N1 * N1;
            this.quad(c - 1 - N1, c - N1, c, c - 1, s0, s0 ? ZS : ZE);
          }
        }
    }
    if (this.ni === 0) return null;
    const nv = this.pos.n / 3;
    const positions = this.pos.f32.slice(0, nv * 3);
    let mnx = Infinity, mny = Infinity, mnz = Infinity, mxx = -Infinity, mxy = -Infinity, mxz = -Infinity;
    for (let v = 0; v < nv * 3; v += 3) {
      const x = positions[v], y = positions[v + 1], z = positions[v + 2];
      if (x < mnx) mnx = x; if (x > mxx) mxx = x;
      if (y < mny) mny = y; if (y > mxy) mxy = y;
      if (z < mnz) mnz = z; if (z > mxz) mxz = z;
    }
    return {
      key: `${cx},${cy},${cz}`,
      origin: [L.min[0] + gi * cell, L.min[1] + gj * cell, L.min[2] + gk * cell],
      positions,
      normals: this.nrm.f32.slice(0, nv * 3),
      attrs: this.att.f32.slice(0, nv * 2),
      indices: this.idx.slice(0, this.ni),
      bounds: { min: [mnx, mny, mnz], max: [mxx, mxy, mxz] },
    };
  }

  /** if the SDF proves the block (and one cell around it) single-signed, fill it and return 1
   *  (rock) or 2 (air); else 0 */
  private uniform(i0: number, j0: number, k0: number, i1: number, j1: number, k1: number): number {
    const L = this.L, cell = L.cell, NP = this.NP, S = this.samples, f = this.field;
    const ni = i1 - i0, nj = j1 - j0, nk = k1 - k0;
    const ci = (i0 + i1 - 1) / 2, cj = (j0 + j1 - 1) / 2, ck = (k0 + k1 - 1) / 2;
    const v = f.eval(L.min[0] + (this.bx + ci) * cell, L.min[1] + (this.by + cj) * cell, L.min[2] + (this.bz + ck) * cell);
    this.evals++;
    const hx = (ni - 1) * 0.5 * cell, hy = (nj - 1) * 0.5 * cell, hz = (nk - 1) * 0.5 * cell;
    // radius covering the block and one cell around it (so no sign-changing edge touches it)
    const R = Math.sqrt(hx * hx + hy * hy + hz * hz) + cell;
    const need = Math.min(R * this.skipR, R + 2 * f.noiseAmp) * 1.2;
    if (v <= need && v >= -need) return 0;
    const fillV = v > 0 ? 1e9 : -1e9;
    for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) {
      const base = j * NP + k * NP * NP;
      S.fill(fillV, base + i0, base + i1);
    }
    return v > 0 ? 1 : 2;
  }

  /** fill samples in [i0,i1)x[j0,j1)x[k0,k1); returns bitmask 1 = has rock, 2 = has air */
  private fill(i0: number, j0: number, k0: number, i1: number, j1: number, k1: number): number {
    const L = this.L, cell = L.cell, NP = this.NP, S = this.samples, f = this.field;
    const ni = i1 - i0, nj = j1 - j0, nk = k1 - k0;
    const n = ni * nj * nk;
    if (n > 8) {
      const u = this.uniform(i0, j0, k0, i1, j1, k1);
      if (u) return u;
      const mi = i0 + (ni >> 1), mj = j0 + (nj >> 1), mk = k0 + (nk >> 1);
      let m = 0;
      // split each axis with size > 1
      const is = ni > 1 ? [i0, mi, i1] : [i0, i1];
      const js = nj > 1 ? [j0, mj, j1] : [j0, j1];
      const ks = nk > 1 ? [k0, mk, k1] : [k0, k1];
      for (let a = 0; a < ks.length - 1; a++) for (let b = 0; b < js.length - 1; b++) for (let c = 0; c < is.length - 1; c++)
        m |= this.fill(is[c], js[b], ks[a], is[c + 1], js[b + 1], ks[a + 1]);
      return m;
    }
    let m = 0;
    for (let k = k0; k < k1; k++) {
      const z = L.min[2] + (this.bz + k) * cell;
      for (let j = j0; j < j1; j++) {
        const y = L.min[1] + (this.by + j) * cell;
        const base = j * NP + k * NP * NP;
        for (let i = i0; i < i1; i++) {
          const v = f.eval(L.min[0] + (this.bx + i) * cell, y, z);
          S[base + i] = v;
          m |= v < 0 ? 2 : 1;
        }
      }
    }
    this.evals += n;
    return m;
  }

  /** emit the quad of cells a,b,c,d (ring order => normal along +axis); flip if air is on the - side */
  private quad(a: number, b: number, c: number, d: number, airAtStart: boolean, corner: number[]): void {
    let va = this.vertex(a, corner[0]), vb = this.vertex(b, corner[1]), vc = this.vertex(c, corner[2]), vd = this.vertex(d, corner[3]);
    // ring order gives a normal along +axis; air at the start point means the air is on the - side
    if (airAtStart) { const t = vb; vb = vd; vd = t; }
    const P = this.pos.f32;
    // choose the diagonal whose triangles best agree with the SDF normals (avoids folds at
    // creases and saddles)
    const Nn = this.nrm.f32;
    const n1 = Math.min(triAgree(P, Nn, va, vb, vc), triAgree(P, Nn, va, vc, vd));
    const n2 = Math.min(triAgree(P, Nn, vb, vc, vd), triAgree(P, Nn, vb, vd, va));
    if (this.ni + 6 > this.idx.length) {
      const nb = new Uint32Array(this.idx.length * 2);
      nb.set(this.idx.subarray(0, this.ni));
      this.idx = nb;
    }
    const I = this.idx;
    if (n1 >= n2) { I[this.ni++] = va; I[this.ni++] = vb; I[this.ni++] = vc; I[this.ni++] = va; I[this.ni++] = vc; I[this.ni++] = vd; }
    else { I[this.ni++] = vb; I[this.ni++] = vc; I[this.ni++] = vd; I[this.ni++] = vb; I[this.ni++] = vd; I[this.ni++] = va; }
  }

  /** vertex of the sheet in cell c that contains air corner `airCorner` */
  private vertex(c: number, airCorner: number): number {
    const L = this.L, N1 = L.chunk + 1, NP = this.NP, NP2 = NP * NP, cell = L.cell, S = this.samples, f = this.field;
    const i = c % N1, j = ((c / N1) | 0) % N1, k = (c / (N1 * N1)) | 0;
    const p0 = i + j * NP + k * NP2;
    const cv = this.cv;
    cv[0] = S[p0]; cv[1] = S[p0 + 1]; cv[2] = S[p0 + NP]; cv[3] = S[p0 + 1 + NP];
    cv[4] = S[p0 + NP2]; cv[5] = S[p0 + 1 + NP2]; cv[6] = S[p0 + NP + NP2]; cv[7] = S[p0 + 1 + NP + NP2];
    let mask = 0;
    for (let q = 0; q < 8; q++) if (cv[q] < 0) mask |= 1 << q;
    const comp = COMP[mask * 8 + airCorner];
    const slot = c * 4 + comp;
    const v = this.vid[slot];
    if (v >= 0) return v;
    const ox = L.min[0] + (this.bx + i) * cell, oy = L.min[1] + (this.by + j) * cell, oz = L.min[2] + (this.bz + k) * cell;
    const CP = this.cp, CN = this.cn, G = this.gv;
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    for (let e = 0; e < 24; e += 2) {
      const a = EDGES[e], b = EDGES[e + 1];
      const da = cv[a], db = cv[b];
      if (da < 0 === db < 0) continue;
      if (COMP[mask * 8 + (da < 0 ? a : b)] !== comp) continue;
      const t = da / (da - db);
      const ax = a & 1, ay = (a >> 1) & 1, az = (a >> 2) & 1;
      const bx = b & 1, by = (b >> 1) & 1, bz = (b >> 2) & 1;
      const px = ox + (ax + (bx - ax) * t) * cell, py = oy + (ay + (by - ay) * t) * cell, pz = oz + (az + (bz - az) * t) * cell;
      CP[cnt * 3] = px; CP[cnt * 3 + 1] = py; CP[cnt * 3 + 2] = pz;
      sx += px; sy += py; sz += pz;
      cnt++;
    }
    let x = sx / cnt, y = sy / cnt, z = sz / cnt;
    const mx = x, my = y, mz = z;
    const ins = cell * 1e-4;
    const lx = ox + ins, hx = ox + cell - ins, ly = oy + ins, hy = oy + cell - ins, lz = oz + ins, hz = oz + cell - ins;
    // cells holding several sheets (sub-cell-thin features) keep their mass points so the
    // sheets' vertices can never collapse onto each other
    const multi = NCOMP[mask] > 1;
    // SDF normals at the edge crossings (dual contouring data)
    let minDot = 1, ax = 0, ay = 0, az = 0;
    for (let q = 0; q < cnt; q++) {
      this.gradAt(CP[q * 3], CP[q * 3 + 1], CP[q * 3 + 2]);
      const gl = Math.sqrt(G[0] * G[0] + G[1] * G[1] + G[2] * G[2]) || 1;
      const nx = G[0] / gl, ny = G[1] / gl, nz = G[2] / gl;
      CN[q * 3] = nx; CN[q * 3 + 1] = ny; CN[q * 3 + 2] = nz;
      ax += nx; ay += ny; az += nz;
      for (let r = 0; r < q; r++) {
        const d = nx * CN[r * 3] + ny * CN[r * 3 + 1] + nz * CN[r * 3 + 2];
        if (d < minDot) minDot = d;
      }
    }
    let gx = ax, gy = ay, gz = az;
    let sharp = !multi && minDot < SHARP;
    if (sharp) {
      // sharp feature (crease / corner): minimise the QEF sum (n_i . (x - p_i))^2, regularised
      // towards the mass point, so box edges, ledges and floor/wall creases come out crisp
      let a00 = QEF_REG, a01 = 0, a02 = 0, a11 = QEF_REG, a12 = 0, a22 = QEF_REG, b0 = 0, b1 = 0, b2 = 0;
      for (let q = 0; q < cnt; q++) {
        const nx = CN[q * 3], ny = CN[q * 3 + 1], nz = CN[q * 3 + 2];
        const d = nx * (CP[q * 3] - mx) + ny * (CP[q * 3 + 1] - my) + nz * (CP[q * 3 + 2] - mz);
        a00 += nx * nx; a01 += nx * ny; a02 += nx * nz; a11 += ny * ny; a12 += ny * nz; a22 += nz * nz;
        b0 += nx * d; b1 += ny * d; b2 += nz * d;
      }
      const c00 = a11 * a22 - a12 * a12, c01 = a02 * a12 - a01 * a22, c02 = a01 * a12 - a02 * a11;
      const det = a00 * c00 + a01 * c01 + a02 * c02;
      if (Math.abs(det) > 1e-12) {
        const c11 = a00 * a22 - a02 * a02, c12 = a01 * a02 - a00 * a12, c22 = a00 * a11 - a01 * a01;
        const id = 1 / det;
        x = mx + (c00 * b0 + c01 * b1 + c02 * b2) * id;
        y = my + (c01 * b0 + c11 * b1 + c12 * b2) * id;
        z = mz + (c02 * b0 + c12 * b1 + c22 * b2) * id;
        x = x < lx ? lx : x > hx ? hx : x;
        y = y < ly ? ly : y > hy ? hy : y;
        z = z < lz ? lz : z > hz ? hz : z;
      }
      // reject QEF solutions that left the surface (curved / noisy "creases", clamping)
      if (Math.abs(f.eval(x, y, z)) > 0.08 * cell) { sharp = false; x = mx; y = my; z = mz; }
      this.evals++;
    }
    if (!sharp && !multi) {
      // smooth: Newton projection onto the isosurface
      for (let it = 0; it < 2; it++) {
        this.gradAt(x, y, z);
        const g2 = G[0] * G[0] + G[1] * G[1] + G[2] * G[2];
        if (!(g2 > 1e-10)) break;
        const st = G[3] / g2;
        x -= G[0] * st; y -= G[1] * st; z -= G[2] * st;
        x = x < lx ? lx : x > hx ? hx : x;
        y = y < ly ? ly : y > hy ? hy : y;
        z = z < lz ? lz : z > hz ? hz : z;
        if (it === 1 || cnt < 2) { gx = G[0]; gy = G[1]; gz = G[2]; }
      }
    }
    x = x < lx ? lx : x > hx ? hx : x;
    y = y < ly ? ly : y > hy ? hy : y;
    z = z < lz ? lz : z > hz ? hz : z;
    // normal into the air (gradient points into rock)
    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    const nx = -gx / gl, ny = -gy / gl, nz = -gz / gl;
    const mat = f.material(x, y, z);
    let ao = 1;
    if (L.ao) {
      let occ = 0;
      for (let t = 0; t < 3; t++) {
        const tt = AO_T[t];
        const d = f.eval(x + nx * tt, y + ny * tt, z + nz * tt);
        const o = (tt + d) / tt; // d < 0 in air: free distance -d
        occ += AO_W[t] * (o > 0 ? (o > 1 ? 1 : o) : 0);
      }
      this.evals += 3;
      ao = 1 - occ * 1.15;
      ao = ao < 0 ? 0 : ao;
    }
    this.pos.ensure(3); this.nrm.ensure(3); this.att.ensure(2);
    const id = this.pos.n / 3;
    const P = this.pos.f32, Nn = this.nrm.f32, A = this.att.f32;
    P[this.pos.n++] = x; P[this.pos.n++] = y; P[this.pos.n++] = z;
    Nn[this.nrm.n++] = nx; Nn[this.nrm.n++] = ny; Nn[this.nrm.n++] = nz;
    A[this.att.n++] = mat; A[this.att.n++] = ao;
    this.vid[slot] = id;
    return id;
  }
}

/** cosine between triangle (a,b,c)'s face normal and its vertex normals' sum (-2 if degenerate) */
function triAgree(P: Float32Array, N: Float32Array, a: number, b: number, c: number): number {
  const l = triN(P, a, b, c);
  if (!(l > 1e-12)) return -2;
  const a3 = a * 3, b3 = b * 3, c3 = c * 3;
  const sx = N[a3] + N[b3] + N[c3], sy = N[a3 + 1] + N[b3 + 1] + N[c3 + 1], sz = N[a3 + 2] + N[b3 + 2] + N[c3 + 2];
  const sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
  return (TN[0] * sx + TN[1] * sy + TN[2] * sz) / (l * sl);
}
const TN = new Float64Array(3);
function triN(P: Float32Array, a: number, b: number, c: number): number {
  const a3 = a * 3, b3 = b * 3, c3 = c * 3;
  const ux = P[b3] - P[a3], uy = P[b3 + 1] - P[a3 + 1], uz = P[b3 + 2] - P[a3 + 2];
  const vx = P[c3] - P[a3], vy = P[c3 + 1] - P[a3 + 1], vz = P[c3 + 2] - P[a3 + 2];
  TN[0] = uy * vz - uz * vy; TN[1] = uz * vx - ux * vz; TN[2] = ux * vy - uy * vx;
  return Math.sqrt(TN[0] * TN[0] + TN[1] * TN[1] + TN[2] * TN[2]);
}

// ---------------------------------------------------------------------------------------------
// Worker protocol
export type WorkerIn =
  | { type: 'init'; field: SdfSceneJSON; lattice: Lattice }
  | { type: 'job'; id: number; chunks: Int32Array };
export type WorkerOut = { type: 'done'; id: number; count: number; chunks: CaveChunk[]; ms: number } | { type: 'error'; message: string };

export function chunkTransfer(chunks: CaveChunk[]): ArrayBuffer[] {
  const t: ArrayBuffer[] = [];
  for (const c of chunks) t.push(c.positions.buffer as ArrayBuffer, c.normals.buffer as ArrayBuffer, c.attrs.buffer as ArrayBuffer, c.indices.buffer as ArrayBuffer);
  return t;
}

declare const WorkerGlobalScope: { prototype: unknown } | undefined;
const isWorker = typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && self instanceof (WorkerGlobalScope as unknown as typeof Object);
if (isWorker) {
  let mesher: ChunkMesher | null = null;
  const scope = self as unknown as { onmessage: ((e: MessageEvent<WorkerIn>) => void) | null; postMessage(m: WorkerOut, t?: Transferable[]): void };
  scope.onmessage = (e: MessageEvent<WorkerIn>): void => {
    const m = e.data;
    try {
      if (m.type === 'init') {
        mesher = new ChunkMesher(fieldFromJSON(m.field), m.lattice);
      } else if (m.type === 'job') {
        if (!mesher) throw new Error('worker not initialised');
        const t0 = performance.now();
        const out: CaveChunk[] = [];
        for (let q = 0; q < m.chunks.length; q += 3) {
          const c = mesher.mesh(m.chunks[q], m.chunks[q + 1], m.chunks[q + 2]);
          if (c) out.push(c);
        }
        scope.postMessage({ type: 'done', id: m.id, count: m.chunks.length / 3, chunks: out, ms: performance.now() - t0 }, chunkTransfer(out));
      }
    } catch (err) {
      scope.postMessage({ type: 'error', message: String((err as Error)?.stack ?? err) });
    }
  };
}

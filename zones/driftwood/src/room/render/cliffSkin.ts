// The islands' cliffs as they are drawn (the V3 coast). Each island is one kind of stone and is built in that stone's
// own shapes, so it is known by its rock alone:
//
//   sand    Port Barnacle, Driftwood: broken blocks. Tall buttresses parted by dark clefts from foot to brow, ledges that
//           run a few strides and are lost, worn tops with turf on them.
//   chalk   Lighthouse Rock: tall white bays, rounded, with strings of dark flint across them and turf along the brow.
//   basalt  Emberpeak: organ pipes. Six-sided columns in tiers, each broken off at its own height.
//   karst   Mossback: grey bellies of stone that overhang their own feet, each under a thick cushion of moss.
//   slate   Wrecker's Teeth: leaning blades, snapped across, all of one lean.
//
// The faces are found from the land alone, along its contours (cliffBeds.ts), and drawn over it. Nothing here is solid:
// the sandstone stands inside the walls cliffBeds.ts lays, and elsewhere the land is the solid and the rock keeps close
// to it wherever a body can come. Under the skin the drawn land is let down out of the way (`sink`), so a cleft can be cut
// deeper than the land's own two-metre grid. Pure: no scene, no clock; the same rock each time, and it moves with its isle.

import { bedPlan, contours, LOW } from './cliffBeds.ts';
import type { BedIsle, BedMesh } from './cliffBeds.ts';
import { STONE } from './cliffPaint.ts';
import type { StoneKind } from './cliffPaint.ts';

type G = (x: number, z: number) => number;
type P3 = [number, number, number];

export interface SkinIsle extends BedIsle {
  stone: StoneKind;
  /** the green of its ledges, as a hex colour */
  green: number;
  /** what its buttresses stand round, so they line up from foot to brow: middle lines [ax, az, bx, bz, radius], one a hill */
  spines?: [number, number, number, number, number][];
  /** metres a buttress or a column at the spine's radius, heights of its tiers, and where the lowest starts */
  wide?: number; beds?: number[]; floor?: number;
  /** a light build for the phone: no bevels, no rubble */
  lite?: boolean;
}

/** a level of rock a plant can stand on: its middle, the way it looks out, how wide and how deep it is */
export interface Ledge { x: number; y: number; z: number; nx: number; nz: number; w: number; deep: number; green: boolean }
export interface CliffSkin {
  pos: number[]; nor: number[]; col: number[];
  /** four numbers a corner: metres along the wall, metres up it, the kind of stone or green (cliffPaint.ts STONE), and a green fringe's length */
  rk: number[];
  ledges: Ledge[];
}

const hash = (a: number, b: number, c = 0): number => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const ss = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const linear = (hex: number): P3 => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }) as P3;
/** the way the painted light comes from, round the compass (cliffRocks.ts PAINT) */
const LIGHT = [-0.8, 0.6];
/** soft noise over the ground, -1 to 1 */
const wave = (x: number, z: number, s: number): number => 0.6 * Math.sin(x * 0.21 + s) * Math.cos(z * 0.17 - s * 1.7) + 0.4 * Math.sin((x + z) * 0.097 + s * 2.3);

/** an upright line of a wall, foot to back: its points, metres along the wall, how light each point is */
interface Line { p: P3[]; u: number; lit: number[]; /** the wall turns a corner here: no soft light across it */ crease: boolean; ux: number; uz: number }

class Builder {
  readonly m: CliffSkin = { pos: [], nor: [], col: [], rk: [], ledges: [] };
  readonly green: P3;
  constructor(green: P3) { this.green = green;}
  tri(a: P3, b: P3, c: P3, na: P3, nb: P3, nc: P3, ca: P3, cb: P3, cc: P3, ka: number[], kb: number[], kc: number[]): void {
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = c[0] - a[0], fy = c[1] - a[1], fz = c[2] - a[2];
    const x = ey * fz - ez * fy, y = ez * fx - ex * fz, z = ex * fy - ey * fx;
    if (x * x + y * y + z * z < 1e-8) return;
    const M = this.m, put = (p: P3, n: P3, q: P3, k: number[]): void => { M.pos.push(p[0], p[1], p[2]); M.nor.push(n[0], n[1], n[2]); M.col.push(q[0], q[1], q[2]); M.rk.push(k[0], k[1], k[2], k[3] ?? 0); };
    put(a, na, ca, ka);
    if (x * (na[0] + nb[0] + nc[0]) + y * (na[1] + nb[1] + nc[1]) + z * (na[2] + nb[2] + nc[2]) >= 0) { put(b, nb, cb, kb); put(c, nc, cc, kc); } else { put(c, nc, cc, kc); put(b, nb, cb, kb); }
  }
  /**
   * A length of wall: lines side by side, every one of the same rows, foot to back. `kinds[j]` is what lies between rows
   * j and j + 1; `soft[j]`: the light runs smoothly over row j. The two ends are closed back into the hill.
   */
  wall(L: Line[], stone: StoneKind, tint: P3, kinds: number[], soft: boolean[], ends = true): void {
    const R = L[0].p.length, F: P3[][] = [];
    for (let i = 0; i < L.length - 1; i++) {
      const A = L[i], B = L[i + 1], ox = A.ux + B.ux, oz = A.uz + B.uz, row: P3[] = [];
      for (let j = 0; j < R - 1; j++) {
        const a = A.p[j], b = B.p[j], c = B.p[j + 1], d = A.p[j + 1];
        const px = c[0] - a[0], py = c[1] - a[1], pz = c[2] - a[2], qx = d[0] - b[0], qy = d[1] - b[1], qz = d[2] - b[2];
        let x = py * qz - pz * qy, y = pz * qx - px * qz, z = px * qy - py * qx;
        const l = Math.hypot(x, y, z) || 1;
        // (a wall looks down the hill, a top looks up: whichever this one is more of)
        const s = (x * ox + z * oz) * 0.5 + (kinds[j] === stone ? y * 0.25 : y) >= 0 ? 1 / l : -1 / l;
        x *= s; y *= s; z *= s;
        row.push([x, y, z]);
      }
      F.push(row);
    }
    const at = (i: number, j: number, qi: number, qj: number): P3 => {
      let x = 0, y = 0, z = 0;
      for (const a of [i - 1, i]) for (const b of [j - 1, j]) {
        if (a < 0 || a >= F.length || b < 0 || b >= R - 1) continue;
        if ((a !== qi && L[i].crease) || (b !== qj && !soft[j])) continue;
        const n = F[a][b]; x += n[0]; y += n[1]; z += n[2];
      }
      const l = Math.hypot(x, y, z) || 1;
      return [x / l, y / l, z / l];
    };
    for (let i = 0; i < L.length - 1; i++) for (let j = 0; j < R - 1; j++) {
      const A = L[i], B = L[i + 1], k = kinds[j], n = F[i][j], base = k >= STONE.turf ? this.green : tint;
      // a plane's own tone by the way it looks round the compass, so two that meet part whatever the hour
      const side = Math.abs(n[1]) > 0.8 ? 0.6 : n[0] * LIGHT[0] + n[2] * LIGHT[1], tone = k >= STONE.turf ? 1 : side < -0.25 ? 0.85 : side < 0.35 ? 0.95 : 1.05;
      const shade = (l: number): P3 => { const q = l * tone; return [Math.min(1, base[0] * q), Math.min(1, base[1] * q * (q < 0.8 ? 0.96 : 1)), Math.min(1, base[2] * q * (q < 0.8 ? 1.07 : 0.98))]; };
      const v = (l: Line, q: number): number[] => [l.u, l.p[q][1] + (q === R - 1 ? Math.hypot(l.p[q][0] - l.p[q - 1][0], l.p[q][2] - l.p[q - 1][2]) : 0), k, 0];
      const a = A.p[j], b = B.p[j], c = B.p[j + 1], d = A.p[j + 1], na = at(i, j, i, j), nb = at(i + 1, j, i, j), nc = at(i + 1, j + 1, i, j), nd = at(i, j + 1, i, j);
      this.tri(a, b, c, na, nb, nc, shade(A.lit[j]), shade(B.lit[j]), shade(B.lit[j + 1]), v(A, j), v(B, j), v(B, j + 1));
      this.tri(a, c, d, na, nc, nd, shade(A.lit[j]), shade(B.lit[j + 1]), shade(A.lit[j + 1]), v(A, j), v(B, j + 1), v(A, j + 1));
    }
    if (ends) for (const [l, o] of [[L[0], L[1]], [L[L.length - 1], L[L.length - 2]]]) {
      const back = l.p[R - 1], low: P3 = [back[0], l.p[0][1], back[2]], e = l.p[Math.min(1, R - 1)], f = o.p[Math.min(1, R - 1)], w = Math.hypot(e[0] - f[0], e[2] - f[2]) || 1, n: P3 = [(e[0] - f[0]) / w, 0.05, (e[2] - f[2]) / w];
      const side = n[0] * LIGHT[0] + n[2] * LIGHT[1], q = side < -0.25 ? 0.62 : side < 0.35 ? 0.72 : 0.84, c: P3 = [tint[0] * q, tint[1] * q * 0.96, Math.min(1, tint[2] * q * 1.07)];
      const kv = (p: P3): number[] => [l.u + Math.hypot(p[0] - l.p[0][0], p[2] - l.p[0][2]), p[1], stone, 0];
      for (let j = 0; j < R - 1; j++) this.tri(low, l.p[j], l.p[j + 1], n, n, n, c, c, c, kv(low), kv(l.p[j]), kv(l.p[j + 1]));
    }
  }
  /** green that hangs from a lip: blades cut out by the paint, `len` long, along the line of points */
  fringe(P: { p: P3; ux: number; uz: number; u: number; len: number }[]): void {
    for (let i = 0; i < P.length - 1; i++) {
      const A = P[i], B = P[i + 1], n: P3 = [(A.ux + B.ux) * 0.28, 0.82, (A.uz + B.uz) * 0.28];
      const hi = (q: typeof A): P3 => [q.p[0] + q.ux * 0.1, q.p[1] + 0.1, q.p[2] + q.uz * 0.1], lo = (q: typeof A): P3 => [q.p[0] + q.ux * 0.26, q.p[1] - q.len, q.p[2] + q.uz * 0.26];
      const a = hi(A), b = hi(B), c = lo(B), d = lo(A), g = this.green, k = (q: typeof A, v: number): number[] => [q.u, v, STONE.fringe, q.len];
      this.tri(a, b, c, n, n, n, g, g, g, k(A, 0), k(B, 0), k(B, 1)); this.tri(a, c, d, n, n, n, g, g, g, k(A, 0), k(B, 1), k(A, 1));
    }
  }
  /** a fallen block: six sides, a broken top; its foot is buried */
  boulder(x: number, y: number, z: number, r: number, tall: number, stone: StoneKind, tint: P3, seed: number): void {
    const n = 6, ring = (rr: number, yy: number, q: number): P3[] => Array.from({ length: n }, (_, i) => { const a = ((i + 0.35 * hash(seed, i, q)) / n) * Math.PI * 2, s = rr * (0.78 + 0.4 * hash(seed, i, q + 3)); return [x + Math.cos(a) * s, yy + (hash(seed, i, q + 5) - 0.5) * r * 0.25, z + Math.sin(a) * s] as P3; });
    const A = ring(r, y - 0.7 * r, 1), B = ring(r * 0.95, y + tall * 0.45, 1), C = ring(r * 0.52, y + tall, 2), top: P3 = [x, y + tall * 1.04, z];
    const face = (a: P3, b: P3, c: P3, q: number): void => {
      const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = c[0] - a[0], fy = c[1] - a[1], fz = c[2] - a[2];
      let N: P3 = [ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx];
      const l = Math.hypot(...N) || 1, mx = (a[0] + b[0] + c[0]) / 3 - x, my = (a[1] + b[1] + c[1]) / 3 - y - tall * 0.3, mz = (a[2] + b[2] + c[2]) / 3 - z, s = N[0] * mx + N[1] * my + N[2] * mz >= 0 ? 1 / l : -1 / l;
      N = [N[0] * s, N[1] * s, N[2] * s];
      const side = N[1] > 0.7 ? 0.8 : N[0] * LIGHT[0] + N[2] * LIGHT[1], t = q * (side < -0.25 ? 0.78 : side < 0.35 ? 0.9 : 1.04), c0: P3 = [tint[0] * t, tint[1] * t, tint[2] * t].map((v) => Math.min(1, v)) as P3;
      const k = (p: P3): number[] => [p[0] * 0.8 + p[2] * 0.6 + seed * 3.7, p[1], stone, 0];
      this.tri(a, b, c, N, N, N, c0, c0, c0, k(a), k(b), k(c));
    };
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; face(A[i], A[j], B[j], 0.85); face(A[i], B[j], B[i], 0.85); face(B[i], B[j], C[j], 0.98); face(B[i], C[j], C[i], 0.98); face(C[i], C[j], top, 1.08); }
  }
}

// ---------------------------------------------------------------- sandstone: broken blocks inside the solid walls

/** Which block of a cliff a spot belongs to: the ground cut in cells some nine metres across, so a block runs from the foot to the brow. */
function blockAt(x: number, z: number): number {
  const S = 9.5, i0 = Math.floor(x / S), j0 = Math.floor(z / S);
  let best = 1e9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const a = i0 + i, b = j0 + j, d = Math.hypot((a + 0.15 + 0.7 * hash(a, b, 1)) * S - x, (b + 0.15 + 0.7 * hash(a, b, 2)) * S - z);
    if (d < best) { best = d; id = a * 211 + b; }
  }
  return id;
}

function sandstone(b: Builder, g: G, isle: SkinIsle, tint: P3[]): BedMesh {
  const along = new Map<number, [number, number]>();
  return bedPlan(g, isle, ({ y0, bed, seed, C, P, lie }) => {
    for (let k0 = 0; k0 < C.length - 1; k0++) {
      if (!C[k0].ok || !C[k0 + 1].ok) continue;
      let k1 = k0 + 1;
      while (k1 < C.length - 1 && C[k1 + 1].ok) k1++;
      // the lines this length of wall is drawn on: its corners, a cleft where one block ends and the next begins, and here and there a chip
      const S: { k: number; t: number; cleft: number }[] = [];
      for (let k = k0; k < k1; k++) {
        const a = C[k], c = C[k + 1], w = Math.hypot(c.x - a.x, c.z - a.z), at = (t: number): number => blockAt(lerp(a.x, c.x, t) - isle.x, lerp(a.z, c.z, t) - isle.z);
        S.push({ k, t: 0, cleft: 0 });
        if (w < 1.6 || lie(a) || lie(c)) continue;
        const ia = at(0);
        if (ia !== at(1)) {
          let lo = 0, hi = 1;
          for (let q = 0; q < 6; q++) { const m = (lo + hi) / 2; if (at(m) === ia) lo = m; else hi = m; }
          const d = Math.min(0.62 / w, 0.3), m = clamp((lo + hi) / 2, d + 0.06, 0.94 - d);
          S.push({ k, t: m - d, cleft: 0 }, { k, t: m + (hash(seed, k, 9) - 0.5) * d, cleft: 1 }, { k, t: m + d, cleft: 0 });
        } else if (w > 4.2) S.push({ k, t: 0.34 + 0.32 * hash(seed, k, 8), cleft: 0 });
      }
      S.push({ k: k1 - 1, t: 1, cleft: 0 });
      let walls: Line[] = [], id = -1, kinds: number[] = [], tone: P3 = tint[0], rim: { p: P3; ux: number; uz: number; u: number; len: number }[] = [];
      const flush = (): void => {
        if (walls.length > 1) { b.wall(walls, STONE.sand, tone, kinds, [false, false, false, false, false]); if (kinds[3] === STONE.turf) b.fringe(rim); }
        walls = []; rim = [];
      };
      S.forEach((s, i) => {
        const a = C[s.k], c = C[s.k + 1], t = s.t, x = lerp(a.x, c.x, t), z = lerp(a.z, c.z, t), l = Math.hypot(lerp(a.ux, c.ux, t), lerp(a.uz, c.uz, t)) || 1, ux = lerp(a.ux, c.ux, t) / l, uz = lerp(a.uz, c.uz, t) / l;
        const far = (r: number): number => { let d = r + 2.2; while (d > r * 0.5 + 0.3 && !isle.open(x - ux * d, z - uz * d)) d -= 0.4; return d; };
        const soft = lie(a) || lie(c), run = Math.min(a.run, c.run), hx = Math.round((x - isle.x) * 4), hz = Math.round((z - isle.z) * 4);
        const blockHere = s.cleft ? id : blockAt(x + (S[i + 1]?.cleft ? 0 : 0) - isle.x, z - isle.z), put = (blk: number): void => {
          const full = Math.min(a.top, c.top) - y0, topAt = lerp(a.top, c.top, t);
          // a block stands back or forward, is worn lower or higher, keeps its ledge or loses it, as one
          const back0 = soft ? 0.9 * run : Math.min(0.62 * run, full * 0.5) + 0.05;
          const lost = !soft && hash(blk, bed, 11) < 0.46, back = lost ? Math.max(back0, Math.min(run * 0.96, full * 0.85)) : back0;
          const set = soft ? 0 : 0.08 + 0.5 * hash(blk, 0, 12) + 0.3 * hash(hx, hz, 13) + s.cleft * (0.75 + 0.5 * hash(blk, 3, 14));
          const o = lerp(P[s.k], P[s.k + 1], t) - set;
          const top = topAt - 0.05 - Math.min(full * 0.3, (soft ? 0.12 : 0.2 + 0.7 * hash(blk, bed, 15)) * (0.4 + 0.6 * hash(hx, hz, 16)) + s.cleft * 0.5), rise = top - y0;
          const lip = lost ? 0.16 : Math.min(0.4, rise * 0.14), deep = far(Math.max(a.run, c.run));
          const at = (inn: number, y: number): P3 => [x + ux * (o - inn), y, z + uz * (o - inn)];
          const f = at(0, 0), v = 0.36 + 0.22 * hash(blk, bed, 17), dent = soft ? 0 : 0.34 * hash(hx, hz, 18);
          let dir = along.get(blk);
          if (!dir) along.set(blk, (dir = [-uz, ux]));
          const u = (x - isle.x) * dir[0] + (z - isle.z) * dir[1] + hash(blk, 1, 19) * 12, dk = s.cleft ? 0.42 : 1;
          const foot = Math.min(y0 - (bed ? 1.8 : 0.7), g(f[0], f[2]) - 0.35);
          walls.push({ p: [at(0, foot), at(back * v + dent, y0 + rise * v), at(back, top - lip), at(back + lip * 0.9, top), [x - ux * deep, top - 0.1, z - uz * deep]], u, lit: [0.72 * dk, 0.96 * dk, 1.0 * dk, 1.16 * (s.cleft ? 0.7 : 1), 1.0], crease: true, ux, uz });
          rim.push({ p: at(back + lip * 0.5, top), ux, uz, u, len: s.cleft ? 0.3 : 0.45 + 0.9 * hash(hx, hz, 20) });
          if (!s.cleft && !lost && !soft && kinds.length && deep - back > 2.3) b.m.ledges.push({ x: x - ux * (back + lip + 0.45 - o), y: top, z: z - uz * (back + lip + 0.45 - o), nx: ux, nz: uz, w: 1.6, deep: deep - back - 2.2, green: hash(blk, bed, 21) < 0.62 && y0 > 1 });
        };
        const start = (blk: number): void => { id = blk; tone = tint[(bed + Math.floor(hash(blk, 5, 22) * tint.length)) % tint.length]; const grown = hash(blk, bed, 21) < 0.62 && y0 > 1; kinds = [STONE.sand, STONE.sand, STONE.sand, grown ? STONE.turf : STONE.sand]; };
        if (id < 0 && !walls.length) start(blockHere);
        if (s.cleft) { put(id); const next = S[i + 1]; flush(); if (next) { start(blockAt(lerp(a.x, c.x, next.t + 0.01) - isle.x, lerp(a.z, c.z, next.t + 0.01) - isle.z)); put(id); } return; }
        put(id);
      });
      flush();
      // blocks that have fallen from it lie along its foot, half in the sea
      if (bed === 0 && !isle.lite) for (let k = k0; k <= k1; k++) {
        const c = C[k], r = 0.45 + 0.75 * hash(seed, k, 23), out = P[k] + r * 0.3, x = c.x + c.ux * out, z = c.z + c.uz * out, y = g(x, z);
        if (hash(seed, k, 24) > 0.62 || y > 0.9 || lie(c)) continue;
        b.boulder(x, Math.max(y, -1.2), z, r, (0.5 - Math.max(y, -1.2)) + r * 0.9, STONE.sand, tint[k % tint.length], seed + k);
      }
      k0 = k1;
    }
  });
}

// ---------------------------------------------------------------- chalk, basalt, karst: shapes that stand round a hill

interface Post { x: number; z: number; ux: number; uz: number; y0: number; top: number; run: number; ok: boolean; a: number; id: number; near: boolean }

function shaped(b: Builder, g: G, isle: SkinIsle, tint: P3[]): void {
  const stone = isle.stone, beds = isle.beds!, n = Math.ceil(isle.reach) + 2, w = 2 * n + 1, floor = isle.floor ?? LOW, H = new Float32Array(w * w);
  // ledges wander: every height is read less a slow swell of the ground, which is put back when the wall is drawn
  const much = stone === STONE.basalt ? 1.8 : stone === STONE.karst ? 2.6 : 1.6, sway = (x: number, z: number, y: number): number => much * wave(x - isle.x, z - isle.z, stone * 3.1) * ss(floor + 1, floor + 9, y);
  const h = (x: number, z: number): number => { const y = g(x, z); return y - sway(x, z, y); };
  let peak = 0;
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { H[j * w + i] = h(isle.x + i - n, isle.z + j - n); peak = Math.max(peak, H[j * w + i]); }
  // metres round the hill a spot is, and the hill it belongs to: buttresses are cut by this, so each stands over the one below
  const round = isle.spines!.map(([ax, az, bx, bz, r]) => { const L = Math.hypot(bx - ax, bz - az), per = 2 * L + 2 * Math.PI * r, m = Math.max(4, Math.round(per / isle.wide!)); return { ax, az, r, L, tx: L ? (bx - ax) / L : 1, tz: L ? (bz - az) / L : 0, per, step: per / m, m }; });
  const place = (x: number, z: number): { a: number; id: number; q: number } => {
    let best = 1e9, a = 0, q = 0;
    round.forEach((s, i) => {
      const dx = x - s.ax, dz = z - s.az, t = dx * s.tx + dz * s.tz, c = dz * s.tx - dx * s.tz, e = t - clamp(t, 0, s.L), d = Math.hypot(e, c) / s.r;
      if (d >= best) return;
      best = d; q = i;
      a = e > 0 ? s.L + (Math.PI / 2 - Math.atan2(c, e)) * s.r : e < 0 ? 2 * s.L + Math.PI * s.r + (Math.PI / 2 - Math.atan2(-c, -e)) * s.r : c >= 0 ? t : s.L + Math.PI * s.r + (s.L - t);
    });
    const s = round[q], edge = (i: number): number => (i + 0.44 * hash(((i % s.m) + s.m) % s.m, q, 31)) * s.step;
    let i = Math.floor(a / s.step);
    if (a < edge(i)) i--;
    return { a, id: q * 1000 + (((i % s.m) + s.m) % s.m), q };
  };
  /** the least the land stands at behind a wall where a body can walk it: no top may stand over that (a hero would be up to the chest in it) */
  const under50 = (a: Post, b: Post, ux: number, uz: number, y1: number): number => {
    let low = 1e9;
    for (const u of [0, 0.25, 0.5, 0.75, 1]) for (let t = Math.min(a.run, b.run) * 0.6; t < Math.max(a.run, b.run) + 2.6; t += 0.5) {
      const x = lerp(a.x, b.x, u) - ux * t, z = lerp(a.z, b.z, u) - uz * t;
      if (Math.hypot(g(x + 0.7, z) - g(x - 0.7, z), g(x, z + 0.7) - g(x, z - 0.7)) / 1.4 < 0.85) low = Math.min(low, h(x, z) + 0.2);
    }
    return low < y1 ? low : 1e9;
  };
  let foot0 = floor;
  // (the lowest tier starts where its face does: where the green runs up the hill past the first line it is looked for again a little higher)
  const begun: [number, number, number][] = [];
  for (let bed = 0; foot0 < peak - 2; bed++) {
    const tall = beds[bed % beds.length], y1 = foot0 + tall, under = bed ? beds[(bed - 1) % beds.length] * 0.62 : 0.7;
    for (const up of bed || stone !== STONE.basalt ? [0] : [0, 3.6]) for (const raw of contours(H, w, foot0 + up)) {
      const y0 = foot0 + up;
      let L = raw.map(([i, j]): [number, number] => [isle.x + i - n, isle.z + j - n]);
      for (let k = 0; k < 3; k++) L = L.map((p, i) => (i === 0 || i === L.length - 1 ? p : [(L[i - 1][0] + 2 * p[0] + L[i + 1][0]) / 4, (L[i - 1][1] + 2 * p[1] + L[i + 1][1]) / 4]));
      const S = [0];
      for (let i = 1; i < L.length; i++) S.push(S[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
      const len = S[S.length - 1];
      if (len < 4) continue;
      let hint = 1;
      const on = (s: number): [number, number] => { while (hint > 1 && S[hint - 1] > s) hint--; while (hint < S.length - 1 && S[hint] < s) hint++; const t = (s - S[hint - 1]) / Math.max(1e-6, S[hint] - S[hint - 1]); return [lerp(L[hint - 1][0], L[hint][0], t), lerp(L[hint - 1][1], L[hint][1], t)]; };
      const post = (s: number, id: number, a: number): Post => {
        const [x, z] = on(s), [ax, az] = on(Math.max(0, s - 1.6)), [bx, bz] = on(Math.min(len, s + 1.6)), l = Math.hypot(bx - ax, bz - az) || 1, vx = -(bz - az) / l, vz = (bx - ax) / l, d = h(x + vx, z + vz) < h(x - vx, z - vz) ? 1 : -1, ux = vx * d, uz = vz * d;
        let top = y0, run = 0;
        for (let t = 0.25; t <= Math.max(6.5, tall * 0.7); t += 0.25) { const e = h(x - ux * t, z - uz * t); if (e > top + 0.02) { top = e; run = t; } if (e >= y1) break; if (t >= 1.5 && e - y0 > 1.5 && e - h(x - ux * (t - 0.75), z - uz * (t - 0.75)) < 0.45) break; }
        top = Math.min(top, y1);
        const rise = top - y0, ahead = g(x + ux * 1.4, z + uz * 1.4);
        // near: a body can stand at its foot (dry, or shallow enough to wade), so the rock keeps to the land there
        const near = ahead > -1.4 && ahead < top && [0.6, 1.4, 2.2].some((t) => g(x + ux * t, z + uz * t) - g(x + ux * (t + 1), z + uz * (t + 1)) < 0.9);
        return { x, z, ux, uz, y0, top, run, a, id, near, ok: rise >= (bed ? 1.7 : 2.2) && rise / Math.max(run, 0.5) >= (stone === STONE.karst ? 0.95 : 1.05) && isle.open(x, z) && isle.open(x - ux * run, z - uz * run) && g(x - ux * run, z - uz * run) > floor + 2 };
      };
      // a post wherever the contour passes from one buttress to the next
      const Q: Post[] = [];
      let was = place(...on(0));
      Q.push(post(0, was.id, was.a));
      for (let s = 0.4, last = 0; s < len; s += 0.4) {
        const now = place(...on(s));
        if (now.id !== was.id && s - last > 0.9 && len - s > 0.7) { Q.push(post(s, now.id, now.a)); last = s; was = now; } else if (now.id === was.id) was = now;
      }
      Q.push(post(len, was.id, was.a));
      for (let k = 0; k < Q.length - 1; k++) {
        const A = Q[k], B = Q[k + 1], wd = Math.hypot(B.x - A.x, B.z - A.z);
        if (!A.ok || !B.ok || wd < 0.7 || wd > isle.wide! * 2.6) continue;
        const nl = Math.hypot(A.ux + B.ux, A.uz + B.uz);
        if (nl < 0.7) continue;
        // (its top runs on back into the hill, but never out by a way)
        const hind = (a: Post, b: Post, ux: number, uz: number): number => { let d = Math.max(a.run, b.run) + 2.4; while (d > 0.6 && !(isle.open(a.x - ux * d, a.z - uz * d) && isle.open(b.x - ux * d, b.z - uz * d))) d -= 0.4; return d; };
        const nx = (A.ux + B.ux) / nl, nz = (A.uz + B.uz) / nl, id = A.id, brow = under50(A, B, nx, nz, y1), run = Math.min(A.run, B.run), deep = hind(A, B, nx, nz), high = Math.min(A.top, B.top, brow), near = A.near || B.near, tc = tint[(id + bed * 2) % tint.length];
        if (high - y0 < 1.3) continue;
        if (!bed) { const mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2; if (up && begun.some(([x, z, r]) => Math.hypot(x - mx, z - mz) < r + wd * 0.5 + 0.6)) continue; if (!up) begun.push([mx, mz, wd * 0.5]); }
        // out over whatever of the land bellies past the line from the foot to the top
        let need = 0;
        const lean = near ? Math.min(0.95 * run, (high - y0) * 0.8) : Math.min(0.55 * run, (high - y0) * 0.42);
        for (const u of [0.15, 0.5, 0.85]) for (const v of [0.05, 0.35, 0.7]) { const x = lerp(A.x, B.x, u) - nx * lean * v, z = lerp(A.z, B.z, u) - nz * lean * v; while (need < 1.5 && h(x + nx * need, z + nz * need) > y0 + (high - y0) * v - 0.2) need += 0.15; }
        need = Math.min(need, near ? 0.3 : 1.5);
        const at = (u: number, out: number, y: number): P3 => { const x = lerp(A.x, B.x, u), z = lerp(A.z, B.z, u); return [x + nx * out, y + sway(x, z, y), z + nz * out]; };
        const foot = (u: number, out: number): number => { const p = at(u, out, y0); return Math.min(y0 - under, bed ? 1e9 : g(p[0], p[2]) - 0.35); };
        const line = (u: number, uu: number, rows: [number, number][], lit: number[], crease: boolean): Line => ({ p: rows.map(([o, y]) => at(u, o, y)), u: uu, lit, crease, ux: nx, uz: nz });
        const mid = at(0.5, 0, high);
        if (stone === STONE.basalt) {
          // a column: three faces of its six show, its head broken off level or a little aslant
          // (where a body can stand at its foot the wide column is a sheaf of narrow ones, each no broader than two strides and
          // broken off at its own height: beside a path five metres of one plane was a blank wall)
          const pipes = near && !isle.lite ? Math.max(1, Math.round(wd / 1.93)) : 1, o0 = need + (near ? 0.05 : 0.1 + 1.1 * hash(id, bed, 41));
          let back = near ? lean : lean * 0.7, o = o0, top = high;
          for (let q = 0; q < pipes; q++) {
            const me = pipes > 1 ? id * 31 + q * 7 + 3 : id, jog = (e: number): number => (e <= 0 || e >= pipes ? e : e + 0.36 * (hash(id * 31 + e, bed, 47) - 0.5)) / pipes, a0 = jog(q), a1 = jog(q + 1), w1 = wd * (a1 - a0);
            const d = pipes > 1 ? 0.2 * w1 : Math.min(0.3 * wd, 1.5) * (near ? 0.2 : 1), snap = hash(me, bed, 42), tilt = (hash(me, bed, 44) - 0.5) * (pipes > 1 ? 0.35 : 0.7);
            o = pipes > 1 ? o0 - 0.34 * hash(me, bed, 41) : o0;
            top = y0 + (high - y0) * (snap < 0.16 ? 0.55 + snap : 0.8 + 0.2 * hash(me, bed, 43)) + (near || brow < 1e8 ? 0 : 0.5);
            const ends: [number, number, number][] = [[0, o, 0], [0.24, o + d, 0.4], [0.76, o + d, 1.6], [1, o, 2]], bv = isle.lite ? 0 : 0.16, grey = 0.82 + 0.4 * hash(me, 7, 45), o1 = o, top1 = top;
            b.wall(ends.map(([v, out, uu]) => {
              const u = a0 + (a1 - a0) * v, y = top1 + tilt * (v - 0.5), bk = Math.min(y, high) - 0.1, bk1 = Math.min(back, back + o1 - o0 + 0.3), rows: [number, number][] = bv ? [[out, foot(u, out)], [out - bk1, y - bv], [out - bk1 - bv, y], [-deep, bk]] : [[out, foot(u, out)], [out - bk1, y], [-deep, bk]], g = v === 0 || v === 1 ? grey * (pipes > 1 ? 0.55 : 0.42) : grey;
              return line(u, me * 2 + uu, rows, bv ? [0.7 * g, 1.1 * g, 1.5, 1.3] : [0.7 * g, 1.15 * g, 1.3], true);
            }), stone, pipes > 1 ? tint[Math.floor(hash(me, bed, 48) * tint.length)] : tc, bv ? [stone, stone, stone] : [stone, stone], [false, false, false, false]);
          }
          if (hash(id, bed, 46) < 0.34 && !near) b.m.ledges.push({ x: mid[0] - nx * (back - o + 0.2), y: top + sway(mid[0], mid[2], top), z: mid[2] - nz * (back - o + 0.2), nx, nz, w: wd * 0.6, deep: deep - back - 1.3, green: false });
        } else if (stone === STONE.karst) {
          // a belly of stone over its own hollow foot, and a cushion of moss that hangs past it
          const fat = Math.min(0.24 * wd, 1.5) * (near ? 0.25 : 1), o = need + (near ? 0 : 0.15 + 0.5 * hash(id, bed, 51)), rise = high - y0, lost = hash(id, bed, 52) < 0.38 && high >= y1 - 0.3, moss = !lost && hash(id, bed, 55) < 0.88, worn = lost ? 0 : 2.4 * hash(id, bed, 56) ** 2 * Math.min(1, rise / 6), cut = near || !bed ? 0.1 : (hash(Math.floor(id), bed - 1, 52) < 0.38 ? 0.15 : 0.6 + 0.9 * hash(id, bed, 53)), back = lost ? Math.min(run * 0.92, rise * 0.7) : near ? lean : lean * 0.7, us = isle.lite ? [0, 0.3, 0.7, 1] : [0, 0.17, 0.5, 0.83, 1];
          const rim: { p: P3; ux: number; uz: number; u: number; len: number }[] = [], lines = us.map((u) => {
            const f = Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)), out = o + fat * f, y = high - worn - 0.35 * (1 - f) + 0.3 * wave(mid[0] + u * 9, mid[2], bed), hang = moss ? (near ? 0.2 : 0.5 + 0.4 * hash(id, bed, 57)) : 0, uu = A.a + u * wd;
            const rows: [number, number][] = [[out - cut, foot(u, out)], [out - cut * 0.7 - back * 0.25, y0 + rise * 0.24], [out + 0.18 * f - back * 0.5, y0 + rise * 0.6], [out - 0.06 - back, y - 0.55], [out + hang - back, y - 0.28], [out + hang * 0.35 - back - 0.35, y + (moss ? 0.22 : 0)], [-deep, Math.min(y, high) - 0.1]];
            rim.push({ p: at(u, out + hang - back - 0.1, y - 0.3), ux: nx, uz: nz, u: uu, len: 0.6 + 2.6 * hash(id, bed, 54 + Math.round(u * 4)) ** 2 });
            return line(u, uu, rows, [0.5, 0.74, 1, 1.02, moss ? 0.82 : 1.1, 1.06, 1], u === 0 || u === 1);
          });
          const top = moss ? STONE.turf : stone;
          b.wall(lines, stone, tc, [stone, stone, stone, top, top, top], [false, true, true, false, true, true, false]);
          if (moss) b.fringe(rim);
          if (!lost) b.m.ledges.push({ x: mid[0] - nx * (back + 0.5 - o), y: high - worn + 0.1 + sway(mid[0], mid[2], high), z: mid[2] - nz * (back + 0.5 - o), nx, nz, w: wd * 0.7, deep: deep - back - 1.3, green: moss });
        } else {
          // a bay of chalk: rounded, sheer, its ledge mostly lost, so it runs from the sea to the turf
          const fat = Math.min(0.17 * wd, 1.25) * (near ? 0.25 : 1), o = need + (near ? 0 : 0.35 * hash(id, 3, 61)), rise = high - y0, last = high < y1 - 0.3 || y1 > peak - 2, lost = !last && hash(id, bed, 62) < 0.72, back = lost ? Math.min(run * 0.97, rise * 0.9) : lean, us = isle.lite ? [0, 0.3, 0.7, 1] : [0, 0.16, 0.5, 0.84, 1], lip = lost ? 0.12 : 0.3, grown = !lost && y0 > 1;
          const rim: { p: P3; ux: number; uz: number; u: number; len: number }[] = [], lines = us.map((u) => {
            const f = Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)), out = o - 0.3 + (fat + 0.3) * f, y = high - (lost ? 0.05 : 0.15 + 1.6 * hash(id, bed, 60) ** 2 + 0.35 * hash(id, bed, 63 + Math.round(u * 4))), uu = A.a + u * wd, dk = u === 0 || u === 1 ? 0.72 : 1;
            const rows: [number, number][] = [[out, foot(u, out)], [out - back * 0.42, y0 + rise * 0.45], [out - back, y - lip], [out - back - lip * 0.8, y], [-deep, Math.min(y, high) - 0.1]];
            rim.push({ p: at(u, out - back - lip * 0.5, y), ux: nx, uz: nz, u: uu, len: 0.4 + 0.7 * hash(id, bed, 70 + Math.round(u * 4)) });
            return line(u, uu, rows, [0.86 * dk, 1 * dk, 1 * dk, 1.08, 1], u === 0 || u === 1);
          });
          b.wall(lines, stone, tc, [stone, stone, stone, grown ? STONE.turf : stone], [false, true, true, false, false]);
          if (grown) { b.fringe(rim); if (deep - back > 2.9) b.m.ledges.push({ x: mid[0] - nx * (back + 0.6 - o), y: high - 0.2 + sway(mid[0], mid[2], high), z: mid[2] - nz * (back + 0.6 - o), nx, nz, w: wd * 0.7, deep: deep - back - 1.3, green: true }); }
        }
        if (bed === 0 && !isle.lite && hash(id, 2, 81) < 0.5) {
          const r = 0.5 + 0.8 * hash(id, 3, 82), x = mid[0] + nx * (need + 0.3 + r * 0.4), z = mid[2] + nz * (need + 0.3 + r * 0.4), y = g(x, z);
          if (y < 0.7 && !near) b.boulder(x, Math.max(y, -1.2), z, r, 0.4 - Math.max(y, -1.2) + r * 0.8, stone, tc, id + 7);
        }
      }
    }
    foot0 = y1;
  }
}

// ---------------------------------------------------------------- slate: broken teeth

/** where a face of a blade is on its drawing: metres along the face and metres up it, whichever way it looks (one line along the
 *  reef for all of them drew the faces across it as long smears) */
export function blazon(N: P3, x: number, z: number, from: number): (p: P3) => number[] {
  const h = Math.hypot(N[0], N[2]), flat = h < 0.35, tx = flat ? 1 : -N[2] / h, tz = flat ? 0 : N[0] / h;
  // up the face: level across N and square to the way along it
  const ux = flat ? 0 : (-N[0] / h) * N[1], uy = flat ? 0 : h, uz = flat ? 1 : (-N[2] / h) * N[1];
  return (p) => [(p[0] - x) * tx + (p[2] - z) * tz + from, flat ? p[2] - z : p[1] * uy + (p[0] - x) * ux + (p[2] - z) * uz, STONE.slate, 0];
}

function teeth(b: Builder, g: G, isle: SkinIsle, tint: P3[]): void {
  // every blade leans the one way (the reef's stone was tipped up on edge), and is wide along the reef and thin across it
  const lx = 0.86, lz = 0.51, R = Math.ceil(isle.reach), tops: { x: number; z: number; y: number; r: number }[] = [];
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
    const x = isle.x + i, z = isle.z + j, y = g(x, z);
    if (y < 1.1 || Math.hypot(i, j) > R || !isle.open(x, z)) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([a, c]) => g(x + a, z + c) > y)) continue;
    // how far the rock runs before it is under the sea
    let r = 0;
    for (let q = 0; q < 8; q++) { let t = 0.5; while (t < 7 && g(x + Math.cos(q * 0.785) * t, z + Math.sin(q * 0.785) * t) > 0.1) t += 0.5; r += t / 8; }
    tops.push({ x, z, y, r });
  }
  tops.sort((a, c) => c.y - a.y || a.x - c.x);
  const laid: typeof tops = [];
  for (const t of tops) if (!laid.some((q) => Math.hypot(q.x - t.x, q.z - t.z) < 3.4)) laid.push(t);
  const blade = (x: number, z: number, top: number, long: number, thick: number, seed: number, turn: number): void => {
    const y0 = Math.min(g(x, z), g(x + lx * 1.5, z + lz * 1.5), g(x - lx * 1.5, z - lz * 1.5)) - 1.6, H = top - y0, n = 6, tc = tint[seed % tint.length], ca = Math.cos(turn), sa = Math.sin(turn), ax = -lz * ca - lx * sa, az = lx * ca - lz * sa, bx = lx * ca - lz * sa, bz = lz * ca + lx * sa;
    const lean = 0.2 + 0.16 * hash(seed, 1, 91), cut = (hash(seed, 2, 92) < 0.5 ? 1 : -1) * (0.55 + 0.5 * hash(seed, 3, 93));
    const ring = (v: number, k: number, head: boolean): P3[] => Array.from({ length: n }, (_, i) => {
      const a = ((i + 0.5) / n) * Math.PI * 2, j = 0.86 + 0.28 * hash(seed, i, 94), p = Math.cos(a) * long * k * j, q = Math.sin(a) * thick * k * j;
      // snapped across: one shoulder of the blade stands high and the other low
      const y = y0 + H * v + (head ? cut * p * 0.75 : 0);
      return [x + ax * p + bx * (q + lean * H * v * 0.8), y, z + az * p + bz * (q + lean * H * v * 0.8)];
    });
    // (twice on the way up it is broken back a hand's breadth: a ledge that takes the light, where there was one sheet from sea to head)
    const s1 = 0.3 + 0.14 * hash(seed, 4, 102), s2 = 0.62 + 0.1 * hash(seed, 5, 103);
    const rows = [ring(0, 1.12, false), ring(s1, 1.03, false), ring(s1 + 0.025, 0.89, false), ring(s2, 0.8, false), ring(s2 + 0.02, 0.68, false), ring(0.93, 0.54, true)], last = rows.length - 1;
    const lit = [0.6, 0.88, 1.12, 0.98, 1.16, 1.12], c = rows[last].reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]) as P3;
    const face = (P: P3[], q: number[]): void => {
      const [p0, p1, p2] = P, e = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], f = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
      let N: P3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      const m = P.reduce((s, p) => [s[0] + p[0] / P.length, s[1] + p[1] / P.length, s[2] + p[2] / P.length], [0, 0, 0]), hv = clamp((m[1] - y0) / H, 0, 1) * 0.8, l = Math.hypot(...N) || 1, sgn = N[0] * (m[0] - x - bx * lean * H * hv) + N[1] * 0.2 + N[2] * (m[2] - z - bz * lean * H * hv) >= 0 ? 1 / l : -1 / l;
      N = [N[0] * sgn, N[1] * sgn, N[2] * sgn];
      const side = N[1] > 0.6 ? 0.8 : N[0] * LIGHT[0] + N[2] * LIGHT[1], t = side < -0.25 ? 0.78 : side < 0.35 ? 0.92 : 1.08, k = blazon(N, x, z, seed * 5.3), cc = (s: number): P3 => [Math.min(1, tc[0] * t * s), Math.min(1, tc[1] * t * s), Math.min(1, tc[2] * t * s)];
      for (let i = 1; i < P.length - 1; i++) this_.tri(P[0], P[i], P[i + 1], N, N, N, cc(q[0]), cc(q[i]), cc(q[i + 1]), k(P[0]), k(P[i]), k(P[i + 1]));
    };
    const this_ = b;
    for (let r = 0; r < last; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; face([rows[r][i], rows[r][j], rows[r + 1][j], rows[r + 1][i]], [lit[r], lit[r], lit[r + 1], lit[r + 1]]); }
    // the broken head: a fan from its middle, so it may lie in two planes
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; face([c, rows[last][i], rows[last][j]], [1.25, 1.2, 1.2]); }
  };
  laid.forEach((t, i) => {
    const s = i * 13 + 5, r = clamp(t.r, 1.3, 5), big = t.y + 1.2 + 2.6 * hash(s, 1, 95);
    blade(t.x, t.z, big, r * 0.95, Math.max(0.95, r * 0.55), s, (hash(s, 2, 96) - 0.5) * 0.35);
    // slate comes off in leaves: two or three thinner ones stand against each broad side, each broken off lower than the last
    const th = Math.max(0.95, r * 0.55), turn = (hash(s, 2, 96) - 0.5) * 0.35;
    for (const sd of [1, -1]) for (let q = 0; q < (r > 2 ? 2 : 1); q++) {
      const at = th * (0.7 + 0.34 * q), al = (hash(s + q, sd + 3, 104) - 0.5) * r * 0.7, x = t.x + lx * at * sd - lz * al, z = t.z + lz * at * sd + lx * al, y = g(t.x, t.z);
      blade(x, z, Math.max(1, y * (0.74 - 0.24 * q) + 1.1 * hash(s + q, sd + 3, 105)), r * (0.62 - 0.14 * q), th * 0.42, s + 40 + q * 3 + sd, turn);
    }
    // its shorter mates, along the reef either side of it and in front
    const m = r > 2.4 ? 3 : 2;
    for (let q = 0; q < m; q++) {
      const a = q === 0 ? 1 : q === 1 ? -1 : 0.2, d = r * (0.75 + 0.35 * hash(s, q, 97)), x = t.x - lz * a * d + lx * (q === 2 ? r * 0.7 : (hash(s, q, 98) - 0.5) * r * 0.5), z = t.z + lx * a * d + lz * (q === 2 ? r * 0.7 : (hash(s, q, 98) - 0.5) * r * 0.5);
      if (isle.open(x, z)) blade(x, z, Math.max(1.2, t.y * (0.35 + 0.4 * hash(s, q, 99)) + 0.4), r * (0.5 + 0.2 * hash(s, q, 100)), Math.max(0.6, r * 0.34), s + q + 1, (hash(s, q, 101) - 0.5) * 0.7);
    }
    if (big > 5) b.m.ledges.push({ x: t.x + lx * r * 0.7, y: g(t.x + lx * r * 0.7, t.z + lz * r * 0.7), z: t.z + lz * r * 0.7, nx: lx, nz: lz, w: 1.5, deep: 1, green: true });
  });
}

/** An island's cliffs as they are drawn. */
export function cliffSkin(g: G, isle: SkinIsle): CliffSkin {
  const b = new Builder(linear(isle.green)), tint = isle.rock.map(linear);
  if (isle.stone === STONE.sand) sandstone(b, g, isle, tint);
  else if (isle.stone === STONE.slate) teeth(b, g, isle, tint);
  else shaped(b, g, isle, tint);
  return b.m;
}

/** a skin seen from straight above: its height on a grid of half metres round its isle, -1e9 where there is none */
export interface SkinTops { top: Float32Array; w: number; x0: number; z0: number; step: number }
export function skinTops(skin: CliffSkin, isle: { x: number; z: number; reach: number }): SkinTops {
  const S = 0.5, r = isle.reach + 4, w = Math.ceil((2 * r) / S) + 1, x0 = isle.x - r, z0 = isle.z - r, top = new Float32Array(w * w).fill(-1e9), P = skin.pos;
  for (let k = 0, v = 0; k < P.length; k += 9, v += 12) {
    if (skin.rk[v + 2] === STONE.fringe) continue;
    const ax = (P[k] - x0) / S, az = (P[k + 2] - z0) / S, bx = (P[k + 3] - x0) / S, bz = (P[k + 5] - z0) / S, cx = (P[k + 6] - x0) / S, cz = (P[k + 8] - z0) / S, d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(d) < 1e-6) continue;
    for (let j = Math.max(0, Math.ceil(Math.min(az, bz, cz))); j <= Math.min(w - 1, Math.max(az, bz, cz)); j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= Math.min(w - 1, Math.max(ax, bx, cx)); i++) {
      const s = ((i - ax) * (cz - az) - (cx - ax) * (j - az)) / d, t = ((bx - ax) * (j - az) - (i - ax) * (bz - az)) / d;
      if (s < -0.01 || t < -0.01 || s + t > 1.01) continue;
      const y = P[k + 1] + s * (P[k + 4] - P[k + 1]) + t * (P[k + 7] - P[k + 1]), o = j * w + i;
      if (y > top[o]) top[o] = y;
    }
  }
  return { top, w, x0, z0, step: S };
}

/**
 * Lets the drawn land down behind a skin: `H` is the land's grid (n by n, `cell` metres apart, from `origin`), changed in place.
 * Wherever the skin lies over the land's own surface nothing is moved; wherever the land would stand through it, the corners
 * of that cell are let down until it does not. A corner on ground a body can walk is left where it is, so no turf sinks
 * away underfoot, and the land a body stands on is another grid and is not touched at all.
 */
export function sink(skin: CliffSkin, isle: { x: number; z: number; reach: number }, H: Float32Array, n: number, cell: number, origin: number): number {
  const { top, w, x0, z0, step: S } = skinTops(skin, isle);
  const from = H.slice();
  // which corners may go: those whose land is steep
  const free = (k: number): boolean => Math.hypot(from[k + 1] - from[k - 1], from[k + n] - from[k - n]) / (2 * cell) > 0.8 || Math.max(Math.abs(from[k + 1] - from[k]), Math.abs(from[k - 1] - from[k]), Math.abs(from[k + n] - from[k]), Math.abs(from[k - n] - from[k])) / cell > 1.1;
  const mix4 = (A: Float32Array, K: number[], W: number[]): number => A[K[0]] * W[0] + A[K[1]] * W[1] + A[K[2]] * W[2] + A[K[3]] * W[3];
  // (turn about: the land comes down behind the rock, and comes back up wherever that would open a gap beside it; the last word
  // is the gap's, for land that stands through is only the same stone again, where a gap is a hole in the world)
  for (let pass = 0; pass < 14; pass++) for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const y = top[j * w + i], u = (x0 + i * S - origin) / cell, v = (z0 + j * S - origin) / cell, a = Math.floor(u), b = Math.floor(v);
    if (a < 1 || b < 1 || a > n - 3 || b > n - 3) continue;
    const fu = u - a, fv = v - b, k = b * n + a, W = [(1 - fu) * (1 - fv), fu * (1 - fv), (1 - fu) * fv, fu * fv], K = [k, k + 1, k + n, k + n + 1];
    const was = mix4(from, K, W), is = mix4(H, K, W);
    let by = 0;
    if (y < was - 3.2) { if (was - is > 0.25 && was > -1) by = was - is - 0.25; }        // open ground (or a buried back edge): it stays
    else if (pass < 9 && is > y - 0.15) by = y - 0.15 - is;
    if (!by) continue;
    let sum = 0;
    for (let q = 0; q < 4; q++) if (free(K[q])) sum += W[q] * W[q]; else W[q] = 0;
    if (sum < 0.02) continue;
    for (let q = 0; q < 4; q++) if (W[q]) H[K[q]] = Math.min(from[K[q]], Math.max(from[K[q]] - 5, H[K[q]] + (by * W[q]) / sum));
  }
  let moved = 0;
  for (let k = 0; k < H.length; k++) if (H[k] !== from[k]) moved++;
  return moved;
}

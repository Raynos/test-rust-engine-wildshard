// Chance, noise and the mesh builder. Everything here is plain arithmetic, so it is fast and the same on every machine.
import { BufferAttribute, BufferGeometry } from 'three';

export type RGB = readonly [number, number, number];
export type P3 = readonly [number, number, number];

/** '#rrggbb' as linear light. */
export const hex = (s: string): RGB => [1, 3, 5].map((i) => { const c = parseInt(s.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as unknown as RGB;
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const sat = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const step = (a: number, b: number, x: number): number => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const blend = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const dim = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
export const dist2 = (x: number, z: number, a: number, b: number): number => Math.sqrt((x - a) * (x - a) + (z - b) * (z - b));
/** Smallest of two, with a round join `k` metres wide. */
export const soft = (a: number, b: number, k: number): number => { const h = sat(0.5 + (0.5 * (b - a)) / k); return b + (a - b) * h - k * h * (1 - h); };

/** Seeded chance; `fork` gives an independent stream, so one part never disturbs another. */
export class Rng {
  #s: number;
  readonly seed: number;
  constructor(seed: number, name = '') {
    let h = (2166136261 ^ Math.imul(seed, 2654435761)) >>> 0;
    for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (h >>> 16), 2246822507); h ^= h >>> 13;
    this.#s = this.seed = h >>> 0;
  }
  fork(name: string): Rng { return new Rng(this.seed, name); }
  next(): number {
    let t = (this.#s = (this.#s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
  int(a: number, b: number): number { return a + Math.floor(this.next() * (b - a + 1)); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(list: readonly T[]): T { return list[Math.floor(this.next() * list.length)]; }
  shuffle<T>(list: readonly T[]): T[] { const o = [...list]; for (let i = o.length - 1; i > 0; i--) { const j = this.int(0, i); [o[i], o[j]] = [o[j], o[i]]; } return o; }
}

/** Gradient noise, about -1 to 1. */
export class Noise {
  readonly p = new Uint8Array(1024);
  readonly gx = new Float64Array(256); readonly gy = new Float64Array(256); readonly gz = new Float64Array(256);
  constructor(r: Rng) {
    const list = r.shuffle(Array.from({ length: 256 }, (_, i) => i));
    for (let i = 0; i < 1024; i++) this.p[i] = list[i & 255];
    for (let i = 0; i < 256; i++) {
      let x = 0, y = 0, z = 0, l = 2;
      while (l > 1 || l < 0.05) { x = r.range(-1, 1); y = r.range(-1, 1); z = r.range(-1, 1); l = x * x + y * y + z * z; }
      l = 1.35 / Math.sqrt(l); this.gx[i] = x * l; this.gy[i] = y * l; this.gz[i] = z * l;
    }
  }
  at(x: number, z: number): number {
    const xi = Math.floor(x), zi = Math.floor(z), u = x - xi, v = z - zi, P = this.p, A = this.gx, B = this.gz;
    const i = xi & 255, j = zi & 255, a = P[P[i] + j], b = P[P[i + 1] + j], c = P[P[i] + j + 1], d = P[P[i + 1] + j + 1];
    const s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
    const n0 = A[a] * u + B[a] * v, n1 = A[b] * (u - 1) + B[b] * v, n2 = A[c] * u + B[c] * (v - 1), n3 = A[d] * (u - 1) + B[d] * (v - 1);
    return n0 + (n1 - n0) * s + (n2 - n0) * t + (n0 - n1 - n2 + n3) * s * t;
  }
  at3(x: number, y: number, z: number): number {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = x - xi, v = y - yi, w = z - zi, P = this.p, A = this.gx, B = this.gy, C = this.gz;
    const i = xi & 255, j = yi & 255, k = zi & 255, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), q = w * w * (3 - 2 * w);
    const p0 = P[i] + j, p1 = P[i + 1] + j, a = P[p0] + k, b = P[p1] + k, c = P[p0 + 1] + k, d = P[p1 + 1] + k;
    const g = (h: number, X: number, Y: number, Z: number): number => A[h] * X + B[h] * Y + C[h] * Z;
    const n0 = g(P[a], u, v, w), n1 = g(P[b], u - 1, v, w), n2 = g(P[c], u, v - 1, w), n3 = g(P[d], u - 1, v - 1, w);
    const m0 = g(P[a + 1], u, v, w - 1), m1 = g(P[b + 1], u - 1, v, w - 1), m2 = g(P[c + 1], u, v - 1, w - 1), m3 = g(P[d + 1], u - 1, v - 1, w - 1);
    const e = n0 + (n1 - n0) * s, f = n2 + (n3 - n2) * s, E = m0 + (m1 - m0) * s, F = m2 + (m3 - m2) * s, l = e + (f - e) * t, h = E + (F - E) * t;
    return l + (h - l) * q;
  }
  fbm(x: number, z: number, octaves: number): number {
    let s = 0, a = 0.55, f = 1;
    for (let i = 0; i < octaves; i++) { s += a * this.at(x * f + i * 19.7, z * f - i * 7.3); f *= 2.07; a *= 0.48; }
    return s;
  }
  fbm3(x: number, y: number, z: number, octaves: number): number {
    let s = 0, a = 0.55, f = 1;
    for (let i = 0; i < octaves; i++) { s += a * this.at3(x * f + i * 19.7, y * f + i * 3.1, z * f - i * 7.3); f *= 2.07; a *= 0.48; }
    return s;
  }
  /** Sharp crests, 0 to about 1. */
  ridge(x: number, z: number, octaves: number): number {
    let s = 0, a = 0.55, f = 1, w = 1;
    for (let i = 0; i < octaves; i++) { let n = 1 - Math.abs(this.at(x * f + i * 11.3, z * f - i * 5.9)) * 1.25; n = n < 0 ? 0 : n * n; s += a * n * w; w = n < 1 ? n : 1; f *= 2.05; a *= 0.5; }
    return s;
  }
  /** Nearest scattered point: its distance, how far the second is behind it, and the cell's own number 0 to 1. */
  cell(x: number, z: number, out: { d: number; edge: number; id: number }, jitter = 0.8): void {
    const xi = Math.floor(x), zi = Math.floor(z), P = this.p;
    let d1 = 9, d2 = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const h = P[P[(xi + i) & 255] + ((zi + j) & 255)], a = xi + i + 0.5 + (P[h + 1] / 255 - 0.5) * jitter - x, b = zi + j + 0.5 + (P[h + 57] / 255 - 0.5) * jitter - z, d = Math.sqrt(a * a + b * b);
      if (d < d1) { d2 = d1; d1 = d; id = P[h + 113]; } else if (d < d2) d2 = d;
    }
    out.d = d1; out.edge = d2 - d1; out.id = id / 255;
  }
}

const grow = <T extends Float32Array | Uint32Array>(a: T, need: number): T => { if (need <= a.length) return a; const b = new (a.constructor as new (n: number) => T)(Math.max(need, a.length * 2)); b.set(a); return b; };
export type Paint = RGB | ((x: number, y: number, z: number) => RGB);
const paintAt = (c: Paint, x: number, y: number, z: number): RGB => (typeof c === 'function' ? c(x, y, z) : c);

/**
 * A mesh under construction. Each triangle starts at a corner picked by a seeded counter and each four-sided face is cut
 * along a seeded diagonal, so that two zones' lists of corners never run the same way, even where both are only boxes.
 */
export class Geo {
  p = new Float32Array(768); c = new Float32Array(1024); t = new Float32Array(512); i = new Uint32Array(1536);
  n = 0; k = 0;
  #turn: number;
  constructor(r: Rng) { this.#turn = r.seed | 1; }
  get tris(): number { return this.k / 3; }
  #roll(): number { let t = this.#turn; t ^= t << 13; t ^= t >>> 17; t ^= t << 5; this.#turn = t; return (t >>> 3) & 0xffff; }
  v(x: number, y: number, z: number, c: RGB, u = 0, w = 0, k = 1, a = 1): number {
    const n = this.n++;
    this.p = grow(this.p, n * 3 + 3); this.c = grow(this.c, n * 4 + 4); this.t = grow(this.t, n * 2 + 2);
    this.p[n * 3] = x; this.p[n * 3 + 1] = y; this.p[n * 3 + 2] = z;
    this.c[n * 4] = c[0] * k; this.c[n * 4 + 1] = c[1] * k; this.c[n * 4 + 2] = c[2] * k; this.c[n * 4 + 3] = a;
    this.t[n * 2] = u; this.t[n * 2 + 1] = w;
    return n;
  }
  tri(a: number, b: number, c: number): void {
    this.i = grow(this.i, this.k + 3);
    const s = this.#roll() % 3, I = this.i, k = this.k;
    if (s === 0) { I[k] = a; I[k + 1] = b; I[k + 2] = c; } else if (s === 1) { I[k] = b; I[k + 1] = c; I[k + 2] = a; } else { I[k] = c; I[k + 1] = a; I[k + 2] = b; }
    this.k += 3;
  }
  /** Four corners, anticlockwise from outside. */
  quad(a: number, b: number, c: number, d: number): void {
    if (this.#roll() & 1) { this.tri(a, b, c); this.tri(a, c, d); } else { this.tri(a, b, d); this.tri(b, c, d); }
  }
  /** Four places as one flat face, with uv in metres. */
  face(a: P3, b: P3, c: P3, d: P3, col: Paint, k = 1, u0 = 0, v0 = 0): void {
    const w = Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2), h = Math.sqrt((d[0] - a[0]) ** 2 + (d[1] - a[1]) ** 2 + (d[2] - a[2]) ** 2);
    const q = (p: P3, u: number, v: number): number => this.v(p[0], p[1], p[2], paintAt(col, p[0], p[1], p[2]), u0 + u, v0 + v, k);
    this.quad(q(a, 0, 0), q(b, w, 0), q(c, w, h), q(d, 0, h));
  }
  /** A box standing on y, turned by `yaw`. `taper` narrows the top. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, col: Paint, yaw = 0, o: { taper?: number; top?: Paint; bottom?: boolean; noTop?: boolean } = {}): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), k = 1 - (o.taper ?? 0), at = (u: number, v: number, up: number): P3 => { const m = up ? k : 1, a = (u * w * m) / 2, b = (v * d * m) / 2; return [x + a * c + b * s, y + (up ? h : 0), z - a * s + b * c]; };
    const [a, b, e, f] = [at(-1, 1, 0), at(1, 1, 0), at(1, -1, 0), at(-1, -1, 0)], [A, B, E, F] = [at(-1, 1, 1), at(1, 1, 1), at(1, -1, 1), at(-1, -1, 1)];
    this.face(a, b, B, A, col, 1, 0, y); this.face(b, e, E, B, col, 0.97, w, y); this.face(e, f, F, E, col, 1, w + d, y); this.face(f, a, A, F, col, 0.97, 2 * w + d, y);
    if (!o.noTop) this.face(A, B, E, F, o.top ?? col);
    if (o.bottom) this.face(f, e, b, a, col, 0.6);
  }
  /** A round shape turned about an upright line: `profile` is [radius, height] from the bottom up. */
  lathe(x: number, y: number, z: number, profile: readonly (readonly [number, number])[], sides: number, col: Paint, o: { wobble?: Noise; amount?: number; phase?: number; flat?: boolean } = {}): void {
    const rows: number[] = [];
    let up = 0;
    profile.forEach(([r, h], j) => {
      if (j) up += Math.sqrt((r - profile[j - 1][0]) ** 2 + (h - profile[j - 1][1]) ** 2);
      rows.push(this.n);
      for (let i = 0; i <= sides; i++) {
        const a = ((i % sides) / sides) * Math.PI * 2 + (o.phase ?? 0), cx = Math.cos(a), cz = Math.sin(a), q = o.wobble ? r * (1 + (o.amount ?? 0.1) * o.wobble.at3(cx * 1.7 + x, (y + h) * 0.4, cz * 1.7 + z)) : r;
        this.v(x + cx * q, y + h, z + cz * q, paintAt(col, x + cx * q, y + h, z + cz * q), (i / sides) * Math.PI * 2 * Math.max(r, 0.5), y + up);
      }
    });
    for (let j = 1; j < rows.length; j++) for (let i = 0; i < sides; i++) {
      const a = rows[j - 1] + i, b = rows[j] + i;
      if (profile[j][0] === 0) this.tri(a + 1, a, b); else if (profile[j - 1][0] === 0) this.tri(a, b, b + 1); else this.quad(a + 1, a, b, b + 1);
    }
  }
  /** A round bar along a line of points. */
  tube(line: readonly P3[], radius: (t: number) => number, sides: number, col: Paint, closed = false): void {
    const m = line.length; let last = -1, along = 0;
    let nx = 0.31, ny = 0.2, nz = 0.93;
    for (let j = 0; j < m; j++) {
      const a = line[closed ? (j + m - 1) % m : Math.max(0, j - 1)], b = line[closed ? (j + 1) % m : Math.min(m - 1, j + 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; dx /= l; dy /= l; dz /= l;
      const e = nx * dx + ny * dy + nz * dz; nx -= e * dx; ny -= e * dy; nz -= e * dz;
      let q = Math.sqrt(nx * nx + ny * ny + nz * nz); if (q < 1e-3) { nx = dy; ny = -dx; nz = 0.01; q = Math.sqrt(nx * nx + ny * ny + nz * nz); } nx /= q; ny /= q; nz /= q;
      const bx = dy * nz - dz * ny, by = dz * nx - dx * nz, bz = dx * ny - dy * nx, r = radius(m > 1 ? j / (m - 1) : 0), first = this.n;
      if (j) along += Math.sqrt((line[j][0] - line[j - 1][0]) ** 2 + (line[j][1] - line[j - 1][1]) ** 2 + (line[j][2] - line[j - 1][2]) ** 2);
      for (let i = 0; i <= sides; i++) { const t = ((i % sides) / sides) * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r, x = line[j][0] + nx * c + bx * s, y = line[j][1] + ny * c + by * s, z = line[j][2] + nz * c + bz * s; this.v(x, y, z, paintAt(col, x, y, z), (i / sides) * 6.283 * Math.max(r, 0.2), along); }
      if (last >= 0) for (let i = 0; i < sides; i++) this.quad(last + i, last + i + 1, first + i + 1, first + i);
      last = first;
    }
  }
  /** A lump: a ball pushed in and out by noise. */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, rings: number, noise: Noise, rough: number, freq: number, col: (x: number, y: number, z: number, up: number) => RGB): void {
    const sides = Math.max(5, Math.round(rings * 1.7)), rows: number[] = [], off = this.#roll() * 0.013;
    for (let j = 0; j <= rings; j++) {
      const a = (j / rings) * Math.PI, sy = -Math.cos(a), sr = Math.sin(a); rows.push(this.n);
      for (let i = 0; i <= sides; i++) {
        const b = ((((i % sides) + (j & 1) * 0.5) / sides) * Math.PI * 2), ux = Math.cos(b) * sr, uz = Math.sin(b) * sr, k = 1 + rough * noise.fbm3(ux * freq + off, sy * freq + off * 1.7, uz * freq - off, 2), X = x + ux * rx * k, Y = y + sy * ry * k, Z = z + uz * rz * k;
        this.v(X, Y, Z, col(X, Y, Z, sy), (i / sides) * 6.283 * rx, (j / rings) * 3.14 * ry);
      }
    }
    for (let j = 1; j <= rings; j++) for (let i = 0; i < sides; i++) { const a = rows[j - 1] + i, b = rows[j] + i; if (j === rings) this.tri(a + 1, a, b); else if (j === 1) this.tri(a, b, b + 1); else this.quad(a + 1, a, b, b + 1); }
  }
  /** A flat shape with walls, from corners given anticlockwise seen from above (x right, z down the page). */
  plate(ring: readonly (readonly [number, number])[], y0: number, y1: number, side: Paint, top: Paint, under = true): void {
    let cx = 0, cz = 0; for (const [x, z] of ring) { cx += x / ring.length; cz += z / ring.length; }
    const cap = (y: number, up: boolean, col: Paint, k: number): void => {
      const mid = this.v(cx, y, cz, paintAt(col, cx, y, cz), cx, cz, k), first = this.n;
      for (const [x, z] of ring) this.v(x, y, z, paintAt(col, x, y, z), x, z, k);
      for (let i = 0; i < ring.length; i++) { const a = first + i, b = first + ((i + 1) % ring.length); if (up) this.tri(mid, a, b); else this.tri(mid, b, a); }
    };
    cap(y1, true, top, 1); if (under) cap(y0, false, side, 0.7);
    let along = 0;
    for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; this.face([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], side, 1, along, y0); along += dist2(a[0], a[1], b[0], b[1]); }
  }
  /** Copies another mesh in, turned and scaled. */
  add(g: Geo, x: number, y: number, z: number, scale = 1, yaw = 0): void {
    const c = Math.cos(yaw) * scale, s = Math.sin(yaw) * scale, base = this.n;
    this.p = grow(this.p, (base + g.n) * 3); this.c = grow(this.c, (base + g.n) * 4); this.t = grow(this.t, (base + g.n) * 2);
    for (let i = 0; i < g.n; i++) { const a = g.p[i * 3], b = g.p[i * 3 + 2]; this.p[(base + i) * 3] = x + a * c + b * s; this.p[(base + i) * 3 + 1] = y + g.p[i * 3 + 1] * scale; this.p[(base + i) * 3 + 2] = z - a * s + b * c; }
    this.c.set(g.c.subarray(0, g.n * 4), base * 4); this.t.set(g.t.subarray(0, g.n * 2), base * 2); this.n += g.n;
    for (let i = 0; i < g.k; i += 3) this.tri(base + g.i[i], base + g.i[i + 1], base + g.i[i + 2]);
  }
  /** `flat`: without places on a picture, for shaders that go by where they are in the world. */
  geometry(flat = false): BufferGeometry {
    const { p, i: I } = this, N = new Float32Array(this.n * 3);
    for (let t = 0; t < this.k; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z;
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.sqrt(N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2]); if (l > 1e-12) { N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } else N[i + 1] = 1; }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(p.slice(0, this.n * 3), 3)); g.setAttribute('normal', new BufferAttribute(N, 3));
    g.setAttribute('color', new BufferAttribute(this.c.slice(0, this.n * 4), 4)); if (!flat) g.setAttribute('uv', new BufferAttribute(this.t.slice(0, this.n * 2), 2));
    g.setIndex(new BufferAttribute(I.slice(0, this.k), 1));
    return g;
  }
}

export type GroundPaint = (x: number, y: number, z: number, up: number) => RGB;
/** Land from a height for each place: uneven points, faces cut along the better diagonal, and a wall down at the border. */
export function terrain(r: Rng, height: (x: number, z: number) => number, paint: GroundPaint, o: { spacing: number; half?: number; skirt?: number; keep?: (x: number, z: number, y: number) => boolean; alpha?: (x: number, z: number, y: number) => number; still?: boolean }): Geo {
  const half = o.half ?? 250, n = Math.max(4, Math.round((half * 2) / o.spacing)), h = (half * 2) / n, g = new Geo(r), W = n + 1;
  const X = new Float32Array(W * W), Y = new Float32Array(W * W), Z = new Float32Array(W * W);
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const inX = i > 0 && i < n, inZ = j > 0 && j < n, at = j * W + i, x = -half + i * h + (inX ? r.range(-0.3, 0.3) * h : 0), z = -half + j * h + (inZ ? r.range(-0.3, 0.3) * h : 0);
    X[at] = x; Z[at] = z; Y[at] = height(x, z);
  }
  const place = new Int32Array(W * W).fill(-1);
  const point = (at: number): number => {
    if (place[at] >= 0) return place[at];
    const i = at % W, j = (at - i) / W, a = at + (i < n ? 1 : 0), b = at - (i > 0 ? 1 : 0), c = at + (j < n ? W : 0), d = at - (j > 0 ? W : 0);
    const sx = (Y[a] - Y[b]) / (X[a] - X[b]), sz = (Y[c] - Y[d]) / (Z[c] - Z[d]), up = 1 / Math.sqrt(1 + sx * sx + sz * sz);
    return (place[at] = g.v(X[at], Y[at], Z[at], paint(X[at], Y[at], Z[at], up), X[at], Z[at], 1, o.alpha ? o.alpha(X[at], Z[at], Y[at]) : 1));
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * W + i, b = a + 1, c = a + W + 1, d = a + W;
    if (o.keep && !(o.keep(X[a], Z[a], Y[a]) || o.keep(X[b], Z[b], Y[b]) || o.keep(X[c], Z[c], Y[c]) || o.keep(X[d], Z[d], Y[d]))) continue;
    const A = point(a), B = point(b), C = point(c), D = point(d);
    if (Math.abs(Y[a] - Y[c]) < Math.abs(Y[b] - Y[d])) { g.tri(A, D, C); g.tri(A, C, B); } else { g.tri(A, D, B); g.tri(B, D, C); }
  }
  if (o.skirt !== undefined) {
    const wall = (from: number, by: number, count: number): void => {
      let last: [number, number] | null = null;
      for (let q = 0; q <= count; q++) {
        const at = from + by * q, low = Math.min(o.skirt!, Y[at] - 2), col = paint(X[at], Y[at] - 3, Z[at], 0.1), a = g.v(X[at], Y[at], Z[at], col, X[at] + Z[at], Y[at]), b = g.v(X[at], low, Z[at], col, X[at] + Z[at], low, 0.6);
        if (last) g.quad(last[1], b, a, last[0]);
        last = [a, b];
      }
    };
    wall(n * W, 1, n); wall(n * W + n, -W, n); wall(n, -1, n); wall(0, W, n);
  }
  return g;
}

/**
 * The surface where `solid` is zero, for shapes a height can't hold: arches, caves, floating land. Above zero is rock.
 * `solid` should change by at most about `steep` for each metre; blocks that cannot hold a surface are skipped.
 */
export function carve(r: Rng, solid: (x: number, y: number, z: number) => number, box: readonly [number, number, number, number, number, number], cell: number, paint: GroundPaint, steep = 1.6, open = false): Geo {
  const [x0, y0, z0] = box, B = 4, nx = Math.ceil((box[3] - x0) / cell / B) * B, ny = Math.ceil((box[4] - y0) / cell / B) * B, nz = Math.ceil((box[5] - z0) / cell / B) * B, sx = nx + 1, sy = ny + 1;
  const f = new Float32Array(sx * sy * (nz + 1)).fill(NaN), live: number[] = [], reach = ((B * cell) / 2) * 1.74 * steep, at = (i: number, j: number, k: number): number => (k * sy + j) * sx + i;
  const read = (i: number, j: number, k: number): void => {
    const q = at(i, j, k); if (f[q] === f[q]) return;
    // the rim of the box counts as air, so the surface always closes; a hollow seen from inside is left `open`
    f[q] = !open && (i === 0 || j === 0 || k === 0 || i === nx || j === ny || k === nz) ? Math.min(-0.01 * cell, solid(x0 + i * cell, y0 + j * cell, z0 + k * cell)) : solid(x0 + i * cell, y0 + j * cell, z0 + k * cell);
  };
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const rim = !open && (i === 0 || j === 0 || k === 0 || i + B === nx || j + B === ny || k + B === nz), mid = solid(x0 + (i + 2) * cell, y0 + (j + 2) * cell, z0 + (k + 2) * cell);
    if (rim ? mid < -reach : Math.abs(mid) > reach) continue;
    live.push(i, j, k);
    for (let c = 0; c <= B; c++) for (let b = 0; b <= B; b++) for (let a = 0; a <= B; a++) read(i + a, j + b, k + c);
  }
  const g = new Geo(r), point = new Map<number, number>(), gx = new Float64Array(8);
  const vertex = (i: number, j: number, k: number): number => {
    const key = at(i, j, k); let v = point.get(key); if (v !== undefined) return v;
    let n = 0, X = 0, Y = 0, Z = 0;
    for (let c = 0; c < 8; c++) { const a = i + (c & 1), b = j + ((c >> 1) & 1), d = k + (c >> 2); read(a, b, d); gx[c] = f[at(a, b, d)]; }
    for (let e = 0; e < 3; e++) for (let c = 0; c < 8; c++) {
      if (c & (1 << e)) continue; const a = gx[c], b = gx[c | (1 << e)];
      if (a > 0 === b > 0) continue; const t = a / (a - b); n++;
      X += (c & 1) + (e === 0 ? t : 0); Y += ((c >> 1) & 1) + (e === 1 ? t : 0); Z += (c >> 2) + (e === 2 ? t : 0);
    }
    if (!n) n = 1;
    // how fast the rock thins out in each direction gives the way the surface faces
    const dx = gx[0] + gx[2] + gx[4] + gx[6] - gx[1] - gx[3] - gx[5] - gx[7], dy = gx[0] + gx[1] + gx[4] + gx[5] - gx[2] - gx[3] - gx[6] - gx[7], dz = gx[0] + gx[1] + gx[2] + gx[3] - gx[4] - gx[5] - gx[6] - gx[7], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const px = x0 + (i + X / n) * cell, py = y0 + (j + Y / n) * cell, pz = z0 + (k + Z / n) * cell;
    v = g.v(px, py, pz, paint(px, py, pz, dy / l), px, pz); point.set(key, v); return v;
  };
  for (let q = 0; q < live.length; q += 3) for (let c = 0; c < B; c++) for (let b = 0; b < B; b++) for (let a = 0; a < B; a++) {
    const i = live[q] + a, j = live[q + 1] + b, k = live[q + 2] + c, here = f[at(i, j, k)] > 0;
    if (j > 0 && k > 0 && f[at(i + 1, j, k)] > 0 !== here) { const A = vertex(i, j - 1, k - 1), C = vertex(i, j, k - 1), D = vertex(i, j, k), E = vertex(i, j - 1, k); if (here) g.quad(A, C, D, E); else g.quad(E, D, C, A); }
    if (i > 0 && k > 0 && f[at(i, j + 1, k)] > 0 !== here) { const A = vertex(i - 1, j, k - 1), C = vertex(i - 1, j, k), D = vertex(i, j, k), E = vertex(i, j, k - 1); if (here) g.quad(A, C, D, E); else g.quad(E, D, C, A); }
    if (i > 0 && j > 0 && f[at(i, j, k + 1)] > 0 !== here) { const A = vertex(i - 1, j - 1, k), C = vertex(i, j - 1, k), D = vertex(i, j, k), E = vertex(i - 1, j, k); if (here) g.quad(A, C, D, E); else g.quad(E, D, C, A); }
  }
  return g;
}

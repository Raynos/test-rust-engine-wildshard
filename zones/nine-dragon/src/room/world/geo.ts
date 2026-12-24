// The builder every street, house and prop draws through. The original merged all it was given into big
// meshes, so 50,000 equal lanterns became 50,000 lots of triangles. This one keeps the same calls and adds
// `place`: a shape built once and stood in many spots. It also stores, on every face, how far each point is
// from the face's edges (in `uv`), so the surface shaders can draw the ink lines themselves.
import * as THREE from 'three';
import { far } from '@engine2/sdk';

export type RGB = readonly [number, number, number];

export interface BoxOpts {
  rotY?: number;
  id?: number;
  /** glow, flicker, special look, sway */
  params?: readonly [number, number, number, number];
  /** darken the bottom of the box by this fraction (ink pooling) */
  grad?: number;
  /** world y that v=0 maps to on side faces (keeps window rows aligned) */
  v0?: number;
  /** u offset for side faces */
  u0?: number;
  /** skip faces: bitmask 1:+x 2:-x 4:+z 8:-z 16:+y 32:-y */
  skip?: number;
  /** override top colour */
  top?: RGB;
  /** whether it is only drawn near by; without this its size decides */
  near?: boolean;
}
/** NINE_DRAGON_ALL_FACES=1 puts back every face left out below, to check that none of them is missed. */
const ALL = !!process.env.NINE_DRAGON_ALL_FACES;
/** Faces of a box nobody can see, to leave out. */
export const HIDE = ALL ? { right: 0, left: 0, front: 0, back: 0, top: 0, bottom: 0 } : { right: 1, left: 2, front: 4, back: 8, top: 16, bottom: 32 };

const ZERO4 = [0, 0, 0, 0] as const;
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
/** In `uv.x`: 0 to 1 is the way across a face; 2 + radius says "round, so draw its outline instead". */
const ROUND = 2;

/** Points and triangles of one material. */
class Bucket {
  pos: number[] = []; nrm: number[] = []; col: number[] = []; uv: number[] = []; fx: number[] = []; idx: number[] = [];
  readonly fxSize: number;
  constructor(kind: string) { this.fxSize = kind.startsWith('facade') ? 4 : 2; }
  get count(): number { return this.pos.length / 3; }
  tri3(a: number, b: number, c: number) { this.idx.push(a, b, c); }
}

/** A shape built once, by material. */
export interface Shape { buckets: Map<string, Bucket>; geometries?: { kind: string; side: Bucket; geo: THREE.BufferGeometry; under: boolean }[] }
interface Copies { shape: Shape; m: number[]; tint: number[] }
export interface Spot { x: number; y: number; z: number; rot?: number; sx?: number; sy?: number; sz?: number }

/** Every shape used more than once, shared by all levels. */
const SHAPES = new Map<string, Shape>();
export const shapeCount = (): number => SHAPES.size;

const quat = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), where = new THREE.Vector3(), size = new THREE.Vector3(), nm = new THREE.Matrix3(), tmp = new THREE.Vector3(), m4 = new THREE.Matrix4();
export function spotMatrix(s: Spot, out = new THREE.Matrix4()): THREE.Matrix4 {
  return out.compose(where.set(s.x, s.y, s.z), quat.setFromAxisAngle(up, s.rot ?? 0), size.set(s.sx ?? 1, s.sy ?? 1, s.sz ?? 1));
}

export class GeoBuilder {
  public chunk: number;
  private buckets = new Map<string, Bucket>();
  private copies = new Map<string, Copies>();
  /** Building one shape: everything placed inside is baked in, so a street lamp is one thing with its lanterns. */
  private single = false;
  /** While true nothing is kept, but all dice are thrown: what follows comes out the same with or without it. */
  muted = false;
  /** A level nobody outside can see: all but its floors and sky is only drawn near by. */
  hidden = false;
  /** The level under the open sky: its houses stand against it, and stay longer. */
  skyline = false;
  /** How far off what is being built is drawn. The outermost call decides: a box is made of quads. */
  private reach: Reach | undefined;
  constructor(chunk = 125) { this.chunk = chunk; }

  /** The original's edge finder compared these numbers. Lines come from `uv` now, so any number will do. */
  nextId(): number { return 0; }

  private bucket(kind: string, x: number, z: number): Bucket {
    if (this.muted) return new Bucket(kind);
    const reach = this.hidden ? NEAR : this.reach === 'always' ? '' : kind.startsWith('ground') || this.reach === 'stay' ? STAY : this.reach === 'near' ? NEAR : MID;
    // A zone has room for 1,600 models, so only what holds most of the triangles is cut up finely.
    // A block that leaves early must fit one group of the cook at its last step, so the hidden levels' solid ones are cut too:
    // in cells of twice the side they held 40,000 triangles each. Neon there is hundreds of loose boxes, which don't get simpler.
    const cell = kind === 'solid' || (kind === 'facade' && !this.hidden) || (kind === 'neon' && this.hidden) ? this.chunk : this.chunk * 2;
    const key = this.chunk > 0 && !this.single ? !reach ? `${kind}|all` : `${kind}|${Math.floor(x / cell)}|${Math.floor(z / cell)}${reach}` : kind;
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = new Bucket(kind)));
    return b;
  }
  private judge(near: boolean, build: () => void): void { this.reach = near ? 'near' : 'mid'; build(); this.reach = undefined; }
  /** What is built in here is drawn until the whole city is a few blocks in the mist. */
  stay(build: () => void): void { this.reach = 'stay'; build(); this.reach = undefined; }
  /** What is built in here is drawn from everywhere: the few shapes the city is from kilometres off. */
  always(build: () => void): void { this.reach = 'always'; build(); this.reach = undefined; }
  /** Water, stone and paving differ by fixed numbers, so they are materials of their own. */
  private kindOf(kind: string, params: readonly number[]): string { return kind === 'ground' ? `ground#${params[0]},${params[1]},${params[2]}` : kind; }

  private point(b: Bucket, x: number, y: number, z: number, nx: number, ny: number, nz: number, c: RGB, params: readonly number[], u: number, v: number, eu = u, ev = v): number {
    const i = b.count;
    b.pos.push(x, y, z); b.nrm.push(nx, ny, nz); b.uv.push(u, v);
    b.col.push(Math.min(1, c[0]), Math.min(1, c[1]), Math.min(1, c[2]), b.fxSize === 4 ? 1 : params[2] > 0.5 ? -1 : params[0]);
    if (b.fxSize === 4) b.fx.push(eu, ev, params[0], params[1]); else b.fx.push(params[1], params[3]);
    return i;
  }

  /** Raw quad, CCW when seen from the normal side. `lines` says which edges get ink: across u, across v. */
  quad(
    kind: string,
    p0: readonly number[], p1: readonly number[], p2: readonly number[], p3: readonly number[],
    c: RGB, _id: number,
    uv: readonly number[] = [0, 0, 1, 0, 1, 1, 0, 1],
    params: readonly number[] = ZERO4,
    cTop?: RGB,
    lines: readonly [boolean, boolean] = [true, true],
  ): void {
    if (this.reach === undefined && kind === 'sign' && Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) * Math.hypot(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]) >= BIG_SIGN) return this.stay(() => this.quad(kind, p0, p1, p2, p3, c, _id, uv, params, cTop, lines));
    if (this.reach === undefined) return this.judge(Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) * Math.hypot(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]) < (kind === 'sign' ? SMALL_SIGN : SMALL_FACE), () => this.quad(kind, p0, p1, p2, p3, c, _id, uv, params, cTop, lines));
    const b = this.bucket(this.kindOf(kind, params), (p0[0] + p2[0]) * 0.5, (p0[2] + p2[2]) * 0.5);
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const own = kind.startsWith('sign') || kind.startsWith('facade'), ps = [p0, p1, p2, p3], base = b.count;
    for (let i = 0; i < 4; i++) {
      const eu = lines[0] ? CORNERS[i][0] : 0.5, ev = lines[1] ? CORNERS[i][1] : 0.5;
      this.point(b, ps[i][0], ps[i][1], ps[i][2], nx, ny, nz, cTop && i >= 2 ? cTop : c, params, own ? uv[i * 2] : eu, own ? uv[i * 2 + 1] : ev, eu, ev);
    }
    b.tri3(base, base + 1, base + 2);
    b.tri3(base, base + 2, base + 3);
  }

  /** axis-aligned (optionally Y-rotated) box centred at cx,cy,cz with full sizes sx,sy,sz */
  box(kind: string, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, c: RGB, o: BoxOpts = {}): void {
    if (this.reach === undefined) return this.judge(o.near ?? thin(kind, sx, sy, sz), () => this.box(kind, cx, cy, cz, sx, sy, sz, c, o));
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const rot = o.rotY ?? 0;
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const P = (lx: number, ly: number, lz: number) => [cx + lx * cs + lz * sn, cy + ly, cz - lx * sn + lz * cs];
    const g = o.grad ?? 0;
    const cb: RGB = g ? [c[0] * (1 - g), c[1] * (1 - g), c[2] * (1 - g)] : c;
    const prm = o.params ?? ZERO4;
    const v0 = (o.v0 ?? cy - hy);
    const va = cy - hy - v0, vb = cy + hy - v0;
    const u0 = o.u0 ?? 0;
    const skip = o.skip ?? 0;
    // side faces: u runs around the perimeter so facades tile continuously
    if (!(skip & 4)) this.quad(kind, P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz), cb, 0, [u0, va, u0 + sx, va, u0 + sx, vb, u0, vb], prm, c);
    if (!(skip & 1)) this.quad(kind, P(hx, -hy, hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(hx, hy, hz), cb, 0, [u0 + sx, va, u0 + sx + sz, va, u0 + sx + sz, vb, u0 + sx, vb], prm, c);
    if (!(skip & 8)) this.quad(kind, P(hx, -hy, -hz), P(-hx, -hy, -hz), P(-hx, hy, -hz), P(hx, hy, -hz), cb, 0, [u0 + sx + sz, va, u0 + 2 * sx + sz, va, u0 + 2 * sx + sz, vb, u0 + sx + sz, vb], prm, c);
    if (!(skip & 2)) this.quad(kind, P(-hx, -hy, -hz), P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz), cb, 0, [u0 + 2 * sx + sz, va, u0 + 2 * sx + 2 * sz, va, u0 + 2 * sx + 2 * sz, vb, u0 + 2 * sx + sz, vb], prm, c);
    const ct = o.top ?? c;
    if (!(skip & 16)) this.quad(kind, P(-hx, hy, hz), P(hx, hy, hz), P(hx, hy, -hz), P(-hx, hy, -hz), ct, 0, [0, 0, sx, 0, sx, sz, 0, sz], prm);
    if (!(skip & 32)) this.quad(kind, P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz), cb, 0, [0, 0, sx, 0, sx, sz, 0, sz], prm);
  }

  /**
   * A wall for the far city, just behind the exact one, which is only drawn near by. It has the light of all the lit
   * things in front of it: `light` is their colour times their power, averaged over the wall. `side` is a face to draw.
   */
  farWall(side: number, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, c: RGB, light: RGB): void {
    if (this.hidden) return;
    const bright = (v: RGB): number => v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11, p = bright(light) / bright(c), lit = p > 0.02;
    this.box('solid', cx, cy, cz, sx - 0.12, sy, sz - 0.12, lit ? mul(light, 1 / p) : c, { skip: 63 ^ side, near: false, params: [lit ? p : 0, 0, 0, 0] });
  }

  /** One bright face for the far city, inside the body of an exact lamp, screen or shop that is only drawn near by. */
  farLight(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, c: RGB, power: number): void {
    if (this.hidden) return;
    const a = (w / 2) * nz, b = (-w / 2) * nx, y0 = y - h / 2, y1 = y + h / 2;
    this.judge(false, () => this.quad('solid', [x - a, y0, z - b], [x + a, y0, z + b], [x + a, y1, z + b], [x - a, y1, z - b], c, 0, undefined, [power, 0, 0, 0]));
  }

  /** a beam of rectangular section between two points (cables, rails, pipes, stair stringers). `ends` 0 leaves out its two ends. */
  beam(kind: string, a: readonly number[], b: readonly number[], w: number, h: number, c: RGB, _id?: number, params: readonly number[] = ZERO4, ends = ALL || Math.max(w, h) > 0.2): void {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    if (this.reach === undefined) return this.judge(thin(kind, len, w, h), () => this.beam(kind, a, b, w, h, c, _id, params, ends));
    const ax = dx / len, ay = dy / len, az = dz / len;
    // side vector: horizontal perpendicular (or x if vertical)
    let sx = -az, sz = ax;
    const sl = Math.hypot(sx, sz);
    if (sl < 1e-4) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; }
    // up = axis x side
    const ux = ay * sz, uy = az * sx - ax * sz, uz = -ay * sx;
    const hw = w / 2, hh = h / 2;
    const C = (p: readonly number[], s: number, u: number) => [p[0] + sx * s * hw + ux * u * hh, p[1] + uy * u * hh, p[2] + sz * s * hw + uz * u * hh];
    const a00 = C(a, -1, -1), a10 = C(a, 1, -1), a11 = C(a, 1, 1), a01 = C(a, -1, 1);
    const b00 = C(b, -1, -1), b10 = C(b, 1, -1), b11 = C(b, 1, 1), b01 = C(b, -1, 1);
    const l = [ends, true] as const;
    this.quad(kind, a01, b01, b11, a11, c, 0, undefined, params, undefined, l); // top
    this.quad(kind, a10, b10, b00, a00, c, 0, undefined, params, undefined, l); // bottom
    this.quad(kind, a11, b11, b10, a10, c, 0, undefined, params, undefined, l); // +side
    this.quad(kind, a00, b00, b01, a01, c, 0, undefined, params, undefined, l); // -side
    if (!ends) return;
    this.quad(kind, a00, a01, a11, a10, c, 0, undefined, params); // cap a
    this.quad(kind, b10, b11, b01, b00, c, 0, undefined, params); // cap b
  }

  /** vertical prism / cone frustum. y0 bottom. r0 bottom radius, r1 top radius. */
  cyl(kindIn: string, cx: number, y0: number, cz: number, r0: number, r1: number, h: number, sides: number, c: RGB, o: { id?: number; params?: readonly number[]; caps?: boolean | 'top' | 'bottom'; rot?: number; cTop?: RGB; smooth?: boolean } = {}): void {
    if (this.reach === undefined) return this.judge(thin(kindIn, 2 * Math.max(r0, r1), h, 2 * Math.max(r0, r1)), () => this.cyl(kindIn, cx, y0, cz, r0, r1, h, sides, c, o));
    const prm = o.params ?? ZERO4, kind = this.kindOf(kindIn, prm);
    const b = this.bucket(kind, cx, cz);
    const rot = o.rot ?? 0;
    const cT = o.cTop ?? c;
    const slope = (r0 - r1) / h;
    const smooth = o.smooth ?? sides >= 8;
    const caps = o.caps ?? true, round = ROUND + Math.max(r0, r1);
    for (let i = 0; i < sides; i++) {
      const a0 = rot + (i / sides) * Math.PI * 2, a1 = rot + ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const base = b.count;
      const pts = [
        [cx + c0 * r0, y0, cz + s0 * r0], [cx + c1 * r0, y0, cz + s1 * r0],
        [cx + c1 * r1, y0 + h, cz + s1 * r1], [cx + c0 * r1, y0 + h, cz + s0 * r1],
      ];
      const am = (a0 + a1) / 2, cm = Math.cos(am), sm = Math.sin(am);
      const ns = smooth ? [[c0, s0], [c1, s1], [c1, s1], [c0, s0]] : [[cm, sm], [cm, sm], [cm, sm], [cm, sm]];
      const nl = Math.hypot(1, slope);
      for (let k = 0; k < 4; k++) this.point(b, pts[k][0], pts[k][1], pts[k][2], ns[k][0] / nl, slope / nl, ns[k][1] / nl, k >= 2 ? cT : c, prm, smooth ? round : k === 0 || k === 3 ? 0 : 1, k >= 2 ? 1 : 0);
      // winding: outward
      b.tri3(base, base + 2, base + 1);
      b.tri3(base, base + 3, base + 2);
      if ((caps === true || caps === 'top') && r1 > 0.001) this.tri(b, [cx, y0 + h, cz], pts[2], pts[3], [0, 1, 0], cT, prm, true);
      if ((caps === true || caps === 'bottom') && r0 > 0.001) this.tri(b, [cx, y0, cz], pts[0], pts[1], [0, -1, 0], c, prm, true);
    }
  }

  /** `fan`: a slice of a round lid, whose only edge is the far one. */
  private tri(b: Bucket, p0: readonly number[], p1: readonly number[], p2: readonly number[], n: readonly number[], c: RGB, prm: readonly number[], fan = false) {
    const base = b.count;
    [p0, p1, p2].forEach((p, i) => this.point(b, p[0], p[1], p[2], n[0], n[1], n[2], c, prm, 0.5, fan && i > 0 ? 1 : 0.5));
    b.tri3(base, base + 1, base + 2);
  }

  /** ellipsoid blob with smooth normals (foliage, lantern bodies, stone balls) */
  ball(kindIn: string, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, c: RGB, o: { id?: number; params?: readonly number[]; seg?: number; rings?: number; cTop?: RGB; jitter?: number } = {}): void {
    if (this.reach === undefined) return this.judge(thin(kindIn, 2 * rx, 2 * ry, 2 * rz), () => this.ball(kindIn, cx, cy, cz, rx, ry, rz, c, o));
    const seg = o.seg ?? 7, rings = o.rings ?? 4;
    const prm = o.params ?? ZERO4;
    const b = this.bucket(this.kindOf(kindIn, prm), cx, cz);
    const base = b.count;
    const cT = o.cTop ?? c;
    const jit = o.jitter ?? 0, round = ROUND + Math.min(rx, ry, rz);
    for (let j = 0; j <= rings; j++) {
      const ph = (j / rings) * Math.PI;
      const sy = Math.cos(ph), sr = Math.sin(ph);
      for (let i = 0; i <= seg; i++) {
        const th = (i / seg) * Math.PI * 2;
        const nx = Math.cos(th) * sr, nz = Math.sin(th) * sr;
        const k = jit ? 1 + jit * Math.sin((i % seg) * 12.9898 + j * 78.233 + cx * 3.1 + cz * 1.7) : 1;
        const t = sy * 0.5 + 0.5, nl = Math.hypot(nx / rx, sy / ry, nz / rz);
        this.point(b, cx + nx * rx * k, cy + sy * ry * k, cz + nz * rz * k, nx / rx / nl, sy / ry / nl, nz / rz / nl, mix3(c, cT, t), prm, round, 0.5);
      }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const a = base + j * (seg + 1) + i, bb = a + 1, cc = a + seg + 1, dd = cc + 1;
      if (j > 0) b.tri3(a, bb, cc);
      if (j < rings - 1) b.tri3(bb, dd, cc);
    }
  }

  /** free triangle with explicit normal */
  triangle(kind: string, p0: readonly number[], p1: readonly number[], p2: readonly number[], c: RGB, _id?: number, params: readonly number[] = ZERO4) {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    this.tri(this.bucket(this.kindOf(kind, params), p0[0], p0[2]), p0, p1, p2, [nx / nl, ny / nl, nz / nl], c, params);
  }

  /**
   * Chinese hip roof with a concave slope and upturned corners.
   * Footprint w x d (including overhang) centred on cx,cz; eave height y; rise h.
   * Roofs of about one height and bend are one shape, stretched to fit: the original built each from nothing.
   */
  roof(cx: number, y: number, cz: number, w: number, d: number, h: number, c: RGB, o: { rotY?: number; lift?: number; ridge?: number; seg?: number; edge?: RGB; id?: number } = {}) {
    const lift = o.lift ?? Math.min(w, d) * 0.09, long = w >= d, a = Math.max(w, d), b = Math.min(w, d), seg = o.seg ?? 5;
    const ridge = o.ridge === undefined ? ridgeOf(w, d) : Math.round(o.ridge * 10) / 10, bend = Math.round((lift / h) * 10) / 10;
    // Thin roofs keep their own height, or their eaves would be squashed with them.
    const H = h < 0.8 ? h : Math.max(1, Math.round(h));
    // A copy's tint has only 256 steps, too few for tiles this dark: the shape holds the colour and the tint only dims it.
    const most = Math.max(c[0], c[1], c[2], 1e-3), full = 2 ** Math.ceil(Math.log2(most)), k = most / full, base = mul(c, 1 / k);
    const spot = { x: cx, y, z: cz, rot: (o.rotY ?? 0) + (long ? 0 : Math.PI / 2), sx: a / 10, sy: h / H, sz: b / 10 };
    this.place(`roof|${ridge}|${bend}|${seg}|${H}|${hue(base)}`, spot, (g) => g.roofShape(H, bend * H, ridge, seg, base), [k, k, k]);
    if (!this.hidden && !this.single && !this.muted) {
      const g = new GeoBuilder(0);
      g.single = true;
      g.farRoof(H, bend * H, ridge, base);
      this.bake({ buckets: g.buckets }, spotMatrix(spot), [k, k, k]);
    }
  }
  /**
   * The same roof for the far city, in 22 triangles: its eaves with their upturned corners, a fold half way up and the
   * ridge. It lies just below the exact one, which is only drawn near by.
   */
  private farRoof(h: number, lift: number, ridge: number, c: RGB): void {
    const b = this.bucket('roof', 0, 0), deep = 0.07 * h + 0.05;
    const point = (u: number, v: number, y: number): number => {
      const l = Math.hypot(u, v, 0.8), sh = 0.72 + 0.28 * Math.max(Math.abs(u), Math.abs(v));
      return this.point(b, u * 4.92, y - deep, v * 4.92, (u / l) * 0.6, 0.8, (v / l) * 0.6, mul(c, sh), ZERO4, (u + 1) / 2, (v + 1) / 2);
    };
    // Eaves, corner by corner: the corner itself and the two places where its upturn starts.
    const eaves: number[] = [], fold: number[] = [], bend = ridge + (1 - ridge) * 0.55, half = ridge + (1 - ridge) * 0.5, up = h * 0.5 ** 1.7;
    for (const [u, v] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      const alongX = [bend * u, v, 0], alongZ = [u, 0.55 * v, 0], first = u * v < 0 ? [alongZ, alongX] : [alongX, alongZ];
      // Going round, each corner is reached along one eave and left along the next.
      for (const q of [first[0], [u, v, lift], first[1]]) eaves.push(point(q[0], q[1], q[2]));
      fold.push(point(half * u, 0.5 * v, up));
    }
    // A pointed roof has one top.
    const left = point(-ridge, 0, h), top = [left, ridge > 0 ? point(ridge, 0, h) : left];
    for (let i = 0; i < 4; i++) {
      const n = (i + 1) % 4, [a, corner, z] = [eaves[i * 3], eaves[i * 3 + 1], eaves[i * 3 + 2]];
      b.tri3(a, corner, fold[i]); b.tri3(corner, z, fold[i]);
      b.tri3(z, eaves[n * 3], fold[i]); b.tri3(eaves[n * 3], fold[n], fold[i]);
    }
    b.tri3(fold[0], fold[1], top[1]); b.tri3(fold[1], fold[2], top[1]);
    b.tri3(fold[2], fold[3], top[0]); b.tri3(fold[3], fold[0], top[0]);
    if (ridge > 0) { b.tri3(fold[0], top[1], top[0]); b.tri3(fold[2], top[0], top[1]); }
  }
  private roofShape(h: number, lift: number, ridge: number, seg: number, c: RGB) {
    const N = seg * 2, W = 10, dark = mul(c, 0.45), th = 0.28;
    const at = (i: number, j: number): number[] => {
      const u = (Math.max(0, Math.min(N, i)) / N) * 2 - 1, v = (Math.max(0, Math.min(N, j)) / N) * 2 - 1;
      const ru = Math.max(0, Math.abs(u) - ridge) / (1 - ridge), rv = Math.abs(v), r = Math.max(ru, rv);
      const corner = Math.min(ru, rv) / Math.max(r, 1e-4);
      return [(u * W) / 2, h * Math.pow(1 - r, 1.7) + lift * Math.pow(corner, 3) * r * r * r, (v * W) / 2];
    };
    const b = this.bucket('roof', 0, 0), base = b.count;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const p = at(i, j), px = at(i + 1, j), mx = at(i - 1, j), pz = at(i, j + 1), mz = at(i, j - 1);
      const ax = px[0] - mx[0], ay = px[1] - mx[1], az = px[2] - mx[2], bx = pz[0] - mz[0], by = pz[1] - mz[1], bz = pz[2] - mz[2];
      const nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax, nl = Math.hypot(nx, ny, nz) || 1;
      const sh = 0.72 + 0.28 * Math.max(Math.abs((i / N) * 2 - 1), Math.abs((j / N) * 2 - 1));
      this.point(b, p[0], p[1], p[2], nx / nl, ny / nl, nz / nl, mul(c, sh), ZERO4, i / N, j / N);
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = base + j * (N + 1) + i, bb = a + 1, cc = a + N + 1, dd = cc + 1;
      b.tri3(a, cc, bb);
      b.tri3(bb, cc, dd);
    }
    // eave fascia: a dark band under the edge so the roof has thickness
    const run = (pt: (k: number) => number[]) => {
      for (let k = 0; k < N; k++) {
        const p0 = pt(k), p1 = pt(k + 1);
        this.quad('solid', [p0[0], p0[1] - th, p0[2]], [p1[0], p1[1] - th, p1[2]], p1, p0, dark, 0, undefined, undefined, undefined, [false, true]);
      }
    };
    run((k) => at(k, N)); run((k) => at(N - k, 0)); run((k) => at(N, N - k)); run((k) => at(0, k));
    this.box('solid', 0, h + 0.12, 0, W * ridge + 0.6, 0.5, 0.45, dark, { skip: HIDE.bottom });
  }

  /** Stands a shape somewhere. It is built the first time its name comes up. `tint` multiplies its colours. */
  place(name: string, spot: Spot | THREE.Matrix4, make: (g: GeoBuilder) => void, tint: RGB = [1, 1, 1]): void {
    let shape = SHAPES.get(name);
    if (!shape) {
      const g = new GeoBuilder(0);
      g.single = true;
      make(g);
      SHAPES.set(name, (shape = { buckets: g.buckets }));
    }
    if (this.muted) return;
    const m = spot instanceof THREE.Matrix4 ? spot : spotMatrix(spot);
    if (this.single) { this.bake(shape, m, tint); return; }
    let c = this.copies.get(name);
    if (!c) this.copies.set(name, (c = { shape, m: [], tint: [] }));
    c.m.push(...m.elements); c.tint.push(tint[0], tint[1], tint[2]);
  }
  private bake(shape: Shape, m: THREE.Matrix4, tint: RGB): void {
    nm.getNormalMatrix(m);
    const grow = Math.cbrt(Math.abs(m.determinant()));
    for (const [kind, from] of shape.buckets) {
      const b = this.bucket(kind, m.elements[12], m.elements[14]), base = b.count;
      for (let i = 0; i < from.count; i++) {
        tmp.fromArray(from.pos, i * 3).applyMatrix4(m); b.pos.push(tmp.x, tmp.y, tmp.z);
        tmp.fromArray(from.nrm, i * 3).applyMatrix3(nm).normalize(); b.nrm.push(tmp.x, tmp.y, tmp.z);
        b.col.push(from.col[i * 4] * tint[0], from.col[i * 4 + 1] * tint[1], from.col[i * 4 + 2] * tint[2], from.col[i * 4 + 3]);
        const u = from.uv[i * 2]; b.uv.push(u > ROUND ? ROUND + (u - ROUND) * grow : u, from.uv[i * 2 + 1]);
      }
      b.fx.push(...from.fx);
      for (const v of from.idx) b.idx.push(base + v);
    }
  }

  /** Only drawn near by. Small things go sooner by themselves; nothing else outlasts the mist, which hides nine tenths or more at 240 m. */
  private leave(mesh: THREE.Mesh): void {
    const geo = mesh.geometry, copies = mesh instanceof THREE.InstancedMesh ? mesh : undefined;
    geo.computeBoundingSphere();
    let size = geo.boundingSphere!.radius;
    if (copies) { let grow = 0; for (let i = 0; i < copies.count; i++) { copies.getMatrixAt(i, m4); grow = Math.max(grow, m4.getMaxScaleOnAxis()); } size *= grow; }
    const [gone, thin] = this.hidden ? DEEP : LEAVES;
    // What rides about is built without cells, and leaves by its size.
    if (this.chunk > 0 && size * 400 > gone) goes(mesh, [gone, thin]); else far(mesh, 'none');
  }

  build(name = ''): THREE.Group {
    const group = new THREE.Group();
    for (const [key, c] of this.copies) {
      const n = c.m.length / 16, spot = new THREE.Matrix4();
      const each = (of: Shape): void => { for (let i = 0; i < n; i++) this.bake(of, spot.fromArray(c.m, i * 16), [c.tint[i * 3], c.tint[i * 3 + 1], c.tint[i * 3 + 2]]); };
      let held = 0;
      for (const from of c.shape.buckets.values()) held += from.idx.length / 3;
      if (this.chunk > 0 && NEAR_KINDS.test(key) && n * held <= FEW) { this.reach = 'near'; each(c.shape); this.reach = undefined; continue; }
      c.shape.geometries ??= [...c.shape.buckets].flatMap(([kind, b]) => sides(b, kind).map((side, k) => ({ kind, side, geo: geometry(side), under: k > 0 })));
      for (const { kind, side, geo, under } of c.shape.geometries) {
        const near = under || this.hidden || NEAR_KINDS.test(key);
        if (under && n < 20) { each({ buckets: new Map([[kind + UNDER, side]]) }); continue; }
        const mesh = new THREE.InstancedMesh(geo, material(kind), n);
        mesh.instanceMatrix.array.set(c.m);
        if (near) this.leave(mesh);
        if (c.tint.some((v) => v !== 1)) mesh.instanceColor = new THREE.InstancedBufferAttribute(Float32Array.from(c.tint), 3);
        mesh.name = `${name}${key}${under ? UNDER : ''}`;
        group.add(mesh);
      }
    }
    for (const [key, b] of this.buckets) if (b.count > 0) {
      for (const [k, side] of sides(b, key).entries()) {
        const mesh = new THREE.Mesh(geometry(side), material(key.split('|')[0]));
        const mid = key.endsWith(MID) && !key.includes(UNDER), stays = key.endsWith(STAY) && !key.includes(UNDER);
        // What rides about is built without cells. A mover leaves by its size and can't be told where.
        if (this.chunk === 0) far(mesh, 'none');
        else if (mid || stays || key.includes(UNDER) || key.endsWith(NEAR)) { mesh.geometry.computeBoundingBox(); mesh.geometry.boundingBox!.getCenter(mesh.position); mesh.geometry.translate(-mesh.position.x, -mesh.position.y, -mesh.position.z); if (mid || stays) { goes(mesh, stays ? CITY : this.skyline ? CROWN : HOUSES); } else this.leave(mesh); }
        mesh.name = `${name}${key}${k ? UNDER : ''}`;
        group.add(mesh);
      }
    }
    this.buckets.clear(); this.copies.clear();
    return group;
  }
}

/**
 * What is gone by 250 m, thinning out before. The far city is its walls, floors, roofs and big signs. Everything else
 * was seven tenths of the triangles and a tenth of what shows from outside, where the mist hides nine tenths of it.
 */
type Reach = 'near' | 'mid' | 'stay' | 'always';
const NEAR = '|near', MID = '|mid', STAY = '|stay';
/** Metres by which things are gone, and where they start to go. Below, you can fall down a well at 200 m a second: there it takes longer. */
const LEAVES = [250, 150] as const, DEEP = [400, 150] as const;
/** Leaves at these metres from its nearest edge. The engine measures to where a thing stands, and a level's floor is 350 m from there to its corner:
 * by the bare numbers it would shrink away under the feet of whoever stands in the corner. */
export function goes(mesh: THREE.Mesh, [gone, thin]: readonly [number, number]): THREE.Mesh {
  mesh.geometry.computeBoundingSphere(); const { center, radius } = mesh.geometry.boundingSphere!; let grow = 1;
  if (mesh instanceof THREE.InstancedMesh) { grow = 0; for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m4); grow = Math.max(grow, m4.getMaxScaleOnAxis()); } }
  const wide = (center.length() + radius) * grow, by = Math.round(gone + wide); return far(mesh, 'none', { gone: by, thin: Math.min(Math.floor(by * .8), Math.round(thin + wide)) });
}
/** For a whole part of a level that nobody outside can see. */
export const deep = (mesh: THREE.Mesh): THREE.Mesh => goes(mesh, DEEP);
/** The houses themselves, down to their large signs. Past this a level is its silhouette, its floor and its largest signs. */
const HOUSES = [800, 550] as const, CROWN = [1300, 1000] as const;
/** Floors, blocks and the largest signs: hundreds of loose boxes, which no cook makes simpler. Past this a level is its lit edge and its largest blocks. */
export const CITY = [4500, 3200] as const;
const NEAR_KINDS = /^(ac|aerial|awning|balcony|barrel|bracket|cable|column|crate|door|eave|handrail|lamp|lantern|leaves|pot|rail|roof|screen|shop|stall|tank)\|?/;
/** Triangles. Copies that hold no more than this all together are joined with what stands around them. */
const FEW = 3000;
/** Square metres. A single face below this is only drawn near by. */
const SMALL_FACE = 4, SMALL_SIGN = 1.5, BIG_SIGN = 12;
/** Rods, rails, pipes and small boxes. Long tubes of neon stay: they draw the city's outline. */
const thin = (kind: string, ...sizes: number[]): boolean => { const [, mid, most] = sizes.sort((a, b) => a - b); return kind === 'neon' ? most < 8 : mid < 1; };

/**
 * Cloth and roofs are seen from both sides. Giving them a real second side keeps every shader in one group. For copies the
 * second side is a shape of its own, gone by 500 m: two sheets in one place can't be made simpler together. Where a level
 * has few copies, their second sides are joined by cell.
 */
const UNDER = '|under';
function sides(b: Bucket, kind: string): Bucket[] {
  if (!/^roof|_ds/.test(kind) || kind.includes(UNDER) || (kind.startsWith('roof') && kind.endsWith(MID))) return [b];
  const idx: number[] = [];
  for (let i = 0; i < b.idx.length; i += 3) idx.push(b.idx[i], b.idx[i + 2], b.idx[i + 1]);
  return [b, Object.assign(new Bucket(kind), { pos: b.pos, nrm: b.nrm.map((v) => -v), col: b.col, uv: b.uv, fx: b.fx, idx })];
}
function geometry(b: Bucket): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(b.pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(b.nrm), 3));
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(b.col), 4));
  g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(b.uv), 2));
  g.setAttribute('fx', new THREE.BufferAttribute(Float32Array.from(b.fx), b.fxSize));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(b.idx), 1));
  return g;
}

/** Names only, while the city is built. src/looks.ts puts the real shaders in their place. */
const MATERIALS = new Map<string, THREE.Material>();
export function material(kind: string): THREE.Material {
  const name = kind.replace('_ds', '');
  let m = MATERIALS.get(name);
  if (!m) { m = new THREE.MeshBasicMaterial(); m.name = name; MATERIALS.set(name, m); }
  return m;
}

export const rgb = (hex: number): RGB => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
/** A name for some colours, so that shapes in different colours stay different shapes. */
export const hue = (...list: RGB[]): string => list.map((c) => c.map((v) => Math.round(v * 500).toString(36)).join('.')).join('_');
/** How much of a roof's length its ridge takes. Three steps, so that houses share their roofs. */
export function ridgeOf(w: number, d: number): number {
  const exact = Math.max(0, 1 - Math.min(w, d) / Math.max(w, d)) * 0.9;
  return exact < 0.05 ? 0 : exact < 0.3 ? 0.16 : exact < 0.6 ? 0.42 : 0.7;
}
export const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
export const mix3 = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

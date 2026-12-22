// Signed-distance level description for underground spaces (mines, caverns, the hollow tree).
// Convention: d < 0 is AIR, d > 0 is ROCK. The world is solid; "carve" primitives smooth-union
// air into it and "solid" primitives smooth-add rock back. No three.js here: plain numbers and
// typed arrays so a compiled field can be rebuilt inside a Worker from its JSON.
//
// Speed comes from a coarse uniform grid (default 8 m cells) holding, per cell, the primitives
// whose padded bounds touch it. eval() walks only that list; empty cells answer with a
// precomputed conservative positive distance (distance-transform of the occupied cells).

export type V3 = [number, number, number];

export interface PrimOpts {
  /** material id 0..7, written per vertex into the mesh (default 0) */
  mat?: number;
  /** 0..1 scale on the fbm wall displacement (defaults: rooms/ramps/slabs 0, caves 1, pillars 0.6) */
  noise?: number;
  /** smooth-union radius for this primitive (carve: default scene.smooth; solid: scene.solidBlend) */
  blend?: number;
}

export interface Displacement {
  /** metres of wall displacement at full noise (fbm is normalised to [-1, 1]) */
  amp: number;
  /** base frequency, cycles per metre */
  freq: number;
  octaves: number;
  gain?: number;
  lacunarity?: number;
  /** vertical frequency multiplier (> 1 gives flattened, strata-like lumps) */
  stretch?: number;
  /** 0..1: how much octaves after the first use ridged noise (1 - 2|n|): sharp rock ridges and cracks */
  ridge?: number;
}

export interface FieldBounds { min: V3; max: V3 }

export interface SdfField {
  readonly bounds: FieldBounds;
  /** upper bound on |grad d| (1 + noise slope), for sphere tracing / block culling */
  readonly lipschitz: number;
  /** max absolute wall displacement in metres */
  readonly noiseAmp: number;
  /** signed distance (< 0 air). Far from all air it returns a cheap conservative positive bound. */
  eval(x: number, y: number, z: number): number;
  /** material id 0..7 of the primitive that owns the surface at this point */
  material(x: number, y: number, z: number): number;
  /** un-normalised gradient of d (points INTO rock); written to out[0..2] */
  grad(x: number, y: number, z: number, out: Float32Array | Float64Array | number[]): void;
  /** false only if the box is certainly far from every carved primitive (no surface possible) */
  occupied(min: V3, max: V3): boolean;
  /** serialisable description; fieldFromJSON(toJSON()) rebuilds an identical field */
  toJSON(): SdfSceneJSON;
}

export interface PrimJSON {
  /** primitive type id */
  t: number;
  /** 1 = adds rock, 0 = carves air */
  s: 0 | 1;
  /** group id (segments of one tunnel share a group and are hard-unioned) */
  g: number;
  mat: number;
  noise: number;
  /** blend radius */
  k: number;
  /** compiled parameters */
  p: number[];
  /** tight AABB: minx, miny, minz, maxx, maxy, maxz */
  bb: number[];
}

export interface SdfSceneJSON {
  v: 1;
  smooth: number;
  displacement: Required<Displacement>;
  seed: number;
  gridCell: number;
  prims: PrimJSON[];
}

// ---------------------------------------------------------------------------------------------
// primitive type ids
const T_SEG = 1; // round-cone segment (tunnel piece)
const T_BOX = 2; // rounded box with yaw (room / box / slab)
const T_ELL = 3; // ellipsoid (cavern / blob)
const T_CONE = 4; // capped cone (shaft / cone / pillar)
const T_OBOX = 5; // oriented rounded box (ramp / bridge)
const T_STAIRS = 6;
const T_RING = 7; // annulus (ring ledge)
const T_HELIX = 8; // helical ramp
const STRIDE = 20;

// ---------------------------------------------------------------------------------------------
// deterministic, seamless value noise (world-space, so chunks agree by construction)
const PERM = new Uint8Array(512);
const VAL = new Float32Array(256);
{
  let s = 0x9e3779b9 | 0;
  const rnd = (): number => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) { p[i] = i; VAL[i] = rnd() * 2 - 1; }
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}

/** 3D value noise in [-1, 1], quintic interpolation */
export function vnoise3(x: number, y: number, z: number): number {
  const xf = Math.floor(x), yf = Math.floor(y), zf = Math.floor(z);
  const fx = x - xf, fy = y - yf, fz = z - zf;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const X = xf & 255, Y = yf & 255, Z = zf & 255;
  const A = PERM[X] + Y, B = PERM[X + 1] + Y;
  const AA = PERM[A] + Z, AB = PERM[A + 1] + Z, BA = PERM[B] + Z, BB = PERM[B + 1] + Z;
  const v000 = VAL[PERM[AA]], v100 = VAL[PERM[BA]], v010 = VAL[PERM[AB]], v110 = VAL[PERM[BB]];
  const v001 = VAL[PERM[AA + 1]], v101 = VAL[PERM[BA + 1]], v011 = VAL[PERM[AB + 1]], v111 = VAL[PERM[BB + 1]];
  const x00 = v000 + (v100 - v000) * ux, x10 = v010 + (v110 - v010) * ux;
  const x01 = v001 + (v101 - v001) * ux, x11 = v011 + (v111 - v011) * ux;
  const y0 = x00 + (x10 - x00) * uy, y1 = x01 + (x11 - x01) * uy;
  return y0 + (y1 - y0) * uz;
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------------------------------------
// scene builder

interface RawPrim extends PrimJSON {}

export interface FloorProbe {
  /** expected floor height at (x, z) if (x, z) is well inside this primitive's flat floor, else null */
  at(x: number, z: number, margin: number): number | null;
  kind: string;
  /** primitive group the floor belongs to */
  group: number;
}

export class SdfScene {
  /** smooth-union radius between carves, metres */
  smooth = 1.2;
  /** default blend radius when solids are added back */
  solidBlend = 0.35;
  displacement: Displacement = { amp: 0.8, freq: 0.14, octaves: 4, gain: 0.5, lacunarity: 2.03, stretch: 1.35, ridge: 0.6 };
  /** noise seed (offsets the noise domain) */
  seed = 1;
  /** acceleration grid cell, metres */
  gridCell = 8;

  private prims: RawPrim[] = [];
  private nextGroup = 1;
  private probes: FloorProbe[] = [];

  get count(): number { return this.prims.length; }

  private push(t: number, solid: boolean, o: PrimOpts | undefined, defNoise: number, p: number[], bb: number[], group?: number): void {
    const mat = Math.max(0, Math.min(7, Math.round(o?.mat ?? 0)));
    this.prims.push({
      t, s: solid ? 1 : 0, g: group ?? this.nextGroup++, mat,
      noise: clamp01(o?.noise ?? defNoise),
      k: o?.blend ?? -1, // resolved at build() so scene.smooth can be set late
      p, bb,
    });
  }

  // ---------------- carving ----------------

  /** Capsule chain / swept sphere through pts. `radius` per point allowed. `floor` = distance
   *  below the centreline at which the tunnel is cut flat (walkable). */
  tunnel(pts: V3[], radius: number | number[], o?: PrimOpts & { floor?: number }): this {
    if (pts.length < 2) throw new Error('tunnel needs >= 2 points');
    const g = this.nextGroup++;
    const rad = (i: number): number => (typeof radius === 'number' ? radius : radius[Math.min(i, radius.length - 1)]);
    const hasFloor = o?.floor !== undefined;
    const fl = o?.floor ?? 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      let ra = rad(i), rb = rad(i + 1);
      const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
      const l2 = bax * bax + bay * bay + baz * baz;
      const len = Math.sqrt(l2);
      if (len < 1e-6) continue;
      // keep the round-cone well defined
      if (Math.abs(ra - rb) > len * 0.95) { const m = Math.max(ra, rb); ra = rb = m; }
      const rr = ra - rb;
      const a2 = l2 - rr * rr;
      const hh = bax * bax + baz * baz;
      const p = [a[0], a[1], a[2], bax, bay, baz, l2, rr, a2, 1 / l2, ra, rb,
        hasFloor && hh > 1e-6 ? 1 : 0, a[1] - fl, bay, hh > 1e-6 ? 1 / hh : 0];
      const bb = [
        Math.min(a[0] - ra, b[0] - rb), Math.min(a[1] - ra, b[1] - rb), Math.min(a[2] - ra, b[2] - rb),
        Math.max(a[0] + ra, b[0] + rb), Math.max(a[1] + ra, b[1] + rb), Math.max(a[2] + ra, b[2] + rb),
      ];
      this.push(T_SEG, false, o, 1, p, bb, g);
      if (hasFloor && hh > 1e-6) {
        const rmin = Math.min(ra, rb);
        const half = rmin > fl ? Math.sqrt(rmin * rmin - fl * fl) : 0;
        const ax = a[0], az = a[2], ay = a[1] - fl, dy = bay, ihh = 1 / hh;
        this.probes.push({
          kind: 'tunnel', group: g,
          at: (x, z, m) => {
            const t = ((x - ax) * bax + (z - az) * baz) * ihh;
            const seg = Math.sqrt(hh);
            if (t * seg < m + rmin * 0.5 || (1 - t) * seg < m + rmin * 0.5) return null;
            const qx = x - ax - bax * t, qz = z - az - baz * t;
            if (Math.sqrt(qx * qx + qz * qz) > half - m) return null;
            return ay + dy * t;
          },
        });
      }
    }
    return this;
  }

  /** Rounded box hall centred at (cx, cy, cz), full size sx, sy, sz. Its floor (cy - sy/2) is flat. */
  room(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, o?: PrimOpts & { round?: number; yaw?: number }): this {
    this.boxPrim(false, cx, cy, cz, sx, sy, sz, o, 0, true);
    return this;
  }

  /** Ellipsoid cavern; `floor` = how far below the centre the floor is cut flat. */
  cavern(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, o?: PrimOpts & { floor?: number }): this {
    this.ellPrim(false, cx, cy, cz, rx, ry, rz, o, 1, o?.floor);
    return this;
  }

  /** Vertical cylinder from y0 (flat bottom) to y1. */
  shaft(cx: number, cz: number, y0: number, y1: number, radius: number, o?: PrimOpts): this {
    this.conePrim(false, cx, cz, y0, y1, radius, radius, o, 1);
    return this;
  }

  /** Tapered vertical shaft: radius r0 at y0 (flat bottom), r1 at y1 (e.g. hollow trunk interior). */
  cone(cx: number, cz: number, y0: number, y1: number, r0: number, r1: number, o?: PrimOpts): this {
    this.conePrim(false, cx, cz, y0, y1, r0, r1, o, 1);
    return this;
  }

  // ---------------- solids (added back after carving) ----------------

  /** Vertical (optionally tapered) rock column. */
  pillar(cx: number, cz: number, y0: number, y1: number, r0: number, r1 = r0, o?: PrimOpts): this {
    this.conePrim(true, cx, cz, y0, y1, r0, r1, o, 0.6);
    return this;
  }

  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, o?: PrimOpts & { round?: number; yaw?: number }): this {
    this.boxPrim(true, cx, cy, cz, sx, sy, sz, o, 0, false);
    return this;
  }

  /** Thin horizontal platform / ledge whose TOP surface is at cy. */
  slab(cx: number, cy: number, cz: number, sx: number, sz: number, thick: number, o?: PrimOpts & { round?: number; yaw?: number }): this {
    const round = Math.min(o?.round ?? 0.12, thick * 0.45);
    this.boxPrim(true, cx, cy - thick / 2, cz, sx, thick, sz, { ...o, round }, 0, false);
    return this;
  }

  /** Ellipsoid boulder / rock mass. */
  blob(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, o?: PrimOpts): this {
    this.ellPrim(true, cx, cy, cz, rx, ry, rz, o, 1, undefined);
    return this;
  }

  /** Walkable inclined slab whose top surface runs from a to b, `width` wide (horizontal). A
   *  level ramp (a.y == b.y) is a bridge. */
  ramp(a: V3, b: V3, width: number, o?: PrimOpts & { thick?: number }): this {
    const thick = o?.thick ?? 1;
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const len = Math.hypot(ux, uy, uz);
    ux /= len; uy /= len; uz /= len;
    // w = horizontal side vector, v = cross(w, u) (up-ish)
    let wx = -uz, wz = ux;
    const wl = Math.hypot(wx, wz) || 1;
    wx /= wl; wz /= wl;
    const vx = 0 * uz - wz * uy, vy = wz * ux - wx * uz, vz = wx * uy - 0 * ux;
    const sgn = vy < 0 ? -1 : 1;
    const Vx = vx * sgn, Vy = vy * sgn, Vz = vz * sgn, Wx = wx * sgn, Wz = wz * sgn;
    const round = Math.min(0.15, thick * 0.4);
    const cx = (a[0] + b[0]) / 2 - Vx * thick / 2, cy = (a[1] + b[1]) / 2 - Vy * thick / 2, cz = (a[2] + b[2]) / 2 - Vz * thick / 2;
    const hu = len / 2 - round, hv = thick / 2 - round, hw = width / 2 - round;
    const p = [cx, cy, cz, ux, uy, uz, Vx, Vy, Vz, Wx, 0, Wz, hu, hv, hw, round];
    const ex = Math.abs(ux) * len / 2 + Math.abs(Vx) * thick / 2 + Math.abs(Wx) * width / 2;
    const ey = Math.abs(uy) * len / 2 + Math.abs(Vy) * thick / 2;
    const ez = Math.abs(uz) * len / 2 + Math.abs(Vz) * thick / 2 + Math.abs(Wz) * width / 2;
    this.push(T_OBOX, true, o, 0, p, [cx - ex, cy - ey, cz - ez, cx + ex, cy + ey, cz + ez]);
    return this;
  }

  /** Straight stair flight from a (bottom front edge centre) to b (top back edge centre). */
  stairs(a: V3, b: V3, width: number, steps: number, o?: PrimOpts & { thick?: number }): this {
    const thick = o?.thick ?? 0.6;
    const dx0 = b[0] - a[0], dz0 = b[2] - a[2];
    const hl = Math.hypot(dx0, dz0) || 1;
    const n = Math.max(1, Math.round(steps));
    const p = [a[0], a[1], a[2], dx0 / hl, dz0 / hl, hl / n, (b[1] - a[1]) / n, n, width / 2, thick];
    const hw = width / 2;
    const xs = [a[0] - hw, a[0] + hw, b[0] - hw, b[0] + hw], zs = [a[2] - hw, a[2] + hw, b[2] - hw, b[2] + hw];
    this.push(T_STAIRS, true, o, 0, p, [Math.min(...xs), Math.min(a[1], b[1]) - thick, Math.min(...zs), Math.max(...xs), Math.max(a[1], b[1]), Math.max(...zs)]);
    return this;
  }

  /** Flat annular ledge (top surface at cy) between radii rIn..rOut around a vertical axis. */
  ring(cx: number, cy: number, cz: number, rIn: number, rOut: number, thick: number, o?: PrimOpts): this {
    const p = [cx, cy - thick / 2, cz, (rIn + rOut) / 2, (rOut - rIn) / 2, thick / 2];
    this.push(T_RING, true, o, 0, p, [cx - rOut, cy - thick, cz - rOut, cx + rOut, cy, cz + rOut]);
    return this;
  }

  /** Helical ramp around a vertical axis: top surface rises from y0 (angle 0, +x) to y1 over
   *  `turns` turns, between radii rIn..rOut. */
  spiral(cx: number, cz: number, y0: number, y1: number, rIn: number, rOut: number, turns: number, o?: PrimOpts & { thick?: number }): this {
    const thick = o?.thick ?? 0.8;
    const pitch = (y1 - y0) / turns;
    const thMax = turns * Math.PI * 2;
    const slope = pitch / (2 * Math.PI * Math.max(rIn, 0.5));
    const cosA = 1 / Math.sqrt(1 + slope * slope);
    const p = [cx, cz, y0, pitch, thMax, (rIn + rOut) / 2, (rOut - rIn) / 2, thick, cosA];
    this.push(T_HELIX, true, o, 0, p, [cx - rOut, y0 - thick, cz - rOut, cx + rOut, y1, cz + rOut]);
    return this;
  }

  // ---------------- shared builders ----------------

  private boxPrim(solid: boolean, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number,
    o: (PrimOpts & { round?: number; yaw?: number }) | undefined, defNoise: number, floor: boolean): void {
    const round = Math.max(0, Math.min(o?.round ?? (solid ? 0.2 : 0.6), Math.min(sx, sy, sz) * 0.49));
    const yaw = o?.yaw ?? 0;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const fy = cy - sy / 2;
    const p = [cx, cy, cz, sx / 2 - round, sy / 2 - round, sz / 2 - round, round, c, s, floor ? 1 : 0, fy];
    const ex = Math.abs(c) * sx / 2 + Math.abs(s) * sz / 2, ez = Math.abs(s) * sx / 2 + Math.abs(c) * sz / 2;
    this.push(T_BOX, solid, o, defNoise, p, [cx - ex, cy - sy / 2, cz - ez, cx + ex, cy + sy / 2, cz + ez]);
    if (!solid && floor) {
      const hx = sx / 2, hz = sz / 2;
      this.probes.push({
        kind: 'room', group: this.lastGroup(),
        at: (x, z, m) => {
          const dx = x - cx, dz = z - cz;
          const lx = c * dx + s * dz, lz = -s * dx + c * dz;
          return Math.abs(lx) < hx - round - m && Math.abs(lz) < hz - round - m ? fy : null;
        },
      });
    }
  }

  private ellPrim(solid: boolean, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number,
    o: PrimOpts | undefined, defNoise: number, floor: number | undefined): void {
    const hasFloor = !solid && floor !== undefined;
    const fy = cy - (floor ?? 0);
    const p = [cx, cy, cz, rx, ry, rz, hasFloor ? 1 : 0, fy];
    this.push(T_ELL, solid, o, defNoise, p, [cx - rx, hasFloor ? Math.max(cy - ry, fy) : cy - ry, cz - rz, cx + rx, cy + ry, cz + rz]);
    if (hasFloor && floor! < ry) {
      const f = floor! / ry, sc = Math.sqrt(1 - f * f);
      const ax = rx * sc, az = rz * sc;
      this.probes.push({
        kind: 'cavern', group: this.lastGroup(),
        at: (x, z, m) => {
          if (ax <= m || az <= m) return null;
          const u = (x - cx) / (ax - m), w = (z - cz) / (az - m);
          return u * u + w * w < 1 ? fy : null;
        },
      });
    }
  }

  private conePrim(solid: boolean, cx: number, cz: number, y0: number, y1: number, r0: number, r1: number,
    o: PrimOpts | undefined, defNoise: number): void {
    if (y1 < y0) { const t = y0; y0 = y1; y1 = t; const r = r0; r0 = r1; r1 = r; }
    const h = (y1 - y0) / 2;
    const k2x = r1 - r0, k2y = 2 * h;
    const p = [cx, (y0 + y1) / 2, cz, h, r0, r1, k2x, k2y, 1 / (k2x * k2x + k2y * k2y), solid ? 0 : 1, y0];
    const r = Math.max(r0, r1);
    this.push(T_CONE, solid, o, defNoise, p, [cx - r, y0, cz - r, cx + r, y1, cz + r]);
    if (!solid) {
      const rm = Math.min(r0, r1);
      this.probes.push({
        kind: 'shaft', group: this.lastGroup(),
        at: (x, z, m) => (Math.hypot(x - cx, z - cz) < rm - m ? y0 : null),
      });
    }
  }

  /** debug: probes describing every flat floor, for flatness tests */
  floorProbes(): FloorProbe[] { return this.probes.slice(); }

  /** AABBs of all solid primitives (debug / tests) */
  solidBoxes(): number[][] { return this.prims.filter((p) => p.s === 1).map((p) => p.bb.slice()); }

  /** AABBs of all carve primitives with their group ids (debug / tests) */
  carveBoxes(): { g: number; bb: number[] }[] { return this.prims.filter((p) => p.s === 0).map((p) => ({ g: p.g, bb: p.bb.slice() })); }

  private lastGroup(): number { return this.prims[this.prims.length - 1].g; }

  /** union of carve bounds padded by blend + displacement + 2 m (the meshing volume) */
  bounds(): FieldBounds {
    return sceneBounds(this.prims.filter((p) => p.s === 0), this.smooth, this.displacement.amp);
  }

  toJSON(): SdfSceneJSON {
    const d = this.displacement;
    const disp: Required<Displacement> = {
      amp: d.amp, freq: d.freq, octaves: Math.max(0, Math.round(d.octaves)),
      gain: d.gain ?? 0.5, lacunarity: d.lacunarity ?? 2.03, stretch: d.stretch ?? 1, ridge: clamp01(d.ridge ?? 0),
    };
    // carves first, then solids; groups stay contiguous because tunnels push consecutively
    const carve = this.prims.filter((p) => p.s === 0), solid = this.prims.filter((p) => p.s === 1);
    const prims = [...carve, ...solid].map((p) => ({ ...p, p: p.p.slice(), bb: p.bb.slice(), k: p.k >= 0 ? p.k : p.s ? this.solidBlend : this.smooth }));
    return { v: 1, smooth: this.smooth, displacement: disp, seed: this.seed, gridCell: this.gridCell, prims };
  }

  build(): SdfField { return new CompiledField(this.toJSON()); }
}

function sceneBounds(carve: PrimJSON[], smooth: number, amp: number): FieldBounds {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of carve) for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a], p.bb[a]); max[a] = Math.max(max[a], p.bb[a + 3]); }
  if (!carve.length) return { min: [0, 0, 0], max: [0, 0, 0] };
  const pad = smooth + amp + 2;
  return { min: [min[0] - pad, min[1] - pad, min[2] - pad], max: [max[0] + pad, max[1] + pad, max[2] + pad] };
}

export function fieldFromJSON(j: unknown): SdfField {
  const s = j as SdfSceneJSON;
  if (!s || s.v !== 1 || !Array.isArray(s.prims)) throw new Error('fieldFromJSON: not an SdfSceneJSON');
  return new CompiledField(s);
}

// ---------------------------------------------------------------------------------------------
// compiled, accelerated field

const BIG = 1e9;
const TAU = 0.3; // softmin temperature for tunnel floor heights across segments

class CompiledField implements SdfField {
  readonly bounds: FieldBounds;
  readonly lipschitz: number;
  readonly noiseAmp: number;
  private readonly json: SdfSceneJSON;

  private readonly n: number;
  private readonly T: Int32Array;
  private readonly S: Uint8Array;
  private readonly G: Int32Array;
  private readonly M: Uint8Array;
  private readonly NZ: Float64Array;
  private readonly K: Float64Array;
  private readonly P: Float64Array;

  // grid
  private readonly gx0: number; private readonly gy0: number; private readonly gz0: number;
  private readonly cs: number; private readonly ics: number;
  private readonly nx: number; private readonly ny: number; private readonly nz: number;
  private readonly off: Int32Array;
  private readonly list: Int32Array;
  private readonly carveIn: Uint8Array;
  private readonly emptyB: Float32Array;
  private readonly clampV: number;
  private readonly noiseT: number;

  // noise
  private readonly amp: number; private readonly freq: number; private readonly oct: number;
  private readonly gain: number; private readonly lac: number; private readonly stretch: number; private readonly ridge: number;
  private readonly norm: number;
  private readonly sox: number; private readonly soy: number; private readonly soz: number;

  private lastMat = 0;

  constructor(j: SdfSceneJSON) {
    this.json = j;
    const prims = j.prims;
    const n = (this.n = prims.length);
    this.T = new Int32Array(n); this.S = new Uint8Array(n); this.G = new Int32Array(n); this.M = new Uint8Array(n);
    this.NZ = new Float64Array(n); this.K = new Float64Array(n); this.P = new Float64Array(n * STRIDE);
    for (let i = 0; i < n; i++) {
      const p = prims[i];
      this.T[i] = p.t; this.S[i] = p.s; this.G[i] = p.g; this.M[i] = p.mat; this.NZ[i] = p.noise; this.K[i] = Math.max(0, p.k);
      for (let q = 0; q < p.p.length && q < STRIDE; q++) this.P[i * STRIDE + q] = p.p[q];
    }
    const d = j.displacement;
    this.amp = d.octaves > 0 ? d.amp : 0; this.freq = d.freq; this.oct = d.octaves; this.gain = d.gain; this.lac = d.lacunarity; this.stretch = d.stretch; this.ridge = d.ridge ?? 0;
    let norm = 0, a = 1, slope = 0, f = d.freq;
    for (let o = 0; o < d.octaves; o++) { norm += a; slope += a * f; a *= d.gain; f *= d.lacunarity; }
    this.norm = norm > 0 ? 1 / norm : 0;
    // value noise with quintic fade: |dv/dx| <= 2 * 1.875 per lattice unit
    const noiseSlope = this.amp * this.norm * slope * 3.75 * Math.max(1, d.stretch) * (1 + (d.ridge ?? 0));
    this.noiseAmp = this.amp;
    this.lipschitz = 1 + noiseSlope + (this.amp > 0 ? this.amp * 1.25 : 0) /* floor fade term */;
    const rs = (Math.imul(j.seed | 0, 0x9e3779b1) >>> 0) / 4294967296;
    this.sox = rs * 1013.7; this.soy = rs * 571.3 + 37.1; this.soz = rs * 797.9 + 11.3;

    let maxK = 0;
    for (let i = 0; i < n; i++) maxK = Math.max(maxK, this.K[i]);
    const pad = maxK + 2 * this.amp + 3.5;
    this.clampV = pad - maxK - this.amp - 0.5;
    this.noiseT = this.amp + 2.5;

    this.bounds = sceneBounds(prims.filter((p) => p.s === 0), j.smooth, this.amp);
    const cs = (this.cs = Math.max(1, j.gridCell));
    this.ics = 1 / cs;
    const b = this.bounds;
    this.gx0 = Math.floor((b.min[0] - pad) / cs) * cs; this.gy0 = Math.floor((b.min[1] - pad) / cs) * cs; this.gz0 = Math.floor((b.min[2] - pad) / cs) * cs;
    this.nx = Math.max(1, Math.ceil((b.max[0] + pad - this.gx0) / cs));
    this.ny = Math.max(1, Math.ceil((b.max[1] + pad - this.gy0) / cs));
    this.nz = Math.max(1, Math.ceil((b.max[2] + pad - this.gz0) / cs));
    const nc = this.nx * this.ny * this.nz;
    const counts = new Int32Array(nc + 1);
    const ranges = new Int32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const bb = prims[i].bb;
      const r = i * 6;
      ranges[r] = Math.max(0, Math.floor((bb[0] - pad - this.gx0) * this.ics));
      ranges[r + 1] = Math.max(0, Math.floor((bb[1] - pad - this.gy0) * this.ics));
      ranges[r + 2] = Math.max(0, Math.floor((bb[2] - pad - this.gz0) * this.ics));
      ranges[r + 3] = Math.min(this.nx - 1, Math.floor((bb[3] + pad - this.gx0) * this.ics));
      ranges[r + 4] = Math.min(this.ny - 1, Math.floor((bb[4] + pad - this.gy0) * this.ics));
      ranges[r + 5] = Math.min(this.nz - 1, Math.floor((bb[5] + pad - this.gz0) * this.ics));
      for (let z = ranges[r + 2]; z <= ranges[r + 5]; z++)
        for (let y = ranges[r + 1]; y <= ranges[r + 4]; y++)
          for (let x = ranges[r]; x <= ranges[r + 3]; x++) counts[x + this.nx * (y + this.ny * z)]++;
    }
    const off = (this.off = new Int32Array(nc + 1));
    for (let c = 0; c < nc; c++) off[c + 1] = off[c] + counts[c];
    const list = (this.list = new Int32Array(off[nc]));
    const fill = off.slice(0, nc);
    this.carveIn = new Uint8Array(nc);
    // prims are ordered carve-then-solid with contiguous groups; pushing in index order keeps that per cell
    for (let i = 0; i < n; i++) {
      const r = i * 6;
      for (let z = ranges[r + 2]; z <= ranges[r + 5]; z++)
        for (let y = ranges[r + 1]; y <= ranges[r + 4]; y++)
          for (let x = ranges[r]; x <= ranges[r + 3]; x++) {
            const c = x + this.nx * (y + this.ny * z);
            list[fill[c]++] = i;
            if (this.S[i] === 0) this.carveIn[c] = 1;
          }
    }
    // conservative distance for cells with no primitive at all: chebyshev ring distance to the
    // nearest occupied cell. Every primitive is > pad from an empty cell, and > pad + (r-1)*cs
    // from a cell whose ring distance is r.
    const ring = new Int32Array(nc).fill(-1);
    const queue = new Int32Array(nc);
    let qh = 0, qt = 0;
    for (let c = 0; c < nc; c++) if (off[c + 1] > off[c]) { ring[c] = 0; queue[qt++] = c; }
    const NX = this.nx, NY = this.ny, NZ = this.nz, NXY = NX * NY;
    while (qh < qt) {
      const c = queue[qh++];
      const r1 = ring[c] + 1;
      const z = (c / NXY) | 0, rem = c - z * NXY, y = (rem / NX) | 0, x = rem - y * NX;
      const z0 = z > 0 ? -1 : 0, z1 = z < NZ - 1 ? 1 : 0, y0 = y > 0 ? -1 : 0, y1 = y < NY - 1 ? 1 : 0, x0 = x > 0 ? -1 : 0, x1 = x < NX - 1 ? 1 : 0;
      for (let dz = z0; dz <= z1; dz++) for (let dy = y0; dy <= y1; dy++) for (let dx = x0; dx <= x1; dx++) {
        const q = c + dx + NX * dy + NXY * dz;
        if (ring[q] < 0) { ring[q] = r1; queue[qt++] = q; }
      }
    }
    const anyOcc = qt > 0 && ring.indexOf(0) >= 0;
    this.emptyB = new Float32Array(nc);
    for (let c = 0; c < nc; c++) this.emptyB[c] = ring[c] <= 0 ? this.clampV : Math.max(this.clampV, pad - this.amp + (ring[c] - 1) * cs);
    if (!anyOcc) this.emptyB.fill(BIG);
  }

  toJSON(): SdfSceneJSON { return this.json; }

  occupied(min: V3, max: V3): boolean {
    const x0 = Math.max(0, Math.floor((min[0] - this.gx0) * this.ics)), x1 = Math.min(this.nx - 1, Math.floor((max[0] - this.gx0) * this.ics));
    const y0 = Math.max(0, Math.floor((min[1] - this.gy0) * this.ics)), y1 = Math.min(this.ny - 1, Math.floor((max[1] - this.gy0) * this.ics));
    const z0 = Math.max(0, Math.floor((min[2] - this.gz0) * this.ics)), z1 = Math.min(this.nz - 1, Math.floor((max[2] - this.gz0) * this.ics));
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++)
      if (this.carveIn[x + this.nx * (y + this.ny * z)]) return true;
    return false;
  }

  material(x: number, y: number, z: number): number {
    this.eval(x, y, z);
    return this.lastMat;
  }

  grad(x: number, y: number, z: number, out: Float32Array | Float64Array | number[]): void {
    const e = 0.02;
    const a = this.eval(x + e, y - e, z - e), b = this.eval(x - e, y - e, z + e);
    const c = this.eval(x - e, y + e, z - e), d = this.eval(x + e, y + e, z + e);
    const k = 1 / (4 * e);
    out[0] = (a - b - c + d) * k;
    out[1] = (-a - b + c + d) * k;
    out[2] = (-a + b - c + d) * k;
  }

  fbm(x: number, y: number, z: number): number {
    let px = x * this.freq + this.sox, py = y * this.freq * this.stretch + this.soy, pz = z * this.freq + this.soz;
    let sum = 0, a = 1;
    for (let o = 0; o < this.oct; o++) {
      const n = vnoise3(px, py, pz);
      sum += a * (o > 0 && this.ridge > 0 ? n + (1 - 2 * Math.abs(n) - n) * this.ridge : n);
      a *= this.gain;
      // rotate + scale between octaves to break lattice alignment
      const l = this.lac;
      const nx = (0.00 * px + 0.80 * py + 0.60 * pz) * l + 17.13;
      const ny = (-0.80 * px + 0.36 * py - 0.48 * pz) * l + 3.71;
      const nz = (-0.60 * px - 0.48 * py + 0.64 * pz) * l + 9.27;
      px = nx; py = ny; pz = nz;
    }
    return sum * this.norm;
  }

  eval(x: number, y: number, z: number): number {
    const ix = Math.floor((x - this.gx0) * this.ics), iy = Math.floor((y - this.gy0) * this.ics), iz = Math.floor((z - this.gz0) * this.ics);
    this.lastMat = 0;
    if (ix < 0 || iy < 0 || iz < 0 || ix >= this.nx || iy >= this.ny || iz >= this.nz) {
      // outside the grid: distance to the grid box plus the empty-cell bound
      const cx = Math.max(this.gx0 - x, 0, x - (this.gx0 + this.nx * this.cs));
      const cy = Math.max(this.gy0 - y, 0, y - (this.gy0 + this.ny * this.cs));
      const cz = Math.max(this.gz0 - z, 0, z - (this.gz0 + this.nz * this.cs));
      return Math.sqrt(cx * cx + cy * cy + cz * cz) + this.clampV;
    }
    const c = ix + this.nx * (iy + this.ny * iz);
    let i = this.off[c];
    const end = this.off[c + 1];
    if (i === end) return this.emptyB[c];

    const T = this.T, S = this.S, G = this.G, P = this.P, list = this.list;
    let acc = BIG, accNf = 0, accF = 0, accMat = 0;

    // ---- carve groups (smooth union of air) ----
    while (i < end) {
      const p0 = list[i];
      if (S[p0] !== 0) break;
      const grp = G[p0];
      let gS = BIG, gFy = NaN;
      let segFloor = false, wSum = 0, wy = 0, sMin = BIG;
      let pi = p0;
      do {
        pi = list[i];
        const o = pi * STRIDE;
        const t = T[pi];
        if (t === T_SEG) {
          // exact round cone (iq)
          const pax = x - P[o], pay = y - P[o + 1], paz = z - P[o + 2];
          const bax = P[o + 3], bay = P[o + 4], baz = P[o + 5];
          const l2 = P[o + 6], rr = P[o + 7], a2 = P[o + 8], il2 = P[o + 9], r1 = P[o + 10], r2 = P[o + 11];
          const yy = pax * bax + pay * bay + paz * baz;
          const zz = yy - l2;
          const qx = pax * l2 - bax * yy, qy = pay * l2 - bay * yy, qz = paz * l2 - baz * yy;
          const x2 = qx * qx + qy * qy + qz * qz;
          const y2 = yy * yy * l2, z2 = zz * zz * l2;
          const kk = (rr > 0 ? 1 : rr < 0 ? -1 : 0) * rr * rr * x2;
          let s: number;
          if ((zz > 0 ? 1 : zz < 0 ? -1 : 0) * a2 * z2 > kk) s = Math.sqrt(x2 + z2) * il2 - r2;
          else if ((yy > 0 ? 1 : yy < 0 ? -1 : 0) * a2 * y2 < kk) s = Math.sqrt(x2 + y2) * il2 - r1;
          else s = (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
          if (P[o + 12] > 0) {
            segFloor = true;
            const th = (pax * bax + paz * baz) * P[o + 15];
            const fy = P[o + 13] + P[o + 14] * th;
            if (wSum === 0) { sMin = s; wSum = 1; wy = fy; }
            else if (s < sMin) { const r = Math.exp((s - sMin) / TAU); wSum = wSum * r + 1; wy = wy * r + fy; sMin = s; }
            else { const w = Math.exp((sMin - s) / TAU); wSum += w; wy += w * fy; }
          }
          if (s < gS) gS = s;
        } else {
          const s = this.prim(t, o, x, y, z);
          if (s < gS) { gS = s; gFy = this.fy; }
        }
        i++;
      } while (i < end && G[list[i]] === grp && S[list[i]] === 0);
      if (segFloor) {
        gFy = wy / wSum;
        const ft = gFy - y;
        if (ft > gS) gS = ft;
      }
      const kG = this.K[p0];
      let fG = 0, nfG = this.NZ[p0];
      if (gFy === gFy) { // has a floor
        const above = y - gFy;
        fG = 1 - smoothstep(0, kG, above);
        nfG *= smoothstep(0.3, 1.5, above);
      }
      const kk = kG * (1 - (accF > fG ? accF : fG));
      if (kk <= 1e-4) {
        if (gS < acc) { acc = gS; accNf = nfG; accF = fG; accMat = this.M[p0]; }
      } else {
        const h = clamp01(0.5 + 0.5 * (gS - acc) / kk); // weight of acc
        acc = gS + (acc - gS) * h - kk * h * (1 - h);
        accNf = nfG + (accNf - nfG) * h;
        accF = fG + (accF - fG) * h;
        if (h < 0.5) accMat = this.M[p0];
      }
    }

    // ---- solids (smooth max with -s) ----
    while (i < end) {
      const pi = list[i++];
      const s = this.prim(T[pi], pi * STRIDE, x, y, z);
      const ks = this.K[pi];
      const a = -acc; // air-side value in the "solid is negative" frame
      if (s - a >= ks) continue; // no effect
      if (ks <= 1e-4) { acc = -s; accNf = this.NZ[pi]; accMat = this.M[pi]; continue; }
      const h = clamp01(0.5 + 0.5 * (s - a) / ks); // weight of air side
      const m = s + (a - s) * h - ks * h * (1 - h);
      acc = -m;
      accNf = this.NZ[pi] + (accNf - this.NZ[pi]) * h;
      if (h < 0.5) accMat = this.M[pi];
    }

    this.lastMat = accMat;
    if (accNf > 1e-5 && this.amp > 0) {
      const na = this.amp * accNf;
      if (acc < this.noiseT && acc > -this.noiseT) acc += na * this.fbm(x, y, z);
      else acc += acc > 0 ? -na : na; // conservative far from the wall
    }
    return acc < this.clampV ? acc : this.clampV;
  }

  private fy = NaN;

  /** non-segment primitive distance (negative inside the primitive); sets this.fy to its floor height or NaN */
  private prim(t: number, o: number, x: number, y: number, z: number): number {
    const P = this.P;
    this.fy = NaN;
    switch (t) {
      case T_BOX: {
        const dx = x - P[o], dz = z - P[o + 2];
        const c = P[o + 7], s = P[o + 8];
        const qx = Math.abs(c * dx + s * dz) - P[o + 3];
        const qy = Math.abs(y - P[o + 1]) - P[o + 4];
        const qz = Math.abs(-s * dx + c * dz) - P[o + 5];
        const mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0, mz = qz > 0 ? qz : 0;
        const inner = Math.max(qx, qy, qz);
        if (P[o + 9] > 0) this.fy = P[o + 10];
        return Math.sqrt(mx * mx + my * my + mz * mz) + (inner < 0 ? inner : 0) - P[o + 6];
      }
      case T_ELL: {
        const px = (x - P[o]), py = (y - P[o + 1]), pz = (z - P[o + 2]);
        const rx = P[o + 3], ry = P[o + 4], rz = P[o + 5];
        const ax = px / rx, ay = py / ry, az = pz / rz;
        const bx = ax / rx, by = ay / ry, bz = az / rz;
        const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
        const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
        let s = k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
        if (P[o + 6] > 0) { const fy = P[o + 7]; this.fy = fy; if (fy - y > s) s = fy - y; }
        return s;
      }
      case T_CONE: {
        const dx = x - P[o], dz = z - P[o + 2];
        const qx = Math.sqrt(dx * dx + dz * dz), qy = y - P[o + 1];
        const h = P[o + 3], r0 = P[o + 4], r1 = P[o + 5], k2x = P[o + 6], k2y = P[o + 7];
        const rr = qy < 0 ? r0 : r1;
        const cax = qx - (qx < rr ? qx : rr), cay = Math.abs(qy) - h;
        const tt = clamp01(((r1 - qx) * k2x + (h - qy) * k2y) * P[o + 8]);
        const cbx = qx - r1 + k2x * tt, cby = qy - h + k2y * tt;
        const sg = cbx < 0 && cay < 0 ? -1 : 1;
        const da = cax * cax + cay * cay, db = cbx * cbx + cby * cby;
        if (P[o + 9] > 0) this.fy = P[o + 10];
        return sg * Math.sqrt(da < db ? da : db);
      }
      case T_OBOX: {
        const dx = x - P[o], dy = y - P[o + 1], dz = z - P[o + 2];
        const qx = Math.abs(dx * P[o + 3] + dy * P[o + 4] + dz * P[o + 5]) - P[o + 12];
        const qy = Math.abs(dx * P[o + 6] + dy * P[o + 7] + dz * P[o + 8]) - P[o + 13];
        const qz = Math.abs(dx * P[o + 9] + dy * P[o + 10] + dz * P[o + 11]) - P[o + 14];
        const mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0, mz = qz > 0 ? qz : 0;
        const inner = Math.max(qx, qy, qz);
        return Math.sqrt(mx * mx + my * my + mz * mz) + (inner < 0 ? inner : 0) - P[o + 15];
      }
      case T_STAIRS: {
        const px = x - P[o], py = y - P[o + 1], pz = z - P[o + 2];
        const dx = P[o + 3], dz = P[o + 4];
        const u = px * dx + pz * dz, w = -px * dz + pz * dx;
        const run = P[o + 5], rise = P[o + 6], n = P[o + 7], thick = P[o + 9];
        const i0 = Math.max(0, Math.min(n - 1, Math.floor(u / run)));
        let d2 = BIG;
        for (let j = Math.max(0, i0 - 2); j <= Math.min(n - 1, i0 + 2); j++) {
          const top = (j + 1) * rise, bot = j * rise - thick;
          const cu = (j + 0.5) * run, cv = (top + bot) / 2;
          const qx = Math.abs(u - cu) - run / 2, qy = Math.abs(py - cv) - (top - bot) / 2;
          const mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0;
          const dd = Math.sqrt(mx * mx + my * my) + Math.min(Math.max(qx, qy), 0);
          if (dd < d2) d2 = dd;
        }
        const dw = Math.abs(w) - P[o + 8];
        const ma = d2 > 0 ? d2 : 0, mb = dw > 0 ? dw : 0;
        return Math.min(Math.max(d2, dw), 0) + Math.sqrt(ma * ma + mb * mb);
      }
      case T_RING: {
        const dx = x - P[o], dz = z - P[o + 2];
        const qx = Math.abs(Math.sqrt(dx * dx + dz * dz) - P[o + 3]) - P[o + 4];
        const qy = Math.abs(y - P[o + 1]) - P[o + 5];
        const mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0;
        return Math.sqrt(mx * mx + my * my) + Math.min(Math.max(qx, qy), 0);
      }
      case T_HELIX: {
        const dx = x - P[o], dz = z - P[o + 1];
        const r = Math.sqrt(dx * dx + dz * dz);
        let th0 = Math.atan2(dz, dx);
        if (th0 < 0) th0 += Math.PI * 2;
        const y0 = P[o + 2], pitch = P[o + 3], thMax = P[o + 4], thick = P[o + 7];
        const k = Math.round((y + thick / 2 - y0) / pitch - th0 / (Math.PI * 2));
        const th = th0 + k * Math.PI * 2;
        const thc = th < 0 ? 0 : th > thMax ? thMax : th;
        const yTop = y0 + (thc / (Math.PI * 2)) * pitch;
        const vert = (Math.abs(y - (yTop - thick / 2)) - thick / 2) * P[o + 8];
        const rad = Math.abs(r - P[o + 5]) - P[o + 6];
        const arc = Math.abs(th - thc) * Math.max(r, P[o + 5] - P[o + 6]);
        if (arc <= 0) {
          const mx = rad > 0 ? rad : 0, my = vert > 0 ? vert : 0;
          return Math.sqrt(mx * mx + my * my) + Math.min(Math.max(rad, vert), 0);
        }
        const mx = rad > 0 ? rad : 0, my = vert > 0 ? vert : 0;
        return Math.sqrt(mx * mx + my * my + arc * arc);
      }
    }
    return BIG;
  }
}

/** March straight down from (x, yFrom, z) to the first air->rock transition (a floor).
 *  Returns the floor height, or null if none within maxDrop. Starting inside rock first
 *  descends to air. */
export function heightUnder(field: SdfField, x: number, yFrom: number, z: number, maxDrop: number): number | null {
  const L = Math.max(1, field.lipschitz);
  const yMin = yFrom - maxDrop;
  let y = yFrom;
  let d = field.eval(x, y, z);
  // in rock: step down until air
  while (d >= 0 && y > yMin) { y -= Math.max(0.05, d / L); d = field.eval(x, y, z); }
  if (y <= yMin) return null;
  // in air: sphere-trace down to rock
  let prevY = y;
  while (d < 0) {
    prevY = y;
    y -= Math.max(0.02, -d / L);
    if (y < yMin) return null;
    d = field.eval(x, y, z);
  }
  // bisect between prevY (air) and y (rock)
  let lo = y, hi = prevY;
  for (let it = 0; it < 24; it++) {
    const m = (lo + hi) / 2;
    if (field.eval(x, m, z) < 0) hi = m; else lo = m;
  }
  return (lo + hi) / 2;
}

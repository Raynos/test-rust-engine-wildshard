// What the camera's arm knows of plants, as rules. A plant is an upright
// cylinder fitted to what it draws (its crown or pads, not its trunk alone):
// the arm stops short of one, as it stops at a wall, and passes one it starts
// inside (the drifter standing in its leaves). These are not physics
// colliders: nothing else meets them, and they cost the phone's physics
// nothing. No three.js, no DOM.

/** A plant as the lens sees it: an upright cylinder, world metres. */
export interface LensShape {
  x: number;
  z: number;
  r: number;
  /** Bottom and top of the cylinder (the crown's underside and the top). */
  lo: number;
  hi: number;
}

/**
 * Fit a plant's cylinder to its drawn vertices (x, y, z triples, from vertex
 * `from` on). The radius takes the outer sprays (the 95th percentile of the
 * vertices' reach from the middle), the bottom is where the wide part starts
 * (a trunk is thin and has its own collider), the top is the top. Null for
 * nothing drawn.
 */
export function fitShape(pos: ArrayLike<number>, from = 0, to = pos.length / 3): LensShape | null {
  const n = to - from;
  if (n < 3) return null;
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  let hi = -Infinity;
  for (let i = from; i < to; i++) {
    const x = pos[i * 3]!;
    const z = pos[i * 3 + 2]!;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
    if (pos[i * 3 + 1]! > hi) hi = pos[i * 3 + 1]!;
  }
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const d: number[] = [];
  for (let i = from; i < to; i++) d.push(Math.hypot(pos[i * 3]! - cx, pos[i * 3 + 2]! - cz));
  const sorted = d.slice().sort((a, b) => a - b);
  const r = sorted[Math.min(n - 1, Math.floor(n * 0.95))]!;
  // the underside of the wide part: the 5th percentile height of what reaches past 0.4 r
  const ys: number[] = [];
  for (let i = from; i < to; i++) if (d[i - from]! > r * 0.4) ys.push(pos[i * 3 + 1]!);
  if (!ys.length) return null;
  ys.sort((a, b) => a - b);
  const lo = ys[Math.floor(ys.length * 0.05)]!;
  return { x: cx, z: cz, r, lo, hi };
}

/**
 * A plant's cylinder carried by an instance matrix (column-major, as three's
 * Matrix4.elements): its middle moved and turned, its radius and heights
 * scaled. A lean is ignored.
 */
export function placeShape(s: LensShape, e: ArrayLike<number>): LensShape {
  const sxz = Math.hypot(e[0]!, e[1]!, e[2]!);
  const sy = Math.hypot(e[4]!, e[5]!, e[6]!);
  return {
    x: e[0]! * s.x + e[8]! * s.z + e[12]!,
    z: e[2]! * s.x + e[10]! * s.z + e[14]!,
    r: s.r * sxz,
    lo: e[13]! + s.lo * sy,
    hi: e[13]! + s.hi * sy,
  };
}

/** Is the point within `pad` of the cylinder (inside it, or closer than `pad` to it)? */
export function inShape(s: LensShape, x: number, y: number, z: number, pad = 0): boolean {
  return y > s.lo - pad && y < s.hi + pad && Math.hypot(x - s.x, z - s.z) < s.r + pad;
}

/**
 * Sweep a ball of radius `rad` from `o` along the unit direction `d` for `len`:
 * how far it goes before it touches the cylinder (`len` if it never does). A
 * sweep that starts touching it passes it (`len`): the drifter is in its leaves,
 * and the eye is not to be held in his collar. The cylinder is grown by `rad`
 * all round, square at the rims.
 */
export function sweepShape(s: LensShape, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, len: number, rad: number): number {
  const R = s.r + rad;
  const lo = s.lo - rad;
  const hi = s.hi + rad;
  const px = ox - s.x;
  const pz = oz - s.z;
  // inside the grown cylinder at the start: passed
  if (oy > lo && oy < hi && px * px + pz * pz < R * R) return len;
  // the span of t inside the infinite upright cylinder
  let t0 = -Infinity;
  let t1 = Infinity;
  const a = dx * dx + dz * dz;
  if (a < 1e-9) {
    if (px * px + pz * pz >= R * R) return len;
  } else {
    const b = px * dx + pz * dz;
    const c = px * px + pz * pz - R * R;
    const disc = b * b - a * c;
    if (disc < 0) return len;
    const q = Math.sqrt(disc);
    t0 = (-b - q) / a;
    t1 = (-b + q) / a;
  }
  // and inside the slab between bottom and top
  if (Math.abs(dy) < 1e-9) {
    if (oy <= lo || oy >= hi) return len;
  } else {
    let s0 = (lo - oy) / dy;
    let s1 = (hi - oy) / dy;
    if (s0 > s1) [s0, s1] = [s1, s0];
    t0 = Math.max(t0, s0);
    t1 = Math.min(t1, s1);
  }
  if (t0 > t1 || t1 < 0 || t0 > len) return len;
  return Math.max(0, t0);
}

/** Plants by square of the ground, for asking only those near the arm. */
export class ShapeGrid<T = unknown> {
  private cells = new Map<number, number[]>();
  readonly shapes: LensShape[] = [];
  readonly refs: (T | undefined)[] = [];
  readonly cell: number = 8;
  constructor(cell = 8) { this.cell = cell;}

  private key(ix: number, iz: number): number {
    return (ix + 32768) * 65536 + (iz + 32768);
  }

  add(s: LensShape, ref?: T): number {
    const i = this.shapes.length;
    this.shapes.push(s);
    this.refs.push(ref);
    const c = this.cell;
    for (let ix = Math.floor((s.x - s.r) / c); ix <= Math.floor((s.x + s.r) / c); ix++)
      for (let iz = Math.floor((s.z - s.r) / c); iz <= Math.floor((s.z + s.r) / c); iz++) {
        const k = this.key(ix, iz);
        let l = this.cells.get(k);
        if (!l) this.cells.set(k, (l = []));
        l.push(i);
      }
    return i;
  }

  /** Each plant (once) whose square meets the box from (x0, z0) to (x1, z1). */
  near(x0: number, z0: number, x1: number, z1: number, out: number[] = []): number[] {
    out.length = 0;
    const c = this.cell;
    const seen = this.seen;
    seen.clear();
    for (let ix = Math.floor(Math.min(x0, x1) / c); ix <= Math.floor(Math.max(x0, x1) / c); ix++)
      for (let iz = Math.floor(Math.min(z0, z1) / c); iz <= Math.floor(Math.max(z0, z1) / c); iz++) {
        const l = this.cells.get(this.key(ix, iz));
        if (!l) continue;
        for (const i of l)
          if (!seen.has(i)) {
            seen.add(i);
            out.push(i);
          }
      }
    return out;
  }
  private seen = new Set<number>();

  /** The sweep of `sweepShape` against every plant near it: the shortest. */
  sweep(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, len: number, rad: number, only?: (ref: T | undefined) => boolean): number {
    const ex = ox + dx * len;
    const ez = oz + dz * len;
    let best = len;
    // (each plant is filed under every square it covers: the segment's own box, grown by the ball, finds it)
    for (const i of this.near(Math.min(ox, ex) - rad, Math.min(oz, ez) - rad, Math.max(ox, ex) + rad, Math.max(oz, ez) + rad, this.tmp)) {
      if (only && !only(this.refs[i])) continue;
      const t = sweepShape(this.shapes[i]!, ox, oy, oz, dx, dy, dz, best, rad);
      if (t < best) best = t;
    }
    return best;
  }
  private tmp: number[] = [];
}

/**
 * Plants modelled into the ground's cells (cactus, standing snags), noted as
 * they are built: they are no kind with instances to read back afterwards.
 * Filled by the scatter (`notePlant`), read by the camera.
 */
export const BUILT_PLANTS: LensShape[] = [];

/** Note what was modelled into `pos` from vertex `from` on as a plant (world coordinates). Draws nothing random. */
export function notePlant(pos: ArrayLike<number>, from: number): void {
  const s = fitShape(pos, from);
  // (a barrel cactus under a knee never reaches the arm: the lens looks over it)
  if (s && s.hi - s.lo > 0.8) BUILT_PLANTS.push(s);
}

/** Kinds that are plants, by name: what stands up off the ground and has leaves, pads or arms. */
export const PLANT_KIND = /^(juniper|cottonwood|mesquite|willow|saguaro|pear|barrel|cholla|dead|ocotillo|yucca|agave|sage|reeds|bunch|tumble)/;

/** The nearest a plant that fades (an instance) holds the arm, metres: inside this it fades instead. */
export const FADE_FLOOR = 2.2;
/** The nearest a cactus built into the cells holds it: it cannot fade, so the arm cranes over it, but never collapses into him. */
export const BUILT_FLOOR = 1.2;

/**
 * Where plants hold an arm `len` long, given where it first meets a plant
 * built into the cells (`built`) and one that can fade (`fades`): at each,
 * but no nearer than its floor. Distances from the arm's root, metres.
 */
export function holdAt(len: number, built: number, fades: number): number {
  return Math.min(Math.max(built, Math.min(BUILT_FLOOR, len)), Math.max(fades, Math.min(FADE_FLOOR, len)));
}

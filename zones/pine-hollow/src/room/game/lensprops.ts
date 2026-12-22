// Lane R4-A: the small built things the third-person lens must never sit in or against: lanterns, lamp
// arms, beams, signs, rails, planks, the pieces of a stall. They have no collider (the hunter walks
// through or under them), so the camera arm's sweep never met them, and the blind review found the lens
// inside the lodge's porch lantern. Every piece the site kit draws without a collider is listed here as
// an oriented box, with how far the lens is kept from it: by the share of the picture the piece would
// fill (its two larger sizes against the view's width and height at that distance), not by its
// thickness alone. A lantern is kept about 0.35 m off, a long beam half a metre. A piece far off on
// the arm is looked past; only the lens's own place is asked (src/game/rig.ts keepClear).
// Pure numbers and a grid: no three.js, no Rapier (a few tens of thousands of static colliders would
// cost every physics step).

/** The share of the picture a piece may fill at the lens, and the clearance's bounds, metres. */
export const PROP_CLEAR = { share: 0.08, min: 0.3, max: 0.5, tanH: 0.92, tanV: 0.577 } as const;

/**
 * How far the lens is kept from a piece whose full sizes are a, b, c (any order): the distance at which
 * its face (the two larger sizes) fills `share` of a picture `tanH` by `tanV` (half-angle tangents,
 * the desktop view's), clamped to [min, max].
 */
export function clearFor(a: number, b: number, c: number): number {
  const s = [a, b, c].sort((p, q) => p - q), big = s[2], mid = s[1];
  const fill = (d: number): number => Math.min(1, big / (2 * d * PROP_CLEAR.tanH)) * Math.min(1, mid / (2 * d * PROP_CLEAR.tanV));
  let lo = 0.01, hi: number = PROP_CLEAR.max;
  if (fill(hi) > PROP_CLEAR.share) return PROP_CLEAR.max;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (fill(m) > PROP_CLEAR.share) lo = m; else hi = m; }
  return Math.max(PROP_CLEAR.min, hi);
}

interface Prop { cx: number; cy: number; cz: number; /** rows of the box's rotation (world to box) */ r: number[]; hx: number; hy: number; hz: number; clear: number; tag: string }

const CELL = 2;
const key = (i: number, k: number): number => (i + 4096) * 8192 + (k + 4096);

/** The list and its grid (2 m cells on the ground plane). */
export class LensProps {
  readonly list: Prop[] = [];
  private readonly grid = new Map<number, number[]>();

  /**
   * Add a piece: centre, rotation as a column-major 3x3 or 4x4 matrix's elements (box to world), half
   * sizes. Pieces smaller than 3 cm every way are left out (a nail head, a rope's knot).
   */
  add(cx: number, cy: number, cz: number, m: ArrayLike<number>, hx: number, hy: number, hz: number, tag = ''): void {
    if (Math.max(hx, hy, hz) < 0.015) return;
    const s = m.length >= 16 ? 4 : 3;
    // columns of the rotation (box axes in world); normalised (a scaled matrix is not expected)
    const ax = [m[0], m[1], m[2]], ay = [m[s], m[s + 1], m[s + 2]], az = [m[2 * s], m[2 * s + 1], m[2 * s + 2]];
    for (const v of [ax, ay, az]) { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; }
    const clear = clearFor(hx * 2, hy * 2, hz * 2);
    const p: Prop = { cx, cy, cz, r: [...ax, ...ay, ...az], hx, hy, hz, clear, tag };
    const i = this.list.push(p) - 1;
    // the box's reach on the ground plane, grown by its clearance
    const ex = Math.abs(ax[0]) * hx + Math.abs(ay[0]) * hy + Math.abs(az[0]) * hz + clear;
    const ez = Math.abs(ax[2]) * hx + Math.abs(ay[2]) * hy + Math.abs(az[2]) * hz + clear;
    for (let gi = Math.floor((cx - ex) / CELL); gi <= Math.floor((cx + ex) / CELL); gi++)
      for (let gk = Math.floor((cz - ez) / CELL); gk <= Math.floor((cz + ez) / CELL); gk++) {
        const k = key(gi, gk); let c = this.grid.get(k); if (!c) this.grid.set(k, (c = [])); c.push(i);
      }
  }

  /** The distance from a point to a piece's box (0 inside). */
  static dist(p: Prop, x: number, y: number, z: number): number {
    const dx = x - p.cx, dy = y - p.cy, dz = z - p.cz, r = p.r;
    const u = Math.max(0, Math.abs(dx * r[0] + dy * r[1] + dz * r[2]) - p.hx);
    const v = Math.max(0, Math.abs(dx * r[3] + dy * r[4] + dz * r[5]) - p.hy);
    const w = Math.max(0, Math.abs(dx * r[6] + dy * r[7] + dz * r[8]) - p.hz);
    return Math.hypot(u, v, w);
  }

  /** The first piece the lens at (x, y, z) is nearer than its clearance to (`pad` more), or null. */
  at(x: number, y: number, z: number, pad = 0): Prop | null {
    const c = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!c) return null;
    for (const i of c) { const p = this.list[i]; if (LensProps.dist(p, x, y, z) < p.clear + pad) return p; }
    return null;
  }

  /** Is there a piece at least `minHalf` across (half its largest size) within `pad` of (x, y, z)? For the
   *  line from the lens to the hunter: a hide hung on a stall's frame there hides her whole. */
  blocks(x: number, y: number, z: number, minHalf: number, pad = 0.03): boolean {
    const c = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!c) return false;
    for (const i of c) { const p = this.list[i]; if (Math.max(p.hx, p.hy, p.hz) >= minHalf && LensProps.dist(p, x, y, z) < pad) return true; }
    return false;
  }

  private stamp = new Uint32Array(0); private pass = 0;
  /** The nearest distance along a ray (unit `d`) from (ox, oy, oz) at which it enters a piece at least
   *  `minHalf` across (half its largest size), up to `maxT`; Infinity if none. For the talk shot's
   *  measure of how much of the picture an awning or a beam covers. */
  ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number, minHalf: number): number {
    if (this.stamp.length < this.list.length) this.stamp = new Uint32Array(this.list.length + 1024);
    const pass = ++this.pass; let best = Infinity;
    const steps = Math.ceil(maxT / (CELL * 0.5));
    let lastKey = NaN;
    for (let k = 0; k <= steps; k++) {
      const t = Math.min(maxT, k * CELL * 0.5);
      const ck = key(Math.floor((ox + dx * t) / CELL), Math.floor((oz + dz * t) / CELL));
      if (ck === lastKey) continue; lastKey = ck;
      const c = this.grid.get(ck); if (!c) continue;
      for (const i of c) {
        if (this.stamp[i] === pass) continue; this.stamp[i] = pass;
        const p = this.list[i]; if (Math.max(p.hx, p.hy, p.hz) < minHalf) continue;
        const h = slab(p, ox, oy, oz, dx, dy, dz); if (h < best && h <= maxT) best = h;
      }
    }
    return best;
  }
}

/** Where a ray enters a piece's box (0 if it starts inside), or Infinity. */
function slab(p: Prop, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): number {
  const r = p.r, qx = ox - p.cx, qy = oy - p.cy, qz = oz - p.cz;
  let lo = -Infinity, hi = Infinity;
  for (let a = 0; a < 3; a++) {
    const o = qx * r[a * 3] + qy * r[a * 3 + 1] + qz * r[a * 3 + 2], v = dx * r[a * 3] + dy * r[a * 3 + 1] + dz * r[a * 3 + 2];
    const h = a === 0 ? p.hx : a === 1 ? p.hy : p.hz;
    if (Math.abs(v) < 1e-9) { if (Math.abs(o) > h) return Infinity; continue; }
    let t0 = (-h - o) / v, t1 = (h - o) / v; if (t0 > t1) { const s = t0; t0 = t1; t1 = s; }
    if (t0 > lo) lo = t0; if (t1 < hi) hi = t1; if (lo > hi) return Infinity;
  }
  return hi < 0 ? Infinity : Math.max(0, lo);
}

/** Every site's pieces (src/world/kit.ts adds them as it finishes a site). */
export const LENS_PROPS = new LensProps();

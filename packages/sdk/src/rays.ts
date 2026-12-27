// The light the cook gives a point: how much of the sun and of the sky gets there past everything that stands around (crates/cook/src/light.rs).
// What throws shade is a tree of boxes over the things, and one over the triangles of each shape.
import { Matrix4, Vector3, type BufferGeometry } from 'three';

/** Rays to the sky from a point, metres off the surface, and how far shade reaches: the cook's own numbers. */
export const RAYS = 48, LIFT = .02, SKY_REACH = 250, SUN_REACH = 2000;
/** Evenly spread directions, the same at every point. */
export const SKY: readonly Vector3[] = Array.from({ length: RAYS }, (_, i) => { const y = 1 - (i + .5) * 2 / RAYS, r = Math.sqrt(1 - y * y); return new Vector3(r * Math.cos(i * 2.399963), y, r * Math.sin(i * 2.399963)); });
/** Four rays in a narrow cone round the sun, whose edge makes shadows a little soft. */
export function sunRays(sun: Vector3): Vector3[] {
  const to = sun.clone().normalize(), side = new Vector3(Math.abs(to.y) < .9 ? 0 : 1, Math.abs(to.y) < .9 ? 1 : 0, 0).cross(to).normalize(), up = new Vector3().crossVectors(to, side);
  return [0, 1, 2, 3].map((k) => to.clone().addScaledVector(side, Math.cos(k * 2.4) * .012).addScaledVector(up, Math.sin(k * 2.4) * .012).normalize());
}
/** Where the sun's rays start from a surface: so far out along its normal, and so much on towards the sun. */
export interface Start { lift: number; on: Vector3 }
/** Without an offset of the sun's own it is the cook's 2 cm, and an offset is never less than that. */
export const startOf = (sun?: Vector3, offset?: { normal: number; along: number }): Start => ({ lift: Math.max(LIFT, offset?.normal ?? 0), on: sun ? sun.clone().normalize().multiplyScalar(offset?.along ?? 0) : new Vector3() });
const NEAR = startOf();
/** The share of the sun, 0 to 1, that reaches a point just over a surface. `spots` lie closely round it. */
export function sunAt(shades: Shades, spots: readonly Vector3[], n: Vector3, rays: readonly Vector3[], p = new Vector3(), { lift, on }: Start = NEAR): number {
  let lit = 0; rays.forEach((d, k) => { if (!shades.blocked(p.copy(spots[k % spots.length]).addScaledVector(n, lift).add(on), d, SUN_REACH, -1)) lit++; }); return lit / rays.length;
}
/** The share of the sky, 0 to 1. */
export function skyAt(shades: Shades, spots: readonly Vector3[], n: Vector3, p = new Vector3()): number {
  let all = 0, open = 0; SKY.forEach((d, k) => { const w = d.dot(n); if (w <= .05) return; all += w; if (!shades.blocked(p.copy(spots[k % spots.length]).addScaledVector(n, LIFT), d, SKY_REACH, -1)) open += w; }); return all ? open / all : 1;
}


interface Tree { box: Float32Array; next: Int32Array; from: Int32Array; many: Int32Array; order: Uint32Array }
function tree(n: number, low: Float32Array, high: Float32Array): Tree {
  const order = Uint32Array.from({ length: n }, (_, i) => i), box: number[] = [], next: number[] = [], from: number[] = [], many: number[] = [];
  const build = (a: number, b: number): void => {
    const id = next.push(-1) - 1, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], cl = [Infinity, Infinity, Infinity], ch = [-Infinity, -Infinity, -Infinity]; from.push(a); many.push(b - a);
    for (let i = a; i < b; i++) for (let k = 0; k < 3; k++) { const l = low[order[i] * 3 + k], h = high[order[i] * 3 + k], c = l + h; if (l < lo[k]) lo[k] = l; if (h > hi[k]) hi[k] = h; if (c < cl[k]) cl[k] = c; if (c > ch[k]) ch[k] = c; }
    box.push(...lo, ...hi); if (b - a <= 4) return;
    const wide = [0, 1, 2].map((k) => ch[k] - cl[k]), k = wide.indexOf(Math.max(...wide)), cut = (cl[k] + ch[k]) / 2; let i = a, j = b - 1;
    while (i <= j) { const o = order[i]; if (low[o * 3 + k] + high[o * 3 + k] < cut) i++; else { order[i] = order[j]; order[j--] = o; } }
    if (i === a || i === b) i = (a + b) >> 1;
    build(a, i); next[id] = next.length; build(i, b);
  };
  if (n) build(0, n);
  return { box: Float32Array.from(box), next: Int32Array.from(next), from: Int32Array.from(from), many: Int32Array.from(many), order };
}
/** Asks `hit` about everything whose box the ray meets, until one says yes. */
function meets(t: Tree, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, reach: number, stack: Int32Array, hit: (i: number) => boolean): boolean {
  if (!t.next.length) return false;
  const B = t.box, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let top = 0; stack[top++] = 0;
  while (top) {
    const q = stack[--top], b = q * 6, x0 = (B[b] - ox) * ix, x1 = (B[b + 3] - ox) * ix, y0 = (B[b + 1] - oy) * iy, y1 = (B[b + 4] - oy) * iy, z0 = (B[b + 2] - oz) * iz, z1 = (B[b + 5] - oz) * iz;
    if (Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0) > Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), reach)) continue;
    if (t.next[q] >= 0) { stack[top++] = t.next[q]; stack[top++] = q + 1; continue; }
    for (let i = t.from[q], e = i + t.many[q]; i < e; i++) if (hit(t.order[i])) return true;
  }
  return false;
}
/** Where a ray meets a triangle, and whether it is the back that it meets. */
function cross(T: Float32Array, v: number, x: number, y: number, z: number, dx: number, dy: number, dz: number): { far: number; back: boolean; u: number; w: number } | null {
  const ax = T[v + 3] - T[v], ay = T[v + 4] - T[v + 1], az = T[v + 5] - T[v + 2], bx = T[v + 6] - T[v], by = T[v + 7] - T[v + 1], bz = T[v + 8] - T[v + 2];
  const px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz; if (Math.abs(det) < 1e-14) return null;
  const sx = x - T[v], sy = y - T[v + 1], sz = z - T[v + 2], u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) return null;
  const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, w = (dx * qx + dy * qy + dz * qz) / det; if (w < 0 || u + w > 1) return null;
  const far = (bx * qx + by * qy + bz * qz) / det; return far > 1e-4 ? { far, back: det < 0, u, w } : null;
}
export interface Met { caster: number; triangle: number; far: number; u: number; w: number }
export interface Shape { at: Float32Array; tree: Tree; low: number[]; high: number[] }
export class Shades {
  readonly casters: { shape: Shape; back: number[]; casts: boolean }[] = [];
  private readonly shapes = new Map<BufferGeometry, Shape>(); private readonly low: number[] = []; private readonly high: number[] = [];
  private top!: Tree; private readonly outer = new Int32Array(128); private readonly inner = new Int32Array(128);
  /** `casts`: false if the sun shines through it, and only the sky's light doesn't. */
  add(g: BufferGeometry, m: Matrix4, casts = true): void {
    let s = this.shapes.get(g);
    if (!s) {
      const P = g.getAttribute('position'), I = g.index?.array, n = I ? I.length : P.count, at = new Float32Array(n * 3), lo = new Float32Array(n), hi = new Float32Array(n), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < n; i++) { const v = I ? I[i] : i; at[i * 3] = P.getX(v); at[i * 3 + 1] = P.getY(v); at[i * 3 + 2] = P.getZ(v); }
      for (let t = 0; t < n; t += 3) for (let k = 0; k < 3; k++) { const q = [at[t * 3 + k], at[t * 3 + 3 + k], at[t * 3 + 6 + k]]; lo[t + k] = Math.min(...q); hi[t + k] = Math.max(...q); low[k] = Math.min(low[k], lo[t + k]); high[k] = Math.max(high[k], hi[t + k]); }
      this.shapes.set(g, (s = { at, tree: tree(n / 3, lo, hi), low, high }));
    }
    const c = new Vector3(), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < 8; k++) { c.set(k & 1 ? s.high[0] : s.low[0], k & 2 ? s.high[1] : s.low[1], k & 4 ? s.high[2] : s.low[2]).applyMatrix4(m); for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], c.getComponent(j)); hi[j] = Math.max(hi[j], c.getComponent(j)); } }
    // A thing scaled to nothing is hidden: it keeps its number, and no ray finds it.
    const flat = Math.abs(m.determinant()) < 1e-12; this.casters.push({ shape: s, back: flat ? [] : [...m.clone().invert().elements], casts }); this.low.push(...(flat ? [1e9, 1e9, 1e9] : lo)); this.high.push(...(flat ? [1e9, 1e9, 1e9] : hi));
  }
  close(): void { this.top = tree(this.casters.length, Float32Array.from(this.low), Float32Array.from(this.high)); }
  /** Whether a point is under the ground or inside something: the first face over it, within 1.5 m, shows it its back. */
  inside(p: Vector3, but: number): boolean {
    let near = 1.5, back = false;
    meets(this.top, p.x, p.y, p.z, 0, 1, 0, near, this.outer, (i) => {
      const { shape, back: m } = this.casters[i]; if (i === but || !m.length) return false;
      const x = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], y = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13], z = m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14], mirrored = new Matrix4().fromArray(m).determinant() < 0;
      return meets(shape.tree, x, y, z, m[4], m[5], m[6], near, this.inner, (t) => { const h = cross(shape.at, t * 9, x, y, z, m[4], m[5], m[6]); if (h && h.far < near) { near = h.far; back = h.back !== mirrored; } return false; });
    });
    return back;
  }
  /** Whether anything stands in the way from `p` along `d`, leaving out one caster by its number. As far as `SUN_REACH` it is the sun that is asked for. */
  blocked(p: Vector3, d: Vector3, reach: number, but: number): boolean {
    return meets(this.top, p.x, p.y, p.z, d.x, d.y, d.z, reach, this.outer, (i) => {
      const { shape, back: m, casts } = this.casters[i]; if (i === but || !m.length || !casts && reach === SUN_REACH) return false;
      const x = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], y = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13], z = m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14];
      const dx = m[0] * d.x + m[4] * d.y + m[8] * d.z, dy = m[1] * d.x + m[5] * d.y + m[9] * d.z, dz = m[2] * d.x + m[6] * d.y + m[10] * d.z, T = shape.at;
      return meets(shape.tree, x, y, z, dx, dy, dz, reach, this.inner, (t) => { const h = cross(T, t * 9, x, y, z, dx, dy, dz); return !!h && h.far < reach; });
    });
  }
  /** The first face a ray meets: which caster, which of its triangles, how far, and the shares of that triangle's second and third corner. */
  first(p: Vector3, d: Vector3, reach: number): Met | null {
    let met: Met | null = null, near = reach;
    meets(this.top, p.x, p.y, p.z, d.x, d.y, d.z, reach, this.outer, (i) => {
      const { shape, back: m } = this.casters[i]; if (!m.length) return false;
      const x = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], y = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13], z = m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14];
      const dx = m[0] * d.x + m[4] * d.y + m[8] * d.z, dy = m[1] * d.x + m[5] * d.y + m[9] * d.z, dz = m[2] * d.x + m[6] * d.y + m[10] * d.z, T = shape.at;
      meets(shape.tree, x, y, z, dx, dy, dz, near, this.inner, (t) => { const h = cross(T, t * 9, x, y, z, dx, dy, dz); if (h && h.far < near) { near = h.far; met = { caster: i, triangle: t, far: h.far, u: h.u, w: h.w }; } return false; });
      return false;
    });
    return met;
  }
}

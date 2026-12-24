// Copies instead of welded shapes. The cook works out sun and sky for each corner of what stands once, but gives a copy one light for all
// of it, so a copy would lose the shade its own parts throw. Here copies that face almost the same way share a shape that carries that shade.
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';

/** One thing to place: where its shape goes, and how much brighter it is than its kind. */
export interface Place { m: Matrix4; tone: number }
/** A shape and where it stands. `own` says that its points carry their own light. */
export interface Shared { g: BufferGeometry; at: Place[]; own: boolean }
/** Radians a copy may be turned from the way its shape was lit for. */
const TURN = .13;
/** The cook welds fewer triangles than this itself, and lights them corner by corner. */
const WELDS = 20_000;

/** Splits places into groups that face alike, and lights a shape for each. `extra` is the attribute whose fourth number becomes the sun;
 *  the sky goes into the colour's fourth. */
export function shared(shape: BufferGeometry, places: readonly Place[], sun: readonly number[], extra: string): Shared[] {
  const turn = (m: Matrix4): number => Math.atan2(m.elements[8], m.elements[10]), left = [...places].sort((a, b) => turn(a.m) - turn(b.m)), out: Shared[] = [];
  while (left.length) {
    const from = turn(left[0].m); let n = 1; while (n < left.length && turn(left[n].m) - from < TURN * 2) n++;
    const at = left.splice(0, n), own = n >= 3 && n * shape.index!.count / 3 >= WELDS;
    out.push({ g: lit(shape, extra, own ? new Vector3(...sun).applyMatrix4(new Matrix4().makeRotationY(-(turn(at[0].m) + turn(at[n - 1].m)) / 2)) : null), at, own });
  }
  return out;
}

/** A copy of the shape with its own sun and sky, standing on flat ground at y 0. */
function lit(shape: BufferGeometry, extra: string, sun: Vector3 | null): BufferGeometry {
  const g = shape.clone(), P = g.getAttribute('position') as BufferAttribute, N = g.getAttribute('normal'), I = g.index!.array, was = g.getAttribute(extra), old = g.getAttribute('color'), n = P.count;
  const more = new Float32Array(n * 4), colour = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { more[i * 4 + k] = was.getComponent(i, k); colour[i * 4 + k] = old.getComponent(i, k); } more[i * 4 + 3] = colour[i * 4 + 3] = 1; }
  g.setAttribute(extra, new BufferAttribute(more, 4)); g.setAttribute('color', new BufferAttribute(colour, 4));
  if (!sun) return g;
  const rays = new Rays(P.array as Float32Array, I), around: number[][] = Array.from({ length: n }, () => []);
  for (let t = 0; t < I.length; t++) if (around[I[t]].length < 6) around[I[t]].push(t - t % 3);
  // The cook's own way (crates/cook/src/light.rs): a fifth of the way into the faces round a point, 2 cm off, four rays to the sun and 48 to the sky.
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), p = new Vector3(), q = new Vector3(), d = new Vector3(), side = new Vector3(-sun.z, 0, sun.x).normalize(), up = new Vector3().crossVectors(sun, side);
  const sky = Array.from({ length: 48 }, (_, i) => { const y = 1 - (i + .5) * 2 / 48, r = Math.sqrt(1 - y * y); return new Vector3(r * Math.cos(i * 2.399963), y, r * Math.sin(i * 2.399963)); });
  for (let i = 0; i < n; i++) {
    const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i), spots = around[i].map((t) => {
      p.fromBufferAttribute(P, i); q.copy(a.fromBufferAttribute(P, I[t])).add(b.fromBufferAttribute(P, I[t + 1])).add(c.fromBufferAttribute(P, I[t + 2])).divideScalar(3).sub(p).multiplyScalar(.2);
      return new Vector3(p.x + q.x + nx * .02, p.y + q.y + ny * .02, p.z + q.z + nz * .02);
    });
    if (!spots.length) continue;
    const clear = (o: Vector3, way: Vector3): boolean => !(way.y < 0 && o.y + way.y * 250 < 0) && !rays.hit(o, way);
    const many = Math.max(4, spots.length); let sunny = 0, open = 0, all = 0;
    for (let k = 0; k < many; k++) { d.copy(sun).addScaledVector(side, Math.cos(k * 2.4) * .012).addScaledVector(up, Math.sin(k * 2.4) * .012).normalize(); if (clear(spots[k % spots.length], d)) sunny += 1 / many; }
    sky.forEach((way, k) => { const w = way.x * nx + way.y * ny + way.z * nz; if (w > .05) { all += w; if (clear(spots[k % spots.length], way)) open += w; } });
    more[i * 4 + 3] = sunny; colour[i * 4 + 3] = all ? open / all : 1;
  }
  return g;
}

/** Whether a ray hits a shape: triangles in a grid of boxes, walked through box by box. */
class Rays {
  private readonly min = [Infinity, Infinity, Infinity]; private readonly size: number; private readonly n: number[]; private readonly cells: number[][]; private readonly p: Float32Array; private readonly index: ArrayLike<number>;
  constructor(p: Float32Array, index: ArrayLike<number>) {
    this.p = p; this.index = index; const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i++) { this.min[i % 3] = Math.min(this.min[i % 3], p[i] - 1e-3); max[i % 3] = Math.max(max[i % 3], p[i] + 1e-3); }
    this.size = Math.cbrt((max[0] - this.min[0]) * (max[1] - this.min[1]) * (max[2] - this.min[2]) / Math.max(1, index.length / 12)); this.n = max.map((v, k) => Math.max(1, Math.ceil((v - this.min[k]) / this.size)));
    this.cells = Array.from({ length: this.n[0] * this.n[1] * this.n[2] }, () => []);
    for (let t = 0; t < index.length; t += 3) {
      const low = [0, 1, 2].map((k) => Math.floor((Math.min(p[index[t] * 3 + k], p[index[t + 1] * 3 + k], p[index[t + 2] * 3 + k]) - this.min[k]) / this.size)), high = [0, 1, 2].map((k) => Math.floor((Math.max(p[index[t] * 3 + k], p[index[t + 1] * 3 + k], p[index[t + 2] * 3 + k]) - this.min[k]) / this.size));
      for (let x = low[0]; x <= high[0]; x++) for (let y = low[1]; y <= high[1]; y++) for (let z = low[2]; z <= high[2]; z++) this.cells[(x * this.n[1] + y) * this.n[2] + z].push(t);
    }
  }
  hit(o: Vector3, d: Vector3): boolean {
    const from = [o.x, o.y, o.z], way = [d.x, d.y, d.z], at = [0, 0, 0], step = [0, 0, 0], next = [0, 0, 0], each = [0, 0, 0]; let start = 0, end = Infinity;
    for (let k = 0; k < 3; k++) { const a = (this.min[k] - from[k]) / way[k], b = (this.min[k] + this.n[k] * this.size - from[k]) / way[k]; if (way[k] === 0) { if (from[k] < this.min[k] || from[k] > this.min[k] + this.n[k] * this.size) return false; continue; } start = Math.max(start, Math.min(a, b)); end = Math.min(end, Math.max(a, b)); }
    if (start > end) return false;
    for (let k = 0; k < 3; k++) { at[k] = Math.min(this.n[k] - 1, Math.max(0, Math.floor((from[k] + way[k] * start - this.min[k]) / this.size))); step[k] = Math.sign(way[k]); each[k] = way[k] ? this.size / Math.abs(way[k]) : Infinity; next[k] = way[k] ? (this.min[k] + (at[k] + (way[k] > 0 ? 1 : 0)) * this.size - from[k]) / way[k] : Infinity; }
    for (;;) {
      for (const t of this.cells[(at[0] * this.n[1] + at[1]) * this.n[2] + at[2]]) if (this.meets(t, o, d)) return true;
      const k = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2; at[k] += step[k]; if (at[k] < 0 || at[k] >= this.n[k]) return false; next[k] += each[k];
    }
  }
  private meets(t: number, o: Vector3, d: Vector3): boolean {
    const p = this.p, a = this.index[t] * 3, b = this.index[t + 1] * 3, c = this.index[t + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const hx = d.y * vz - d.z * vy, hy = d.z * vx - d.x * vz, hz = d.x * vy - d.y * vx, det = ux * hx + uy * hy + uz * hz; if (Math.abs(det) < 1e-12) return false;
    const sx = o.x - p[a], sy = o.y - p[a + 1], sz = o.z - p[a + 2], u = (sx * hx + sy * hy + sz * hz) / det; if (u < 0 || u > 1) return false;
    const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (d.x * qx + d.y * qy + d.z * qz) / det; return v >= 0 && u + v <= 1 && (vx * qx + vy * qy + vz * qz) / det > 1e-4;
  }
}

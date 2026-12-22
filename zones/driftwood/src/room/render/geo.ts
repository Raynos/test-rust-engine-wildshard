// Geometry kit: build vertex-coloured meshes out of primitives. Everything is non-indexed.
// The V2 look (docs/LOOK.md) is smooth anime cel: build() gives faces that meet at less than the crease
// angle a shared normal and a blended colour. Under `?look=old` it is the faceted kit it was: one flat
// colour per face (jittered a little) and flat normals.

import * as THREE from 'three';
import { rng } from '../world/noise.ts';
import { LOOK_NEW } from './look.ts';

export type ColorFn = (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color | number;
export type ColorSpec = number | THREE.Color | ColorFn;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _n = new THREE.Vector3(), _cen = new THREE.Vector3();
const _col = new THREE.Color();

/** Transform helper: translate, rotate (XYZ euler), scale. */
export function T(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
}

export interface AddOpts {
  /** per-face lightness jitter, e.g. 0.06 */
  jitter?: number;
  /** vertical gradient: multiply colour by lerp(lo, hi) over the part's height */
  grad?: [number, number];
  /** displace vertices by seeded noise (rocks) */
  wobble?: number;
  /** colour per vertex instead of per face (smooth gradients) */
  smooth?: boolean;
  /** keep these faces as chiselled planes under the cel look (rock, crystal): no shared normals */
  facet?: boolean;
}

export class Builder {
  pos: number[] = [];
  col: number[] = [];
  /** triangles that keep their own flat normal (AddOpts.facet); sparse, by triangle index */
  hard: boolean[] = [];
  /** the cel look's crease angle, degrees: faces that meet at less share a normal and blend their colour.
   * 66 rounds an icosahedron, a dodecahedron and a six-sided post; a box and an octahedron stay crisp. */
  crease = 66;
  private rand: () => number;
  constructor(seed = 1) { this.rand = rng(seed); }

  get triCount(): number { return this.pos.length / 9; }

  /** Append a geometry (any three primitive), coloured and transformed. Disposes nothing. */
  add(g: THREE.BufferGeometry, color: ColorSpec, m?: THREE.Matrix4, o: AddOpts = {}): this {
    const src = g.index ? g.toNonIndexed() : g;
    const p = src.getAttribute('position') as THREE.BufferAttribute;
    const jitter = o.jitter ?? 0.05;
    let y0 = Infinity, y1 = -Infinity;
    const verts: THREE.Vector3[] = [];
    const wob = o.wobble ?? 0;
    const wobMap = new Map<string, THREE.Vector3>();
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      if (wob > 0) {
        const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
        let d = wobMap.get(key);
        if (!d) { d = new THREE.Vector3((this.rand() - 0.5) * wob, (this.rand() - 0.5) * wob, (this.rand() - 0.5) * wob); wobMap.set(key, d); }
        v.add(d);
      }
      if (m) v.applyMatrix4(m);
      verts.push(v);
      if (v.y < y0) y0 = v.y;
      if (v.y > y1) y1 = v.y;
    }
    const flip = m ? m.determinant() < 0 : false;
    for (let i = 0; i < verts.length; i += 3) {
      const a = verts[i], b = verts[flip ? i + 2 : i + 1], c = verts[flip ? i + 1 : i + 2];
      _n.subVectors(b, a).cross(_c.subVectors(c, a));
      if (_n.lengthSq() < 1e-12) continue;
      _n.normalize();
      _cen.copy(a).add(b).add(c).multiplyScalar(1 / 3);
      const j = 1 + (this.rand() - 0.5) * 2 * jitter;
      const tri = [a, b, c];
      for (let k = 0; k < 3; k++) {
        const v = tri[k];
        const at = o.smooth ? v : _cen;
        const cs = typeof color === 'function' ? color(at, _n) : color;
        if (typeof cs === 'number') _col.set(cs); else _col.copy(cs);
        let s = j;
        if (o.grad) s *= THREE.MathUtils.lerp(o.grad[0], o.grad[1], y1 > y0 ? (at.y - y0) / (y1 - y0) : 0.5);
        this.pos.push(v.x, v.y, v.z);
        this.col.push(_col.r * s, _col.g * s, _col.b * s);
      }
      if (o.facet) this.hard[this.pos.length / 9 - 1] = true;
    }
    if (src !== g) src.dispose();
    return this;
  }

  box(w: number, h: number, d: number, color: ColorSpec, m?: THREE.Matrix4, o?: AddOpts): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, m, o);
  }
  /** Cylinder standing on y = 0 (base at the origin). */
  cyl(rTop: number, rBot: number, h: number, seg: number, color: ColorSpec, m?: THREE.Matrix4, o?: AddOpts): this {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1);
    g.translate(0, h / 2, 0);
    return this.add(g, color, m, o);
  }
  cone(r: number, h: number, seg: number, color: ColorSpec, m?: THREE.Matrix4, o?: AddOpts): this {
    const g = new THREE.ConeGeometry(r, h, seg, 1);
    g.translate(0, h / 2, 0);
    return this.add(g, color, m, o);
  }
  /** Faceted ball / rock. */
  ico(r: number, detail: number, color: ColorSpec, m?: THREE.Matrix4, o?: AddOpts): this {
    return this.add(new THREE.IcosahedronGeometry(r, detail), color, m, o);
  }
  dodeca(r: number, color: ColorSpec, m?: THREE.Matrix4, o?: AddOpts): this {
    return this.add(new THREE.DodecahedronGeometry(r, 0), color, m, o);
  }
  octa(r: number, color: ColorSpec, m?: THREE.Matrix4, o?: AddOpts): this {
    return this.add(new THREE.OctahedronGeometry(r, 0), color, m, o);
  }
  /** Lathe around y from [radius, y] points. */
  lathe(profile: [number, number][], seg: number, color: ColorSpec, m?: THREE.Matrix4, o?: AddOpts): this {
    return this.add(new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(Math.max(p[0], 0.0001), p[1])), seg), color, m, o);
  }
  /** Flat double-sided-looking quad strip from points (for leaves, sails, planks). */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: ColorSpec, twoSided = false): this {
    const g = new THREE.BufferGeometry();
    const arr = [a, b, c, a, c, d];
    if (twoSided) arr.push(a, c, b, a, d, c);
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr.flatMap((v) => [v.x, v.y, v.z]), 3));
    return this.add(g, color, undefined, { jitter: 0.03 });
  }
  /** Tube along a path (ropes, vines, tentacles, trunks). */
  tube(points: THREE.Vector3[], r0: number, r1: number, seg: number, color: ColorSpec, o?: AddOpts): this {
    const curve = new THREE.CatmullRomCurve3(points);
    const n = Math.max(2, points.length * 2);
    const g = new THREE.TubeGeometry(curve, n, 1, seg, false);
    // taper: scale ring radii
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const ringSize = seg + 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const cpt = curve.getPointAt(t);
      const r = THREE.MathUtils.lerp(r0, r1, t);
      for (let k = 0; k < ringSize; k++) {
        const idx = i * ringSize + k;
        _a.fromBufferAttribute(p, idx).sub(cpt).multiplyScalar(r).add(cpt);
        p.setXYZ(idx, _a.x, _a.y, _a.z);
      }
    }
    return this.add(g, color, undefined, o);
  }

  merge(other: Builder, m?: THREE.Matrix4): this {
    const t0 = this.pos.length / 9;
    other.hard.forEach((h, i) => { if (h) this.hard[t0 + i] = true; });
    if (!m) { this.pos.push(...other.pos); this.col.push(...other.col); return this; }
    for (let i = 0; i < other.pos.length; i += 3) {
      _a.set(other.pos[i], other.pos[i + 1], other.pos[i + 2]).applyMatrix4(m);
      this.pos.push(_a.x, _a.y, _a.z);
    }
    this.col.push(...other.col);
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    if (LOOK_NEW) {
      const col = new Float32Array(this.col);
      g.setAttribute('normal', new THREE.BufferAttribute(creasedNormals(this.pos, col, this.hard, this.crease), 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.computeBoundingSphere();
      g.computeBoundingBox();
      return g;
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/**
 * The cel look's normals (bible §4.1) for a triangle soup: each corner takes the area-weighted normal of
 * every face that shares its position and meets its own face at less than `creaseDeg`. The same faces
 * blend their colour at that corner when the colours are near (a jittered flat tone becomes a soft
 * gradient; a painted stripe stays crisp). `col` is changed in place. Faces marked `hard` stay flat.
 */
export function creasedNormals(pos: ArrayLike<number>, col: Float32Array, hard: ArrayLike<boolean | undefined>, creaseDeg: number): Float32Array {
  const nv = pos.length / 3, nt = nv / 3;
  const out = new Float32Array(nv * 3);
  const fn = new Float32Array(nt * 3), fu = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const o = t * 9;
    const ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], uz = pos[o + 5] - pos[o + 2];
    const vx = pos[o + 6] - pos[o], vy = pos[o + 7] - pos[o + 1], vz = pos[o + 8] - pos[o + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
    fn[t * 3] = x; fn[t * 3 + 1] = y; fn[t * 3 + 2] = z;
    fu[t * 3] = x / l; fu[t * 3 + 1] = y / l; fu[t * 3 + 2] = z / l;
  }
  // corners that share a place, chained through an open-addressed table of quantised positions
  let size = 16;
  while (size < nv * 2) size <<= 1;
  const table = new Int32Array(size).fill(-1), next = new Int32Array(nv).fill(-1), head = new Int32Array(nv);
  const Q = 4096, qx = new Int32Array(nv), qy = new Int32Array(nv), qz = new Int32Array(nv);
  for (let i = 0; i < nv; i++) {
    const x = (qx[i] = Math.round(pos[i * 3] * Q)), y = (qy[i] = Math.round(pos[i * 3 + 1] * Q)), z = (qz[i] = Math.round(pos[i * 3 + 2] * Q));
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
    for (;;) {
      const r = table[h];
      if (r < 0) { table[h] = i; head[i] = i; break; }
      if (qx[r] === x && qy[r] === y && qz[r] === z) { head[i] = r; next[i] = next[r]; next[r] = i; break; }
      h = (h + 1) & (size - 1);
    }
  }
  const cosC = Math.cos((creaseDeg * Math.PI) / 180);
  const src = col.slice();
  for (let i = 0; i < nv; i++) {
    const t = (i / 3) | 0, ax = fu[t * 3], ay = fu[t * 3 + 1], az = fu[t * 3 + 2];
    let nx = fn[t * 3], ny = fn[t * 3 + 1], nz = fn[t * 3 + 2];
    if (!hard[t]) {
      const r0 = src[i * 3], g0 = src[i * 3 + 1], b0 = src[i * 3 + 2], tol = 0.17 * Math.max(r0, g0, b0) + 0.012;
      let cr = r0, cg = g0, cb = b0, cn = 1;
      for (let k = head[i]; k >= 0; k = next[k]) {
        const u = (k / 3) | 0;
        if (u === t || hard[u] || ax * fu[u * 3] + ay * fu[u * 3 + 1] + az * fu[u * 3 + 2] < cosC) continue;
        nx += fn[u * 3]; ny += fn[u * 3 + 1]; nz += fn[u * 3 + 2];
        const r1 = src[k * 3], g1 = src[k * 3 + 1], b1 = src[k * 3 + 2];
        if (Math.abs(r1 - r0) < tol && Math.abs(g1 - g0) < tol && Math.abs(b1 - b0) < tol) { cr += r1; cg += g1; cb += b1; cn++; }
      }
      col[i * 3] = cr / cn; col[i * 3 + 1] = cg / cn; col[i * 3 + 2] = cb / cn;
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    out[i * 3] = nx / l; out[i * 3 + 1] = ny / l; out[i * 3 + 2] = nz / l;
  }
  return out;
}

/** Mix two hex colours (in linear space), returns a Color. */
export function mixc(a: number | THREE.Color, b: number | THREE.Color, t: number): THREE.Color {
  const ca = new THREE.Color(a as any), cb = new THREE.Color(b as any);
  return ca.lerp(cb, t);
}

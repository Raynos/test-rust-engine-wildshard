// Shared kit for the non-humanoid creatures: a skinned-geometry builder (tubes along arbitrary
// paths, blobs, shards, rocks, membranes), a material with hit flash / danger glow / death
// dissolve, two-bone IK, gait helpers and the `Beast` base class that implements CreatureVisual.
//
// Body space: forward = -z, up = +y, right = +x, feet on y = 0. Metres.

import * as THREE from 'three';
import type { CreaturePose, CreatureVisual, CreatureAction } from '../../../cuts/types.ts';
import { boundRig } from '../visibility.ts';
import { atmo } from '../atmosphere.ts';
import { G } from '../../core/g.ts';
import { calcite } from './calcite.ts';
import { tackFinish } from './tackFinish.ts';

export type V3 = [number, number, number];
/** Skin binding: one bone, or [boneA, boneB, weightOfB]. */
export type Skin = number | [number, number, number];

const _c1 = new THREE.Color();
const _c2 = new THREE.Color();

export function mixc(a: number, b: number, t: number): number {
  _c1.set(a);
  _c2.set(b);
  _c1.lerp(_c2, Math.max(0, Math.min(1, t)));
  return _c1.getHex();
}
export function shadec(a: number, k: number): number {
  _c1.set(a);
  _c1.multiplyScalar(k);
  _c1.r = Math.min(1, _c1.r); _c1.g = Math.min(1, _c1.g); _c1.b = Math.min(1, _c1.b);
  return _c1.getHex();
}
export const sstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const ease = (t: number) => t * t * (3 - 2 * t);
/** 0 → 1 → 0 bump over [a, b] peaking at `peak` (all in the same units as x). */
export function bump(x: number, a: number, peak: number, b: number): number {
  if (x <= a || x >= b) return 0;
  return x < peak ? ease((x - a) / (peak - a)) : ease(1 - (x - peak) / (b - peak));
}
/** Ramp 0..1 between a and b, eased. */
export const ramp = (x: number, a: number, b: number) => ease(sat((x - a) / (b - a)));
export function damp(a: number, b: number, k: number, dt: number) {
  return a + (b - a) * (1 - Math.exp(-k * dt));
}
export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// ---------------------------------------------------------------------------------------------
// Rig definition
// ---------------------------------------------------------------------------------------------

export class RigDef {
  names: string[] = [];
  parents: number[] = [];
  /** Rest positions in body space. */
  pos: V3[] = [];
  bone(name: string, parent: number, p: V3): number {
    this.names.push(name);
    this.parents.push(parent);
    this.pos.push(p);
    return this.names.length - 1;
  }
}

// ---------------------------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------------------------

export interface Ring {
  p: V3;
  /** Half extents along the ring's side and up axes. */
  rx: number;
  ry: number;
  col: number;
  skin: Skin;
  /** Super-ellipse exponent (2 = ellipse, higher = boxier). */
  e?: number;
  glow?: number;
}
export function R(p: V3, rx: number, ry: number, col: number, skin: Skin, glow = 0, e?: number): Ring {
  return { p, rx, ry, col, skin, glow, e };
}

export interface TubeOpts {
  radial?: number;
  /** Dome height of the end caps as a fraction of the ring radius; -1 = open. */
  cap0?: number;
  cap1?: number;
  /** Fixed side axis for every ring (default: horizontal, perpendicular to the path). */
  side?: V3;
  /** Blend toward this colour on the underside (sin(angle) < 0). */
  under?: number;
  underAmt?: number;
  scale?: (ring: number, ang: number) => number;
  color?: (ring: number, ang: number, col: number) => number | null;
  shade?: (ring: number, ang: number) => number;
  glow?: (ring: number, ang: number) => number;
  disp?: (ring: number, ang: number) => V3 | null;
  skin?: (ring: number, ang: number) => Skin | null;
  flat?: boolean;
}

export class Geo {
  pos: number[] = [];
  col: number[] = [];
  si: number[] = [];
  sw: number[] = [];
  glow: number[] = [];
  idx: number[] = [];
  private flatRanges: [number, number][] = [];
  private tmp = new THREE.Color();

  vert(x: number, y: number, z: number, col: number, skin: Skin, shade = 1, glow = 0): number {
    const id = this.pos.length / 3;
    this.pos.push(x, y, z);
    this.tmp.set(col);
    this.col.push(this.tmp.r * shade, this.tmp.g * shade, this.tmp.b * shade);
    if (typeof skin === 'number') {
      this.si.push(skin, skin, 0, 0);
      this.sw.push(1, 0, 0, 0);
    } else {
      this.si.push(skin[0], skin[1], 0, 0);
      this.sw.push(1 - skin[2], skin[2], 0, 0);
    }
    this.glow.push(glow);
    return id;
  }

  /** Push triangles, flipping all of them so the first one faces away from `inside`. */
  private emit(tris: number[], inside: V3, flat: boolean) {
    const p = this.pos;
    let flip = false;
    for (let i = 0; i < tris.length; i += 3) {
      const ia = tris[i], ib = tris[i + 1], ic = tris[i + 2];
      const ax = p[ib * 3] - p[ia * 3], ay = p[ib * 3 + 1] - p[ia * 3 + 1], az = p[ib * 3 + 2] - p[ia * 3 + 2];
      const bx = p[ic * 3] - p[ia * 3], by = p[ic * 3 + 1] - p[ia * 3 + 1], bz = p[ic * 3 + 2] - p[ia * 3 + 2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      if (nx * nx + ny * ny + nz * nz < 1e-14) continue;
      const cx = (p[ia * 3] + p[ib * 3] + p[ic * 3]) / 3 - inside[0];
      const cy = (p[ia * 3 + 1] + p[ib * 3 + 1] + p[ic * 3 + 1]) / 3 - inside[1];
      const cz = (p[ia * 3 + 2] + p[ib * 3 + 2] + p[ic * 3 + 2]) / 3 - inside[2];
      const d = nx * cx + ny * cy + nz * cz;
      if (Math.abs(d) < 1e-12) continue;
      flip = d < 0;
      break;
    }
    const start = this.idx.length;
    for (let i = 0; i < tris.length; i += 3) {
      if (flip) this.idx.push(tris[i], tris[i + 2], tris[i + 1]);
      else this.idx.push(tris[i], tris[i + 1], tris[i + 2]);
    }
    if (flat) this.flatRanges.push([start, this.idx.length]);
  }

  /**
   * A tube through `rings`. Each ring is an ellipse in the plane perpendicular to the path.
   * Hook angle: 0 = +side (the creature's right for a fore-aft tube), PI/2 = up (top of a
   * horizontal tube, FRONT of a vertical limb).
   */
  tube(rings: Ring[], o: TubeOpts = {}) {
    const radial = o.radial ?? 10;
    const cap0 = o.cap0 ?? 0.5;
    const cap1 = o.cap1 ?? 0.5;
    const base = this.pos.length / 3;
    const n = rings.length;
    const t = new THREE.Vector3(), s = new THREE.Vector3(), u = new THREE.Vector3();
    const prevS = new THREE.Vector3();
    const frames: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = rings[Math.max(0, i - 1)].p, b = rings[Math.min(n - 1, i + 1)].p;
      t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (t.lengthSq() < 1e-12) t.set(0, 0, -1);
      t.normalize();
      if (o.side) s.set(o.side[0], o.side[1], o.side[2]);
      else if (Math.abs(t.y) > 0.92) s.set(1, 0, 0);
      else s.set(0, 1, 0).cross(t).negate(); // t x up
      s.addScaledVector(t, -s.dot(t));
      if (s.lengthSq() < 1e-8) s.set(1, 0, 0);
      s.normalize();
      if (i > 0 && s.dot(prevS) < 0) s.negate();
      prevS.copy(s);
      u.crossVectors(s, t);
      frames.push(s.x, s.y, s.z, u.x, u.y, u.z);
      const r = rings[i];
      const e = r.e ?? 2;
      for (let j = 0; j < radial; j++) {
        const ang = (j / radial) * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const k = e === 2 ? 1 : Math.pow(Math.pow(Math.abs(ca), e) + Math.pow(Math.abs(sa), e), -1 / e);
        const sc = o.scale ? o.scale(i, ang) : 1;
        const x = ca * k * r.rx * sc, y = sa * k * r.ry * sc;
        const d = o.disp?.(i, ang);
        let col = o.color?.(i, ang, r.col) ?? r.col;
        if (o.under !== undefined) col = mixc(col, o.under, sstep(0.15, -0.75, sa) * (o.underAmt ?? 1));
        this.vert(
          r.p[0] + s.x * x + u.x * y + (d ? d[0] : 0), r.p[1] + s.y * x + u.y * y + (d ? d[1] : 0), r.p[2] + s.z * x + u.z * y + (d ? d[2] : 0),
          col, o.skin?.(i, ang) ?? r.skin, o.shade ? o.shade(i, ang) : 1, o.glow ? o.glow(i, ang) : r.glow ?? 0,
        );
      }
    }
    const tris: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const j2 = (j + 1) % radial;
        const a = base + i * radial + j, b = base + i * radial + j2;
        const c = base + (i + 1) * radial + j, d = base + (i + 1) * radial + j2;
        tris.push(a, c, b, b, c, d);
      }
    }
    const capAt = (ri: number, dome: number, dir: number) => {
      const r = rings[ri];
      const a = rings[Math.max(0, ri - 1)].p, b = rings[Math.min(n - 1, ri + 1)].p;
      t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const d = Math.min(r.rx, r.ry) * dome * dir;
      const cv = this.vert(r.p[0] + t.x * d, r.p[1] + t.y * d, r.p[2] + t.z * d, r.col, r.skin, 1, r.glow ?? 0);
      for (let j = 0; j < radial; j++) {
        const j2 = (j + 1) % radial;
        const va = base + ri * radial + j, vb = base + ri * radial + j2;
        if (dir < 0) tris.push(cv, va, vb);
        else tris.push(cv, vb, va);
      }
    };
    if (cap0 >= 0) capAt(0, cap0, -1);
    if (cap1 >= 0) capAt(n - 1, cap1, 1);
    const mid = rings[0].p;
    const m2 = rings[Math.min(n - 1, 1)].p;
    this.emit(tris, [(mid[0] + m2[0]) / 2, (mid[1] + m2[1]) / 2, (mid[2] + m2[2]) / 2], !!o.flat);
  }

  /** A tapering limb / horn / tail through points, radius from r0 to r1. */
  limb(pts: V3[], r0: number, r1: number, col: number, skin: Skin | ((i: number) => Skin), o: TubeOpts & { col1?: number; squash?: number; glowTip?: number; pow?: number } = {}) {
    const rings: Ring[] = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      const rr = lerp(r0, r1, Math.pow(k, o.pow ?? 1));
      rings.push(R(pts[i], rr, rr * (o.squash ?? 1), o.col1 !== undefined ? mixc(col, o.col1, k) : col, typeof skin === 'function' ? skin(i) : skin, o.glowTip ? o.glowTip * k : 0));
    }
    this.tube(rings, o);
  }

  /** An ellipsoid. */
  blob(c: V3, rx: number, ry: number, rz: number, col: number, skin: Skin, radial = 8, stacks = 5, o: TubeOpts = {}) {
    const rings: Ring[] = [];
    for (let i = 1; i < stacks; i++) {
      const a = (i / stacks - 0.5) * Math.PI;
      rings.push(R([c[0], c[1] + Math.sin(a) * ry, c[2]], Math.cos(a) * rx, Math.cos(a) * rz, col, skin, o.glow ? 0 : 0));
    }
    // vertical stacking: ring "up" axis is body forward, so rx = x, ry = z
    this.tube(rings, { cap0: 1, cap1: 1, ...o, radial });
  }

  /** A faceted crystal: a prism from `base` to `tip` that swells then comes to a point. */
  shard(base: V3, tip: V3, r: number, col: number, skin: Skin | [Skin, Skin], o: { sides?: number; col1?: number; glow?: number; glowTip?: number; belly?: number; twist?: number; flatX?: number } = {}) {
    const sides = o.sides ?? 4;
    const b = new THREE.Vector3(...base), tp = new THREE.Vector3(...tip);
    const ax = tp.clone().sub(b);
    const len = ax.length();
    ax.normalize();
    const s = Math.abs(ax.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(ax).normalize();
    const u = new THREE.Vector3().crossVectors(ax, s);
    const twoSkin = Array.isArray(skin) && (Array.isArray(skin[0]) || skin.length === 2);
    const s0 = (twoSkin ? (skin as [Skin, Skin])[0] : skin) as Skin;
    const s1 = (twoSkin ? (skin as [Skin, Skin])[1] : skin) as Skin;
    const belly = o.belly ?? 0.35;
    const v0 = this.pos.length / 3;
    const tw = o.twist ?? 0.4;
    const c1 = o.col1 ?? col;
    this.vert(b.x, b.y, b.z, shadec(col, 0.7), s0, 1, o.glow ?? 0);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2 + tw;
      const rr = r * (0.85 + 0.3 * hash(j * 7.3 + len * 13.1));
      const x = Math.cos(a) * rr * (o.flatX ?? 1), y = Math.sin(a) * rr;
      const m = b.clone().addScaledVector(ax, len * belly).addScaledVector(s, x).addScaledVector(u, y);
      this.vert(m.x, m.y, m.z, mixc(col, c1, belly), s0, 0.85 + 0.3 * hash(j * 3.7 + r * 91), o.glow ?? 0);
    }
    this.vert(tp.x, tp.y, tp.z, c1, s1, 1.15, o.glowTip ?? o.glow ?? 0);
    const tris: number[] = [];
    for (let j = 0; j < sides; j++) {
      const j2 = (j + 1) % sides;
      tris.push(v0, v0 + 1 + j, v0 + 1 + j2, v0 + 1 + j, v0 + 1 + sides, v0 + 1 + j2);
    }
    const mid = b.clone().addScaledVector(ax, len * 0.4);
    this.emit(tris, [mid.x, mid.y, mid.z], true);
  }

  /** A lumpy faceted rock chunk. */
  rock(c: V3, rx: number, ry: number, rz: number, seed: number, col: number, skin: Skin, o: { radial?: number; stacks?: number; glow?: number; jitter?: number; col1?: number } = {}) {
    const radial = o.radial ?? 6, stacks = o.stacks ?? 4;
    const jit = o.jitter ?? 0.28;
    const v0 = this.pos.length / 3;
    const tris: number[] = [];
    const c1 = o.col1 ?? shadec(col, 0.7);
    this.vert(c[0], c[1] - ry * (1 - jit * hash(seed)), c[2], c1, skin, 1, o.glow ?? 0);
    for (let i = 1; i < stacks; i++) {
      const a = (i / stacks - 0.5) * Math.PI;
      for (let j = 0; j < radial; j++) {
        const b = ((j + (i & 1) * 0.5) / radial) * Math.PI * 2;
        const k = 1 - jit + jit * 2 * hash(seed + i * 17.1 + j * 3.3);
        this.vert(c[0] + Math.cos(b) * Math.cos(a) * rx * k, c[1] + Math.sin(a) * ry * k, c[2] + Math.sin(b) * Math.cos(a) * rz * k,
          mixc(c1, col, i / stacks), skin, 0.8 + 0.4 * hash(seed * 1.7 + i * 5.1 + j * 9.7), o.glow ?? 0);
      }
    }
    const top = this.vert(c[0], c[1] + ry * (1 - jit * hash(seed + 5)), c[2], col, skin, 1.1, o.glow ?? 0);
    for (let j = 0; j < radial; j++) {
      const j2 = (j + 1) % radial;
      tris.push(v0, v0 + 1 + j, v0 + 1 + j2);
      for (let i = 0; i < stacks - 2; i++) {
        const a = v0 + 1 + i * radial + j, b = v0 + 1 + i * radial + j2;
        const cc = v0 + 1 + (i + 1) * radial + j, d = v0 + 1 + (i + 1) * radial + j2;
        tris.push(a, cc, b, b, cc, d);
      }
      const l = v0 + 1 + (stacks - 2) * radial;
      tris.push(top, l + j2, l + j);
    }
    this.emit(tris, c, true);
  }

  /** A box (optionally tapered toward +y), flat shaded. Centre c, half extents. */
  box(c: V3, hx: number, hy: number, hz: number, col: number, skin: Skin, o: { taper?: number; glow?: number; shadeTop?: number; rot?: THREE.Euler } = {}) {
    const tp = o.taper ?? 1;
    const v0 = this.pos.length / 3;
    const q = o.rot ? new THREE.Quaternion().setFromEuler(o.rot) : null;
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      const sx = i & 1 ? 1 : -1, sy = i & 2 ? 1 : -1, sz = i & 4 ? 1 : -1;
      const k = sy > 0 ? tp : 1;
      v.set(sx * hx * k, sy * hy, sz * hz * k);
      if (q) v.applyQuaternion(q);
      this.vert(c[0] + v.x, c[1] + v.y, c[2] + v.z, col, skin, sy > 0 ? (o.shadeTop ?? 1.1) : 0.8, o.glow ?? 0);
    }
    const f = [0, 1, 3, 0, 3, 2, 4, 7, 5, 4, 6, 7, 0, 5, 1, 0, 4, 5, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
    const tris: number[] = [];
    for (let i = 0; i < f.length; i++) tris.push(v0 + f[i]);
    // each face must be checked on its own: emit per face
    for (let i = 0; i < tris.length; i += 6) this.emit(tris.slice(i, i + 6), c, true);
  }

  /** A membrane / fin: a grid of points (rows x cols), single layer (use a double-sided material). */
  sheet(rows: number, cols: number, at: (i: number, j: number) => { p: V3; col: number; skin: Skin; shade?: number; glow?: number }) {
    const v0 = this.pos.length / 3;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const q = at(i, j);
        this.vert(q.p[0], q.p[1], q.p[2], q.col, q.skin, q.shade ?? 1, q.glow ?? 0);
      }
    }
    for (let i = 0; i < rows - 1; i++) {
      for (let j = 0; j < cols - 1; j++) {
        const a = v0 + i * cols + j, b = a + 1, c = a + cols, d = c + 1;
        this.idx.push(a, c, b, b, c, d);
      }
    }
  }

  /** A flat polygon fan from points (single layer). */
  fan(pts: V3[], col: number, skin: Skin | ((i: number) => Skin), o: { col1?: number; glow?: number; shade?: (i: number) => number } = {}) {
    const v0 = this.pos.length / 3;
    for (let i = 0; i < pts.length; i++) {
      this.vert(pts[i][0], pts[i][1], pts[i][2], o.col1 !== undefined && i > 0 ? o.col1 : col, typeof skin === 'function' ? skin(i) : skin, o.shade ? o.shade(i) : 1, o.glow ?? 0);
    }
    for (let i = 1; i < pts.length - 1; i++) this.idx.push(v0, v0 + i, v0 + i + 1);
  }

  get tris(): number {
    return this.idx.length / 3;
  }

  protected copyVertex(v:number) {
    this.pos.push(this.pos[v * 3], this.pos[v * 3 + 1], this.pos[v * 3 + 2]);
    this.col.push(this.col[v * 3], this.col[v * 3 + 1], this.col[v * 3 + 2]);
    this.si.push(this.si[v * 4], this.si[v * 4 + 1], 0, 0);
    this.sw.push(this.sw[v * 4], this.sw[v * 4 + 1], 0, 0);
    this.glow.push(this.glow[v]);
  }

  build(): THREE.BufferGeometry {
    // De-index the flat-shaded ranges so their normals are per face.
    if (this.flatRanges.length) {
      for (const [a, b] of this.flatRanges) {
        for (let i = a; i < b; i++) {
          const v = this.idx[i];
          const id = this.pos.length / 3;
          this.copyVertex(v);
          this.idx[i] = id;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    if (g.boundingSphere) g.boundingSphere.radius *= 1.8;
    return g;
  }
}

// ---------------------------------------------------------------------------------------------
// Material
// ---------------------------------------------------------------------------------------------

export interface BeastMatOpts {
  /** 'hide' = matte skin / fur, 'shell' = chitin with a sheen, 'glass' = faceted crystal, 'rock', 'metal' (aged bronze). */
  kind: 'hide' | 'shell' | 'glass' | 'rock' | 'metal' | 'basalt';
  /** HDR colour of the glow-masked parts (eyes, cores, seams). */
  glow?: [number, number, number];
  /** Glow at rest / extra at pose.power = 1. */
  glowBase?: number;
  glowPower?: number;
  doubleSide?: boolean;
  /** Mottling scale (1/m) and strength. */
  detail?: number;
  detailAmt?: number;
  /** Dust gathers on parts below this rest height (m). 0 = none. */
  dustY?: number;
  /** Rib and growth coordinates for the white valves. */
  calcite?: boolean;
  /** Layered fibre, hide and metal responses on the same animal. */
  tack?: boolean;
}

export interface BeastFx {
  uFlash: { value: number };
  uTele: { value: number };
  uPower: { value: number };
  uFade: { value: number };
  uGlowCol: { value: THREE.Vector3 };
}

const KIND = {
  hide: { rough: 0.92, metal: 0, rim: 0.3, bump: 0.3 },
  shell: { rough: 0.5, metal: 0, rim: 0.45, bump: 0.16 },
  glass: { rough: 0.16, metal: 0, rim: 0.7, bump: 0 },
  basalt: { rough: 0.51, metal: 0, rim: 0.27, bump: 0 },
  rock: { rough: 0.95, metal: 0, rim: 0.22, bump: 0.5 },
  metal: { rough: 0.45, metal: 0.0, rim: 0.4, bump: 0.2 },
};

export function makeBeastMaterial(o: BeastMatOpts): { material: THREE.MeshStandardMaterial; fx: BeastFx } {
  const K = KIND[o.kind];
  const fx: BeastFx = {
    uFlash: { value: 0 }, uTele: { value: 0 }, uPower: { value: 0 }, uFade: { value: 0 },
    uGlowCol: { value: new THREE.Vector3(...(o.glow ?? [3, 1.4, 0.4])) },
  };
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: K.rough, metalness: K.metal, side: o.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  const detail = (o.detail ?? 1.6).toFixed(3);
  const detailAmt = (o.detailAmt ?? 0.22).toFixed(3);
  const dustY = o.dustY ?? 0.35;
  const gBase = (o.glowBase ?? 0.5).toFixed(3), gPow = (o.glowPower ?? 0.9).toFixed(3);
  const glass = o.kind === 'glass';
  const sheen = o.kind === 'shell' || o.kind === 'metal';
  const hide = o.kind === 'hide', shell = o.kind === 'shell';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, fx);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying vec3 vRest;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;\nvGlow = aGlow;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vRest;
        varying float vGlow;
        uniform sampler2D uNoiseTex;
        uniform float uFlash;
        uniform float uTele;
        uniform float uPower;
        uniform float uFade;
        uniform vec3 uGlowCol;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec4 bnA = texture2D(uNoiseTex, vRest.xy * ${detail} * 0.31 + vRest.z * ${detail} * 0.23);
        vec4 bnB = texture2D(uNoiseTex, vec2(vRest.x + vRest.z * 0.8, vRest.y - vRest.z * 0.6) * ${detail});
        vec4 bnC = texture2D(uNoiseTex, vec2(vRest.x - vRest.z, vRest.y + vRest.x * 0.3) * ${detail} * 4.3);
        if (uFade > 0.0) {
          if (bnB.r * 0.7 + bnC.g * 0.3 < uFade * 1.05 - 0.02) discard;
        }
        diffuseColor.rgb *= 1.0 - ${detailAmt} + ${detailAmt} * 2.0 * (0.45 * bnA.r + 0.35 * bnB.g + 0.2 * bnC.b);
        // close-up grain, shown only while a strand is wider than a pixel: a coat that lies back and
        // down on hide, pitting and growth lines on shell
        vec2 bgUv = vec2(vRest.x + vRest.y * 0.8 - vRest.z * 0.6, vRest.z * 0.8 + vRest.y * 0.6);
        float bgK = 1.0 - smoothstep(0.012, 0.045, max(fwidth(bgUv.x), fwidth(bgUv.y)));
        vec4 bgA = texture2D(uNoiseTex, bgUv * vec2(${hide ? '31.0, 2.6' : '17.0, 17.0'}));
        vec4 bgB = texture2D(uNoiseTex, bgUv * vec2(${hide ? '74.0, 6.5' : '53.0, 53.0'}) + 0.37);
        ${hide && !o.tack ? `diffuseColor.rgb *= 1.0 + bgK * (0.34 * (bgA.r - 0.5) + 0.26 * (bgB.g - 0.5));` : ''}
        ${shell ? `float bgLine = smoothstep(0.42, 0.5, abs(fract(bgUv.y * 9.0 + bgA.b * 0.6) - 0.5));
        diffuseColor.rgb *= 1.0 + bgK * (0.3 * (bgB.r - 0.5) - 0.3 * bgLine);` : ''}
        ${dustY > 0 ? `float bDust = (1.0-smoothstep(0.0, ${dustY.toFixed(3)}, vRest.y)) * (0.35 + 0.5 * bnB.r);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.44, 0.27), bDust * 0.55);` : ''}
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.46, 0.3), smoothstep(0.0, 1.0, uFade) * 0.8);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.3, 0.08), uTele * 0.049);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
        ${sheen ? 'roughnessFactor = clamp(roughnessFactor + (bnC.r - 0.5) * 0.35, 0.2, 1.0);' : ''}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        ${K.bump > 0 && !o.tack ? `normal = normalize(normal + (vec3(bnC.r, bnC.g, bnC.a) - 0.5) * ${K.bump.toFixed(3)} + (vec3(bnB.b, bnB.a, bnA.g) - 0.5) * ${(K.bump * (hide ? 0.25 : 0.6)).toFixed(3)});` : ''}
        ${hide && !o.tack ? `normal = normalize(normal + (vec3(bgA.g, bgB.r, bgB.b) - 0.5) * 0.3 * bgK);` : ''}
        ${shell ? `normal = normalize(normal + (vec3(bgB.g, bgB.b, bgB.a) - 0.5) * 0.22 * bgK);
        roughnessFactor = clamp(roughnessFactor - 0.12 + bgK * (bgB.r - 0.5) * 0.4, 0.2, 1.0);` : ''}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += vGlow * (uGlowCol * (${gBase} + uPower * ${gPow}) + vec3(5.0, 1.1, 0.2) * uTele);`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 bV = normalize(vViewPosition);
          float bNdv = clamp(dot(normal, bV), 0.0, 1.0);
          float bFres = pow(1.0 - bNdv, 3.0);
          #ifdef USE_FOG
          ${glass ? `
          // Faceted glass: sky caught on the facets, light pooled inside.
          vec3 bWn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          vec3 bWv = normalize((vec4(bV, 0.0) * viewMatrix).xyz);
          vec3 bRefl = reflect(-bWv, bWn);
          vec3 bSky = mix(uSkyHorizon, uSkyZenith, clamp(bRefl.y * 1.4 + 0.2, 0.0, 1.0)) * (1.0 - uUnderground * 0.9);
          outgoingLight = outgoingLight * 0.75 + bSky * (0.1 + 0.75 * bFres) + diffuseColor.rgb * 0.5 * pow(bNdv, 3.0);
          float bSpark = pow(max(dot(bRefl, uSunDir), 0.0), 60.0);
          outgoingLight += uSunColor * bSpark * 2.5 * (1.0 - uUnderground);
          ` : ''}
          ${sheen ? `
          vec3 bWn2 = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          vec3 bWv2 = normalize((vec4(bV, 0.0) * viewMatrix).xyz);
          vec3 bRefl2 = reflect(-bWv2, bWn2);
          vec3 bSky2 = mix(uAmbGround * 1.4, uSkyZenith, clamp(bRefl2.y * 1.2 + 0.25, 0.0, 1.0)) * (1.0 - uUnderground * 0.9);
          outgoingLight += bSky2 * bFres * 0.35 * (0.4 + diffuseColor.rgb);
          ` : ''}
          #endif
          outgoingLight += vec3(2.5, 0.62, 0.09) * uTele * bFres * 0.47;
          float strike = .015 + .985 * pow(1.0-bNdv,2.6);
          outgoingLight += vec3(3.8,1.76,.73)*strike*uFlash*.9;
        }
        #include <opaque_fragment>`,
      );
    if (o.calcite) calcite(shader);
    if (o.tack) tackFinish(shader);
  };
  mat.customProgramCacheKey = () => `beast:${o.kind}:${detail}:${detailAmt}:${dustY}:${gBase}:${gPow}:${!!o.calcite}:${!!o.tack}`;
  atmo(mat, { rim: K.rim });
  return { material: mat, fx };
}

// ---------------------------------------------------------------------------------------------
// Two-bone IK
// ---------------------------------------------------------------------------------------------

const _d = new THREE.Vector3();
const _pp = new THREE.Vector3();
const _kd = new THREE.Vector3();
const _ld = new THREE.Vector3();
const _qi = new THREE.Quaternion();
const _m = new THREE.Matrix4();

/**
 * A two-segment limb (plus an optional third "foot" bone). `up` must be a child of `parent`;
 * targets are given in `parent`'s local space (see Beast.toBone).
 */
export class Limb {
  readonly hip = new THREE.Vector3();
  readonly d1 = new THREE.Vector3();
  readonly d2 = new THREE.Vector3();
  readonly d3 = new THREE.Vector3();
  l1: number;
  l2: number;
  l3 = 0;
  public up: THREE.Bone;
  public lo: THREE.Bone;
  public foot: THREE.Bone | null;
  constructor(up: THREE.Bone, lo: THREE.Bone, foot: THREE.Bone | null, hipRest: V3, kneeRest: V3, ankleRest: V3, toeRest?: V3) { this.up = up; this.lo = lo; this.foot = foot;
    this.hip.copy(up.position);
    this.d1.set(kneeRest[0] - hipRest[0], kneeRest[1] - hipRest[1], kneeRest[2] - hipRest[2]);
    this.l1 = this.d1.length();
    this.d1.normalize();
    this.d2.set(ankleRest[0] - kneeRest[0], ankleRest[1] - kneeRest[1], ankleRest[2] - kneeRest[2]);
    this.l2 = this.d2.length();
    this.d2.normalize();
    if (toeRest) {
      this.d3.set(toeRest[0] - ankleRest[0], toeRest[1] - ankleRest[1], toeRest[2] - ankleRest[2]);
      this.l3 = this.d3.length();
      this.d3.normalize();
    }
  }
  /** Reach `target` with the ankle; bend the knee toward `pole`. Optional `footDir` aims the third bone. */
  solve(target: THREE.Vector3, pole: THREE.Vector3, footDir?: THREE.Vector3) {
    const l1 = this.l1, l2 = this.l2;
    _d.copy(target).sub(this.up.position);
    let dist = _d.length();
    if (dist < 1e-5) { _d.set(0, -1, 0); dist = 1e-5; }
    _d.multiplyScalar(1 / dist);
    dist = clamp(dist, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
    const sinA = Math.sqrt(1 - cosA * cosA);
    _pp.copy(pole).addScaledVector(_d, -pole.dot(_d));
    if (_pp.lengthSq() < 1e-8) _pp.set(0, 0, -1).addScaledVector(_d, _d.z);
    _pp.normalize();
    _kd.copy(_d).multiplyScalar(cosA).addScaledVector(_pp, sinA);
    this.up.quaternion.setFromUnitVectors(this.d1, _kd);
    // knee and the lower segment's direction, in parent space
    _ld.copy(_d).multiplyScalar(dist).addScaledVector(_kd, -l1).normalize();
    _qi.copy(this.up.quaternion).invert();
    _ld.applyQuaternion(_qi);
    this.lo.quaternion.setFromUnitVectors(this.d2, _ld);
    if (this.foot && footDir) {
      _ld.copy(footDir).normalize().applyQuaternion(_qi);
      _qi.copy(this.lo.quaternion).invert();
      _ld.applyQuaternion(_qi);
      this.foot.quaternion.setFromUnitVectors(this.d3, _ld);
    }
  }
}

/** One leg's place in a walk cycle. Writes forward offset `f` (m, + = ahead) and lift `y` (0..1). */
export function stepCycle(p: number, duty: number, out: { f: number; y: number }) {
  p -= Math.floor(p);
  if (p < duty) {
    out.f = 0.5 - p / duty;
    out.y = 0;
  } else {
    const k = (p - duty) / (1 - duty);
    out.f = -0.5 + ease(k);
    out.y = Math.sin(Math.PI * Math.pow(k, 0.8));
  }
}

// ---------------------------------------------------------------------------------------------
// Beast base
// ---------------------------------------------------------------------------------------------

export function makePose(): CreaturePose {
  return {
    speed: 0, strafe: 0, action: 'idle', actionT: 0, buried: 0, altitude: 0, bank: 0, pitch: 0,
    aimYaw: 0, aimPitch: 0, flash: 0, telegraph: 0, dead: -1, power: 0, mounted: false,
  };
}

export interface BeastModel {
  geometry: THREE.BufferGeometry;
  rig: RigDef;
  mat: BeastMatOpts;
  /** Named points: bone index + offset in that bone's space. */
  points: Record<string, [number, V3]>;
  radius: number;
  height: number;
}

const modelCache = new Map<string, BeastModel>();
export function cachedModel(key: string, make: () => BeastModel): BeastModel {
  let m = modelCache.get(key);
  if (!m) {
    m = make();
    modelCache.set(key, m);
  }
  return m;
}

const _inv = new THREE.Matrix4();

export abstract class Beast implements CreatureVisual {
  readonly root = new THREE.Group();
  /** Scale, altitude, tilt, sink. */
  readonly body = new THREE.Group();
  readonly pose: CreaturePose = makePose();
  readonly radius: number;
  readonly height: number;
  readonly mesh: THREE.SkinnedMesh;
  readonly bones: THREE.Bone[] = [];
  readonly fx: BeastFx;
  protected readonly rest: THREE.Vector3[] = [];
  protected readonly rootBone: THREE.Bone;
  protected readonly model: BeastModel;
  protected t = 0;
  /** Locomotion cycle, in strides. */
  protected phase = 0;
  /** Seconds in the current action, and the action before it with the blend out of it. */
  protected actTime = 0;
  protected lastAct: CreatureAction = 'idle';
  protected prevAct: CreatureAction = 'idle';
  /** Smoothed speed. */
  protected spd = 0;
  protected ticked = false;
  protected scale: number;
  /** How far the dead body sinks (m). */
  protected sinkDepth = 0.5;
  protected seed: number;
  private flashV = 0;

  constructor(model: BeastModel, scale = 1, seed = 1) {
    this.model = model;
    this.scale = scale;
    this.seed = seed;
    this.radius = model.radius * scale;
    this.height = model.height * scale;
    const rig = model.rig;
    for (let i = 0; i < rig.names.length; i++) {
      const b = new THREE.Bone();
      b.name = rig.names[i];
      const p = rig.pos[i], pi = rig.parents[i];
      if (pi >= 0) {
        const pp = rig.pos[pi];
        b.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
        this.bones[pi].add(b);
      } else {
        b.position.set(p[0], p[1], p[2]);
      }
      this.bones.push(b);
      this.rest.push(b.position.clone());
    }
    this.rootBone = this.bones[0];
    const { material, fx } = makeBeastMaterial(model.mat);
    this.fx = fx;
    this.mesh = new THREE.SkinnedMesh(model.geometry, material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.add(this.rootBone);
    const skel = new THREE.Skeleton(this.bones);
    this.mesh.bind(skel);
    boundRig(this.mesh);
    this.body.add(this.mesh);
    this.body.scale.setScalar(scale);
    this.root.add(this.body);
    this.t = hash(seed) * 20;
  }

  /** Reset every bone to its rest pose. */
  protected resetBones() {
    const b = this.bones, r = this.rest;
    for (let i = 0; i < b.length; i++) {
      b[i].position.copy(r[i]);
      b[i].quaternion.set(0, 0, 0, 1);
      b[i].scale.set(1, 1, 1);
    }
  }

  /** After the spine is posed: refresh matrices so limb targets can be mapped into bone space. */
  protected syncBones() {
    this.rootBone.updateMatrixWorld(true);
  }

  /** Map a body-space point into `bone`'s local space (call syncBones first). */
  protected toBone(bone: THREE.Bone, v: THREE.Vector3): THREE.Vector3 {
    _inv.copy(bone.matrixWorld).invert();
    _m.multiplyMatrices(_inv, this.rootBone.parent!.matrixWorld);
    return v.applyMatrix4(_m);
  }
  /** Matrix that maps body space into `bone`'s local space (call syncBones first). */
  protected boneSpace(bone: THREE.Bone, out: THREE.Matrix4): THREE.Matrix4 {
    _inv.copy(bone.matrixWorld).invert();
    return out.multiplyMatrices(_inv, this.rootBone.parent!.matrixWorld);
  }
  protected dirToBone(bone: THREE.Bone, v: THREE.Vector3): THREE.Vector3 {
    _inv.copy(bone.matrixWorld).invert();
    _m.multiplyMatrices(_inv, this.rootBone.parent!.matrixWorld);
    return v.transformDirection(_m);
  }

  /** Is the current action `a`? Returns its 0..1 progress, or -1. */
  protected act(a: CreatureAction): number {
    return this.pose.action === a ? this.pose.actionT : -1;
  }

  update(dt: number): void {
    const p = this.pose;
    this.t += dt;
    if (p.action !== this.lastAct) {
      this.prevAct = this.lastAct;
      this.lastAct = p.action;
      this.actTime = 0;
    } else this.actTime += dt;
    this.spd = damp(this.spd, p.speed, 10, dt);
    // hit flash: gameplay sets it to 1, we decay it
    if (p.flash > 0) p.flash = Math.max(0, p.flash - dt * 7);
    this.flashV = Math.max(p.flash, this.flashV - dt * 9);
    this.fx.uFlash.value = this.flashV * (G.ui?.settings?.flash ?? 1);
    this.fx.uTele.value = damp(this.fx.uTele.value, p.telegraph, 18, dt);
    this.fx.uPower.value = damp(this.fx.uPower.value, p.power, 4, dt);
    this.resetBones();
    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.animate(dt);
    // Death: after the collapse, the sand takes the body.
    if (p.dead >= 0) {
      const k = ramp(p.dead, 2.3, 3.9);
      this.body.position.y -= k * this.sinkDepth * this.scale;
      this.fx.uFade.value = ramp(p.dead, 2.6, 3.9);
      this.mesh.castShadow = k < 0.5;
    } else if (this.fx.uFade.value !== 0) {
      this.fx.uFade.value = 0;
      this.mesh.castShadow = true;
    }
    this.ticked = true;
  }

  protected abstract animate(dt: number): void;

  point(name: string, out: THREE.Vector3): boolean {
    const pts = this.model.points;
    const q = pts[name];
    const use = q ?? pts.center;
    if (!this.ticked || !use) {
      this.root.getWorldPosition(out);
      out.y += this.height * 0.5;
      return false;
    }
    out.set(use[1][0], use[1][1], use[1][2]).applyMatrix4(this.bones[use[0]].matrixWorld);
    return !!q;
  }

  dispose(): void {
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.skeleton.dispose();
    this.root.removeFromParent();
  }
}

// Building kit for world dressing: everything static in an area is merged into one vertex-coloured
// mesh drawn with one material ("prop material"), plus one merged rock mesh. Surface character
// (plaster, wood, stone, bone, cloth, metal, glass, leaf), glow, wind sway and the sand that
// gathers at the foot of things are all per-vertex, so a whole town is a couple of draw calls.

import * as THREE from 'three';
import { avoid, openSight } from './sightline.ts';
export { markSightline } from './sightline.ts';
import { finishGrove } from './dateGrove.ts';
import { pavingSurface } from './pavingSurface.ts';
import { woodSurface } from './woodSurface.ts';
import type { MarketShade } from './marketShade.ts';
import { ceramicSurface } from './ceramicSurface.ts';
import { rammedEarthSurface } from './rammedEarthSurface.ts';
import { G } from '../../core/g.ts';
import { registerBuildings } from '../../render/occlusion.ts';
import type { Solid } from '../../render/occlusion.ts';
import { tileMesh } from '../../render/visibility.ts';
import type { Panels } from '../../render/visibility.ts';
import { weaving } from '../../render/weaving.ts';
import { atmo } from '../../render/atmosphere.ts';
import type { U } from '../../render/atmosphere.ts';
import { mulberry32 } from '../../core/math.ts';
import type { Rng } from '../../core/math.ts';
import { addStaticBox, addStaticCylinder, addStaticTrimesh } from '../../core/physics.ts';
import { makeRockMaterial, buildBoulderGeometry, ROCK_PALETTES } from '../rocks.ts';
import type { RockPalette } from '../rocks.ts';

export const S = { PLASTER: 0, WOOD: 1, STONE: 2, BONE: 3, CLOTH: 4, METAL: 5, GLASS: 6, LEAF: 7, VOID: 8, FULGURITE: 9, RUG: 10, FLY: 11, CHERT: 12, CARBON: 13, CERAMIC: 14, RAMMED: 15 } as const;

export interface AddOpts {
  color?: number;
  /** Colour at the top of the piece (gradient along local y). */
  color2?: number;
  /** Second yarn on patterned panels, in place of glow and sand level. */
  dye?: number;
  /** Cords and ties that fall below a pixel at the first detail change. */
  close?: boolean;
  /** Index in the authored panel levels to cast in the sun. */
  shadowLevel?: number;
  /** Small hanging fixtures can pass between the playing lens and the courier. */
  cutaway?: boolean;
  surf?: number;
  /** Emissive strength (0..7.9); the vertex colour is the light colour. */
  glow?: number;
  /** Wind sway 0..1, or a function of the local position. */
  sway?: number | ((x: number, y: number, z: number) => number);
  /** World y of the ground the piece stands on (sand gathers there). Omit to use the batch ground. */
  ground?: number | null;
  /** Darken toward the bottom of the piece (contact shadow), 0..1. */
  ao?: number;
  /** Also emit back faces. */
  double?: boolean;
  /** Random brightness jitter for this piece. */
  tint?: number;
}

const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const IDENT = new THREE.Matrix4();

/** Compose a transform: position, yaw/pitch/roll (YXZ order), scale. */
export function M(x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, s: number | [number, number, number] = 1): THREE.Matrix4 {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  if (typeof s === 'number') _s.set(s, s, s);
  else _s.set(s[0], s[1], s[2]);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s);
}

export class Batch {
  private pos = new Float32Array(3 * 4096);
  private nor = new Int8Array(4 * 4096);
  private col = new Uint16Array(4 * 4096);
  private uv = new Float32Array(2 * 4096);
  private surf = new Uint8Array(4 * 4096);
  private idx = new Uint32Array(3 * 8192);
  count = 0;
  icount = 0;
  private parts: number[] = [];
  private panels: Panels = new Map();
  /** Default ground level for sand staining (world y). null = none. */
  ground: number | null = null;
  /** Current local frame: everything added is placed inside it. */
  xf: THREE.Matrix4 | null = null;
  /** Registered in the same frame as each caged lamp (xyz and power). */
  oilWicks?: THREE.Vector4[];
  rng: Rng;

  constructor(seed = 1) {
    this.rng = mulberry32(seed);
  }

  private grow(nv: number, ni: number) {
    if (this.count + nv > this.pos.length / 3) {
      const cap = Math.max((this.count + nv) * 2, 8192);
      const g = <T extends Float32Array | Int8Array | Uint16Array | Uint8Array>(a: T, n: number): T => {
        const b = new (a.constructor as any)(cap * n) as T;
        b.set(a);
        return b;
      };
      this.pos = g(this.pos, 3); this.nor = g(this.nor, 4); this.col = g(this.col, 4); this.uv = g(this.uv, 2); this.surf = g(this.surf, 4);
    }
    if (this.icount + ni > this.idx.length) {
      const b = new Uint32Array(Math.max((this.icount + ni) * 2, 16384));
      b.set(this.idx);
      this.idx = b;
    }
  }

  /** Merge a geometry (any three geometry with position/normal, optional uv/color) into the batch. */
  add(geo: THREE.BufferGeometry, m: THREE.Matrix4 | null, o: AddOpts = {}): this {
    const P = geo.getAttribute('position') as THREE.BufferAttribute;
    const N = geo.getAttribute('normal') as THREE.BufferAttribute;
    const UV = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const C = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
    const I = geo.getIndex();
    const nv = P.count;
    const ni = I ? I.count : nv;
    const dbl = !!o.double;
    this.grow(dbl ? nv * 2 : nv, dbl ? ni * 2 : ni);
    const mat = this.xf ? (m ? _m.multiplyMatrices(this.xf, m) : this.xf) : (m ?? IDENT);
    _nm.getNormalMatrix(mat);
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const y0 = bb.min.y, yr = Math.max(1e-5, bb.max.y - bb.min.y);
    const tint = o.tint ? 1 + (this.rng() * 2 - 1) * o.tint : 1;
    _c1.setHex(o.color ?? 0xffffff).multiplyScalar(tint);
    if (o.color2 !== undefined) _c2.setHex(o.color2).multiplyScalar(tint);
    const surf = o.surf ?? S.STONE;
    // Mark only hanging fittings, fabric, leaves and narrow supports for camera cutaway.
    // A broad timber wall, stone and plaster always remain opaque.
    const pole = surf === S.WOOD && (bb.max.x-bb.min.x)<.21 && (bb.max.z-bb.min.z)<.21;
    const woven = surf === S.RUG || surf === S.FLY;
    const cover = o.cutaway || pole || surf === S.CLOTH || surf === S.LEAF || surf===S.FLY;
    const dye=o.dye??0x9d3427;
    const yarn=((dye>>8)&0xf800) | ((dye>>5)&0x07e0) | ((dye>>3)&0x001f);
    const glow = Math.min(255, Math.round((o.glow ?? 0) * 32));
    const ground = o.ground === undefined ? this.ground : o.ground;
    const ao = o.ao ?? 0;
    const base = this.count;
    const levels = o.close ? [[]] : geo.userData.panelLevels;
    if (levels) this.panels.set(base,{vertices:nv,back:dbl,levels,shadowLevel:o.close?0:o.shadowLevel});
    for (let pass = 0; pass < (dbl ? 2 : 1); pass++) {
      const sgn = pass ? -1 : 1;
      for (let i = 0; i < nv; i++) {
        const lx = P.getX(i), ly = P.getY(i), lz = P.getZ(i);
        _v.set(lx, ly, lz).applyMatrix4(mat);
        _n.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(_nm).normalize();
        const k = this.count;
        this.pos[k * 3] = _v.x; this.pos[k * 3 + 1] = _v.y; this.pos[k * 3 + 2] = _v.z;
        this.nor[k * 4] = Math.round(_n.x * 127 * sgn); this.nor[k * 4 + 1] = Math.round(_n.y * 127 * sgn); this.nor[k * 4 + 2] = Math.round(_n.z * 127 * sgn);
        const t = (ly - y0) / yr;
        let r = _c1.r, g = _c1.g, b = _c1.b;
        if (o.color2 !== undefined) { r += (_c2.r - r) * t; g += (_c2.g - g) * t; b += (_c2.b - b) * t; }
        if (C) { r *= C.getX(i); g *= C.getY(i); b *= C.getZ(i); }
        if (ao > 0) { const a = 1 - ao * (1 - Math.min(1, t * 3.5)) ; r *= a; g *= a; b *= a; }
        this.col[k * 4] = Math.min(65535, r * 65535); this.col[k * 4 + 1] = Math.min(65535, g * 65535); this.col[k * 4 + 2] = Math.min(65535, b * 65535); this.col[k * 4 + 3] = 65535;
        if (UV) { this.uv[k * 2] = UV.getX(i); this.uv[k * 2 + 1] = UV.getY(i); }
        else { this.uv[k * 2] = lx + lz; this.uv[k * 2 + 1] = ly; }
        const sw = typeof o.sway === 'function' ? o.sway(lx, ly, lz) : (o.sway ?? 0);
        this.surf[k * 4] = surf+(cover ? 16 : 0); this.surf[k * 4 + 1] = glow; this.surf[k * 4 + 2] = Math.max(0, Math.min(255, Math.round(sw * 255)));
        this.surf[k * 4 + 3] = ground === null ? 255 : Math.max(0, Math.min(255, Math.round((_v.y - ground) * 64)));
        if (woven) {
          this.surf[k*4+1]=yarn>>8;
          this.surf[k*4+3]=yarn&255;
        }
        this.count++;
      }
      const off = base + pass * nv;
      if (I) {
        for (let i = 0; i < ni; i += 3) {
          const a = I.getX(i), b = I.getX(i + 1), c = I.getX(i + 2);
          this.idx[this.icount++] = off + a;
          this.idx[this.icount++] = off + (pass ? c : b);
          this.idx[this.icount++] = off + (pass ? b : c);
        }
      } else {
        for (let i = 0; i < ni; i += 3) {
          this.idx[this.icount++] = off + i;
          this.idx[this.icount++] = off + i + (pass ? 2 : 1);
          this.idx[this.icount++] = off + i + (pass ? 1 : 2);
        }
      }
    }
    this.parts.push(this.count);
    return this;
  }

  /** Box standing on (x,y,z) (base centre). Grain runs along its longest side. `taper` insets the top. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, o: AddOpts & { ry?: number; rx?: number; rz?: number; taper?: number; center?: boolean } = {}): this {
    const g = boxGeo(w, h, d, o.taper ?? 0);
    return this.add(g, M(x, o.center ? y - h / 2 : y, z, o.ry ?? 0, o.rx ?? 0, o.rz ?? 0), o);
  }

  /** Cylinder / cone standing on (x,y,z). */
  cyl(x: number, y: number, z: number, rTop: number, rBot: number, h: number, o: AddOpts & { seg?: number; ry?: number; rx?: number; rz?: number; open?: boolean } = {}): this {
    const g = cylGeo(rTop, rBot, h, o.seg ?? 8, !!o.open);
    return this.add(g, M(x, y, z, o.ry ?? 0, o.rx ?? 0, o.rz ?? 0), o);
  }

  /** A beam between two points (square section, grain along it). */
  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, t: number, o: AddOpts & { round?: boolean; t2?: number } = {}): this {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    const g = o.round ? cylGeo(o.t2 ?? t, t, len, 6, false) : boxGeo(t, len, o.t2 ?? t, 0);
    _q.setFromUnitVectors(_v.set(0, 1, 0), _n.set(dx / len, dy / len, dz / len));
    const m = new THREE.Matrix4().compose(_p.set(ax, ay, az), _q, _s.set(1, 1, 1));
    return this.add(g, m, o);
  }

  /** Run `fn` with a local frame at (x,y,z) turned by `ry`. */
  frame(x: number, y: number, z: number, ry: number, fn: () => void): this {
    const prev = this.xf;
    const m = M(x, y, z, ry);
    this.xf = prev ? prev.clone().multiply(m) : m;
    fn();
    this.xf = prev;
    return this;
  }

  build(material: THREE.Material, name = 'props'): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.count * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, this.count * 4), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, this.count * 4), 4, true));
    g.setAttribute('aUv', new THREE.BufferAttribute(this.uv.slice(0, this.count * 2), 2));
    g.setAttribute('aSurf', new THREE.BufferAttribute(this.surf.slice(0, this.count * 4), 4, false));
    g.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.icount), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const mesh = new THREE.Mesh(g, material);
    if (this.oilWicks) mesh.userData.oilWicks = this.oilWicks;
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    tileMesh(mesh, 10, 1.2, this.parts, this.panels);
    this.panels.clear();
    this.parts = [];
    // release the build buffers
    this.pos = new Float32Array(0); this.nor = new Int8Array(0); this.col = new Uint16Array(0); this.uv = new Float32Array(0); this.surf = new Uint8Array(0); this.idx = new Uint32Array(0);
    return mesh;
  }
}

// ---------------------------------------------------------------------------------------------
// Geometry builders (uv in metres; v runs along the grain)
// ---------------------------------------------------------------------------------------------

const geoCache = new Map<string, THREE.BufferGeometry>();

export function boxGeo(w: number, h: number, d: number, taper = 0): THREE.BufferGeometry {
  const key = `b${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${taper.toFixed(3)}`;
  let g = geoCache.get(key);
  if (g) return g;
  g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  const P = g.getAttribute('position') as THREE.BufferAttribute;
  const N = g.getAttribute('normal') as THREE.BufferAttribute;
  const UV = g.getAttribute('uv') as THREE.BufferAttribute;
  const dims = [w, h, d];
  const long = w >= h && w >= d ? 0 : h >= d ? 1 : 2;
  for (let i = 0; i < P.count; i++) {
    const p = [P.getX(i), P.getY(i), P.getZ(i)];
    const n = [Math.abs(N.getX(i)), Math.abs(N.getY(i)), Math.abs(N.getZ(i))];
    const na = n[0] > 0.5 ? 0 : n[1] > 0.5 ? 1 : 2;
    const a = (na + 1) % 3, b = (na + 2) % 3;
    const along = a === long ? a : b === long ? b : dims[a] > dims[b] ? a : b;
    const across = along === a ? b : a;
    UV.setXY(i, p[across], p[along]);
    if (taper && p[1] > h * 0.5) P.setXYZ(i, p[0] * (1 - taper), p[1], p[2] * (1 - taper));
  }
  if (taper) g.computeVertexNormals();
  g.computeBoundingBox();
  if (geoCache.size < 4000) geoCache.set(key, g);
  return g;
}

export function cylGeo(rTop: number, rBot: number, h: number, seg = 8, open = false): THREE.BufferGeometry {
  const key = `c${rTop.toFixed(3)},${rBot.toFixed(3)},${h.toFixed(3)},${seg},${open ? 1 : 0}`;
  let g = geoCache.get(key);
  if (g) return g;
  g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open);
  g.translate(0, h / 2, 0);
  const UV = g.getAttribute('uv') as THREE.BufferAttribute;
  const r = Math.max(rTop, rBot);
  for (let i = 0; i < UV.count; i++) UV.setXY(i, UV.getX(i) * Math.PI * 2 * r, UV.getY(i) * h);
  g.computeBoundingBox();
  if (geoCache.size < 4000) geoCache.set(key, g);
  return g;
}

/**
 * A tube swept along a polyline, with radius per point (or a function of t 0..1).
 * `flat` squashes the section along the path's binormal (ribs, blades, fronds).
 */
export function tubeGeo(
  pts: THREE.Vector3[], radius: number | ((t: number) => number), radial = 8,
  opts: { flat?: number; caps?: boolean } = {},
): THREE.BufferGeometry {
  const n = pts.length;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const T = new THREE.Vector3(), Nn = new THREE.Vector3(), Bn = new THREE.Vector3(), prevT = new THREE.Vector3();
  const tmp = new THREE.Vector3(), ax = new THREE.Vector3();
  let len = 0;
  const flat = opts.flat ?? 1;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    T.subVectors(b, a).normalize();
    if (i === 0) {
      tmp.set(0, 1, 0);
      if (Math.abs(T.y) > 0.9) tmp.set(1, 0, 0);
      Nn.crossVectors(tmp, T).normalize();
    } else {
      ax.crossVectors(prevT, T);
      const s = ax.length();
      if (s > 1e-5) {
        ax.multiplyScalar(1 / s);
        Nn.applyAxisAngle(ax, Math.asin(Math.min(1, s)));
      }
      len += pts[i].distanceTo(pts[i - 1]);
    }
    Nn.addScaledVector(T, -Nn.dot(T)).normalize();
    Bn.crossVectors(T, Nn).normalize();
    prevT.copy(T);
    const t = n > 1 ? i / (n - 1) : 0;
    const r = typeof radius === 'number' ? radius : radius(t);
    for (let j = 0; j <= radial; j++) {
      const a2 = (j / radial) * Math.PI * 2;
      const cx = Math.cos(a2), sy = Math.sin(a2);
      const px = cx * r, py = sy * r * flat;
      pos.push(pts[i].x + Nn.x * px + Bn.x * py, pts[i].y + Nn.y * px + Bn.y * py, pts[i].z + Nn.z * px + Bn.z * py);
      // normal of a squashed ellipse
      const nx = cx * flat, ny = sy;
      const nl = Math.hypot(nx, ny) || 1;
      nor.push((Nn.x * nx + Bn.x * ny) / nl, (Nn.y * nx + Bn.y * ny) / nl, (Nn.z * nx + Bn.z * ny) / nl);
      uv.push((j / radial) * Math.PI * 2 * Math.max(r, 0.05), len);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * row + j, b = a + row, c = a + 1, d = b + 1;
      idx.push(a, c, b, c, d, b);
    }
  }
  if (opts.caps) {
    for (const end of [0, n - 1]) {
      const ci = pos.length / 3;
      const a = pts[end], b = pts[end === 0 ? 1 : n - 2];
      tmp.subVectors(a, b).normalize();
      pos.push(a.x, a.y, a.z); nor.push(tmp.x, tmp.y, tmp.z); uv.push(0, end === 0 ? 0 : len);
      for (let j = 0; j < radial; j++) {
        const p = end * row + j;
        if (end === 0) idx.push(ci, p + 1, p); else idx.push(ci, p, p + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingBox();
  return g;
}

/** Smooth a control polyline (Catmull-Rom) into `segs` points. */
export function curve(ctrl: [number, number, number][], segs: number): THREE.Vector3[] {
  const c = new THREE.CatmullRomCurve3(ctrl.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'catmullrom', 0.5);
  return c.getPoints(segs);
}

/** Surface of revolution from a profile [radius, y][] (pots, domes, bowls). */
export function latheGeo(profile: [number, number][], seg = 10): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(Math.max(p[0], 0.0001), p[1])), seg);
  g.computeBoundingBox();
  return g;
}

/**
 * A sagging sheet of cloth between four corners (a, b at the "top"/fixed edge, c, d at the free
 * edge). uv.x across, uv.y along; vertex colours striped along x if `stripes` is given.
 */
export function sheetGeo(
  a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, nx: number, ny: number,
  opts: { sag?: number; stripes?: [number, number, number]; scallop?: number } = {},
): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), p = new THREE.Vector3();
  const sag = opts.sag ?? 0.2;
  const ca = new THREE.Color(), cb = new THREE.Color();
  if (opts.stripes) { ca.setHex(opts.stripes[0]); cb.setHex(opts.stripes[1]); }
  const w = a.distanceTo(b), l = a.distanceTo(d);
  for (let j = 0; j <= ny; j++) {
    const v = j / ny;
    p1.lerpVectors(a, d, v);
    p2.lerpVectors(b, c, v);
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      p.lerpVectors(p1, p2, u);
      p.y -= sag * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 1.15)) + (opts.scallop && j === ny ? opts.scallop * Math.abs(Math.sin(u * Math.PI * nx * 0.5)) : 0);
      pos.push(p.x, p.y, p.z);
      uv.push(u * w, v * l);
      if (opts.stripes) {
        const k = Math.floor(u * opts.stripes[2] - 1e-4) % 2 === 0 ? ca : cb;
        col.push(k.r, k.g, k.b);
      } else col.push(1, 1, 1);
    }
  }
  const row = nx + 1;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = j * row + i;
    idx.push(q, q + row, q + 1, q + 1, q + row, q + row + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

/** Join a subset of the original rows and columns. No new positions
 * or UVs, so a fluttering tip stays on the same path at a transition. */
export function panelGrid(stride: number, cols: readonly number[], rows: readonly number[], reverse=false) {
  const idx:number[]=[];
  for(let j=1;j<rows.length;j++) for(let i=1;i<cols.length;i++) {
    const a=rows[j-1]*stride+cols[i-1], b=rows[j-1]*stride+cols[i];
    const c=rows[j]*stride+cols[i-1], d=rows[j]*stride+cols[i];
    if(reverse) idx.push(a,b,c,b,d,c);
    else idx.push(a,c,b,b,c,d);
  }
  return idx;
}

// ---------------------------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------------------------

const propMats = new Map<number, THREE.MeshLambertMaterial>();

/** The one material every prop batch uses. `dust` is the colour of the local sand. */
export function makePropMaterial(dust = 0xcfa06a, market?: MarketShade): THREE.MeshLambertMaterial {
  let mat = market ? undefined : propMats.get(dust);
  if (mat) return mat;
  mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const uDust = { value: new THREE.Color(dust) };
  mat.onBeforeCompile = (shader) => {
    if (market) {
      shader.uniforms.uMarket = { value: market.texture };
      shader.uniforms.uMarketBase = { value: market.y };
      shader.uniforms.uRipple = market.ripple;
    }
    shader.uniforms.uDustCol = uDust;
    shader.uniforms.uWeaving = { value: weaving() };
    shader.uniforms.uSightline = avoid;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
attribute vec4 aSurf;
attribute vec2 aUv;
varying vec4 vSurf;
varying vec2 vPUv;
uniform float uTime;
uniform vec4 uWind;`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
vSurf = aSurf;
vPUv = aUv;
{
  float sw = aSurf.z / 255.0;
  if (sw > 0.0) {
    float ph = uTime * 2.1 + transformed.x * 0.83 + transformed.z * 0.71 + transformed.y * 0.9;
    float gs = sin(ph) * 0.6 + sin(ph * 2.7 + 1.3) * 0.4;
    float amp = 0.25 + uWind.y * 0.9 + uWind.w * 0.8;
    transformed.x += uWind.x * (gs * 0.22 + 0.3) * amp * sw;
    transformed.z += uWind.z * (gs * 0.22 + 0.3) * amp * sw;
    transformed.y += sin(ph * 1.6 + 0.7) * 0.07 * amp * sw;
  }
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
varying vec4 vSurf;
varying vec2 vPUv;
uniform sampler2D uNoiseTex;
uniform vec3 uDustCol;
uniform sampler2D uWeaving;
uniform vec4 uSightline;
// Turn a physical relief (metres) into a normal without per-vertex tangents.
// Limit the slope at the silhouette and near discontinuities.
vec3 wornNormal(vec3 n, vec3 p, float h, float scale, float maxSlope) {
  vec3 u=dFdx(p), v=dFdy(p);
  vec3 s=cross(v,n), t=cross(n,u);
  float j=dot(u,s);
  vec3 change=sign(j)*(dFdx(h)*s+dFdy(h)*t)/max(abs(j),.0000001);
  return normalize(n-change*min(scale,maxSlope/max(.0001,length(change))));
}
${market ? 'uniform sampler2D uMarket; uniform float uMarketBase; uniform vec3 uRipple;' : ''}`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
{
  vec3 wN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec3 wp = vAtmoWorld;
  vec3 bwt = abs(wN); bwt *= bwt; bwt *= bwt; bwt /= (bwt.x + bwt.y + bwt.z);
  vec4 nA = texture2D(uNoiseTex, wp.zy * 0.11) * bwt.x + texture2D(uNoiseTex, wp.xz * 0.11) * bwt.y + texture2D(uNoiseTex, wp.xy * 0.11) * bwt.z;
  vec4 nB = texture2D(uNoiseTex, wp.zy * 0.71) * bwt.x + texture2D(uNoiseTex, wp.xz * 0.71) * bwt.y + texture2D(uNoiseTex, wp.xy * 0.71) * bwt.z;
  float st = vSurf.x;
  if(st>15.5){
    st-=16.;
    ${openSight}
  }
  vec3 c = diffuseColor.rgb;
  float dustK = 1.0;
  bool yarn = st>9.5 && st<11.5;
  vec2 printUv = vec2((clamp(vPUv.x,.002,.998)+step(10.5,st))*.5, vPUv.y);
  vec2 dX = dFdx(printUv), dY = dFdy(printUv);
  vec3 Vw = normalize(cameraPosition - wp);
  if (st < 0.5) {
    // plaster / mudbrick: mottled, streaked below the roofline, hairline cracks, brick showing through
    c *= 0.8 + 0.36 * nA.r;
    c *= 0.9 + 0.2 * nB.g;
    float streak = texture2D(uNoiseTex, vec2((wp.x + wp.z) * 0.37, wp.y * 0.035)).b;
    c *= 1.0 - 0.22 * smoothstep(0.52, 0.8, streak) * (1.0 - wN.y);
    float crack = (1.0 - smoothstep(0.0, 0.014, abs(nA.g - 0.5))) * smoothstep(0.5, 0.62, nA.b);
    c *= 1.0 - 0.45 * crack;
    float plasterGap = smoothstep(0.66, 0.72, nA.a) * (1.0 - abs(wN.y));
    float course = smoothstep(0.42, 0.5, abs(fract(wp.y * 3.2) - 0.5));
    c = mix(c, c * vec3(0.78, 0.66, 0.56) * (1.0 - 0.35 * course), plasterGap * 0.7);
  } else if (st < 1.5) {
    ${woodSurface}
  } else if (st < 2.5 && vPUv.x>=1023.) {
    ${pavingSurface}
  } else if (st < 2.5) {
    // dressed stone
    c *= 0.72 + 0.5 * nA.r;
    c *= 0.88 + 0.24 * nB.b;
    float crack = (1.0 - smoothstep(0.0, 0.02, abs(nA.g - 0.5))) * smoothstep(0.45, 0.6, nA.b);
    c *= 1.0 - 0.5 * crack;
  } else if (st < 3.5) {
    // bone: pale, pitted, long stress lines
    c *= 0.84 + 0.22 * nA.g;
    float pit = smoothstep(0.62, 0.78, nB.r);
    c *= 1.0 - 0.3 * pit;
    float line = texture2D(uNoiseTex, vec2(vPUv.x * 2.3, vPUv.y * 0.05)).b;
    c *= 0.9 + 0.2 * line;
    c = mix(c, c * vec3(0.72, 0.62, 0.5), smoothstep(0.55, 0.75, nA.a) * 0.5);
    if (vPUv.x>=2047.) {
      // On Singer fossils U winds an integral number of times around
      // the bone. V follows its length, including the inside of fractures.
      vec2 grain=vec2(vPUv.x-2048.,vPUv.y);
      vec4 field=texture2D(uNoiseTex,grain*vec2(1.,.38)+.16*nA.gb+.035*nB.gb);
      vec4 cortex=texture2D(uNoiseTex,grain*vec2(4.,1.25)+.075*field.ga);
      float seam=field.r+.23*nB.a+.05*cortex.g;
      float aa=min(.095,fwidth(seam));
      float fissure=(1.-smoothstep(.005,.014+aa,abs(seam-.61)))
        *smoothstep(.32,.54,field.a)*(1.-smoothstep(.032,.095,aa));
      float grit=smoothstep(.56,.71,cortex.b)*smoothstep(.35,.62,field.b);
      float chalk=smoothstep(.41,.66,nB.b+.31*(field.g-.5));
      float film=smoothstep(.41,.73,nA.g+.3*(nB.a-.5));
      vec3 oxide=mix(vec3(.38,.196,.096),vec3(.86,.69,.5),field.g);
      c *= mix(vec3(1.04,1.04,1.09),oxide,film*.8);
      c=mix(c,c*vec3(1.04,1.14,1.31),chalk);
      c *= .97+.47*(cortex.r-.5)+.53*(field.g-.5)-.45*grit;
      c=mix(c,vec3(.052,.025,.018),fissure*.61*smoothstep(.29,.57,nA.a));
    }
    dustK = 0.8;
  } else if (st < 4.5) {
    // cloth: weave, sun shining through
    float wv = texture2D(uNoiseTex, vPUv * 5.5).r * 0.6 + texture2D(uNoiseTex, vPUv * vec2(23.0, 2.0)).g * 0.4;
    c *= 0.8 + 0.34 * wv;
    c *= 0.9 + 0.16 * nA.b;
    float thru = max(dot(-wN, uSunDir), 0.0) * terrainShadow(wp, wp.y - 0.4);
    totalEmissiveRadiance += c * uSunColor * thru * 0.34;
    dustK = 0.25;
    if(vPUv.x>2047.){
      vec2 yard=vec2((vPUv.x-2048.)*4.,vPUv.y);
      vec4 thread=texture2D(uNoiseTex,yard*vec2(2.1,9.7));
      float rate=1.-smoothstep(.008,.047,fwidth(yard.y));
      float stripe=abs(yard.y-.385+.015*(thread.a-.5));
      float seam=abs(fract(yard.x+.5)-.5);
      float stitch=smoothstep(.41,.7,sin(yard.y*198.))*(1.-smoothstep(.016,.039,seam));
      float dye=1.-smoothstep(.009,.023,min(stripe,abs(stripe-.047)));
      c=mix(c,c*vec3(.12,.27,.43),.81*dye);
      c*=.79+.33*thread.r+.38*(thread.b-.52)*rate;
      c*=.76+.24*smoothstep(.012,.055,seam);
      c+=vec3(.19,.123,.056)*stitch*rate;
      dustK=.1;
    }
  } else if (st < 5.5) {
    // metal: dark diffuse and a hard sun glint
    if(vPUv.x>1023.) {
      // Water once drained over these rails. Old copper shows through
      // only along the edges of the screen and the polished footholds.
      vec4 pit=texture2D(uNoiseTex,(wp.xz+wp.y*vec2(.38,.17))*6.7+nB.rb*.143);
      float oxide=smoothstep(.53,.68,pit.r*.41+nA.r*.28+.31*nB.g);
      float mottle=smoothstep(.23,.73,.63*pit.g+.37*nB.b);
      c=mix(c,vec3(.018,.081,.069),oxide*.94);
      c*=.37+.58*mottle;
      c+=smoothstep(.67,.79,pit.b*.59+nB.r*.41)*vec3(.072,.04,.023)*vPUv.y;
    }
    c *= 0.7 + 0.4 * nB.r;
    float sp = pow(max(dot(reflect(-Vw, wN), uSunDir), 0.0), 22.0);
    totalEmissiveRadiance += (0.4 + c * 2.0) * uSunColor * sp * 0.45;
    dustK = 0.5;
  } else if (st < 6.5 && vPUv.x >= 1023.) {
    // The small cut through a wheel-thrown bowl. The inner wall reflects
    // across the far edge. Reach the open sky only above that glancing angle.
    vec2 xy = vPUv-vec2(1024.,0.);
    float r = length(xy);
    float wall = smoothstep(.79,1.,r);
    float angle = clamp(Vw.y,0.,1.);
    float hit = ${market ? 'uRipple.z * (1.-smoothstep(.117,.18,distance(wp.xz,uRipple.xy)))' : '0.'};
    float phase = r*22.-uTime*18.;
    float wave = hit*cos(phase+1.5*sin(wp.z*32.))*(1.-.77*r);
    wave += .16*sin(17.*wp.z+36.*wp.x-.79*uTime)*(1.-wall);
    vec2 slant = normalize(xy+vec2(.0001,0.))*(.28*wave-.37*wall);
    vec3 rd = reflect(-Vw,normalize(vec3(slant.x,1.,slant.y)));
    float skyK = smoothstep(.12,.61,rd.y + .113*(nB.r-.56));
    float fr = pow(1.-angle,3.);
    vec3 sky = mix(uSkyHorizon,uSkyZenith,clamp(rd.y,0.,1.));
    float ring = 1.-smoothstep(.013,.065,abs(r-.924));
    float glint = pow(max(0.,dot(rd,uSunDir)),86.)*objectShadow(wp,wN);
    float fleck = hit*(1.-smoothstep(.09,.35,r))*(.7+.3*sin(phase));
    c = mix(c*vec3(.76,.83,.74),vec3(.198,.074,.036),1.-skyK);
    c *= (.71 + .32*wave - .51*wall);
    totalEmissiveRadiance += sky*(.082+.23*fr+.19*skyK+.113*wave+.103*ring+.44*fleck)
      + uSunColor*(glint*.71+.033*ring+.14*fleck);
    dustK = 0.;
  } else if (st < 6.5) {
    // glass / crystal: sky in the facets, sun through the body
    float fr = pow(1.0 - abs(dot(wN, Vw)), 2.5);
    vec3 rd = reflect(-Vw, wN);
    vec3 sky = mix(uSkyHorizon, uSkyZenith, clamp(rd.y * 1.3, 0.0, 1.0));
    float inner = 0.55 + 0.9 * nA.r * nB.g;
    vec3 body = c * inner;
    float thru = pow(max(dot(-Vw, uSunDir), 0.0), 3.0);
    totalEmissiveRadiance += sky * fr * 0.55 + uSunColor * pow(max(dot(rd, uSunDir), 0.0), 48.0) * 1.4 + c * uSunColor * thru * 0.55;
    c = mix(body, sky * 0.6, fr * 0.5);
    dustK = 0.3;
  } else if (st < 7.5) {
    // leaf
    c *= 0.72 + 0.5 * nB.g;
    float thru = max(dot(-wN, uSunDir), 0.0);
    totalEmissiveRadiance += c * uSunColor * thru * 0.4 * vec3(1.0, 1.05, 0.6);
    dustK = 0.0;
  } else if (st>14.5) {
    ${rammedEarthSurface}
  } else if (st>13.5) {
    ${ceramicSurface}
  } else if (st>12.5) {
    vec2 fibres=vec2(vPUv.x*.67,vPUv.y*.43);
    vec4 cell=texture2D(uNoiseTex,fibres+wp.xz*.014);
    vec4 bark=texture2D(uNoiseTex,vec2(vPUv.x*3.73,vPUv.y*1.53)+wp.xz*.27);
    float split=abs(fract(14.*vPUv.x+cell.b*2.4+bark.r*.81)-.5);
    float charMix=1.-smoothstep(.23,.54,abs(vPUv.y-.5)+(cell.g-.5)*.48);
    float crack=(1.-smoothstep(.028,.165,split))*smoothstep(.46,.71,bark.g);
    float coals=smoothstep(.56,.73,.62*bark.r+.48*cell.b)*.42+1.36*crack;
    float flick=.87+.12*sin(wp.z*13.+uTime*5.4+4.*cell.b);
    c *= (.21+.41*cell.b+.96*bark.g)*(1.-charMix*.81);
    c += vec3(.18,.168,.14)*smoothstep(.53,.79,bark.a)*charMix;
    totalEmissiveRadiance+=vec3(2.72,.24,.013)*coals*charMix*flick;
    dustK=0.;
  } else if (st>11.5) {
    vec4 flint = texture2D(uNoiseTex,vec2(wp.x+wp.z,wp.y*2.7)*2.65+nB.rb*.21);
    vec3 quartz = texture2D(uNoiseTex,vec2(wp.x+wp.z*.63,wp.y*1.54-wp.z*.7)*17.).rgb;
    float seam=1.-smoothstep(.007,.062,abs(.58*flint.b+.42*nB.r-.39));
    float feldspar=smoothstep(.61,.75,flint.g*.65+.35*nB.b);
    c *= (.19+.6*quartz.b+.49*nB.r+.59*flint.g)*(1.-.37*seam);
    c *= .73+smoothstep(.56,.77,quartz.r)*.39;
    c += .116*feldspar*vec3(.81,.68,.52);
    c *= 1.-.48*smoothstep(.53,.75,nA.b);
    dustK=.08;
  } else if (yarn) {
    float code = floor(vSurf.y+.5)*256. + floor(vSurf.w+.5);
    vec3 rgb = vec3(floor(code/2048.),mod(floor(code/32.),64.),mod(code,32.))/vec3(31.,63.,31.);
    vec3 dye = pow(rgb,vec3(2.2));
    vec4 loom=textureGrad(uWeaving,printUv,dX,dY);
    c = c*max(0.,1.-dot(loom.rgb,vec3(1.))) + loom.r*dye
      + loom.g*vec3(.82,.622,.339) + loom.b*vec3(.03,.017,.027);
    // Silvery lint along the grazing edge, and a thin amber layer
    // where the light comes through the roof and tied-back curtains.
    float wear=smoothstep(.38,.78,nB.b*.61+nA.g*.39);
    c *= (.34+loom.a*.81)*(.8+.42*nB.g);
    c = mix(c,vec3(.48,.344,.198),.102*wear);
    float thread = pow(1.-max(0.,dot(wN,Vw)),3.);
    c += thread*vec3(.027,.021,.017);
    if(st>10.5){
      float shine = max(dot(-wN,uSunDir),0.)*terrainShadow(wp,wp.y-.4);
      totalEmissiveRadiance += c*uSunColor*shine*.22;
    }
    dustK=0.;
  } else if (st > 8.5) {
    // The glass has a dark passage down its centre. Use the facet's own
    // thickness and trapped inclusions to break up the sky and sand seen
    // inside it. Frost collects on the cut edges of the exposed prism.
    float facing=clamp(dot(wN,Vw),0.,1.);
    float edge=abs(vPUv.x*2.-1.);
    float rim=smoothstep(.81,.99,edge);
    float flute=wp.y*.76+nB.b*.42+nA.r*.62+wp.z*.072-wp.x*.18;
    float split=(1.-smoothstep(.009,.041,abs(fract(flute)-.5)))*smoothstep(.38,.66,nB.g);
    float bubble=smoothstep(.68,.775,nB.r*nA.g+.32*nB.b);
    vec3 rd=reflect(-Vw,wN);
    vec3 sky=mix(uSkyHorizon,uSkyZenith,smoothstep(.06,.95,rd.y));
    vec3 env=mix(uDustCol*(uAmbSky+.21*uSunColor),sky,smoothstep(-.16,.12,rd.y));
    float fr=.035+.81*pow(1.-facing,4.);
    float path=mix(.38,1.,smoothstep(.22,.84,nA.b*.39+nB.g*.61));
    float clear=smoothstep(.035,.32,c.g);
    float thru=pow(max(0.,dot(-Vw,uSunDir)),4.);
    float glint=pow(max(0.,dot(rd,uSunDir)),157.);
    float day=clamp(uSunColor.g*.37+.12,0.,1.);
    float frost=clear*(.31*split + .73*bubble + .73*rim);
    c *= .18 + path*(.28+.42*edge);
    c = mix(c,vec3(.75,.91,.83),clamp(frost,0.,.84));
    totalEmissiveRadiance += env * (fr + clear*.06) + uSunColor * glint*.85
      + vec3(.16,.8,.76)*clear*day*(.04+.13*path+.36*thru)
      + vec3(.6,.95,1.)*clear*rim*(.06+.17*day);
    dustK=.36;
  } else {
    c = vec3(0.012, 0.01, 0.009);
    dustK = 0.0;
  }
  // sand gathers at the foot of everything and settles on ledges
  float gh = vSurf.w / 64.0;
  float foot = (1.0 - smoothstep(0.0, 0.75, gh + (nA.b - 0.5) * 0.5)) * step(vSurf.w, 254.5);
  float ledge = smoothstep(0.75, 0.97, wN.y) * smoothstep(0.35, 0.7, nA.g + nB.r * 0.3) * 0.55;
  c = mix(c, uDustCol * (0.82 + 0.3 * nB.g), clamp(max(foot * 0.9, ledge) * dustK, 0.0, 0.92));
  diffuseColor.rgb = c;
  ${market?.surface ?? ''}
  float gl = yarn ? 0. : vSurf.y / 32.0;
  if (gl > 0.0) {
    float fl = 0.86 + 0.14 * sin(uTime * 9.0 + wp.x * 3.1 + wp.z * 4.7) * sin(uTime * 5.3 + wp.y * 2.0);
    totalEmissiveRadiance += vColor.rgb * gl * fl;
    diffuseColor.rgb *= max(0.0, 1.0 - gl * 0.4);
  }
}`);
  };
  mat.customProgramCacheKey = () => market ? 'prop-market' : 'prop';
  atmo(mat, { rim: 0.12, groundContact: true });
  if (market) mat.addEventListener('dispose', () => market.texture.dispose());
  else propMats.set(dust, mat);
  return mat;
}

// ---------------------------------------------------------------------------------------------
// Rocks
// ---------------------------------------------------------------------------------------------

const rockMats = new Map<string, THREE.ShaderMaterial>();
export function rockMaterial(name: keyof typeof ROCK_PALETTES | RockPalette): THREE.ShaderMaterial {
  const key = typeof name === 'string' ? name : JSON.stringify(name);
  let m = rockMats.get(key);
  if (!m) {
    m = makeRockMaterial(typeof name === 'string' ? ROCK_PALETTES[name] : name);
    rockMats.set(key, m);
  }
  return m;
}

const boulderCache = new Map<string, THREE.BufferGeometry>();
export function boulder(seed: number, detail = 5, blocky = 3.2, flat = 1): THREE.BufferGeometry {
  const key = `${seed}:${detail}:${blocky}:${flat}`;
  let g = boulderCache.get(key);
  if (!g) {
    g = buildBoulderGeometry(seed, { detail, blocky, flat });
    boulderCache.set(key, g);
  }
  return g;
}

/** Merges rock geometry (world space) for one area; drawn with the stratified rock shader. */
export class RockBatch {
  private pos: number[] = [];
  private nor: number[] = [];
  private dust: number[] = [];
  private hollow?: number[];
  private idx: number[] = [];
  private cpos: number[] = [];
  private parts: number[] = [];
  private cidx: number[] = [];
  get empty() { return this.pos.length === 0; }

  add(geo: THREE.BufferGeometry, m: THREE.Matrix4, collide = false, dust = 0): this {
    const P = geo.getAttribute('position') as THREE.BufferAttribute;
    const N = geo.getAttribute('normal') as THREE.BufferAttribute;
    const I = geo.getIndex();
    const base = this.pos.length / 3;
    const deposit = geo.getAttribute('aDust');
    const pocket = geo.getAttribute('aHollow');
    if (pocket && !this.hollow) this.hollow = new Array(base*2).fill(0);
    const cbase = this.cpos.length / 3;
    _nm.getNormalMatrix(m);
    for (let i = 0; i < P.count; i++) {
      _v.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(m);
      _n.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(_nm).normalize();
      this.pos.push(_v.x, _v.y, _v.z);
      this.nor.push(_n.x, _n.y, _n.z);
      this.dust.push(deposit ? deposit.getX(i) : dust);
      if (this.hollow) this.hollow.push(pocket?.getX(i) ?? 0, pocket?.getY(i) ?? 0);
      if (collide) this.cpos.push(_v.x, _v.y, _v.z);
    }
    const n = I ? I.count : P.count;
    for (let i = 0; i < n; i++) {
      const k = I ? I.getX(i) : i;
      this.idx.push(base + k);
      if (collide) this.cidx.push(cbase + k);
    }
    this.parts.push(this.pos.length / 3);
    return this;
  }

  /** A boulder half sunk into the ground at (x,z). `s` is its rough radius. */
  rock(x: number, z: number, s: number, seed: number, o: { sink?: number; detail?: number; collide?: boolean; ry?: number; tilt?: number; sy?: number; blocky?: number; y?: number } = {}): this {
    const y = (o.y ?? G.terrain.heightAt(x, z)) - s * (o.sink ?? 0.3);
    const g = boulder(seed % 9, o.detail ?? (s > 2.5 ? 7 : s > 0.9 ? 5 : 3), o.blocky ?? 3.2);
    return this.add(g, M(x, y, z, o.ry ?? seed * 2.4, o.tilt ?? 0, (o.tilt ?? 0) * 0.6, [s, s * (o.sy ?? 1), s]), o.collide ?? s > 0.8);
  }

  build(material: THREE.ShaderMaterial, name = 'rocks'): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aDust', new THREE.Float32BufferAttribute(this.dust, 1));
    if (this.hollow) {
      g.setAttribute('aHollow', new THREE.Float32BufferAttribute(this.hollow, 2));
      this.hollow = undefined;
    }
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    tileMesh(mesh, 14, 0, this.parts);
    this.parts = [];
    if (this.cidx.length) addStaticTrimesh(new Float32Array(this.cpos), new Uint32Array(this.cidx));
    this.pos = []; this.nor = []; this.dust = []; this.idx = []; this.cpos = []; this.cidx = [];
    return mesh;
  }
}

// ---------------------------------------------------------------------------------------------
// Areas
// ---------------------------------------------------------------------------------------------

export interface Interactable {
  id: string;
  /** What it is: drives the prompt icon and what the game does (see index.ts). */
  kind: string;
  x: number; y: number; z: number;
  radius: number;
  prompt: string;
  /** Auto-trigger on proximity instead of a button press. */
  auto?: boolean;
  enabled?: boolean;
}

export const DUST = { sand: 0xcfa06a, ash: 0x5a4d4e, salt: 0xe6ddd0, red: 0xb9794e, scree: 0x8f7458 } as const;

/** One named cluster of dressing: a prop batch, a rock batch, colliders and interactables. */
export class Area {
  readonly occluders:Solid[]=[];
  readonly props: Batch;
  readonly rocks = new RockBatch();
  readonly hearths: THREE.Vector3[] = [];
  readonly interactables: Interactable[] = [];
  readonly rng: Rng;
  readonly name: string;
  readonly dust: number;
  readonly rockPalette: keyof typeof ROCK_PALETTES;
  constructor(name: string, seed: number, dust: number = DUST.sand, rockPalette: keyof typeof ROCK_PALETTES = 'tan') { this.name = name; this.dust = dust; this.rockPalette = rockPalette;
    this.props = new Batch(seed);
    this.rng = mulberry32(seed * 31 + 7);
  }
  h(x: number, z: number): number {
    return G.terrain.heightAt(x, z);
  }
  /** Solid box collider; (cx, cy, cz) is the centre. */
  solid(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw = 0) {
    addStaticBox(cx, cy, cz, hx, hy, hz, yaw);
  }
  post(cx: number, y0: number, cz: number, h: number, r: number) {
    addStaticCylinder(cx, y0 + h / 2, cz, h / 2, r);
  }
  interact(id: string, kind: string, x: number, z: number, prompt: string, o: { y?: number; radius?: number; auto?: boolean } = {}): Interactable {
    const it: Interactable = { id, kind, x, y: o.y ?? this.h(x, z), z, radius: o.radius ?? 2.6, prompt, auto: o.auto, enabled: true };
    this.interactables.push(it);
    return it;
  }
  finish(parent: THREE.Object3D): THREE.Group {
    const g = new THREE.Group();
    g.name = this.name;
    if(this.hearths.length) g.userData.hearths=this.hearths;
    if (this.props.count) g.add(this.props.build(makePropMaterial(this.dust), this.name + ':props'));
    if (!this.rocks.empty) g.add(this.rocks.build(rockMaterial(this.rockPalette), this.name + ':rocks'));
    for (const mesh of g.children) mesh.userData.sunCaster = true;
    finishGrove(this,g);
    registerBuildings(parent,g,this.occluders);
    parent.add(g);
    return g;
  }
}

export const rnd = (r: Rng, a: number, b: number) => a + (b - a) * r();

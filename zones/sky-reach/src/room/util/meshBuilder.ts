/**
 * Bakes many coloured primitives into one BufferGeometry for the world
 * material. Vertex format (compact, phone friendly):
 *   position  Float32 x3
 *   normal    Int8 x3 (normalised)
 *   color     Uint8 x4 (sRGB albedo, a = baked occlusion)
 *   aMat      Uint8 x4 (normalised): x = 32 × kind + finish before normalization, y = wind sway,
 *             z = emissive, w = translucency (light through leaves/cloth)
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, LatheGeometry, Matrix3, OctahedronGeometry, Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { noise3 } from './noise.ts';
import { blobDetail, chance, flatLids, openEnds, sides, turns } from '../../slim.ts';

/** Surface kinds understood by the world shader. */
export const KIND = {
  plain: 0, // painted solid: wood, plaster, cloth
  grass: 1,
  rock: 2,
  foliage: 3,
  glow: 4, // emissive (lanterns, windows, runes)
  water: 5,
  path: 6,
  metal: 7,
} as const;
export type Kind = (typeof KIND)[keyof typeof KIND];

export type ColorLike = number | Color;

export interface Paint {
  /** Albedo, or [bottom, top] for a vertical gradient across the shape's own height. */
  color: ColorLike | [ColorLike, ColorLike];
  kind?: Kind;
  /** Grain in the finished batch's object space. True follows the
   * longest transformed dimension of a beam, cylinder or plank. */
  grain?: boolean | 'x' | 'y' | 'z';
  /** Explicit low five bits of the surface byte. Overrides grain.
   * 16 woven cloth, 17 skin, 18 hair, 19 eyes, 20 leather.
   * 29–31 store garment UVs in place of sway and sss. */
  finish?: number;
  sway?: number;
  emissive?: number;
  sss?: number;
  /** Baked occlusion 0..1 (1 = open). Or [bottom, top]. */
  ao?: number | [number, number];
  /** Facet the shape (duplicate verts, face normals). */
  flat?: boolean;
  /** Random per-vertex lightness jitter. */
  jitter?: number;
  /** Displace vertices along their normal with 3D noise: [amplitude, frequency]. */
  lump?: [number, number];
}

const _c0 = new Color();
const _c1 = new Color();
const _v = new Vector3();
const _n = new Vector3();
const _nm = new Matrix3();

function toColor(c: ColorLike, out: Color): Color {
  return typeof c === 'number' ? out.setHex(c) : out.copy(c);
}

// Three low-bit tags sit below the half-step between surface kinds, so
// even a material that only decodes the kind sees the original material.
function grainCode(g: Paint['grain'], matrix: Matrix4): number {
  if (!g) return 0;
  if (g !== true) return g === 'x' ? 4 : g === 'y' ? 8 : 12;
  const e = matrix.elements;
  const x = e[0] ** 2 + e[4] ** 2 + e[8] ** 2;
  const y = e[1] ** 2 + e[5] ** 2 + e[9] ** 2;
  const z = e[2] ** 2 + e[6] ** 2 + e[10] ** 2;
  return x >= y && x >= z ? 4 : y >= z ? 8 : 12;
}

const geoCache = new Map<string, BufferGeometry>();
function drum(top: number, seg: number, open: boolean): BufferGeometry {
  const g = new CylinderGeometry(top, 1, 1, seg, 1, open);
  if (!open) flatLids(g, seg);
  return g;
}
function cached(key: string, make: () => BufferGeometry): BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

// Face buffers stay on the CPU. add() bakes each one synchronously
// before the next call can overwrite its coordinates or normals.
function faceBuffer(indices: number[], flat = false) {
  const n = flat ? indices.length : Math.max(...indices) + 1;
  const positions = new Float32Array(n * 3);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  if (!flat) geo.setIndex(indices);
  return { positions, geo };
}
const triOrder = [0, 1, 2], quadOrder = [0, 1, 2, 0, 2, 3];
const triFace = faceBuffer(triOrder);
const quadFace = faceBuffer(quadOrder);
const splitTri = faceBuffer(triOrder, true);
const splitQuad = faceBuffer(quadOrder, true);

export class MeshBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private mat: number[] = [];
  private idx: number[] = [];
  private skin: number[] = [];
  /** Bone index written to every vertex added from now on (skinned builds only). */
  bone = 0;
  private stack: Matrix4[] = [];
  /** Current transform applied to everything added. */
  readonly m = new Matrix4();
  private seed = 1;
  /** How much the current transform enlarges things. */
  private get size(): number { return Math.cbrt(Math.abs(this.m.determinant())); }

  get vertexCount(): number {
    return this.pos.length / 3;
  }
  get triangleCount(): number {
    return this.idx.length / 3;
  }

  push(): this {
    this.stack.push(this.m.clone());
    return this;
  }
  pop(): this {
    const m = this.stack.pop();
    if (m) this.m.copy(m);
    return this;
  }
  reset(): this {
    this.m.identity();
    return this;
  }
  translate(x: number, y: number, z: number): this {
    this.m.multiply(_m1.makeTranslation(x, y, z));
    return this;
  }
  rotateY(a: number): this {
    this.m.multiply(_m1.makeRotationY(a));
    return this;
  }
  rotateX(a: number): this {
    this.m.multiply(_m1.makeRotationX(a));
    return this;
  }
  rotateZ(a: number): this {
    this.m.multiply(_m1.makeRotationZ(a));
    return this;
  }
  scale(x: number, y = x, z = x): this {
    this.m.multiply(_m1.makeScale(x, y, z));
    return this;
  }
  apply(mat: Matrix4): this {
    this.m.multiply(mat);
    return this;
  }

  /** Add any geometry under the current transform, with an extra local transform. */
  add(geo: BufferGeometry, paint: Paint, local?: Matrix4): this {
    let g = geo;
    if (paint.flat) {
      const key = 'flat:' + geo.uuid;
      g = cached(key, () => {
        const f = geo.index ? geo.toNonIndexed() : geo.clone();
        f.computeVertexNormals();
        return f;
      });
    }
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const index = g.index;
    const mtx = local ? _m2.multiplyMatrices(this.m, local) : this.m;
    _nm.getNormalMatrix(mtx);
    const base = this.pos.length / 3;

    let yMin = Infinity;
    let yMax = -Infinity;
    const grad = Array.isArray(paint.color);
    const aoGrad = Array.isArray(paint.ao);
    if (grad || aoGrad) {
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        if (y < yMin) yMin = y;
        if (y > yMax) yMax = y;
      }
    }
    const span = Math.max(1e-5, yMax - yMin);
    if (grad) {
      toColor((paint.color as [ColorLike, ColorLike])[0], _c0);
      toColor((paint.color as [ColorLike, ColorLike])[1], _c1);
    } else {
      toColor(paint.color as ColorLike, _c0);
    }
    // vertex colours are stored in sRGB bytes; Color is linear -> convert back
    const c0 = [lin2srgb(_c0.r), lin2srgb(_c0.g), lin2srgb(_c0.b)];
    const c1 = grad ? [lin2srgb(_c1.r), lin2srgb(_c1.g), lin2srgb(_c1.b)] : c0;
    const ao0 = aoGrad ? (paint.ao as [number, number])[0] : ((paint.ao as number) ?? 1);
    const ao1 = aoGrad ? (paint.ao as [number, number])[1] : ao0;
    const kind = (paint.kind ?? KIND.plain) * 32 + ((paint.finish ?? grainCode(paint.grain, mtx)) & 31);
    const sway = Math.round((paint.sway ?? 0) * 255);
    const emis = Math.round(Math.min(1, (paint.emissive ?? 0) / 8) * 255);
    const sss = Math.round((paint.sss ?? 0) * 255);
    const jit = paint.jitter ?? 0;
    const lump = paint.lump;
    const seed = this.seed++;

    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i);
      _n.fromBufferAttribute(n, i);
      const t = grad || aoGrad ? (_v.y - yMin) / span : 0;
      if (lump) {
        const d = noise3(_v.x * lump[1] + seed * 7.1, _v.y * lump[1], _v.z * lump[1], seed) * lump[0];
        // A stone corner and the rim of a drum can have a different
        // normal on each face. Move all copies along a common radius
        // so a hand-cut facet cannot split from the next one.
        if (geo instanceof IcosahedronGeometry) _v.multiplyScalar(1 + d);
        else if (geo instanceof CylinderGeometry) {
          _v.x *= 1 + d;
          _v.z *= 1 + d;
        } else _v.addScaledVector(_n, d);
      }
      _v.applyMatrix4(mtx);
      _n.applyMatrix3(_nm).normalize();
      this.pos.push(_v.x, _v.y, _v.z);
      this.nor.push(_n.x, _n.y, _n.z);
      let j = 1;
      if (jit) j = 1 + chance((hash(i * 7.31 + seed * 13.7) - 0.5) * 2) * jit;
      this.col.push(
        clamp255((c0[0] + (c1[0] - c0[0]) * t) * j),
        clamp255((c0[1] + (c1[1] - c0[1]) * t) * j),
        clamp255((c0[2] + (c1[2] - c0[2]) * t) * j),
        clamp255(ao0 + (ao1 - ao0) * t),
      );
      this.mat.push(kind, sway, emis, sss);
      this.skin.push(this.bone);
    }
    if (index) {
      for (let i = 0; i < index.count; i++) this.idx.push(base + index.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    }
    return this;
  }

  // ── primitives (centred on the current origin unless noted) ──

  box(sx: number, sy: number, sz: number, paint: Paint, x = 0, y = 0, z = 0): this {
    const g = cached('box', () => new BoxGeometry(1, 1, 1));
    return this.add(g, paint, _m3.makeScale(sx, sy, sz).setPosition(x, y, z));
  }
  /** Box sitting on y (its base at y). */
  boxOn(sx: number, sy: number, sz: number, paint: Paint, x = 0, y = 0, z = 0): this {
    return this.box(sx, sy, sz, paint, x, y + sy / 2, z);
  }
  /** Cylinder standing on y, radii at top and bottom. */
  cyl(rTop: number, rBot: number, h: number, seg: number, paint: Paint, x = 0, y = 0, z = 0, open = false): this {
    seg = sides(seg, Math.max(rTop, rBot) * this.size);
    const key = `cyl:${(rTop / Math.max(rBot, 1e-4)).toFixed(3)}:${seg}:${open}`;
    const g = cached(key, () => drum(rTop / Math.max(rBot, 1e-4), seg, open));
    const rb = Math.max(rBot, 1e-4);
    return this.add(g, paint, _m3.makeScale(rb, h, rb).setPosition(x, y + h / 2, z));
  }
  cone(r: number, h: number, seg: number, paint: Paint, x = 0, y = 0, z = 0): this {
    seg = sides(seg, r * this.size);
    const g = cached(`cone:${seg}`, () => new ConeGeometry(1, 1, seg, 1));
    return this.add(g, paint, _m3.makeScale(r, h, r).setPosition(x, y + h / 2, z));
  }
  /** Ellipsoid blob (icosphere). */
  blob(rx: number, ry: number, rz: number, detail: number, paint: Paint, x = 0, y = 0, z = 0): this {
    if (!paint.lump) detail = blobDetail(detail, Math.max(rx, ry, rz) * this.size);
    const g = cached(`ico:${detail}`, () => (detail < 0 ? new OctahedronGeometry(1) : new IcosahedronGeometry(1, detail)));
    return this.add(g, paint, _m3.makeScale(rx, ry, rz).setPosition(x, y, z));
  }
  sphere(r: number, wseg: number, hseg: number, paint: Paint, x = 0, y = 0, z = 0): this {
    const g = cached(`sph:${wseg}:${hseg}`, () => new SphereGeometry(1, wseg, hseg));
    return this.add(g, paint, _m3.makeScale(r, r, r).setPosition(x, y, z));
  }
  torus(r: number, tube: number, rseg: number, tseg: number, paint: Paint, x = 0, y = 0, z = 0, arc = Math.PI * 2): this {
    rseg = sides(rseg, tube * this.size);
    tseg = turns(tseg, (r + tube) * this.size, arc);
    const g = cached(`tor:${(tube / r).toFixed(3)}:${rseg}:${tseg}:${arc.toFixed(3)}`, () => new TorusGeometry(1, tube / r, rseg, tseg, arc));
    return this.add(g, paint, _m3.makeScale(r, r, r).setPosition(x, y, z));
  }
  /** A torus lying flat (its hole points up): floor rings, rims, haloes. */
  ring(r: number, tube: number, rseg: number, tseg: number, paint: Paint, x = 0, y = 0, z = 0): this {
    this.push().translate(x, y, z).rotateX(Math.PI / 2);
    this.torus(r, tube, rseg, tseg, paint);
    return this.pop();
  }
  /** Surface of revolution from [radius, y] pairs. */
  lathe(profile: [number, number][], seg: number, paint: Paint, x = 0, y = 0, z = 0): this {
    seg = turns(seg, Math.max(...profile.map(([r]) => r)) * this.size);
    const g = new LatheGeometry(
      profile.map(([r, yy]) => new Vector2(r, yy)),
      seg,
    );
    this.add(g, paint, _m3.makeTranslation(x, y, z));
    g.dispose();
    return this;
  }
  /** A beam between two points (square section). */
  beam(a: Vector3, b: Vector3, w: number, paint: Paint, h = w): this {
    const d = _v2.subVectors(b, a);
    const len = d.length();
    if (len < 1e-5) return this;
    _q.setFromUnitVectors(_up, d.normalize());
    _m3.compose(_v3.addVectors(a, b).multiplyScalar(0.5), _q, _v4.set(w, len, h));
    const g = cached('box', () => new BoxGeometry(1, 1, 1));
    return this.add(g, paint, _m3);
  }
  /** A round pole between two points. */
  pole(a: Vector3, b: Vector3, r: number, seg: number, paint: Paint, rEnd = r): this {
    const d = _v2.subVectors(b, a);
    const len = d.length();
    if (len < 1e-5) return this;
    _q.setFromUnitVectors(_up, d.normalize());
    const thick = Math.max(r, rEnd) * this.size, open = openEnds(thick);
    seg = sides(seg, thick);
    const key = `cyl:${(rEnd / r).toFixed(3)}:${seg}:${open}`;
    const g = cached(key, () => drum(rEnd / r, seg, open));
    _m3.compose(_v3.addVectors(a, b).multiplyScalar(0.5), _q, _v4.set(r, len, r));
    return this.add(g, paint, _m3);
  }
  /** Arbitrary quad a,b,c,d (counter-clockwise), flat normal. Double-sided adds a back face with its own normals. */
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, paint: Paint, doubleSided = false): this {
    this.flatFace([a, b, c, d], paint);
    if (doubleSided) this.flatFace([d, c, b, a], paint);
    return this;
  }
  /** Triangle a,b,c. */
  tri(a: Vector3, b: Vector3, c: Vector3, paint: Paint, doubleSided = false): this {
    this.flatFace([a, b, c], paint);
    if (doubleSided) this.flatFace([c, b, a], paint);
    return this;
  }
  private flatFace(pts: Vector3[], paint: Paint): void {
    const quad = pts.length === 4;
    if (paint.flat) {
      // A folded fabric quad may need two independent face normals.
      // Never put mutable buffers in add()'s immutable flat-shape cache.
      const { positions, geo } = quad ? splitQuad : splitTri;
      const order = quad ? quadOrder : triOrder;
      for (let i = 0; i < order.length; i++) pts[order[i]].toArray(positions, i * 3);
      geo.computeVertexNormals();
      this.add(geo, { ...paint, flat: false });
    } else {
      const { positions, geo } = quad ? quadFace : triFace;
      for (let i = 0; i < pts.length; i++) pts[i].toArray(positions, i * 3);
      geo.computeVertexNormals();
      this.add(geo, paint);
    }
  }

  /** Merge another builder's contents (already in world space). */
  merge(o: MeshBuilder): this {
    const base = this.pos.length / 3;
    for (const v of o.pos) this.pos.push(v);
    for (const v of o.nor) this.nor.push(v);
    for (const v of o.col) this.col.push(v);
    for (const v of o.mat) this.mat.push(v);
    for (const v of o.skin) this.skin.push(v);
    for (const v of o.idx) this.idx.push(v + base);
    return this;
  }

  /** Flag the thin posts or rigging just built. Only the section in
   * front of the rider can vanish. The low bit is spare in the four
   * standard finishes (plain, x, y and z grain). */
  openSightline(first: number): void {
    for (let i=4*first; i<this.mat.length; i+=4) {
      const finish=this.mat[i]&31;
      if (finish<=12 && finish%4===0) this.mat[i]|=1;
    }
  }

  /** Raw access for generators that write vertices directly. */
  rawVertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number, g: number, b: number, ao: number, kind: Kind, sway = 0, emissive = 0, sss = 0, grain?: Paint['grain'], finish?: number): number {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.col.push(clamp255(r), clamp255(g), clamp255(b), clamp255(ao));
    this.mat.push(kind * 32 + ((finish ?? grainCode(grain, this.m)) & 31), Math.round(sway * 255), Math.round(Math.min(1, emissive / 8) * 255), Math.round(sss * 255));
    this.skin.push(this.bone);
    return this.pos.length / 3 - 1;
  }
  rawTri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  isEmpty(): boolean {
    return this.idx.length === 0;
  }

  /** Positions + indices for a physics trimesh. */
  collider(): { vertices: Float32Array; indices: Uint32Array } {
    return { vertices: new Float32Array(this.pos), indices: new Uint32Array(this.idx) };
  }

  build(skinned = false): BufferGeometry {
    const geo = new BufferGeometry();
    const n = this.pos.length / 3;
    if (skinned) {
      const si = new Uint16Array(n * 4);
      const sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        si[i * 4] = this.skin[i];
        sw[i * 4] = 1;
      }
      geo.setAttribute('skinIndex', new BufferAttribute(si, 4));
      geo.setAttribute('skinWeight', new BufferAttribute(sw, 4));
    }
    geo.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    const nor = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) {
      nor[i * 4] = Math.round(this.nor[i * 3] * 127);
      nor[i * 4 + 1] = Math.round(this.nor[i * 3 + 1] * 127);
      nor[i * 4 + 2] = Math.round(this.nor[i * 3 + 2] * 127);
    }
    geo.setAttribute('normal', new BufferAttribute(nor, 4, true));
    geo.setAttribute('color', new BufferAttribute(new Uint8Array(this.col), 4, true));
    geo.setAttribute('aMat', new BufferAttribute(new Uint8Array(this.mat), 4, true));
    geo.setIndex(n > 65535 ? new BufferAttribute(new Uint32Array(this.idx), 1) : new BufferAttribute(new Uint16Array(this.idx), 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }
}

const _m1 = new Matrix4();
const _m2 = new Matrix4();
const _m3 = new Matrix4();
const _v2 = new Vector3();
const _v3 = new Vector3();
const _v4 = new Vector3();
const _q = new Quaternion();
const _up = new Vector3(0, 1, 0);

function hash(n: number): number {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}
function clamp255(v: number): number {
  return v < 0 ? 0 : v > 1 ? 255 : Math.round(v * 255);
}
function lin2srgb(v: number): number {
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

/** sRGB hex -> [r,g,b] in sRGB 0..1 (what rawVertex expects). */
export function hexRgb(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}
export function mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

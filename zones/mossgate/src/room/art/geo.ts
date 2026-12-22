// A tiny modelling kit: build low-poly models out of coloured primitives and
// merge them into one geometry (optionally rigged, one bone per part).
import * as THREE from 'three';
import { hash2 } from '../core/math.ts';

export interface PartOpts {
  /** sRGB hex. */
  color?: number;
  /** Multiply the part's pigment by the source geometry's linear vertex colors. */
  painted?: boolean;
  /** Second colour, blended bottom (color) → top (colorTop) along the part's local Y. */
  colorTop?: number;
  /** Faceted shading for this part. */
  flat?: boolean;
  /** A plastered or painted face: no boards and no courses are drawn on it. */
  plain?: boolean;
  /** Stone laid in courses although it is not a square-cut block: a round tower, a well's drum. */
  built?: boolean;
  /** Stone only: one great stone, not built work. It takes no courses, but its flat faces are still a dressed block's (toon.ts). */
  megalith?: boolean;
  /** Wind sway weight at the bottom and top of the part. */
  sway?: [number, number];
  /** Bone index for rigid skinning. */
  bone?: number;
  /** Optional second bone; aBoneBlend can supply authored weights in place of the default vertical blend. */
  bone2?: number;
  /** Lumpiness: displace vertices along their normals by up to this much. */
  lumpy?: number;
  /** Brighten/darken per vertex at random, for a hand-painted look. */
  speckle?: number;
  seed?: number;
  /** Self-lit: 0.5 a soft glow, 2+ blooms. The colour keeps its hue. */
  glow?: number;
}

const _c = new THREE.Color(), _c2 = new THREE.Color(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _g = new THREE.Vector3();
const _nm = new THREE.Matrix3();

export class Geo {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private sway: number[] = [];
  /** per vertex, the way its part's grain runs: the long axis of the part (a board's length, a post's height) */
  private grain: number[] = [];
  /** per vertex: 1 on a square-cut block, 0 elsewhere (coursed masonry is drawn only on built work) */
  private built: number[] = [];
  private skinI: number[] = [];
  private skinW: number[] = [];
  private idx: number[] = [];
  private stack: THREE.Matrix4[] = [];
  private m = new THREE.Matrix4();
  rigged = false;
  /** The zone stores these once and places copies, instead of merging them. Only where `stamping` is on. */
  stamping = false;
  readonly stamps: { name: string; at: THREE.Matrix4; tint: THREE.Color; make: () => THREE.BufferGeometry }[] = [];
  stamp(name: string, tint: THREE.Color, make: () => THREE.BufferGeometry): void { this.stamps.push({ name, at: this.m.clone(), tint, make }); }
  hasSway = false;
  mark(): [number, number] { return [this.pos.length / 3, this.idx.length]; }
  /** Takes out what was built since the mark, as a thing of its own in the present placement. */
  take([v, i]: [number, number]): Geo | null {
    if (this.idx.length === i) return null;
    const out = new Geo(), back = this.m.clone().invert(), n = new THREE.Matrix3().setFromMatrix4(this.m).transpose(), p = new THREE.Vector3(), size = Math.cbrt(this.m.determinant());
    out.pos = this.pos.splice(v * 3); out.nor = this.nor.splice(v * 3); out.col = this.col.splice(v * 3); out.sway = this.sway.splice(v); out.grain = this.grain.splice(v * 3); out.built = this.built.splice(v); out.skinI = this.skinI.splice(v * 4); out.skinW = this.skinW.splice(v * 4);
    out.idx = this.idx.splice(i).map((k) => k - v); out.hasSway = this.hasSway;
    for (let k = 0; k < out.pos.length; k += 3) {
      p.fromArray(out.pos, k).applyMatrix4(back).toArray(out.pos, k); p.fromArray(out.nor, k).applyMatrix3(n).normalize().toArray(out.nor, k);
      p.fromArray(out.grain, k); if (p.lengthSq()) { const l = p.length(); p.applyMatrix3(n).setLength(l); } p.toArray(out.grain, k);
    }
    void size; return out;
  }

  // ---- transform stack
  push(): this { this.stack.push(this.m.clone()); return this; }
  pop(): this { this.m = this.stack.pop() ?? new THREE.Matrix4(); return this; }
  reset(): this { this.m.identity(); return this; }
  move(x: number, y: number, z: number): this { this.m.multiply(_t.makeTranslation(x, y, z)); return this; }
  rot(x: number, y: number, z: number): this { this.m.multiply(_t.makeRotationFromEuler(_e.set(x, y, z, 'YXZ'))); return this; }
  scale(x: number, y = x, z = x): this { this.m.multiply(_t.makeScale(x, y, z)); return this; }

  /** Merge any geometry at the current transform (plus optional local placement). */
  add(g: THREE.BufferGeometry, o: PartOpts = {}, at?: THREE.Matrix4): this {
    let geo = g;
    if (o.lumpy) {
      // weld first so neighbouring faces move together, then push each vertex along its smooth normal
      geo = mergeVerts(geo);
      const lp = geo.getAttribute('position'), ln = geo.getAttribute('normal');
      const seed0 = o.seed ?? 1;
      for (let i = 0; i < lp.count; i++) {
        const x = lp.getX(i), y = lp.getY(i), z = lp.getZ(i);
        const h = (hash2(Math.round(x * 911), Math.round(y * 757 + z * 1291), seed0) - 0.5) * 2 * o.lumpy;
        lp.setXYZ(i, x + ln.getX(i) * h, y + ln.getY(i) * h, z + ln.getZ(i) * h);
      }
      geo.computeVertexNormals();
    }
    if (o.flat && geo.index) geo = geo.toNonIndexed();
    if (o.flat) geo.computeVertexNormals();
    const p = geo.getAttribute('position'), nrm = geo.getAttribute('normal');
    const mat = at ? _t2.multiplyMatrices(this.m, at) : this.m;
    _nm.getNormalMatrix(mat);
    geo.computeBoundingBox();
    const y0 = geo.boundingBox!.min.y, y1 = geo.boundingBox!.max.y, dy = Math.max(1e-6, y1 - y0);
    // the grain runs the long way of the part; a part with no long way (a ball, a block) stands it upright
    const ex = geo.boundingBox!.max.x - geo.boundingBox!.min.x, ez = geo.boundingBox!.max.z - geo.boundingBox!.min.z;
    if (ex > dy * 1.25 && ex >= ez) _g.set(1, 0, 0); else if (ez > dy * 1.25 && ez > ex) _g.set(0, 0, 1); else _g.set(0, 1, 0);
    _g.transformDirection(mat);
    if (o.plain) _g.set(0, 0, 0);
    // a square-cut block (24 corners) is built work; anything else in stone is a boulder
    const built = o.megalith ? 0.6 : !o.plain && (o.built || geo.attributes.position.count === 24 || geo.attributes.position.count === 36) ? 1 : 0;
    const base = this.pos.length / 3;
    _c.setHex(o.color ?? 0xffffff, THREE.SRGBColorSpace);
    if (o.colorTop !== undefined) _c2.setHex(o.colorTop, THREE.SRGBColorSpace);
    const seed = o.seed ?? 1;
    const boneBlend = o.bone2 !== undefined ? geo.getAttribute('aBoneBlend') : undefined;
    const paint = o.painted ? geo.getAttribute('color') : undefined;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i);
      _n.fromBufferAttribute(nrm, i);
      const t = (_v.y - y0) / dy;
      let r = _c.r, gg = _c.g, b = _c.b;
      if (o.colorTop !== undefined) { r += (_c2.r - r) * t; gg += (_c2.g - gg) * t; b += (_c2.b - b) * t; }
      if (paint) { r *= paint.getX(i); gg *= paint.getY(i); b *= paint.getZ(i); }
      if (o.speckle) {
        const s = 1 + (hash2(Math.round(_v.x * 613), Math.round(_v.y * 419 + _v.z * 877), seed + 5) - 0.5) * 2 * o.speckle;
        r *= s; gg *= s; b *= s;
      }
      if (o.glow) { const k = (1.2 + o.glow) / Math.max(r, gg, b, 1e-3); r *= k; gg *= k; b *= k; }
      _v.applyMatrix4(mat);
      _n.applyMatrix3(_nm).normalize();
      this.pos.push(_v.x, _v.y, _v.z);
      this.nor.push(_n.x, _n.y, _n.z);
      this.col.push(r, gg, b);
      const sw = o.sway ? o.sway[0] + (o.sway[1] - o.sway[0]) * t : 0;
      if (sw) this.hasSway = true;
      this.sway.push(sw);
      this.grain.push(_g.x, _g.y, _g.z);
      this.built.push(built);
      if (o.bone !== undefined) {
        this.rigged = true;
        const w2 = boneBlend?.getX(i) ?? (o.bone2 !== undefined ? t * t * 0.5 : 0);
        this.skinI.push(o.bone, o.bone2 ?? 0, 0, 0);
        this.skinW.push(1 - w2, w2, 0, 0);
      } else {
        this.skinI.push(0, 0, 0, 0);
        this.skinW.push(1, 0, 0, 0);
      }
    }
    if (geo.index) {
      const ix = geo.index;
      for (let i = 0; i < ix.count; i++) this.idx.push(base + ix.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    }
    // mirrored transforms flip winding
    if (mat.determinant() < 0) {
      for (let i = this.idx.length - (geo.index ? geo.index.count : p.count); i < this.idx.length; i += 3) {
        const a = this.idx[i]; this.idx[i] = this.idx[i + 1]; this.idx[i + 1] = a;
      }
    }
    return this;
  }

  private place(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 {
    return _pm.compose(_pv.set(x, y, z), _pq.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _ps.set(sx, sy, sz)).clone();
  }

  box(w: number, h: number, d: number, at: Placement, o: PartOpts = {}): this {
    return this.add(new THREE.BoxGeometry(w, h, d), { flat: true, ...o }, this.pl(at));
  }
  /** Cylinder standing on its base at the placement point. */
  cyl(rTop: number, rBot: number, h: number, seg: number, at: Placement, o: PartOpts = {}, open = false): this {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open);
    g.translate(0, h / 2, 0);
    return this.add(g, o, this.pl(at));
  }
  cone(r: number, h: number, seg: number, at: Placement, o: PartOpts = {}): this {
    const g = new THREE.ConeGeometry(r, h, seg, 1);
    g.translate(0, h / 2, 0);
    return this.add(g, o, this.pl(at));
  }
  sphere(r: number, at: Placement, o: PartOpts = {}, w = 10, h = 7): this {
    return this.add(new THREE.SphereGeometry(r, w, h), o, this.pl(at));
  }
  ico(r: number, detail: number, at: Placement, o: PartOpts = {}): this {
    // merged vertices so lumps and smooth normals work
    const g = mergeVerts(new THREE.IcosahedronGeometry(r, detail));
    return this.add(g, o, this.pl(at));
  }
  /** A capsule-ish limb from a to b. */
  limb(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r0: number, r1: number, seg: number, o: PartOpts = {}): this {
    const d = _v.set(bx - ax, by - ay, bz - az);
    const len = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1);
    g.translate(0, len / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(_up, d.clone().normalize());
    const mat = new THREE.Matrix4().compose(new THREE.Vector3(ax, ay, az), q, new THREE.Vector3(1, 1, 1));
    return this.add(g, o, mat);
  }
  /** Surface of revolution: points are [radius, y]. */
  lathe(pts: [number, number][], seg: number, at: Placement, o: PartOpts = {}): this {
    const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
    return this.add(g, o, this.pl(at));
  }
  /** Closed elliptical sections from foot to crown. Moving a section offsets a cheek, welt or fold in depth. */
  loft(sections: readonly (readonly [y: number, rx: number, rz: number, x: number, z: number])[], sides: number, o: PartOpts, hemWave = 0): this {
    const pos: number[] = [], indices: number[] = [];
    for (const [i, [y, rx, rz, x, z]] of sections.entries()) {
      for (let j = 0; j < sides; j++) {
        const a = 2 * Math.PI * j / sides;
        const fold = 1 - i / (sections.length - 1);
        pos.push(x + rx * Math.cos(a), y + hemWave * fold * (Math.cos(3 * a) + 0.6 * Math.sin(2 * a)), z + rz * Math.sin(a));
        if (i === 0) continue;
        const lo = (i - 1) * sides + j, next = (i - 1) * sides + (j + 1) % sides;
        indices.push(lo, lo + sides, next, next, lo + sides, next + sides);
      }
    }
    for (const i of [0, sections.length - 1]) {
      const [y, , , x, z] = sections[i], center = pos.length / 3;
      pos.push(x, y, z);
      for (let j = 0; j < sides; j++) {
        const a = i * sides + j, b = i * sides + (j + 1) % sides;
        if (i === 0) indices.push(center, a, b);
        else indices.push(center, b, a);
      }
    }
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    mesh.setIndex(indices);
    mesh.computeVertexNormals();
    return this.add(mesh, o);
  }
  /**
   * A tube swept along a path of [x, y, z, radius] points, closed to a point at both ends: horns, tails,
   * the curl of a hood. `squash` flattens the ring along its second tangent-normal axis (1 is round).
   */
  sweep(path: [number, number, number, number][], seg: number, o: PartOpts = {}, squash = 1,
    profile?: (along: number, angle: number) => number): this {
    const pos: number[] = [], idx: number[] = [];
    const n = path.length;
    const t = new THREE.Vector3(), side = new THREE.Vector3(), upv = new THREE.Vector3();
    const lastTangent = new THREE.Vector3(), turn = new THREE.Quaternion();
    for (let i = 0; i < n; i++) {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], c = path[i];
      t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      // Transport the first ring along the bend. Re-projecting world x at every knot twists a curl
      // through half a turn when its tip crosses the x axis.
      if (i === 0) {
        if (Math.abs(t.x) > 0.99) side.set(0, 0, 1); else side.set(1, 0, 0);
        side.addScaledVector(t, -side.dot(t)).normalize();
      } else {
        turn.setFromUnitVectors(lastTangent, t);
        side.applyQuaternion(turn);
      }
      lastTangent.copy(t);
      upv.crossVectors(t, side);
      for (let k = 0; k < seg; k++) {
        const ang = (k / seg) * Math.PI * 2;
        const radius = profile ? c[3] * profile(i / (n - 1), ang) : c[3];
        const cx = Math.cos(ang) * radius, cy = Math.sin(ang) * radius * squash;
        pos.push(c[0] + side.x * cx + upv.x * cy, c[1] + side.y * cx + upv.y * cy, c[2] + side.z * cx + upv.z * cy);
      }
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) {
      const a = i * seg + k, b = i * seg + ((k + 1) % seg), c = a + seg, d = b + seg;
      idx.push(a, b, c, b, d, c);
    }
    const first = pos.length / 3;
    pos.push(path[0][0], path[0][1], path[0][2]);
    const last = first + 1;
    pos.push(path[n - 1][0], path[n - 1][1], path[n - 1][2]);
    for (let k = 0; k < seg; k++) {
      idx.push(first, (k + 1) % seg, k);
      idx.push(last, (n - 1) * seg + k, (n - 1) * seg + ((k + 1) % seg));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return this.add(g, o);
  }
  /** Flat quad in the XY plane, centred. */
  quad(w: number, h: number, at: Placement, o: PartOpts = {}): this {
    return this.add(new THREE.PlaneGeometry(w, h), o, this.pl(at));
  }

  private pl(at: Placement): THREE.Matrix4 {
    const [x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx] = at;
    return this.place(x, y, z, rx, ry, rz, sx, sy, sz);
  }

  get vertexCount(): number { return this.pos.length / 3; }

  build(opts: { smooth?: boolean; grain?: boolean; course?: boolean } = {}): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.hasSway) g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 1));
    if (opts.grain && this.grain.length === this.pos.length) g.setAttribute('aGrain', new THREE.Float32BufferAttribute(this.grain, 3));
    // stone: the same attribute, but zero off built work, so a boulder is left alone
    if (opts.course && this.grain.length === this.pos.length) g.setAttribute('aGrain', new THREE.Float32BufferAttribute(this.grain.map((v, i) => v * this.built[(i / 3) | 0]), 3));
    if (this.rigged) {
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.skinI, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.skinW, 4));
    }
    g.setIndex(this.idx);
    if (opts.smooth) g.setAttribute('aSmooth', new THREE.Float32BufferAttribute(smoothNormals(this.pos, this.nor), 3));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

export type Placement = [x: number, y: number, z: number, rx?: number, ry?: number, rz?: number, sx?: number, sy?: number, sz?: number];

const _t = new THREE.Matrix4(), _t2 = new THREE.Matrix4(), _pm = new THREE.Matrix4();
const _e = new THREE.Euler(), _pv = new THREE.Vector3(), _ps = new THREE.Vector3(), _pq = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);

/** Averaged normals per position, for outline hulls that do not split at hard edges. */
function smoothNormals(pos: number[], nor: number[]): Float32Array {
  const map = new Map<string, [number, number, number]>();
  const key = (i: number) => `${Math.round(pos[i] * 400)},${Math.round(pos[i + 1] * 400)},${Math.round(pos[i + 2] * 400)}`;
  for (let i = 0; i < pos.length; i += 3) {
    const k = key(i);
    const a = map.get(k);
    if (a) { a[0] += nor[i]; a[1] += nor[i + 1]; a[2] += nor[i + 2]; } else map.set(k, [nor[i], nor[i + 1], nor[i + 2]]);
  }
  const out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    const a = map.get(key(i))!;
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    out[i] = a[0] / l; out[i + 1] = a[1] / l; out[i + 2] = a[2] / l;
  }
  return out;
}

/** Weld vertices that share a position (drops uv). */
export function mergeVerts(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const map = new Map<string, number>();
  const pos: number[] = [], idx: number[] = [];
  const src = g.index;
  const count = src ? src.count : p.count;
  for (let i = 0; i < count; i++) {
    const vi = src ? src.getX(i) : i;
    const x = p.getX(vi), y = p.getY(vi), z = p.getZ(vi);
    const k = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    let id = map.get(k);
    if (id === undefined) { id = pos.length / 3; map.set(k, id); pos.push(x, y, z); }
    idx.push(id);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  out.computeVertexNormals();
  return out;
}

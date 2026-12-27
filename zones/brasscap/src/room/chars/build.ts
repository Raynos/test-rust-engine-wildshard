// A tiny low-poly modelling kit. Everything in the game that isn't rock is
// built in code with this: characters, creatures, guns, buildings, props.
//
// Geometry is non-indexed-friendly (faceted shading comes from the shader),
// colours are linear RGB with alpha = gloss, and every vertex can carry up to
// two bone influences for skinned meshes.
import * as THREE from 'three';

const _c = new THREE.Color();
/** sRGB hex -> linear [r, g, b]. */
export function rgb(hex: number): [number, number, number] {
  _c.setHex(hex, THREE.SRGBColorSpace);
  return [_c.r, _c.g, _c.b];
}

export type Col = number | [number, number, number];
const toRgb = (c: Col): [number, number, number] => (typeof c === 'number' ? rgb(c) : c);

/** Scale a colour's brightness (for trims, shading variation). */
export function shade(c: Col, k: number): [number, number, number] {
  const [r, g, b] = toRgb(c);
  return [r * k, g * k, b * k];
}
export function mixCol(a: Col, b: Col, t: number): [number, number, number] {
  const x = toRgb(a);
  const y = toRgb(b);
  return [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t];
}

/** Bone influence of a vertex: one bone, or a blend of two. */
export type Skin = number | [number, number, number]; // bone | [boneA, boneB, weightOfB]

export interface Ring {
  /** Centre of the ring. */
  p: [number, number, number];
  /** Half extents across (x) and along (z) before orientation. */
  rx: number;
  rz: number;
  col?: Col;
  gloss?: number;
  skin?: Skin;
  /** Twist of the ring about the loft axis, radians. */
  twist?: number;
}

export class MeshBuilder {
  pos: number[] = [];
  col: number[] = [];
  nrm: number[] = [];
  /**
   * What each vertex's piece is made of, for the surface the material draws on it: the way the
   * grain runs (x, y, z, each -127..127) and 127 for timber, -127 for masonry (with y 127: broken stone, 64: heaped dust; with x 127: hay, -127: a loose rock), 0 for neither.
   */
  grn: number[] = [];
  si: number[] = [];
  sw: number[] = [];
  idx: number[] = [];
  private m = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];
  private v = new THREE.Vector3();
  /** Default skin / colour / gloss for subsequent primitives. */
  skin: Skin = 0;
  color: Col = 0xffffff;
  gloss = 0;
  /**
   * What the pieces that follow are made of. 0: the builder judges by shape (a piece much longer
   * than it is wide is timber, with its grain along it). 1: timber whatever its shape. 2: masonry
   * (stone, adobe, plaster), which cracks and has no grain.
   */
  surf: 0 | 1 | 2 = 0;
  private g: [number, number, number, number] = [0, 0, 0, 0];
  private gHeld = false;
  /** Set on the builders of the world's still cells: a made model asked for here is stood in the field of packs instead (world/props/field.ts). */
  field: { readonly ready: boolean; add(name: string, m: THREE.Matrix4, o?: { tint?: number | readonly [number, number, number]; bare?: boolean; low?: boolean; print?: string }): unknown } | null = null;

  get count(): number {
    return this.pos.length / 3;
  }

  // ---- transform stack
  push(): this {
    this.stack.push(this.m.clone());
    return this;
  }
  pop(): this {
    this.m.copy(this.stack.pop()!);
    return this;
  }
  reset(): this {
    this.m.identity();
    return this;
  }
  translate(x: number, y: number, z: number): this {
    this.m.multiply(_m.makeTranslation(x, y, z));
    return this;
  }
  rotate(rx: number, ry: number, rz: number): this {
    this.m.multiply(_m.makeRotationFromEuler(_e.set(rx, ry, rz, 'YXZ')));
    return this;
  }
  scale(x: number, y = x, z = x): this {
    this.m.multiply(_m.makeScale(x, y, z));
    return this;
  }
  /** A copy of the transform as it stands. */
  matrix(): THREE.Matrix4 {
    return this.m.clone();
  }
  setMatrix(m: THREE.Matrix4): this {
    this.m.copy(m);
    return this;
  }

  /** Transform a point by the current matrix (for things placed beside the geometry: lights, signs, colliders). */
  xf(x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(x, y, z).applyMatrix4(this.m);
  }

  /**
   * The piece about to be made: `long` is how long it is along (ax, ay, az) and `wide` how far
   * across, both before the transform. Returns whether this call set it (and so must clear it).
   */
  private grain(ax: number, ay: number, az: number, long: number, wide: number): boolean {
    if (this.gHeld) return false;
    this.gHeld = true;
    if (this.surf === 2) {
      this.g = [0, 0, 0, -127];
      return true;
    }
    const e = this.m.elements;
    const x = e[0]! * ax + e[4]! * ay + e[8]! * az;
    const y = e[1]! * ax + e[5]! * ay + e[9]! * az;
    const z = e[2]! * ax + e[6]! * ay + e[10]! * az;
    const l = Math.hypot(x, y, z);
    if (l > 1e-9 && (this.surf === 1 || long >= wide * 2.2)) this.g = [Math.round((x / l) * 127), Math.round((y / l) * 127), Math.round((z / l) * 127), 127];
    return true;
  }
  private gStack: [number, number, number, number, boolean][] = [];
  /**
   * Say what the vertices that follow are made of, until `grainPop`: timber (1) with its grain
   * along (x, y, z) in the builder's frame, masonry (2), a bed of broken stone (3), heaped dust (4), hay (5) or a loose rock (6). For helpers that lay their own
   * vertices; the builder's own primitives judge for themselves unless one of these holds.
   */
  grainPush(kind: 1 | 2 | 3 | 4 | 5 | 6, x = 0, y = 1, z = 0): this {
    this.gStack.push([this.g[0], this.g[1], this.g[2], this.g[3], this.gHeld]);
    this.gHeld = true;
    if (kind !== 1) this.g = [kind === 5 ? 127 : kind === 6 ? -127 : 0, kind === 3 ? 127 : kind === 4 ? 64 : 0, 0, -127];
    else {
      const e = this.m.elements;
      const ax = e[0]! * x + e[4]! * y + e[8]! * z;
      const ay = e[1]! * x + e[5]! * y + e[9]! * z;
      const az = e[2]! * x + e[6]! * y + e[10]! * z;
      const l = 127 / (Math.hypot(ax, ay, az) || 1);
      this.g = [Math.round(ax * l), Math.round(ay * l), Math.round(az * l), 127];
    }
    return this;
  }
  grainPop(): this {
    const w = this.gStack.pop();
    if (w) {
      this.g = [w[0], w[1], w[2], w[3]];
      this.gHeld = w[4];
    }
    return this;
  }
  private grainEnd(mine: boolean): void {
    if (!mine) return;
    this.gHeld = false;
    this.g = [0, 0, 0, 0];
  }
  /** A box's grain: along its longest side, as the transform leaves it. */
  private grainBox(w: number, h: number, d: number): boolean {
    const e = this.m.elements;
    const lx = Math.hypot(e[0]!, e[1]!, e[2]!) * Math.abs(w);
    const ly = Math.hypot(e[4]!, e[5]!, e[6]!) * Math.abs(h);
    const lz = Math.hypot(e[8]!, e[9]!, e[10]!) * Math.abs(d);
    if (lx >= ly && lx >= lz) return this.grain(1, 0, 0, lx, Math.max(ly, lz));
    if (ly >= lz) return this.grain(0, 1, 0, ly, Math.max(lx, lz));
    return this.grain(0, 0, 1, lz, Math.max(lx, ly));
  }

  // ---- low level
  vert(x: number, y: number, z: number, col: Col = this.color, gloss = this.gloss, skin: Skin = this.skin): number {
    this.v.set(x, y, z).applyMatrix4(this.m);
    this.pos.push(this.v.x, this.v.y, this.v.z);
    const c = toRgb(col);
    this.col.push(c[0], c[1], c[2], gloss);
    this.grn.push(this.g[0], this.g[1], this.g[2], this.g[3]);
    if (typeof skin === 'number') {
      this.si.push(skin, 0, 0, 0);
      this.sw.push(1, 0, 0, 0);
    } else {
      this.si.push(skin[0], skin[1], 0, 0);
      this.sw.push(1 - skin[2], skin[2], 0, 0);
    }
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number): this {
    this.idx.push(a, b, c);
    return this;
  }
  quadI(a: number, b: number, c: number, d: number): this {
    this.idx.push(a, b, c, a, c, d);
    return this;
  }

  // ---- primitives

  /** Axis-aligned box centred on (x, y, z) with full sizes (w, h, d). */
  box(x: number, y: number, z: number, w: number, h: number, d: number, col: Col = this.color, gloss = this.gloss, skin: Skin = this.skin): this {
    const hx = w / 2;
    const hy = h / 2;
    const hz = d / 2;
    const v: number[] = [];
    const mine = this.grainBox(w, h, d);
    for (let i = 0; i < 8; i++) v.push(this.vert(x + (i & 1 ? hx : -hx), y + (i & 2 ? hy : -hy), z + (i & 4 ? hz : -hz), col, gloss, skin));
    this.grainEnd(mine);
    this.quadI(v[0]!, v[2]!, v[3]!, v[1]!); // -z
    this.quadI(v[4]!, v[5]!, v[7]!, v[6]!); // +z
    this.quadI(v[0]!, v[4]!, v[6]!, v[2]!); // -x
    this.quadI(v[1]!, v[3]!, v[7]!, v[5]!); // +x
    this.quadI(v[2]!, v[6]!, v[7]!, v[3]!); // +y
    this.quadI(v[0]!, v[1]!, v[5]!, v[4]!); // -y
    return this;
  }

  /**
   * A box whose top face is scaled (taper) and shifted relative to its base:
   * the workhorse for limbs, boots, roofs, crates.
   */
  taper(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    topScaleX: number,
    topScaleZ = topScaleX,
    col: Col = this.color,
    gloss = this.gloss,
    skin: Skin = this.skin,
    shiftX = 0,
    shiftZ = 0,
  ): this {
    const v: number[] = [];
    const mine = this.grainBox(w, h, d);
    for (let i = 0; i < 8; i++) {
      const top = (i & 2) !== 0;
      const sx = top ? topScaleX : 1;
      const sz = top ? topScaleZ : 1;
      v.push(
        this.vert(
          x + (i & 1 ? w / 2 : -w / 2) * sx + (top ? shiftX : 0),
          y + (top ? h / 2 : -h / 2),
          z + (i & 4 ? d / 2 : -d / 2) * sz + (top ? shiftZ : 0),
          col,
          gloss,
          skin,
        ),
      );
    }
    this.grainEnd(mine);
    this.quadI(v[0]!, v[2]!, v[3]!, v[1]!);
    this.quadI(v[4]!, v[5]!, v[7]!, v[6]!);
    this.quadI(v[0]!, v[4]!, v[6]!, v[2]!);
    this.quadI(v[1]!, v[3]!, v[7]!, v[5]!);
    this.quadI(v[2]!, v[6]!, v[7]!, v[3]!);
    this.quadI(v[0]!, v[1]!, v[5]!, v[4]!);
    return this;
  }

  /**
   * Loft a skin through rings (each an n-gon in its local XZ plane, stacked
   * along whatever path the ring centres describe). Caps both ends.
   */
  loft(rings: Ring[], sides = 6, capStart = true, capEnd = true, phase = 0): this {
    const start = this.count;
    const r0 = rings[0]!;
    const r1 = rings[rings.length - 1]!;
    let wide = 0;
    for (const r of rings) wide = Math.max(wide, r.rx, r.rz);
    const run = Math.hypot(r1.p[0] - r0.p[0], r1.p[1] - r0.p[1], r1.p[2] - r0.p[2]);
    // (measured against 1.2 of its breadth, not 2.2: a barrel is staves, a stake is a stake)
    const mine = run > 1e-6 && this.grain((r1.p[0] - r0.p[0]) / run, (r1.p[1] - r0.p[1]) / run, (r1.p[2] - r0.p[2]) / run, run * 2.2, wide * 2.4);
    for (const r of rings) {
      for (let i = 0; i < sides; i++) {
        const a = ((i + phase) / sides) * Math.PI * 2 + (r.twist ?? 0);
        this.vert(r.p[0] + Math.cos(a) * r.rx, r.p[1], r.p[2] + Math.sin(a) * r.rz, r.col ?? this.color, r.gloss ?? this.gloss, r.skin ?? this.skin);
      }
    }
    for (let k = 0; k < rings.length - 1; k++) {
      for (let i = 0; i < sides; i++) {
        const a = start + k * sides + i;
        const b = start + k * sides + ((i + 1) % sides);
        const c = a + sides;
        const d = b + sides;
        this.idx.push(a, c, b, b, c, d);
      }
    }
    if (capStart) {
      const r = rings[0]!;
      const c = this.vert(r.p[0], r.p[1], r.p[2], r.col ?? this.color, r.gloss ?? this.gloss, r.skin ?? this.skin);
      for (let i = 0; i < sides; i++) this.idx.push(c, start + i, start + ((i + 1) % sides));
    }
    if (capEnd) {
      const k = rings.length - 1;
      const r = rings[k]!;
      const c = this.vert(r.p[0], r.p[1], r.p[2], r.col ?? this.color, r.gloss ?? this.gloss, r.skin ?? this.skin);
      for (let i = 0; i < sides; i++) this.idx.push(c, start + k * sides + ((i + 1) % sides), start + k * sides + i);
    }
    this.grainEnd(mine);
    return this;
  }

  /** Cylinder / cone along +y from y0 to y1. */
  cyl(x: number, y0: number, y1: number, z: number, r0: number, r1: number, sides = 8, col: Col = this.color, gloss = this.gloss, skin: Skin = this.skin): this {
    return this.loft(
      [
        { p: [x, y0, z], rx: r0, rz: r0, col, gloss, skin },
        { p: [x, y1, z], rx: r1, rz: r1, col, gloss, skin },
      ],
      sides,
    );
  }

  /** Cylinder between two arbitrary points. */
  rod(a: [number, number, number], b: [number, number, number], r0: number, r1 = r0, sides = 6, col: Col = this.color, gloss = this.gloss, skin: Skin = this.skin): this {
    const d = _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = d.length();
    if (len < 1e-6) return this;
    this.push();
    this.m.multiply(_m.makeTranslation(a[0], a[1], a[2]));
    _q.setFromUnitVectors(_up, d.multiplyScalar(1 / len));
    this.m.multiply(_m.makeRotationFromQuaternion(_q));
    this.cyl(0, 0, len, 0, r0, r1, sides, col, gloss, skin);
    return this.pop();
  }

  /** Low-poly sphere-ish blob (an n-gon lofted through a few rings). */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, sides = 6, stacks = 3, col: Col = this.color, gloss = this.gloss, skin: Skin = this.skin): this {
    const rings: Ring[] = [];
    for (let k = 0; k <= stacks; k++) {
      const t = k / stacks;
      const a = (t - 0.5) * Math.PI;
      const c = Math.max(0.12, Math.cos(a));
      rings.push({ p: [x, y + Math.sin(a) * ry, z], rx: rx * c, rz: rz * c, col, gloss, skin });
    }
    return this.loft(rings, sides, true, true, 0.5);
  }

  /** A flat polygon fan (two-sided if `both`). Points are in order. */
  poly(pts: [number, number, number][], col: Col = this.color, gloss = this.gloss, skin: Skin = this.skin, both = false): this {
    const ids = pts.map((p) => this.vert(p[0], p[1], p[2], col, gloss, skin));
    for (let i = 1; i < ids.length - 1; i++) this.idx.push(ids[0]!, ids[i]!, ids[i + 1]!);
    if (both) for (let i = 1; i < ids.length - 1; i++) this.idx.push(ids[0]!, ids[i + 1]!, ids[i]!);
    return this;
  }

  /**
   * A sheet through rows of points (cloth, brims, sails). Every row must have
   * the same length. `closed` joins the last column back to the first;
   * `both` emits back faces too so thin cloth is visible from inside.
   */
  grid(rows: { p: [number, number, number]; col?: Col; gloss?: number; skin?: Skin }[][], closed = false, both = true): this {
    const start = this.count;
    const n = rows[0]!.length;
    for (const row of rows) for (const v of row) this.vert(v.p[0], v.p[1], v.p[2], v.col ?? this.color, v.gloss ?? this.gloss, v.skin ?? this.skin);
    const cols = closed ? n : n - 1;
    for (let k = 0; k < rows.length - 1; k++) {
      for (let i = 0; i < cols; i++) {
        const a = start + k * n + i;
        const b = start + k * n + ((i + 1) % n);
        const c = a + n;
        const d = b + n;
        this.idx.push(a, c, b, b, c, d);
        if (both) this.idx.push(a, b, c, b, d, c);
      }
    }
    return this;
  }

  /** Append another builder's geometry through the current transform. */
  merge(o: MeshBuilder, skin?: Skin): this {
    const base = this.count;
    for (let i = 0; i < o.count; i++) {
      this.v.set(o.pos[i * 3]!, o.pos[i * 3 + 1]!, o.pos[i * 3 + 2]!).applyMatrix4(this.m);
      this.pos.push(this.v.x, this.v.y, this.v.z);
      this.col.push(o.col[i * 4]!, o.col[i * 4 + 1]!, o.col[i * 4 + 2]!, o.col[i * 4 + 3]!);
      const gx = o.grn[i * 4] ?? 0;
      const gy = o.grn[i * 4 + 1] ?? 0;
      const gz = o.grn[i * 4 + 2] ?? 0;
      if (gx || gy || gz) {
        const e = this.m.elements;
        const x = e[0]! * gx + e[4]! * gy + e[8]! * gz;
        const y = e[1]! * gx + e[5]! * gy + e[9]! * gz;
        const z = e[2]! * gx + e[6]! * gy + e[10]! * gz;
        const l = 127 / (Math.hypot(x, y, z) || 1);
        this.grn.push(Math.round(x * l), Math.round(y * l), Math.round(z * l), o.grn[i * 4 + 3] ?? 0);
      } else this.grn.push(0, 0, 0, o.grn[i * 4 + 3] ?? 0);
      if (skin === undefined) {
        this.si.push(o.si[i * 4]!, o.si[i * 4 + 1]!, 0, 0);
        this.sw.push(o.sw[i * 4]!, o.sw[i * 4 + 1]!, 0, 0);
      } else if (typeof skin === 'number') {
        this.si.push(skin, 0, 0, 0);
        this.sw.push(1, 0, 0, 0);
      } else {
        this.si.push(skin[0], skin[1], 0, 0);
        this.sw.push(1 - skin[2], skin[2], 0, 0);
      }
    }
    for (const i of o.idx) this.idx.push(base + i);
    return this;
  }

  // ---- output

  /**
   * Build the geometry. Faceted shading needs unshared vertices only when a
   * `normal` attribute is wanted (smooth materials); the default lit material
   * derives face normals in the shader, so shared vertices are fine.
   */
  geometry(opts: { skinned?: boolean; normals?: boolean } = {}): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 4));
    if (!opts.skinned && this.grn.length === this.col.length) g.setAttribute('grain', new THREE.BufferAttribute(new Int8Array(this.grn), 4, true));
    if (opts.skinned) {
      g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(this.si), 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(this.sw), 4));
    }
    g.setIndex(this.count > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1));
    if (opts.normals) g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const _m = new THREE.Matrix4();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);

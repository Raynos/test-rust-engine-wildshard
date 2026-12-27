// Every loose thing of the packs, wherever it stands in the zone, in one draw.
//
// One mesh holds the pieces round the camera, each at the level of detail its distance and size
// call for: held against the eye a crate is 1,300 triangles with its nails, across the street 70.
// As the camera goes, a piece that changes level is written afresh into a free stretch of the
// mesh's buffers, and the list of triangles is made again without what is behind the camera. So a
// place can hold any number of pieces of any number of packs for one draw, a set count of
// triangles (`Quality.tris`: when the view wants more, every level is drawn in a little), and the
// memory of the pieces near by and no others.
//
// Three more meshes, none of them seen as such: the pieces' light level cast into the sun's maps
// (static, a mesh to a big square), and a soft shade laid on the ground under each piece near by,
// because nothing seats a thing like the dark under it and the phone works out no occlusion.
import * as THREE from 'three';
import type { Dresser, SignStyle } from '../dress.ts';
import { makeLit } from '../../render/lit.ts';
import { LAYER_SHADOW_FAR, LAYER_SHADOW_NEAR, castsFarOnly, castsStatic } from '../../render/shadows.ts';
import { Blocks } from '../blocks.ts';
import { inRock, mesaHidden, rockSeen, storey } from '../cull-logic.ts';
import { clear, underRock } from '../unseen.ts';
import { smallBase } from '../small.ts';
import { PIECES, availableLevel, levelOf, packRevision, packsLoaded } from './packs.ts';
import type { PieceDef } from './packs.ts';
import { DENSE, PrintPage } from './prints.ts';
import type { When } from '../../game/data/town-stages.ts';

export interface Quality {
  /** Level reach against the phone's. */
  reach: number;
  /** Triangles at most, all pieces in view together. */
  tris: number;
  /** Corners the buffers hold. */
  corners: number;
  /** How dark the shade under a piece is (a tier that works out occlusion needs less). */
  shade: number;
}
const PHONE: Quality = { reach: 1, tris: 46000, corners: 120000, shade: 0.62 };
const DESKTOP: Quality = { reach: 2, tris: 210000, corners: 260000, shade: 0.4 };

export interface PlaceOpts {
  /** Multiplies its colours. */
  tint?: number | readonly [number, number, number];
  /** Place its colliders too (the default). */
  solid?: boolean;
  /** What is lettered where the piece leaves room for it: a print's name (bills.ts), or a painted board. */
  print?: string | ({ text: string } & SignStyle);
  /** No shade under it (it hangs, or stands on something that has one). */
  bare?: boolean;
  /** Too low to cast a shadow one would see: it is left out of the sun's maps. */
  low?: boolean;
}

export interface Placed {
  readonly name: string;
  readonly def: PieceDef;
  readonly m: THREE.Matrix4;
  readonly tint: readonly [number, number, number];
  readonly c: THREE.Vector3;
  readonly r: number;
  readonly rock: boolean;
  /** Ground under it (null: it stands on boards, or hangs). */
  readonly on: number | null;
  readonly bare: boolean;
  readonly low: boolean;
  /** There only from one stage of the story to another (dress.ts `staged`). */
  readonly when?: When;
  /** The level written in the mesh now (-1 none), and where. */
  lod: number;
  at: number;
  n: number;
}

/** Past this many metres a piece in a mine is asked whether the land hides it (as the blocks are, blocks-logic.ts). */
const ASK = 75;

/** How far a level of a thing of radius r reaches on the phone, metres. */
export const reachOf = (def: PieceDef, lod: number, r: number): number => {
  if (lod === 0) return def.near?.[0] ?? 5.2 * Math.sqrt(r / 0.7) + r;
  if (lod === 1) return def.near?.[1] ?? 21 * Math.sqrt(r / 0.7) + r;
  return def.far ?? Math.min(260, 24 + 170 * r);
};

/** Stretches of a buffer, handed out from the smallest hole that will do and joined again when given back. */
export class Stretches {
  private free: [number, number][];
  readonly size: number;
  constructor(size: number) { this.size = size;
    this.free = [[0, size]];
  }
  take(n: number): number {
    // (the first hole that would do broke the big ones up: on a long walk through the town a piece in reach was
    // not drawn in 239 looks of 36,000, against 4 this way)
    let b = -1;
    for (let i = 0; i < this.free.length; i++) {
      const [, len] = this.free[i]!;
      if (len >= n && (b < 0 || len < this.free[b]![1])) b = i;
    }
    if (b < 0) return -1;
    const f = this.free[b]!;
    const at = f[0];
    if (f[1] === n) this.free.splice(b, 1);
    else {
      f[0] += n;
      f[1] -= n;
    }
    return at;
  }
  give(at: number, n: number): void {
    let i = 0;
    while (i < this.free.length && this.free[i]![0] < at) i++;
    this.free.splice(i, 0, [at, n]);
    const next = this.free[i + 1];
    if (next && at + n === next[0]) {
      this.free[i]![1] += next[1];
      this.free.splice(i + 1, 1);
    }
    const prev = this.free[i - 1];
    if (prev && prev[0] + prev[1] === at) {
      prev[1] += this.free[i]![1];
      this.free.splice(i, 1);
    }
  }
  /** Take back just this stretch, given up a moment ago: false if a part of it is in use. */
  claim(at: number, n: number): boolean {
    const i = this.free.findIndex((f) => f[0] <= at && at + n <= f[0] + f[1]);
    if (i < 0) return false;
    const [f0, fn] = this.free[i]!;
    const parts: [number, number][] = [];
    if (at > f0) parts.push([f0, at - f0]);
    if (at + n < f0 + fn) parts.push([at + n, f0 + fn - at - n]);
    this.free.splice(i, 1, ...parts);
    return true;
  }
  /** Move into the adjacent gap. The source and destination may overlap. */
  slide(at: number, n: number, right: boolean): number {
    const gap = this.free.find(([a, len]) => right ? a === at + n : a + len === at);
    if (!gap) return at;
    const to = right ? at + gap[1] : gap[0];
    this.give(at, n);
    if (!this.claim(to, n)) throw Error('Lost a stretch while closing a gap');
    return to;
  }
  clear(): void {
    this.free = [[0, this.size]];
  }
  get left(): number {
    return this.free.reduce((s, f) => s + f[1], 0);
  }
}

/**
 * The colours: half floats where the browser has them, written through a plain view of the same
 * bytes from a table, which is several times quicker than letting it round each number; else floats.
 */
class Colours {
  readonly attr: THREE.BufferAttribute;
  private readonly raw: Uint16Array | Float32Array;
  /** The squares of 0..1 in 4,096 steps, as they are stored: a corner's colour comes as its root. */
  private readonly sq: Uint16Array | Float32Array;
  readonly of: (v: number) => number;
  constructor(corners: number) {
    this.attr = new THREE.Float16BufferAttribute(new Uint8Array(corners * 4) as never, 4);
    const a = this.attr.array;
    const halves = a.BYTES_PER_ELEMENT === 2;
    this.raw = halves ? new Uint16Array(a.buffer) : (a as Float32Array);
    this.of = halves ? THREE.DataUtils.toHalfFloat : (v) => v;
    this.sq = halves ? new Uint16Array(4096) : new Float32Array(4096);
    for (let i = 0; i < 4096; i++) this.sq[i] = this.of((i / 4095) ** 2);
  }
  /** Three roots in 4,095ths and a gloss, stored. */
  put(o: number, r: number, g: number, b: number, gloss: number): void {
    const { raw, sq } = this;
    raw[o] = sq[Math.min(4095, r | 0)]!;
    raw[o + 1] = sq[Math.min(4095, g | 0)]!;
    raw[o + 2] = sq[Math.min(4095, b | 0)]!;
    raw[o + 3] = gloss;
  }
  /** A light source: past 1, as it is. */
  glow(o: number, r: number, g: number, b: number): void {
    this.raw[o] = this.of(r);
    this.raw[o + 1] = this.of(g);
    this.raw[o + 2] = this.of(b);
    this.raw[o + 3] = 0;
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();
const _m2 = new THREE.Matrix4();

export class PackField {
  readonly placed: Placed[] = [];
  readonly group = new THREE.Group();
  /** What was drawn at the last look: pieces, triangles, and by how much the levels were drawn in. */
  readonly stat = { pieces: 0, tris: 0, squeeze: 1, written: 0 };
  private q: Quality = PHONE;
  private mesh: THREE.Mesh | null = null;
  private shade: THREE.Mesh | null = null;
  private room = new Stretches(1);
  private pos!: THREE.BufferAttribute;
  private nrm!: THREE.BufferAttribute;
  private col!: THREE.BufferAttribute;
  private colours!: Colours;
  private gloss = new Float32Array(256);
  private grn!: THREE.BufferAttribute;
  private idx!: THREE.BufferAttribute;
  private shadePos!: THREE.BufferAttribute;
  private shadeCol!: THREE.BufferAttribute;
  /** Where the camera stood and looked at the last look. */
  private was = new THREE.Vector3(1e9, 0, 0);
  private looked = new THREE.Vector3(0, 0, 1);
  /** Which way the camera that draws the picture looks, and half its corner-to-corner view. */
  private eye = { dir: new THREE.Vector3(0, 0, 1), half: Math.PI, known: false };
  private near: Placed[] = [];
  /** Not all of it could be written at the last look, or it was made before the view was known: look again. */
  private owing = false;
  private detail = -1;

  /** Everything lettered, on one page and in one draw. */
  private d: Dresser;
  readonly prints = new PrintPage();
  constructor(d: Dresser, prints = new PrintPage()) { this.d = d; this.prints = prints;
    this.prints.setDensity(smallBase.per > 500 ? DENSE.desktop : DENSE.phone);
  }

  /** The packs' shapes are here: what stands in the field will be seen. */
  get ready(): boolean {
    return packsLoaded();
  }

  /** How far levels of detail reach on this tier, against the phone's. */
  get reach(): number {
    return (smallBase.per > 500 ? DESKTOP : PHONE).reach;
  }

  /** Stand a piece at (x, z), turned `yaw` radians; `y` when not on the ground. Its colliders go with it. */
  place(name: string, x: number, z: number, yaw = 0, y?: number, scale = 1, o: PlaceOpts = {}): Placed {
    const def = PIECES.get(name);
    if (!def) throw new Error(`no piece called ${name}`);
    const g = this.d.ground.heightAt(x, z);
    const gy = y ?? g;
    _m.compose(_p.set(x, gy, z), _q.setFromAxisAngle(_up, yaw), _s.setScalar(scale));
    if (o.solid !== false) {
      for (const b of def.solids ?? []) this.d.solid(x, z, yaw, gy, b[0]! * scale, b[1]! * scale, b[2]! * scale, b[3]! * scale, b[4]! * scale, b[5]! * scale);
      const sn = Math.sin(yaw);
      const cs = Math.cos(yaw);
      for (const p of def.posts ?? []) this.d.post(x + (p[0]! * cs + p[1]! * sn) * scale, gy + (p[4] ?? 0) * scale, z + (p[1]! * cs - p[0]! * sn) * scale, p[2]! * scale, p[3]! * scale);
    }
    return this.add(name, _m, o);
  }

  /** Put a piece where a matrix says; its lamps are lit, its colliders left to whoever places it. */
  add(name: string, m: THREE.Matrix4, o: PlaceOpts = {}): Placed {
    const def = PIECES.get(name);
    if (!def) throw new Error(`no piece called ${name}`);
    const mm = m.clone();
    const c = new THREE.Vector3((def.lo[0]! + def.hi[0]!) / 2, (def.lo[1]! + def.hi[1]!) / 2, (def.lo[2]! + def.hi[2]!) / 2).applyMatrix4(mm);
    const k = mm.getMaxScaleOnAxis();
    const r = (Math.hypot(def.hi[0]! - def.lo[0]!, def.hi[1]! - def.lo[1]!, def.hi[2]! - def.lo[2]!) / 2) * k;
    const x = mm.elements[12]!;
    const y = mm.elements[13]!;
    const z = mm.elements[14]!;
    const top = this.d.ground.heightAt(x, z);
    const t = o.tint ?? 1;
    const p: Placed = {
      name,
      def,
      m: mm,
      tint: typeof t === 'number' ? [t, t, t] : t,
      c,
      r,
      rock: inRock(y, top, this.d.ground.skyAt ? this.d.ground.skyAt(x, y + 1, z) : 1),
      on: Math.abs(y - top) < 0.12 ? top : null,
      bare: !!o.bare,
      low: !!o.low,
      ...(this.prints.when && { when: this.prints.when }),
      lod: -1,
      at: 0,
      n: 0,
    };
    this.placed.push(p);
    for (const q of def.prints ?? []) {
      const [x, y] = [_d.fromArray(q.x), _p.fromArray(q.y)];
      _m2.makeBasis(x, y, _s.crossVectors(x, y)).setPosition(q.p[0]!, q.p[1]!, q.p[2]!).premultiply(mm);
      const what = q.n === '*' ? o.print : q.n;
      if (!what) continue;
      if (typeof what === 'string') this.prints.print(_m2, what, q.w, q.tone ?? 0.8, this.placed.length - 1);
      else this.prints.hung(_m2, what.text, q.w, q.h ?? q.w / 2, what);
    }
    for (const l of def.lamps ?? []) {
      const at = new THREE.Vector3(l.p[0], l.p[1], l.p[2]).applyMatrix4(mm);
      this.d.lamps.push({ pos: at, color: l.color, radius: l.radius, flicker: l.flicker ?? 0.06, intensity: l.intensity });
      if (l.fire) this.d.fires.push(at.clone());
    }
    return p;
  }

  /** Pin a print to a wall or a post: facing `yaw`, hung a little crooked by `tilt`. */
  pin(name: string, x: number, y: number, z: number, yaw: number, w: number, tilt = 0, tone = 0.8): void {
    _m2.makeRotationZ(tilt).premultiply(_m.makeRotationY(yaw)).setPosition(x, y, z);
    this.prints.print(_m2, name, w, tone);
  }

  /** Make the meshes. Without the packs' shapes (most tests) there is nothing to draw, and nothing is made. */
  build(): THREE.Group {
    this.group.name = 'packs';
    const page = this.prints.build();
    if (page) this.group.add(page);
    if (!packsLoaded() || !this.placed.length) return this.group;
    this.q = smallBase.per > 500 ? DESKTOP : PHONE;
    this.cast();
    const n = this.q.corners;
    this.room = new Stretches(n);
    // DynamicDrawUsage forces a full upload on every unchanged pass in
    // Three r188. All writes here already mark their ranges and version.
    const dyn = <T extends THREE.BufferAttribute>(a: T): T => {
      a.setUsage(THREE.StreamDrawUsage);
      return a;
    };
    this.pos = dyn(new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.nrm = dyn(new THREE.BufferAttribute(new Int8Array(n * 4), 4, true));
    this.colours = new Colours(n);
    this.col = dyn(this.colours.attr);
    this.gloss = Float32Array.from({ length: 256 }, (_, i) => this.colours.of(Math.min(1, i / 250)));
    this.grn = dyn(new THREE.BufferAttribute(new Int8Array(n * 4), 4, true));
    this.idx = dyn(new THREE.BufferAttribute(new Uint32Array(this.q.tris * 3 + 3000), 1));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nrm);
    g.setAttribute('color', this.col);
    g.setAttribute('grain', this.grn);
    g.setIndex(this.idx);
    g.setDrawRange(0, 3);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(250, 200, 250), 1000);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-300, -100, -300), new THREE.Vector3(800, 500, 800));
    // (the edges are rounded by their normals, where the rest of the built world is flat facets: a
    // worn arris takes the low sun along its whole length)
    const mat = makeLit({ rim: 0.25, grain: true, smooth: true });
    mat.uniforms.uTint!.value.setScalar(0.78);
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'packs';
    mesh.frustumCulled = false;
    mesh.userData.cost = 'packs';
    // the camera's own rays ask the static twin (`cast`), not a mesh that is rewritten as it moves
    mesh.userData.rewritten = true;
    mesh.onBeforeRender = (_r, _sc, cam) => {
      const c = cam as THREE.PerspectiveCamera;
      if (!c.isPerspectiveCamera) return;
      c.getWorldDirection(this.eye.dir);
      const v = Math.tan(THREE.MathUtils.degToRad(c.fov) / 2);
      this.eye.half = Math.atan(Math.hypot(v, v * c.aspect));
      this.eye.known = true;
    };
    this.mesh = mesh;
    this.group.add(mesh);
    this.group.add((this.shade = this.shades()));
    return this.group;
  }

  // ------------------------------------------------------------ what it casts
  /** The lightest level of everything, for the sun's maps and the camera's rays: static, by big squares. */
  private cast(): void {
    const by = new Map<string, Placed[]>();
    for (const p of this.placed) {
      if (p.low) continue;
      const k = `${Math.floor(p.c.x / 90)},${Math.floor(p.c.z / 90)}${storey(p.c.y)}${p.when ? ',s' : ''}${p.rock ? ',r' : ''}`;
      let l = by.get(k);
      if (!l) by.set(k, (l = []));
      l.push(p);
    }
    for (const [key, l] of by) {
      let nv = 0;
      let ni = 0;
      for (const p of l) {
        const v = levelOf(p.name, 2);
        if (!v) continue;
        nv += v.n;
        ni += v.idx.length;
      }
      if (!ni) continue;
      const pos = new Float32Array(nv * 3);
      const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      let v0 = 0;
      let i0 = 0;
      const g = new THREE.BufferGeometry();
      for (const p of l) {
        const v = levelOf(p.name, 2);
        if (!v) continue;
        this.corners(p, v, pos, v0);
        const [i1, v1] = [i0, v0];
        for (let i = 0; i < v.idx.length; i++) idx[i0++] = v.idx[i]! + v0;
        // (what is not there is folded to a point: too few triangles to be worth a mesh for each stage)
        if (p.when) this.folds.push(() => {
          const there = this.d.now(p.when!);
          for (let i = 0; i < v.idx.length; i++) idx[i1 + i] = there ? v.idx[i]! + v1 : v1;
          g.index!.needsUpdate = true;
        });
        v0 += v.n;
      }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.computeBoundingSphere();
      g.computeBoundingBox();
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
      mesh.name = 'packs cast';
      mesh.userData.cost = 'packs';
      mesh.userData.twin = true;
      castsStatic(mesh, g.boundingSphere!);
      // it is never in the picture itself
      mesh.layers.disable(0);
      if (key.endsWith(',r')) castsFarOnly(mesh);
      this.group.add(mesh);
    }
  }

  private folds: (() => void)[] = [];
  /** A place has come to another stage: what is there now, and nothing else. */
  restage(): void {
    for (const f of this.folds) f();
    this.was.set(1e9, 0, 0);
  }

  /** A level's corners, where the piece stands. */
  private corners(p: Placed, v: { n: number; u16: Uint16Array }, out: Float32Array, at: number): void {
    const e = p.m.elements;
    const lo = p.def.lo;
    const kx = (p.def.hi[0]! - lo[0]!) / 65535;
    const ky = (p.def.hi[1]! - lo[1]!) / 65535;
    const kz = (p.def.hi[2]! - lo[2]!) / 65535;
    let o = at * 3;
    for (let i = 0, a = 0; i < v.n; i++, a += 8) {
      const x = lo[0]! + v.u16[a]! * kx;
      const y = lo[1]! + v.u16[a + 1]! * ky;
      const z = lo[2]! + v.u16[a + 2]! * kz;
      out[o++] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
      out[o++] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
      out[o++] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
    }
  }

  // ------------------------------------------------------------ the shade under it
  private static readonly SHADES = 64;
  private shades(): THREE.Mesh {
    const n = PackField.SHADES * 12;
    this.shadePos = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.shadeCol = new THREE.BufferAttribute(new Float32Array(n * 4), 4);
    this.shadePos.setUsage(THREE.StreamDrawUsage);
    this.shadeCol.setUsage(THREE.StreamDrawUsage);
    // four corners at full dark, and round them eight out where it is gone
    const idx: number[] = [];
    for (let s = 0; s < PackField.SHADES; s++) {
      const b = s * 12;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      for (let k = 0; k < 4; k++) {
        const a = b + k;
        const c = b + ((k + 1) % 4);
        const o0 = b + 4 + k * 2 + 1;
        const o1 = b + 4 + ((k * 2 + 2) % 8);
        idx.push(a, o0, o1, a, o1, c, a, b + 4 + k * 2, o0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.shadePos);
    g.setAttribute('color', this.shadeCol);
    g.setIndex(idx);
    g.setDrawRange(0, 3);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(250, 200, 250), 1000);
    const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, vertexColors: true, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'packs shade';
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    mesh.userData.cost = 'packs';
    return mesh;
  }

  private layShades(cam: THREE.Vector3): void {
    const far = 26 * Math.min(1.6, this.q.reach);
    const pos = this.shadePos.array as Float32Array;
    const col = this.shadeCol.array as Float32Array;
    let s = 0;
    for (const p of this.near) {
      if (p.bare || !p.def.foot) continue;
      const dist = p.c.distanceTo(cam) - p.r;
      if (dist > far) continue;
      const fade = 1 - THREE.MathUtils.smoothstep(dist, far * 0.6, far);
      const h = (p.def.hi[1]! - p.def.lo[1]!) * p.m.getMaxScaleOnAxis();
      const out = 0.12 + Math.min(0.3, h * 0.2);
      const dark = this.q.shade * fade * Math.min(1, 0.55 + h * 0.6);
      const e = p.m.elements;
      const base = e[13]!;
      for (const f of p.def.foot) {
        if (s >= PackField.SHADES) break;
        const b = s * 12;
        const put = (i: number, x: number, z: number, a: number) => {
          const wx = e[0]! * x + e[8]! * z + e[12]!;
          const wz = e[2]! * x + e[10]! * z + e[14]!;
          const o = (b + i) * 3;
          pos[o] = wx;
          pos[o + 1] = (p.on === null ? base : this.d.ground.heightAt(wx, wz)) + 0.014;
          pos[o + 2] = wz;
          const c = (b + i) * 4;
          col[c] = 0.03;
          col[c + 1] = 0.012;
          col[c + 2] = 0.02;
          col[c + 3] = a;
        };
        const [x0, z0, x1, z1] = f as [number, number, number, number];
        // the dark reaches a little in under it
        const ix = Math.min(0.03, (x1 - x0) * 0.2);
        const iz = Math.min(0.03, (z1 - z0) * 0.2);
        const k = out / p.m.getMaxScaleOnAxis();
        const C: [number, number, number, number][] = [
          [x0 + ix, z0 + iz, -1, -1],
          [x0 + ix, z1 - iz, -1, 1],
          [x1 - ix, z1 - iz, 1, 1],
          [x1 - ix, z0 + iz, 1, -1],
        ];
        C.forEach(([x, z, sx, sz], i) => {
          put(i, x, z, dark);
          // (round the corner: first on the side before it, then on the side after)
          const first = i % 2 === 0;
          put(4 + i * 2, x + (first ? 0 : sx * k), z + (first ? sz * k : 0), 0);
          put(5 + i * 2, x + (first ? sx * k : 0), z + (first ? 0 : sz * k), 0);
        });
        s++;
      }
    }
    this.shade!.geometry.setDrawRange(0, Math.max(3, s * 42));
    if (!s) pos.fill(0, 0, 36);
    for (const [a, w] of [[this.shadePos, 36], [this.shadeCol, 48]] as const) {
      a.addUpdateRange(0, Math.max(1, s) * w);
      a.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------ the picture
  private want(p: Placed, dist: number, k: number, seen: boolean): number {
    // Preserve the first five metres even in town. Only a view too dense
    // to hold that circle alone (e.g. a warehouse of crates) can shrink it.
    const close = 5 * Math.min(1, k / 0.15);
    const q = this.q.reach * k;
    if (dist < close) return availableLevel(p.name, 0);
    // Spend spare corners on the next turn, never at the expense of what
    // is in the picture. The view already includes an eleven-degree margin.
    if (!seen && dist > reachOf(p.def, 2, p.r) * q) return -1;
    if (dist < reachOf(p.def, 0, p.r) * q) return availableLevel(p.name, 0);
    if (dist < reachOf(p.def, 1, p.r) * q) return availableLevel(p.name, 1);
    return dist < reachOf(p.def, 2, p.r) * this.q.reach ? 2 : -1;
  }

  /**
   * Look again from `cam`, if it has moved or turned enough to matter. `sky` is what the eye sees of
   * it (deep in the mine the town over it is not drawn).
   */
  update(cam: THREE.Vector3, sky = 1): void {
    if (!this.mesh) return;
    const moved = this.was.distanceToSquared(cam) > 0.8 * 0.8;
    const turned = this.eye.known && this.looked.dot(this.eye.dir) < Math.cos(THREE.MathUtils.degToRad(7));
    if (!moved && !turned && !this.owing && this.detail === packRevision()) return;
    this.detail = packRevision();
    this.owing = !this.eye.known;
    this.was.copy(cam);
    this.looked.copy(this.eye.dir);
    this.look(cam, sky);
  }

  private look(cam: THREE.Vector3, sky: number): void {
    const { eye, near } = this;
    near.length = 0;
    const dist: number[] = [];
    const seen: boolean[] = [];
    // the view, eleven degrees wider all round than it is, so a turn between two looks shows no gap
    const cosOf = (a: number) => Math.cos(Math.min(Math.PI, a));
    // (an eye in the open does not see into a mine through the rock over it: unseen.ts)
    const land = Blocks.land && !underRock(Blocks.land, cam.x, cam.y, cam.z) ? Blocks.land : null;
    for (const p of this.placed) {
      if (p.when && !this.d.now(p.when)) {
        this.drop(p);
        continue;
      }
      const d = p.c.distanceTo(cam);
      if (d - p.r > reachOf(p.def, 2, p.r) * this.q.reach) {
        this.drop(p);
        continue;
      }
      if (p.rock ? !rockSeen(d, p.r) || (land && d - p.r > ASK && !clear(land, cam.x, cam.y, cam.z, p.c.x, p.c.y, p.c.z)) : mesaHidden(p.c.y - p.r, cam.y, sky)) {
        this.drop(p);
        continue;
      }
      near.push(p);
      dist.push(Math.max(0, d - p.r * 0.5));
      let inView = true;
      if (eye.known && d > p.r + 3) {
        const a = eye.half + 0.19 + Math.asin(Math.min(1, p.r / d));
        inView = _d.copy(p.c).sub(cam).dot(eye.dir) > d * cosOf(a);
      }
      seen.push(inView);
    }
    // draw the levels in until the view keeps to its count
    let k = 1;
    let tris = 0;
    const target: number[] = [];
    for (let pass = 0; pass < 24; pass++) {
      tris = 0;
      let corners = 0;
      for (let i = 0; i < near.length; i++) {
        const w = this.want(near[i]!, dist[i]!, k, seen[i]!);
        target[i] = Math.min(w, near[i]!.def.levels.length - 1);
        if (w < 0) continue;
        const l = near[i]!.def.levels[Math.min(w, near[i]!.def.levels.length - 1)]!;
        corners += l[1]!;
        if (seen[i]) tris += l[3]! / 3;
      }
      if (tris <= this.q.tris && corners <= this.q.corners * 0.9) break;
      if (pass < 23) k *= 0.85;
    }
    // Give space back before asking for more. Within each pass the things
    // in view go first, nearest first.
    const shrink: number[] = [], grow: number[] = [];
    for (let i = 0; i < near.length; i++) {
      const p = near[i]!, w = target[i]!;
      if (w === p.lod) continue;
      if (w < 0) { this.drop(p); continue; }
      // (a step coarser is worth waiting for: a piece on the line does not go back and forth)
      if (p.lod >= 0 && w === p.lod + 1 && dist[i]! < reachOf(p.def, p.lod, p.r) * this.q.reach * k * 1.12) continue;
      (p.lod >= 0 && w > p.lod ? shrink : grow).push(i);
    }
    const first = (a: number, b: number) => Number(seen[b]) - Number(seen[a]) || dist[a]! - dist[b]!;
    let written = 0;
    let blocked: Placed | undefined;
    for (const i of [...shrink.sort(first), ...grow.sort(first)]) {
      const p = near[i]!, w = target[i]!;
      // no more than a few thousand corners a look, unless a piece in view has nothing at all
      if (written > 14000 && (p.lod >= 0 || !seen[i])) {
        this.owing = true;
        continue;
      }
      written += this.write(p, w);
      if (p.lod !== w && levelOf(p.name, w)) {
        this.owing = true;
        if (!blocked && this.room.left + p.n >= p.def.levels[w]![1]!) blocked = p;
      }
    }
    if (blocked && written < 14000) written += this.compact(blocked, 14000 - written);
    this.stat.written = written;
    // the triangles in view, one after another
    const out = this.idx.array as Uint32Array;
    let n = 0;
    let pieces = 0;
    for (let i = 0; i < near.length; i++) {
      const p = near[i]!;
      if (!seen[i] || p.lod < 0) continue;
      const l = levelOf(p.name, p.lod);
      if (!l || n + l.idx.length > out.length) continue;
      const at = p.at;
      for (let j = 0; j < l.idx.length; j++) out[n + j] = l.idx[j]! + at;
      n += l.idx.length;
      pieces++;
    }
    // (never nothing: a mesh with no triangles is not drawn, and then never hears where the camera looks)
    if (!n) {
      out[0] = out[1] = out[2] = 0;
      n = 3;
    }
    this.idx.addUpdateRange(0, n);
    this.idx.needsUpdate = true;
    this.mesh!.geometry.setDrawRange(0, n);
    this.stat.pieces = pieces;
    this.stat.tris = n / 3;
    this.stat.squeeze = k;
    this.layShades(cam);
    this.prints.show((o) => this.placed[o]!.lod >= 0 && this.placed[o]!.lod < 2, (w) => this.d.now(w));
  }

  /** Close holes incrementally, before making this look's indices. Copy
   * already transformed corners, including their packed colour bits. */
  private compact(blocked: Placed, limit: number): number {
    // Pack towards both ends so the hole meets the old shape. Its own
    // corners may be needed for the larger replacement to fit.
    const held = this.near.filter(p => p.lod >= 0 && p !== blocked).sort((a, b) => a.at - b.at);
    let left = 0, right = held.length - 1, moved = 0;
    while (left <= right) {
      const up = blocked.lod >= 0 && held[right]!.at > blocked.at;
      const p = up ? held[right--]! : held[left++]!;
      if (moved + p.n > limit) break;
      const to = this.room.slide(p.at, p.n, up);
      if (to === p.at) continue;
      for (const b of [this.pos, this.nrm, this.grn, this.col]) {
        const stride = b.itemSize;
        b.array.copyWithin(to * stride, p.at * stride, (p.at + p.n) * stride);
        b.addUpdateRange(to * stride, p.n * stride);
        b.needsUpdate = true;
      }
      p.at = to;
      moved += p.n;
    }
    return moved;
  }

  private drop(p: Placed): void {
    if (p.lod < 0) return;
    this.room.give(p.at, p.n);
    p.lod = -1;
    p.n = 0;
  }

  /** Write a piece into the buffers at a level (-1: take it out). Returns the corners written. */
  private write(p: Placed, lod: number): number {
    if (lod < 0) {
      this.drop(p);
      return 0;
    }
    const v = levelOf(p.name, lod);
    if (!v) return 0;
    let at = this.room.take(v.n);
    if (at < 0) {
      // full, or in pieces: give this one's own stretch back and ask again, else leave it as it is
      // (with nothing drawn yet, a lighter level is better than a gap where it stands)
      if (p.lod < 0) return lod + 1 < p.def.levels.length ? this.write(p, lod + 1) : 0;
      const { at: a0, n: n0 } = p;
      this.room.give(a0, n0);
      at = this.room.take(v.n);
      if (at < 0) {
        // (its own corners are still there: hold on to that very stretch. Giving it back twice let
        // two pieces have the same corners, and beams 160 m long lay across the town)
        this.room.claim(a0, n0);
        return 0;
      }
    } else if (p.lod >= 0) this.room.give(p.at, p.n);
    p.lod = lod;
    p.at = at;
    p.n = v.n;
    this.corners(p, v, this.pos.array as Float32Array, at);
    const e = p.m.elements;
    const s = 1 / p.m.getMaxScaleOnAxis();
    const nrm = this.nrm.array as Int8Array;
    const grn = this.grn.array as Int8Array;
    const { colours, gloss } = this;
    // which way its timbers run, turned as it is turned
    const grains = p.def.grains.map(([x, y, z, k]) => [
      Math.round((e[0]! * x! + e[4]! * y! + e[8]! * z!) * s),
      Math.round((e[1]! * x! + e[5]! * y! + e[9]! * z!) * s),
      Math.round((e[2]! * x! + e[6]! * y! + e[10]! * z!) * s),
      k!,
    ]);
    const t0 = (Math.sqrt(p.tint[0]) * 4095) / 255;
    const t1 = (Math.sqrt(p.tint[1]) * 4095) / 255;
    const t2 = (Math.sqrt(p.tint[2]) * 4095) / 255;
    for (let i = 0, a = 0, o = at * 4; i < v.n; i++, a += 16, o += 4) {
      const x = v.i8[a + 6]!;
      const y = v.i8[a + 7]!;
      const z = v.i8[a + 8]!;
      nrm[o] = (e[0]! * x + e[4]! * y + e[8]! * z) * s;
      nrm[o + 1] = (e[1]! * x + e[5]! * y + e[9]! * z) * s;
      nrm[o + 2] = (e[2]! * x + e[6]! * y + e[10]! * z) * s;
      const g = grains[v.u8[a + 9]!]!;
      grn[o] = g[0]!;
      grn[o + 1] = g[1]!;
      grn[o + 2] = g[2]!;
      grn[o + 3] = g[3]!;
      const gl = v.u8[a + 13]!;
      if (gl >= 252) {
        const k = 1 << (gl - 252);
        colours.glow(o, (v.u8[a + 10]! / 255) ** 2 * k, (v.u8[a + 11]! / 255) ** 2 * k, (v.u8[a + 12]! / 255) ** 2 * k);
      } else colours.put(o, v.u8[a + 10]! * t0, v.u8[a + 11]! * t1, v.u8[a + 12]! * t2, gloss[gl]!);
    }
    this.pos.addUpdateRange(at * 3, v.n * 3);
    for (const b of [this.nrm, this.grn, this.col]) b.addUpdateRange(at * 4, v.n * 4);
    for (const b of [this.pos, this.nrm, this.grn, this.col]) b.needsUpdate = true;
    return v.n;
  }
}

/** Layers the twin casts on (for whoever looks for it). */
export const TWIN_LAYERS = (1 << LAYER_SHADOW_NEAR) | (1 << LAYER_SHADOW_FAR);

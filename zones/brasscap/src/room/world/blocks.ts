// Far blocks (see blocks-logic.ts): pieces of the static world gathered by
// block, each block also built as one whole that is drawn instead of its
// pieces once it is all far from the camera.
//
// Plain meshes (prop cells, terrain chunks) share one set of buffers: the
// whole is the merged geometry and each piece draws its own index range of
// it, so the triangles are on the GPU once. Instanced scatter gets a second
// instanced batch per block holding the same instances (16 + 3 floats each).
import * as THREE from 'three';
import { LAYER_SHADOW_FAR, LAYER_SHADOW_NEAR } from '../render/shadows.ts';
import { blockKey, drawnRange, LEVELS, settle } from './blocks-logic.ts';
import type { Band, PieceWant, Reach } from './blocks-logic.ts';

/** A band of what is not drawn far (blocks-logic.ts `Reach`), with the box of its triangles. */
export interface BoxBand extends Band {
  box: THREE.Box3;
}

/** What of a mesh is not drawn far, with the bounds of the rest of it (its base). */
export interface BoxReach extends Reach<BoxBand> {
  box: THREE.Box3;
  sphere: THREE.Sphere;
}

/** One piece of the static world and what its own cull wants of it this frame. */
export interface Piece extends PieceWant {
  o: THREE.Object3D;
  /** World bound. */
  box: THREE.Box3;
  /** What of a mesh piece is not drawn far (blocks-logic.ts), in counts of its own indices. */
  reach?: BoxReach;
}

/** A piece standing on its own (no cull of its own: always drawn, always seen). */
export function piece(o: THREE.Object3D, box: THREE.Box3, reach?: BoxReach): Piece {
  if (!reach || !reach.bands.length) return { o, box: box.clone(), want: true, sees: true };
  return { o, box: box.clone(), want: true, sees: true, reach };
}

/**
 * Merge indexed geometries with the same attributes into one. Each part
 * returned shares the whole's buffers and draws only its own index range,
 * with its own bounds, so it culls as the geometry it replaces did.
 */
export function mergeShared(geos: THREE.BufferGeometry[]): { whole: THREE.BufferGeometry; parts: THREE.BufferGeometry[]; ranges: [number, number][] } {
  const first = geos[0]!;
  const names = Object.keys(first.attributes);
  let verts = 0;
  let idx = 0;
  for (const g of geos) {
    verts += g.attributes.position!.count;
    idx += g.index!.count;
  }
  const whole = new THREE.BufferGeometry();
  for (const n of names) {
    const a = first.attributes[n] as THREE.BufferAttribute;
    const Arr = a.array.constructor as new (n: number) => THREE.TypedArray;
    const out = new Arr(verts * a.itemSize);
    let at = 0;
    for (const g of geos) {
      const b = g.attributes[n] as THREE.BufferAttribute;
      // (a geometry with no grain of its own has none: zeros)
      if (!b && n === 'grain') {
        at += g.attributes.position!.count * a.itemSize;
        continue;
      }
      if (!b || b.itemSize !== a.itemSize || b.array.constructor !== a.array.constructor) throw new Error(`mergeShared: attribute ${n} differs`);
      out.set(b.array as ArrayLike<number>, at);
      at += b.array.length;
    }
    whole.setAttribute(n, new THREE.BufferAttribute(out, a.itemSize, a.normalized));
  }
  const index = verts > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
  const parts: THREE.BufferGeometry[] = [];
  const ranges: [number, number][] = [];
  let base = 0;
  let at = 0;
  for (const g of geos) {
    const src = g.index!.array;
    for (let i = 0; i < src.length; i++) index[at + i] = src[i]! + base;
    ranges.push([at, src.length]);
    at += src.length;
    base += g.attributes.position!.count;
  }
  whole.setIndex(new THREE.BufferAttribute(index, 1));
  const box = new THREE.Box3();
  geos.forEach((g, i) => {
    if (!g.boundingBox) g.computeBoundingBox();
    if (!g.boundingSphere) g.computeBoundingSphere();
    const p = new THREE.BufferGeometry();
    for (const n of names) p.setAttribute(n, whole.attributes[n]!);
    p.setIndex(whole.index);
    p.setDrawRange(ranges[i]![0], ranges[i]![1]);
    p.boundingBox = g.boundingBox!.clone();
    p.boundingSphere = g.boundingSphere!.clone();
    box.union(p.boundingBox);
    parts.push(p);
  });
  whole.boundingBox = box;
  whole.computeBoundingSphere();
  return { whole, parts, ranges };
}

/** One instanced batch holding every instance of the given batches (same geometry and material). */
export function mergeInstanced(ims: THREE.InstancedMesh[]): THREE.InstancedMesh {
  const first = ims[0]!;
  let n = 0;
  for (const im of ims) n += im.count;
  const out = new THREE.InstancedMesh(first.geometry, first.material, n);
  const colors = first.instanceColor ? new Float32Array(n * 3) : null;
  let at = 0;
  for (const im of ims) {
    out.instanceMatrix.array.set(im.instanceMatrix.array.subarray(0, im.count * 16), at * 16);
    if (colors && im.instanceColor) colors.set(im.instanceColor.array.subarray(0, im.count * 3), at * 3);
    at += im.count;
  }
  if (colors) out.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
  out.instanceMatrix.needsUpdate = true;
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/** Bits of one merged geometry: a range of its index, its own bounds, the same buffers. */
function rangeGeometry(whole: THREE.BufferGeometry, start: number, count: number, box: THREE.Box3): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const n of Object.keys(whole.attributes)) g.setAttribute(n, whole.attributes[n]!);
  g.setIndex(whole.index);
  g.setDrawRange(start, count);
  g.boundingBox = box.clone();
  g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return g;
}

/**
 * A whole of pieces of which some hold content that is not drawn far (`Reach`): an index of its
 * own into the merged buffers, every piece's base first, then each band of every piece, the
 * furthest reaching first, so one draw range takes in what is near enough. Only the indices are
 * new; the vertices are the merged ones.
 */
function bandedGeometry(whole: THREE.BufferGeometry, pieces: Piece[], range: (p: Piece) => [number, number], box: THREE.Box3): { g: THREE.BufferGeometry; reach: BoxReach } {
  const src = whole.index!.array;
  const fars = [...new Set(pieces.flatMap((p) => (p.reach?.bands ?? []).map((b) => b.far)))].sort((a, b) => b - a);
  let n = 0;
  for (const p of pieces) n += range(p)[1];
  const out = new (src.constructor as new (n: number) => THREE.TypedArray)(n);
  let at = 0;
  const copy = (from: number, to: number) => {
    for (let i = from; i < to; i++) out[at++] = src[i]!;
  };
  const baseBox = new THREE.Box3();
  for (const p of pieces) {
    const [start, count] = range(p);
    copy(start, start + (p.reach ? p.reach.base : count));
    baseBox.union(p.reach ? p.reach.box : p.box);
  }
  const base = at;
  const bands: BoxBand[] = [];
  for (const far of fars) {
    const bb = new THREE.Box3();
    for (const p of pieces) {
      if (!p.reach) continue;
      const start = range(p)[0];
      let from = p.reach.base;
      for (const b of p.reach.bands) {
        if (b.far === far) copy(start + from, start + b.end), bb.union(b.box);
        from = b.end;
      }
    }
    bands.push({ far, end: at, box: bb });
  }
  const g = new THREE.BufferGeometry();
  for (const k of Object.keys(whole.attributes)) g.setAttribute(k, whole.attributes[k]!);
  g.setIndex(new THREE.BufferAttribute(out, 1));
  g.setDrawRange(0, at);
  g.boundingBox = box.clone();
  g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return { g, reach: { base, bands, box: baseBox, sphere: baseBox.getBoundingSphere(new THREE.Sphere()) } };
}

const _fr = new THREE.Frustum();
const _vp = new THREE.Matrix4();

/**
 * Draw only as much of a mesh's range as each pass needs (blocks-logic.ts `Reach`): a band goes
 * once it is further than its `far` from the camera of the picture (`eye`, where the cull last
 * stood), or out of the view of the camera drawing it. So a rail at the edge of a cell is not
 * drawn into the near shadow map because some other part of the cell is in it, nor on screen
 * because the cell's other end is. The base is drawn as the renderer would draw the mesh without
 * the bands (its own sphere in the view; for a big one in the near shadow map, its box: see
 * render/shadows.ts `pickNear`), so what they add never makes the rest drawn where it was not.
 * The sun's map of the whole zone, drawn once, takes everything: it keeps every shadow for
 * wherever the camera goes after.
 */
function banded(o: THREE.Object3D, reach: BoxReach, eye: THREE.Vector3): void {
  let geo: THREE.BufferGeometry | null = null;
  let start = 0;
  o.userData.reach = reach; // for tools that ask what a mesh leaves out
  o.onBeforeRender = (_r, _s, camera, geometry) => {
    const g = geometry as THREE.BufferGeometry;
    // where its range starts (a piece's is set where the merge put it, after this was given it)
    if (g !== geo) (geo = g), (start = g.drawRange.start);
    const l = camera.layers;
    const near = !l.isEnabled(0) && l.isEnabled(LAYER_SHADOW_NEAR);
    const zone = !l.isEnabled(0) && !near && l.isEnabled(LAYER_SHADOW_FAR);
    let r: [number, number];
    if (zone) r = [0, reach.bands.length ? reach.bands[reach.bands.length - 1]!.end : reach.base];
    else {
      _fr.setFromProjectionMatrix(_vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
      const base = reach.base > 0 && (near && reach.sphere.radius >= 30 ? boxInView(_fr, reach.box) > 0 : _fr.intersectsSphere(reach.sphere));
      r = drawnRange(reach, base, (b) => b.box.distanceToPoint(eye) <= b.far && boxInView(_fr, b.box) > 0);
    }
    g.drawRange.start = start + r[0];
    g.drawRange.count = r[1] - r[0];
  };
}

/** A block: drawn whole when all far, else by its smaller blocks (`kids`) or, smallest, its pieces. */
interface Node {
  box: THREE.Box3;
  near: number;
  pieces: Piece[];
  whole: THREE.Object3D | null;
  kids: Node[];

}

/** How a group's pieces are made whole: merged meshes of one material, or one geometry's instanced batches. */
export interface Make {
  type: 'mesh' | 'instanced';
  /** Called with each whole made (to make it cast, say, as its pieces do). */
  made?(o: THREE.Object3D): void;
}

function show(o: THREE.Object3D, on: boolean, sees: boolean): void {
  o.visible = on;
  if (o.layers.isEnabled(0) !== sees) {
    if (sees) o.layers.enable(0);
    else o.layers.disable(0);
  }
}

function bucket(pieces: Piece[], size: number, storeys: boolean): Piece[][] {
  const out = new Map<string, Piece[]>();
  const c = new THREE.Vector3();
  for (const p of pieces) {
    p.box.getCenter(c);
    const k = blockKey(c.x, c.z, size, storeys ? c.y : undefined);
    let l = out.get(k);
    if (!l) out.set(k, (l = []));
    l.push(p);
  }
  return [...out.values()];
}

/** 0 when the box is wholly out of the view, 2 when wholly in it, 1 when partly. */
function boxInView(fr: THREE.Frustum, b: THREE.Box3): 0 | 1 | 2 {
  let all = true;
  for (const pl of fr.planes) {
    const n = pl.normal;
    // the corner furthest along the plane's normal, and the one furthest against it
    const far = n.x * (n.x > 0 ? b.max.x : b.min.x) + n.y * (n.y > 0 ? b.max.y : b.min.y) + n.z * (n.z > 0 ? b.max.z : b.min.z) + pl.constant;
    if (far < 0) return 0;
    const near = n.x * (n.x > 0 ? b.min.x : b.max.x) + n.y * (n.y > 0 ? b.min.y : b.max.y) + n.z * (n.z > 0 ? b.min.z : b.max.z) + pl.constant;
    if (near < 0) all = false;
  }
  return all ? 2 : 1;
}

function boxOf(pieces: Piece[]): THREE.Box3 {
  const b = new THREE.Box3();
  for (const p of pieces) b.union(p.box);
  return b;
}

/** The far blocks of one kind of world (props and scatter, or the terrain). */
export class Blocks {
  private open = new Map<string, Piece[]>();
  private roots: Node[] = [];

  /**
   * @param storeys keep each block to one storey (cull-logic.ts): for the dressing, where a camp
   *   on the canyon floor and the town on the rim over it would share a box; not for the rock,
   *   whose chunks run up the canyon walls (split by storey, it makes more blocks for nothing)
   */
  private readonly storeys = true;
  constructor(storeys = true) { this.storeys = storeys;}

  /** Note a piece. Pieces of one `group` must be able to make one whole (same material, same geometry kind). */
  add(group: string, p: Piece): void {
    let list = this.open.get(group);
    if (!list) this.open.set(group, (list = []));
    list.push(p);
  }

  /**
   * Build the blocks and their wholes, at each size of LEVELS. Returns the
   * wholes made, for the caller to put in the scene; each starts hidden.
   * A mesh piece's geometry is swapped for its range of the merged one.
   */
  build(how: (group: string) => Make): THREE.Object3D[] {
    // The zone has no far blocks: they are second copies, drawn instead of the pieces from afar, which is the engine's work here.
    if (how) return [];
    const made: THREE.Object3D[] = [];
    // pieces into blocks within blocks; a block's pieces end up side by side in `order`
    const nest = (pieces: Piece[], level: number, order: Piece[]): Node => {
      const kids = level + 1 < LEVELS.length ? bucket(pieces, LEVELS[level + 1]!.size, this.storeys).map((sp) => nest(sp, level + 1, order)) : [];
      if (!kids.length) order.push(...pieces);
      return { box: boxOf(pieces), near: LEVELS[level]!.near, pieces: kids.length ? kids.flatMap((k) => k.pieces) : pieces, whole: null, kids };
    };
    for (const [group, all] of this.open) {
      const mk = how(group);
      for (const p of all) if (p.reach) banded(p.o, p.reach, this.cam);
      for (const top of bucket(all, LEVELS[0]!.size, this.storeys)) {
        const order: Piece[] = [];
        const root = nest(top, 0, order);
        // a block gets a whole when it holds more than one piece and is not just its one smaller block
        const wanted = (n: Node) => n.pieces.length > 1 && n.kids.length !== 1;
        this.roots.push(root);
        if (order.length < 2) continue;
        let whole: (n: Node) => THREE.Object3D;
        if (mk.type === 'mesh') {
          const meshes = order.map((p) => p.o as THREE.Mesh);
          const mat = meshes[0]!.material;
          const merged = mergeShared(meshes.map((m) => m.geometry));
          meshes.forEach((m, i) => (m.geometry = merged.parts[i]!));
          const at = new Map(order.map((p, i) => [p, i]));
          whole = (n) => {
            if (n.pieces.some((p) => p.reach)) {
              const b = bandedGeometry(merged.whole, n.pieces, (p) => merged.ranges[at.get(p)!]!, n.box);
              const o = new THREE.Mesh(b.g, mat);
              banded(o, b.reach, this.cam);
              return o;
            }
            const first = merged.ranges[at.get(n.pieces[0]!)!]!;
            const last = merged.ranges[at.get(n.pieces[n.pieces.length - 1]!)!]!;
            return new THREE.Mesh(rangeGeometry(merged.whole, first[0], last[0] + last[1] - first[0], n.box), mat);
          };
        } else whole = (n) => mergeInstanced(n.pieces.map((p) => p.o as THREE.InstancedMesh));
        const fill = (n: Node) => {
          if (wanted(n)) {
            const o = whole(n);
            o.visible = false;
            o.userData.block = n.near;
            mk.made?.(o);
            made.push(o);
            n.whole = o;
          }
          n.kids.forEach(fill);
        };
        fill(root);
      }
    }
    this.open.clear();
    Blocks.all.push(this);
    return made;
  }

  /** Show each block whole or by what is in it, as its pieces' own culls want, for a camera at `cam`. */
  update(cam: THREE.Vector3): void {
    this.cam.copy(cam);
    for (const n of this.roots) this.visit(n, cam, null);
  }

  /** Where the camera stood at the last update. */
  private readonly cam = new THREE.Vector3();

  private visit(n: Node, cam: THREE.Vector3, fr: THREE.Frustum | null): void {
    let s = n.whole ? settle(n.box.distanceToPoint(cam), n.near, n.pieces) : 'inside';
    let seen = true;
    if (s === 'whole' && fr) {
      const k = boxInView(fr, n.box);
      if (k === 0) seen = false;
      // (a smallest block partly in view stays whole: at Main Street its pieces cost 80 more draws
      // a frame to save 100k triangles)
      else if (k === 1 && n.kids.length) s = 'inside';
    }
    if (s === 'inside') {
      if (n.whole && n.whole.visible) n.whole.visible = false;
      if (n.kids.length) for (const k of n.kids) this.visit(k, cam, fr);
      else for (const p of n.pieces) show(p.o, p.want, p.sees);
    } else {
      this.hideInside(n);
      show(n.whole!, s === 'whole', n.pieces[0]!.sees && seen);
    }
  }

  /**
   * Just before the picture is drawn, the blocks again with the view: a whole out of it leaves
   * the camera's layer (it still casts), and one partly in it is drawn by its smaller blocks
   * (when it has them), so what is off screen is not drawn with it. (The renderer's own test is a bounding
   * sphere, which for a block 200 m across reaches far past what a tall phone screen takes in.)
   */
  see(fr: THREE.Frustum): void {
    for (const n of this.roots) this.visit(n, this.cam, fr);
  }

  /** Every set of far blocks built, for `seeAll`. */
  static readonly all: Blocks[] = [];
  static seeAll(fr: THREE.Frustum): void {
    for (const b of Blocks.all) b.see(fr);
  }

  private hideInside(n: Node): void {
    if (n.kids.length)
      for (const k of n.kids) {
        if (k.whole && k.whole.visible) k.whole.visible = false;
        this.hideInside(k);
      }
    else for (const p of n.pieces) if (p.o.visible) p.o.visible = false;
  }
}

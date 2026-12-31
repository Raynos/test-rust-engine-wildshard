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
import { agreed, blockKey, drawnRange, LEVELS } from './blocks-logic.ts';
import type { Band, PieceWant, Reach } from './blocks-logic.ts';
import { blockedAt, standFor, underRock } from './unseen.ts';
import type { HeightAt } from './unseen.ts';
import { hideOutside } from './room-view.ts';
import { tier } from '../base/tier.ts';
import { Bunch, bunching, layoutOf } from '../render/bunch.ts';
import type { Bunched } from '../render/bunch.ts';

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
  /** Points of it that stand for the whole, and whether the land hides every one from the camera (unseen.ts). */
  pts?: Float32Array;
  /** How far along each point's line the rock was that hid it when last asked; 0: none. */
  by?: Float32Array;
  hid?: boolean;
  tris?: number;
}

/** Points on a mesh, or over the instances of a batch, for `Piece.pts`. */
function pointsOf(o: THREE.Object3D, want: number): Float32Array {
  const im = o as THREE.InstancedMesh;
  if (im.isInstancedMesh) {
    const g = im.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const top = g.boundingBox!.max.y * 0.8;
    const m = im.instanceMatrix.array;
    return standFor(im.count, (i, out) => {
      out[0] = m[i * 16 + 12]! + m[i * 16 + 4]! * top;
      out[1] = m[i * 16 + 13]! + m[i * 16 + 5]! * top;
      out[2] = m[i * 16 + 14]! + m[i * 16 + 6]! * top;
    }, want);
  }
  const g = (o as THREE.Mesh).geometry;
  const p = g.attributes.position!;
  const idx = g.index!;
  const from = g.drawRange.start;
  const n = Math.min(idx.count, g.drawRange.count);
  return standFor(n, (i, out) => {
    const v = idx.getX(from + i);
    out[0] = p.getX(v);
    out[1] = p.getY(v);
    out[2] = p.getZ(v);
  }, want);
}

const trisOf = (o: THREE.Object3D): number => {
  const m = o as THREE.InstancedMesh;
  return (Math.min(m.geometry.index!.count, m.geometry.drawRange.count) / 3) * (m.isInstancedMesh ? m.count : 1);
};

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
  const bases: number[] = [];
  let base = 0;
  let at = 0;
  for (const g of geos) {
    const src = g.index!.array;
    for (let i = 0; i < src.length; i++) index[at + i] = src[i]! + base;
    ranges.push([at, src.length]);
    bases.push(base);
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
    p.userData.base = bases[i]!;
    p.userData.range = ranges[i]!;
    p.boundingBox = g.boundingBox!.clone();
    p.boundingSphere = g.boundingSphere!.clone();
    box.union(p.boundingBox);
    parts.push(p);
  });
  whole.boundingBox = box;
  whole.computeBoundingSphere();
  return { whole, parts, ranges };
}

/**
 * Where a piece's own corners begin in the buffers its geometry has. (Not to be had from its range of the
 * index: that goes to whichever of its bands is in view, at every look: `banded`.)
 */
export const firstCorner = (g: THREE.BufferGeometry): number => (g.userData.base as number | undefined) ?? 0;

/**
 * All the triangles a mesh ever draws, as a start and a count in its index: a piece's index is its whole block's, and what
 * it draws of its own at the moment goes by who looked last (`banded`).
 */
export function ownRange(g: THREE.BufferGeometry): [number, number] {
  const n = g.index ? g.index.count : g.attributes.position!.count;
  const [start, count] = (g.userData.range as [number, number] | undefined) ?? [g.drawRange.start, g.drawRange.count];
  return [start, Math.max(0, Math.min(count, n - start))];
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
 * new; the vertices are the merged ones. A whole is only drawn from `near` on, so a band that is
 * gone by then is left out of it.
 */
function bandedGeometry(whole: THREE.BufferGeometry, pieces: Piece[], range: (p: Piece) => [number, number], box: THREE.Box3, near: number): { g: THREE.BufferGeometry; reach: BoxReach } {
  const src = whole.index!.array;
  const fars = [...new Set(pieces.flatMap((p) => (p.reach?.bands ?? []).map((b) => b.far)))].filter((f) => f > near).sort((a, b) => b - a);
  let n = 0;
  for (const p of pieces) {
    if (!p.reach) n += range(p)[1];
    else {
      n += p.reach.base;
      let from = p.reach.base;
      for (const b of p.reach.bands) {
        if (b.far > near) n += b.end - from;
        from = b.end;
      }
    }
  }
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

/** A batch that is a window on a run of all the copies of its kind (render/bunch.ts). */
function windowOn(all: Bunch, first: number, n: number, im: THREE.InstancedMesh): THREE.InstancedMesh {
  const { matrix, color } = all.all!;
  im.instanceMatrix = new THREE.InstancedBufferAttribute((matrix.array as Float32Array).subarray(first * 16, (first + n) * 16), 16);
  if (color) im.instanceColor = new THREE.InstancedBufferAttribute((color.array as Float32Array).subarray(first * 3, (first + n) * 3), 3);
  im.count = n;
  Object.assign(im, { bunch: all, first, firstSeen: im.instanceMatrix.version } satisfies Bunched);
  return im;
}

/** Put lists of triangles over the same corners on the end of the list the rest share, so that all are drawn from one. */
function oneIndex(users: THREE.BufferGeometry[], own: THREE.BufferGeometry[]): void {
  const first = users[0]!.index!.array;
  const n = own.reduce((s, g) => s + g.index!.count, first.length);
  const out = new (first.constructor as new (n: number) => THREE.TypedArray)(n);
  out.set(first);
  const index = new THREE.BufferAttribute(out, 1);
  let at = first.length;
  for (const g of own) {
    out.set(g.index!.array, at);
    const { start, count } = g.drawRange;
    at += g.index!.count;
    g.setDrawRange(at - g.index!.count + start, count);
    g.userData.range = [g.drawRange.start, count];
    g.setIndex(index);
  }
  for (const g of users) g.setIndex(index);
}

/** Hidden triangles that are worth one more draw. */
const HID_EACH = 1500;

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
    // (nothing of it: less than none, for which three makes no draw at all; for none it asks the chip to draw nothing)
    g.drawRange.count = r[1] > r[0] ? r[1] - r[0] : -1;
  };
}

/** A block: drawn whole when all far, else by its smaller blocks (`kids`) or, smallest, its pieces. */
interface Node {
  box: THREE.Box3;
  near: number;
  pieces: Piece[];
  whole: THREE.Object3D | null;
  kids: Node[];
  /** All that is in it is hidden already (its whole is drawn, or nothing). */
  shut: boolean;
}

/** How a group's pieces are made whole: merged meshes of one material, or one geometry's instanced batches. */
export interface Make {
  type: 'mesh' | 'instanced';
  /** Groups of one material with the same word here are drawn with one set-up (render/bunch.ts). */
  share?: string;
  /** Called with each whole made (to make it cast, say, as its pieces do). */
  made?(o: THREE.Object3D): void;
  /** For copies: every shape the kind may be drawn with (its levels), to lie beside the first. */
  shapes?: THREE.BufferGeometry[];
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

/** Is all of the box more than `near` from `p`? */
function beyond(b: THREE.Box3, p: THREE.Vector3, near: number): boolean {
  const x = Math.max(b.min.x - p.x, 0, p.x - b.max.x);
  const y = Math.max(b.min.y - p.y, 0, p.y - b.max.y);
  const z = Math.max(b.min.z - p.z, 0, p.z - b.max.z);
  return x * x + y * y + z * z > near * near;
}

/** 0 when the box is wholly out of the view, 2 when wholly in it, 1 when partly. */
function boxInView(fr: THREE.Frustum, b: THREE.Box3): 0 | 1 | 2 {
  let all = true;
  for (let i = 0; i < 6; i++) {
    const pl = fr.planes[i]!;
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

/** (ours) Whether the zone builds the room's far blocks. */
const OWN_BLOCKS: boolean = false;

/** The far blocks of one kind of world (props and scatter, or the terrain). */
export class Blocks {
  private open = new Map<string, Piece[]>();
  private roots: Node[] = [];

  /**
   * @param storeys keep each block to one storey (cull-logic.ts): for the dressing, where a camp
   *   on the canyon floor and the town on the rim over it would share a box; not for the rock,
   *   whose chunks run up the canyon walls (split by storey, it makes more blocks for nothing)
   */
  private readonly storeys: boolean = true;
  constructor(storeys = true) { this.storeys = storeys;}

  /** Note a piece. Pieces of one `group` must be able to make one whole (same material, same geometry kind). */
  add(group: string, p: Piece): void {
    let list = this.open.get(group);
    if (!list) this.open.set(group, (list = []));
    list.push(p);
    p.pts = pointsOf(p.o, this.storeys ? 14 : 30);
    p.tris = trisOf(p.o);
    this.all.push(p);
  }

  /**
   * A piece in the rock: a mine's props, or its walls. It goes in no block, but the land is asked whether it hides it:
   * from the street, through 100 m of rock, a mine under the town was drawn for being near enough.
   */
  alone(p: Piece): void {
    p.pts = pointsOf(p.o, 30);
    p.tris = trisOf(p.o);
    this.all.push(p);
    this.lone.push(p);
  }
  private readonly lone: Piece[] = [];

  /**
   * Build the blocks and their wholes, at each size of LEVELS. Returns the
   * wholes made, for the caller to put in the scene; each starts hidden.
   * A mesh piece's geometry is swapped for its range of the merged one.
   */
  build(how: (group: string) => Make): THREE.Object3D[] {
    // (ours: the zone has no far blocks. They are second copies, drawn instead of the pieces from afar, which is the engine's work here.)
    if (!OWN_BLOCKS) return [];
    const made: THREE.Object3D[] = [];
    // pieces into blocks within blocks; a block's pieces end up side by side in `order`
    const nest = (pieces: Piece[], level: number, order: Piece[]): Node => {
      const kids = level + 1 < LEVELS.length ? bucket(pieces, LEVELS[level + 1]!.size, this.storeys).map((sp) => nest(sp, level + 1, order)) : [];
      if (!kids.length) order.push(...pieces);
      return { box: boxOf(pieces), near: LEVELS[level]!.near, pieces: kids.length ? kids.flatMap((k) => k.pieces) : pieces, whole: null, kids, shut: false };
    };
    // Kinds of one material and one layout are drawn from one set of shapes and one list of copies.
    const lots = new Map<string, { n: number; color: boolean; shapes: THREE.BufferGeometry[]; bunch: Bunch | null; used: number }>();
    const lotOf = (all: Piece[]) => {
      const im = all[0]!.o as THREE.InstancedMesh;
      return `${(im.material as THREE.Material).id} ${!!im.instanceColor} ${layoutOf(im.geometry)}`;
    };
    if (bunching())
      for (const [group, all] of this.open) {
        const mk = how(group);
        if (mk.type !== 'instanced') continue;
        const k = lotOf(all);
        let lot = lots.get(k);
        if (!lot) lots.set(k, (lot = { n: 0, color: !!(all[0]!.o as THREE.InstancedMesh).instanceColor, shapes: [], bunch: null, used: 0 }));
        for (const p of all) {
          lot.n += (p.o as THREE.InstancedMesh).count;
          lot.shapes.push((p.o as THREE.InstancedMesh).geometry);
        }
        // (a level laid out in another way is drawn from its own)
        const like = layoutOf((all[0]!.o as THREE.InstancedMesh).geometry);
        for (const g of mk.shapes ?? []) if (layoutOf(g) === like) lot.shapes.push(g);
      }
    const shared = new Map<string, { wholes: THREE.BufferGeometry[]; meshes: Bunched[] }>();
    for (const [group, all] of this.open) {
      const mk = how(group);
      for (const p of all) if (p.reach) banded(p.o, p.reach, this.cam);
      // every copy of the kind in one list, for its batches and far blocks to be drawn from together
      const lot = mk.type === 'instanced' && bunching() ? lots.get(lotOf(all))! : null;
      const kind = lot && (lot.bunch ??= new Bunch({
        matrix: new THREE.InstancedBufferAttribute(new Float32Array(lot.n * 16), 16),
        color: lot.color ? new THREE.InstancedBufferAttribute(new Float32Array(lot.n * 3), 3) : null,
      }, lot.shapes));
      /** The geometries whose buffers all the rest look into: each block's merged one. */
      const both = shared.get(mk.share ?? group) ?? { wholes: [], meshes: [] };
      shared.set(mk.share ?? group, both);
      const { wholes, meshes } = both;
      for (const top of bucket(all, LEVELS[0]!.size, this.storeys)) {
        const order: Piece[] = [];
        const root = nest(top, 0, order);
        // a block gets a whole when it holds more than one piece and is not just its one smaller block
        const wanted = (n: Node) => n.pieces.length > 1 && n.kids.length !== 1;
        this.roots.push(root);
        const from = new Map<Piece, number>();
        if (kind)
          for (const p of order) {
            const im = p.o as THREE.InstancedMesh;
            const { matrix, color } = kind.all!;
            (matrix.array as Float32Array).set((im.instanceMatrix.array as Float32Array).subarray(0, im.count * 16), lot!.used * 16);
            if (color && im.instanceColor) (color.array as Float32Array).set((im.instanceColor.array as Float32Array).subarray(0, im.count * 3), lot!.used * 3);
            from.set(p, lot!.used);
            lot!.used += im.count;
            windowOn(kind, from.get(p)!, im.count, im);
          }
        if (!kind) meshes.push(...order.map((p) => p.o as Bunched));
        if (order.length < 2) {
          if (mk.type === 'mesh') for (const p of order) wholes.push((p.o as THREE.Mesh).geometry);
          continue;
        }
        /** Far blocks with a list of triangles of their own, till all are on one list. */
        const own: THREE.Mesh[] = [];
        const users: THREE.BufferGeometry[] = [];
        let whole: (n: Node) => THREE.Object3D;
        if (mk.type === 'mesh') {
          const ms = order.map((p) => p.o as THREE.Mesh);
          const mat = ms[0]!.material;
          const merged = mergeShared(ms.map((m) => m.geometry));
          ms.forEach((m, i) => (m.geometry = merged.parts[i]!));
          wholes.push(merged.whole);
          users.push(merged.whole, ...merged.parts);
          const at = new Map(order.map((p, i) => [p, i]));
          whole = (n) => {
            if (n.pieces.some((p) => p.reach)) {
              const b = bandedGeometry(merged.whole, n.pieces, (p) => merged.ranges[at.get(p)!]!, n.box, n.near);
              const o = new THREE.Mesh(b.g, mat);
              banded(o, b.reach, this.cam);
              own.push(o);
              return o;
            }
            const first = merged.ranges[at.get(n.pieces[0]!)!]!;
            const last = merged.ranges[at.get(n.pieces[n.pieces.length - 1]!)!]!;
            const g = rangeGeometry(merged.whole, first[0], last[0] + last[1] - first[0], n.box);
            users.push(g);
            return new THREE.Mesh(g, mat);
          };
        } else if (kind)
          whole = (n) => {
            const one = n.pieces[0]!.o as THREE.InstancedMesh;
            const im = windowOn(kind, from.get(n.pieces[0]!)!, n.pieces.reduce((s, p) => s + (p.o as THREE.InstancedMesh).count, 0), new THREE.InstancedMesh(one.geometry, one.material, 0));
            im.computeBoundingSphere();
            im.computeBoundingBox();
            return im;
          };
        else whole = (n) => mergeInstanced(n.pieces.map((p) => p.o as THREE.InstancedMesh));
        const fill = (n: Node) => {
          if (wanted(n)) {
            const o = whole(n);
            o.visible = false;
            o.userData.block = n.near;
            mk.made?.(o);
            made.push(o);
            if (!kind) meshes.push(o as Bunched);
            n.whole = o;
          }
          n.kids.forEach(fill);
        };
        fill(root);
        if (own.length) oneIndex(users, own.map((o) => o.geometry));
      }
    }
    // and every block of the kind in one set of buffers, to be drawn with one set-up
    if (bunching())
      for (const { wholes, meshes } of shared.values()) {
        if (!meshes.length) continue;
        const bunch = Bunch.of(wholes);
        for (const m of meshes) m.bunch = bunch;
      }
    this.open.clear();
    if (!Blocks.all.includes(this)) Blocks.all.push(this);
    return made;
  }

  /** Show each block whole or by what is in it, as its pieces' own culls want, for a camera at `cam`. */
  update(cam: THREE.Vector3): void {
    this.hide(cam);
    // (where every picture is looked at with its view just before it is drawn, `see` does this better: once is enough)
    if (!this.framed || this.cam.distanceToSquared(cam) > 36) for (const n of this.roots) this.visit(n, cam, null);
    this.framed = false;
    this.cam.copy(cam);
    for (const p of this.lone) show(p.o, p.want, p.sees && !p.hid);
  }

  /** The land's height (terrain.ts), set once the rock is loaded: with it, what the land hides is not drawn. */
  static land: HeightAt | null = null;
  private readonly all: Piece[] = [];
  private next = 0;
  /** Pieces still to ask of before the picture is right for where the camera stood at `asked`. */
  private left = 0;
  private readonly asked = new THREE.Vector3(Infinity, 0, 0);

  /**
   * Ask whether the land hides them: of a sixteenth of the pieces a call while the camera moves (`tier.hideIn`), of all
   * at once when it has jumped, of none while it stands.
   */
  private hide(cam: THREE.Vector3): void {
    const h = Blocks.land;
    if (!h || !this.all.length) return;
    if (underRock(h, cam.x, cam.y, cam.z)) {
      for (const p of this.all) p.hid = false;
      this.next = -1;
      return;
    }
    const jump = this.next < 0 || this.cam.distanceToSquared(cam) > 36;
    if (this.next < 0) this.next = 0;
    if (jump || this.asked.distanceToSquared(cam) > 0.25) {
      this.left = this.all.length;
      this.asked.copy(cam);
    }
    if (this.left <= 0) return;
    const n = jump ? this.all.length : Math.ceil(this.all.length / tier.hideIn);
    this.left -= n;
    for (let k = 0; k < n; k++) {
      const p = this.all[(this.next + k) % this.all.length]!;
      const far = p.box.distanceToPoint(cam) > LEVELS[LEVELS.length - 1]!.near;
      let hid = far;
      const q = p.pts!;
      const by = (p.by ??= new Float32Array(q.length / 3));
      for (let i = 0; hid && i < q.length; i += 3) {
        const x = q[i]!;
        const y = q[i + 1]!;
        const z = q[i + 2]!;
        if ((by[i / 3] = blockedAt(h, cam.x, cam.y, cam.z, x, y, z, by[i / 3]!)) > 0) continue;
        hid = false;
        // (asked first the next time: a step on, what was in view mostly still is)
        for (let k = 0; i > 0 && k < 3; k++) q[i + k] = q[k]!;
        if (i > 0) (q[0] = x), (q[1] = y), (q[2] = z), (by[i / 3] = by[0]!), (by[0] = 0);
      }
      p.hid = hid;
    }
    this.next = (this.next + n) % this.all.length;
  }

  /** `see` has been round since the last update. */
  private framed = false;
  /** Where the camera stood at the last update. */
  private readonly cam = new THREE.Vector3();

  private visit(n: Node, cam: THREE.Vector3, fr: THREE.Frustum | null): void {
    // (this runs for every block twice a frame: counted loops and no numbers handed about, so that
    // it throws nothing away; it was 100 KB a frame)
    let s = n.whole && beyond(n.box, cam, n.near) ? agreed(n.pieces) : 'inside';
    let seen = true;
    if (s === 'whole' && fr) {
      const k = boxInView(fr, n.box);
      if (k === 0) seen = false;
      // (a smallest block partly in view stays whole: at Main Street its pieces cost 80 more draws
      // a frame to save 100k triangles)
      else if (k === 1 && n.kids.length) s = 'inside';
    }
    // what the land hides: all of a block, or enough of it that its pieces are cheaper than the whole
    if (s === 'whole' && seen) {
      let hid = 0;
      let open = 0;
      for (let i = 0; i < n.pieces.length; i++) n.pieces[i]!.hid ? (hid += n.pieces[i]!.tris!) : open++;
      if (!open) seen = false;
      else if (hid > HID_EACH * open) s = 'inside';
    }
    if (s === 'inside') {
      if (n.whole && n.whole.visible) n.whole.visible = false;
      n.shut = false;
      if (n.kids.length) for (let i = 0; i < n.kids.length; i++) this.visit(n.kids[i]!, cam, fr);
      else
        for (let i = 0; i < n.pieces.length; i++) {
          const p = n.pieces[i]!;
          show(p.o, p.want, p.sees && !p.hid);
        }
    } else {
      if (!n.shut) this.hideInside(n);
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
    this.framed = true;
    for (let i = 0; i < this.roots.length; i++) this.visit(this.roots[i]!, this.cam, fr);
    hideOutside(fr, this.cam, this.roots);
  }

  /** Every set of far blocks built, for `seeAll`. */
  static readonly all: Blocks[] = [];
  static seeAll(fr: THREE.Frustum): void {
    for (const b of Blocks.all) b.see(fr);
  }

  /**
   * The picture is cut to another place: ask of everything at once, however near that is. (Two steps from
   * behind a rim to over it, and the canyon's floor was missing for a quarter of a second.)
   */
  static cut(): void {
    for (const b of Blocks.all) b.next = -1;
  }

  private hideInside(n: Node): void {
    n.shut = true;
    for (let i = 0; i < n.kids.length; i++) {
      const k = n.kids[i]!;
      if (k.whole && k.whole.visible) k.whole.visible = false;
      this.hideInside(k);
    }
    if (!n.kids.length) for (let i = 0; i < n.pieces.length; i++) if (n.pieces[i]!.o.visible) n.pieces[i]!.o.visible = false;
  }
}

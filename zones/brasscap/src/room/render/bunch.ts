// Many still pieces, one set-up. three works through every mesh it draws on its own: finds its
// draw, asks whether anything about it changed, its bindings, its pipeline. On the street that was
// most of the script time of a frame. But the pieces of the world (world/blocks.ts) share one
// material and one set of buffers, and differ only in which stretch of them they draw. So just
// before a pass is drawn, all the pieces in its list that share are put on one stand-in, which three
// sets up once, and their stretches are drawn one after the other with nothing changed between.
// Small rigid things that move (`Loose`) are copied into buffers of their material's, and each is
// drawn as one copy with its own matrix.
//
// It works on the finished list of a pass: what is seen, hidden, near enough or in view has been
// decided by then, as it was, and nothing about the pieces themselves is changed.
//
// If it ever throws, the list it was at is drawn piece by piece from then on (`singly`), and the console says so once.
//
// It reaches into three's inside (as lean.ts), and wants WebGPU: a draw there can begin at any
// instance. Elsewhere every piece is drawn on its own as before (`?nobunch` too).
import * as THREE from 'three';
import { tier } from '../base/tier.ts';
import type { Crowd } from '../../cuts/types.ts';
import { SUN_DIR } from './atmosphere.ts';
import { roomsAt } from './shadows.ts';

/** The release this was read against. */
const FOR = '188';

/** Where a list of triangles lies in its bunch's own: its first index, and what is added to each. */
interface Window {
  geo: THREE.BufferGeometry;
  from: number;
  base: number;
}

/** One list of one piece, at its place in the list all share. */
interface Part {
  a: THREE.BufferAttribute;
  all: THREE.BufferAttribute;
  at: number;
  /** Its version when the card was last told of it. */
  seen: number;
}

/** What may share a stand-in: things with the same one of these, the same shape's buffers and the same material. */
export class Bunch {
  /** Stand-ins, by render depth and nearness (a pass can begin inside another), then by shape. */
  readonly stands: Map<object, Stand>[] = [];
  /** For meshes: where each list of triangles lies in the buffers all share. */
  readonly windows = new Map<THREE.BufferAttribute, Window>();
  private readonly parts: Part[] = [];
  private synced = -1;
  /** For copies: where each kind's shape (each level of it) lies in the buffers all the kinds share. */
  readonly shapes = new Map<THREE.BufferGeometry, Window>();
  readonly all: { matrix: THREE.InstancedBufferAttribute; color: THREE.InstancedBufferAttribute | null } | null;
  constructor(
    /** For copies: every copy of the kinds there is, each batch a run of it from `first`. */
    all: { matrix: THREE.InstancedBufferAttribute; color: THREE.InstancedBufferAttribute | null } | null = null,
    shapes: THREE.BufferGeometry[] = [],
  ) { this.all = all;
    const geos = [...new Set(shapes)].filter((g) => g.index);
    if (geos.length < 2) return;
    // (Each shape's own lists become windows on the shared ones, and are not marked as such: a plant that
    // fades before the lens is drawn from its own, game/lens.ts, so the page must not let go of them.)
    const geo = new THREE.BufferGeometry();
    const sum = (n: (g: THREE.BufferGeometry) => number): number => geos.reduce((s, g) => s + n(g), 0);
    const join = (of: (g: THREE.BufferGeometry) => THREE.BufferAttribute, out: THREE.TypedArray): void => {
      let at = 0;
      for (const g of geos) {
        const a = of(g);
        const n = a.array.length;
        out.set(a.array, at);
        if (a.array.constructor === out.constructor) a.array = out.subarray(at, at + n);
        at += n;
      }
    };
    for (const name in geos[0]!.attributes) {
      const one = geos[0]!.attributes[name] as THREE.BufferAttribute;
      const out = new (one.array.constructor as new (n: number) => THREE.TypedArray)(sum((g) => g.attributes[name]!.array.length));
      join((g) => g.attributes[name] as THREE.BufferAttribute, out);
      geo.setAttribute(name, new THREE.BufferAttribute(out, one.itemSize, one.normalized));
    }
    const wide = geos.some((g) => g.attributes.position!.count > 65535);
    const index = new (wide ? Uint32Array : Uint16Array)(sum((g) => g.index!.count));
    join((g) => g.index!, index);
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    let from = 0;
    let base = 0;
    for (const g of geos) {
      this.shapes.set(g, { geo, from, base });
      from += g.index!.count;
      base += g.attributes.position!.count;
    }
  }

  /**
   * Put geometries of one layout in one set of buffers. Each keeps its own attributes, which become windows
   * on the shared ones: what reads or changes a place in them (a door, world/hinges.ts) goes on as it did.
   */
  static of(geos: THREE.BufferGeometry[]): Bunch {
    const b = new Bunch();
    const sets = new Map<string, THREE.BufferGeometry[]>();
    for (const g of geos) {
      const k = layoutOf(g);
      const set = sets.get(k);
      if (set) set.push(g);
      else sets.set(k, [g]);
    }
    for (const set of sets.values()) {
      const geo = new THREE.BufferGeometry();
      const n = set.reduce((s, g) => s + g.attributes.position!.count, 0);
      for (const name in set[0]!.attributes) {
        const one = set[0]!.attributes[name] as THREE.BufferAttribute;
        const all = new THREE.BufferAttribute(new (one.array.constructor as new (n: number) => THREE.TypedArray)(n * one.itemSize), one.itemSize, one.normalized);
        all.name = name;
        let at = 0;
        const parts: Part[] = [];
        const unsent = () => parts.some((p) => p.a.version !== p.seen);
        for (const g of set) {
          const a = g.attributes[name] as THREE.BufferAttribute;
          const len = a.array.length;
          all.array.set(a.array, at);
          a.array = all.array.subarray(at, at + len);
          Object.assign(a as Shared, { shared: all, unsent });
          parts.push({ a, all, at, seen: a.version });
          at += len;
        }
        b.parts.push(...parts);
        geo.setAttribute(name, all);
      }
      const ni = set.reduce((s, g) => s + g.index!.count, 0);
      const index = new THREE.BufferAttribute(new (set[0]!.index!.array.constructor as new (n: number) => THREE.TypedArray)(ni), 1);
      geo.setIndex(index);
      let from = 0;
      let base = 0;
      for (const g of set) {
        const a = g.index!;
        index.array.set(a.array, from);
        a.array = index.array.subarray(from, from + a.array.length);
        b.windows.set(a, { geo, from, base });
        from += a.count;
        base += g.attributes.position!.count;
      }
    }
    return b;
  }

  /** For geometries whose buffers lie in one already: the whole, and where in it each one's list of triangles begins. */
  static over(geo: THREE.BufferGeometry, parts: { index: THREE.BufferAttribute; from: number; base: number }[]): Bunch {
    const b = new Bunch();
    for (const { index, from, base } of parts) b.windows.set(index, { geo, from, base });
    return b;
  }

  /** Tell the card of what has changed in the windows since the last pass. */
  sync(id: number): void {
    if (this.synced === id) return;
    this.synced = id;
    for (const p of this.parts) {
      const { a, all, at } = p;
      if (a.version === p.seen) continue;
      p.seen = a.version;
      if (!all.array.length) {
        // (a stretch that begins past the end of a list makes three throw, at this draw and at every one after)
        refuse(all);
        a.clearUpdateRanges();
        continue;
      }
      if (a.updateRanges.length) for (const r of a.updateRanges) all.addUpdateRange(at + r.start, r.count);
      else all.addUpdateRange(at, a.array.length);
      a.clearUpdateRanges();
      all.needsUpdate = true;
    }
  }
}

/** An attribute that is a window on another: only that one is ever on the card. */
export type Shared = THREE.BufferAttribute & {
  shared?: THREE.BufferAttribute;
  /** Whether a change in any window on the shared one is still to be sent. */
  unsent?(): boolean;
};

/** Say that a list was changed whose copy in the page is gone (render/letgo.ts). What the card has goes on being drawn. */
export function refuse(a: THREE.BufferAttribute): void {
  console.error(`a list the page has let go of was changed (${a.name || 'no name'}, ${a.count} corners): the change is not drawn (render/letgo.ts)`, new Error().stack);
}

export const layoutOf = (g: THREE.BufferGeometry): string => {
  let k = `${g.index!.array.BYTES_PER_ELEMENT}`;
  for (const n in g.attributes) {
    const a = g.attributes[n] as THREE.BufferAttribute;
    k += `|${n}${a.itemSize}${a.array.constructor.name}${a.normalized ? 'n' : ''}`;
  }
  return k;
};

/** Marks a piece: it draws a stretch of its bunch's buffers, or a run of its copies. */
export interface Bunched {
  bunch?: Bunch;
  /** Its first copy among all of them. */
  first?: number;
  /** How its own copies' list stood when last looked at (game/lens.ts folds a plant away in it). */
  firstSeen?: number;
}

type Stand = THREE.Mesh & {
  /** Stretches to draw, five numbers each: first index, how many, what is added to each index, first copy, how many. */
  runs: number[];
  /** The pieces it stands for, this pass. */
  members: THREE.Object3D[];
  pass: number;
  /** Whether three can draw it at once, or its program is still to come: asked once a pass. */
  stood: boolean;
  asked: number;
};

/* eslint-disable @typescript-eslint/no-explicit-any */

const key: any[] = [];
/** Whether three can draw `s` this moment: a program that is new is made beside the game (render/firsts.ts), and till it is there nothing is drawn. */
function ready(s: Stand, id: number, r: any, lights: any, passId: any): boolean {
  if (s.asked === id) return s.stood;
  s.asked = id;
  key[0] = s;
  key[1] = s.material;
  key[2] = r._currentRenderContext;
  key[3] = lights;
  const ro = r._objects.getChainMap(passId ?? null).get(key);
  return (s.stood = ro !== undefined && r._pipelines.isReady(ro));
}

interface Item {
  object: THREE.Mesh & Bunched;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  z: number;
  group: unknown;
}

/**
 * Pieces are put together by how far off they are, so what is near is still drawn first and hides what it hides.
 * (A phone's chip finds what is hidden before it shades anything, whatever the order: one band is enough there.)
 */
const BANDS = [25, 80, Infinity];

let on = false;
/** Whether pieces are drawn in bunches: ask before giving things up that only a draw of its own needs. */
export const bunching = (): boolean => on;

function dress(s: Stand): Stand {
  s.matrixAutoUpdate = false;
  s.castShadow = s.receiveShadow = true;
  s.userData.kept = true; // (render/letgo.ts: it hangs in no scene and is drawn every frame)
  s.runs = [];
  s.members = [];
  s.pass = -1;
  s.stood = false;
  s.asked = -1;
  return s;
}

function copiesOf(geo: THREE.BufferGeometry, mat: THREE.Material, matrix: THREE.InstancedBufferAttribute, color: THREE.InstancedBufferAttribute | null): Stand {
  const im = new THREE.InstancedMesh(geo, mat, 0);
  im.instanceMatrix = matrix;
  im.instanceColor = color;
  im.count = matrix.count;
  return dress(im as unknown as Stand);
}

function standFor(b: Bunch, slot: number, geo: THREE.BufferGeometry, mat: THREE.Material): Stand {
  const by = (b.stands[slot] ??= new Map());
  let s = by.get(geo);
  if (s) return s;
  s = b.all ? copiesOf(geo, mat, b.all.matrix, b.all.color) : dress(new THREE.Mesh(geo, mat) as unknown as Stand);
  by.set(geo, s);
  return s;
}

// ------------------------------------------------------------ small rigid things
/** The most corners a thing may have to be copied, and to begin with how many things and corners a material has room for. */
const SMALL = 1600;
/** The most copies a set may have to sit among the loose things. */
const MANY = 256;
const ROOM = { things: 128, corners: 12000 };
/** A thing drawn within so many passes is still about (some thirty frames). */
const LATELY = 600;
/**
 * What a full room was made of is let go of so much later: outermost passes, and ms. The lists being drawn
 * may still have it, those of the passes round this one too, and a stand-in may be in the hands of
 * render/firsts.ts, which makes programs ready over many frames. (Freed at once, it also took its programs
 * with it, and the new stand-in had to have them made again.)
 */
const KEEP = { passes: 60, ms: 10000 };
const aside: { pass: number; ms: number; free(): void }[] = [];
let outermost = 0;
function sweep(): void {
  outermost++;
  while (aside.length && outermost - aside[0]!.pass > KEEP.passes && performance.now() - aside[0]!.ms > KEEP.ms) aside.shift()!.free();
}

/** How the small things' room does: how often one was full and filled again, and the most asked of any (`renderer.bunchRoom`). */
const tally = { refilled: 0, things: 0, corners: 0, apart: 0 };

interface Seat {
  of: Loose;
  /** Which filling of its buffers it was written in. */
  fill: number;
  copy: number;
  w: Lot;
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  /** The versions of its shape's buffers when they were copied. */
  v: number;
  /** The pass it was last drawn in. */
  used: number;
  /** How many places it has (a small set of copies has one for each it may show), and its list as it was put last. */
  many: number;
  put: number;
}

/** Where a shape lies in its room's buffers. */
interface Lot {
  from: number;
  base: number;
  corners: number;
  indices: number;
}

const versions = (g: THREE.BufferGeometry): number => {
  let v = g.index!.version;
  for (const n in g.attributes) v += (g.attributes[n] as THREE.BufferAttribute).version;
  return v;
};

/** The small rigid things of one material and layout: their shapes in one set of buffers, a matrix each. */
class Loose {
  private geo!: THREE.BufferGeometry;
  private matrix!: THREE.InstancedBufferAttribute;
  private shapes = new Map<THREE.BufferGeometry, Lot>();
  private seats: Seat[] = [];
  private room = ROOM;
  private n = { corners: 0, indices: 0, things: 0 };
  fill = 0;
  private stands: Stand[] = [];
  private like: THREE.BufferGeometry;
  private mat: THREE.Material;
  constructor(like: THREE.BufferGeometry, mat: THREE.Material) { this.like = like; this.mat = mat;
    this.begin(ROOM);
  }
  /** Empty buffers with this much room. (All are made before any takes its place: a throw here leaves the old ones whole.) */
  private begin(room: typeof ROOM): void {
    const geo = new THREE.BufferGeometry();
    for (const k in this.like.attributes) {
      const a = this.like.attributes[k] as THREE.BufferAttribute;
      geo.setAttribute(k, new THREE.BufferAttribute(new (a.array.constructor as new (n: number) => THREE.TypedArray)(room.corners * a.itemSize), a.itemSize, a.normalized));
    }
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(room.corners * 3), 1));
    const matrix = new THREE.InstancedBufferAttribute(new Float32Array(room.things * 16), 16);
    matrix.setUsage(THREE.StreamDrawUsage);
    if (this.geo) {
      const { geo: old, stands } = this;
      aside.push({
        pass: outermost,
        ms: performance.now(),
        free() {
          stands.forEach((s) => {
            (s as unknown as THREE.InstancedMesh).dispose();
            (s as { runs?: number[] }).runs = undefined; // (so firsts.ts passes over one it still has in its list)
          });
          old.dispose();
        },
      });
    }
    this.geo = geo;
    this.matrix = matrix;
    this.room = room;
    this.stands = [];
    this.shapes = new Map();
    this.seats = [];
    this.n = { corners: 0, indices: 0, things: 0 };
    this.fill++;
  }
  /** Begin again, with room for twice what has been drawn lately: a room fills with the shapes of things long gone, too. */
  private refill(corners: number, indices: number, things: number): void {
    const lots = new Set<Lot>();
    for (const s of this.seats)
      if (pass - s.used <= LATELY) {
        things += s.many;
        lots.add(s.w);
      }
    for (const w of lots) {
      corners += w.corners;
      indices += w.indices;
    }
    this.begin({ things: Math.max(ROOM.things, things * 2), corners: Math.max(ROOM.corners, corners * 2, indices) });
    tally.refilled++;
  }
  seat(o: THREE.Mesh): Seat {
    const g = o.geometry;
    const v = g.attributes.position!.count;
    const i = g.index!.count;
    const many = (o as Partial<THREE.InstancedMesh>).instanceMatrix?.count ?? 1;
    let w = this.shapes.get(g);
    // full: whoever is still about sits down again
    if (this.n.things + many > this.room.things || (!w && (this.n.corners + v > this.room.corners || this.n.indices + i > this.room.corners * 3))) {
      this.refill(v, i, many);
      w = undefined;
    }
    if (!w) {
      const { n } = this;
      w = { from: n.indices, base: n.corners, corners: v, indices: i };
      for (const k in g.attributes) {
        const a = g.attributes[k] as THREE.BufferAttribute;
        const to = this.geo.attributes[k] as THREE.BufferAttribute;
        to.array.set(a.array, w.base * a.itemSize);
        to.addUpdateRange(w.base * a.itemSize, a.array.length);
        to.needsUpdate = true;
      }
      const to = this.geo.index!;
      to.array.set(g.index!.array, w.from);
      to.addUpdateRange(w.from, i);
      to.needsUpdate = true;
      n.corners += v;
      n.indices += i;
      this.shapes.set(g, w);
    }
    const seat = { of: this, fill: this.fill, copy: this.n.things, w, geo: g, mat: this.mat, v: versions(g), used: pass, many, put: -1 };
    this.n.things += many;
    this.seats.push(seat);
    tally.things = Math.max(tally.things, this.n.things);
    tally.corners = Math.max(tally.corners, this.n.corners);
    return seat;
  }
  /** A small set of copies is drawn: its list, if it has changed. (It hangs in the scene itself: `looseOf`.) */
  putMany(seat: Seat, a: THREE.InstancedBufferAttribute): void {
    seat.used = pass;
    if (seat.put === a.version) return;
    seat.put = a.version;
    this.matrix.array.set(a.array as Float32Array, seat.copy * 16);
    this.matrix.addUpdateRange(seat.copy * 16, a.array.length);
    this.matrix.needsUpdate = true;
  }
  /** It is drawn: its matrix, if it has moved. */
  put(seat: Seat, m: THREE.Matrix4): void {
    seat.used = pass;
    const a = this.matrix.array;
    const e = m.elements;
    const at = seat.copy * 16;
    let same = true;
    for (let i = 0; i < 16; i++)
      if (a[at + i] !== Math.fround(e[i]!)) {
        same = false;
        a[at + i] = e[i]!;
      }
    if (same) return;
    this.matrix.addUpdateRange(at, 16);
    this.matrix.needsUpdate = true;
  }
  stand(depth: number): Stand {
    return (this.stands[depth] ??= copiesOf(this.geo, this.mat, this.matrix, null));
  }
}

type Sitter = THREE.Mesh & { seat?: Seat | null };
const loose = new WeakMap<THREE.Material, Map<string, Loose>>();
const plain = THREE.Object3D.prototype.onBeforeRender;

/** Its seat among the small things of its material, or null for what has to be drawn by itself. */
function seatOf(o: Sitter, g: THREE.BufferGeometry, m: THREE.Material): Seat | null {
  const s = o.seat;
  if (s === null) return null;
  if (s && s.geo === g && s.mat === m) {
    if (!g.index || s.v !== versions(g)) return (o.seat = null); // (its shape is changed as it goes: it is no rigid thing)
    if (s.fill === s.of.fill) return s;
  }
  const l = looseOf(o, g, m);
  return l && (o.seat = l.seat(o));
}

/** One thing; or copies, not many, all of one colour, in a set that stands where the scene does. */
function fewCopies(o: THREE.Mesh): boolean {
  const im = o as THREE.InstancedMesh;
  if (!im.isInstancedMesh) return true;
  const e = im.matrixWorld.elements;
  return !im.instanceColor && !im.morphTexture && im.instanceMatrix.count <= MANY && e[0] === 1 && e[5] === 1 && e[10] === 1 && !e[12] && !e[13] && !e[14];
}

/** The room it would sit in. */
function looseOf(o: Sitter, g: THREE.BufferGeometry, m: THREE.Material): Loose | null {
  if (o.seat === null) return null;
  const n = g.attributes.position?.count ?? Infinity;
  const can =
    !(o as { isSkinnedMesh?: boolean }).isSkinnedMesh && fewCopies(o) && (m as { isMeshStandardNodeMaterial?: boolean }).isMeshStandardNodeMaterial &&
    o.onBeforeRender === plain && !o.renderOrder && !o.morphTargetInfluences && g.index && n <= SMALL && g.index.count <= SMALL * 4 && o.matrixWorld.determinant() > 0;
  if (!can) return (o.seat = null);
  for (const k in g.attributes) {
    const a = g.attributes[k] as THREE.BufferAttribute & { isInterleavedBufferAttribute?: boolean };
    // (a list the page has let go of cannot be copied)
    if (a.isInterleavedBufferAttribute || a.usage !== THREE.StaticDrawUsage || a.array.length !== n * a.itemSize) return (o.seat = null);
  }
  let by = loose.get(m);
  if (!by) loose.set(m, (by = new Map()));
  const k = layoutOf(g).slice(1);
  let l = by.get(k);
  if (!l) by.set(k, (l = new Loose(g, m)));
  return l;
}

let pass = 0;
const lists: Item[][] = [];

// ------------------------------------------------------------ whose shadow is seen
/** The picture's view, as it was when its list was last put together: the maps are drawn after that, inside it. */
const view = new THREE.Frustum();
const eye = new THREE.Vector3();
let viewed = false;
const _m = new THREE.Matrix4();
const _s = new THREE.Sphere();
/** What a view may turn before the map is drawn again (every second frame on a phone), as metres beside it. */
const TURN = 3;

/** For a map of what moves: whether the picture's view is there to go by. */
function byView(r: any, scene: THREE.Scene, camera: THREE.Camera): boolean {
  return tier.phone && viewed && scene.name === 'Shadow Map / moving' && (camera as THREE.OrthographicCamera).isOrthographicCamera && !r.wholeShadows;
}
function noteView(camera: THREE.PerspectiveCamera): void {
  view.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
  eye.setFromMatrixPosition(camera.matrixWorld);
  viewed = true;
}

/** Whether the shadow `o` throws can lie in the picture. */
function tells(o: THREE.Mesh): boolean {
  // (a set of copies has no bound that holds: extras/batch.ts)
  if ((o as unknown as THREE.InstancedMesh).isInstancedMesh) return true;
  const own = (o as { boundingSphere?: THREE.Sphere | null }).boundingSphere ?? o.geometry.boundingSphere;
  if (!own || !(own.radius > 0)) return true;
  _s.copy(own).applyMatrix4(o.matrixWorld);
  const { center: c, radius } = _s;
  if (c.distanceTo(eye) - radius > tier.castTo) return false;
  // what is inside four walls the lens is not near throws none that is seen
  // (but a room's own walls and goods, which have their shadows on the floor that is seen through its door)
  if (o.userData.cost !== 'rooms' && roomsAt(c, eye)) return false;
  // from the thing down the sun's way till it has met the ground, with two metres under it to spare
  const long = (radius + 2) / SUN_DIR.y;
  const x = c.x - SUN_DIR.x * long;
  const y = c.y - SUN_DIR.y * long;
  const z = c.z - SUN_DIR.z * long;
  for (let i = 0; i < 4; i++) {
    const { normal: n, constant } = view.planes[i]!;
    if (Math.max(n.x * c.x + n.y * c.y + n.z * c.z, n.x * x + n.y * y + n.z * z) + constant < -radius - TURN) return false;
  }
  return true;
}

const box = new THREE.Frustum();
/** A shape's corners as they were counted when it was first asked for. (One moved into place as it was made has a count too.) */
const firstVersion = new WeakMap<THREE.BufferGeometry, number>();
/** Whether its corners have been written again since. */
function reshaped(g: THREE.BufferGeometry, position: THREE.BufferAttribute): boolean {
  const was = firstVersion.get(g);
  if (was === undefined) firstVersion.set(g, position.version);
  return was !== undefined && was !== position.version;
}
/**
 * Whether `o` lies outside `f`, for a thing three was told not to ask that of. (Many a cart and door says so
 * and yet never bends: it was drawn, and into the shadow map too, from the other end of the country.)
 */
function outside(o: THREE.Mesh, m: THREE.Material, f: THREE.Frustum): boolean {
  if (o.frustumCulled || (o as THREE.SkinnedMesh).isSkinnedMesh || (o as unknown as THREE.InstancedMesh).isInstancedMesh || o.onBeforeRender !== plain) return false;
  const { position } = o.geometry.attributes;
  if (!(m as { isMeshStandardNodeMaterial?: boolean }).isMeshStandardNodeMaterial || (m as { positionNode?: unknown }).positionNode || o.morphTargetInfluences || !position || reshaped(o.geometry, position as THREE.BufferAttribute)) return false;
  if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
  _s.copy(o.geometry.boundingSphere!).applyMatrix4(o.matrixWorld);
  return _s.radius > 0 && !f.intersectsSphere(_s);
}

const at = { geo: null as unknown as THREE.BufferGeometry, from: 0, base: 0, first: 0, copies: 1 };
/** Where a piece of a bunch lies in the shared buffers, and what has changed there is sent; null if it is not in them. */
function windowOf(it: Item, b: Bunch, id: number): typeof at | null {
  if (b.all) {
    const im = it.object as unknown as THREE.InstancedMesh & Bunched;
    const w = b.shapes.get(it.geometry);
    at.geo = w?.geo ?? it.geometry;
    at.from = w?.from ?? 0;
    at.base = w?.base ?? 0;
    at.first = im.first!;
    at.copies = im.count;
    if (at.copies && im.firstSeen !== im.instanceMatrix.version) {
      // (the piece's list is a window on the whole one: only the card has to be told)
      b.all.matrix.addUpdateRange(at.first * 16, at.copies * 16);
      b.all.matrix.needsUpdate = true;
      im.firstSeen = im.instanceMatrix.version;
    }
    return at;
  }
  const w = b.windows.get(it.geometry.index!);
  if (!w) return null;
  at.geo = w.geo;
  at.from = w.from;
  at.base = w.base;
  at.first = 0;
  at.copies = 1;
  b.sync(id);
  return at;
}

/** Who draws the far bodies, once there is a scene to hang it in (base/gfx.ts). */
let crowd: Crowd | null = null;
export const gatherCrowd = (c: Crowd | null): void => void (crowd = c);
const _eye = new THREE.Vector3();
const _at = new THREE.Vector3();

/** The list with what can be drawn together put together, in the order the nearest of each stood. */
function gather(list: Item[], depth: number, shadow: boolean, r: any, scene: THREE.Scene, camera: THREE.Camera, lights: any, passId: any): Item[] {
  const out = (lists[depth] ??= []);
  let n = 0;
  const id = ++pass;
  if (!depth) sweep();
  const moving = shadow && byView(r, scene, camera);
  if (moving) box.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
  // (the picture itself, whose view has just been noted)
  const seen = tier.phone && !shadow && !r.firsts?.making && depth === picture && (camera as THREE.PerspectiveCamera).isPerspectiveCamera;
  // (what `it.z` is divided by for a thing's height in dots)
  const dots = seen && tier.dots ? camera.projectionMatrix.elements[5]! * (r._currentRenderContext?.height ?? 0) : 0;
  // (its program is made beside the game like any other: till it is there each body is drawn by itself)
  // (the see-through things come in a list of their own, after: the crowd stays as it was drawn)
  const many = seen && crowd && list.length > 0 && !list[0]!.material.transparent && tier.crowdFrom < Infinity && scene === crowd.mesh.parent && ready(crowd.mesh as unknown as Stand, id, r, lights, passId) ? crowd : null;
  if (many) {
    many.begin();
    _eye.setFromMatrixPosition(camera.matrixWorld);
  }
  for (let i = 0; i < list.length; i++) {
    const it = list[i]!;
    const o = it.object;
    const b = o.bunch;
    if (crowd && (o as unknown) === crowd.mesh) {
      // (so that three makes its program; with nobody in it: who was in the last picture stands elsewhere by now)
      if (!many && !shadow) crowd.begin(), (out[n++] = it);
      continue;
    }
    if (many && (o as unknown as THREE.SkinnedMesh).isSkinnedMesh && _at.setFromMatrixPosition(o.matrixWorld).distanceTo(_eye) > tier.crowdFrom) {
      // (who is far chooses how plain he is as he is drawn)
      o.onBeforeRender(r, scene, camera, it.geometry, it.material, null as never);
      if (many.add(o as unknown as THREE.SkinnedMesh, it.geometry, it.material)) continue;
    }
    // (no coins, no flames: a list with nothing in it was set up like any other)
    if (seen && (o as unknown as THREE.InstancedMesh).isInstancedMesh && !(o as unknown as THREE.InstancedMesh).count && o.onBeforeRender === plain) continue;
    // (a stand-in comes by itself only when somebody makes it ready ahead: `drawnAs`)
    if (it.group || it.material.transparent || (o as unknown as Stand).runs) {
      out[n++] = it;
      continue;
    }
    if (shadow && (!o.castShadow || (moving && (outside(o, it.material, box) || !tells(o))))) continue;
    if (seen && outside(o, it.material, view)) continue;
    let s: Stand;
    let from = 0;
    let base = 0;
    let first = 0;
    let copies = 1;
    if (!b) {
      const seat = seatOf(o, it.geometry, it.material);
      if (!seat) {
        out[n++] = it;
        continue;
      }
      if ((o as unknown as THREE.InstancedMesh).isInstancedMesh) {
        copies = (o as unknown as THREE.InstancedMesh).count;
        if (!copies) continue;
        seat.of.putMany(seat, (o as unknown as THREE.InstancedMesh).instanceMatrix);
      } else {
        if (dots && it.geometry.boundingSphere && it.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() * dots < tier.dots * it.z) continue;
        seat.of.put(seat, o.matrixWorld);
      }
      s = seat.of.stand(depth);
      ({ from, base } = seat.w);
      first = seat.copy;
    } else {
      const w = windowOf(it, b, id);
      // (a far block's rock may have been given a coarser list of triangles of its own: world/terrain.ts)
      if (!w) {
        out[n++] = it;
        continue;
      }
      ({ from, base, first, copies } = w);
      if (!copies) continue;
      // it may choose its stretch by who is looking (world/blocks.ts `banded`)
      o.onBeforeRender(r, scene, camera, it.geometry, it.material, null as never);
      let band = 0;
      if (!shadow && tier.nearFirst) while (it.z > BANDS[band]!) band++;
      s = standFor(b, depth * BANDS.length + band, w.geo, it.material);
    }
    const range = it.geometry.drawRange;
    const count = Math.min(range.count, it.geometry.index!.count - range.start);
    if (count <= 0) continue;
    from += range.start;
    // It steps from one stand-in to the next as it comes nearer, and must never be gone for a frame: while three
    // has not made the new one ready it is drawn by another over the same buffers that is (all lay it down at one depth).
    let also: Stand | null = null;
    if (b && !shadow && !ready(s, id, r, lights, passId))
      for (let k = 0; !also && k < BANDS.length; k++) {
        const t = b.stands[depth * BANDS.length + k]?.get(s.geometry);
        if (t && t !== s && ready(t, id, r, lights, passId)) also = t;
      }
    for (let t: Stand | null = s; t; t = t === s ? also : null) {
      if (t.pass !== id) {
        t.pass = id;
        t.runs.length = 0;
        t.members.length = 0;
        t.renderOrder = o.renderOrder;
        out[n++] = { object: t, geometry: t.geometry, material: t.material as THREE.Material, z: it.z, group: null };
      }
      t.members.push(o);
      const runs: number[] = t.runs;
      const k = runs.length - 5;
      if (k >= 0 && runs[k + 2] === base && runs[k + 3] === first && runs[k + 4] === copies && runs[k]! + runs[k + 1]! === from) runs[k + 1]! += count;
      else if (k >= 0 && b?.all && runs[k] === from && runs[k + 1] === count && runs[k + 3]! + runs[k + 4]! === first) runs[k + 4]! += copies;
      else runs.push(from, count, base, first, copies);
    }
  }
  if (many && many.mesh.runs.length) out[n++] = { object: many.mesh, geometry: many.mesh.geometry, material: many.mesh.material as THREE.Material, z: tier.crowdFrom, group: null };
  out.length = n;
  return out;
}

// ------------------------------------------------------------ if it goes wrong
// A throw in here would come again every frame, and the picture would stand still for good. So a list that
// cannot be put together, or not be drawn so, is drawn piece by piece from then on: slower, and all there.
/** The lists (three keeps one for each scene and camera) that are. */
const apart = new WeakSet<Item[]>();
/** A piece's own stand-ins, by render depth. */
const own = new WeakMap<THREE.Object3D, Stand[]>();

/** The list with each piece by itself. (By a stand-in of its own: its own lists may be empty by now, render/letgo.ts.) */
function singly(list: Item[], depth: number, shadow: boolean, r: any, scene: THREE.Scene, camera: THREE.Camera): Item[] {
  const out: Item[] = [];
  const id = ++pass;
  for (const it of list) {
    const o = it.object;
    const b = o.bunch;
    if (!b || it.group || it.material.transparent) {
      out.push(it);
      continue;
    }
    if (shadow && !o.castShadow) continue;
    try {
      const w = windowOf(it, b, id);
      if (w) {
        const { geo, from, base, first, copies } = w;
        o.onBeforeRender(r, scene, camera, it.geometry, it.material, null as never);
        const { start, count } = it.geometry.drawRange;
        const n = Math.min(count, it.geometry.index!.count - start);
        if (n <= 0 || !copies) continue;
        let by = own.get(o);
        if (!by) own.set(o, (by = []));
        let s = by[depth];
        if (!s || s.geometry !== geo || s.material !== it.material) by[depth] = s = b.all ? copiesOf(geo, it.material, b.all.matrix, b.all.color) : dress(new THREE.Mesh(geo, it.material) as unknown as Stand);
        s.renderOrder = o.renderOrder;
        s.runs = [from + start, n, base, first, copies];
        s.members = [o];
        out.push({ object: s, geometry: geo, material: it.material, z: it.z, group: null });
        continue;
      }
    } catch {
      // (then as it is, below)
    }
    // (an empty list on the card is a fault there, and takes the whole picture with it: better without this one)
    if (Object.values(it.geometry.attributes).every((a) => a.array.length)) out.push(it);
  }
  return out;
}

function say(what: string, e: unknown): void {
  tally.apart++;
  console.error(`render/bunch.ts: ${what}`, e);
}

/** How deep the picture itself is drawn: inside the pass that puts it on the screen, and on a phone inside one more. Noted as it is drawn. */
let picture = 1;

/**
 * What would draw this in the picture: a stand-in, made if it is not there yet, or null for a thing drawn
 * by itself. For who makes programs ready ahead (render/firsts.ts): one stand-in's is all its pieces need.
 */
export function drawnAs(o: THREE.Object3D): THREE.Mesh | null {
  if (!asking) return null;
  try {
    return standInOf(o);
  } catch (e) {
    asking = false;
    say('what draws a thing cannot be told; programs are made ready for each by itself from now on', e);
    return null;
  }
}
let asking = true;

function standInOf(o: THREE.Object3D): THREE.Mesh | null {
  const m = o as THREE.Mesh & Bunched;
  if (!on || !m.isMesh || Array.isArray(m.material) || (m.material as THREE.Material).transparent || (m as unknown as Stand).runs) return null;
  const mat = m.material as THREE.Material;
  if (!m.bunch) {
    // (asked of all that stands within a furlong: only what is drawn is given a seat)
    return (looseOf(m, m.geometry, mat)?.stand(picture) as unknown as THREE.Mesh | undefined) ?? null;
  }
  const geo = m.bunch.all ? m.geometry : m.bunch.windows.get(m.geometry.index!)?.geo;
  return geo ? (standFor(m.bunch, picture * BANDS.length, geo, mat) as unknown as THREE.Mesh) : null;
}

/** Call once the renderer is up, and before the world is built. */
export function drawInBunches(renderer: any): void {
  const be = renderer.backend;
  if (!be.isWebGPUBackend || !be._draw || !renderer._renderObjects) return;
  if (THREE.REVISION !== FOR) {
    console.info(`three r${THREE.REVISION}: render/bunch.ts was read against r${FOR} and is off`);
    return;
  }
  on = true;
  // (render/firsts.ts makes programs ready ahead: a stand-in's, not its pieces')
  if (renderer.firsts) renderer.firsts.drawnAs = drawnAs;
  renderer.bunchRoom = tally;
  const objects = renderer._renderObjects;
  renderer._renderObjects = function (list: Item[], camera: any, scene: any, lights: any, passId: any) {
    const shadow = !!scene.overrideMaterial?.isShadowPassMaterial;
    const depth = this._callDepth;
    if (!shadow && depth > 0 && camera?.isPerspectiveCamera) {
      picture = depth;
      noteView(camera);
    }
    if (apart.has(list)) return objects.call(this, singly(list, depth, shadow, this, scene, camera), camera, scene, lights, passId);
    const over = shadow ? scene.overrideMaterial : null;
    const was = over && OVER.map((k) => over[k]);
    const source = this._currentSourceMaterial;
    const context = this._currentRenderContext;
    try {
      return objects.call(this, gather(list, depth, shadow, this, scene, camera, lights, passId), camera, scene, lights, passId);
    } catch (e) {
      // (as three had it before the draw that fell over)
      if (was) OVER.forEach((k, i) => (over[k] = was[i]));
      this._currentSourceMaterial = source;
      this._currentRenderContext = context;
      this._callDepth = depth;
      let done;
      try {
        done = objects.call(this, singly(list, depth, shadow, this, scene, camera), camera, scene, lights, passId);
      } catch {
        throw e; // (it does not go piece by piece either: something else is wrong)
      }
      apart.add(list);
      say(`${shadow ? 'a shadow map' : 'a picture'} (${camera?.name || camera?.type}, ${list.length} things) cannot be drawn in bunches and is drawn piece by piece from now on`, e);
      return done;
    }
  };
  const draw = be._draw;
  be._draw = function (ro: any, info: any, data: any, pipeline: any, bindings: any, buffers: any, params: any, encoder: any, sets: any, slot: any) {
    const runs: number[] | undefined = ro.object.runs;
    if (!runs) return draw.call(this, ro, info, data, pipeline, bindings, buffers, params, encoder, sets, slot);
    // three sets everything up and draws nothing; then the stretches
    params.vertexCount = params.instanceCount = 0;
    draw.call(this, ro, NONE, data, pipeline, bindings, buffers, params, SETUP(encoder), sets, slot);
    for (let i = 0; i < runs.length; i += 5) {
      encoder.drawIndexed(runs[i + 1], runs[i + 4], runs[i], runs[i + 2], runs[i + 3]);
      info.update(ro.object, runs[i + 1], runs[i + 4]);
    }
  };
}

/** What three swaps on a shadow's material while it draws one thing. */
const OVER = ['colorNode', 'depthNode', 'positionNode', 'side', 'displacementMap', 'displacementScale', 'displacementBias'];
const NONE = { update() {} };
/** The encoder but for its draw. */
const setup = {
  to: null as any,
  setPipeline(a: any) { this.to.setPipeline(a); },
  setBindGroup(a: any, b: any) { this.to.setBindGroup(a, b); },
  setIndexBuffer(a: any, b: any) { this.to.setIndexBuffer(a, b); },
  setVertexBuffer(a: any, b: any) { this.to.setVertexBuffer(a, b); },
  setStencilReference(a: any) { this.to.setStencilReference(a); },
  setBlendConstant(a: any) { this.to.setBlendConstant(a); },
  drawIndexed() {},
};
const SETUP = (encoder: any) => {
  setup.to = encoder;
  return setup;
};

// Set dressing infrastructure. Static props are modelled straight into one
// merged mesh per 50 m cell (a handful of draw calls for a whole town);
// vegetation and clutter are instanced per cell so they can sway and cull.
import * as THREE from 'three';
import { tier } from '../base/tier.ts';
import { MeshBuilder } from '../chars/build.ts';
import { Hinges } from './hinges.ts';
import { Retire } from './retire.ts';
import type { Stock } from '../chars/creaturesHerd.ts';
import type { Fence } from '../../cuts/types.ts';
import { GROUPS_LENS, GROUPS_RAIL, GROUPS_WORLD } from '../../cuts/solids.ts';
import type { Physics } from '../../cuts/types.ts';
import { makeLit } from '../render/lit.ts';
import { casting } from '../chars/cast.ts';
import { castsDynamic, castsFarOnly, castsStatic } from '../render/shadows.ts';
import { Blocks, piece } from './blocks.ts';
import type { BoxBand, Piece } from './blocks.ts';
import { holdsStanding, stands } from '../render/standing.ts';
import { bySize } from './small.ts';
import { cellKey, inRock, mesaHidden, MESA_TOP, rockSeen } from './cull-logic.ts';
import { RAILS } from './rails-data.ts';
import { guardSolid, clearOfDecks, UNBUILT } from './rails-logic.ts';
import { PackField } from './props/field.ts';
import { PIECES, shapeOf } from './props/packs.ts';
import { instancePieces } from './props/instance-pieces.ts';
import type { Board, PrintPage } from './props/prints.ts';
import { packGeometry, unpackGeometry, unpackReach } from './geometry-packet.ts';
import { during, STANDS } from '../game/data/town-stages.ts';
import type { Stage, StagePlace, StandKey, When } from '../game/data/town-stages.ts';
import { Solids } from './solids.ts';
import type { Solid } from './solids.ts';

export const CELL = 50;

/**
 * `?cost`: content a builder names (`far`) is built apart, so the cost table can tell it from the
 * props (`?cost=inline` keeps it in the props' cells, as it is drawn without the flag).
 */
const COST_APART = typeof location !== 'undefined' && new URLSearchParams(location.search).has('cost') && new URLSearchParams(location.search).get('cost') !== 'inline';

/** Construction only places solids. No builder needs a live Rapier handle. */
export type StaticSolids = { [K in 'addBox' | 'addHull' | 'addCylinder' | 'addTrimesh']: (...args: Parameters<Physics[K]>) => unknown };

/** Ground a builder lays over the baked land, in the land's own attributes. finishWorld draws it. */
export interface Apron {
  pos: Float32Array;
  att: Uint8Array;
  sn: Int8Array;
  index: Uint32Array;
}

export interface Ground {
  heightAt(x: number, z: number): number;
  /** Sky a point sees, 0..1 (the terrain's baked probes); culling only. */
  skyAt?(x: number, y: number, z: number): number;
}

/** A built cell the cull looks after each frame (see cull-logic.ts). */
interface Watched {
  o: THREE.Object3D;
  /** Its piece of a far block (not for a cell in the rock: that is never far and seen). */
  p: Piece | null;
  /** Bound centre and radius. */
  c: THREE.Vector3;
  r: number;
  /** Hidden past this from the camera (small scatter), else Infinity. */
  d: number;
  /** In the rock: drawn only from close. */
  rock: boolean;
  /** There only from one stage of the story to another (`staged`). */
  when: When | null;
  /** On a mesa top: hidden from deep in the rock under it. */
  mesa: boolean;
  minY: number;
}

const _c = new THREE.Vector3();
const _h = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _col = new THREE.Color();

interface ScatterKind {
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  shadow: boolean;
  maxDist: number;
  /** Side of the square its instances are batched by, in metres. */
  cell: number;
  cells: Map<string, { m: number[] | Float32Array; c: number[] | Float32Array }>;
  /** Modelled into the cells as content not drawn past `maxDist` (see `bakeStill`), and its name in `?cost` then. */
  far?: boolean;
  source?: string;
  /** A made kind's shapes, nearest first, how far the first two reach, and the box of them all. */
  levels?: THREE.BufferGeometry[];
  reach: readonly [number, number];
  box?: THREE.Box3;
  /** The corners of its near shape that go under the ground, x, y, z. */
  root?: number[];
}

/** Which of a made kind's shapes to draw `dist` metres off, on a tier whose levels reach `q` times the phone's. */
const levelAt = (k: ScatterKind, dist: number, q: number): THREE.BufferGeometry => k.levels![Math.min(k.levels!.length - 1, dist < k.reach[0] * q ? 0 : dist < k.reach[1] * q ? 1 : 2)]!;

/** How a painted board is lettered. */
export interface SignStyle {
  bg?: string;
  ink?: string;
  border?: string;
  sub?: string;
}

/** A room casts for a camera this near its bounds, in metres. */
const ROOM_CASTS = 3;

export class Dresser {
  readonly retire = new Retire();
  /** Leaves that swing (a window's shutters), each in its cell with everything else. */
  readonly hinges = new Hinges();
  readonly group = new THREE.Group();
  private cells = new Map<string, MeshBuilder>();
  /** What of each cell is not drawn far (see `far`): by cell, by distance, its triangles' indices. */
  private tails = new Map<string, Map<number, number[]>>();
  private kinds = new Map<string, ScatterKind>();
  readonly propMat = makeLit({ rim: 0.25, grain: true });
  readonly leafMat = makeLit({ wind: 0.035, wrap: 0.35, rim: 0.3, side: THREE.DoubleSide });
  readonly stiffMat = makeLit({ wind: 0.006, wrap: 0.3, rim: 0.3 });
  /**
   * Grass and scrub: the leaves' material with the wind turned up. The sway goes by the square of a
   * plant's height, and the leaves' share is set for a cottonwood: by it a half-metre tuft moved four
   * millimetres, and the grass stood still.
   */
  readonly grassMat = makeLit({ wind: 0.5, wrap: 0.35, rim: 0.3, side: THREE.DoubleSide });
  /** Fixed lights to register once the scene is built (lanterns, fires). */
  readonly lamps: { pos: THREE.Vector3; color: number; radius: number; flicker: number; intensity?: number; haloScale?: number; when?: When }[] = [];
  /** Where flames burn (the effects system puts fire and smoke here). */
  readonly fires: THREE.Vector3[] = [];
  /** Those of what comes and goes: in `fires` while they burn. */
  readonly stagedFires: { at: THREE.Vector3; when: When }[] = [];
  /** Slopes of loose ground, drawn with the terrain's material. */
  readonly aprons: Apron[] = [];
  /** Cattle, as a list: finishWorld builds the herd, since a worker has no renderer. */
  readonly stock: Stock[] = [];
  /** Pieces that move after the build (water that drains, what floats on it), by name; filled by `finish`. */
  readonly movers = new Map<string, THREE.Mesh>();
  /** The loose things made in art/: all of them one draw, wherever they stand (props/field.ts). */
  readonly packs: PackField;
  private moving = new Map<string, MeshBuilder>();

  public physics: StaticSolids;
  readonly ground: Ground;
  constructor(
    physics: StaticSolids,
    ground: Ground,
    prints?: PrintPage,
  ) { this.physics = physics; this.ground = ground;
    this.first = physics;
    this.packs = new PackField(this, prints);
    this.propMat.uniforms.uTint!.value.setScalar(0.78);
    this.leafMat.uniforms.uTint!.value.setScalar(0.8);
    this.grassMat.uniforms.uTint!.value.setScalar(0.8);
    this.stiffMat.uniforms.uTint!.value.setScalar(0.8);
  }

  // ------------------------------------------------------------ what comes and goes with the story
  /** The stage each changing place shows now (game/data/town-stages.ts). */
  readonly stages: Record<StagePlace, Stage> = { street: 1, halt: 1, hill: 1, houses: 1, mission: 1 };
  /** Is a thing there at the stage its place shows? */
  now(w: When): boolean {
    return during(w, this.stages[w.place]);
  }
  /** What is solid only while its thing is there. Never in the physics when the world's stamp is taken: a save's spot outlives a stage. */
  readonly stagedSolids: { when: When; list: Solid[] }[] = [];
  /** Keys built, for the test that the table and the builders agree. */
  readonly stagedKeys = new Set<StandKey>();
  private staging = '';
  private standing: When | null = null;
  /** Solids of the first build that are there for the world's stamp and no longer (`stampOnly`): the first stage takes them down. */
  readonly passing: unknown[] = [];
  /** The physics the world is built into, whatever a coat puts in its place for a while. */
  private readonly first: StaticSolids;

  /**
   * What a house was solid as before there was a room in it. The world's stamp is of its solids as they were first
   * put up, and a save keeps its exact spot only while the stamp is the same (physics/stamp.ts): so they are put up
   * as ever, and go when the place is first set to its stage (world-view.ts), with the room's own walls in their stead.
   */
  stampOnly(fn: () => void): void {
    if (this.physics !== this.first) return; // (a second coat)
    const { first, passing } = this;
    const note = (made: unknown): unknown => (passing.push(made), made);
    this.physics = {
      addBox: (...a) => note(first.addBox(...a)), addHull: (...a) => note(first.addHull(...a)),
      addCylinder: (...a) => note(first.addCylinder(...a)), addTrimesh: (...a) => note(first.addTrimesh(...a)),
    };
    try {
      fn();
    } finally {
      this.physics = first;
    }
  }

  /** Inside a staged coat: solids that come and go with it, though the rest of the coat's are there always, or left out. */
  withCoat(fn: () => void): void {
    if (!this.standing) throw new Error('withCoat outside a staged thing');
    const real = this.physics;
    const own = new Solids();
    this.physics = own;
    try {
      fn();
    } finally {
      this.physics = real;
    }
    if (own.list.length) this.stagedSolids.push({ when: this.standing, list: own.list });
  }

  /**
   * Build a thing that is there only while the table says so (game/data/town-stages.ts `STANDS`). `fn` builds as
   * ever: what it models goes into cells of its own, which are not drawn, cast or lettered at another stage, and
   * are drawn in one set-up with the rest of the world when they are (blocks.ts, render/bunch.ts). `solids`:
   * 'staged' come and go with it; 'always' are part of the world from the start (the first of two coats of one
   * house); 'none' are left out (its second coat). A lamp's light comes and goes, and so does a fire.
   */
  staged(key: StandKey, fn: () => void, solids: 'staged' | 'always' | 'none' = 'staged'): void {
    if (this.staging) throw new Error(`${key} is built inside another staged thing`);
    this.stagedKeys.add(key);
    const when: When = STANDS[key];
    const real = this.physics;
    const own = new Solids();
    const lamp = this.lamps.length;
    const fire = this.fires.length;
    this.standing = when;
    this.staging = `@${when.place}${when.from}-${when.to}|`;
    this.packs.prints.when = when;
    if (solids !== 'always') this.physics = own;
    try {
      fn();
    } finally {
      this.staging = '';
      this.standing = null;
      this.packs.prints.when = null;
      this.physics = real;
    }
    for (let i = lamp; i < this.lamps.length; i++) this.lamps[i]!.when = when;
    for (const at of this.fires.splice(fire)) this.stagedFires.push({ at, when });
    if (solids === 'staged' && own.list.length) this.stagedSolids.push({ when, list: own.list });
  }
  private static whenOf(key: string): When | null {
    const m = /^@([a-z]+)(\d)-(\d)\|/.exec(key);
    return m && { place: m[1] as StagePlace, from: +m[2]! as Stage, to: +m[3]! as Stage };
  }

  /**
   * The cell builder with its transform set to a spot in the world. Model in
   * local space (x right, y up, z = facing), then call `done(m)`.
   */
  at(x: number, z: number, yaw = 0, y?: number, scale = 1): MeshBuilder {
    const top = this.ground.heightAt(x, z);
    const gy = y ?? top;
    const key = this.staging + cellKey(x, z, this.rockAt(x, gy, z, top), CELL, gy);
    let m = this.cells.get(key);
    if (!m) this.cells.set(key, (m = new MeshBuilder()));
    m.field = this.packs;
    m.push().translate(x, gy, z).rotate(0, yaw, 0);
    if (scale !== 1) m.scale(scale);
    return m;
  }

  /**
   * A builder of its own, in world space, for something that will move as one
   * piece: it becomes one mesh, found again in `movers` under its name.
   */
  mover(name: string): MeshBuilder {
    let m = this.moving.get(name);
    if (!m) this.moving.set(name, (m = new MeshBuilder()));
    return m;
  }

  /**
   * The inside of a building at a spot, as one mesh of its own, drawn (and casting) only while the
   * camera is within `sight` metres of its bounds: nobody reads a shop's shelves from down the
   * street, and in the cells one room near enough to see would bring in every other in its cell.
   */
  room(name: string, sight: number, x: number, z: number, yaw: number, y: number, fn: (m: MeshBuilder, cast: MeshBuilder) => void): void {
    const m = new MeshBuilder();
    m.push().translate(x, y, z).rotate(0, yaw, 0);
    // Leave cast empty to use the visible mesh for the sun as well.
    const cast = new MeshBuilder().setMatrix(m.matrix());
    fn(m, cast);
    m.pop();
    this.inner.push({ name, m, sight, cast, when: this.standing });
  }
  private inner: { name: string; m: MeshBuilder; sight: number; cast: MeshBuilder; when: When | null }[] = [];
  /** The stages the thing being built stands at, or null for what is always there. */
  get stagedNow(): When | null {
    return this.standing;
  }

  /**
   * A far level for what is modelled into the cells: everything `fn` models
   * (through `at` and `place`) is not drawn past `dist` metres. It is kept at
   * the end of its cell's triangles, and its cell, or the far block the cell is
   * drawn in, stops short of it once the box of all such content in it is
   * further than `dist` from the camera, or out of the view of the pass being
   * drawn (blocks.ts `banded`): no draw of its own, nothing at all far off,
   * and it never makes the rest of its cell drawn where it would not be. (In
   * a far block that box is all the block's such content together, so some
   * of it may be drawn a little past `dist`.) For things too small to read
   * from afar: a guard's rail, a line of stones. Instances (`put`) keep their
   * kind's own distance (but see `kind`, `far`).
   *
   * `source` names it for `?cost` (src/base/cost.ts): with that flag on, and
   * only then, it is built into cells and far blocks of its own, tagged so,
   * and the cost table shows what it draws apart from the props round it (at
   * the price of a draw for each of its cells and blocks drawn).
   */
  far(dist: number, fn: () => void, source?: string): void {
    const from = new Map<string, number>();
    for (const [k, m] of this.cells) from.set(k, m.idx.length);
    fn();
    for (const [k0, m] of [...this.cells]) {
      const at = from.get(k0) ?? 0;
      if (m.idx.length <= at) continue;
      let idx = m.idx.slice(at);
      m.idx.length = at;
      let k = k0;
      if (source && COST_APART) {
        // into a cell of the source's own: its vertices copied, the props' left unused
        k = `${source}|${k0}`;
        let n = this.cells.get(k);
        if (!n) this.cells.set(k, (n = new MeshBuilder()));
        const map = new Map<number, number>();
        idx = idx.map((v) => {
          let w = map.get(v);
          if (w === undefined) {
            map.set(v, (w = n.count));
            n.pos.push(m.pos[v * 3]!, m.pos[v * 3 + 1]!, m.pos[v * 3 + 2]!);
            n.col.push(m.col[v * 4]!, m.col[v * 4 + 1]!, m.col[v * 4 + 2]!, m.col[v * 4 + 3]!);
            n.grn.push(m.grn[v * 4] ?? 0, m.grn[v * 4 + 1] ?? 0, m.grn[v * 4 + 2] ?? 0, m.grn[v * 4 + 3] ?? 0);
          }
          return w;
        });
      }
      const band = this.band(k, dist);
      for (const i of idx) band.push(i);
    }
  }

  /** The indices of a cell's content not drawn past `far` (see `far`). */
  private band(key: string, far: number): number[] {
    let t = this.tails.get(key);
    if (!t) this.tails.set(key, (t = new Map()));
    let b = t.get(far);
    if (!b) t.set(far, (b = []));
    return b;
  }

  /** The box of all that is modelled so far into the cell a prop at (x, y, z) goes in, or null (see `heights`). */
  private bounds(x: number, z: number, y?: number): Readonly<THREE.Box3> | null {
    const top = this.ground.heightAt(x, z);
    const gy = y ?? top;
    const key = cellKey(x, z, this.rockAt(x, gy, z, top), CELL, gy);
    const m = this.cells.get(key);
    if (!m || !m.pos.length) return null;
    let h = this.spans.get(key);
    if (!h || h.n !== m.pos.length) {
      const b = new THREE.Box3();
      for (let i = 0; i < m.pos.length; i += 3) b.expandByPoint(_h.set(m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!));
      this.spans.set(key, (h = { n: m.pos.length, b }));
    }
    return h.b;
  }

  /**
   * The lowest and highest point of all that is modelled so far into the cell
   * a prop at (x, y, z) goes in (y by default the ground's height there), or
   * null when that cell holds nothing yet. A cell is drawn, and casts, by its
   * box: a builder can ask whether what it is about to add would make it much
   * taller, and put it elsewhere (props/guards.ts).
   */
  heights(x: number, z: number, y?: number): readonly [number, number] | null {
    const b = this.bounds(x, z, y);
    return b ? [b.min.y, b.max.y] : null;
  }
  private spans = new Map<string, { n: number; b: THREE.Box3 }>();

  /** Is a spot in the rock (the mines), to be kept in cells of its own? */
  private rockAt(x: number, y: number, z: number, top: number): boolean {
    return inRock(y, top, this.ground.skyAt ? this.ground.skyAt(x, y + 1, z) : 1);
  }

  /**
   * How far over or under `y` the ground is in the frame of (x, z, yaw): for what stands by a building and not on its floor.
   * With half sizes, the lowest ground under that footprint, so that a thing on a slope goes in at one side and hangs at none.
   */
  lie(x: number, z: number, yaw: number, y: number): (lx: number, lz: number, hx?: number, hz?: number) => number {
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    return (lx, lz, hx = 0, hz = hx) => {
      let low = Infinity;
      for (const i of hx ? [-1, 0, 1] : [0]) for (const j of hz ? [-1, 0, 1] : [0]) {
        const [px, pz] = [lx + i * hx, lz + j * hz];
        low = Math.min(low, this.ground.heightAt(x + px * c + pz * s, z - px * s + pz * c) - y);
      }
      return low;
    };
  }

  /** Model something at a spot: `fn` gets the builder (already transformed) and the ground height. */
  place(x: number, z: number, yaw: number, fn: (m: MeshBuilder, y: number) => void, y?: number, scale = 1): void {
    const gy = y ?? this.ground.heightAt(x, z);
    const m = this.at(x, z, yaw, gy, scale);
    fn(m, gy);
    m.pop();
  }

  /**
   * A railing or a fence on level ground: `solid` to a body, but a bullet meets only its rails, `heights` over
   * the foot of the box and `half` thick each way, which run the long way of it (physics/fence.ts).
   */
  rails(x: number, z: number, yaw: number, y: number, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, heights: readonly number[], half = 0.05, groups = GROUPS_WORLD): void {
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    const end = (k: number): [number, number, number] => {
      const lx = cx + (hx > hz ? k * hx : 0);
      const lz = cz + (hx > hz ? 0 : k * hz);
      return [x + lx * c + lz * s, y + cy - hy, z - lx * s + lz * c];
    };
    this.solid(x, z, yaw, y, cx, cy, cz, hx, hy, hz, { a: end(-1), b: end(1), rails: heights.map((h) => [h, h, half] as const), stakes: [] }, groups);
  }

  /** A solid box in the local frame of (x, z, yaw): centre (cx, cy, cz), half extents. `fence`: what a bullet meets of it, if not all. `groups`: GROUPS_RAIL for a guard nobody vaults. */
  solid(x: number, z: number, yaw: number, y: number, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, fence?: Fence, groups = GROUPS_WORLD): void {
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    _c.set(x + cx * c + cz * s, y + cy, z - cx * s + cz * c);
    _h.set(hx, hy, hz);
    _q.setFromEuler(_e.set(0, yaw, 0));
    this.physics.addBox(_c, _h, _q, groups, fence);
  }

  /** A convex solid round `points` in the local frame of (x, z, yaw), y up from `y`: a roof, where a box to its ridge would leave air to stand on. */
  hull(x: number, z: number, yaw: number, y: number, points: readonly (readonly [number, number, number])[], groups = GROUPS_WORLD): void {
    const mid = [0, 1, 2].map((k) => {
      const v = points.map((p) => p[k]!);
      return (Math.min(...v) + Math.max(...v)) / 2;
    }) as [number, number, number];
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    _c.set(x + mid[0] * c + mid[2] * s, y + mid[1], z - mid[0] * s + mid[2] * c);
    _q.setFromEuler(_e.set(0, yaw, 0));
    this.physics.addHull(_c, new Float32Array(points.flatMap((p) => p.map((v, k) => v - mid[k]!))), _q, groups);
  }

  /**
   * The roof of a porch, for the camera's arm alone: nobody stands on it and a bullet goes through, but the lens stays
   * under it with whoever walks there (it went up through the shingles, and he was seen through a hole in them).
   * `wall` and `edge`: from x, to x, the top's height, at the wall (z = 0) and at the eaves (z = `out`).
   */
  awning(x: number, z: number, yaw: number, y: number, wall: readonly [number, number, number], edge: readonly [number, number, number], out: number): void {
    const at = ([a, b, top]: readonly [number, number, number], k: number) => [a, b].flatMap((u) => [[u, top, k], [u, top - 0.16, k]] as [number, number, number][]);
    this.hull(x, z, yaw, y, [...at(wall, 0), ...at(edge, out)], GROUPS_LENS);
  }

  /**
   * A solid of one section all along: `section` is its corners as [across, up],
   * and it runs from `from` to `to` along local z (a ridge that runs back from
   * the front), or with `side` along local x, across then being z.
   */
  prism(x: number, z: number, yaw: number, y: number, section: readonly (readonly [number, number])[], from: number, to: number, side = false): void {
    this.hull(x, z, yaw, y, [from, to].flatMap((k) => section.map(([a, up]) => (side ? ([k, up, a] as const) : ([a, up, k] as const)))));
  }

  /**
   * A box over the crown of an instance of kind `name` (put at x, y, z, turned
   * `yaw`, scaled `scale`) that only the camera's arm meets: the drifter and a
   * bullet go through the leaves, the eye stays out of them. It covers `k` of
   * the kind's drawn footprint (a ragged crown's outer sprays stick out past a
   * round one), from `y0` to `y1` of its height.
   */
  lens(name: string, x: number, y: number, z: number, yaw: number, scale: number, y0: number, y1: number, k = 1): void {
    const kind = this.kinds.get(name);
    if (!kind) return;
    if (!kind.box && !kind.geo.boundingBox) kind.geo.computeBoundingBox();
    const b = kind.box ?? kind.geo.boundingBox!;
    const ox = ((b.min.x + b.max.x) / 2) * scale;
    const oz = ((b.min.z + b.max.z) / 2) * scale;
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    const lo = y + y0 * b.max.y * scale;
    const hi = y + y1 * b.max.y * scale;
    _c.set(x + ox * c + oz * s, (lo + hi) / 2, z - ox * s + oz * c);
    _h.set(((b.max.x - b.min.x) / 2) * k * scale, (hi - lo) / 2, ((b.max.z - b.min.z) / 2) * k * scale);
    _q.setFromEuler(_e.set(0, yaw, 0));
    this.physics.addBox(_c, _h, _q, GROUPS_LENS);
  }

  /** A solid upright post / trunk. */
  post(x: number, y: number, z: number, radius: number, height: number): void {
    _c.set(x, y + height / 2, z);
    this.physics.addCylinder(_c, height / 2, radius, GROUPS_WORLD);
  }

  /**
   * Register an instanced kind (a plant, a rock). `sway`: 'leaf' | 'grass' (a low plant: it moves in a light wind) | 'stiff' | 'none'.
   * Each kind is one draw per `cell` square it stands in: a sparse kind takes a
   * wide square, a dense near one a narrow square so it leaves by small pieces.
   * A still one (no sway, casting, no distance) is modelled into the cells
   * instead; with `far`, a still one with a distance is too, as content not
   * drawn past it, named `source` in `?cost` (see `bakeStill`).
   *
   * `instancePieces` names a piece of the packs (props/packs.ts) to draw in place of what `build` models, where
   * the packs are here. `reach` is how far its first and its second level go, metres on the phone: a
   * cell is drawn at the level its nearest point calls for, and so is a far block, and the shadow is
   * cast by the shape drawn. `build` is run all the same: the kinds are modelled off one stream of chance.
   */
  kind(name: string, build: (m: MeshBuilder) => void, sway: 'leaf' | 'grass' | 'stiff' | 'none' = 'none', shadow = true, maxDist = 1e9, cell = CELL, o: { far?: boolean; source?: string; reach?: readonly [number, number] } = {}): void {
    const m = new MeshBuilder();
    build(m);
    const mat = sway === 'leaf' ? this.leafMat : sway === 'grass' ? this.grassMat : sway === 'stiff' ? this.stiffMat : this.propMat;
    const k: ScatterKind = { geo: m.geometry(), mat, shadow, maxDist, cell, cells: new Map(), far: o.far, source: o.source, reach: o.reach ?? [8, 30] };
    const piece = instancePieces.get(name);
    if (piece) {
      const def = PIECES.get(piece)!;
      // (known without the shapes, so a test keeps the camera out of the same crown the game draws)
      k.box = new THREE.Box3(new THREE.Vector3().fromArray(def.lo), new THREE.Vector3().fromArray(def.hi));
      const levels = def.levels.map((_, l) => shapeOf(piece, l, true));
      if (levels[0]) {
        k.levels = levels as THREE.BufferGeometry[];
        k.geo = levels[0];
        for (const g of k.levels) g.userData.near = k.geo; // (game/lens.ts knows a plant by its near shape)
        // the corners of its root, for the slope it stands on (`put`)
        const p = k.geo.attributes.position!;
        k.root = [];
        for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.1) k.root.push(p.getX(i), p.getY(i), p.getZ(i));
      }
    }
    this.kinds.set(name, k);
  }

  /**
   * Drop one instance of a registered kind. `tint` multiplies its colours: one
   * number, or red, green and blue. `tilt` leans it (and rolls it by 0.6 of
   * that, unless `roll` says otherwise).
   */
  put(name: string, x: number, y: number, z: number, yaw = 0, scale = 1, tint: number | readonly [number, number, number] = 1, sy = scale, tilt = 0, roll = tilt * 0.6): void {
    this.count++;
    const k = this.kinds.get(name);
    if (!k) throw new Error(`unknown scatter kind ${name}`);
    const key = cellKey(x, z, this.rockAt(x, y, z, this.ground.heightAt(x, z)), k.cell, y);
    let cell = k.cells.get(key);
    if (!cell) k.cells.set(key, (cell = { m: [], c: [] }));
    if (!Array.isArray(cell.m) || !Array.isArray(cell.c)) throw new Error('Cannot extend a finished batch');
    _m.compose(_c.set(x, y, z), _q.setFromEuler(_e.set(tilt, yaw, roll)), _s.set(scale, sy, scale));
    if (k.root?.length) {
      // on a slope its root may show on the low side: sunk until all of it is 8 cm under (the ground that is
      // drawn is up to 6 cm lower than `heightAt` says). Not one that hangs over an edge.
      let gap = -1;
      for (let i = 0; i < k.root.length; i += 3) {
        _h.fromArray(k.root, i).applyMatrix4(_m);
        gap = Math.max(gap, _h.y - this.ground.heightAt(_h.x, _h.z));
      }
      if (gap > -0.08 && gap < 0.7) _m.elements[13] -= gap + 0.08;
    }
    for (let i = 0; i < 16; i++) cell.m.push(_m.elements[i]!);
    if (typeof tint === 'number') cell.c.push(tint, tint, tint);
    else cell.c.push(tint[0], tint[1], tint[2]);
  }

  // ------------------------------------------------------------ painted signs
  /**
   * A painted board facing local +z, centred at (cx, cy, cz) in the frame the
   * builder `m` is currently in. All lettering is on one page (props/prints.ts).
   */
  sign(m: MeshBuilder, text: string, cx: number, cy: number, cz: number, w: number, h: number, style: SignStyle = {}): void {
    this.packs.prints.board(m, text, cx, cy, cz, w, h, style);
  }

  /** Every distinct board in the zone, for a check that its words fit it (signs.world.test.ts). */
  get boards(): readonly Board[] {
    return this.packs.prints.boards;
  }

  /**
   * Scatter that neither sways, fades nor stands back from the shadows (a
   * boulder, a barrel cactus) is the props' own material: model it into the
   * props' cell like any prop instead of a batch of its own. The same
   * triangles, tinted as the batch tinted them, one draw fewer per kind per cell.
   * One registered `far` that is not drawn past a distance (a guard's stone,
   * props/guards.ts) goes in as content not drawn past it (`far`): a batch of
   * 200 m was drawn whole, and cast whole, for any one stone in it in view.
   */
  private bakeStill(): void {
    for (const [, k] of this.kinds) {
      if (k.mat !== this.propMat || !k.shadow || (k.maxDist < 1e8 && !k.far)) continue;
      const far = k.maxDist < 1e8 ? k.maxDist : 0;
      const pos = k.geo.attributes.position!.array;
      const col = k.geo.attributes.color!.array;
      const grn = k.geo.attributes.grain?.array;
      const idx = k.geo.index!.array;
      const nv = pos.length / 3;
      for (const [key, cell] of k.cells) {
        const rock = key.endsWith(',r');
        for (let i = 0; i < cell.m.length / 16; i++) {
          _m.fromArray(cell.m, i * 16);
          let ck = cellKey(_m.elements[12], _m.elements[14], rock, CELL, _m.elements[13]);
          if (far && k.source && COST_APART) ck = `${k.source}|${ck}`;
          let m = this.cells.get(ck);
          if (!m) this.cells.set(ck, (m = new MeshBuilder()));
          const base = m.count;
          for (let v = 0; v < nv; v++) {
            _h.fromArray(pos, v * 3).applyMatrix4(_m);
            m.pos.push(_h.x, _h.y, _h.z);
            m.col.push(col[v * 4]! * cell.c[i * 3]!, col[v * 4 + 1]! * cell.c[i * 3 + 1]!, col[v * 4 + 2]! * cell.c[i * 3 + 2]!, col[v * 4 + 3]!);
            // the way its grain runs turns with the thing
            const gk = grn ? grn[v * 4 + 3]! : 0;
            if (grn && (grn[v * 4] || grn[v * 4 + 1] || grn[v * 4 + 2])) {
              _h.set(grn[v * 4]!, grn[v * 4 + 1]!, grn[v * 4 + 2]!).transformDirection(_m);
              m.grn.push(Math.round(_h.x * 127), Math.round(_h.y * 127), Math.round(_h.z * 127), gk);
            } else m.grn.push(0, 0, 0, gk);
          }
          const into = far ? this.band(ck, far) : m.idx;
          for (let j = 0; j < idx.length; j++) into.push(idx[j]! + base);
        }
      }
      k.cells.clear();
    }
  }

  /** The guards along the deadly drops (rails-data.ts): colliders only, the art lane dresses them. */
  guards(): void {
    for (const s of RAILS) {
      const left = UNBUILT.has(s.id) ? null : clearOfDecks(s);
      if (left) this.guard(left.a, left.b);
    }
  }

  /** The solid of one guard: stops a body, never the lens or a bullet. */
  guard(a: readonly number[], b: readonly number[]): void {
    const g = guardSolid(a, b);
    _c.set(...g.center);
    if (g.points) this.physics.addHull(_c, g.points, undefined, GROUPS_RAIL);
    else this.physics.addBox(_c, _h.set(...g.half), _q.set(...g.quat), GROUPS_RAIL);
  }

  /**
   * What stands in the open leaves the rock's cells. A thing is filed whole by the height it was placed at, and what is
   * modelled in the world's own coordinates is placed at height 0: the fence round the country, head frames, a stair
   * from a yard down into its mine. Filed as rock, it kept its cell, 250 m tall, in every view near it, and cast no
   * near shadow. So each triangle goes by where it lies itself. (Not in a cell with things that are taken away: those
   * are known by their place in it. Leaves that swing and parts that go over are known by their vertices: such a cell
   * gives up what stands in the open, and keeps every vertex where it is.)
   */
  private sortRock(): void {
    for (const [key, m] of [...this.cells]) {
      if (!key.endsWith(',r') || this.retire.spans(m)) continue;
      const leaves = this.hinges.spans(m);
      const source = key.slice(0, key.indexOf('|') + 1);
      const moved = new Map<MeshBuilder, Map<number, number>>();
      const carry = (n: MeshBuilder, v: number): number => {
        if (n === m) return v;
        let map = moved.get(n);
        if (!map) moved.set(n, (map = new Map()));
        let w = map.get(v);
        if (w === undefined) {
          map.set(v, (w = n.count));
          for (let k = 0; k < 3; k++) n.pos.push(m.pos[v * 3 + k]!);
          for (let k = 0; k < 4; k++) n.col.push(m.col[v * 4 + k]!);
          for (let k = 0; k < 4; k++) n.grn.push(m.grn[v * 4 + k] ?? 0);
        }
        return w;
      };
      const rest = leaves ? m : new MeshBuilder();
      const lists: [number, number[]][] = [[0, m.idx], ...(this.tails.get(key) ?? [])];
      const used = new Set<number>();
      for (const [far, idx] of lists) {
        const stay: number[] = [];
        for (let t = 0; t < idx.length; t += 3) {
          const [a, b, c] = [idx[t]!, idx[t + 1]!, idx[t + 2]!];
          const [x, y, z] = [0, 1, 2].map((k) => (m.pos[a * 3 + k]! + m.pos[b * 3 + k]! + m.pos[c * 3 + k]!) / 3) as [number, number, number];
          let to = stay;
          let n = rest;
          if (!leaves?.some((s) => a >= s.start && a < s.end) && !this.rockAt(x, y, z, this.ground.heightAt(x, z))) {
            const k = source + cellKey(x, z, false, CELL, y);
            const cell = this.cells.get(k);
            if (cell) n = cell;
            else this.cells.set(k, (n = new MeshBuilder()));
            to = far ? this.band(k, far) : n.idx;
          }
          to.push(carry(n, a), carry(n, b), carry(n, c));
        }
        if (far) this.tails.get(key)!.set(far, stay);
        else rest.idx = stay;
        if (leaves) for (const v of stay) used.add(v);
      }
      // (what has gone leaves its vertices behind: they go to one that is still drawn, or the cell would stay as tall)
      const [home] = used;
      if (home !== undefined) for (let v = 0; v < m.count; v++) if (!used.has(v)) for (let k = 0; k < 3; k++) m.pos[v * 3 + k] = m.pos[home * 3 + k]!;
      this.cells.set(key, rest);
    }
  }

  /** All the arithmetic that depends on the builders, before the render objects exist. */
  private *preparedCells() {
    for (const [key, m] of this.cells) {
      if (m.count === 0) continue;
      // what is not drawn far goes last, the band that reaches furthest first (blocks-logic.ts `Reach`)
      const bands: BoxBand[] = [];
      const small = bySize(m.pos, m.idx);
      m.idx.length = 0;
      for (const i of small.base) m.idx.push(i);
      const base = m.idx.length;
      for (const [far, l] of small.bands) {
        const into = this.band(key, far);
        for (const i of l) into.push(i);
      }
      const tails = this.tails.get(key);
      if (tails)
        for (const far of [...tails.keys()].sort((a, b) => b - a)) {
          const box = new THREE.Box3();
          for (const i of tails.get(far)!) {
            m.idx.push(i);
            box.expandByPoint(_h.set(m.pos[i * 3]!, m.pos[i * 3 + 1]!, m.pos[i * 3 + 2]!));
          }
          bands.push({ far, end: m.idx.length, box });
        }
      // the bounds of the rest, the sphere as three makes a geometry's (the box's centre, out to the
      // furthest point): a looser one would draw the cell where it was culled without the bands
      const box = new THREE.Box3();
      const at = (i: number) => _h.set(m.pos[m.idx[i]! * 3]!, m.pos[m.idx[i]! * 3 + 1]!, m.pos[m.idx[i]! * 3 + 2]!);
      for (let i = 0; i < base; i++) box.expandByPoint(at(i));
      const sphere = new THREE.Sphere(box.getCenter(new THREE.Vector3()), 0);
      for (let i = 0; i < base; i++) sphere.radius = Math.max(sphere.radius, sphere.center.distanceToSquared(at(i)));
      sphere.radius = Math.sqrt(sphere.radius);
      const reach = { base, bands, box, sphere };
      yield { key, shape: packGeometry(m.geometry()), reach, spans: this.retire.spans(m), leaves: this.hinges.spans(m) };
      this.cells.delete(key);
    }
    this.cells.clear();
    this.tails.clear();
    this.spans.clear();
  }

  prepare() {
    this.guards();
    this.bakeStill();
    this.sortRock();
    const cells = Array.from(this.preparedCells());
    const moving = Array.from(this.moving, ([name, m]) => ({ name, shape: m.count ? packGeometry(m.geometry()) : null }));
    this.moving.clear();
    const inner = this.inner.splice(0).map(({ name, m, sight, cast, when }) => ({
      name, sight, when, shape: packGeometry(m.geometry()),
      shadow: cast.count ? { pos: new Float32Array(cast.pos), index: new Uint32Array(cast.idx) } : null,
    }));
    return { cells, moving, inner };
  }

  /** The worker sends no materials, only which of the four a batch uses. */
  batches() {
    return Array.from(this.kinds, ([name, k]) => ({
      name, shadow: k.shadow, maxDist: k.maxDist, cell: k.cell, reach: k.reach,
      material: k.mat === this.grassMat ? 'grassMat' : k.mat === this.stiffMat ? 'stiffMat' : k.mat === this.leafMat ? 'leafMat' : 'propMat',
      shapes: (k.levels ?? [k.geo]).map(packGeometry),
      instances: Array.from(k.cells, ([key, c]) => ({ key, m: new Float32Array(c.m), c: new Float32Array(c.c) })),
    } as const));
  }

  installBatches(batches: ReturnType<Dresser['batches']>): void {
    for (const { name, shadow, maxDist, cell, reach, material, shapes, instances } of batches) {
      const levels = shapes.map(unpackGeometry);
      const geo = levels[0]!;
      const k: ScatterKind = { shadow, maxDist, cell, reach, mat: this[material], geo, cells: new Map() };
      if (levels.length > 1) {
        k.levels = levels;
        for (const g of levels) g.userData.near = geo;
      }
      for (const { key, m, c } of instances) k.cells.set(key, { m, c });
      this.kinds.set(name, k);
    }
  }

  /** Build everything into meshes on the render thread. */
  finish(data = this.prepare()): THREE.Group {
    let tris = 0;
    const blocks = this.blocks;
    for (const { key, shape, reach: raw, spans, leaves } of data.cells) {
      const reach = unpackReach(raw);
      const base = reach.base;
      const mesh = new THREE.Mesh(unpackGeometry(shape), this.propMat);
      this.retire.bindSpans(spans, mesh);
      this.hinges.bindSpans(leaves, mesh);
      const rock = key.endsWith(',r');
      const when = Dresser.whenOf(key);
      const source = !when && key.includes('|') ? key.slice(0, key.indexOf('|')) : null;
      Object.assign(mesh.userData, { rock, near: base }); // (ours: what the room doesn't draw from afar, for src/convert.ts)
      mesh.userData.cost = source ?? 'props';
      castsStatic(mesh, mesh.geometry.boundingSphere!);
      if (rock) castsFarOnly(mesh);
      const p = piece(mesh, mesh.geometry.boundingBox!, rock ? undefined : reach);
      // a cell of nothing but what is not drawn far (stones on a bare butte top) is a far block of
      // its own kind: in with the rest, it would make a lone cell's block one to draw whole
      if (rock) blocks.alone(p);
      else blocks.add(source ? `cell:${source}` : when ? key.slice(0, key.indexOf('|')) : base ? 'cell' : 'cell far', p);
      this.watch(mesh, p, mesh.geometry.boundingSphere!, mesh.geometry.boundingBox!, Infinity, rock, when);
      stands(mesh);
      this.group.add(mesh);
      tris += shape.indices.length / 3;
    }
    for (const { name, shape } of data.moving) {
      if (!shape) continue;
      const mesh = new THREE.Mesh(unpackGeometry(shape), this.propMat);
      mesh.name = name;
      this.group.add(mesh);
      this.movers.set(name, mesh);
      tris += shape.indices.length / 3;
    }
    for (const { name, sight, when, shape, shadow } of data.inner) {
      const mesh = new THREE.Mesh(unpackGeometry(shape), this.propMat);
      mesh.name = name;
      mesh.userData.sight = sight; // (ours)
      mesh.userData.cost = 'rooms';
      if (shadow) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(shadow.pos, 3));
        g.setIndex(new THREE.BufferAttribute(shadow.index, 1));
        g.computeBoundingSphere();
        g.computeBoundingBox();
        const proxy = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
        proxy.name = name + ' cast';
        proxy.userData.cost = 'rooms';
        castsDynamic(proxy);
        proxy.layers.disable(0);
        mesh.add(proxy); // same sight cut as the room
        tris += shadow.index.length / 3;
      } else castsDynamic(mesh);
      this.watch(mesh, null, mesh.geometry.boundingSphere!, mesh.geometry.boundingBox!, sight, false, when);
      this.group.add(mesh);
      tris += shape.indices.length / 3;
    }
    for (const [name, k] of this.kinds) {
      for (const [key, cell] of k.cells) {
        const n = cell.m.length / 16;
        const im = new THREE.InstancedMesh(k.geo, k.mat, n);
        im.instanceMatrix.array.set(cell.m);
        for (let i = 0; i < n; i++) im.setColorAt(i, _col.setRGB(cell.c[i * 3]!, cell.c[i * 3 + 1]!, cell.c[i * 3 + 2]!));
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        im.computeBoundingBox();
        im.userData.past = k.maxDist; // (ours)
        im.userData.cost = `kind:${name}`;
        const rock = key.endsWith(',r');
        if (k.shadow) castsStatic(im, im.boundingSphere!);
        if (k.shadow && rock) castsFarOnly(im);
        const p = piece(im, im.boundingBox!);
        if (rock) blocks.alone(p);
        else blocks.add(`kind:${name}`, p);
        this.watch(im, p, im.boundingSphere!, im.boundingBox!, k.maxDist < 1e8 ? k.maxDist : Infinity, rock);
        if (k.levels) this.stepped.push({ o: im, box: im.boundingBox!, k });
        stands(im);
        this.group.add(im);
        tris += (k.geo.index!.count / 3) * n;
      }
      k.cells.clear();
    }
    // far blocks: a block of cells, or of one kind's batches, drawn as one when all of it is far
    const casts = (o: THREE.Object3D) => castsStatic(o, (o as THREE.InstancedMesh).boundingSphere ?? (o as THREE.Mesh).geometry.boundingSphere!);
    for (const whole of blocks.build((group) =>
      group === 'cell' || group === 'cell far'
        ? { type: 'mesh', made: casts, share: group === 'cell' ? 'cells' : undefined }
        : group.startsWith('@')
          ? { type: 'mesh', made: casts, share: 'cells' }
        : group.startsWith('cell:')
          ? { type: 'mesh', made: (o) => (casts(o), (o.userData.source = group.slice(5))) }
          : { type: 'instanced', made: this.kinds.get(group.slice(5))!.shadow ? casts : undefined, shapes: this.kinds.get(group.slice(5))!.levels },
    )) {
      const geo = (whole as THREE.Mesh).geometry;
      whole.userData.cost = whole.userData.source ?? 'props';
      for (const [name, k] of this.kinds) {
        if (k.geo !== geo) continue;
        whole.userData.cost = `kind:${name}`;
        // (a block is drawn whole only when the nearest edge of it is this far off)
        if (k.levels) (whole as THREE.Mesh).geometry = levelAt(k, whole.userData.block as number, this.packs.reach);
      }
      stands(whole);
      this.group.add(whole);
    }
    this.group.add(this.packs.build());
    this.tris = tris;
    holdsStanding(this.group);
    return this.group;
  }
  tris = 0;
  count = 0;
  private watched: Watched[] = [];
  /** The cells of the made kinds, whose shape goes by how near they are. */
  private stepped: { o: THREE.InstancedMesh; box: THREE.Box3; k: ScatterKind }[] = [];
  /** The far blocks of the cells and the scatter (blocks.ts). */
  readonly blocks = new Blocks();

  /**
   * Note a built cell for the cull. (A cell in the rock casts no near shadow,
   * above: nothing ever reads it, cull-logic.ts. The far, static map keeps it.)
   */
  private watch(o: THREE.Object3D, p: Piece | null, s: THREE.Sphere, b: THREE.Box3, d: number, rock: boolean, when: When | null = null): void {
    if (rock) o.userData.deep = true; // (render/letgo.ts gives its graphics memory back)
    const mesa = !rock && b.min.y >= MESA_TOP;
    if (d === Infinity && !rock && !mesa && !when) return;
    this.watched.push({ o, p, c: s.center.clone(), r: s.radius, d, rock, when, mesa, minY: b.min.y });
  }

  /**
   * Hide what the camera cannot be seeing: small clutter too far to read,
   * the mines from afar, the mesa tops from deep in the rock. Distance and
   * rock hide a cell outright (it casts nothing the picture needs then); a
   * mesa top only leaves the camera's own layer, so it still casts.
   */
  /** A place has come to another stage: what is not there any more is out of the picture, and out of the camera's way, from now and not from the next cull. */
  restage(): void {
    for (const f of this.watched) {
      if (!f.when) continue;
      const there = this.now(f.when);
      if (f.p) f.p.want = there;
      f.o.visible = there;
    }
    this.packs.restage();
    // (the list itself is what the smoke and the sound of them go by: vfx.ts, audiobridge.ts)
    for (const { at, when } of this.stagedFires) {
      const i = this.fires.indexOf(at);
      if (this.now(when)) { if (i < 0) this.fires.push(at); } else if (i >= 0) this.fires.splice(i, 1);
    }
    this.askAgain = 0;
  }

  private askAgain = 0;
  private readonly asked = new THREE.Vector3(Infinity, 0, 0);

  cull(cam: THREE.Vector3): void {
    // (on a phone when the lens has gone a step, or a moment has gone by)
    if (tier.cullEvery) {
      const now = performance.now();
      if (now < this.askAgain && this.asked.distanceToSquared(cam) < tier.cullStep ** 2) return;
      this.askAgain = now + tier.cullEvery * 1000;
      this.asked.copy(cam);
    }
    const sky = this.ground.skyAt ? this.ground.skyAt(cam.x, cam.y, cam.z) : 1;
    // (asked again once the camera has gone half a step, and now and then: every distance here is tens of metres)
    if (this.culledAt.distanceToSquared(cam) > 0.16 || sky !== this.culledSky || ++this.culledFor > 20) {
      this.culledAt.copy(cam);
      this.culledSky = sky;
      this.culledFor = 0;
      this.want(cam, sky);
    }
    this.packs.update(cam, sky);
    // then each block is shown whole or by its pieces, as they want
    this.blocks.update(cam);
  }
  private readonly culledAt = new THREE.Vector3(Infinity, 0, 0);
  private culledSky = -1;
  private culledFor = 0;

  private want(cam: THREE.Vector3, sky: number): void {
    for (const f of this.watched) {
      const dist = f.c.distanceTo(cam);
      const want = (!f.when || this.now(f.when)) && dist - f.r < f.d && (!f.rock || rockSeen(dist, f.r));
      const sees = !f.mesa || !mesaHidden(f.minY, cam.y, sky);
      if (f.p) {
        f.p.want = want;
        f.p.sees = sees;
      } else {
        f.o.visible = want;
        // (a room lies in the shade of its house: what it casts is seen from inside it, or at its door)
        if (f.d < Infinity && f.o.userData.cost === 'rooms') casting(f.o, dist - f.r < ROOM_CASTS);
      }
    }
    for (const { o, box, k } of this.stepped) {
      const g = levelAt(k, box.distanceToPoint(cam), this.packs.reach);
      if (o.geometry !== g) o.geometry = g;
    }
  }
}

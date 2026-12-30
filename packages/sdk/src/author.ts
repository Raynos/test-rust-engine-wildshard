// What a zone's code sees. It only records; lower.ts reads it all afterwards.
import {
  Color, Euler, Group, InstancedMesh, Matrix4, Mesh, Object3D, PlaneGeometry, PointLight, Quaternion, Scene, SpotLight, Vector3,
  BufferAttribute, type BufferGeometry, type ColorRepresentation, type Material, type DirectionalLight,
} from 'three';
import { linear } from './colour.ts';
import type { LooseOptions, LooseRule } from './loose.ts';
import { Water } from './water.ts';
import { Traits, type HeroOptions, type LookOptions, type MenuOptions, type Needed } from './traits.ts';
import { isKnownMount, MOUNTS, Winds, type MountName, type MountPlace, type OwnMount } from './winds.ts';
import { ZoneError } from './errors.ts';
import type { Grade } from './grade.ts';
import type { Motion, Point } from './movers.ts';
import type { Box, Cliffs, Far, Gate, Kind, Ride, SunOffset, Vec3 } from './pack.ts';
import { Noise, Random } from './random.ts';
import { cutGrid, layGround, Road, withRoads, type RoadOptions } from './road.ts';
import { LiveValue, type SurfaceMaterial } from './shader.ts';

// ---- Marks an author puts on three.js objects ----

export interface SolidOptions {
  /** 'mesh' uses the drawn triangles, 'box' the box round them, and 'none' lets people through. */
  shape?: 'mesh' | 'box' | 'none';
  /** What it is made of, for footsteps and grip: 'stone', 'wood', 'ice' and so on. */
  surface?: string;
  /** The cook makes solid what is drawn, not this shape. With `always` this very shape holds people, whatever is drawn there: for a bridge of light, or a floor of a stuff that is soft elsewhere. */
  always?: boolean;
  /** This very shape holds whoever is on foot, and nobody else: no flyer, no glider, no boat, no camera. Only from its front: from behind it lets them in. For what stands unseen over a rail at a deadly drop. */
  onFoot?: boolean;
}
export interface Pulse { /** Seconds for one beat. */ period: number; /** The dimmest it gets, 0 to 1. */ min: number }
export interface Marks { solid?: Required<SolidOptions> | false; kind?: Kind; far?: Far; leaving?: Leaving; shade?: boolean; casts?: boolean; takes?: boolean; strands?: true; undergrowth?: true; motion?: Motion; pulse?: Pulse; live?: LiveValue }
const MARKS = new WeakMap<Object3D, Marks>();
export const marksOf = (o: Object3D): Marks => MARKS.get(o) ?? {};
/** Where it leaves, or from where it stands in, if `far` was told: for a zone's own step that gives things a stand-in. */
export const leavingOf = (o: Object3D): Readonly<Leaving> | undefined => marksOf(o).leaving;
const mark = <T extends Object3D>(o: T, more: Marks): T => { MARKS.set(o, { ...MARKS.get(o), ...more }); return o; };

/** People can stand on it and bump into it. On a group, it covers everything inside. Hidden objects can be solid too. With `false` they go through it, however whole it looks: the lower end of a sea, a curtain of water. */
export function solid<T extends Object3D>(object: T, options: SolidOptions | false = {}): T {
  if (options === false) return mark(object, { solid: false });
  return mark(object, { solid: { shape: options.shape ?? 'mesh', surface: options.surface ?? 'default', always: options.always ?? options.onFoot ?? false, onFoot: options.onFoot ?? false } });
}
/** Says what something is, so far copies can thin out: small copies on the ground can give their colour to it as they go. */
export const kind = <T extends Object3D>(object: T, is: Kind): T => mark(object, { kind: is });
/** Long thin strands that hang, with leaves or beads on them. Where many stand and get simpler far away, the beads go and the strands stay whole. Only for a `kind` of 'plant'. */
export const strands = <T extends Object3D>(object: T): T => mark(object, { strands: true });
/** Small plants that stand one by one in a crowd: 500 copies or more, 2 m tall at most. They cover one another, so from 62 m on they get simpler, as those of a field do.
 *  What is of `kind` 'plant' gets that anyway. This is for the others, and changes nothing else about them. */
export const undergrowth = <T extends Object3D>(object: T): T => mark(object, { undergrowth: true });
/** How it looks from afar: 'auto' simplifies it, 'none' drops it, 'card' uses flat pictures. 'keep' excludes a copy from thinning by size.
 *  With 'none' it is gone by 80 to 500 m, by its size, unless `leaving` says where. */
export function far<T extends Object3D>(object: T, how: Far, leaving?: Leaving): T {
  if (leaving) {
    const { gone, thin, loads, starts, indoors, shares, from, rounder } = leaving, who = object.name || object.type;
    if (rounder !== undefined && (gone === undefined || ![2, 4, 8].includes(rounder))) throw new ZoneError(who, `rounder is ${rounder}${gone === undefined ? ' without gone' : ''}`, 'give gone, and 2, 4 or 8');
    if (starts !== undefined) {
      if (how === 'none' || Object.entries(leaving).some(([k, v]) => k !== 'starts' && v !== undefined)) throw new ZoneError(who, 'it is told where it starts, and leaves too', "what starts takes the place of something else and stays: far(object, 'auto', { starts: ... })");
      if (!(starts > 0 && starts <= 500)) throw new ZoneError(who, `starts is ${starts}`, 'give the metres at which the thing begins to thin out that it stands in for, 500 at most');
    } else if (how !== 'none') throw new ZoneError(who, `far is '${how}', but it is told where to leave`, "use far(object, 'none', { gone: ... })");
    if (gone === undefined && thin !== undefined) throw new ZoneError(who, 'thin is given without gone', 'give both');
    if (gone !== undefined && !(gone > 0 && Number.isFinite(gone))) throw new ZoneError(who, `gone is ${gone}`, 'give the metres by which it is gone');
    if (thin !== undefined && !(thin >= 0 && thin <= gone! * 0.8)) throw new ZoneError(who, `thin is ${thin} with gone at ${gone}`, 'let it start to thin at 0.8 of gone or nearer, or its leaving shows');
    if (loads !== undefined && !(gone !== undefined && loads >= gone && Number.isFinite(loads))) throw new ZoneError(who, `loads is ${loads} with gone at ${gone}`, 'give both, and let it load at least as far as it is drawn');
    if (indoors !== undefined && !indoors.trim()) throw new ZoneError(who, 'indoors is empty', 'say why nobody can miss it');
    if (shares !== undefined && !shares.trim()) throw new ZoneError(who, 'shares is empty', 'say what goes all at once');
    if (shares !== undefined && from) throw new ZoneError(who, 'it shares its origin and is also given one of its own', 'leave one of the two out');
  }
  return mark(object, { far: how, leaving });
}
/** Whether it throws shade on the rest of its space. It is lit either way. Turn it off for sheets that light comes through and that must still be solid: a sea seen from below, a cloud sheet, glass. */
export const throwsShade = <T extends Object3D>(object: T, does: boolean): T => mark(object, { shade: does });
/** Whether it throws a shadow in the sun, as a three.js mesh does whose `castShadow` is true. With false the sun shines through it, in the light the cook bakes and in the page's moving shadows; the sky's
 *  soft light stays as it is. `throwsShade` is about the bake alone, for shapes that stand in for others. Only say so where the room does: `castShadow` is false on every new Mesh, so the SDK never
 *  reads it by itself. */
export const castsShadow = <T extends Object3D>(object: T, does: boolean): T => mark(object, { casts: does });
/** Whether other things, and its own parts, throw the sun's shade on it. With false it gets the whole sun wherever it stands, as a three.js mesh does whose `receiveShadow` is false; the
 *  sky's soft light stays as it is. Only say so where the room does: `receiveShadow` is false on every new Mesh, so the SDK never reads it by itself. */
export const takesShade = <T extends Object3D>(object: T, does: boolean): T => mark(object, { takes: does });
/** Makes a point or spot light waver. */
export function pulse<T extends PointLight | SpotLight>(light: T, how: Pulse): T { mark(light as Object3D, { pulse: how }); return light; }

// ---- Options ----

/** Where something that is only drawn near by leaves. Without `thin` it starts to thin out at 0.35 of `gone`. */
export interface Leaving { /** Metres by which it is gone. Without it, 80 to 500 m by its size. */ gone?: number; /** Metres where it starts to thin out: 0.8 of `gone` at most. */ thin?: number;
  /** Metres up to which it is loaded at full detail; `gone` if left out. Lower detail loads less far, about a third of it on small phones, and what isn't loaded isn't drawn. So give more than `gone` where it should
   *  still be drawn that far on those. It costs memory and loading, no drawing. */ loads?: number;
  /** Not for what leaves, but for a plain shape that stands in for it from afar, at the very same places: `far(shape, 'auto', { starts: 95 })`. Nearer than so many metres it isn't drawn, and over the last 5 it grows out of its axis.
   *  Give the metres at which the other begins to thin out, `thin`, or up to a tenth less. Where the other isn't there after all, it is drawn at any distance. */ starts?: number;
  /** Why it may go while someone could still stand at it, as in 'one room, seen only from inside'. Without this `wshard check` calls it a fault. */ indoors?: string;
  /** The engine measures from its origin. This moves the origin into the middle of its shape; the shape stays where it is. Not for what has a stand-in or a partner at the same place, such as a trunk and its crown: those have to share one. */ from?: 'own middle';
  /** What goes all at once, because its parts share one origin on purpose, as in 'the tiles of the Deep'. The check then measures all of them as one: none may go while someone is inside any other. */ shares?: string;
  /** Its coarser shapes come so many times later. An outline may be off by 1.7 pixels, and that is seen on what is round and bright before the dark, such as a paper lantern. For small shapes only: each copy costs its finest triangles for so much longer. */ rounder?: 2 | 4 | 8 }

/** The offset as the pack has it: nothing at all under a centimetre, so such a sun stays as it was. */
export function sunOffset(who: string, offset: SunOffset | undefined): { offset?: SunOffset } {
  if (!offset) return {};
  const { normal, along } = offset;
  for (const v of [normal, along]) if (!(v >= 0 && v <= 5)) throw new ZoneError(who, `its shadow offset is ${normal} m along the normal and ${along} m towards the sun`, 'give both in metres, 0 to 5: normalBias, and -bias times the depth of the shadow camera');
  return normal < .01 && along < .01 ? {} : { offset: { normal, along } };
}
/** The offset of a three.js light: its own numbers, if it casts shadow. */
export function offsetOfLight(who: string, light: DirectionalLight): { offset?: SunOffset } {
  if (!light.castShadow) return {};
  const { bias, normalBias, camera } = light.shadow;
  return sunOffset(who, { normal: Math.max(0, normalBias), along: Math.max(0, -bias * (camera.far - camera.near)) });
}
export interface SunOptions {
  /** Degrees clockwise from north (-z), and up from the horizon. */
  azimuth?: number; elevation?: number;
  /** Or simply the way towards the sun. */
  towards?: Point;
  colour?: ColorRepresentation; intensity?: number;
  /**
   * Where the room looks for this sun's shade, in metres from the surface. What stands nearer than that throws none on it, such as a batten on its own roof.
   * `normal` is the `shadow.normalBias` of the room's light. `along` is its `-shadow.bias * (shadow.camera.far - shadow.camera.near)`. Both 0 to 5.
   * The SDK reads them by itself only when the sun is a DirectionalLight in the scene that casts shadow.
   */
  offset?: SunOffset;
}
export interface SkyOptions { zenith: ColorRepresentation; horizon: ColorRepresentation; ground: ColorRepresentation; /** A surface() that paints the sky: `p.nrm` is the way you look, and it returns finished light. */ shader?: SurfaceMaterial }
export interface FogOptions { colour: ColorRepresentation; /** As FogExp2. */ density?: number; /** Metres of clear air first. */ start?: number; /** Instead of density: where it is almost solid. */ end?: number;
  /** Haze that lies low: this thick at y 0, and thinner by e with every `height` metres up. */ low?: { density: number; height: number };
  /** The haze never hides more than this share, 0 to 1, so far lights still show. */ most?: number;
  /** Its colour towards the sun. The higher the power, the closer round the sun: at 8 half of it is left 24 degrees away. */ sun?: { colour: ColorRepresentation; power: number };
  /** How high the haze stands, in metres over y 0. Without it, it ends with the zone's highest thing, and whoever flies above that sees
   *  through less of it. */ height?: number;
  /** For a night that nothing bright shall look into: this share of the haze, 0 to 1, also lies on all that stands past the zone's border,
   *  seen from inside. At 1, whatever is far enough off goes over into the sky behind it. */ beyond?: number;
  /**
   * Lies only over what is painted, as all solid things are in Low graphics: 1 - exp(-density x metres). For a space whose own shaders lay a
   * veil of their own, such as water: without it the sand of a sea is as dry as a beach. Not together with `sun`.
   */
  veil?: { colour: ColorRepresentation; density: number };
}
export interface LightOptions {
  at: Point; colour?: ColorRepresentation; /** Candela, as in three.js. */ intensity?: number; /** Metres it reaches. */ range: number;
  /** Half angles in degrees; it shines towards `to`. */
  cone?: { to: Point; outer: number; inner?: number };
  pulse?: Pulse; /** A live value that multiplies its brightness. */ live?: LiveValue; name?: string;
}
export interface GroundOptions {
  material: Material; /** Metres across; 500 fills the zone. */ size?: number; /** Metres between points. */ step?: number; centre?: readonly [number, number];
  colour?: (x: number, z: number, y: number) => ColorRepresentation | readonly number[]; surface?: string; name?: string;
}
export interface Placement { position: Vector3; rotation: Euler; quaternion: Quaternion; scale: Vector3; /** Multiplies its colour. */ tint: Color; /** Free for a shader, or opacity. */ alpha: number }
export interface ScatterOptions { kind?: Kind; far?: Far; solid?: SolidOptions }
export interface SpaceOptions { /** Its bounds; worked out from its contents if left out. */ box?: Box; exposure?: number; halo?: ColorRepresentation; /** Bloom: how strongly light brighter than white glows, 0 to 1. */ glow?: number; /** The last colour step. */ grade?: Grade; /** See `Space.mist`. */ mist?: readonly [metres: number, share: number]; /** See `Space.faceLight`. */ faceLight?: boolean }
export type OpeningOptions = { from: string; to: string } & ({ quad: readonly Point[] } | { at: Point; size: readonly [number, number]; /** Radians, as rotation.y. */ facing?: number });
export interface RideOptions {
  /** How it is ridden, which the engine knows. A `'board'` only lies there to look at: whoever has one brings it along. */
  kind: Ride['kind']; at: Point; facing?: number;
  /** What it looks like, built round its own origin and looking to -z. */
  craft: Object3D;
}
export interface RouteOptions { from: Gate; to: Gate; width: number; points: readonly Point[] }

export interface FieldOptions {
  /** False if the room's plants throw no shadow, see `castsShadow`. */
  casts?: boolean;
  /** How thick it grows at each place, 0 to 1. */
  density: (x: number, z: number, y: number) => number;
  /** Plants on a square metre where density is 1. */
  perM2: number;
  /** The smallest and biggest scale of a plant. A shape one metre tall makes these metres. */
  size: readonly [number, number];
  /** Where in `size` the plants are, 0 to 1. Left to chance without it. */
  tall?: (x: number, z: number, y: number) => number;
  /** Multiplies the plant's colour. */
  tint?: (x: number, z: number, y: number) => ColorRepresentation | readonly number[];
  /** The land it stands on; the ground() of this space if left out. */
  height?: (x: number, z: number) => number;
  /** Metres between samples of the map. */
  step?: number;
  /** The piece of land to look at; the empty parts are cut away anyway. */
  area?: { centre: readonly [number, number]; size: readonly [number, number] };
  /** 1 grows straight up, 0 at right angles to the slope. */
  upright?: number;
  /** Metres at which the last plant is gone. */
  reach: number;
  // The rest is written into `name.traits`, so a zone needn't be cooked again for it.
  /** Metres up to which all plants stand, before they thin out towards `reach`: an eighth of it, if left out. Where a graphics card has little room, as on
   *  phones, it is always that, unless `onPhones` says otherwise. */
  whole?: number;
  /** These on phones and on computers whose graphics card has as little room, where every kind of plant costs its search, however few stand: `reach`, up to the field's own, and with 0 it isn't there at all;
   *  `whole`, an eighth of that reach if left out. Low graphics keep a third of `whole`. And `shapes`, all of them if left out, whatever `shapes` below says: the finer ones cost, so
   *  look at a real phone's pictures a second before you set it. */
  onPhones?: { reach?: number; whole?: number; shapes?: number };
  /** The cook makes coarser and coarser shapes of a plant for further off. This many of them, with the finest, still look like the whole plant, and no others are drawn. All, if left out. */
  shapes?: number;
  /** What the painted look of the plant, all that is known of it far off, loses of its light where no sun comes, 0 to 1: `sunny` for red, green and blue on what looks at the sun,
   *  and `turned` for the part of that which is lost on what looks away from it. Left out, a far plant is as bright in shade as in the sun. */
  inShade?: { sunny: readonly [number, number, number]; turned: number };
}

export const triple = (p: Point): Vec3 => ('isVector3' in p ? [p.x, p.y, p.z] : [p[0], p[1], p[2]]);
/** A place that the author gives. Refused here, where the zone's own line is still known: the pack would only say that somewhere there is one. */
const place = (who: string, p: Point): Vec3 => {
  const all = triple(p); if (!all.every(Number.isFinite)) throw new ZoneError(who, `[${all.join(', ')}] is not three ordinary numbers`, 'look at what is worked out in the line below: often something divided by 0, or a name that has no value');
  return all;
};
export const share = (who: string, name: string, v: number): number => {
  if (!(v >= 0 && v <= 1)) throw new ZoneError(who, `${name} is ${v}`, 'give a number from 0 to 1');
  return v;
};
const number = (who: string, name: string, v: number): number => {
  if (!Number.isFinite(v)) throw new ZoneError(who, `${name} is ${v}`, 'give an ordinary number');
  return v;
};

// ---- A space: a place with its own light ----

export class Space {
  readonly name: string;
  /** An ordinary three.js scene. Add anything to it; `part` only keeps things tidy. */
  readonly scene = new Scene();
  readonly options: SpaceOptions;
  sunOptions: { dir: Vec3; color: Vec3; offset?: SunOffset } | null | undefined;
  skyOptions: SkyOptions | undefined;
  fogOptions: FogOptions | undefined;
  ambientExtra: { up: Vec3; down: Vec3 } | undefined;
  readonly roads: Road[] = [];
  readonly fields: { name: string; shapes: Mesh[]; options: FieldOptions; height: (x: number, z: number) => number }[] = [];
  #land: ((x: number, z: number) => number) | null = null;
  constructor(name: string, options: SpaceOptions) { this.name = name; this.options = { ...options }; }

  /** A named piece of the zone. Reports list size and cost by part. */
  part(name: string, build?: (part: Group) => void): Group {
    const group = new Group();
    group.name = name;
    build?.(group);
    this.scene.add(group);
    return group;
  }
  add(...objects: Object3D[]): void { this.scene.add(...objects); }

  /** A road along a line. Lay roads before ground(): the ground then follows their height and is cut to their edges. */
  road(name: string, options: RoadOptions): Road {
    if (this.#land) throw new ZoneError(`road '${name}'`, 'the ground was made before it', 'call road() before ground()');
    if (this.roads.length === 16) throw new ZoneError(`road '${name}'`, 'a space holds 16 roads', 'join some of them into one line');
    const road = new Road(name, options);
    this.roads.push(road);
    return road;
  }
  /** The height of the ground, roads included. */
  heightAt(x: number, z: number): number {
    if (!this.#land) throw new ZoneError(this.name, 'heightAt was asked before there is a ground', 'call ground() first');
    return this.#land(x, z);
  }
  /** Grass, crops, flowers: too many plants to place one by one. The engine grows them from this map. Up to four shapes, 1 plant each. */
  field(name: string, shapes: Mesh | readonly Mesh[], options: FieldOptions): void {
    const list = Array.isArray(shapes) ? [...shapes as Mesh[]] : [shapes as Mesh], who = `field '${name}'`;
    if (list.length < 1 || list.length > 4) throw new ZoneError(who, `it has ${list.length} shapes`, 'give one to four');
    if (list.some((m) => m.material !== list[0].material)) throw new ZoneError(who, 'its shapes have different materials', 'give them all the same one');
    for (const [what, v] of [['perM2', options.perM2], ['reach', options.reach], ['size', options.size[0]], ['size', options.size[1]]] as const) if (!(v > 0)) throw new ZoneError(who, `its ${what} is ${v}`, 'give a number above zero');
    if (this.fields.some((f) => f.name === name)) throw new ZoneError(who, 'there is already one with this name', 'choose another');
    this.fields.push({ name, shapes: list, options, height: options.height ?? ((x, z) => this.heightAt(x, z)) });
  }

  /** Solid ground from a height for each place. It has soft normals and UVs in metres. Roads laid before it are part of it. */
  ground(natural: (x: number, z: number) => number, options: GroundOptions): Mesh {
    const { size = 500, step = 2, centre = [0, 0], name = 'ground' } = options, cells = Math.max(1, Math.round(size / step));
    const height = withRoads(natural, this.roads);
    this.#land = height;
    if (this.roads.length) {
      let first: Mesh | undefined;
      for (const piece of layGround(name, cutGrid(size, cells, centre, this.roads), this.roads, { height, step: size / cells, material: options.material, surface: options.surface ?? 'ground', ...(options.colour ? { colour: options.colour } : {}) })) {
        const mesh = new Mesh(piece.geometry, piece.material);
        mesh.name = piece.name;
        this.scene.add(solid(mesh, { surface: piece.surface }));
        if (piece.name === name) first = mesh;
      }
      return first!;
    }
    const geometry: BufferGeometry = new PlaneGeometry(size, size, cells, cells).rotateX(-Math.PI / 2).translate(centre[0], 0, centre[1]);
    const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal'), uv = geometry.getAttribute('uv'), h = size / cells;
    const colours = options.colour ? new Float32Array(p.count * 3) : null, normal = new Vector3();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = height(x, z);
      if (!Number.isFinite(y)) throw new ZoneError(name, `its height at x ${x}, z ${z} is ${y}`, 'return an ordinary number for every place');
      p.setY(i, y);
      normal.set(height(x - h, z) - height(x + h, z), 2 * h, height(x, z - h) - height(x, z + h)).normalize();
      n.setXYZ(i, normal.x, normal.y, normal.z);
      uv.setXY(i, x, z);
      if (colours) { const c = options.colour!(x, z, y); colours.set(Array.isArray(c) ? c : linear(c as ColorRepresentation), i * 3); }
    }
    if (colours) geometry.setAttribute('color', new BufferAttribute(colours, 3));
    const mesh = new Mesh(geometry, options.material);
    mesh.name = name;
    this.scene.add(solid(mesh, { surface: options.surface ?? 'ground' }));
    return mesh;
  }

  /** Many copies of one thing. `place` puts each copy; return false to skip one. The shape is stored once. What `far`, `kind` and the rest say of its parts holds, unless `options` say otherwise. */
  scatter(name: string, thing: Object3D, count: number, place: (at: Placement, i: number) => boolean | void, options: ScatterOptions = {}): Group {
    const group = new Group(), at = new Object3D(), matrices: Matrix4[] = [], tints: number[] = [];
    group.name = name;
    let tinted = false;
    for (let i = 0; i < count; i++) {
      at.position.set(0, 0, 0); at.rotation.set(0, 0, 0); at.scale.set(1, 1, 1);
      const spot: Placement = { position: at.position, rotation: at.rotation, quaternion: at.quaternion, scale: at.scale, tint: new Color(1, 1, 1), alpha: 1 };
      if (place(spot, i) === false) continue;
      at.updateMatrix();
      matrices.push(at.matrix.clone());
      const t = [spot.tint.r, spot.tint.g, spot.tint.b, spot.alpha];
      tints.push(...t); tinted ||= t.some((v) => v !== 1);
    }
    thing.updateMatrixWorld(true);
    const root = thing.matrix.clone().multiply(new Matrix4().copy(thing.matrixWorld).invert());     // `thing` may sit under a parent
    thing.traverseVisible((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      if ((o as InstancedMesh).isInstancedMesh) throw new ZoneError(name, 'the thing to copy already holds copies', 'scatter ordinary meshes');
      const copies = new InstancedMesh(mesh.geometry, mesh.material, matrices.length), local = root.clone().multiply(mesh.matrixWorld);
      copies.name = mesh.name;
      // What was said of a part, or of a group round it, holds for its copies.
      for (let part: Object3D | null = mesh; part; part = part === thing ? null : part.parent) mark(copies, { ...marksOf(part), ...marksOf(copies) });
      if (options.kind) kind(copies, options.kind);
      if (options.far) far(copies, options.far);
      if (options.solid) solid(copies, options.solid);
      matrices.forEach((m, i) => copies.setMatrixAt(i, m.clone().multiply(local)));
      if (tinted) TINTS.set(copies, new Float32Array(tints));
      group.add(copies);
    });
    this.scene.add(group);
    return group;
  }

  /** The one sun or moon. `null` means none. Without this call, the brightest DirectionalLight in the scene is used. */
  sun(options: SunOptions | null): void {
    if (!options) { this.sunOptions = null; return; }
    const { azimuth = 180, elevation = 45, colour = '#ffffff', intensity = 1 } = options, a = (azimuth * Math.PI) / 180, e = (elevation * Math.PI) / 180;
    const d = options.towards ? new Vector3(...place(`${this.name} sun`, options.towards)) : new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    if (!(d.length() > 0)) throw new ZoneError(`${this.name} sun`, 'its direction has no length', 'point it somewhere');
    d.normalize();
    this.sunOptions = { dir: [d.x, d.y, d.z], color: linear(colour, number('sun', 'intensity', intensity)), ...sunOffset(`${this.name} sun`, options.offset) };
  }
  sky(options: SkyOptions): void { this.skyOptions = options; }
  /** Without this call, `scene.fog` is used. */
  fog(options: FogOptions): void { this.fogOptions = options; }
  /** Light from above and below, on top of any HemisphereLight and AmbientLight. The values are colour times intensity. */
  ambient(up: ColorRepresentation, down: ColorRepresentation = up, intensity = 1): void {
    const a = this.ambientExtra ?? { up: [0, 0, 0], down: [0, 0, 0] }, u = linear(up, intensity), d = linear(down, intensity);
    this.ambientExtra = { up: [a.up[0] + u[0], a.up[1] + u[1], a.up[2] + u[2]], down: [a.down[0] + d[0], a.down[1] + d[1], a.down[2] + d[2]] };
  }
  exposure(value: number): void { this.options.exposure = number(this.name, 'exposure', value); }
  /** Bloom: how strongly light brighter than white glows, 0 to 1. Without this call there is none. */
  glow(strength: number): void { this.options.glow = share(this.name, 'glow', strength); }
  /** For a zone whose shaders make their own mist: it hides this share of the view, 0 to 1, at this distance. Nothing looks
   *  different; the cook just no longer warns of things that leave where the mist hides them. */
  mist(metres: number, hides: number): void {
    if (!(metres > 0 && Number.isFinite(metres))) throw new ZoneError(this.name, `mist is at ${metres} m`, 'give a distance above 0');
    this.options.mist = [metres, share(this.name, 'mist', hides)];
  }
  /** For a zone of large faces whose corners lie in posts, walls or under ribs, where no light comes: a dark corner no longer
   *  darkens its whole face. Edges of shadows on large open ground blur a little more, so look at both before you keep it. */
  faceLight(on = true): void { this.options.faceLight = on; }
  /** The last colour step: linear light after exposure and glow in, finished sRGB out. Without this call it is ACES. */
  grade(step: Grade): void { this.options.grade = step; }
  /** The glow round the zone when seen from far away. */
  halo(colour: ColorRepresentation): void { this.options.halo = colour; }

  /** A lamp. A PointLight or SpotLight added to the scene works as well. */
  light(options: LightOptions): PointLight | SpotLight {
    const { at, colour = '#ffffff', intensity = 1, range, cone } = options, position = new Vector3(...place(`the lamp at [${triple(at).join(', ')}]`, at));
    let lamp: PointLight | SpotLight;
    if (cone) {
      const outer = (cone.outer * Math.PI) / 180;
      const spot = new SpotLight(colour, intensity, range, outer, 1 - (cone.inner ?? cone.outer * 0.8) / cone.outer, 2);
      spot.target.position.set(...place('a lamp\'s cone', cone.to));
      this.scene.add(spot.target);
      lamp = spot;
    } else lamp = new PointLight(colour, intensity, range, 2);
    lamp.position.copy(position);
    lamp.name = options.name ?? '';
    this.scene.add(mark(lamp, { ...(options.pulse ? { pulse: options.pulse } : {}), ...(options.live ? { live: options.live } : {}) }));
    return lamp;
  }

  /** Makes an object move. Its position and rotation come from the motion, inside whatever group it sits in. */
  mover<T extends Object3D>(name: string, object: T, motion: Motion): T {
    object.name = name;
    if (!object.parent) this.scene.add(object);
    return mark(object, { motion });
  }
}

/** Tints from scatter keep their fourth number, which InstancedMesh colours can't. */
export const TINTS = new WeakMap<Object3D, Float32Array>();

export type Swap = (material: Material, object: Object3D) => Material | null | undefined | void;

/** The zone itself, which is also its outside space. */
export class Zone extends Space {
  readonly slug: string;
  readonly seed: number;
  readonly spaces: Space[] = [this];
  readonly openings: OpeningOptions[] = [];
  readonly lives: LiveValue[] = [];
  readonly spawns: { pos: Vec3; facing: number }[] = [];
  readonly rides: { name: string; options: RideOptions }[] = [];
  /** See `cliffs`. */
  cliffWear?: Cliffs;
  readonly routes: { name: string; options: RouteOptions }[] = [];
  /** Air that carries somebody, and ground without a way on. `wshard winds` writes it into a file of its own, without a cook. */
  readonly winds = new Winds();
  readonly looseRules: LooseRule[] = [];
  /** Water that somebody can swim in. `wshard water` writes it into a file of its own, without a cook. */
  readonly water = new Water();
  /** What the zone says of itself beside its shapes. `wshard traits` writes it into a file of its own, without a cook. */
  readonly traits = new Traits();
  readonly losses: string[] = [];
  swaps: Swap[] = [];
  constructor(slug: string, seed: number) { super('outside', {}); this.slug = slug; this.seed = seed; }

  random(name: string): Random { return new Random(this.seed, name); }
  noise(name: string): Noise { return new Noise(this.seed, name); }

  /** An interior or a stacked level: the same coordinates, but its own sun, sky, fog and lamps. */
  space(name: string, options: SpaceOptions = {}, build?: (space: Space) => void): Space {
    if (this.spaces.some((s) => s.name === name)) throw new ZoneError(`space '${name}'`, 'there is already one with this name', 'choose another; the zone itself is called outside');
    const space = new Space(name, options);
    this.spaces.push(space);
    build?.(space);
    return space;
  }
  /** A hole you can see and walk through, from one space to another. */
  opening(options: OpeningOptions): void { this.openings.push(options); }
  /** A number the running game can change, such as a tide. Give it to a shader setting or a light. */
  live(name: string, value: number): LiveValue {
    if (this.lives.some((l) => l.name === name)) throw new ZoneError(`live value '${name}'`, 'it is declared twice', 'declare it once and pass it round');
    const live = new LiveValue(name, number(name, 'its value', value), this.lives.length);
    this.lives.push(live);
    return live;
  }
  /** Where people start. `facing` in radians, as in `view`: 0 looks north, to -z, and more turns to the left. */
  spawn(at: Point, facing = 0): void { this.spawns.push({ pos: place('zone.spawn', at), facing }); }
  /** Something to ride, waiting for anyone. */
  ride(name: string, options: RideOptions): void {
    const at = place(`the ride '${name}'`, options.at);
    if (!options.craft) throw new ZoneError(`the ride '${name}'`, 'it has no craft, so nobody could see it or get on', 'give its shape: craft: new Group()');
    options.craft.position.set(...at);
    options.craft.rotation.set(0, options.facing ?? 0, 0);
    this.mover(name, options.craft, { kind: 'craft' });
    this.rides.push({ name, options });
  }
  /** A mount of the zone's own, which H calls where it can come. The first that fits comes; without any, nothing does. `wshard winds` writes it, without a cook.
   *  One that the engine doesn't know says with `own` which of those it is like and what is different. Its body is the file `name.wshero` beside the zone's, as a hero's is, and
   *  `wshard traits` writes what it says. */
  mount(name: MountName, options: { where: readonly MountPlace[] }): void;
  mount(name: string, options: { where: readonly MountPlace[]; own: OwnMount }): void;
  mount(name: string, { where, own }: { where: readonly MountPlace[]; own?: OwnMount }): void {
    if (own) this.traits.mount(name, own);
    else if (!isKnownMount(name)) throw new ZoneError(`zone.mount('${name}')`, 'the engine knows no such mount', `choose from ${MOUNTS.join(', ')}, or say with \`own\` which of them it is like`);
    this.winds.mount(name, where);
  }
  /** Who lives in the zone: one is them here, unless one chose somebody else. Their body is the file `name.wshero` beside the zone's. Without a hero one stays the spirit.
   *  `wshard traits` writes it, without a cook. */
  hero(name: string, options?: HeroOptions): void { this.traits.hero(name, options); }
  /** A good view of the zone: the menu begins there, and its picture is taken there. Metres in the zone, then radians: 0 looks north, and further goes left; up is positive. */
  view(at: Point, yaw: number, pitch: number): void { this.traits.view(place('zone.view', at), yaw, pitch); }
  /** How the menu shows the zone, if not like any other: with `early` its card says so, and with `card: false` it has none.
   *  `wshard traits` writes it, without a cook, and `tables` takes it into the world. So this line is the one switch. */
  menu(options: MenuOptions): void { this.traits.menu(options); }
  /** The zone has music of its own, `music-<zone>.m4a`: a loop of so many seconds. In the file a quarter of a second more of it stands before
   *  and after: the SDK's README says how to make one. */
  music(seconds: number): void { this.traits.music(seconds); }
  /** What the cliffs wear that the road ring cuts into the zone's land: the name of one of its own materials, and its own pieces of wall. Without it they are plain
   *  rock. Names are those of the zone's materials and meshes, without the folders before them. */
  cliffs(wear: Cliffs): void {
    if (this.cliffWear) throw new ZoneError('zone.cliffs()', 'it was said twice', 'say all of it in one call');
    if (!wear.rock && (wear.colour || wear.extra || wear.wall || wear.tuft || wear.flank || wear.shell || wear.pillars)) throw new ZoneError('zone.cliffs()', 'it names no rock', 'give the name of a material of the zone with `rock`');
    this.cliffWear = wear;
  }
  /** The shaders that the ground wears, by name. The low graphics paint everything plainly, and for these floors they make one picture of what the shader
   *  draws and lay it there in its place: one stands on the ground and sees it from a metre and a half. `wshard check` says if a shader sounds like ground and isn't named. */
  underfoot(...shaders: string[]): void { this.traits.underfoot(...shaders); }
  /** Low graphics make the shaders' `far_` looks too, which they otherwise leave out: for a town, whose windows are in there. It costs phones time in every picture. */
  keepsAfar(): void { this.traits.keepsAfar(); }
  /** Low graphics draw this zone's ground (`underfoot`) with its own shader, which else is a picture there: for wet streets that mirror the lamps. It costs phones time in every picture. */
  keepsGround(): void { this.traits.keepsGround(); }
  /** Phones draw no finer land here than up to release 54: for a zone whose wood already takes all of a picture's time. */
  coarseOnPhones(): void { this.traits.coarseOnPhones(); }
  /** The steepest ground that one can walk up here, 30 to 70 degrees; on what is steeper one slides down. Without it 50, as in every zone. Mounts keep their own. */
  steepest(degrees: number): void { this.traits.steepest(degrees); }
  /** How one says that somebody is there: "on the island". Without it, "in" and the zone's name. */
  inside(words: string): void { this.traits.inside(words); }
  /** How the engine finishes the zone's light and picture: shade, live shadows of the sun, dark corners, glow. `wshard traits` writes it, without a cook. */
  look(options: LookOptions): void { this.traits.look(options, false); }
  /** The same for what isn't decided yet: it shows only with `?looks=1` in the page's address, instead of what `look` says of it. There a `false` and a 0 switch off
   *  what `look` has. `?looks=2` adds the live shadows and the even glow, to see them without writing anything. */
  tryLook(options: LookOptions): void { this.traits.look(options, true); }
  /** What this zone's files must hold. Without it a zone would go online too bright or too costly, and nothing would say so: `tables` and `prepare.ts` stop then. */
  mustHave(...what: Needed[]): void { this.traits.mustHave(...what); }
  /** As in any space; with `from` and `to` it is a route between gates as well. */
  override road(name: string, options: RoadOptions): Road {
    const road = super.road(name, options), { from, to, width } = options;
    if (from && to) this.route(name, { from, to, width, points: road.line });
    return road;
  }
  /** The centre line of a road or crossing, for the map. It draws nothing. */
  route(name: string, options: RouteOptions): void { this.routes.push({ name, options }); }
  /** Replaces materials while the scene is read. Handy for porting a room's shaders in one place. */
  swapMaterials(swap: Swap): void { this.swaps.push(swap); }
  /** Things that somebody can push over: all copies of the shapes with such a name. `wshard loose` writes them into a file of their own, without a cook. */
  loose(like: RegExp, options: LooseOptions): void { this.looseRules.push({ like, ...options }); }
  /** Records something the source had and this zone doesn't. */
  loss(text: string): void { this.losses.push(text); }
  /** Files that may be missing, and why that is right. Any other file that isn't found ends the build. */
  readonly absent = new Map<string, string>();
  /** Says that a file its code asks for may be missing. `path`: the whole path or its end, such as 'tex/clouds.png'. */
  mayMiss(path: string, why: string): void {
    if (!path.trim() || !why.trim()) throw new ZoneError('mayMiss()', 'it needs a path and a reason', "say zone.mayMiss('tex/clouds.png', 'the sky here has none')");
    this.absent.set(path, why);
  }
}

export interface ZoneIdentity {
  /** Small letters, digits and dashes; also the file's name. */
  slug: string; name?: string; seed?: number;
  /** The commit this zone was ported from; a hash of the zone's own files if left out. */
  source?: string;
  /** Height of the main ground; the road is at 0. */
  ground?: number;
  /** Room for more shaders: up to 12 groups (8 without this), and up to 1,600 steps for a shader and for a group (1,200). `why` stands in the cook's report. */
  budget?: { groups?: number; steps?: number; why: string };
  /** Where the land is meant to be open at the line 250 m out, such as at a water or a gate: metres along that side, x or z, and why. The cook stops at any other hole there. */
  open?: { side: 'west' | 'east' | 'north' | 'south'; from: number; to: number; why: string }[];
}
export interface ZoneDefinition { identity: ZoneIdentity; build: (zone: Zone) => void | Promise<void> }
/** Letters of a slug at most. */
export const SLUG = 32;
/** What the page calls its own files: the world's, and the music of the roads. */
const NO_SLUGS: readonly string[] = ['world', 'roads'];
export function defineZone(identity: ZoneIdentity, build: ZoneDefinition['build']): ZoneDefinition {
  if (!/^[a-z][a-z0-9-]*$/.test(identity.slug)) throw new ZoneError(`zone '${identity.slug}'`, 'its slug is not usable as a file name', 'use small letters, digits and dashes, starting with a letter');
  if (identity.slug.length > SLUG) throw new ZoneError(`zone '${identity.slug}'`, `its slug has ${identity.slug.length} letters, and ${SLUG} is the most`, 'give a shorter one; its name may stay long');
  if (NO_SLUGS.includes(identity.slug)) throw new ZoneError(`zone '${identity.slug}'`, 'the page has files of this name that belong to no zone', 'give it another one');
  if (identity.name !== undefined && (!identity.name.trim() || /[\0-\x1f\x7f\u2028\u2029]/.test(identity.name))) throw new ZoneError(`zone '${identity.slug}'`, `its name is ${JSON.stringify(identity.name)}`, 'give one line of text, or leave the name out');
  const b = identity.budget, between = (v: number | undefined, low: number, high: number): boolean => v === undefined || (Number.isInteger(v) && v >= low && v <= high);
  if (b && !(between(b.groups, 8, 12) && between(b.steps, 1200, 1600) && b.why?.trim())) throw new ZoneError(`zone '${identity.slug}'`, `its budget is ${JSON.stringify(b)}`, "give groups from 8 to 12, steps from 1200 to 1600, and why: what it needs them for");
  for (const o of identity.open ?? []) if (!(o.from < o.to && o.from >= -250 && o.to <= 250 && o.why?.trim())) throw new ZoneError(`zone '${identity.slug}'`, `it is open at ${JSON.stringify(o)}`, 'give from and to in metres along the side, from -250 to 250, the smaller one first, and why: what is there');
  return { identity, build };
}

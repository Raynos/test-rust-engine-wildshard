// The scene pack, exactly as docs/architecture.md section 4 says. The cook reads this; a field that isn't here is an error.
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, openSync, renameSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';

export type Vec3 = [number, number, number];
export type Box = [number, number, number, number, number, number];
/** Bytes from the start of the data, and how many elements. */
export interface Ref { at: number; n: number }
export type Gate = 'north' | 'south' | 'east' | 'west' | 'middle';

/** What a zone's shaders may take, when it needs more than the usual: groups, steps for each shader and each group, and what it needs them for. */
export interface Budget { groups: number; steps: number; why: string }

/** Where the zone's shape is meant to be open at the line 250 m out, where the road ring begins: from where to where along that side, and what for. */
export interface MeantOpen { side: 'west' | 'east' | 'north' | 'south'; from: number; to: number; why: string }

/** What a zone's cliffs wear where the road ring is cut into its land: `zone.cliffs()`. Only the tool that lays the ring reads it, and takes it out. */
export interface Cliffs {
  /** The material of the bare face, and the points' colour it is given there. A shader that asks its points for more gets it from `extra`, the same at every one. */
  rock?: string; colour?: [number, number, number, number]; extra?: Record<string, number[]>;
  /** Its pieces of wall, x along the face, y up it, z out of it, and what stands in for them from afar. `kinds`: so many different ones.
   *  Without them the face stays the sheet it is: right for a zone whose own cliffs are land, with everything on them painted. */
  wall?: { near: string; far?: string; kinds: number } & Partial<Lay>;
  /** What grows on their tops. */
  tuft?: string;
  /** Its tall sides stand out over the bank as a mountain's flank (tools/world/src/flank.ts), and no pieces of wall stand there. Without `pillars` its rock has to read the
   *  points' colour as how open, the bed's tone, a worn edge, bare of snow. */
  flank?: true;
  /** With `flank`: the zone's own mountain is a shell and stands open at the border, so a plain sheet closes it there, behind the flank. */
  shell?: true;
  /** Instead of `colour` and `extra`, for a rock that stands in pillars: each is `wide` metres and has a tone of its own of `colour`, darker where little sky gets to it. The points'
   *  value `at` gets the metres round the zone, the height, and `stone`, the number the rock's shader knows its kind by. */
  pillars?: { wide: number; colour: [number, number, number]; at: string; stone: number };
  /** For a zone of islands: this shader of its land paints cloud over bare rock, as much as the second value of its first list of `extra` says. */
  clouds?: string;
}
/** How the walls lie. `gap`: one every so many metres over the face, at scale 1. `out`: so far its middle stands out of the sheet. `halfway`: so far up its middle
 *  is from its foot. `tufts`: so many on each. */
export interface Lay { gap: number; out: number; halfway: number; tufts: number;
  /** Ribs run up the face, where the walls are so much larger, and stand out by as much more. Without it none does. */ ribs?: number; /** Beds, gullies and stains lie over the face: `strata` tints each wall by its place. */ strata?: true }

export interface Pack {
  zone: { slug: string; name: string; seed: number; source: string; bounds: Box; ground: number; /** Left out: 8 groups of 1,200 steps for its shaders. */ budget?: Budget; /** Left out: shut all round. */ open?: MeantOpen[]; /** Left out: plain cliffs. */ cliffs?: Cliffs };
  meshes: Mesh[]; materials: Material[]; textures: Texture[]; shaders: ShaderModule[];
  instances: Instances[]; spaces: Space[]; openings: Opening[]; movers: Mover[];
  lights: Light[]; live: Live[]; colliders: Collider[]; spawns: Spawn[];
  fields: Field[];
  rides: Ride[]; routes: Route[];
  losses: string[];
}
export interface PackedForm { points: number; corners: Ref; triangles: number[] }
export interface Mesh {
  name: string; pos: Ref; idx: Ref; nrm?: Ref; uv?: Ref; col?: Ref;
  extra?: { name: string; size: 1 | 2 | 3 | 4; data: Ref }[];
  leaves?: { each: number; steps: [keep: number, scale: number][] };
  /** Leaves as numbers, beside their triangles: see foliage.ts. `corners` are six numbers each, `rows` twenty a leaf. `tubes`: they are stems. */
  foliage?: { fine: PackedForm; plain: PackedForm; rows: Ref; tubes?: boolean };
  /** Rectangles on walls, beside their triangles: see panels.ts. `walls` are five numbers each, `rows` thirteen. */
  panels?: { walls: Ref; rows: Ref; laws: number[] };
}
export type Kind = 'static' | 'plant' | 'tree' | 'rock';
export type Far = 'auto' | 'none' | 'card' | 'keep';
export interface Instances { mesh: number; material: number; space: number; xf: Ref; tint?: Ref; kind: Kind; /** Marked with `strands()`. */ strands?: true; /** Marked with `undergrowth()`. */ undergrowth?: true; far?: Far; /** Metres by which a `far: 'none'` is gone, and where it starts to thin out. */ gone?: number; thin?: number; /** Its coarser shapes come so many times later: see `Leaving`. */ rounder?: number; /** Metres up to which it is loaded at full detail, if further than `gone`. */ loads?: number; /** Of what stands in for something that leaves: metres nearer than which it isn't drawn. */ starts?: number; /** Throws no shade; left out, it does. */ shade?: false; /** Throws no shadow in the sun, baked or moving; left out, it does. */ casts?: false; /** People go through it; left out, the cook decides. */ solid?: false; mover?: number }
export interface Standard { color: Vec3; rough: number; metal: number; emissive: Vec3; map?: number; normal?: number; vertexColor: boolean }
export interface Material {
  name: string; side: 'front' | 'double'; alpha: 'opaque' | 'mask' | 'blend' | 'add'; cutoff?: number;
  screen?: 'refract' | 'mirror';
  fog?: false;
  /** `surface` only: wears its shader in Low graphics too. */ painted?: false;
  /** `surface` with `mask` only: what stands there until its shader is ready. See `SurfaceOptions`. */ meanwhile?: 'nothing' | 'whole';
  /** Gets the whole sun, whatever stands before it. */ takesShade?: false;
  /** `surface` only: its shader works out its own light. See `SurfaceOptions`. */ ownLight?: true;
  standard?: Standard; surface?: { shader: number; params: number[]; textures: number[] };
  /** `surface` only: it keeps its picture far away. See `SurfaceOptions`. */ far?: { look: string; turns: number[] };
}
export interface ShaderModule {
  name: string; wgsl: string; hash: string; nodes: number; textures: number; maxOffset: number; usesExtra: string[]; /** Those of them that name a kind: see `WgslOptions`. */ kinds?: string[]; animated: boolean;
}
export interface Texture { name: string; w: number; h: number; layers: number; srgb: boolean; wrap: 'repeat' | 'clamp'; rgba: Ref; /** Numbers in one channel, kept without loss. */ exact?: true; /** An exact one that lies whole on the card while the zone is near, four texels to one. */ whole?: true; /** Read by place, at full size alone: see `placed` in texture.ts. */ placed?: { reach: number; squares: Ref; missing?: [number, number, number, number] } }
export interface SunOffset { normal: number; along: number }
export interface Space {
  name: string; sun: { dir: Vec3; color: Vec3; /** Where the test for its shade starts, in metres: out along the surface's normal, and on towards the sun. */ offset?: SunOffset } | null;
  sky: { zenith: Vec3; horizon: Vec3; ground: Vec3; material?: number };
  ambient: { up: Vec3; down: Vec3 }; fog: { color: Vec3; density: number; start: number; low?: { density: number; height: number }; most?: number; /** Its colour towards the sun: mix(color, sun.color, max(0, cos of the angle to the sun) ^ power). */ sun?: { color: Vec3; power: number }; /** Over what is painted: 1 - exp(-density x metres). Not together with `sun`. */ veil?: { color: Vec3; density: number }; /** Metres over y 0 to which it stands, if that is more than the zone's things reach. */ height?: number; /** The share of it that lies on what stands past the border, seen from inside. */ beyond?: number };
  halo: Vec3; exposure: number; glow?: number; /** u8x4, 32 x 32 x 32: the last colour step. */ grade?: Ref; /** What the zone's own mist hides at a distance: metres, and a share. */ mist?: [number, number]; /** The cook gives corners the light that suits the faces around them. */ faceLight?: true; box: Box;
}
export interface Opening { from: number; to: number; quad: Vec3[] }
export interface Mover {
  name: string; kind: 'track' | 'switch' | 'craft'; parent: number; period: number; phase: number;
  keys: Ref; ease: 'linear' | 'smooth';
  spin?: { axis: Vec3; turnsPerPeriod: number }; wave?: { axis: Vec3; metres: number; times: number };
}
export interface Light {
  space: number; pos: Vec3; color: Vec3; range: number;
  cone?: { dir: Vec3; inner: number; outer: number }; pulse?: { period: number; min: number };
  mover?: number; live?: number;
}
export interface Live { name: string; value: number }
export interface Collider { mesh: number; instances?: number; mover?: number; surface: string; /** It holds people as it is, whatever is drawn there. */ always?: true; /** Only whoever is on foot. */ onFoot?: true }
export interface Spawn { pos: Vec3; facing: number }
export interface Field {
  name: string; meshes: number[]; material: number; space: number;
  origin: [number, number]; step: number; w: number; h: number;
  height: Ref; density: Ref; tint?: Ref; tall?: Ref;
  perM2: number; size: [number, number]; upright: number; reach: number; casts?: false;
}
export interface Ride {
  name: string; kind: 'board' | 'animal' | 'boat' | 'flyer' | 'swimmer'; pos: Vec3; facing: number; mover: number; cruise: number; boost: number;
}
export interface Route { name: string; pts: Ref; width: number; from: Gate; to: Gate }

export const MAGIC = 'WSPACK1\n';
const up16 = (n: number): number => Math.ceil(n / 16) * 16;
const bytesOf = (a: Float32Array | Uint32Array | Uint8Array): Uint8Array => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

/** The raw arrays behind the JSON. The same bytes are stored once. */
export class PackData {
  readonly chunks: Uint8Array[] = [];
  length = 0;
  #seen = new Map<string, number>();
  #bytes = new Map<number, Uint8Array>();
  #given = new Set<Ref>();

  /** Adds an array whose elements are `per` numbers each. */
  add(array: Float32Array | Uint32Array | Uint8Array, per: number): Ref {
    if (array.length % per !== 0) throw new Error(`PackData.add: ${array.length} numbers do not divide by ${per}`);
    const n = array.length / per, bytes = bytesOf(array);
    if (bytes.length === 0) return { at: 0, n: 0 };
    const key = createHash('sha256').update(bytes).digest('hex');
    let at = this.#seen.get(key);
    if (at === undefined) {
      at = this.length;
      this.#seen.set(key, at);
      this.#bytes.set(at, bytes);
      this.chunks.push(bytes);
      const pad = up16(bytes.length) - bytes.length;
      if (pad > 0) this.chunks.push(new Uint8Array(pad));
      this.length += up16(bytes.length);
    }
    const ref = { at, n };
    this.#given.add(ref);
    return ref;
  }

  /** Reads an array back. */
  f32(ref: Ref, per: number): Float32Array { return new Float32Array(this.#copy(ref, per * 4)); }
  u32(ref: Ref): Uint32Array { return new Uint32Array(this.#copy(ref, 4)); }
  u8(ref: Ref, per: number): Uint8Array { return new Uint8Array(this.#copy(ref, per)); }
  #copy(ref: Ref, size: number): ArrayBuffer {
    const out = new Uint8Array(ref.n * size);
    if (ref.n) out.set(this.#bytes.get(ref.at)!.subarray(0, out.length));
    return out.buffer;
  }

  /** Drops the arrays a pack no longer names, and moves the others up. */
  prune(pack: Pack): void {
    const live = new Set<Ref>(), walk = (x: unknown): void => {
      if (!x || typeof x !== 'object') return;
      const keys = Object.keys(x);
      if (keys.length === 2 && 'at' in x && 'n' in x) {
        if ((x as Ref).n === 0) return;
        if (!this.#given.has(x as Ref)) throw new Error('PackData.prune: the pack holds a copy of an array\'s place, which would not be moved along');
        live.add(x as Ref);
      } else for (const v of Object.values(x)) walk(v);
    };
    walk(pack);
    const names = new Map([...this.#seen].map(([key, at]) => [at, key])), moved = new Map<number, number>(), old = this.#bytes;
    this.#seen = new Map(); this.#bytes = new Map(); this.chunks.length = 0; this.length = 0;
    for (const at of [...new Set([...live].map((r) => r.at))].sort((a, b) => a - b)) {
      const bytes = old.get(at)!, pad = up16(bytes.length) - bytes.length;
      moved.set(at, this.length); this.#seen.set(names.get(at)!, this.length); this.#bytes.set(this.length, bytes);
      this.chunks.push(bytes); if (pad > 0) this.chunks.push(new Uint8Array(pad));
      this.length += up16(bytes.length);
    }
    for (const r of live) r.at = moved.get(r.at)!;
    this.#given = live;
  }
}

/** The whole file as a list of pieces, so a big zone never needs one huge buffer. */
export function encodePack(pack: Pack, data: PackData): Uint8Array[] {
  const json = Buffer.from(JSON.stringify(pack), 'utf8');
  const head = Buffer.alloc(16);
  head.write(MAGIC, 0, 'latin1');
  head.writeUInt32LE(json.length, 8);
  return [head, json, new Uint8Array(up16(json.length) - json.length), ...data.chunks];
}

/** Writes beside the target and then renames, so a reader never sees half a file. Returns its size and sha256. */
export function writePack(file: string, pack: Pack, data: PackData): { bytes: number; hash: string } {
  mkdirSync(dirname(file), { recursive: true });
  const hash = createHash('sha256'), part = `${file}.${process.pid}.part`, fd = openSync(part, 'w');
  let bytes = 0;
  try {
    for (const chunk of encodePack(pack, data)) {
      hash.update(chunk);
      for (let at = 0; at < chunk.length;) at += writeSync(fd, chunk, at, chunk.length - at);
      bytes += chunk.length;
    }
  } finally { closeSync(fd); }
  renameSync(part, file);
  return { bytes, hash: hash.digest('hex') };
}

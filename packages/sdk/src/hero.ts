// The `.wshero` file: one body with its bones, its movements and its picture. docs/hero-format.md says what each
// number means. crates/hero reads the same file, so whoever changes a layout changes both, and VERSION.
import { Matrix4, Quaternion, Vector3 } from 'three';

export const MAGIC = 0x4f524548;     // "HERO"
export const VERSION = 1;
export const HEAD = 128, VERTEX = 28, BONE = 112, PAINT = 16, LEVEL = 16, CLIP = 80, TRACK = 8;
export const NONE = 0xffff;
/** Bones a card gets at most. */
export const MOST_BONES = 72;

/** The joints that every hero has. A bone says which of them it is. */
export const JOINTS = ['hips', 'spine', 'chest', 'neck', 'head', 'upper arm left', 'upper arm right', 'forearm left', 'forearm right', 'hand left', 'hand right', 'thigh left', 'thigh right', 'shin left', 'shin right', 'foot left', 'foot right'] as const;
export type Joint = (typeof JOINTS)[number];

/** What a clip goes on by: seconds, ground covered, how fast it still rises, or how fast it falls. */
export const DRIVES = ['time', 'stride', 'rise', 'fall'] as const;
export type Drive = (typeof DRIVES)[number];

/** How a surface takes its colour: from paint over metal, or as hair whose clear parts are left out. */
export const CUT = 1;
/** Parts of a spirit: a body of light, which has a shader of its own. From the ninth bit on, a paint says which it is. */
export const SPIRIT = ['skin', 'cloth', 'hair', 'eye', 'brow'] as const;
export type SpiritPart = (typeof SPIRIT)[number];

export interface HeroBone {
  name: string; parent: number; joint?: Joint;
  move: Vector3; turn: Quaternion; scale: Vector3;
  /** From the resting surface into the bone. */
  inverse: Matrix4;
}
/** Colours are linear. `outline`: a skin round the body, turned inside out, of which one sees only what sticks out behind it. */
export interface HeroPaint { name: string; colour: readonly [number, number, number]; cut?: boolean; spirit?: SpiritPart; outline?: boolean }
export interface HeroSurface {
  position: Float32Array; normal: Float32Array; uv: Float32Array;
  bones: Uint8Array; weights: Float32Array;
  /** Metal, roughness, light of its own. */
  finish: Float32Array;
  paint: Uint8Array;
}
/** `PAINTS` in crates/gpu/src/hero.rs: a page refuses a body with more. */
export const MOST_PAINTS = 64;
/** What a level is of: the body, or else the board that it can ride on. */
export const BOARD = 1;
export interface HeroLevel { index: Uint32Array; /** Metres that its surface is off. */ error: number; board?: boolean }
export interface HeroTrack { bone: number; /** Four numbers a sample. */ turn?: Float32Array; /** Three numbers a sample. */ move?: Float32Array }
export interface HeroClip {
  name: string; drive: Drive;
  /** Its tracks are added to another pose. */
  added?: boolean;
  /** After its last sample it goes on from this one. Without it, it stops there. */
  from?: number;
  /** Samples stand evenly in this many seconds. In a loop, the time from the last back to the first counts too. */
  seconds: number; samples: number;
  /** Metres a second: over the ground, up at the start of a jump, or down when the loop begins. */
  speed: number;
  /** Strides in the clip, and metres in one. */
  strides?: number; stride?: number;
  /** In parts of a stride: when the left and the right foot come down, and when they lift. */
  feet?: readonly [number, number, number, number];
  tracks: HeroTrack[];
}
export interface HeroPicture { bytes: Uint8Array; width: number; height: number }
export interface Hero {
  name: string; tall: number;
  bones: HeroBone[]; paints: HeroPaint[]; surface: HeroSurface; levels: HeroLevel[]; clips: HeroClip[]; picture: HeroPicture;
}

const snorm16 = (v: number): number => Math.round(Math.max(-1, Math.min(1, v)) * 32767);
const unorm16 = (v: number): number => Math.round(Math.max(0, Math.min(1, v)) * 65535);
const unorm8 = (v: number): number => Math.round(Math.max(0, Math.min(1, v)) * 255);

/** A direction as two numbers: folded onto a square. */
export function fold(x: number, y: number, z: number): [number, number] {
  const n = 1 / (Math.abs(x) + Math.abs(y) + Math.abs(z) || 1), a = x * n, b = y * n;
  return z >= 0 ? [a, b] : [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)];
}
export function unfold(a: number, b: number): [number, number, number] {
  const z = 1 - Math.abs(a) - Math.abs(b), t = Math.max(-z, 0);
  const x = a + (a < 0 ? t : -t), y = b + (b < 0 ? t : -t), n = 1 / Math.hypot(x, y, z);
  return [x * n, y * n, z * n];
}

/** Four weights that add up to 255 exactly. */
function whole(weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0) || 1, out = weights.map((w) => Math.round((w / sum) * 255));
  const most = out.indexOf(Math.max(...out));
  out[most]! += 255 - out.reduce((a, b) => a + b, 0);
  return out;
}

class Writer {
  bytes = Buffer.alloc(1 << 16); at = 0;
  #room(n: number): void { if (this.at + n > this.bytes.length) this.bytes = Buffer.concat([this.bytes, Buffer.alloc(Math.max(this.bytes.length, n))]); }
  u8(...v: number[]): this { this.#room(v.length); for (const x of v) this.at = this.bytes.writeUInt8(x, this.at); return this; }
  u16(...v: number[]): this { this.#room(v.length * 2); for (const x of v) this.at = this.bytes.writeUInt16LE(x, this.at); return this; }
  i16(...v: number[]): this { this.#room(v.length * 2); for (const x of v) this.at = this.bytes.writeInt16LE(x, this.at); return this; }
  u32(...v: number[]): this { this.#room(v.length * 4); for (const x of v) this.at = this.bytes.writeUInt32LE(x, this.at); return this; }
  f32(...v: number[]): this {
    this.#room(v.length * 4);
    for (const x of v) {
      if (!Number.isFinite(x)) throw new Error('A hero has a number that is none');
      this.at = this.bytes.writeFloatLE(x, this.at);
    }
    return this;
  }
  name(text: string): this {
    const b = Buffer.from(text, 'utf8');
    if (b.length > 16) throw new Error(`The name "${text}" is longer than 16 bytes`);
    this.#room(16); b.copy(this.bytes, this.at); this.at += 16;
    return this;
  }
  raw(b: Uint8Array): this { this.#room(b.length); this.bytes.set(b, this.at); this.at += b.length; return this; }
  even(n: number): number { const more = (n - (this.at % n)) % n; this.#room(more); this.at += more; return this.at; }
}

/** The file. */
export function encodeHero(hero: Hero): Buffer {
  const { surface: s, bones, paints, levels, clips, picture } = hero, count = s.position.length / 3;
  if (paints.length > MOST_PAINTS) throw new Error(`${hero.name} has ${paints.length} paints, and the page takes ${MOST_PAINTS}`);
  if (bones.length > MOST_BONES) throw new Error(`${hero.name} has ${bones.length} bones, and ${MOST_BONES} is the most`);
  if (count > 65536) throw new Error(`${hero.name} has ${count} corners, and 65,536 is the most`);
  bones.forEach((b, i) => { if (b.parent !== -1 && b.parent >= i) throw new Error(`The bone ${b.name} comes before its parent`); });
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  s.position.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3]!, v); hi[i % 3] = Math.max(hi[i % 3]!, v); });
  const size = hi.map((v, i) => Math.max(v - lo[i]!, 1e-6)), w = new Writer(), at: number[] = [];

  w.raw(Buffer.alloc(HEAD));
  at.push(w.even(16));
  for (let i = 0; i < count; i++) {
    w.u16(...[0, 1, 2].map((k) => unorm16((s.position[i * 3 + k]! - lo[k]!) / size[k]!)), s.paint[i]!);
    w.i16(...fold(s.normal[i * 3]!, s.normal[i * 3 + 1]!, s.normal[i * 3 + 2]!).map(snorm16));
    w.u16(unorm16(s.uv[i * 2]!), unorm16(s.uv[i * 2 + 1]!));
    const weights = whole([0, 1, 2, 3].map((k) => s.weights[i * 4 + k]!));
    w.u8(...weights.map((v, k) => (v ? s.bones[i * 4 + k]! : 0)), ...weights);
    w.u8(unorm8(s.finish[i * 3]!), unorm8(s.finish[i * 3 + 1]!), unorm8(s.finish[i * 3 + 2]!), paints[s.paint[i]!]?.outline ? 255 : 0);
  }
  at.push(w.even(16));
  let first = 0;
  const cuts = levels.map((l) => { const cut = { first, count: l.index.length, error: l.error, board: l.board }; first += l.index.length; for (const v of l.index) w.u16(v); return cut; });
  at.push(w.even(16));
  for (const l of cuts) w.u32(l.first, l.count).f32(l.error).u32(l.board ? BOARD : 0);
  at.push(w.even(16));
  for (const b of bones) {
    const m = b.inverse.elements;
    w.name(b.name).u16(b.parent < 0 ? NONE : b.parent, b.joint ? JOINTS.indexOf(b.joint) : NONE);
    w.f32(b.move.x, b.move.y, b.move.z, b.turn.x, b.turn.y, b.turn.z, b.turn.w, b.scale.x, b.scale.y, b.scale.z);
    for (let row = 0; row < 3; row++) w.f32(m[row]!, m[row + 4]!, m[row + 8]!, m[row + 12]!);
    w.u32(0);
  }
  at.push(w.even(16));
  for (const p of paints) w.f32(...p.colour).u32((p.cut ? CUT : 0) | (p.spirit ? SPIRIT.indexOf(p.spirit) + 1 : 0) << 8);
  at.push(w.even(16));
  let track = 0;
  for (const c of clips) {
    w.name(c.name).u32(DRIVES.indexOf(c.drive), c.added ? 1 : 0, c.samples, c.from ?? 0xffffffff, track, c.tracks.length);
    w.f32(c.seconds, c.speed, c.strides ?? 0, c.stride ?? 0, ...(c.feet ?? [0, 0, 0, 0])).u32(0, 0);
    track += c.tracks.length;
  }
  at.push(w.even(16));
  const samples = new Writer();
  for (const c of clips) for (const t of c.tracks) {
    const v = t.turn ?? t.move, wide = t.turn ? 4 : 3;
    if (!v || !(v.length === wide || v.length === wide * c.samples)) throw new Error(`${c.name}: a track of ${bones[t.bone]?.name} has a wrong number of samples`);
    samples.even(4);
    w.u16(t.bone, (t.turn ? 0 : 1) | (v.length === wide ? 2 : 0)).u32(samples.at);
    if (t.turn) for (const x of v) samples.i16(snorm16(x)); else samples.f32(...v);
  }
  at.push(w.even(16));
  w.raw(samples.bytes.subarray(0, samples.at));
  at.push(w.even(16));
  w.raw(picture.bytes);
  const long = w.even(16), out = w.bytes.subarray(0, long);

  const h = new Writer();
  h.u32(MAGIC, VERSION, long, 0).name(hero.name).f32(...lo, ...size, hero.tall);
  h.u32(count, first, levels.length, bones.length, paints.length, clips.length, track, samples.at, picture.bytes.length);
  h.u16(picture.width, picture.height).u32(...at.slice(0, 6));
  // Samples and picture follow the tracks, so their places are worked out: one less thing that can be wrong.
  if (h.at > HEAD) throw new Error('The head is too long');
  out.set(h.bytes.subarray(0, h.at));
  return Buffer.from(out);
}

/** Reads a file back, for tests and for the picture of it. */
export function decodeHero(file: Uint8Array): Hero {
  const d = new DataView(file.buffer, file.byteOffset, file.byteLength), u32 = (at: number): number => d.getUint32(at, true), u16 = (at: number): number => d.getUint16(at, true), f32 = (at: number): number => d.getFloat32(at, true);
  const name = (at: number): string => Buffer.from(file.subarray(at, at + 16)).toString('utf8').replace(/\0+$/, '');
  if (u32(0) !== MAGIC) throw new Error('This is not a hero file');
  if (u32(4) !== VERSION) throw new Error(`This hero is of version ${u32(4)}, and this reads ${VERSION}`);
  if (u32(8) !== file.length) throw new Error('This hero file is cut short');
  const lo = [32, 36, 40].map(f32), size = [44, 48, 52].map(f32), tall = f32(56);
  const [count, indexes, levels, bones, paints, clips, tracks, bytes, long] = Array.from({ length: 9 }, (_, i) => u32(60 + i * 4)) as [number, number, number, number, number, number, number, number, number];
  const [atVertex, atIndex, atLevel, atBone, atPaint, atClip] = Array.from({ length: 6 }, (_, i) => u32(100 + i * 4)) as [number, number, number, number, number, number];
  const even = (n: number): number => (n + 15) & ~15, atTrack = even(atClip + clips * CLIP), atSample = even(atTrack + tracks * TRACK), atPicture = even(atSample + bytes);
  const s: HeroSurface = { position: new Float32Array(count * 3), normal: new Float32Array(count * 3), uv: new Float32Array(count * 2), bones: new Uint8Array(count * 4), weights: new Float32Array(count * 4), finish: new Float32Array(count * 3), paint: new Uint8Array(count) };
  for (let i = 0; i < count; i++) {
    const at = atVertex + i * VERTEX;
    for (let k = 0; k < 3; k++) { s.position[i * 3 + k] = lo[k]! + (u16(at + k * 2) / 65535) * size[k]!; s.finish[i * 3 + k] = file[at + 24 + k]! / 255; }
    s.paint[i] = u16(at + 6);
    s.normal.set(unfold(d.getInt16(at + 8, true) / 32767, d.getInt16(at + 10, true) / 32767), i * 3);
    s.uv.set([u16(at + 12) / 65535, u16(at + 14) / 65535], i * 2);
    for (let k = 0; k < 4; k++) { s.bones[i * 4 + k] = file[at + 16 + k]!; s.weights[i * 4 + k] = file[at + 20 + k]! / 255; }
  }
  const index = Uint32Array.from({ length: indexes }, (_, i) => u16(atIndex + i * 2));
  const lines = new Set(Array.from({ length: count }, (_, i) => i).filter((i) => file[atVertex + i * VERTEX + 27]).map((i) => s.paint[i]!));
  const three = (at: number): Vector3 => new Vector3(f32(at), f32(at + 4), f32(at + 8));
  const names = Array.from({ length: bones }, (_, i) => name(atBone + i * BONE));
  return {
    name: name(16), tall, surface: s,
    levels: Array.from({ length: levels }, (_, i) => { const at = atLevel + i * LEVEL; return { index: index.slice(u32(at), u32(at) + u32(at + 4)), error: f32(at + 8), ...(u32(at + 12) === BOARD ? { board: true } : {}) }; }),
    bones: names.map((name, i) => {
      const at = atBone + i * BONE, parent = u16(at + 16), joint = u16(at + 18), m = Array.from({ length: 12 }, (_, k) => f32(at + 60 + k * 4));
      return { name, parent: parent === NONE ? -1 : parent, joint: JOINTS[joint], move: three(at + 20), turn: new Quaternion(f32(at + 32), f32(at + 36), f32(at + 40), f32(at + 44)), scale: three(at + 48), inverse: new Matrix4().set(m[0]!, m[1]!, m[2]!, m[3]!, m[4]!, m[5]!, m[6]!, m[7]!, m[8]!, m[9]!, m[10]!, m[11]!, 0, 0, 0, 1) };
    }),
    paints: Array.from({ length: paints }, (_, i) => { const at = atPaint + i * PAINT; return { name: '', colour: [f32(at), f32(at + 4), f32(at + 8)] as const, cut: (u32(at + 12) & CUT) !== 0, ...(u32(at + 12) >> 8 ? { spirit: SPIRIT[(u32(at + 12) >> 8) - 1]! } : {}), ...(lines.has(i) ? { outline: true } : {}) }; }),
    clips: Array.from({ length: clips }, (_, i) => {
      const at = atClip + i * CLIP, samples = u32(at + 24), from = u32(at + 28), first = u32(at + 32), n = u32(at + 36);
      return {
        name: name(at), drive: DRIVES[u32(at + 16)]!, added: u32(at + 20) === 1, samples, from: from === 0xffffffff ? undefined : from,
        seconds: f32(at + 40), speed: f32(at + 44), strides: f32(at + 48), stride: f32(at + 52), feet: [f32(at + 56), f32(at + 60), f32(at + 64), f32(at + 68)] as const,
        tracks: Array.from({ length: n }, (_, k) => {
          const t = atTrack + (first + k) * TRACK, kind = u16(t + 2), start = atSample + u32(t + 4), many = kind & 2 ? 1 : samples;
          return kind & 1 ? { bone: u16(t), move: Float32Array.from({ length: many * 3 }, (_, j) => f32(start + j * 4)) } : { bone: u16(t), turn: Float32Array.from({ length: many * 4 }, (_, j) => d.getInt16(start + j * 2, true) / 32767) };
        }),
      };
    }),
    picture: { bytes: file.subarray(atPicture, atPicture + long), width: u16(96), height: u16(98) },
  };
}

/** Where each bone's surface goes at `sample` of a clip, which may lie between two, with the start of clips that are `added`. The plain way, to check others by. */
export function poseHero(hero: Pick<Hero, 'bones'>, clip?: HeroClip, sample = 0, added: readonly HeroClip[] = []): Matrix4[] {
  const move = hero.bones.map((b) => b.move.clone()), turn = hero.bones.map((b) => b.turn.clone());
  for (const [c, at] of [...(clip ? [[clip, sample] as const] : []), ...added.map((c) => [c, 0] as const)]) {
    const a = Math.floor(at), last = c.samples - 1, i = Math.min(a, last), j = a < last ? a + 1 : c.from ?? last, part = at - a;
    for (const t of c.tracks) {
      if (t.turn) {
        const one = t.turn.length === 4, q = new Quaternion().fromArray(t.turn, one ? 0 : i * 4).normalize().slerp(new Quaternion().fromArray(t.turn, one ? 0 : j * 4).normalize(), part);
        if (c.added) turn[t.bone]!.multiply(q); else turn[t.bone]!.copy(q);
      } else if (t.move) {
        const one = t.move.length === 3, v = new Vector3().fromArray(t.move, one ? 0 : i * 3).lerp(new Vector3().fromArray(t.move, one ? 0 : j * 3), part);
        if (c.added) move[t.bone]!.add(v); else move[t.bone]!.copy(v);
      }
    }
  }
  const world: Matrix4[] = [];
  return hero.bones.map((b, i) => {
    const m = new Matrix4().compose(move[i]!, turn[i]!, b.scale);
    world.push(b.parent < 0 ? m : m.premultiply(world[b.parent]!));
    return world[i]!.clone().multiply(b.inverse);
  });
}

/** The surface as the bones hold it. */
export function skin(s: HeroSurface, bones: readonly Matrix4[]): { position: Float32Array; normal: Float32Array } {
  const position = new Float32Array(s.position.length), normal = new Float32Array(s.normal.length);
  for (let i = 0; i < s.paint.length; i++) {
    const x = s.position[i * 3]!, y = s.position[i * 3 + 1]!, z = s.position[i * 3 + 2]!, a = s.normal[i * 3]!, b = s.normal[i * 3 + 1]!, c = s.normal[i * 3 + 2]!;
    for (let k = 0; k < 4; k++) {
      const w = s.weights[i * 4 + k]!;
      if (w === 0) continue;
      const m = bones[s.bones[i * 4 + k]!]!.elements;
      for (let r = 0; r < 3; r++) { position[i * 3 + r]! += w * (m[r]! * x + m[r + 4]! * y + m[r + 8]! * z + m[r + 12]!); normal[i * 3 + r]! += w * (m[r]! * a + m[r + 4]! * b + m[r + 8]! * c); }
    }
  }
  return { position, normal };
}

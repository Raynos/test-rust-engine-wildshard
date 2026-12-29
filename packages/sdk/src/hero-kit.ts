// Turns a game's own body into a hero: its surface made lighter, its movements recorded, its pictures in one.
// A recipe such as `heroes/<name>.ts` in a zone's folder says which game, which bones and which movements.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BufferGeometry, Object3D, SkinnedMesh } from 'three';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { MeshoptSimplifier } from './meshopt.ts';
import { poseHero, skin, type Drive, type Hero, type HeroBone, type HeroClip, type HeroLevel, type HeroPaint, type HeroPicture, type HeroSurface, type HeroTrack, type Joint } from './hero.ts';
import { WHITE } from './life.ts';
import { decodePng, encodePng, type Pixels } from './png.ts';

export type { Hero, HeroBone, HeroClip, HeroPaint, HeroSurface, Joint } from './hero.ts';

export interface HeroRecipe<Room = unknown> {
  name: string;
  /** Lines that export what the recipe needs from the game. Empty: it comes out of none, and `heroOf` in `hero-code.ts` makes it. */
  imports: string;
  /** The same for a second game, if something comes from there: `--also <folder>`. */
  also?: string;
  /** What to give as `--from <folder>`, if something comes from neither game. */
  from?: string;
  make(room: Room, folder: string, also: unknown, from?: string): Promise<Hero>;
}

/** A bone to record: where it is in the world now, and which one it hangs on in the hero. */
export interface Watched { name: string; under?: string; joint?: Joint; at: Object3D }
/** Where every bone was at one moment, each from its parent. */
export type Shot = { move: Vector3; turn: Quaternion }[];

export class Recorder {
  readonly bones: readonly Watched[];
  readonly #parents: number[];
  readonly #root: Object3D;
  /** `root` stands at the feet and faces +Z. The whole body may travel: only what it does within itself is kept. */
  constructor(root: Object3D, bones: readonly Watched[]) {
    this.#root = root; this.bones = bones;
    this.#parents = bones.map((b, i) => {
      const at = b.under === undefined ? -1 : bones.findIndex((o) => o.name === b.under);
      if (b.under !== undefined && (at < 0 || at >= i)) throw new Error(`${b.name} hangs on ${b.under}, which must stand before it in the list`);
      return at;
    });
  }
  take(): Shot { return this.#read().map(({ move, turn }) => ({ move, turn })); }
  #read(): { move: Vector3; turn: Quaternion; scale: Vector3 }[] {
    this.#root.updateWorldMatrix(true, true);
    return this.bones.map((b, i) => {
      const above = this.#parents[i]! < 0 ? this.#root : this.bones[this.#parents[i]!]!.at, m = above.matrixWorld.clone().invert().multiply(b.at.matrixWorld);
      const move = new Vector3(), turn = new Quaternion(), scale = new Vector3();
      m.decompose(move, turn, scale);
      return { move, turn, scale };
    });
  }
  /** The bones as they are now. That is what a clip leaves out where it doesn't differ. */
  rest(inverse: (b: Watched) => Matrix4): HeroBone[] {
    return this.#read().map((r, i) => ({ name: this.bones[i]!.name, joint: this.bones[i]!.joint, parent: this.#parents[i]!, ...r, inverse: inverse(this.bones[i]!) }));
  }
}

/** Makes a loop of shots that don't quite meet: the last ones slide over into those that came `before` the first. */
export function loop(shots: readonly Shot[], before: readonly Shot[], which: (bone: number) => boolean = () => true): Shot[] {
  const from = shots.length - before.length;
  return shots.map((shot, i) => {
    if (i < from) return shot;
    const u = (i - from + 1) / (before.length + 1), part = u * u * (3 - 2 * u);
    return shot.map((b, k) => { const o = before[i - from]![k]!; return which(k) ? { move: b.move.clone().lerp(o.move, part), turn: b.turn.clone().slerp(o.turn, part) } : b; });
  });
}
/** Takes the whip out of cloth: each shot goes half way to the middle of its neighbours, `times` over. In a loop the ends are neighbours. */
export function soften(shots: readonly Shot[], which: (bone: number) => boolean, times: number, round: boolean): Shot[] {
  let now = [...shots];
  const n = now.length;
  for (; times > 0; times--) now = now.map((shot, i) => {
    const a = now[round ? (i + n - 1) % n : Math.max(0, i - 1)]!, c = now[round ? (i + 1) % n : Math.min(n - 1, i + 1)]!;
    return shot.map((b, k) => (which(k) ? { move: a[k]!.move.clone().lerp(c[k]!.move, 0.5).lerp(b.move, 0.5), turn: a[k]!.turn.clone().slerp(c[k]!.turn, 0.5).slerp(b.turn, 0.5) } : b));
  });
  return now;
}
/** What `shots` do on top of `plain`, to be added to any other pose. */
export function beyond(shots: readonly Shot[], plain: readonly Shot[]): Shot[] {
  return shots.map((s, k) => s.map((b, i) => ({ move: b.move.clone().sub(plain[k]![i]!.move), turn: plain[k]![i]!.turn.clone().invert().multiply(b.turn) })));
}

export interface ClipShape { name: string; drive: Drive; seconds: number; speed: number; added?: boolean; from?: number; strides?: number; stride?: number; feet?: readonly [number, number, number, number] }
/** Shots as a clip. Bones that stay at rest get no track, and those that only hold still get one sample. */
export function clipOf(shape: ClipShape, shots: readonly Shot[], rest: readonly HeroBone[]): HeroClip {
  const tracks: HeroTrack[] = [], still = new Quaternion(), here = new Vector3();
  rest.forEach((b, bone) => {
    const turns = shots.map((s) => s[bone]!.turn.clone()), moves = shots.map((s) => s[bone]!.move), turn = shape.added ? still : b.turn, move = shape.added ? here : b.move;
    // q and -q are the same turn. Neighbours must be on the same side, for whoever draws a line between them.
    turns.forEach((q, i) => { if (q.dot(i ? turns[i - 1]! : turn) < 0) q.set(-q.x, -q.y, -q.z, -q.w); });
    const alike = (a: Quaternion, c: Quaternion): boolean => a.angleTo(c) < 5e-4, near = (a: Vector3, c: Vector3): boolean => a.distanceTo(c) < 1e-4;
    const stays = turns.every((q) => alike(q, turns[0]!)), holds = moves.every((v) => near(v, moves[0]!));
    if (!stays || !alike(turns[0]!, turn)) tracks.push({ bone, turn: Float32Array.from((stays ? turns.slice(0, 1) : turns).flatMap((q) => q.toArray())) });
    if (!holds || !near(moves[0]!, move)) tracks.push({ bone, move: Float32Array.from((holds ? moves.slice(0, 1) : moves).flatMap((v) => v.toArray())) });
  });
  return { ...shape, samples: shots.length, tracks };
}

/** A game's mesh as a surface. `keep` picks triangles by their first corner; `bone` gives the hero's bone for one of the game's. */
export function surfaceOf(mesh: SkinnedMesh, parts: { keep(corner: number): boolean; bone(name: string): number; paint(corner: number): number; finish(corner: number): readonly [number, number, number] }): { surface: HeroSurface; index: Uint32Array; /** The game's corner for each of ours. */ from: number[] } {
  const g = mesh.geometry as BufferGeometry, get = (name: string) => { const a = g.getAttribute(name); if (!a) throw new Error(`The mesh has no ${name}`); return a; };
  const position = get('position'), normal = get('normal'), uv = get('uv'), si = get('skinIndex'), sw = get('skinWeight'), index: number[] = [], used = new Map<number, number>();
  const corners = g.index!;
  for (let i = 0; i < corners.count; i += 3) {
    if (!parts.keep(corners.getX(i))) continue;
    for (let k = 0; k < 3; k++) { const v = corners.getX(i + k); if (!used.has(v)) used.set(v, used.size); index.push(used.get(v)!); }
  }
  const s = blank(used.size), names = mesh.skeleton.bones.map((b) => b.name);
  for (const [v, i] of used) {
    s.position.set([position.getX(v), position.getY(v), position.getZ(v)], i * 3);
    s.normal.set(new Vector3(normal.getX(v), normal.getY(v), normal.getZ(v)).normalize().toArray(), i * 3);
    s.uv.set([uv.getX(v), uv.getY(v)], i * 2);
    s.finish.set(parts.finish(v), i * 3);
    s.paint[i] = parts.paint(v);
    for (let k = 0; k < 4; k++) { const w = sw.getComponent(v, k); if (w > 0) { s.bones[i * 4 + k] = parts.bone(names[si.getComponent(v, k)]!); s.weights[i * 4 + k] = w; } }
  }
  return { surface: s, index: Uint32Array.from(index), from: [...used.keys()] };
}
/** The most metres by which a shot moves the surface to another place than the game does at this moment. */
export function offBy(mesh: SkinnedMesh, root: Object3D, body: { surface: HeroSurface; from: readonly number[] }, rest: readonly HeroBone[], shot: Shot): number {
  root.updateMatrixWorld(true);     // Not updateWorldMatrix: that leaves the mesh's own inverse as it was.
  const clip = clipOf({ name: '', drive: 'time', seconds: 1, speed: 0 }, [shot], rest), ours = skin(body.surface, poseHero({ bones: [...rest] }, clip)).position, back = root.matrixWorld.clone().invert(), p = new Vector3(), q = new Vector3();
  return body.from.reduce((most, v, i) => Math.max(most, mesh.getVertexPosition(v, p).applyMatrix4(mesh.matrixWorld).applyMatrix4(back).distanceTo(q.fromArray(ours, i * 3))), 0);
}
export const blank = (n: number): HeroSurface => ({ position: new Float32Array(n * 3), normal: new Float32Array(n * 3), uv: new Float32Array(n * 2), bones: new Uint8Array(n * 4), weights: new Float32Array(n * 4), finish: new Float32Array(n * 3), paint: new Uint8Array(n) });

export function joinSurfaces(parts: readonly { surface: HeroSurface; index: Uint32Array }[]): { surface: HeroSurface; index: Uint32Array } {
  const starts: number[] = [];
  let n = 0;
  for (const p of parts) { starts.push(n); n += p.surface.paint.length; }
  const all = blank(n);
  parts.forEach(({ surface: s }, i) => {
    const at = starts[i]!;
    for (const [k, wide] of [['position', 3], ['normal', 3], ['uv', 2], ['bones', 4], ['weights', 4], ['finish', 3], ['paint', 1]] as const) all[k].set(s[k], at * wide);
  });
  return { surface: all, index: Uint32Array.from(parts.flatMap((p, i) => Array.from(p.index, (v) => v + starts[i]!))) };
}

/** Only the paints that some corner has. The corners get their new numbers. */
export function usedPaints(surface: HeroSurface, paints: readonly HeroPaint[]): HeroPaint[] {
  const used = [...new Set(surface.paint)].sort((a, b) => a - b);
  surface.paint.forEach((p, i) => { surface.paint[i] = used.indexOf(p); });
  return used.map((p) => paints[p]!);
}

/** The top of the head at rest, in metres. */
export const tallOf = (surface: HeroSurface, bones: readonly HeroBone[]): number => skin(surface, poseHero({ bones: [...bones] })).position.reduce((top, v, i) => (i % 3 === 1 ? Math.max(top, v) : top), 0);

/** Fewer triangles, on the same corners. A corner may only go where the surface, its colours and its bones agree. From afar (`far`)
 *  it may also go over a seam. */
export async function lighter(surface: HeroSurface, index: Uint32Array, bones: readonly HeroBone[], triangles: number, far = false): Promise<HeroLevel> {
  if (index.length <= triangles * 3) return { index, error: 0 };
  await MeshoptSimplifier.ready;
  const n = surface.paint.length, wide = 9, more = new Float32Array(n * wide), joint = bones.map((b) => new Vector3().setFromMatrixPosition(b.inverse.clone().invert()));
  for (let i = 0; i < n; i++) {
    more.set(surface.normal.subarray(i * 3, i * 3 + 3), i * wide);
    more.set(surface.uv.subarray(i * 2, i * 2 + 2), i * wide + 3);
    more[i * wide + 5] = surface.finish[i * 3]!;
    // Bones as a place: the middle of the joints that move this corner.
    for (let k = 0; k < 4; k++) { const b = joint[surface.bones[i * 4 + k]!]!, w = surface.weights[i * 4 + k]!; more[i * wide + 6]! += b.x * w; more[i * wide + 7]! += b.y * w; more[i * wide + 8]! += b.z * w; }
  }
  const [less, error]: [Uint32Array, number] = MeshoptSimplifier.simplifyWithAttributes(index, surface.position, 3, more, wide, [0.25, 0.25, 0.25, 1.5, 1.5, 0.1, 0.5, 0.5, 0.5], null, Math.floor(triangles) * 3, 1, far ? ['Permissive'] : []);
  return { index: less, error: error * MeshoptSimplifier.getScale(surface.position, 3) };
}

/** Drops corners that no level uses and puts the rest in the order in which they are first drawn. */
export function tidy(surface: HeroSurface, levels: readonly HeroLevel[]): { surface: HeroSurface; levels: HeroLevel[] } {
  const at = new Map<number, number>(), out = levels.map((l) => ({ ...l, index: l.index.map((v) => { if (!at.has(v)) at.set(v, at.size); return at.get(v)!; }) })), s = blank(at.size);
  for (const [v, i] of at) for (const [k, wide] of [['position', 3], ['normal', 3], ['uv', 2], ['bones', 4], ['weights', 4], ['finish', 3], ['paint', 1]] as const) s[k].set(surface[k].subarray(v * wide, (v + 1) * wide), i * wide);
  return { surface: s, levels: out };
}

/** `tidy` for a hero that others know already: far steps are added behind what is there, and no byte of its near steps changes. So the
 *  near ones get the first corners, and a far corner outside of their box, in which places are rounded, goes to its edge (some mm). */
export function tidyBehind(surface: HeroSurface, near: readonly HeroLevel[], far: readonly HeroLevel[]): { surface: HeroSurface; levels: HeroLevel[] } {
  const out = tidy(surface, [...near, ...far]), at = out.surface.position, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const own = 1 + out.levels.slice(0, near.length).reduce((most, l) => l.index.reduce((m, v) => Math.max(m, v), most), -1);
  for (let i = 0; i < own * 3; i++) { lo[i % 3] = Math.min(lo[i % 3]!, at[i]!); hi[i % 3] = Math.max(hi[i % 3]!, at[i]!); }
  for (let i = own * 3; i < at.length; i++) at[i] = Math.max(lo[i % 3]!, Math.min(hi[i % 3]!, at[i]!));
  return out;
}

const tool = (name: string, args: string[]): void => {
  const run = spawnSync(name, args, { encoding: 'utf8' });
  if (run.error || run.status !== 0) throw new Error(`${name} didn't work: ${run.error?.message ?? run.stderr}\n  Fix: install Google's WebP tools, such as with \`brew install webp\``);
};
/** The pixels of a WebP file, in another size if you like. */
export function readWebp(file: string, size?: readonly [number, number]): Pixels {
  const tmp = mkdtempSync(join(tmpdir(), 'hero-')), png = join(tmp, 'a.png');
  try { tool('dwebp', ['-quiet', ...(size ? ['-scale', String(size[0]), String(size[1])] : []), file, '-o', png]); return decodePng(readFileSync(png)); } finally { rmSync(tmp, { recursive: true, force: true }); }
}
/** The pixels of a WebP picture that is in memory. */
export function readWebpBytes(bytes: Uint8Array): Pixels {
  // Whoever is made in code has this one, and needs no tools of Google's.
  if (Buffer.from(bytes).equals(Buffer.from(WHITE, 'base64'))) return { data: new Uint8Array(4 * 4 * 4).fill(255), width: 4, height: 4 };
  const tmp = mkdtempSync(join(tmpdir(), 'hero-')), file = join(tmp, 'a.webp');
  try { writeFileSync(file, bytes); return readWebp(file); } finally { rmSync(tmp, { recursive: true, force: true }); }
}
export function writeWebp(p: Pixels, quality: number): HeroPicture {
  const tmp = mkdtempSync(join(tmpdir(), 'hero-')), png = join(tmp, 'a.png'), webp = join(tmp, 'a.webp');
  try {
    writeFileSync(png, encodePng(p));
    tool('cwebp', ['-quiet', '-exact', '-sharp_yuv', '-m', '6', '-q', String(quality), '-alpha_q', '90', png, '-o', webp]);
    return { bytes: readFileSync(webp), width: p.width, height: p.height };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

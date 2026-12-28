// The corners of a body, the steps from near to far, and what its bones do at a moment.
import type { Bone, Corners } from '@engine2/sdk/life';
import { Matrix4, Quaternion, Vector3, type Bone as Joint, type BufferGeometry, type Mesh, type Object3D, type SkinnedMesh } from 'three';
// @ts-expect-error three ships no types for it
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

/** What a corner is of: bits 1 and up of its kind. `look.wgsl` reads it. */
export const KIND = { body: 0, prop: 2, beast: 4 } as const;
/** That game looks to -z and the engine to +z: half a turn round the way up. */
const TURN = [-1, 1, -1] as const;
/** Colours are kept as the eye sees them, so that 256 steps are enough. */
const seen = (v: number): number => Math.min(1, Math.max(0, v)) ** (1 / 2.2);

/** How open an eye usually is, and how high it is in the resting body. */
const OPEN = 0.9, EYE = 1.664;
const open = (p: Vector3, part: number): Vector3 => p.setY(p.y + (EYE - p.y) * (1 - OPEN) * part);

export class Sheet {
  readonly position: number[] = []; readonly normal: number[] = []; readonly bones: number[] = []; readonly weights: number[] = []; readonly colour: number[] = []; readonly stuff: number[] = []; readonly kind: number[] = [];
  get length(): number { return this.kind.length; }
  done(): Corners {
    const f = (a: number[]): Float32Array => Float32Array.from(a);
    return { position: f(this.position), normal: f(this.normal), uv: new Float32Array(this.length * 2), bones: Uint8Array.from(this.bones), weights: f(this.weights), colour: f(this.colour), stuff: f(this.stuff), kind: Uint16Array.from(this.kind) };
  }
  #corner(p: Vector3, n: Vector3, bones: number[], weights: number[], colour: number[], stuff: number[], kind: number): void {
    this.position.push(p.x * TURN[0], p.y, p.z * TURN[2]); this.normal.push(n.x * TURN[0], n.y, n.z * TURN[2]);
    this.bones.push(...bones); this.weights.push(...weights); this.colour.push(...colour); this.stuff.push(...stuff); this.kind.push(kind);
  }
  /**
   * A body as its game has it. An eye closes there by getting flat, and a bone of ours has one size for all three ways. So the
   * eye is as open as it usually is from the beginning, and a blink makes it smaller all round.
   */
  body(g: BufferGeometry, eyes: readonly number[]): number {
    const from = this.length, get = (n: string) => g.getAttribute(n), P = get('position'), N = get('normal'), C = get('color'), F = get('aFin'), I = get('skinIndex'), W = get('skinWeight'), p = new Vector3(), n = new Vector3();
    for (let i = 0; i < P.count; i++) this.#corner(open(p.fromBufferAttribute(P, i), [0, 1, 2, 3].reduce((s, k) => s + (eyes.includes(I.getComponent(i, k)) ? W.getComponent(i, k) : 0), 0)), n.fromBufferAttribute(N, i), [0, 1, 2, 3].map((k) => I.getComponent(i, k)), [0, 1, 2, 3].map((k) => W.getComponent(i, k)), [seen(C.getX(i)), seen(C.getY(i)), seen(C.getZ(i)), 1], [F.getX(i) / 8, 0, 0], KIND.body);
    return from;
  }
  /** A camel with its load. Its surfaces are numbered there: coat, leather, wool, brass, a wet eye, a rug, a roll. A rug has a place on the loom besides, and a lamp glows by what its colour lacks. */
  beast(g: BufferGeometry): number {
    const from = this.length, get = (n: string) => g.getAttribute(n), P = get('position'), N = get('normal'), C = get('color'), I = get('skinIndex'), W = get('skinWeight'), S = get('finish'), T = get('weft'), L = get('aGlow'), p = new Vector3(), n = new Vector3();
    for (let i = 0; i < P.count; i++) this.#corner(p.fromBufferAttribute(P, i), n.fromBufferAttribute(N, i), [0, 1, 2, 3].map((k) => I.getComponent(i, k)), [0, 1, 2, 3].map((k) => W.getComponent(i, k)), [seen(C.getX(i)), seen(C.getY(i)), seen(C.getZ(i)), 1 - Math.min(1, L.getX(i))], [S.getX(i) / 8, T.getX(i), T.getY(i)], KIND.beast);
    return from;
  }
  /** A thing that hangs on one bone. What has no surface of its own is dull, smooth or steel. `at`: from its own place to that of the resting body, or to the bone that is its own. */
  prop(g: BufferGeometry, bone: number, at: Matrix4, finish: { roughness?: number; metalness?: number } = {}): number {
    const from = this.length, P = g.getAttribute('position'), N = g.getAttribute('normal'), C = g.getAttribute('color'), S = g.getAttribute('aSurf'), plain = (finish.metalness ?? 0) > 0.5 ? 9 : (finish.roughness ?? 1) < 0.6 ? 8 : 7, p = new Vector3(), n = new Vector3();
    for (let i = 0; i < P.count; i++) this.#corner(p.fromBufferAttribute(P, i).applyMatrix4(at), n.fromBufferAttribute(N, i).transformDirection(at), [bone, 0, 0, 0], [1, 0, 0, 0], [seen(C.getX(i)), seen(C.getY(i)), seen(C.getZ(i)), 1], [(S ? S.getX(i) : plain) / 16, 0, 0], KIND.prop);
    return from;
  }
}

/** Fewer triangles over the same corners. Nothing opens: corners are only drawn together. `stare`: how much more a face counts. */
export async function fewer(sheet: Sheet, index: Uint32Array, many: number, face: (corner: number) => boolean, stare = 1, far = false): Promise<Uint32Array> {
  if (index.length <= many * 3) return index;
  await MeshoptSimplifier.ready;
  const at = new Map<number, number>(), was: number[] = []; const own = Uint32Array.from(index, (v) => { let k = at.get(v); if (k === undefined) { k = was.length; at.set(v, k); was.push(v); } return k; });
  const wide = 7, place = new Float32Array(was.length * 3), more = new Float32Array(was.length * wide), middle = [0, 1.66, 0];
  was.forEach((v, i) => {
    const near = face(v) ? stare : 1;
    for (let k = 0; k < 3; k++) { place[i * 3 + k] = middle[k]! + (sheet.position[v * 3 + k]! - middle[k]!) * near; more[i * wide + k] = sheet.normal[v * 3 + k]!; more[i * wide + 3 + k] = sheet.colour[v * 4 + k]!; }
    more[i * wide + 6] = sheet.stuff[v * 3]! * 4;
  });
  const flags = far ? ['Permissive', 'Prune'] : ['Permissive'];
  const [less] = MeshoptSimplifier.simplifyWithAttributes(own, place, 3, more, wide, [0.2, 0.2, 0.2, 0.5, 0.5, 0.5, 0.4], null, many * 3, 1, flags as never) as [Uint32Array, number];
  return less.map((v) => was[v]!);
}
export const joined = (...a: ArrayLike<number>[]): Uint32Array => { const out = new Uint32Array(a.reduce((n, l) => n + l.length, 0)); let at = 0; for (const l of a) { out.set(l, at); at += l.length; } return out; };
export const all = (g: BufferGeometry, from: number, index: ArrayLike<number> | undefined = g.index?.array): Uint32Array => Uint32Array.from(index ?? { length: g.getAttribute('position').count }, index ? (v) => v + from : (_, i) => i + from);

// ---- moments

/** Where every bone is, from the one it hangs on. */
export type Shot = { move: Vector3; turn: Quaternion; size: Vector3 }[];
/** The body's own bones, then one for the tool and one for what else is in a hand. */
export class Frame {
  readonly mesh: SkinnedMesh; readonly root: Object3D; readonly many: number; readonly lids: number[];
  readonly #parents: number[]; readonly #inverse: Matrix4[];
  constructor(mesh: SkinnedMesh, root: Object3D) {
    this.mesh = mesh; this.root = root; const bones = mesh.skeleton.bones;
    this.#parents = bones.map((b) => bones.indexOf(b.parent as Joint)); this.#inverse = mesh.skeleton.boneInverses; this.many = bones.length + 2; this.lids = ['lidL', 'lidR'].map((n) => bones.findIndex((b) => b.name === n)).filter((i) => i >= 0);
  }
  /** From a bone's place to that of the resting body. */
  rest(bone: number): Matrix4 { return this.#inverse[bone]!.clone().invert(); }
  bone(o: Object3D | null): number { return this.mesh.skeleton.bones.indexOf(o as Joint); }
  /** The bone that something hangs on, and where it is from there. */
  hangs(o: Object3D): { bone: number; at: Matrix4 } { const at = new Matrix4(); for (let p: Object3D | null = o; p; p = p.parent) { const bone = this.bone(p); if (bone >= 0) return { bone, at }; p.updateMatrix(); at.premultiply(p.matrix); } throw new Error('Something hangs on no bone'); }
  joints(names: readonly string[]): Bone[] {
    return [...this.#parents.map((parent, i): Bone => { const p = new Vector3().setFromMatrixPosition(this.rest(i)); return { joint: [p.x * TURN[0], p.y, p.z * TURN[2]], ...(parent >= 0 ? { parent } : {}), name: names[i]! }; }), { joint: [0, 0, 0] }, { joint: [0, 0, 0] }];
  }
  /** `held`: the two things that are moved by themselves. One that can't be seen is as small as nothing. */
  take(held: readonly (Object3D | undefined)[] = []): Shot {
    this.root.updateWorldMatrix(true, true); const back = this.root.matrixWorld.clone().invert(), made = (m: Matrix4): Shot[number] => { const s = { move: new Vector3(), turn: new Quaternion(), size: new Vector3() }; m.decompose(s.move, s.turn, s.size); return s; };
    const shot = this.mesh.skeleton.bones.map((b, i) => made(this.#parents[i]! < 0 ? back.clone().multiply(b.matrixWorld) : b.parent!.matrixWorld.clone().invert().multiply(b.matrixWorld)));
    for (const l of this.lids) shot[l]!.size.setScalar(shot[l]!.size.y / OPEN);
    for (const k of [0, 1]) { const o = held[k]; shot.push(!o ? { move: new Vector3(), turn: new Quaternion(), size: new Vector3(1, 1, 1) } : o.visible ? made(back.clone().multiply(o.matrixWorld)) : { move: new Vector3(), turn: new Quaternion(), size: new Vector3() }); }
    return shot;
  }
  static between(a: Shot, b: Shot, w: number): Shot { return a.map((s, i) => ({ move: s.move.clone().lerp(b[i]!.move, w), turn: s.turn.clone().slerp(b[i]!.turn, w), size: s.size.clone().lerp(b[i]!.size, w) })); }
  /** Three rows of four for each bone, as the engine wants them. */
  moment(shot: Shot): Float32Array {
    const out = new Float32Array(this.many * 12), world: Matrix4[] = [];
    shot.forEach((s, i) => {
      const m = new Matrix4().compose(s.move, s.turn, s.size), up = this.#parents[i] ?? -1; if (up >= 0) m.premultiply(world[up]!); world.push(m);
      const e = (i < this.#inverse.length ? m.clone().multiply(this.#inverse[i]!) : m).elements;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[i * 12 + r * 4 + c] = e[c * 4 + r]! * TURN[r]! * (c < 3 ? TURN[c]! : 1);
    });
    return out;
  }
}
/** The things that somebody carries: every mesh below a bone that isn't the body itself. */
export function carried(of: SkinnedMesh): Mesh[] { const out: Mesh[] = []; of.traverse((o) => { if ((o as Mesh).isMesh && o !== of) out.push(o as Mesh); }); return out; }

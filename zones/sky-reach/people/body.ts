// The corners of a body, the steps from near to far, and what its bones do at a moment.
import type { Bone, Corners } from '@engine2/sdk/life';
import { Matrix4, Quaternion, Vector3, type Bone as Joint, type BufferGeometry, type Mesh, type Object3D, type SkinnedMesh } from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

/** All corners of all bodies. A corner's kind is that game's own number for what it is made of, one bit further up. `look.wgsl` reads it. */
export class Sheet {
  readonly position: number[] = []; readonly normal: number[] = []; readonly bones: number[] = []; readonly weights: number[] = []; readonly colour: number[] = []; readonly stuff: number[] = []; readonly kind: number[] = [];
  get length(): number { return this.kind.length; }
  done(): Corners {
    const f = (a: number[]): Float32Array => Float32Array.from(a);
    return { position: f(this.position), normal: f(this.normal), uv: new Float32Array(this.length * 2), bones: Uint8Array.from(this.bones), weights: f(this.weights), colour: f(this.colour), stuff: f(this.stuff), kind: Uint16Array.from(this.kind) };
  }
  /** A body, or a thing that hangs on `bone`: `at` takes it from its own place to that of the resting body, or of a bone that is its own. */
  add(g: BufferGeometry, bone = -1, at = new Matrix4()): number {
    const from = this.length, get = (n: string) => g.getAttribute(n), P = get('position'), N = get('normal'), C = get('color'), M = get('aMat'), I = get('skinIndex'), W = get('skinWeight'), p = new Vector3(), n = new Vector3();
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).applyMatrix4(at); n.fromBufferAttribute(N, i).transformDirection(at);
      this.position.push(p.x, p.y, p.z); this.normal.push(n.x, n.y, n.z);
      this.bones.push(...(bone < 0 ? [0, 1, 2, 3].map((k) => I.getComponent(i, k)) : [bone, 0, 0, 0])); this.weights.push(...(bone < 0 ? [0, 1, 2, 3].map((k) => W.getComponent(i, k)) : [1, 0, 0, 0]));
      this.colour.push(C.getX(i), C.getY(i), C.getZ(i), C.getW(i)); this.stuff.push(M.getY(i), M.getZ(i), M.getW(i)); this.kind.push(Math.round(M.getX(i) * 255) << 1);
    }
    return from;
  }
  /** The same corner once more, made of something else. */
  #again = new Map<string, number>();
  as(corner: number, kind: number): number {
    if (this.kind[corner] === kind) return corner; const key = `${corner} ${kind}`; let n = this.#again.get(key);
    if (n === undefined) { n = this.length; const copy = (a: number[], wide: number): void => { for (let k = 0; k < wide; k++) a.push(a[corner * wide + k]!); }; copy(this.position, 3); copy(this.normal, 3); copy(this.bones, 4); copy(this.weights, 4); copy(this.colour, 4); copy(this.stuff, 3); this.kind.push(kind); this.#again.set(key, n); }
    return n;
  }
}

/** Fewer triangles over the same corners. Nothing opens: corners are only drawn together. `stare`: how much more a face counts. */
export async function fewer(sheet: Sheet, index: Uint32Array, many: number, face: (corner: number) => boolean, stare = 1, far = false): Promise<Uint32Array> {
  if (index.length <= many * 3) return index;
  await MeshoptSimplifier.ready;
  const at = new Map<number, number>(), was: number[] = []; const own = Uint32Array.from(index, (v) => { let k = at.get(v); if (k === undefined) { k = was.length; at.set(v, k); was.push(v); } return k; });
  const wide = 8, place = new Float32Array(was.length * 3), more = new Float32Array(was.length * wide), middle = [0, 1.6, 0];
  was.forEach((v, i) => {
    const near = face(v) ? stare : 1;
    for (let k = 0; k < 3; k++) { place[i * 3 + k] = middle[k]! + (sheet.position[v * 3 + k]! - middle[k]!) * near; more[i * wide + k] = sheet.normal[v * 3 + k]!; more[i * wide + 3 + k] = sheet.colour[v * 4 + k]!; }
    more[i * wide + 6] = sheet.kind[v]! * 7; more[i * wide + 7] = sheet.colour[v * 4 + 3]!;
  });
  const flags = far ? ['Permissive', 'Prune'] : ['Permissive'];
  const [less] = MeshoptSimplifier.simplifyWithAttributes(own, place, 3, more, wide, [0.2, 0.2, 0.2, 0.5, 0.5, 0.5, 0.3, 0.2], null, many * 3, 1, flags as never) as [Uint32Array, number];
  const out = less.map((v) => was[v]!);
  // A triangle is of one thing: what most of its corners are of.
  for (let i = 0; i < out.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => sheet.kind[out[i + k]!]!), kind = b === c ? b! : a!; for (let k = 0; k < 3; k++) out[i + k] = sheet.as(out[i + k]!, kind); }
  return out;
}
export const joined = (...a: ArrayLike<number>[]): Uint32Array => { const out = new Uint32Array(a.reduce((n, l) => n + l.length, 0)); let at = 0; for (const l of a) { out.set(l, at); at += l.length; } return out; };
export const all = (g: BufferGeometry, from: number): Uint32Array => Uint32Array.from(g.index?.array ?? { length: g.getAttribute('position').count }, g.index ? (v) => v + from : (_, i) => i + from);

// ---- moments

/** Where every bone is, from the one it hangs on. */
export type Shot = { move: Vector3; turn: Quaternion; size: Vector3 }[];
/** Something that is moved by itself, and whether it is there just now. */
export interface Held { mesh: Mesh; there(): boolean }
/** Bones of their own for so many things that somebody has. */
export const HANDS = 4;
export class Frame {
  readonly mesh: SkinnedMesh; readonly many: number; readonly #parents: number[]; readonly #inverse: Matrix4[]; readonly #lids: number[];
  constructor(mesh: SkinnedMesh) {
    this.mesh = mesh; const bones = mesh.skeleton.bones;
    this.#parents = bones.map((b) => bones.indexOf(b.parent as Joint)); this.#inverse = mesh.skeleton.boneInverses; this.many = bones.length + HANDS; this.#lids = ['lidL', 'lidR'].map((n) => bones.findIndex((b) => b.name === n));
  }
  /** From a bone's place to that of the resting body. */
  rest(bone: number): Matrix4 { return this.#inverse[bone]!.clone().invert(); }
  /** The bone that something hangs on, and where it is from there. */
  hangs(o: Object3D): { bone: number; at: Matrix4 } { const at = new Matrix4(); for (let p: Object3D | null = o; p; p = p.parent) { const bone = this.mesh.skeleton.bones.indexOf(p as Joint); if (bone >= 0) return { bone, at }; p.updateMatrix(); at.premultiply(p.matrix); } throw new Error('Something hangs on no bone'); }
  joints(): Bone[] {
    return [...this.#parents.map((parent, i): Bone => { const p = new Vector3().setFromMatrixPosition(this.rest(i)); return { joint: [p.x, p.y, p.z], ...(parent >= 0 ? { parent } : {}), name: this.mesh.skeleton.bones[i]!.name }; }), ...Array.from({ length: HANDS }, () => ({ joint: [0, 0, 0] }))];
  }
  /** Seen from `root`: where the engine has them, as big as they are. An eye closes in that game by getting flat; a bone of ours has one size, so it gets small for that moment. */
  take(root: Matrix4, held: readonly Held[] = []): Shot {
    this.mesh.updateWorldMatrix(true, true); const back = root.clone().invert(), made = (m: Matrix4): Shot[number] => { const s = { move: new Vector3(), turn: new Quaternion(), size: new Vector3() }; m.decompose(s.move, s.turn, s.size); return s; };
    const shot = this.mesh.skeleton.bones.map((b, i) => made(this.#parents[i]! < 0 ? back.clone().multiply(b.matrixWorld) : b.parent!.matrixWorld.clone().invert().multiply(b.matrixWorld)));
    for (const l of this.#lids) shot[l]!.size.setScalar(shot[l]!.size.y);
    for (let k = 0; k < HANDS; k++) { const h = held[k]; if (!h) { shot.push({ move: new Vector3(), turn: new Quaternion(), size: new Vector3(1, 1, 1) }); continue; } h.mesh.updateWorldMatrix(true, false); const s = made(back.clone().multiply(h.mesh.matrixWorld)); if (!h.there()) s.size.setScalar(0); shot.push(s); }
    return shot;
  }
  static between(a: Shot, b: Shot, w: number): Shot { return a.map((s, i) => ({ move: s.move.clone().lerp(b[i]!.move, w), turn: s.turn.clone().slerp(b[i]!.turn, w), size: s.size.clone().lerp(b[i]!.size, w) })); }
  static apart(a: Shot, b: Shot): number { return a.reduce((n, s, i) => Math.max(n, s.turn.angleTo(b[i]!.turn) + s.move.distanceTo(b[i]!.move)), 0); }
  /** Three rows of four for each bone, as the engine wants them. */
  moment(shot: Shot): Float32Array {
    const out = new Float32Array(this.many * 12), world: Matrix4[] = [];
    shot.forEach((s, i) => {
      const m = new Matrix4().compose(s.move, s.turn, s.size), up = this.#parents[i] ?? -1; if (up >= 0) m.premultiply(world[up]!); world.push(m);
      const e = (i < this.#inverse.length ? m.clone().multiply(this.#inverse[i]!) : m).elements;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[i * 12 + r * 4 + c] = e[c * 4 + r]!;
    });
    return out;
  }
}

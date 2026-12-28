// The corners of a body, the steps from near to far, its pictures laid into one, and what its bones do at a moment.
import type { Bone, Corners, Pixels } from '@engine2/sdk/life';
import { Matrix4, Quaternion, Vector3, type Bone as Joint, type SkinnedMesh } from 'three';
// @ts-expect-error three ships no types for it
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

/** What a corner is of. `look.wgsl` reads it in bits 1 and 2 of its kind; bit 0 says that it has a place in the picture. */
export const PARTS = ['cloth', 'skin', 'hair', 'eye'] as const;
export type Part = (typeof PARTS)[number];

/** A body's file, as that game reads it. */
export interface Glb { position: Float32Array; normal: Float32Array; uv: Float32Array; joints: Uint16Array; weights: Float32Array; index: Uint32Array; groups: { name: string; start: number; count: number }[] }

/** All corners of all bodies. */
export class Sheet {
  readonly position: number[] = []; readonly normal: number[] = []; readonly uv: number[] = []; readonly bones: number[] = []; readonly weights: number[] = []; readonly kind: number[] = [];
  get length(): number { return this.kind.length; }
  done(): Corners {
    const f = (a: number[]): Float32Array => Float32Array.from(a), n = this.length;
    const colour = new Float32Array(n * 4).fill(1), stuff = new Float32Array(n * 3); for (const [v, o] of this.own) { colour.set(o.colour, v * 4); stuff.set(o.stuff, v * 3); }
    return { position: f(this.position), normal: f(this.normal), uv: f(this.uv), bones: Uint8Array.from(this.bones), weights: f(this.weights), colour, stuff, kind: Uint16Array.from(this.kind) };
  }
  /** One part of a body. `bone`: a bone's number there is which one here. */
  add(g: Glb, part: Part, bone: readonly number[]): Uint32Array {
    const at = new Map<number, number>(), out: number[] = [];
    for (const r of g.groups) if (r.name === part) for (let i = r.start; i < r.start + r.count; i++) {
      const v = g.index[i]!; let n = at.get(v);
      if (n === undefined) {
        at.set(v, n = this.length); this.kind.push(1 | PARTS.indexOf(part) << 1); this.uv.push(g.uv[v * 2]!, g.uv[v * 2 + 1]!);
        for (let k = 0; k < 3; k++) { this.position.push(g.position[v * 3 + k]!); this.normal.push(g.normal[v * 3 + k]!); }
        for (let k = 0; k < 4; k++) { this.bones.push(bone[g.joints[v * 4 + k]!]!); this.weights.push(g.weights[v * 4 + k]!); }
      }
      out.push(n);
    }
    return Uint32Array.from(out);
  }
  /** The same corner once more, a little aside. It keeps its place in the picture's own order by standing in `like`. */
  deeper(v: number, by: readonly number[]): number {
    const n = this.length; this.kind.push(this.kind[v]!); this.uv.push(this.uv[v * 2]!, this.uv[v * 2 + 1]!); this.like.set(n, v);
    for (let k = 0; k < 3; k++) { this.position.push(this.position[v * 3 + k]! + by[k]!); this.normal.push(this.normal[v * 3 + k]!); }
    for (let k = 0; k < 4; k++) { this.bones.push(this.bones[v * 4 + k]!); this.weights.push(this.weights[v * 4 + k]!); } return n;
  }
  /** Corners that have the picture of another one. */
  readonly like = new Map<number, number>();
  /** The numbers of corners that have some of their own: a horse's. */
  readonly own = new Map<number, { colour: readonly number[]; stuff: readonly number[] }>();
}

/** Which places nobody sees who goes round the resting body, a little below and above it: under a coat, inside a sleeve, behind the lips. */
export function hidden(sheet: Sheet, index: Uint32Array): (corner: number) => boolean {
  const P = sheet.position, STEP = 0.004, N = 640, WAYS = 56, some = new Set<string>(), place = (v: number): string => `${Math.round(P[v * 3]! * 5000)},${Math.round(P[v * 3 + 1]! * 5000)},${Math.round(P[v * 3 + 2]! * 5000)}`;
  for (let w = 0; w < WAYS; w++) {
    const y = 1 - 1.4 * (w + 0.5) / WAYS, r = Math.sqrt(1 - y * y), a = w * 2.39996, d = [Math.cos(a) * r, y, Math.sin(a) * r], l = Math.hypot(d[0]!, d[2]!), e = [d[2]! / l, 0, -d[0]! / l], f = [d[1]! * e[2]!, d[2]! * e[0]! - d[0]! * e[2]!, -d[1]! * e[0]!], deep = new Float32Array(N * N).fill(-1e9), of = new Int32Array(N * N).fill(-1);
    const at = (v: number): [number, number, number] => { const p = [P[v * 3]!, P[v * 3 + 1]! - 0.95, P[v * 3 + 2]!], dot = (q: number[]): number => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!; return [dot(e) / STEP + N / 2, dot(f) / STEP + N / 2, dot(d)]; };
    for (let i = 0; i < index.length; i += 3) {
      const [p, q, t] = [at(index[i]!), at(index[i + 1]!), at(index[i + 2]!)], area = (q[0] - p[0]) * (t[1] - p[1]) - (t[0] - p[0]) * (q[1] - p[1]); if (Math.abs(area) < 1e-9) continue;
      const put = (x: number, y: number, z: number): void => { const j = y * N + x; if (x >= 0 && y >= 0 && x < N && y < N && z > deep[j]!) { deep[j] = z; of[j] = i; } };
      // One that is smaller than a step counts at its middle.
      put(Math.floor((p[0] + q[0] + t[0]) / 3), Math.floor((p[1] + q[1] + t[1]) / 3), (p[2] + q[2] + t[2]) / 3);
      for (let y = Math.ceil(Math.min(p[1], q[1], t[1]) - 0.5); y + 0.5 <= Math.max(p[1], q[1], t[1]); y++) for (let x = Math.ceil(Math.min(p[0], q[0], t[0]) - 0.5); x + 0.5 <= Math.max(p[0], q[0], t[0]); x++) {
        const X = x + 0.5, Y = y + 0.5, u = ((q[0] - X) * (t[1] - Y) - (t[0] - X) * (q[1] - Y)) / area, v = ((t[0] - X) * (p[1] - Y) - (p[0] - X) * (t[1] - Y)) / area, k = 1 - u - v; if (u >= 0 && v >= 0 && k >= 0) put(x, y, u * p[2] + v * q[2] + k * t[2]);
      }
    }
    for (const i of of) if (i >= 0) for (let k = 0; k < 3; k++) some.add(place(index[i + k]!));
  }
  return (v) => !some.has(place(v));
}

/** How far in goes what is under something else, and what is behind the lips, in metres. */
const SINKS = 0.022, LIPS = 0.012, MOUTH = [1.5, 1.635] as const, BROW = 1.71;
/**
 * With fewer triangles a coat goes in here and there, and what is worn under it would look out. So from further off
 * whatever is hidden lies a little nearer to the middle of its limb, on corners of its own. Nothing is taken away.
 * `middle`: the middle of the body or limb beside a corner.
 */
export function sunk(sheet: Sheet, layers: readonly Uint32Array[], under: (corner: number) => boolean, middle: (corner: number) => readonly [number, number, number], face: (corner: number) => boolean): Uint32Array[] {
  const P = sheet.position, N = sheet.normal, down = new Map<number, number>();
  const deep = (v: number): number => {
    if (!under(v)) return v; const y = P[v * 3 + 1]!;
    if (face(v) && P[v * 3 + 2]! > 0.03 && y > MOUTH[0] && y < MOUTH[1]) return sheet.deeper(v, [0, 0, -LIPS]);
    if (face(v) && y < BROW && P[v * 3 + 2]! > 0) return v;
    // A lining looks to the middle and goes in along its own way; what looks out goes in against it.
    const m = middle(v), n = [N[v * 3]!, N[v * 3 + 1]!, N[v * 3 + 2]!], out = n.reduce((s, c, k) => s + c * (P[v * 3 + k]! - m[k]!), 0) > 0 ? -SINKS : SINKS; return sheet.deeper(v, n.map((c) => c * out));
  };
  return layers.map((l) => l.map((v) => { let n = down.get(v); if (n === undefined) down.set(v, n = deep(v)); return n; }));
}

/** Fewer triangles over the same corners. `stare`: how much more a face counts. */
export async function fewer(sheet: Sheet, index: Uint32Array, many: number, o: { stare?: number; far?: boolean; round?: boolean; picture?: number } = {}): Promise<Uint32Array> {
  many = Math.round(many); if (index.length <= many * 3) return index; if (many <= 0) return new Uint32Array(0);
  await MeshoptSimplifier.ready;
  const at = new Map<number, number>(), was: number[] = [], own = Uint32Array.from(index, (v) => { let k = at.get(v); if (k === undefined) { k = was.length; at.set(v, k); was.push(v); } return k; });
  const place = new Float32Array(was.length * 3), more = new Float32Array(was.length * 5), middle = [0, 1.64, 0], stare = o.stare ?? 1;
  was.forEach((v, i) => {
    const near = sheet.position[v * 3 + 1]! > 1.45 && (o.round || sheet.position[v * 3 + 2]! > 0) ? stare : 1;
    for (let k = 0; k < 3; k++) { place[i * 3 + k] = middle[k]! + (sheet.position[v * 3 + k]! - middle[k]!) * near; more[i * 5 + k] = sheet.normal[v * 3 + k]!; }
    more[i * 5 + 3] = sheet.uv[v * 2]!; more[i * 5 + 4] = sheet.uv[v * 2 + 1]!;
  });
  const [less] = MeshoptSimplifier.simplifyWithAttributes(own, place, 3, more, 5, [0.2, 0.2, 0.2, o.picture ?? 1, o.picture ?? 1], null, many * 3, 1, (o.far ? ['Permissive', 'Prune'] : ['Permissive']) as never) as [Uint32Array, number];
  return less.map((v) => was[v]!);
}
export const joined = (...a: ArrayLike<number>[]): Uint32Array => { const out = new Uint32Array(a.reduce((n, l) => n + l.length, 0)); let at = 0; for (const l of a) { out.set(l, at); at += l.length; } return out; };

// ---- the pictures

/** What is black round the pieces of a picture takes the colour of what is nearest: a triangle that was drawn together may go across it. */
export function filled(p: Pixels): Pixels {
  type Step = { w: number; h: number; c: Float32Array; n: Float32Array }; const steps: Step[] = [{ w: p.width, h: p.height, c: new Float32Array(p.width * p.height * 4), n: new Float32Array(p.width * p.height) }], data = new Uint8Array(p.data), first = steps[0]!;
  for (let i = 0; i < first.n.length; i++) if (data[i * 4]! + data[i * 4 + 1]! + data[i * 4 + 2]! > 6) { first.n[i] = 1; for (let k = 0; k < 4; k++) first.c[i * 4 + k] = data[i * 4 + k]!; }
  while (steps.at(-1)!.w > 1) { const a = steps.at(-1)!, w = a.w >> 1, h = Math.max(1, a.h >> 1), b: Step = { w, h, c: new Float32Array(w * h * 4), n: new Float32Array(w * h) }; for (let y = 0; y < h * 2; y++) for (let x = 0; x < w * 2; x++) { const f = y * a.w + x, t = (y >> 1) * w + (x >> 1); if (!a.n[f]) continue; b.n[t]! += 1; for (let k = 0; k < 4; k++) b.c[t * 4 + k]! += a.c[f * 4 + k]!; } for (let i = 0; i < b.n.length; i++) if (b.n[i]) { for (let k = 0; k < 4; k++) b.c[i * 4 + k]! /= b.n[i]!; b.n[i] = 1; } steps.push(b); }
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) { const i = y * p.width + x; if (first.n[i]) continue; for (let l = 1; l < steps.length; l++) { const s = steps[l]!, t = Math.min(s.h - 1, y >> l) * s.w + Math.min(s.w - 1, x >> l); if (!s.n[t]) continue; for (let k = 0; k < 3; k++) data[i * 4 + k] = Math.round(s.c[t * 4 + k]!); break; } }
  return { data, width: p.width, height: p.height };
}

/** Pieces of a body's picture, each with its corners, that are laid somewhere else together. */
export interface Piece { box: [number, number, number, number]; corners: number[]; from: Pixels; more?: Pixels; part: Part }
/** Which corners hang together in the picture, and the boxes round them. Boxes that lie over each other are one. */
export function pieces(sheet: Sheet, index: Uint32Array, part: Part, from: Pixels, more?: Pixels): Piece[] {
  const up = new Map<number, number>(), root = (v: number): number => { while (up.get(v)! !== v) { up.set(v, up.get(up.get(v)!)!); v = up.get(v)!; } return v; };
  for (const v of index) if (!up.has(v)) up.set(v, v);
  for (let i = 0; i < index.length; i += 3) { const a = root(index[i]!); up.set(root(index[i + 1]!), a); up.set(root(index[i + 2]!), a); }
  const of = new Map<number, Piece>(); for (const v of up.keys()) { const r = root(v), [x, y] = [sheet.uv[v * 2]!, sheet.uv[v * 2 + 1]!]; let p = of.get(r); if (!p) of.set(r, p = { box: [x, y, x, y], corners: [], from, ...(more ? { more } : {}), part }); p.corners.push(v); const b = p.box; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
  // The skin of ears and hands is drawn together over its seams, so whatever is close there stays close.
  const all = [...of.values()], gap = part === 'skin' ? 0.03 : 0;
  for (let again = true; again;) { again = false; out: for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const [a, b] = [all[i]!, all[j]!]; if (a.box[0] <= b.box[2] + gap && b.box[0] <= a.box[2] + gap && a.box[1] <= b.box[3] + gap && b.box[1] <= a.box[3] + gap) { a.box = [Math.min(a.box[0], b.box[0]), Math.min(a.box[1], b.box[1]), Math.max(a.box[2], b.box[2]), Math.max(a.box[3], b.box[3])]; for (const v of b.corners) a.corners.push(v); all.splice(j, 1); again = true; break out; } } }
  return all;
}
/** The colours as light, for the sums, and back as the eye sees them. */
const light = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), seen = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const LIGHT = Float32Array.from({ length: 256 }, (_, i) => light(i / 255));
/** Room round each piece, so that nothing of its neighbour is seen from further off. */
const ROOM = 4;
/**
 * Lays all pieces into one picture, as large as they fit there together, and gives every corner its new place. The slopes of
 * the skin lie so far below its colours everywhere, in parts of the picture: `look.wgsl` adds that.
 */
export function laid(sheet: Sheet, all: Piece[], size: number, want: Record<Part, number>): { picture: Pixels; slopes: number; scale: number } {
  const skins = all.filter((p) => p.part === 'skin'), others = all.filter((p) => p.part !== 'skin');
  const wide = (p: Piece, s: number): number => Math.max(2, Math.ceil((p.box[2] - p.box[0]) * p.from.width * want[p.part] * s)), high = (p: Piece, s: number): number => Math.max(2, Math.ceil((p.box[3] - p.box[1]) * p.from.height * want[p.part] * s));
  const shelves = (list: Piece[], s: number, top: number): { spots: [number, number][]; end: number } => {
    const order = list.map((_, i) => i).sort((a, b) => high(list[b]!, s) - high(list[a]!, s)), spots: [number, number][] = [], rows: { x: number; y: number; h: number }[] = []; let end = top;
    for (const i of order) { const [w, h] = [wide(list[i]!, s) + ROOM * 2, high(list[i]!, s) + ROOM * 2]; let row = rows.find((r) => r.x + w <= size && h <= r.h); if (!row) rows.push(row = { x: 0, y: end, h }), end += h; spots[i] = [row.x + ROOM, row.y + ROOM]; row.x += w; }
    return { spots, end };
  };
  let s = 1.6, skin = shelves(skins, s, 0), rest = shelves(others, s, skin.end * 2); while (rest.end > size) { s *= 0.99; skin = shelves(skins, s, 0); rest = shelves(others, s, skin.end * 2); }
  const data = new Uint8Array(size * size * 4), draw = (p: Piece, from: Pixels, [X, Y]: [number, number], colour: boolean): void => {
    const [w, h] = [wide(p, s), high(p, s)], [x0, y0] = [p.box[0] * from.width, p.box[1] * from.height], [sx, sy] = [(p.box[2] - p.box[0]) * from.width / w, (p.box[3] - p.box[1]) * from.height / h];
    for (let y = -ROOM; y < h + ROOM; y++) for (let x = -ROOM; x < w + ROOM; x++) {
      const sum = [0, 0, 0, 0]; let much = 0, seen_ = 0;
      const [ax, bx, ay, by] = [Math.floor(x0 + x * sx), Math.max(Math.ceil(x0 + (x + 1) * sx), Math.floor(x0 + x * sx) + 1), Math.floor(y0 + y * sy), Math.max(Math.ceil(y0 + (y + 1) * sy), Math.floor(y0 + y * sy) + 1)];
      for (let v = ay; v < by; v++) for (let u = ax; u < bx; u++) {
        const share = Math.max(0.001, Math.min(u + 1, x0 + (x + 1) * sx) - Math.max(u, x0 + x * sx)) * Math.max(0.001, Math.min(v + 1, y0 + (y + 1) * sy) - Math.max(v, y0 + y * sy));
        const at = (Math.min(from.height - 1, Math.max(0, v)) * from.width + Math.min(from.width - 1, Math.max(0, u))) * 4, a = p.part === 'hair' ? from.data[at + 3]! / 255 + 0.004 : 1;
        for (let k = 0; k < 3; k++) { const c = from.data[at + k]!; sum[k]! += (colour ? LIGHT[c]! : c / 255) * share * a; } sum[3]! += from.data[at + 3]! / 255 * share; much += share; seen_ += share * a;
      }
      const to = ((Y + y) * size + X + x) * 4; for (let k = 0; k < 3; k++) data[to + k] = Math.round(255 * seen(Math.min(1, sum[k]! / seen_))); data[to + 3] = Math.round(255 * sum[3]! / much);
    }
  };
  const move = (p: Piece, [X, Y]: [number, number]): void => { const [w, h] = [wide(p, s), high(p, s)]; for (const v of p.corners) { sheet.uv[v * 2] = (X + (sheet.uv[v * 2]! - p.box[0]) / Math.max(1e-9, p.box[2] - p.box[0]) * w) / size; sheet.uv[v * 2 + 1] = (Y + (sheet.uv[v * 2 + 1]! - p.box[1]) / Math.max(1e-9, p.box[3] - p.box[1]) * h) / size; } };
  skins.forEach((p, i) => { const [x, y] = skin.spots[i]!; draw(p, p.from, [x, y], true); draw(p, p.more!, [x, y + skin.end], false); move(p, [x, y]); }); others.forEach((p, i) => { draw(p, p.from, rest.spots[i]!, true); move(p, rest.spots[i]!); });
  for (const [n, v] of sheet.like) for (let k = 0; k < 2; k++) sheet.uv[n * 2 + k] = sheet.uv[v * 2 + k]!;
  return { picture: { data, width: size, height: size }, slopes: skin.end / size, scale: s };
}

// ---- moments

/** Where every bone is, from the one it hangs on. */
export type Shot = { move: Vector3; turn: Quaternion; size: number }[];
/** 64 bones at the most: the tips of the thumbs go with the joint before them, and then whatever carries least. */
export const MOST = 64;
export class Frame {
  readonly mesh: SkinnedMesh; /** The bones that stay, by their numbers there. */ readonly kept: number[]; /** Each bone there is this one here. */ readonly here: number[]; readonly #parents: number[]; readonly #inverse: Matrix4[];
  constructor(mesh: SkinnedMesh, g: Glb) {
    this.mesh = mesh; const bones = mesh.skeleton.bones, up = bones.map((b) => bones.indexOf(b.parent as Joint)), carries = bones.map(() => 0); g.joints.forEach((j, i) => { carries[j]! += g.weights[i]!; });
    const gone = new Set<number>(), tip = (i: number): boolean => !gone.has(i) && !up.some((p, k) => p === i && !gone.has(k)), small = /^(thumb3|idx3|mid3|rng3|pnk3|braid3)/;
    for (const n of ['thumb3L', 'thumb3R']) gone.add(bones.findIndex((b) => b.name === n));
    while (bones.length - gone.size > MOST) gone.add(bones.map((_, i) => i).filter((i) => small.test(bones[i]!.name) && tip(i)).sort((a, b) => carries[a]! - carries[b]!)[0]!);
    this.kept = bones.map((_, i) => i).filter((i) => !gone.has(i)); this.here = bones.map((_, i) => { while (gone.has(i)) i = up[i]!; return this.kept.indexOf(i); });
    this.#parents = this.kept.map((i) => (up[i]! < 0 ? -1 : this.kept.indexOf(up[i]!))); this.#inverse = this.kept.map((i) => mesh.skeleton.boneInverses[i]!);
  }
  name(bone: number): string { return this.mesh.skeleton.bones[this.kept[bone]!]!.name; }
  /** The middle of the trunk, or of the limb that a corner is on: the line from a bone's joint through the middle of what it carries. */
  middles(sheet: Sheet, index: Uint32Array): (corner: number) => readonly [number, number, number] {
    const sum = this.kept.map(() => [0, 0, 0, 0]); for (const v of new Set(index)) { const s = sum[sheet.bones[v * 4]!]!; for (let k = 0; k < 3; k++) s[k]! += sheet.position[v * 3 + k]!; s[3]!++; }
    const joints = this.joints().map((b) => b.joint);
    return (v) => {
      const b = sheet.bones[v * 4]!, p = [0, 1, 2].map((k) => sheet.position[v * 3 + k]!) as [number, number, number];
      if (/^(head|jaw|corner|brow|lid|eye)/.test(this.name(b))) return [0, 1.64, 0];
      if (!/^(arm|fore|hand|fing|thumb|idx|mid|rng|pnk|shin|foot)/i.test(this.name(b))) return [0, Math.min(p[1], 1.3), 0];
      const a = joints[b]!, s = sum[b]!, d = [0, 1, 2].map((k) => s[k]! / s[3]! - a[k]!), t = d.reduce((n, c, k) => n + c * (p[k]! - a[k]!), 0) / Math.max(1e-9, d.reduce((n, c) => n + c * c, 0)); return [a[0]! + d[0]! * t, a[1]! + d[1]! * t, a[2]! + d[2]! * t];
    };
  }
  joints(): Bone[] { return this.#parents.map((parent, i): Bone => { const p = new Vector3().setFromMatrixPosition(this.#inverse[i]!.clone().invert()); return { joint: [p.x, p.y, p.z], ...(parent >= 0 ? { parent } : {}), name: this.mesh.skeleton.bones[this.kept[i]!]!.name }; }); }
  /** Seen from `root`: where the engine has them, as big as they are. A bone of ours has one size, so a skirt that lies on a thigh is drawn in alike all round. */
  take(root: Matrix4): Shot {
    this.mesh.updateWorldMatrix(true, true); const back = root.clone().invert(), size = new Vector3(), bones = this.mesh.skeleton.bones;
    return this.kept.map((i, k) => { const b = bones[i]!, m = this.#parents[k]! < 0 ? back.clone().multiply(b.matrixWorld) : b.matrix.clone(), s = { move: new Vector3(), turn: new Quaternion(), size: 1 }; m.decompose(s.move, s.turn, size); s.size = (size.x + size.y + size.z) / 3; return s; });
  }
  static between(a: Shot, b: Shot, w: number): Shot { return a.map((s, i) => ({ move: s.move.clone().lerp(b[i]!.move, w), turn: s.turn.clone().slerp(b[i]!.turn, w), size: s.size + (b[i]!.size - s.size) * w })); }
  static apart(a: Shot, b: Shot): number { return a.reduce((n, s, i) => Math.max(n, s.turn.angleTo(b[i]!.turn) + s.move.distanceTo(b[i]!.move)), 0); }
  /** Three rows of four for each bone, as the engine wants them. */
  moment(shot: Shot): Float32Array {
    const out = new Float32Array(shot.length * 12), world: Matrix4[] = [];
    shot.forEach((s, i) => {
      const m = new Matrix4().compose(s.move, s.turn, new Vector3(s.size, s.size, s.size)), up = this.#parents[i]!; if (up >= 0) m.premultiply(world[up]!); world.push(m);
      const e = m.clone().multiply(this.#inverse[i]!).elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[i * 12 + r * 4 + c] = e[c * 4 + r]!;
    });
    return out;
  }
}

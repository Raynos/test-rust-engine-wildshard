// Small boxes and straight bars are stored once a kind and stand by the thousand: a post, a plank, a rod, a crate. Each kind leaves where nobody can see it any more.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Vector3, type Group, type Material } from 'three';
import { castsShadow, far, throwsShade } from '@engine2/sdk';

/** One of them: from the unit box (or the unit bar along y, 1 thick) to where it stands; `size` in metres, `key` says which may share a shape */
export interface Simple { key: string; matrix: Matrix4; size: readonly [number, number, number]; tint: readonly [number, number, number]; /** m: where this one is gone, if its size doesn't say it */ till?: number; /** the shape's own: made from the first of its kind */ shape: () => BufferGeometry; /** hands its triangles back, if it is too rare to be a kind */ back?: () => void }
/** m: thinner and smaller things leave sooner. (The room's far cells, from 112 m on, have nothing that is thinner than .24 both ways) */
const LEAVES = [[.016, 60, 80], [.05, 90, 120], [.12, 110, 150], [.24, 130, 170], [Infinity, 380, 520]] as const;
export const goesAt = (size: readonly number[]): number => { const thick = [...size].sort((a, b) => a - b)[1]!; return LEAVES.findIndex(([t]) => thick < t); };
export const goesTill = (size: readonly number[]): number => LEAVES[goesAt(size)]![2];
/** What a district has of them leaves by the room's own rule (leaves.ts, `SHOWS`), the thinnest with some metres to spare. (Not so the plain city: its blocks are solid as they are drawn, and by this number they are sorted) */
export const goesInDistrict = (size: readonly number[]): number => [40, 85][goesAt(size)] ?? goesTill(size);
/** m: longer boxes belong to the houses, unless they are thin */
export const isSimple = (size: readonly number[]): boolean => { const s = [...size].sort((a, b) => a - b); return s[2]! < 3.2 || (s[1]! < .35 && s[2]! < 9); };

/** A box of 1 m round 0, flat, with four numbers a corner told by its face and corner. Faces as three.js has them: +x -x +y -y +z -z */
export function box(names: readonly string[], look: (face: number, at: Vector3) => { colour: readonly number[]; numbers: readonly number[] }): BufferGeometry {
  const b = new BoxGeometry(1, 1, 1), p = b.getAttribute('position'), n = b.getAttribute('normal'), g = new BufferGeometry(), c = new Float32Array(24 * 4), more = names.map(() => new Float32Array(24)), v = new Vector3();
  for (let i = 0; i < 24; i++) { const { colour, numbers } = look(Math.floor(i / 4), v.fromBufferAttribute(p, i)); c.set(colour, i * 4); more.forEach((a, k) => { a[i] = numbers[k]!; }); }
  g.setAttribute('position', p.clone()); g.setAttribute('normal', n.clone()); g.setAttribute('color', new BufferAttribute(c, 4)); names.forEach((name, k) => g.setAttribute(name, new BufferAttribute(more[k]!, 1))); g.setIndex(b.index!.clone()); return g;
}
/** A bar of `sides` sides along y, 1 long and 1 thick, without ends */
export function bar(sides: number, names: readonly string[], colour: readonly number[], numbers: readonly number[]): BufferGeometry {
  const p: number[] = [], n: number[] = [], c: number[] = [], index: number[] = [], more = names.map(() => [] as number[]);
  for (let i = 0; i < sides; i++) { const a = i / sides * Math.PI * 2; for (const y of [-.5, .5]) { p.push(Math.cos(a) / 2, y, Math.sin(a) / 2); n.push(Math.cos(a), 0, Math.sin(a)); c.push(...colour); more.forEach((m, k) => m.push(numbers[k]!)); } const j = (i + 1) % sides; index.push(i * 2, i * 2 + 1, j * 2 + 1, i * 2, j * 2 + 1, j * 2); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(c), 4)); names.forEach((name, k) => g.setAttribute(name, new BufferAttribute(new Float32Array(more[k]!), 1))); g.setIndex(index); return g;
}
/** Puts them up. Returns how many kinds and copies there are, and what was too rare to be a kind. */
export function stand(all: readonly Simple[], into: Group, material: (key: string) => Material, name: string, least = 8, /** by here all of them are gone */ last = Infinity, /** where one of this size is gone, if not as LEAVES has it; 0: never */ till: (size: readonly number[]) => number = goesTill): { kinds: number; copies: number; rare: Set<Simple> } {
  const by = new Map<string, Simple[]>(), rare = new Set<Simple>(); let kinds = 0, copies = 0;
  const goes = (s: Simple): number => s.till ?? till(s.size);
  for (const s of all) { const k = `${s.key}|${goesAt(s.size)}|${goes(s)}`, l = by.get(k); if (l) l.push(s); else by.set(k, [s]); }
  for (const [k, list] of by) {
    if (list.length < least) { list.forEach((s) => rare.add(s)); continue; }
    const top = [0, 1, 2].map((a) => Math.max(1e-3, ...list.slice(0, 1).map(() => list.reduce((m, s) => Math.max(m, s.tint[a]!), 0)))), g = list[0]!.shape(), c = g.getAttribute('color').array as Float32Array, dye = new Color(), mesh = new InstancedMesh(g, material(k), list.length);
    for (let i = 0; i < c.length; i += 4) for (let a = 0; a < 3; a++) c[i + a]! *= top[a]!;
    list.forEach((s, i) => { mesh.setMatrixAt(i, s.matrix); mesh.setColorAt(i, dye.setRGB(s.tint[0] / top[0]!, s.tint[1] / top[1]!, s.tint[2] / top[2]!)); });
    const [thick, begins, ends] = LEAVES[goesAt(list[0]!.size)]!, own = goes(list[0]!), gone = Math.min(own || ends, last), thin = own === ends ? Math.min(begins, Math.round(gone * .79)) : Math.round(gone * .7); if (own) far(mesh, 'none', { thin, gone }); if (thick < .2) { throwsShade(mesh, false); castsShadow(mesh, false); } mesh.name = `${name} ${kinds++}`; copies += list.length; into.add(mesh);
  }
  return { kinds, copies, rare };
}

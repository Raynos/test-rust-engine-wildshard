// Takes the small loose pieces out of a merged shape and puts them in blocks. Such blocks are gone at 500 m, where a piece is a pixel or two. The room does the same: it draws no small thing further than 60 to 320 m.
import { BufferAttribute, BufferGeometry, Matrix4, Vector3, type InstancedMesh, type Mesh, type Object3D } from 'three';

/**
 * Metres across a block, and triangles in it. A block with more is halved each way, down to `LEAST` metres. Few and full blocks matter: every
 * block is a model of its own, and the cook must find each a place under one of the zone's coarse groups, which take 32 each.
 * Blocks this wide stay whole until they go (smaller things thin out one by one from 175 m on).
 */
const BLOCK = 96, FULL = 1800, LEAST = 20;

/** Loose plates can be all the wall there is, as on the storm tower's middle: without them one sees through. Pieces less than `TOUCH` metres apart whose broad sides add up to `WALL` square metres, at no less than `WORTH` for each triangle, stay. */
const TOUCH = .12, WALL = 100, WORTH = .08;

/** The part of `g` with only these triangles, and only the points they use. */
function part(g: BufferGeometry, tris: readonly number[]): BufferGeometry {
  const from = g.index!, seen = new Map<number, number>(), index = new Uint32Array(tris.length * 3); let n = 0;
  for (const t of tris) for (let k = 0; k < 3; k++) { const i = from.getX(t + k); let to = seen.get(i); if (to === undefined) seen.set(i, (to = seen.size)); index[n++] = to; }
  const out = new BufferGeometry(), used = [...seen.keys()];
  for (const [name, a] of Object.entries(g.attributes)) { const w = a.itemSize, d = new Float32Array(used.length * w); used.forEach((i, o) => { for (let k = 0; k < w; k++) d[o * w + k] = (a.array as Float32Array)[i * w + k]; }); out.setAttribute(name, new BufferAttribute(d, w)); }
  out.setIndex(new BufferAttribute(index, 1)); return out;
}

/** Trunk and crown of a tree: a crown's points have a place on the picture of leaves, a trunk's have not. */
export function trunkAndCrown(g: BufferGeometry): { trunk: BufferGeometry; crown: BufferGeometry } {
  const I = g.index!, U = g.attributes.uv, wood: number[] = [], leaf: number[] = []; for (let t = 0; t < I.count; t += 3) (U.getX(I.getX(t)) < 0 ? wood : leaf).push(t); return { trunk: part(g, wood), crown: part(g, leaf) };
}

/** The loose pieces that make up a wall together: see `WALL`. `boxes` has each piece's bounds, `of` the piece of the triangle that starts at an index. */
function wallsOf(boxes: Map<number, number[]>, of: (t: number) => number, count: number): Set<number> {
  const ids = [...boxes.keys()].sort((a, b) => boxes.get(a)![0] - boxes.get(b)![0]), up = ids.map((_, i) => i), tris = new Map<number, number>(), out = new Set<number>();
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let t = 0; t < count; t += 3) { const r = of(t); if (boxes.has(r)) tris.set(r, (tris.get(r) ?? 0) + 1); }
  const broad = (b: number[]): number => { const [, m, l] = [b[3] - b[0], b[4] - b[1], b[5] - b[2]].sort((p, q) => p - q); return m * l; };
  for (let i = 0; i < ids.length; i++) { const a = boxes.get(ids[i])!; for (let j = i + 1; j < ids.length; j++) { const b = boxes.get(ids[j])!; if (b[0] > a[3] + TOUCH) break; if ([1, 2].every((k) => b[k] <= a[k + 3] + TOUCH && a[k] <= b[k + 3] + TOUCH)) up[root(j)] = root(i); } }
  const sums = new Map<number, [number, number]>(); ids.forEach((id, i) => { const s = sums.get(root(i)) ?? [0, 0]; s[0] += broad(boxes.get(id)!); s[1] += tris.get(id)!; sums.set(root(i), s); });
  ids.forEach((id, i) => { const [area, n] = sums.get(root(i))!; if (area >= WALL && area >= n * WORTH) out.add(id); }); return out;
}

/** What stays in the shape, and its pieces that are no longer than `size` from corner to corner, in blocks. No piece is cut, so no slit opens. With `keepWalls`, loose pieces that make up a wall stay too. `across`: metres across a block. `stays`: pieces of this box (least x y z, most x y z) stay, however small. */
export function apart(g: BufferGeometry, size: number, keepWalls = false, across = BLOCK, stays?: (box: readonly number[]) => boolean): { rest: BufferGeometry; blocks: BufferGeometry[] } {
  const P = g.attributes.position.array as Float32Array, I = g.index!.array, count = P.length / 3, up = Int32Array.from({ length: count }, (_, i) => i), same = new Map<string, number>();
  const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < count; i++) { const k = `${Math.round(P[i * 3] * 500)} ${Math.round(P[i * 3 + 1] * 500)} ${Math.round(P[i * 3 + 2] * 500)}`, j = same.get(k); if (j === undefined) same.set(k, i); else up[root(i)] = root(j); }
  for (let t = 0; t < I.length; t += 3) for (const k of [1, 2]) up[root(I[t + k])] = root(I[t]);
  const box = new Map<number, number[]>();
  for (const i of I) { const r = root(i); let b = box.get(r); if (!b) box.set(r, (b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity])); for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], P[i * 3 + k]); b[k + 3] = Math.max(b[k + 3], P[i * 3 + k]); } }
  const rest: number[] = [], blocks: number[][] = [], middle = (t: number): number[] => { const b = box.get(root(I[t]))!; return [0, 1, 2].map((k) => (b[k] + b[k + 3]) / 2); };
  const cut = (list: number[], across: number): void => {
    const cubes = new Map<string, number[]>(); for (const t of list) { const key = middle(t).map((v) => Math.floor(v / across)).join(' '), had = cubes.get(key); if (had) had.push(t); else cubes.set(key, [t]); }
    for (const c of cubes.values()) if (c.length > FULL && across / 2 >= LEAST) cut(c, across / 2); else blocks.push(c);
  };
  const loose: number[] = [], long = (b: number[]): number => Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]), walls = !keepWalls ? new Set<number>() : wallsOf(new Map([...box].filter(([, b]) => long(b) <= size)), (r) => root(I[r]), I.length);
  for (let t = 0; t < I.length; t += 3) { const r = root(I[t]); (long(box.get(r)!) > size || walls.has(r) || stays?.(box.get(r)!) ? rest : loose).push(t); }
  cut(loose, across);
  return blocks.length ? { rest: part(g, rest), blocks: blocks.map((l) => part(g, l)) } : { rest: g, blocks: [] };
}

/** A wide sheet in square tiles, each reaching `over` metres into the next, so that no slit opens when each of them gets simpler by itself. */
export function tiles(g: BufferGeometry, across: number, over: number): BufferGeometry[] {
  const P = g.attributes.position.array as Float32Array, I = g.index!.array, all = new Map<string, number[]>(), mid = (t: number, k: number): number => (P[I[t] * 3 + k] + P[I[t + 1] * 3 + k] + P[I[t + 2] * 3 + k]) / 3;
  for (let t = 0; t < I.length; t += 3) {
    const x = mid(t, 0), z = mid(t, 2);
    for (let a = Math.floor((x - over) / across); a <= Math.floor((x + over) / across); a++) for (let b = Math.floor((z - over) / across); b <= Math.floor((z + over) / across); b++) { const key = `${a} ${b}`, list = all.get(key); if (list) list.push(t); else all.set(key, [t]); }
  }
  return [...all.values()].map((l) => part(g, l));
}

/** From here on, in metres, the zone's middle is no good origin for a small thing. */
const ASIDE = 30, PLAIN = new Matrix4();
/**
 * Small things leave by the distance from their origin. One that `keepShade` welded from copies in the zone's own metres has it at the zone's middle, and at
 * Stiltwick, 240 m away, it would never be seen. It goes round its own middle here, and doesn't move. The shape has the thing's name ("thing 11 welded"), the
 * object that of its group ("built copies welded"). Says which went, and where they stand.
 */
export function roundOwn(root: Object3D): string[] {
  const went: string[] = [];
  root.traverse((o) => {
    const m = o as Mesh; if (!m.isMesh || (o as InstancedMesh).isInstancedMesh || !/^thing .*welded$/.test(m.geometry.name) || !m.matrix.equals(PLAIN)) return;
    m.geometry.computeBoundingBox(); const at = m.geometry.boundingBox!.getCenter(new Vector3()); if (Math.hypot(at.x, at.z) < ASIDE) return;
    m.geometry.translate(-at.x, -at.y, -at.z); m.position.copy(at); m.updateMatrix(); went.push(`${m.geometry.name} at ${at.toArray().map(Math.round).join(' ')}`);
  });
  return went;
}

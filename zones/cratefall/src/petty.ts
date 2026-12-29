// What can't be made out from afar. Nearly half of the yard's triangles are in loose pieces under a metre and a half or thinner than a post:
// bolts, straps, short rails, slats. They are kept apart from what they sit on, so that they can be gone by 500 m.
import { Box3, BufferAttribute, BufferGeometry, type Matrix4, Vector3 } from 'three';

const SMALL = 1.5, THIN = .25;
/** But what is this long stays, however thin: rails, cables and the struts of cranes draw a line against the sky. */
const LONG = 3, GAP = .5;
/** What glows is seen from afar and stays. But the room gives nearly everything it built a breath of glow, .02 to .25 of its own colour, so that nothing in shade is black. By day that
 *  is less than the sky's light in shade, and no reason to stay. Below 0 stand lit windows. */
const FAINT = .3;
/** Pieces that stand alone are put together in blocks this wide: the cook lets a block of up to 10 m from its middle to its corners go piece by piece. */
const BLOCK = 11;
/** Each block costs the page a model, and a zone may have about a thousand. A block, or a thing with all its copies, with fewer triangles than this isn't worth one. */
const WORTH = { block: 150, copies: 300 };
/** Pieces that lie too thinly spread for such a block share one this wide. It leaves a little later: `gone` counts from its middle, up to 88 m from its pieces. */
export const WIDE = { block: 125, gone: 600, thin: 250 };
export interface Goes { g: BufferGeometry; wide: boolean }

interface Piece { lo: Vector3; hi: Vector3; area: number; faces: Vector3; glows: boolean }
/** The loose pieces of a shape, by the first of their points, which `root` finds for any other. */
function piecesOf(g: BufferGeometry): { root: (i: number) => number; pieces: Map<number, Piece> } {
  const P = g.attributes.position, G = g.attributes.aGlow, I = g.index!.array, top = Int32Array.from({ length: P.count }, (_, i) => i), same = new Map<string, number>();
  const root = (i: number): number => { while (top[i] !== i) i = top[i] = top[top[i]]; return i; }, join = (a: number, b: number): void => { a = root(a); b = root(b); top[Math.max(a, b)] = Math.min(a, b); };
  for (let i = 0; i < P.count; i++) { const k = `${Math.round(P.getX(i) * 500)} ${Math.round(P.getY(i) * 500)} ${Math.round(P.getZ(i) * 500)}`, j = same.get(k); if (j === undefined) same.set(k, i); else join(i, j); }
  for (let t = 0; t < I.length; t += 3) { join(I[t], I[t + 1]); join(I[t], I[t + 2]); }
  const pieces = new Map<number, Piece>(), a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let t = 0; t < I.length; t += 3) {
    const r = root(I[t]); let q = pieces.get(r); if (!q) pieces.set(r, (q = { lo: new Vector3(Infinity, Infinity, Infinity), hi: new Vector3(-Infinity, -Infinity, -Infinity), area: 0, faces: new Vector3(), glows: false }));
    a.fromBufferAttribute(P, I[t]); b.fromBufferAttribute(P, I[t + 1]); c.fromBufferAttribute(P, I[t + 2]); for (const v of [a, b, c]) { q.lo.min(v); q.hi.max(v); }
    for (let k = 0; k < 3; k++) if (G && (G.getX(I[t + k]) < 0 || G.getX(I[t + k]) > FAINT)) q.glows = true;
    b.sub(a); c.sub(a); b.cross(c).multiplyScalar(.5); q.area += b.length(); q.faces.add(b);
  }
  return { root, pieces };
}
/** How long a piece is, and how thick: its skin over its length is the way round it, or the width of a sheet that faces one way. */
const sized = (q: Piece): { long: number; thick: number } => { const long = q.hi.distanceTo(q.lo), round = q.area / Math.max(long, 1e-3); return { long, thick: q.faces.length() > q.area * .5 ? round : round / Math.PI }; };

/** Thin pieces of one paint whose ends lie within half a metre of each other are one thing: a railing, a fence, a scaffold. Where that is `LONG` or longer all of it stays, or a line
 *  against the sky would break up. For each shape, with the places it stands at, this gives the pieces that stay for it, as `piecesOf` numbers them. */
export function rows(shapes: { g: BufferGeometry; places: Matrix4[] }[]): Set<number>[] {
  interface Bar { shape: number; piece: number; ends: [Vector3, Vector3] }
  const bars: Bar[] = [], near = new Map<string, [number, Vector3][]>(), p = new Vector3(), keyOf = (x: number, y: number, z: number): string => `${x} ${y} ${z}`;
  shapes.forEach(({ g, places }, shape) => {
    const { root, pieces } = piecesOf(g), P = g.attributes.position, points = new Map<number, Set<number>>();
    for (const [r, q] of pieces) { const { long, thick } = sized(q); if (long >= SMALL && thick < THIN) points.set(r, new Set()); }
    for (const i of g.index!.array) points.get(root(i))?.add(i);
    for (const [piece, set] of points) {
      const l = [...set].map((i) => new Vector3().fromBufferAttribute(P, i)), farthest = (from: Vector3): Vector3 => l.reduce((a, b) => (b.distanceToSquared(from) > a.distanceToSquared(from) ? b : a));
      const a = farthest(l[0]), b = farthest(a), way = b.clone().sub(a), long = way.length(); way.normalize();
      const end = (at: (s: number) => boolean): Vector3 => { const m = l.filter((v) => at(p.copy(v).sub(a).dot(way) / long)); return m.reduce((s, v) => s.add(v), new Vector3()).divideScalar(m.length); }, ends = [end((s) => s < .15), end((s) => s > .85)];
      for (const m of places) bars.push({ shape, piece, ends: [ends[0].clone().applyMatrix4(m), ends[1].clone().applyMatrix4(m)] });
    }
  });
  const top = bars.map((_, i) => i), root = (i: number): number => { while (top[i] !== i) i = top[i] = top[top[i]]; return i; };
  bars.forEach((b, i) => { for (const e of b.ends) { const k = keyOf(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)), l = near.get(k); if (l) l.push([i, e]); else near.set(k, [[i, e]]); } });
  bars.forEach((b, i) => { for (const e of b.ends) for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const [j, o] of near.get(keyOf(Math.floor(e.x) + x, Math.floor(e.y) + y, Math.floor(e.z) + z)) ?? []) if (j > i && o.distanceTo(e) <= GAP) top[root(j)] = root(i); });
  const reach = new Map<number, Box3>(); bars.forEach((b, i) => { const r = root(i); let x = reach.get(r); if (!x) reach.set(r, (x = new Box3())); for (const e of b.ends) x.expandByPoint(e); });
  const stay = shapes.map(() => new Set<number>()); bars.forEach((b, i) => { const x = reach.get(root(i))!; if (x.min.distanceTo(x.max) >= LONG) stay[b.shape].add(b.piece); });
  return stay;
}

/** The triangles of a shape, sorted: `stays`, and what may go, in blocks unless it stands `many` times. What glows more than `FAINT` stays, and so does what `rows` holds. */
export function sift(g: BufferGeometry, many: number, held: Set<number>): { stays: BufferGeometry | null; goes: Goes[] } {
  const I = g.index!.array, { root, pieces } = piecesOf(g), a = new Vector3();
  const block = new Map<number, string>(), wide = new Map<number, string>();
  for (const [r, q] of pieces) {
    const { long, thick } = sized(q);
    if (!q.glows && (long < SMALL || (thick < THIN && long < LONG && !held.has(r)))) { a.addVectors(q.lo, q.hi).multiplyScalar(.5 / BLOCK).floor(); block.set(r, many ? '' : `${a.x} ${a.y} ${a.z}`); a.addVectors(q.lo, q.hi).multiplyScalar(.5 / WIDE.block).floor(); wide.set(r, `wide ${a.x} ${a.z}`); }
  }
  const size = new Map<string, number>(), least = many ? (block.size === pieces.size ? 0 : WORTH.copies / many) : WORTH.block;     // (a thing that is all small is a model of its own already: it goes whole)
  for (let t = 0; t < I.length; t += 3) { const k = block.get(root(I[t])); if (k !== undefined) size.set(k, (size.get(k) ?? 0) + 1); }
  // What isn't worth a block of its own may still be worth a wide one.
  if (!many) {
    for (const [r, k] of block) if (size.get(k)! < least) block.set(r, wide.get(r)!);
    for (let t = 0; t < I.length; t += 3) { const k = block.get(root(I[t])); if (k?.startsWith('wide')) size.set(k, (size.get(k) ?? 0) + 1); }
  }
  const stays: number[] = [], goes = new Map<string, number[]>();
  for (let t = 0; t < I.length; t += 3) { const k = block.get(root(I[t])); let to = stays; if (k !== undefined && size.get(k)! >= least) { to = goes.get(k)!; if (!to) goes.set(k, (to = [])); } to.push(I[t], I[t + 1], I[t + 2]); }
  return { stays: stays.length === I.length ? g : stays.length ? only(g, stays) : null, goes: [...goes].map(([k, i]) => ({ g: only(g, i), wide: k.startsWith('wide') })) };
}

/** A shape's loose pieces in blocks this wide, by their middles. */
export function blocks(g: BufferGeometry, wide: number): BufferGeometry[] {
  const { root, pieces } = piecesOf(g), I = g.index!.array, by = new Map<string, number[]>();
  for (let t = 0; t < I.length; t += 3) { const q = pieces.get(root(I[t]))!, k = `${Math.floor((q.lo.x + q.hi.x) / 2 / wide)} ${Math.floor((q.lo.z + q.hi.z) / 2 / wide)}`; let to = by.get(k); if (!to) by.set(k, (to = [])); to.push(I[t], I[t + 1], I[t + 2]); }
  return [...by.values()].map((i) => only(g, i));
}

/** A shape with only these triangles, and only the points they need. */
function only(g: BufferGeometry, index: number[]): BufferGeometry {
  const out = new BufferGeometry(), to = new Map<number, number>(), from: number[] = [];
  out.setIndex(new BufferAttribute(Uint32Array.from(index, (i) => { let k = to.get(i); if (k === undefined) { to.set(i, (k = from.length)); from.push(i); } return k; }), 1));
  for (const [name, A] of Object.entries(g.attributes)) { const n = A.itemSize, v = new Float32Array(from.length * n); from.forEach((i, k) => { for (let j = 0; j < n; j++) v[k * n + j] = A.getComponent(i, j); }); out.setAttribute(name, new BufferAttribute(v, n)); }
  return out;
}

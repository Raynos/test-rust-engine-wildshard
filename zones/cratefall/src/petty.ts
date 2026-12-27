// What can't be made out from afar. Nearly half of the yard's triangles are in loose pieces under a metre and a half or thinner than a post:
// bolts, straps, short rails, slats. They are kept apart from what they sit on, so that they can be gone by 500 m.
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

const SMALL = 1.5, THIN = .25;
/** But what is this long stays, however thin: rails, cables and the struts of cranes draw a line against the sky. */
const LONG = 3;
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

/** The triangles of a shape, sorted: `stays`, and what may go, in blocks unless it stands `many` times. What glows more than `FAINT` stays. */
export function sift(g: BufferGeometry, many: number): { stays: BufferGeometry | null; goes: Goes[] } {
  const P = g.attributes.position, G = g.attributes.aGlow, I = g.index!.array, top = Int32Array.from({ length: P.count }, (_, i) => i), same = new Map<string, number>();
  const root = (i: number): number => { while (top[i] !== i) i = top[i] = top[top[i]]; return i; }, join = (a: number, b: number): void => { a = root(a); b = root(b); top[Math.max(a, b)] = Math.min(a, b); };
  for (let i = 0; i < P.count; i++) { const k = `${Math.round(P.getX(i) * 500)} ${Math.round(P.getY(i) * 500)} ${Math.round(P.getZ(i) * 500)}`, j = same.get(k); if (j === undefined) same.set(k, i); else join(i, j); }
  for (let t = 0; t < I.length; t += 3) { join(I[t], I[t + 1]); join(I[t], I[t + 2]); }
  interface Piece { lo: Vector3; hi: Vector3; area: number; faces: Vector3; glows: boolean }
  const pieces = new Map<number, Piece>(), a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let t = 0; t < I.length; t += 3) {
    const r = root(I[t]); let q = pieces.get(r); if (!q) pieces.set(r, (q = { lo: new Vector3(Infinity, Infinity, Infinity), hi: new Vector3(-Infinity, -Infinity, -Infinity), area: 0, faces: new Vector3(), glows: false }));
    a.fromBufferAttribute(P, I[t]); b.fromBufferAttribute(P, I[t + 1]); c.fromBufferAttribute(P, I[t + 2]); for (const v of [a, b, c]) { q.lo.min(v); q.hi.max(v); }
    for (let k = 0; k < 3; k++) if (G && (G.getX(I[t + k]) < 0 || G.getX(I[t + k]) > FAINT)) q.glows = true;
    b.sub(a); c.sub(a); b.cross(c).multiplyScalar(.5); q.area += b.length(); q.faces.add(b);
  }
  const block = new Map<number, string>(), wide = new Map<number, string>();
  for (const [r, q] of pieces) {
    // How thick it is: its skin over its length is the way round it, or the width of a sheet that faces one way.
    const long = q.hi.distanceTo(q.lo), round = q.area / Math.max(long, 1e-3), thick = q.faces.length() > q.area * .5 ? round : round / Math.PI;
    if (!q.glows && (long < SMALL || (thick < THIN && long < LONG))) { a.addVectors(q.lo, q.hi).multiplyScalar(.5 / BLOCK).floor(); block.set(r, many ? '' : `${a.x} ${a.y} ${a.z}`); a.addVectors(q.lo, q.hi).multiplyScalar(.5 / WIDE.block).floor(); wide.set(r, `wide ${a.x} ${a.z}`); }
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

/** A shape with only these triangles, and only the points they need. */
function only(g: BufferGeometry, index: number[]): BufferGeometry {
  const out = new BufferGeometry(), to = new Map<number, number>(), from: number[] = [];
  out.setIndex(new BufferAttribute(Uint32Array.from(index, (i) => { let k = to.get(i); if (k === undefined) { to.set(i, (k = from.length)); from.push(i); } return k; }), 1));
  for (const [name, A] of Object.entries(g.attributes)) { const n = A.itemSize, v = new Float32Array(from.length * n); from.forEach((i, k) => { for (let j = 0; j < n; j++) v[k * n + j] = A.getComponent(i, j); }); out.setAttribute(name, new BufferAttribute(v, n)); }
  return out;
}

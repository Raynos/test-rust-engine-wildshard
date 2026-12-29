// The room merges what it builds into one mesh for each material. This takes such meshes apart again: by place, so that what is far
// off can leave alone, and by how fine a piece is, so that a rail or a rope leaves long before the deck it stands on.
import { BufferAttribute, BufferGeometry, Mesh, Vector3, type Material } from 'three';
import { far } from '@engine2/sdk';
import { fold, sizeOf } from './fold.ts';

/** From which width on a piece stays for good, and how far from its heap narrower ones are gone. The first that fits counts. */
export interface Fineness { wide: number; gone: number; thin?: number; /** Loaded as if it left only there. */ loads?: number; /** Another side of a place for these. */ cell?: number }
/** Loose pieces leave where they are 2 pixels wide on a screen of 1,964 rows (850 m for each metre), a few at a time from 1.2 pixels more on. Single pieces can't be
 *  made simpler together, and at 8 km they cost as much as all the land. The zone's haze hides nothing from outside: it ends at the zone's own box.
 *  What is 2 m wide and more stays for good. */
export const SLIM: readonly Fineness[] = [{ wide: 1, gone: 850, thin: 530, cell: 120 }, { wide: 2, gone: 1700, thin: 1060, cell: 120 }];
export interface SplitOptions { /** Metres a side of a place, and its height: the mines go 190 m down under the market. */ cell: number; /** Finest first. */ fine: readonly Fineness[]; /** The first of `fine` that may count for this piece, by its lowest and highest corner and the one that fits its width; 0 if left out. */ least?: (low: Vector3, high: Vector3, material: Material, fits: number) => number; name: string; /** Another material for a piece, by its lowest and highest corner; null drops it. */ sort?: (low: Vector3, high: Vector3, material: Material) => Material | null }

/** A piece is what hangs together by its points. A quad stands alone in the room's kit, so its own width counts. */
export function split(meshes: readonly Mesh[], { cell, fine, least, name, sort }: SplitOptions): Mesh[] {
  const ids = new Map<Material, number>(), heaps = new Map<string, { material: Material; grade: number; from: Source[] }>(), a = new Vector3(), b = new Vector3(), c = new Vector3(), low = new Vector3(), high = new Vector3(), mid = new Vector3();
  for (const mesh of meshes) {
    const g = mesh.geometry, p = g.getAttribute('position'), index = g.index!, up = Int32Array.from({ length: p.count }, (_, i) => i);
    const find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let t = 0; t < index.count; t += 3) { const q = [0, 1, 2].map((k) => find(index.getX(t + k))), first = Math.min(...q); for (const i of q) up[i] = first; }
    const pieces = new Map<number, { points: number[]; tris: number[] }>();
    for (let i = 0; i < p.count; i++) { const r = find(i); let s = pieces.get(r); if (!s) pieces.set(r, (s = { points: [], tris: [] })); s.points.push(i); }
    for (let t = 0; t < index.count; t += 3) pieces.get(find(index.getX(t)))!.tris.push(t);
    for (const s of pieces.values()) {
      if (!s.tris.length) continue;
      low.setScalar(Infinity); high.setScalar(-Infinity); for (const i of s.points) { a.fromBufferAttribute(p, i); low.min(a); high.max(a); }
      mid.addVectors(low, high).multiplyScalar(0.5);
      const material = sort ? sort(low, high, mesh.material as Material) : mesh.material as Material; if (!material) continue;
      const wide = width(s.points.map((i) => new Vector3().fromBufferAttribute(p, i)), a, b, c), from = least?.(low, high, material, fine.findIndex((f) => wide < f.wide)) ?? 0, at = fine.findIndex((f, i) => i >= from && wide < f.wide), grade = at < 0 ? fine.length : at, side = fine[at]?.cell ?? (at < 0 ? Math.max(cell, 120) : cell), half = cell < 500 ? 0 : 0.5, folded = fold(material), like = folded?.material ?? material, names = (folded?.names(Object.keys(g.attributes)) ?? Object.keys(g.attributes)).sort();
      // (a twin from apart() has its first one's uuid)
      if (!ids.has(like)) ids.set(like, ids.size);
      const key = `${ids.get(like)}/${grade}/${Math.floor(mid.x / side + half)}/${Math.floor(mid.z / side + half)}/${cell < 500 ? Math.floor(mid.y / side) : 0}/${names.join()}`;
      let h = heaps.get(key); if (!h) heaps.set(key, (h = { material: like, grade, from: [] }));
      const last = h.from.at(-1); if (last?.g === g && last.folded === folded) last.tris.push(...s.tris); else h.from.push({ g, tris: s.tris, folded, names });
    }
  }
  return [...heaps.values()].map((h, i) => {
    const g = gather(h.from), one = new Mesh(g, h.material); one.name = g.name = `${name} ${h.material.name || h.material.type} ${i}`;
    // Its own middle, or its distance would be measured from the middle of the zone.
    // The fine ones a centimetre off: with one middle, the cook takes the wide pieces for what stands there once the fine ones are gone, and lights them so.
    g.computeBoundingBox(); const m = g.boundingBox!.getCenter(new Vector3()), reach = m.distanceTo(g.boundingBox!.max); m.x += h.grade * .01;
    g.translate(-m.x, -m.y, -m.z); one.position.copy(m);
    return h.grade < fine.length ? far(one, 'none', leaving(fine[h.grade], reach)) : one;
  });
}

/** When a heap leaves that reaches so many metres from its middle. All of it shrinks towards that middle, so the metres count from its outermost piece: whoever stands beside that
 *  one would else see a post sink into the floor. It begins half way, if nothing else is said. */
function leaving({ gone, thin, loads }: Fineness, reach: number): { gone: number; thin: number; loads?: number } {
  const begin = Math.ceil((thin ?? gone * .5) + reach); return { thin: begin, gone: Math.ceil(Math.max(gone + reach, begin / .8)), ...(loads === undefined ? {} : { loads: Math.ceil(Math.max(loads + reach, begin / .8)) }) };
}

/** Meshes whose slim pieces leave far away. They have no index of their own at times. */
export function slimmer(meshes: readonly Mesh[], name: string): Mesh[] {
  for (const { geometry: g } of meshes) if (!g.index) g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
  return split(meshes, { cell: 60, fine: SLIM, name });
}

/** How wide it is across its length: a plank's width, a pole's thickness. */
function width(points: Vector3[], long: Vector3, to: Vector3, off: Vector3): number {
  let far = points[0], best = 0; for (const q of points) { const d = q.distanceToSquared(points[0]); if (d > best) { best = d; far = q; } }
  let from = points[0]; best = 0; for (const q of points) { const d = q.distanceToSquared(far); if (d > best) { best = d; from = q; } }
  long.subVectors(far, from).normalize(); let wide = 0; const across: Vector3[] = [];
  for (const q of points) { to.subVectors(q, from); off.copy(to).addScaledVector(long, -to.dot(long)); across.push(off.clone()); }
  // Between the two that lie furthest apart across it.
  let one = across[0]; best = -1; for (const q of across) { const d = q.distanceTo(across[0]); if (d > best) { best = d; one = q; } }
  for (const q of across) wide = Math.max(wide, q.distanceTo(one));
  return wide;
}

interface Source { g: BufferGeometry; tris: number[]; folded: ReturnType<typeof fold>; names: string[] }
function gather(from: Source[]): BufferGeometry {
  const names = from[0].names, sizes = new Map(names.map((n) => [n, n === 'color' && from[0].folded ? 4 : sizeOf(from[0].g, n)])), lists = new Map(names.map((n) => [n, [] as number[]])), index: number[] = []; let next = 0;
  for (const { g, tris, folded } of from) {
    const seen = new Map<number, number>(), old = g.index!;
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const i = old.getX(t + k); let j = seen.get(i);
      if (j === undefined) { seen.set(i, (j = next++)); for (const n of names) { const out = lists.get(n)!; if (folded) { out.push(...folded.point(g, i, n)); continue; } const at = g.getAttribute(n); for (let c = 0; c < at.itemSize; c++) out.push(at.getComponent(i, c)); } }
      index.push(j);
    }
  }
  const out = new BufferGeometry(); for (const n of names) out.setAttribute(n, new BufferAttribute(new Float32Array(lists.get(n)!), sizes.get(n)!)); out.setIndex(index);
  return out;
}

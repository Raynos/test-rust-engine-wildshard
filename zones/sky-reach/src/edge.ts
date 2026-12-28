// The room's four barred rope bridges hang 46 m out of the gates. Under the road between the zones they run into a passage with a dark
// wall at its end, at 281.13 m (tools/world/src/underpass.ts). Behind that wall nothing can ever be seen, and from 281.25 m on it is the next
// zone's bank. So the bridges are cut there, clean across: what is drawn of them, and what is solid. Before the wall nothing changes.
import { BufferAttribute, Matrix4, Vector3, type InstancedMesh, type Mesh, type Object3D } from 'three';

/** Metres: how far out of the zone's middle the cut is, just behind the wall, and the corridor of a bridge: half its width, and between which heights. */
const WALL = 281.2, WIDE = 6, LOW = -9, HIGH = 3;
const behind = (v: Vector3): boolean => Math.max(Math.abs(v.x), Math.abs(v.z)) > WALL && Math.min(Math.abs(v.x), Math.abs(v.z)) < WIDE && v.y > LOW && v.y < HIGH;

/** Takes out what lies wholly behind the walls. Returns how many triangles and copies went. */
export function endBehindWalls(root: Object3D): { triangles: number; copies: number } {
  const list: Mesh[] = [], v = new Vector3(), to = new Matrix4(); let triangles = 0, copies = 0; root.updateMatrixWorld(true);
  (function walk(o: Object3D): void { if (o.userData.moves) return; if ((o as Mesh).isMesh && (o as Mesh).geometry.index) list.push(o as Mesh); o.children.forEach(walk); })(root);
  for (const mesh of list) {
    const many = (mesh as InstancedMesh).isInstancedMesh ? mesh as InstancedMesh : null, p = mesh.geometry.attributes.position, index = mesh.geometry.index!.array;
    if (many) {
      const keep: number[] = []; for (let i = 0; i < many.count; i++) { many.getMatrixAt(i, to); if (!behind(v.setFromMatrixPosition(to.premultiply(many.matrixWorld)))) keep.push(i); }
      if (keep.length === many.count) continue;
      if (!keep.length) { many.removeFromParent(); copies += many.count; continue; }
      copies += many.count - keep.length;
      keep.forEach((from, i) => { many.getMatrixAt(from, to); many.setMatrixAt(i, to); if (many.instanceColor) for (let k = 0; k < 3; k++) many.instanceColor.array[i * 3 + k] = many.instanceColor.array[from * 3 + k]; });
      many.count = keep.length; continue;
    }
    const g = mesh.geometry, names = Object.keys(g.attributes), w: number[] = []; for (let i = 0; i < p.count; i++) w.push(...v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).toArray());
    const lists = names.map((n) => { const a = g.attributes[n]!; return { a, size: a.itemSize, more: [] as number[] }; });
    const cut = cutAcross(w, index, (from, to, t) => { for (const { a, size, more } of lists) for (let k = 0; k < size; k++) { const at = (i: number): number => (i < p.count ? a.getComponent(i, k) : more[(i - p.count) * size + k]!); more.push(at(from) + (at(to) - at(from)) * t); } });
    if (!cut) continue; triangles += cut.gone;
    if (!cut.index.length) { mesh.removeFromParent(); continue; }
    mesh.geometry = g.clone(); mesh.geometry.setIndex(cut.index);
    names.forEach((n, j) => { const { a, size, more } = lists[j]!; if (!more.length) return; const all = new BufferAttribute(new ((a.array as Float32Array).constructor as Float32ArrayConstructor)(a.count * size + more.length), size, a.normalized); for (let i = 0; i < all.count; i++) for (let k = 0; k < size; k++) all.setComponent(i, k, i < a.count ? a.getComponent(i, k) : more[(i - a.count) * size + k]!); mesh.geometry.setAttribute(n, all); });
  }
  return { triangles, copies };
}

/**
 * Cuts triangles off at the wall, in the corridor of a bridge. `w`: their points in the world, three numbers each; `made`: called for every new point, which
 * lies between two others at a part of the way. Null if nothing of them stands behind it.
 */
export function cutAcross(w: number[], index: ArrayLike<number>, made: (from: number, to: number, t: number) => void): { index: number[]; gone: number } | null {
  const over = (i: number): number => Math.max(Math.abs(w[i * 3]!), Math.abs(w[i * 3 + 2]!)) - WALL, inside = (i: number): boolean => Math.min(Math.abs(w[i * 3]!), Math.abs(w[i * 3 + 2]!)) < WIDE && w[i * 3 + 1]! > LOW && w[i * 3 + 1]! < HIGH;
  const out: number[] = [], known = new Map<string, number>(); let gone = 0, any = false;
  const between = (a: number, b: number): number => {
    const [i, j] = a < b ? [a, b] : [b, a], key = `${i},${j}`; let k = known.get(key); if (k !== undefined) return k;
    const t = over(i) / (over(i) - over(j)); made(i, j, t); k = w.length / 3; for (let c = 0; c < 3; c++) w.push(w[i * 3 + c]! + (w[j * 3 + c]! - w[i * 3 + c]!) * t); known.set(key, k); return k;
  };
  for (let t = 0; t < index.length; t += 3) {
    const tri = [index[t]!, index[t + 1]!, index[t + 2]!]; if (!tri.some((i) => over(i) > 0 && inside(i))) { out.push(...tri); continue; }
    any = true; const poly = tri.flatMap((a, k) => { const b = tri[(k + 1) % 3]!, da = over(a), db = over(b); return [...(da <= 0 ? [a] : []), ...((da < 0 && db > 0) || (da > 0 && db < 0) ? [between(a, b)] : [])]; });
    if (poly.length < 3) { gone++; continue; } for (let k = 2; k < poly.length; k++) out.push(poly[0]!, poly[k - 1]!, poly[k]!);
  }
  return any ? { index: out, gone } : null;
}

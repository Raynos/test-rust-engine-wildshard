// Ends the gate islands exactly on the zone's border. The ring road's own land starts there and takes over the same
// points; an island that ran on under the verge would flicker through it.
import { BufferAttribute, BufferGeometry, Matrix4, Vector3, type InstancedMesh, type Mesh, type Object3D } from 'three';

const HALF = 250;
/** How far to each side of a gate, and between which heights, the islands are cut. What floats higher or lower may lean out. */
const WIDE = 45, LOW = -60, HIGH = 6;

/** Cuts all still things at the four gates. Returns how many triangles and copies went. */
export function endAtBorder(root: Object3D): { cut: number; copies: number } {
  const list: Mesh[] = []; let cut = 0, copies = 0; root.updateMatrixWorld(true);
  (function walk(o: Object3D): void { if (!o.visible || o.userData.moves) return; if ((o as Mesh).isMesh && (o as Mesh).geometry.index) list.push(o as Mesh); o.children.forEach(walk); })(root);
  for (const mesh of list) {
    const many = (mesh as InstancedMesh).isInstancedMesh ? mesh as InstancedMesh : null;
    if (many) {
      const to = new Matrix4(), at = new Vector3(), keep: number[] = [];
      for (let i = 0; i < many.count; i++) { many.getMatrixAt(i, to); at.setFromMatrixPosition(to.premultiply(many.matrixWorld)); if (!(gate(at, 0) && Math.max(Math.abs(at.x), Math.abs(at.z)) > HALF)) keep.push(i); }
      if (keep.length === many.count || keep.length === 0) continue;
      copies += many.count - keep.length;
      keep.forEach((from, i) => { many.getMatrixAt(from, to); many.setMatrixAt(i, to); if (many.instanceColor) for (let k = 0; k < 3; k++) many.instanceColor.array[i * 3 + k] = many.instanceColor.array[from * 3 + k]; });
      many.count = keep.length; continue;
    }
    for (const [axis, sign] of [['x', -1], ['x', 1], ['z', -1], ['z', 1]] as const) { const g = ended(mesh, axis, sign); if (g) { mesh.geometry = g.geometry; cut += g.cut; } }
  }
  return { cut, copies };
}

const gate = (v: Vector3, more: number): boolean => v.y > LOW - more && v.y < HIGH + more && Math.min(Math.abs(v.x), Math.abs(v.z)) < WIDE + more;

/** A shape without what lies past one side, or null if nothing does. New points stand on the line itself. */
function ended(mesh: Mesh, axis: 'x' | 'z', sign: number): { geometry: BufferGeometry; cut: number } | null {
  const g = mesh.geometry, p = g.attributes.position, ix = g.index!.array, places: Vector3[] = [], out = new Float32Array(p.count); let any = false;
  for (let i = 0; i < p.count; i++) { const v = new Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld); places.push(v); out[i] = v[axis] * sign - HALF; any ||= out[i] > 1e-4 && gate(v, 0); }
  if (!any) return null;
  const names = Object.keys(g.attributes), data = names.map((n) => { const a = g.attributes[n], list: number[] = []; for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) list.push(a.getComponent(i, k)); return list; });
  const back = mesh.matrixWorld.clone().invert(), made = new Map<string, number>(), index: number[] = []; let count = p.count, cut = 0;
  const between = (a: number, b: number): number => {
    const [i, j] = a < b ? [a, b] : [b, a], key = `${i} ${j}`; let n = made.get(key); if (n !== undefined) return n;
    const t = out[i] / (out[i] - out[j]);
    names.forEach((name, d) => {
      const size = g.attributes[name].itemSize, list = data[d];
      if (name === 'position') { const v = places[i].clone().lerp(places[j], t); v[axis] = sign * HALF; v.applyMatrix4(back); list.push(v.x, v.y, v.z); }
      else for (let k = 0; k < size; k++) list.push(list[i * size + k] * (1 - t) + list[j * size + k] * t);
    });
    made.set(key, (n = count++)); return n;
  };
  for (let t = 0; t < ix.length; t += 3) {
    const tri = [ix[t], ix[t + 1], ix[t + 2]];
    if (tri.every((i) => out[i] <= 1e-4) || !tri.some((i) => gate(places[i], 0))) { index.push(...tri); continue; }
    cut++; const left: number[] = [];
    tri.forEach((a, k) => { const b = tri[(k + 1) % 3], inside = out[a] <= 1e-4; if (inside) left.push(a); if (inside !== out[b] <= 1e-4) { const n = between(a, b); if (Math.abs(out[inside ? a : b]) > 1e-4) left.push(n); } });
    for (let k = 2; k < left.length; k++) index.push(left[0], left[k - 1], left[k]);
  }
  const geometry = new BufferGeometry(); names.forEach((n, d) => geometry.setAttribute(n, new BufferAttribute(Float32Array.from(data[d]), g.attributes[n].itemSize)));
  geometry.setIndex(new BufferAttribute(Uint32Array.from(index), 1)); return { geometry, cut };
}

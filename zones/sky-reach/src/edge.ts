// The room's four barred rope bridges hang 46 m out of the gates. Under the road between the zones they run into a passage with a dark
// wall at its end (tools/world/src/underpass.ts). What lies wholly behind that wall can never be seen, and is in the next zone's bank.
import { Matrix4, Vector3, type InstancedMesh, type Mesh, type Object3D } from 'three';

/** Metres: how far out of the zone's middle the wall stands, and the corridor of a bridge: half its width, and between which heights. */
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
    const gone = new Uint8Array(p.count); let any = false; for (let i = 0; i < p.count; i++) if (behind(v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld))) { gone[i] = 1; any = true; }
    if (!any) continue;
    const keep: number[] = []; for (let t = 0; t < index.length; t += 3) if (gone[index[t]] && gone[index[t + 1]] && gone[index[t + 2]]) triangles++; else keep.push(index[t], index[t + 1], index[t + 2]);
    if (!keep.length) { mesh.removeFromParent(); continue; }
    mesh.geometry = mesh.geometry.clone(); mesh.geometry.setIndex(keep);
  }
  return { triangles, copies };
}

// What of the yard leaves with distance. The room builds many things again and again: boxes, frames, posts, panes. They hardly fold, so
// each would keep its last few triangles as far as 16 km away, and all that is left there has to fit into one group of the cook.
import { InstancedMesh, Matrix4, Vector3, type Mesh, type Object3D } from 'three';
import { far } from '@engine2/sdk';

/** Things up to this wide go, and the metres of distance for each metre of width by which they are gone: ten pixels are left of them then. */
const WIDEST = 13, PER_METRE = 200, LEAST = 500;
/** These were told already where to leave, or are firs, which make the skyline. */
const SETTLED = /^(small |herbs$|stones$)/;

/** Tells everything in the open that stands still and isn't wide when to leave. Returns how many triangles that is, with every copy. */
export function away(world: Object3D): number {
  let sum = 0; const size = new Vector3(), x = new Matrix4();
  for (const o of world.children) {
    const mesh = o as Mesh, many = (o as InstancedMesh).isInstancedMesh ? (o as InstancedMesh) : null; if (!mesh.isMesh || SETTLED.test(mesh.name)) continue;
    const g = mesh.geometry, glow = g.attributes.aGlow, lit = !!glow && (glow.array as Float32Array).some((v) => v !== 0);     // (what glows is seen from farther)
    g.computeBoundingBox(); g.boundingBox!.getSize(size); mesh.updateMatrix(); let widest = 0;
    for (let i = 0; i < (many?.count ?? 1); i++) { if (many) { many.getMatrixAt(i, x); x.premultiply(mesh.matrix); } else x.copy(mesh.matrix); widest = Math.max(widest, size.length() * x.getMaxScaleOnAxis()); }
    if (widest > WIDEST) continue;
    const gone = Math.max(LEAST, Math.ceil(widest) * PER_METRE) * (lit ? 2 : 1); far(mesh, 'none', { gone, thin: gone * .5 }); sum += g.index!.count / 3 * (many?.count ?? 1);
  }
  return sum;
}

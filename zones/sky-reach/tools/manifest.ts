// One line for every mesh in a scene: what it is, where it stands, and a hash of its numbers. Two scenes match when their lines do.
import { createHash } from 'node:crypto';
export interface Row { name: string; tris: number; geo: string; at: string; inst: number; shown: boolean; world: number[] }
const bytes = (a: any) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
export function manifest(scene: any): Row[] {
  scene.updateMatrixWorld(true);
  const rows: Row[] = [], seen = new Map<any, string>();
  const visit = (o: any, name: string, vis: boolean): void => {
    const nm = o.name || name, v = vis && o.visible;
    if (o.isMesh && o.geometry?.attributes?.position) {
      const g = o.geometry; let h = seen.get(g);
      if (!h) { const c = createHash('sha256'); for (const k of Object.keys(g.attributes).sort()) { const a = g.attributes[k]; c.update(k); c.update(bytes(a.array ?? a.data.array)); } if (g.index) c.update(bytes(g.index.array)); seen.set(g, (h = c.digest('hex').slice(0, 12))); }
      const e = o.matrixWorld.elements as number[], full = (g.index?.count ?? g.attributes.position.count) / 3;
      const inst = o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? g.instanceCount : 1;
      rows.push({ name: nm || '(unnamed)', tris: full, geo: h, inst, shown: v, at: createHash('sha256').update(bytes(new Float32Array(e))).update(o.isInstancedMesh ? bytes(o.instanceMatrix.array) : '').digest('hex').slice(0, 12), world: [e[12], e[13], e[14]].map((n) => +n.toFixed(3)) });
    }
    for (const c of o.children) visit(c, nm, v);
  };
  visit(scene, '', true); return rows;
}

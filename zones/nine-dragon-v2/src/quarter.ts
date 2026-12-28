// For trying things out: only what stands in one part of the city, so that a cook takes minutes.
import { foliage, foliageOf } from '@engine2/sdk';
import { InstancedMesh, Matrix4, Mesh, type BufferGeometry, type Object3D } from 'three';

/** Takes out of `of` every copy and every triangle that `keep` does not want. */
export function quarter(of: Object3D, keep: (x: number, y: number, z: number) => boolean): void {
  const m = new Matrix4(), e = m.elements;
  for (const o of [...of.children]) {
    if (o instanceof InstancedMesh) { let n = 0; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); if (!keep(e[12]!, e[13]!, e[14]!)) continue; o.setMatrixAt(n, m); if (o.instanceColor) o.instanceColor.copyAt(n, o.instanceColor, i); n++; } o.count = n; if (!n) of.remove(o); }
    else if (o instanceof Mesh) { const g = o.geometry as BufferGeometry, p = g.getAttribute('position'), ix = g.index!.array, out: number[] = [], { x, y, z } = o.position, grown = foliageOf(g); for (let i = 0; i < ix.length; i += 3) if (keep(x + p.getX(ix[i]!), y + p.getY(ix[i]!), z + p.getZ(ix[i]!))) out.push(ix[i]!, ix[i + 1]!, ix[i + 2]!); if (out.length) g.setIndex(out); else of.remove(o);
      // (leaves are numbers too)
      if (grown && out.length) { const stays = (r: { at: readonly [number, number, number] }): boolean => keep(x + r.at[0], y + r.at[1], z + r.at[2]), rows = grown.rows.filter(stays), tubes = grown.tubes?.filter(stays); if (rows.length) foliage(g, { ...grown, rows, ...(tubes ? { tubes } : {}) }); else of.remove(o); } }
  }
}

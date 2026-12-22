// Lists what the sleeping mountain is made of and which of it shows at rest: node tools/sleeper-parts.ts
import '../src/cuts/browser.ts';
import { Mesh, type Object3D } from 'three';
const { buildRoom } = await import('../src/build-room.ts');
const room = await buildRoom(), rig = room.g.sleeperRig;
rig.root.updateMatrixWorld(true);
const seen = (o: Object3D): boolean => { for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };
for (const b of rig.stone) {
  let n = 0;
  for (const [i, q] of (b as any).pieces.entries()) if (seen(q)) { n++; if (b.mesh.name.includes('body')) console.log('  body piece', i, 'in', q.parent.name || q.parent.type, 'triangles', (q.geometry.index?.count ?? q.geometry.attributes.position.count) / 3, 'at', q.getWorldPosition(q.position.clone()).toArray().map((v: number) => v.toFixed(1)).join(' ')); }
  const r = b.mesh.geometry.drawRange;
  console.log(b.mesh.name, 'pieces', (b as any).pieces.length, 'shown', n, 'draws', r.count / 3, 'of', b.mesh.geometry.index!.count / 3, 'triangles');
}
rig.root.traverse((o: Object3D) => { if (o instanceof Mesh && seen(o)) console.log(o.name || 'thing', 'in', o.parent!.name || o.parent!.type, '| layers', o.layers.mask, '| material', (o.material as any).type, '| triangles', (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3, '| range', o.geometry.drawRange.start, o.geometry.drawRange.count); });

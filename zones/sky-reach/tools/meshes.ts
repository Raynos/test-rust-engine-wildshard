// The heaviest meshes, by name and place, at the room's close-up tier.
import { buildRoom } from '../src/build-room.ts';
const { scene } = buildRoom(0.01); const rows: any[] = [];
scene.traverse((o: any) => { if (!o.isMesh) return; const g = o.geometry, all = (g.index?.count ?? g.attributes.position.count) / 3, n = Math.min(g.drawRange.count, all * 3) / 3; g.computeBoundingSphere(); rows.push([Math.round(n), Math.round(all), o.name || o.parent?.name, o.material.type, o.visible, o.getWorldPosition(g.boundingSphere.center.clone()).toArray().map(Math.round).join(), g.boundingSphere.radius.toFixed(0)]); });
rows.sort((a, b) => b[0] - a[0]); console.log('drawn', rows.reduce((a, r) => a + r[0], 0), 'all', rows.reduce((a, r) => a + r[1], 0));
for (const r of rows.slice(0, 40)) console.log(r.join('  '));

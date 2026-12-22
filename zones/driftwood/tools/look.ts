// Lists what the copied room builds: node tools/look.ts
import { buildRoom } from '../src/build-room.ts';

const t = performance.now(), r = await buildRoom();
console.log('built in', Math.round(performance.now() - t), 'ms', Math.round(process.memoryUsage.rss() / 1e6), 'MB');
const by = new Map<string, any>(), seen = new Set(), total = { stored: 0, placed: 0, copies: 0 };
r.scene.traverse((o: any) => {
  if (!o.isMesh) return;
  const g = o.geometry, tri = (g.index ? g.index.count : g.attributes.position.count) / 3, copies = o.isInstancedMesh ? o.instanceMatrix.count : 1;
  let where = o.name; for (let p = o.parent; p; p = p.parent) if (p.name) where = `${p.name}/${where}`;
  const k = `${where.replace(/\d+/g, '#')} | ${Object.keys(g.attributes).join(',')} | ${o.material.type} ${o.material.name ?? ''} ${o.isInstancedMesh ? 'copies' : ''}`;
  const b = by.get(k) ?? { k, meshes: 0, stored: 0, placed: 0, copies: 0 }; by.set(k, b);
  const once = seen.has(g) ? 0 : tri; seen.add(g);
  b.meshes++; b.stored += once; b.placed += tri * copies; b.copies += copies; total.stored += once; total.placed += tri * copies; total.copies += o.isInstancedMesh ? copies : 0;
});
for (const b of [...by.values()].sort((x, y) => y.placed - x.placed)) console.log(String(b.meshes).padStart(5), String(Math.round(b.stored)).padStart(9), String(Math.round(b.placed)).padStart(9), String(b.copies).padStart(7), b.k);
console.log(total);

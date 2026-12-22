// What the room's world holds once built: meshes, triangles and materials, and what went wrong.   node tools/census.ts
import { buildRoom } from '../src/build-room.ts';

const t0 = performance.now(), room = await buildRoom();
console.log(((performance.now() - t0) / 1000).toFixed(1), 's; trouble:', room.trouble, 'missing:', room.missing);
const by = new Map<string, { meshes: number; stored: number; placed: number; hidden: number; names: Set<string> }>(), seen = new Set<unknown>(); let meshes = 0, stored = 0, placed = 0, bare = 0;
room.scene.traverse((o: any) => {
  if (!o.isMesh && !o.isPoints && !o.isLine && !o.isSprite) return;
  const g = o.geometry, n = (g?.index?.count ?? g?.attributes.position?.count ?? 0) / 3, copies = o.isInstancedMesh ? o.count : 1;
  if (!g?.attributes.position?.array?.length) bare++;
  let shown = true; for (let p = o; p; p = p.parent) shown &&= p.visible;
  for (const m of [o.material].flat()) {
    const key = `${m.type} ${m.customProgramCacheKey?.()?.toString().slice(0, 40).replace(/\s+/g, ' ') ?? ''} ${m.transparent ? 'blend' : ''}${m.side === 2 ? ' double' : ''}`;
    const r = by.get(key) ?? { meshes: 0, stored: 0, placed: 0, hidden: 0, names: new Set<string>() }; by.set(key, r);
    r.meshes++; if (!seen.has(g)) r.stored += n; r.placed += n * copies; if (!shown) r.hidden++; r.names.add(o.name || o.parent?.name || '?');
  }
  meshes++; if (!seen.has(g)) stored += n; placed += n * copies; seen.add(g);
});
console.log({ meshes, stored, placed, bare, movers: room.movers.list.length, systems: room.game.systems.length });
for (const [k, r] of [...by].sort((a, b) => b[1].placed - a[1].placed)) console.log(String(r.meshes).padStart(5), String(Math.round(r.stored)).padStart(9), String(Math.round(r.placed)).padStart(9), String(r.hidden).padStart(4), k, '|', [...r.names].slice(0, 6).join(', ').slice(0, 120));
process.exit(0);

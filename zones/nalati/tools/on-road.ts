// What is drawn on the travel version's roads, solid or not: every loose piece of a mesh that rises over a road.
//   node tools/on-road.ts
import { Vector3 } from 'three';
import { travel } from '../src/travel.ts';

travel.on = true;
const { buildRoom } = await import('../src/build-room.ts'), { ROADS } = await import('../src/room/world/layout.ts');
const { scene } = await buildRoom(), MAIN = ROADS.filter((r) => ['north', 'south', 'east', 'west'].includes(r.id)), q = { d: 0, s: 0 }, v = new Vector3();
scene.updateMatrixWorld(true);
const found = new Map<string, { n: number; hi: number }>();
scene.traverse((o: any) => {
  const g = o.geometry; if (!o.isMesh || o.isInstancedMesh || !o.visible || !g.index || !(g.attributes.aData || g.attributes.aKit)) return;
  // Loose pieces: corners joined by triangles.
  const n = g.attributes.position.count, top = new Int32Array(n).map((_, i) => i), I = g.index.array, root = (i: number): number => { while (top[i] !== i) i = top[i] = top[top[i]]; return i; };
  for (let t = 0; t < I.length; t += 3) { const a = root(I[t]); top[root(I[t + 1])] = a; top[root(I[t + 2])] = a; }
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(o.matrixWorld);
    if (Math.max(Math.abs(v.x), Math.abs(v.z)) > 250 || Math.hypot(v.x, v.z) < 3) continue;   // convert.ts clears the very middle
    for (const r of MAIN) if (r.field.query(v.x, v.z, q) && q.d < 6) {
      const s = Math.floor(q.s), up = v.y - r.y[s]; if (up < .12 || up > 3 || r.bridges.some(([a, b]) => s >= a - 2 && s <= b + 2)) continue;
      // Pieces that lie together count as one thing: a 4 m square.
      const key = `${r.id} near ${Math.round(v.x / 4) * 4}, ${Math.round(v.z / 4) * 4} (${o.name || o.parent?.name || 'mesh'})`, f = found.get(key) ?? { n: 0, hi: 0 }; f.n++; f.hi = Math.max(f.hi, up); found.set(key, f); root(i);
    }
  }
});
for (const [where, { n, hi }] of found) console.log(where, n, 'corners, up to', hi.toFixed(2), 'm over the road');
if (!found.size) console.log('nothing');

// What meshoptimizer would take off each program's meshes at a given error in metres.
import { MeshoptSimplifier as S } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { buildRoom } from '../src/build-room.ts';
await S.ready; const { scene } = buildRoom(0.01); const by = new Map<string, number[]>();
const seen = new Set();
scene.traverse((o: any) => {
  if (!o.isMesh || seen.has(o.geometry) || o.geometry.isInstancedBufferGeometry) return; const g = o.geometry; seen.add(g);
  if (!g.index) return;
  const start = Math.max(0, g.drawRange.start), n = Math.min(g.drawRange.count, g.index.count - start), idx = new Uint32Array(g.index.array.slice(start, start + n));
  const k = Object.keys(g.attributes).join('+'), r = by.get(k) ?? [0, 0, 0, 0]; r[0]++; r[1] += n / 3;
  const pos = new Float32Array(g.attributes.position.array), c = g.attributes.color, w: number[] = [], a = new Float32Array(pos.length);
  for (let i = 0; i < pos.length / 3; i++) for (let j = 0; j < 3; j++) a[i * 3 + j] = c ? c.array[i * c.itemSize + j] / 255 : 0;
  for (const [q, e] of [[2, 0.012], [3, 0.03]]) r[q] += S.simplifyWithAttributes(idx, pos, 3, a, 3, [0.3, 0.3, 0.3], null, 0, e, ['ErrorAbsolute'] as any)[0].length / 3;
  by.set(k, r);
});
for (const [k, r] of by) console.log(k, r.map(Math.round).join('  '));

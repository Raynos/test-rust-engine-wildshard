// What the room builds: every mesh with its triangles, copies, material and point data. node tools/census.ts
import { buildRoom, drawn } from '../src/build-room.ts';
const t0 = process.hrtime.bigint(), { scene } = await buildRoom();
console.log(`built in ${(Number(process.hrtime.bigint() - t0) / 1e9).toFixed(1)} s`);
scene.updateMatrixWorld(true);
const rows: { n: number; line: string; key: string }[] = [], shapes = new Map<unknown, number>();
scene.traverse((o: any) => {
  if (!o.isMesh && !o.isPoints && !o.isLine) return;
  let shown = true; for (let p = o; p; p = p.parent) shown &&= p.visible;
  const m = [o.material].flat()[0], g = o.geometry, path: string[] = []; for (let p = o; p?.parent; p = p.parent) path.unshift(p.name || p.type);
  const key = `${m.type}|${m.customProgramCacheKey?.toString().length > 200 ? '' : String(m.customProgramCacheKey?.() ?? '').slice(0, 60)}`; shapes.set(g, (g.index?.count ?? g.attributes.position.count) / 3);
  rows.push({ n: drawn(o), key, line: `${shown ? ' ' : 'H'} ${String(Math.round(drawn(o))).padStart(8)} x${o.isInstancedMesh ? o.count : g.instanceCount !== undefined && Number.isFinite(g.instanceCount) ? g.instanceCount : 1} ${path.join('/').slice(0, 70)} | ${key} ${m.name} | ${Object.keys(g.attributes).join(',')}` });
});
rows.sort((a, b) => b.n - a.n);
console.log(`${rows.length} meshes, ${shapes.size} shapes, ${Math.round([...shapes.values()].reduce((a, b) => a + b, 0)).toLocaleString('en')} different triangles, ${Math.round(rows.reduce((s, r) => s + r.n, 0)).toLocaleString('en')} placed`);
for (const r of rows.slice(0, Number(process.argv[2] ?? 400))) console.log(r.line);

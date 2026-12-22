// Lists what the room built: every mesh with its shape, copies, triangles and material. `tally.ts <text>` shows the matching meshes one by one.
import { buildRoom } from '../src/build-room.ts';

const t0 = performance.now(), r = await buildRoom(), rows: any[] = [], shapes = new Set<any>(), want = process.argv[2];
let own = 0, placed = 0;
r.scene.traverse((o: any) => {
  if (!o.isMesh) return;
  const g = o.geometry, n = (g.index?.count ?? g.attributes.position?.count ?? 0) / 3, copies = o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? g.instanceCount : 1;
  let path = o.userData.cost ?? o.name, p = o.parent; while (p && p !== r.scene) { path = `${p.name || p.type}/${path}`; p = p.parent; }
  if (!shapes.has(g)) own += n;
  shapes.add(g); placed += n * copies;
  const box = g.boundingBox ? `${g.boundingBox.min.toArray().map(Math.round)} to ${g.boundingBox.max.toArray().map(Math.round)}` : '';
  rows.push({ path, tris: n, copies, seen: o.visible, defines: Object.keys(o.material.defines ?? {}).join(' '), box, attrs: Object.keys(g.attributes).join(' ') });
});
if (want) for (const x of rows.filter((x) => x.path.includes(want))) console.log(JSON.stringify(x));
else {
  const by = new Map<string, any>();
  for (const x of rows) {
    const k = `${x.path.replace(/\d+/g, '#')} | ${x.defines} | ${x.attrs}`, e = by.get(k) ?? { meshes: 0, tris: 0, copies: 0, placed: 0 };
    e.meshes++; e.tris += x.tris; e.copies += x.copies; e.placed += x.tris * x.copies; by.set(k, e);
  }
  for (const [k, e] of [...by].sort((a, b) => b[1].placed - a[1].placed)) console.log(e.meshes, Math.round(e.tris), e.copies, Math.round(e.placed), k);
}
const kinds: Record<string, number> = {}; for (const l of r.lamps) kinds[l.radius] = (kinds[l.radius] ?? 0) + 1;
console.log({ rows: rows.length, own, placed, kinds, solids: r.physics.solids.length, ms: Math.round(performance.now() - t0) });

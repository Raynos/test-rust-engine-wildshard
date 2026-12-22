// Lists every shader program in the room, with the attributes and settings it reads.
import { createHash } from 'node:crypto';
import { buildRoom } from '../src/build-room.ts';
const COMMON = /^u(Time|Sun|Amb|Fog|Shadow|Wind|Player|Cloud|Res|Paint|Tide|Town|Lamp)/;
const { scene } = buildRoom(0.01);
const progs = new Map<string, any>();
scene.traverse((o: any) => {
  if (!o.isMesh) return;
  const m = o.material, id = createHash('sha256').update((m.vertexShader ?? '') + (m.fragmentShader ?? '')).digest('hex').slice(0, 6);
  const k = [id, m.type, JSON.stringify(m.defines ?? {}), 'side' + m.side, m.transparent ? 'blend' + m.blending : 'solid', 'order' + o.renderOrder].join(' ');
  let p = progs.get(k);
  if (!p) progs.set(k, (p = { n: 0, mats: new Set(), names: new Set(), layers: new Set(), copies: 0, tris: 0, attrs: Object.keys(o.geometry.attributes).join(), own: Object.keys(m.uniforms ?? {}).filter((u) => !COMMON.test(u)).join(' ') }));
  p.n++; p.mats.add(m); p.layers.add(o.layers.mask);
  p.names.add((o.name || '-') + (o.visible ? '' : ' (hidden)') + ' in ' + (o.parent?.name || '-'));
  if (o.isInstancedMesh) p.copies += o.count;
  p.tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
});
for (const [k, p] of progs) {
  console.log(`${k}: ${p.n} meshes, ${p.mats.size} materials, ${p.copies} copies, ${Math.round(p.tris)} triangles, layers ${[...p.layers].join()}`);
  console.log(`   ${p.attrs} | ${p.own}\n   ${[...p.names].slice(0, 9).join('; ')}`);
}

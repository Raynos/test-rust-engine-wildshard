// What the room's scene is made of: every sort of material with its handles, and the shape of its geometry.
import { buildRoom } from '../src/build-room.ts';
const r = await buildRoom(), seen = new Map<string, any>();
r.scene.traverse((o: any) => {
  if (!o.isMesh) return;
  const m = o.material, u = m.uniforms ?? {}, g = o.geometry, say = (v: any): string => (v?.isColor ? v.getHexString() : v?.isTexture ? 'tex' : typeof v === 'number' ? String(v) : typeof v);
  const k = [o.isInstancedMesh ? 'copies' : 'mesh', m.type, m.side, m.transparent ? 'clear' : '', m.flatShading ? 'flat' : '', Object.entries(u).filter(([n]) => /Tint|Gloss|Emis|Wrap|Rim|Wind|Opac|map|Map/.test(n)).map(([n, v]: any) => `${n}=${say(v.value)}`).join(' '), Object.keys(g.attributes).join()].join(' | ');
  const e = seen.get(k) ?? { n: 0, tris: 0, points: 0, moved: 0, eg: '' }; seen.set(k, e); e.n++; e.tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3; e.points += g.attributes.position.count;
  if (o.matrixWorld.elements.some((v: number, i: number) => Math.abs(v - (i % 5 ? 0 : 1)) > 1e-6)) e.moved++;
  e.eg ||= o.name || o.parent?.name || JSON.stringify(o.userData).slice(0, 60);
});
for (const [k, e] of seen) console.log(k, '\n    ', JSON.stringify(e));
console.log(Object.keys(r.world), Object.keys(r.terrain));

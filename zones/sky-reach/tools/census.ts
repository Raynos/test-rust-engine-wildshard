// What the scene is made of, by shader program: a program is one vertex + fragment text plus its switches.
import { createHash } from 'node:crypto';
import { buildRoom } from '../src/build-room.ts';
const { scene } = buildRoom(); const progs = new Map<string, any>();
const visit = (o: any, name: string, vis: boolean, path: string): void => {
  const nm = o.name || name, v = vis && o.visible;
  if (o.isMesh) { const m = o.material, id = createHash('sha256').update(m.vertexShader + m.fragmentShader).digest('hex').slice(0, 6), g = o.geometry;
    const k = `${id} ${JSON.stringify(m.defines ?? {})} side${m.side} ${m.transparent ? 'blend' + m.blending : 'solid'}`;
    let p = progs.get(k); if (!p) progs.set(k, (p = { k, vs: m.vertexShader.length, fs: m.fragmentShader.length, meshes: 0, hidden: 0, tris: 0, placed: 0, inst: 0, mats: new Set(), names: new Map(), attrs: Object.entries(g.attributes).map(([a, b]: any) => `${a}${b.itemSize}${b.array.constructor.name.replace('Array', '')}`).join(' '), uni: Object.keys(m.uniforms).filter((u) => !/^u(Time|Sun|Amb|Fog|Shadow|Wind|Player|Cloud|Res|Paint|Tide|Town|Lamp)/.test(u)).join(' ') }));
    const n = (g.index?.count ?? g.attributes.position.count) / 3, dr = Math.min(n, g.drawRange.count / 3), i = o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? g.instanceCount : 1;
    p.meshes++; if (!v) p.hidden++; p.tris += n; p.placed += dr * i; if (i > 1) p.inst += i; p.mats.add(m); p.names.set(nm, (p.names.get(nm) ?? 0) + dr * i); }
  for (const c of o.children) visit(c, nm, v, path + '/' + nm);
};
visit(scene, '', true, '');
for (const p of [...progs.values()].sort((a, b) => b.placed - a.placed)) console.log(`${p.k}\n   meshes ${p.meshes} hidden ${p.hidden} tris ${Math.round(p.tris)} placed ${Math.round(p.placed)} inst ${p.inst} mats ${p.mats.size} glsl ${p.vs}/${p.fs}\n   attrs ${p.attrs}\n   uniforms ${p.uni}\n   names ${[...p.names].sort((a: any, b: any) => b[1] - a[1]).slice(0, 6).map(([a, b]: any) => `${a || '-'}:${Math.round(b)}`).join(' | ')}`);

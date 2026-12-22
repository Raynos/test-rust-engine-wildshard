// Lists the room's lamps by colour, and what the rock and the scatter are made of.
import { buildRoom } from '../src/build-room.ts';
const r = await buildRoom(), by = new Map<string, any>();
for (const l of r.lamps) { const k = l.color.getHexString(), e = by.get(k) ?? { n: 0, r: 0, i: 0, y0: 1e9, y1: -1e9, at: '' }; e.n++; e.r = Math.max(e.r, l.radius); e.i = Math.max(e.i, l.intensity); e.y0 = Math.min(e.y0, l.pos.y); e.y1 = Math.max(e.y1, l.pos.y); e.at = l.pos.toArray().map(Math.round).join(); by.set(k, e); }
console.table(Object.fromEntries(by));
const mats: Record<string, number> = {};
for (const c of r.terrain.chunks) { const a = c.mesh.geometry.attributes.att; for (let i = 0; i < c.indices.length; i += 3) { const k = `${c.interior ? 'in' : 'out'} ${Math.round(a.getZ(c.indices[i]) * 255)}`; mats[k] = (mats[k] ?? 0) + 1; } }
console.log(mats);
let glow = 0, tris = 0, edge = 0; const kinds: Record<string, number> = {};
r.scene.traverse((o: any) => { if (!o.isMesh || !o.geometry.attributes.color || !o.geometry.attributes.grain) return; const c = o.geometry.attributes.color, g = o.geometry.attributes.grain, ix = o.geometry.index.array; if (o.isInstancedMesh) { const k = `${o.userData.cost} wind ${o.material.uniforms.uWind.value} rim ${o.material.uniforms.uRim.value}`; kinds[k] = (kinds[k] ?? 0) + o.count; return; } for (let i = 0; i < ix.length; i += 3) { tris++; if (Math.max(c.getX(ix[i]), c.getY(ix[i]), c.getZ(ix[i])) > 1.0001) glow++; } });
console.log({ glow, tris }, kinds);

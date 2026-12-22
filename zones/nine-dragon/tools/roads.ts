// What stands in the travel version's two roads, and what reaches out of the cell: node tools/roads.ts
const Z = new URL('../src/', import.meta.url).href;
const { travel } = await import(Z + 'travel.ts'); travel.on = true;
const { buildLevel } = await import(Z + 'room/world/level.ts'); const { buildShafts } = await import(Z + 'room/world/shaft.ts'); const { signAtlas } = await import(Z + 'room/world/signs.ts');
import * as THREE from 'three';
const a = signAtlas(null as any), b = await buildLevel(5, a, async () => {}), s = buildShafts(a);
for (const c of [...b.colliders, ...s.colliders]) { const r = Math.abs(Math.cos(c.rotY)), q = Math.abs(Math.sin(c.rotY)), hx = c.hx * r + c.hz * q, hz = c.hx * q + c.hz * r;
  const y = c.y - 222; if (y + c.hy < 0.6 || y - c.hy > 3) continue;
  for (const [n, u, hu, v, hv] of [['NS', c.x, hx, c.z, hz], ['EW', c.z, hz, c.x, hx]] as const) if (Math.abs(u) - hu < 6 && Math.abs(v) - hv < 250) console.log(n, 'at', c.x.toFixed(1), c.z.toFixed(1), 'size', (c.hx * 2).toFixed(2), (c.hy * 2).toFixed(2), (c.hz * 2).toFixed(2), 'top', (y + c.hy).toFixed(2)); }
for (let L = 1; L <= 9; L++) { const g = L === 5 ? b.group : (await buildLevel(L, a, async () => {})).group; for (const root of [g, s.groups[L]!]) root.traverse((o: any) => { if (!o.isMesh) return; const box = new THREE.Box3().setFromObject(o), m = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z); if (m > 262) console.log('L' + L, o.name, m.toFixed(1)); }); }

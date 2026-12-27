// What is wrong with the travel version's four roads, and where: steep steps, and solids that stand on them.
//   node tools/road-check.ts
import { travel } from '../src/travel.ts';

travel.on = true;
const { buildRoom } = await import('../src/build-room.ts'), { ROADS } = await import('../src/room/world/layout.ts');
const room = await buildRoom(), w: any = room.world, MAIN = ['north', 'south', 'east', 'west'], q = { d: 0, s: 0 };
for (const id of MAIN) {
  const r = ROADS.find((e) => e.id === id)!, out: string[] = []; let last: { x: number; y: number; z: number } | null = null;
  for (const [i, p] of r.pts.entries()) {
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) > 250) continue;
    const y = w.ground(p.x, p.z), lean = last ? Math.atan2(Math.abs(y - last.y), Math.hypot(p.x - last.x, p.z - last.z)) * 57.3 : 0;
    if (lean > 14 || Math.abs(y - r.y[i]) > .5) out.push(`${p.x.toFixed(0)},${p.z.toFixed(0)}: ${lean.toFixed(0)} deg, y ${y.toFixed(1)}, planned ${r.y[i].toFixed(1)}`);
    last = { ...p, y };
  }
  console.log(id, 'bridges', JSON.stringify(r.bridges.map(([a, b]) => [r.pts[a], r.pts[b]])), '\n  ' + out.join('\n  '));
}
for (const x of [96, 100, 104, 108]) console.log('across east at x', x, [-10, -8, -6, -4, -2, 0, 2, 4].map((z) => w.ground(x, z).toFixed(1)).join(' '));
for (const z of [160, 164, 170, 200, 204, 208, 212, 216, 220]) console.log('across south at z', z, [-8, -5, -2, 0, 3, 6, 9].map((x) => w.ground(x, z).toFixed(1)).join(' '));
for (const s of room.physics.solids) {
  if (s.group === 128 || !s.on || s.verts.length > 600) continue;
  const v = s.verts, n = v.length / 3; let lo = 1e9, hi = -1e9, x = 0, z = 0, hit = '';
  for (let i = 0; i < v.length; i += 3) { x += v[i] / n; z += v[i + 2] / n; lo = Math.min(lo, v[i + 1]); hi = Math.max(hi, v[i + 1]); }
  for (const id of MAIN) {
    const r = ROADS.find((e) => e.id === id)!;
    for (let i = 0; i < v.length; i += 3) if (Math.abs(v[i]) < 250 && Math.abs(v[i + 2]) < 250 && r.field.query(v[i], v[i + 2], q) && q.d < 6.6) { const y = r.y[Math.floor(q.s)]; if (hi > y + .6 && lo < y + 3) hit = `${id}, ${q.d.toFixed(1)} m from its middle`; }
  }
  if (hit) console.log('stands on', hit, 'at', x.toFixed(1), z.toFixed(1), 'y', lo.toFixed(1), hi.toFixed(1), 'group', s.group, s.user ?? '');
}

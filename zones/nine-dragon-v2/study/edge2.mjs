// What stands within 14 m of the west and the east edge, near the zone's ground
const { plainCity } = await import('./src/room.ts'), { waysOf } = await import('./src/hidden.ts'); const c = await plainCity(), out = [];
for (const b of [...c.solids, ...c.under]) { const m = waysOf(b.rot), h = [b.hx, b.hy, b.hz], r = [0, 1, 2].map((a) => Math.abs(m[a]) * h[0] + Math.abs(m[3 + a]) * h[1] + Math.abs(m[6 + a]) * h[2]); const top = b.y + r[1];
  for (const [side, x] of [['west', -1], ['east', 1]]) if (x * b.x + r[0] > 236 && top > 246 && b.y - r[1] < 262 && r[0] * r[2] > 6) out.push([side, 'z', Math.round(b.z - r[2]), Math.round(b.z + r[2]), 'x', Math.round(b.x - r[0]), Math.round(b.x + r[0]), 'y', +(b.y - r[1]).toFixed(1), +top.toFixed(1), 'kind', b.paint?.as ?? '-']); }
out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[2] - b[2])); for (const o of out) console.log(o.join(' '));

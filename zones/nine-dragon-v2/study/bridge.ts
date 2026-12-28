import { plainCity } from '../src/room.ts';
const c = await plainCity(), all = [...c.solids.map((b) => ['s', b] as const), ...c.under.map((b) => ['u', b] as const)];
const [x0, x1, y0, y1, z0, z1] = process.argv.slice(2).map(Number) as number[];
const hit = all.filter(([, b]) => { const r = b.rot, m = r ? Math.max(b.hx, b.hz) : 0; return b.x + (m || b.hx) > x0! && b.x - (m || b.hx) < x1! && b.z + (m || b.hz) > z0! && b.z - (m || b.hz) < z1! && b.y + b.hy > y0! && b.y - b.hy < y1!; });
hit.sort((a, b) => b[1].hx * b[1].hy * b[1].hz - a[1].hx * a[1].hy * a[1].hz); console.log(hit.length);
for (const [w, b] of hit.slice(0, 60)) console.log(w, c.kind(b), 'as', b.paint?.as, 'tint', b.paint?.tint, 'at', [b.x, b.y, b.z].map((v) => v.toFixed(1)).join(' '), 'size', [b.hx * 2, b.hy * 2, b.hz * 2].map((v) => v.toFixed(2)).join(' '), b.rot ? 'rot ' + JSON.stringify(Object.values(b.rot).map((v) => +v.toFixed(2))) : '', b.nth);

// node lift.mjs LIDS.json starts.json OUT.json: the same starts, those under a lid put onto it. Starts whose air a lid fills are told.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const [, , lids, from, to] = process.argv, Q = Object.values(JSON.parse(readFileSync(lids, 'utf8'))).flat(), F = Object.values(JSON.parse(readFileSync(lids.replace(/json$/, 'full.json'), 'utf8'))).flat(), s = JSON.parse(readFileSync(from, 'utf8')); let up = 0, shut = 0, most = 0;
for (const p of s.starts) { const [x, y0, z] = p; let y = y0, no = false;
  for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) { const d = Math.hypot(u, v) * 0.1; if (d > 0.3001) continue; const e = 0.3 - Math.sqrt(Math.max(0, 0.09 - d * d)), a = x + u * 0.1, b = z + v * 0.1;
    if (F.some((f) => Math.abs(f[0] - a) < 0.051 && Math.abs(f[1] - b) < 0.051 && f[2] < y0 + 1.5 && f[3] > y0 + 0.3)) no = true;
    for (const q of Q) if (a >= q[0] && a <= q[2] && b >= q[1] && b <= q[3]) { const g = (a - q[0]) / (q[2] - q[0]), r = (b - q[1]) / (q[3] - q[1]), h = g >= r ? q[4] + (q[5] - q[4]) * g + (q[7] - q[5]) * r : q[4] + (q[6] - q[4]) * r + (q[7] - q[6]) * g; if (h - y0 < 1.5 && h - y0 > -0.3) y = Math.max(y, h - e + 0.02); } }
  if (no) shut++; if (y > y0 + 0.001) { up++; most = Math.max(most, y - y0); p[1] = +y.toFixed(2); } }
writeFileSync(to, JSON.stringify(s)); console.log(`${s.starts.length} starts, ${up} put up onto a lid, by ${most.toFixed(2)} m at most, ${shut} beside air that is filled`);

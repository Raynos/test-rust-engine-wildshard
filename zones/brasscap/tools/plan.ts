// Draws the room from above, for laying the travel roads: heights in bands, solids, the room's roads, and heights along the two middle lines.
//   node tools/plan.ts <out.png> [x0 z0 metres]   the last three, in the room's metres (0 to 500), look closer at one square
import { writeFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { buildRoom } from '../src/build-room.ts';
import { ROADS } from '../src/room/world/roads.ts';
const r = await buildRoom(), h = (x: number, z: number): number => r.terrain.heightAt(x + 250, z + 250) - 250, S = 1200, [X0, Z0, M] = process.argv.length > 5 ? process.argv.slice(3, 6).map(Number) : [0, 0, 500], K = S / M, cv = createCanvas(S, S), c = cv.getContext('2d');
for (let j = 0; j < S; j += 2) for (let i = 0; i < S; i += 2) { const y = h(i / K + X0 - 250, j / K + Z0 - 250), near = Math.abs(y) < 6; c.fillStyle = near ? `hsl(${90 + y * 8} 45% ${50 + y * 3}%)` : y > 0 ? `hsl(20 60% ${Math.min(85, 40 + y * .25)}%)` : `hsl(230 40% ${Math.max(12, 45 + y * .13)}%)`; c.fillRect(i, j, 2, 2); }
for (const s of r.physics.solids) { const v = s.verts; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < v.length; i += 3) { x0 = Math.min(x0, v[i]); x1 = Math.max(x1, v[i]); y0 = Math.min(y0, v[i + 1]); y1 = Math.max(y1, v[i + 1]); z0 = Math.min(z0, v[i + 2]); z1 = Math.max(z1, v[i + 2]); } c.strokeStyle = y1 > 246 && y0 < 262 ? '#f00' : y1 < 246 ? '#0ff6' : '#ff06'; c.strokeRect((x0 - X0) * K, (z0 - Z0) * K, Math.max(1, (x1 - x0) * K), Math.max(1, (z1 - z0) * K)); }
for (const q of ROADS) { c.strokeStyle = '#000'; c.beginPath(); q.pts.forEach((p, i) => (i ? c.lineTo((p[0] - X0) * K, (p[1] - Z0) * K) : c.moveTo((p[0] - X0) * K, (p[1] - Z0) * K))); c.stroke(); c.fillStyle = '#fff'; c.font = '12px sans-serif'; const p = q.pts[q.pts.length >> 1]; c.fillText(q.id, (p[0] - X0) * K, (p[1] - Z0) * K); }
c.strokeStyle = '#fff'; for (let k = 0; k <= 10; k++) { c.globalAlpha = .25; c.beginPath(); c.moveTo(k * 120, 0); c.lineTo(k * 120, S); c.moveTo(0, k * 120); c.lineTo(S, k * 120); c.stroke(); }
writeFileSync(process.argv[2], cv.toBuffer('image/png'));
for (const [name, f] of [['x=0, z', (t: number) => h(0, t)], ['z=0, x', (t: number) => h(t, 0)]] as const) console.log(name, Array.from({ length: 51 }, (_, i) => `${i * 10 - 250}:${f(i * 10 - 250).toFixed(0)}`).join(' '));

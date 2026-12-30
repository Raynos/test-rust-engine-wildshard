// What the running room holds and our copy of it doesn't: ROOM-LIST.json, made in a browser: [path, triangles, copies, seen, x, y, z, material, drawn].
// Two are the same when the name and the middle fit (3 m) and the triangles are not more than a third apart.
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { buildRoom } from '../src/build-room.ts';
import { run } from '../src/still-life.ts';
type Row = [string, number, number, number, number, number, number, string, number];
const room = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as Row[], { scene, zone } = buildRoom(1), ours: { n: string; t: number; c: number; at: Vector3; used?: boolean }[] = [];
{ const step = run(zone, (n, why) => console.log('BROKE', n, why.slice(0, 160))); for (let i = 0; i < 30; i++) step(1 / 30); scene.updateMatrixWorld(true); }
scene.traverse((o: any) => { if (!o.isMesh && !o.isPoints && !o.isLine) return; const g = o.geometry; if (!g.attributes.position) return; g.computeBoundingBox(); const at = g.boundingBox.getCenter(new Vector3()).applyMatrix4(o.matrixWorld); at.y -= 250; ours.push({ n: o.name || o.type, t: Math.round((g.index ? g.index.count : g.attributes.position.count) / 3), c: o.isInstancedMesh ? o.count : 1, at }); });
const left = room.filter((r) => { const n = r[0].split('/').at(-1)!, p = new Vector3(r[4], r[5], r[6]); let best, d = 1e9; for (const o of ours) { if (o.used || o.n !== n) continue; const w = o.at.distanceTo(p) + 20 * Math.abs(Math.log((o.t + 1) / (r[1] + 1))); if (w < d && Math.abs(Math.log((o.t + 1) / (r[1] + 1))) < .4 && o.at.distanceTo(p) < 3) { d = w; best = o; } } if (best) best.used = true; return !best; });
console.log('room', room.length, 'ours', ours.length, 'only in the room', left.length, 'only in ours', ours.filter((o) => !o.used).length);
for (const r of left.sort((a, b) => b[1] * b[2] - a[1] * a[2])) console.log(String(r[1]).padStart(7), 'x', r[2], r[3] ? 'seen  ' : 'hidden', `(${r[4]} ${r[5]} ${r[6]})`, r[0].slice(0, 130), r[7]);
const near = (r: Row): string => { const p = new Vector3(r[4], r[5], r[6]), l = ours.filter((o) => !o.used && o.at.distanceTo(p) < 4).sort((x, y) => Math.abs(x.t - r[1]) - Math.abs(y.t - r[1]))[0]; return l ? `OURS ${l.t} ${l.n}` : 'nothing of ours'; };
const by = new Map<string, Row[]>(); for (const r of left) { if (!r[3] || /SkinnedMesh/.test(r[0])) continue; const k = r[0].split('/').slice(1, 3).join('/') + ` (${Math.round(r[4] / 4) * 4} ${Math.round(r[5] / 4) * 4} ${Math.round(r[6] / 4) * 4})`; (by.get(k) ?? by.set(k, []).get(k)!).push(r); }
console.log('SEEN AND STILL'); for (const [k, l] of [...by].sort((x, y) => y[1].reduce((v, r) => v + r[1] * r[2], 0) - x[1].reduce((v, r) => v + r[1] * r[2], 0))) console.log(String(l.reduce((v, r) => v + r[1] * r[2], 0)).padStart(7), l.length, k, '|', near(l[0]!));
console.log('ONLY OURS'); for (const o of ours.filter((o) => !o.used).sort((a, b) => b.t - a.t).slice(0, 40)) console.log(o.t, 'x', o.c, o.at.toArray().map(Math.round).join(' '), o.n);

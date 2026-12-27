// Where the train goes into the rock, for tools/import-shaders.ts: node tools/mouths.ts
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildRoom } from '../src/build-room.ts';
import { lighting } from '../src/room/render/lit.ts';
const room = await buildRoom(), tone = new Map<number, number>(); let same = 0, all = 0, shine: number[] = [];
writeFileSync(resolve(import.meta.dirname, '../src/room/mouths.json'), `${JSON.stringify((lighting.uMouths.value as any).toArray())}\n`);
if (process.env.TELL) for (const c of room.chunks) { const A = (c as any).mesh.geometry.attributes.att, I = c.indices; for (let t = 0; t < I.length; t += 3) { all++; const w = [0, 1, 2].map((k) => Math.floor(A.getW(I[t + k]) * 4.99)); if (w[0] === w[1] && w[1] === w[2]) same++; shine.push(A.getY(I[t])); const m = Math.round(A.getZ(I[t]) * 255); tone.set(m, (tone.get(m) ?? 0) + 1); } }
if (process.env.TELL) { shine.sort((a, b) => a - b); console.log('one tone', same, 'of', all, 'materials', [...tone], 'bounced', [.1, .25, .5, .75, .9].map((q) => shine[Math.floor(q * shine.length)])); }

// Writes the walks of whole.txt anew from the room's own ways: every bridge of rope or light that is open, and from each gate's arch to the bridges of its island.
//   node zones/sky-reach/tools/walks.ts        prints them;  --write puts them in place of the walks that are there
// Heights are the room's own. After a cook `whole heights` tells whether ours are the same.
import { readFileSync, writeFileSync } from 'node:fs';
import type { Vector3 } from 'three';
import { buildRoom } from '../src/build-room.ts';
import { ROAD } from '../shaders/common.ts';
import type { Way } from '../src/room/world/ways.ts';

const { zone } = buildRoom(0), file = new URL('../whole.txt', import.meta.url), n = (v: number): number => Math.round(v * 100) / 100;
const point = (p: Vector3): string => `${n(p.x)},${n(p.y - ROAD)},${n(p.z)}`, lines: string[] = [];
const ways = (zone.ways as unknown as { ways: Iterable<Way> | Map<string, Way> }).ways, all = [...(ways instanceof Map ? ways.values() : ways)];
const open = all.filter((w) => (w.kind === 'rope' || w.kind === 'glow') && w.open());
for (const w of open) lines.push(`walk ${w.kind === 'glow' ? 'light' : 'rope'} ${w.id.replace(/^\w+:/, '')} | ${(w.kind === 'glow' ? w.path : [w.path[0]!, w.path.at(-1)!]).map(point).join(' ')}`);
for (const [id, dx, dz] of [['westgate', -1, 0], ['eastgate', 1, 0], ['northgate', 0, -1], ['southgate', 0, 1]] as const) {
  const isle = zone.isl(id), { x, z } = isle.def, at = { x: x + dx * 14, z: z + dz * 14 }, y = isle.topY(at.x, at.z); if (y === null) throw new Error(`${id} has no ground before its arch`);
  for (const w of open) for (const end of [w.from, w.to]) if (end.place === id) lines.push(`walk ${id}, arch to ${w.id.replace(/^\w+:/, '')} | ${n(at.x)},${n(y - ROAD)},${n(at.z)} ${point(end.pos)}`);
}
if (process.argv.includes('--write')) { const kept = readFileSync(file, 'utf8').split('\n').filter((l) => l && !l.startsWith('walk ')); writeFileSync(file, `${[...kept, ...lines].join('\n')}\n`); }
console.log(lines.join('\n'));

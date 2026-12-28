// A zone's `roads.txt` out of its room's own table of roads: node --experimental-transform-types tools/map/from-room.ts [zone...]
// Run it again when the room's roads move, then `node tools/map/roads.ts`.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inside, plain, type P2, type Way } from './roads.ts';

const ZONES = join(import.meta.dirname, '../../zones'), from = (zone: string, file: string): Promise<any> => import(join(ZONES, zone, file));
/** Where each room keeps them, and how: most say half the width. */
const ROOMS: Record<string, { file: string; read: (m: any) => Way[] }> = {
  brasscap: { file: 'src/room/world/roads.ts', read: (m) => m.ROADS.map((r: any) => ({ name: r.id, wide: r.width, points: r.pts.map(([x, z]: P2) => [x - 250, z - 250]) })) },   // the room counts from its corner
  cratefall: { file: 'src/room/world/layout.ts', read: (m) => m.ROADS.map((r: any, i: number) => ({ name: `${r.kind} ${i + 1}`, wide: 2 * r.w, points: m.ROAD_SAMPLES[i] })) },
  driftwood: { file: 'src/room/world/layout.ts', read: (m) => m.TRAILS.map((t: any) => ({ name: t.name, wide: 2 * t.w, points: t.pts.map((p: number[]) => [p[0], p[1]]) })) },
  mossgate: { file: 'src/room/world/layout.ts', read: (m) => m.ROADS.map((r: any, i: number) => ({ name: `road ${i + 1}`, wide: 2 * r.w, points: r.pts })) },
  nalati: { file: 'src/room/world/layout.ts', read: (m) => m.ROADS.map((r: any) => ({ name: r.name, wide: 2 * r.half, points: r.pts.map((p: any) => [p.x, p.z]) })) },
  'pine-hollow': { file: 'src/room/world/layout.ts', read: (m) => m.PATHS.map((p: any) => ({ name: p.id, wide: 2 * p.w, points: p.closed ? [...p.pts, p.pts[0]] : p.pts })) },
  'signal-dunes': { file: 'src/room/world/zone.ts', read: (m) => m.ROADS.map((r: any) => ({ name: r.name, wide: 2 * m.ROAD_HALF_WIDTH, points: r.pts })) },
  village: { file: 'trailer/ground.js', read: (m) => [...m.ROADS, ...m.PATHS].map((r: any, i: number) => ({ name: i < m.ROADS.length ? `road ${i + 1}` : `footpath ${i + 1 - m.ROADS.length}`, wide: 2 * r.half, points: r.pts })) },
};
for (const zone of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(ROOMS)) {
  const room = ROOMS[zone]; if (!room) throw new Error(`${zone}: this knows no table of roads. It knows ${Object.keys(ROOMS).join(', ')}`);
  const n = (v: number): string => String(+v.toFixed(1) + 0), lines = room.read(await from(zone, room.file)).flatMap((r) => inside(r.points).map((p) => `road ${r.name} | ${n(r.wide)} | ${plain(p, .4).map((q) => q.map(n).join(',')).join(' ')}`));
  writeFileSync(join(ZONES, zone, 'roads.txt'), `# The roads that the map draws, from the room's own table in ${room.file}: tools/map/from-room.ts wrote them.\n# road <name> | <metres wide> | <x,z of each point>\n${lines.join('\n')}\n`);
  console.log(`${zone}: ${lines.length} roads`);
}

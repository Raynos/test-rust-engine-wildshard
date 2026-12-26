// Writes what the check of the ways out of the Deep needs, without building the zone, in a second:
// `node --no-warnings tools/deep-places.ts FOLDER` makes FOLDER/driftwood.winds, as `wshard winds . --variant travel` does, and FOLDER/places.txt:
// `start NAME x y z d`, on the floor 9 m round the foot of each way up, `d` metres over it, and `shore x y z`, low land where a swimmer gets out.
// Then: `cargo run --release -p physics --example deepway -- driftwood.wshard driftwood.water FOLDER/driftwood.winds FOLDER/places.txt mouths`.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Winds } from '../../../packages/sdk/src/winds.ts';
import { travel } from '../src/travel.ts';

// (before anything of the room loads: it lays out the land as it loads)
travel.on = true;
await import('../src/node-world.ts');
const { GameWorld } = await import('../src/room/world/world.ts'), { winds } = await import('../src/winds.ts'), { lifts, risers } = await import('../src/rises.ts');
const folder = process.argv[2]; if (!folder) throw new Error('which folder?');
const world = new GameWorld(), land = world.terrain, list = new Winds(), out: string[] = [], n = (...v: number[]): string => v.map((x) => x.toFixed(2)).join(' ');
winds(list, world); writeFileSync(join(folder, 'driftwood.winds'), list.text()!);

const feet = [...risers(land).map((r) => ({ id: r.id, x: r.x, y: r.floorY, z: r.z })), ...lifts(land).map((l) => ({ id: `lift-${l.id}`, x: l.path[0]!.x, y: l.path[0]!.y, z: l.path[0]!.z }))];
for (const f of feet) for (let k = 0; k < 16; k++) { const a = k / 8 * Math.PI, x = f.x + Math.cos(a) * 9, z = f.z + Math.sin(a) * 9, y = land.lowerAt(x, z); out.push(`start ${f.id} ${n(x, y + .3, z, y - f.y)}`); }
const up = (x: number, z: number): number => land.upperRawAt(x, z);
for (let x = -236; x <= 236; x += 4) for (let z = -236; z <= 236; z += 4) { const y = up(x, z); if (y > .5 && y < 3 && [[3, 0], [-3, 0], [0, 3], [0, -3]].every(([a, b]) => Math.abs(up(x + a!, z + b!) - y) < 2)) out.push(`shore ${n(x, y, z)}`); }
writeFileSync(join(folder, 'places.txt'), `${out.join('\n')}\n`); console.log(`${feet.length} ways up, ${out.length} places`);

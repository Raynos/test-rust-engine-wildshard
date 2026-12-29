// How many of the fronts' balconies and coolers get a body, and their boxes as a list. counters.ts OUT.txt
import { writeFileSync } from 'node:fs';
import { bodies } from '../src/bodies.ts';
import { dress } from '../src/dressed.ts';
import { FILLED } from '../src/filled.ts';
import { Boxes } from '../src/hidden.ts';
import * as plain from '../src/plain.ts';
import { HALL_SOLIDS } from '../src/gates.ts';
import { plainCity } from '../src/room.ts';
import { MIDDLE } from '../shaders/common.ts';
import ways from '../assets/ways.json' with { type: 'json' };
import { Quaternion, Vector3 } from 'three';

const city = await plainCity(), boxes = new Boxes(); plain.stand(city, boxes); const dressed = dress(undefined, boxes);
const { boxes: all, told } = bodies(city, new Set([...city.solids, ...city.under, ...dressed.solids, ...plain.opened(city, boxes), ...FILLED, ...HALL_SOLIDS, ...plain.besides(city, false)]), Object.values(ways as unknown as Record<string, [number, number, number][]>).map((w) => w.map(([x, y, z]) => [x, y + MIDDLE, z] as const))); console.log(JSON.stringify(told));
// As the cook's trial takes them: a middle and three half edges, 250 m lower.
const row = (b: (typeof all)[number]): string => { const q = new Quaternion(b.rot!.x, b.rot!.y, b.rot!.z, b.rot!.w), way = (x: number, y: number, z: number): number[] => new Vector3(x, y, z).applyQuaternion(q).toArray(), h = [b.hx, b.hy, b.hz].map((v) => Math.max(.02, v)); return [b.x, b.y - MIDDLE, b.z, ...way(h[0]!, 0, 0), ...way(0, h[1]!, 0), ...way(0, 0, h[2]!)].map((v) => v.toFixed(4)).join(' '); };
writeFileSync(process.argv[2]!, `${all.map(row).join('\n')}\n`);

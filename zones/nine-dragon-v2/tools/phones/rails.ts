// The city's railings, posts, stair sides and parapets as boxes, for `cook borrow` and `cook holds`: a line for each, with its kind, its
// middle in metres of the zone, its whole sizes and its turn. `node zones/nine-dragon-v2/tools/phones/rails.ts <out.list>`
import { writeFileSync } from 'node:fs';
import { plainCity } from '../../src/room.ts';

const KINDS: Record<string, string> = { rail: 'rail', 'rail post': 'post', 'stair side': 'side', parapet: 'parapet' };
/** The source counts heights from the deepest floor. */
const DOWN = 250;

const out = process.argv[2];
if (!out) { console.error('usage: rails.ts <out.list>'); process.exit(2); }
const city = await plainCity(), count: Record<string, number> = {};
const lines = city.solids.flatMap((s) => {
  const kind = s.nth === undefined ? undefined : KINDS[city.kind(s)];
  if (!kind || s.hull) return [];
  count[kind] = (count[kind] ?? 0) + 1;
  const { x, y, z, w } = s.rot ?? { x: 0, y: 0, z: 0, w: 1 };
  return [[kind, ...[s.x, s.y - DOWN, s.z, 2 * s.hx, 2 * s.hy, 2 * s.hz].map((v) => v.toFixed(4)), ...[x, y, z, w].map((v) => v.toFixed(6))].join(' ')];
});
writeFileSync(out, lines.join('\n') + '\n');
console.log(Object.entries(count).map(([k, n]) => `${n} ${k}`).join(', '));

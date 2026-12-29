import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { LOC_POS } from '../src/room/world/mineplan.ts';

const lines = readFileSync(join(import.meta.dirname, '../rooms.txt'), 'utf8').split('\n'), boxes = new Map(lines.flatMap((l) => { const m = /^room (\S+) = (.+)$/.exec(l); return m ? [[m[1], m[2].split(',').map(Number)] as const] : []; })), things = new Map(lines.flatMap((l) => { const m = /^(\S+) : (.+)$/.exec(l); return m ? [[m[1], m[2].split('|')] as const] : []; }));
test('each list has a box and at most eight things, and nothing stands in two', () => { assert.ok(boxes.size > 200); assert.deepEqual([...things.keys()], [...boxes.keys()]); const all = [...things.values()].flat(); assert.equal(new Set(all).size, all.length); for (const [n, own] of things) assert.ok(own.length <= 8, n); });
test("from every place that the room's plan names one sees some of the rock round it", () => {
  for (const [name, [x, y, z]] of Object.entries(LOC_POS)) { const rock = [...boxes].filter(([n, b]) => x >= b[0] && x <= b[3] && y + 1.7 >= b[1] - 2 && y + 1.7 <= b[4] + 2 && z >= b[2] && z <= b[5] && things.get(n)!.some((t) => t.includes('chunk'))); assert.ok(rock.length > 1, `${name} at ${x}, ${y}, ${z}: ${rock.length}`); }
});

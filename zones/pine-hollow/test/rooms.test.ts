import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOMS, roomsOf, roomsText } from '../src/rooms.ts';
import { LOC_POS } from '../src/room/world/mineplan.ts';

test('rooms.txt is what src/rooms.ts says', () => assert.equal(readFileSync(join(import.meta.dirname, '../rooms.txt'), 'utf8'), roomsText(), 'run tools/rooms.ts'));
test("every place that the room's plan names lies in one of the walkable boxes", () => {
  for (const [name, [x, y, z]] of Object.entries(LOC_POS)) assert.ok(Object.values(ROOMS).some(({ walk: b }) => x >= b[0] && x <= b[3] && y >= b[1] - 1 && y <= b[4] && z >= b[2] && z <= b[5]), `${name} at ${x}, ${y}, ${z}`);
});
test('what one sees from two rooms belongs to both, and what hangs in the open to none', () => { assert.equal(roomsOf(112, -47, -16), 'hall+stair+market'); assert.equal(roomsOf(112, -25, -88), 'hall+market'); assert.equal(roomsOf(0, 20, 0), ''); });

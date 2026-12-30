import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { Zone } from '@engine2/sdk';
import { buildRoom } from '../src/build-room.ts';
import { winds } from '../src/winds.ts';

test('its winds and marks are no more than the world takes of one zone: `may` in crates/client/src/strict.rs', () => {
  const zone = new Zone('sky-reach', 1);
  // As zone.ts does it.
  zone.mount('ship', { where: ['land', 'air'] }); winds(zone.winds, buildRoom(0));
  const text = zone.winds.text()!, lines = text.split('\n').filter(Boolean).length, bytes = Buffer.byteLength(text);
  // OUT=sky-reach.winds writes them down as well.
  if (process.env.OUT) writeFileSync(process.env.OUT, text);
  assert.ok(lines <= 1000, `${lines} lines, and 1,000 are allowed: join more marks in src/joined.ts`);
  assert.ok(bytes <= 200_000, `${bytes} bytes, and 200,000 are allowed`);
});

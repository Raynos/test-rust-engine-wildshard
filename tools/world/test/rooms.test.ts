import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { LIST, roomOf, travels, zonesIn, type Room } from '../src/rooms.ts';

const ZONES = resolve(import.meta.dirname, '../../../zones'), list = JSON.parse(readFileSync(LIST, 'utf8')) as Record<string, Room>;
/** These still have a travel version. The list only gets shorter: a zone that has lost it must leave the list. */
const STILL = ['brasscap', 'nine-dragon', 'pine-hollow', 'village'];
const again = (z: string): string => `If ${z} was taken anew on purpose: node tools/world/src/rooms.ts --write ${z}`;

test('every zone is the room it was taken from, at the commit that the list names', () => {
  assert.deepEqual(zonesIn(ZONES), Object.keys(list), 'the zones in tools/world/rooms.json');
  for (const [z, told] of Object.entries(list)) {
    const { missing, ...now } = roomOf(join(ZONES, z));
    assert.deepEqual(missing, [], `${z}: its source.json names files of the room that aren't there`);
    assert.deepEqual(now, told, `${z} isn't the room that the list names. A merge may have put it back. ${again(z)}`);
  }
});

test('no zone gets its travel version back', () => {
  for (const z of Object.keys(list)) {
    const found = travels(join(ZONES, z));
    if (STILL.includes(z)) assert.notDeepEqual(found, [], `${z} has no travel version any more: take it off the list in this test`);
    else assert.deepEqual(found, [], `${z} has something of a travel version`);
  }
});

test('the guard sees one changed line, one lost file and one road', () => {
  const folder = mkdtempSync(join(tmpdir(), 'rooms-')), zone = join(folder, 'sky-reach');
  try {
    cpSync(join(ZONES, 'sky-reach'), zone, { recursive: true, filter: (f) => !/node_modules|\/out(\/|$)/.test(f) });
    const first = JSON.parse(readFileSync(join(zone, 'source.json'), 'utf8')).files[0] as string, at = join(zone, 'src/room', first), was = roomOf(zone);
    assert.equal(was.sum, list['sky-reach']!.sum);
    writeFileSync(at, `${readFileSync(at, 'utf8')}\n// older\n`); assert.notEqual(roomOf(zone).sum, was.sum);
    rmSync(at); assert.deepEqual(roomOf(zone).missing, [first]); assert.equal(roomOf(zone).files, was.files - 1);
    writeFileSync(join(zone, 'src/own.ts'), "zone.road('east road', {});\n"); assert.deepEqual(travels(zone), ['src/own.ts says zone.road(']);
    writeFileSync(join(zone, 'src/travel.ts'), ''); assert.equal(travels(zone).length, 2);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

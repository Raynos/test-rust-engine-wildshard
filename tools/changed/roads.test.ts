import assert from 'node:assert/strict';
import { test } from 'node:test';
import { missing, PIECES } from './roads.ts';

const named = PIECES.map((p) => p.replace(/^verge, (north|west)$/, 'verge high, $1').replace(/^verge, (east|south)$/, 'verge low, $1').replace(/^verge, (.* corner)$/, 'verge south-east, $1'));

test('a pack with all its roads lacks nothing', () => assert.deepEqual(missing(['world/land', ...named]), []));
test('a pack straight from the build lacks all of them', () => assert.equal(missing(['world/land', 'ground verge', 'horse 1']).length, PIECES.length));
test('one missing side is found', () => assert.deepEqual(missing(named.filter((n) => n !== 'verge low, east')), ['verge, east']));
test('a side does not stand in for a corner', () => assert.deepEqual(missing(named.filter((n) => !/^kerb, north-east/.test(n))), ['kerb, north-east corner']));

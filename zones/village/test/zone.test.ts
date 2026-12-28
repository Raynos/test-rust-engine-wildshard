// Builds the zone once. Run with: pnpm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildZone, reopen } from '@engine2/sdk/run';
import { eaveFaults } from '../tools/eaves.ts';
import { heapFaults } from '../tools/heaps.ts';
import { moveFaults } from '../tools/moves.ts';
import { shadeFaults } from '../tools/shade.ts';

const built = await buildZone(fileURLToPath(new URL('../zone.ts', import.meta.url)));

test('the core of every hay heap stays hidden inside it, and no hay hangs through a cart', () => assert.deepEqual(heapFaults(reopen(built)), []));

// The shade of the straws under an eave is drawn for one place of the sun. Whoever moves the sun has to give the walls their numbers anew.
test('under every eave the drawn shade ends where the shade of the straw does', () => assert.deepEqual(eaveFaults(reopen(built)), []));

test('the clouds\' shade in the land\'s picture touches neither 0 nor 255, and there is sun and shade in it', () => assert.deepEqual(shadeFaults(reopen(built)), []));

test('what moves by the place where it stands is a copy, and no point of a hen gets further than 0.6 m from its place', () => assert.deepEqual(moveFaults(reopen(built)), []));

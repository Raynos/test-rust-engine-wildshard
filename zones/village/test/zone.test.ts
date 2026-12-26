// Builds the travel version once. Run with: pnpm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildZone, reopen } from '@engine2/sdk/run';
import { eaveFaults } from '../tools/eaves.ts';
import { heapFaults } from '../tools/heaps.ts';
import { shadeFaults } from '../tools/shade.ts';

const travel = await buildZone(fileURLToPath(new URL('../zone.ts', import.meta.url)), { variant: 'travel' });

test('the core of every hay heap stays hidden inside it, and no hay hangs through a cart', () => assert.deepEqual(heapFaults(reopen(travel)), []));

// The shade of the straws under an eave is drawn for one place of the sun. Whoever moves the sun has to give the walls their numbers anew.
test('under every eave the drawn shade ends where the shade of the straw does', () => assert.deepEqual(eaveFaults(reopen(travel)), []));

test('the clouds\' shade in the land\'s picture touches neither 0 nor 255, and there is sun and shade in it', () => assert.deepEqual(shadeFaults(reopen(travel)), []));

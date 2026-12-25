// Builds the travel version once. Run with: pnpm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildZone, reopen } from '@engine2/sdk/run';
import { heapFaults } from '../tools/heaps.ts';

const travel = await buildZone(fileURLToPath(new URL('../zone.ts', import.meta.url)), { variant: 'travel' });

test('the core of every hay heap stays hidden inside it', () => assert.deepEqual(heapFaults(reopen(travel)), []));

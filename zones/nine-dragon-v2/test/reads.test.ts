// The pack says a slip in a file's writing only after it has waited for its turn: here it says so at once.
import assert from 'node:assert/strict';
import { test } from 'node:test';

test("the zone's own file and all it asks for can be read", async () => { assert.equal(typeof (await import('../zone.ts')).default, 'object'); });

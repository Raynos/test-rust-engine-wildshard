// The map of a zone says which build it shows, in the words that `tools/world/test/rooms.test.ts` compares.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildOf } from '../src/from-above.ts';

test('a map ends with the print of the build it shows', () => {
  const at = mkdtempSync(join(tmpdir(), 'above-'));
  try {
    assert.equal(buildOf(at), '', 'a zone that has no print yet');
    writeFileSync(join(at, 'fingerprint.json'), '{"lamps":3}\n');
    assert.equal(buildOf(at), `build ${createHash('sha256').update('{"lamps":3}\n').digest('hex').slice(0, 16)}\n`);
  } finally { rmSync(at, { recursive: true, force: true }); }
});

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { voiceFault } from '../src/voice-file.ts';

/** A file with these chunks, as far as its table goes. */
function made(magic: string, ...chunks: string[]): Buffer {
  const b = Buffer.alloc(256 + chunks.length * 48); b.write(magic, 0, 'latin1'); b.writeUInt32LE(chunks.length, 24); chunks.forEach((c, i) => b.write(c, 256 + i * 48, 'latin1')); return b;
}

test('voices of an older cook are refused in plain words, with what to do', () => {
  const at = mkdtempSync(join(tmpdir(), 'voice-')), file = join(at, 'mill.wsvoice');
  try {
    assert.equal(voiceFault(file, 'mill'), undefined, 'a zone needs none');
    writeFileSync(file, made('WSVOICE1', 'LINE', 'PLEN', 'SAID')); assert.equal(voiceFault(file, 'mill'), undefined);
    writeFileSync(file, made('WSVOICE1', 'LINE', 'PLEN', 'FRNT', 'REST'));
    assert.match(voiceFault(file, 'mill')!, /made by an older cook, and the engine refuses it.*\n {2}Fix: make it again, npx wshard voice mill --from /);
    for (const other of [made('WSLIFE1\n', 'LINE'), Buffer.from('OggS')]) { writeFileSync(file, other); assert.match(voiceFault(file, 'mill')!, /is no file of voices/); }
  } finally { rmSync(at, { recursive: true, force: true }); }
});

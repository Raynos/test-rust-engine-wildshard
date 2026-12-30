import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kept, SETTLES, settling } from './settled.ts';

test('a reading of the size a player gets waits until the page has chosen it', () => {
  let t = 1_000; const s = settling(() => t), refused = () => assert.throws(() => s.check(), /REFUSED/), fine = () => assert.doesNotThrow(() => s.check());
  s.heard('void engine2.testMode({ size: 1, still: true })'); s.heard('void engine2.pose([0,1])'); fine();
  // The mistake of 03:50 and 04:50 on 30 December: a quarter of a second after the still full picture.
  s.heard('void engine2.testMode({"size":0,"still":false})'); t += 250; refused();
  t += SETTLES - 251; refused(); t += 1; fine();
  // The next variant leaves the size free: nothing to wait for again.
  s.heard('void engine2.testMode({"size":0,"still":false,"twice":1})'); fine();
  // Another place has to be judged anew, also if only the look of it is asked in between.
  s.heard('void engine2.pose([1,2])'); s.heard('JSON.stringify(engine2.results(true))'); refused(); t += SETTLES; fine();
  s.heard('void engine2.testMode({})'); fine();
  s.heard('void engine2.testMode({"size":0.7,"still":true})'); fine(); s.heard('void engine2.testMode({})'); refused();
  // Still pictures are always whole.
  s.heard('void engine2.testMode({"still":true})'); fine();
});

test('no raw file is written over', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kept-'));
  try {
    for (const what of ['one', 'two', 'three']) writeFileSync(kept(join(dir, 'cost.json')), what);
    assert.equal(readFileSync(join(dir, 'cost.json'), 'utf8'), 'three');
    assert.deepEqual(readdirSync(dir).map((f) => readFileSync(join(dir, f), 'utf8')).sort(), ['one', 'three', 'two']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

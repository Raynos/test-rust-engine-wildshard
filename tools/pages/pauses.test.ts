// Goes red `pausesIn` when a loader asks too soon? With the real server of `line.ts`, which refuses, and no browser.
//   node --test tools/pages/pauses.test.ts
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:http2';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { serve } from './line.ts';
import { pausesIn } from './pauses.ts';

const work = mkdtempSync(join(tmpdir(), 'pauses-')), page = join(dirname(fileURLToPath(import.meta.url)), '../../web'), data = join(work, 'data');
mkdirSync(data);
for (const name of ['village.wshard', 'boar.wshero']) writeFileSync(join(data, name), Buffer.alloc(1000));
const WORLD = 'data/village.wshard', PEOPLE = 'data/boar.wshero', OWN = 'menu.js';

/** Asks at these milliseconds of a server that refuses everything for the first 9 s. */
async function visit(asks: [at: number, name: string, range?: string][]) {
  const site = await serve(page, data, mkdtempSync(join(work, 'site-'))), began = Date.now();
  site.refuseThese(() => Date.now() - began < 9000);
  const line = connect(site.url, { rejectUnauthorized: false });
  await Promise.all(asks.map(async ([at, name, range]) => {
    await new Promise((go) => setTimeout(go, at));
    await new Promise<void>((done, no) => line.request({ ':path': `/${name}`, ...(range ? { range: `bytes=${range}` } : {}) }).on('error', no).on('close', done).resume().end());
  }));
  line.close(); site.close();
  return pausesIn(site.asked);
}
const FIRST: [number, string][] = [[0, WORLD], [20, WORLD], [300, WORLD]], LAST: [number, string, string] = [9500, WORLD, '0-0'];

test('what a page may and may not ask for in a pause', { concurrency: true }, async (t) => {
  await Promise.all([
    t.test('three loaders that each wait by themselves are all right', async () => {
      const [p, ...more] = await visit([...FIRST, [2500, OWN], [3200, PEOPLE], [4400, WORLD, '0-0'], [7000, OWN], [7600, PEOPLE], LAST]);
      assert.deepEqual([more.length, p!.wrong, p!.asked.length, p!.asked.at(-1)!.name], [0, [], 8, PEOPLE]);
      assert.equal(p!.asked[5]!.range, '0-0');
    }),
    t.test('one that tries twice in its own pause is not', async () => {
      const [p] = await visit([...FIRST, [4400, WORLD, '0-0'], [6900, WORLD, '0-0'], LAST]);
      assert.equal(p!.wrong.length, 1);
      assert.match(p!.wrong[0]!, /^the world asked again 2\.\d s later/);
    }),
    t.test('nor is one that asks before its first pause is over', async () => assert.equal((await visit([...FIRST, [2000, WORLD], LAST]))[0]!.wrong.length, 1)),
    t.test('nor is a small wave', async () => {
      const [p] = await visit([...FIRST, [4400, WORLD, '0-0'], [4420, WORLD, '0-499'], [4440, WORLD, '500-999'], LAST]);
      assert.equal(p!.wrong.length, 2);
    }),
    t.test('nor is a small wave of the page\'s own files', async () => assert.equal((await visit([...FIRST, [2500, OWN], [2510, OWN], [2520, OWN], LAST]))[0]!.wrong.length, 2)),
  ]);
});
test.after(() => rmSync(work, { recursive: true, force: true }));

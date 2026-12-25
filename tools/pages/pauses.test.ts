// Goes red `pausesIn` when a loader asks too soon? With the real server of `line.ts`, which refuses, and no browser.
//   node --test tools/pages/pauses.test.ts
// With ASKED=out/early/chrome-asked.json it judges all of a visit that `early.ts --refuse` has saved, too.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:http2';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { serve, type Asked } from './line.ts';
import { pausesIn, silentIn, wholeOnes, type Pause } from './pauses.ts';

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
/** What release 39.1 asked for while the server refused, in Chrome with `--refuse 1500:60`: two loaders, each on its own. */
const REAL = ([
  [13038, 'data/sky-reach.wshard', '6281128-6287826', 429],
  [13038, 'data/sky-reach.wshard', '6287827-6298207', 429],
  [13060, 'data/sky-reach.wshard', '6463081-6540314', 429],
  [13069, 'data/sky-reach.wshard', '6406325-6441362', 429],
  [13077, 'data/sky-reach.wshard', '6644658-6712143', 429],
  [13078, 'data/sky-reach.wshard', '6722218-6743195', 429],
  [13078, 'data/sky-reach.wshard', '6308447-6353198', 429],
  [13078, 'data/sky-reach.wshard', '6590961-6607278', 429],
  [13091, 'data/sky-reach.wshard', '6743196-6751561', 429],
  [18752, 'data/sky-reach.wshard', '0-0', 429],
  [25187, 'village.js', '', 429],
  [28161, 'data/sky-reach.wshard', '0-0', 429],
  [30718, 'village.js', '', 429],
  [40268, 'village.js', '', 429],
  [51656, 'data/sky-reach.wshard', '0-0', 429],
  [60099, 'village.js', '', 429],
  [88305, 'data/sky-reach.wshard', '0-0', 206],
] as [number, string, string, number][]).map(([at, name, range, status]) => ({ at, name, range, status, from: null, to: null, sent: 0, start: 0, end: 0, size: 0, cut: false }));
const there = () => true;

test('the pause of a real visit', () => {
  const [p, ...more] = pausesIn(REAL);
  assert.deepEqual([more.length, p!.wrong, p!.asked.length, wholeOnes(REAL, there).length], [0, [], 16, 0]);
  // One try more of the same loader, and one zone that comes whole.
  const tries = REAL.filter((a) => a.range === '0-0' && a.status === 429), twice = { ...tries[1]!, at: tries[1]!.at + 3000 };
  assert.equal(pausesIn([...REAL, twice])[0]!.wrong.length, 1);
  assert.equal(wholeOnes([...REAL, { ...REAL[0]!, status: 200 }], there).length, 1);
});
test('a whole visit that was saved', { skip: !process.env.ASKED }, () => {
  const { asked } = JSON.parse(readFileSync(process.env.ASKED!, 'utf8')) as { asked: Asked[] };
  const pauses = pausesIn(asked);
  console.log(`${asked.length} requests, ${asked.filter((a) => a.status === 429).length} refused, ${pauses.length} pause(s), ${wholeOnes(asked, there).length} whole zones`);
  assert.ok(pauses.length);
  assert.deepEqual([pauses.flatMap((p) => p.wrong), wholeOnes(asked, there)], [[], []]);
});
test.after(() => rmSync(work, { recursive: true, force: true }));

test('the page has to say in each pause that the server refuses', () => {
  const pause = (from: number, to: number): Pause => ({ from, to, asked: [], wrong: [] }), pauses = [pause(10_000, 80_000), pause(90_000, 110_000)];
  const REFUSES = 'The server has asked us to slow down. It goes on by itself.', COMES = 'Sharpening: 1,451 groups to come';
  const looks = (says: (at: number) => string) => Array.from({ length: 240 }, (_, i) => ({ at: i * 500, text: says(i * 500) }));
  const on = (at: number) => pauses.some((p) => at > p.from + 600 && at < p.to);
  assert.deepEqual(silentIn(pauses, looks((at) => (on(at) ? REFUSES : COMES))), []);
  // As release 39.1 did: only once it knew how much was to come.
  const late = silentIn(pauses, looks((at) => (on(at) && at > 85_000 ? REFUSES : COMES)));
  assert.equal(late.length, 1);
  assert.match(late[0]!, /^pause 1: in 135 of 135 looks .*Sharpening/);
});

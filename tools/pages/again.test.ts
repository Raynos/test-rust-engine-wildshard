// Whoever comes back, or loads the page again, fetches no file of the world a second time. The engine keeps the zones' files
// and their tables itself (`kept.rs`); all else has to be in the page's list, by which the service worker keeps it. On
// 2026-12-27 the floors weren't, and an iPhone fetched 3.6 MB of them at every reload.
// Runs `online.ts` on a small page and `isolate.js` with a stand-in for the network and for the browser's cache.
//
//   node --test tools/pages/again.test.ts
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import vm from 'node:vm';
import { runs, sums, wrong, type Visit } from './again.ts';
import { inEngine, inPage, spelled } from './asked.ts';
import { called } from './names.ts';
import { online } from './online.ts';

const repo = join(import.meta.dirname, '../..'), work = mkdtempSync(join(tmpdir(), 'again-')), scope = 'https://x.test/demo/';
after(() => rmSync(work, { recursive: true, force: true }));
/** What `site` has laid out is called so online. */
const named = (name: string) => called(name, createHash('sha256').update(readFileSync(join(work, 'data', name))).digest('hex'));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** What the engine keeps by itself. */
const ENGINES = /\.(wshard|tables)$/;

/** All that the repo's own page and engine may ask for of the world, in a world of two zones. */
function ofWorld(): string[] {
  const found: string[] = [];
  for (const folder of ['web', 'web/life']) for (const f of readdirSync(join(repo, folder))) if (/\.(js|css|html)$/.test(f)) found.push(...inPage(readFileSync(join(repo, folder, f), 'utf8')));
  for (const c of ['client', 'life']) for (const f of readdirSync(join(repo, 'crates', c, 'src'))) if (f.endsWith('.rs')) found.push(...inEngine(readFileSync(join(repo, 'crates', c, 'src', f), 'utf8')));
  return [...spelled(found, { world: 'world', home: 'village', zones: ['dunes', 'village'], heroes: ['rook'], music: ['roads'] }).files].filter((n) => n.startsWith('data/')).sort();
}

/** The page and its world as they go online: every file by its name there. */
function site(names: string[]): Map<string, string | Buffer> {
  const page = join(work, 'page'), data = join(work, 'data');
  for (const f of [page, data]) mkdirSync(f, { recursive: true });
  writeFileSync(join(page, 'index.html'), '<meta charset="utf-8"><script type="module"></script>');
  const world = Buffer.alloc(368);
  world.write('WSWORLD1');
  world.writeUInt32LE(192, 12);
  world.write('SHRD', 128);
  [80, 192, 2].forEach((v, i) => world.writeUInt32LE(v, 132 + i * 4));
  world.write('CELL', 160);
  [8, 352, 2].forEach((v, i) => world.writeUInt32LE(v, 164 + i * 4));
  ['dunes', 'village'].forEach((z, i) => world.write(z, 192 + i * 80 + 40));
  const files = new Map<string, string | Buffer>();
  for (const n of names) {
    const body = n === 'data/world.wsworld' ? world : Buffer.from(`what is in ${n}`);
    writeFileSync(join(data, n.slice(5)), body);
    files.set(`data/${named(n.slice(5))}`, body);
  }
  for (const [n, text] of Object.entries(online(page, data))) files.set(n, text);
  return files;
}

/** One visit: opens the page and asks for these files, one after another. Returns what came over the network. */
async function visit(files: Map<string, string | Buffer>, kept: Map<string, Response>, names: string[], worker = String(files.get('isolate.js'))): Promise<string[]> {
  const heard = new Map<string, (e: any) => void>(), over: string[] = [], late: Promise<unknown>[] = [];
  const fetch = async (what: string | { url: string }) => {
    const name = String(typeof what === 'string' ? what : what.url).slice(scope.length).replace(/\?.*/, '');
    over.push(name);
    return files.has(name) ? new Response(files.get(name) as string) : new Response('', { status: 404 });
  };
  const cache = {
    match: async (at: string) => kept.get(at)?.clone(), put: async (at: string, r: Response) => void kept.set(at, r),
    keys: async () => [...kept.keys()].map((url) => ({ url })), delete: async (r: { url: string }) => kept.delete(r.url),
  };
  const self = { registration: { scope, active: null }, clients: { matchAll: async () => [], claim: async () => {} }, addEventListener: (what: string, f: (e: any) => void) => heard.set(what, f), skipWaiting() {} };
  vm.runInNewContext(worker, { self, caches: { open: async () => cache }, fetch, setTimeout, Response, Headers, URL, Math, Date, Promise, AbortController, crypto, Blob, Uint8Array, console, ReadableStream });
  const ask = async (name: string, mode: string) => {
    let answer: Promise<Response> | null = null;
    const request = { url: scope + name, method: 'GET', mode, cache: 'default', headers: new Headers(), destination: '' };
    heard.get('fetch')!({ request, waitUntil: (p: Promise<unknown>) => late.push(p), respondWith: (r: Promise<Response>) => { answer = r; } });
    // What the service worker leaves alone goes to the network.
    const got = await (answer ?? fetch(request));
    assert.equal(got.status, 200, name);
    await got.arrayBuffer();
  };
  await ask('', 'navigate');
  for (const n of names) await ask(n, 'cors');
  // It holds what it was given to wait for, and that may grow meanwhile.
  for (let n = -1; n !== late.length;) { n = late.length; await Promise.all(late); await sleep(5); }
  return over;
}

test('a second visit fetches no file of the world again', async () => {
  const names = ofWorld(), files = site(names), kept = new Map<string, Response>();
  for (const f of ['world.wsworld', 'world.kinds', 'world.winds', 'world.ways', 'world.grain', 'village.floor', 'dunes.floor', 'rook.wshero']) assert.ok(names.includes(`data/${f}`), `nobody asks for ${f}: this test no longer understands how`);
  const asks = names.filter((n) => !ENGINES.test(n)).map((n) => `data/${named(n.slice(5))}`);
  const first = await visit(files, kept, asks), second = await visit(files, kept, asks);
  for (const n of asks) assert.ok(first.includes(n), `${n} has to come once`);
  assert.deepEqual(second.filter((n) => n.startsWith('data/')), []);
});

test('the world of the next release is fetched once, and nothing of the old one stays', async () => {
  const names = ofWorld(), files = site(names), kept = new Map<string, Response>(), floor = `data/${named('village.floor')}`;
  await visit(files, kept, [floor]);
  assert.equal([...kept.keys()].filter((k) => k.endsWith('.floor')).length, 1);
  writeFileSync(join(work, 'data/village.floor'), 'another floor');
  for (const [n, text] of Object.entries(online(join(work, 'page'), join(work, 'data')))) files.set(n, text);
  const next = `data/${named('village.floor')}`;
  assert.notEqual(next, floor, 'other bytes have another name');
  files.set(next, 'another floor');
  assert.ok((await visit(files, kept, [next])).includes(next));
  assert.equal([...kept.keys()].filter((k) => k.endsWith('.floor')).length, 1);
  assert.ok(!(await visit(files, kept, [next])).includes(next));
  assert.ok(existsSync(join(work, 'data/village.floor')));
});

test('the worker of the last release keeps what the next one goes with, also files of a kind that it has never heard of', async () => {
  const names = ofWorld(), files = site(names), kept = new Map<string, Response>(), old = String(files.get('isolate.js'));
  await visit(files, kept, [`data/${named('village.floor')}`]);
  // Each of its files has other bytes and so another name, and there is a new one.
  for (const n of ['world.wsworld', 'world.kinds', 'world.ways', 'village.floor']) writeFileSync(join(work, 'data', n), Buffer.concat([readFileSync(join(work, 'data', n)), Buffer.from('more')]));
  for (const [n, text] of Object.entries(online(join(work, 'page'), join(work, 'data')))) files.set(n, text);
  const asks = names.filter((n) => !ENGINES.test(n)).map((n) => [`data/${named(n.slice(5))}`, n] as const);
  for (const [at, n] of asks) files.set(at, readFileSync(join(work, 'data', n.slice(5))));
  const paths = 'data/world-123456789.paths', body = 'where they walk', hash = createHash('sha256').update(body).digest('hex').slice(0, 16);
  files.set(paths, body);
  files.set('page.html', String(files.get('page.html')).replace('id="files">{', `id="files">{"${paths}":"${hash}",`));
  const all = [...asks.map(([at]) => at), paths], first = await visit(files, kept, all, old);
  for (const n of [named('village.floor'), named('world.wsworld'), 'world-123456789.paths']) assert.ok(first.includes(`data/${n}`), `${n} is new`);
  // The next worker takes over, or the old one is still there: neither fetches any of it again.
  for (const worker of [old, undefined]) assert.deepEqual((await visit(files, kept, all, worker)).filter((n) => n.startsWith('data/')), []);
});

/** Answers for one zone's file: from which byte to which, and when the last one came. */
const zone = (...all: [start: number, end: number, to: number][]) => all.map(([start, end, to]) => ({ name: 'data/dunes.wshard', at: to - 100, from: to - 50, to, sent: end - start, start, end, size: 5e7, status: 206, cut: false, range: '' }));
const MB = 1e6, visits = (...all: ReturnType<typeof zone>[]): Visit[] => all.map((asked, i) => ({ from: i * 10_000, asked }));

test('the sum of ranges: what comes twice within a visit, and what was here before it', () => {
  assert.deepEqual(runs([{ start: 5, end: 9 }, { start: 0, end: 5 }, { start: 7, end: 8 }, { start: 20, end: 30 }, { start: 3, end: 3 }]), [[0, 9], [20, 30]]);
  // As on the iPhone on 2026-12-27: 20.9 MB, a reload, and then all 38.6 MB.
  const phone = sums(visits(zone([0, 20.9 * MB, 7000]), zone([0, 38.6 * MB, 15_000]), []));
  assert.deepEqual(phone.map((s) => [s.loaded, s.twice, s.again]), [[20.9 * MB, 0, 0], [38.6 * MB, 0, 20.9 * MB], [0, 0, 0]]);
  assert.match(wrong(phone).join(), /^after the reload 20\.90 MB came again/);
  // What came in the last second may come again, and what was still on its way.
  assert.deepEqual(wrong(sums(visits(zone([0, 10 * MB, 7000], [10 * MB, 14 * MB, 9500]), zone([10 * MB, 38 * MB, 15_000]), []))), []);
  // A big one brings what small ones have brought: 3 % is too much, and 1 % isn't.
  const twice = (n: number) => wrong(sums(visits([], zone([0, n * MB, 11_000], [0, 100 * MB, 15_000]), [])));
  assert.match(twice(3).join(), /^visit 2 loaded 3\.00 MB of its 103\.00 MB twice/);
  assert.deepEqual(twice(1.5), []);
  // With all of it here, not one byte of what was asked for before. A file that nobody has asked for yet may come.
  assert.match(wrong(sums(visits([], zone([0, 38 * MB, 15_000]), zone([0, 1, 20_500])))).join(), /asked again for dunes\.wshard/);
  const figure = zone([0, 1.6 * MB, 28_000]).map((a) => ({ ...a, name: 'data/castaway.wshero' }));
  assert.deepEqual(wrong(sums(visits([], zone([0, 38 * MB, 15_000]), figure))), []);
});

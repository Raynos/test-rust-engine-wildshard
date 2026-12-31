// The inhabitants' worker where the page has shared memory and no service worker any more. Safari deletes that of a page that
// nobody has touched, some 5 s after its first start (measured on an iPhone, 27 December). GitHub's server sends no headers, so the
// browser refuses the script as a worker, and nobody lived in the world. Then `crates/gpu/src/anyway.js` runs the same script out
// of a blob. In Chrome without a window; the real `folk.js`, with a stand-in for its engine.
// `WEBKIT=<its program> PLAYWRIGHT=... node --test tools/pages/anyway.test.ts` runs it in Safari's engine.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { noWayOut } from '../flight/src/inside.ts';
import { isolation } from './headers.ts';

const root = join(import.meta.dirname, '../..'), ANYWAY = readFileSync(join(root, 'crates/gpu/src/anyway.js'), 'utf8');
/** As `build.sh` makes it: the glue code in front, where `let` stands for the engine. */
const FOLK = `let wasm_bindgen = Object.assign(async ({ module_or_path }) => { if (module_or_path.byteLength !== 4) throw new Error("not its engine"); }, { Folk: class {
  only_boards() {} hear() {} should_be() {} go() {} tell() {} wants() {} open() { return 0; } people() { return 20; } } });\n${readFileSync(join(root, 'web/life/folk.js'), 'utf8')}`;
/** The drawing worker, as `live.rs` does it: the ordinary way, and when that is refused the other one. */
const DRAW = `const anyway = ${JSON.stringify(ANYWAY)}, THERE = 5, memory = new SharedArrayBuffer(4096), at = (kind, from, n) => new kind(memory, from, n);
const first = { counters: at(Int32Array, 0, 16), times: at(Float64Array, 64, 32), lengths: at(Int32Array, 320, 32), mine: at(Uint8Array, 448, 256), news: at(Uint8Array, 704, 64), name: at(Uint8Array, 768, 8), eyes: at(Float32Array, 1024, 64),
  place: 2, says: 4, ask: 1, hello: new Uint8Array(1), world: "world", began: 0, every: 50, seed: 1, phone: false };
first.counters[4] = 20;
const open = (refused) => {
  const own = new URL("./folk.js", location.href).href;
  const w = new Worker(refused ? URL.createObjectURL(new Blob(["const address = " + JSON.stringify(own) + ";\\n" + anyway], { type: "text/javascript" })) : own);
  w.onerror = (e) => { e.preventDefault(); postMessage(refused ? "failed: " + e.message : "refused"); if (!refused) open(true); };
  w.onmessage = (e) => postMessage(e.data);
  w.postMessage(first);
};
open(false);
// It draws, or they would rest as well.
setInterval(() => { first.counters[1]++; if (first.counters[THERE] > 0) postMessage("lives"); }, 50);`;

interface Tab { goto(url: string): Promise<unknown>; evaluate<T>(what: string): Promise<T>; close(): Promise<unknown> }
async function tab(): Promise<Tab> {
  if (!process.env.WEBKIT) return await Chrome.start({ headed: false, width: 800, height: 600, flags: ['--disable-gpu'] }) as unknown as Tab;
  const { webkit } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core'), browser = await webkit.launch({ ...noWayOut(), executablePath: process.env.WEBKIT }), page = await browser.newPage();
  return { goto: (url) => page.goto(url, { waitUntil: 'commit' }), evaluate: (what) => page.evaluate(what), close: () => browser.close() };
}
/** What the page heard until somebody lived there, or it failed. `controlled`: every file has the headers, as from a service worker. */
async function heard(controlled: boolean, missing = '') {
  const asked: string[] = [], files: Record<string, string> = { '/': '<!DOCTYPE html><script>window.heard = []; new Worker("./draw.js").onmessage = (e) => heard.push(e.data);</script>', '/draw.js': DRAW, '/folk.js': FOLK, '/life_bg.wasm': 'wasm' };
  const server = createServer((ask, answer) => {
    const path = new URL(ask.url!, 'http://x').pathname, own = files[path] ?? (path.startsWith('/data/world.') ? 'here' : null);
    asked.push(path);
    if (own === null || path === missing) return void answer.writeHead(404).end();
    answer.writeHead(200, { ...(controlled || ['/', '/draw.js'].includes(path) ? isolation(path) : {}), 'content-type': path === '/' ? 'text/html' : path.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }).end(own);
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  const t = await tab();
  try {
    await t.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
    let all: string[] = [];
    for (const end = Date.now() + 15_000; Date.now() < end && !all.some((h) => h === 'lives' || h.startsWith('failed')); await sleep(50)) all = await t.evaluate<string[]>('[...new Set(window.heard)]').catch(() => []);
    return { all, asked };
  } finally { await t.close(); server.closeAllConnections(); server.close(); }
}

test('with its service worker the page starts the script itself', async () => {
  const { all, asked } = await heard(true);
  assert.deepEqual(all, ['lives']);
  assert.equal(asked.filter((a) => a === '/folk.js').length, 1);
});

test('without one the browser refuses it, and it runs all the same, with its engine and its files', async () => {
  const { all, asked } = await heard(false);
  assert.deepEqual(all, ['refused', 'lives']);
  for (const name of ['/life_bg.wasm', '/data/world.wsworld', '/data/world.ways', '/data/world.winds']) assert.ok(asked.includes(name), name);
});

test('a script that is not there is an error that the page hears', async () => {
  const { all } = await heard(false, '/folk.js');
  assert.equal(all[0], 'refused');
  assert.match(all[1]!, /^failed/);
});

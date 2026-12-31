// Safari deletes all that a page keeps while it runs, if nobody ever touched its site: measured on an iPhone on 27 December, some
// 5 s after the start. The page then has shared memory and no service worker, and whatever starts a worker later is refused, because
// GitHub's server sends no headers: nobody lives in the world. The page has to ask for its service worker anew, without a load and
// without an error on the screen, and then the inhabitants' worker starts. And a registration that is lost in a tab must not end in
// "no shared memory". In Chrome without a window, with a stand-in for the engine.
// `WEBKIT=<its program> PLAYWRIGHT=... node --test tools/pages/guard.test.ts` runs it in Safari's engine.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { after, test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { noWayOut } from '../flight/src/inside.ts';
import { FRESH, isolation } from './headers.ts';
import { online } from './online.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.wasm': 'application/wasm' };
/** Like the engine: the drawing worker starts that of the inhabitants, and tries again when it is refused. */
const DRAW = `postMessage({ here: true }); let tries = 0;
let next = 0;
const lives = () => { clearTimeout(next); tries++; const w = new Worker("./village.js?" + tries); w.onmessage = () => postMessage({ lives: tries }); w.onerror = (e) => { e.preventDefault(); postMessage({ refused: tries }); next = setTimeout(lives, 60_000); }; };
onmessage = lives;`;
const ENGINE = `export default async () => {}; export const page_main = async () => { window.engine2 = { state: () => "loading", canFly: () => false, overlay() {}, stop() {}, inhabit: () => { window.told = true; window.draw.postMessage(1); } };
  window.heard = []; const w = window.draw = [await window.begun.draw].flat()[0]; w.onmessage = (e) => heard.push(e.data); if (!location.search.includes("later")) w.postMessage(1); };`;

const work = mkdtempSync(join(tmpdir(), 'guard-')), dist = join(work, 'dist'), data = join(work, 'data');
after(() => rmSync(work, { recursive: true, force: true }));
mkdirSync(data);
cpSync(WEB, dist, { recursive: true });
for (const [name, text] of [['client.js', ENGINE], ['worker.js', DRAW], ['village.js', 'postMessage(1);'], ['client_bg.wasm', '']] as const) writeFileSync(join(dist, name), text);

/** GitHub's server. While `gone.is`, the page and its first worker come with the headers all the same, from wherever Safari had them. */
async function site(gone: { is: boolean }) {
  const pages = online(dist, data), asked: string[] = [];
  const server = createServer((ask, answer) => {
    const path = new URL(ask.url!, 'http://x').pathname, real = path === '/' ? 'index.html' : path.slice(1), odd = gone.is && ['index.html', 'worker.js'].includes(real), file = odd && real === 'index.html' ? 'page.html' : real;
    asked.push(real);
    try {
      const body = pages[file] ?? readFileSync(join(dist, file));
      answer.writeHead(200, { ...(odd ? isolation('/') : {}), 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': file === FRESH ? 'no-store' : 'max-age=600' }).end(body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, asked, close: () => { server.closeAllConnections(); server.close(); } };
}

interface Tab { goto(url: string): Promise<unknown>; evaluate<T>(what: string): Promise<T>; close(): Promise<unknown> }
async function tab(): Promise<Tab> {
  if (!process.env.WEBKIT) return await Chrome.start({ headed: false, width: 800, height: 600, flags: ['--disable-gpu'] }) as unknown as Tab;
  const { webkit } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core'), browser = await webkit.launch({ ...noWayOut(), ...(process.env.WEBKIT === '1' ? {} : { executablePath: process.env.WEBKIT }) }), page = await browser.newPage();
  return { goto: (url) => page.goto(url, { waitUntil: 'commit' }), evaluate: (what) => page.evaluate(what), close: () => browser.close() };
}
const untilIn = (t: Tab) => async (what: string, ms = 20_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await t.evaluate(`!!(${what})`).catch(() => false)) return;
  assert.fail(`it never came to: ${what}, but to ${await t.evaluate('JSON.stringify([crossOriginIsolated, window.heard, !!navigator.serviceWorker.controller, document.body?.innerText.slice(0, 300)])').catch(String)}`);
};
const REPORT = `(() => { let said = ""; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { window.copied = t; } } }); loadingScreen.copyDetails(document.createElement("button")); return 1; })()`;

test('a page without its service worker asks for it once, and the inhabitants come', async () => {
  const s = await site({ is: true }), t = await tab(), until = untilIn(t);
  try {
    await t.goto(s.url);
    await until('crossOriginIsolated && window.heard?.some((d) => d.refused)');
    await until('navigator.serviceWorker.controller');
    await until('window.heard.some((d) => d.lives)');
    await t.evaluate(REPORT);
    await until('window.copied');
    assert.match(await t.evaluate<string>('window.copied'), /\nworker   none in control, the page came as navigate, from none, with [\d,]+ bytes; after [\d.]+ s 0 registered, asked for one, in control [\d.]+ s later\n/);
    assert.equal(s.asked.filter((f) => f === 'index.html').length, 1, 'no other load of the page');
    assert.equal(s.asked.filter((f) => f === 'isolate.js').length, 1, 'asked for once');
  } finally { await t.close(); s.close(); }
});

/** All that Safari deletes, but for what the tab has in memory. Its engine without a window has no store of files to begin with. */
const DELETES = `(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const name of await caches.keys()) await caches.delete(name);
  const top = await navigator.storage.getDirectory().catch(() => null); if (top) for (const name of await Array.fromAsync(top.keys())) await top.removeEntry(name, { recursive: true }); localStorage.clear(); window.deleted = true; })(), 1`;

test('all is deleted while the page runs: the service worker comes back, the inhabitants too, and nothing is said on the screen', async () => {
  const s = await site({ is: false }), t = await tab(), until = untilIn(t);
  try {
    await t.goto(`${s.url}?later`);
    await until('crossOriginIsolated && window.heard && navigator.serviceWorker.controller');
    await sleep(5000);
    // As with the engine, the drawing worker asks for the inhabitants only after that.
    await t.evaluate(DELETES);
    await until('window.deleted');
    await until('window.told', 15_000);
    await sleep(3000);
    await t.evaluate(`window.dispatchEvent(new PointerEvent("pointerdown")), 1`);
    await until('window.heard.some((d) => d.lives)');
    assert.ok(await t.evaluate('navigator.serviceWorker.getRegistration().then((r) => !!r?.active)'), 'registered');
    assert.equal(await t.evaluate(`document.querySelector("#loading .fault h1")?.textContent ?? ""`), '', 'no error');
    await t.evaluate(REPORT);
    await until('window.copied');
    const said = await t.evaluate<string>('window.copied');
    // Safari's engine says of no page that it came from a service worker.
    assert.match(said, /\nworker   in control, the page came as \w+, from (a service worker|none), .*; after [\d.]+ s 0 registered, asked for one, in control [\d.]+ s later\n/);
    assert.match(said, /The browser deleted all that this page keeps, [\d.]+ s after its start. Touched before: (yes|no)/); // what a test asks counts as a touch in Safari's engine
    // Not by what the server was asked for: a new service worker begins with the page's files, as on a first visit.
    assert.ok(await t.evaluate('window.deleted'), 'still the same page, never loaded again');
  } finally { await t.close(); s.close(); }
});

test('a registration that is lost later in the same tab comes back by itself', async () => {
  const s = await site({ is: false }), t = await tab(), until = untilIn(t);
  try {
    await t.goto(s.url);
    await until('crossOriginIsolated && window.heard?.some((d) => d.lives)');
    await t.evaluate(`navigator.serviceWorker.getRegistrations().then((all) => Promise.all(all.map((r) => r.unregister()))).then(() => { window.old = true; location.reload(); }), 1`);
    await until('!window.old && crossOriginIsolated && window.heard?.some((d) => d.lives)');
  } finally { await t.close(); s.close(); }
});

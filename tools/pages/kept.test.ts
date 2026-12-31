// Does a visit notice that the browser has emptied its store since the last one, and only then? And who is asked to keep it? In
// Chrome without a window and without a graphics card, with a stand-in for the engine that says what lies in the store. Whether
// Safari leaves the tab's history alone when it empties the rest only an iPhone can say. No report leaves this computer.
//   node --test tools/pages/kept.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { isolation } from './headers.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:152.0) Gecko/20100101 Firefox/152.0';
/** Reports go to this server instead, and it counts who is asked to keep the store. */
const HEARS = `<head><script>{
  const was = fetch;
  window.fetch = (a, how) => String(a).includes("workers.dev") ? was("/report?" + String(a).split("?")[1], { method: "POST", body: how.body }) : was(a, how);
  StorageManager.prototype.persist = async () => { window.asks = (window.asks ?? 0) + 1; return true; };
}</script>`;
const MB = 1e6, ALL = 400 * MB;

interface Told { kind: string; text: string }
async function page(agent: string, see: (p: Page) => Promise<void>) {
  const told: Told[] = [], is = { world: 'one' };
  const server = createServer(async (ask, answer) => {
    const url = new URL(ask.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
    if (file === '/report') {
      let text = '';
      for await (const part of ask) text += part;
      told.push({ kind: url.searchParams.get('kind') ?? '', text });
      return void answer.end('1');
    }
    for (const [name, value] of Object.entries(isolation('/'))) answer.setHeader(name, value);
    answer.setHeader('cache-control', 'no-store').setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file === '/client.js') return void answer.end('export default () => new Promise(() => {}); export const page_main = () => {};');
    try {
      const body = readFileSync(join(WEB, file)), files = `<script type="application/json" id="files">${JSON.stringify({ 'data/world.wsworld': is.world })}</script>`;
      answer.end(file === '/index.html' ? String(body).replace('<head>', HEARS + files) : body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: 412, height: 800, flags: ['--disable-gpu', ...(agent ? [`--user-agent=${agent}`] : [])] });
  try { await see(new Page(chrome, `http://demo.localhost:${(server.address() as AddressInfo).port}/?menu=0&x=somebody`, told, is)); } finally { await chrome.close(); server.closeAllConnections(); server.close(); }
}
class Page {
  readonly chrome: Chrome; readonly url: string; readonly told: Told[]; readonly is: { world: string };
  constructor(chrome: Chrome, url: string, told: Told[], is: { world: string }) { [this.chrome, this.url, this.told, this.is] = [chrome, url, told, is]; }
  async stands() {
    for (const end = Date.now() + 15_000; Date.now() < end; await sleep(50)) if (await this.chrome.evaluate<boolean>('!window.old && !!window.loadingScreen?.port').catch(() => false)) return;
    assert.fail('the page did not open');
  }
  async open() { await this.chrome.goto(this.url); await this.stands(); }
  async again() { await this.chrome.evaluate('window.old = true, void setTimeout(() => location.reload(), 0)'); await this.stands(); }
  step = async (step: string, value: unknown) => { await this.chrome.evaluate(`loadingScreen.port.postMessage(${JSON.stringify({ step, value })}), 1`); await sleep(400); };
  /** Two zones: the first is whole as soon as half of the world is there. */
  has = (bytes: number) => this.step('rest', { missing: ALL - bytes, total: ALL, rate: 0, zones: [Math.max(0, ALL / 2 - bytes), ALL / 2, Math.min(ALL / 2, ALL - bytes), ALL / 2] });
  mark = () => this.chrome.evaluate<{ bytes: number; lost: number } | null>('JSON.parse(localStorage.getItem("loading-kept"))');
  emptied = () => this.told.filter((t) => t.kind === 'emptied');
}

test('a visit notices that the browser has emptied the store, and only then', async () => {
  await page('', async (p) => {
    await p.open();
    await p.has(0);
    assert.equal(await p.chrome.evaluate('window.asks ?? 0'), 0, 'nobody is asked before a zone is there');
    await p.has(ALL);
    assert.equal(await p.chrome.evaluate('window.asks'), 1);
    await p.has(ALL);
    assert.equal(await p.chrome.evaluate('window.asks'), 1, 'only once');
    assert.equal((await p.mark())!.bytes, ALL);

    for (const bytes of [ALL, ALL * .6]) { await p.again(); await p.has(bytes); await p.has(ALL); }
    assert.equal(p.emptied().length, 0, 'all of it, or a good part, is still there');

    await p.again();
    await p.has(2 * MB);
    assert.equal(p.emptied().length, 1);
    assert.match(p.emptied()[0]!.text, /400 MB of the world lay in the store before, and 2\.0 MB now\. Only the store was emptied\. Touched before: no\n/);
    assert.match(p.emptied()[0]!.text, /\nstore    persisted (yes|no), asked not asked, quota [\d.,]+ [GM]B, usage [\d.,]+ MB, world 2\.0 MB, emptied 1 times\n/);
    assert.doesNotMatch(p.emptied()[0]!.text, /somebody/);
    await p.has(ALL);

    await p.again();
    await p.chrome.evaluate('localStorage.clear(), sessionStorage.clear()');
    await p.again();
    await p.has(0);
    assert.equal(p.emptied().length, 2, 'Safari takes all at once, and the tab still knows');
    assert.match(p.emptied()[1]!.text, /All else that the page keeps was gone too/);
    assert.match(p.emptied()[1]!.text, /emptied 2 times/);
    await p.has(ALL);

    await p.again();
    await p.chrome.evaluate('loadingScreen.removed(), 1');
    await p.again();
    await p.has(0);
    await p.has(ALL);
    assert.equal(p.emptied().length, 2, 'the player has removed it');

    p.is.world = 'two';
    await p.again();
    await p.has(0);
    assert.equal(p.emptied().length, 2, 'another world');
  });
});

test('a browser that keeps nothing, or has little room, loses nothing', async () => {
  await page('', async (p) => {
    await p.open();
    await p.step('not_kept', 'a private window');
    await p.has(ALL);
    assert.equal(await p.mark(), null);
    await p.again();
    await p.step('short', 100 * MB);
    await p.has(ALL);
    assert.equal(await p.mark(), null);
    assert.equal(await p.chrome.evaluate('window.asks ?? 0'), 0);
  });
});

test("Firefox isn't asked: it would put the question to the player", async () => {
  await page(FIREFOX, async (p) => {
    await p.open();
    await p.has(ALL);
    assert.equal(await p.chrome.evaluate('window.asks ?? 0'), 0);
    assert.equal((await p.mark())!.bytes, ALL);
  });
});

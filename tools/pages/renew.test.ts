// An iPhone keeps 80 to 90 MB of a page each time that it loads again. So each tab counts, and each time the page goes
// by `web/fresh.html` first, where Safari takes a new process: the first script of index.html. In Chrome without a window and
// without a graphics card, with a stand-in for the engine. Whether Safari really takes a new process only an iPhone can say.
//   node --test tools/pages/renew.test.ts
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { after, test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { FRESH, isolation } from './headers.ts';
import { online } from './online.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.wasm': 'application/wasm' };
const KIT = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
const IPHONE = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${KIT} Version/27.2 Mobile/15E148 Safari/604.1`;
const MAC = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${KIT} Version/27.2 Safari/605.1.15`;
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
const ENGINE = `export default async () => {}; export const page_main = () => { window.engine2 = { state: () => "loading", canFly: () => true, overlay() {}, stop() {}, leave: async () => {} }; };`;
/** Each page counts itself, where it doesn't change what the page's own script sees. */
const counts = (name: string) => `<script>localStorage.setItem("${name}", Number(localStorage.getItem("${name}")) + 1);</script>`;
const CLOSED = '<script>Object.defineProperty(window, "sessionStorage", { get() { throw new Error("closed"); } });</script>';

const work = mkdtempSync(join(tmpdir(), 'renew-')), dist = join(work, 'dist'), data = join(work, 'data');
after(() => rmSync(work, { recursive: true, force: true }));
mkdirSync(data);
cpSync(WEB, dist, { recursive: true });
for (const [name, text] of [['client.js', ENGINE], ['worker.js', 'postMessage({ here: true });'], ['client_bg.wasm', '']] as const) writeFileSync(join(dist, name), text);
for (const [name, as] of [['index.html', 'pages'], [FRESH, 'between']] as const) writeFileSync(join(dist, name), readFileSync(join(WEB, name), 'utf8').replace('<head>', `<head>${counts(as)}`));

interface How { online?: boolean; missing?: boolean; isolated?: boolean; closed?: boolean; oldWorker?: boolean; reads?: boolean }
/** One of our own servers, or one that is like the page online: without headers for shared memory, and with the service worker. */
async function site(how: How = {}) {
  const pages = how.online ? online(dist, data) : {}, asked: string[] = [], is = { version: 'one' };
  if (how.oldWorker) { const was = pages['isolate.js']!; pages['isolate.js'] = was.replace('FRESH = "fresh.html"', 'FRESH = "none"'); assert.notEqual(pages['isolate.js'], was); }
  const server = createServer((ask, answer) => {
    const path = new URL(ask.url!, 'http://x').pathname, file = path === '/' ? 'index.html' : path.slice(1);
    asked.push(file === FRESH && ask.headers['sec-fetch-dest'] !== 'document' ? 'looks' : file);
    if (file === 'other') return void answer.writeHead(200, { 'content-type': 'text/html' }).end('<p>another page');
    if (!how.online) for (const [name, value] of Object.entries(isolation(how.isolated ? '/' : path))) answer.setHeader(name, value);
    try {
      if (how.missing && file === FRESH) throw new Error('missing');
      let body: string | Buffer = pages[file] ?? readFileSync(join(dist, file));
      if (['index.html', 'page.html'].includes(file)) body = String(body).replace('content="@build@"', `content="${is.version}"`).replace('<head>', `<head>${how.closed ? CLOSED : ''}`);
      if (how.reads && file === 'index.html') { const was = body; body = String(body).replace('location.replace(`./fresh.html', 'void (`./fresh.html'); assert.notEqual(body, was); }
      answer.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, asked, is, close: () => { server.closeAllConnections(); server.close(); } };
}
type Site = Awaited<ReturnType<typeof site>>;

/** A tab in a browser that calls itself `browser`. */
async function visits(on: Site, browser: string, see: (tab: Tab) => Promise<void>, flags: string[] = []) {
  const chrome = await Chrome.start({ headed: false, width: 390, height: 844, flags: ['--disable-gpu', `--user-agent=${browser}`, ...flags] });
  try { await see(new Tab(chrome, on)); } finally { await chrome.close(); on.close(); }
}
class Tab {
  readonly chrome: Chrome; readonly on: Site;
  constructor(chrome: Chrome, on: Site) { [this.chrome, this.on] = [chrome, on]; }
  is = <T>(expression: string) => this.chrome.evaluate<T>(expression);
  async until(expression: string) {
    for (const end = Date.now() + 15_000; Date.now() < end; await sleep(50)) if (await this.is(`!!(${expression})`).catch(() => false)) return;
    assert.fail(`it never came to: ${expression}, but to ${await this.is('location.href + " " + document.body?.innerText.slice(0, 300)').catch(String)}`);
  }
  /** Until the page stands, and has asked whether the way is open. */
  async stands(asks = true) {
    await this.until('!window.old && crossOriginIsolated && window.engine2 && window.menu && document.getElementById("menu")');
    if (asks) await this.until('sessionStorage.getItem("engine2.fresh")');
    else await sleep(1000);
  }
  async open(more: string, asks = true) { await this.chrome.goto(this.on.url + more); await this.stands(asks); }
  async again(asks = true) { await this.is('window.old = true, void setTimeout(() => location.reload(), 0)'); await this.stands(asks); }
  /** How often the page between came, and what the tab has counted since. */
  stand = () => this.is<[number, string | null]>('[Number(localStorage.getItem("between")), sessionStorage.getItem("engine2.loads")]');
}

test('each time that an iPhone loads the page again it goes by the page between', async () => {
  await visits(await site(), IPHONE, async (tab) => {
    await tab.open('?menu=1');
    const seen = [await tab.stand()];
    for (let i = 0; i < 3; i++) { await tab.again(); seen.push(await tab.stand()); }
    assert.deepEqual(seen, [[0, '0'], [1, '0'], [2, '0'], [3, '0']]);
  });
});

test('with renew=3 it goes there the third time, and then counts anew', async () => {
  await visits(await site(), IPHONE, async (tab) => {
    const more = '?menu=1&renew=3&x=%2F%2Felsewhere.example%2F#//elsewhere.example';
    await tab.open(more);
    const steps = await tab.is('history.length'), seen = [await tab.stand()];
    for (let i = 0; i < 7; i++) { await tab.again(); seen.push(await tab.stand()); }
    assert.deepEqual(seen, [[0, '0'], [0, '1'], [0, '2'], [1, '0'], [1, '1'], [1, '2'], [2, '0'], [2, '1']]);
    assert.deepEqual(await tab.is('[location.href, history.length]'), [tab.on.url + more, steps], 'the address, and no step more');
    assert.equal(tab.on.asked.filter((f) => f === 'looks').length, 1, 'it is asked once');
  });
});

test('nothing begins in the page that goes, and what it was to tell the next page does', async () => {
  await visits(await site(), IPHONE, async (tab) => {
    await tab.open('?menu=1&renew=1');
    await tab.is(`localStorage.setItem("engine2.starting", "iphone"); loadingScreen.reloads("The card was lost: a test"); 1`);
    const from = tab.on.asked.length;
    await tab.again();
    // The page after it asks for index.html again.
    const asked = tab.on.asked.slice(from), goes = asked.lastIndexOf('index.html');
    assert.ok(goes > 0 && asked[0] === 'index.html' && asked.indexOf(FRESH) < goes, asked.join(' '));
    for (const name of ['worker.js', 'client_bg.wasm', 'looks']) assert.ok(!asked.slice(0, goes).includes(name), `${name} was asked for before: ${asked.join(' ')}`);
    assert.equal(asked.filter((f) => f === 'client_bg.wasm').length, 1);
    assert.match(await tab.is<string>('document.body.innerText'), /The card was lost: a test/);
    assert.equal(await tab.is('localStorage.getItem("engine2.starting")'), 'iphone', 'the engine\'s own mark is left to the engine');
    assert.deepEqual(await tab.is('[!!window.held, document.querySelectorAll("plaintext").length]'), [false, 0]);
  });
});

// Chrome reads no further in a page that leaves. Another browser may, so here the page doesn't leave at all.
test('nor in a browser that reads on until the next page is there', async () => {
  await visits(await site({ reads: true }), IPHONE, async (tab) => {
    await tab.open('?menu=1&renew=1');
    const from = tab.on.asked.length;
    await tab.is('window.old = true, void setTimeout(() => location.reload(), 0)');
    await tab.until('!window.old && document.readyState === "complete"');
    await sleep(1000);
    const asked = tab.on.asked.slice(from);
    assert.ok(!asked.includes('worker.js') && !asked.includes('client_bg.wasm'), asked.join(' '));
    assert.deepEqual(await tab.is('[sessionStorage.getItem("engine2.loads"), typeof window.begun, typeof window.menu, typeof window.loadingScreen, typeof window.engine2, document.body.innerText.trim()]'), ['-1', ...Array(4).fill('undefined'), '']);
  });
});

test('with renew=1 each load goes there once and never twice, and with 0 or nonsense none does', async () => {
  await visits(await site(), IPHONE, async (tab) => {
    await tab.open('?menu=1&renew=1');
    for (const n of [1, 2, 3]) {
      await tab.again();
      assert.deepEqual([...await tab.stand(), await tab.is('Number(localStorage.getItem("pages"))')], [n, '0', 1 + 2 * n]);
    }
  });
  for (const none of ['0', 'nonsense', '-1']) await visits(await site(), IPHONE, async (tab) => {
    await tab.open(`?menu=1&renew=${none}`, false);
    for (let i = 0; i < 4; i++) await tab.again(false);
    assert.deepEqual(await tab.stand(), [0, '4'], none);
    assert.ok(!tab.on.asked.includes('looks'));
  });
});

for (const [why, how] of [['without that file', { missing: true }], ['where it has the headers of all others', { isolated: true }], ['online without that file', { online: true, missing: true }], ['with the service worker of a release before', { online: true, oldWorker: true }]] as const) {
  test(`${why} the page simply starts`, async () => {
    await visits(await site(how), IPHONE, async (tab) => {
      await tab.open('?menu=1&renew=1', false);
      for (let i = 0; i < 3; i++) await tab.again(false);
      assert.deepEqual([...await tab.stand(), await tab.is('sessionStorage.getItem("engine2.fresh")')], [0, '3', null]);
    });
  });
}

test('where storage is closed the page simply starts', async () => {
  await visits(await site({ closed: true }), IPHONE, async (tab) => {
    await tab.open('?menu=1&renew=1', false);
    for (let i = 0; i < 3; i++) await tab.again(false);
    assert.deepEqual(await tab.is('[Number(localStorage.getItem("between")), Number(localStorage.getItem("pages"))]'), [0, 4]);
  });
});

test('online the first visit is one load, and each one after it goes by the page between', async () => {
  await visits(await site({ online: true }), IPHONE, async (tab) => {
    await tab.open('?menu=1&renew=3');
    assert.equal(tab.on.asked[0], 'index.html');
    const seen = [await tab.stand()];
    for (let i = 0; i < 4; i++) { await tab.again(); seen.push(await tab.stand()); }
    assert.deepEqual(seen, [[0, '0'], [0, '1'], [0, '2'], [1, '0'], [1, '1']]);
  });
  await visits(await site({ online: true }), IPHONE, async (tab) => {
    await tab.open('?menu=1');
    assert.deepEqual(await tab.stand(), [0, '0'], 'the load for shared memory is none');
    await tab.again();
    assert.deepEqual(await tab.stand(), [1, '0']);
  });
});

test('a yes holds for one version of the page', async () => {
  await visits(await site(), IPHONE, async (tab) => {
    await tab.open('?menu=1&renew=1');
    assert.equal(await tab.is('sessionStorage.getItem("engine2.fresh")'), 'one');
    tab.on.is.version = 'two';
    await tab.again();
    await tab.until('sessionStorage.getItem("engine2.fresh") === "two"');
    assert.deepEqual(await tab.stand(), [0, '1'], 'the new page asks for itself first');
    await tab.again();
    assert.deepEqual(await tab.stand(), [1, '0']);
  });
});

test('back from another page all is as before', async () => {
  // Without the browser's own copy of the page, which would run no script at all.
  await visits(await site(), IPHONE, async (tab) => {
    const more = '?menu=1&renew=1#here';
    await tab.open(more);
    await tab.is(`void setTimeout(() => { location.href = "./other"; }, 0)`);
    await tab.until('document.body.innerText.includes("another page")');
    const steps = await tab.is('history.length');
    await tab.is('void setTimeout(() => history.back(), 0)');
    await tab.stands();
    assert.deepEqual([await tab.is('location.href'), await tab.is('history.length'), (await tab.stand())[0]], [tab.on.url + more, steps, 1]);
    await tab.is('void setTimeout(() => history.forward(), 0)');
    await tab.until('document.body.innerText.includes("another page")');
  }, ['--disable-features=BackForwardCache']);
});

test('a change in the menu counts anew', async () => {
  await visits(await site(), IPHONE, async (tab) => {
    await tab.open('?menu=1&renew=3');
    for (let i = 0; i < 2; i++) await tab.again();
    assert.deepEqual(await tab.stand(), [0, '2']);
    await tab.is('window.old = true');
    for (const text of ['Settings', '1.25×', 'Load the page again']) await tab.until(`(() => { const b = [...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === ${JSON.stringify(text)}).at(-1); b?.click(); return b; })()`);
    await tab.stands();
    assert.deepEqual([...await tab.stand(), await tab.is('window.pickedGraphics')], [1, '0', 'density=1.25']);
    await tab.again();
    assert.deepEqual(await tab.stand(), [1, '1']);
  });
});

test('computers and Android phones neither count nor ask', async () => {
  for (const browser of [ANDROID, MAC]) await visits(await site({ online: browser === ANDROID }), browser, async (tab) => {
    await tab.open('?menu=1&renew=1', false);
    for (let i = 0; i < 2; i++) await tab.again(false);
    assert.deepEqual(await tab.stand(), [0, null]);
    assert.ok(!tab.on.asked.includes('looks') && !tab.on.asked.includes(FRESH));
  });
});

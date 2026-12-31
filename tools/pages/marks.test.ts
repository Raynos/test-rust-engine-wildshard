// Whoever changes the graphics on an iPhone before all is sharp leaves on purpose. The next page has to start as if nothing had
// ended badly: no smaller pools, no word that the page stopped, and no report. Safari may leave `pagehide` out on that way, or
// send it late, so here it never comes, nor `visibilitychange`, with which Chrome says goodbye as well. In Chrome without a window and without a graphics card, with a stand-in for the
// engine that keeps its mark as `page.rs` does.
//   node --test tools/pages/marks.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { FRESH, isolation } from './headers.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
const HEARS = `<head><script>
{ const was = fetch; window.fetch = (to, how) => String(to).includes("workers.dev") ? was("/report?" + String(to).split("?")[1], { method: "POST", body: how.body }) : was(to, how); }
for (const of of [window, document]) { const real = of.addEventListener; of.addEventListener = function (name, ...more) { if (!["pagehide", "visibilitychange"].includes(name)) real.call(this, name, ...more); }; }
</script>`;
const ENGINE = `export default async () => {}; export const page_main = () => {
  window.died = localStorage.getItem("engine2.starting"); localStorage.setItem("engine2.starting", "iphone");
  window.engine2 = { state: () => "loading", canFly: () => false, overlay() {}, stop() {}, leave: async () => {
    localStorage.setItem("left", "1");
    // A worker that is still opening the card says only now which pools it takes.
    setTimeout(() => localStorage.setItem("engine2.starting", "iphone"), 100);
    await new Promise((go) => setTimeout(go, location.search.includes("never") ? 1e9 : 200));
  } }; };`;

for (const [way, alone, ends] of [['by the page between', true, true], ['by loading again', false, true], ['and Safari loads the page again before the engine has stopped', true, false]] as const) test(`a change of graphics before all is sharp, ${way}, isn't a page that died`, async () => {
  const asked: string[] = [], reports: string[] = [];
  const server = createServer((ask, answer) => {
    const url = new URL(ask.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
    asked.push(file);
    if (file === '/report') { reports.push(url.searchParams.get('kind') ?? ''); ask.resume(); return void answer.end('1'); }
    for (const [name, value] of Object.entries(isolation(alone ? file : '/'))) answer.setHeader(name, value);
    answer.setHeader('cache-control', 'no-store').setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file === '/client.js') return void answer.end(ENGINE);
    if (file === '/worker.js') return void answer.end('postMessage({ here: true });');
    if (file === '/client_bg.wasm') return void answer.end();
    try {
      const body = readFileSync(join(WEB, file));
      answer.end(file === '/index.html' ? String(body).replace('<head>', HEARS) : body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: 390, height: 844, flags: ['--disable-gpu', `--user-agent=${IPHONE}`] });
  const until = async (expression: string) => {
    for (const end = Date.now() + 15_000; Date.now() < end; await sleep(50)) if (await chrome.evaluate(`!!(${expression})`).catch(() => false)) return;
    assert.fail(`it never came to: ${expression}`);
  };
  const click = (text: string) => until(`(() => { const b = [...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === ${JSON.stringify(text)}).at(-1); b?.click(); return b; })()`);
  try {
    await chrome.goto(`http://demo.localhost:${(server.address() as AddressInfo).port}/?menu=1&density=1&x=${ends ? '' : 'never'}`);
    await until('window.engine2 && window.menu && localStorage.getItem("engine2.starting") && localStorage.getItem("loading-last")');
    assert.equal(await chrome.evaluate('window.died'), null);
    await chrome.evaluate('window.old = true');
    for (const text of ['Settings', '2×', 'Load the page again']) await click(text);
    if (!ends) {
      await until('localStorage.getItem("left")');
      await sleep(2500);                         // in flight or not, the loading screen writes its mark every second
      assert.deepEqual(await chrome.evaluate('[localStorage.getItem("engine2.starting"), localStorage.getItem("loading-last")]'), [null, null], 'a mark came back');
      // The next page may write its own before this one is quite gone.
      assert.equal(await chrome.evaluate(`(() => {
        const other = document.body.appendChild(document.createElement("iframe")).contentWindow.localStorage;
        other.setItem("engine2.starting", "next");
        localStorage.removeItem("engine2.starting");
        const is = other.getItem("engine2.starting");
        other.removeItem("engine2.starting");
        return is;
      })()`), 'next');
      await chrome.evaluate('void setTimeout(() => location.reload(), 0)');
    }
    await until('!window.old && crossOriginIsolated && window.engine2 && window.loadingScreen');
    await sleep(500);
    assert.equal(await chrome.evaluate('localStorage.getItem("left")'), '1', 'the engine was left first');
    assert.equal(asked.filter((f) => f === `/${FRESH}`).length, alone && ends ? 2 : 1, 'the way it went');
    assert.deepEqual(await chrome.evaluate('[localStorage.getItem("engine2.graphics"), window.pickedGraphics, location.search]'), ['low', 'density=2', `?menu=1&x=${ends ? '' : 'never'}`], 'what was picked');
    assert.equal(await chrome.evaluate('window.died'), null, 'the next page takes the start before for one that died, and smaller pools');
    assert.doesNotMatch(await chrome.evaluate<string>('document.body.innerText'), /Last time this page stopped/);
    assert.deepEqual(reports, []);
  } finally {
    await chrome.close();
    server.close();
  }
});

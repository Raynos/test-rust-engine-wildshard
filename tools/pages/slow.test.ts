// A computer on which the world stays slow tells us so, once, and Windows with the weaker of two chips gets a hint. In
// Chrome without a window, with a stand-in for the engine, and the page looks at the speed 100 times as often. No report
// leaves this computer.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const HEARS = `<head><script>{
  const was = fetch, every = setInterval;
  window.fetch = (a, how) => String(a).includes("workers.dev") ? was("/report?" + String(a).split("?")[1], { method: "POST", body: how.body }) : was(a, how);
  window.setInterval = (f, ms, ...more) => every(f, ms === 5000 ? 50 : ms, ...more);
}</script>`;

test('a slow computer tells us once', async (t) => {
  const reports: { kind: string; text: string }[] = [], slow = () => reports.filter((r) => r.kind === 'slow');
  const server = createServer(async (ask, answer) => {
    const url = new URL(ask.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
    if (file === '/report') {
      let text = '';
      for await (const part of ask) text += part;
      reports.push({ kind: url.searchParams.get('kind') ?? '', text });
      return void answer.end('1');
    }
    answer.setHeader('cross-origin-opener-policy', 'same-origin').setHeader('cross-origin-embedder-policy', 'require-corp').setHeader('cache-control', 'no-store');
    answer.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file === '/client.js') return void answer.end('export default () => new Promise(() => {}); export const page_main = () => {};');
    try {
      const body = readFileSync(join(WEB, file));
      answer.end(file === '/index.html' ? String(body).replace('<head>', HEARS) : body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: 1280, height: 800, flags: ['--disable-gpu', `--user-agent=${WINDOWS}`] });
  t.after(async () => { await chrome.close(); server.close(); });
  /** Flies for 30 looks at the speed, with `frames` new pictures at each, on a card of that name. Gives the hint. */
  const flies = async (card: string, frames: number) => {
    await chrome.goto('about:blank');
    reports.length = 0;
    await chrome.goto(`http://demo.localhost:${(server.address() as AddressInfo).port}/?menu=0&x=somebody`);
    assert(await chrome.waitFor('!!window.loadingScreen?.port', 20_000), 'the page did not open');
    await chrome.evaluate(`{
      let n = 0;
      window.engine2 = { canFly: () => true, says: () => "fps 12.0" };
      window.loadingScreen({ machine: "adapter ${card}" });
      window.loadingScreen.counts = () => ({ frames: n += ${frames} });
    }`);
    await sleep(2000);
    return chrome.evaluate<string>('document.getElementById("weaker")?.innerText ?? ""');
  };

  assert.match(await flies('intel gen-12lp', 60), /weaker of two graphics chips.*High performance.*restart Chrome/s);
  assert.equal(slow().length, 1, 'one report in a visit');
  assert.match(slow()[0].text, /^adapter intel gen-12lp$/m);
  assert.match(slow()[0].text, /^fps 12\.0$/m);
  assert.doesNotMatch(slow()[0].text, /somebody/);

  assert.equal(await flies('nvidia ampere', 60), '', 'no hint on a strong card');
  assert.equal(slow().length, 1, 'but a report');
  assert.equal(await flies('intel xe-hpg', 60), '', 'nor on a card by Intel');

  assert.equal(await flies('intel gen-12lp', 300), '', 'nothing on a fast one');
  assert.equal(slow().length, 0);

  await flies('intel gen-12lp', 60);
  await chrome.evaluate('document.querySelector("#weaker button").click()');
  assert.equal(await flies('intel gen-12lp', 60), '', 'once closed it stays away');
});

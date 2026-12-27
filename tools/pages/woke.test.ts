// A phone that slept while the world was loading: the page asks again for what was under way, and if nothing comes all the same, it
// starts anew, once. In Chrome without a window that calls itself a phone's, with a stand-in for the engine. No report leaves here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
/** `forgets` in the address: a browser that keeps nothing. The screen lock is given only in a tap, as in Safari. */
const HEARS = `<head><script>{
  const was = fetch;
  window.fetch = (a, how) => String(a).includes("workers.dev") ? was("/report?" + String(a).split("?")[1], { method: "POST", body: how.body }) : was(a, how);
  if (location.search.includes("forgets")) for (const name of ["sessionStorage", "localStorage"]) Object.defineProperty(window, name, { get() { throw new Error("no storage"); } });
  window.taps = false; window.locks = 0;
  Object.defineProperty(navigator, "wakeLock", { value: { request: async () => {
    if (!window.taps) throw new DOMException("no tap", "NotAllowedError");
    locks++;
    return Object.assign(new EventTarget(), { release() { locks--; this.dispatchEvent(new Event("release")); } });
  } } });
}</script>`;

test('a phone wakes up while the world loads', async (t) => {
  const reports: string[] = [];
  const server = createServer(async (ask, answer) => {
    const url = new URL(ask.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
    if (file === '/report') { reports.push(url.searchParams.get('kind') ?? ''); ask.resume(); return void answer.end('1'); }
    answer.setHeader('cross-origin-opener-policy', 'same-origin').setHeader('cross-origin-embedder-policy', 'require-corp').setHeader('cache-control', 'no-store');
    answer.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file === '/client.js') return void answer.end('export default () => new Promise(() => {}); export const page_main = () => {};');
    try {
      const body = readFileSync(join(WEB, file));
      answer.end(file === '/index.html' ? String(body).replace('<head>', HEARS) : body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: 412, height: 800, flags: ['--disable-gpu', `--user-agent=${PHONE}`] });
  const ask = <T>(what: string) => chrome.evaluate<T>(what).catch(() => null);
  const until = async (what: string, ms: number) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await ask<boolean>(`!!(${what})`)) return true; return false; };
  const opens = async (more = '') => {
    await chrome.goto('about:blank');
    await chrome.goto(`http://demo.localhost:${(server.address() as AddressInfo).port}/?menu=0${more}`);
    assert.ok(await until('window.loadingScreen?.port', 20_000), 'the page did not open');
    await ask(`window.first = true, window.heard = [], loadingScreen.port.onmessage = (e) => heard.push(e.data), loadingScreen.port.postMessage({ step: "kinds", value: ["village", "glowfen"] }), 0`);
  };
  const wakes = () => ask('dispatchEvent(new CustomEvent("woke", { detail: 60 })), 0');
  const bytes = 'loadingScreen.port.postMessage({ step: "bytes", value: (window.much = (window.much ?? 0) + 1e6), zone: 0 })';
  try {
    for (const [name, more] of [['that keeps its marks', ''], ['that keeps nothing', '&forgets=1']]) await t.test(`nothing comes, in a browser ${name}: it asks again, then starts anew, once`, async () => {
      await opens(more);
      await wakes();
      assert.ok(await until('heard.includes("again")', 5000), 'it did not ask again');
      assert.ok(await until('!window.first && window.loadingScreen?.port', 15_000), 'it did not start anew');
      assert.ok(await until('document.body.innerText.includes("Your phone was asleep. Starting again.")', 5000), 'it did not say why');
      await ask('window.first = true, 0');
      await wakes();
      await sleep(14_000);
      assert.equal(await ask('window.first'), true, 'it started anew a second time');
    });
    await t.test('something comes: it stays, and asks for nothing twice', async () => {
      await opens();
      await ask('sessionStorage.removeItem("loading-woke"), window.name = "", 0');
      await ask(`setInterval(() => ${bytes}, 500), 0`);
      await sleep(1000);
      await wakes();
      await sleep(12_000);
      assert.deepEqual(await ask('[window.first, heard.includes("again")]'), [true, false]);
    });
    await t.test('nothing came for 5 s: no speed and no time left, but what it does', async () => {
      await opens();
      await ask(`loadingScreen({ step: "piece", value: { what: "pipeline", name: "sky", n: 3, of: 20, ms: 900 } }), loadingScreen.port.postMessage({ step: "kinds", value: ["village"] }), ${bytes}, 0`);
      await sleep(1000);
      await ask(`${bytes}, 0`);
      await sleep(7000);
      const text = String(await ask('`${loadingScreen.progress().prepares}\n${document.getElementById("loading").textContent}`'));
      assert.match(text, /Preparing the graphics, 3 of 20\. Only the first time\./);
      assert.doesNotMatch(text, /MB\/s|\bs left/);
    });
    await t.test('the screen stays on from the first tap until nobody wants it', async () => {
      await opens();
      assert.match(String(await ask('keepAwake.says')), /refused|not asked/);
      await ask('window.taps = true, keepAwake("loading", true), keepAwake("flight", true), document.body.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })), 0');
      assert.ok(await until('locks === 1 && keepAwake.says === "given"', 2000), String(await ask('locks + keepAwake.says')));
      await ask('keepAwake("loading", false), 0');
      assert.equal(await ask('locks'), 1);
      await ask('keepAwake("flight", false), 0');
      assert.equal(await ask('locks'), 0);
    });
    assert.ok(reports.includes('woke'), 'nobody told us');
  } finally { await chrome.close(); server.closeAllConnections(); server.close(); }
});

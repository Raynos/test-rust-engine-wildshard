// The map comes to pages that have a menu, and leaves alone those whose menu is gone: after an error the menu goes for
// good, the page lives on, and the first click there fetches the map. In Chrome without a window and without a graphics
// card, with a stand-in for the engine.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const HEARS = '<head><script>window.wrong = []; addEventListener("error", (e) => { if (e.message) wrong.push(e.message); }); addEventListener("unhandledrejection", (e) => wrong.push(String(e.reason)));</script>';
const ENGINE = 'export default async () => {}; export const page_main = () => { window.engine2 = { state: () => "loading", canFly: () => false, overlay() {}, stop() {} }; window.began = true; };';

/** Runs `what` on a fresh page. The map's style waits there until `style()`. The first two answers for each of `broken` are an error. */
async function page(what: (chrome: Chrome, until: (expression: string) => Promise<void>, style: () => void) => Promise<void>, broken: string[] = []) {
  let style = () => {};
  const free = new Promise<void>((go) => { style = go; }), left = new Map(broken.map((f) => [f, 2]));
  const server = createServer(async (ask, answer) => {
    const url = new URL(ask.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
    answer.setHeader('cross-origin-opener-policy', 'same-origin').setHeader('cross-origin-embedder-policy', 'require-corp').setHeader('cache-control', 'no-store');
    answer.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file === '/client.js') return void answer.setHeader('content-type', 'text/javascript').end(ENGINE);
    if (file === '/worker.js') return void answer.end('postMessage({ here: true });');
    if (file === '/client_bg.wasm') return void answer.end();
    if (left.get(file)) { left.set(file, left.get(file)! - 1); return void answer.writeHead(500).end(); }
    if (file === '/map.css') await free;
    try {
      const body = readFileSync(join(WEB, file));
      answer.end(file === '/index.html' ? String(body).replace('<head>', HEARS) : body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: 800, height: 600, flags: ['--disable-gpu'] });
  const until = async (expression: string) => {
    for (const end = Date.now() + 10_000; Date.now() < end; await sleep(50)) if (await chrome.evaluate(`!!(${expression})`)) return;
    assert.fail(`it never came to: ${expression}, but to ${await chrome.evaluate('JSON.stringify([window.began, !!window.menu, !!document.getElementById("menu"), window.held, wrong, document.body.innerText.slice(0, 300)])')}`);
  };
  try {
    await chrome.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/?menu=1`);
    await until('window.began && window.menu && document.getElementById("menu")');
    await what(chrome, until, style);
  } finally {
    style();
    await chrome.close();
    server.close();
  }
}
const CLICK = 'void document.body.click()', FAIL = 'void loadingScreen.fail("something nobody thought of")', GONE = '!document.getElementById("menu")';
const STYLED = '[...document.styleSheets].some((s) => /map\\.css/.test(s.href))';
const leftAlone = async (chrome: Chrome) => {
  await sleep(300);
  assert.deepEqual(await chrome.evaluate('wrong'), []);
  assert.equal(await chrome.evaluate('document.querySelectorAll("#minimap, #map").length'), 0);
};

test('with a menu the map comes at the first press', () => page(async (chrome, until, style) => {
  style();
  await chrome.evaluate(CLICK);
  await until('document.getElementById("minimap") && document.getElementById("map")');
  assert.deepEqual(await chrome.evaluate('wrong'), []);
}));

test('a click on the page of an error brings no map and no second error', () => page(async (chrome, until, style) => {
  style();
  await chrome.evaluate(FAIL);
  await until(GONE);
  await chrome.evaluate(CLICK);
  await until(STYLED);
  await leftAlone(chrome);
}));

test('a menu that goes before the map has its style leaves no map', () => page(async (chrome, until, style) => {
  await chrome.evaluate(CLICK);
  await until('document.querySelector("link[href*=\'map.css\']")');
  await chrome.evaluate(FAIL);
  await until(GONE);
  style();
  await until(STYLED);
  await leftAlone(chrome);
}));

test('the map comes too when its files were an error at first', () => page(async (chrome, until, style) => {
  style();
  await chrome.evaluate(CLICK);
  await until(STYLED);
  await until('document.querySelector("#minimap") && document.querySelector("#map")');
  assert.deepEqual(await chrome.evaluate('wrong'), []);
}, ['/map.js', '/map.css']));

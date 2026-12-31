// The way from one page to the next when an iPhone changes its graphics: by `web/fresh.html`, the only file without the headers
// for shared memory, because Safari takes a new process there. All other files keep them, on our servers and from the
// service worker, and every other machine loads the page again as before. In Chrome without a window and without a graphics
// card, with a stand-in for the engine. Whether Safari really takes a new process only an iPhone can say.
//   node --test tools/pages/fresh.test.ts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { after, test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { serve } from '../flight/src/serve.ts';
import { FRESH, isolation } from './headers.ts';
import { online } from './online.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.wasm': 'application/wasm' };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
const NAMES = ['cross-origin-opener-policy', 'cross-origin-embedder-policy'], QUERY = '?menu=1&x=%2F%2Felsewhere.example%2F', HASH = '#//elsewhere.example';
const ENGINE = `export default async () => {}; export const page_main = () => { window.engine2 = { state: () => "loading", canFly: () => false, overlay() {}, stop() {},
  leave: async () => { localStorage.setItem("left", localStorage.getItem("engine2.graphics")); } }; };`;
/** What the page between says of itself before it goes on. */
const SAYS = `<script>localStorage.setItem("between", JSON.stringify([crossOriginIsolated, history.length]));</script>`;

const work = mkdtempSync(join(tmpdir(), 'fresh-')), dist = join(work, 'dist'), data = join(work, 'data');
after(() => rmSync(work, { recursive: true, force: true }));
mkdirSync(data);
cpSync(WEB, dist, { recursive: true });
execFileSync(join(WEB, 'zones.sh'), [dist, join(WEB, '../zones/village')]);
writeFileSync(join(dist, 'client.js'), ENGINE);
// These tests pick High, also when iPhones aren't offered it.
writeFileSync(join(dist, 'phone.js'), readFileSync(join(WEB, 'phone.js'), 'utf8').replace(/HIGH_ON_IPHONES = \w+/, 'HIGH_ON_IPHONES = true'));
writeFileSync(join(dist, 'worker.js'), 'postMessage({ here: true });');
writeFileSync(join(dist, 'client_bg.wasm'), '');
writeFileSync(join(dist, FRESH), readFileSync(join(WEB, FRESH), 'utf8').replace('<head>', `<head>${SAYS}`));

/** Like the page online: no headers for shared memory from the server. `missing` isn't there, and `edit` changes the service worker. */
async function likeOnline(missing = '', edit = (text: string) => text) {
  const pages = online(dist, data), asked: string[] = [];
  pages['isolate.js'] = edit(pages['isolate.js']!);
  const server = createServer((ask, answer) => {
    const path = new URL(ask.url!, 'http://x').pathname, file = path === '/' ? 'index.html' : path.slice(1);
    asked.push(file);
    try {
      const body = file === missing ? null : pages[file] ?? readFileSync(join(dist, file));
      if (body === null) throw new Error('missing');
      answer.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }).end(body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, asked, close: () => { server.closeAllConnections(); server.close(); } };
}

/** Picks High in the menu and loads the page again. What the page between said, or null, and how the next page stands there. */
async function changes(url: string, browser: string, meanwhile: (chrome: Chrome) => Promise<void> = async () => {}) {
  const chrome = await Chrome.start({ headed: false, width: 390, height: 844, flags: ['--disable-gpu', `--user-agent=${browser}`] });
  const until = async (expression: string) => {
    for (const end = Date.now() + 15_000; Date.now() < end; await sleep(50)) if (await chrome.evaluate(`!!(${expression})`).catch(() => false)) return;
    assert.fail(`it never came to: ${expression}, but to ${await chrome.evaluate('location.href + " " + document.body?.innerText.slice(0, 300)').catch(String)}`);
  };
  const click = (text: string) => until(`(() => { const b = [...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === ${JSON.stringify(text)}).at(-1); b?.click(); return b; })()`);
  try {
    await chrome.goto(url + QUERY + HASH);
    await until('crossOriginIsolated && window.engine2 && window.menu && document.getElementById("menu")');
    await meanwhile(chrome);
    const steps = await chrome.evaluate<number>('window.old = true, history.length');
    for (const text of ['Settings', 'High', 'Load the page again']) await click(text);
    await until('!window.old && crossOriginIsolated && window.engine2 && window.menu');
    const now = await chrome.evaluate<any>(`({ href: location.href, steps: history.length, graphics: graphics.low, left: localStorage.getItem("left"), between: JSON.parse(localStorage.getItem("between")) })`);
    assert.equal(now.href, url + QUERY + HASH, 'the next page has the same address');
    assert.deepEqual([now.steps, now.graphics, now.left], [steps, false, 'full'], 'no step more in the history, High, and stored before the engine left');
    if (now.between) assert.equal(now.between[1], steps, 'the page between is no step in the history');
    return now.between as [boolean, number] | null;
  } finally {
    await chrome.close();
  }
}

test('our servers send the headers with every file but one', async () => {
  const site = await serve(dist);
  try {
    for (const name of ['', ...readdirSync(dist, { withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name), 'menu/village.webp', `${FRESH}?own=22`]) {
      const r = await fetch(site.url + name), alone = name.startsWith(FRESH);
      await r.arrayBuffer();
      assert.deepEqual([r.status, ...NAMES.map((n) => r.headers.get(n))], alone ? [200, null, null] : [200, 'same-origin', 'require-corp'], name);
    }
  } finally { site.close(); }
  assert.deepEqual(isolation(`/${FRESH}`), {});
  for (const path of ['/', '/index.html', `/data/${FRESH}`, `/${FRESH}/`, `/x/${FRESH}`]) assert.deepEqual(Object.keys(isolation(path)), NAMES, path);
});

test('the page between only goes to the page beside it', () => {
  const html = readFileSync(join(WEB, FRESH), 'utf8'), script = [.../<script>([^]*?)<\/script>/g[Symbol.matchAll](html)];
  assert.equal(script.length, 1);
  const lines = script[0]![1]!.split('\n').filter((l) => l && !l.startsWith('//'));
  assert.deepEqual(lines, [
    'let gone = false;',
    'const go = () => { if (!gone) location.replace("./" + location.search + location.hash); gone = true; };',
    'setTimeout(go, 300);',
    'addEventListener("DOMContentLoaded", async () => {',
    '  await document.querySelector("#loading img").decode().catch(() => {});',
    '  requestAnimationFrame(() => requestAnimationFrame(go));',
    '});',
  ]);
  for (const more of ['', '?https://elsewhere.example/', '?//elsewhere.example', '?x=1#//elsewhere.example', '#javascript:alert(1)']) {
    const from = new URL(`https://here.example/engine/${FRESH}${more}`), to = new URL(`./${from.search}${from.hash}`, from);
    assert.equal(to.origin + to.pathname, 'https://here.example/engine/', more);
  }
});

test('it is dark before anything of it is read, and goes on although its picture never comes', async () => {
  const html = readFileSync(join(WEB, FRESH), 'utf8');
  // Both pages: an iPhone showed white between them when only this one said so.
  const dark = '<meta charset="utf-8">\n<meta name="color-scheme" content="dark">\n<style>html { background: #0d1a26; }</style>\n';
  for (const text of [html, readFileSync(join(WEB, 'index.html'), 'utf8')]) assert.ok(text.includes(dark), 'dark in its first lines');
  // A server that never answers for the pictures.
  const server = createServer((ask, answer) => {
    const path = new URL(ask.url!, 'http://x').pathname;
    if (/\.webp$/.test(path)) return;
    answer.writeHead(200, { 'content-type': 'text/html' }).end(path === `/${FRESH}` ? html : '<title>next</title>');
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, chrome = await Chrome.start({ headed: false, width: 390, height: 844, flags: ['--disable-gpu'] });
  try {
    await chrome.goto(`${url}${FRESH}${QUERY}`).catch(() => {});
    const from = Date.now();
    while (await chrome.evaluate('document.title').catch(() => '') !== 'next') { assert.ok(Date.now() - from < 5000, 'it goes on'); await sleep(50); }
    assert.equal(await chrome.evaluate('location.href'), url + QUERY);
  } finally { await chrome.close(); server.closeAllConnections(); server.close(); }
});

// The service worker begins the picture that first.html names. If another page asked by another rule, both would come.
test('every page picks the upright start picture by the same rule', () => {
  const here = import.meta.dirname, rule = '(max-aspect-ratio: 62/100)';
  for (const file of ['../../web/index.html', '../../web/fresh.html', '../../web/menu.js', 'first.html']) {
    const lines = readFileSync(join(here, file), 'utf8').split('\n').filter((l) => /loading-tall|begin tall/.test(l));
    assert.ok(lines.length && lines.every((l) => l.includes(rule)), `${file}: ${lines.join('\n')}`);
  }
});

test('it looks like the loading picture', () => {
  const read = (name: string) => readFileSync(join(WEB, name), 'utf8'), lines = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean);
  const html = read(FRESH), style = [...html.matchAll(/<style>([^]*?)<\/style>/g)].at(-1)![1]!.replace(/\/\*[^]*?\*\//g, ''), known = new Set(lines(read('index.html')));
  const own = lines(style);
  assert.ok(own.length > 20);
  assert.deepEqual(own.filter((l) => !known.has(l)), [], 'every line of its style is one of the page\'s');
  // What the menu lays over the old page.
  const cover = /over\.innerHTML = `([^]*?)`;/.exec(read('menu.js'))![1]!, shown = /<div id="loading">([^]*)<\/div>\s*<\/body>/.exec(html)![1]!;
  assert.deepEqual(lines(shown), lines(cover));
});

test('an iPhone goes by it, on a server of ours', async () => {
  const site = await serve(dist);
  try { assert.equal((await changes(site.url, IPHONE))?.[0], false); } finally { site.close(); }
});

test('an iPhone goes by it online, and the service worker gives all others the headers', async () => {
  const site = await likeOnline();
  try {
    const between = await changes(site.url, IPHONE, async (chrome) => {
      const all = await chrome.evaluate<[string, number, ...(string | null)[]][]>(`Promise.all(${JSON.stringify(['menu.js', 'loading.js', 'worker.js', 'client_bg.wasm', 'menu.css', 'menu/village.webp', FRESH])}.map(async (name) => { const r = await fetch("./" + name); return [name, r.status, ...[...${JSON.stringify(NAMES)}, "x-fresh"].map((n) => r.headers.get(n))]; }))`);
      for (const [name, ...is] of all) assert.deepEqual(is, name === FRESH ? [200, null, null, '1'] : [200, 'same-origin', 'require-corp', null], name);
    });
    assert.equal(between?.[0], false, 'the page between has no shared memory');
  } finally { site.close(); }
});

test('without that file, or with the service worker of a release before, the page only loads again', async () => {
  const unknown = (text: string) => { const now = text.replace('FRESH = "fresh.html"', 'FRESH = "none"'); assert.notEqual(now, text); return now; };
  for (const opens of [() => likeOnline(FRESH), () => likeOnline('', unknown)]) {
    const site = await opens();
    try { assert.equal(await changes(site.url, IPHONE), null); } finally { site.close(); }
  }
});

test('an Android phone never asks for it', async () => {
  const site = await likeOnline();
  try {
    assert.equal(await changes(site.url, ANDROID), null);
    assert.ok(!site.asked.includes(FRESH));
  } finally { site.close(); }
});

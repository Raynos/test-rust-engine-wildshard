// PLAY and all below it stand still from the menu's first picture on, until one can fly and after. On a phone "Fly by itself" once came
// to where PLAY had just been, and whoever pressed PLAY got the tour. In Chromium and in Safari's engine, without a window and without
// the graphics card, with a stand-in for the engine:
//
//   PLAYWRIGHT=/path/to/playwright-core node --test tools/pages/steady.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { after, test } from 'node:test';

const WEB = join(import.meta.dirname, '../../web'), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pw = process.env.PLAYWRIGHT ? createRequire(import.meta.url)(process.env.PLAYWRIGHT) : null;
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
const KINDS = ['village', 'sky-reach', 'nalati', 'brasscap', 'pine-hollow', 'mossgate', 'signal-dunes', 'cratefall', 'driftwood'];
/** Two more a row: with as many kinds as cells in a row each column would be one kind. The village stands in the middle. */
const kindAt = (i: number): number => (i + 2 * Math.floor(i / 9) + 6) % KINDS.length;
/** The world's cells, as `online.ts` writes them into the page. */
const ZONES = JSON.stringify({ names: KINDS, sizes: KINDS.map(() => 1e6), cells: [...Array(81)].map((_, i) => kindAt(i).toString(36)).join('') });
/** The start of a world file with the same cells, for a page that nobody has written them into. */
function world() {
  const head = Buffer.alloc(384), names = Buffer.alloc(KINDS.length * 128), cells = Buffer.alloc(81 * 64);
  head.write('WSWORLD1');
  head.writeUInt32LE(192, 12);
  [['SHRD', 128, 384, KINDS.length], ['CELL', 64, 384 + names.length, 81]].forEach(([tag, ...rows], i) => {
    head.write(tag as string, 128 + i * 32);
    rows.forEach((n, k) => head.writeUInt32LE(n as number, 132 + i * 32 + k * 4));
  });
  KINDS.forEach((k, i) => names.write(k, i * 128 + 40));
  for (let i = 0; i < 81; i++) cells.writeUInt32LE(kindAt(i), i * 64);
  return Buffer.concat([head, names, cells]);
}
/** The engine: `ready()` lets one fly, and `comes()` says how far the world is. */
const ENGINE = `export default async () => {};
export const page_main = () => {
  let flies = false;
  window.engine2 = { state: () => (flies ? "running" : "loading"), canFly: () => flies, overlay() {}, stop() {}, mouseSpeed() {}, play: () => new Promise(() => {}), pose: async () => {}, push() {},
    place: () => ({ x: 10, y: 2, z: 20, cell: [0, 0], heading: 0, walking: false, riding: false, mount: 0, swims: 0, people: 1 }), progress: () => ({ cell: [0, 0], at: [10, 2, 20], way: 0 }), results: () => ({ view_to: { pose: [0, 0, 0, 0, 2, 0, 0, 0] } }) };
  window.comes = (now) => { const { progress } = window.loadingScreen; window.loadingScreen.progress = () => ({ ...progress(), ...(progress().ready ? {} : now) }); };
  window.ready = () => { flies = true; window.loadingScreen({ ready: "yes" }); };
};`;
/** In every picture of the page: where PLAY and all else in the list stands, and how. Whatever changed is kept. */
const WATCHES = `Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
window.stood = {}; window.looks = 0;
(function look() {
  requestAnimationFrame(look);
  if (document.getElementById('menu')?.dataset.mode !== 'title' || ![...document.styleSheets].some((s) => /menu\\.css/.test(s.href))) return;
  window.looks++;
  for (const e of document.querySelectorAll('#menu .play, #menu .come, #menu .item, #menu .zones, #menu .cards')) {
    const r = e.getBoundingClientRect(), at = [r.x, r.y, r.width, r.height].join(), name = e.classList.contains('item') ? e.querySelector('b').textContent : e.className.replace(' away', '');
    if (!r.width && !window.stood[name]) continue;
    const all = window.stood[name] ??= window.looks > 1 ? ['late'] : [], now = r.width ? at : 'gone';
    if (all.at(-1) !== now) all.push(now);
  }
})();`;

let holds: Promise<void> | null = null, fromFile = false;
const server = createServer(async (ask, answer) => {
  const file = new URL(ask.url!, 'http://x').pathname.replace(/^\/$/, '/index.html');
  answer.setHeader('cross-origin-opener-policy', 'same-origin').setHeader('cross-origin-embedder-policy', 'require-corp').setHeader('cache-control', 'no-store').setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  if (file === '/client.js') return void answer.setHeader('content-type', 'text/javascript').end(ENGINE);
  if (file === '/worker.js') return void answer.end('postMessage({ here: true });');
  if (file === '/data/world.wsworld' && fromFile) return void answer.end(world());
  if (file === '/client_bg.wasm' || file.startsWith('/data/')) return void answer.end();
  if (file === '/loading.js' || file === '/benchmark.js') await holds;             // the menu is there long before these
  try {
    const body = readFileSync(join(WEB, file));
    answer.end(file === '/index.html' && !fromFile ? String(body).replace('<head>', `<head><script type="application/json" id="zones">${ZONES}</script>`) : body);
  } catch { answer.writeHead(404).end(); }
});
after(() => server.close());

for (const engine of ['chromium', 'webkit']) for (const [width, height, how] of [[320, 480, 'phone'], [402, 654, 'phone'], [402, 699, 'phone'], [874, 402, 'phone'], [320, 480, 'phone, High'], [402, 654, 'phone, High'], [402, 699, 'phone, High'], [874, 402, 'phone, High'], [1280, 800, 'computer'], [402, 654, 'phone, zones from the file'], [1280, 800, 'computer, zones from the file']] as const) {
  test(`PLAY stands still: ${engine}, ${width} x ${height}, ${how}`, { skip: !pw }, async () => {
    if (!server.listening) await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
    const browser = await pw[engine].launch({ headless: true, ...(engine === 'chromium' ? { args: ['--mute-audio', '--disable-gpu'] } : {}) });
    try {
      const phone = how.startsWith('phone'), context = await browser.newContext({ viewport: { width, height }, ...(phone ? { deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: PHONE } : {}) });
      await context.addInitScript(WATCHES);
      const p = await context.newPage(), until = (what: string) => p.waitForFunction(what, null, { timeout: 15_000 });
      fromFile = how.endsWith('file');
      let go = () => {};
      holds = new Promise((r) => { go = r; });
      await p.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/${how === 'phone, High' ? '?low=0' : ''}`, { waitUntil: 'commit' });
      await until('window.looks > 5');
      const pressable = await p.evaluate(`[...document.querySelectorAll('#menu .item:not(:disabled)')].filter((e) => e.checkVisibility()).map((e) => e.querySelector('b').textContent).join()`);
      go();
      await until('window.comes && window.benchmark');
      const two = `document.querySelector('#menu .early').checkVisibility()`, seen: boolean[] = [];
      for (const now of [{ share: 0.05 }, { share: 0.12, near: 'The first view: 3 of 12 MB, about 20 s, and some words more than one line holds' }, { share: 0.31, early: true, left: 48 }]) {
        await p.evaluate(`window.comes(${JSON.stringify({ early: false, ready: false, got: now.share * 687e6, total: 687e6, left: null, ...now })})`);
        await sleep(400);
        seen.push(await p.evaluate(two));
      }
      await p.evaluate('window.ready()');
      await until(`'ready' in document.getElementById('menu').dataset`);
      await sleep(500);
      const stood: Record<string, string[]> = await p.evaluate('window.stood');
      assert.deepEqual(Object.entries(stood).filter(([, all]) => all.length !== 1), [], 'something moved');
      assert.deepEqual(Object.keys(stood).sort(), ['Benchmark', 'Controls', 'Fly by itself', 'Settings', 'cards', 'come', 'play', 'zones'], 'not all of it was there');
      assert.equal(pressable, 'Controls,Settings', 'what can be pressed before anything is here');
      assert.equal(await p.evaluate(`[...document.querySelectorAll('#menu .item')].filter((e) => e.disabled).length`), 0, 'what is still shut at the end');
      assert.equal(seen[2], !phone || how === 'phone, High', '"Fly early" is there, but on a phone in low graphics');
      assert.equal(await p.evaluate(`document.querySelectorAll('#menu .card').length`), 10, 'the cards');
      const top = await p.evaluate(`[document.querySelector('#menu .mark').getBoundingClientRect().bottom, document.querySelector('#menu .play').getBoundingClientRect().top]`);
      assert.ok(top[0] <= top[1], `PLAY at ${top[1]} lies on the title, which ends at ${top[0]}`);
    } finally { await browser.close(); }
  });
}

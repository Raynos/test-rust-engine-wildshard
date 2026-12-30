// What the menu says while the world gets ready. In 60.8 an iPhone with every file on its disk read "5% · 13 of 440 MB · ~5 min left" 11 s after
// the start, and was in after 43 s: only the beginning of each file counted, and the time was made from how fast those were read from the disk.
// In Chrome without a window and without a graphics card, with a stand-in for the engine.
//   node --test tools/pages/stored.test.ts
// With `PICTURES=folder` it leaves a picture of each case there.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
/** Twelve kinds of zone of 40 MB each. The start needs ten of them. Each has 18 shaders, but a phone asks only for 16 of all those. */
const NAMES = Array.from({ length: 12 }, (_, i) => `made-up-${i + 1}`), NEEDED = 10, SIZE = 40e6, FRONT = 3.25e6, ALL = NEEDED * SIZE, SHADERS = 18, ASKED = 16;
const LIST = `<script type="application/json" id="zones">${JSON.stringify({ names: NAMES, sizes: NAMES.map(() => SIZE) })}</script>`;
/** In place of the page's 30 s in which nothing gets further. */
const LONG = 1500, STANDS = 'SHARP_MS = 30_000';
/** Reports come here instead of to our collector. */
const HEARS = `<script>{ const was = fetch; window.fetch = (a, how) => String(a).includes("workers.dev") ? was("/report?" + String(a).split("?")[1], { method: "POST", body: how.body }) : was(a, how); }</script>`;
/** Notes the bar and the text ten times a second. */
const WATCHES = `
  window.seen = []; window.made = [];
  window.tells = (step, value, zone) => loadingScreen.port.postMessage({ step, value, zone });
  loadingScreen.jobs = (from) => made.slice(from);
  loadingScreen.counts = () => ({ frames: 9, lists: 1, width: 9, height: 9, making: 0, pages: window.pagesNow ?? 900, coming: 0, tiles: 9, failed: 0,
    shaders: made.length, compiling: +(made.length < shadersNow), waiting: Math.max(0, shadersNow - made.length - 1), warming: 0 });
  window.shadersNow = 0;
  window.says = () => document.querySelector("#menu .come span").textContent;
  setInterval(() => seen.push([loadingScreen.progress().share, says()]), 100);
  0`;

test('the menu says what the page waits for', async (t) => {
  const reports: { kind: string | null; text: string }[] = [];
  const server = createServer(async (ask, answer) => {
    const { pathname: path, searchParams } = new URL(ask.url!, 'http://x'), file = path === '/' ? '/index.html' : path;
    if (path === '/report') {
      let text = '';
      for await (const part of ask) text += part;
      reports.push({ kind: searchParams.get('kind'), text });
      return void answer.end('1');
    }
    answer.setHeader('cross-origin-opener-policy', 'same-origin').setHeader('cross-origin-embedder-policy', 'require-corp').setHeader('cache-control', 'no-store');
    answer.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file === '/client.js') return void answer.end('export default () => new Promise(() => {}); export const page_main = () => {};');
    try {
      const body = readFileSync(join(WEB, file));
      if (file === '/loading.js') assert.ok(String(body).includes(STANDS), 'the page has another word for how long it waits');
      answer.end(file === '/index.html' ? String(body).replace('<head>', `<head>${HEARS}`).replace('</head>', `${LIST}</head>`) : file === '/loading.js' ? String(body).replace(STANDS, `SHARP_MS = ${LONG}`) : body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: 402, height: 699, flags: ['--disable-gpu', '--mute-audio', `--user-agent=${PHONE}`] });
  const ask = <T>(what: string) => chrome.evaluate<T>(what);
  const tell = (step: string, value: unknown, zone = 0) => ask(`tells(${JSON.stringify(step)}, ${JSON.stringify(value)}, ${zone}), 0`);
  const text = () => ask<string>('says()');
  /** A headless window is 500 wide at least, a phone held upright 390. */
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  const picture = async (name: string) => {
    const [is, room, says] = await ask<[number, number, string]>('(() => { const s = document.querySelector("#menu .come span"); return [s.scrollWidth, s.clientWidth, s.textContent]; })()');
    assert.ok(is <= room, `${JSON.stringify(says)} is ${is} wide and has room for ${room}`); if (process.env.PICTURES) writeFileSync(join(process.env.PICTURES, `${name}.png`), await chrome.screenshot()); };
  const opens = async () => {
    await chrome.goto('about:blank');
    await chrome.goto(`http://demo.localhost:${(server.address() as AddressInfo).port}/?menu=1`);
    assert.ok(await chrome.waitFor('!!(window.loadingScreen?.port && document.querySelector("#menu .come span"))', 8_000), `the page did not open: ${await ask('JSON.stringify([location.href, !!window.loadingScreen?.port, !!window.menu, !!document.getElementById("menu"), document.querySelector("#menu .come")?.outerHTML, document.body?.innerText.slice(0, 300)])')}`);
    await ask(WATCHES);
    await tell('parts', true);
    await tell('kinds', NAMES);
    await tell('first', NAMES.map((_, i) => i).slice(0, NEEDED));
  };
  /** The zones from `from` up to `to` open, one in so many ms. */
  const zones = async (from: number, to: number, cached: boolean, ms: number) => {
    for (let i = from; i < to; i++) {
      await sleep(ms);
      await tell('fetched', { bytes: FRONT, size: SIZE, cached }, i);
      await tell('opened', { shaders: Array.from({ length: SHADERS }, (_, k) => `shader ${k}`) }, i);
      await ask(`shadersNow = ${ASKED}, 0`);
    }
    await sleep(300);
  };
  const rest = (missing: number, rate: number) => tell('rest', { missing, total: ALL, rate, zones: [], further: 0, stands: true });
  /** So many shaders, each of which takes so long. */
  const shaders = (n: number, ms: number) => ask(`new Promise((done) => { let left = ${n}; const next = () => { if (!left--) return done(0); made.push([made.length, ${ms}, true]); setTimeout(next, ${ms}); }; setTimeout(next, ${ms}); })`);
  const bar = async () => (await ask<[number, string][]>('seen')).map(([share]) => share);
  const neverBack = (all: number[]) => assert.ok(all.every((v, i) => !i || v >= all[i - 1]!), 'the bar went back');
  const biggest = (all: number[]) => Math.max(...all.map((v, i) => (i ? v - all[i - 1]! : 0)));
  try {
    await t.test('all is stored: no download and no time, but the zones that open, then the shaders', async () => {
      await opens();
      await zones(0, 4, true, 1300);
      await picture('all-stored');
      const now = await text(), { left, total } = await ask<{ left: number | null; total: number }>('(({ left, total }) => ({ left, total }))(loadingScreen.progress())');
      assert.equal(now, `Getting ready, 4 of ${NEEDED} zones`);
      assert.deepEqual([left, total], [null, 0]);
      await zones(4, NEEDED, true, 100);
      await rest(0, 0);
      await shaders(9, 50);
      await sleep(300);
      assert.equal(await text(), `Preparing the graphics, 9 of ${ASKED}`);
      const all = await ask<[number, string][]>('seen');
      assert.deepEqual(all.filter(([, said]) => /MB| left/.test(said)), [], 'something about a download was said');
      neverBack(all.map(([share]) => share));
    });
    await t.test('nothing is stored: what came over the line, and a time once the speed has stayed', async () => {
      await opens();
      await zones(0, 4, false, 1300);
      assert.equal(await text(), `Getting ready, 4 of ${NEEDED} zones, 13.0 MB downloaded`);
      await zones(4, NEEDED, false, 100);
      await rest(ALL - NEEDED * FRONT, 5e6);
      await sleep(300);
      assert.match(await text(), /^\d+% · 33 of 400 MB$/, 'no time before there is one');
      let missing = ALL - NEEDED * FRONT;
      for (let i = 0; i < 14; i++) { await rest(missing -= 2.5e6, 5e6); await sleep(500); }
      await picture('nothing-stored');
      const [, seconds] = (await text()).match(/^\d+% · 68 of 400 MB · ~(\d+) s left$/) ?? [];
      assert.ok(Number(seconds) > 60 && Number(seconds) < 72, await text());
      neverBack(await bar());
    });
    await t.test('half is stored: that counts as here at once, and the time is for the other half', async () => {
      await opens();
      await zones(0, 4, true, 1300);
      assert.equal(await text(), `Getting ready, 4 of ${NEEDED} zones`);
      await zones(4, NEEDED, true, 100);
      let missing = ALL / 2;
      for (let i = 0; i < 14; i++) { await rest(missing -= 2.5e6, 5e6); await sleep(500); }
      await picture('half-stored');
      const [, share, seconds] = (await text()).match(/^(\d+)% · 235 of 400 MB · ~(\d+) s left$/) ?? [];
      assert.ok(Number(share) >= 45 && Number(seconds) > 30 && Number(seconds) < 38, await text());
      neverBack(await bar());
    });
    for (const [name, ms, slow] of [['new to this browser', 600, true], ['known to it', 100, false]] as const) {
      await t.test(`only shaders are left, ${name}: they are counted, and the bar goes with the time`, async () => {
        await opens();
        await zones(0, NEEDED, true, 200);
        await rest(0, 0);
        const makes = shaders(ASKED, ms);
        await sleep(ASKED * ms / 2);
        await picture(`only-shaders-${slow ? 'new' : 'known'}`);
        assert.match(await text(), slow ? /^One-time setup of the graphics, \d+ of 16$/ : /^Preparing the graphics, \d+ of 16$/);
        const half = (await bar()).at(-1)!;
        await makes;
        await sleep(1500);
        const all = await bar();
        neverBack(all);
        assert.ok(biggest(all) < 0.12, `the bar leapt by ${biggest(all)}`);
        if (slow) assert.ok(half > 0.35 && half < 0.75, `the bar stood at ${half} with half of the shaders made`);
        assert.ok(all.at(-1)! > 0.8, `the bar stands at ${all.at(-1)} with all shaders made`);
        assert.equal(await ask('!!document.getElementById("loading")'), true, 'it went in before the picture stood');
        await ask('loadingScreen({ ready: true, sharp: true }), 0');
        await sleep(300);
        assert.equal(await ask('!document.getElementById("loading")'), true, 'all is here, and one is not in');
      });
    }
    const isIn = () => ask<boolean>('!document.getElementById("loading")');
    /** All is stored and open, and one could fly, but not all is sharp. */
    const nearly = async () => {
      await opens();
      await zones(0, NEEDED, true, 50);
      await rest(0, 0);
      await ask('loadingScreen({ ready: true }), 0');
    };
    await t.test('as long as shaders come it waits, however slow they are; once nothing comes it goes in and says what was missing', async () => {
      await nearly();
      await shaders(5, LONG * 0.7);
      assert.equal(await isIn(), false, `it went in after ${5 * LONG * 0.7} ms in which one shader after another came`);
      await sleep(LONG + 700);
      assert.equal(await isIn(), true, 'nothing comes any more, and it still waits');
      for (let i = 0; i < 40 && !reports.some((r) => r.kind === 'unfinished'); i++) await sleep(50);
      const told = reports.filter((r) => r.kind === 'unfinished');
      assert.equal(told.length, 1, `reports: ${reports.map((r) => r.kind).join(', ') || 'none'}`);
      assert.match(told[0]!.text, /Missing: 11 of 16 shaders, the word that all is sharp\n/);
    });
    await t.test('pages of shapes that come hold it as well, but not some that only come and go', async () => {
      await nearly();
      for (let i = 1; i < 6; i++) { await ask(`window.pagesNow = ${900 + i}, 0`); await sleep(LONG * 0.7); }
      assert.equal(await isIn(), false, 'it went in while pages came');
      for (let i = 0; i < 14; i++) { await ask(`window.pagesNow = ${i % 2 ? 905 : 890}, 0`); await sleep(LONG / 6); }
      assert.equal(await isIn(), true, 'the same pages come and go, and it waits for ever');
    });
    await t.test('a phone that slept has not stood still for all that time', async () => {
      await nearly();
      await shaders(5, 50);
      await ask(`(() => { const until = performance.now() + ${LONG * 2}; while (performance.now() < until); return 0; })()`);
      await sleep(100);
      assert.equal(await isIn(), false, 'it went in at once when it woke up');
    });
    await t.test('all is there: it goes in at once, and tells nobody', async () => {
      reports.length = 0;
      await nearly();
      await shaders(ASKED, 20);
      await ask('loadingScreen({ sharp: true }), 0');
      await sleep(300);
      assert.equal(await isIn(), true);
      assert.deepEqual(reports.map((r) => r.kind).filter((k) => k === 'unfinished'), []);
    });
  } finally { await chrome.close(); server.closeAllConnections(); server.close(); }
});

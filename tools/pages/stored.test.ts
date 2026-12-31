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
const LIST = `<script type="application/json" id="zones">${JSON.stringify({ names: NAMES, sizes: NAMES.map(() => SIZE), traits: 'home made-up-1\nzone made-up-11\ncalled The Far Field\nzone made-up-12\nview 0 0 0 0 0 0' })}</script>`;
/** All other files of such a release: 1 MB of tables inside each zone's file or beside it, 8 MB that every visit needs, and music, which nobody waits
 *  for. The 4 MB with which a page moves the residents by itself are in no number: this page has a people's server and never asks for them. */
const WEIGHTS = `<script type="application/json" id="weights">${JSON.stringify({ ...Object.fromEntries(NAMES.flatMap((n) => [[`data/${n}.wshard`, SIZE], [`data/${n}-123456789.tables`, 0.5e6]])), 'client_bg.wasm': 7e6, 'data/world-123456789.wsworld': 1e6, 'data/music-made-up-1.m4a': 10e6, 'folk.js': 0.1e6, 'life_bg.wasm': 2.9e6, 'data/world-123456789.ways': 0.5e6, 'data/lean_world-123456789.ways': 0.5e6 })}</script>`;
/** The same with a plainer file of the first zone, and one more of it that only iPhones take. */
const VERSIONS = WEIGHTS.replace('}</script>', `,${JSON.stringify({ 'data/lean_made-up-1.wshard': 30e6, 'data/lean_made-up-1-123456789.tables': 0.5e6, 'data/lean_world-123456789.wsworld': 1e6,
  'data/phone_made-up-1.wshard': 34e6, 'data/phone_made-up-1-123456789.tables': 0.5e6, 'data/phone_world-123456789.wsworld': 1e6 }).slice(1)}</script>`);
/** In place of the page's 30 s in which nothing gets further. */
const LONG = 1500, STANDS = 'SHARP_MS = 30_000';
/** Reports come here instead of to our collector. */
const HEARS = `<script>{ const was = fetch; window.fetch = (a, how) => String(a).includes("workers.dev") ? was("/report?" + String(a).split("?")[1], { method: "POST", body: how.body }) : was(a, how); }</script>`;
/** Notes the bar and the text ten times a second. */
const WATCHES = `
  window.seen = []; window.made = [];
  window.tells = (step, value, zone) => loadingScreen.port.postMessage({ step, value, zone });
  loadingScreen.jobs = (from) => made.slice(from);
  loadingScreen.counts = () => ({ frames: 9, lists: 1, width: 9, height: 9, making: 0, pages: window.pagesNow ?? 900, coming: window.comingNow ?? 0, tiles: 9, failed: 0,
    shaders: made.length, compiling: +(made.length < shadersNow), waiting: Math.max(0, shadersNow - made.length - 1), warming: 0 });
  window.shadersNow = 0;
  window.says = () => document.querySelector("#menu .come span").textContent;
  window.wide = [];
  setInterval(() => {
    const s = document.querySelector("#menu .come span");
    seen.push([loadingScreen.progress().share, says()]);
    if (s.scrollWidth > s.clientWidth && !wide.includes(says())) wide.push(says());
  }, 100);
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
      answer.end(file === '/index.html' ? String(body).replace('<head>', `<head>${HEARS}`).replace('</head>', `${LIST}${searchParams.has('weighed') ? WEIGHTS : searchParams.has('versions') ? VERSIONS : ''}</head>`) : file === '/loading.js' ? String(body).replace(STANDS, `SHARP_MS = ${LONG}`) : body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: 402, height: 699, flags: ['--disable-gpu', '--mute-audio', `--user-agent=${PHONE}`] });
  const ask = <T>(what: string) => chrome.evaluate<T>(what);
  const tell = (step: string, value: unknown, zone = 0) => ask(`tells(${JSON.stringify(step)}, ${JSON.stringify(value)}, ${zone}), 0`);
  const text = () => ask<string>('says()');
  /** A headless window is 500 wide at least, a phone held upright 390. */
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  const picture = async (name: string) => {
    const [is, room, says] = await ask<[number, number, string]>('(() => { const s = document.querySelector("#menu .come span"); return [s.scrollWidth, s.clientWidth, s.textContent]; })()');
    assert.ok(is <= room, `${JSON.stringify(says)} is ${is} wide and has room for ${room}`); if (process.env.PICTURES) writeFileSync(join(process.env.PICTURES, `${name}.png`), await chrome.screenshot()); };
  const opens = async (more = '') => {
    await chrome.goto('about:blank');
    await chrome.goto(`http://demo.localhost:${(server.address() as AddressInfo).port}/?menu=1${more}`);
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
  /** What stands on the screen behind the menu, which a page without a menu shows. */
  const says = (name: string) => ask<string>(`document.querySelector('#loading [data-el=${name}]').textContent`);
  /** A world of nine kinds, as online, and all of them open. */
  const nine = async () => {
    await chrome.goto('about:blank');
    await chrome.goto(`http://demo.localhost:${(server.address() as AddressInfo).port}/?menu=1`);
    assert.ok(await chrome.waitFor('!!(window.loadingScreen?.port && document.querySelector("#menu .come span"))', 8_000));
    await ask(WATCHES);
    await tell('parts', true);
    await tell('kinds', NAMES.slice(0, 9));
    await tell('first', Array.from({ length: 9 }, (_, i) => i));
    for (let i = 0; i < 9; i++) await tell('fetched', { bytes: 1e6, size: 47e6, cached: false }, i).then(() => tell('opened', { shaders: ['one'] }, i));
  };
  const bar = async () => (await ask<[number, string][]>('seen')).map(([share]) => share);
  /** All that was said has room on a phone held upright, 390 wide. */
  const fits = async () => assert.deepEqual(await ask<string[]>('wide'), [], 'cut off on a phone held upright');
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
      assert.equal(await text(), `Setting up the graphics, 9 of ${ASKED}`);
      const all = await ask<[number, string][]>('seen');
      assert.deepEqual(all.filter(([, said]) => /MB| left/.test(said)), [], 'something about a download was said');
      neverBack(all.map(([share]) => share));
    });
    await t.test('nothing is stored: what came over the line, and a time once the speed has stayed', async () => {
      await opens();
      await zones(0, 4, false, 1300);
      assert.equal(await text(), `Getting ready, 4 of ${NEEDED} zones, 13.0 MB`);
      await zones(4, NEEDED, false, 100);
      await rest(ALL - NEEDED * FRONT, 5e6);
      await sleep(300);
      assert.match(await text(), /^\d+% · 33 of 400 MB$/, 'no time before there is one');
      await fits();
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
    // 61.2 said 425 MB, and 527 had come before one was in: the fronts and tables of the zones, the far ones, the page and the engine were in no number.
    await t.test('the number has all that is needed to play in it, and the rest of the world stands beside it', async () => {
      await opens('&weighed=1');
      await zones(0, NAMES.length, false, 20);
      /** Of each zone 1 MB is its front. A near one lacks 20 of its 39 other MB, and half a MB of it came twice. Of a far one 2 MB are needed. */
      const near = [39e6, 20e6, 19e6, 39e6, 21e6], far = [2e6, 1e6, 1e6, 39e6, 0];
      const visits = (last: number[]) => tell('rest', { missing: 20e6 * NEEDED, total: 39e6 * NEEDED, rate: 5e6, zones: NAMES.flatMap((_, i) => (i < NEEDED ? [20e6, 39e6] : [0, 0])), further: 1e6, stands: true, visit: [...Array(NEEDED).fill(near).flat(), ...far, ...last] });
      await visits([0, 0, 0, 0, 0]);
      await sleep(300);
      assert.equal(await says('bytes'), '224 of 425+ MB', 'one zone has only opened and said nothing yet');
      await visits(far);
      await sleep(300);
      assert.equal(await says('bytes'), '223 of 425 MB');
      assert.match(await text(), /^\d+% · 223 of 425 MB/, 'the menu says the same');
      assert.equal(await says('whole'), 'The whole world is 504 MB. 218 MB of it are on this phone. 86.0 MB come only when you go there.');
      assert.equal(await ask('document.querySelector("#loading .away p").textContent'), 'The Far Field 38.0\u00a0MB, Made Up 12 38.0\u00a0MB, People, voices, music 10.0\u00a0MB.');
      await picture('all-of-it');
    });
    await t.test('a zone with a file for iPhones only: that one counts, and what the engine says goes before the guess', async () => {
      await opens('&versions=1');
      const whole = async (row?: string) => {
        if (row !== undefined) await ask(`loadingScreen({ plainer: ${JSON.stringify(row)} }), 0`);
        await sleep(1200);
        return Number(/^The whole world is (\d+) MB/.exec(await says('whole'))?.[1]);
      };
      await zones(0, NAMES.length, false, 20);
      // 504 MB with the file for everybody, which has 40 MB.
      assert.deepEqual([await whole(), await whole('lean_'), await whole(''), await whole('phone_,lean_')], [498, 494, 504, 498]);
    });
    // 61 in Safari's engine, 200 Mbit/s: at 10.8 s 115.2 of 425 MB were here, 20 MB/s came, five of nine zones had nothing for 4 s and more, and it read
    // "Time left –" and "All in place, 9 loading".
    await t.test('the line gets faster and some zones are quiet: there is a time, it goes down without a leap, and the words are true', async () => {
      const MB = [23.3, 64.5, 66.1, 43.6, 48, 26.9, 43.7, 39.9, 69.2], here = [10.9, 16.6, 1, 2, 3, 1, 3.7, 2, 4], comes = [2, 3, 4, 5], of = 425e6;
      await nine();
      await ask('shadersNow = 9, 0');
      await shaders(9, 10);
      /** All bytes that came, and how fast. Only four zones get any. */
      let came = 44.2e6;
      const sends = (rate: number) => tell('rest', { missing: of - came, total: of, rate, zones: MB.flatMap((m, i) => [(m - here[i]!) * 1e6, m * 1e6]), further: 0, stands: true });
      const lefts: [at: number, seconds: number | null][] = [], began = Date.now(), STEP = 250;
      const runs = async (seconds: number, rate: (at: number) => number) => {
        for (let i = 0; i < seconds * 1000 / STEP; i++) {
          const now = rate((Date.now() - began) / 1000), bytes = now * STEP / 1000;
          came += bytes;
          for (const z of comes) here[z]! += bytes / 4e6;
          await sends(now);
          await sleep(STEP);
          const said = await says('left');
          lefts.push([(Date.now() - began) / 1000, said === '–' ? null : Number(/^about (\d+) s$/.exec(said)?.[1])]);
        }
      };
      // From 3 to 20 MB/s in 7 s.
      const faster = (at: number) => Math.min(20e6, 3e6 + at * 2.5e6);
      await runs(9, faster);
      await picture('faster');
      const told = JSON.stringify(lefts), missing = (of - came) / 20e6, now = lefts.at(-1)![1];
      assert.ok(now !== null && now > missing * 0.8 && now < missing * 1.6, `${missing.toFixed(0)} s are left, and it says ${now}: ${told}`);
      assert.ok(lefts.some(([at, s]) => at < 7.5 && s !== null) && lefts.every(([at, s]) => at > 3.5 || s === null), `a time once it no longer gets much faster, and none before 4 s: ${told}`);
      const leaps = lefts.filter(([, s], i) => i && s !== null && lefts[i - 1]![1] !== null && (s > lefts[i - 1]![1]! + 1 || s < lefts[i - 1]![1]! * 0.85 - 1));
      assert.deepEqual(leaps, [], `it leaps: ${told}`);
      assert.equal(await says('now'), '9 of 9 zones loading');
      assert.match(await text(), /^\d+% · \d+ of 425 MB · ~\d+ s left$/);
      // Nothing comes any more: no time. It comes again: a time, once that has lasted.
      await sleep(5600);
      assert.equal(await says('left'), '–', 'the line broke off, and there is still a time');
      lefts.length = 0;
      await runs(6, () => 20e6);
      assert.ok(lefts.slice(-3).every(([, s]) => s !== null), `it comes again, and there is no time: ${JSON.stringify(lefts)}`);
      neverBack(await bar());
    });
    // 61 in Safari's engine on a Mac: at 11.8 s 48 of 91 shaders were made, 3.6 a second, and 96 of 425 MB were here, 14 a second. The files took longer.
    await t.test('shaders and files at once: the words are for whichever takes longer', async () => {
      await nine();
      const of = 425e6; let here = 60e6;
      const sends = (bytes: number, rate: number) => tell('rest', { missing: of - (here = bytes), total: of, rate, zones: Array.from({ length: 9 }, () => [(of - bytes) / 9, 47e6]).flat(), further: 0, stands: true });
      await ask('shadersNow = 91, 0');
      await sends(here, 14e6);
      await shaders(36, 5);
      const some = shaders(14, 280), files: string[] = [];
      for (let i = 0; i < 14; i++) { await sends(here + 3.5e6, 14e6); await sleep(250); files.push(await says('now')); }
      await some;
      assert.deepEqual([...new Set(files.slice(4))], ['9 of 9 zones loading'], 'the files are what it waits for');
      assert.match(await text(), /^\d+% · \d+ of 425 MB/);
      // Now the files are nearly here, and each of the 41 shaders takes 0.8 s.
      const slow = shaders(6, 800), words: string[] = [];
      here = 380e6;
      for (let i = 0; i < 19; i++) { await sends(here + 1e6, 4e6); await sleep(250); words.push(`${await says('now')} | ${await says('left')}`); }
      await slow;
      await picture('shaders-longer');
      for (const w of words.slice(-6)) assert.match(w, /^Setting up the graphics, \d+ of 91 \| –$/, `files still come, and the shaders are what it waits for: ${JSON.stringify(words)}`);
      assert.match(await text(), /^Setting up the graphics, \d+ of 91$/);
      neverBack(await bar());
    });
    // The iPhone's 40 s after an update.
    await t.test('all is stored and all shaders are new: their words from the first ones on, also while the last zone opens, until all are made', async () => {
      await opens();
      await zones(0, NEEDED - 1, true, 60);
      const makes = shaders(ASKED, 700);
      await sleep(3000);
      assert.match(await text(), /^Setting up the graphics, [1-9] of 16$/, 'one zone is still to open, and the shaders take far longer');
      await zones(NEEDED - 1, NEEDED, true, 10);
      await rest(0, 0);
      const from = await ask<number>('seen.length');
      await picture('all-new');
      await sleep(5000);
      const said = (await ask<[number, string][]>('seen')).slice(from).map(([, s]) => s);
      assert.deepEqual(said.filter((s) => !/^Setting up the graphics, \d+ of 16$/.test(s)), [], 'something else was said meanwhile');
      await makes;
      neverBack(await bar());
    });
    // 61 on an iPhone 13 in a private tab: 97% for 7 s, with all shaders made. What was still to come was the first view's detail.
    await t.test('nothing can be kept and all shaders are made: it counts what the first view still lacks', async () => {
      await opens();
      await ask('window.comingNow = 5672, 0');
      await zones(0, NEEDED, false, 60);
      await rest(0, 0).then(() => tell('rest', { missing: 0, total: 0, rate: 0, zones: [], further: 0, stands: true }));
      await shaders(ASKED, 20);
      await ask('loadingScreen({ ready: true }), 0');
      await sleep(300);
      assert.equal(await text(), 'Sharpening the view, 5,672 parts to come');
      await picture('sharpening');
      await ask('window.comingNow = 38, window.pagesNow = 1200, 0');
      await sleep(300);
      assert.equal(await text(), 'Sharpening the view, 38 parts to come');
      await ask('window.comingNow = 0, 0');
      await sleep(300);
      assert.match(await text(), /^Getting ready, \d+%$/);
      await fits();
      neverBack(await bar());
    });
    // Without a disk nothing is loaded ahead, so "once everything is here" was not true there. It is so in a private tab, on a full disk, and where
    // another tab holds the store.
    await t.test('where nothing can be stored the button says that the world loads as one plays, and nowhere else', async () => {
      const button = () => ask<string>('document.querySelector("#menu .play small").textContent'), LINE = "Can't save here: the world loads as you play", state = (is: string) => ask(`window.engine2 = { ...window.engine2, state: () => ${JSON.stringify(is)}, canFly: () => true, overlay() {}, stop() {}, play: async () => {}, pose: async () => {} }, 0`);
      for (const saves of [true, false]) {
        await opens();
        assert.equal(await button(), 'Starts once everything is here');
        if (!saves) await tell('not_kept', 'the disk is full');
        await zones(0, NEEDED, false, 50);
        await tell('rest', { missing: 0, total: saves ? ALL : 0, rate: 0, zones: [], further: 0, stands: true });
        await sleep(400);
        assert.equal(await button(), saves ? 'Starts once everything is here' : LINE);
        const [is, room] = await ask<[number, number]>('(() => { const s = document.querySelector("#menu .play small"), r = document.createRange(); r.selectNodeContents(s); const p = s.closest(".play"), css = getComputedStyle(p); return [r.getBoundingClientRect().width, p.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight), r.getClientRects().length]; })()');
        assert.ok(is <= room, `it is ${is} wide and has room for ${room}`);
        await picture(saves ? 'saves' : 'saves-nothing');
        await state('running');
        await shaders(ASKED, 10);
        await ask('loadingScreen({ ready: true }), loadingScreen({ sharp: true }), 0');
        assert.ok(await chrome.waitFor('document.querySelector("#menu").hasAttribute("data-ready")', 5000), `it isn't ready: ${await text()}`);
        assert.equal(await text(), saves ? 'Ready to fly' : 'Ready to fly. The world loads as you play.');
        await sleep(300);
        await fits();
      }
    });
    // An uneven line never keeps one speed.
    await t.test('a line that goes up and down has a time after 8 s at the latest', async () => {
      await opens();
      await zones(0, NEEDED, false, 50);
      let missing = ALL - NEEDED * FRONT;
      for (let i = 0; i < 18; i++) { const rate = i % 4 < 2 ? 2e6 : 9e6; await rest(missing -= rate / 2, rate); await sleep(500); }
      assert.match(await text(), / · ~\d+ (s|min) left$/);
    });
    for (const [name, ms, slow] of [['new to this browser', 600, true], ['known to it', 100, false]] as const) {
      await t.test(`only shaders are left, ${name}: they are counted, and the bar goes with the time`, async () => {
        await opens();
        await zones(0, NEEDED, true, 200);
        await rest(0, 0);
        const makes = shaders(ASKED, ms);
        await sleep(ASKED * ms / 2);
        await picture(`only-shaders-${slow ? 'new' : 'known'}`);
        assert.match(await text(), /^Setting up the graphics, \d+ of 16$/);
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

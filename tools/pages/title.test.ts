// The title, the tour and the way back from the benchmark put the camera elsewhere behind a still picture. The engine's first pictures of another place are
// the heaviest, so for 0.7 s it draws none, as on the way over the map. Nobody may ever see the old place where the new one should be, nothing may
// wait for pages that don't come, and no still picture may stay more than those 0.7 s longer. In Chrome without a window and without a graphics
// card, with a stand-in for the engine that draws, counts and keeps its picture as the real one does.
//   node --test tools/pages/title.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { lettersOf } from './online.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
/** In place of the page's 10 s with ground to stand on. `COVERED`: the page's own. */
const MOST = 3000, COVERED = 700;
/** Each kind of zone stands once, 20 cells or more from the others. */
const KINDS = 4, SIDE = 81, WORLD = JSON.stringify({ names: [...Array(KINDS)].map((_, i) => `land-${i}`), sizes: Array(KINDS).fill(1e6),
  cells: lettersOf([...Array(SIDE * SIDE)].map((_, i) => [[40, 40], [60, 40], [40, 60], [20, 40]].findIndex(([x, z]) => i === z! * SIDE + x!))), traits: `world 1\nhome land-0\n${[...Array(KINDS)].map((_, i) => `zone land-${i}\ntraits 1\n`).join('')}` });
/** `trial.near`: so long after a jump the street there stands. `trial.hasty`: the engine says so without having drawn it. In `log` stands what is
 *  on the canvas at each moment in which somebody gets to see it again. */
const ENGINE = `export default async () => {}; export const page_main = () => {
  const far = (a, b) => Math.hypot((a[1] - b[1]) * 562.5 + a[3] - b[3], (a[2] - b[2]) * 562.5 + a[5] - b[5]) > 100;
  let at = [0, 0, 0, 10, 2, 20, 0, 0], done = null, good = 0, over = 0, since = 0, elsewhere = false;
  const trial = window.trial = { near: 100, hasty: false, frames: 9, canvas: at, heavy: 0, posed: 0, longest: 0, log: [], over: () => over, is: () => at, far };
  setInterval(() => {
    const stands = performance.now() - since > trial.near;
    if (stands && trial.hasty && done) { done(); done = null; }
    if (over === 2) return;
    trial.frames++;
    if (elsewhere && trial.posed && performance.now() - since < 600) trial.heavy++;
    trial.canvas = at;
    good = stands ? good + 1 : 0;
    if (good >= 12 && done) { done(); done = null; }
  }, 16);
  window.engine2 = { line: null, state: () => "running", canFly: () => true, overlay() {}, stop() {}, mouseSpeed() {}, stands: () => 0, leave: async () => {}, play: () => new Promise(() => {}),
    unseen(is, keeps) { over = is && keeps ? 2 : is ? 1 : 0; },
    pose: (to) => { elsewhere = far(at, to); if (elsewhere) since = performance.now(); at = [...to]; good = 0; trial.posed++; return new Promise((is) => { done = is; }); },
    place: () => ({ cell: at.slice(1, 3), kind: "land-0", x: at[3], y: at[4], z: at[5], heading: 0, pitch: 0, walking: false, eye: at.slice(3, 6), people: 1 }),
    progress: () => ({ cell: at.slice(1, 3), at: at.slice(3, 6), way: 0, rides: false, heading: 0, frames: trial.frames }), says: () => "running", results: () => ({ view_to: { pose: [...at] } }) };
  // The still picture: from the moment it lies there to the one in which the canvas is seen again.
  const menu = document.getElementById("menu"), isUp = () => !menu.hidden && !menu.classList.contains("live");
  let was = isUp(), up = performance.now();
  new MutationObserver(() => {
    if (isUp() === was) return;
    was = !was;
    if (was) return void (up = performance.now());
    trial.longest = performance.now() - up;
    trial.log.push(far(trial.canvas, at) ? "the old place" : "the new place");
  }).observe(menu, { attributes: true, attributeFilter: ["class", "hidden"] });
  setTimeout(() => window.loadingScreen?.({ ready: "yes", sharp: true }), 0);
};`;

type Ask = <T>(what: string) => Promise<T>;
/** `late`: a still picture that the net brings only after 3 s. */
async function page(phone: boolean, what: (tools: { ask: Ask; until: (what: string, why: string) => Promise<void> }) => Promise<void>, late = '') {
  const server = createServer(async (ask, answer) => {
    const url = new URL(ask.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
    answer.setHeader('cross-origin-opener-policy', 'same-origin').setHeader('cross-origin-embedder-policy', 'require-corp').setHeader('cache-control', 'no-store');
    answer.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file === '/client.js') return void answer.setHeader('content-type', 'text/javascript').end(ENGINE);
    if (file === '/worker.js') return void answer.end('postMessage({ here: true });');
    if (file === '/client_bg.wasm') return void answer.end();
    if (file === late) await sleep(3000);
    try {
      const body = readFileSync(join(WEB, file.startsWith('/menu/land-') ? '/loading.webp' : file));
      if (file === '/index.html') answer.end(String(body).replace('</head>', `<script type="application/json" id="zones">${WORLD}</script></head>`));
      else if (file === '/menu.js') answer.end(String(body).replace('TRIP_MOST_MS = 10_000', `TRIP_MOST_MS = ${MOST}`));
      else answer.end(body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: phone ? 390 : 1200, height: phone ? 844 : 800, flags: ['--disable-gpu', ...(phone ? [`--user-agent=${IPHONE}`] : [])] });
  const ask = <T>(it: string) => chrome.evaluate<T>(it);
  const until = async (it: string, why: string) => { for (const end = Date.now() + 15_000; !(await ask<boolean>(`!!(${it})`).catch(() => false)); await sleep(20)) if (Date.now() > end) assert.fail(why); };
  try {
    await chrome.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/?menu=1`);
    await until('window.engine2 && window.benchmark && window.menu?.mode() === "title" && window.loadingScreen?.port', 'the page did not open');
    await ask('loadingScreen.port.postMessage({ step: "rest", value: { missing: 0, further: 0, stands: true, total: 3e8, rate: 0, zones: [] } }); 1');
    await until('document.getElementById("menu").classList.contains("live")', 'the title does not show the engine');
    await what({ ask, until });
  } finally { await chrome.close(); server.closeAllConnections(); server.close(); }
}
/** Everything from the start again, before each way. */
const FRESH = 'trial.log.length = 0, trial.heavy = 0, trial.posed = 0, trial.longest = 0';
const card = (i: number) => `document.querySelector('#menu .card[data-kind="land-${i}"]').click()`;
const PLAY = 'document.querySelector("#menu .play").click()';

for (const phone of [false, true]) test(`behind the still picture, ${phone ? 'phone' : 'computer'}`, async (t) => {
  let longest = 0;
  // Near pages first, then the clock first, then a street that never stands. The first also with an engine that answers before it has drawn.
  const ORDERS = [['near pages first', 100, false], ['near pages first, and the answer before the picture', 100, true], ['the clock first', 1500, false], ['neither', 1e9, false]] as const;
  /** Seen again: of the new place there is a picture, no heavy one was drawn, and it took no longer than today and the 0.7 s. */
  const goodVisit = async (ask: Ask, near: number, before: number, why: string, hasty = false) => {
    const log = await ask<string[]>('trial.log'), up = await ask<number>('trial.longest'), today = before + Math.min(near + 12 * 16, MOST);
    assert.ok(log.length > 0 && log.every((what) => what === 'the new place'), `${why}: ${log.join(', ') || 'nobody sees anything'}`);
    // Who hears too soon that all stands sees what there is.
    if (!hasty) assert.equal(await ask('trial.heavy'), 0, `${why}: heavy pictures`);
    assert.equal(await ask('trial.over()'), 0, `${why}: the engine still thinks that nobody looks`);
    // Chrome here has no card, and four of them may run beside each other.
    assert.ok(up < today + COVERED + 500, `${why}: the still picture lay there for ${Math.round(up)} ms, today ${today}`);
    longest = Math.max(longest, up - today);
  };
  await page(phone, async ({ ask, until }) => {
    let next = 0;
    for (const [name, near, hasty] of ORDERS) {
      await t.test(`title, ${name}`, async () => {
        await ask(`${FRESH}, trial.near = ${near}, trial.hasty = ${hasty}, ${card((next = next % 3 + 1))}, 1`);
        await until('trial.posed && trial.log.length', 'the card never shows its place');
        await goodVisit(ask, near, 450, name, hasty);
      });
    }
    await t.test('two cards quickly, one after the other, and a second while the first is under way', async () => {
      for (const between of [0, 60, 300, 600, 900]) {
        await ask(`${FRESH}, trial.near = 1200, trial.hasty = false, ${card(1)}, 1`);
        if (between) await sleep(between);
        await ask(`${card(2)}, 1`);
        await until('trial.log.length', `${between} ms: the second never shows its place`);
        assert.equal(await ask('trial.is()[1] === 0 && trial.is()[2] === 20'), true, 'it is the second');
        await goodVisit(ask, 1200, 450 + 450 + between, `${between} ms between them`);
        await until(`(window.last ??= trial.frames) && trial.frames > last + 5`, 'the engine stands still');
        await ask('delete window.last');
      }
    });
    await t.test('the same card twice quickly', async () => {
      for (const between of [0, 60, 300, 600, 900]) {
        await ask(`${FRESH}, trial.near = 1200, trial.hasty = false, ${card(3)}, 1`);
        if (between) await sleep(between);
        await ask(`${card(3)}, 1`);
        await until('trial.log.length', `${between} ms: nobody sees it`);
        await goodVisit(ask, 1200, 450, `${between} ms between them`);
        assert.equal(await ask('trial.posed'), 1, `${between} ms: the camera goes there once`);
        await ask(`${FRESH}, trial.near = 0, ${card(1)}, 1`);
        await until('trial.log.length', 'another one in between');
      }
    });
    await t.test('the place one is in already: nothing new comes, and nothing waits', async () => {
      await ask(`${FRESH}, trial.near = 0, ${card(2)}, 1`);
      await until('trial.log.length', 'the first');
      // The title has swung the camera a few metres aside meanwhile.
      await ask(`${FRESH}, ${card(0)}, ${card(2)}, 1`);
      await until('trial.log.length', 'the same again');
      assert.ok(await ask<number>('trial.longest') < 450 + 12 * 16 + 500, `${await ask('trial.longest')} ms`);
      assert.equal(await ask('trial.over()'), 0);
    });
    let before = 1;
    for (const [name, near, hasty] of ORDERS) {
      await t.test(`back from the benchmark, ${name}`, async () => {
        // It ends far away, and what lies over the canvas then is only its report.
        await ask(`window.benchmark.start = async () => { await engine2.pose([0, 9, 9, 0, 5, 0, 0, 0]); return { title: "t", verdict: "v", good: true, rows: [], text: "" }; }, 1`);
        await ask(`${FRESH}, trial.near = 0, trial.hasty = false, ${card((before = 5 - Math.max(before, 2)))}, 1`);
        await until('trial.log.length', 'the title before it');
        await ask(`[...document.querySelectorAll("#menu button")].find((b) => /benchmark/i.test(b.textContent)).click(), 1`);
        await until('document.getElementById("menu-report")', 'no report');
        await ask(`${FRESH}, trial.near = ${near}, trial.hasty = ${hasty}, window.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape" })), 1`);
        // First where one was before, and then the title's own view of its zone, which is near there.
        await until('menu.mode() === "title" && trial.posed === 2 && trial.log.length', 'the title does not come back');
        assert.deepEqual(await ask('[...new Set(trial.log)]'), ['the new place'], name);
        if (!hasty) assert.equal(await ask('trial.heavy'), 0, `${name}: heavy pictures`);
        await until('trial.over() === 0', 'the engine still thinks that nobody looks');
      });
    }
  });
  await t.test('a second card whose picture comes late does not hold the engine at the first', () => page(phone, async ({ ask, until }) => {
    await ask(`${FRESH}, trial.near = 1200, ${card(1)}, 1`);
    await until('trial.over() === 2', 'the first is not under way');
    await ask(`${card(2)}, 1`);
    await sleep(COVERED + 400);
    assert.equal(await ask('trial.over()'), 1, 'it draws again, behind the still picture');
    await until('trial.log.length', 'the second never shows its place');
    assert.equal(await ask('trial.is()[1] === 0 && trial.is()[2] === 20'), true, 'it is the second');
    assert.deepEqual(await ask('[...new Set(trial.log)]'), ['the new place']);
  }, '/menu/land-2-wide.webp'));
  // PLAY and the tour leave the title for good, so each has a page of its own.
  await t.test('PLAY while the card is under way', async () => {
    for (const after of [0, 200, 500, 800, 1100]) await page(phone, async ({ ask, until }) => {
      await ask(`${FRESH}, trial.near = 1200, ${card(3)}, 1`);
      await sleep(after);
      await ask(`${PLAY}, 1`);
      await until('menu.mode() === "flying"', `${after} ms: nobody arrives`);
      assert.deepEqual(await ask('[...new Set(trial.log)]'), ['the new place'], `${after} ms`);
      assert.equal(await ask('trial.over()'), 0);
      assert.equal(await ask('trial.is()[1] === -20 && trial.is()[2] === 0'), true, 'it is that card');
    });
  });
  for (const [name, near, hasty] of ORDERS) await t.test(`tour, ${name}`, () => page(phone, async ({ ask, until }) => {
    await ask(`${FRESH}, trial.near = 0, ${card(2)}, 1`);
    await until('trial.log.length', 'the title before it');
    // The tour begins at home, and that is far from here.
    await ask(`${FRESH}, trial.near = ${near}, trial.hasty = ${hasty}, [...document.querySelectorAll("#menu button")].find((b) => /by itself/i.test(b.textContent)).click(), 1`);
    await until('menu.mode() === "touring"', 'no tour');
    await goodVisit(ask, near, 450, name, hasty);
  }));
  t.diagnostic(`the still picture stays ${Math.round(longest)} ms longer at most, reckoned from what the engine needs`);
});

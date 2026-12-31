// A world with more kinds of zone than the menu has room for: the page knows all of them at once, each has a card that a finger and the arrow keys
// come to, and the tour flies over each that this machine carries. And where "Play with others" leads. In Chrome without a window and without a
// graphics card, with a stand-in for the engine.
//   node --test tools/pages/cards.test.ts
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
const ENGINE = `export default async () => {}; export const page_main = () => { window.engine2 = { state: () => "running", canFly: () => true, overlay() {}, stop() {}, play: async () => {}, pose: async () => {},
  progress: () => ({ cell: [0, 0], at: [0, 9, 0], heading: 0, frames: performance.now(), way: 0 }), results: () => JSON.stringify({ pools: "iphone" }) }; };`;
/** So many kinds, one after another in 81 cells. The third is too much for a phone. */
function world(kinds: number): string {
  const names = [...Array(kinds)].map((_, i) => `land-${i}`);
  return JSON.stringify({ names, sizes: names.map(() => 1e6), cells: lettersOf([...Array(81)].map((_, i) => (i + kinds - 40 % kinds) % kinds)), traits: `world 1\nhome land-0\n${names.map((n, i) => `zone ${n}\ntraits 1\n${i === 2 ? 'phones none\n' : ''}`).join('')}` });
}

async function page(kinds: number, more: { browser?: string; width: number; height: number; head?: string }, what: (chrome: Chrome, until: (expression: string) => Promise<void>, asked: string[]) => Promise<void>) {
  const asked: string[] = [], server = createServer((ask, answer) => {
    const url = new URL(ask.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
    asked.push(file);
    answer.setHeader('cross-origin-opener-policy', 'same-origin').setHeader('cross-origin-embedder-policy', 'require-corp').setHeader('cache-control', 'no-store');
    answer.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file === '/client.js') return void answer.setHeader('content-type', 'text/javascript').end(ENGINE);
    if (file === '/worker.js') return void answer.end('postMessage({ here: true });');
    if (file === '/client_bg.wasm') return void answer.end();
    try {
      const body = readFileSync(join(WEB, file.startsWith('/menu/land-') ? '/loading.webp' : file));
      answer.end(file === '/index.html' ? String(body).replace('</head>', `${more.head ?? ''}<script type="application/json" id="zones">${world(kinds)}</script></head>`) : body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: more.width, height: more.height, flags: ['--disable-gpu', ...(more.browser ? [`--user-agent=${more.browser}`] : [])] });
  const until = async (expression: string) => {
    for (const end = Date.now() + 15_000; Date.now() < end; await sleep(50)) if (await chrome.evaluate(`!!(${expression})`)) return;
    assert.fail(`it never came to: ${expression}`);
  };
  try {
    await chrome.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/?menu=1`);
    await until('window.menu && document.querySelector("#menu .card")');
    await what(chrome, until, asked);
  } finally { await chrome.close(); server.close(); }
}
/** Puts each card in sight as a finger would, by moving the row alone, and presses what lies in its middle. */
const PRESS_ALL = `(async () => {
  const row = document.querySelector("#menu .cards"), out = [];
  for (const card of [...row.children]) {
    const at = card.getBoundingClientRect(), in_ = row.getBoundingClientRect();
    row.scrollLeft += at.left - in_.left - 20; row.scrollTop += at.top - in_.top - 2;
    await new Promise((r) => setTimeout(r, 20));
    const now = card.getBoundingClientRect(), hit = document.elementFromPoint((Math.max(now.left, 0) + Math.min(now.right, innerWidth)) / 2, now.top + now.height / 2)?.closest(".card");
    hit?.click();
    out.push(hit === card && card.getAttribute("aria-pressed") === "true");
  }
  return out;
})()`;

test('27 kinds on a phone: each card can be scrolled to and pressed, upright and lying', async () => {
  for (const [width, height] of [[390, 844], [844, 390]] as const) await page(27, { browser: IPHONE, width, height }, async (chrome, until, asked) => {
    await until('document.querySelectorAll("#menu .card").length === 27');
    if (width < height) assert.ok(asked.filter((f) => /^\/menu\/land-\d+\.webp$/.test(f)).length < 27, 'pictures far down the row can wait');
    assert.deepEqual(await chrome.evaluate(PRESS_ALL), Array(27).fill(true), `${width} x ${height}`);
    // The tour leaves out only what this phone can't carry.
    assert.equal(await chrome.evaluate('menuWorld.kinds.size'), 26);
    assert.equal(await chrome.evaluate('menuWorld.kinds.has("land-2")'), false);
  });
});

test('27 kinds on a computer: twelve in sight as ever, and the arrow keys and the wheel come to the others', () => page(27, { width: 1440, height: 900 }, async (chrome, until) => {
  await until('document.querySelectorAll("#menu .card").length === 27');
  const inSight = 'document.querySelectorAll("#menu .cards")[0].getBoundingClientRect().right';
  await chrome.evaluate('new Promise((r) => setTimeout(r, 400))');
  assert.equal(await chrome.evaluate(`[...document.querySelectorAll("#menu .card")].filter((c) => c.getBoundingClientRect().right <= ${inSight} + 1).length`), 12);
  assert.deepEqual(await chrome.evaluate(PRESS_ALL), Array(27).fill(true));
  await chrome.evaluate('document.querySelector("#menu .cards").scrollLeft = 0; document.querySelector("#menu .cards").dispatchEvent(new WheelEvent("wheel", { deltaY: 300, bubbles: true, cancelable: true }))');
  await until('document.querySelector("#menu .cards").scrollLeft >= 299');
  assert.equal(await chrome.evaluate('menuWorld.kinds.size'), 27);
}));

test('up to twelve look as before, and more than 36 kinds are all known', async () => {
  await page(12, { width: 1440, height: 900 }, async (chrome) => {
    assert.equal(await chrome.evaluate('document.querySelector("#menu .cards").classList.contains("many")'), false);
    assert.equal(await chrome.evaluate('getComputedStyle(document.querySelector("#menu .card")).flexShrink'), '1');
  });
  await page(40, { width: 1440, height: 900 }, async (chrome, until) => {
    await until('document.querySelectorAll("#menu .card").length === 40');
    assert.equal(await chrome.evaluate('menuWorld.world.stands.length'), 81);
    assert.equal(await chrome.evaluate('menuWorld.world.name(menuWorld.world.stands[40])'), 'land-0');
  });
  assert.equal(lettersOf([-1, 0, 35, 36, 1295]), '..000z10zz');
  assert.throws(() => lettersOf([1296]), /more than 1296 kinds/);
});

test('the menu leads to the others if the page was told where they are, and not to itself', async () => {
  const hidden = 'document.querySelector("#menu .others").hidden', size = { width: 1000, height: 700 };
  await page(3, size, async (chrome) => assert.equal(await chrome.evaluate(hidden), true, 'nobody said it'));
  await page(3, { ...size, head: '<meta name="others" content="https://others.example/">' }, async (chrome) => assert.equal(await chrome.evaluate(hidden), false));
  await page(3, { ...size, head: '<meta name="others" content="./">' }, async (chrome) => assert.equal(await chrome.evaluate(hidden), true, 'that is this page'));
});

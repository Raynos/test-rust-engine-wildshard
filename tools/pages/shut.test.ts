// A zone that is too much for a phone has its card there, and the card says so. PLAY, the pause and the map don't lead there. In Chrome without a
// window and without a graphics card, with a stand-in for the engine.
//   node --test tools/pages/shut.test.ts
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
const NEEDS = 'Needs a computer for now', SAYS = 'Big Town needs a computer for now';
/** Two zones. All of the world is there at once, and the engine says which pools it has. It notes where it is sent. */
const engine = (pools: string) => `export default async () => {}; export const page_main = () => { let at = [0, 0, 0, 0, 0, 0, 0, 0]; window.sent = [];
  window.engine2 = { state: () => "running", canFly: () => true, overlay() {}, stop() {}, play: async () => {}, pose: async (p) => { at = p; sent.push(p.slice(1, 3).join()); },
    progress: () => ({ cell: at.slice(1, 3), at: at.slice(3, 6), heading: 0, frames: performance.now(), way: 0 }), results: () => ${JSON.stringify(JSON.stringify({ pools }))} }; };`;
const zones = (phones: string) => JSON.stringify({ names: ['small.wshard', 'big.wshard'], cells: lettersOf([0, 0, 0, 0, 0, 0, 0, 0, 1]), turns: [0, 0, 0, 0, 0, 0, 0, 0, 0], traits: `world 1\nhome small\nzone small\ntraits 1\nzone big\ntraits 1\ncalled Big Town\nmenu early\n${phones}\n` });

async function page(phones: string, pools: string, browser: string, what: (chrome: Chrome, until: (expression: string) => Promise<void>) => Promise<void>) {
  const server = createServer((ask, answer) => {
    const url = new URL(ask.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
    answer.setHeader('cross-origin-opener-policy', 'same-origin').setHeader('cross-origin-embedder-policy', 'require-corp').setHeader('cache-control', 'no-store');
    answer.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file === '/client.js') return void answer.setHeader('content-type', 'text/javascript').end(engine(pools));
    if (file === '/worker.js') return void answer.end('postMessage({ here: true });');
    if (file === '/client_bg.wasm') return void answer.end();
    try {
      const body = readFileSync(join(WEB, file));
      answer.end(file === '/index.html' ? String(body).replace('</head>', `<script type="application/json" id="zones">${zones(phones)}</script></head>`) : body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: 390, height: 844, flags: ['--disable-gpu', ...(browser ? [`--user-agent=${browser}`] : [])] });
  const until = async (expression: string) => {
    for (const end = Date.now() + 15_000; Date.now() < end; await sleep(50)) if (await chrome.evaluate(`!!(${expression})`)) return;
    assert.fail(`it never came to: ${expression}, but to ${await chrome.evaluate('JSON.stringify([window.menu?.mode(), window.sent, document.querySelector("#menu .cards")?.innerText, document.querySelector("#menu .play")?.innerText])')}`);
  };
  try {
    await chrome.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/?menu=1`);
    await until('window.menu && document.querySelector("#menu .card[data-kind=big]")');
    // The stand-in loads nothing, so nobody would ever say that all is here.
    await chrome.evaluate('void (window.loadingScreen.progress = () => ({ enough: true, ready: true, light: true, share: 1 }))');
    await what(chrome, until);
  } finally { await chrome.close(); server.close(); }
}
const CARD = 'document.querySelector("#menu .card[data-kind=big]")', PLAY = 'document.querySelector("#menu .play")', NOTE = 'document.getElementById("menu-note")?.textContent';
const press = (what: string) => `void ${what}.click()`;

test('no phone carries it: its card says so, and PLAY, the pause and the map lead nowhere', () => page('phones none', 'iphone', IPHONE, async (chrome, until) => {
  await until(`${CARD}.lastChild.textContent === ${JSON.stringify(NEEDS)}`);
  await chrome.evaluate(press(CARD));
  await until(`${PLAY}.disabled && ${PLAY}.textContent.includes(${JSON.stringify(SAYS)})`);
  // Another zone is played as ever.
  await chrome.evaluate(press('document.querySelector("#menu .card[data-kind=small]")'));
  await until(`!${PLAY}.disabled && !${PLAY}.textContent.includes("needs a computer")`);
  await chrome.evaluate(press(PLAY));
  await until('menu.mode() === "flying"');
  await chrome.evaluate('window.sent.length = 0; void menu.map(true); void menu.goTo("big", [0, 1, 1, 0, 0, 0, 0, 0])');
  await until(`menu.mode() === "flying" && ${NOTE} === ${JSON.stringify(`${SAYS}.`)}`);
  assert.deepEqual(await chrome.evaluate('window.sent'), []);
  // Whoever flies in by themselves hears it too.
  await until(`${NOTE} === undefined`);
  await chrome.evaluate('void engine2.pose([0, 1, 1, 0, 0, 0, 0, 0])');
  await until(`${NOTE} === ${JSON.stringify(`${SAYS}.`)}`);
}));

test('the pools of this phone are named: it goes there like anybody', () => page('phones iphone', 'iphone', IPHONE, async (chrome, until) => {
  await until(`${CARD}.lastChild.textContent === "Early version"`);
  await chrome.evaluate(press(CARD));
  await until(`!${PLAY}.disabled`);
}));

test('a phone with smaller pools than those that are named', () => page('phones iphone', 'tiny', IPHONE, async (chrome, until) => {
  await until(`${CARD}.lastChild.textContent === ${JSON.stringify(NEEDS)}`);
  await chrome.evaluate(press(CARD));
  await until(`${PLAY}.disabled`);
}));

test('a computer is never asked', () => page('phones none', 'full', '', async (chrome, until) => {
  await until(`${CARD}.lastChild.textContent === "Early version"`);
  await chrome.evaluate(press(CARD));
  await until(`!${PLAY}.disabled`);
}));

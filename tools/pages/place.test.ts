// A page that loads itself again keeps the player's place: once, not for long, and without a trip from home. In Chrome without a window
// and without a graphics card, with a stand-in for the engine that writes down where it is told to begin. The real engine's side, and
// that no picture of home is drawn between the load and the flight, is in tools/people/back.ts.
//   node --test tools/pages/place.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { isolation } from './headers.ts';
import { lettersOf } from './online.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
/** Somewhere in the zone east of home, on foot. */
const THERE = [0, 1, 0, 12, 3, -40, 1.2, -0.2];
/** Begins where `startsAt` says, else at home, as `draw.rs` does. `trips` counts how often it is sent elsewhere. */
const ENGINE = `export default async () => {}; export const page_main = () => {
  const own = window.startsAt, home = [0, 0, 0, 10, 2, 20, 0, 0];
  let pose = own ?? home, way = 1;
  window.trial = { began: own ? [...own] : null, trips: 0, keys: [] };
  addEventListener("keydown", (e) => { trial.keys.push(e.code); if (e.code === "KeyF") way = way === 2 ? 1 : 2; });
  const at = () => pose.slice(3, 6), cell = () => pose.slice(1, 3), frames = () => performance.now() * .06 | 0;
  window.engine2 = { line: null, state: () => "running", canFly: () => true, overlay() {}, stop() {}, mouseSpeed() {}, stands: () => 0, leave: async () => {}, play: () => new Promise(() => {}),
    pose: async (to) => { trial.trips++; pose = [...to]; way = 0; },
    place: () => ({ cell: cell(), kind: "cratefall", x: at()[0], y: at()[1], z: at()[2], heading: pose[6], pitch: pose[7], walking: way === 2, eye: at(), people: 1 }),
    progress: () => ({ cell: cell(), at: at(), way, rides: false, heading: pose[6], frames: frames() }), says: () => "running", results: () => ({}) };
  document.getElementById("loading")?.remove();
  setTimeout(() => window.loadingScreen?.({ ready: "yes", sharp: true }), 0);
  // The first view is there, and the rest of the world never comes.
  if (sessionStorage.getItem("rest never comes")) {
    loadingScreen.progress = () => ({ early: true, enough: false, ready: false, light: false, share: .3, got: 1, total: 3, left: null });
    loadingScreen.begin = () => { trial.early = true; return true; };
  }
};`;

const server = createServer((ask, answer) => {
  const url = new URL(ask.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
  for (const [name, value] of Object.entries(isolation(url.pathname))) answer.setHeader(name, value);
  answer.setHeader('cache-control', 'no-store').setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  if (file === '/client.js') return void answer.end(ENGINE);
  if (file === '/worker.js') return void answer.end('postMessage({ here: true });');
  if (file === '/client_bg.wasm') return void answer.end();
  if (file === '/index.html' && grid) return void answer.end(readFileSync(join(WEB, file), 'utf8').replace('</head>', `<script type="application/json" id="zones">${grid}</script></head>`));
  try { answer.end(readFileSync(join(WEB, file))); } catch { answer.writeHead(404).end(); }
});
/** What the page says online of its world: which zone stands in which cell. Empty: it says nothing, as on this computer. */
let grid = '';
let chrome: Chrome, home = '';
before(async () => {
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  home = `http://127.0.0.1:${(server.address() as AddressInfo).port}/?menu=1`;
  chrome = await Chrome.start({ headed: false, width: 1000, height: 700, flags: ['--disable-gpu'] });
});
after(async () => { await chrome?.close(); server.close(); });

const ask = <T>(what: string) => chrome.evaluate<T>(what);
async function until(what: string, why: string) {
  for (const end = Date.now() + 20_000; !(await ask<boolean>(what).catch(() => false)); await sleep(40)) if (Date.now() > end) assert.fail(why);
}
/** Opens the page anew, flies, goes THERE on foot, and waits until the page knows it. */
async function fliesThere() {
  await chrome.goto(home);
  await ask('sessionStorage.clear(), localStorage.clear(), 1');
  await chrome.goto(home);
  await until('window.engine2 && window.menu?.mode() === "title" && !!window.states', 'the page did not open');
  await sleep(200);
  await ask('window.menu.fly(), 1');
  await until('window.menu.mode() === "flying"', 'nobody flies');
  await ask(`window.menu.goTo("cratefall", ${JSON.stringify(THERE)}).then(() => 1)`);
  await ask('document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF", bubbles: true })), 1');
  await sleep(1200);                                          // `states.js` looks now and then
  await ask('window.before = 1');
}
const newPage = () => until('!window.before && !!window.trial && !!window.menu', 'no new page came');
type Now = { began: number[] | null; trips: number; keys: string[]; mode: string; way: number; cell: number[]; at: number[]; address: string; left: string | null };
const now = () => ask<Now>('({ ...trial, mode: menu.mode(), way: engine2.progress().way, cell: engine2.progress().cell, at: engine2.progress().at, address: location.href, left: sessionStorage.getItem("engine2.back") })');

const WAYS: [string, string][] = [
  ['the watchdog and a lost card', 'states.stood("slept"), location.reload(), 1'],
  ['"New version" and "Game froze", by their button', `(async () => { const own = Response, l = new Int32Array(new SharedArrayBuffer(80)); l[8] = 1; l[7] = 1; l[13] = -1; l[11] = Date.now() - 20000 | 0;
    window.fetch = async () => new own('<meta name="build" content="a newer one">'); engine2.line = l;
    for (let i = 0; i < 200; i++) { const b = document.querySelector("#states button[data-what=load]"); if (b) return b.click(), 1; await new Promise((r) => setTimeout(r, 50)); } throw new Error("no button"); })()`],
  ['another choice of graphics', `(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", key: "Escape", bubbles: true }));
    const press = async (sign) => { for (let i = 0; i < 100; i++) { const b = [...document.querySelectorAll("#menu button")].find((b) => sign.test(b.textContent) && b.checkVisibility()); if (b) return b.click(); await new Promise((r) => setTimeout(r, 50)); } throw new Error("no " + sign); };
    await press(/^Settings/); await press(/^Low$/); await press(/^Load the page again$/); return 1; })()`],
  ['"Reload" where files of the world are gone', `(async () => { loadingScreen.port.postMessage({ step: "unread", value: location.origin + "/data/world.wshard" }); for (let i = 0; i < 200; i++) { const b = [...document.querySelectorAll("#panels button")].find((b) => /^Reload/.test(b.textContent)); if (b) return b.click(), 1; await new Promise((r) => setTimeout(r, 50)); } throw new Error("no button"); })()`],
];
for (const [name, does] of WAYS) test(`the place is kept: ${name}`, async () => {
  await fliesThere();
  await ask(does).catch((e) => { if (!/navigat|context|closed/i.test(String(e))) throw e; });
  await newPage();
  await until('menu.mode() === "flying" && engine2.progress().way === 2', `not flying on foot: ${JSON.stringify(await now())}`);
  const n = await now();
  assert.deepEqual(n.began, THERE, 'the engine begins there');
  assert.equal(n.trips, 0, 'and is sent nowhere');
  assert.deepEqual([n.cell, n.at], [THERE.slice(1, 3), THERE.slice(3, 6)]);
  assert.equal(n.address, home, 'nobody gets a link with a place in it');
  assert.equal(n.left, null, 'it is used up');
  // An ordinary reload after it begins at home, with the title.
  await ask('window.before = 1');
  await ask('location.reload(), 1').catch(() => {});
  await newPage();
  await until('menu.mode() === "title"', 'no title after an ordinary reload');
  assert.equal((await now()).began, null, 'an ordinary reload begins at home');
});

test('a return waits for the first view and not for all of the world', async () => {
  await fliesThere();
  await ask('sessionStorage.setItem("rest never comes", "1"), states.stood("slept"), location.reload(), 1').catch(() => {});
  await newPage();
  await until('menu.mode() === "flying" && engine2.progress().way === 2', `not flying: ${JSON.stringify(await now())}`);
  assert.deepEqual((await now()).began, THERE);
  assert.equal(await ask('trial.early'), true);
  assert.equal(await ask('trial.trips'), 0);
});

test('a place of long ago doesn\'t count, and one of a page that wrote no time does', async () => {
  for (const [ago, counts] of [[4 * 60_000, true], [6 * 60_000, false], [null, true]] as const) {
    await fliesThere();
    await ask('states.stood("slept"), 1');
    await ask(`(() => { const b = JSON.parse(sessionStorage.getItem("engine2.back")); ${ago === null ? 'delete b.at' : `b.at -= ${ago}`}; sessionStorage.setItem("engine2.back", JSON.stringify(b)); location.reload(); return 1; })()`).catch(() => {});
    await newPage();
    await until(`menu.mode() === "${counts ? 'flying' : 'title'}"`, `${ago === null ? 'without a time' : `${ago / 60_000} minutes`}: ${JSON.stringify(await now())}`);
    assert.deepEqual((await now()).began, counts ? THERE : null);
  }
});

/** 9 x 9 cells of `wood`, home in the middle, and `cratefall` where it is said. */
function laid(...at: [number, number][]): string {
  const cells = Array(81).fill(1), names = ['village.wshard', 'wood.wshard', 'cratefall.wshard']; cells[40] = 0;
  for (const [x, z] of at) cells[(z + 4) * 9 + x + 4] = 2;
  return JSON.stringify({ names, sizes: names.map(() => 1e6), cells: lettersOf(cells), traits: `world 1\nhome village\n${['village', 'wood', 'cratefall'].map((n) => `zone ${n}\ntraits 1\ncalled ${n}\nview 0 2 9 0 0\n`).join('')}` });
}
test('after a new release with another grid one comes back to the same spot of the same zone', async () => {
  try {
    for (const [now, began] of [[laid([1, 0]), THERE], [laid([-4, 4], [3, 2]), [0, 3, 2, ...THERE.slice(3)]], [laid(), null]] as const) {
      grid = laid([1, 0]);
      await fliesThere();
      grid = now;
      await ask('states.stood("slept"), location.reload(), 1').catch(() => {});
      await newPage();
      await until(`menu.mode() === "${began ? 'flying' : 'title'}"`, `${JSON.stringify(began)}: ${JSON.stringify(await ask('menu.mode()'))}`);
      assert.deepEqual(await ask('trial.began'), began);
    }
  } finally { grid = ''; }
});

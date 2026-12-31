// PLAY begins at the zone's own spot, wherever the title's picture had swayed to: 7 m beside it there may be no ground. In Chrome without a window
// and without a graphics card, with a stand-in for the engine that follows a path as `flight.rs` does.
//   node --test tools/pages/spot.test.ts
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
const CELL_M = 562.5;
/** Home's spot, near the border of its cell, so that the picture sways over it. */
const SPOT = [-280, 2, 40, -1.623, -0.1];
/** `trial.ahead`: so many seconds of the title's path are over already. `trial.path` has what was drawn after PLAY. */
const ENGINE = `export default async () => {}; export const page_main = () => {
  let pose = [0, 0, 0, ${SPOT}], run = null;
  window.trial = { ahead: 0, laps: 0, path: null };
  const step = () => {
    if (run) {
      const { poses, laps, lapSeconds, done } = run, t = (performance.now() - run.began) / 1000 + (laps > 1 ? trial.ahead : 0), over = t >= laps * lapSeconds, u = t % lapSeconds;
      const i = poses.findLastIndex((p) => p[0] <= u), a = poses[i], b = poses[i + 1] ?? a, part = b === a ? 0 : (u - a[0]) / (b[0] - a[0]);
      pose = over ? [...poses.at(-1)] : a.map((v, k) => v + (b[k] - v) * part);
      for (const [c, x] of [[1, 3], [2, 5]]) { const more = Math.round(pose[x] / ${CELL_M}); pose[x] -= more * ${CELL_M}; pose[c] += more; }
      if (over) { run = null; done({ finished: true }); }
    }
    trial.path?.push([performance.now(), pose[1] * ${CELL_M} + pose[3], pose[2] * ${CELL_M} + pose[5]]);
    requestAnimationFrame(step);
  };
  step();
  window.engine2 = { line: null, state: () => "running", canFly: () => true, unseen() {}, overlay() {}, mouseSpeed() {}, stands: () => 0, leave: async () => {},
    stop() { run?.done({ finished: false }); run = null; },
    play: (way) => new Promise((done) => { run?.done({}); run = { ...way, began: performance.now(), done }; trial.laps = way.laps; }),
    pose: async (to) => { run = null; pose = [...to]; },
    place: () => ({ cell: pose.slice(1, 3), kind: "village", x: pose[3], y: pose[4], z: pose[5], heading: pose[6], pitch: pose[7], walking: false, eye: pose.slice(3, 6), people: 1 }),
    progress: () => ({ cell: pose.slice(1, 3), at: pose.slice(3, 6), way: 0, rides: false, heading: pose[6], frames: performance.now() * .06 | 0 }), says: () => "running", results: () => ({}) };
  document.getElementById("loading")?.remove();
  setTimeout(() => window.loadingScreen?.({ ready: "yes", sharp: true }), 0);
};`;
const names = ['village.wshard', 'wood.wshard'], cells = Array(81).fill(1);
cells[40] = 0;
const GRID = JSON.stringify({ names, sizes: names.map(() => 1e6), cells: lettersOf(cells), traits: `world 1\nhome village\nzone village\ntraits 1\ncalled village\nview ${SPOT.join(' ')}\nzone wood\ntraits 1\ncalled wood\nview 0 2 9 0 0\n` });
const server = createServer((asked, answer) => {
  const url = new URL(asked.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
  for (const [name, value] of Object.entries(isolation(url.pathname))) answer.setHeader(name, value);
  answer.setHeader('cache-control', 'no-store').setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  if (file === '/client.js') return void answer.end(ENGINE);
  if (file === '/worker.js') return void answer.end('postMessage({ here: true });');
  if (file === '/client_bg.wasm') return void answer.end();
  if (file === '/index.html') return void answer.end(readFileSync(join(WEB, file), 'utf8').replace('</head>', `<script type="application/json" id="zones">${GRID}</script></head>`));
  try { answer.end(readFileSync(join(WEB, file))); } catch { answer.writeHead(404).end(); }
});
let chrome: Chrome, home = '';
before(async () => {
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  home = `http://127.0.0.1:${(server.address() as AddressInfo).port}/?menu=1`;
  chrome = await Chrome.start({ headed: false, width: 1000, height: 700, flags: ['--disable-gpu'] });
});
after(async () => { await chrome?.close(); server.closeAllConnections(); server.close(); });
const ask = <T>(what: string) => chrome.evaluate<T>(what);
async function until(what: string, why: string) {
  for (const end = Date.now() + 20_000; !(await ask<boolean>(what).catch(() => false)); await sleep(40)) if (Date.now() > end) assert.fail(why);
}
/** Metres from home's spot, and radians from its way to look. */
const off = () => ask<[number, number]>(`(({ cell, at, heading }) => [Math.hypot(at[0] + cell[0] * ${CELL_M} - ${SPOT[0]}, at[1] - ${SPOT[1]}, at[2] + cell[1] * ${CELL_M} - ${SPOT[2]}), Math.abs(heading - ${SPOT[3]})])(engine2.progress())`);
/** The title with its living picture, which has swayed for so many seconds. */
async function title(seconds: number) {
  await chrome.goto(home);
  await until('window.engine2 && window.menu?.mode() === "title" && document.getElementById("menu").classList.contains("live") && trial.laps > 1', 'the title\'s picture does not live');
  await ask(`trial.ahead = ${seconds}, 1`);
  await sleep(150);
}

for (const [seconds, sways] of [[2, 1], [10, 4.5], [20, 6.5], [40, 0], [58, 6.5]] as const) test(`PLAY ${seconds} s after the picture begins to live`, async () => {
  await title(seconds);
  const [was] = await off();
  assert.ok(sways ? was > sways : was < 1, `it has swayed ${was} m`);
  await ask('trial.path = [], document.querySelector("#menu .play").click(), 1');
  await until('menu.mode() === "flying"', 'nobody flies');
  const [metres, turned] = await off();
  assert.ok(metres < 0.05 && turned < 0.001, `${metres} m and ${turned} radians beside the spot`);
  await sleep(300);
  assert.ok((await off())[0] < 0.05, 'and there one stays');
  // No jump on the way: nothing faster than a run of 20 m/s, but for the clock's own steps.
  const path = await ask<number[][]>('trial.path'), most = Math.max(...path.slice(1).map(([t, x, z], i) => Math.hypot(x! - path[i]![1]!, z! - path[i]![2]!) - 0.02 * (t! - path[i]![0]!)));
  assert.ok(most < 0.1, `a jump of ${most} m`);
});

test('whoever goes on after a pause is where they were', async () => {
  for (const on of ['document.querySelector("#menu .play").click()', 'menu.fly()']) {
    await title(20);
    await ask('document.querySelector("#menu .play").click(), 1');
    await until('menu.mode() === "flying"', 'nobody flies');
    await ask('engine2.pose([0, 0, 0, -262, 9, 12, 0.4, 0]).then(() => 1)');
    await ask('document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", key: "Escape", bubbles: true })), 1');
    await until('menu.mode() === "paused"', 'no pause');
    await ask(`${on}, 1`);
    await until('menu.mode() === "flying"', 'nobody goes on');
    await sleep(900);
    assert.deepEqual(await ask('(({ cell, at, heading }) => [...cell, ...at, heading])(engine2.progress())'), [0, 0, -262, 9, 12, 0.4], on);
  }
});

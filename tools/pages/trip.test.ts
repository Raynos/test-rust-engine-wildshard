// Whoever goes to another place sees that zone's picture until the street there stands, and no longer than 10 s if there is ground. Until 53 it
// went after 2.5 s, and one stood on a bare plain. In Chrome without a window and without a graphics card, with a stand-in for the engine.
//   node --test tools/pages/trip.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { isolation } from './headers.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
/** In place of the page's 10 s with ground to stand on, and of its 30 s after the last byte without. */
const MOST = 3000, LONG = 5000;
/** `stood()` is the moment in which the street of the new place stands, `trial.ground` whether there is any. */
const ENGINE = `export default async () => {}; export const page_main = () => {
  let pose = [0, 0, 0, 10, 2, 20, 0, 0];
  window.trial = { keys: 0, ground: true, unseen: false };
  addEventListener("keydown", () => { trial.keys++; });
  window.engine2 = { line: null, state: () => "running", canFly: () => trial.ground, unseen(is) { trial.unseen = is; }, overlay() {}, stop() {}, mouseSpeed() {}, stands: () => 0, leave: async () => {}, play: () => new Promise(() => {}),
    pose: (to) => { pose = [...to]; return new Promise((done) => { window.stood = done; }); },
    place: () => ({ cell: pose.slice(1, 3), kind: "village", x: pose[3], y: pose[4], z: pose[5], heading: 0, pitch: 0, walking: false, eye: pose.slice(3, 6), people: 1 }),
    progress: () => ({ cell: pose.slice(1, 3), at: pose.slice(3, 6), way: 0, rides: false, heading: 0, frames: performance.now() }), says: () => "running", results: () => ({}) };
  setTimeout(() => window.loadingScreen?.({ ready: "yes", sharp: true }), 0);
};`;

test('the way to another place', async (t) => {
  const server = createServer((ask, answer) => {
    const url = new URL(ask.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
    for (const [name, value] of Object.entries(isolation(url.pathname))) answer.setHeader(name, value);
    answer.setHeader('cache-control', 'no-store').setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file === '/client.js') return void answer.end(ENGINE);
    if (file === '/worker.js') return void answer.end('postMessage({ here: true });');
    if (file === '/client_bg.wasm') return void answer.end();
    try {
      const body = readFileSync(join(WEB, file));
      answer.end(file === '/menu.js' ? String(body).replace('TRIP_MOST_MS = 10_000, LAST_MS = 30_000', `TRIP_MOST_MS = ${MOST}, LAST_MS = ${LONG}`) : body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: 1000, height: 700, flags: ['--disable-gpu'] });
  const ask = <T>(what: string) => chrome.evaluate<T>(what);
  const until = async (what: string, why: string) => { for (const end = Date.now() + 20_000; !(await ask<boolean>(what).catch(() => false)); await sleep(40)) if (Date.now() > end) assert.fail(why); };
  /** What the loader says is still to come. */
  const says = (rest: object) => ask(`loadingScreen.port.postMessage({ step: "rest", value: { missing: 0, further: 0, stands: true, total: 3e8, rate: 0, zones: [], ...${JSON.stringify(rest)} } }); 1`);
  const mode = () => ask<string>('menu.mode()');
  const isUp = () => ask<boolean>('menu.mode() === "arriving" && !document.getElementById("menu").classList.contains("live") && document.querySelector("#menu .trip").checkVisibility()');
  /** In the world, with all of it here, and then on the way. */
  const sets = async (pose: string) => {
    await chrome.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/?menu=1`);
    await until('window.engine2 && window.menu?.mode() === "title" && !!window.loadingScreen?.port', 'the page did not open');
    await says({});
    await until('window.menu.fly(), window.menu.mode() === "arriving" || window.menu.mode() === "flying"', 'nobody gets in');
    for (const end = Date.now() + 10_000; await mode() !== 'flying'; await sleep(100)) { await says({}); await ask('window.stood?.(), 1'); if (Date.now() > end) assert.fail('nobody flies'); }
    await ask(`window.stood = null, void window.menu.goTo("cratefall", ${pose}), 1`);
    await until('!!window.stood', 'the camera is not sent there');
  };
  const FAR = '[0, 1, 0, 12, 3, -40, 1.2, -0.2]';
  try {
    await t.test('its picture and name stay until the street stands, and then the engine is seen again', async () => {
      await sets(FAR);
      await sleep(2600);
      assert.equal(await isUp(), true, 'longer than the 2.5 s of before');
      assert.equal(await ask('trial.unseen'), true, 'the engine knows that nobody looks');
      assert.equal(await ask('document.querySelector("#menu .trip b").textContent'), 'Cratefall');
      const keys = await ask<number>('trial.keys');
      await ask('document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW", bubbles: true })), 1');
      assert.equal(await ask('trial.keys'), keys, 'nobody steers what they cannot see');
      await ask('stood(), 1');
      await until('menu.mode() === "flying"', 'nobody arrives');
      assert.equal(await ask('trial.unseen'), false);
    });
    await t.test('what is missing further off holds nobody', async () => {
      await sets(FAR);
      await says({ further: 5e6 });
      await sleep(300);
      assert.equal(await isUp(), true);
      await ask('stood(), 1');
      await sleep(1000);
      assert.equal(await mode(), 'flying');
    });
    await t.test('a street that never stands holds nobody for long where there is ground', async () => {
      await sets(FAR);
      await sleep(MOST - 900);
      assert.equal(await isUp(), true, 'it may still come');
      await sleep(2000);
      assert.equal(await mode(), 'flying');
      assert.equal(await ask('trial.unseen'), false);
    });
    await t.test('without ground one waits as long as more of it comes, and it says how much that is', async () => {
      await sets(FAR);
      await ask('trial.ground = false, 1');
      for (let left = 9; left > 0; left--) {
        await says(left > 4 ? { missing: left * 1e6 } : { further: left * 1e6 });
        await sleep(700);
        assert.equal(await isUp(), true, `${left} MB are missing`);
        assert.equal(await ask('document.querySelector("#menu .trip small").textContent'), `${left} MB to come`);
      }
      await ask('trial.ground = true, 1');
      await until('menu.mode() === "flying"', 'nobody arrives');
    });
    await t.test('ground that never comes holds nobody for ever', async () => {
      await sets(FAR);
      await ask('trial.ground = false, 1');
      await says({ further: 2e6 });
      await sleep(MOST + 500);
      assert.equal(await isUp(), true, 'it may still come');
      await sleep(LONG - MOST + 800);
      assert.equal(await mode(), 'flying', 'nothing has come for long');
    });
    await t.test('a few steps further there is no picture in between', async () => {
      await sets('(({ cell, at: [x, y, z] }) => [0, ...cell, x + 30, y, z, 0, 0])(engine2.progress())');
      assert.equal(await isUp(), false);
      await ask('stood(), 1');
      await says({});
      await until('menu.mode() === "flying"', 'nobody arrives');
    });
  } finally { await chrome.close(); server.closeAllConnections(); server.close(); }
});

// Pictures of everything that the player is told in flight (`web/states.js`), on a computer and on a phone, and whether each is whole, alone and big
// enough for a finger. In Chrome without a window and without a graphics card: a stand-in takes the engine's place, and its line says what it is told to.
//
//   node tools/pages/states.ts <folder for the pictures> [web folder]
//
// ONLY=<state,state> takes these alone, SIZE=<desktop, phone or wide> this one. Only when asked: narrow (390 points) and small (320), and on a computer the smaller windows laptop (1280), window (960) and slim (780). BEHIND=<picture of the engine> stands behind, else the menu's of the village.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { Chrome, sleep } from '../flight/src/chrome.ts';

const [out, web = join(import.meta.dirname, '../../web')] = process.argv.slice(2), only = process.env.ONLY?.split(',');
if (!out) throw new Error('Usage: states.ts <folder for the pictures> [web folder]');
mkdirSync(out, { recursive: true });
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const SIZES = [['desktop', 1496, 752, false], ['phone', 402, 654, true], ['wide', 750, 341, true]] as const;

/** `line` holds what `web/live.js` writes; `place` and `progress` are of somebody who walks in the village. */
const ENGINE = `export default async () => {}; export const page_main = () => {
  const line = new Int32Array(new SharedArrayBuffer(80)); line[8] = 2; line[0] = 9; line[13] = 42;
  const comes = /[?&]kept/.test(location.search);       // then detail is still coming, and never ends
  window.trial = { stands: 0, state: comes ? "loading" : "running" };
  window.engine2 = { line, state: () => trial.state, canFly: () => true, overlay() {}, stop() {}, mouseSpeed() {}, play: () => new Promise(() => {}), pose: () => comes ? new Promise(() => {}) : Promise.resolve(), stands: () => trial.stands,
    place: () => ({ x: 10, y: 2, z: 20, heading: 0, pitch: 0, cell: [0, 0], kind: "village", walking: true, eye: [10, 3, 24], people: 7 }), progress: () => ({ cell: [0, 0], at: [10, 2, 20], way: 2, frames: performance.now() * .06 | 0 }), says: () => "running\\nfps       60.0   worst  17.4 ms in 5 s", results: () => ({}) };
  document.getElementById("view").style.background = "url(./behind) center/cover";
  document.getElementById("overlay")?.remove();
  document.getElementById("version").textContent = "page 01234567, engine 01234567, 27 Dec 16:05, large pools";
  // On a computer the engine paints its numbers into the picture, at the upper left: 250 points wide in short.
  if (!matchMedia("(hover: none)").matches) document.body.insertAdjacentHTML("beforeend", '<div id="painted" style="position:fixed;left:8px;top:8px;width:250px;height:27px;background:#000a;color:#fff;font:12px/27px monospace">60 fps   longest 17 ms   line 42 ms</div>');
  document.getElementById("loading")?.remove();
  setTimeout(() => window.loadingScreen?.({ ready: "yes", sharp: true }), 0);
};`;
/** Time runs four times as fast until so many milliseconds are gained. If it jumped, the page would think that it had slept, and say nothing for 5 s. */
const hurry = (ms: number) => `const real = Date.now, from = real(); Date.now = () => { const t = real(); return t + Math.min(${ms}, (t - from) * 3); }; await new Promise((r) => setTimeout(r, ${ms / 3 + 100}));`;
/** Name, what the page is told, and how long until it is said. */
const down = (cause: number, more = '') => `const l = engine2.line, now = Date.now(); l[8] = 1; l[12] = ${cause}; l[13] = -1; l[11] = now - 20000 | 0; ${more}`;
const waits = (s: number, all: number) => `l[8] = 3; l[10] = now + ${all * 1000} | 0; await new Promise((r) => setTimeout(r, 400)); l[9] = 4; ${hurry((all - s) * 1000)}`;
const STATES: [string, string, number][] = [
  ['down', down(2), 1600], ['next-try', down(2, waits(9, 16)), 900], ['still-gone', down(2, 'l[11] = now - 130000 | 0; const jump = Date.now; await new Promise((r) => setTimeout(r, 400)); const tell = dispatchEvent; window.dispatchEvent = (e) => e.type === "woke" || tell.call(window, e); Date.now = () => jump() + 125000;'), 900],
  ['offline', `Object.defineProperty(navigator, "onLine", { get: () => false }); ${down(2)}`, 1600], ['restarts', down(3), 1600], ['never', down(2, 'l[0] = 0;'), 1600],
  ['again', `${down(2)} await new Promise((r) => setTimeout(r, 1500)); l[8] = 2; l[12] = 0;`, 600], ['release', `window.fetch = async () => new Response('<meta name="build" content="a newer one">'); ${down(2, 'l[7] = 1;')}`, 900],
  ['updates', `${down(2, 'l[7] = 1;')} `, 900], ['full', down(2, `l[7] = 2; ${waits(24, 30)}`), 900],
  ['away', down(4, waits(24, 30)), 900], ['slow', 'engine2.line[13] = 480;', 5800], ['unstable', 'engine2.line[14] = 420;', 5800],
  ['stands', 'trial.stands = 8;', 600], ['card', 'trial.state = "restarting";', 1800], ['wakes', 'states.stood("slept");', 200], ['stuck', 'trial.stands = 8; states.gaveUp();', 600], ['back', 'sessionStorage.setItem("engine2.stood", `slept ${Date.now()}`);', 0],
];

const server = createServer((ask, answer) => {
  const url = new URL(ask.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
  answer.setHeader('cross-origin-opener-policy', 'same-origin').setHeader('cross-origin-embedder-policy', 'require-corp').setHeader('cache-control', 'no-store');
  answer.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  if (file === '/client.js') return void answer.end(ENGINE);
  if (file === '/worker.js') return void answer.end('postMessage({ here: true });');
  if (file === '/client_bg.wasm') return void answer.end();
  if (file === '/behind') return void answer.end(readFileSync(process.env.BEHIND ?? join(web, 'menu/village.webp')));
  try { answer.end(readFileSync(join(web, file))); } catch { answer.writeHead(404).end(); }
});
await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

/** Runs in the page: what is wrong with the message. */
const LOOK = `(() => { const wrong = [], box = document.getElementById("states"), r = box.getBoundingClientRect(), shown = box.hasAttribute("data-shown");
  if (!shown) return { shown, wrong: ["nothing is said"], text: "" };
  if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) wrong.push("out of sight");
  if (r.height > 84) wrong.push("more than two lines: " + r.height);
  for (const e of box.querySelectorAll("b, span, button")) { const q = e.getBoundingClientRect(); if (q.width && (q.left < r.left - 1 || q.right > r.right + 1)) wrong.push("wider than its box: " + e.textContent); }
  for (const b of box.querySelectorAll("button")) { const q = b.getBoundingClientRect(), hit = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); if (!b.contains(hit)) wrong.push("can't be pressed: " + b.textContent); if ((b.dataset.what === "now" ? r.height + 20 : q.height + 16) < 44) wrong.push("small for a finger: " + b.textContent); }
  const map = document.getElementById("minimap"), hid = map?.hidden;      // the stand-in has no world, so no map is drawn: its place counts all the same
  if (map) map.hidden = false; else wrong.push("no small map");
  if (!map?.getBoundingClientRect().width) wrong.push("the small map has no place");
  for (const pick of ["#minimap", "#touch button", "#version", "#painted", "#fps", "#hud-say:not(:empty)", "#menu-note", "#note", "#waits"]) for (const e of document.querySelectorAll(pick)) { const q = e.getBoundingClientRect(); if (e.checkVisibility() && q.width && Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1) wrong.push("lies on " + pick + " " + e.textContent.slice(0, 20)); }
  if (map) map.hidden = hid;
  if (new Set([...box.querySelectorAll("button")].map((b) => Math.round(b.getBoundingClientRect().y))).size > 1) wrong.push("its buttons aren't side by side");
  const aloud = [...document.querySelectorAll(".states-aloud")].map((e) => e.textContent).filter(Boolean);
  if (aloud.length !== 1) wrong.push("read aloud " + aloud.length + " times");
  return { shown, wrong, text: box.innerText.replace(/\\s+/g, " "), aloud: aloud[0], box: [r.x, r.y, r.width, r.height].map(Math.round) }; })()`;

let bad = 0;
const rows: Record<string, unknown>[] = [];
for (const [size, width, height, phone] of [...SIZES, ...([['narrow', 390, 640, true], ['small', 320, 480, true], ['laptop', 1280, 720, false], ['window', 960, 600, false], ['slim', 780, 600, false]] as const).filter(([name]) => name === process.env.SIZE)]) {
  if (process.env.SIZE && process.env.SIZE !== size) continue;
  const chrome = await Chrome.start({ headed: false, width, height, flags: ['--disable-gpu', ...(phone ? ['--force-device-scale-factor=2'] : [])] });
  try {
    await chrome.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: phone ? 2 : 1, mobile: phone }, chrome.session);
    if (phone) {
      await chrome.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, chrome.session);
      await chrome.cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'hover', value: 'none' }, { name: 'pointer', value: 'coarse' }] }, chrome.session);
      await chrome.cdp.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1' }, chrome.session);
    }
    await chrome.goto(`${address}?menu=1`);               // its storage belongs to the address
    for (const [name, does, ms] of STATES) {
      if (only && !only.includes(name)) continue;
      if (name === 'back') await chrome.evaluate(does);
      await chrome.goto(`${address}?menu=1`);
      for (const until = Date.now() + 15_000; Date.now() < until && !(await chrome.evaluate('window.engine2?.line && window.menu?.mode() === "title" && !!window.states').catch(() => false)); ) await sleep(50);
      await sleep(300);
      await chrome.evaluate('document.body.click(); 1');     // the small map comes at the first press
      await chrome.evaluate('window.menu.fly(); 1');
      for (const until = Date.now() + 15_000; Date.now() < until && !(await chrome.evaluate('window.menu.mode() === "flying"').catch(() => false)); ) await sleep(50);
      if (name !== 'back') { await sleep(600); await chrome.evaluate(`(async () => { ${does} })().then(() => 1)`); }
      await sleep(ms || 500);
      const seen = await chrome.evaluate<{ wrong: string[]; text: string; aloud?: string }>(LOOK);
      const { data } = await chrome.cdp.send('Page.captureScreenshot', { format: 'png' }, chrome.session) as { data: string };
      writeFileSync(join(out, `${name}-${size}.png`), Buffer.from(data, 'base64'));
      bad += seen.wrong.length;
      rows.push({ name, size, ...seen });
      console.log(`${seen.wrong.length ? 'WRONG' : 'ok   '} ${size.padEnd(7)} ${name.padEnd(10)} "${seen.text}"  aloud: "${seen.aloud ?? ''}" ${seen.wrong.join('; ')}`);
    }
    // A page that loaded itself again goes on where one was as soon as one can fly there. Here the engine never says that all detail has come.
    if (!only || only.includes('kept')) {
      await chrome.evaluate(`sessionStorage.setItem("engine2.back", '{"kind":"village","pose":[0,0,0,10,2,20,0,0]}'); sessionStorage.setItem("menu-played", "village");`);
      await chrome.goto(`${address}?menu=1&kept`);
      const can = await chrome.waitFor('window.engine2?.canFly?.()', 15_000, 20).then(() => Date.now());
      await chrome.waitFor('window.menu?.mode() === "flying"', 15_000, 20).catch(() => null);
      const s = (Date.now() - can) / 1000, good = s < 3;
      bad += good ? 0 : 1;
      console.log(`${good ? 'ok   ' : 'WRONG'} ${size.padEnd(7)} kept       flies ${s.toFixed(1)} s after one can`);
    }
  } finally { await chrome.close(); }
}
server.close();
writeFileSync(join(out, `states${process.env.SIZE ? `-${process.env.SIZE}` : ''}.json`), JSON.stringify(rows, null, 1));
console.log(bad ? `${bad} things are wrong` : 'All of them are well.');
process.exit(bad ? 1 : 0);

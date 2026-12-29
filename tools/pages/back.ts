// Who was here before and comes back: does the page still open, with its menu and its worker?
//
//   PLAYWRIGHT=/path/to/playwright-core node tools/pages/back.ts <site> [the site that is online now]
//
// Both are folders as `prepare.ts` leaves them (<out>/site). In Chrome, Safari's engine and Firefox:
// - the page is opened and loaded again when the browser's cache has run out, so that the server answers
//   "not changed". Safari's workers once never started then, without a word. And the page's own files must
//   come from the service worker by then, and the world's file too: nothing but the page is asked for again;
// - a release with another world comes while the browser's cache still has the page and the files of the last
//   one: none of those may be used;
// - the drawing worker's code stops coming in the middle, and the page is loaded again: nobody may wait for the
//   first answer then;
// - the server refuses everything (status 429) for seven seconds, as GitHub Pages does after too many requests: from
//   the second answer of a first visit on, and when the page is loaded again. The first time the page comes by itself
//   afterwards, and the second time at once, from what is kept here;
// - somebody was on the page that is online now, with its service worker, and comes back to the new one;
// - the same, but the old page stays open in its tab, the new one comes in another tab, and then the old tab is
//   loaded again;
// - and the other way round, for the day when a release has to be taken back.
// A stand-in takes the engine's place, so it needs no graphics card. It asks for the world's file as the engine
// does. Here that file ends in the number of its release.
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { createServer as listen, type AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { sums } from './fits.ts';
import { ASKED, asked, madeOf } from './names.ts';
import { renamed } from './online.ts';
import { temporary } from '../flight/src/temp.ts';
import { noWayOut, stayInside } from '../flight/src/inside.ts';

const [now, was] = process.argv.slice(2);
if (!now) throw new Error('Usage: back.ts <site> [the site that is online now]');
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.webp': 'image/webp', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg' };
/** How many zones the world of a page has: so many cards its menu has to show. The page online may have fewer than the new one. */
const zonesOf = (site: string): number => sums(readFileSync(join(site, '..', 'data', asked(madeOf(site), 'world.wsworld')))).size;
/** Like the engine: takes the worker that the page has started, or starts it. `said` is what became of it. */
const ENGINE = `export default async () => {};
export const page_main = () => {
  window.release = 1;
  window.engine2 = { state: () => "loading", overlay() {}, progress: () => ({}) };
  fetch("./data/" + ${ASKED}("world.wsworld")).then((r) => r.arrayBuffer()).then((b) => { window.world = new Uint8Array(b).at(-1); });
  if (window.begun?.draw) return void (window.said = "runs");
  const worker = new Worker("./worker.js", { type: "module", name: "draw" });
  worker.onmessage = () => { window.said = "runs"; };
  worker.onerror = (e) => { window.said = "doesn't start: " + (e.message || "the browser gives no reason"); };
};
`;
const STAND_IN: Record<string, string> = { 'client.js': ENGINE, 'worker.js': 'postMessage({ here: true });', 'client_bg.wasm': '' };
const BROWSERS = [['chrome', 'chromium', { channel: 'chrome', args: ['--mute-audio', '--use-mock-keychain', '--password-store=basic', ...stayInside(), '--disable-gpu'] }], ['safari', 'webkit', noWayOut()], ['firefox', 'firefox', noWayOut()]] as const;

/** The new site with other engine code, as after the next release. */
const NEXT = 'next', LOST = 'loaded again after a file stopped coming', SOON = 'a release while the old files are still in the cache', LEFT = 'beside a tab left open on the page that is online now', BUSY = 'while the server refuses';
let bad = 0;
for (const [name, engine, how] of BROWSERS) for (const [what, sites] of [['loaded again', [now, now, now]], [SOON, [now, NEXT, NEXT]], [LOST, [now, now]], [BUSY, [now, now]], ...(was ? [['from the page that is online now', [was, now, now]], [LEFT, [was, now, now]], ['back to the page that is online now', [now, was, was]]] : [])] as [string, string[]][]) {
  let site = sites[0]!, release = 1, lost = what === LOST, busy = 0;
  /** The server's own words, on the page. */
  let words = '';
  const own: string[] = [];
  const server = createServer((ask, answer) => {
    const file = decodeURIComponent(new URL(ask.url!, 'http://x').pathname).slice(1) || 'index.html', path = file.startsWith('data/') ? join(site, '..', file) : join(site, file), WORLD = `data/${asked(madeOf(site), 'world.wsworld')}`;
    if (what === BUSY && file !== 'index.html') busy ||= Date.now() + 7000;
    if (Date.now() < busy) return void answer.writeHead(429, { 'retry-after': '0', 'content-type': 'text/html' }).end('Rate limit exceeded');
    if (!existsSync(path) || statSync(path).isDirectory()) return void answer.writeHead(404).end('no such file');
    const s = statSync(path), tag = `W/"${s.mtimeMs.toString(16)}-${s.size.toString(16)}"`;
    if (file === WORLD || /\.(js|css|wasm|webp)$/.test(file) && file !== 'isolate.js') own.push(file);
    const standIn = (n: string) => Buffer.from(n === 'client.js' ? STAND_IN[n]!.replace('window.release = 1', `window.release = ${release}`) : STAND_IN[n]!);
    const world = () => Buffer.concat([readFileSync(join(site, '..', WORLD)), Buffer.from([release])]);
    let body = STAND_IN[file] !== undefined ? standIn(file) : file === WORLD ? world() : file.endsWith('.wshard') ? Buffer.alloc(1000) : readFileSync(path);
    if (['page.html', 'isolate.js'].includes(file) && existsSync(join(site, 'page.html'))) {
      const page = readFileSync(join(site, 'page.html'), 'utf8');
      body = Buffer.from(Object.keys(STAND_IN).reduce((text, n) => renamed(text, page, n, standIn(n)), renamed(String(body), page, WORLD, world())));
    }
    // One second of cache: what GitHub's ten minutes are to somebody who comes back later.
    const age = what === SOON ? 600 : 1, now = `${tag.slice(0, -1)}-${['client.js', 'page.html', 'isolate.js', WORLD].includes(file) ? release : ''}"`;
    const head = { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': `max-age=${age}`, etag: now, 'last-modified': s.mtime.toUTCString() };
    if (ask.headers['if-none-match'] === now) return void answer.writeHead(304, head).end();
    answer.writeHead(200, { ...head, 'content-length': body.length });
    if (lost && file === 'worker.js') return void answer.write(body.subarray(0, 5));
    answer.end(body);
  });
  const port = await new Promise<number>((got) => { const s = listen().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => got(port)); }); });
  await new Promise<void>((up) => server.listen(port, '127.0.0.1', up));
  const profile = temporary('back-'), wrong: string[] = [];
  const context = await pw[engine].launchPersistentContext(profile, { headless: true, ...how });
  try {
    // Like a person's browser, or there is no menu.
    await context.addInitScript(`Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });`);
    let p: any, loads = 0;
    const tabs: any[] = [];
    const tab = async () => {
      const t = await context.newPage();
      t.on('request', (q: any) => { if (t === p && q.isNavigationRequest() && q.frame() === t.mainFrame()) loads++; });
      tabs.push(t);
      return t;
    };
    p = await tab();
    for (const [i, one] of sites.entries()) {
      [site, release] = one === NEXT ? [now, 2] : [one, 1];
      const zones = zonesOf(site);
      loads = 0;
      own.length = 0;
      const began = Date.now(), patience = what === BUSY && !i ? 40_000 : what === BUSY ? 5000 : 12_000;
      if (what === BUSY && i) busy = began + 7000;
      if (what === LEFT && i) p = i === 1 ? await tab() : tabs[0];
      // Somebody who comes back, and not one who loads again: only then the browser would take the old page.
      if (what === SOON && i === 1) { p = await tab(); await tabs[0].close(); }
      if (i && !((what === LEFT || what === SOON) && i === 1)) await p.reload().catch(() => {}); else await p.goto(`http://127.0.0.1:${port}/`).catch(() => {});
      if (what === LOST && !i) { await sleep(6000); lost = false; continue; }
      let there: any = null;
      const fine = () => there?.isolated && there.said === 'runs' && there.zones === zones && there.release === release && there.world === release;
      while (!fine() && Date.now() - began < patience) {
        await sleep(300);
        if (what === BUSY) words ||= /Rate limit[^<]*/.exec(await p.content().catch(() => ''))?.[0] ?? '';
        there = await p.evaluate(`({ isolated: crossOriginIsolated, said: window.said ?? 'no engine', release: window.release, world: window.world, zones: document.querySelectorAll('#menu .card').length })`).catch(() => null);
      }
      const visit = ['first visit', 'second visit', 'third visit'][i], most = i ? 1 : what === BUSY ? 9 : 2;
      if (!fine()) wrong.push(`${visit}: ${there ? `shared memory ${there.isolated ? 'yes' : 'no'}, ${there.zones} of ${zones} zones in the menu, worker ${there.said}, code of release ${there.release} and world of release ${there.world} on the page of ${release}` : 'the page gives no answer'}`);
      await sleep(1500);                         // a page that loads itself once more, and the cache runs out
      if (words) wrong.push(`${visit}: the server's own words stand there: ${words}`);
      if (loads > most) wrong.push(`${visit}: ${loads} loads`);
      if (what === 'loaded again' && i && own.length) wrong.push(`${visit}: asks again for ${[...new Set(own)].join(', ')}`);
    }
  } finally {
    await context.close();
    server.close();
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
  if (wrong.length) bad++;
  console.log(`${wrong.length ? 'WRONG' : 'ok   '} ${name}, ${what}${wrong.map((w) => `\n        ${w}`).join('')}`);
}
console.log(bad ? `${bad} wrong` : 'All right: whoever comes back finds the page.');
process.exit(bad ? 1 : 0);

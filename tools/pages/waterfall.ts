// What happens when on the way from the first byte to Play, as a waterfall, and whether it meets the goals.
//
//   PLAYWRIGHT=/path/to/playwright-core node tools/pages/waterfall.ts <built page> <shard files> [options]
//   ... node tools/pages/waterfall.ts <old page> <its files> <new page> <its files> [options]
//
// A folder that `prepare.ts` made goes too, as <out>/site and <out>/data: that is a page that is online already.
// One page by itself: right or wrong, and no times to quote. How long something takes depends on what else this
// Mac does. Two pages: they take turns, and only then there are times (`tools/flight/src/pair.ts` decides).
//
//   --browser safari,chrome   which engines; both by themselves
//   --mbit 50                 the line, for everything together; 0: as fast as this Mac
//   --delay 100               milliseconds until an answer begins, and so much more on a new connection
//   --slow 1                  page and graphics process so many times slower (tools/flight/native/slow.c)
//   --visits 2                the second one finds what the first one left on disk
//   --size computer           computer or phone (all 1206 x 2622 pixels of an iPhone 17 Pro); Safari's engine takes phone by itself
//   --limit 240               seconds for one visit
//   --each 4                  with two pages: so many pairs of visits, at least 3
//   --until ready             fly: ends as soon as one can fly
//   --judge                   fails when a goal isn't met
//   --hold                    fails when a goal isn't met that was met before (HELD); publish.sh asks for that. With two pages:
//                             when the new one misses it in most visits and the old one, in turns with it, doesn't, at any load
//   --hang data/x.wshard      the first request for that file never gets an answer; with :5000 at its end
//                             it stops after so many bytes, with @8000 it comes so many milliseconds late
//   --hang-new index.html@1000 the same, but with two pages and for the new one only: does this script find a second?
//   --memory                  what each process is made of whenever it holds more than before (`footprint`, slow)
//   --no-card                 without a graphics card and out of turn: the engine stops soon, the download is judged
//
// It needs the real graphics card, so it stands in the shared line (out/flight/running). The page is served
// as GitHub Pages does it (`line.ts`), and every thread says itself what it does (`ear.js`). The report goes
// to out/start/<time>/: waterfall.md to read, and all that was heard as JSON.
import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { cpus, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { helper } from '../flight/src/native.ts';
import { code, hand, RULES, type Said, takeTurns, timeless, told as sideBySide, WHY } from '../flight/src/pair.ts';
import { heldByParent, takeTurn } from '../flight/src/steps.ts';
import { temporary } from '../flight/src/temp.ts';
import { BIN, serve, type Asked, type Site } from './line.ts';
import { forget, kept, portOf } from './origins.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const { values: o, positionals } = parseArgs({ allowPositionals: true, options: {
  browser: { type: 'string', default: 'safari,chrome' }, mbit: { type: 'string', default: '50' }, delay: { type: 'string', default: '100' }, slow: { type: 'string', default: '1' },
  visits: { type: 'string', default: '2' }, size: { type: 'string' }, limit: { type: 'string', default: '240' }, each: { type: 'string', default: String(RULES.each) }, 'hang-new': { type: 'string' }, until: { type: 'string', default: 'ready' }, judge: { type: 'boolean', default: false }, hold: { type: 'boolean', default: false }, query: { type: 'string', default: '' }, memory: { type: 'boolean', default: false }, hang: { type: 'string', default: '' }, 'no-card': { type: 'boolean', default: false },
} });
/** Built page, shard files, and what comes after the page's address: `dist?shaders=1`. */
const pages = positionals.flatMap((p, i) => (i % 2 ? [] : [[p.split('?')[0]!, positionals[i + 1]!, p.includes('?') ? p.slice(p.indexOf('?')) : ''] as const]));
if (!pages.length || positionals.length % 2) throw new Error('Usage: waterfall.ts <built page> <shard files> ... [options], see the top of the file');
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core');
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
/** With more than five threads waiting for each core, seconds say something about the Mac and nothing about the page. */
// More than two jobs a core: on 24 December the page online and the new one both took 0.8 to 1.7 s in Safari's engine at load 50, in turns.
const swamped = (v: Visit) => v.load > 2 * cpus().length;
/** By how many seconds the world was asked for after the page itself. Together with it is the right order, and that
 *  holds at any speed: the page's code can't have asked by then. */
const after = (v: Visit) => { const first = (is: (name: string) => boolean) => Math.min(...v.asked.filter((a) => is(a.name)).map((a) => a.at)); return (first((n) => n.startsWith('data/')) - first((n) => n === 'page.html')) / 1000; };
/** By how many seconds the browser itself was late: until it asks for index.html, nothing of the page can run. On 25 December,
 *  at load 13, that took Safari's engine 0.32 to 0.84 s, with the page online and with the new one alike. */
const before = (v: Visit) => (Math.min(...v.asked.filter((a) => a.name === 'index.html').map((a) => a.at)) - v.began) / 1000;
/** What the page may take from there until the world starts to come, and by how much it may ask for the world later than for
 *  itself. Releases 42 and 43 took 0.43 to 0.50 s at any load from 12 to 51, and asked at most 0.01 s later. */
const OWN = 0.55, TOGETHER = 0.05;
/** They stand in the table with their seconds, also for a single visit: they say whose time it was. */
const BROWSER = '  the browser, before it asked', PAGE = '  the page, from there on', ASKED = 'World asked for after the page';
/** Known until release 38: the first 32 KB of the zone one starts in come twice. Then 0.05 goes back to 0.01.
 *  Goals that have been reached, and that no release may lose again. A busy Mac gets a quarter of a second. */
const HELD: Record<string, (now: string) => boolean> = { 'World starts to come': (now) => parseFloat(now) <= 0.75, [ASKED]: (now) => parseFloat(now) <= TOGETHER, 'Downloaded twice': (now) => parseFloat(now) < 0.05 };
const mbit = Number(o.mbit) || null, delay = Number(o.delay), slower = Number(o.slow), limit = Number(o.limit) * 1000;

type Event = [kind: string, name: string, from: number, to: number | null, more: any];
interface Visit { browser: string; visit: number; began: number; events: { thread: string; load: number; e: Event }[]; asked: Asked[]; site: Site; ended: number; why: string; load: number; most: { page: number; card: number }; weights: [at: number, page: number, card: number][]; made: Made[]; /** When this program itself, and with it the line, stood still, and for how long. */ hung: [at: number, ms: number][] }
/** What the system says a process is made of, in MB. */
interface Made { what: string; at: number; bytes: number; parts: [name: string, mb: number][] }
interface Row { name: string; from: number; to: number; note: string }

// ---- one visit -----------------------------------------------------------------------------------

/** Asked beside everything else: this program is also the server, and while it waits for an answer the line stands still. */
const ask = (what: string, how: string[]) => new Promise<string>((go) => { execFile(what, how, { encoding: 'utf8', maxBuffer: 1 << 26 }, (_, said) => go(said ?? '')); });
/** Safari's own processes, of Playwright. macOS starts them, so they aren't this program's children. */
const webkits = async () => (await ask('ps', ['-axo', 'pid=,comm='])).split('\n').flatMap((l) => { const m = l.match(/^\s*(\d+) .*ms-playwright.*com\.apple\.WebKit\.(WebContent|GPU)[^/]*$/); return m ? [{ pid: Number(m[1]), card: m[2] === 'GPU' }] : []; });
/** Chrome's: children of the one that has this profile. */
const chromes = async (profile: string) => {
  const all = (await ask('ps', ['-axwwo', 'pid=,ppid=,command='])).split('\n').flatMap((l) => { const m = l.match(/^\s*(\d+)\s+(\d+) (.*)$/); return m ? [{ pid: Number(m[1]), parent: Number(m[2]), text: m[3]! }] : []; });
  const main = all.find((p) => p.text.includes(`--user-data-dir=${profile}`) && !p.text.includes('--type='))?.pid;
  return all.filter((p) => p.parent === main && /--type=(renderer|gpu-process)/.test(p.text)).map((p) => ({ pid: p.pid, card: p.text.includes('--type=gpu-process') }));
};

async function browse(browser: 'safari' | 'chrome', site: Site, picture: string, query: string): Promise<Visit[]> {
  const phone = (o.size ?? (browser === 'safari' ? 'phone' : 'computer')) === 'phone', profile = temporary('waterfall-'), before = new Set((await webkits()).map((w) => w.pid));
  const context = await pw[browser === 'safari' ? 'webkit' : 'chromium'].launchPersistentContext(profile, {
    headless: true, ...(browser === 'chrome' ? { channel: 'chrome', args: ['--mute-audio', '--use-mock-keychain', '--password-store=basic', site.trust, ...(o['no-card'] ? ['--disable-gpu'] : [])] } : { ignoreHTTPSErrors: true }),
    ...(phone ? { viewport: { width: 402, height: 874 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: PHONE } : { viewport: { width: 1496, height: 752 }, deviceScaleFactor: 2 }),
  });
  const slowed = new Map<number, ChildProcess>(), visits: Visit[] = [];
  // Playwright's recorder keeps a copy of every answer in the page, up to 200 MB. A person's browser has none.
  if (browser === 'safari') {
    const first = context.pages()[0] as any, session = first?._connection?.toImpl?.(first)?.delegate?._session, kind = session && Object.getPrototypeOf(session), send = kind?.send;
    if (!send) console.log("Playwright's recorder can't be kept off: the page's memory is up to 200 MB too high.\n");
    else kind.send = function (what: string, ...more: unknown[]) { return what === 'Network.enable' ? Promise.resolve({}) : send.call(this, what, ...more); };
  }
  let over = false, most = { page: 0, card: 0 }, weights: [at: number, page: number, card: number][] = [], made: Made[] = [];
  try {
    // Like a person's browser, or there is no menu.
    await context.addInitScript(`Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });`);
    /** The pages' processes and the one for graphics, of this browser alone. */
    const processes = async () => (browser === 'chrome' ? await chromes(profile) : (await webkits()).filter((p) => !before.has(p.pid)));
    const every = async (ms: number, what: () => Promise<void>) => { while (!over) { await what(); await sleep(ms); } };
    // What Activity Monitor shows, read from outside twice a second, so it costs the page nothing.
    void every(500, async () => {
      const held: Record<string, number> = {}, large: Record<string, [pid: number, bytes: number]> = {}, all = await processes(), said = all.length ? await ask(helper('ru'), all.map((p) => String(p.pid))) : '';
      for (const l of said.split('\n').filter(Boolean)) { const [pid, now] = l.split(' ').map(Number), what = all.find((p) => p.pid === pid)!.card ? 'card' : 'page'; most[what] = Math.max(most[what], now!); held[what] = (held[what] ?? 0) + now!; if (now! > (large[what]?.[1] ?? 0)) large[what] = [pid!, now!]; }
      if (said) weights.push([Date.now(), held.page ?? 0, large.card?.[1] ?? 0]); // one process for graphics: a second is somebody else's browser
      // Reading a whole process takes a second, so only when it has grown by a twentieth, and once a little later.
      if (o.memory) for (const [what, [pid, now]] of Object.entries(large)) {
        const last = made.findLast((m) => m.what === what);
        if (now < 100e6 || (last && now < last.bytes * 1.05 && Date.now() - last.at < 15_000)) continue;
        const text = await ask('footprint', ['-p', String(pid)]);
        made.push({ what, at: Date.now(), bytes: now, parts: text.split('\n').flatMap((l) => { const m = l.match(/^\s*([\d.]+) (KB|MB|GB)\s.*?\s\d+\s{2,}(\S.*)$/); return m ? [[m[3]!, Number(m[1]) * { KB: 1e-3, MB: 1, GB: 1000 }[m[2] as 'KB']!] as [string, number]] : []; }).filter(([name, mb]) => mb >= 5 && name !== 'TOTAL') });
      }
    });
    if (slower > 1) {
      void every(250, async () => {
        for (const { pid } of await processes()) if (!slowed.has(pid)) slowed.set(pid, spawn(helper('slow'), [String(pid), String(slower)], { stdio: ['pipe', 'ignore', 'ignore'] }));
      });
    }
    for (let visit = 1; visit <= Number(o.visits); visit++) {
      const p = await context.newPage(), asked = site.asked.length, heard = site.heard.length, began = Date.now();
      let ended = 0, why = '', crashed = '';
      most = { page: 0, card: 0 };
      weights = [];
      made = [];
      p.on('crash', () => { crashed = 'the page crashed'; });
      void p.goto(`${site.url}${query || o.query}`, { waitUntil: 'commit' }).catch(() => {});
      const of = (name: string) => site.heard.slice(heard).flatMap((h) => h.heard).filter(([k, n]) => k === 'screen' && n === name).at(-1)?.[4]?.value;
      while (Date.now() - began < limit) {
        await sleep(100);
        why = crashed || of('fault') || '';
        if (why) break;
        if (of('can fly') && (o.until === 'fly' || of('state') === 'running')) { ended = Date.now(); break; }
      }
      // What was still on its way comes too, but nobody waits for it for ever.
      for (let quiet = 0; ended && quiet < 10 && Date.now() - began < limit; await sleep(200)) quiet = site.asked.some((a) => !a.cut && a.status === 206 && a.to && Date.now() - a.to < 400) ? 0 : quiet + 1;
      if (!ended && !why) why = `not there after ${limit / 1000} s`;
      await p.screenshot({ path: join(out, `${picture}${browser}-${visit}.png`), timeout: 5000 }).catch(() => {});
      await p.close();
      await sleep(500);
      visits.push({ browser, visit, began, site, ended, why: why.replace(/\s+/g, ' ').slice(0, 300), load: loadavg()[0]!, most: { ...most }, weights, made, hung: site.hung.filter((h) => h[0] >= began), asked: site.asked.slice(asked), events: site.heard.slice(heard).flatMap((h) => h.heard.map((e) => ({ thread: h.thread, load: h.load, e }))) });
    }
  } finally {
    over = true;
    for (const s of slowed.values()) s.stdin?.end();
    await context.close();
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
  return visits;
}

// ---- what it means -------------------------------------------------------------------------------

/** On disk a zone's file is named by the first half of its root hash. */
const ZONES = new Map(pages.flatMap(([, data]) => readdirSync(data).filter((n) => n.endsWith('.wshard')).map((n) => {
  const file = openSync(join(data, n), 'r'), hash = Buffer.alloc(16);
  readSync(file, hash, 0, 16, 224);
  closeSync(file);
  return [hash.toString('hex'), n.slice(0, -7)] as const;
})));
const ZONE = /^data\/(.*)\.(wshard|tables)$/;
interface Facts { rows: Row[]; marks: [name: string, goal: string, now: string, ok: boolean | null][]; line: string; end: number; /** Bytes on the line until one could fly. */ until: number }

function understand(v: Visit): Facts {
  const t = (at: number) => (at - v.began) / 1000, rows: Row[] = [];
  const add = (name: string, from: number, to: number, note = '') => rows.push({ name, from: t(from), to: t(to), note });
  const group = (name: string, list: { from: number; to: number }[], note: (n: number) => string) => { if (list.length) add(name, Math.min(...list.map((l) => l.from)), Math.max(...list.map((l) => l.to)), note(list.length)); };
  const mb = (b: number) => `${(b / 1e6).toFixed(b < 1e6 ? 2 : 1)} MB`;
  const loads = [...new Set(v.events.filter((x) => x.thread === 'page').map((x) => x.load))].sort((a, b) => a - b);
  loads.forEach((l, i) => add(`page, load ${i + 1}`, l, loads[i + 1] ?? Math.max(...v.events.filter((x) => x.load === l).map((x) => x.e[3] ?? x.e[2]))));
  // The line: small files together, the engine, the world file each time, and each zone.
  const from = (a: Asked) => a.at, sent = v.asked.filter((a) => a.sent), names = (list: Asked[]) => [...new Set(list.map((a) => a.name))];
  const engine = /(client.*\.(js|wasm)|worker.*\.js|download.*)$/, small = sent.filter((a) => !a.name.startsWith('data/') && !engine.test(a.name));
  const line = (name: string, list: Asked[]) => group(`line: ${name}`, list.map((a) => ({ from: from(a), to: a.to ?? a.at })), (n) => `${mb(list.reduce((s, a) => s + a.sent, 0))}${n > 1 ? ` in ${n} requests` : ''}`);
  line('page and pictures', small);
  for (const n of names(sent.filter((a) => engine.test(a.name)))) line(n, sent.filter((a) => a.name === n));
  sent.filter((a) => a.name.endsWith('.wsworld')).forEach((a, i) => line(`world file, time ${i + 1}`, [a]));
  for (const n of [...new Set(sent.flatMap((a) => ZONE.exec(a.name)?.[1] ?? []))]) line(n, sent.filter((a) => ZONE.exec(a.name)?.[1] === n));
  // The threads.
  const ends = (kind: string) => v.events.filter((x) => x.e[0] === kind).map((x) => ({ thread: x.thread, name: x.e[1], from: x.e[2], to: x.e[3] ?? x.e[2], more: x.e[4] }));
  const role = (thread: string) => thread.replace(/ \w{3}$/, '');
  for (const w of ends('script').filter((s) => s.thread !== 'page')) {
    const began = v.events.filter((x) => x.e[0] === 'begin' && x.e[1] === `worker ${role(w.thread)}` && x.e[2] <= w.from).at(-1);
    add(`worker ${w.thread} starts`, began?.e[2] ?? w.from, w.from);
  }
  for (const w of ends('wasm').filter((w) => w.to - w.from > 5)) add(`${role(w.thread)}: wasm ${w.name}`, w.from, w.to, w.more?.holds ? 'holds its thread' : '');
  for (const c of ends('card')) add(`card: ${c.name}`, c.from, c.to, c.more?.failed ?? '');
  group('card: pipelines', ends('pipeline'), (n) => `${n} of them`);
  const pipes = ends('pipeline'), first = pipes.length ? Math.min(...pipes.map((p) => p.from)) : 0;
  const names25 = pipes.filter((p) => p.name !== 'unnamed' && p.from - first < 60_000);
  if (names25.length && names25.length < pipes.length) group('card: named pipelines', names25, (n) => `${n} of them`);
  for (const key of ['write', 'read', 'flush']) { const d = ends('disk').filter((x) => x.name === key); group(`disk: ${key}`, d, () => `${mb(d.reduce((s, x) => s + (x.more?.bytes ?? 0), 0))}, ${Math.round(d.reduce((s, x) => s + (x.more?.ms ?? 0), 0))} ms, longest ${Math.round(Math.max(...d.map((x) => x.more?.longest ?? 0)))} ms`); }

  const screen = (name: string) => v.events.filter((x) => x.e[0] === 'screen' && x.e[1] === name).map((x) => ({ at: x.e[2], value: x.e[4]?.value }));
  const fly = screen('can fly').find((s) => s.value)?.at, whole = screen('state').find((s) => s.value === 'running')?.at, early = screen('early').find((s) => s.value)?.at, ready = screen('ready').find((s) => s.value)?.at;
  const zones = sent.filter((a) => ZONE.test(a.name)), world = sent.filter((a) => a.name.startsWith('data/')), last = Math.max(0, ...world.map((a) => a.to!));
  const until = whole ?? fly ?? (v.ended || v.began + limit);
  /** Until then somebody looks at the loading screen. */
  const waits = fly ?? until;
  for (const [name, at] of [['one can fly', fly], ['"Fly early" works', early], ['Play works', ready], ['all is sharp', whole]] as const) if (at) add(`* ${name}`, at, at);

  // How full the line was, from the first second to the last byte.
  const bins = [...v.site.filled].filter(([at]) => at >= v.began && at < v.began + limit), room = mbit ? mbit * 125 * BIN : 0;
  const full = (a: number, b: number) => { const n = Math.max(1, Math.round((b - a) / BIN)); return room ? bins.filter(([at]) => at >= a && at < b).reduce((s, [, x]) => s + x, 0) / (n * room) : NaN; };
  const held = [...v.site.held].filter(([at]) => at >= v.began + 1000 && at < last).reduce((s, [, x]) => s + x, 0);
  const lineEnd = Math.max(last, ...sent.map((a) => a.to!), v.began + 1000), each = Math.ceil(t(lineEnd) / 100) * 1000;
  const chart = room ? [...Array(Math.ceil(t(lineEnd) * 1000 / each))].map((_, i) => ' ▁▂▃▄▅▆▇█'[Math.round(Math.min(1, full(v.began + i * each, v.began + (i + 1) * each)) * 8)]).join('') : '';

  // The same bytes of a file twice.
  let twice = 0;
  const again: string[] = [];
  // A browser asks for a service worker's file again to see if it is new.
  for (const n of names(sent).filter((n) => n !== 'isolate.js')) {
    const parts = sent.filter((a) => a.name === n).map((a) => [a.start, a.end, a.sent] as const).sort((a, b) => a[0] - b[0]);
    let to = 0, more = 0;
    for (const [a, b, s] of parts) { const same = Math.max(0, Math.min(b, to) - a); if (b > a) more += s * same / (b - a); to = Math.max(to, b); }
    if (more > 1000) { twice += more; again.push(`${n} ${mb(more)}`); }
  }
  // Tasks of the page's thread; Chrome says so itself, elsewhere its own timer shows it.
  const page = (kind: string) => ends(kind).filter((x) => x.thread === 'page' && x.from < until);
  const long = v.browser === 'chrome' ? page('longtask') : page('busy'), longest = Math.max(0, ...long.map((x) => x.to - x.from)), worst = long.filter((x) => x.to - x.from === longest)[0];
  // The words of the screen, without the clock: the longest time in which nothing on it changed.
  const words = screen('words').filter((w) => w.at < waits);
  let still = 0, stillAt = 0;
  [...words.map((w) => w.at), waits].forEach((at, i, all) => { const was = i ? all[i - 1]! : v.began; if (at - was > still) { still = at - was; stillAt = was; } });
  const s = (at: number | undefined) => (at ? `${t(at).toFixed(1)} s` : 'never');
  // The menu looks at the start of the world file and drops the rest: that isn't the download.
  const firstZone = Math.min(...zones.map((z) => z.from!)), firstWorld = Math.min(...world.filter((z) => ZONE.test(z.name) || z.name.startsWith('data/begin.') || !z.cut).map((z) => z.from!));
  const own = sent.filter((a) => !a.name.startsWith('data/')).reduce((x, a) => x + a.sent, 0);
  // A phone ends a page that takes too much; nobody knows its limit, so there is no goal.
  const memory: Facts['marks'] = [['Most memory, page and workers', '', mb(v.most.page), null], ['Most memory, graphics process', '', mb(v.most.card), null]];
  const marks: Facts['marks'] = v.visit === 1 ? [
    ['World starts to come', '0.5 s', Number.isFinite(firstWorld) ? `${t(firstWorld).toFixed(2)} s` : 'never', firstWorld - v.began <= 500],
    [BROWSER, '', `${before(v).toFixed(2)} s`, null],
    [PAGE, `${OWN} s`, Number.isFinite(firstWorld) ? `${(t(firstWorld) - before(v)).toFixed(2)} s` : 'never', null],
    [ASKED, `${TOGETHER} s`, Number.isFinite(after(v)) ? `${after(v).toFixed(3)} s` : 'never', after(v) <= TOGETHER],
    ['Zones start to come', '', Number.isFinite(firstZone) ? s(firstZone) : 'never', null],
    ['One can fly', '', s(early ?? fly), null],
    ['All is there', '', s(ready ?? whole), null],
    ['Last byte of the world', '', last ? s(last) : 'never', null],
    ['Line full, second 1 to last byte', '90%', room ? `${Math.round(full(v.began + 1000, last) * 100)}%` : 'no limit', room ? full(v.began + 1000, last) >= 0.9 : null],
    ['  this program itself stood still', '', `${(v.hung.reduce((s, [, ms]) => s + ms, 0) / 1000).toFixed(1)} s`, null],
    ['  not taken by the browser', '', room ? `${Math.round(held / Math.max(1, (last - v.began - 1000) / BIN * room) * 100)}%` : '', null],
    ['Longest task of the page', '50 ms', `${Math.round(longest)} ms`, longest <= 50],
    ['Longest time nothing changes', '1 s', `${(still / 1000).toFixed(1)} s`, still <= 1000],
    ...memory,
    ['Downloaded twice', '0', mb(twice), twice < 1000],
  ] : [
    // The page itself has to come, or nobody would ever get the next release.
    ['Downloads of page and engine', '0.03', mb(own), own < 30_000],
    ['Downloads of the world', '0', mb(world.reduce((x, a) => x + a.sent, 0)), !world.length],
    ['One can fly', '3 s', s(early ?? fly), !!(early ?? fly) && (early ?? fly)! - v.began <= 3000],
    ['All is there', '', s(ready ?? whole), null],
    ['Longest task of the page', '50 ms', `${Math.round(longest)} ms`, longest <= 50],
    ['Longest time nothing changes', '1 s', `${(still / 1000).toFixed(1)} s`, still <= 1000],
    ...memory,
  ];
  // Which loader had how much to read until one could fly: one that has most of it makes the others wait.
  const loaders = Object.entries(Object.groupBy(v.events.filter((x) => x.e[0] === 'disk' && x.e[1] === 'read' && x.e[2] < waits), (x) => x.thread)).map(([thread, list]) => {
    const each: Record<string, number> = {};
    for (const x of list!) for (const [file, bytes] of Object.entries(x.e[4]?.files ?? {})) each[file] = (each[file] ?? 0) + (bytes as number);
    const long = v.events.filter((x) => x.thread === thread && x.e[0] === 'busy' && x.e[2] < waits).reduce((s, x) => s + x.e[3]! - x.e[2], 0);
    return `${thread}: read ${mb(Object.values(each).reduce((s, b) => s + b, 0))}, last at ${t(Math.max(...list!.map((x) => x.e[3]!))).toFixed(1)} s, busy ${(long / 1000).toFixed(1)} s (${Object.entries(each).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([f, b]) => `${ZONES.get(f.slice(0, 32)) ?? f.slice(0, 12)} ${(b / 1e6).toFixed(0)}`).join(', ')})`;
  });
  // Memory each few seconds: when it grows says what takes it.
  const every = Math.max(1, Math.ceil(v.weights.length / 16)), memories = v.weights.filter((_, i) => i % every === 0).map(([at, p, c]) => `${t(at).toFixed(0)} s ${(p / 1e6).toFixed(0)}+${(c / 1e6).toFixed(0)}`);
  // The page's own books: its heaps and what it has on the card, and beside that what the system finds.
  const cards = v.events.filter((x) => x.e[0] === 'card memory'), top = cards.reduce<typeof cards[number] | undefined>((a, x) => (!a || x.e[4].bytes > a.e[4].bytes ? x : a), undefined);
  const heaps = Object.entries(Object.groupBy(v.events.filter((x) => x.e[0] === 'heap'), (x) => x.thread)).map(([thread, list]) => `${thread} ${mb(Math.max(...list!.map((x) => x.e[4].bytes)))}`);
  const books = (x: typeof cards[number]) => `${mb(x.e[4].bytes)} at ${t(x.e[2]).toFixed(1)} s: ${Object.entries(x.e[4].by as Record<string, number>).slice(0, 14).map(([n, b]) => `${n} ${(b / 1e6).toFixed(0)}`).join(', ')}`;
  const written = cards.map((x) => [x.e[2], x.e[4].written] as const).sort((a, b) => b[1] - a[1])[0];
  const ledger = [heaps.length ? `Heaps at most: ${heaps.join(', ')}` : '', top ? `On the card at most ${books(top)}` : '', top && cards.at(-1) !== top ? `On the card at the end ${books(cards.at(-1)!)}` : '', written ? `Most written to the card in a fifth of a second: ${mb(written[1])} at ${t(written[0]).toFixed(1)} s` : '',
    ...v.made.map((m) => `${m.what === 'card' ? 'graphics' : 'page'} ${t(m.at).toFixed(1)} s, ${(m.bytes / 1e6).toFixed(0)} MB: ${m.parts.slice(0, 9).map(([n, x]) => `${n} ${x.toFixed(0)}`).join(', ')}`)];
  const notes = [chart && `Line, one sign for ${each / 1000} s: |${chart}|`, again.length ? `Twice: ${again.join(', ')}` : '', worst ? `Longest task at ${t(worst.from).toFixed(1)} s ${worst.name}` : '', still > 1000 ? `Nothing changes from ${t(stillAt).toFixed(1)} s on` : '', v.why ? `STOPPED: ${v.why}` : '', ...ends('error').slice(0, 5).map((e) => `error in ${e.thread}: ${e.more?.why}`), ...loaders, memories.length ? `Memory in MB, page + graphics: ${memories.join(', ')}` : '', ...ledger];
  return { rows: rows.sort((a, b) => a.from - b.from || a.to - b.to), marks, line: notes.filter(Boolean).join('\n'), end: Math.max(...rows.map((r) => r.to)), until: early ?? fly ? bins.filter(([at]) => at < (early ?? fly)!).reduce((s, [, x]) => s + x, 0) : NaN };
}

/** The goals whose numbers are worth setting side by side, by short names. */
const SIDE: Record<string, string> = { 'World starts to come': 'world starts', 'One can fly': 'one can fly', 'All is there': 'all is there', 'Last byte of the world': 'last byte', 'Longest task of the page': 'longest task', 'Longest time nothing changes': 'nothing moves', 'Most memory, page and workers': 'memory, page', 'Most memory, graphics process': 'memory, card' };
/** The goals that were met before and aren't in this visit. */
const missed = (f: Facts) => f.marks.filter(([goal, , now]) => HELD[goal] && !HELD[goal](now));
/** The world came late only because the browser itself started late: the page asked for it at once. */
const metByPage = (goal: string, now: string, v: Visit) => goal === 'World starts to come' && v.visit === 1 && parseFloat(now) - before(v) <= OWN && after(v) <= TOGETHER;
/** What one browser saw at one address, for whoever sets it beside the other page. */
function said(visits: Visit[], facts: Facts[]): Said {
  const v = visits[0]!, phone = (o.size ?? (v.browser === 'safari' ? 'phone' : 'computer')) === 'phone', numbers: Record<string, number> = {};
  facts.forEach((f, i) => {
    const again = i ? 'again ' : '';
    if (f.until > 0) numbers[`${again}until flying, MB`] = f.until / 1e6;
    for (const [name, , now] of f.marks) { const m = /^([\d.]+) (s|ms|MB)$/.exec(now); if (SIDE[name] && m) numbers[`${again}${SIDE[name]}, ${m[2]}`] = Number(m[1]); }
  });
  // Without a card the engine stops soon, and is meant to.
  return { address: v.site.url, browser: v.browser === 'safari' ? "Safari's engine" : 'Chrome', size: `${phone ? '402x874' : '1496x752'}${slower > 1 ? `, ${slower} times slower` : ''}`, mbit, delay, wrong: o['no-card'] ? [] : visits.flatMap((x) => (x.why ? [x.why] : [])), numbers };
}

const WIDE = 40;
/** `whole`: with every time. That is for looking into one visit, and never for saying how fast a page is. */
function told(v: Visit, f: Facts, whole: boolean): string {
  const sign = (x: number) => Math.min(WIDE - 1, Math.floor(x / f.end * WIDE));
  const bar = (r: Row) => (r.name.startsWith('*') ? `${' '.repeat(sign(r.from))}*` : ' '.repeat(sign(r.from)) + '█'.repeat(Math.max(1, sign(r.to) - sign(r.from) + (r.to > r.from ? 1 : 0)))).padEnd(WIDE).slice(0, WIDE);
  return [`## ${v.browser === 'safari' ? "Safari's engine" : 'Chrome'}, ${v.visit === 1 ? 'first visit' : 'next visit'}`, '', `Load average ${v.load.toFixed(0)} on ${cpus().length} cores.`, '',
    '| Goal                             | Goal   | Now      | Met |', '|----------------------------------|-------:|---------:|-----|',
    ...(whole ? f.marks : f.marks.map(([n, g, now, ok]) => [n, g, now === 'never' || [BROWSER, PAGE, ASKED].includes(n) ? now : timeless(now), ok] as const)).map(([n, g, now, ok]) => `| ${n.padEnd(32)} | ${g.padStart(6)} | ${now.padStart(8)} | ${(ok === null ? '' : ok ? 'yes' : 'NO').padEnd(3)} |`), '', ...(whole ? [f.line, '',
    '```', `${'seconds from the opening'.padEnd(30)}    from      to  |${'0'.padEnd(WIDE - 6)}${f.end.toFixed(1).padStart(6)}|`,
    ...f.rows.map((r) => `${r.name.slice(0, 30).padEnd(30)} ${r.from.toFixed(2).padStart(7)} ${r.to.toFixed(2).padStart(7)}  |${bar(r)}| ${r.note}`), '```', ''] : [])].join('\n');
}

// ---- all of it -----------------------------------------------------------------------------------

const out = join(root, 'out/start', new Date().toISOString().slice(0, 19).replaceAll(':', '-'));
mkdirSync(out, { recursive: true });
const text: string[] = [`# The start, ${new Date().toISOString().slice(0, 16)}`, '', `Line ${mbit ?? 'without limit'}${mbit ? ' Mbit/s' : ''}, ${delay} ms delay, processor ${slower > 1 ? `${slower} times slower` : 'as it is'}.`, ''];
const say = (part: string) => { text.push(part); console.log(part); writeFileSync(join(out, 'waterfall.md'), text.join('\n')); };
/** With every time in it, for whoever looks for a cause. Its first line says what it isn't. */
const timeline: string[] = ['ONE VISIT, NOT A MEASUREMENT: nothing here may be quoted or set beside another page. For that give this script two pages.', ''];
const sites: Site[] = [];
let bad = 0, lost = 0, ends = 0;
try {
  if (pages.length > 2) { console.log('NO NUMBER: only two pages can take turns, the old one and the new one.'); process.exit(3); }
  const RUN = join(process.env.REPO ?? root, 'out/flight/running'), open = async ([dist, data]: readonly [string, string, string]) => { const s = await serve(dist, data, join(root, 'out/start'), !o['no-card']); sites.push(s); return s; };
  if (pages.length === 1) await open(pages[0]!);
  for (let heard = ''; !o['no-card'] && !heldByParent(RUN);) {
    const before = takeTurn(RUN, undefined, 'timing');
    if (!before) break;
    if (before.other !== heard) console.log(`waiting for ${(heard = before.other).slice(0, 150)}`);
    await sleep(2000);
  }
  const names = o.browser.split(',') as ('safari' | 'chrome')[];
  // Old and new in turns, each visit at an address where nobody has been.
  if (pages.length === 2) for (const browser of names) {
    let n = 0;
    const misses = { old: [] as string[][], new: [] as string[][] };
    const { visits, verdict } = await takeTurns(async (side) => {
      const page = pages[side === 'old' ? 0 : 1]!, since = Date.now();
      // Safari's engine keeps a page's disk by address, even when its profile was new. Then this one isn't new, and the next is tried.
      let site = await open(page);
      for (let tries = 0; browser === 'safari' && kept(portOf(site.url)).length; site = await open(page)) { site.close(); if (++tries > 20) throw new Error('no address where nobody has been'); }
      try {
        site.line(mbit, delay, (side === 'new' && o['hang-new']) || o.hang);
        const seen = await browse(browser, site, `${++n}-${side}-`, page[2]), facts = seen.map(understand);
        seen.forEach((v, i) => { const { site: _, ...all } = v; writeFileSync(join(out, `${n}-${side}-${browser}-${v.visit}.json`), JSON.stringify({ ...all, facts: facts[i], filled: [...site.filled] })); });
        misses[side].push([...new Set(seen.flatMap((v, i) => missed(facts[i]!).filter(([goal, , now]) => !metByPage(goal, now, v)).map(([goal]) => goal)))]);
        return said(seen, facts);
      } finally { site.close(); if (browser === 'safari' && kept(portOf(site.url)).length) forget(portOf(site.url), since); }
    }, { ...RULES, each: Number(o.each), ...(o.hold ? { share: Infinity } : {}) }, { said: console.log });
    say(`## Old and new in turns: ${browser === 'safari' ? "Safari's engine" : 'Chrome'}\n\nOld: ${pages[0]![0]}${pages[0]![2]}\nNew: ${pages[1]![0]}${pages[1]![2]}\n\n${sideBySide(visits, verdict)}\n`);
    if (!o.hold) { ends = Math.max(ends, code(verdict)); continue; }
    // Both pages have the same busy Mac, so what only the new one misses is its own doing. Whether something came twice doesn't depend on the load.
    for (const goal of Object.keys(HELD)) {
      const [was, now] = [misses.old, misses.new].map((l) => l.filter((x) => x.includes(goal)).length) as [number, number], most = now * 2 > misses.new.length, alike = was * 2 > misses.old.length && goal !== 'Downloaded twice';
      if (most && !alike) { lost++; say(`LOST in ${browser}: "${goal}" is missed in ${now} of ${misses.new.length} visits to the new page, and in ${was} of ${misses.old.length} to the old one.\n`); }
      else if (most) say(`NOT JUDGED in ${browser}: "${goal}" is missed by both pages, at load ${loadavg()[0]!.toFixed(0)}.\n`);
    }
    if (misses.new.length < Number(o.each) || visits.some((v) => v.side === 'new' && v.wrong.length)) { ends = 1; say(`WRONG in ${browser}: the new page had only ${misses.new.length} whole visits.\n`); }
  }
  if (pages.length === 1) for (const browser of names) {
    const site = sites[0]!;
    site.line(mbit, delay, o.hang);
    const seen = await browse(browser, site, '', pages[0]![2]), all = seen.map(understand);
    if (seen.length) hand(said(seen, all));
    for (const [i, visit] of seen.entries()) {
      const facts = all[i]!, { site: _, ...more } = visit;
      for (const [goal, aim, now] of missed(facts)) {
        if (metByPage(goal, now, visit)) { say(`MET BY THE PAGE in ${browser}: the world is asked for together with the page, and starts to come at most ${OWN} s after index.html was asked for. The rest is the browser's own start.\n`); continue; }
        if (goal === 'World starts to come' && visit.visit === 1 && now !== 'never' && swamped(visit) && after(visit) < 0.1) { say(`NOT JUDGED by seconds in ${browser}, at load ${visit.load.toFixed(0)}: the world starts to come later than ${aim}, but in the right order: it is asked for together with the page itself.\n`); continue; }
        lost++; say(`LOST in ${browser}: "${goal}" was met before, and isn't now${now === 'never' ? ': it never happens' : ` (goal ${aim})`}.\n`);
      }
      bad += facts.marks.filter((m) => m[3] === false).length + (visit.why ? 1 : 0);
      writeFileSync(join(out, `${visit.browser}-${visit.visit}.json`), JSON.stringify({ ...more, facts, filled: [...site.filled] }));
      say(told(visit, facts, false));
      timeline.push(told(visit, facts, true)); writeFileSync(join(out, 'one-visit.md'), timeline.join('\n'));
    }
  }
} finally { for (const site of sites) site.close(); }
if (pages.length === 1) console.log(`${WHY}, or this script with two pages.\nWhere the time of this one visit went: ${out}/one-visit.md`);
console.log(`${out}/waterfall.md`);
process.exit(ends || ((o.judge && bad) || (o.hold && lost) ? 1 : 0));

// How long does a first visit take until everything is here? Opens a page in a Chrome that knows nothing (new profile,
// empty cache, empty disk store), without a window and without sound, and waits until all of the world has come.
//
//   node tools/pages/nocache.ts <address, or built page,shard files> ... [options]
//
// With several pages they take turns, there and back again: old, new, new, old. A built page and its files are served
// from this Mac through a line of its own making (`line.ts`), an address is loaded from where it is.
//
//   --times 3        so many visits of each page
//   --mbit 50        the line of the served pages, for everything together; 0: as fast as this Mac
//   --delay 100      milliseconds until an answer begins, and so much more on a new connection
//   --queue 1.2      so many seconds of the line the server sends ahead, and every new answer waits behind that, as from
//                    GitHub Pages on 2026-12-26. 0: all answers share the line alike, which hides what holds others up
//   --from <address> a served page gets the zones and their tables from there, over the real line, such as
//                    https://example.org/data/ : so a page that isn't online yet is measured against the real host
//   --flight 30      as soon as one can fly it goes straight north for so many seconds, 100 m/s and 60 m up, and the
//                    page says ten times a second how many pixels off the worst missing thing is, near by and in view
//   --until fly      ends each visit as soon as one can fly; sharp: as soon as nothing near the start is missing
//   --limit 900      seconds for one visit
//   --json out.json  everything that was measured
//   --root <folder>  whose out/flight/running says who has the graphics card
//
// It says for each visit: seconds until one could fly and until all was here, bytes and requests, how large and how many
// at once, and how long none of them was under way or all only waited. For a real line it also says what went through
// this Mac's network in all, because whoever else loads something takes a share.
import { execFile, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Chrome, SHARP, sleep } from '../flight/src/chrome.ts';
import { helper } from '../flight/src/native.ts';
import { takeTurn } from '../flight/src/steps.ts';
import { temporary } from '../flight/src/temp.ts';
import { serve, type Site } from './line.ts';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: {
  times: { type: 'string', default: '3' }, mbit: { type: 'string', default: '50' }, delay: { type: 'string', default: '100' }, limit: { type: 'string', default: '900' }, until: { type: 'string', default: 'all' }, flight: { type: 'string', default: '0' },
  json: { type: 'string' }, from: { type: 'string' }, queue: { type: 'string', default: '1.2' }, root: { type: 'string', default: join(import.meta.dirname, '../..') },
} });
if (!positionals.length) throw new Error('Usage: nocache.ts <address, or built page,shard files> ... [options], see the top of the file');

interface Ask { url: string; host: string; bytes: number; from: number; first: number; to: number; came: number; conn: string; proto: string; status: number }
/** A part of a zone, beside the page or on another server (`farName`). */
const ZONE = /\.wshard|-[0-9a-f]{16}\.bin/;
interface Visit { page: string; at: string; fly: number | null; /** From then on nothing that one sees at the start is missing, not even 2 pixels of it. */ clear: number | null; /** For so many seconds in all something of it was missing after one could fly. */ lacks: number; /** Nothing more is on its way for the place one starts at, seen or not. */ sharp: number | null; all: number | null; why: string; mb: number; world: number; asks: Ask[]; whole: number; load: number; /** The most that the page's processes and the one for graphics held, in MB. */ most: { page: number; card: number }; stores: Record<string, { ms: number; bytes: number; calls: number }>; /** Seconds in flight, and the pixels. */ flown: [at: number, near: number, seen: number][] }

const through = () => { try { return execFileSync('netstat', ['-ib'], { encoding: 'utf8' }).split('\n').filter((l) => /^en\d.*<Link/.test(l)).reduce((n, l) => n + Number(l.trim().split(/\s+/)[6]), 0); } catch { return 0; } };

const run = (what: string, how: string[]) => new Promise<string>((go) => { execFile(what, how, { encoding: 'utf8', maxBuffer: 1 << 26 }, (_, said) => go(said ?? '')); });
/** The page's processes and the one for graphics, of this browser alone. */
const processes = async (parent: number) => (await run('ps', ['-axwwo', 'pid=,ppid=,command='])).split('\n').flatMap((l) => { const m = l.match(/^\s*(\d+)\s+(\d+) (.*)$/); return m && Number(m[2]) === parent && /--type=(renderer|gpu-process)/.test(m[3]!) ? [{ pid: Number(m[1]), card: m[3]!.includes('--type=gpu-process') }] : []; });

/** North from where one stands. A pose is seconds, cell, metres in it, and the way one looks. */
const FLIGHT = `(() => {
  const CELL = 562.5, e = window.engine2, at = e.place(), poses = [], seconds = ${Number(o.flight)}, seen = window.__seen = { rows: [], over: false };
  for (let i = 0; i <= seconds * 10; i++) {
    const z = at.cell[1] * CELL + at.z - i * 10, cz = Math.round(z / CELL);
    poses.push([i / 10, at.cell[0], cz, at.x, at.y + 60, z - cz * CELL, 0, -0.12]);
  }
  const began = performance.now(), look = setInterval(() => { const b = e.results(true).stream.brain; seen.rows.push([(performance.now() - began) / 1000, b.near_px, b.seen_px]); }, 100);
  const end = () => { clearInterval(look); seen.over = true; };
  e.play({ name: "north", about: "", laps: 1, lapSeconds: seconds, loop: false, poses }).then(end, end);
})()`;

async function visit(name: string, url: string, trust: string[], site: Site | null): Promise<Visit> {
  const chrome = await Chrome.start({ headed: false, width: 1496, height: 752, flags: [SHARP, ...trust] });
  const asks = new Map<string, Ask>(), heard = site?.heard.length ?? 0;
  let over = false;
  try {
    // Workers have workers of their own, and only who listens to each one hears of its requests.
    chrome.cdp.on('Target.attachedToTarget', (p, s) => {
      const to = p.sessionId as string;
      void chrome.cdp.send('Network.enable', {}, to).catch(() => {});
      void chrome.cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, to).catch(() => {}).finally(() => chrome.cdp.send('Runtime.runIfWaitingForDebugger', {}, to).catch(() => {}));
      void s;
    });
    await chrome.send('Network.enable');
    await chrome.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    // Its clock is the same one for all threads.
    let zero = 0;
    const key = (p: any, s?: string) => `${s}/${p.requestId}`;
    chrome.cdp.on('Network.requestWillBeSent', (p, s) => {
      zero ||= p.timestamp;
      const range = /bytes=(\d+)-(\d+)/.exec(p.request.headers.Range ?? p.request.headers.range ?? '');
      asks.set(key(p, s), { url: p.request.url, host: new URL(p.request.url).host, bytes: range ? Number(range[2]) + 1 - Number(range[1]) : 0, from: p.timestamp - zero, first: 0, to: 0, came: 0, conn: '', proto: '', status: 0 });
    });
    chrome.cdp.on('Network.responseReceived', (p, s) => { const a = asks.get(key(p, s)); if (p.response.fromServiceWorker) asks.delete(key(p, s)); else if (a) Object.assign(a, { first: p.timestamp - zero, conn: String(p.response.connectionId), proto: p.response.protocol ?? '', status: p.response.status }); });
    chrome.cdp.on('Network.dataReceived', (p, s) => { const a = asks.get(key(p, s)); if (a) { a.came += p.dataLength; a.to = p.timestamp - zero; } });
    chrome.cdp.on('Network.loadingFinished', (p, s) => { const a = asks.get(key(p, s)); if (a) a.to = p.timestamp - zero; });
    const before = through(), began = Date.now(), v: Visit = { page: name, at: new Date().toTimeString().slice(0, 8), fly: null, clear: null, lacks: 0, sharp: null, all: null, why: '', mb: 0, world: 0, asks: [], whole: 0, load: 0, most: { page: 0, card: 0 }, stores: {}, flown: [] };
    // What Activity Monitor shows, read from outside, so it costs the page nothing.
    void (async () => { while (!over) {
      const all = await processes(chrome.pid), said = all.length ? await run(helper('ru'), all.map((p) => String(p.pid))) : '', now = { page: 0, card: 0 };
      for (const l of said.split('\n').filter(Boolean)) { const [pid, bytes] = l.split(' ').map(Number); now[all.find((p) => p.pid === pid)?.card ? 'card' : 'page'] += bytes! / 1e6; }
      v.most = { page: Math.max(v.most.page, now.page), card: Math.max(v.most.card, now.card) };
      await sleep(500);
    } })();
    await chrome.goto(url);
    let said = 0, flies = false, looked = Date.now();
    while (Date.now() - began < Number(o.limit) * 1000) {
      const now: any = await chrome.evaluate('(() => { const p = window.loadingScreen?.progress?.(); return p && { fly: !!window.engine2?.canFly?.(), off: window.engine2?.canFly?.() ? window.engine2.results(true).stream.brain.seen_px : null, sharp: (window.engine2?.ready && !window.__asked && (window.__asked = 1, window.engine2.ready.then(() => { window.__sharp = 1; }, () => {})), !!window.__sharp), ready: p.ready, fault: p.fault && String(p.fault.text ?? p.fault), got: p.got, total: p.total, trouble: p.trouble }; })()').catch(() => null);
      if (now?.fly || now?.ready) v.fly ??= (Date.now() - began) / 1000;
      if (v.fly && Number(o.flight) && !flies) { flies = true; await chrome.evaluate(FLIGHT); }
      if (flies && !v.flown.length) v.flown = await chrome.evaluate('window.__seen.over ? window.__seen.rows : []');
      if (v.fly && o.until === 'fly' && (!flies || v.flown.length)) break;
      if (now?.fly && !flies && now.off > 2) v.lacks += (Date.now() - looked) / 1000;
      looked = Date.now();
      if (now?.fly && !flies && !v.sharp) v.clear = now.off > 2 ? null : v.clear ?? (Date.now() - began) / 1000;
      if (now?.sharp) v.sharp ??= (Date.now() - began) / 1000;
      if (v.sharp && o.until === 'sharp') break;
      if (now?.ready) { v.all = (Date.now() - began) / 1000; break; }
      if (now?.fault || chrome.crashed) { v.why = chrome.crashed ?? now.fault; break; }
      if (Date.now() - began > (said + 1) * 30_000) console.error(`  ${name}: ${++said * 30} s, ${((now?.got ?? 0) / 1e6).toFixed(0)} of ${((now?.total ?? 0) / 1e6).toFixed(0)} MB ${now?.trouble ?? ''}`);
      await sleep(100);
    }
    if (!v.all && !v.why && o.until === 'all') v.why = 'not all of it in time';
    v.whole = (through() - before) / ((Date.now() - began) / 1000) / 1e6;
    v.load = loadavg()[0]!;
    // The threads count what they read and write on disk (`ear.js`).
    if (site) { await sleep(1500); for (const h of site.heard.slice(heard)) for (const [kind, what,,, more] of h.heard) if (kind === 'disk') { const d = v.stores[what] ??= { ms: 0, bytes: 0, calls: 0 }; d.ms += more?.ms ?? 0; d.bytes += more?.bytes ?? 0; d.calls += more?.calls ?? 0; } }
    v.asks = [...asks.values()];
    // One that was sent on has lost its range on the way.
    if (o.from) for (const a of v.asks) a.bytes ||= a.came;
    v.mb = v.asks.reduce((n, a) => n + a.came, 0) / 1e6;
    v.world = v.asks.filter((a) => ZONE.test(a.url)).reduce((n, a) => n + a.came, 0) / 1e6;
    for (const line of chrome.console.slice(0, 5)) console.error(`  ${line.level}: ${line.text.slice(0, 200)}`);
    return v;
  } finally { over = true; await chrome.close(); }
}

const median = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? NaN;
/** Seconds that at least one of these lasted. */
function covered(spans: [number, number][]): number {
  let sum = 0, end = -Infinity;
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) if (b > end) { sum += b - Math.max(a, end); end = b; }
  return sum;
}
/** Requests for parts of zones that had been made when one could fly, and the MB of them that had come. */
function untilFly(v: Visit): [requests: number, mb: number] {
  const fly = v.fly ?? Infinity, own = v.asks.filter((a) => ZONE.test(a.url) && a.bytes > 1 && a.from <= fly);
  return [own.length, own.reduce((n, a) => n + a.came * (a.to <= fly ? 1 : a.first && a.first < fly ? (fly - a.first) / (a.to - a.first) : 0), 0) / 1e6];
}
function tell(v: Visit): string {
  const parts = v.asks.filter((a) => ZONE.test(a.url) && a.bytes > 1), span = [Math.min(...parts.map((a) => a.from)), Math.max(...parts.map((a) => a.to))] as const, lasts = span[1] - span[0];
  const over = parts.filter((a) => a.to > a.from), under = covered(over.map((a) => [a.from, a.to])), coming = covered(over.filter((a) => a.first).map((a) => [a.first, a.to])), sizes = parts.map((a) => a.bytes / 1024);
  const conns = new Set(parts.map((a) => `${a.host} ${a.conn}`)), hosts = new Map<string, number>();
  for (const a of parts) hosts.set(a.host, (hosts.get(a.host) ?? 0) + a.came);
  const n = (x: number | null, d = 1) => (x === null || Number.isNaN(x) ? '-' : x.toFixed(d)), share = (s: number) => `${(100 * s / lasts).toFixed(1)}%`;
  const off = (k: 1 | 2, from: number) => { const l = v.flown.map((f) => f[k]); return `${(l.filter((px) => px > from).length / l.length * v.flown.at(-1)![0]).toFixed(1)} s over ${from} px, at most ${Math.max(...l).toFixed(0)}`; };
  const [asked, came] = untilFly(v);
  return [
    `${v.at} ${v.page}: fly ${n(v.fly)} s, clear ${n(v.clear)} s (lacks something for ${v.lacks.toFixed(1)} s), sharp ${n(v.sharp)} s, all ${n(v.all)} s ${v.why}, ${v.mb.toFixed(1)} MB (zones ${v.world.toFixed(1)}), ${(v.world / lasts).toFixed(2)} MB/s; this Mac ${v.whole.toFixed(2)} MB/s, load ${v.load.toFixed(0)}; memory at most ${v.most.page.toFixed(0)} MB, the card's ${v.most.card.toFixed(0)}`,
    `   ${parts.length} parts, ${conns.size} connections ${[...new Set(parts.map((a) => a.proto))].join()}; KB median ${n(median(sizes), 0)}, under 64: ${sizes.filter((s) => s < 64).length}, 64-256: ${sizes.filter((s) => s >= 64 && s < 256).length}, 256-1024: ${sizes.filter((s) => s >= 256 && s < 1024).length}, 1024 and more: ${sizes.filter((s) => s >= 1024).length}`,
    `   at once ${(over.reduce((s, a) => s + a.to - a.from, 0) / lasts).toFixed(1)}; first byte median ${n(median(parts.map((a) => a.first - a.from)), 2)} s; nothing under way ${share(lasts - under)}, all only waiting ${share(under - coming)}; until one could fly ${asked} parts and ${came.toFixed(1)} MB; not 206: ${parts.filter((a) => a.status !== 206).length}; from ${[...hosts].map(([h, b]) => `${h} ${(b / 1e6).toFixed(0)} MB`).join(', ')}`,
    ...(v.flown.length ? [`   in flight, near by: ${off(1, 4)}, ${off(1, 16)}; in view: ${off(2, 4)}, ${off(2, 16)}`] : []),
    ...(Object.keys(v.stores).length ? [`   on disk: ${Object.entries(v.stores).map(([k, d]) => `${k} ${(d.ms / 1000).toFixed(2)} s, ${(d.bytes / 1e6).toFixed(0)} MB in ${d.calls}`).join('; ')}`] : []),
  ].join('\n');
}

const place = resolve(o.root!, 'out/flight/running');
for (let other = takeTurn(place, undefined, 'timing'), told = false; other; other = takeTurn(place, undefined, 'timing')) { if (!told) console.error(`waiting for the graphics card: ${other.other}`); told = true; await sleep(2000); }

const pages: { name: string; url: string; trust: string[]; site: Site | null }[] = [];
for (const [i, p] of positionals.entries()) {
  const [name, what] = p.includes('=') && !/^https?:/.test(p) ? [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)] : [String.fromCharCode(65 + i), p];
  if (/^https?:/.test(what)) { pages.push({ name, url: what, trust: [], site: null }); continue; }
  const [dist, data] = what.split(',') as [string, string], work = temporary('nocache-');
  const site = await serve(dist, data, work);
  site.line(Number(o.mbit) || null, Number(o.delay));
  site.queue(Number(o.queue) * Number(o.mbit) * 125_000);
  if (o.from) site.sendOn(o.from);
  pages.push({ name, url: site.url, trust: [site.trust], site });
}
const all: Visit[] = [];
for (let i = 0; i < Number(o.times); i++) for (const p of i % 2 ? [...pages].reverse() : pages) {
  const v = await visit(p.name, p.url, p.trust, p.site);
  all.push(v);
  console.log(tell(v));
  if (o.json) writeFileSync(o.json, JSON.stringify(all));
}
if (pages.length > 1 || Number(o.times) > 1) for (const p of pages) {
  const own = all.filter((v) => v.page === p.name), list = (of: (v: Visit) => number | null) => own.map((v) => of(v)?.toFixed(1) ?? '-').join(' ');
  console.log(`${p.name}: all ${list((v) => v.all)}   fly ${list((v) => v.fly)}   clear ${list((v) => v.clear)}   lacks ${list((v) => v.lacks)}   sharp ${list((v) => v.sharp)}   MB ${list((v) => v.mb)}   memory ${own.map((v) => `${v.most.page.toFixed(0)}+${v.most.card.toFixed(0)}`).join(' ')}   parts ${own.map((v) => v.asks.filter((a) => ZONE.test(a.url)).length).join(' ')}`);
}
process.exit(0);

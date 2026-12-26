// Does the memory of a page that stays open level off? Three pages side by side for two hours: two zones, and one of
// them again with a leak put in on purpose, which has to be seen.
//
//   node tools/memory/two-hours.ts <built page> <world folder> <folder for the numbers>
//   node tools/memory/judge.ts <folder for the numbers>
//
// Waits in the line for the card, and then has it for about 2 hours 5 minutes. LINE_SINCE is a ticket in that line.
//   TRIAL=1        the same in under five minutes, to see that it works and how many pictures the card manages
//   SOFTWARE=1     without the card, drawn by the processor: shows that the script works, says nothing about memory
//   LOAD_ONLY=1    loads everything and ends before any browser starts
//   START_BY=08:45 doesn't start later than that
//
// Nothing is attached to the pages but for a few seconds every ten minutes: one clean-up in every worker, three
// readings, the number of pictures. In between their processes are read from outside, every 10 s.
// Never asks for engine2.results(): it copies the engine's whole table of pictures into the page's WebAssembly
// memory, which never shrinks. That made the memory rise in our earlier runs.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { type AddressInfo, createServer } from 'node:net';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { Cdp } from '../flight/src/cdp.ts';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { helper } from '../flight/src/native.ts';
import { HOOK, Stepper } from '../flight/src/stepper.ts';
import { takeTurn } from '../flight/src/steps.ts';

const [page, world, dir] = process.argv.slice(2);
if (!page || !world || !dir) throw new Error('Usage: two-hours.ts <built page> <world folder> <folder for the numbers>');
const TRIAL = !!process.env.TRIAL, MINUTES = Number(process.env.MINUTES ?? (TRIAL ? 1.5 : 120)), CLEAN_S = TRIAL ? 45 : 600, LEAK_MB = Number(process.env.LEAK_MB ?? 0.3);
const root = join(import.meta.dirname, '../..'), music = process.env.MUSIC ?? join(root, 'out/music'), RUNNING = process.env.RUNNING ?? join(root, 'out/flight/running');
const SOFTWARE = !!process.env.SOFTWARE, FLAGS = `--disable-frame-rate-limit --disable-gpu-vsync${SOFTWARE ? ' --use-webgpu-adapter=swiftshader --enable-unsafe-webgpu --use-angle=swiftshader' : ''}`, W = SOFTWARE ? 320 : 1280, H = SOFTWARE ? 180 : 720, WAIT_MS = SOFTWARE ? 360_000 : 90_000;
/** Zone, then what kind of page: `plain` is a player's, `leak` keeps LEAK_MB more a minute. */
const WHAT = (process.env.PAGES ?? 'village:plain,sky-reach:plain,sky-reach:leak').split(',').map((w) => w.split(':') as [string, string]);
/** Pictures a second for each page, tried in this order. The first the card manages is taken. */
const WAYS = process.env.WAY ? [process.env.WAY.split(',').map(Number)] : [[120, 120, 120], [120, 120, 60], [120, 120, 30], [60, 60, 60], [60, 60, 30]];
const VIEWS: Record<string, [number, number, number, number, number]> = { village: [-153.4, 9.47, -9.05, 0.2, -0.55], 'sky-reach': [11.08, 24.08, -62.74, 5.698, -0.55] };
/** Chrome without a limit asks for pictures thousands of times a second: here at most 120, as on a player's screen. */
const PACE = `(() => { const S = 8.33, was = requestAnimationFrame.bind(globalThis), later = setTimeout.bind(globalThis), all = new Map(); let id = 0, on = false, last = 0;
  const tick = () => was((t) => { const left = S - (t - last); if (left > .3) { if (left > 5) later(tick, left - 4.5); else tick(); return; } last = Math.max(t - S, last + S); on = false; const now = [...all.keys()]; for (const k of now) { const f = all.get(k); all.delete(k); if (f) try { f(t); } catch (e) { reportError(e); } } });
  globalThis.requestAnimationFrame = (f) => { all.set(++id, f); if (!on) { on = true; tick(); } return id; }; globalThis.cancelAnimationFrame = (k) => { all.delete(k); }; })();`;
const QUIET = `Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); (() => { const was = window.fetch; window.fetch = (to, how) => (/reports/.test(String(to?.url ?? to)) ? Promise.resolve(new Response("1")) : was(to, how)); window.wantsMusic = true; })();`;

const clock = (): string => new Date().toTimeString().slice(0, 8), say = (...w: unknown[]): void => console.log(clock(), ...w), load = (): number => +loadavg()[0]!.toFixed(1);
const sum = (f: string): string => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 16);
/** What macOS counts for a process, in MB. Only reads. */
const outside = (pid: number): number => +(Number(execFileSync(helper('ru'), [String(pid)], { encoding: 'utf8' }).trim().split(' ')[1]) / 1e6).toFixed(2);
/** For each zone its cell nearest to the middle of the world. */
function cellsOf(folder: string): Record<string, [number, number]> {
  const w = JSON.parse(readFileSync(join(folder, 'world.json'), 'utf8')) as { half: number; shards: string[]; cells: { shard: number }[] }, n = 2 * w.half + 1, best: Record<string, [number, [number, number]]> = {};
  w.cells.forEach((c, i) => { const x = i % n - w.half, z = Math.floor(i / n) - w.half, d = Math.max(Math.abs(x), Math.abs(z)), name = String(w.shards[c.shard]).replace('.wshard', ''); if (!best[name] || d < best[name][0]) best[name] = [d, [x, z]]; });
  return Object.fromEntries(Object.entries(best).map(([k, v]) => [k, v[1]]));
}

const AUTO = { autoAttach: true, waitForDebuggerOnStart: false, flatten: true };
class Page {
  zone: string; kind: string; chrome!: Chrome; pid = 0; gone = ''; #cdp!: Cdp; #all: string[] = [];
  constructor([zone, kind]: [string, string]) { this.zone = zone; this.kind = kind; }
  get name(): string { return `${this.zone} ${this.kind}`; }
  ev<T = unknown>(what: string, ms = 60_000, touch = false): Promise<T> { return this.chrome.evaluate<T>(what, ms, touch); }

  async open(url: string, at: [number, number]): Promise<void> {
    const c = this.chrome = await Chrome.start({ headed: false, width: W, height: H, flags: ['--force-color-profile=srgb', '--num-raster-threads=1', ...FLAGS.split(' ').filter(Boolean)] });
    // The drawing worker starts the others: without this they are neither cleaned nor counted.
    c.cdp.on('Target.attachedToTarget', (p) => { void c.cdp.send('Target.setAutoAttach', AUTO, p.sessionId).catch(() => {}); });
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `${QUIET}\n${PACE}` });
    await c.goto(`${url}?world=world&overlay=0&hero=spirit&w=${W}&h=${H}`); await this.#brake();
    const until = async (what: string, ms: number): Promise<void> => { for (const end = Date.now() + ms; ; await sleep(200)) { if (await this.ev(`!!(${what})`, 8000).catch(() => false)) return; if (Date.now() > end) throw new Error(`${this.name}: after ${ms / 1000} s still not: ${what.slice(0, 80)}`); } };
    const button = '[...document.querySelectorAll("#menu .early, #menu .play")].find((b) => b.checkVisibility() && !b.disabled)';
    await until(`crossOriginIsolated && (window.engine2?.canFly?.() || document.querySelector("#menu .early")?.checkVisibility()) && ${button}`, 180_000); await this.ev(`${button}.click(), 0`, 8000, true);
    await until('document.getElementById("menu").dataset.mode === "flying"', 60_000); await until('window.loadingScreen.progress().ready', 180_000); await this.ev('engine2.overlay(false), 0', 8000, true);
    await this.ev(`Promise.race([engine2.pose(${JSON.stringify([0, ...at, ...VIEWS[this.zone]!])}), new Promise((r) => setTimeout(r, 30000))]).then(() => 0)`);
    if (this.kind === 'leak') await this.ev(`(() => { const kept = window.__leak = []; setInterval(() => { const a = new Uint8Array(${Math.round(LEAK_MB * 1e6 / 60)}); for (let i = 0; i < a.length; i += 65536) crypto.getRandomValues(a.subarray(i, Math.min(a.length, i + 65536))); kept.push(a); }, 1000); return 0; })()`);
  }
  async #inDrawer(what: string): Promise<void> { for (const w of this.chrome.workers) await this.chrome.cdp.send('Runtime.evaluate', { expression: `self.__steps?.canvas ? (${what}, 1) : 0`, returnByValue: true }, w).catch(() => {}); }
  /** The worker that draws gets a picture's turn only every __slow ms. */
  async #brake(): Promise<void> {
    const run = (w: string, expression: string): Promise<unknown> => this.chrome.cdp.send('Runtime.evaluate', { expression, returnByValue: true }, w, 5000).then((r) => r.result?.value, () => null);
    for (const end = Date.now() + WAIT_MS; ; await sleep(200)) { let draws = false; for (const w of this.chrome.workers) { await run(w, HOOK); draws ||= !!await run(w, '!!(self.__steps?.app && self.__steps.canvas)'); } if (draws) break; if (Date.now() > end) throw new Error(`${this.name}: nothing draws after ${WAIT_MS / 1000} s`); }
    await Stepper.attach(this.chrome);
    await this.#inDrawer('self.__brake ??= (() => { self.__slow = 8.33; let last = 0; const was = self.requestAnimationFrame.bind(self); self.requestAnimationFrame = (f) => was(function g(t) { const left = self.__slow - (t - last); if (left > .3) return left > 5 ? setTimeout(() => was(g), left - 4.5) : was(g); last = Math.max(t - self.__slow, last + self.__slow); f(t); }); return 1; })()');
  }
  rate(n: number): Promise<void> { return this.#inDrawer(`self.__slow = ${n === 120 ? 8.33 : 1000 / n}`); }
  frames(): Promise<number> { return this.ev<number>('engine2.progress().frames'); }

  async #biggest(): Promise<number> { return (await this.chrome.processes()).filter((p) => p.type === 'renderer' && p.id).map((p) => [p.id, outside(p.id)] as const).sort((a, b) => b[1] - a[1])[0]![0]; }
  /** From here on nothing is attached to the page or its workers. */
  async leave(): Promise<void> { this.pid = await this.#biggest(); this.#cdp = this.chrome.cdp; this.#cdp.close(); }
  async #again(): Promise<void> {
    const c = this.#cdp = await Cdp.connect(this.#cdp.url); this.chrome.cdp = c; this.#all = [];
    c.on('Target.attachedToTarget', (p) => { if (!/worker/.test(p.targetInfo.type)) return; this.#all.push(p.sessionId); void c.send('Runtime.enable', {}, p.sessionId).catch(() => {}); void c.send('Target.setAutoAttach', AUTO, p.sessionId).catch(() => {}); });
    const at = (await c.send('Target.getTargets')).targetInfos.find((t: { type: string }) => t.type === 'page'), s = (await c.send('Target.attachToTarget', { targetId: at.targetId, flatten: true })).sessionId;
    this.#all.unshift(s); await c.send('Runtime.enable', {}, s); await c.send('Target.setAutoAttach', AUTO, s); await sleep(1000);
  }
  /** One clean-up in every worker, three readings, the pictures so far; then nothing is attached any more. */
  async tidy(): Promise<Tidy> {
    try {
      await this.#again(); let places = 0; for (const w of this.#all) places += await this.#cdp.send('HeapProfiler.collectGarbage', {}, w, 20_000).then(() => 1, () => 0);
      await sleep(1200); const clean: number[] = []; for (let i = 0; i < 3; i++) { clean.push(outside(this.pid)); await sleep(700); }
      const now = (await this.#cdp.send('Runtime.evaluate', { expression: '(() => { const r = engine2.progress(); return { frames: r.frames, wasm: r.wasmBytes / 1e6, state: engine2.state(), leak: window.__leak ? window.__leak.reduce((a, b) => a + b.length, 0) / 1e6 : 0 }; })()', returnByValue: true }, this.#all[0], 20_000)).result.value as { frames: number; wasm: number; state: string; leak: number };
      return { page: this.name, clean, places, same: await this.#biggest() === this.pid, ...now };
    } finally { this.#cdp.close(); }
  }
}
interface Tidy { page: string; clean: number[]; places: number; same: boolean; frames: number; wasm: number; state: string; leak: number }

const files = (d: string): string[] => readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)).sort(), whole = createHash('sha256'), cells = cellsOf(world), pages = WHAT.map((w) => new Page(w));
for (const f of files(page)) whole.update(f.slice(page.length) + sum(f));
say('the page, all its files', whole.digest('hex').slice(0, 16)); for (const z of new Set(pages.map((p) => p.zone))) { if (!cells[z] || !VIEWS[z]) throw new Error(`no place to stand in ${z}`); say(`${z}.wshard`, sum(join(world, `${z}.wshard`))); }
if (process.env.LOAD_ONLY) { console.log('loaded, nothing opened'); process.exit(0); }
if (!SOFTWARE) {
  mkdirSync(`${RUNNING}.line`, { recursive: true }); if (process.env.LINE_SINCE) writeFileSync(`${RUNNING}.line/${process.pid}`, `${process.env.LINE_SINCE} two-hours.ts`);
  for (let o = takeTurn(RUNNING), told = ''; o; o = takeTurn(RUNNING)) { if (o.other !== told) say('waits for', (told = o.other).slice(0, 100)); await sleep(1000); }
}
if (process.env.START_BY && clock().slice(0, 5) > process.env.START_BY) { console.log('NOT STARTED: it is past', process.env.START_BY); process.exit(3); }

mkdirSync(dir, { recursive: true }); const log = join(dir, 'rows.ndjson'), t0 = Date.now(), put = (o: object): void => appendFileSync(log, `${JSON.stringify({ s: +((Date.now() - t0) / 1000).toFixed(1), load: load(), ...o })}\n`); writeFileSync(log, '');
const data = mkdtempSync(join(tmpdir(), 'memory-')); process.on('exit', () => rmSync(data, { recursive: true, force: true }));
for (const [from, like] of [[world, /./], [music, /^music-.*\.m4a$/]] as const) if (existsSync(from)) for (const n of readdirSync(from)) if (like.test(n) && !existsSync(join(data, n))) symlinkSync(join(from, n), join(data, n));
const port = await new Promise<number>((got) => { const s = createServer().listen(0, '127.0.0.1', () => { const at = (s.address() as AddressInfo).port; s.close(() => got(at)); }); });
const server = spawn(process.execPath, ['--no-warnings', join(root, 'tools/pages/like.ts'), String(port), page, data], { stdio: ['ignore', 'pipe', 'inherit'] }); process.on('exit', () => server.kill());
await new Promise<void>((up, no) => { server.stdout.once('data', () => up()); server.once('exit', () => no(new Error('the server ended'))); });
setTimeout(() => { console.log('BROKE OFF: over its time'); process.exit(1); }, (MINUTES * 60 + (SOFTWARE ? 1800 : 420)) * 1000).unref();

let wrong = '';
try {
  for (const p of pages) { await p.open(`http://127.0.0.1:${port}/`, cells[p.zone]!); say(p.name, 'is open, load', load()); }
  let took: number[] | null = null;
  for (const way of WAYS) {
    await Promise.all(pages.map((p, i) => p.rate(way[i]!))); await sleep(4000); const a = await Promise.all(pages.map((p) => p.frames())), at = Date.now(); await sleep(20_000);
    const b = await Promise.all(pages.map((p) => p.frames())), s = (Date.now() - at) / 1000, r = b.map((x, i) => (x - a[i]!) / s), ok = SOFTWARE || r.every((x, i) => x >= way[i]! * (pages[i]!.kind === 'plain' ? .95 : .9));
    say('asked', way.join(' '), 'a second, got', r.map((x) => x.toFixed(1)).join(' '), ok ? '- taken' : '- too much'); if (ok) { took = way; break; }
  }
  if (!took) throw new Error('the card manages none of these rates');
  for (const p of pages) await p.leave(); const from = Date.now(), min = (): number => (Date.now() - from) / 60_000; put({ way: took }); say('nothing is attached from here on');
  const before = new Map<string, number>(); let nextOut = 0, nextTidy = CLEAN_S;
  for (;;) {
    const at = (Date.now() - from) / 1000;
    if (at >= nextOut) { nextOut += 10; const o: Record<string, number> = {}; for (const p of pages) if (!p.gone) try { o[p.name] = outside(p.pid); } catch { p.gone = `gone at minute ${min().toFixed(1)}`; say(p.name, p.gone); put({ min: min(), page: p.name, gone: true }); } put({ min: +min().toFixed(3), out: o }); }
    if (at >= nextTidy) {
      nextTidy += CLEAN_S;
      await Promise.all(pages.filter((p) => !p.gone).map((p) => p.tidy().then((o) => {
        put({ min: +min().toFixed(3), ...o, ...(o.frames < (before.get(o.page) ?? 0) ? { anew: true } : {}) }); before.set(o.page, o.frames);
        say(`minute ${min().toFixed(1)}`, `${o.page}: ${o.clean.join(' ')} MB, cleaned in ${o.places} places, ${o.frames} pictures, leak put in ${o.leak.toFixed(1)} MB, ${o.state}${o.same ? '' : ', ANOTHER PROCESS'}, load ${load()}`);
      }, (e) => { put({ min: +min().toFixed(3), page: p.name, bad: String(e).slice(0, 200) }); say(p.name, 'NOT READ:', String(e).slice(0, 200)); })));
      if (at >= MINUTES * 60 - 1) break;
    }
    if (pages.every((p) => p.gone)) throw new Error('no page is left'); await sleep(200);
  }
} catch (e) { wrong = String(e).slice(0, 400); } finally { for (const p of pages) if (p.chrome) await Promise.race([p.chrome.close().catch(() => {}), sleep(8000)]); }
if (wrong) console.log('BROKE OFF:', wrong); say('the end'); process.exit(wrong ? 1 : 0);

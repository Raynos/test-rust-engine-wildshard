// Does the small map that rests cost frames? Two built pages by turns, main, branch, branch, main:
//
//   node tools/map/still.ts <built page of main> <built page of the branch> <the world's files>
//
// Each: on foot in the Village, stand, walk, stand, CYCLES times (12). Late are refreshes of the display that showed an old
// picture of the engine, from Chrome's trace, counted in three parts: the half second after the first change on the map
// (start), the half second round the moment when its painting ends, a second after the last change (stop), and the rest
// between. On main nothing ends there, but the same moments count. The branch is right when it has no more late ones than
// main in any of the three, with 20 starts and stops at least. Waits for its turn at the graphics card; about five minutes.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Chrome } from '../flight/src/chrome.ts';
import { analyseFrames, markTime } from '../flight/src/frames.ts';
import { takeTurn } from '../flight/src/steps.ts';
import { Tracer } from '../flight/src/tracer.ts';

const [main, branch, world] = process.argv.slice(2) as [string, string, string], CYCLES = Number(process.env.CYCLES ?? 12), ORDER = (process.env.ORDER ?? 'main,branch,branch,main').split(',');
if (!main || !branch || !world) { console.error("Usage: still.ts <built page of main> <built page of the branch> <the world's files>"); process.exit(2); }
const say = (...w: unknown[]): void => console.log(new Date().toTimeString().slice(0, 8), ...w);
for (let said = ''; ;) {
  const before = takeTurn(join(import.meta.dirname, '../../out/flight/running'));
  if (!before) break;
  if (before.other !== said) say(`waiting for the graphics card: ${(said = before.other).slice(0, 100)}`);
  await sleep(1000);
}
/** The page and its world, as they are online. */
async function serve(page: string): Promise<{ url: string; end: () => void }> {
  const port = await new Promise<number>((got) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => got(port)); }); });
  const child = spawn(process.execPath, ['--no-warnings', join(import.meta.dirname, '../pages/like.ts'), String(port), page, world], { stdio: ['ignore', 'pipe', 'inherit'] }), end = (): void => { child.kill(); };
  process.on('exit', end);
  await new Promise((up, no) => { child.stdout.once('data', up); child.once('exit', () => no(new Error('the server ended'))); });
  return { url: `http://127.0.0.1:${port}/`, end };
}
/** The Village's cell nearest to the middle of the world. */
function village(): [number, number] {
  const d = readFileSync(join(world, 'world.wsworld')), part = (tag: string): number[] => { const i = d.indexOf(tag); if (i < 0 || i > 4096) throw new Error(`no ${tag} in world.wsworld`); return [4, 8, 12].map((o) => d.readUInt32LE(i + o)); };
  const [step, at, count] = part('SHRD') as [number, number, number], [size, from, cells] = part('CELL') as [number, number, number], side = Math.sqrt(cells), half = (side - 1) / 2;
  if (step !== 128 || size !== 64 || side % 2 !== 1) throw new Error('world.wsworld has another shape than this reads');
  const which = Array.from({ length: count }, (_, k) => d.toString('utf8', at + 40 + k * step, d.indexOf(0, at + 40 + k * step))).findIndex((n) => n.replace('.wshard', '') === 'village');
  let best: [number, number] | null = null;
  for (let i = 0; i < cells; i++) {
    if (d.readUInt32LE(from + i * size) !== which) continue;
    const c: [number, number] = [i % side - half, Math.floor(i / side) - half];
    if (!best || Math.max(...c.map(Math.abs)) < Math.max(...best.map(Math.abs))) best = c;
  }
  if (!best) throw new Error('the Village is not in this world');
  return best;
}
type Sum = { starts: number; stops: number; atStart: number; atStop: number; rest: number; restS: number; walk: number; walkS: number; list: string[] };
const all: Record<string, Sum> = {}, WATCH = `(() => {
  const s = window.__still = { changes: [], paints: [] }, was = engine2.place; let last = null;
  engine2.place = () => { const at = was(); if (at && (!last || Math.hypot(at.x - last.x, at.z - last.z) > .001 || Math.abs(at.heading - last.heading) > 1e-5 || at.people !== last.people)) { last = at; s.changes.push(performance.now()); } return at; };
  const { clearRect } = CanvasRenderingContext2D.prototype; CanvasRenderingContext2D.prototype.clearRect = function (...a) { if (this.canvas.closest?.('#minimap')) s.paints.push(performance.now()); clearRect.apply(this, a); };
  window.__key = (type, code) => document.body.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
})(), 0`;
async function one(kind: string): Promise<void> {
  const s = await serve(kind === 'main' ? main : branch), chrome = await Chrome.start({ headed: false, width: 1496, height: 752 });
  try {
    await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: "Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); { const was = window.fetch; window.fetch = (to, how) => (/reports/.test(String(to?.url ?? to)) ? Promise.resolve(new Response('')) : was(to, how)); }" });
    await chrome.goto(s.url);
    const until = async (what: string, ms: number): Promise<void> => { for (const end = Date.now() + ms; ; await sleep(200)) { if (await chrome.evaluate(`!!(${what})`).catch(() => false)) return; if (Date.now() > end) throw new Error(`${kind}: after ${ms / 1000} s still not: ${what.slice(0, 80)}`); } };
    const button = '[...document.querySelectorAll("#menu .early, #menu .play")].find((b) => b.checkVisibility() && !b.disabled)';
    await until(`crossOriginIsolated && window.engine2?.canFly?.() && ${button}`, 150_000); await chrome.evaluate(`${button}.click(), 0`); await until('document.getElementById("menu").dataset.mode === "flying"', 60_000);
    await until('loadingScreen.progress().ready && document.querySelector("#minimap:not([hidden])")', 120_000);
    await chrome.evaluate(`${WATCH}`); const [x, z] = village(); await chrome.evaluate(`Promise.race([engine2.pose([0, ${x}, ${z}, 3, 2, 60, 0, 0]), new Promise((r) => setTimeout(r, 20000))]).then(() => 0)`);
    await chrome.evaluate('__key("keydown", "KeyF"), __key("keyup", "KeyF"), 0'); await until('engine2.place()?.walking', 15_000); await sleep(8000);
    const tracer = new Tracer(chrome); await tracer.start(); const zero = await chrome.evaluate("(() => { const m = performance.mark('flight:start'); return m.startTime; })()") as number;
    await chrome.evaluate(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); await wait(1500); for (let i = 0; i < ${CYCLES}; i++) { const k = i % 2 ? 'KeyS' : 'KeyW'; __key('keydown', k); await wait(1300); __key('keyup', k); await wait(3000); } })().then(() => 0)`);
    const seen = await chrome.evaluate('__still') as { changes: number[]; paints: number[] }, { events, lost } = await tracer.stop(), mark = markTime(events);
    if (mark === null || lost) throw new Error(`${kind}: the trace is ${lost ? 'not whole' : 'without its mark'}`);
    const shift = mark - zero, w = analyseFrames(events, { from: mark }); if (w.problems.length) say(kind, 'PROBLEMS', w.problems.join('; '));
    const changes = seen.changes.filter((t) => t > zero), starts: number[] = [], stops: number[] = [];
    changes.forEach((t, i) => { if (i === 0 || t - changes[i - 1]! > 1000) starts.push(t); if (i === changes.length - 1 || changes[i + 1]! - t > 1000) stops.push(t + 1000); });
    const sum = all[kind] ??= { starts: 0, stops: 0, atStart: 0, atStop: 0, rest: 0, restS: 0, walk: 0, walkS: 0, list: [] };
    const late = (from: number, to: number): number => w.misses.reduce((n: number, m: any) => { const t = m.at - shift; return t >= from && t < to ? n + m.missed : n; }, 0);
    let painted = 0;
    starts.forEach((t) => { const n = late(t, t + 500); sum.starts++; sum.atStart += n; if (n) sum.list.push(`start ${n}`); });
    stops.forEach((t, i) => { const next = starts.find((b) => b > t) ?? t + 1500, n = late(t - 250, t + 250), rest = Math.max(0, next - t - 250), r = late(t + 250, next), begin = starts.findLast((b) => b < t)!; sum.stops++; sum.atStop += n; if (n) sum.list.push(`stop ${n}`);
      sum.rest += r; sum.restS += rest / 1000; if (r) sum.list.push(`rest ${r}`); sum.walk += late(begin + 500, t - 250); sum.walkS += (t - 750 - begin) / 1000; painted += seen.paints.filter((p) => p > t + 100 && p < next - 5).length; });
    say(`${kind}: ${starts.length} starts, ${stops.length} stops, ${w.refreshMs.toFixed(2)} ms a refresh, ${w.refreshes} refreshes, late in all ${w.misses.reduce((n: number, m: any) => n + m.missed, 0)}, paintings at rest ${painted}, errors ${chrome.console.filter((c: any) => c.level !== 'warning').length}, load ${loadavg()[0]!.toFixed(0)}`);
    if (starts.length < CYCLES) throw new Error(`${kind}: only ${starts.length} starts of ${CYCLES}`);
    if (kind === 'main' ? painted < 100 : painted > 0) throw new Error(`${kind}: ${painted} paintings at rest, so this isn't the page I meant`);
  } finally { await chrome.close(); s.end(); }
}
let wrong = '';
try { for (const kind of ORDER) await one(kind); } catch (e) { wrong = String(e).slice(0, 400); }
for (const [kind, q] of Object.entries(all)) say(`== ${kind.padEnd(6)} ${q.starts} starts: ${q.atStart} late | ${q.stops} stops: ${q.atStop} late | rest ${q.restS.toFixed(0)} s: ${q.rest} late | walking ${q.walkS.toFixed(0)} s: ${q.walk} late | ${q.list.join(', ')}`);
if (wrong) say('BROKE OFF:', wrong); else say('DONE');
process.exit(wrong ? 1 : 0);

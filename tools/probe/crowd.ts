// What do 200 other people cost the graphics card, half of them riding? The limit is 1.0 ms at the fastest speed seen.
//
//   PAGE=<built page> DATA=<the zones' files> SERVER=<built server> OUT=<folder for the pictures> node --no-warnings tools/probe/crowd.ts
//
// Counted in the card's own clocks (its time by its speed just then), so that a slow card doesn't look like dear people.
// Nobody, names, people, names, nobody, in Glowfen at night and in the village by day, each zone alone, 1280 x 720 and Chrome
// as fast as it can. At the end a fault on purpose: everybody drawn twice (crowd-twice.js), which has to be red.
//   SHORT=1   only the village, with and without names, and the fault
//   NIGHT=1   nobody and people in turns, three times in Glowfen and twice in the village: no names and no fault
// It waits for its turn at the card (TURN, else out/flight/running) and takes less than five minutes. Only on a Mac with Apple's own
// chip, and only a quiet one: if two of the same differ by more than 0.3 ms, or the card slept, it says NOT KNOWN.
import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { Chrome } from '../flight/src/chrome.ts';
import { watch } from '../flight/src/others.ts';
import { takeTurn } from '../flight/src/steps.ts';
import { clock } from './quiet/quiet.ts';

for (const name of ['PAGE', 'DATA', 'SERVER', 'OUT']) if (!process.env[name]) { console.log(`${name} is missing, see the top of this file`); process.exit(2); }
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), TURN = process.env.TURN ?? join(import.meta.dirname, '../../out/flight/running');
const now = () => new Date().toTimeString().slice(0, 8), OUT = process.env.OUT!, SHORT = !!process.env.SHORT, NIGHT = !!process.env.NIGHT;
for (let said = ''; ;) { const o = takeTurn(TURN); if (!o) break; if (o.other !== said) console.log(now(), 'waiting for', (said = o.other).slice(0, 70)); await sleep(1000); }
const t0 = Date.now(), spent = () => (Date.now() - t0) / 1000; mkdirSync(OUT, { recursive: true }); console.log(now(), `has the card, load ${loadavg()[0]!.toFixed(1)}`);
const server = spawn(process.env.SERVER!, ['--port', '0', '--data', process.env.DATA!, '--dir', process.env.PAGE!], { stdio: ['ignore', 'pipe', 'inherit'] }); process.on('exit', () => server.kill());
const at = (s: ChildProcess) => new Promise<string>((ok) => s.stdout!.once('data', (d) => ok(/http:\/\/[\d.]+:\d+/.exec(String(d))![0]))), url = await at(server);
const twice = join(OUT, 'twice');
if (!NIGHT) { rmSync(twice, { recursive: true, force: true }); cpSync(process.env.PAGE!, twice, { recursive: true, dereference: true }); writeFileSync(join(twice, 'worker.js'), readFileSync(join(import.meta.dirname, 'crowd-twice.js'), 'utf8') + readFileSync(join(process.env.PAGE!, 'worker.js'), 'utf8')); }
const second = !NIGHT ? spawn(process.env.SERVER!, ['--port', '0', '--data', process.env.DATA!, '--dir', twice], { stdio: ['ignore', 'pipe', 'inherit'] }) : null; process.on('exit', () => second?.kill()); const urlTwice = second ? await at(second) : url;
let bad = 0, chrome: Chrome | undefined; setTimeout(() => { console.log('OVER TIME'); void chrome?.close(); setTimeout(() => process.exit(1), 1500); }, 285_000).unref();
interface Row { zone: string; what: string; ms: number; mhz: number; awake: number; clocks: number; cpu: number }
const rows: Row[] = [], mid = (v: number[]) => { const x = v.filter((y) => y > 0).sort((a, b) => a - b), c = Math.floor(x.length / 10), m = x.slice(c, x.length - c); return m.length ? m.reduce((a, b) => a + b, 0) / m.length : NaN; };
const others = await watch(), card = clock(); await card.lap();
const take = async (zone: string, what: string, more = ''): Promise<Row> => {
  const many = what === 'nobody' ? 0 : 200;
  if (!chrome) throw new Error('no browser');
  await chrome.goto(`${more ? urlTwice : url}/?zone=${zone}&walk=1&crowd=${many}&riders=${many / 2}${what === 'names' ? '&names=1' : ''}&clock=1&overlay=0&menu=0&loading=0&cam=free&w=1280&h=720`);
  if (!await chrome.waitFor('!!window.engine2', 15_000)) throw new Error('no engine2'); await chrome.evaluate('engine2.ready', 30_000);
  await sleep(5000); await chrome.evaluate('engine2.reset()'); await card.lap(); await sleep(4000); const c = await card.lap(), r = JSON.parse(await chrome.evaluate('JSON.stringify(engine2.results(false))') as string);
  const ms = mid(r.series.gpu_ms), row = { zone, what, ms, mhz: c.mhz, awake: c.awake, clocks: ms * c.mhz / 1000, cpu: mid(r.series.cpu_ms) };
  if (r.gpu_errors) { bad++; console.log(`errors of the card: ${r.gpu_errors}`); }
  console.log(`${zone.padEnd(8)} ${what.padEnd(7)}${more} ${ms.toFixed(3)} ms at ${c.mhz.toFixed(0)} MHz, awake ${(c.awake * 100).toFixed(0)} %, ${row.clocks.toFixed(3)} M clocks; processor ${row.cpu.toFixed(2)} ms; ${r.frames?.triangles?.p50} triangles; ${r.series.gpu_ms.length} pictures; load ${loadavg()[0]!.toFixed(1)}; ${now()}`);
  if (many && !rows.some((x) => x.zone === zone && x.what === what) || more) writeFileSync(`${OUT}/cost-${zone}-${what}${more ? '-fault' : ''}.png`, await chrome.screenshot()); return row;
};
try {
  chrome = await Chrome.start({ headed: false, width: 1280, height: 720, flags: ['--enable-unsafe-webgpu', '--mute-audio', '--force-color-profile=srgb', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
  await take(SHORT ? 'village' : 'glowfen', 'nobody'); console.log('the first one is not counted');
  for (const zone of SHORT ? ['village'] : ['glowfen', 'village']) for (const what of NIGHT ? (zone === 'glowfen' ? ['nobody', 'people', 'nobody', 'people', 'nobody', 'people'] : ['nobody', 'people', 'nobody', 'people']) : SHORT ? ['nobody', 'people', 'names', 'nobody', 'people', 'names', 'nobody', 'people'] : ['nobody', 'names', 'people', 'names', 'nobody']) { if (spent() > 262) { bad++; console.log(`NO TIME for ${zone} ${what}`); continue; } rows.push(await take(zone, what)); }
  const fault = NIGHT || spent() > 262 ? null : await take('village', 'names', ' drawn twice'), faultPeople = SHORT && spent() < 250 ? await take('village', 'people', ' drawn twice') : null, full = Math.max(...rows.map((r) => r.mhz)), of = (zone: string, what: string) => rows.filter((r) => r.zone === zone && r.what === what), mean = (v: Row[]) => v.reduce((s, r) => s + r.clocks, 0) / v.length;
  const judge = (zone: string, what: string, v: Row[], more = '') => {
    const base = of(zone, 'nobody'); if (!v.length || !base.length) return null; const cost = (mean(v) - mean(base)) / full * 1000, spread = Math.max(...[v, base].map((l) => Math.max(...l.map((r) => r.clocks)) - Math.min(...l.map((r) => r.clocks)))) / full * 1000, asleep = [...v, ...base].some((r) => r.awake < .99);
    const known = !asleep && (spread <= .3 || !!more); console.log(`${!known ? 'NOT KNOWN' : cost <= 1 ? 'ok   ' : 'WRONG'} ${zone}: 200 ${what}${more} cost ${((mean(v) - mean(base))).toFixed(3)} M clocks, ${cost.toFixed(3)} ms at ${full.toFixed(0)} MHz; two of the same differ by up to ${spread.toFixed(3)} ms${asleep ? '; the card slept' : ''}`); return known ? cost <= 1 : null;
  };
  console.log(''); for (const zone of new Set(rows.map((r) => r.zone))) { for (const what of NIGHT ? ['people'] : ['people', 'names']) if (judge(zone, what, of(zone, what)) !== true) bad++; if (NIGHT) continue; const n = (mean(of(zone, 'names')) - mean(of(zone, 'people'))) / full * 1000; console.log(`      ${zone}: the names alone ${n.toFixed(3)} ms`); }
  if (!fault && !NIGHT) { bad++; console.log('NO TIME for the fault on purpose'); }
  for (const [what, f] of [['names', fault], ['people', faultPeople]] as const) if (f) console.log(judge('village', what, [f], ', everybody drawn twice (fault on purpose)') === false ? 'the fault is seen' : (bad++, 'THE FAULT IS NOT SEEN'));
} catch (e) { console.log('FAILED', String(e).slice(0, 500)); bad++; } finally { await chrome?.close(); card.end(); }
const w = await others(); console.log(w.length ? `others at the card: ${w.join('; ')}` : 'nobody else at the card'); console.log(`${spent().toFixed(0)} s, load ${loadavg()[0]!.toFixed(1)}; ${bad ? 'NOT PROVEN' : 'all right'}`); process.exit(bad ? 1 : 0);

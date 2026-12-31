// What a standing picture costs the graphics card, old against new by turns: old new new old old new, each a load of its own.
//   OLD=page:data NEW=page:data MEASURE='build.old=60.9:1a2b3c4d; world.old=...; build.new=...; world.new=...; quiet=no' node price.ts pine-hollow-wood,village-far FOLDER
// It keeps to the ten lines of rules.ts, or prints no number (exit 4). What MEASURE has to say: `node rules.ts sums <page> <data>`. Each run has a folder of its own in FOLDER.
// In millions of the card's clocks (M), which don't change with its speed: 12.4 M are 8.3 ms at 1.49 GHz. README.md says how to read it.
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { clock } from './clock.ts';
import { atRest } from './rest.ts';
import { asked, begin, built, fresh } from './rules.ts';
import { family, used, watch } from '../flight/src/others.ts';
import { heldByParent, takeTurn } from '../flight/src/steps.ts';
import { plain } from '../pages/plain.ts';
import { lying } from '../pages/names.ts';
import { poseOf } from '../world/src/stands.ts';
import { stayInside } from '../flight/src/inside.ts';
import { pictureOf, sizeOf, sizeWindow } from './window.ts';
const ROOT = resolve(import.meta.dirname, '../..'), RUN = process.env.RUNNING ?? join(ROOT, 'out/flight/running'), CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [places, folder] = process.argv.slice(2), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), now = () => new Date().toTimeString().slice(0, 8);
if (!places || !folder || !process.env.OLD || !process.env.NEW) { console.log('OLD=page:data NEW=page:data node price.ts PLACE,PLACE FOLDER, see README.md'); process.exit(2); }
const LIMIT = Number(process.env.LIMIT ?? 290), NAMES = places.split(','), [W, H] = sizeOf(process.env.SIZE ?? '2938x1670');
// OLD and NEW: "folder of the page:folder of the world's data". Order: old new new old old new, each a load of its own.
const SIDES: Record<string, string[]> = { old: process.env.OLD!.split(':'), new: process.env.NEW!.split(':') }, address: Record<string, string> = {}, MINE = (process.env.ORDER ?? 'old,new,new,old,old,new').split(','), given = asked();
// So many good loads of each side at each place. With JSON_OUT, for worse.ts, a spoilt one is made up for.
const parts = NAMES.flatMap((name) => ['old', 'new'].flatMap((n) => MINE.filter((m) => m === n).map((_, i) => `${name} ${n} ${i + 1}`))), out = fresh(folder, 'price-');
for (const name of process.env.JSON_OUT ? NAMES : []) { const f = join(process.env.JSON_OUT!, `price-${name}.json`); if (existsSync(f) && statSync(f).size) { console.log(`NO NUMBER: ${f} is there already`); process.exit(4); } }
const m = begin({ tool: `price at ${places}`, builds: ['old', 'new'].map((n) => built(n, SIDES[n]![0]!, SIDES[n]![1]!, given)), scripts: [], switches: `?menu=0&world=world&ms=0&view=1&clock=1${process.env.Q_OLD || process.env.Q_NEW ? `, old ${process.env.Q_OLD ?? ''}, new ${process.env.Q_NEW ?? ''}` : ''}, testMode size 1 and still, no limit of pictures a second`, window: `${W}x${H}`,
  way: 'hard jump', parts, order: given.order.length ? given.order : MINE, quiet: given.quiet, clock: "measured, in millions of the card's clocks (M)", raw: join(out, 'price.json') });
if (!heldByParent(RUN) && !heldByParent(RUN, process.ppid)) for (let said = ''; ;) { const o = takeTurn(RUN, undefined, 'timing'); if (!o) break; if (o.other !== said) console.log(now(), 'waiting for', (said = o.other).slice(0, 110)); await sleep(1000); }
const t0 = Date.now(), running = new Set<ChildProcess>(); process.on('exit', () => { for (const c of running) c.kill('SIGKILL'); }); for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => process.exit(143));
setTimeout(() => { console.log('OVER TIME'); process.exit(1); }, LIMIT * 1000).unref();
m.atTheCard(); console.log(now(), 'begins');
// Each side's own world says where a zone stands.
const POSES = Object.fromEntries(['old', 'new'].map((n) => { const world = readFileSync(lying(SIDES[n]![1]!, 'world.wsworld')); return [n, Object.fromEntries(NAMES.map((name) => [name, poseOf(name, world)]))]; })) as Record<string, Record<string, number[]>>;
for (const n of ['old', 'new']) address[n] = (await plain(SIDES[n]![0]!, SIDES[n]![1]!)).url;
const others = await watch(), card = clock(); await card.lap();
const prof = mkdtempSync(join(tmpdir(), 'passes-')), port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ['--headless=new', '--mute-audio', '--use-mock-keychain', '--password-store=basic', ...stayInside(), '--no-first-run', '--no-default-browser-check', '--disable-gpu-vsync', '--disable-frame-rate-limit', `--user-data-dir=${prof}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' }); running.add(chrome);
let bad = 0, raw: unknown; const judged: [file: string, text: string][] = [];
try {
  let l: any[] = []; for (let i = 0; i < 150 && !l.length; i++) { l = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json() as any).catch(() => []); await sleep(100); }
  const ws = new WebSocket(l.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map<number, (m: any) => void>(); ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); wait.get(m.id)?.(m); wait.delete(m.id); };
  const send = (method: string, params = {}): Promise<any> => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expression: string, most = 20_000): Promise<any> => { const m = await Promise.race([send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }), sleep(most)]) as any; if (m?.result?.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 300)); return m?.result?.result?.value; };
  const look = async (brief = true): Promise<any> => JSON.parse(await ev(`JSON.stringify(engine2.results(${brief}))`));
  await send('Page.enable'); await sizeWindow(send, [W, H]);
  const at = (v: number[], p: number) => { const x = v.filter((x) => x > 0).sort((x, y) => x - y); return x.length ? x[Math.min(x.length - 1, Math.floor(p * x.length))]! : NaN; }, KEYS = ['gpu_ms', 'gpu_cull_ms', 'gpu_main_ms', 'gpu_bloom_ms', 'gpu_tone_ms'];
  const theirs = () => { const own = family(spawnSync('/bin/ps', ['-axo', 'pid=,ppid=,comm='], { encoding: 'utf8' }).stdout, process.pid); const m = new Map<string, number>(); for (const [id, u] of used(spawnSync('/usr/sbin/ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'AGXDeviceUserClient'], { encoding: 'utf8', maxBuffer: 64 << 20 }).stdout)) if (!own.has(u.pid) && u.name !== 'WindowServer') m.set(id, u.ms); return m; };
  const restless = new Set<string>();
  type Got = { nth: number; place: string; n: string; mode: string; all: number; calm: number; parts: number[]; clean: number; of: number; tri: number; mhz: number }; const got: Got[] = []; raw = got;
  const wanted = [...MINE], counted: Record<string, number> = {}; let nth = 0;
  // For worse.ts only what nobody disturbed counts, and only a place that came to rest. A load that was spoilt is made up for at the end, as long as there is time.
  const good = (name: string, n: string) => got.filter((g) => g.place === name && g.n === n && g.clean >= 3 && !restless.has(`${name} ${g.nth}`)).map((g) => g.all), short = () => ['old', 'new'].filter((n) => NAMES.some((name) => good(name, n).length < 3));
  for (let n; (n = wanted.shift() ?? (process.env.JSON_OUT ? short()[0] : undefined)); ) { nth++;
    if (Date.now() - t0 > Number(process.env.LAST ?? 240) * 1000) { console.log('no time for another load'); break; }
    m.turn(n, nth > MINE.length);
    await send('Page.navigate', { url: `${address[n]}?menu=0&world=world&ms=0&view=1&w=${W}&h=${H}&clock=1${process.env['Q_' + n.toUpperCase()] ?? ''}` });
    let state = ''; for (let i = 0; i < 400; i++) { await sleep(100); state = await ev('window.engine2?.state()').catch(() => ''); if (state === 'running' || state === 'error') break; } if (state !== 'running') throw new Error(`${n} does not run: ${state}`);
    await ev('engine2.overlay(false)'); await ev('void engine2.testMode({ size: 1, still: true })'); for (const name of NAMES) { await ev(`void engine2.pose(${JSON.stringify(POSES[n]![name])})`); m.placed(true);
    const { rests, detail, seconds } = await atRest(async () => { const { stream } = await look(); m.drawn(stream.picture); return stream; });
    m.say(`${name} ${n} at rest after ${seconds.toFixed(0)} s, detail ${detail}`); if (!rests) { restless.add(`${name} ${nth}`); console.log(name, n, 'NOT AT REST'); }
    for (const [mode, test] of [['as it is', {}]] as [string, object][]) {
      await ev(`void engine2.testMode(${JSON.stringify({ size: 1, still: true, ...test })})`); await sleep(900); m.first(`${name} ${n}${nth}`);
      const blocks: { share: number; all: number; calm: number; parts: number[]; tri: number; mhz: number }[] = []; let clean = 0;
      for (let b = 0; b < 12 && clean < Number(process.env.BLOCKS ?? 5); b++) {
        await ev('engine2.reset()'); const from = theirs(), t = Date.now(); await card.lap(); await sleep(800); const c = await card.lap(), r = await look(false); let ms = 0; for (const [id, v] of theirs()) ms += Math.max(0, v - (from.get(id) ?? 0));
        const share = ms / (Date.now() - t), v = (r.series.gpu_ms as number[]).map((x) => x * c.mhz / 1000), canvas = JSON.stringify(r.canvas ?? r.frames?.canvas ?? ''); if (share < 0.02) clean++;
        m.drawn(r.stream?.picture); m.total(`${name} ${n}${nth}`, at(v, .5), KEYS.filter((q) => q !== 'gpu_ms').map((q) => (r.frames[q]?.p50 ?? NaN) * c.mhz / 1000), 1000 * r.frames.seconds / r.frames.drawn * c.mhz / 1000);
        blocks.push({ share, all: at(v, .5), calm: at(v, .2), parts: KEYS.map((q) => (r.frames[q]?.p50 ?? NaN) * c.mhz / 1000), tri: r.frames.triangles?.p50 / 1e6, mhz: c.mhz, detail: r.stream?.detail, copies: r.stream?.copy_detail, clusters: r.stream?.clusters_seen, hidden: r.stream?.clusters_hidden, hiders: r.stream?.hiders } as any); if (b === 0) m.say(`${now()} ${n} ${mode} size ${canvas} ${r.stream?.detail}, errors ${r.gpu_errors}, keys ${got.length ? '' : Object.keys(r.frames).filter((q) => q.startsWith('gpu')).join(' ')}`);
      }
      { const r = await look(false); writeFileSync(`${out}/${name}-${n}${nth}.png`, await pictureOf(send, [W, H])); console.log(name, n, 'errors of the card', r.gpu_errors); }
      const use = blocks.filter((b) => b.share < 0.02), l = use.length >= 3 ? use : blocks, mid = (f: (b: (typeof blocks)[0]) => number) => at(l.map(f), .5);
      const g: Got = { nth, place: name, n, mode, all: mid((b) => b.all), calm: mid((b) => b.calm), parts: KEYS.map((_, i) => mid((b) => b.parts[i]!)), clean, of: blocks.length, tri: mid((b) => b.tri), mhz: mid((b) => b.mhz) }; got.push(g);
      if (rests && (clean >= 3 || !process.env.JSON_OUT)) m.ran(`${name} ${n} ${(counted[`${name} ${n}`] = (counted[`${name} ${n}`] ?? 0) + 1)}`);
      { const q = blocks as any[], s = (k: string) => { const v = q.map((x) => Number(x[k])), [lo, hi] = [Math.min(...v), Math.max(...v)]; return lo === hi ? `${lo}` : `${lo}..${hi}`; }; m.say(`${name} ${n} stands at detail ${s('detail')}, copies ${s('copies')}, triangles ${s('tri')} M, clusters ${s('clusters')}, hidden ${s('hidden')}, hiders ${s('hiders')}`); }
      m.say(`${name} ${n} ${mode}: picture ${g.all.toFixed(2)} M clocks (calm fifth ${g.calm.toFixed(2)}); cull ${g.parts[1]!.toFixed(2)}, main ${g.parts[2]!.toFixed(2)}, bloom ${g.parts[3]!.toFixed(2)}, tone ${g.parts[4]!.toFixed(2)}; ${g.tri.toFixed(2)} M triangles, ${g.mhz.toFixed(0)} MHz, ${clean} of ${blocks.length} blocks clean${use.length >= 3 ? '' : ' DISTURBED'}`);
    }
  } }
  for (const name of NAMES) {
  const of = (n: string) => got.filter((g) => g.place === name && g.n === n && g.mode === 'as it is'), a = of('old'), b = of('new'), say = (x: number) => (x >= 0 ? '+' : '') + x.toFixed(2);
  m.say(`${name}: new less old in pairs ${b.map((g, i) => (a[i] ? `${say(g.all - a[i]!.all)} (calm ${say(g.calm - a[i]!.calm)}${g.clean >= 3 && a[i]!.clean >= 3 ? '' : ', disturbed'})` : '')).join(' ')}`); if (!a.length || !b.length) bad++;
  }
  if (process.env.JSON_OUT) for (const name of NAMES) if (short().length) { console.log(`${name}: too few good loads, no number for worse.ts`); bad++; } else judged.push([join(process.env.JSON_OUT, `price-${name}.json`), JSON.stringify({ place: name, old: good(name, 'old'), new: good(name, 'new') })]);
  ws.close();
} catch (e) { m.broke(e); bad++; }
const w = await others(); if (w.length) m.say(`others: ${w.join('; ')}`); card.end();
chrome.kill('SIGKILL'); await sleep(400); rmSync(prof, { recursive: true, force: true, maxRetries: 5 }); console.log(now(), `${((Date.now() - t0) / 1000).toFixed(0)} s at the card`); m.end(raw);
for (const [file, text] of judged) writeFileSync(file, text);          // for worse.ts, and only if no line is broken
process.exit(bad ? 1 : 0);

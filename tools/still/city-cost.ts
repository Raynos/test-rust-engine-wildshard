// Where a frame's time goes, on one page: the card's passes and the computer's parts, standing at places and on a flight over all zones.
//   PAGE=page:data node cost.ts pine-hollow-wood,nine-dragon-v2-market FOLDER      FLY=1: and the flight   Q='&passes=1'
// Many places a zone: PLACES=file.json { "pine-hollow": { "start": [x, y, z, yaw, pitch], ... }, ... }, and in place of the names the zones. The first
// place of a zone waits for REST, the others only 8 s, since most of the zone is there by then.
// Says what one page costs. For old against new take price.ts, or this one with VARIANTS, which go by turns on one visit:
//   VARIANTS='as it is={};no people={"skip":1}'
// Two pages or worlds against each other, old new new old (ORDER=abab: old new old new), each a load of its own, at places that needn't be in any stands.json:
//   (behind the data a third part may stand, what this side's address gets more: page:data:&lean=0)
//   PAIR='old=page:data;new=page:data' node cost.ts 'market=[0,3,2,5,-23.3,102,3.1416,0];riverside=[...]' FOLDER
// What a part of a shader costs, without cooking anything: the page swaps text in it before the card gets it. Each one is a load of its own.
//   With the name of a file in place of the patterns, that script runs in the page first; what it fetches as /data/steps-... is printed.
//   SWAPS=file.json    { "no lamps": [["fn (\\w+)_near\\(([^{]*)\\{", "fn $1_near($2{ return vec3f(0.0);"]], ... }, patterns and what comes for them
import { stayInside } from '../flight/src/inside.ts';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { beside, said as besides } from './beside.ts';
import { clock } from './clock.ts';
import { atRest } from './rest.ts';
import { kept, settling } from './settled.ts';
import { family, used } from '../flight/src/others.ts';
import { plain } from '../pages/plain.ts';
import { lying } from '../pages/names.ts';
import { inWorld } from '../pages/online.ts';
import { cellOf, poseOf } from '../world/src/stands.ts';

/** The page once more, with a script in front of those that draw and that make shaders. */
function fronted(page: string): string {
  if (!process.env.FIRST) return page;
  const dir = mkdtempSync(join(tmpdir(), 'front-')), first = readFileSync(process.env.FIRST!, 'utf8') + '\n';
  for (const f of readdirSync(page)) if (f === 'worker.js' || f === 'maker.js') writeFileSync(join(dir, f), first + readFileSync(join(page, f), 'utf8')); else symlinkSync(join(page, f), join(dir, f));
  return dir;
}
const SEND = "(() => { if (!window.wire) { window.wire = new BroadcastChannel('frames'); wire.onmessage = (e) => { if (typeof e.data === 'string') window.wireSaid = e.data; }; } wire.postMessage(@); })()";
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [places = '', out = ''] = process.argv.slice(2);
if (!out || !(process.env.PAGE || process.env.PAIR)) { console.log('PAGE=page:data node cost.ts PLACE,PLACE FOLDER'); process.exit(2); }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), now = () => new Date().toTimeString().slice(0, 8), t0 = Date.now(), LIMIT = Number(process.env.LIMIT ?? 285);
mkdirSync(out, { recursive: true });
const running = new Set<ChildProcess>(); process.on('exit', () => { for (const c of running) c.kill('SIGKILL'); }); for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => process.exit(143));
setTimeout(() => { console.log('OVER TIME'); process.exit(1); }, LIMIT * 1000).unref();
/** What every variant starts from. For what a player gets, whose picture may give way: BASE='{}' Q='&ms=6'. */
const BASE = JSON.parse(process.env.BASE ?? '{"size":1,"still":true}') as { size?: number };
const VARIANTS = (process.env.VARIANTS ?? 'moving={"still":false};as it is={};no people={"skip":1};no sky={"skip":18};no own shaders={"skip":4};nothing painted={"skip":8};no glow={"skip":32};no last step={"skip":64};nothing hidden={"skip":128};no plants={"bare":true};no inhabitants={"skip":1024};nor drawn={"skip":2048};nor filled={"skip":4096};no body shadows={"skip":8192}')
  .split(';').map((v) => { const at = v.indexOf('='); return [v.slice(0, at), JSON.parse(v.slice(at + 1))] as [string, object]; });
const [page, data] = (process.env.PAGE ?? process.env.PAIR!.split(';')[0]!.replace(/^[^=]*=/, '')).split(':') as [string, string], world = readFileSync(lying(data, 'world.wsworld')), { url, asked: heard } = await plain(fronted(page), data), card = clock(); await card.lap();
const prof = mkdtempSync(join(tmpdir(), 'cost-')), port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ['--headless=new', '--mute-audio', '--use-mock-keychain', '--password-store=basic', ...stayInside(), '--no-first-run', '--no-default-browser-check', '--disable-gpu-vsync', '--disable-frame-rate-limit', `--user-data-dir=${prof}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' }); running.add(chrome);
let bad = 0;
try {
  let l: any[] = []; for (let i = 0; i < 150 && !l.length; i++) { l = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json() as any).catch(() => []); await sleep(100); }
  const ws = new WebSocket(l.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map<number, (m: any) => void>(); ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); wait.get(m.id)?.(m); wait.delete(m.id); };
  const send = (method: string, params = {}): Promise<any> => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const size = settling(), ev = async (expression: string): Promise<any> => { size.heard(expression); const m = await Promise.race([send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }), sleep(20_000)]) as any; if (m?.result?.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 300)); return m?.result?.result?.value; };
  const look = async (brief: boolean): Promise<any> => JSON.parse(await ev(`JSON.stringify(engine2.results(${brief}))`));
  const [W, H] = (process.env.SIZE ?? '3456x2234').split('x').map(Number) as [number, number]; await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: W / 2, height: H / 2, deviceScaleFactor: 2, mobile: false });
  const at = (v: number[], p: number) => { const x = v.filter((x) => x > 0).sort((a, b) => a - b); return x.length ? x[Math.min(x.length - 1, Math.floor(p * x.length))]! : NaN; };
  const theirs = () => { const own = family(spawnSync('/bin/ps', ['-axo', 'pid=,ppid=,comm='], { encoding: 'utf8' }).stdout, process.pid); const m = new Map<string, number>(); for (const [i, u] of used(spawnSync('/usr/sbin/ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'AGXDeviceUserClient'], { encoding: 'utf8', maxBuffer: 64 << 20 }).stdout)) if (!own.has(u.pid) && u.name !== 'WindowServer') m.set(i, u.ms); return m; };
  const shot = async (name: string) => writeFileSync(kept(join(out, `${name}.png`)),Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  /** Measures for so many ms. Clocks (M) don't change with the card's speed, ms are reckoned at 1,490 MHz. */
  const measure = async (ms: number) => {
    size.check();
    await ev('(window.engine2Steps ??= []).length = 0'); await ev('engine2.reset()'); const from = theirs(), t = Date.now(); await card.lap(); await sleep(ms); const c = await card.lap(), r = await look(false); let took = 0; for (const [i, v] of theirs()) took += Math.max(0, v - (from.get(i) ?? 0));
    const f = r.frames, M = (x: number) => (x * c.mhz) / 1000 / 1.49, v = (r.series.gpu_ms as number[]).map(M), p = (k: string) => M(f[k]?.p50 ?? NaN);
    const steps = JSON.parse(await ev('JSON.stringify((window.engine2Steps ??= []).splice(0))')) as string[];
    return { steps, busy: loadavg()[0]!, share: took / (Date.now() - t), mhz: c.mhz, drawn: f.drawn, fps: f.drawn / f.seconds, gpu: at(v, .5), gpu95: at(v, .95), mean: v.filter((x) => x > 0).reduce((a, x, _, l) => a + x / l.length, 0), part: r.stream?.picture, cull: p('gpu_cull_ms'), main: p('gpu_main_ms'), bloom: p('gpu_bloom_ms'), tone: p('gpu_tone_ms'), cpu: f.cpu_ms.p50, cpu95: f.cpu_ms.p95, parts: f.cpu_parts_ms, tri: f.triangles?.p50 / 1e6, errors: r.gpu_errors, stream: r.stream, size: `${r.width}x${r.height}`, series: { gpu: v }, beside: beside(r, c.awake) };
  };
  const open = async (url: string, more = '') => {
    await send('Page.navigate', { url: `${url}?menu=0&world=world&ms=0&view=1&w=${W}&h=${H}&clock=1${process.env.Q ?? ''}${more}` });
    let state = ''; for (let i = 0; i < 600; i++) { await sleep(100); state = await ev('window.engine2?.state()').catch(() => ''); if (state === 'running' || state === 'error') break; } if (state !== 'running') throw new Error(`does not run: ${state}: ${String(await ev('document.body.innerText').catch(() => '')).replace(/\s+/g, ' ').slice(0, 500)}`);
    await ev('engine2.overlay(false)');
  };
  const all: Record<string, unknown> = {}, n = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '-');
  if (process.env.PAIR) {
    const sides = new Map(process.env.PAIR.split(';').map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1).split(':') as [string, string, string?]] as const)), [a, b] = [...sides.keys()] as [string, string];
    const address: Record<string, string> = {}; for (const [k, s] of sides) address[k] = (await plain(s[0], s[1])).url;
    const stand = places.split(';').map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)] as const), got: Record<string, any[]> = {};
    for (const [load, side] of (process.env.ORDER === 'abab' ? [a, b, a, b] : [a, b, b, a]).entries()) {
      if (Date.now() - t0 > (LIMIT - 60) * 1000) { console.log(now(), 'no time left for another load'); break; }
      await open(address[side]!, sides.get(side)![2] ?? '');
      for (const [where, pose] of stand) {
        await ev('void engine2.testMode({ size: 1, still: true })'); await ev(`void engine2.pose(${pose})`);
        const { rests, detail, seconds } = await atRest(async () => (await look(true)).stream, 3_000, Number(process.env.REST ?? 45) * 1000);
        console.log(now(), where, side, rests ? 'at rest' : 'NOT AT REST', `after ${seconds.toFixed(0)} s, detail ${detail}`); if (load < 2) await shot(`${where}-${side}`);
        for (const [what, test] of VARIANTS) { await ev(`void engine2.testMode(${JSON.stringify({ ...BASE, ...test })})`); await sleep(400); for (let i = 0; i < 3; i++) (got[`${where} | ${what} | ${side}`] ??= []).push({ ...(await measure(700)), load, rests, detail, seconds }); }
      }
    }
    for (const [k, l] of Object.entries(got).sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
      const calm = l.filter((m) => m.share < 0.02), use = calm.length ? calm : l, m = (f: (x: any) => number) => at(use.map(f), .5), each = [...new Set(use.map((x) => x.load))].map((o) => n(at(use.filter((x) => x.load === o).map((x) => x.gpu), .5))).join(' ');
      console.log(`${k.padEnd(30)} | gpu ${n(m((x) => x.gpu))} [${each}] (cull ${n(m((x) => x.cull))} main ${n(m((x) => x.main))}) | cpu ${n(m((x) => x.cpu))}, 95% ${n(m((x) => x.cpu95))} | fps ${n(m((x) => x.fps), 0)} | ${n(m((x) => x.tri))} M tri, ${n(m((x) => x.stream.clusters_seen), 0)} clusters, detail ${n(m((x) => x.detail))} | ${calm.length}/${l.length} calm, ${n(m((x) => x.mhz), 0)} MHz | errors ${use[0].errors}`);
    }
    writeFileSync(kept(join(out, 'pair.json')),JSON.stringify(got)); ws.close(); throw new Error('done with the swaps');
  }
  if (process.env.SWAPS) {
    const swaps = JSON.parse(readFileSync(process.env.SWAPS, 'utf8')) as Record<string, [string, string][] | string>, [name, free] = places.includes('=') ? [places.slice(0, places.indexOf('=')), places.slice(places.indexOf('=') + 1)] : [places.split(',')[0]!, ''];
    for (const [what, given] of Object.entries(swaps)) {
      const list = typeof given === 'string' ? [] : given;
      if (Date.now() - t0 > (LIMIT - 40) * 1000) { console.log(now(), 'no time left for', what); continue; }
      // The same page, but whoever makes shaders there swaps first, and says so by asking for a file that isn't there.
      const dir = mkdtempSync(join(tmpdir(), 'swaps-')); running.add({ kill: () => { rmSync(dir, { recursive: true, force: true }); return true; } } as unknown as ChildProcess);
      const first = typeof given === 'string' ? readFileSync(given, 'utf8') : `{ const make = GPUDevice.prototype.createShaderModule, list = ${JSON.stringify(list)}; GPUDevice.prototype.createShaderModule = function (d) { let code = String(d.code); list.forEach(([a, b], i) => { const now = code.replace(new RegExp(a, 'g'), b); if (now !== code) fetch('/data/swapped-' + i); code = now; }); return make.call(this, { ...d, code }); }; }\n`;
      for (const f of readdirSync(page)) if (f === 'worker.js' || f === 'maker.js') writeFileSync(join(dir, f), first + readFileSync(join(page, f), 'utf8')); else symlinkSync(join(page, f), join(dir, f));
      const side = await plain(dir, data); await open(side.url); await ev('void engine2.testMode({ size: 1, still: true })'); await ev(`void engine2.pose(${free || JSON.stringify(poseOf(name, world))})`);
      const { rests, detail, seconds } = await atRest(async () => (await look(true)).stream, 2_000, Number(process.env.REST ?? 45) * 1000), l: any[] = []; await ev(`void engine2.testMode(${JSON.stringify({ ...BASE, still: false })})`); await sleep(BASE.size ? 500 : 15_000);
      for (let i = 0; i < 4; i++) l.push(await measure(600));
      await shot(what.replaceAll(' ', '-'));
      // The switches, on the first load alone.
      if (process.env.EXTRA && !Object.keys(all).length) for (const v of process.env.EXTRA.split(';')) { await ev(`void engine2.testMode(${JSON.stringify({ size: 1, still: false, ...JSON.parse(v.slice(v.indexOf('=') + 1)) as object })})`); await sleep(400); const m = [await measure(600), await measure(600)]; all[v] = m; console.log(`${name} | ${v} | gpu ${m.map((x) => n(x.gpu)).join(' ')} main ${m.map((x) => n(x.main)).join(' ')} cull ${n(m[0]!.cull)} glow ${n(m[0]!.bloom)} last ${n(m[0]!.tone)} | cpu ${n(m[0]!.cpu)} | share ${m.map((x) => n(x.share)).join(' ')}`); }
      side.close();
      const calm = l.filter((m) => m.share < 0.02), use = calm.length ? calm : l, m = (f: (x: any) => number) => at(use.map(f), .5);
      console.log(`${now()} ${name} | ${what.padEnd(22)} | gpu ${n(m((x) => x.gpu))} main ${n(m((x) => x.main))} | fps ${n(m((x) => x.fps), 0)} | part ${n(m((x) => x.part))} | ${calm.length}/4 calm, detail ${detail}, ${rests ? 'rests' : 'NO REST'} after ${seconds.toFixed(0)} s | swapped ${list.map((_, i) => side.asked.filter((a) => a === `swapped-${i}`).length).join(' ')} | errors ${use[0].errors}`); all[what] = l;
      if (typeof given === 'string') console.log('   ', side.asked.filter((a) => a.startsWith('steps-')).at(-1) ?? 'said nothing');
    }
    writeFileSync(kept(join(out, 'swaps.json')),JSON.stringify(all)); ws.close(); throw new Error('done with the swaps');
  }
  await open(url);
  const many = process.env.PLACES ? (JSON.parse(readFileSync(process.env.PLACES, 'utf8')) as Record<string, Record<string, number[]>>) : undefined;
  const stands = places.split(',').filter(Boolean).flatMap((z): [string, () => number[], boolean][] => (many ? Object.entries(many[z]!).map(([k, v], i) => [`${z}-${k}`, () => [0, ...cellOf(world, z), ...v], i > 0]) : [[z, () => poseOf(z, world) as number[], false]]));
  // PASSES='driftwood/start:60;pine-hollow/wood:30;driftwood/start:60': stands at one after the other for so many seconds, as in play, and says once a second in how many passes the last picture was drawn and what the card counted.
  if (process.env.PASSES && many) {
    await ev('void engine2.testMode({ size: 0, still: false })');
    for (const [nr, stage] of process.env.PASSES.split(';').entries()) {
      const [to, secs] = stage.split(':') as [string, string], [z, k] = to.split('/') as [string, string]; await ev(`void engine2.pose(${JSON.stringify([0, ...cellOf(world, z), ...many[z]![k]!])})`);
      const began = Date.now(); let said = '', was = 0, told = -99;
      while (Date.now() - began < Number(secs) * 1000) {
        const s = (await look(true)).stream, t = (Date.now() - began) / 1000, all = s.clusters_seen + s.clusters_hidden_in_cull; said += s.passes;
        if (s.passes !== was || t - told >= 10) { console.log(`   ${nr + 1} ${to} ${t.toFixed(1)} s: passes ${s.passes}, drawn ${s.clusters_seen}, hidden in the cull ${s.clusters_hidden_in_cull} (${((100 * s.clusters_hidden_in_cull) / Math.max(1, all)).toFixed(0)} %), hidden in all ${s.clusters_hidden}, detail ${s.detail}, picture ${s.picture}`); was = s.passes; told = t; }
        await sleep(Math.max(0, 1000 * said.length - (Date.now() - began)));
      }
      console.log(`   ${nr + 1} ${to}, passes second by second: ${said}`);
    }
    ws.close(); throw new Error('done with the swaps');
  }
  for (const [name, pose, soon] of stands) {
    if (many && Date.now() - t0 > (LIMIT - 20) * 1000) { console.log(now(), 'no time left for', name); continue; }
    await ev('void engine2.testMode({ size: 1, still: true })'); await ev(`void engine2.pose(${JSON.stringify(pose())})`);
    // WATCH=100: only stands there for so many seconds and says how the detail and the store go on.
    if (process.env.WATCH) {
      const began = Date.now(), flat = (o: any, at = ''): string[] => Object.entries(o ?? {}).flatMap(([k, v]) => (typeof v === 'number' ? [`${at}${k} ${+v.toFixed(3)}`] : v && typeof v === 'object' && !Array.isArray(v) ? flat(v, `${at}${k}.`) : []));
      const began0: [number, number][] = [], sizes: [number, number][] = []; let said = -9, stood = NaN, since = 0; if (process.env.FREE) await ev('void engine2.testMode({ size: 0, still: false })');
      while ((Date.now() - began) / 1000 < Number(process.env.WATCH)) {
        const s = (await look(true)).stream, t = (Date.now() - began) / 1000; if (s.detail !== stood) { stood = s.detail; since = t; began0.push([stood, t]); }
        if (s.picture !== sizes.at(-1)?.[0]) sizes.push([s.picture, t]);
        if (t - said >= 4) { said = t; console.log(`   watch ${name} ${t.toFixed(0)} s: detail ${s.detail}, asked for ${s.brain.queued}, on the way ${s.brain.in_flight}, easing ${s.brain.easing}, needed ${s.brain.pages_needed}, spare ${s.brain.pages_spare}, cut left ${s.brain.cut_left}, want left ${s.brain.want_left}, MB written ${(s.brain.bytes_written / 1e6).toFixed(0)}, longest wait ${n(s.brain.longest_wait_ms, 0)} ms, loader ms ${(s.loader_ms_ever as number[]).map((x) => n(x, 0)).join('/')}, near lacks ${s.near_lacks}, picture ${n(s.picture)}, full ${Object.entries(s.full).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(' ') || '-'}, load ${loadavg()[0]!.toFixed(0)}`); }
        await sleep(300);
      }
      console.log(`   watch ${name}: detail ${stood} since second ${since.toFixed(0)} | ${began0.map(([d, t]) => `${d} at ${t.toFixed(1)}`).join(', ')}`); console.log(`   sizes ${name}: ${sizes.length - 1} changes | ${sizes.map(([p, t]) => `${n(p, 3)} at ${t.toFixed(1)}`).join(', ')}`); console.log('   store', flat((await look(true)).stream).join(', ')); await shot(`${name}-watch`); continue;
    }
    const { rests, detail, seconds } = await atRest(async () => (await look(true)).stream, soon ? 1_500 : 5_000, soon ? 8_000 : Number(process.env.REST ?? 60) * 1000);
    console.log(now(), `${name}: ${rests ? 'at rest' : 'NOT AT REST'} after ${seconds.toFixed(0)} s, detail ${detail}`); await shot(name);
    const got: Record<string, any[]> = {};
    // By turns: whoever disturbs, disturbs all.
    for (let round = 0; round < Number(process.env.ROUNDS ?? 2); round++) for (const [what, test] of VARIANTS) {
      if (!name.startsWith((test as { in?: string }).in ?? '')) continue;
      await ev(SEND.replace('@', String((test as { part?: number }).part ?? 0))); const { wait = 0.25, ...mode } = test as { wait?: number }; await ev(`void engine2.testMode(${JSON.stringify({ ...BASE, ...mode })})`); await sleep(wait * 1000); (got[what] ??= []).push(await measure(500));
      if (Date.now() - t0 > (LIMIT - 14) * 1000) { console.log(now(), 'time is up in round', round, 'at', what); round = 99; break; }
    }
    for (const [what, l] of Object.entries(got)) {
      const calm = l.filter((m) => m.share < 0.02), use = calm.length ? calm : l, m = (f: (x: any) => number) => at(use.map(f), .5);
      console.log(`${name} | ${what.padEnd(16)} | gpu ${n(m((x) => x.gpu))}, mean ${n(m((x) => x.mean))}, 95% ${n(m((x) => x.gpu95))} (cull ${n(m((x) => x.cull))} main ${n(m((x) => x.main))} glow ${n(m((x) => x.bloom))} last ${n(m((x) => x.tone))}) | cpu ${n(m((x) => x.cpu))} | fps ${n(m((x) => x.fps), 0)} | ${n(m((x) => x.tri))} M tri, ${n(m((x) => x.stream.clusters_seen), 0)} clusters, passes ${[...new Set(use.map((x) => x.stream.passes ?? '?'))].join('/')}, detail ${[...new Set(use.map((x) => n(x.stream.detail ?? NaN, 3)))].join('/')} | ${calm.length}/${l.length} calm, ${n(m((x) => x.mhz), 0)} MHz, picture ${n(m((x) => x.part))}`);
      for (const x of use) { console.log(besides(x.beside)); console.log('   processor:', Object.entries(x.parts).map(([k, v]: any) => `${k} ${n(v.p50)}/${n(v.p95)}`).join(', '), `all ${n(x.cpu)}/${n(x.cpu95)}`); }
      if (what === 'moving') console.log('   cpu parts:', Object.entries(use[0].parts).map(([k, v]: any) => `${k} ${n(v.p50)}/${n(v.p95)}`).join(', '), '| errors', use[0].errors, '| size', use[0].size);
    }
    for (const x of (process.env.SHOW ?? '').split(';').filter(Boolean)) { const at = x.indexOf('='), says = x.slice(at + 1), mode = says.startsWith('{') ? JSON.parse(says) as object : {}; await ev(SEND.replace('@', says.startsWith('{') ? '0' : says)); await ev(`void engine2.testMode(${JSON.stringify({ ...BASE, size: 1, skip: x.startsWith('who') ? 32 : 0, ...mode })})`); await sleep(500); await shot(`${name}-${x.slice(0, at)}`); }
    // STROLL=5,20,25,20: the same walk without an end, so many m/s and degrees, so many seconds of walking and then of standing: every half second what detail there is, how full the store is and what waits. No timing.
    if (process.env.STROLL) {
      const [fast, turn, goes, stands] = process.env.STROLL.split(',').map(Number) as [number, number, number, number], p0 = pose(), poses: number[][] = []; let [x, z, yaw] = [p0[3]!, p0[5]!, p0[6]!];
      for (let s = 0; s <= goes; s += 0.05) { poses.push([+s.toFixed(2), p0[1]!, p0[2]!, x, p0[4]!, z, yaw, p0[7]!]); x -= Math.sin(yaw) * fast * 0.05; z -= Math.cos(yaw) * fast * 0.05; yaw += ((Math.sin((s / 3.6) * 2 * Math.PI) * turn * 0.05) * Math.PI) / 180; }
      await ev(`void engine2.testMode({"size":0,"still":false})`); await sleep(1500); const began = Date.now(), rows: any[] = [];
      await ev(`void engine2.play(${JSON.stringify({ name: 'stroll', laps: 1, lapSeconds: goes, loop: false, poses })})`);
      while (Date.now() - began < (goes + stands) * 1000) { const l = await look(true), q = l.stream ?? {}; rows.push([+((Date.now() - began) / 1000).toFixed(1), q.detail, q.pages, q.copied, q.late, q.waiting, q.loosened_frames, l.part ?? l.size]); await sleep(500); }
      let was = ''; for (const r of rows) { const k = String(r[1]); if (k !== was || rows.indexOf(r) % 10 === 0) console.log(`${name} second ${r[0]} | detail ${r[1]} | pages ${r[2]} | copied ${r[3]} | late ${r[4]} | waiting ${r[5]} | loosened ${r[6]}`); was = k; }
      all[`${name} stroll`] = rows;
    }
    // WALK=5,20: walks on from there, so many metres a second, turning so many degrees a second to and fro. All variants by turns, twice.
    if (process.env.WALK) {
      const [fast, turn] = process.env.WALK.split(',').map(Number) as [number, number], p0 = pose(), poses: number[][] = [], S = 3.6, legs: Record<string, any[]> = {}; let [x, z, yaw] = [p0[3]!, p0[5]!, p0[6]!];
      for (let s = 0; s <= S; s += 0.05) { poses.push([+s.toFixed(2), p0[1]!, p0[2]!, x, p0[4]!, z, yaw, p0[7]!]); x -= Math.sin(yaw) * fast * 0.05; z -= Math.cos(yaw) * fast * 0.05; yaw += ((Math.sin((s / S) * 2 * Math.PI) * turn * 0.05) * Math.PI) / 180; }
      for (let round = 0; round < 3; round++) for (const [what, test] of VARIANTS) {
        await ev(`void engine2.testMode(${JSON.stringify({ ...BASE, still: false, ...test })})`); await ev(`void engine2.play(${JSON.stringify({ name: 'walk', laps: 1, lapSeconds: S, loop: false, poses })})`); await sleep(500);
        const k0 = (await look(true)).stream?.kept_lists; const m = { ...await measure(2600) } as any; m.kept = m.stream?.kept_lists - k0; if (round) (legs[what] ??= []).push(m); await sleep(700);
      }
      for (const [what, l] of Object.entries(legs)) { const g = l.flatMap((m) => m.series.gpu); console.log(`${name} walking | ${what.padEnd(10)} | mean ${n(g.reduce((a: number, b: number) => a + b, 0) / g.length)}, median ${n(at(g, .5))}, 95% ${n(at(g, .95))} | ${l.map((m) => n(m.mean)).join(' ')} | fps ${l.map((m) => n(m.fps, 0)).join(' ')} | late ${n(100 * g.filter((x: number) => x > 8.33).length / g.length, 1)} % over 8.33 ms | lists kept in ${l.reduce((a, m) => a + m.kept, 0)} of ${l.reduce((a, m) => a + m.drawn, 0)} pictures`); for (const m of l) console.log(besides(m.beside)); all[`${name} walking`] = legs; }
    }
    // MOVES='turn=0.5,0;walk=0,0.05': three poses, each so many degrees and metres to the side further; the third drawn from the second one's lists, and from its own.
    for (const x of (process.env.MOVES ?? '').split(';').filter(Boolean)) {
      const [what, by] = x.split('=') as [string, string], [turn, step] = by.split(',').map(Number) as [number, number], p0 = pose(), mode = (m: object) => ev(`void engine2.testMode(${JSON.stringify({ ...BASE, size: 1, ...m })})`);
      const to = (k: number) => { const p = [...p0], yaw = p[6]!; p[3]! += Math.cos(yaw) * step * k; p[5]! -= Math.sin(yaw) * step * k; p[6]! += (turn * k * Math.PI) / 180; return ev(`void engine2.pose(${JSON.stringify(p)})`); };
      await mode({ twice: 2 }); for (const k of [0, 1, 2]) { await to(k); await sleep(350); }
      await ev('engine2.reset()'); await sleep(300); const kept = (await look(false)).frames; await shot(`${name}-${what}-new`);
      await mode({ twice: 0 }); await ev('engine2.reset()'); await sleep(300); const own = (await look(false)).frames; await shot(`${name}-${what}-old`); await sleep(200); await shot(`${name}-${what}-again`);
      console.log(`   ${name} ${what}: cull ${n(kept.gpu_cull_ms?.p50)} with the lists kept, ${n(own.gpu_cull_ms?.p50)} with its own; ${n(kept.triangles?.p50 / 1e6)} and ${n(own.triangles?.p50 / 1e6)} M triangles`);
    }
    // SMALL='walk=0,0,0.05;round=0.9,0.05,0': steps as small as a real picture's: degrees, metres to the side and ahead. At SPOTS places, each AHEAD metres further on. Counts only if no picture between
    // the step before and the shot made lists of its own; else once more, up to 10 times.
    for (let spot = 0; process.env.SMALL && spot < Number(process.env.SPOTS ?? 1); spot++) for (const x of process.env.SMALL.split(';')) {
      if (Date.now() - t0 > (LIMIT - 16) * 1000) { console.log(now(), 'no time left for spot', spot, x); continue; }
      const [what, by] = x.split('=') as [string, string], [turn, side, ahead] = by.split(',').map(Number) as [number, number, number], p0 = [...pose()], y0 = p0[6]!, on = Number(process.env.AHEAD ?? 3) * spot, name3 = `${name}${spot}-${what}`;
      p0[3]! -= Math.sin(y0) * on; p0[5]! -= Math.cos(y0) * on;
      const mode = (m: object) => ev(`void engine2.testMode(${JSON.stringify({ ...BASE, size: 1, ...m })})`);
      const to = (k: number) => { const p = [...p0], yaw = p[6]!; p[3]! += (Math.cos(yaw) * side - Math.sin(yaw) * ahead) * k; p[5]! -= (Math.sin(yaw) * side + Math.cos(yaw) * ahead) * k; p[6]! += (turn * k * Math.PI) / 180; return ev(`void engine2.pose(${JSON.stringify(p)})`); };
      // step.js lets the pictures go one by one: the one at the step before makes lists, the next is drawn from them, and that one stands still for its shot.
      const tell = (m: object) => ev(SEND.replace('@', JSON.stringify(m))), next = async (): Promise<any> => { await ev('window.wireSaid = ""'); await tell({ step: 1 }); for (let i = 0; i < 60; i++) { await sleep(15); const s = await ev('window.wireSaid'); if (s) return JSON.parse(s); } throw new Error('no picture came'); };
      await mode({ twice: 1 }); await to(0); if (x === process.env.SMALL.split(';')[0]) await atRest(async () => (await look(true)).stream, 800, 4_000);
      let tries = 0, held = false, a: any, b: any, c: any;
      while (!held && tries++ < 12) {
        await tell({ free: 1 }); await to(0); await sleep(150); await tell({ hold: 1 }); await sleep(40);
        a = await next(); if (!a.own) a = await next(); if (a.own) a = await next();   // the last one at the first pose had kept lists, so the next makes its own
        await to(1); await sleep(40); b = await next(); await to(2); await sleep(40); c = await next(); held = b.drawn && b.own && c.drawn && !c.own;
      }
      await shot(`${name3}-new`); await mode({ twice: 0 }); await sleep(40); let o: any; for (let i = 0; i < 4; i++) o = await next();
      await shot(`${name3}-old`); await next(); await shot(`${name3}-again`); await tell({ free: 1 });
      const off = Math.hypot(...[0, 1, 2].map((k) => c.at[k] - o.at[k])), went = Math.hypot(...[0, 1, 2].map((k) => c.at[k] - b.at[k])), turned = Math.hypot(...[0, 1, 2].map((k) => c.ahead[k] - b.ahead[k])) / Math.hypot(...c.ahead);
      console.log(`   small ${name3}: ${held && o.own && off < 1e-4 ? 'HELD' : 'NOT HELD'} after ${Math.min(tries, 12)} tries, went ${n(went, 3)} m and ${n(turned * 57.3)} degrees between the lists and the picture, lists made for steps of ${n(b.step, 3)} m`);
    }
    // RIDE='turn3=3,0,0,3;stop1=10,0,0,3,1;limit=0.9,0,0,2,0,1.25': degrees, metres to the side and ahead for each picture; so many pictures; then so many that stand; the last step so many times as long. Each
    // picture goes by itself. The last one is shot with lists kept as the page likes (new), with own lists after the same way (old), and that once more (again). FORCE=1: the last one draws from the lists before, whatever the page wants.
    // JUMP=driftwood/start: the last rows are the first six pictures after a jump there.
    const rides = (process.env.RIDE ?? '').split(';').filter(Boolean), jump = process.env.JUMP?.split('/'), far = jump && many ? [0, ...cellOf(world, jump[0]!), ...many[jump[0]!]![jump[1]!]!] : undefined;
    if (rides.length || far) {
      const base = pose(), mode = (m: object) => ev(`void engine2.testMode(${JSON.stringify({ ...BASE, size: 1, ...m })})`), put = (p: number[]) => ev(`void engine2.pose(${JSON.stringify(p)})`), tell = (m: object) => ev(SEND.replace('@', JSON.stringify(m)));
      const next = async (force = false): Promise<any> => { await ev('window.wireSaid = ""'); await tell({ step: 1, force }); for (let i = 0; i < 100; i++) { await sleep(12); const s = await ev('window.wireSaid'); if (s) return JSON.parse(s); } throw new Error('no picture came'); };
      let turns = ''; // A name that ends like walk_00220: so many passes for each picture, as if the page's rule changed its mind on the way.
      const go = async (from: number[], way: number[][], twice: number, calm: number): Promise<any[]> => {
        await tell({ free: 1 }); await mode({ twice }); await put(from); await sleep(calm); await tell({ hold: 1 }); await sleep(30); let a = await next(); if (twice) { if (!a.own) a = await next(); if (a.own) a = await next(); }
        const all: any[] = []; for (const [i, p] of way.entries()) { if (turns) await mode({ twice, passes: Number(turns[i]) }); await put(p); await sleep(25); all.push(await next(!!process.env.FORCE && !!twice && i === way.length - 1)); } return all;
      };
      const row = async (what: string, from: number[], way: number[][], calm: number) => {
        // A picture that drew a strip of shadows too says nothing about the limit: once more.
        // WARM=1: walked once before anything is shot, and waited at its end, so that nothing still loads between the shots.
        if (process.env.WARM) { await go(from, way, 0, calm); await tell({ free: 1 }); await atRest(async () => (await look(true)).stream, 1_000, 4_000); }
        // SAME=1: old and again are the two pictures right behind it, at the same place with own lists, the loaders stopped: the same store. For ways that end standing still.
        if (process.env.SAME) {
          let l: any[] = [], tries = 0; do l = await go(from, way, 1, calm + tries * 7); while (l.some((x) => x.shade) && ++tries < 9); await tell({ halt: 1 }); await shot(`${name}-${what}-new`); await mode({ twice: 0 });
          const a = await next(); await shot(`${name}-${what}-old`); const b = await next(); await shot(`${name}-${what}-again`);
          console.log(`   ride ${name}-${what}: ${l.map((x) => (x.shade ? 'S' : x.own ? 'O' : 'k')).join('')}, last picture ${l.at(-1).own ? 'own lists' : 'KEPT lists'}, then ${[a, b].map((x) => (x.shade ? 'S' : x.own ? 'O' : 'k')).join('')} from the same store`); return;
        }
        let l: any[] = [], tries = 0; do l = await go(from, way, process.env.CONTROL ? 0 : 1, calm + tries * 7); while (process.env.UNSHADED && l.some((x) => x.shade) && ++tries < 9); await shot(`${name}-${what}-new`); await go(from, way, 0, calm); await shot(`${name}-${what}-old`); await go(from, way, 0, calm); await shot(`${name}-${what}-again`);
        console.log(`   ride ${name}-${what}: ${l.map((x) => (!x.drawn ? '-' : x.shade ? 'S' : x.own ? 'O' : 'k')).join('')}, last picture ${process.env.FORCE ? 'FORCED onto the lists before' : l.at(-1).own ? 'own lists' : 'KEPT lists'}, room for ${n(l.at(-2)?.step ?? 0, 3)} m`);
      };
      // AFTER=4: k pictures after the first that keeps its lists again after a jump, for k from 0 on: see step-after.js.
      for (let k = 0; far && k < Number(process.env.AFTER ?? 0) && Date.now() - t0 < (LIMIT - 30) * 1000; k++) {
        await tell({ free: 1 }); await mode({ twice: 1 }); await put(base); await atRest(async () => (await look(true)).stream, 1_500, k ? 8_000 : 6_000);
        await tell({ hold: 1 }); await sleep(30); await next(); await tell({ arm: k }); await put(far); await sleep(25);
        const l: any[] = [], from = Date.now(), big = (x: any) => Object.entries(x.writes as Record<string, number>).sort((a, b) => b[1] - a[1]).slice(0, 16).map(([what, b]) => `${what} ${(b / 1024).toFixed(1)}`).join(', ') || 'none';
        do l.push(await next()); while (!l.at(-1).halted && Date.now() - from < 15_000);
        const said = l.map((x) => (!x.drawn ? '-' : x.shade ? 'S' : x.own ? 'O' : 'k')).join(''); console.log(`   after ${name}-after${k}: ${l.length} pictures in ${((Date.now() - from) / 1000).toFixed(1)} s, ${said.length > 60 ? '...' : ''}${said.slice(-60)}, ${l.at(-1).halted ? (l.at(-1).own ? 'own lists' : 'KEPT lists') : 'NEVER KEPT'} | KB written then: ${big(l.at(-1))} | the one before: ${big(l.at(-2) ?? l.at(-1))}`);
        // Why not? What the page says itself then, and whether they are kept again after eight seconds in which the pictures went by themselves.
        const why = async (when: string) => { const s = (await look(true)).stream; console.log(`      ${when}: ${Object.entries(s).filter(([key]) => /^(passes|detail|kept_lists|late|asked|on_the_way|easing|begun|waiting|late_after|spare|picture|copied|pages|draws_whole|repeat|two)/.test(key)).map(([key, v]) => `${key} ${v}`).join(', ')}`); };
        await why('stepped');
        if (!l.at(-1).halted) {
          await tell({ free: 1 }); await sleep(8_000); await why('after 8 s by themselves'); await tell({ hold: 1 }); await sleep(30); const m: any[] = []; while (m.length < 24) m.push(await next());
          console.log(`      then: ${m.map((x) => (!x.drawn ? '-' : x.shade ? 'S' : x.own ? 'O' : 'k')).join('')}`); continue;
        }
        await shot(`${name}-after${k}-new`); await mode({ twice: 0 });
        for (const s of ['old', 'again']) { const x = await next(); await shot(`${name}-after${k}-${s}`); console.log(`      ${s}: ${x.shade ? 'S' : x.own ? 'O' : 'k'}, ${x.waiting} answers of the loaders wait, KB written: ${big(x)}`); }
      }
      if (far && !process.env.AFTER) { await put(far); await atRest(async () => (await look(true)).stream, 1_500, 12_000); }
      await put(base); await atRest(async () => (await look(true)).stream, 1_000, 6_000);
      for (const x of rides) {
        if (Date.now() - t0 > (LIMIT - 14) * 1000) { console.log(now(), 'no time left for', x); continue; }
        const [what, by] = x.split('=') as [string, string], [turn = 0, side = 0, ahead = 0, steps = 2, stills = 0, last = 1] = by.split(',').map(Number), way: number[][] = []; let p = [...base];
        for (let i = 0; i < steps; i++) { const f = i === steps - 1 ? last : 1, yaw = p[6]!; p = [...p]; p[3]! += (Math.cos(yaw) * side - Math.sin(yaw) * ahead) * f; p[5]! -= (Math.sin(yaw) * side + Math.cos(yaw) * ahead) * f; p[6]! += (turn * f * Math.PI) / 180; way.push(p); }
        for (let i = 0; i < stills; i++) way.push(p); turns = /_([02]+)$/.exec(what)?.[1] ?? ''; if (turns && turns.length !== way.length) throw new Error(`${what}: ${way.length} pictures`); await row(what, base, way, 150);
      }
      if (far && !process.env.AFTER) for (let k = 1; k <= 6 && Date.now() - t0 < (LIMIT - 18) * 1000; k++) await row(`jump${k}`, base, Array.from({ length: k }, () => far), 900);
      await tell({ free: 1 });
    }
    await ev(SEND.replace('@', '1')); await sleep(200); console.log('   said:', await ev('window.wireSaid'), '| errors', (Object.values(got).flat().at(-1) as any).errors);
    { const r = await look(true); if (r.gpu_errors > 0) console.log('   what the card refused:', JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => /error|warning|lost|losses/.test(k)))).slice(0, 1500), '| page:', String(await ev('document.body.innerText').catch(() => '')).split('\n').filter((l) => /error|refuse|invalid|not valid|memory/i.test(l)).slice(0, 6).join(' / ')); }
    all[name] = Object.fromEntries(Object.entries(got).map(([k, l]) => [k, l.map((m) => ({ ...m, rests, detail }))])); await ev('void engine2.testMode({ size: 1 })');
  }
  if (process.env.FIRST) console.log('   page said:', Object.entries(heard.filter((a: string) => a.startsWith('steps-swapped')).reduce((n: any, a: string) => ({ ...n, [a]: (n[a] ?? 0) + 1 }), {})).map(([k, v]) => `${k} ${v}`).join(', ') || 'nothing swapped');
  if (process.env.FLY) {
    // From zone to zone, always the nearest next, 60 m over their zero, at 70 m/s, 2 s of measuring at a time.
    const read = inWorld(world)!, wide = Math.sqrt(read.stands.length), half = (wide - 1) / 2, left = new Map<string, [number, number]>();
    read.stands.forEach((k, i) => { const at: [number, number] = [i % wide - half, Math.floor(i / wide) - half], old = left.get(read.names[k]!); if (!old || Math.hypot(...at) < Math.hypot(...old)) left.set(read.names[k]!, at); });
    const CELL = Number(process.env.CELL ?? 562.5), HIGH = 60, FAST = Number(process.env.FAST ?? 70); let here: [number, number] = [0, 0]; const way: [string, [number, number]][] = [];
    while (left.size) { const [k, c] = [...left].reduce((a, b) => (Math.hypot(b[1][0] - here[0], b[1][1] - here[1]) < Math.hypot(a[1][0] - here[0], a[1][1] - here[1]) ? b : a)); left.delete(k); way.push([k, c]); here = c; }
    const poses: number[][] = []; let t = 0, yaw = 0;
    for (let i = 0; i + 1 < way.length; i++) { const [a, b] = [way[i]![1], way[i + 1]![1]], d = Math.hypot(b[0] - a[0], b[1] - a[1]) * CELL, s = d / FAST; let to = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])); to = yaw + Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw)); const from = yaw;
      for (let u = 0; u < s; u += 0.1) { const k = u / s, x = (a[0] + (b[0] - a[0]) * k), z = (a[1] + (b[1] - a[1]) * k), cx = Math.round(x), cz = Math.round(z), e = Math.min(1, u / 2); poses.push([+(t + u).toFixed(2), cx, cz, +((x - cx) * CELL).toFixed(2), HIGH, +((z - cz) * CELL).toFixed(2), +(from + (to - from) * e * e * (3 - 2 * e)).toFixed(4), -0.12]); }
      t += s; yaw = to; }
    console.log(now(), 'flight', way.map(([k]) => k).join(' > '), `${t.toFixed(0)} s`);
    await ev(`void engine2.pose(${JSON.stringify(poses[0])})`); await atRest(async () => (await look(true)).stream, 2_000, 30_000);
    await ev(`void engine2.play(${JSON.stringify({ name: 'all', laps: 1, lapSeconds: poses.at(-1)![0], loop: false, poses })})`); const began = Date.now(), legs: any[] = [];
    while (Date.now() - began < (t - 2.5) * 1000 && Date.now() - t0 < (LIMIT - 12) * 1000) { const m = await measure(2000), p = JSON.parse(await ev('JSON.stringify(engine2.place())') ?? 'null'); legs.push({ ...m, where: p ? read.names[read.stands[(p.cell[1] + half) * wide + p.cell[0] + half]!] : '?', s: (Date.now() - began) / 1000 }); }
    const by = new Map<string, any[]>(); for (const m of legs) by.set(m.where, [...(by.get(m.where) ?? []), m]);
    for (const [k, l] of by) { const calm = l.filter((m) => m.share < 0.02), use = calm.length ? calm : l, m = (f: (x: any) => number) => at(use.map(f), .5), g = use.flatMap((x) => x.series.gpu); console.log(`flight | ${k.padEnd(15)} | gpu ${n(at(g, .5))}, 95% ${n(at(g, .95))}, worst 2 s ${n(Math.max(...use.map((x) => x.gpu)))} (cull ${n(m((x) => x.cull))} main ${n(m((x) => x.main))} glow ${n(m((x) => x.bloom))} last ${n(m((x) => x.tone))}) | cpu ${n(m((x) => x.cpu))}, 95% ${n(Math.max(...use.map((x) => x.cpu95)))} | fps ${n(m((x) => x.fps), 0)} | ${n(m((x) => x.tri))} M tri | ${calm.length}/${l.length} calm`); }
    const g = legs.flatMap((x) => x.series.gpu); console.log(`flight | ALL             | gpu ${n(at(g, .5))}, 95% ${n(at(g, .95))}, over 8.3 ms ${n(100 * g.filter((x: number) => x > 8.3).length / g.length, 1)} % of ${g.length} frames`);
    all.flight = legs;
  }
  writeFileSync(kept(join(out, 'cost.json')),JSON.stringify(all)); ws.close();
} catch (e) { if (!String(e).includes('done with the swaps')) { console.log('BROKE OFF', String(e).slice(0, 700)); bad++; } }
card.end(); chrome.kill('SIGKILL'); await sleep(400); rmSync(prof, { recursive: true, force: true, maxRetries: 5 }); console.log(now(), `${((Date.now() - t0) / 1000).toFixed(0)} s at the card`); process.exit(bad);

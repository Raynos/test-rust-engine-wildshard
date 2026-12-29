// Where a frame's time goes, on one page: the card's passes and the computer's parts, standing at places and on a flight over all zones.
//   PAGE=page:data node cost.ts pine-hollow-wood,nine-dragon-v2-market FOLDER      FLY=1: and the flight   Q='&passes=1'
// Says what one page costs. For old against new take price.ts, or this one with VARIANTS, which go by turns on one visit:
//   VARIANTS='as it is={};no people={"skip":1}'
// Two pages or worlds against each other, old new new old (ORDER=abab: old new old new), each a load of its own, at places that needn't be in any stands.json:
//   PAIR='old=page:data;new=page:data' node cost.ts 'market=[0,3,2,5,-23.3,102,3.1416,0];riverside=[...]' FOLDER
// What a part of a shader costs, without cooking anything: the page swaps text in it before the card gets it. Each one is a load of its own.
//   With the name of a file in place of the patterns, that script runs in the page first; what it fetches as /data/steps-... is printed.
//   SWAPS=file.json    { "no lamps": [["fn (\\w+)_near\\(([^{]*)\\{", "fn $1_near($2{ return vec3f(0.0);"]], ... }, patterns and what comes for them
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clock } from './clock.ts';
import { atRest } from './rest.ts';
import { family, used } from '../flight/src/others.ts';
import { plain } from '../pages/plain.ts';
import { lying } from '../pages/names.ts';
import { inWorld } from '../pages/online.ts';
import { poseOf } from '../world/src/stands.ts';
import { stayInside } from '../flight/src/inside.ts';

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
const [page, data] = (process.env.PAGE ?? process.env.PAIR!.split(';')[0]!.replace(/^[^=]*=/, '')).split(':') as [string, string], world = readFileSync(lying(data, 'world.wsworld')), { url } = await plain(page, data), card = clock(); await card.lap();
const prof = mkdtempSync(join(tmpdir(), 'cost-')), port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ['--headless=new', '--mute-audio', '--use-mock-keychain', '--password-store=basic', '--no-first-run', '--no-default-browser-check', '--disable-gpu-vsync', '--disable-frame-rate-limit', ...stayInside(), `--user-data-dir=${prof}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' }); running.add(chrome);
let bad = 0;
try {
  let l: any[] = []; for (let i = 0; i < 150 && !l.length; i++) { l = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json() as any).catch(() => []); await sleep(100); }
  const ws = new WebSocket(l.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map<number, (m: any) => void>(); ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); wait.get(m.id)?.(m); wait.delete(m.id); };
  const send = (method: string, params = {}): Promise<any> => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expression: string): Promise<any> => { const m = await Promise.race([send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }), sleep(20_000)]) as any; if (m?.result?.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 300)); return m?.result?.result?.value; };
  const look = async (brief: boolean): Promise<any> => JSON.parse(await ev(`JSON.stringify(engine2.results(${brief}))`));
  const [W, H] = (process.env.SIZE ?? '3456x2234').split('x').map(Number) as [number, number]; await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: W / 2, height: H / 2, deviceScaleFactor: 2, mobile: false });
  const at = (v: number[], p: number) => { const x = v.filter((x) => x > 0).sort((a, b) => a - b); return x.length ? x[Math.min(x.length - 1, Math.floor(p * x.length))]! : NaN; };
  const theirs = () => { const own = family(spawnSync('/bin/ps', ['-axo', 'pid=,ppid=,comm='], { encoding: 'utf8' }).stdout, process.pid); const m = new Map<string, number>(); for (const [i, u] of used(spawnSync('/usr/sbin/ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'AGXDeviceUserClient'], { encoding: 'utf8', maxBuffer: 64 << 20 }).stdout)) if (!own.has(u.pid) && u.name !== 'WindowServer') m.set(i, u.ms); return m; };
  const shot = async (name: string) => writeFileSync(join(out, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  /** Measures for so many ms. Clocks (M) don't change with the card's speed, ms are reckoned at 1,490 MHz. */
  const measure = async (ms: number) => {
    await ev('engine2.reset()'); const from = theirs(), t = Date.now(); await card.lap(); await sleep(ms); const c = await card.lap(), r = await look(false); let took = 0; for (const [i, v] of theirs()) took += Math.max(0, v - (from.get(i) ?? 0));
    const f = r.frames, M = (x: number) => (x * c.mhz) / 1000 / 1.49, v = (r.series.gpu_ms as number[]).map(M), p = (k: string) => M(f[k]?.p50 ?? NaN);
    return { share: took / (Date.now() - t), mhz: c.mhz, fps: f.drawn / f.seconds, gpu: at(v, .5), gpu95: at(v, .95), part: r.stream?.picture, cull: p('gpu_cull_ms'), main: p('gpu_main_ms'), bloom: p('gpu_bloom_ms'), tone: p('gpu_tone_ms'), cpu: f.cpu_ms.p50, cpu95: f.cpu_ms.p95, parts: f.cpu_parts_ms, tri: f.triangles?.p50 / 1e6, errors: r.gpu_errors, stream: r.stream, size: `${r.width}x${r.height}`, series: { gpu: v } };
  };
  const open = async (url: string) => {
    await send('Page.navigate', { url: `${url}?menu=0&world=world&ms=0&view=1&w=${W}&h=${H}&clock=1${process.env.Q ?? ''}` });
    let state = ''; for (let i = 0; i < 600; i++) { await sleep(100); state = await ev('window.engine2?.state()').catch(() => ''); if (state === 'running' || state === 'error') break; } if (state !== 'running') throw new Error(`does not run: ${state}`);
    await ev('engine2.overlay(false)');
  };
  const all: Record<string, unknown> = {}, n = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '-');
  if (process.env.PAIR) {
    const sides = new Map(process.env.PAIR.split(';').map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1).split(':') as [string, string]] as const)), [a, b] = [...sides.keys()] as [string, string];
    const address: Record<string, string> = {}; for (const [k, s] of sides) address[k] = (await plain(...s)).url;
    const stand = places.split(';').map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)] as const), got: Record<string, any[]> = {};
    for (const [load, side] of (process.env.ORDER === 'abab' ? [a, b, a, b] : [a, b, b, a]).entries()) {
      if (Date.now() - t0 > (LIMIT - 60) * 1000) { console.log(now(), 'no time left for another load'); break; }
      await open(address[side]!);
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
    writeFileSync(join(out, 'pair.json'), JSON.stringify(got)); ws.close(); throw new Error('done with the swaps');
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
    writeFileSync(join(out, 'swaps.json'), JSON.stringify(all)); ws.close(); throw new Error('done with the swaps');
  }
  await open(url);
  for (const name of places.split(',').filter(Boolean)) {
    await ev('void engine2.testMode({ size: 1, still: true })'); await ev(`void engine2.pose(${JSON.stringify(poseOf(name, world))})`);
    const { rests, detail, seconds } = await atRest(async () => (await look(true)).stream, 5_000, Number(process.env.REST ?? 60) * 1000);
    console.log(now(), `${name}: ${rests ? 'at rest' : 'NOT AT REST'} after ${seconds.toFixed(0)} s, detail ${detail}`); await shot(name);
    const got: Record<string, any[]> = {};
    // By turns: whoever disturbs, disturbs all.
    for (let round = 0; round < Number(process.env.ROUNDS ?? 2); round++) for (const [what, test] of VARIANTS) {
      await ev(`void engine2.testMode(${JSON.stringify({ ...BASE, ...test })})`); await sleep(350); (got[what] ??= []).push(await measure(700));
    }
    for (const [what, l] of Object.entries(got)) {
      const calm = l.filter((m) => m.share < 0.02), use = calm.length ? calm : l, m = (f: (x: any) => number) => at(use.map(f), .5);
      console.log(`${name} | ${what.padEnd(16)} | gpu ${n(m((x) => x.gpu))} (cull ${n(m((x) => x.cull))} main ${n(m((x) => x.main))} glow ${n(m((x) => x.bloom))} last ${n(m((x) => x.tone))}) | cpu ${n(m((x) => x.cpu))} | fps ${n(m((x) => x.fps), 0)} | ${n(m((x) => x.tri))} M tri, ${n(m((x) => x.stream.clusters_seen), 0)} clusters | ${calm.length}/${l.length} calm, ${n(m((x) => x.mhz), 0)} MHz, picture ${n(m((x) => x.part))}`);
      if (what === 'moving') console.log('   cpu parts:', Object.entries(use[0].parts).map(([k, v]: any) => `${k} ${n(v.p50)}/${n(v.p95)}`).join(', '), '| errors', use[0].errors, '| size', use[0].size);
    }
    all[name] = got; await ev('void engine2.testMode({ size: 1 })');
  }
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
  writeFileSync(join(out, 'cost.json'), JSON.stringify(all)); ws.close();
} catch (e) { if (!String(e).includes('done with the swaps')) { console.log('BROKE OFF', String(e).slice(0, 700)); bad++; } }
card.end(); chrome.kill('SIGKILL'); await sleep(400); rmSync(prof, { recursive: true, force: true, maxRetries: 5 }); console.log(now(), `${((Date.now() - t0) / 1000).toFixed(0)} s at the card`); process.exit(bad);

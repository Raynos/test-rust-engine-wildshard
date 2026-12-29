// The same path on several pages: a load each, clock and wind held, one still for every pose.
//   SHOTS=path.json node stills.ts FOLDER old=page:data new=page:data again=page:data
// With "plants": true a picture counts as wrong when no field of plants grows there: a zone can stand without its fields and look at rest.
// SHOTS holds [{ "name": "walk", "poses": [[0,0,-1,150,50,150,0.785,-0.15], ...] }]. Q_new='&trunks=0' goes behind the address of `new`, SIZE_new=3456x2234 is its picture's size.
// `at` in a path is the second at which its time stands, for what goes a round: a train, a lift.
// What the page or the card calls an error on the way counts as wrong too, with the zone it was said in: a picture can look whole all the same.
// FRESH=1 loads the page anew for every path: after other views some zones don't come out as on a fresh page. PORT is Chrome's, for runs side by side.
import { type ChildProcess, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { heldByParent, takeTurn } from '../flight/src/steps.ts';
import { stayInside } from '../flight/src/inside.ts';
const ROOT = join(import.meta.dirname, '../..'), RUN = process.env.RUNNING ?? join(ROOT, 'out/flight/running'), SERVER = process.env.SERVER ?? join(ROOT, 'target/release/server'), CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [out, ...sides] = process.argv.slice(2) as [string, ...string[]];
const shots = JSON.parse(readFileSync(process.env.SHOTS!, 'utf8')) as { name: string; at?: number; poses: (number[] | null)[]; plants?: boolean }[], sizeOf = (side = '') => (process.env['SIZE_' + side] ?? process.env.SIZE ?? '2938x1670').split('x').map(Number) as [number, number], sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
if (!heldByParent(RUN) && !heldByParent(RUN, process.ppid)) while (takeTurn(RUN, undefined, 'picture')) await sleep(1000);
const running = new Set<ChildProcess>(), t0 = Date.now(); process.on('exit', () => { for (const c of running) c.kill('SIGKILL'); }); for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => process.exit(143));
setTimeout(() => { console.log('OVER TIME'); process.exit(1); }, Number(process.env.LIMIT ?? 290) * 1000).unref();
mkdirSync(out, { recursive: true });
const prof = mkdtempSync(join(tmpdir(), 'shots-')); let bad = 0;
const chrome = spawn(CHROME, ['--headless=new', '--mute-audio', '--use-mock-keychain', '--password-store=basic', ...stayInside(), '--no-first-run', '--no-default-browser-check', `--user-data-dir=${prof}`, '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' }); running.add(chrome);
try {
  let l: any[] = []; for (let i = 0; i < 200 && !l.length; i++) { try { l = await (await fetch(`http://127.0.0.1:${readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]}/json`)).json() as any[]; } catch { /* not yet */ } await sleep(100); }
  const ws = new WebSocket(l.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map<number, (m: any) => void>(); let place = ''; const heard = new Set<string>();
  const hear = (what: string) => { const said = `${place}: ${what.slice(0, 300)}`; if (!heard.has(said)) { heard.add(said); bad++; if (heard.size <= 40) console.log(`ERROR ${said}`); } };
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data)); if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') hear(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') hear(m.params.args.map((a: any) => a.value ?? a.description ?? '').join(' '));
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') hear(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
  };
  const send = (method: string, params = {}): Promise<any> => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expression: string): Promise<any> => { const m = await Promise.race([send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }), sleep(20_000)]) as any; if (m?.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description ?? 'fault'); return m?.result?.result?.value; };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  for (const side of sides) {
    const [name, rest] = side.split('=') as [string, string], [W, H] = sizeOf(name); await send('Emulation.setDeviceMetricsOverride', { width: W / 2, height: H / 2, deviceScaleFactor: 2, mobile: false });
    const [page, data] = rest.split(':') as [string, string];
    const server = spawn(SERVER, ['--port', '0', '--dir', page, '--data', data], { stdio: ['ignore', 'pipe', 'inherit'] }); running.add(server);
    // Server and page have 60 s in all to come up. Two folders that don't belong together must not keep the card for nothing.
    let until = Date.now() + 60_000; const late = async <T>(then: T) => { await sleep(Math.max(0, until - Date.now())); return then; };
    const at = (await Promise.race([late(''), new Promise<string>((up) => { server.stdout!.once('data', (d) => up(String(d).split('\n')[0]!.trim())); server.once('error', () => up('')); server.once('exit', () => up('')); })])).replace(/\/$/, '');
    if (!at) throw new Error(`${name}: the server ${SERVER} doesn't run`);
    place = `${name}, opening`;
    const open = async (): Promise<void> => {
      until = Date.now() + 60_000;
    await send('Page.navigate', { url: `${at}/?menu=0&world=world&ms=0&view=1&w=${W}&h=${H}&clock=1${process.env['Q_' + name] ?? ''}` });
    let state = ''; while (Date.now() < until) { await sleep(100); state = String(await Promise.race([ev('window.engine2?.state()').catch(() => ''), late('no answer')]) ?? ''); if (state === 'running' || state === 'error') break; } if (state !== 'running') throw new Error(`${name} does not run after ${((Date.now() - until + 60_000) / 1000).toFixed(0)} s: ${state || 'no engine there'}`);
    await ev('engine2.overlay(false)'); await ev('void engine2.testMode({ size: 1, still: true })');
    };
    await open();
    // At rest: nothing waits, and neither the ground's detail nor the copies' has moved for a while. A full pool gives
    // up some detail, and it comes back over seconds after the last page has come.
    const calm = async (need: number, most: number) => {
      let ok = 0, was = '';
      for (let i = 0; i < most && ok < need; i++) {
        await sleep(120);
        const { stream } = JSON.parse(await ev('JSON.stringify(engine2.results(true))')), b = stream.brain;
        const now = [stream.detail, stream.copy_detail, stream.plant_blocks].map((n) => Number(n).toFixed(3)).join(' ');
        ok = b.queued + b.in_flight + b.easing < 20 && now === was ? ok + 1 : 0;
        was = now;
      }
      return ok >= need;
    };
    for (const [k, s] of shots.entries()) {
      if (k && process.env.FRESH) await open();
      if (s.at !== undefined) await ev(`void engine2.testMode({ size: 1, still: true, stillAt: ${s.at} })`);
      place = `${name} ${s.name}`; let rough = 0, lost = 0, blocks = 0; const tri: string[] = [];
      for (const [i, p] of s.poses.entries()) {
        if (p) await ev(`void engine2.pose(${JSON.stringify(p)})`); if (!await calm(i ? 5 : 17, i ? 40 : 170)) rough++; // the first of a walk stands for 2 s, the others for 0.6
        if (s.plants) { for (let n = 0; n < 200 && !JSON.parse(await ev('JSON.stringify(engine2.results(true))')).stream.plant_blocks; n++) await sleep(100); await calm(5, 40); } // fields come after the first picture
        // The count is the middle of what was drawn since `reset`: without it the way here and the places before would count too.
        const counts = i === 0 || i === s.poses.length - 1; if (counts) { await ev('engine2.reset()'); await sleep(400); }
        const r = JSON.parse(await ev('JSON.stringify(engine2.results(true))')); lost = r.stream.numbers_lost; blocks = r.stream.plant_blocks; if (counts) tri.push((r.frames.triangles?.p50 / 1e6).toFixed(2)); if (process.env.TELL && i === 0) console.log(`${name} ${s.name}: ${JSON.stringify(r.stream).slice(0, 1800)}`);
        if (s.plants && !r.stream.plant_blocks) { console.log(`BARE ${name} ${s.name}: no field of plants grows here`); bad++; }
        writeFileSync(`${out}/${s.name}-${String(i).padStart(3, '0')}-${name}.png`, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
      }
      if (lost !== 0) { console.log(`WRONG ${name} ${s.name}: ${lost} tiles of exact pictures found no place on the card since the page began`); bad++; }
      console.log(`${name} ${s.name}: ${s.poses.length} pictures, ${rough} not at rest, triangles M first and last ${tri.join(' ')}, plants in ${blocks} blocks, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
    server.kill('SIGKILL');
  }
  ws.close();
} catch (e) { console.log('BROKE OFF', String(e).slice(0, 700)); bad++; }
chrome.kill('SIGKILL'); await sleep(400); rmSync(prof, { recursive: true, force: true, maxRetries: 5 }); console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s at the card`); process.exit(bad);

// The same path on several pages: a load each, clock and wind held, one still for every pose.
//   SHOTS=path.json node stills.ts FOLDER old=page:data new=page:data again=page:data
// With "plants": true a picture counts as wrong when no field of plants grows there: a zone can stand without its fields and look at rest.
// SHOTS holds [{ "name": "walk", "poses": [[0,0,-1,150,50,150,0.785,-0.15], ...] }]. Q_new='&trunks=0' goes behind the address of `new`.
import { type ChildProcess, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { heldByParent, takeTurn } from '../flight/src/steps.ts';
const ROOT = join(import.meta.dirname, '../..'), RUN = process.env.RUNNING ?? join(ROOT, 'out/flight/running'), SERVER = process.env.SERVER ?? join(ROOT, 'target/release/server'), CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [out, ...sides] = process.argv.slice(2) as [string, ...string[]];
const shots = JSON.parse(readFileSync(process.env.SHOTS!, 'utf8')) as { name: string; poses: (number[] | null)[]; plants?: boolean }[], [W, H] = (process.env.SIZE ?? '2938x1670').split('x').map(Number) as [number, number], sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
if (!heldByParent(RUN) && !heldByParent(RUN, process.ppid)) while (takeTurn(RUN)) await sleep(1000);
const running = new Set<ChildProcess>(), t0 = Date.now(); process.on('exit', () => { for (const c of running) c.kill('SIGKILL'); }); for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => process.exit(143));
setTimeout(() => { console.log('OVER TIME'); process.exit(1); }, Number(process.env.LIMIT ?? 290) * 1000).unref();
mkdirSync(out, { recursive: true });
const prof = mkdtempSync(join(tmpdir(), 'shots-')), port = 9400 + Math.floor(Math.random() * 400); let bad = 0;
const chrome = spawn(CHROME, ['--headless=new', '--mute-audio', '--use-mock-keychain', '--password-store=basic', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${prof}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' }); running.add(chrome);
try {
  let l: any[] = []; for (let i = 0; i < 200 && !l.length; i++) { l = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json() as any).catch(() => []); await sleep(100); }
  const ws = new WebSocket(l.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map<number, (m: any) => void>(); ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); wait.get(m.id)?.(m); wait.delete(m.id); };
  const send = (method: string, params = {}): Promise<any> => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expression: string): Promise<any> => { const m = await Promise.race([send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }), sleep(20_000)]) as any; if (m?.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description ?? 'fault'); return m?.result?.result?.value; };
  await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: W / 2, height: H / 2, deviceScaleFactor: 2, mobile: false });
  for (const side of sides) {
    const [name, rest] = side.split('=') as [string, string], [page, data] = rest.split(':') as [string, string];
    const server = spawn(SERVER, ['--port', '0', '--dir', page, '--data', data], { stdio: ['ignore', 'pipe', 'inherit'] }); running.add(server);
    const at = (await new Promise<string>((up) => server.stdout!.once('data', (d) => up(String(d).split('\n')[0]!.trim())))).replace(/\/$/, '');
    await send('Page.navigate', { url: `${at}/?menu=0&world=world&ms=0&view=1&w=${W}&h=${H}&clock=1${process.env['Q_' + name] ?? ''}` });
    let state = ''; for (let i = 0; i < 400; i++) { await sleep(100); state = await ev('window.engine2?.state()').catch(() => ''); if (state === 'running' || state === 'error') break; } if (state !== 'running') throw new Error(`${name} does not run: ${state}`);
    await ev('engine2.overlay(false)'); await ev('void engine2.testMode({ size: 1, still: true })');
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
    for (const s of shots) {
      let rough = 0, lost = 0, blocks = 0; const tri: string[] = [];
      for (const [i, p] of s.poses.entries()) {
        if (p) await ev(`void engine2.pose(${JSON.stringify(p)})`); if (!await calm(i ? 5 : 17, i ? 40 : 170)) rough++; // the first of a walk stands for 2 s, the others for 0.6
        if (s.plants) { for (let n = 0; n < 200 && !JSON.parse(await ev('JSON.stringify(engine2.results(true))')).stream.plant_blocks; n++) await sleep(100); await calm(5, 40); } // fields come after the first picture
        const r = JSON.parse(await ev('JSON.stringify(engine2.results(true))')); lost = r.stream.numbers_lost; blocks = r.stream.plant_blocks; if (i === 0 || i === s.poses.length - 1) tri.push((r.frames.triangles?.p50 / 1e6).toFixed(2));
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

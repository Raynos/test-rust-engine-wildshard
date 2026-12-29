// Does one see the moment in which the first pictures' own steps give way to the whole ones (`wgsl::first_steps`), or that they never do?
//   SHOTS=path.json node whole.ts FOLDER page:data
// The page runs as on an iPhone with low graphics. For the first pose of each walk in SHOTS (as in stills.ts) it stands still until
// all is there, and then the whole steps come: `makers=8` holds them back for a minute. From before that until after it one picture
// follows another, and all must be the same to the bit. Then once more with `makers=6`, where no helper ever makes them: that
// must be the same picture too. Whatever differs is kept in FOLDER.
import { type ChildProcess, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { heldByParent, takeTurn } from '../flight/src/steps.ts';
import { stayInside } from '../flight/src/inside.ts';
const ROOT = join(import.meta.dirname, '../..'), RUN = process.env.RUNNING ?? join(ROOT, 'out/flight/running'), SERVER = process.env.SERVER ?? join(ROOT, 'target/release/server');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [out, side] = process.argv.slice(2) as [string, string], [page, data] = side.split(':') as [string, string];
const shots = JSON.parse(readFileSync(process.env.SHOTS!, 'utf8')) as { name: string; poses: number[][] }[], [W, H] = (process.env.SIZE ?? '780x1688').split('x').map(Number) as [number, number];
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
/** The whole steps are asked for after 60 s, and a slow machine takes some more. After they are there it looks on for so long. */
const COMES_MS = 100_000, AFTER_MS = 3000;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
if (!heldByParent(RUN) && !heldByParent(RUN, process.ppid)) while (takeTurn(RUN)) await sleep(1000);
const running = new Set<ChildProcess>(), t0 = Date.now();
process.on('exit', () => { for (const c of running) c.kill('SIGKILL'); });
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => process.exit(143));
setTimeout(() => { console.log('OVER TIME'); process.exit(1); }, Number(process.env.LIMIT ?? 290) * 1000).unref();
mkdirSync(out, { recursive: true });
const prof = mkdtempSync(join(tmpdir(), 'whole-')), port = 9400 + Math.floor(Math.random() * 400);
let bad = 0;
const chrome = spawn(CHROME, ['--headless=new', '--mute-audio', '--use-mock-keychain', '--password-store=basic', ...stayInside(), '--no-first-run', '--no-default-browser-check', `--user-data-dir=${prof}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
running.add(chrome);
try {
  let tabs: any[] = [];
  for (let i = 0; i < 200 && !tabs.length; i++) { tabs = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json() as any).catch(() => []); await sleep(100); }
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const wait = new Map<number, (m: any) => void>();
  ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); wait.get(m.id)?.(m); wait.delete(m.id); };
  const send = (method: string, params = {}): Promise<any> => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expression: string): Promise<any> => {
    const m = await Promise.race([send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }), sleep(20_000)]) as any;
    if (m?.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description ?? 'fault');
    return m?.result?.result?.value;
  };
  const picture = async () => String((await send('Page.captureScreenshot', { format: 'png' })).result.data);
  const stream = async () => JSON.parse(await ev('JSON.stringify(engine2.results(true))')).stream;
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W / 2, height: H / 2, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setUserAgentOverride', { userAgent: PHONE, platform: 'iPhone' });
  const server = spawn(SERVER, ['--port', '0', '--dir', page, '--data', data], { stdio: ['ignore', 'pipe', 'inherit'] });
  running.add(server);
  const at = (await new Promise<string>((up) => server.stdout!.once('data', (d) => up(String(d).split('\n')[0]!.trim())))).replace(/\/$/, '');
  /** Stands there until nothing moves any more. */
  const visit = async (pose: number[], makers: number) => {
    await send('Page.navigate', { url: `${at}/?menu=0&world=world&low=1&renew=0&ms=0&view=1&w=${W}&h=${H}&makers=${makers}${process.env.Q ?? ''}` });
    const began = Date.now();
    let state = '';
    for (let i = 0; i < 400 && state !== 'running'; i++) {
      await sleep(100);
      state = await ev('window.engine2?.state()').catch(() => '');
      if (state === 'error') break;
    }
    if (state !== 'running') throw new Error(`it does not run: ${state}`);
    await ev('engine2.overlay(false)');
    await ev('void engine2.testMode({ size: 1, still: true })');
    await ev(`void engine2.pose(${JSON.stringify(pose)})`);
    for (let ok = 0, was = ''; ok < 17;) {
      if (Date.now() - began > 55_000) return { began, calm: false };
      await sleep(120);
      const s = await stream(), now = [s.detail, s.copy_detail].map((n) => Number(n).toFixed(3)).join(' ');
      ok = s.brain.queued + s.brain.in_flight + s.brain.easing < 20 && now === was ? ok + 1 : 0;
      was = now;
    }
    return { began, calm: true };
  };
  const keep = (name: string, png: string) => writeFileSync(join(out, `${name}.png`), Buffer.from(png, 'base64'));
  for (const { name, poses } of shots) {
    const { began, calm } = await visit(poses[0]!, 8), early = await stream(), first = await picture();
    keep(`${name}-short`, first);
    if (!calm) console.log(`${name}: not at rest after 55 s, so what comes in may show`), bad++;
    if (early.clusters_hidden_in_cull > 0) console.log(`WRONG ${name}: something is hidden already, so this shows nothing`), bad++;
    let seen = 1, others = 0, came = 0, last = first;
    while (Date.now() - began < COMES_MS && !(came && Date.now() - came > AFTER_MS)) {
      last = await picture();
      seen++;
      if (last !== first && ++others < 6) keep(`${name}-other-${seen}`, last);
      if (!came && (await stream()).clusters_hidden_in_cull > 0) came = Date.now();
    }
    keep(`${name}-whole`, last);
    const now = await stream();
    if (!came) console.log(`WRONG ${name}: the whole steps never came, or nothing is hidden there`), bad++;
    if (others) bad++;
    console.log(`${others || !came ? 'RED' : 'GREEN'} ${name}: ${seen} pictures, ${others} unlike the first, the whole steps there after ${((came - began) / 1000).toFixed(1)} s, then ${now.clusters_hidden_in_cull} clusters hidden`);
    await visit(poses[0]!, 6);
    const never = await picture(), hidden = (await stream()).clusters_hidden_in_cull;
    keep(`${name}-never`, never);
    if (never !== first || hidden) bad++;
    console.log(`${never !== first || hidden ? 'RED' : 'GREEN'} ${name}: without any helper ${never === first ? 'the same picture' : 'another picture'}, ${hidden} clusters hidden`);
  }
  server.kill('SIGKILL');
  ws.close();
} catch (e) {
  console.log('BROKE OFF', String(e).slice(0, 700));
  bad++;
}
chrome.kill('SIGKILL');
await sleep(400);
rmSync(prof, { recursive: true, force: true, maxRetries: 5 });
console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s at the card`);
process.exit(bad ? 1 : 0);

// Opens a built page in Chrome on its software adapter and tells which pipelines Chrome refuses, without the graphics card:
//
//   node tools/shaders/pipelines.ts <built page> <shard files> [more of the address, such as 'crowd=20&names=1'] ...
//
// check.ts reads the texts alone. A text can be right and its pipeline still be refused, when a stage reads what its layout
// doesn't show it. Here the engine itself puts texts, layouts and targets together, and all that it asks for is counted.
// It takes a page and its files as they are built, and as tools/pages/prepare.ts lays them out to go online, with the release's name in theirs.
// Each further argument is a visit of its own. At the end stand the engine's entry points that no visit asked for: those
// were not tried. Pictures don't matter here, so the window is tiny and what the page draws is slow.
import { spawn, type ChildProcess } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const [page, data, ...visits] = process.argv.slice(2);
if (!page || !data) throw new Error("Usage: pipelines.ts <built page> <shard files> ['more of the address'] ...");
const SECONDS = Number(process.env.SECONDS ?? 150), QUIET = 6000, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp' };

/** What the page asked for that decides when a visit is over. */
let trees = 0;
const server = createServer((ask, answer) => {
  const path = decodeURIComponent(new URL(ask.url!, 'http://x').pathname), file = path.startsWith('/data/') ? join(data, path.slice(6)) : join(page, path === '/' ? 'index.html' : path);
  const head = { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'accept-ranges': 'bytes' };
  if (path.includes('..') || !existsSync(file) || !statSync(file).isFile()) return void answer.writeHead(404, head).end('no such file');
  if (path.endsWith('.trees')) trees = Date.now();
  // Chrome gives a worker its card only once it runs, so what listens can't be put in from outside before that.
  if (path === '/worker.js') return void answer.writeHead(200, head).end(`(${listen})();\n${readFileSync(file, 'utf8')}`);
  const { size } = statSync(file), part = /^bytes=(\d+)-(\d*)$/.exec(ask.headers.range ?? '');
  const from = part ? Number(part[1]) : 0, to = part?.[2] ? Math.min(Number(part[2]), size - 1) : size - 1;
  answer.writeHead(part ? 206 : 200, { ...head, 'content-length': to - from + 1, ...(part ? { 'content-range': `bytes ${from}-${to}/${size}` } : {}) });
  createReadStream(file, { start: from, end: to }).on('error', () => answer.destroy()).pipe(answer);
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));

/** Stands before the first line of every worker. */
function listen() {
  const G = (globalThis as any).GPUDevice?.prototype, all = ((globalThis as any).pipelinesAsked = { asked: 0, good: 0, refused: [] as string[], entries: [] as string[], last: 0 });
  if (!G) return;
  // The software adapter has 256 layers in a texture and the engine wants more, and gigabytes for its pools, which here would be the
  // computer's own memory. No pipeline knows how large a pool is. So the engine is told
  // what it wants to hear, gets small ones, and nothing is written or drawn. That makes it quick, too.
  const g = globalThis as any, LAYERS = 2048, limits = Object.getOwnPropertyDescriptor(g.GPUSupportedLimits.prototype, 'maxTextureArrayLayers')!;
  Object.defineProperty(g.GPUSupportedLimits.prototype, 'maxTextureArrayLayers', { ...limits, get() { return LAYERS; } });
  const open = g.GPUAdapter.prototype.requestDevice, texture = G.createTexture, buffer = G.createBuffer, submit = g.GPUQueue.prototype.submit;
  g.GPUAdapter.prototype.requestDevice = function (d: any = {}) { const { maxTextureArrayLayers: _, ...rest } = d.requiredLimits ?? {}; return open.call(this, { ...d, requiredLimits: { ...rest, maxTextureArrayLayers: 256 } }); };
  G.createTexture = function (d: any) {
    const [w, h, n = 1] = Array.isArray(d.size) ? d.size : [d.size.width, d.size.height, d.size.depthOrArrayLayers];
    return texture.call(this, d.dimension === '3d' ? d : { ...d, size: [w, h ?? 1, Math.min(n, 16)] });
  };
  G.createBuffer = function (d: any) { return buffer.call(this, d.mappedAtCreation || d.size < 4 << 20 ? d : { ...d, size: 4 << 20 }); };
  g.GPUQueue.prototype.writeTexture = g.GPUQueue.prototype.writeBuffer = () => {};
  // On a Mac the software adapter can't share a picture with the rest of Chrome: an image that is copied to a texture, or a canvas that is
  // drawn to, ends the graphics process within a second. So no image comes, and what is meant for the canvas goes to a texture.
  g.GPUQueue.prototype.copyExternalImageToTexture = () => {};
  const canvas = g.GPUCanvasContext.prototype, shown = new WeakMap<object, { how: any; texture?: any }>();
  canvas.configure = function (how: any) { shown.set(this, { how }); };
  canvas.unconfigure = function () { shown.delete(this); };
  canvas.getCurrentTexture = function () {
    const it = shown.get(this)!, { width, height } = this.canvas;
    if (it.texture?.width !== width || it.texture?.height !== height) it.texture = it.how.device.createTexture({ size: [width, height], format: it.how.format, usage: it.how.usage ?? 16, viewFormats: it.how.viewFormats ?? [] });
    return it.texture;
  };
  g.GPUQueue.prototype.submit = function () { submit.call(this, []); };
  const texts = new WeakMap<object, string>(), make = G.createShaderModule;
  G.createShaderModule = function (d: any) { const m = make.call(this, d); texts.set(m, String(d.code)); return m; };
  for (const [kind, stages] of [['createRenderPipelineAsync', ['vertex', 'fragment']], ['createComputePipelineAsync', ['compute']]] as const) {
    const real = G[kind];
    G[kind] = function (d: any) {
      const names = stages.filter((s) => d[s]).map((s) => d[s].entryPoint ?? new RegExp(`@${s}[^{;]*?\\bfn\\s+(\\w+)`).exec(texts.get(d[s].module) ?? '')?.[1] ?? '?');
      all.asked++; all.last = Date.now(); all.entries.push(...names);
      const name = d.label || names.join(' and '), p = real.call(this, d);
      p.then(() => { all.good++; all.last = Date.now(); }, (e: any) => { all.last = Date.now(); all.refused.push(`${name}: ${e?.reason ?? ''} ${e?.message ?? e}`); });
      return p;
    };
  }
}

const here = import.meta.dirname, env = { ...process.env, ...(process.env.CHROME ? { REAL_CHROME: process.env.CHROME } : {}) };
let stop = async () => {};
process.on('exit', () => void stop());
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => process.exit(143));

interface Said { asked: number; good: number; refused: string[]; entries: string[]; last: number }
/** One visit with a Chrome of its own. */
async function visit(more: string) {
  const profile = mkdtempSync(join(tmpdir(), 'pipelines-'));
  const chrome: ChildProcess = spawn(join(here, 'soft-chrome.sh'), ['--headless=new', '--mute-audio', '--use-mock-keychain', '--password-store=basic', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-gpu-watchdog', `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore', env });
  stop = async () => { chrome.kill('SIGKILL'); stop = async () => {}; await sleep(300); rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };
  let port = '', found: any;
  for (let i = 0; i < 300 && !found; i++) {
    await sleep(100);
    try { port ||= readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]!; found = ((await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as any[]).find((t) => t.type === 'page'); } catch { /* not up yet */ }
  }
  if (!found) throw new Error('Chrome did not start');
  const ws = new WebSocket(found.webSocketDebuggerUrl), wait = new Map<number, (m: any) => void>();
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0;
  const workers: string[] = [], said: string[] = [];
  const send = (method: string, params: object = {}, sessionId?: string): Promise<any> => Promise.race([new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); }), sleep(20_000)]);
  const ask = async (expression: string, session?: string) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, session))?.result?.result?.value;
  const watch = (session?: string) => send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, session);
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); return; }
    if (m.method === 'Runtime.consoleAPICalled' && ['warning', 'error'].includes(m.params.type)) said.push(m.params.args.map((a: any) => a.value ?? a.description).join(' '));
    if (m.method === 'Target.attachedToTarget') { workers.push(m.params.sessionId); void watch(m.params.sessionId); }
  };
  await send('Page.enable'); await send('Runtime.enable'); await watch();
  await send('Emulation.setDeviceMetricsOverride', { width: 160, height: 90, deviceScaleFactor: 1, mobile: false });
  trees = 0;
  const from = Date.now(), wants = readdirSync(data!).some((n) => /^world(-\w+)?\.trees$/.test(n)) && !/(^|&)trees=/.test(more);
  await send('Page.navigate', { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/?menu=0&world=world&w=160&h=90${more ? `&${more}` : ''}` });
  let state = '', now: Said = { asked: 0, good: 0, refused: [], entries: [], last: 0 }, over = false;
  while (!over && Date.now() - from < SECONDS * 1000) {
    await sleep(500);
    state = (await ask('window.engine2?.state?.() ?? ""')) ?? '';
    const each: Said[] = (await Promise.all(workers.map((w) => ask('globalThis.pipelinesAsked', w)))).filter((a) => a?.asked);
    if (each.length) now = each.reduce((a, b) => ({ asked: a.asked + b.asked, good: a.good + b.good, refused: [...a.refused, ...b.refused], entries: [...a.entries, ...b.entries], last: Math.max(a.last, b.last) }));
    const still = now.asked === now.good + now.refused.length && Date.now() - Math.max(now.last, trees) > QUIET;
    over = state === 'error' || (['running', 'done'].includes(state) && still && (!wants || trees > 0));
  }
  const says = state === 'error' ? String(await ask('JSON.stringify(engine2.results(true).error ?? "")')) : '';
  ws.close();
  await stop();
  return { now, state, over, says, said: [...new Set(said)], seconds: (Date.now() - from) / 1000 };
}

let bad = 0;
const tried = new Set<string>();
for (const more of visits.length ? visits : ['']) {
  const { now, state, over, says, said, seconds } = await visit(more);
  for (const n of now.entries) tried.add(n);
  bad += now.refused.length + (state === 'error' ? 1 : 0) + (over ? 0 : 1);
  console.log(`${more || 'plain'}: ${now.asked} pipelines asked for, ${now.good} made, ${now.refused.length} refused, the page is ${state || 'silent'}, ${seconds.toFixed(0)} s${over ? '' : ', NOT AT AN END'}`);
  for (const r of now.refused) console.log(`  REFUSED ${r.slice(0, 900)}`);
  if (says) console.log(`  the page says: ${says.slice(0, 900)}`);
  for (const s of said.slice(0, 6)) console.log(`  console: ${s.slice(0, 300)}`);
}
server.close(); server.closeAllConnections();
const wgsl = join(here, '../../crates/gpu/src/wgsl'), ours = readdirSync(wgsl).filter((f) => f.endsWith('.wgsl')).flatMap((f) => [...readFileSync(join(wgsl, f), 'utf8').matchAll(/@(?:vertex|fragment|compute)[^{;]*?\bfn\s+(\w+)/g)].map((m) => ({ f, name: m[1]! })));
const left = ours.filter((o) => !tried.has(o.name));
console.log(left.length ? `no visit asked for ${left.length} of ${ours.length} entry points: ${left.map((o) => `${o.name} (${o.f})`).join(', ')}` : `all ${ours.length} entry points of the engine were tried`);
process.exitCode = bad ? 1 : 0;

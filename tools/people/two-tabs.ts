// Real tabs of one Chrome, without a window and without sound, in one world on a server on this computer, with real key presses, and a third one at
// phone size that comes later. Says for each zone what each tab has of the others, and films it: two-tabs-<zone>.jpg, a sheet per zone.
//
//   cargo build --release -p server     (from the same source as the page: another one doesn't let it in, see crates/net/build.rs)
//   PAGE=<the page> DATA=<the zones' files> SERVER=target/release/server OUT=<folder for the pictures> TURN=<file that says who has the graphics card> \
//     node tools/people/two-tabs.ts <zone,zone...> [fault]
//
// ONLY=<step,step>: `on foot`, `in the water`, `on a lift`, `later` (crates, and who comes afterwards), or one alone that isn't in a whole run:
// `landing`, `sooner`, `crest` (needs a page that tells the height of the drawn water; PRICE=1: and what that costs the card, PRICE=only: nothing but that), `lean` (who rides a bend
// leans), or `names` (names.ts, which has faults of its own). SLOW=1: who comes later does so on a Mac's slow cores. THEN_PAGE, THEN_SERVER, THEN_OUT:
// the same once more with another page.
// Needs ImageMagick.
//
// Break check, one fault for each thing: `away` (places 2 m off), `waves` (dropped), `late` (crates that somebody finds moved aren't told) and `pale`
// (one goes in as the pale spirit and changes after 4 s). With ONLY=lean it is `straight` (rides on without a bend). Each has to end in WRONG. The
// first three are in the server: `git apply tools/people/two-tabs.patch` before building it, and never commit that.
//
// NOT VALID at the end (exit 4) means that the tabs never met, that one of them wasn't usable or loaded again, or that the time was over. Then the run
// says nothing about the page, neither for nor against it.
//
// APP=<the Mac app's program>, ONLY=app|mount|crate|lift: a tab and the app instead of two tabs. APP_DATA is the app's folder if it isn't DATA.
// `app`: they see each other, read each other's names and see each other wave. Faults: `still` (nobody waves, nobody calls a mount, nobody pushes, and
// the app isn't put on the lift), and `same` of names.ts. APP_PEOPLE=<wss://.../live>: the server that the app goes to, for a page that is online (SITE).
// SITE=<https://...>: a page that is online, with the server that it goes to. No server is started here then, and its own numbers aren't asked.
//
// A tab's engine doesn't say where it has somebody. So this looks for it in the engine's own memory: a place is two whole numbers, the cell, and three
// metres in it, and what follows is read by how far it is from there.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { names, SIGHTS } from './names.ts';
import { changed, MacTab } from '../app/mac-tab.ts';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { heldByParent, takeTurn } from '../flight/src/steps.ts';
type V = [number, number, number];
interface Zone { cell: [number, number]; flat: [V, V]; water?: V; way?: V; sea?: true; crate?: V; more?: V[]; lift?: { name: string; at: V; period: number; stops: [number, number][]; top: number; apart: V; long: number } }
const ZONES: Record<string, Zone> = {
  village: { cell: [0, 0], flat: [[111, -1.906, -58], [92, -.836, -39]] },
  'sky-reach': { cell: [0, 1], flat: [[48, 1.055, 94], [29, .742, 75]], lift: { name: 'mover-191', at: [-29.651, 2.84, 20.319], period: 285.35, stops: [[9, 16], [151.7, 158.6]], top: 1.1, apart: [1.6, 0, 0], long: 24 } },
  nalati: { cell: [1, 0], flat: [[-57, -.492, 224], [-76, -1.484, 205]] },
  brasscap: { cell: [-1, 1], flat: [[-134, 1.742, -95], [-115, 2.648, -114]], crate: [62, -229.64, 208.9], lift: { name: 'the Long Drop', at: [8, .482, -63], period: 48.81, stops: [[0, 8]], top: 0, apart: [0, 0, .75], long: 24 } },
  'pine-hollow': { cell: [0, -1], flat: [[48, 2.594, -230], [67, 3.633, -211]], water: [38, .562, 142], way: [31, 3, 160], lift: { name: 'whisper-lift', at: [64.746, 4.89, -50.17], period: 49.96, stops: [[43, 49.5]], top: 0, apart: [0, 0, 1], long: 22 } },
  mossgate: { cell: [1, -1], flat: [[42, 2.961, -111], [61, 2.094, -130]], water: [0, -15.82, 2], way: [0, -16.2, 5], lift: { name: 'root-lift', at: [-36.5, -13.833, 5.5], period: 34, stops: [[10, 17]], top: 0, apart: [0, 0, 1.2], long: 14 } },
  'signal-dunes': { cell: [-1, 0], flat: [[41, -11.305, 14], [60, -10.258, -5]] },
  cratefall: { cell: [-1, -1], flat: [[24, .594, 41], [43, 1.305, 60]], lift: { name: 'course-lift', at: [-78.9, 8, 99.6], period: 7.5, stops: [], top: 0, apart: [1.1, 0, 0], long: 16 } },
  driftwood: { cell: [1, 1], flat: [[-146, 1.094, 223], [-127, .031, 242]], water: [37, -2.602, 187], way: [18, -1.6, 205], sea: true, crate: [-65.6, 2.4, 100.2], more: [[-65.5, 3.3, 100.2]], lift: { name: 'the Grinning Gull', at: [60.13, -1.3, -143.3], period: 82.65, stops: [[39.5, 39.6]], top: 6, apart: [0, 0, 1.3], long: 16 } },
  glowfen: { cell: [3, -1], flat: [[114, 2.992, 167], [133, 1.945, 148]], lift: { name: 'raft', at: [8.6, .23, 64.5], period: 110, stops: [[105, 109.7]], top: .16, apart: [.9, 0, 0], long: 16 } },
};
const zones = process.argv[2]!.split(','), fault = process.argv[3] ?? '', { PAGE, DATA, SERVER, OUT, TURN } = process.env as Record<string, string>;
const SOFT = !!process.env.SOFT; // software drawing, off the card: only to try the script
if (!SOFT && !heldByParent(TURN)) for (let said = ''; ;) { const o = takeTurn(TURN!); if (!o) break; if (o.other !== said) console.log(new Date().toTimeString().slice(0, 8), 'waiting for', (said = o.other).slice(0, 60)); await sleep(1000); }
const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(1).padStart(6), say = (...a: unknown[]) => console.log(T(), ...a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)));
const rows: string[] = []; let bad = 0;
const is = (zone: string, what: string, good: boolean | null, more: unknown = '') => { if (good === false) bad++; const l = `${good === null ? 'none here' : good ? 'ok   ' : 'WRONG'} ${zone}: ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`; rows.push(l); say(l); };
const LIMIT = Number(process.env.LIMIT ?? 290); setTimeout(() => { say('OVER TIME'); console.log(rows.map((r) => `unfinished: ${r}`).join('\n')); console.log(`\nNOT VALID: over time after ${LIMIT} s, no result`); void c.close().catch(() => {}); setTimeout(() => process.exit(4), 1500); }, LIMIT * 1000).unref();
const SITE = process.env.SITE, server = SITE ? null : spawn(SERVER!, ['--dir', PAGE!, '--data', DATA!, '--port', '0'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, FAULT: fault } }); process.on('exit', () => server?.kill());
const port = !server ? '0' : await new Promise<string>((g) => server.stdout.on('data', (d) => { const m = /127\.0\.0\.1:(\d+)/.exec(String(d)); if (m) g(m[1]!); }));
const stats = () => SITE ? a.now().then((n) => ({ people: 1 + n.others, refused: 0, leaps: 0 }) as any) : fetch(`http://127.0.0.1:${port}/live/stats`).then((r) => r.json() as any);
if (process.env.FLIGHT_TURN && existsSync(join(tmpdir(), `two-tabs-${process.env.FLIGHT_TURN}.gave-up`))) { console.log('NOT BEGUN: a run before it in this turn had no two tabs at the server'); process.exit(4); }
const c = await Chrome.start({ headed: false, width: 960, height: 600, flags: ['--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', ...SOFT ? ['--use-webgpu-adapter=swiftshader', '--enable-unsafe-webgpu', '--use-angle=swiftshader'] : []] }), workers = new Map<string, string[]>();
c.cdp.on('Target.attachedToTarget', (p: any, from: string) => { if (/worker/.test(p.targetInfo.type)) { workers.set(from, [...(workers.get(from) ?? []), p.sessionId]); c.cdp.send('Runtime.enable', {}, p.sessionId).catch(() => {}); c.cdp.send('Runtime.evaluate', { expression: MADE }, p.sessionId).catch(() => {}); } });

/** In every worker: for each picture and each body with bones, where its feet are drawn, and how high the card found the drawn water round it in that
 *  same picture. Rows of `HeroRow` and `HeroLight` (crates/gpu/src/hero.rs): time, body, x, y, z, metres that waves lift it, the water, its draw list + 1. */
const WATERS = `(() => { if (!self.GPUDevice || self.__waters) return; self.__waters = []; const D = GPUDevice.prototype, Q = GPUQueue.prototype, E = GPUCommandEncoder.prototype, cb = D.createBuffer, cp = E.copyBufferToBuffer, wb = Q.writeBuffer, su = Q.submit;
  const P = GPUComputePassEncoder.prototype, ck = D.createComputePipelineAsync, sp = P.setPipeline, dw = P.dispatchWorkgroups, waves = new Set(); let isWaves = false;
  D.createComputePipelineAsync = function(d) { const p = ck.call(this, d); if (d.label === 'heave' || d.compute.entryPoint === 'heave') p.then((x) => waves.add(x), () => {}); return p; };
  P.setPipeline = function(p) { isWaves = waves.has(p); return sp.call(this, p); }; P.dispatchWorkgroups = function(...n) { if (isWaves) { self.__heaved = (self.__heaved ?? 0) + 1; for (let i = self.__waveTimes ?? 1; i > 0; i--) dw.apply(this, n); return; } return dw.apply(this, n); };
  const rows = [], kept = [], falls = [], stands = []; let due = new Set(), dev = null;
  D.createBuffer = function(d) { const b = cb.call(this, d); dev = this; ({ hero: rows, "hero's light": kept, 'under the shadow': falls })[d.label]?.push(b); return b; };
  Q.writeBuffer = function(b, o, d, ...m) { const k = rows.indexOf(b); if (k >= 0 && o === 0 && d.byteLength >= 112) { const f = new Float32Array(d.buffer.slice(d.byteOffset, d.byteOffset + 112)); stands[k] = [f[0], f[1], f[2], f[23]]; } return wb.call(this, b, o, d, ...m); };
  E.copyBufferToBuffer = function(...a) { const k = falls.indexOf(typeof a[1] === 'number' ? a[2] : a[1]); if (k >= 0) due.add(k); return cp.apply(this, a); };
  Q.submit = function(l) { su.call(this, l); if (!due.size || !dev || !self.__watersOn) return due.clear(); const n = [...due], at = performance.timeOrigin + performance.now(), were = n.map((k) => stands[k]); due.clear();
    const to = cb.call(dev, { size: 16 * n.length, usage: 9 }), e = dev.createCommandEncoder(); n.forEach((k, i) => cp.call(e, kept[k], 32, to, i * 16, 16)); su.call(this, [e.finish()]);
    to.mapAsync(1).then(() => { const f = new Float32Array(to.getMappedRange().slice(0)); to.destroy(); n.forEach((k, i) => were[i] && self.__waters.push([at, k, ...were[i], f[i * 4], f[i * 4 + 1]])); }, () => {}); }; })()`;

/** Runs first in every worker: writes down when the graphics card's programs were asked for, and when they were there. */
const MADE = `(() => { if (!self.GPUDevice || self.__made) return; self.__made = []; for (const m of ['createRenderPipelineAsync', 'createComputePipelineAsync', 'createRenderPipeline', 'createComputePipeline']) { const was = GPUDevice.prototype[m]; GPUDevice.prototype[m] = function(d) { const e = [d.label || m, performance.timeOrigin + performance.now(), 0], there = () => { e[2] = performance.timeOrigin + performance.now(); }; self.__made.push(e); const r = was.call(this, d); r?.then ? r.then(there, there) : there(); return r; }; }
  self.__drew = []; const raf = self.requestAnimationFrame; self.requestAnimationFrame = (f) => raf.call(self, (t) => { const at = performance.now(); f(t); self.__drew.push([performance.timeOrigin + at, performance.now() - at]); });
  self.__wrote = []; const w = GPUQueue.prototype.writeBuffer; GPUQueue.prototype.writeBuffer = function(b, o, d, ...m) { const n = d.byteLength ?? 0; if (n > 8000) self.__wrote.push([performance.timeOrigin + performance.now(), m[1] ? m[1] * (d.BYTES_PER_ELEMENT ?? 1) : n]); return w.call(this, b, o, d, ...m); }; })();
  ${WATERS}`;
const who = (s?: string) => tabs.find((t) => t.s === s || (workers.get(t.s) ?? []).includes(s!))?.name ?? '?', tabs: Tab[] = [];
c.cdp.on('Runtime.consoleAPICalled', (p: any, s?: string) => { if (/error|warning|assert/.test(p.type)) say(`console ${who(s)}:`, p.args.map((x: any) => x.value ?? x.description ?? x.type).join(' ').slice(0, 300)); });
let errors = 0; c.cdp.on('Runtime.exceptionThrown', (p: any, s?: string) => ++errors && say(`exception ${who(s)}:`, String(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text).slice(0, 300)));
const loads = new Map<string, number>(); // how often each tab began with the page
c.cdp.on('Page.frameNavigated', (p: any, s?: string) => { if (p.frame.url.startsWith('http') && !p.frame.parentId) loads.set(who(s), (loads.get(who(s)) ?? 0) + 1); });
c.cdp.on('Page.frameNavigated', (p: any, s?: string) => say(`${who(s)} goes to`, p.frame.url.slice(0, 80))); c.cdp.on('Inspector.targetCrashed', (_: any, s?: string) => say(`${who(s)} CRASHED`)); c.cdp.on('Target.detachedFromTarget', (p: any) => say(`${who(p.sessionId)}: a worker ended`));

// ---- what runs in a tab's engine: it looks into the engine's own memory for what is where somebody is ----
const LOOK = `function(what, a, b, c2, d, e) {
  const g = globalThis; if (this && this.length) g.__m = this[0]; if (!g.__m) return null;
  const f = new Float32Array(g.__m.buffer), i = new Int32Array(g.__m.buffer);
  if (what === 'find') { const out = []; for (let k = 2; k < f.length - 5; k++) if (Math.abs(f[k] - c2[0]) < d && Math.abs(f[k + 2] - c2[2]) < d && Math.abs(f[k + 1] - c2[1]) < d) { if (i[k - 2] === a && i[k - 1] === b) out.push(k); else if (i[k + 3] === a && i[k + 4] === b) out.push(-k); } return out; }
  if (what === 'near') { const out = []; for (let k = 0; k < f.length - 3; k++) if (Math.abs(f[k] - a[0]) < b && Math.abs(f[k + 1] - a[1]) < b && Math.abs(f[k + 2] - a[2]) < b) out.push([k, f[k], f[k + 1], f[k + 2]]); return out; }
  if (what === 'loose') {
    const out = [], unit = (k) => Math.abs(Math.hypot(f[k], f[k + 1], f[k + 2], f[k + 3]) - 1) < 1e-3, far = (k, x, y, z) => Math.abs(f[k] - x) < b && Math.abs(f[k + 1] - y) < b && Math.abs(f[k + 2] - z) < b;
    for (let k = 8; k < f.length - 40; k++) if (far(k, a[0], a[1], a[2])) for (const s of [10, 11, 12, 16]) for (const q of [3, 4, -4, -7]) for (const h of [3, 7, 8, 4, -3]) {
      if (h === q || !unit(k + q) || !unit(k + s + q) || !far(k + s, a[0], a[1], a[2])) continue;
      if (![0, 1, 2].every((i) => f[k + h + i] > .004 && f[k + h + i] < 3 && f[k + h + i] === f[k + s + h + i])) continue;
      const w = Math.hypot(f[k] - f[k + s], f[k + 1] - f[k + s + 1], f[k + 2] - f[k + s + 2]); if (w > .02 && w < 6) out.push([f[k], f[k + 1], f[k + 2], f[k + s], f[k + s + 1], f[k + s + 2], s, q, h]);
    }
    return out;
  }
  if (what === 'read') return a.map((k) => Array.from(f.subarray(k, k + b)));
  if (what === 'words') return a.map((k) => { k = Math.abs(k); return Array.from(i.subarray(k - 24, k + 40)); });
  if (what === 'watch') { clearInterval(g.__t); g.__r = []; g.__t = setInterval(() => { const f = new Float32Array(g.__m.buffer), i = new Int32Array(g.__m.buffer); g.__r.push([performance.timeOrigin + performance.now(), a.map((k) => { const n = Math.abs(k), o = k > 0 ? n - 2 : n + 3; return [i[o], i[o + 1], f[n], f[n + 1], f[n + 2]]; })]); }, 40); return 1; }
  if (what === 'got') { clearInterval(g.__t); const r = g.__r; g.__r = []; return r; }
}`;
const PHONE = { width: 844, height: 390 };
class Tab {
  name: string; s = ''; w = ''; id = ''; size = { width: 960, height: 600 };
  constructor(name: string) { this.name = name; }
  send(m: string, p = {}, s = this.s) { return c.cdp.send(m, p, s, 30_000); }
  async ev(e: string, s = this.s): Promise<any> { const r = await this.send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }, s); if (r.exceptionDetails) throw new Error(`${this.name}: ${JSON.stringify(r.exceptionDetails).slice(0, 300)}`); return r.result.value; }
  async open(phone = false) {
    if (phone) this.size = PHONE;
    tabs.push(this); this.id = (await c.cdp.send('Target.createTarget', { url: 'about:blank', newWindow: true, left: 40 + tabs.length * 1000, top: 40, ...this.size })).targetId;
    this.s = (await c.cdp.send('Target.attachToTarget', { targetId: this.id, flatten: true })).sessionId;
    for (const m of ['Page.enable', 'Runtime.enable']) await this.send(m);
    await this.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }); await this.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await this.send('Emulation.setDeviceMetricsOverride', { ...this.size, deviceScaleFactor: 1, mobile: phone }); if (phone) await this.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const began = Date.now(); await this.send('Page.navigate', { url: `${SITE ?? `http://127.0.0.1:${port}`}/?menu=0&overlay=0${SOFT ? '&pools=tiny&aa=1&w=160&h=90&hiding=0&live=60&hide=3' : ''}` });
    for (let i = 0; i < (SOFT ? 2000 : 400) && !(await this.ev('!!window.engine2?.canFly?.()').catch(() => false)); i++) await sleep(150);
    say(`${this.name} can fly after ${((Date.now() - began) / 1000).toFixed(1)} s, hidden: ${await this.ev('document.hidden')}, workers ${workers.get(this.s)?.length}`);
    for (const w of workers.get(this.s) ?? []) try {
      const { result } = await this.send('Runtime.evaluate', { expression: 'WebAssembly.Memory.prototype' }, w), { objects } = await this.send('Runtime.queryObjects', { prototypeObjectId: result.objectId }, w);
      const r = await this.send('Runtime.callFunctionOn', { objectId: objects.objectId, returnByValue: true, functionDeclaration: 'function() { if (!this.length) return 0; globalThis.__m = this[0]; return this[0].buffer.byteLength; }' }, w);
      say(`${this.name} worker memory`, r.result.value); if (r.result.value > (this as any).most) { (this as any).most = r.result.value; this.w = w; await this.send('Runtime.evaluate', { expression: MADE }, w); }
    } catch (e) { say('no memory', String(e).slice(0, 100)); }
  }
  most = 1;
  look(what: string, ...a: unknown[]): Promise<any> { return this.ev(`(${LOOK}).call(null, ${[what, ...a].map((x) => JSON.stringify(x)).join(',')})`, this.w); }
  async key(code: string, down?: boolean) {
    const key = code === 'Space' ? ' ' : code.startsWith('Shift') ? 'Shift' : code.slice(3).toLowerCase(), windowsVirtualKeyCode = code === 'Space' ? 32 : code.startsWith('Shift') ? 16 : code.charCodeAt(3);
    if (down !== false) await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key, windowsVirtualKeyCode });
    if (down === undefined) await sleep(60);
    if (down !== true) await this.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode });
  }
  now(): Promise<{ at: V; cell: [number, number]; way: number; others: number; horse: number; clock: number; pushed: number; heading: number }> { return this.ev('(() => { const p = engine2.progress(), q = engine2.place(); return { at: Array.from(p.at), cell: Array.from(p.cell), way: p.way, others: p.others, horse: p.horse, heading: p.heading, clock: q?.clock ?? 0, pushed: p.pushed }; })()'); }
  /** Puts the camera there. Whoever flies is seen by nobody. */
  async pose(cell: number[], [x, y, z]: V, yaw: number, pitch = 0, wait = 9000) {
    await this.ev(`Promise.race([engine2.pose([0,${cell},${x},${y},${z},${yaw},${pitch}]), new Promise((r) => setTimeout(r, 6000))]).then(() => 1)`);
    for (const until = Date.now() + wait, n = [0]; Date.now() < until && n[0]! < 3; await sleep(150)) n[0] = await this.ev('engine2.canFly() && (engine2.results(true).view_to?.unsettled ?? 1) === 0') ? n[0]! + 1 : 0;
  }
  async walk() { for (let i = 0, right = 0; i < 16 && right < 2; i++) { right = (await this.now()).way === 2 ? right + 1 : 0; if (!right) await this.key('KeyF'); await sleep(300); } }
  /** On foot, and a step ahead: from then on the body looks where the eyes do. */
  async lands(step = 220) { await this.walk(); await sleep(900); if (step) { await this.key('KeyW', true); await sleep(step); await this.key('KeyW', false); } }
  async shot(zone: string, what: string, time = Date.now()) {
    const r = await this.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }), file = `${dir}/${String(films.length).padStart(3, '0')}.jpg`; writeFileSync(file, Buffer.from(r.data, 'base64'));
    films.push({ zone, file, text: `${zone}, ${what}, in ${this.name}'s tab, ${((time - t0) / 1000).toFixed(2)} s` }); return file;
  }
}
const films: { zone: string; file: string; text: string }[] = [], dir = join(OUT!, `${zones.join('-')}${fault && '-' + fault}`); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const RECORD = '(() => { const g = window; cancelAnimationFrame(g.__f); g.__q = []; const go = () => { const p = engine2.progress(); g.__q.push([performance.timeOrigin + performance.now(), p.cell[0], p.cell[1], p.at[0], p.at[1], p.at[2]]); g.__f = requestAnimationFrame(go); }; go(); })()';
const EYES = 1.7, PITCH = 562.5, yawTo = (a: V, b: V) => Math.atan2(a[0] - b[0], a[2] - b[2]), mid = (a: V, b: V, k: number): V => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * k) as V;
/** Where in `who`'s engine `other` is, at rest at their place now. */
async function finds(who: Tab, other: Tab, over = EYES, round = .5): Promise<number[]> { const o = await other.now(); return await who.look('find', o.cell[0], o.cell[1], [o.at[0], o.at[1] - over, o.at[2]], round) ?? []; }
/** Where in this tab's engine its own eyes are. Whoever moves is found badly, so it is looked for while they stand. */
async function own(t: Tab, round = .5) { const n = await t.now(); return (await t.look('find', n.cell[0], n.cell[1], n.at, round) ?? []) as number[]; }
/** For `ms`, all read in the engines' own memory by the same clock: how far off each of those places is from where the other is in their own tab at
 *  that moment, and `apart`: how much the way from the one to the other differs between the two tabs. On a deck that is what one sees: each tab
 *  draws the deck, and all on it, by its own clock, and those clocks differ by some milliseconds. */
type Row = [number, number[][]]; type Noted = [Row[], Row[], number[][], number[][]];
async function compares(who: Tab, other: Tab, all: number[], ms: number, over = EYES, name = '', known?: number[][], noted?: Noted) {
  const [back, ownWho, ownOther] = (known ?? [await finds(other, who), await own(who), await own(other)]) as [number[], number[], number[]];
  const notes = async (): Promise<Noted> => {
    for (const t of [who, other]) await t.ev(RECORD);
    await who.look('watch', [...all, ...ownWho]); await other.look('watch', [...ownOther, ...back]); await sleep(ms);
    return [...await Promise.all([who, other].map((t) => t.look('got'))), ...await Promise.all([who, other].map((t) => t.ev('(() => { cancelAnimationFrame(window.__f); return window.__q; })()')))] as Noted;
  }, [x, y, px, py] = noted ?? await notes();
  const flat = (o: number[]): V => [o[0]! * PITCH + o[2]!, o[3]!, o[1]! * PITCH + o[4]!], minus = (p: V, q: V): V => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], size = (v: V) => Math.hypot(...v);
  /** Where place `n` of these rows is at that moment, or nothing where the tab stood still. */
  const at = (rows: Row[], n: number, t: number): V | null => { const j = rows.findIndex((o) => o[0] >= t); if (j < 1 || rows[j]![0] - rows[j - 1]![0] > 90) return null; const p = flat(rows[j - 1]![1][n]!), q = flat(rows[j]![1][n]!), u = (t - rows[j - 1]![0]) / (rows[j]![0] - rows[j - 1]![0] || 1); return [0, 1, 2].map((i) => p[i]! + (q[i]! - p[i]!) * u) as V; };
  /** Of the places where somebody's own eyes are, the one that goes as the page itself tells. */
  const self = (rows: Row[], from: number, many: number, page: number[][]) => { let best = -1, least = Infinity; for (let n = from; n < from + many; n++) { let sum = 0, c = 0; for (let j = 5; j < page.length; j += 7) { const p = at(rows, n, page[j]![0]!); if (p) { sum += size(minus(p, flat(page[j]!.slice(1)))); c++; } } if (c && sum / c < least) [best, least] = [n, sum / c]; } return best; };
  const me = self(x, all.length, ownWho.length, px), them = self(y, 0, ownOther.length, py), out = all.map((k) => ({ k, most: 0, mean: 0, n: 0, went: [Infinity, -Infinity], apart: 99 })), rows: unknown[] = [], way = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  const worst = all.map(() => ownOther.length ? back.map(() => [] as number[]) : []); let used = 0;
  if (me >= 0 && them >= 0) for (const [t, places] of x) {
    const p = at(y, them, t); if (!p) continue; used++; [0, 1, 2].forEach((i) => { way[2 * i] = Math.min(way[2 * i]!, p[i]!); way[2 * i + 1] = Math.max(way[2 * i + 1]!, p[i]!); });
    const mine = flat(places[me]!), seen = back.map((_, m) => at(y, ownOther.length + m, t)), row = [Math.round(t - x[0]![0])];
    all.forEach((_, n) => { const o = flat(places[n]!), feet: V = [p[0], p[1] - over, p[2]], far = size(minus(o, feet)), q = out[n]!; q.n++; q.most = Math.max(q.most, far); q.mean += far; q.went = [Math.min(q.went[0]!, o[1]), Math.max(q.went[1]!, o[1])]; row.push(+far.toFixed(3));
      seen.forEach((s, m) => { if (s) worst[n]![m]!.push(size(minus(minus(o, [mine[0], mine[1] - EYES, mine[2]]), minus(feet, s)))); }); });
    rows.push(row);
  }
  if (name) writeFileSync(`${dir}/${name}.json`, JSON.stringify(rows));
  // Of the many copies the one that fits best; and of one in a hundred moments nothing is said.
  out.forEach((q, n) => { q.mean /= Math.max(1, q.n); q.apart = Math.min(99, ...worst[n]!.filter((l) => l.length > 5).map((l) => l.sort((u, v) => u - v)[Math.floor(l.length * .99) - 1] ?? 99)); });
  return { each: out, way: Math.hypot(way[1]! - way[0]!, way[3]! - way[2]!, way[5]! - way[4]!), used, samples: x.length, turned: (): Noted => [y.map(([t, l]) => [t, [...l.slice(ownOther.length), ...l.slice(0, ownOther.length)]]), x.map(([t, l]) => [t, [...l.slice(all.length), ...l.slice(0, all.length)]]), py, px] };
}
/** Seconds that somebody has waved, as the other tab's engine counts them: a number that goes up with the clock. */
async function waving(who: Tab, all: number[]) {
  const was = await who.look('words', all), a = await who.look('words', all), ta = Date.now(); await sleep(400); const b = await who.look('words', all), dt = (Date.now() - ta) / 1000, f = (n: number) => new Float32Array(new Int32Array([n]).buffer)[0]!;
  const hits: number[] = []; void was;
  all.forEach((_, n) => a[n]?.forEach((w: number, j: number) => { const x = f(w), y = f(b[n][j]); if (x > .05 && x < 4 && Math.abs(y - x - dt) < .15) hits.push(j - 24); }));
  return [...new Set(hits)];
}
/** `to` flies to a place in front of `from`: so many metres ahead and to the left, looking at them. */
async function nearTo(to: Tab, from: Tab, over: number, ahead: number, left = 0, target = 0) {
  const n = await from.now(), h = n.heading, f = [-Math.sin(h), -Math.cos(h)], l = [f[1]!, -f[0]!], y = n.at[1] - over, at = (u: number, v: number, w: number): V => [n.at[0] + f[0]! * u + l[0]! * v, y + w, n.at[2] + f[1]! * u + l[1]! * v], e = at(ahead, left, 1.5 + (over > EYES ? .6 : 0));
  await to.pose(n.cell, e, yawTo(e, at(target, 0, 0)), -.04, 2500); return await finds(to, from, over);
}
async function wave(zone: string, from: Tab, to: Tab, over: number, ahead: number, how: string, press: () => Promise<void>, left = .5) {
  const all = await nearTo(to, from, over, ahead, left); if (!all.length) return is(zone, `${from.name} waves ${how}, seen by ${to.name}`, false, 'the other is not there');
  const before = await waving(to, all); await press(); await sleep(350); await to.shot(zone, `${from.name} waves ${how}`); const during = (await waving(to, all)).filter((h) => !before.includes(h)); await to.shot(zone, `${from.name} waves ${how}`);
  is(zone, `${from.name} waves ${how}, seen by ${to.name}`, during.length > 0, { counts: during }); await sleep(2600);
}
const cands = new Map<string, number[]>();
const best = (r: Awaited<ReturnType<typeof compares>>) => r.each.filter((e) => e.n > 5).sort((a, b) => a.most - b.most);
async function sees(zone: string, how: string, a: Tab, b: Tab, over = EYES, ms = 1500) {
  for (const [who, other, o] of [[b, a, over], [a, b, EYES]] as const) {
    const n = await who.now(), all = await finds(who, other, o); if (who === b) cands.set('b', all);
    const r = all.length ? await compares(who, other, all, ms, o) : null, e = r ? best(r) : [];
    is(zone, `${who.name} has ${other.name} ${how}`, e.length > 0 && e[0]!.most <= .5 && n.others >= 1, { others: n.others, places: all.length, off: e.slice(0, 3).map((x) => +x.most.toFixed(3)) });
  }
}
async function onFoot(zone: string, z: Zone, a: Tab, b: Tab) {
  const [p, q] = z.flat, pa = mid(p, q, .3), pb = mid(p, q, .48), up = (v: V): V => [v[0], v[1] + EYES + .6, v[2]];
  await Promise.all([a.pose(z.cell, up(pa), yawTo(pa, pb)), b.pose(z.cell, up(pb), yawTo(pb, pa) + .15, -.05)]); await Promise.all([a.lands(), b.lands()]); await sleep(1500);
  await sees(zone, 'on foot', a, b); await b.shot(zone, 'on foot, at rest'); await a.shot(zone, 'on foot, at rest');
  const all = cands.get('b')!; if (all.length) { const w = await b.look('words', all.slice(0, 4)); writeFileSync(`${dir}/words-foot.json`, JSON.stringify({ a: await a.now(), all, w })); }
  await a.key('KeyH'); for (let i = 0; i < 60 && !(await a.now()).horse; i++) await sleep(250); await sleep(2500);
  const on = (await a.now()).horse === 1; if (!on) return is(zone, 'a mount', false, 'nobody got on it');
  await sees(zone, 'on a mount', a, b, EYES + .45); await b.shot(zone, 'on a mount, at rest');
  const m = cands.get('b')!; if (m.length) writeFileSync(`${dir}/words-mount.json`, JSON.stringify({ a: await a.now(), all: m, w: await b.look('words', m.slice(0, 4)) }));
  await wave(zone, a, b, EYES + .45, 4, 'on a mount', () => a.key('KeyV')); await bend(zone, a, b);
  await wave(zone, a, b, EYES, 2.6, 'on foot', () => a.key('KeyV'));
}
/** Only this: A gets on its mount and rides into a bend. Leans it, for B? Fault `straight`: it rides on without a bend. */
async function lean(zone: string, z: Zone, a: Tab, b: Tab) {
  const [p, q] = z.flat, pa = mid(p, q, .3), pb = mid(p, q, .48), up = (v: V): V => [v[0], v[1] + EYES + .6, v[2]];
  await Promise.all([a.pose(z.cell, up(pa), yawTo(pa, pb)), b.pose(z.cell, up(pb), yawTo(pb, pa) + .15, -.05)]); await a.lands();
  await a.key('KeyH'); for (let i = 0; i < 60 && !(await a.now()).horse; i++) await sleep(250); if (!(await a.now()).horse) return is(zone, 'A leans in a bend, for B', false, 'nobody got on it');
  await sleep(2500); await bend(zone, a, b);
}
async function bend(zone: string, a: Tab, b: Tab) {
  // Into a bend, and out of it: W and A, as people do.
  const m = await nearTo(b, a, EYES + .45, 7, 7, 4), calm = await b.look('words', m), straight = fault === 'straight'; await a.key('KeyW', true); if (!straight) await a.key('KeyA', true); const bank: any[] = [];
  for (let i = 0; i < 5; i++) { await sleep(300); await b.shot(zone, straight ? 'rides straight on' : 'rides a bend'); bank.push(await b.look('words', m)); } if (!straight) await a.key('KeyA', false); await a.key('KeyW', false);
  writeFileSync(`${dir}/words-bend.json`, JSON.stringify({ all: m, calm, bank })); 
  const f = (n: number) => new Float32Array(new Int32Array([n]).buffer)[0]!, lean = m.map((_, n) => bank.reduce((x, w) => Math.max(x, Math.abs(f(w[n][15]))), 0)).filter((x, n) => f(calm[n][15]) === 0 && x > .05 && x < 1.1);
  is(zone, 'A leans in a bend, for B', lean.length > 0, { most: lean.map((x) => +x.toFixed(2)).slice(0, 3) }); await sleep(1500); await a.key('KeyH'); await sleep(1500); if ((await a.now()).horse) { await a.key('KeyH'); await sleep(1500); }
}
/** A flies there to the side, lands with F and stands: which way does the body look, for B? Four ways, so that none is right by chance. */
/** How long it takes until somebody who comes later sees the others, and how long the pictures take meanwhile: on a computer and at phone size. One
 *  visit is looked at in small pictures, which hold the page up a little, and one isn't. Chrome slows no worker, so with SLOW=1 this
 *  Chrome's own processes go to a Mac's slow cores (`taskpolicy -b`) from the end of the loading until the visit is over; `a sum takes` says how slow
 *  that really is. */
function cores(slow: boolean) {
  const all = execFileSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' }).trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number)), ours = [c.pid]; if (!c.pid) throw new Error('no process of ours');
  for (const pid of ours) for (const [p, up] of all) if (up === pid) ours.push(p!);
  for (const pid of ours) try { execFileSync('taskpolicy', [slow ? '-b' : '-B', '-p', String(pid)], { stdio: 'ignore' }); } catch { /* it has ended meanwhile */ }
  return ours.length;
}
async function sooner(zone: string, z: Zone, a: Tab, b: Tab) {
  const [p, q] = z.flat, pa = mid(p, q, .3), pb = mid(p, q, .36), side: V = [-(q[2] - p[2]), 0, q[0] - p[0]], far = 4.5 / Math.hypot(...side), e: V = [(pa[0] + pb[0]) / 2 + side[0] * far, (pa[1] + pb[1]) / 2 + 1.6, (pa[2] + pb[2]) / 2 + side[2] * far], look = yawTo(e, mid(pa, pb, .5)), up = (v: V): V => [v[0], v[1] + EYES + .6, v[2]];
  await Promise.all([a.pose(z.cell, up(pa), look + Math.PI), b.pose(z.cell, up(pb), look + Math.PI)]); await Promise.all([a.lands(80), b.lands(80)]);
  for (const phone of [false, true]) for (const looks of [true, false]) {
    const t = new Tab('C'); await t.open(phone); const spin = '(() => { const t = performance.now(); let x = 0; for (let i = 0; i < 2e7; i++) x += i % 7; return performance.now() - t + x * 0; })()';
    if (process.env.SLOW) say(`${cores(true)} processes of ours go to the slow cores`); const sum = await t.ev(spin, t.w);
    await t.ev(`(() => { self.__heard = 0; const i = setInterval(() => { if (engine2.progress().others > 1) { self.__heard = performance.timeOrigin + performance.now(); clearInterval(i); } }, 15); void engine2.pose([0,${z.cell},${e},${look},0]); return 1; })()`);
    let heard = 0; for (let i = 0; i < 200 && !heard; i++) { await sleep(20); heard = await t.ev('self.__heard'); }
    let seen: number | null = null; const box = boxOf(e, look, pa, t.size), clip = { x: box[0]!, y: box[1]!, width: box[2]!, height: box[3]!, scale: 1 }, few: [number, Buffer][] = [], cut = async () => execFileSync('magick', ['jpg:-', '-resize', '24x48!', '-depth', '8', 'rgb:-'], { input: Buffer.from((await t.send('Page.captureScreenshot', { format: 'jpeg', quality: 80, clip })).data, 'base64') });
    if (looks) while (Date.now() - heard < 6000) { const at = Date.now(); few.push([(at - heard) / 1000, await cut()]); await sleep(Math.max(0, 60 - Date.now() + at)); } else await sleep(6000);
    const [drew, wrote] = await Promise.all([t.ev('self.__drew', t.w), t.ev('self.__wrote', t.w)]) as [number[][], number[][]], in3 = drew.filter((d) => d[0]! > heard && d[0]! < heard + 4000), gaps = in3.slice(1).map((d, i) => d[0]! - in3[i]![0]!).sort((x, y) => y - x), work = in3.map((d) => d[1]!).sort((x, y) => y - x);
    // The poses go to the card in pieces of one size for each hero. The last whole piece says when they were all there.
    const sizes = new Map<number, number[]>(); for (const [at, n] of wrote) if (at! > heard - 500 && n! > 20_000) sizes.set(n!, [...(sizes.get(n!) ?? []), +((at! - heard) / 1000).toFixed(2)]);
    const f1 = (x?: number) => +(x ?? NaN).toFixed(1);
    // Pieces of poses are the sizes that come one a picture, at least ten in a row. While they come nobody is there yet: that is the picture to compare with.
    const poses = [...sizes].filter((s) => s[1].length >= 10 && s[1].slice(1).every((x, i) => x > s[1][i]! + .004)), until = poses[0]?.[1].at(-1) ?? 0, since = poses[0]?.[1][0] ?? 0, when = wrote.filter((w) => poses.some((s) => s[0] === w[1])).map((w) => w[0]!), filled = in3.filter((d) => when.some((w) => w >= d[0]! && w <= d[0]! + d[1]!)).map((d) => d[1]!), rest = in3.filter((d) => !when.some((w) => w >= d[0]! && w <= d[0]! + d[1]!)).map((d) => d[1]!), half = (x: number[]) => x.length ? f1(x.sort((p, q) => p - q)[x.length >> 1]) : null;
    if (looks) { const last = few.at(-1)![1], away = few.map(([s, x]) => [s, Math.sqrt(x.reduce((n, v, i) => n + (v - last[i]!) ** 2, 0) / x.length)] as const), none = away.filter((x) => x[0] >= since && x[0] <= until).map((x) => x[1]).sort((x, y) => x - y), most = none[none.length >> 1] ?? 0; let i = away.length - 1; while (i > 0 && away[i - 1]![1] < most * .5) i--; seen = i > 0 && most > 8 ? away[i]![0] : null; }
    is(zone, `C ${phone ? 'at phone size' : 'on a computer'}, ${looks ? 'looked at' : 'left alone'}`, looks ? seen !== null : true, { 'sees them after s': seen && +seen.toFixed(2), 'a sum takes ms': Math.round(sum), pictures: in3.length, 'longest between two, ms': gaps.slice(0, 4).map(f1), 'most work in one, ms': work.slice(0, 4).map(f1), 'work in pictures with poses, half and most': [half(filled), f1(filled.at(-1))], 'and without': [half(rest), f1(rest.at(-1))], 'poses: bytes, times, first, last s': poses.map(([n, s]) => [n, s.length, s[0], s.at(-1)]) });
    if (looks) await t.shot(zone, `C ${phone ? 'at phone size' : 'on a computer'}, 6 s after`); await c.cdp.send('Target.closeTarget', { targetId: t.id }); if (process.env.SLOW) cores(false); await sleep(1500);
  }
}
async function landing(zone: string, z: Zone, a: Tab, b: Tab) {
  const [p, q] = z.flat, pa = mid(p, q, .3), pb = mid(p, q, .48), up = (v: V, y: number): V => [v[0], v[1] + y, v[2]]; await b.pose(z.cell, up(pb, EYES + .6), yawTo(pb, pa) + .15, -.05); await b.lands();
  const offs: number[] = [], raw: unknown[] = [];
  for (const [n, code] of (['KeyD', 'KeyA', 'KeyS', 'KeyW'] as const).entries()) {
    await a.pose(z.cell, up(pa, EYES + 2.5), n * Math.PI / 2 + .3, 0, 3000); await a.key(code, true); await sleep(250); await a.key(code, false); await sleep(500); await a.walk(); await sleep(1800);
    const now = await a.now(), all = await nearTo(b, a, EYES, 3.4, .8), yaws = (await b.look('read', all.map((k) => Math.abs(k) + 6), 1) as number[][]).map((x) => x[0]!), off = yaws.map((y) => Math.abs(((y - now.heading - Math.PI) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI)).sort((x, y) => x - y);
    offs.push(off.length ? off[off.length >> 1]! * 180 / Math.PI : 999); raw.push([(await b.now()).others, all.length, +now.heading.toFixed(2), ...yaws.slice(0, 3).map((y) => +y.toFixed(2))]); await b.shot(zone, `${a.name} flew by ${code}, landed, stands, looks ${Math.round(now.heading * 180 / Math.PI)} degrees`); await a.shot(zone, `the same for ${a.name}`);
  }
  is(zone, `${a.name} lands and looks where their eyes do, for ${b.name}`, offs.every((o) => o < 5), { degrees: offs.map((o) => Math.round(o)), 'others, places, eyes, bodies': raw });
}
async function inWater(zone: string, z: Zone, a: Tab, b: Tab) {
  if (!z.water) return is(zone, 'in the water', null);
  const w = z.water, k = 4 / Math.hypot(z.way![0] - w[0], z.way![2] - w[2]), pb = mid(w, z.way!, Math.min(k, 1)); pb[1] = w[1];
  await Promise.all([a.pose(z.cell, [w[0], w[1] + 5, w[2]], yawTo(w, pb)), b.pose(z.cell, [pb[0], w[1] + 5, pb[2]], yawTo(pb, w) + .15, -.05)]); await Promise.all([a.walk(), b.walk()]); await sleep(4000);
  await sees(zone, 'in the water', a, b); await b.shot(zone, 'in the water'); await a.shot(zone, 'in the water');
  if (!z.sea) return;
  await a.key('KeyH'); for (let i = 0; i < 60 && !(await a.now()).horse; i++) await sleep(250); await sleep(2500); const all = await nearTo(b, a, EYES + .45, 1, 8, 1), on = await a.now();
  if (!on.horse) return is(zone, 'a boat, and its waves', false, 'nobody got into it');
  const r = await compares(b, a, all, 6000, EYES + .45, 'boat'); is(zone, 'a boat goes up and down with the waves', r.each.some((e) => e.went[1]! - e.went[0]! > .03), { heaves: r.each.map((e) => +(e.went[1]! - e.went[0]!).toFixed(3)).sort((x, y) => y - x).slice(0, 4), places: all.length });
  for (let i = 0; i < 8; i++) { await b.shot(zone, 'a boat on the waves'); await a.shot(zone, 'the same boat for who sails it'); await sleep(350); }
  await wave(zone, a, b, EYES + .45, 2.5, 'in a boat', () => a.key('KeyV'), 4); await a.key('KeyH'); await sleep(1000);
}
/** A in the boat and B swimming beside it, on a sea whose drawn height the page tells (`place().water`): goes the boat up and down with it, in both
 *  tabs, and what do both see at the same moment, on a crest and in a trough? The height comes some pictures late and the boat follows it softly, so
 *  the two are laid over each other with up to 1 s between them. The body in the solid world knows only still water; the drawn one is
 *  `place().lifted` over it. A height that stays for a second is one that nobody finds any more. */
async function crest(zone: string, z: Zone, a: Tab, b: Tab) {
  if (!z.sea) return is(zone, 'a boat on a crest', null);
  const w = z.water!, k = 4 / Math.hypot(z.way![0] - w[0], z.way![2] - w[2]), pb = mid(w, z.way!, Math.min(k, 1)); pb[1] = w[1];
  await Promise.all([a.pose(z.cell, [w[0], w[1] + 5, w[2]], yawTo(w, pb)), b.pose(z.cell, [pb[0], w[1] + 5, pb[2]], yawTo(pb, w) + .15, -.05)]); await Promise.all([a.walk(), b.walk()]); await sleep(3000);
  await a.key('KeyH'); for (let i = 0; i < 60 && !(await a.now()).horse; i++) await sleep(250); if (!(await a.now()).horse) return is(zone, 'a boat on a crest', false, 'nobody got into it'); await sleep(10_000); if (process.env.PRICE === 'only') return priceOfWaves(zone, a);
  const all = await finds(b, a, EYES + .45, 1.5), NOTE = '(() => { const g = window; g.__n = []; const go = () => { g.__n.push([performance.timeOrigin + performance.now(), engine2.place()?.water ?? null, engine2.progress().at[1] + (engine2.place()?.lifted ?? 0)]); g.__o = requestAnimationFrame(go); }; go(); })()';
  await Promise.all([a, b].map((t) => t.ev('self.__waters = []; self.__watersOn = 1', t.w)));
  await Promise.all([a, b].map((t) => t.ev(NOTE))); const r = await compares(b, a, all, 14_000, EYES + .45, 'crest'), notes = await Promise.all([a, b].map((t) => t.ev('(() => { cancelAnimationFrame(window.__o); return window.__n; })()'))) as [number, number | null, number][][];
  const span = (l: number[]) => l.length ? +(Math.max(...l) - Math.min(...l)).toFixed(3) : null, told = notes.map((n) => n.filter((x) => x[1] !== null) as [number, number, number][]);
  if (told[0]!.length < 100) return is(zone, 'a boat on a crest', false, { 'the page tells no height of the water': told.map((x) => x.length), 'boat goes, in its own tab': span(notes[0]!.map((x) => x[2])) });
  const fits = (n: [number, number, number][]) => { let top = [-1, 0]; for (let late = 0; late <= 1000; late += 50) { const xy: number[][] = []; let j = 0; for (const x of n) { while (j < n.length - 1 && n[j + 1]![0] <= x[0] - late) j++; if (n[j]![0] <= x[0] - late) xy.push([n[j]![1], x[2]]); } if (xy.length < 50) continue; const m = [0, 1].map((i) => xy.reduce((q, v) => q + v[i]!, 0) / xy.length), c = (i: number, h: number) => xy.reduce((q, v) => q + (v[i]! - m[i]!) * (v[h]! - m[h]!), 0), v = c(0, 1) / Math.sqrt(c(0, 0) * c(1, 1) || 1); if (v > top[0]!) top = [v, late]; } return [+top[0]!.toFixed(2), top[1]!]; };
  // The other tab has the boat at its still place too. The drawn one is among those near it, and goes furthest.
  const f = fits(told[0]!), sea = span(told[0]!.map((x) => x[1]))!, e = best(r).filter((x) => x.most <= .5 + sea).sort((x, y) => y.went[1]! - y.went[0]! - x.went[1]! + x.went[0]!), seen = e[0] ? +(e[0].went[1]! - e[0].went[0]!).toFixed(3) : null;
  const stays = Math.max(...told.map((n) => { let from = n[0]?.[0] ?? 0, most = 0; for (let i = 1; i < n.length; i++) { if (n[i]![1] !== n[i - 1]![1]) from = n[i]![0]; most = Math.max(most, n[i]![0] - from); } return most; }));
  writeFileSync(`${dir}/crest-notes.json`, JSON.stringify(notes));
  const waters = await Promise.all([a, b].map((t) => t.ev('self.__watersOn = 0; JSON.stringify(self.__waters)', t.w).then(JSON.parse))) as number[][][]; writeFileSync(`${dir}/crest-waters.json`, JSON.stringify(waters));
  onOwnSea(zone, waters, [await a.now(), await b.now()].map((n) => n.at));
  is(zone, 'a boat goes up and down with the sea, in both tabs', seen !== null && sea > .1 && seen > sea * .3 && f[0]! > .7 && stays < 1000, { 'sea goes, m': sea, 'its height stays for ms, most': Math.round(stays), 'boat goes in its own tab': span(told[0]!.map((x) => x[2])), "and in the other's": seen, 'off between the tabs, most': e[0] && +e[0].most.toFixed(3), 'how alike, and ms late': f, 'the swimmer and the sea round them': [span(told[1]!.map((x) => x[2])), span(told[1]!.map((x) => x[1])), fits(told[1]!)] });
  // The lowest quarter: a bar that only 7 in 100 heights are under isn't reached again within 15 s in 30 of 100 tries on Driftwood's sea, this one
  // within 45 s in all but 1 of 1000.
  const h = told[0]!.map((x) => x[1]).sort((x, y) => x - y), high = h[Math.floor(h.length * .75)]!, low = h[Math.floor(h.length * .25)]!;
  for (const [what, test] of [['on a crest', `>= ${high}`], ['in a trough', `<= ${low}`]] as const) for (let i = 0; i < 2; i++) {
    const hit = await a.ev(`new Promise((r) => { const end = Date.now() + 45000, go = () => { const w = engine2.place()?.water; if (w ${test}) r(w); else if (Date.now() > end) r(null); else requestAnimationFrame(go); }; go(); })`); if (hit === null) { is(zone, `both tabs ${what}`, false, 'did not come within 45 s'); break; }
    const time = Date.now(); await Promise.all([b.shot(zone, `the boat ${what}, water ${(+hit).toFixed(2)} m`, time), a.shot(zone, `the boat ${what}, for who sails it`, time)]); say(`${what}: ${(+hit).toFixed(2)} m, both pictures there after ${Date.now() - time} ms`); await sleep(1200);
  }
  if (process.env.PRICE) await priceOfWaves(zone, a);
}
/** What it costs the card to say how high the waves are round A, who sails, and round B beside. One such step is far less than what a picture's time goes
 *  up and down by, so it's done 64 times in a picture and not at all, in turns: it reads the same and writes the same each time. */
async function priceOfWaves(zone: string, a: Tab) {
  const TIMES = 64, what = 'the waves cost the card at most 0.05 ms a picture', times = (n: number) => a.ev(`self.__waveTimes = ${n}`, a.w), steps = async () => await a.ev('self.__heaved ?? 0', a.w) as number;
  const card = async () => await a.ev('(() => { const g = engine2.results(true).frames.gpu_ms; return [g.n, g.mean, g.p50]; })()') as [number, number, number];
  await a.ev('engine2.clock(true)'); await a.ev('engine2.reset()');
  for (let i = 0; ; i++) { await sleep(500); if ((await card())[0] > 60) break; if (i > 40) return is(zone, what, false, 'NO RESULT: the card tells no times'); }
  // `n` times against none. The same with none against none has to say about 0, or the number says nothing.
  const against = async (n: number) => {
    const rows: [number, number, number][][] = [[], []];
    for (let i = 0; i < 32; i++) { const off = [0, 1, 1, 0][i % 4]!; await times(off ? 0 : n); await sleep(400); await a.ev('engine2.reset()'); await sleep(1600); rows[off]!.push(await card()); }
    const pairs = rows[0]!.map((v, i) => [v, rows[1]![i]!] as const).filter(([x, y]) => x[0] > 30 && y[0] > 30);
    const of = (k: 1 | 2) => { const each = pairs.map(([x, y]) => (x[k] - y[k]) / TIMES), mean = each.reduce((s, v) => s + v, 0) / each.length; return [mean, 2 * Math.sqrt(each.reduce((s, v) => s + (v - mean) ** 2, 0) / (each.length - 1) / each.length)] as const; };
    const mean = of(1), middle = of(2), short = (l: readonly number[]) => l.map((v) => +v.toFixed(5));
    return { mean, middle, enough: pairs.length >= 12, told: { 'one step, ms, give or take': short(mean), 'by the middle picture': short(middle), pairs: pairs.length, 'with, ms': rows[0]!.map((r) => r[1] && +r[1].toFixed(2)), 'without, ms': rows[1]!.map((r) => r[1] && +r[1].toFixed(2)) } };
  };
  const was = await steps(), real = await against(TIMES), ran = await steps() - was, none = await against(0); await times(1);
  // About 0: what is found lies within its own give or take, and that is narrow enough to have seen the limit.
  const zero = none.enough && [none.mean, none.middle].every(([m, g]) => Math.abs(m) <= g * 1.5 && g <= .025);
  is(zone, 'the same measurement without any step says 0', zero, none.told);
  is(zone, what, zero && real.enough && ran > 100 && [real.mean, real.middle].every(([m, g]) => m + g <= .05), { ...real.told, 'steps in that time': ran });
}
/** Every tab has its own waves. So everybody in it, also who is somebody else's, has to stand on the water that this very tab draws in this very
 *  picture: A sits in the boat, B swims. How far the water and the body go apart, which is to be no more for the other's than 5 cm, or than for one's own. */
function onOwnSea(zone: string, waters: number[][][], [boat, swimmer]: V[]) {
  const mid2 = (l: number[]) => [...l].sort((x, y) => x - y)[l.length >> 1]!;
  const of = (rows: number[][], at: V) => { // the bodies there that have moving water, each with its own numbers
    const by = new Map<number, number[][]>(); for (const o of rows) if (Math.hypot(o[2]! - at[0], o[4]! - at[2]) < 1.5) by.set(o[1]!, [...(by.get(o[1]!) ?? []), o]);
    return [...by].map(([k, all]) => { const l = all.filter((o) => o[6]! > -1e5 && o[7]! > 0), off = l.map((o) => o[6]! - o[3]!), m = mid2(off), far = off.map((v) => Math.abs(v - m)).sort((x, y) => x - y), sea = l.map((o) => o[6]!), feet = l.map((o) => o[3]!);
      return { body: k, pictures: all.length, 'with water': l.length, 'sea goes, m': +(Math.max(...sea) - Math.min(...sea)).toFixed(3), 'body goes, m': +(Math.max(...feet) - Math.min(...feet)).toFixed(3), 'water over the feet, m': +m.toFixed(3), 'off, most': +far.at(-1)!?.toFixed(3), 'off, 99 of 100': +far[Math.floor(far.length * .99)]!?.toFixed(3) }; }).filter((o) => o['with water'] > 100).sort((x, y) => x['off, most'] - y['off, most']);
  };
  for (const [what, at, own, other] of [["A's boat", boat, 0, 1], ['B, swimming,', swimmer, 1, 0]] as const) {
    const [mine] = of(waters[own]!, at!), [theirs] = of(waters[other]!, at!), most = Math.max(.05, (mine?.['off, most'] ?? 0) + .01);
    is(zone, `${what} stands on the sea of the other's tab as on that of the own`, !!mine && !!theirs && theirs['sea goes, m'] > .1 && theirs['off, most'] <= most && Math.abs(theirs['water over the feet, m'] - mine['water over the feet, m']) <= .05, { 'in the own': mine, "in the other's": theirs });
  }
}
async function onLift(zone: string, z: Zone, a: Tab, b: Tab) {
  const l = z.lift; if (!l) return is(zone, 'on a lift', null);
  const pa: V = [l.at[0] + l.apart[0], l.at[1] + l.top + EYES + (l.stops.length && !l.top ? .35 : 1), l.at[2] + l.apart[2]], pb: V = [l.at[0] - l.apart[0], pa[1], l.at[2] - l.apart[2]];
  await Promise.all([a.pose(z.cell, pa, yawTo(pa, pb), -.1), b.pose(z.cell, pb, yawTo(pb, pa) + .45, -.1)]); // a little aside, or who looks hides the other one
  if (l.stops.length) { const wait = l.stops.map(([f, u]) => { const t = 0; return [f, u, t]; }), clock = (await a.now()).clock, at = ((clock % l.period) + l.period) % l.period, next = Math.min(...wait.map(([f, u]) => at > f! + .3 && at < u! - 3 ? 0 : (f! + .5 - at + l.period) % l.period)); say(`${l.name}: comes in ${next.toFixed(1)} s`); if (next * 1000 > LIMIT * 1000 - (Date.now() - t0) - 45_000) return is(zone, `on ${l.name}`, false, 'NOT RUN: it comes too late for this turn'); await sleep(next * 1000); }
  await Promise.all([a.lands(70), b.lands(70)]); await sleep(500);
  // The page tells its place some four times a second, and a ship never stops: so far round. Who it is shows in how it goes.
  const all = await finds(b, a, EYES, 2), back = await finds(a, b, EYES, 2), ownA = await own(a, 2), ownB = await own(b, 2); const go = (async () => { // both ways from the same seconds: an engine may put its people somewhere else in its memory at any time
    const r = await compares(b, a, all, l.long * 500, EYES, `lift-${zone}-b`, [back, ownB, ownA]); return [r, await compares(a, b, back, 0, EYES, `lift-${zone}-a`, [all, ownA, ownB], r.turned())] as const; })();
  for (let i = 0; i < 6; i++) { await b.shot(zone, `on ${l.name}, on its way`); if (i % 3 === 1) await a.shot(zone, `on ${l.name}, on its way`); await sleep(l.long * 70); }
  const [r, s] = await go, [n, m] = await Promise.all([a.now(), b.now()]);
  for (const [who, o, x, y] of [['B', 'A', r, n], ['A', 'B', s, m]] as const) { const e = best(x); is(zone, `${who} has ${o} on ${l.name} for ${l.long / 2} s`, e.length > 0 && e[0]!.mean <= .5 && Math.min(...e.map((q) => q.apart)) <= .5 && x.way > 1.5, { went: +x.way.toFixed(1), 'off in the world, mean and most': e.slice(0, 1).map((q) => [+q.mean.toFixed(3), +q.most.toFixed(3)])[0], 'off on the deck': +Math.min(99, ...e.map((q) => q.apart)).toFixed(3), samples: [x.used, x.samples], at: y.at.map((q) => +q.toFixed(1)) }); }
}
/** The crates near here that aren't at home in this tab's engine, as pairs of places: it keeps two boxes of each, of the same size, one at home and one
 *  where it is now. Old ones may lie about in the memory, so of all sets the one counts that is as far from home as the page itself says. */
async function away(t: Tab, z: Zone): Promise<{ pairs: V[][]; sum: number; pushed: number; seen: number }> {
  const all = (await t.look('loose', z.crate!, 8) as number[][]).map((o) => [o.slice(0, 3), o.slice(3, 6)] as V[]), pushed = (await t.now()).pushed, dist = (p: V, q: V) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const once = all.filter((o, n) => all.findIndex((p) => dist(p[0]!, o[0]!) < 1e-4 && dist(p[1]!, o[1]!) < 1e-4) === n).slice(0, 14);
  let best: V[][] = [], off = pushed;
  for (let m = 1; m < 1 << once.length; m++) { const set = once.filter((_, n) => m >> n & 1), miss = Math.abs(set.reduce((s, o) => s + dist(o[0]!, o[1]!), 0) - pushed); if (miss < off - 1e-4) [best, off] = [set, miss]; }
  return { pairs: best, sum: best.reduce((s, o) => s + dist(o[0]!, o[1]!), 0), pushed, seen: once.length };
}
/** How far off each crate is that `a` has away from home, in the other tab. Which of the two places is home follows from the two tabs: they share it. */
function crates(a: V[][], b: V[][]) {
  const dist = (p: V, q: V) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  return a.map((o) => Math.min(99, ...b.flatMap((p) => [0, 1].filter((h) => dist(o[h]!, p[h]!) < 1e-3).map((h) => dist(o[1 - h]!, p[1 - h]!)))));
}
type Away = Awaited<ReturnType<typeof away>>;
/** What two tabs say of the crates, in two lines. The first: each one found in `x`'s memory is in the same place in `y`'s. The second: all that is away
 *  from home, by the pages' own sum, is the same to a centimetre, and how much of it belongs to no crate that was found, so is compared only in the sum. */
function agree(zone: string, x: Away, y: Away, names: [string, string], what: string) {
  const far = crates(x.pairs, y.pairs), [p, q] = [x, y].map((o) => +o.pushed.toFixed(3)) as [number, number];
  is(zone, what, far.length > 0 && Math.max(...far) <= .1, { crates: far.length, off: far.map((f) => +f.toFixed(3)) });
  is(zone, `all that was pushed, for ${names[0]} and ${names[1]}`, x.pushed > .1 && Math.abs(x.pushed - y.pushed) <= .01, { 'metres from home': [p, q], 'of no crate that was found': [x, y].map((o) => +(o.pushed - o.sum).toFixed(3)) });
}
async function withCrates(zone: string, z: Zone, a: Tab, b: Tab): Promise<V | null> {
  if (!z.crate) { is(zone, 'crates', null); return null; }
  const home = z.crate, pose = (d: number, far: number): V => [home[0] - Math.sin(d) * far, home[1] + EYES + .4, home[2] - Math.cos(d) * far];
  for (const d of [Math.PI * .15, Math.PI * 1.15, Math.PI * .65, Math.PI * 1.65]) {
    const pa = pose(d, 1.7), pb = pose(d + 1.3, 4.5); await Promise.all([a.pose(z.cell, pa, yawTo(pa, home), -.1), b.pose(z.cell, pb, yawTo(pb, home), -.15)]); await Promise.all([a.walk(), b.walk()]); await sleep(1200);
    await b.shot(zone, 'before the push');
    await a.key('KeyW', true); for (let i = 0; i < 4; i++) { await sleep(350); await b.shot(zone, 'A pushes a crate'); } await a.key('KeyW', false); await sleep(2500);
    const [ma, mb] = [await away(a, z), await away(b, z)]; say('crates that are away, for A and B', ma, mb); if (ma.pushed < .3) continue;
    await b.shot(zone, 'after the push'); agree(zone, ma, mb, ['A', 'B'], 'B has the crates where A pushed them'); return ma.pairs[0]?.[0] ?? home;
  }
  is(zone, 'a crate that A pushes', false, 'it never moved'); return null;
}
/** The third one: at phone size, later. Looks at both from a camera first, then walks and waves with the button. */
async function third(zone: string, z: Zone, a: Tab, b: Tab, crate: V | null) {
  const [p, q] = z.flat, pa = mid(p, q, .3), pb = mid(p, q, .36), side: V = [-(q[2] - p[2]), 0, q[0] - p[0]], far = 4.5 / Math.hypot(...side), eye = (y: number): V => [(pa[0] + pb[0]) / 2 + side[0] * far, (pa[1] + pb[1]) / 2 + y, (pa[2] + pb[2]) / 2 + side[2] * far], e = eye(1.6), look = yawTo(e, mid(pa, pb, .5)), up = (v: V): V => [v[0], v[1] + EYES + .6, v[2]];
  await Promise.all([a.pose(z.cell, up(pa), look + Math.PI), b.pose(z.cell, up(pb), look + Math.PI)]); await Promise.all([a.lands(80), b.lands(80)]);
  const own = ['village', 'glowfen'].includes(zone) ? ['rook', 'hunter'] : ['auto', 'auto'], be = (names: string[]) => Promise.all([a, b].map((x, i) => x.ev(`void engine2.hero("${names[i]}")`)));
  await be(fault === 'pale' ? ['spirit', 'spirit'] : own);
  const t = new Tab('C'); await t.open(true); const slow = !!process.env.SLOW; if (slow) say(`${cores(true)} processes of ours go to the slow cores`); const from = Date.now();
  await t.ev(`void engine2.pose([0,${z.cell},${e},${look},0])`); let first = 0; const start: string[] = [];
  for (let i = 0; i < (slow ? 120 : 60) && start.length < (slow ? 40 : 13); i++) { const at = Date.now(); if (!first && (await t.now()).others > 0) { first = at; say(`C hears of others after ${((at - from) / 1000).toFixed(2)} s`); } if (first && fault === 'pale' && at - first > 2000 && start.length === 8) await be(own); if (first) start.push(await t.shot(zone, `${((at - first) / 1000).toFixed(2)} s after C first hears of them`, at)); await sleep(Math.max(0, 250 - (Date.now() - at))); }
  const files = await t.ev(`performance.getEntriesByType('resource').filter((e) => /wshero/.test(e.name)).map((e) => [e.name.split('/').pop(), performance.timeOrigin + e.startTime, performance.timeOrigin + e.responseEnd])`, t.w) as [string, number, number][];
  say('figures, seconds after C first hears of others: asked for, there', files.map(([n, x, y]) => [n, +((x - first) / 1000).toFixed(2), +((y - first) / 1000).toFixed(2)]));
  const asked = await t.ev('self.__made ?? []', t.w) as [string, number, number][], made = asked.filter((m) => m[1] > first - 500 && m[1] < first + 5000);
  say(`programs for the card that C asked for from then on (${made.length} of ${asked.length} in all): name, asked, there`, made.map(([n, x, y]) => [n, +((x - first) / 1000).toFixed(2), +((y - first) / 1000).toFixed(2)]));
  if (slow) { say(`${start.length} pictures of the start in ${((Date.now() - first) / 1000).toFixed(1)} s`); cores(false); } await sleep(5000); const last = await t.shot(zone, 'C, 8 s after');
  // What the pale one looks like there, and nobody, to tell them apart.
  await be(['spirit', 'spirit']); await sleep(3000); const pale = await t.shot(zone, 'for comparison: both as the pale spirit'); await be(own); await Promise.all([a.key('KeyF'), b.key('KeyF')]); await sleep(2500); const none = await t.shot(zone, 'for comparison: nobody there'); await Promise.all([a.walk(), b.walk()]);
  starts.push({ zone, start, last, pale, none, boxes: [pa, pb].map((p) => boxOf(e, look, p, PHONE)) });
  // C itself, as A sees it come: C lands beside them.
  const pc = eye(EYES + .6); await t.pose(z.cell, pc, look, 0, 3000); await t.lands(80); const came = Date.now();
  for (let i = 0; i < 12; i++) { const at = Date.now(); await a.shot(zone, `${((at - came) / 1000).toFixed(2)} s after C landed`, at); await sleep(Math.max(0, 250 - (Date.now() - at))); }
  await sleep(500); const all = await finds(a, t); is(zone, 'A has C, who came later', all.length > 0, { places: all.length });
  const box = await t.ev('(() => { const b = [...document.querySelectorAll("#touch button")].find((b) => b.textContent === "WAVE"); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, document.getElementById("touch").hidden]; })()');
  const tap = async (x: number, y: number) => { await t.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(80); await t.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  if (box[2]) { await tap(500, 200); await sleep(300); } const now = await t.ev('(() => { const b = [...document.querySelectorAll("#touch button")].find((b) => b.textContent === "WAVE"), r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width]; })()');
  await t.shot(zone, 'C and its buttons'); await b.key('KeyF'); await wave(zone, t, a, EYES, 2.6, 'with the button at phone size', () => tap(now[0], now[1]));
  if (crate) {
    const [x, y, zz] = crate, v: V = [x + 2.6, y + 2.2, zz + 2.6]; await t.pose(z.cell, v, yawTo(v, crate), -.4); await sleep(2500);
    const [mc, mb] = [await away(t, z), await away(b, z)]; say('crates that are away, for C and B', mc, mb); await t.shot(zone, 'the crate, for C, who came later');
    agree(zone, mb, mc, ['B', 'C'], 'C, who came later, has the crates where they are for B');
    await b.pose(z.cell, v, yawTo(v, crate), -.4); await b.shot(zone, 'the same crate, for B'); await b.walk();
  }
  await c.cdp.send('Target.closeTarget', { targetId: t.id });
}
interface Start { zone: string; start: string[]; last: string; pale: string; none: string; boxes: number[][] }
const starts: Start[] = [];
/** Where somebody who stands at `p` is in the picture of a level camera: left, top, width and height in pixels. */
function boxOf(e: V, yaw: number, p: V, size: { width: number; height: number }) {
  const d = [p[0] - e[0], p[1] - e[1], p[2] - e[2]] as V, deep = -Math.sin(yaw) * d[0] - Math.cos(yaw) * d[2], right = Math.cos(yaw) * d[0] - Math.sin(yaw) * d[2], k = size.height / 2 / Math.tan(Math.PI / 6) / deep;
  return [size.width / 2 + (right - .4) * k, size.height / 2 - (d[1] + 1.85) * k, .8 * k, 1.85 * k].map(Math.round);
}
/** `apart`: how far the three pictures to compare with differ, who it is from the pale one, from nobody, and the pale one from nobody. Who isn't
 *  there within 3 s has only `-`: that is late, but not pale, and the picture to compare with, taken later, shows them.
 *  Of each picture of the first 3 s: is it who it should be (h), the pale one (P), nobody yet (-), or not yet this place (?)? By which of three pictures it is most like. */
function judge(s: Start) {
  const cut = (f: string, b: number[]) => execFileSync('magick', [f, '-crop', `${b[2]}x${b[3]}+${b[0]}+${b[1]}`, '+repage', '-blur', '0x1', '-depth', '8', 'rgb:-'], { maxBuffer: 1e8 }), far = (x: Buffer, y: Buffer) => { let n = 0; for (let i = 0; i < x.length; i++) n += (x[i]! - y[i]!) ** 2; return Math.sqrt(n / x.length); };
  return s.boxes.map((b) => { const [h, p, n] = [s.last, s.pale, s.none].map((f) => cut(f, b)) as [Buffer, Buffer, Buffer]; const apart = [far(h, p), far(h, n), far(p, n)].map((x) => +x.toFixed(1));
    return { line: s.start.map((f) => { const x = cut(f, b), d = [far(x, h), far(x, p), far(x, n)], least = Math.min(...d); return least > .6 * Math.min(...apart) ? '?' : 'hP-'[d.indexOf(least)]; }).join(''), apart }; });
}
/** A tab and the Mac app in one world. */
async function withApp(zone: string, z: Zone, t: Tab, m: MacTab) {
  const [p, q] = z.flat, pt = mid(p, q, .3), pm = mid(p, q, .48), up = (v: V): V => [v[0], v[1] + EYES + .6, v[2]], app = m as unknown as Tab;
  await t.pose(z.cell, up(pt), yawTo(pt, pm)); await m.pose(z.cell, up(pm), yawTo(pm, pt)); await t.lands(); await m.lands(); await sleep(2000);
  const [nt, nm] = [await t.now(), await m.now()], there = await finds(t, app);
  is(zone, 'the tab has the app where the app says it is', there.length > 0 && nt.others === 1, { places: there.length, others: nt.others });
  is(zone, 'the app has somebody else here', nm.others === 1, { others: nm.others }); await t.shot(zone, 'both on foot'); await m.shot(zone, 'both on foot');
  // The app waves: the tab's engine counts its seconds.
  await wave(zone, app, t, EYES, 2.6, 'on foot', async () => { if (fault !== 'still') await m.key('KeyV'); });
  // The tab waves: in the app's picture somebody moves who stood still before.
  await t.pose(z.cell, up(pt), yawTo(pt, pm)); await t.lands(); await sleep(1500);
  const n = await t.now(), h = n.heading, f = [-Math.sin(h), -Math.cos(h)], feet: V = [n.at[0], n.at[1] - EYES, n.at[2]], e: V = [n.at[0] + f[0]! * 2.8, n.at[1], n.at[2] + f[1]! * 2.8], yaw = yawTo(e, n.at);
  await m.pose(n.cell, e, yaw); await sleep(1500); const [x, y, w, tall] = boxOf(e, yaw, feet, m.size) as [number, number, number, number], box = [Math.max(0, Math.round(x - w / 2)), Math.max(0, y), Math.round(w / 2), Math.round(tall * .2)]; // beside the head, where only a raised hand comes: there is no grass in the wind and nobody at rest
  const calm: Buffer[] = []; for (let i = 0; i < 7; i++) { calm.push(await m.picture()); await sleep(250); }
  if (fault !== 'still') await t.key('KeyV'); const during: number[] = [], films2: Buffer[] = []; for (let i = 0; i < 6; i++) { const png = await m.picture(); films2.push(png); during.push(changed(png, calm.slice(0, 5), box)); if (i === 2) await m.shot(zone, 'the tab waves'); await sleep(150); }
  calm.slice(0, 5).concat(films2).forEach((p, i) => writeFileSync(join(dir, `hand-${i < 5 ? 'rest' : 'wave'}-${i}.png`), p)); const noise = Math.max(...calm.slice(5).map((c) => changed(c, calm.slice(0, 5), box))); is(zone, 'the tab waves, seen in the app', noise < 150 && during.filter((n) => n > 500 && n > 4 * noise).length >= 3, { pixels: during, at_rest: noise, box });
  if (SIGHTS[zone] && !process.env.WAVES) await names(zone, z.cell, t, app, SIGHTS[zone], dir, fault === 'still' ? '' : fault, say, is);
}
/** Beside each other in the open, both on foot, looking at each other. */
async function face(z: Zone, t: Tab, m: MacTab) {
  const [p, q] = z.flat, pt = mid(p, q, .3), pm = mid(p, q, .48), up = (v: V): V => [v[0], v[1] + EYES + .6, v[2]];
  await t.pose(z.cell, up(pt), yawTo(pt, pm)); await m.pose(z.cell, up(pm), yawTo(pm, pt)); await t.lands(); await m.lands(); await sleep(2000);
}
/** Each calls a mount in front of the other. */
async function mountWithApp(zone: string, z: Zone, t: Tab, m: MacTab) {
  const app = m as unknown as Tab, still = fault === 'still'; await face(z, t, m);
  if (!still) await m.key('KeyH'); for (let i = 0; i < 40 && !(await m.now()).horse; i++) await sleep(250); await sleep(2500);
  const n = await m.now(), all = await finds(t, app, EYES + .45); is(zone, 'the app gets on its mount, and the tab has it up there', n.horse === 1 && all.length > 0 && (await t.now()).others === 1, { horse: n.horse, places: all.length });
  await t.shot(zone, 'the app on its mount'); await m.shot(zone, 'the same, for the app');
  await wave(zone, app, t, EYES + .45, 4, 'on a mount', async () => { if (!still) await m.key('KeyV'); });
  if (!still) await m.key('KeyH'); for (let i = 0; i < 20 && (await m.now()).horse; i++) await sleep(250); is(zone, 'the app gets off again', !still && !(await m.now()).horse);
  // The tab's: in the app's picture there is a body that wasn't there before.
  await face(z, t, m); const f0 = await t.now(), h = f0.heading, f = [-Math.sin(h), -Math.cos(h)], feet: V = [f0.at[0], f0.at[1] - EYES, f0.at[2]], e: V = [f0.at[0] + f[0]! * 5, f0.at[1] + .3, f0.at[2] + f[1]! * 5], yaw = yawTo(e, f0.at);
  await m.pose(f0.cell, e, yaw); await sleep(1500); const foot = boxOf(e, yaw, feet, m.size)!, high = boxOf(e, yaw, [feet[0], feet[1] + .6, feet[2]], m.size)!, w = Math.round(foot[2]!), y = Math.max(0, Math.round(high[1]!)), box = [Math.max(0, Math.round(foot[0]!)), y, w, Math.round(foot[1]!) - 4 - y]; // over the head of whoever stands there: only a rider comes up to it, and no grass
  const calm: Buffer[] = []; for (let i = 0; i < 7; i++) { calm.push(await m.picture()); await sleep(250); } const noise = Math.max(...calm.slice(5).map((c) => changed(c, calm.slice(0, 5), box)));
  await m.shot(zone, 'the tab on foot'); if (!still) await t.key('KeyH'); for (let i = 0; i < 40 && !(await t.now()).horse; i++) await sleep(250); await sleep(2500);
  const on = (await t.now()).horse, now = changed(await m.picture(), calm.slice(0, 5), box); await m.shot(zone, 'the tab on its mount');
  is(zone, 'the tab gets on its mount, seen in the app', on === 1 && now > .15 * box[2]! * box[3]! && now > 4 * noise, { horse: on, pixels: now, at_rest: noise, box }); if (!still) await t.key('KeyH');
}
/** One of them pushes a crate; the other has it as far from home. In Brasscap the app pushes, elsewhere the tab does. */
async function crateWithApp(zone: string, z: Zone, t: Tab, m: MacTab) {
  if (!z.crate) return is(zone, 'a crate', null);
  const home = z.crate, app = zone === 'brasscap', [who, other] = (app ? [m, t] : [t, m]) as unknown as [Tab, Tab], name = app ? 'the app' : 'the tab', from = app ? 'the tab' : 'the app', at = (d: number, far: number): V => [home[0] - Math.sin(d) * far, home[1] + EYES + .4, home[2] - Math.cos(d) * far];
  for (const d of [.15, 1.15, .65, 1.65].map((k) => Math.PI * k)) {
    const pw = at(d, 1.7), po = at(d + 1.3, 4.5); await who.pose(z.cell, pw, yawTo(pw, home), -.1); await other.pose(z.cell, po, yawTo(po, home), -.15); await who.walk(); await other.walk(); await sleep(1200);
    const [w0, o0] = [(await who.now()).pushed, (await other.now()).pushed]; await other.shot(zone, 'before the push');
    if (fault !== 'still') { await who.key('KeyW', true); await sleep(1400); await who.key('KeyW', false); } await sleep(3000);
    const [w1, o1] = [(await who.now()).pushed, (await other.now()).pushed]; say(`crates away from home, before and after: ${name} ${w0?.toFixed(3)} ${w1?.toFixed(3)}, ${from} ${o0?.toFixed(3)} ${o1?.toFixed(3)}`);
    if (!(w1 - w0 > .3)) { if (fault === 'still') break; continue; }
    await other.shot(zone, 'after the push'); await who.shot(zone, 'after the push, for who pushed');
    return is(zone, `${name} pushes a crate, and ${from} has it there`, Math.abs(w1 - o1) <= .02 && o1 - o0 > .3, { 'metres from home, who pushed': +w1.toFixed(3), 'the other': +o1.toFixed(3) });
  }
  is(zone, `${name} pushes a crate, and ${from} has it there`, false, 'it never moved');
}
/** Both on a lift that never stops: where the tab has the app, against where the app says it is, by one clock. */
async function liftWithApp(zone: string, z: Zone, t: Tab, m: MacTab) {
  const l = z.lift; if (!l || l.stops.length) return is(zone, 'a lift', null);
  const app = m as unknown as Tab, y = l.at[1] + l.top + EYES + 1, pt: V = [l.at[0] + l.apart[0], y, l.at[2] + l.apart[2]], pm: V = [l.at[0] - l.apart[0], y, l.at[2] - l.apart[2]];
  await t.pose(z.cell, pt, yawTo(pt, pm), -.1); await m.pose(z.cell, pm, yawTo(pm, pt), -.1); await t.lands(70);
  if (fault === 'still') { const e: V = [pm[0] + 6, pm[1] + 3, pm[2]]; await m.pose(z.cell, e, yawTo(e, pt), -.3); } else await m.lands(70);
  await sleep(700); const all = await finds(t, app, EYES, 2); if (!all.length) return is(zone, `the tab has the app on ${l.name}`, false, 'it is not there');
  await t.look('watch', all); const said: [number, V][] = [], ways = new Set<number>(), glob = (n: { cell: number[]; at: V }): V => [n.cell[0]! * PITCH + n.at[0], n.at[1] - EYES, n.cell[1]! * PITCH + n.at[2]];
  for (const end = Date.now() + 9000; Date.now() < end;) { const a0 = Date.now(), n = await m.now(); said.push([(a0 + Date.now()) / 2, glob(n)]); ways.add(n.way); if (said.length === 20 || said.length === 60) { await t.shot(zone, `on ${l.name}, with the app`); } await sleep(60); }
  const rows = await t.look('got') as Row[], flat = (o: number[]): V => [o[0]! * PITCH + o[2]!, o[3]!, o[1]! * PITCH + o[4]!], far = (p: V, q: V) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  let best = { mean: 99, late: 0, n: 0 };
  for (const [n] of all.entries()) for (let late = 0; late <= 400; late += 25) { let sum = 0, c = 0; for (const [at, p] of said) { const j = rows.findIndex((r) => r[0] >= at + late); if (j < 1 || rows[j]![0] - rows[j - 1]![0] > 150) continue; sum += far(flat(rows[j]![1][n]!), p); c++; } if (c > 20 && sum / c < best.mean) best = { mean: sum / c, late, n: c }; }
  const span = [0, 1, 2].map((i) => Math.max(...said.map((s) => s[1][i]!)) - Math.min(...said.map((s) => s[1][i]!))), went = Math.hypot(...span), end = await t.now(); await m.shot(zone, `on ${l.name}, with the tab`); await t.shot(zone, `on ${l.name}, with the app`);
  is(zone, `both ride ${l.name}, and the tab has the app where it says`, best.mean <= .35 && went > 1.5 && ways.size === 1 && ways.has(2) && end.way === 2, { 'metres off, mean': +best.mean.toFixed(3), 'ms later': best.late, moments: best.n, 'the app went': +went.toFixed(1), 'ways of the app': [...ways] });
  is(zone, 'the app has the tab beside it there', (await m.now()).others === 1);
}
const a = new Tab('A'), b = process.env.APP ? null as unknown as Tab : new Tab('B'); let mac: MacTab | null = null, over = '';
// A run whose tabs don't get to the server ends soon and says why, and so do the ones after it in the same turn: 20 s, or 35 s if a tab is there and nothing broke.
const GAVE_UP = join(tmpdir(), `two-tabs-${process.env.FLIGHT_TURN ?? process.pid}.gave-up`); let there = false;
const giveUp = async (why: string) => { console.log(`\nNOT VALID: ${why}`); writeFileSync(GAVE_UP, why); await Promise.race([c.close(), sleep(4000)]); process.exit(4); };
/** Ends the run without a result if one of the two tabs doesn't fly, has no engine that can be looked into, or loaded again meanwhile. */
const usable = async () => { for (const [t, which] of [[a, 'first'], [b, 'second']] as const) { if (!t) continue;
  const flies = await Promise.race([t.ev('!!window.engine2?.canFly?.()').catch(() => false), sleep(5000).then(() => false)]), why = !flies ? 'it does not fly' : t.most <= 1 ? 'no engine to look into' : (loads.get(t.name) ?? 0) > 1 ? 'it loaded again' : '';
  if (why) await giveUp(`${which} tab not usable (${why}), no result`);
} };
for (const s of [20, 35]) setTimeout(async () => {
  if (there || process.env.APP) return; const n = (await stats().catch(() => ({ people: 0 }))).people, words = `after ${s} s ${n} of 2 tabs at the server, ${errors} errors in the page`; say(words); if (n < 2 && (s > 20 || errors || !n)) await giveUp(words);
}, s * 1000).unref();
try {
  await a.open(); if (process.env.APP) mac = await MacTab.open('the app', process.env.APP, process.env.APP_DATA ?? DATA!, process.env.APP_PEOPLE ?? port, dir, films); else await b.open();
  // Tabs that never met say nothing about what is looked at here, so such a run counts neither for nor against anything.
  let met = 0; for (let i = 0; i < 40 && met < 2; i++) { met = (await stats()).people; await sleep(500); }
  say('people at the server', met); there = met > 1;
  if (met < 2) { await Promise.race([c.close(), sleep(4000)]); console.log('\nNOT VALID: the tabs did not reach the server'); process.exit(4); }
  await usable();
  for (const zone of zones) {
    const z = ZONES[zone]!; say(`---- ${zone}`);
    for (const [what, step] of [...mac ? [['app', () => withApp(zone, z, a, mac!)], ['mount', () => mountWithApp(zone, z, a, mac!)], ['crate', () => crateWithApp(zone, z, a, mac!)], ['lift', () => liftWithApp(zone, z, a, mac!)]] as const : [], ...process.env.ONLY === 'names' ? [['names', async () => SIGHTS[zone] ? names(zone, z.cell, a, b, SIGHTS[zone], dir, fault, say, is) : is(zone, 'names', null)]] as const : [], ...process.env.ONLY === 'sooner' ? [['sooner', () => sooner(zone, z, a, b)]] as const : [], ...process.env.ONLY?.split(',').includes('lean') ? [['lean', () => lean(zone, z, a, b)]] as const : [], ...process.env.ONLY === 'crest' ? [['crest', () => crest(zone, z, a, b)]] as const : [], ...process.env.ONLY === 'landing' ? [['landing', async () => { await landing(zone, z, a, b); await landing(zone, z, b, a); }]] as const : [], ['on foot', () => onFoot(zone, z, a, b)], ['in the water', () => inWater(zone, z, a, b)], ['on a lift', () => onLift(zone, z, a, b)], ['later', async () => third(zone, z, a, b, await withCrates(zone, z, a, b))]] as const) if (!process.env.ONLY || process.env.ONLY.split(',').includes(what))
      try { await step(); } catch (e) { is(zone, what, false, `broke off: ${String(e).slice(0, 250)}`); }
    const s = await stats(); is(zone, 'the server believed every word', s.refused === 0, { refused: s.refused, leaps: s.leaps, people: s.people });
  }
} catch (e) { over = String(e).slice(0, 300); bad++; say('BROKE OFF', over); }
await usable();
if (mac) { const h = await mac.app.health(); is('app', 'no shader failed, no error, no lost card', h.good, h.says); await mac.app.end(); }
await Promise.race([c.close(), sleep(4000)]);
for (const s of starts) { const j = judge(s); is(s.zone, 'nobody is pale in the first 3 s', s.start.length >= 12 && j.every((x) => !x.line.includes('P') && Math.min(x.apart[0]!, x.apart[2]!) > 20), j); }
// ---- the film: a sheet per zone, with zone, place and time on each picture ----
for (const zone of new Set(films.map((f) => f.zone))) { const of = films.filter((f) => f.zone === zone); execFileSync('magick', ['montage', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', ...of.flatMap((f) => ['-label', f.text, f.file]), '-tile', '5x', '-geometry', '480x300+4+4', '-background', '#111', '-fill', '#eee', '-pointsize', '12', join(OUT!, `two-tabs-${zone}${fault && '-' + fault}.jpg`)]); }
console.log(`\n${rows.join('\n')}\n${bad ? `${bad} WRONG` : 'all right'}`);
// Another page in the same turn, to compare. A server only takes pages built from the same messages and movement rules as itself: THEN_SERVER.
if (process.env.THEN_PAGE) { const { status } = spawnSync(process.execPath, ['--no-warnings', ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, PAGE: process.env.THEN_PAGE, SERVER: process.env.THEN_SERVER ?? SERVER, OUT: process.env.THEN_OUT, THEN_PAGE: '', FLIGHT_TURN: String(process.pid) } }); if (status) bad++; }
process.exit(bad ? 1 : 0);

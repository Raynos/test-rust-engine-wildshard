// The first visit of somebody whose browser has never seen a shader of ours, on a phone: how long until one can fly? With the real
// engine, in the folders of a laid out release (`prepare.ts`). What a Mac makes in 0.2 s takes an iPhone 1 to 5 s, so a helper can be
// made as slow, and a phone may be locked on the way: then all its workers stand still, what was on the line never comes, and the
// graphics card forgets to answer.
//   PLAYWRIGHT=... [WEBKIT=...] node tools/pages/cold.ts <site> <data> chrome|safari [--slow=<ms a shader>] [--refused] [--sleep=<from second>,<seconds>] [--line=<Mbit/s>] [--also=<more of the address>] [--then=<seconds in flight>]
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { heldByParent, takeTurn } from '../flight/src/steps.ts';
import { temporary } from '../flight/src/temp.ts';
import { serve } from './line.ts';
import { noWayOut, stayInside } from '../flight/src/inside.ts';

const words = process.argv.slice(2), [site, data, engine] = words.filter((w) => !w.startsWith('--')), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const given = (name: string) => words.find((w) => w.startsWith(`--${name}`))?.split('=').slice(1).join('=');
if (!site || !data || !['chrome', 'safari'].includes(engine!)) throw new Error('Usage: cold.ts <site> <data> chrome|safari [--slow=<ms>] [--refused] [--sleep=<from>,<seconds>] [--line=<Mbit/s>] [--also=...]');
const slow = Number(given('slow') ?? 0), refused = given('refused') !== undefined, [from = 0, naps = 0] = (given('sleep') ?? '').split(',').map(Number), MOST = 20, UNTIL = 120;
const work = temporary('cold-'), safari = engine === 'safari', pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core'), own = join(work, 'site');
cpSync(site, own, { recursive: true });
const change = (name: string, how: (js: string) => string) => {
  const js = readFileSync(join(own, name), 'utf8'), next = how(js);
  if (next === js) throw new Error(`${name} isn't as this test knows it`);
  writeFileSync(join(own, name), next);
};
if (refused) change('isolate.js', (js) => js.replace('self.addEventListener("fetch", (e) => {\n', (all) => `${all}  if (/\\/maker\\.js/.test(e.request.url)) return;\n`));
// On the iPhone 13 the engine's own shaders took 0.4 s each and a zone's 1 to 5. What a helper has made the drawing card gets at once; else
// that one makes it, and its whole thread stands still meanwhile.
if (slow) {
  const time = `const zones = (text) => / = surface_\\w+\\(p, m, z\\)/.test(text), long = (own) => own ? ${slow} : 400, cold = new BroadcastChannel("cold");\n`;
  change('maker.js', (js) => time + js.replace('await make(await open(), data);', (all) => `await new Promise((r) => setTimeout(r, long(zones(data.what.fragment?.module ?? ""))));\n    ${all}\n    cold.postMessage("made");`));
  change('worker.js', (js) => `{ ${time}let made = 0, used = 0;
    cold.onmessage = ({ data }) => { if (data === "made") made++; };
    const P = GPUDevice.prototype, of = new WeakMap(), module = P.createShaderModule;
    P.createShaderModule = function (d) { const m = module.call(this, d); of.set(m, zones(String(d.code))); return m; };
    for (const kind of ["createRenderPipelineAsync", "createComputePipelineAsync"]) {
      const real = P[kind];
      P[kind] = async function (d) {
        d = { ...d };
        for (const stage of ["vertex", "fragment", "compute"]) if (d[stage]) d[stage] = { ...d[stage] };
        const own = !!of.get(d.fragment?.module);
        await new Promise((r) => setTimeout(r, 60));
        if (used < made) used++;
        else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, long(own));
        cold.postMessage({ own });
        return real.call(this, d);
      };
    } }\n${js}`);
}
// A worker that sleeps hears nothing and does nothing, and what its helper had just made is never told.
const nap = 'new BroadcastChannel("a phone is locked").onmessage = ({ data }) => { self.lockedAt = performance.now(); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, data); };\n';
if (naps) {
  for (const name of readdirSync(own).filter((n) => /^(worker|maker)\.js$/.test(n))) change(name, (js) => nap + js);
  change('maker.js', (js) => js.replace('  self.postMessage({ id: data.id, why });', '  if (self.lockedAt) return void (self.lockedAt = 0);\n  self.postMessage({ id: data.id, why });'));
}
const s = await serve(own, data, work);
s.line(Number(given('line') ?? 40), 30);
// `tools/flight/turn.ts` may have the turn for us.
const card = process.env.TURN ?? join(import.meta.dirname, '../../out/flight/running');
for (let said = ''; !heldByParent(card);) { const b = takeTurn(card, undefined, true); if (!b) break; if (b.other !== said) console.log(`waiting for ${said = b.other}`); await sleep(2000); }
const ctx = await pw[safari ? 'webkit' : 'chromium'].launchPersistentContext(mkdtempSync(join(work, 'profile-')), { headless: true, ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: safari ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1' : 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36',
  ...(safari ? { ...noWayOut(), ...(process.env.WEBKIT ? { executablePath: process.env.WEBKIT } : {}) } : { channel: 'chrome', args: ['--mute-audio', '--use-mock-keychain', '--password-store=basic', ...stayInside(), s.trust] }) });
let bad = 1;
try {
  await ctx.addInitScript(`{ const real = window.fetch; window.reports = []; window.fetch = (to, how) => String(to?.url ?? to).includes('workers.dev') ? (reports.push([new URL(String(to)).searchParams.get("kind"), Math.round(performance.now()), String(how?.body)]), Promise.reject(new Error('a test'))) : real.call(window, to, how);
    window.made = []; new BroadcastChannel("engine2-made").onmessage = ({ data }) => { if (data.kind || data.sent || data.helper_ms !== undefined) made.push(data); };
    window.zoned = [0, 0]; new BroadcastChannel("cold").onmessage = ({ data }) => { if (data.own !== undefined) zoned[Number(data.own)]++; };
    let hidden = false; window.lock = (on) => { hidden = on; document.dispatchEvent(new Event("visibilitychange")); };
    Object.defineProperty(document, "hidden", { get: () => hidden }); Object.defineProperty(document, "visibilityState", { get: () => hidden ? "hidden" : "visible" }); }`);
  const p = ctx.pages()[0] ?? await ctx.newPage(), said: string[] = [], ask = (what: string) => p.evaluate(what).catch(() => null);
  p.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) said.push(m.text().slice(0, 250)); });
  p.on('pageerror', (e: any) => said.push(`page: ${String(e).slice(0, 250)}`));
  let loads = 0;
  p.on('framenavigated', () => { loads++; });
  const fresh = 1 + Math.floor(Math.random() * 9998);
  await p.goto(`${s.url}?low=1&menu=1&fresh=${fresh}${given('also') ? `&${given('also')}` : ''}`, { waitUntil: 'commit' });
  const began = Date.now(), at = () => (Date.now() - began) / 1000, flies = 'window.engine2?.canFly?.() === true && ((now) => !!now && (now.ready || now.early))(window.loadingScreen?.progress?.())';
  let flew = 0, woke = 0, screen: string[] = [];
  const near = 'JSON.stringify([window.engine2?.canFly?.(), ((p) => p && { near: p.near, got: Math.round(p.got / 1e6), prepares: p.prepares, on: p.parts.filter((x) => x.state === "on").map((x) => x.name).join() })(window.loadingScreen?.progress?.())])';
  const text = 'document.querySelector("#loading")?.innerText.replace(/\\s+/g, " ").slice(0, 260)';
  for (let shown = 0; at() < UNTIL + from + naps; await sleep(100)) {
    if (naps && !woke && at() >= from) {
      if (await ask(flies)) throw new Error(`one could fly before second ${from}: lock it earlier`);
      s.forgets();
      await ask(`window.lock(true), new BroadcastChannel("a phone is locked").postMessage(${naps * 1000}), 0`);
      await sleep(naps * 1000);
      await ask('window.lock(false), 0');
      woke = at();
    }
    if (await ask(flies)) { flew = at(); break; }
    if (at() > shown) { screen.push(`${at().toFixed(0)} s: ${await ask(near)} ${await ask(text)}`); shown = at() + 5; }
  }
  const made = JSON.parse(await ask('JSON.stringify(made)') ?? '[]') as any[], pipes = made.filter((m) => m.kind), whys = [...new Set(made.map((m) => m.why).filter(Boolean))];
  const took = flew ? flew - woke : Infinity;
  bad = Number(took > MOST);
  console.log(`${bad ? 'RED  ' : 'GREEN'} ${engine}, fresh=${fresh}${slow ? `, ${slow} ms more a shader` : ''}${refused ? ', the helper refused' : ''}${naps ? `, locked from ${from} for ${naps} s` : ''}: ${flew ? `could fly ${took.toFixed(1)} s after ${woke ? 'it woke' : 'it began'}` : `no flight in ${at().toFixed(0)} s`}; ${pipes.length} shaders until then, ${await ask('zoned[1]')} of them of zones; ${loads} loads; maker.js asked for ${s.asked.filter((a) => /maker\.js/.test(a.name)).length} times${whys.length ? `; the helper: ${whys.join(', ')}` : ''}; reports ${await ask('JSON.stringify(reports.map((r) => r.slice(0, 2)))')}`);
  // In flight: how long no picture went to the card, and how it was between two shaders that the drawing card made itself.
  if (flew && given('then')) {
    await sleep(Number(given('then')) * 1000);
    const all = JSON.parse(await ask('JSON.stringify(made)') ?? '[]') as any[], sent = all.flatMap((m) => m.sent ?? []).sort((a, b) => a - b), own = all.filter((m) => m.why === 'no helper').map((m) => [m.at, m.at + m.own_ms]).sort((a, b) => a[0] - b[0]);
    const gaps = sent.slice(1).map((t, i) => t - sent[i]!), since = sent.at(-1)! - Number(given('then')) * 1000, late = own.filter(([from]) => from! > since);
    const between = late.slice(1).map(([from], i) => Math.round(from! - late[i]![1]!)), drew = late.slice(1).map(([from], i) => sent.filter((t) => t > late[i]![1]! && t < from!).length);
    const drawn = gaps.some((_, i) => sent[i]! > since) && drew.every((n) => n > 0);
    bad ||= Number(!drawn);
    console.log(`${drawn ? '     ' : 'RED  '} then ${given('then')} s in flight: longest without a picture ${Math.max(...gaps.filter((_, i) => sent[i]! > since))} ms; ${late.length} shaders without a helper, longest ${Math.round(Math.max(0, ...late.map(([a, b]) => b! - a!)))} ms, between two of them ${between.length ? `${Math.min(...between)} to ${Math.max(...between)} ms and at least ${Math.min(...drew)} pictures` : 'nothing'}; ${all.filter((m) => m.helper_ms !== undefined && !m.why).length} by a helper`);
  }
  // What came of the world's files more than once, as after a start anew.
  let twice = 0;
  for (const name of new Set(s.asked.map((a) => a.name).filter((n) => n.startsWith('data/')))) {
    let to = -1;
    for (const a of s.asked.filter((r) => r.name === name && r.end > r.start).sort((x, y) => x.start - y.start)) { twice += Math.max(0, Math.min(to, a.end) - a.start); to = Math.max(to, a.end); }
  }
  console.log(`      ${(s.asked.reduce((sum, a) => sum + a.sent, 0) / 1e6).toFixed(1)} MB came, ${(twice / 1e6).toFixed(2)} MB of the world twice`);
  const files = new Map<string, number[]>();
  for (const a of s.asked) { const f = files.get(a.name) ?? [(a.at - began) / 1000, 0, 0]; f[1] = Math.max(f[1]!, ((a.to ?? a.at) - began) / 1000); f[2]! += a.sent; files.set(a.name, f); }
  console.log(`      files, first asked for, last byte, MB: ${[...files].filter(([, f]) => f[2]! > 2e5).map(([n, f]) => `${n.replace('data/', '')} ${f[0]!.toFixed(1)}-${f[1]!.toFixed(1)} ${(f[2]! / 1e6).toFixed(1)}`).join(', ')}`);
  for (const line of screen) console.log(`      ${line}`);
  for (const line of new Set(said)) console.log(`      ! ${line}`);
  if (bad) console.log(`      ${await ask('window.loadingScreen?.report?.() ?? document.querySelector("#menu")?.innerText ?? ""')}`);
} finally { await ctx.close().catch(() => {}); s.close(); rmSync(work, { recursive: true, force: true, maxRetries: 3 }); }
process.exit(bad);

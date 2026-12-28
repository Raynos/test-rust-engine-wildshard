// What does each shader keep for itself outside the card's registers? The driver sets room aside for the largest one, times every thread
// that the card can run at once, in blocks of 8.4 MB, and never gives it back. So one hungry shader costs every visit up to 150 MB.
//
//   node tools/shaders/stack.ts <folder of .wgsl> [--json out.json] [--against stacks.json] [--keep <folder>] [--only <part of a name>]
//
// Of one zone in about a minute, without Rust: does a shader hold a table, or ask a row by a slot worked out while drawing (`ws_slot`)?
//   node tools/shaders/texts.ts <folder> <zone.wshard> && node tools/shaders/stack.ts <folder> --against tools/shaders/stacks.json
//
// Or the folder is what `DUMP=<folder> tools/nagaboth <zones>` writes: every text that the engine makes a module of. The first lines may
// give constants, `// NAME = 9`. Chrome turns each pipeline into Metal's language, as it does for a visit, with half floats where the card
// has them; Apple's compiler makes the program, and native/stack.m reads from its notes how many bytes a thread's stack has. All of that only
// compiles: nothing is drawn, so it needs no turn at the card, but this Mac's own card and system. `--keep` keeps the Metal texts.
// `--all` also lists the shaders without a stack.
//
// `--against` fails when a pipeline takes more than the file allows: `most` for all, `known` for those by name that took more before.
// Ends with 1 then, with 2 if it can't tell: a pipeline wasn't made, or the test shaders with a known stack came out otherwise.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { serve } from '../flight/src/serve.ts';
import { temporary } from '../flight/src/temp.ts';
import { pipelines, type Pipe } from './pipelines.ts';

const { values: o, positionals: [folder] } = parseArgs({ allowPositionals: true, options: { json: { type: 'string' }, against: { type: 'string' }, keep: { type: 'string' }, only: { type: 'string' }, all: { type: 'boolean' } } });
if (!folder) { console.error('Usage: stack.ts <folder of .wgsl> [--json out.json] [--against stacks.json] [--keep <folder>] [--only <part of a name>]'); process.exit(2); }

export interface Limits { most: number; known: Record<string, number> }
interface Row { name: string; stage: string; bytes: number; /** Of 32 bits each; the card has 128 for a thread. */ registers: number; code: number }

/** Two shaders whose arrays of 64 and of 256 numbers can't be in registers: 16 bytes and four for each number. */
const KNOWN = [64, 256].map((words) => ({ words, text: `struct V { @builtin(position) p: vec4f, @location(0) x: vec4f } @group(0) @binding(0) var<storage, read> n: array<u32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { return V(vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.5, 1.0), vec4f(f32(i))); }
@fragment fn fs(v: V) -> @location(0) vec4f { var a: array<f32, ${words}>; for (var i = 0u; i < ${words}u; i++) { a[i] = v.x.x * f32(i); } var s = 0.0;
  for (var i = 0u; i < 9u; i++) { let k = n[i + u32(abs(s))]; s += a[k % ${words}u]; a[(k + i) % ${words}u] = s; } return vec4f(s); }` }));

/** Metal's numbers for the formats that a pipeline is tried with. What a picture is made of plays no part in the stack. */
const METAL: Record<string, number> = { rgba16float: 115, r32float: 55, rg32float: 105, r32uint: 53, rgba32uint: 123, rg32uint: 103 };

const work = temporary('stack-'), texts = o.keep ?? join(work, 'metal'), page = join(work, 'page');
for (const d of [texts, page]) mkdirSync(d, { recursive: true });
writeFileSync(join(page, 'index.html'), '<!doctype html><title>stack</title>');
const program = join(work, 'stack'), made = spawnSync('clang', ['-O1', '-fobjc-arc', '-framework', 'Metal', '-framework', 'Foundation', '-framework', 'CoreFoundation', '-o', program, join(import.meta.dirname, 'native/stack.m')], { encoding: 'utf8' });
if (made.status !== 0) { console.error(`native/stack.m isn't built: ${made.stderr}`); process.exit(2); }
const reader = spawn(program, { stdio: ['pipe', 'pipe', 'inherit'] }), answers: ((line: string) => void)[] = [];
let rest = ''; reader.stdout.on('data', (d) => { const lines = (rest + d).split('\n'); rest = lines.pop()!; for (const l of lines) answers.shift()?.(l); });
const read = (line: string) => new Promise<string>((r) => { answers.push(r); reader.stdin.write(`${line}\n`); });

const site = await serve(page), chrome = await Chrome.start({ headed: false, width: 400, height: 300, flags: ['--enable-dawn-features=dump_shaders'] });
let metal: string[] = []; const failed: string[] = [], rows: Row[] = [];
chrome.cdp.on('Log.entryAdded', (p: any) => { const t = p.entry.text as string, at = t.indexOf('/* Dumped generated MSL */'); if (at >= 0) metal.push(t.slice(at)); });

async function weigh(p: Pipe): Promise<Row[]> {
  metal = [];
  const { code, given, kernel, vertex, fragment, colours, depth } = p;
  const wrong = await chrome.evaluate(`make(${JSON.stringify({ code, given, kernel, vertex, fragment, colours, depth })})`, 120_000) as string;
  if (wrong) throw new Error(wrong);
  const want = kernel ? 1 : fragment ? 2 : 1;
  for (let i = 0; i < 200 && metal.length < want; i++) await sleep(20);
  const of = (stage: string) => metal.find((t) => new RegExp(`^${stage}\\b`, 'm').test(t)), file = (stage: string) => { const t = of(stage); if (!t) return '-'; const f = join(texts, `${p.name.replace(/[^\w.-]+/g, '_')}.${stage}.metal`); writeFileSync(f, t); return f; };
  const files = kernel ? ['-', file('kernel')] : [file('vertex'), file('fragment')];
  if (files.filter((f) => f !== '-').length < want) throw new Error(`Chrome gave ${metal.length} Metal texts, not ${want}`);
  const said = await read(`${files.join(' ')} 1 ${depth ? 252 : 0} ${colours.map((c) => METAL[c]).join(',') || '-'}`), n = said.split(' ').map(Number);
  if (n.length !== 6 || n.some(Number.isNaN)) throw new Error(said);
  const both = kernel ? [['step', n[1]!, n[3]!, n[5]!]] : [['corners', n[0]!, n[2]!, n[4]!], ...(fragment ? [['pixels', n[1]!, n[3]!, n[5]!]] : [])];
  if (both.some(([, bytes]) => (bytes as number) < 0)) throw new Error('the compiler\'s notes have another form');
  return both.map(([stage, bytes, registers, size]) => ({ name: p.name, stage: stage as string, bytes: bytes as number, registers: registers as number, code: size as number }));
}

try {
  await chrome.send('Log.enable');
  await chrome.goto(site.url);
  const halves = await chrome.evaluate(`(async () => {
    const ad = await navigator.gpu.requestAdapter(), l = {}; for (const k in ad.limits) if (!/^(min|sub)/i.test(k) && typeof ad.limits[k] === 'number') l[k] = ad.limits[k];
    const d = await ad.requestDevice({ requiredFeatures: [...ad.features], requiredLimits: l });
    globalThis.make = async (p) => {
      d.pushErrorScope('validation');
      const module = d.createShaderModule({ code: p.code }), info = await module.getCompilationInfo(), bad = info.messages.find((m) => m.type === 'error');
      let said = bad ? bad.lineNum + ': ' + bad.message : '';
      const one = (entryPoint, more) => ({ module, entryPoint, constants: Object.fromEntries(Object.entries(p.given).filter(([k]) => p.code.includes('override ' + k))), ...more });
      if (!said) try {
        if (p.kernel) await d.createComputePipelineAsync({ layout: 'auto', compute: one(p.kernel) });
        else await d.createRenderPipelineAsync({ layout: 'auto', vertex: one(p.vertex), ...(p.fragment ? { fragment: one(p.fragment, { targets: p.colours.map((format) => ({ format })) }) } : {}), ...(p.depth ? { depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' } } : {}) });
      } catch (e) { said = String(e.message ?? e); }
      const e = await d.popErrorScope(); return said || (e ? e.message : '');
    };
    return ad.features.has('shader-f16'); })()`, 60_000) as boolean;

  // Can it see at all?
  for (const { words, text } of KNOWN) {
    const got = (await weigh(pipelines(`array of ${words}`, text)[0]!)).find((r) => r.stage === 'pixels')!.bytes;
    if (got !== 16 + 4 * words) { console.error(`BLIND: an array of ${words} numbers gave ${got} bytes, not ${16 + 4 * words}. Another system, another form of the notes?`); process.exitCode = 2; throw new Error('blind'); }
  }

  // Line for line what `gpu::wgsl::HALVES` does on a card with half floats.
  const half = (t: string) => (halves && t.includes('alias Half4 = vec4f;') ? `enable f16;\n${t.replace('alias Half4 = vec4f;', 'alias Half4 = vec4<f16>;')}` : t);
  const done = new Map<string, Row[]>();
  for (const f of readdirSync(folder).filter((f) => f.endsWith('.wgsl') && (!o.only || f.includes(o.only))).sort()) {
    const all = pipelines(basename(f, '.wgsl'), readFileSync(join(folder, f), 'utf8'));
    if (!all.length) failed.push(`${f}: no pipeline found in it`);
    for (const p of all) {
      p.code = half(p.code);
      const key = JSON.stringify([p.code, p.given, p.kernel, p.vertex, p.fragment]), known = done.get(key);
      try { const r = known?.map((k) => ({ ...k, name: p.name })) ?? await weigh(p); done.set(key, r); rows.push(...r); }
      catch (e) { failed.push(`${p.name}: ${String((e as Error).message).replace(/\s+/g, ' ').slice(0, 300)}`); }
    }
  }
} catch (e) { if (process.exitCode !== 2) { console.error('BROKE OFF', String(e).slice(0, 500)); process.exitCode = 2; } }
finally { await chrome.close(); site.close(); reader.stdin.end(); }

rows.sort((a, b) => b.bytes - a.bytes || b.registers - a.registers || a.name.localeCompare(b.name));
for (const r of rows.filter((r) => r.bytes || o.all)) console.log(`${String(r.bytes).padStart(6)} bytes a thread  ${String(r.registers).padStart(3)} registers  ${String(r.code).padStart(7)} of code  ${r.stage.padEnd(7)}  ${r.name}`);
console.log(`${rows.length} stages of ${new Set(rows.map((r) => r.name)).size} pipelines, ${rows.filter((r) => r.bytes).length} with a stack`);
if (o.json) writeFileSync(o.json, JSON.stringify(rows, null, 1));
for (const f of failed) console.log(`NOT MADE ${f}`);
if (failed.length) process.exitCode = 2;
if (o.against && !process.exitCode) {
  const limits = JSON.parse(readFileSync(o.against, 'utf8')) as Limits, over = rows.filter((r) => r.bytes > Math.max(limits.most, limits.known[`${r.name} ${r.stage}`] ?? 0));
  for (const r of over) console.log(`WRONG: ${r.name}, ${r.stage}: ${r.bytes} bytes a thread, and ${Math.max(limits.most, limits.known[`${r.name} ${r.stage}`] ?? 0)} are allowed`);
  if (over.length) process.exitCode = 1; else console.log(`all right: none above ${limits.most} bytes${Object.keys(limits.known).length ? ', but for those that are known' : ''}`);
}
process.exit();

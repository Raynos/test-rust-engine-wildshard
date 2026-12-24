#!/usr/bin/env node
// Builds the world of the honest run, where every zone is another one. See README.md.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';

const HELP = `honest: a world where every zone is another one

  node honest.ts make  --seeds 1-81 --out <folder> [--cook <program>] [--queue <script>] [--no-roads] [--again]
      Makes each zone, gives it its half of the roads and cooks it: <folder>/zones/gen-<seed>.wshard, and a .made.json
      with sizes and times. Zones that are there already are left alone. One at a time, four threads, at the
      lowest priority. --queue is a script that runs "script command args" once this Mac has room for it. Each
      zone waits there once, and the wait isn't counted.
  node honest.ts world --size 9 --out <folder> [--cook <program>] [--tables <program>] [--seeds 1-81] [--heavy x,z] [--name <name>]
      Every zone once in a grid of so many cells each way. --heavy puts the nine largest files round one cell.
      --tables is the program built with the page. It fails at a world that the page has no room for.
  node honest.ts world --size 7 --zones <folder> [--kinds 32] [--heavy x,z] [--name <name>]
      The same from every .wshard in a folder, such as those that vary makes. With --kinds only so many of them,
      used again and again until the grid is full: for finding what a number of kinds does.
  node honest.ts sum   --out <folder>
      What the zones took and weigh, and what more of them would.`;

const ROOT = resolve(import.meta.dirname, '../..'), { values: v, positionals: [command] } = parseArgs({ allowPositionals: true, options: { seeds: { type: 'string' }, out: { type: 'string' }, cook: { type: 'string' }, tables: { type: 'string' }, queue: { type: 'string' }, size: { type: 'string' }, heavy: { type: 'string' }, name: { type: 'string' }, zones: { type: 'string' }, kinds: { type: 'string' }, 'no-roads': { type: 'boolean' }, again: { type: 'boolean' } } });
const slugOf = (seed: number): string => `gen-${String(seed).padStart(5, '0')}`, sha = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16);
const seedsOf = (text: string): number[] => { const [a, b = a] = text.split('-').map(Number); if (!(a >= 1 && b >= a)) throw new Error('--seeds is a range such as 1-81'); return Array.from({ length: b - a + 1 }, (_, i) => a + i); };

export interface Record { seed: number; land: string; tier: string; triangles: number; shaders: number; materials: number; packBytes: number; packHash: string; roads: string; bytes: number; cook: string; ms: { build: number; roads: number; cook: number; cookCpu: number }; cookPeakMB: number; load: number; report: string[] }

/** Runs a program at the lowest priority. Gives its words, how long it took, and what `time -l` says of its processor time and memory. */
function run(program: string, args: string[]): Promise<{ text: string; code: number; ms: number; cpu: number; peakMB: number }> {
  const t0 = performance.now(), all = ['/usr/bin/time', '-l', 'nice', '-n', '20', program, ...args], [first, ...rest] = all;
  return new Promise((done) => execFile(first, rest, { maxBuffer: 1 << 28, env: { ...process.env, COOK_THREADS: '4' } }, (error, out, err) => {
    const [real = (performance.now() - t0) / 1000, user = 0, sys = 0] = /([\d.]+) real\s+([\d.]+) user\s+([\d.]+) sys/.exec(err)?.slice(1).map(Number) ?? [], peak = /(\d+)\s+maximum resident set size/.exec(err)?.[1];
    done({ text: out + err.replace(/\n\s+[\d.]+ real[\s\S]*$/, ''), code: error ? 1 : 0, ms: real * 1000, cpu: (user + sys) * 1000, peakMB: Number(peak ?? 0) / 1e6 });
  }));
}

async function make(out: string, cook: string): Promise<void> {
  const packs = join(out, 'packs'), zones = join(out, 'zones'), left = seedsOf(v.seeds ?? '1-81'), failed: string[] = []; for (const f of [packs, zones]) mkdirSync(f, { recursive: true });
  const cookHash = sha(cook);
  const one = async (seed: number): Promise<void> => {
    const slug = slugOf(seed), pack = join(packs, `${slug}.wspack`), ringed = join(zones, `${slug}.wspack`), shard = join(zones, `${slug}.wshard`), note = join(zones, `${slug}.made.json`);
    if (!v.again && existsSync(shard) && existsSync(note)) return;
    const say = (what: string, text: string): void => { failed.push(`${slug}: ${what}`); writeFileSync(join(zones, `${slug}.failed.txt`), text); console.log(`${slug}  FAILED: ${what}\n${text.trim().split('\n').slice(-6).join('\n')}`); };
    const made = await run(process.execPath, [join(import.meta.dirname, 'zonegen.ts'), '--seed', String(seed), '--out', packs]); if (made.code) return say('the generator', made.text);
    // The road tool leaves a pack it finds fault with under another name. A slit beside a road doesn't matter here, so it is used all the same, and noted.
    let roads = 'none', roadMs = 0; if (v['no-roads']) copyFileSync(pack, ringed);
    else { const r = await run(process.execPath, [join(ROOT, 'tools/world/world.ts'), 'ring', pack, ringed, '--anyway']); roadMs = r.ms; if (r.code) return say('its roads', r.text); const bad = /: (\d+) places where the ring/.exec(r.text)?.[1]; roads = bad ? `${bad} places don't fit` : 'fit'; }
    const c = await run(cook, [ringed, shard]); if (c.code) return say('the cook', c.text);
    const s = JSON.parse(readFileSync(join(packs, `${slug}.json`), 'utf8')) as { plan: { land: string; tier: string }; packTriangles: number; shaders: number };
    const record: Record = { seed, land: s.plan.land, tier: s.plan.tier, triangles: s.packTriangles, shaders: s.shaders, materials: 0, packBytes: statSync(ringed).size, packHash: sha(ringed), roads, bytes: statSync(shard).size, cook: cookHash, ms: { build: made.ms, roads: roadMs, cook: c.ms, cookCpu: c.cpu }, cookPeakMB: c.peakMB, load: loadavg()[0], report: c.text.trim().split('\n') };
    writeFileSync(`${note}.part`, JSON.stringify(record, null, 1)); renameSync(`${note}.part`, note); rmSync(join(zones, `${slug}.failed.txt`), { force: true });
    console.log(`${slug}  ${record.land.padEnd(9)} ${record.tier.padEnd(8)} ${(record.triangles / 1e6).toFixed(2)}M triangles, ${(record.bytes / 1e6).toFixed(1)} MB, cooked in ${(c.ms / 1000).toFixed(0)} s (${(c.cpu / 1000).toFixed(0)} s of processor, ${c.peakMB.toFixed(0)} MB), roads ${roads}`);
  };
  // With a queue, each zone is made by a process of its own that waits there first, so others get their turn between zones.
  const queued = (seed: number): Promise<void> => new Promise((done) => { const slug = slugOf(seed); if (!v.again && existsSync(join(zones, `${slug}.wshard`)) && existsSync(join(zones, `${slug}.made.json`))) return done(); execFile(resolve(v.queue!), [process.execPath, import.meta.filename, 'make', '--seeds', String(seed), '--out', out, '--cook', cook, ...(v.again ? ['--again'] : []), ...(v['no-roads'] ? ['--no-roads'] : [])], { maxBuffer: 1 << 28 }, (error, text, err) => { process.stdout.write(text + err); if (error) failed.push(slug); done(); }); });
  for (const seed of left) await (v.queue ? queued(seed) : one(seed)); if (failed.length) { console.log(`${failed.length} failed:\n  ${failed.join('\n  ')}`); process.exitCode = 1; }
}

const records = (out: string, seeds: number[]): Record[] => seeds.flatMap((s) => { const f = join(out, 'zones', `${slugOf(s)}.made.json`); return existsSync(f) ? [JSON.parse(readFileSync(f, 'utf8')) as Record] : []; });

async function world(out: string, cook: string): Promise<void> {
  const size = Number(v.size ?? 9), half = (size - 1) / 2, need = size * size; if (!Number.isInteger(half)) throw new Error('--size is odd');
  const folder = v.zones ? resolve(v.zones) : join(out, 'zones'), kinds = Number(v.kinds ?? need); if (!(kinds >= 1 && kinds <= need)) throw new Error(`--kinds is 1 to ${need}`);
  const all = v.zones ? readdirSync(folder).filter((f) => f.endsWith('.wshard')).sort().map((f) => ({ file: f, land: '', bytes: statSync(join(folder, f)).size })) : records(out, v.seeds ? seedsOf(v.seeds) : Array.from({ length: need * 2 }, (_, i) => i + 1)).map((r) => ({ file: `${slugOf(r.seed)}.wshard`, land: r.land, bytes: r.bytes }));
  if (all.length < kinds) throw new Error(`${kinds} zones are needed, and ${all.length} are there`);
  // Taken evenly from the whole list, and laid out so that the same source rarely lies next to itself.
  const list = Array.from({ length: kinds }, (_, i) => all[Math.floor((i * all.length) / kinds)]), gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a); let stride = Math.max(1, Math.round(kinds * 0.382)); while (gcd(stride, kinds) !== 1) stride++;
  const cells = new Array<number>(need).fill(-1), order = Array.from({ length: need }, (_, i) => (i * stride) % kinds);
  if (v.heavy) { const [x, z] = v.heavy.split(',').map(Number), nine = list.map((_, i) => i).sort((a, b) => list[b].bytes - list[a].bytes).slice(0, 9); nine.forEach((n, i) => { cells[(z + half + Math.floor(i / 3) - 1) * size + x + half + (i % 3) - 1] = n; }); for (const n of nine) order.splice(order.indexOf(n), 1); console.log(`round cell ${x}, ${z}: ${nine.map((n) => `${list[n].file} (${list[n].land ? `${list[n].land}, ` : ''}${(list[n].bytes / 1e6).toFixed(0)} MB)`).join(', ')}`); }
  for (let i = 0; i < need; i++) if (cells[i] < 0) cells[i] = order.shift()!;
  const name = v.name ?? `honest-${kinds}`, layout = join(folder, `${name}.json`);
  writeFileSync(layout, `${JSON.stringify({ seed: size, half, shards: list.map((r) => r.file), cells: cells.map((shard) => ({ shard })) })}\n`);
  const c = await run(cook, ['world', layout, join(folder, `${name}.wsworld`)]); console.log(c.text.trim()); console.log(`${name}: ${need} cells, ${kinds} kinds, ${(list.reduce((s, r) => s + r.bytes, 0) / 1e9).toFixed(2)} GB, made in ${(c.ms / 1000).toFixed(0)} s with ${c.peakMB.toFixed(0)} MB`); process.exitCode = c.code; if (c.code) return;
  const t = await run(resolve(v.tables ?? join(ROOT, 'target-gpu/release/tables')), [...list.map((r) => join(folder, r.file)), join(folder, `${name}.wsworld`)]); console.log(t.text.trim()); process.exitCode = t.code;
}

function sum(out: string): void {
  const all = records(out, Array.from({ length: 6561 }, (_, i) => i + 1)), mean = (list: Record[], f: (r: Record) => number): number => list.reduce((s, r) => s + f(r), 0) / list.length, one = (r: Record): number => (r.ms.build + r.ms.roads + r.ms.cook) / 1000;
  const row = (name: string, list: Record[]): string => `${name.padEnd(9)} ${String(list.length).padStart(4)}  ${(mean(list, (r) => r.bytes) / 1e6).toFixed(1).padStart(6)} MB (${(Math.max(...list.map((r) => r.bytes)) / 1e6).toFixed(0)} at most)  ${mean(list, one).toFixed(0).padStart(5)} s  ${(mean(list, (r) => r.ms.cookCpu) / 1000).toFixed(0).padStart(5)} s of processor  ${mean(list, (r) => r.cookPeakMB).toFixed(0).padStart(5)} MB`;
  for (const t of ['light', 'middling', 'heavy']) { const list = all.filter((r) => r.tier === t); if (list.length) console.log(row(t, list)); } console.log(row('all', all));
  for (const n of [81, 729, 6561]) console.log(`${String(n).padStart(5)} zones: ${((mean(all, (r) => r.bytes) * n) / 1e9).toFixed(1)} GB cooked, ${((mean(all, (r) => r.packBytes) * n) / 1e9).toFixed(1)} GB of packs, ${((mean(all, one) * n) / 3600).toFixed(1)} hours one at a time`);
}

const out = resolve(v.out ?? join(ROOT, 'out/honest')), cook = resolve(v.cook ?? join(ROOT, 'target-honest/release/cook'));
if (command === 'make') await make(out, cook); else if (command === 'world') await world(out, cook); else if (command === 'sum') sum(out); else { console.log(HELP); process.exitCode = 1; }

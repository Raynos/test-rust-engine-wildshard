#!/usr/bin/env node
// Makes zones that share nothing: `node zonegen.ts --seed 7 --out out/gen`.
import { fork } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { writePack } from '@engine2/sdk/pack';
import { reopen, faultsOf, runZone } from '@engine2/sdk/run';
import { generate, slugOf, type Stats } from './src/build.ts';
import { FEATURES, LANDS, TIERS, type Feature, type Land, type Level, type Plan, type Tier } from './src/plan.ts';

const HELP = `zonegen: makes zones that differ in everything

  node zonegen.ts --seed <n|a-b> --out <folder> [options]
      --preview [w]     a picture beside each pack, ${960} pixels wide or as given
      --from, --to      x,y,z: where the picture is taken from, and what it looks at
      --land <name>     ${LANDS.join(', ')}
      --size <tier>     ${TIERS.join(', ')}
      --set <a=1,b=2>   levels 0 to 2 of: ${Object.keys(FEATURES).join(', ')}
      --jobs <n>        zones at once for a range of seeds, 6 at most (4)
      --check           have the SDK's reader look for faults (slower)
      --many            allow more than 81 zones

Each zone is <folder>/gen-<seed>.wspack, with a .json of what is in it and how long it took.`;

const { values: v } = parseArgs({ options: { seed: { type: 'string' }, out: { type: 'string' }, preview: { type: 'string' }, land: { type: 'string' }, size: { type: 'string' }, set: { type: 'string' }, jobs: { type: 'string' }, check: { type: 'boolean' }, many: { type: 'boolean' }, help: { type: 'boolean' }, from: { type: 'string' }, to: { type: 'string' } } });
const forced = (): Partial<Plan> => {
  const f: Partial<Plan> = {}; if (v.land) { if (!LANDS.includes(v.land as Land)) throw new Error(`no such land: ${v.land}`); f.land = v.land as Land; } if (v.size) { if (!TIERS.includes(v.size as Tier)) throw new Error(`no such size: ${v.size}`); f.tier = v.size as Tier; }
  for (const part of v.set?.split(',') ?? []) { const [k, n] = part.split('='); if (!(k in FEATURES) || !['0', '1', '2'].includes(n)) throw new Error(`--set does not know ${part}`); f[k as Feature] = +n as Level; } return f;
};

export interface Made extends Stats { seed: number; file: string; bytes: number; hash: string; packTriangles: number; ms: { build: number; write: number; preview: number; cpu: number }; load: number; faults: string[] }
async function one(seed: number, out: string): Promise<Made> {
  const t0 = performance.now(), c0 = process.cpuUsage(), { zone, stats } = generate(seed, forced()), built = await runZone(zone), t1 = performance.now(), file = join(out, `${slugOf(seed)}.wspack`), { bytes, hash } = writePack(file, built.pack, built.data), t2 = performance.now(), c1 = process.cpuUsage(c0);
  const { countPack } = await import('@engine2/sdk/read'), made: Made = { ...stats(), seed, file, bytes, hash, packTriangles: countPack(built.pack).triangles, ms: { build: t1 - t0, write: t2 - t1, preview: 0, cpu: (c1.user + c1.system) / 1000 }, load: loadavg()[0], faults: v.check ? faultsOf(built) : [] };
  if (v.preview !== undefined) { const { preview } = await import('./src/preview.ts'), width = +v.preview || 960, site = stats(); for (const k of ['from', 'to'] as const) if (v[k]) site.view[k] = v[k].split(',').map(Number) as [number, number, number]; writeFileSync(file.replace('.wspack', '.png'), preview(reopen(built), site.materials, site.moodRow, site.view, { width, height: Math.round((width * 9) / 16) })); made.ms.preview = performance.now() - t2; }
  const { materials: _m, moodRow: _r, ...plain } = made; writeFileSync(file.replace('.wspack', '.json'), JSON.stringify(plain, null, 1)); return made;
}
const line = (m: Made): string => `${slugOf(m.seed)}  ${m.plan.land.padEnd(9)} ${m.plan.tier.padEnd(8)} ${m.palette.padEnd(8)} ${m.mood.padEnd(7)} ${(m.packTriangles / 1e6).toFixed(2)}M triangles, ${m.shaders} shaders, ${m.pictures} pictures, ${m.spaces} spaces, ${m.movers} movers, ${(m.bytes / 1e6).toFixed(1)} MB, ${(m.ms.build / 1000).toFixed(1)} s (${(m.ms.cpu / 1000).toFixed(1)} s of processor)${m.faults.length ? `\n  FAULTS ${m.faults.slice(0, 4).join('; ')}` : ''}`;

async function main(): Promise<void> {
  if (v.help || !v.seed || !v.out) { console.log(HELP); process.exitCode = v.help ? 0 : 1; return; }
  const out = resolve(v.out), [a, b = a] = v.seed.split('-').map(Number); if (!(a >= 1 && b >= a)) throw new Error('--seed is a whole number from 1, or a range such as 1-9'); if (b - a >= 81 && !v.many) throw new Error('more than 81 zones needs --many');
  mkdirSync(out, { recursive: true });
  if (a === b) { console.log(line(await one(a, out))); return; }
  // Each zone in a process of its own, so one that fails can't spoil another, and its memory is given back.
  const jobs = Math.min(6, Math.max(1, +(v.jobs ?? 4))), left = Array.from({ length: b - a + 1 }, (_, i) => a + i), failed: number[] = [], args = process.argv.slice(2), at = args.findIndex((x) => x.startsWith('--seed'));
  const next = async (): Promise<void> => { for (let seed = left.shift(); seed !== undefined; seed = left.shift()) { const mine = [...args]; if (mine[at].includes('=')) mine[at] = `--seed=${seed}`; else mine[at + 1] = String(seed); const code = await new Promise<number>((done) => fork(fileURLToPath(import.meta.url), mine, { stdio: 'inherit' }).once('exit', (c) => done(c ?? 1))); if (code) failed.push(seed); } };
  await Promise.all(Array.from({ length: jobs }, next)); if (failed.length) { console.log(`failed: ${failed.join(', ')}`); process.exitCode = 1; }
}
main().catch((e: Error) => { console.error(`zonegen: seed ${v.seed}: ${e.stack ?? e.message}`); process.exit(1); });

#!/usr/bin/env node
// Tells what fly.ts wrote down, one column a flight: node told.ts <folder of flights>...
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type Peak = Record<string, { low: number; high: number; first: number; last: number }>;
interface Flight {
  scenario: string; load: number[]; peak: Peak; memory: Record<string, number>; processes: Record<string, number | null>; errors: number; lost: number; error: string;
  frames: { fps: number; count?: number; skipped?: number; gpu_ms: { p50: number; p95: number }; cpu_ms: { p95: number } };
}
const part = (x: number | undefined): string => (x === undefined ? '-' : `${(x * 100).toFixed(0)}%`);
const num = (x: number | null | undefined, d = 0): string => (x === null || x === undefined ? '-' : x.toFixed(d));
const grown = (p: Peak, n: string): string => (p[n] ? String(p[n].last - p[n].first) : '-');

for (const folder of process.argv.slice(2)) {
  const file = join(folder, 'page.json');
  if (existsSync(file)) {
    const { ready, opened, page } = JSON.parse(readFileSync(file, 'utf8')), c = page.compile;
    console.log(`\n${folder}\n  ${ready} after ${opened.toFixed(0)} s; ${page.error || 'no error'}`);
    console.log(`  shaders on opening: ${c.started_ever} started, ${c.ready} ready, ${c.evicted_ever} thrown out, ${c.refused_ever} refused, ${c.failed_ever} failed`);
    for (const w of page.warnings) console.log(`  warning: ${w}`);
  }
  const list = readdirSync(folder).filter((f) => f.endsWith('.json') && f !== 'page.json').map((f) => JSON.parse(readFileSync(join(folder, f), 'utf8')) as Flight);
  if (!list.length) continue;
  const row = (name: string, of: (f: Flight) => string): void => console.log(`  ${name.padEnd(28)}${list.map((f) => of(f).padStart(14)).join('')}`);
  row('', (f) => f.scenario);
  row('late groups while flying', (f) => grown(f.peak, 'late'));
  row('  pixels off at worst', (f) => num(f.peak.late_px?.high, 1));
  row('left out; rows lost', (f) => `${num(f.peak.left_out?.high)}; ${num(f.peak.lists_full?.high)}`);
  row('detail, lowest', (f) => num(f.peak.detail?.low, 2));
  row('copies, lowest', (f) => num(f.peak.copy_detail_lowest?.low, 2));
  for (const k of ['pages', 'tiles', 'nodes', 'entries', 'finer', 'textures', 'view']) row(`full: ${k}`, (f) => part(f.peak[`full.${k}`]?.high));
  row('model rooms short', (f) => num(f.peak.model_rooms_short?.high));
  row('shaders ready', (f) => `${num(f.peak['compile.ready']?.low)}-${num(f.peak['compile.ready']?.high)}`);
  row('shaders late, more', (f) => grown(f.peak, 'compile.late'));
  row('shaders thrown out, all', (f) => num(f.peak['compile.evicted']?.high));
  row('wasm MB', (f) => num(f.peak.wasm.high / 1e6));
  row('pools MB', (f) => num(f.memory.pool_bytes / 1e6));
  row('macOS: graphics, page MB', (f) => `${num(f.processes.gpu)}, ${num(f.processes.page)}`);
  // `fps` counts every turn of the drawing worker, also those that drew nothing because the card was behind.
  row('drawn a second', (f) => (f.frames.count && f.frames.skipped !== undefined ? num(f.frames.fps * (1 - f.frames.skipped / f.frames.count)) : '-'));
  row('  skipped of all', (f) => (f.frames.count && f.frames.skipped !== undefined ? `${f.frames.skipped} of ${f.frames.count}` : '-'));
  row('graphics ms: middle, p95', (f) => `${num(f.frames.gpu_ms.p50, 1)}, ${num(f.frames.gpu_ms.p95, 1)}`);
  row('processor ms, p95', (f) => num(f.frames.cpu_ms.p95, 1));
  row('load of the Mac', (f) => num(f.load[0]));
  row('errors; device lost', (f) => `${f.errors}; ${f.lost}`);
  for (const f of list) if (f.error) console.log(`  ${f.scenario}: ${f.error}`);
}

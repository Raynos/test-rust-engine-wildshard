#!/usr/bin/env node
// The worlds for `flight kinds`: the same land in every one of them, made of 9, 32, 100 or 1,000 different zones.
//   node kinds.ts [--set light|heavy] [--kinds 9,32,100] [--size 33] [--out ../../out/honest/kinds] [--at-once 4]
// Each kind is a file of its own with its own shapes, shaders and pictures (see vary in README.md). A cell comes
// from the same source in every world, so that a world of more kinds differs in nothing but the sharing.
// `light` comes from five made-up zones, 16 MB each. `heavy` comes from one real zone, topped up until it asks the
// engine's tables for as much as the heaviest real zone. Beside each zone lie its .tables, as on the website.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

export const SOURCES = [1, 3, 5, 6, 7];
const mod = (a: number, n: number): number => ((a % n) + n) % n;
/** Which source lies in a cell. No two that touch at a side are the same. */
export const sourceAt = (x: number, z: number): number => mod(x + 2 * z, SOURCES.length);
export type Kind = 'light' | 'heavy';
export const worldOf = (kinds: number, set: Kind = 'light', size = 33): string => `${set === 'heavy' ? 'heavy' : 'kinds'}-${kinds}${size === 33 ? '' : `-in-${size}`}`;
export const fileOf = (kind: number, set: Kind = 'light'): string => set === 'heavy' ? `heavy-zone-${String(kind + 1).padStart(4, '0')}.wshard` : `kind-${SOURCES[kind % SOURCES.length]}-${String(Math.floor(kind / SOURCES.length) + 1).padStart(4, '0')}.wshard`;
/** The cells row by row, as numbers of kinds. Those along the flight, which goes north between two columns, get
 *  theirs first, so it meets as many as there are: from 100 kinds on another one in each cell. */
export function cellsOf(kinds: number, size: number, line = 0.5): number[] {
  if (kinds < SOURCES.length || kinds > size * size) throw new Error(`${kinds} kinds don't fit ${size} x ${size} cells`);
  const half = (size - 1) / 2, used = SOURCES.map(() => 0), many = SOURCES.map((_, s) => Math.ceil((kinds - s) / SOURCES.length)), out = new Array<number>(size * size);
  const off = (x: number, z: number): number => Math.hypot(Math.max(0, Math.abs(x - line) - 1.5), Math.max(0, Math.abs(z) - 6));
  const order = out.fill(-1).map((_, i) => ({ i, x: (i % size) - half, z: Math.floor(i / size) - half })).sort((a, b) => off(a.x, a.z) - off(b.x, b.z) || Math.hypot(a.x - line, a.z) - Math.hypot(b.x - line, b.z) || a.i - b.i);
  for (const { i, x, z } of order) { const s = sourceAt(x, z); out[i] = (used[s]++ % many[s]) * SOURCES.length + s; }
  const there = new Set(out).size;
  if (there !== kinds) throw new Error(`only ${there} of ${kinds} kinds have a cell in ${size} x ${size}`);
  return out;
}

async function main(): Promise<void> {
  const root = resolve(import.meta.dirname, '../..'), { values: v } = parseArgs({ options: { kinds: { type: 'string' }, size: { type: 'string' }, set: { type: 'string' }, tables: { type: 'string' }, out: { type: 'string' }, 'at-once': { type: 'string' } } });
  const set: Kind = v.set === 'heavy' ? 'heavy' : 'light', list = (v.kinds ?? (set === 'heavy' ? '9,32' : '9,32,100')).split(',').map(Number), size = Number(v.size ?? 33), out = resolve(v.out ?? join(root, 'out/honest/kinds')), most = Math.max(...list), bin = join(root, 'target-honest/release');
  const run = (program: string, args: string[]): Promise<string> => new Promise((done, fail) => execFile('/usr/bin/nice', ['-n', '20', program, ...args], { maxBuffer: 1 << 26, env: { ...process.env, RAYON_NUM_THREADS: '1' } }, (e, text, err) => (e ? fail(new Error(`${program} ${args.join(' ')}: ${err || e.message}`)) : done(text))));
  mkdirSync(out, { recursive: true });
  // Nalati has the largest maps of plants, Sky Reach the most materials and lamps.
  const base = join(out, 'heavy-base.wshard');
  if (set === 'heavy' && !existsSync(base)) await run(join(bin, 'vary'), ['heavy', join(root, 'out/play/nalati.wshard'), join(root, 'out/play/sky-reach.wshard'), base]);
  let next = 0, made = 0; const from = Date.now();
  await Promise.all(Array.from({ length: Math.min(4, Number(v['at-once'] ?? 4)) }, async () => {
    for (let k = next++; k < most; k = next++) {
      const file = join(out, fileOf(k, set)); if (existsSync(file)) continue;
      await run(join(bin, 'vary'), ['make', set === 'heavy' ? base : join(root, `out/honest/zones/gen-${String(SOURCES[k % SOURCES.length]).padStart(5, '0')}.wshard`), `${file}.part.wshard`, '--variant', String(set === 'heavy' ? k + 1 : Math.floor(k / SOURCES.length) + 1), '--level', '9']);
      renameSync(`${file}.part.wshard`, file); made++;
    }
  }));
  console.log(`${made} new zones in ${((Date.now() - from) / 1000).toFixed(0)} s`);
  // The page ignores tables that were made by other code than its own, so give the program built with the page.
  const tables = resolve(v.tables ?? join(root, 'target-gpu/release/tables')), since = Date.now();
  let fit = 0;
  next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => { for (let k = next++; k < most; k = next++) if ((await run(tables, [join(out, fileOf(k, set))])).includes('still fits')) fit++; }));
  console.log(`${most - fit} new tables, ${fit} still fit, in ${((Date.now() - since) / 1000).toFixed(0)} s`);
  for (const kinds of list) {
    const files = Array.from({ length: kinds }, (_, k) => fileOf(k, set)), name = worldOf(kinds, set, size), layout = join(out, `${name}.json`);
    writeFileSync(layout, `${JSON.stringify({ seed: size, half: (size - 1) / 2, shards: files, cells: cellsOf(kinds, size).map((shard) => ({ shard })) })}\n`);
    console.log((await run(join(bin, 'cook'), ['world', layout, join(out, `${name}.wsworld`)])).trim());
    // Its list of kinds. This stops at a world whose neighbours need more than the page has room for.
    console.log((await run(tables, [join(out, `${name}.wsworld`)])).trim());
    console.log(`${name}: ${size} x ${size} cells, ${(files.reduce((s, f) => s + statSync(join(out, f)).size, 0) / 1e9).toFixed(2)} GB`);
  }
}
if (import.meta.main) await main();

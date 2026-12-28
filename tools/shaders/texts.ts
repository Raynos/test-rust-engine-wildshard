// The zones' shaders as text, each group as the engine puts it together, for stack.ts: node tools/shaders/texts.ts <folder> <zone.wshard> ...
// No Rust and no card. High graphics; a group's cut-outs and what it shows from afar are left out: `DUMP=<folder> tools/nagaboth` has them.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import type { Compiled } from '../../packages/shader/src/compile.ts';
import { groupWgsl } from '../../packages/shader/src/check/engine.ts';
import { forGraphics } from '../../packages/sdk/src/graphics.ts';

/** The tables of a zone file by name: parts of their own in the old form, one bundle in the new one. docs/format.md. */
export function tablesOf(b: Buffer): Map<string, Buffer> {
  if (b.toString('latin1', 0, 6) !== 'WSHARD') throw new Error('not a zone file');
  const out = new Map<string, Buffer>();
  for (let at = 256; at < b.readUInt32LE(12); at += 48) {
    const tag = b.toString('latin1', at, at + 4), from = Number(b.readBigUInt64LE(at + 8)), part = b.subarray(from, from + b.readUInt32LE(at + 16));
    if (tag !== 'TABL') { if (b.readUInt16LE(at + 4) === 0) out.set(tag, part); continue; }
    const all = zstdDecompressSync(part), n = all.readUInt32LE(0);
    for (let i = 0, to = 4 + n * 12; i < n; i++) {
      const size = all.readUInt32LE(8 + i * 12) * all.readUInt32LE(12 + i * 12);
      out.set(all.toString('latin1', 4 + i * 12, 8 + i * 12), all.subarray(to, to + size)); to += Math.ceil(size / 4) * 4;
    }
  }
  return out;
}

const plain = (value: string): boolean => value.split(/[^A-Za-z0-9_.]+/).every((w) => !w || /^[0-9.]/.test(w) || /^(array|[fiu]32|vec[234][fiu]?)$/.test(w));
/** `tables` in crates/gpu/src/wgsl.rs: a table of plain numbers is a `const`. */
const constTables = (code: string): string => code.replace(/\blet (\w+ *(?::[^=;]*)?= *)(array<[^;]*);/g, (all, head: string, value: string) => (plain(value) ? `const ${head}${value};` : all));

export function textsOf(file: Buffer): { name: string; code: string }[] {
  const tables = tablesOf(file), groups = tables.get('SHDR'), functions = tables.get('SHFN'), text = tables.get('WGSL');
  if (!groups || !functions || !text) return [];
  return Array.from({ length: groups.length / 64 }, (_, i) => {
    const g = i * 64, from = groups.readUInt32LE(g + 16), first = groups.readUInt32LE(g + 24), wgsl = text.toString('utf8', from, from + groups.readUInt32LE(g + 20));
    const list = Array.from({ length: groups.readUInt16LE(g + 28) }, (_, k) => {
      const at = (first + k) * 64, name = functions.toString('latin1', at, at + 40).replace(/\0.*$/, '');
      return { module: { name, wgsl: k ? '' : wgsl, nodes: 0, textures: 0, maxOffset: functions.readUInt16LE(at + 50) & 1 }, info: { state: { alpha: 'opaque', side: 'front' } } } as unknown as Compiled;
    });
    return { name: list.map((s) => s.module.name).join('+'), code: constTables(forGraphics(groupWgsl(list), false)) };
  });
}

if (import.meta.main) {
  const [folder, ...files] = process.argv.slice(2);
  if (!folder || !files.length) { console.error('Usage: texts.ts <folder> <zone.wshard> ...'); process.exit(2); }
  mkdirSync(folder, { recursive: true });
  for (const f of files) {
    const zone = basename(f).replace(/\..*$/, ''), all = textsOf(readFileSync(f));
    for (const { name, code } of all) writeFileSync(join(folder, `${zone}-${name}`.slice(0, 120) + '.wgsl'), code);
    console.log(`${zone}: ${all.length} shaders`);
  }
}

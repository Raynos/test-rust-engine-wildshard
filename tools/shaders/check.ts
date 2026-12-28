// Has Chrome's own reader (Tint) compile every shader of finished zones, as the engine puts them together:
//
//   node tools/shaders/check.ts <zone.wshard | zone.wspack> ...
//
// naga, which the cook and the tests use, lets through what Chrome refuses, such as && beside || without brackets. A browser
// then draws nothing where that shader belongs. It needs Chrome (or CHROME=<its path>), but not the graphics card: the
// shaders are compiled on Chrome's software adapter, and nothing is drawn. Takes shards as the cook writes them; a zone file in the new form has its shard's text.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { readPack } from '../../packages/sdk/src/read.ts';
import { forGraphics } from '../../packages/sdk/src/graphics.ts';
import { Chrome, groupWgsl, SOFTWARE } from '../../packages/shader/src/check/index.ts';

interface Group { names: string[]; code: string }
type One = Parameters<typeof groupWgsl>[0][number];
const one = (name: string, wgsl: string, moves: boolean): One => ({ module: { name, wgsl, maxOffset: moves ? 1 : 0 }, info: { state: { alpha: 'opaque' } } }) as unknown as One;

/** The groups of a cooked shard: records SHDR (64 bytes: hash, text at, its length, first function, how many), SHFN (64: name, group, nodes, textures, flags) and the text itself. */
function ofShard(path: string): Group[] {
  const b = readFileSync(path);
  if (b.toString('latin1', 0, 6) !== 'WSHARD') throw new Error(`${path} is not a shard as the cook writes it`);
  const part = (tag: string): Buffer => {
    for (let at = 256; at < b.readUInt32LE(12); at += 48) if (b.toString('latin1', at, at + 4) === tag && b.readUInt16LE(at + 4) === 0) { const from = Number(b.readBigUInt64LE(at + 8)); return b.subarray(from, from + b.readUInt32LE(at + 16)); }
    throw new Error(`${path} has no ${tag}`);
  };
  const groups = part('SHDR'), functions = part('SHFN'), text = part('WGSL'), out: Group[] = [];
  for (let g = 0; g < groups.length; g += 64) {
    const from = groups.readUInt32LE(g + 16), first = groups.readUInt32LE(g + 24), wgsl = text.toString('utf8', from, from + groups.readUInt32LE(g + 20)), list: One[] = [];
    for (let f = first; f < first + groups.readUInt16LE(g + 28); f++) { const at = f * 64; list.push(one(functions.toString('latin1', at, at + 40).replace(/\0.*$/, ''), list.length ? '' : wgsl, (functions.readUInt16LE(at + 50) & 1) !== 0)); }
    out.push({ names: list.map((s) => s.module.name), code: groupWgsl(list) });
  }
  return out;
}
/** A pack isn't grouped yet, so each of its shaders is a group of its own. */
function ofPack(path: string): Group[] {
  return readPack(path).pack.shaders.map((s) => ({ names: [s.name], code: groupWgsl([one(s.name, s.wgsl, s.maxOffset > 0)]) }));
}

/** Runs in the page. */
async function compile(list: string[]): Promise<string[][]> {
  const gpu = (navigator as any).gpu, ad = await gpu.requestAdapter();
  if (!ad || !/swiftshader/i.test(`${ad.info?.architecture} ${ad.info?.description} ${ad.info?.device}`)) throw new Error(`not Chrome's software adapter: ${ad?.info?.architecture} ${ad?.info?.description}`);
  const dev = await ad.requestDevice(), out: string[][] = [];
  dev.addEventListener('uncapturederror', (e: Event) => e.preventDefault());
  for (const code of list) {
    const lines = code.split('\n'), info = await dev.createShaderModule({ code }).getCompilationInfo();
    out.push(info.messages.filter((m: any) => m.type === 'error').map((m: any) => `${m.message}\n      ${(lines[m.lineNum - 1] ?? '').trim().slice(0, 200)}`));
  }
  dev.destroy(); return out;
}

const files = process.argv.slice(2);
if (!files.length) throw new Error('Usage: check.ts <zone.wshard | zone.wspack> ...');
/** As the card gets them: in high graphics, and in low ones too where they do less there. */
const asDrawn = (g: Group): Group[] => {
  const [dear, cheap] = [false, true].map((low) => forGraphics(g.code, low));
  return dear === cheap ? [g] : [{ ...g, code: dear }, { names: g.names.map((n) => `${n} (low)`), code: cheap }];
};
const all = files.map((f) => ({ name: basename(f), groups: (f.endsWith('.wspack') ? ofPack(f) : ofShard(f)).flatMap(asDrawn) }));
if (all.every((z) => !z.groups.length)) { for (const { name } of all) console.log(`${name}: it has no shaders of its own`); process.exit(0); }
// Why it can't start is all that anybody needs of that: where in this program it failed helps nobody.
const chrome = await Chrome.start(SOFTWARE).catch((e: Error): never => { console.error(e.message); process.exit(3); });
let bad = 0;
try {
  for (const { name, groups } of all) {
    const said = await chrome.run(compile, groups.map((g) => g.code));
    const wrong = said.flatMap((errors, i) => errors.map((e) => `  ${groups[i].names.join(', ')}: ${e}`)); bad += wrong.length;
    console.log(`${name}: ${groups.length} groups of shaders, ${wrong.length ? `Chrome refuses:\n${wrong.join('\n')}` : 'Chrome takes them all'}`);
  }
} finally { await chrome.stop(); }
process.exitCode = bad ? 1 : 0;

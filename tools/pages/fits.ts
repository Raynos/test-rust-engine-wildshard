// Do the zone files in a folder belong to its world file? Every page server here asks this before it opens its door.
//
// The world file holds the sum of each zone. The page refuses a zone with another one and flies on: what lies near is
// missing, and from afar its coarse shape stands there for good. Tests that took pictures of such a folder have cost a
// night, so a server that is given one ends with an error that says which zone it is.
//
//   node tools/pages/fits.ts <shard files> [built page]     ends with 1 if a page would refuse a zone
import { existsSync, openSync, closeSync, readFileSync, readSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { asked, list, madeOf, plain } from './names.ts';

/** The 32 bytes from here on in a zone's file are the sum that the world file knows it by. */
const ROOT = 224;

/** Each zone that a world file names, with its sum. */
export function sums(sent: Buffer): Map<string, Buffer> {
  const file = sent.length > 4 && sent.readUInt32LE(0) === 0xfd2fb528 ? zstdDecompressSync(sent) : sent, found = new Map<string, Buffer>();
  if (file.toString('latin1', 0, 8) !== 'WSWORLD1') return found;
  for (let at = 128; at < file.readUInt32LE(12); at += 32) {
    if (file.toString('latin1', at, at + 4) !== 'SHRD') continue;
    const [stride, from, rows] = [4, 8, 12].map((n) => file.readUInt32LE(at + n)) as [number, number, number];
    for (let i = from; i < from + rows * stride; i += stride) found.set(file.toString('utf8', i + 40, i + 80).replace(/\0.*$/s, '').replace(/\.wshard$/, ''), file.subarray(i, i + 32));
  }
  return found;
}

/** The sum in a zone's own file, or nothing if that is no zone: tests lay out empty ones. */
function own(path: string): Buffer | null {
  const file = openSync(path, 'r'), head = Buffer.alloc(ROOT + 32);
  try { return readSync(file, head, 0, head.length, 0) === head.length && head.toString('latin1', 0, 6) === 'WSHARD' ? head.subarray(ROOT) : null; } finally { closeSync(file); }
}

/** What lies in the folder `lean` of a folder that is to go online: plainer files of some zones for low graphics, and a world file and
 *  kinds that know them. All have the names of what they stand in for. Nothing, if there is no such folder. The same for `phone`. */
export function leanOf(data: string, world = 'world', folder = 'lean'): string[] {
  const at = join(data, folder);
  if (!existsSync(at)) return [];
  const all = readdirSync(at), zones = all.filter((n) => n.endsWith('.wshard')), files = [`${world}.wsworld`, `${world}.kinds`, ...zones.flatMap((n) => [n, n.replace('.wshard', '.tables')])];
  // Ways know a zone's file by its sum, so with those of the whole zone nobody would live in the plainer one, and nothing would say so.
  if (existsSync(join(data, `${world}.ways`))) files.push(`${world}.ways`);
  const missing = files.filter((n) => !all.includes(n));
  if (!zones.length || missing.length) throw new Error(`${at} lacks ${missing.join(' ') || 'a zone'}: low graphics would get files that don't fit together`);
  // All other zones have to be the ones that everybody gets, and for `phone` the plainer ones where there are any: whoever takes `phone_` takes `lean_` next.
  const said = sums(readFileSync(join(at, `${world}.wsworld`)));
  for (const [zone, sum] of said) {
    const file = [at, ...(folder === 'phone' ? [join(data, 'lean')] : []), data].map((d) => join(d, `${zone}.wshard`)).find((f) => existsSync(f)), is = file ? own(file) : null;
    if (is && !is.equals(sum)) throw new Error(`${file} is ${is.toString('hex', 0, 4)}, and ${folder}/${world}.wsworld was made with ${sum.toString('hex', 0, 4)}`);
  }
  const strange = zones.filter((n) => !said.has(n.replace('.wshard', '')));
  if (strange.length) throw new Error(`${folder}/${world}.wsworld doesn't name ${strange.join(' ')}`);
  return [...files, ...zones.map((n) => n.replace('.wshard', '.floor')).filter((n) => all.includes(n))];
}
/** What a name can begin with that isn't for everybody, as in params.rs (`lean.test.ts` compares them): for phones and low
 *  graphics, and for phones that pack their shapes. */
export const VERSIONS = ['lean_', 'phone_'];
/** A zone's file as a world names it: that of a plainer version names its own files where there are any, and `phone_` the plainer ones after them, as
 *  `ON_A_PHONE_PACKED` in params.rs. */
export const fileOf = (data: string, world: string, zone: string): string => {
  const version = VERSIONS.find((v) => world.startsWith(v)), row = version === 'phone_' ? ['phone_', 'lean_'] : version ? [version] : [];
  return row.map((v) => join(data, `${v}${zone}.wshard`)).find((f) => existsSync(f)) ?? join(data, `${zone}.wshard`);
};

/** What a page would refuse. `made` is what it says of its names, `madeOf`. A zone that isn't there is another matter. */
export function misfits(data: string, made = ''): string[] {
  const all = readdirSync(data).filter((n) => n.endsWith('.wsworld')), says = made || list(data), today = all.filter((n) => n !== plain(n) && n === asked(says, plain(n)));
  // A working folder has plain names, and a server gives them today's.
  const worlds = today.length ? today : all.filter((n) => n === plain(n)), wrong: string[] = [];
  if (all.length && !worlds.length) return [`${data} has only ${all.join(', ')}, and this page asks for ${asked(says, 'world.wsworld')}`];
  for (const world of worlds) for (const [zone, sum] of sums(readFileSync(join(data, world)))) {
    const path = fileOf(data, world, zone), is = existsSync(path) ? own(path) : null;
    if (is && !is.equals(sum)) wrong.push(`${path.split('/').at(-1)} is ${is.toString('hex', 0, 4)}, and ${world} was made with ${sum.toString('hex', 0, 4)}`);
  }
  return wrong;
}

/** A number as it stands in the code: `crates/client/build.rs` puts the fingerprint there. */
export function inCode(n: bigint): Buffer {
  const bytes: number[] = [];
  for (let v = BigInt.asIntN(64, n); ; v >>= 7n) {
    const low = Number(v & 127n), last = (v >> 7n) === (low & 64 ? -1n : 0n);
    bytes.push(last ? low : low | 128);
    if (last) return Buffer.from(bytes);
  }
}

/** Whether a page takes the list of all kinds of zone that lies there: what is wrong, or nothing. One that it doesn't take it leaves
 *  aside without a word, and opens some zones later: weighed or timed so, it is another page. */
export function strangeKinds(page: string, data: string, world = 'world'): string {
  const mine = join(data, asked(madeOf(page) || list(data), `${world}.kinds`)), kinds = existsSync(mine) ? mine : join(data, `${world}.kinds`);
  if (!existsSync(kinds)) return `${kinds} isn't there`;
  const fits = readFileSync(join(page, 'client_bg.wasm')).includes(inCode(readFileSync(kinds).readBigUInt64LE(8)));
  return fits ? '' : `${kinds} was made by other code than the page in ${page}`;
}

/** The zones of a world whose tables aren't there. A page works those out itself, and until then it's another page to weigh or time. */
export function withoutTables(page: string, data: string): string[] {
  const all = readdirSync(data), made = madeOf(page) || list(data), own = (n: string) => existsSync(join(data, asked(made, `${n}.tables`))) || existsSync(join(data, `${n}.tables`));
  const of = all.filter((n) => n.endsWith('.wsworld')), mine = of.filter((n) => n !== plain(n) && n === asked(made, plain(n))), worlds = mine.length ? mine : of.filter((n) => n === plain(n));
  const zones = new Set(worlds.flatMap((w) => [...sums(readFileSync(join(data, w)))].map(([zone]) => zone)));
  return [...zones].filter((n) => existsSync(join(data, `${n}.wshard`)) && !own(n)).map((n) => `${n} has no tables for the page in ${page}`);
}

/** For a server, before it opens. */
export function mustFit(page: string, data: string): void {
  const wrong = misfits(data, madeOf(page));
  if (wrong.length) throw new Error(`the world and its zones don't belong together, and the page would refuse them:\n  ${wrong.join('\n  ')}`);
}

if (import.meta.main) {
  const [data, page] = process.argv.slice(2);
  if (!data) throw new Error('Usage: fits.ts <shard files> [built page]');
  const wrong = misfits(data, page && madeOf(page));
  for (const w of wrong) console.log(`WRONG ${w}`);
  console.log(wrong.length ? `${wrong.length} wrong` : 'all right: every zone here is the one that the world was made with');
  process.exitCode = wrong.length ? 1 : 0;
}

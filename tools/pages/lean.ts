// Would a phone get a zone that is too much for it? Asked of the folder that goes online, before anything is uploaded.
//
//   node tools/pages/lean.ts <out>/site <out>/data [world]     ends with 1 if so
//
// Such a zone has a plainer file for phones and low graphics, `lean_<zone>.wshard`, with tables of its own and a world file and kinds that know it
// (docs/low.md; `prepare.ts` takes them from the folder `lean`). The engine only takes them if the page's list of names has them, and without a
// word it takes the whole zone otherwise: a phone gets 143,020 parts of models where 90,112 have room, or ends. So here the names are looked
// up as a phone does it, `files_for`, `beside` and `zone` in crates/client/src/params.rs, and the check says no if
//   - a phone would be given the whole file of a zone that is too much for it, or of any that has a plainer one here,
//   - the plainer files don't belong together, or were made by other code than the page's,
//   - somebody lives in the world, but phones have no ways that were made for their own files: then nobody would live there for them,
//   - any file is empty, whoever asks for it.
// Too much is a zone that says `phones none` in the world's traits. One that takes too much of a loader's memory without a plainer file is
// refused by `tables check`.
import { existsSync, closeSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { inCode, misfits, sums } from './fits.ts';
import { list, madeOf } from './names.ts';

/** `LEAN` in params.rs: `lean.test.ts` compares the two. */
export const LEAN = 'lean_';

/** The zones whose traits say that no phone may choose them. */
export const unphoned = (traits: string): string[] => traits.split(/^zone /m).slice(1).filter((part) => /^phones none$/m.test(part)).map((part) => part.split('\n')[0]!.trim());

/** The file that a phone asks for, by a page's list of names: the plainer one if it is listed. */
export function onPhone(made: string, name: string, ending: string): string {
  const own = (stem: string) => made.split(' ').find((n) => n.startsWith(`${stem}-`) && n.endsWith(`.${ending}`) && !n.slice(stem.length + 1, -ending.length - 1).includes('-'));
  return own(LEAN + name) ?? own(name) ?? `${name}.${ending}`;
}
/** A zone's own file has no sum in its name. A phone takes the plainer one if its tables are listed. */
export const zoneOnPhone = (made: string, zone: string): string => `${onPhone(made, zone, 'tables').startsWith(LEAN) ? LEAN : ''}${zone}.wshard`;

/** The zones of a folder as `alone.ts` opens them. A plainer file is no zone of its own: it is opened under its zone's name, in the way of a phone. */
export function visited(files: string[], only: string[] = []): { zone: string; name: string; phone: boolean; query: string }[] {
  return files.filter((n) => n.endsWith('.wshard')).map((n) => n.slice(0, -'.wshard'.length)).sort().map((name) => {
    const phone = name.startsWith(LEAN), zone = phone ? name.slice(LEAN.length) : name;
    return { zone, name, phone, query: phone ? AS_PHONE : '' };
  }).filter((v) => !only.length || only.includes(v.zone) || only.includes(v.name));
}
/** Behind the address of a page: the files, the graphics and the pools of a phone, on any computer. */
export const AS_PHONE = '&low=1&pools=iphone';
/** What is wrong with the files that a page asked for while it stood in a zone as a phone. */
export function askedWrongly(asked: string[], zone: string): string[] {
  const wrong: string[] = [], whole = asked.filter((n) => n === `${zone}.wshard`).length;
  if (whole) wrong.push(`it asked ${whole} times for the whole ${zone}.wshard`);
  if (!asked.includes(`${LEAN}${zone}.wshard`)) wrong.push(`it never asked for ${LEAN}${zone}.wshard`);
  if (asked.some((n) => n.startsWith(`${zone}-`) && n.endsWith('.tables'))) wrong.push(`it asked for the tables of the whole ${zone}`);
  return wrong;
}

const plainly = (path: string): Buffer => { const b = readFileSync(path); return b.length > 4 && b.readUInt32LE(0) === 0xfd2fb528 ? zstdDecompressSync(b) : b; };
/** The sum by which a world knows a zone's file: 32 bytes from here on. */
function sumOf(path: string): Buffer { const to = Buffer.alloc(32), file = openSync(path, 'r'); readSync(file, to, 0, 32, 224); closeSync(file); return to; }

/** What is wrong with a page and its data for phones. */
export function wrongOnPhones(page: string, data: string, world = 'world'): { wrong: string[]; lean: string[] } {
  const wrong: string[] = [], all = readdirSync(data), full = (n: string) => all.includes(n) && statSync(join(data, n)).size > 0;
  for (const n of all) if (!full(n)) wrong.push(`${n} is empty`);
  const said = madeOf(page), made = said || list(data);
  if (!said) wrong.push(`the page in ${page} has no list of names, so a phone would take the whole file of every zone`);
  for (const n of made.split(' ').filter(Boolean)) if (!all.includes(n)) wrong.push(`${n} is in the page's list of names and isn't here`);

  // What everybody else gets says which zones there are, and which of them are too much.
  const usual = made.split(' ').find((n) => n.startsWith(`${world}-`) && n.endsWith('.wsworld')) ?? `${world}.wsworld`, traits = onPhone(made, world, 'traits');
  if (!full(usual) || !full(traits)) return { wrong: [...wrong, `${usual} or ${traits} is missing, so nobody can say which zones are too much for a phone`], lean: [] };
  const zones = [...sums(readFileSync(join(data, usual))).keys()], none = unphoned(readFileSync(join(data, traits), 'utf8'));
  if (!zones.length) wrong.push(`${usual} names no zones: tools/pages/lean.ts no longer understands it`);
  const lean = zones.filter((z) => none.includes(z) || all.includes(`${LEAN}${z}.wshard`));
  if (!lean.length) return { wrong, lean };

  const wasm = readFileSync(join(page, 'client_bg.wasm')), ofPage = (b: Buffer) => b.length >= 48 && wasm.includes(inCode(b.readBigUInt64LE(8)));
  const [worldFile, kindsFile] = ['wsworld', 'kinds'].map((e) => onPhone(made, world, e)) as [string, string];
  for (const n of [worldFile, kindsFile]) if (!n.startsWith(LEAN)) wrong.push(`a phone would get ${n}, which knows only the whole ${lean.join(' and ')}: the list of names has no ${LEAN}${world} of that kind`);
  const knows = full(worldFile) ? sums(readFileSync(join(data, worldFile))) : new Map<string, Buffer>(), kinds = full(kindsFile) ? plainly(join(data, kindsFile)) : Buffer.alloc(0);
  if (kinds.length && !ofPage(kinds)) wrong.push(`${kindsFile} was made by other code than this page's`);
  for (const z of lean) {
    const file = zoneOnPhone(made, z), tables = onPhone(made, z, 'tables');
    if (!file.startsWith(LEAN)) { wrong.push(`a phone would get the whole ${file}: the list of names has no tables of ${LEAN}${z}`); continue; }
    if (!all.includes(file)) wrong.push(`${file} is missing, and a phone asks for it`);
    if (!full(file) || !full(tables)) continue;
    const sum = sumOf(join(data, file)), own = plainly(join(data, tables));
    if (!knows.get(z)?.equals(sum)) wrong.push(`${file} isn't the one that ${worldFile} was made with, so a phone would refuse it`);
    if (!ofPage(own)) wrong.push(`${tables} was made by other code than this page's`);
    if (!own.subarray(16, 48).equals(sum)) wrong.push(`${tables} is of another file than ${file}`);
    if (kinds.length && !kinds.includes(sum)) wrong.push(`${kindsFile} is of another file than ${file}`);
  }
  // Ways know a zone's file by the first half of its sum. A world without any is one where nobody is meant to live.
  if (made.split(' ').some((n) => n.startsWith(`${world}-`) && n.endsWith('.ways'))) {
    const file = onPhone(made, world, 'ways'), ways = full(file) ? plainly(join(data, file)) : Buffer.alloc(0);
    if (!file.startsWith(LEAN)) wrong.push(`a phone would get ${file}, made for the whole ${lean.join(' and ')}, so nobody would live there: the list of names has no ${LEAN}${world} of that kind`);
    else if (ways.length) for (const [z, sum] of knows) if (!ways.includes(sum.subarray(0, 16))) wrong.push(`${file} has none for ${z} as phones get it, so nobody would live there`);
  }
  // The other zones are the same for everybody, so a phone's world has to know them as they are.
  return { wrong: [...wrong, ...(existsSync(join(data, worldFile)) ? misfits(data, made).filter((w) => !wrong.some((o) => o.startsWith(w.split(' ')[0]!))) : [])], lean };
}

if (import.meta.main) {
  const [page, data, world] = process.argv.slice(2);
  if (!page || !data) throw new Error('Usage: lean.ts <out>/site <out>/data [world]');
  const { wrong, lean } = wrongOnPhones(page, data, world);
  for (const w of wrong) console.log(`WRONG ${w}`);
  console.log(wrong.length ? `${wrong.length} wrong for phones` : `all right: no file is empty, and phones get ${lean.length ? `the plainer file of ${lean.join(' and ')}` : 'the same zones as everybody, none of which is too much for them'}`);
  process.exitCode = wrong.length ? 1 : 0;
}

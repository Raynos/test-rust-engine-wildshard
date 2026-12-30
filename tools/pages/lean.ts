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
//   - a zone's ground has a fine pattern in `world.grain` with its other file and none with the one for phones that pack.
// Too much is a zone that says `phones none` in the world's traits. One that takes too much of a loader's memory without a plainer file is
// refused by `tables check`.
import { existsSync, closeSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { VERSIONS, inCode, misfits, sums } from './fits.ts';
import { list, madeOf } from './names.ts';

/** `LEAN` in params.rs: `lean.test.ts` compares the two. */
export const LEAN = 'lean_';
/** Who takes which version of a zone, the best first, as in params.rs: `ON_A_PHONE` and its two neighbours. */
export const ROWS = { 'a phone': ['lean_', 'phone_'], 'a phone that packs its shapes': ['phone_', 'lean_'], 'a computer in low graphics': ['lean_'] };
/** Those of a row that a page has, `taking` in params.rs: the newer one only counts with a world file of its own. */
export const taken = (made: string, row: string[]): string[] => row.filter((v) => made.split(' ').some((n) => n.startsWith(v) && (v === LEAN || n.endsWith('.wsworld'))));
const versionOf = (name: string): string => VERSIONS.find((v) => name.startsWith(v)) ?? '';

/** The zones whose traits say that no phone may choose them. */
export const unphoned = (traits: string): string[] => traits.split(/^zone /m).slice(1).filter((part) => /^phones none$/m.test(part)).map((part) => part.split('\n')[0]!.trim());

/** The file that a phone asks for, by a page's list of names: the plainer one if it is listed. */
export function onPhone(made: string, name: string, ending: string, row = [LEAN]): string {
  const own = (stem: string) => made.split(' ').find((n) => n.startsWith(`${stem}-`) && n.endsWith(`.${ending}`) && !n.slice(stem.length + 1, -ending.length - 1).includes('-'));
  return row.map((v) => own(v + name)).find(Boolean) ?? own(name) ?? `${name}.${ending}`;
}
/** A zone's own file has no sum in its name. A phone takes the plainer one if its tables are listed. */
export const zoneOnPhone = (made: string, zone: string, row = [LEAN]): string => `${versionOf(onPhone(made, zone, 'tables', row))}${zone}.wshard`;

/** The zones of a folder as `alone.ts` opens them. A plainer file is no zone of its own: it is opened under its zone's name, in the way of a phone. */
export function visited(files: string[], only: string[] = []): { zone: string; name: string; phone: boolean; query: string }[] {
  return files.filter((n) => n.endsWith('.wshard')).map((n) => n.slice(0, -'.wshard'.length)).sort().map((name) => {
    const version = versionOf(name), phone = version !== '';
    return { zone: name.slice(version.length), name, phone, query: phone ? AS_PHONE : '' };
    // (a computer that stands in for a phone never takes a file of `phone_`, see `files_for` in params.rs: it would be one of a zone that nobody has)
  }).filter((v) => !v.name.startsWith('phone_')).filter((v) => !only.length || only.includes(v.zone) || only.includes(v.name));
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

/** The files of zones that have a tile in a `world.grain`, by their sums: crates/format/src/coder/grain.rs. */
function grained(file: Buffer): Set<string> {
  if (file.length < 16 || file.readUInt32LE(4) !== 1 || file.length < 16 + file.readUInt32LE(8) * 40) throw new Error('world.grain has another form than tools/pages/lean.ts knows');
  return new Set(Array.from({ length: file.readUInt32LE(8) }, (_, k) => file.toString('hex', 16 + 40 * k, 48 + 40 * k)));
}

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
  // The newer version, as whoever takes it looks it up: its world has to know the very files that go with it.
  for (const [who, row] of Object.entries(ROWS)) {
    const has = taken(made, row);
    if (!has.length || has[0] === LEAN) continue;
    const [world_, kinds_] = ['wsworld', 'kinds'].map((e) => onPhone(made, world, e, has)) as [string, string];
    if (versionOf(world_) !== versionOf(kinds_)) wrong.push(`${who} would get ${world_} with ${kinds_}, of another version`);
    if (!full(world_) || !full(kinds_)) { wrong.push(`${who} would ask for ${world_} and ${kinds_}, and one is missing`); continue; }
    const knows = sums(readFileSync(join(data, world_))), kinds = plainly(join(data, kinds_));
    if (!ofPage(kinds)) wrong.push(`${kinds_} was made by other code than this page's`);
    for (const z of zones) {
      const file = zoneOnPhone(made, z, has), tables = onPhone(made, z, 'tables', has);
      if (!versionOf(file) && lean.includes(z)) { wrong.push(`${who} would get the whole ${file}`); continue; }
      if (!full(file) || !full(tables)) { wrong.push(`${who} would ask for ${file} and ${tables}, and one is missing`); continue; }
      const sum = sumOf(join(data, file)), own = plainly(join(data, tables));
      if (!knows.get(z)?.equals(sum)) wrong.push(`${file} isn't the one that ${world_} was made with, so ${who} would refuse it`);
      if (!own.subarray(16, 48).equals(sum)) wrong.push(`${tables} is of another file than ${file}`);
      if (!kinds.includes(sum)) wrong.push(`${kinds_} is of another file than ${file}`);
    }
    // The pattern of a ground from close by goes by the file's sum. Without a row the ground is plain there, and nothing says so.
    const grain = onPhone(made, world, 'grain');
    if (full(grain)) {
      const rows = grained(plainly(join(data, grain))), told = (n: string) => full(n) && rows.has(sumOf(join(data, n)).toString('hex'));
      for (const z of zones) {
        const file = zoneOnPhone(made, z, has);
        if (versionOf(file) === has[0] && !told(file) && [LEAN, ''].some((v) => told(`${v}${z}.wshard`))) wrong.push(`${grain} has no row for ${file}, so the ground would have no pattern for ${who}`);
      }
    }
    if (!made.split(' ').some((n) => n.startsWith(`${world}-`) && n.endsWith('.ways'))) continue;
    const file = onPhone(made, world, 'ways', has), ways = full(file) ? plainly(join(data, file)) : Buffer.alloc(0);
    for (const [z, sum] of knows) if (!ways.includes(sum.subarray(0, 16))) wrong.push(`${file} has none for ${z} as ${who} gets it, so nobody would live there`);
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

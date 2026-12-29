// What the files of the world are called online, and how long old names stay. This is the one place for both.
//
// A page only goes with files that were made for it, and a browser keeps each of them for ten minutes without asking.
// So one name never stands for two different files: whoever comes back within these minutes would get the old one, and
// a tab that is still open would get a new one. That is true even where the form stays the same: from release 41 to 42
// 16 bytes of `world.ways` changed, and with 41's file nobody lives in Mossgate.
//
// So a name says what is in the file. One whose very bytes are online already keeps the name that it has there. Any other gets nine
// digits of its own sum: `world.kinds` in a working folder is `world-520917355.kinds` online. Whoever comes back only loads what
// has other bytes. Digits alone, since the page's worker of release 50 is still there at the first visit after it, and that one keeps no
// world file whose name has letters behind the hyphen: 11 MB would come twice. Up to release 50 all names ended in the release's number, and so all of them were loaded again with each one:
// 25 MB in low graphics, 3 of them new. Names of that kind, such as `village-50.floor`, stay for as long as their bytes do.
// Working folders, the people's server and all other tools know nothing of it: `prepare.ts` renames, and `online.ts` tells the page
// today's names in <meta name="made">. The page and its engine look there for each file.
// The zones themselves keep their names: a page of another release sees by their hash that they aren't its own.
//
// HOW LONG OLD NAMES STAY: for the one release after theirs, and no longer. Everything online has to fit into 1 GB.
// They are the very bytes that were online, never packed anew: `before.json` has their sums, and a release with one
// of them changed, missing or too many doesn't go up.
//
// For every release:
//   node tools/pages/names.ts note <the data that is online now> <its release> <its page's commit>
//   writes before.json, which always lists what is online now. The names of today's files follow from it.
//
//   node tools/pages/names.ts check <data that goes online> [its release]      ends with 1 if a name isn't right
//   node tools/pages/names.ts others <data>     what the release before had and this folder hasn't, or has with other bytes, one in each line
//   node tools/pages/names.ts list                                             the old names that may have to stay, one in each line
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The world's own files, then what goes with a zone. In the middle what a name has online: a release's number, or digits of the file's sum. */
const WORLD = /^([\w-]+?)(-(?:\d{2,3}|\d{9}))?\.(wsworld|kinds|traits|map|winds|water|carries|ways|grain|folk)$/, TABLES = /^([\w-]+?)(-(?:\d{2,3}|\d{9}))?\.(tables|floor|wslife|wslite|wsvoice)$/;
const parts = (name: string) => WORLD.exec(name) ?? TABLES.exec(name);
/** `world.kinds` for `world-520917355.kinds`, and any other name as it is. */
export function plain(name: string): string {
  const m = parts(name);
  return m ? `${m[1]}.${m[3]}` : name;
}
/** What stands behind a name online: "-520917355" or "-50", or nothing. */
const ending = (name: string) => parts(name)?.[2] ?? '';
const put = (name: string, end: string) => name.replace(/(?=\.\w+$)/, end);

const sum = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const files = (data: string) => readdirSync(data).filter((n) => parts(n)).sort();

/** The release before, as it was online: the sums of the world's files and tables under their names, and of each zone. */
export interface Before { release: number; page: string; files: Record<string, string>; zones: Record<string, string> }
/** `NAMES_BEFORE`: another list, for a page that goes to another place than the releases: tools/taking/lay.ts. */
const LIST = process.env.NAMES_BEFORE ?? join(import.meta.dirname, 'before.json');
export const BEFORE: Before = JSON.parse(readFileSync(LIST, 'utf8'));

/** Nine digits that a file's sum gives. */
export const digits = (sum: string) => String(parseInt(sum.slice(0, 12), 16) % 1e9).padStart(9, '0');
/** What a file with this sum is called online. */
export function called(name: string, sum: string, before = BEFORE): string {
  if (!parts(name)) return name;
  const bare = plain(name), there = Object.keys(before.files).find((n) => plain(n) === bare && before.files[n] === sum);
  return there ?? put(bare, `-${digits(sum)}`);
}

/** In a folder that goes online: today's names, one in each line. The files of the release before lie beside them. */
export const TODAY = 'names.txt';
/** What each of a folder's files is called online, by its plain name. In a working folder that follows from what is in them. */
export function today(data: string, before = BEFORE): Map<string, string> {
  const all = files(data), list = join(data, TODAY);
  if (existsSync(list)) return new Map(readFileSync(list, 'utf8').split('\n').filter(Boolean).map((n) => [plain(n), n]));
  if (all.every((n) => !ending(n))) return new Map(all.map((n) => [n, called(n, sum(join(data, n)), before)]));
  // Laid out by a release up to 50: the highest number is its own, 44.1 being "-441".
  const number = (n: string) => Number(ending(n).slice(1, 3)) + Number(ending(n).slice(3) || 0) / 10, most = Math.max(...all.map(number));
  return new Map(all.filter((n) => number(n) === most).map((n) => [plain(n), n]));
}
/** Whether a folder goes online, and not a working one with plain names. */
const goesOnline = (data: string) => existsSync(join(data, TODAY)) || files(data).some(ending);
/** Where today's file lies, by its plain name. In a folder that goes online it is never the one of the release before, even if today's is missing. */
export const lying = (data: string, name: string) => join(data, goesOnline(data) ? today(data).get(name) ?? (parts(name) ? put(name, '-missing') : name) : name);
/** Under which names a server gives out the files of a folder. In one that goes online each keeps its own. */
export function givenOut(data: string): (name: string) => string {
  const names = goesOnline(data) ? null : today(data);
  return (name) => names?.get(name) ?? name;
}

/** What a page says of its names in <meta name="made">: all of them with a space between, or up to release 50 what they all end in. A page
 *  that doesn't go online yet says nothing. */
export function madeOf(page: string): string {
  const html = join(page, 'page.html');
  return existsSync(html) ? /<meta name="made" content="([^"]*)">/.exec(readFileSync(html, 'utf8'))?.[1] ?? '' : '';
}
/** What a page asks for that says this. The same as `named` in the page's scripts and `Params::beside` in the engine. */
export function asked(made: string, name: string): string {
  if (!parts(name)) return name;
  if (made.startsWith('-')) return put(plain(name), made);
  return made.split(' ').find((n) => plain(n) === plain(name)) ?? name;
}
/** The same for a script in a page of today or of a release before: `(name)` with its plain name. */
export const ASKED = `((name) => { const made = document.querySelector("meta[name=made]")?.content ?? "", [, stem, end] = /^(.+)\\.(\\w+)$/.exec(name);
  if (made.startsWith("-")) return stem + made + "." + end;
  return made.split(" ").find((n) => n.startsWith(stem + "-") && n.endsWith("." + end) && !n.slice(stem.length + 1).includes("-")) ?? name; })`;
/** For `<meta name="made">`. */
export const list = (data: string) => [...today(data).values()].join(' ');

/** The list of what is online now. */
export function note(data: string, number: number, page: string): Before {
  const of = (names: string[]) => Object.fromEntries(names.map((n) => [n, sum(join(data, n))]));
  const own = goesOnline(data) ? [...today(data).values()].sort() : [];
  for (const end of ['wsworld', 'kinds', 'tables']) if (!own.some((n) => n.endsWith(`.${end}`))) throw new Error(`${data} has no ${end} with a name as it is online: is this the folder that is online?`);
  return { release: number, page, files: of(own), zones: of(readdirSync(data).filter((n) => n.endsWith('.wshard')).sort()) };
}

/** Which of the old files have to go up beside today's. The old page takes tables and floors only for the zone they were made
 *  for, so those of a zone that is another one now help nobody. Voices always stay: they come line by line during the whole visit, and
 *  an open tab asks for the next one whatever the zone has become. */
export function stay(data: string, before = BEFORE): string[] {
  const same = (n: string) => { const zone = plain(n).replace(/\.\w+$/, '.wshard'), now = join(data, zone); return existsSync(now) && sum(now) === before.zones[zone]; };
  const own = new Set(today(data, before).values());
  return Object.keys(before.files).filter((n) => !own.has(n) && (!TABLES.test(n) || n.endsWith('.wsvoice') || same(n)));
}

/** Puts the old files beside the new ones, out of the folder `old`. */
export function lay(old: string | undefined, data: string, before = BEFORE): string[] {
  const names = stay(data, before);
  if (names.length && !old) throw new Error(`release ${before.release}'s ${names.join(' ')} have to stay online: say in which folder they are`);
  for (const n of names) {
    if (!existsSync(join(old!, n))) throw new Error(`${old} has no ${n}, which release ${before.release}'s page asks for`);
    if (sum(join(old!, n)) !== before.files[n]) throw new Error(`${n} in ${old} isn't the one that was online with release ${before.release}`);
    copyFileSync(join(old!, n), join(data, n));
  }
  return names;
}

/** What the release before had and this folder hasn't, or has with other bytes: zones, and what was made for them. Its page works like
 *  itself only with all of it: without a zone's tables it works them out, and is lighter meanwhile. */
export const otherFiles = (data: string, before = BEFORE): string[] =>
  Object.entries({ ...before.zones, ...before.files }).filter(([n, was]) => !existsSync(join(data, n)) || sum(join(data, n)) !== was).map(([n]) => n);

/** After 44 comes 44.1 or 45, and after 44.1 comes 45. */
const follows = (number: number, before: number) => number === Math.floor(before) + 1 || number === Math.round(before * 10 + 1) / 10;
/** What is wrong with the names in a folder that goes online. `number` is its release, if somebody knows it. */
export function wrongNames(data: string, number?: number, before = BEFORE): string[] {
  const wrong: string[] = [], own = today(data, before), old = stay(data, before);
  if (number !== undefined && !follows(number, before.release)) wrong.push(`before.json lists release ${before.release}, and this is ${number}: it has to list the one before, whose old names stay for one release only`);
  if (!existsSync(join(data, TODAY))) wrong.push(`${TODAY} is missing, which says what today's files are called`);
  for (const [name, n] of own) {
    if (!existsSync(join(data, n))) { wrong.push(`${n} is missing, which this release's page asks for`); continue; }
    const right = called(name, sum(join(data, n)), before);
    if (n in before.files && n !== right) wrong.push(`${n} has other bytes under a name that is online already: it is ${right}`);
    else if (n !== right) wrong.push(`${n} has to be ${right}: ${right in before.files ? 'these bytes are online under that name, and nobody should load them again' : 'a name says what is in the file'}`);
  }
  // Every world file that the release before had, today's page asks for too.
  for (const n of new Set(['world.wsworld', 'world.kinds', 'world.traits', 'world.map', ...Object.keys(before.files).filter((n) => WORLD.test(n)).map(plain)])) if (!own.has(n)) wrong.push(`${n} has no name of today, and this release's page asks for it`);
  for (const n of old) {
    if (!existsSync(join(data, n))) wrong.push(`${n} is missing, which release ${before.release}'s page asks for`);
    else if (sum(join(data, n)) !== before.files[n]) wrong.push(`${n} isn't the one that was online with release ${before.release}`);
  }
  const known = new Set([...own.values(), ...old]);
  for (const n of files(data)) if (!known.has(n)) wrong.push(`${n} has an old name and helps nobody`);
  return wrong;
}

if (import.meta.main) {
  const [what, data, number, page] = process.argv.slice(2);
  if (what === 'list') { for (const n of Object.keys(BEFORE.files)) console.log(n); }
  else if (what === 'others' && data) { for (const n of otherFiles(data)) console.log(n); }
  else if (what === 'note' && data && Number(number) && page) {
    const list = note(data, Number(number), page);
    writeFileSync(LIST, JSON.stringify(list, null, 1) + '\n');
    console.log(`${LIST}: release ${number}, ${Object.keys(list.files).length} files, ${Object.keys(list.zones).length} zones`);
  } else if (what === 'check' && data) {
    const wrong = wrongNames(data, number === undefined ? undefined : Number(number)), old = stay(data), own = [...today(data).values()], kept = own.filter((n) => n in BEFORE.files);
    for (const w of wrong) console.log(`WRONG ${w}`);
    if (!wrong.length) console.log(`the names are right: ${kept.length} of today's ${own.length} files are release ${BEFORE.release}'s, and nobody loads them again; new are ${own.filter((n) => !(n in BEFORE.files)).join(' ') || 'none'}; of release ${BEFORE.release} ${old.length} more files stay${old.length ? `: ${old.join(' ')}` : ''}`);
    process.exitCode = wrong.length ? 1 : 0;
  } else throw new Error('Usage: names.ts note <data online now> <release> <page>, names.ts check <data> [release], names.ts others <data>, or names.ts list');
}

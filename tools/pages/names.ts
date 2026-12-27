// What the files of the world are called online, and how long old names stay. This is the one place for both.
//
// A page only goes with files that were made for it, and a browser keeps each of them for ten minutes without asking.
// So one name never stands for two different files: whoever comes back within these minutes would get the old one, and
// a tab that is still open would get a new one. That is true even where the form stays the same: from release 41 to 42
// 16 bytes of `world.ways` changed, and with 41's file nobody lives in Mossgate. So the names carry the release: `world.kinds` in a working folder is `world-44.kinds` online, and `village.tables` is `village-44.tables`.
// Working folders, the people's server and all other tools know nothing of it: `prepare.ts` renames, `online.ts` tells
// the page in <meta name="made">, and the page and its engine put that behind the names.
// The zones themselves keep their names: a page of another release sees by their hash that they aren't its own.
//
// HOW LONG OLD NAMES STAY: for the one release after theirs, and no longer. Everything online has to fit into 1 GB.
// They are the very bytes that were online, never packed anew: `before.json` has their sums, and a release with one
// of them changed, missing or too many doesn't go up.
//
// For every release:
//   1. node tools/pages/names.ts note <the data that is online now> <its release> <its page's commit>
//      writes before.json, which always lists what is online now. That is before the next step, because it looks for
//      the names of today.
//   2. If a single byte of one of these files is another one, MADE below gets the number of the new release. Only if
//      all are the same may it stay, and then there are no old names. The check compares them.
//
//   node tools/pages/names.ts check <data that goes online> <its release>      ends with 1 if an old name isn't right
//   node tools/pages/names.ts others <data>     what the release before had and this folder hasn't, or has with other bytes, one in each line
//   node tools/pages/names.ts list                                             the old names that may have to stay, one in each line
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The release that these very files first came with. A small release between two others, 44.1, is `-441` here: a dot would end the name. */
export const MADE = '-50';
/** The number of the release in such an ending: 44 in "-44", 44.1 in "-441". */
const numberOf = (made: string) => Number(made.slice(1, 3)) + Number(made.slice(3) || 0) / 10;
/** After 44 comes 44.1 or 45, and after 44.1 comes 45. */
const follows = (number: number, before: number) => number === Math.floor(before) + 1 || number === Math.round(before * 10 + 1) / 10;

/** The world's own files, then what goes with a zone. */
const WORLD = /^([\w-]+)\.(wsworld|kinds|traits|map|winds|water|carries|ways|folk)$/, TABLES = /^([\w-]+)\.(tables|floor|wslife|wsvoice)$/;
/** A name as it is online. One that is already stays, and so does any other file. */
export const named = (name: string, made = MADE) => (made && name.includes(`${made}.`) ? name : name.replace(WORLD, `$1${made}.$2`).replace(TABLES, `$1${made}.$2`));
/** Whether a folder goes online: its files have today's names, and those of the release before may lie beside them. */
const goesOnline = (data: string) => files(data).some((n) => release(n) === MADE);
/** Where today's file lies. In a folder that goes online it is never the one of the release before, even if today's is missing. */
export const lying = (data: string, name: string) => join(data, goesOnline(data) ? named(name) : name);
/** Under which names a server gives out the files of a folder. In one that goes online each keeps its own: `world.ways` there is an old one. */
export function givenOut(data: string): (name: string) => string {
  const online = goesOnline(data);
  return (name) => (online ? name : named(name));
}
/** What a page puts behind these names: one that is online already says so itself. */
export function madeOf(page: string): string {
  const html = join(page, 'page.html');
  return existsSync(html) ? /<meta name="made" content="([^"]*)">/.exec(readFileSync(html, 'utf8'))?.[1] ?? '' : MADE;
}

/** The release before, as it was online: the sums of the world's files and tables, and of each zone. */
export interface Before { release: number; page: string; made: string; files: Record<string, string>; zones: Record<string, string> }
const LIST = join(import.meta.dirname, 'before.json');
export const BEFORE: Before = JSON.parse(readFileSync(LIST, 'utf8'));

const sum = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const files = (data: string) => readdirSync(data).filter((n) => WORLD.test(n) || TABLES.test(n)).sort();
/** Of which release a name is: "-42", or nothing. */
const release = (name: string) => /(-\d+)\.\w+$/.exec(name)?.[1] ?? '';

/** The list of what is online now. */
export function note(data: string, number: number, page: string, made = MADE): Before {
  const of = (names: string[]) => Object.fromEntries(names.map((n) => [n, sum(join(data, n))]));
  const own = files(data).filter((n) => release(n) === made);
  for (const end of ['wsworld', 'kinds', 'tables']) if (!own.some((n) => n.endsWith(`.${end}`))) throw new Error(`${data} has no ${end} with the ending "${made}": is this the folder that is online?`);
  return { release: number, page, made, files: of(own), zones: of(readdirSync(data).filter((n) => n.endsWith('.wshard')).sort()) };
}

/** Which of the old files have to go up with these zones. Its page takes tables and floors only for the zone they were made
 *  for, so those of a zone that is another one now help nobody. If the names are still today's, nothing is old. */
export function stay(data: string, before = BEFORE, made = MADE): string[] {
  if (before.made === made) return [];
  const same = (n: string) => { const zone = n.slice(0, n.lastIndexOf(`${before.made}.`)) + '.wshard', now = join(data, zone); return existsSync(now) && sum(now) === before.zones[zone]; };
  return Object.keys(before.files).filter((n) => !TABLES.test(n) || same(n));
}

/** Puts the old files beside the new ones, out of the folder `old`. */
export function lay(old: string | undefined, data: string, before = BEFORE, made = MADE): string[] {
  const names = stay(data, before, made);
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

/** What is wrong with the names in a folder that goes online. `number` is its release, if somebody knows it. */
export function wrongNames(data: string, number?: number, before = BEFORE, made = MADE): string[] {
  const wrong: string[] = [], old = stay(data, before, made);
  if (number !== undefined && !follows(number, before.release)) wrong.push(`before.json lists release ${before.release}, and this is ${number}: it has to list the one before, whose old names stay for one release only`);
  if (before.made === made) for (const n of Object.keys(before.files)) {
    if (existsSync(join(data, n)) && sum(join(data, n)) !== before.files[n]) wrong.push(`${n} has other bytes under a name that is online already: raise MADE in tools/pages/names.ts`);
  }
  if (number !== undefined && made && number < numberOf(made)) wrong.push(`release ${number} with the names of release ${made.slice(1)}`);
  // Every world file that the release before had, today's page asks for too.
  const world = Object.keys(before.files).filter((n) => WORLD.test(n)).map((n) => n.replace(`${before.made}.`, '.'));
  for (const n of new Set(['world.wsworld', 'world.kinds', 'world.traits', 'world.map', ...world])) if (!existsSync(join(data, named(n, made)))) wrong.push(`${named(n, made)} is missing, which this release's page asks for`);
  for (const n of old) {
    if (!existsSync(join(data, n))) wrong.push(`${n} is missing, which release ${before.release}'s page asks for`);
    else if (sum(join(data, n)) !== before.files[n]) wrong.push(`${n} isn't the one that was online with release ${before.release}`);
  }
  for (const n of files(data)) if (release(n) !== made && !old.includes(n)) wrong.push(`${n} has an old name and helps nobody`);
  return wrong;
}

if (import.meta.main) {
  const [what, data, number, page, made] = process.argv.slice(2);
  if (what === 'list') { if (BEFORE.made !== MADE) for (const n of Object.keys(BEFORE.files)) console.log(n); }
  else if (what === 'others' && data) { for (const n of otherFiles(data)) console.log(n); }
  else if (what === 'note' && data && Number(number) && page) {
    const list = note(data, Number(number), page, made);
    writeFileSync(LIST, JSON.stringify(list, null, 1) + '\n');
    console.log(`${LIST}: release ${number}, ${Object.keys(list.files).length} files, ${Object.keys(list.zones).length} zones`);
  } else if (what === 'check' && data) {
    const wrong = wrongNames(data, number === undefined ? undefined : Number(number)), old = stay(data);
    for (const w of wrong) console.log(`WRONG ${w}`);
    if (!wrong.length) console.log(`the names are right: today's end in "${MADE}"; of release ${BEFORE.release} ${old.length} files stay${old.length ? `: ${old.join(' ')}` : ''}`);
    process.exitCode = wrong.length ? 1 : 0;
  } else throw new Error('Usage: names.ts note <data online now> <release> <page> [ending], names.ts check <data> [release], names.ts others <data>, or names.ts list');
}

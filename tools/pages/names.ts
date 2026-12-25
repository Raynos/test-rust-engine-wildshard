// What the files of the world are called online, and how long old names stay. This is the one place for both.
//
// A page only understands files that were made for it. When a release changes them so that the page before it would
// misread them, its files need names of their own: then a tab that is still open, and a page that a browser has kept,
// go on finding the files they know, and their own "there is a new version" stays true. So the names carry the
// release: `world.kinds` in a working folder is `world-43.kinds` online, and `village.tables` is `village-43.tables`.
// Working folders, the people's server and all other tools know nothing of it: `prepare.ts` renames, `online.ts` tells
// the page in <meta name="made">, and the page and its engine put that behind the names.
// The zones themselves keep their names: a page of another release sees by their hash that they aren't its own.
//
// HOW LONG OLD NAMES STAY: for the one release after theirs, and no longer. Everything online has to fit into 1 GB.
// They are the very bytes that were online, never packed anew: `before.json` has their sums, and a release with one
// of them changed, missing or too many doesn't go up.
//
// For a release that changes what the files hold:
//   1. node tools/pages/names.ts note <the data that is online now> <its release> <its page's commit>
//      writes before.json. That is before the next step, because it looks for the names of today.
//   2. MADE below gets the number of the new release.
// For one that doesn't: MADE stays, before.json becomes `null`, and the old names go.
//
//   node tools/pages/names.ts check <data that goes online> <its release>      ends with 1 if an old name isn't right
//   node tools/pages/names.ts list                                             the old names, one in each line
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The release whose pages first asked for these files. */
export const MADE = '-43';

/** The world's own files, then what goes with a zone. */
const WORLD = /^([\w-]+)\.(wsworld|kinds|winds|water|carries|ways)$/, TABLES = /^([\w-]+)\.tables$/;
/** A name as it is online. One that is already stays, and so does any other file. */
export const named = (name: string, made = MADE) => (made && name.includes(`${made}.`) ? name : name.replace(WORLD, `$1${made}.$2`).replace(TABLES, `$1${made}.tables`));
/** Where such a file lies: in a folder that goes online, or in a working folder. */
export const lying = (data: string, name: string) => (existsSync(join(data, named(name))) ? join(data, named(name)) : join(data, name));
/** What a page puts behind these names: one that is online already says so itself. */
export function madeOf(page: string): string {
  const html = join(page, 'page.html');
  return existsSync(html) ? /<meta name="made" content="([^"]*)">/.exec(readFileSync(html, 'utf8'))?.[1] ?? '' : MADE;
}

/** The release before, as it was online: the sums of the world's files and tables, and of each zone. */
export interface Before { release: number; page: string; made: string; files: Record<string, string>; zones: Record<string, string> }
const LIST = join(import.meta.dirname, 'before.json');
export const BEFORE: Before | null = existsSync(LIST) ? JSON.parse(readFileSync(LIST, 'utf8')) : null;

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

/** Which of the old files have to go up with these zones. Its page takes tables only for the zone they were made for, so
 *  those of a zone that is another one now help nobody. */
export function stay(data: string, before = BEFORE): string[] {
  if (!before) return [];
  const same = (n: string) => { const zone = n.slice(0, -`${before.made}.tables`.length) + '.wshard', now = join(data, zone); return existsSync(now) && sum(now) === before.zones[zone]; };
  return Object.keys(before.files).filter((n) => !TABLES.test(n) || same(n));
}

/** Puts the old files beside the new ones, out of the folder `old`. */
export function lay(old: string | undefined, data: string, before = BEFORE): string[] {
  const names = stay(data, before);
  if (names.length && !old) throw new Error(`release ${before!.release}'s ${names.join(' ')} have to stay online: say in which folder they are`);
  for (const n of names) {
    if (!existsSync(join(old!, n))) throw new Error(`${old} has no ${n}, which release ${before!.release}'s page asks for`);
    if (sum(join(old!, n)) !== before!.files[n]) throw new Error(`${n} in ${old} isn't the one that was online with release ${before!.release}`);
    copyFileSync(join(old!, n), join(data, n));
  }
  return names;
}

/** What is wrong with the names in a folder that goes online. `number` is its release, if somebody knows it. */
export function wrongNames(data: string, number?: number, before = BEFORE, made = MADE): string[] {
  const wrong: string[] = [], old = stay(data, before);
  if (before && before.made === made) wrong.push(`before.json is of files with today's own names, "${made}"`);
  if (before && number !== undefined && number !== before.release + 1) wrong.push(`the names of release ${before.release} stay for the one release after it, and this is ${number}`);
  if (number !== undefined && made && number < -Number(made)) wrong.push(`release ${number} with the names of release ${made.slice(1)}`);
  for (const n of ['world.wsworld', 'world.kinds']) if (!existsSync(join(data, named(n, made)))) wrong.push(`${named(n, made)} is missing, which this release's page asks for`);
  for (const n of old) {
    if (!existsSync(join(data, n))) wrong.push(`${n} is missing, which release ${before!.release}'s page asks for`);
    else if (sum(join(data, n)) !== before!.files[n]) wrong.push(`${n} isn't the one that was online with release ${before!.release}`);
  }
  for (const n of files(data)) if (release(n) !== made && !old.includes(n)) wrong.push(`${n} has an old name and helps nobody`);
  return wrong;
}

if (import.meta.main) {
  const [what, data, number, page, made] = process.argv.slice(2);
  if (what === 'list') for (const n of Object.keys(BEFORE?.files ?? {})) console.log(n);
  else if (what === 'note' && data && Number(number) && page) {
    const list = note(data, Number(number), page, made);
    writeFileSync(LIST, JSON.stringify(list, null, 1) + '\n');
    console.log(`${LIST}: release ${number}, ${Object.keys(list.files).length} files, ${Object.keys(list.zones).length} zones`);
  } else if (what === 'check' && data) {
    const wrong = wrongNames(data, number === undefined ? undefined : Number(number)), old = stay(data);
    for (const w of wrong) console.log(`WRONG ${w}`);
    if (!wrong.length) console.log(`the names are right: today's end in "${MADE}"; of release ${BEFORE?.release ?? 'before'} ${old.length} files stay${old.length ? `: ${old.join(' ')}` : ''}`);
    process.exitCode = wrong.length ? 1 : 0;
  } else throw new Error('Usage: names.ts note <data online now> <release> <page> [ending], names.ts check <data> [release], or names.ts list');
}

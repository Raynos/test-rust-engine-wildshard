// How many MB does this release have players load? Reckoned from the very files that go online, so it is the same each time.
//
//   node tools/pages/download.ts <site online now> <its data> <new site> <its data> [<where download.json goes>]
//
// computer, phone   everything that such a visitor loads who has seen all zones: the page, all zones, their tables and people, the heroes and the
//                   lists of the world. A phone gets the plainer files and the pictures of the floors; of a phone that packs its shapes and one
//                   that doesn't, the one that loads more counts. Without music and voices, which come
//                   while somebody listens. Of 52.1 it reckons 508.7 MB for a computer, 16 of them for people. Three visits in Chrome that
//                   never went near them had loaded 481.6 to 491.9 MB. Who stays in one place may load far less: a large zone comes in parts.
// total             all files that the release itself names, with music and voices. What only stays for open tabs of the release before isn't
//                   its own and doesn't count.
// How much comes until one can fly is another matter: it swings by 8 MB from visit to visit, and `waterfall.ts` watches the start.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { LEAN, ROWS } from './lean.ts';
import { madeOf, plain } from './names.ts';

export type File = { name: string; bytes: number };
export type Load = { computer: number; phone: number; total: number };
const ending = (name: string) => name.slice(name.lastIndexOf('.') + 1), MB = (bytes: number) => bytes / 1e6;

/** What a visitor loads. `files` are the release's own, `page` is the site as it goes over the line. */
export function load(files: File[], page: number): Load {
  const names = new Set(files.map((f) => plain(f.name))), sum = (take: (name: string, end: string) => boolean) => files.reduce((all, f) => all + (take(plain(f.name), ending(f.name)) ? f.bytes : 0), 0);
  const always = (end: string) => /^(music|names)/.test(end) ? false : !['m4a', 'wsvoice', 'wslife', 'wslite', 'floor', 'txt'].includes(end);
  const all = ROWS['a phone'], version = (name: string) => all.find((v) => name.startsWith(v)) ?? '';
  const computer = sum((name, end) => !version(name) && (always(end) || end === 'wslife'));
  // The plainer file takes the place of the whole one, whatever it is: zone, tables, lists of the world. Of several the first that is there, as in params.rs.
  const phone = (row: string[]) => sum((name, end) => {
    const v = version(name), first = row.find((w) => names.has(w + name.slice(v.length))) ?? '';
    return (always(end) || end === 'wslite' || end === 'floor') && v === first;
  });
  return { computer: MB(computer + page), phone: MB(Math.max(phone(all), phone(ROWS['a phone that packs its shapes'])) + page), total: MB(files.reduce((all, f) => all + f.bytes, 0) + page) };
}

/** The release's own files among all in its folder: what has a sum in its name has to be in the page's list. */
export function own(all: File[], made: string, there?: Set<string>): File[] {
  const list = new Set(made.split(/\s+/));
  return all.filter((f) => (!there || there.has(f.name)) && f.name !== 'site.tar.gz' && (plain(f.name) === f.name || list.has(f.name)));
}

/** The page as GitHub sends it: text packed, pictures as they are. */
function pageBytes(site: string): number {
  return readdirSync(site, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).reduce((all, f) => {
    const file = join(f.parentPath, f.name);
    return all + (/\.(js|css|html|wasm|json|txt|webmanifest|svg)$/.test(f.name) ? gzipSync(readFileSync(file)).length : statSync(file).size);
  }, 0);
}

export function of(site: string, data: string): Load {
  const made = madeOf(site), said = join(site, 'files.txt');
  if (!made) throw new Error(`${site} doesn't say what its files are called, so nobody knows what it loads`);
  // The page online lies beside the new one's files. It has a list of what was online with it.
  const there = existsSync(said) ? new Set(readFileSync(said, 'utf8').split('\n')) : undefined;
  const files = own(readdirSync(data).map((name) => ({ name, bytes: statSync(join(data, name)).size })), made, there), has = new Set(files.map((f) => f.name));
  const lacks = made.split(/\s+/).filter((name) => name && !has.has(name));
  if (lacks.length) throw new Error(`${data} lacks ${lacks.slice(0, 5).join(' ')}: the sum would be too small`);
  if (!files.some((f) => f.name.endsWith('.wshard'))) throw new Error(`${data} has no zone`);
  return load(files, pageBytes(site));
}

if (import.meta.main) {
  const [oldSite, oldData, site, data, out] = process.argv.slice(2);
  if (!oldSite || !oldData || !site || !data) throw new Error('Usage: download.ts <site online now> <its data> <new site> <its data> [<file for the numbers>]');
  const both = { old: of(oldSite, oldData), new: of(site, data) }, say = (l: Load) => `a computer ${l.computer.toFixed(1)} MB, a phone ${l.phone.toFixed(1)}, all files ${l.total.toFixed(1)}`;
  console.log(`online: ${say(both.old)}\nnew:    ${say(both.new)}`);
  if (out) writeFileSync(out, JSON.stringify(both));
}

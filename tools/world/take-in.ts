// Takes in what somebody outside has handed in, `wshard hand-in` made it: checks it again, cooks its pack anew, and lays each file where a
// world and a release look for it. Nothing out of it is run.
//
//   node tools/world/take-in.ts <zone-hand-in.tgz> [--out out] [--zones zones] [--head tools/world/world.head] [--cook <program>] [--check]
//
//   out/            the zone's pack, cooked zone and small files, who lives there, its hero, its own mounts and its music
//   zones/<slug>/   menu/, credits.txt and hand-in.json, which says what it was made of. The zone's source stays with its author
//   the head        a line for its hero and for each mount that it brings, in the last place, so that no other number changes
//
// `--check` writes nothing. If anything is wrong, nothing is written either. A later version of the same zone takes the place of the first; a zone whose
// source is here, and a hero or a mount of somebody else, are never written over. Then come `world.ts ring` and `layout`: see README.md.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fitsWorld } from '../../packages/sdk/src/fits-world.ts';
import { LIST, openHandIn, PICTURES, type HandIn } from '../../packages/sdk/src/hand-in.ts';
import { limits, warnings } from '../../packages/sdk/src/limits.ts';
import { checkPack, openPack } from '../../packages/sdk/src/read.ts';

const ROOT = resolve(import.meta.dirname, '../..');
export interface Places { out: string; zones: string; head: string; cook: string }
/** What there is to do: each file with where it goes, and the head of the world as it will be. */
export interface Taken { slug: string; files: Map<string, Uint8Array>; head: string; notes: string[] }

/** The head with a line for each of these, behind the others of its kind. Heroes come before mounts. */
export function named(head: string, heroes: readonly string[], mounts: readonly string[]): string {
  const lines = head.replace(/\n*$/, '').split('\n'), last = (kinds: string[]): number => lines.findLastIndex((l) => kinds.includes(l.split(' ')[0]!)) + 1 || lines.length;
  for (const h of heroes) if (!lines.includes(`hero ${h}`)) lines.splice(last(['hero']), 0, `hero ${h}`);
  for (const m of mounts) if (!lines.includes(`mount ${m}`)) lines.splice(last(['hero', 'mount']), 0, `mount ${m}`);
  return `${lines.join('\n')}\n`;
}

/** Checks and cooks a parcel, and says what goes where. It throws with all that is wrong, and writes only into a folder of its own that it takes away. */
export function takeIn(parcel: Uint8Array, places: Places): Taken {
  const { list, files } = openHandIn(parcel), { slug } = list, text = (ending: string): string => Buffer.from(files.get(`${slug}.${ending}`) ?? []).toString('utf8');
  const open = openPack(files.get(`${slug}.wspack`)!), traits = text('traits'), faults = checkPack(open);
  // The rest reads the pack as if it were whole.
  if (faults.length) throw new Error(`Its pack breaks the contract:\n${faults.join('\n')}`);
  if (open.pack.zone.slug !== slug) faults.push(`its pack is of the zone "${open.pack.zone.slug}", and it says that it is "${slug}"`);
  const sizes = [...files].map(([path, b]) => ({ path, bytes: b.byteLength })), fits = fitsWorld(open), notes = [...fits.notes, ...warnings(sizes, open)];
  faults.push(...limits(sizes, open, traits, 0, text('loose')), ...fits.faults);

  // What is here already belongs to somebody.
  const home = join(places.zones, slug), before = join(home, LIST), had = existsSync(before) ? new Set((JSON.parse(readFileSync(before, 'utf8')) as HandIn).files.map((f) => f.path)) : new Set<string>();
  if (existsSync(join(home, 'zone.ts'))) faults.push(`${home} has the source of a zone of this name: this one needs another slug`);
  const says = (what: RegExp): string[] => [...new Set([...traits.matchAll(what)].map((m) => m[1]!))], heroes = says(/^hero (\S+)/gm), mounts = says(/^mount (\S+) like /gm);
  const head = readFileSync(places.head, 'utf8'), known = new Set([...head.matchAll(/^(?:hero|mount) (\S+)$/gm)].map((m) => m[1]!));
  for (const n of [...heroes, ...mounts]) {
    const file = `${n}.wshero`;
    if (!files.has(file)) faults.push(`${file} is missing, and the zone says that it brings it`);
    else if (!had.has(file) && (known.has(n) || existsSync(join(places.out, file)))) faults.push(`there is a ${n} in the world already: theirs needs another name`);
  }
  for (const path of files.keys()) if (path.endsWith('.wshero') && ![...heroes, ...mounts].includes(path.slice(0, -'.wshero'.length))) faults.push(`${path} is in it, and the zone says nothing of it`);
  if (faults.length) throw new Error(faults.join('\n'));

  const work = mkdtempSync(join(tmpdir(), 'take-in-')), at = (name: string): string => join(work, name), to = new Map<string, Uint8Array>();
  const cook = (...given: string[]): void => {
    const run = spawnSync(places.cook, given, { cwd: work, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (run.status !== 0) throw new Error(`The cook refuses it (cook ${given[0]}): ${(run.stderr || run.stdout || String(run.error?.message)).trim()}`);
  };
  try {
    mkdirSync(at('cook'));
    for (const [path, b] of files) if (/^cook\/|\.(wspack|wslife|wslite)$/.test(path)) writeFileSync(at(path), b);
    cook(`${slug}.wspack`, 'new.wshard', ...list.cook.options);
    cook('check', 'new.wshard');
    const cooked = readFileSync(at('new.wshard')), theirs = files.get(`${slug}.wshard`)!;
    if (!Buffer.from(theirs).equals(cooked)) notes.push('this cook makes other bytes of the pack than its author\'s did. Ours count; look at the zone before it goes out');
    // Who lives there on phones is made from the others: a file that isn't would show somebody else.
    if (files.has(`${slug}.wslite`)) cook('lite', `${slug}.wslife`, `${slug}.wslite`, 'same');
    for (const [path, b] of files) {
      if (path.startsWith('cook/')) continue;
      const own = path === 'credits.txt' || (PICTURES as readonly string[]).includes(path);
      to.set(join(own ? home : places.out, path), path === `${slug}.wshard` ? cooked : b);
    }
  } finally { rmSync(work, { recursive: true, force: true }); }
  to.set(before, Buffer.from(`${JSON.stringify(list, null, 2)}\n`));
  return { slug, files: to, head: named(head, heroes, mounts), notes };
}

/** Writes all of it, and says so. */
export function layDown(taken: Taken, places: Places): string[] {
  const said: string[] = [];
  for (const [path, b] of taken.files) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, b); said.push(`${path}, ${b.byteLength.toLocaleString('en-US')} bytes`); }
  if (taken.head !== readFileSync(places.head, 'utf8')) { writeFileSync(places.head, taken.head); said.push(`${places.head}, with whom and what it brings`); }
  return said;
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  const words: string[] = [], given = new Map<string, string>();
  for (let i = 2; i < process.argv.length; i++) {
    const w = process.argv[i]!, name = w.slice(2);
    if (!w.startsWith('--')) words.push(w);
    else if (name === 'check') given.set(name, '');
    else if (['out', 'zones', 'head', 'cook'].includes(name) && process.argv[i + 1]) given.set(name, process.argv[++i]!);
    else throw new Error(`There is no ${w}, or it needs a value`);
  }
  if (words.length !== 1) throw new Error('Usage: take-in.ts <zone-hand-in.tgz> [--out out] [--zones zones] [--head tools/world/world.head] [--cook <program>] [--check]');
  const place = (name: string, usual: string): string => resolve(given.get(name) ?? join(ROOT, usual)), parcel = readFileSync(words[0]!);
  const places: Places = { out: place('out', 'out'), zones: place('zones', 'zones'), head: place('head', 'tools/world/world.head'), cook: place('cook', 'target-cook/release/cook') };
  try {
    const taken = takeIn(parcel, places);
    for (const n of taken.notes) console.log(`WARNING: ${n}`);
    if (given.has('check')) console.log(`${taken.slug} is good. Nothing was written (--check)`);
    else {
      console.log(`Took in ${taken.slug}, from a parcel of sha256 ${createHash('sha256').update(parcel).digest('hex').slice(0, 16)}:\n${layDown(taken, places).map((l) => `  ${l}`).join('\n')}`);
      console.log(`A person still has to read zones/${taken.slug}/credits.txt and look at the zone. Then give it its roads: node tools/world/world.ts ring out/${taken.slug}.wspack <with roads>/${taken.slug}.wspack --look out/${taken.slug}.wshard`);
    }
  } catch (e) { console.error(`It was not taken in, and nothing was written:\n${(e as Error).message.split('\n').map((l) => `  - ${l}`).join('\n')}`); process.exitCode = 1; }
}

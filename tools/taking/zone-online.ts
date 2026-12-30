// A zone that somebody handed in, from its parcel to the page, with one command:
//
//   ZONE_KEY=... node tools/taking/zone-online.ts mill-hand-in.tgz --world <data folder> --page <built page> --out <new folder> --at 3,-2 --to http://127.0.0.1:8300
//
// This is the trial run. It checks the parcel and cooks it (take.ts), puts the zone into a copy of the world (into-world.ts), lays the page out
// (lay.ts), and says what would change on the server. It asks the server what is online there, and changes nothing. Then somebody looks at it.
// The same line with `--go` behind it uploads just what the trial run laid out: the files first, and last of all the list that makes them the
// page. Nothing is cooked again, and if anything else has gone online since, it is refused.
// With `--go` at once, without a trial run before it, one line does all of it: the same trial run, and only if nothing is wrong the upload.
//
//   ZONE_KEY=... node tools/taking/zone-online.ts --back --to http://127.0.0.1:8300 [--go]        the list before is online again
//
// It knows no server by itself, and takes only one on this computer: shelf.ts is one.
//
//   --world DIR    the data folder to begin with, which stays as it is
//   --page DIR     the page of web/build.sh, without zones of others
//   --zones DIR    where the zones of others are that this world has already, as take.ts left them: their pictures and thanks have to stay
//   --at X,Z       the cell where a new zone goes; more of them behind blanks
//   --again        a newer version of a zone that is there
//   --no-roads     without its half of the roads, for a zone whose land doesn't fit them yet
//   --music DIR    where the music of the world's other zones lies, if the world's folder hasn't got it
//   --others NAMES the zones and heroes besides it that may change or go, with blanks between; `all` for all of them. Without it none may
//   --cook PATH, --tables PATH, --ways PATH    our programs, target-stream/release/ if not given
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, constants, copyFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { cellsOf, intoWorld, type WorldPrograms } from './into-world.ts';
import { filesOf, layOut } from './lay.ts';
import { idOf, readList, writeList, zonesOf, type List } from './list.ts';
import { plain } from '../pages/names.ts';
import { legible, programAt, say } from './run.ts';
import { back, lacks, online, send, targetOf, type Online, type Target } from './send.ts';
import { roadsAt, take, toRead } from './take.ts';
import { asTaken } from './taken.ts';

export interface Wish { parcel: string; world: string; page: string; out: string; zones?: string; at: string; again: boolean; others?: string; alone?: boolean; music?: string }
export interface Found { faults: string[]; notes: string[]; text?: string }

const sumOf = async (path: string): Promise<string> => { const h = createHash('sha256'); for await (const b of createReadStream(path)) h.update(b as Buffer); return h.digest('hex'); };
/** What a trial run was asked for. The parcel by its sum: a newer one may lie under the same name. */
const asked = (w: Wish, parcel: string): string => JSON.stringify([parcel, w.world, w.page, w.zones ?? '', w.at, w.again, w.others ?? '', !!w.alone, w.music ?? '']);

/** What is another one with each world and page. Of the world's only its being gone says something. */
const ANEW = /^(data\/(lean_|phone_)?world\.\w+|site\/((index|page)\.html|isolate\.js|credits\.txt))$/, NOTHING = /^data\/(names\.txt|begin\..*\.bin)$/, ENGINE = 'site/client_bg.wasm';
/** The zone or the hero that a file is there for, or nothing for one of the page's own. */
const whose = (path: string): string | undefined => (path.startsWith('data/') ? basename(path).split('.')[0]!.replace(/^(lean_|phone_|music-)/, '') : /^site\/menu\/(?:above-)?(.+?)(?:-wide)?\.webp$/.exec(path)?.[1]);
/** Today's files of a list, by the names that they have in a working folder. */
const plainly = (list: List): Map<string, string> => new Map(Object.entries(list.files).flatMap(([name, f]) => { const p = `${dirname(name)}/${plain(basename(name))}`; return f.old || NOTHING.test(p) ? [] : [[p, f.sha256] as const]; }));
const some = (all: readonly string[]): string => `${all.slice(0, 8).join(', ')}${all.length > 8 ? ` and ${all.length - 8} more` : ''}`;

/** What the new list changes, in sentences. `faults`: something of others would be gone, or another one. With an older world folder or page that
 *  happens without a word: their people, voices, music or pictures would be those of last week. `may`: whose things may change besides the zone's own. */
export function changes(list: List, before: List | null, may: readonly string[] = []): { faults: string[]; notes: string[] } {
  if (!before) return { faults: [], notes: ['Nothing is online on this server yet.'] };
  const [then, now] = [zonesOf(before), zonesOf(list)], gone = [...then.keys()].filter((z) => !now.has(z)), other = [...now].filter(([z, sum]) => z !== list.zone && then.has(z) && then.get(z) !== sum).map(([z]) => z), more = [...now.keys()].filter((z) => z !== list.zone && !then.has(z));
  const [was, is] = [plainly(before), plainly(list)], free = (path: string): boolean => { const z = whose(path); return z !== undefined && (z === list.zone || may.includes(z) || may.includes('all')); };
  const engine = was.get(ENGINE) !== is.get(ENGINE), theirs = [...was].filter(([p]) => !free(p) && !gone.includes(whose(p) ?? ''));
  const lost = theirs.flatMap(([p]) => (is.has(p) || whose(p) === undefined ? [] : [p])), changed = theirs.flatMap(([p, sum]) => (is.has(p) && is.get(p) !== sum && !ANEW.test(p) ? [p] : []));
  // Its tables go with an engine, so another engine has other ones for every zone.
  const odd = changed.filter((p) => whose(p) !== undefined && !(engine && p.endsWith('.tables'))), page = theirs.flatMap(([p, sum]) => (whose(p) === undefined && is.get(p) !== sum && !ANEW.test(p) ? [p] : []));
  const names = [...new Set([...lost, ...odd].flatMap((p) => whose(p) ?? []))].join(' '), fix = `Begin with the world and the page that are online${names ? `, or say that it is meant: --others "${names}"` : ''}.`;
  return {
    faults: [...(gone.length ? [`${gone.join(' and ')} ${gone.length > 1 ? 'are' : 'is'} online, and this world hasn't got ${gone.length > 1 ? 'them' : 'it'}. Begin with the world that is online.`] : []), ...(lost.length ? [`Online now, and gone with this: ${some(lost)}. ${fix}`] : []), ...(odd.length ? [`Not the new zone's, and other ones than online now: ${some(odd)}. ${fix}`] : [])],
    notes: [then.has(list.zone) ? `${list.zone} is online already and would be replaced.` : `${list.zone} would be new.`, ...(other.length ? [`Besides it ${other.join(' and ')} would get another file.`] : []), ...(more.length ? [`Besides it ${more.join(' and ')} would be new.`] : []),
      ...(page.length ? [`The page is another one than online now${engine ? ', with another engine' : ''}: ${some(page)}. Is it the newer one?`] : [])],
  };
}

/** The zones of a world folder that have music by their own traits, and no file of it there. `tools/music` makes it and git never holds it, so a
 *  world folder easily lies there without. The page would find that out too, after minutes of cooking. */
export function mute(world: string): string[] {
  return readdirSync(world).filter((n) => n.endsWith('.traits') && /^music /m.test(readFileSync(join(world, n), 'utf8'))).map((n) => `music-${n === 'world.traits' ? 'roads' : n.slice(0, -7)}.m4a`).filter((n) => !existsSync(join(world, n))).sort();
}

/** The trial run: a folder with all that would go online, or what is wrong and no folder. `before`: what is online now. */
export async function trial(w: Wish, programs: WorldPrograms, before: Online | null): Promise<Found> {
  if (existsSync(w.out)) return { faults: [`${w.out} is there already. Name a new folder.`], notes: [] };
  const silent = existsSync(w.world) ? mute(w.world) : [];
  const nowhere = silent.filter((n) => !w.music || !existsSync(join(w.music, n)));
  if (nowhere.length) return { faults: [`${w.world} isn't whole: it lacks ${nowhere.join(', ')}. --music names the folder that has them, such as the last release's.`], notes: [] };
  mkdirSync(w.out, { recursive: true });
  const notes: string[] = [], others = w.zones ? readdirSync(w.zones).filter((z) => existsSync(join(w.zones!, z, 'taken.json'))).sort() : []; let whole = false;
  const no = (faults: string[]): Found => ({ faults, notes });
  try {
    const taken = await take(w.parcel, join(w.out, 'taken'), w.world, programs, w.again); notes.push(...taken.notes);
    if (!taken.folder) return no(taken.faults);
    const own = asTaken(taken.folder); if (!own.taken) return no(own.faults);
    const { slug, parcel, files } = own.taken;
    // `--again` is only a word on the line. Nothing in a parcel says who sent it.
    if (w.again) {
      const was = others.includes(slug) ? asTaken(join(w.zones!, slug)) : undefined, thanks = was?.taken && existsSync(join(w.zones!, slug, 'credits.txt')) ? readFileSync(join(w.zones!, slug, 'credits.txt'), 'utf8').trim().slice(0, 300) : '';
      notes.push(`Is this from whoever made ${slug}? No program knows that. ${was?.taken ? `Taken last was the parcel ${was.taken.parcel.slice(0, 12)}${thanks ? `, with these thanks:\n${thanks}` : ''}` : 'Which parcel was taken last isn\'t known here: --zones names the folder that would say it'}`);
    }
    const world = join(w.out, 'world'), into = intoWorld(taken.folder, w.world, world, cellsOf(w.at), programs, w.page); notes.push(...into.notes);
    if (into.faults.length) return no(into.faults);
    for (const n of silent) if (!existsSync(join(world, n))) copyFileSync(join(w.music!, n), join(world, n), constants.COPYFILE_FICLONE);
    const laid = layOut(w.page, world, [...others.filter((z) => z !== slug).map((z) => join(w.zones!, z)), taken.folder], w.out); notes.push(...laid.notes);
    if (laid.faults.length) return no(laid.faults);
    const text = writeList(slug, parcel, filesOf(w.out), before), said = changes(readList(text), before?.list ?? null, [...files.flatMap((f) => /^(.+)\.wshero$/.exec(f.path)?.[1] ?? []), ...(w.others ?? '').split(' ').filter(Boolean)]); notes.push(...said.notes);
    if (said.faults.length) return no(said.faults);
    writeFileSync(join(w.out, 'list.json'), text); writeFileSync(join(w.out, 'asked.json'), asked(w, parcel));
    whole = true;
    return { faults: [], notes, text };
  } finally { if (!whole) rmSync(w.out, { recursive: true, force: true }); }
}

/** Uploads what the trial run of the same wish laid out. */
export async function goOnline(w: Wish, t: Target, tell?: (line: string) => void): Promise<string> {
  const [list, was] = ['list.json', 'asked.json'].map((n) => join(w.out, n)) as [string, string];
  if (!existsSync(list) || !existsSync(was)) throw new Error(`There was no trial run in ${w.out}. Leave out --go, or name a folder that isn't there yet.`);
  if (readFileSync(was, 'utf8') !== asked(w, await sumOf(w.parcel))) throw new Error(`The trial run in ${w.out} was for another parcel, or with other words on the line.`);
  return send(t, w.out, readFileSync(list, 'utf8'), tell);
}

async function main(): Promise<void> {
  const { values: v, positionals: [parcel] } = parseArgs({ allowPositionals: true, options: { world: { type: 'string' }, page: { type: 'string' }, out: { type: 'string' }, zones: { type: 'string' }, at: { type: 'string', default: '' }, to: { type: 'string' }, again: { type: 'boolean', default: false }, 'no-roads': { type: 'boolean', default: false }, music: { type: 'string' }, others: { type: 'string', default: '' }, go: { type: 'boolean', default: false }, back: { type: 'boolean', default: false }, cook: { type: 'string' }, tables: { type: 'string' }, ways: { type: 'string' } } });
  if (!v.back && (!parcel || !v.world || !v.page || !v.out)) { console.error('node tools/taking/zone-online.ts <zone-hand-in.tgz> --world DIR --page DIR --out DIR --to http://127.0.0.1:<port> [--at "X,Z X,Z"] [--zones DIR] [--again] [--no-roads] [--music DIR] [--others NAMES] [--go]\nnode tools/taking/zone-online.ts --back --to http://127.0.0.1:<port> [--go]'); process.exit(2); }
  const t = targetOf(v.to, process.env.ZONE_KEY), now = await online(t);
  if (v.back) {
    if (!now) throw new Error('Nothing is online there.');
    if (!now.list.before) throw new Error('There is no list before the one that is online.');
    const what = `the list before ${now.id.slice(0, 12)}, which brought ${now.list.zone}`;
    if (v.go) { await back(t, now); console.log(`ONLINE AGAIN: ${what}. No file was deleted. A page that somebody opened since then asks for files of the newer list, and gets none until it is loaded again.`); } else console.log(`Online again would be ${what}. NOTHING HAS CHANGED; the same line with --go does it.`);
    return;
  }
  const wish: Wish = { parcel: resolve(parcel!), world: resolve(v.world!), page: resolve(v.page!), out: resolve(v.out!), zones: v.zones && resolve(v.zones), at: v.at, again: v.again, others: v.others, music: v.music && resolve(v.music), alone: v['no-roads'] };
  const go = async (): Promise<void> => {
    const id = await goOnline(wish, t, (l) => console.log(`  ${l}`));
    console.log(`ONLINE: http://127.0.0.1:${t.port}/, list ${id.slice(0, 12)}. Back again: node tools/taking/zone-online.ts --back --to http://127.0.0.1:${t.port}`);
  };
  // A folder that is there is a trial run's, or `goOnline` refuses it. Without one, all is done in one go.
  if (v.go && existsSync(wish.out)) return go();
  const { faults, notes, text } = await trial(wish, { cook: programAt('cook', v.cook), tables: programAt('tables', v.tables), ways: programAt('ways', v.ways), roads: roadsAt(v['no-roads']) }, now);
  say('Good to know', notes);
  if (!text) { say('NOT DONE, and nothing has changed anywhere', faults); process.exitCode = 1; return; }
  if (v.go) { console.log(toRead(join(wish.out, 'taken', readList(text).zone))); return go(); }
  const list = readList(text), missing = await lacks(t, list), mb = (all: readonly { bytes: number }[]): string => `${(all.reduce((n, f) => n + f.bytes, 0) / 1e6).toFixed(1)} MB`;
  say('These files would be uploaded', missing.map(([name, f]) => `${name}, ${f.bytes.toLocaleString('en-US')} bytes`));
  console.log(`${toRead(join(wish.out, 'taken', list.zone))}\n
To see it: node tools/pages/like.ts <port> ${join(wish.out, 'site')} ${join(wish.out, 'data')}
NOTHING IS ONLINE YET. ${missing.length} files with ${mb(missing.map(([, f]) => f))} would go up, and then the list ${idOf(text).slice(0, 12)} with ${Object.keys(list.files).length} files. The same line with --go does it.`);
}

if (import.meta.main) await main().catch((e: unknown) => { console.error(legible((e as Error).message)); process.exitCode = 1; });

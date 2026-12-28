// Zones that go out for one release in the state of an earlier one: their finished cooked file, while their source here is newer already.
// `tools/world/old-zones.json` names them, and nothing else does; it is `{}` in every ordinary release. For each zone it says
//   until  the release in which the mark goes away again
//   from   the commit (all 40 letters) in whose zones/<zone>/ the old state's whole.txt, print, map.txt and menu/ lie
//   file   the sha256 of the old <zone>.wshard: any other file under that name is refused
// Whoever compares a zone's cooked file with what lies beside its source takes that commit's files for a marked zone: this file's
// readers, `tools/whole`, `tools/pages/publish.sh`, `web/build.sh` and `crates/app/build.rs`.
//
//   node tools/world/src/old.ts lay <folder>      writes the old menu/ and map.txt of each marked zone into <folder>/<zone>/
//   node tools/world/src/old.ts check <data> [release]   ends with 1 unless each marked zone's file there is the one that was marked, and
//                                                 its "until" lies ahead: behind this release if it is said, and in any case behind the one online
//
// REPO is the repository with the history, if this copy has none.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { BEFORE } from '../../pages/names.ts';

export interface Old { until: string; from: string; file: string }
export const MARKS = resolve(import.meta.dirname, '../old-zones.json');
const HERE = resolve(import.meta.dirname, '../../..'), REPO = process.env.REPO ?? HERE;

/** The marks, or an error that says what is wrong with one. */
export function marksIn(text: string, isZone: (zone: string) => boolean = (z) => existsSync(join(HERE, 'zones', z, 'zone.ts'))): Record<string, Old> {
  const marks = JSON.parse(text) as Record<string, Partial<Old>>;
  for (const [z, { until, from, file }] of Object.entries(marks)) {
    const wrong = (what: string): never => { throw new Error(`tools/world/old-zones.json: ${z} ${what}`); };
    if (!isZone(z)) wrong('is no zone');
    if (!until || !/^\d+(\.\d+)?$/.test(until)) wrong('has no "until": the release in which it is itself again, such as "52.1"');
    if (!from || !/^[0-9a-f]{40}$/.test(from)) wrong('has no "from": the whole hash of the commit with its old files');
    if (!file || !/^[0-9a-f]{64}$/.test(file)) wrong('has no "file": shasum -a 256 of its old .wshard');
  }
  return marks as Record<string, Old>;
}
export const oldZones = (): Record<string, Old> => marksIn(readFileSync(MARKS, 'utf8'));

const git = (...words: string[]): Buffer => execFileSync('git', ['-C', REPO, ...words], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
/** What lies beside a zone's source: today, or at the mark's commit. Undefined if there is none. */
export function beside(zone: string, name: string, marks = oldZones()): Buffer | undefined {
  const mark = marks[zone], path = `zones/${zone}/${name}`;
  if (!mark) return existsSync(join(HERE, path)) ? readFileSync(join(HERE, path)) : undefined;
  return git('ls-tree', '--name-only', mark.from, '--', path).length ? git('show', `${mark.from}:${path}`) : undefined;
}

/** What is wrong with the marked zones' files in a data folder: another file than the marked one, or none. */
export function strangers(data: string, marks = oldZones()): string[] {
  return Object.entries(marks).flatMap(([z, { until, file }]) => {
    const at = join(data, `${z}.wshard`);
    if (!existsSync(at)) return [`${at} isn't there, and ${z} is marked until ${until}`];
    const is = createHash('sha256').update(readFileSync(at)).digest('hex');
    return is === file ? [] : [`${at} is another file (${is.slice(0, 12)}) than the marked one (${file.slice(0, 12)}). If ${z} is new now, take it out of tools/world/old-zones.json`];
  });
}

/** Marks that should be gone: nothing else would stop a release that still has one. `release`: the one that goes out, if somebody knows it. */
export function overdue(marks: Record<string, Old>, release?: number, before = BEFORE.release): string[] {
  const is = (until: string): boolean => Number(until) <= before || (release !== undefined && Number(until) <= release);
  return Object.entries(marks).filter(([, m]) => is(m.until)).map(([z, m]) => `${z} is marked as old until ${m.until}, and this is ${release ?? `what comes after ${before}`}: take it out of tools/world/old-zones.json, and cook it from its source`);
}

if (import.meta.main) {
  const [what, folder, number] = process.argv.slice(2), marks = oldZones();
  if (!folder || (what !== 'lay' && what !== 'check')) { console.log('node tools/world/src/old.ts lay <folder> | check <data> [release]'); process.exit(2); }
  if (what === 'lay') {
    for (const z of Object.keys(marks)) for (const name of ['map.txt', 'menu/card.webp', 'menu/wide.webp', 'menu/above.webp']) {
      const bytes = beside(z, name, marks), to = join(folder, z, name);
      if (!bytes) throw new Error(`zones/${z}/${name} isn't in ${marks[z]!.from}: "from" has to name a commit that has the old zone's map and pictures too`);
      mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, bytes);
    }
  } else {
    if (number !== undefined && !(Number(number) > 0)) throw new Error(`'${number}' is no release`);
    const wrong = [...strangers(folder, marks), ...overdue(marks, number === undefined ? undefined : Number(number))]; for (const w of wrong) console.log(w);
    process.exitCode = wrong.length ? 1 : 0;
  }
  for (const [z, { until, from }] of Object.entries(marks)) console.log(`${z}: in the state of ${from.slice(0, 8)}, until ${until}`);
}

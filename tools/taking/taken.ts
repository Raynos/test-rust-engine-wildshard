// `taken.json`: the sums of all files of a zone that take.ts found right. Between that and the moment when somebody uses the folder, a person looks
// into it, and days may pass. So whoever takes files from there asks here first whether they are still the same.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const RECORD = 'taken.json';
export interface Taken { slug: string; parcel: string; cook: string; sdk: string; files: { path: string; bytes: number; sha256: string }[] }
export const sha = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

/** All files in there but the record. A Mac puts a `.DS_Store` into any folder that somebody looks at. */
const all = (folder: string, dir = ''): string[] => readdirSync(join(folder, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(folder, `${dir}${e.name}/`) : [`${dir}${e.name}`])).filter((p) => p !== RECORD && basename(p) !== '.DS_Store').sort();

/** Writes down what is in the folder now. */
export function record(folder: string, about: Omit<Taken, 'files'>): void {
  const files = all(folder).map((path) => { const b = readFileSync(join(folder, path)); return { path, bytes: b.byteLength, sha256: sha(b) }; });
  writeFileSync(join(folder, RECORD), `${JSON.stringify({ ...about, files }, null, 2)}\n`);
}

/** The record of a folder, or what in there isn't as it was taken in. */
export function asTaken(folder: string): { taken: Taken; faults: [] } | { taken?: undefined; faults: string[] } {
  if (!existsSync(join(folder, RECORD))) return { faults: [`${folder} was never taken in: tools/taking/take.ts writes a ${RECORD} when all is right.`] };
  const taken = JSON.parse(readFileSync(join(folder, RECORD), 'utf8')) as Taken, was = new Map(taken.files.map((f) => [f.path, f.sha256])), now = all(folder), again = 'Take the parcel in again.';
  const lost = [...was.keys()].filter((p) => !now.includes(p)), more = now.filter((p) => !was.has(p)), other = now.filter((p) => was.has(p) && was.get(p) !== sha(readFileSync(join(folder, p))));
  const faults = [
    ...(basename(resolve(folder)) === taken.slug ? [] : [`${folder} holds the zone ${taken.slug}, and has to be called so.`]),
    ...(lost.length ? [`${lost.join(' and ')} ${lost.length > 1 ? 'are' : 'is'} gone from ${folder}. ${again}`] : []), ...(other.length ? [`${other.join(' and ')} in ${folder} ${other.length > 1 ? 'were' : 'was'} changed after the zone was taken in. ${again}`] : []),
    ...(more.length ? [`${more.join(' and ')} in ${folder} came there after the zone was taken in. ${again}`] : []),
  ];
  return faults.length ? { faults } : { taken, faults: [] };
}

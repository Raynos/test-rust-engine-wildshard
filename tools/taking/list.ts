// What is online, as one list: each address with the sum of its file. Whoever gives a server a new list changes the whole page at one moment, and
// the list before is the way back. `shelf.ts` keeps such lists, `send.ts` brings them, and both read them with this.
import { createHash } from 'node:crypto';

/** `old`: only for pages that are still open from the list before. It goes with the next one. */
export interface Entry { bytes: number; sha256: string; old?: true }
export interface List { form: 1; zone: string; parcel: string; before: string | null; files: Record<string, Entry> }

/** A list has no more files than this, and no longer text. */
const MANY = 5000;
export const LONG = 4e6;
/** No single file is larger: what a parcel may unpack to. */
export const LARGE = 1e9;
export const SUM = /^[0-9a-f]{64}$/;
/** The page lies under `site/` and is served from the root on; the world lies under `data/`. */
const PLACE = /^(site|data)(\/[\w.-]+)+$/;

/** A list is called by its own sum, so nobody can change one that is there. */
export const idOf = (text: string): string => createHash('sha256').update(text).digest('hex');

/** The list in a text, or an error that says what is wrong with it. */
export function readList(text: string): List {
  if (text.length > LONG) throw new Error('the list is too long');
  let list: List; try { list = JSON.parse(text) as List; } catch { throw new Error("the list isn't JSON"); }
  const { form, zone, parcel, before, files } = (list ?? {}) as Partial<List>;
  if (form !== 1) throw new Error('the list has a form that this program does not know');
  if (typeof zone !== 'string' || !/^[a-z][a-z0-9-]*$/.test(zone)) throw new Error('the list names no zone');
  if (typeof parcel !== 'string' || !SUM.test(parcel)) throw new Error('the list does not say which parcel it is of');
  if (before !== null && (typeof before !== 'string' || !SUM.test(before))) throw new Error('the list does not say which one was before it');
  if (typeof files !== 'object' || files === null || Array.isArray(files)) throw new Error('the list has no files');
  const all = Object.entries(files);
  if (all.length > MANY) throw new Error(`the list has ${all.length} files, and ${MANY} is the most`);
  for (const [name, f] of all) {
    if (!PLACE.test(name) || name.split('/').some((p) => p === '.' || p === '..')) throw new Error(`${JSON.stringify(name)} is no place on this server`);
    if (typeof f !== 'object' || f === null || !SUM.test(String(f.sha256)) || !Number.isSafeInteger(f.bytes) || f.bytes < 0 || f.bytes > LARGE) throw new Error(`the list does not say what is in ${name}`);
  }
  if (!Object.hasOwn(files, 'site/index.html')) throw new Error('the list has no page: site/index.html is missing');
  return list;
}

/** The new list's text. Files of the world that only the list before has stay for this one: a page that is still open asks for them by their
 *  names. What was there for an older one already goes. */
export function writeList(zone: string, parcel: string, own: Readonly<Record<string, Entry>>, before: { id: string; list: List } | null): string {
  const files: Record<string, Entry> = {};
  for (const name of Object.keys(own).sort()) files[name] = own[name]!;
  for (const [name, f] of Object.entries(before?.list.files ?? {})) if (name.startsWith('data/') && !f.old && !Object.hasOwn(files, name)) files[name] = { bytes: f.bytes, sha256: f.sha256, old: true };
  return `${JSON.stringify({ form: 1, zone, parcel, before: before?.id ?? null, files } satisfies List, null, 1)}\n`;
}

/** The zones of a list, each with the sum of its file. Plainer files, for phones and for low graphics, and those of the list before don't count. */
export const zonesOf = (list: List): Map<string, string> => new Map(Object.entries(list.files).flatMap(([name, f]) => { const z = /^data\/(?!lean_|phone_)([\w-]+)\.wshard$/.exec(name)?.[1]; return z && !f.old ? [[z, f.sha256] as const] : []; }));

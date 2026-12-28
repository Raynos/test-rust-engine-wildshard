// Which lists of the room lie packed here. tools/import-things.ts writes down what it found (assets/import.json), every tool that packs one of its lists writes down which one it had (assets/packed.json),
// and the build of the whole city holds both against each other: a packed list was five hours older than the importer's once, 1,422 things were missing, and nothing said so.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Stood } from './whole.ts';

export type List = 'things' | 'own' | 'signs' | 'doors' | 'posts' | 'skyline';
/** the file that import-things writes for each, behind the name it was given */
export const FILES: Record<List, string> = { things: '', own: '.own.json', signs: '.signs.json', doors: '.doors.json', posts: '.posts.json', skyline: '.skyline.json' };
/** which lists each tool packs (tools/light.ts keeps light where things stand) */
export const PACKS: Record<string, readonly List[]> = { 'pack-things': ['things'], 'pack-own': ['things', 'own', 'skyline', 'doors'], 'pack-towers': ['own'], boards: ['signs'], prints: ['things', 'own', 'posts'], light: ['things'] };
export interface Found { /** the importer that found it */ by: string; lists: Record<List, string>; /** by district and kind: how many, 0, and the lowest and highest place (m) */ things: Stood }
export type Packed = Record<string, Partial<Record<List, string>>>;

const here = new URL('../', import.meta.url), FOUND = new URL('assets/import.json', here), PACKED = new URL('assets/packed.json', here);
export const sum = (data: Uint8Array | string): string => createHash('sha256').update(data).digest('hex').slice(0, 16);
/** The importer as it is now. Its remarks count too: better one import too many than an old list. */
export const importer = (): string => sum(['import-things.ts', 'the-city.ts'].map((f) => readFileSync(new URL(`tools/${f}`, here), 'utf8')).join('\n'));
export const found = (): Found => JSON.parse(readFileSync(FOUND, 'utf8')) as Found;
export const packed = (): Packed => (existsSync(PACKED) ? JSON.parse(readFileSync(PACKED, 'utf8')) as Packed : {});
export const say = (f: Found): void => writeFileSync(FOUND, `${JSON.stringify(f).replace(/("[^"]+":[[{])/g, '\n$1')}\n`);
export const noted = (tool: string, lists: Packed[string]): void => writeFileSync(PACKED, `${JSON.stringify({ ...packed(), [tool]: lists }, null, 1)}\n`);

/** For a tool that packs: stops if one of its lists isn't the importer's newest. What it gives back goes to `noted` once the tool is done. */
export function newest(tool: string, file: string): Packed[string] {
  const f = found(), is = Object.fromEntries(PACKS[tool]!.map((l) => [l, sum(readFileSync(`${file}${FILES[l]}`))])), old = PACKS[tool]!.filter((l) => is[l] !== f.lists[l]);
  if (old.length) throw new Error(`${file} is not what tools/import-things.ts wrote last: ${old.join(', ')}`); return is;
}
/** Every packed list that isn't the importer's newest, one line each. */
export function stale(f: Found, p: Packed, now: string): string[] {
  const out = f.by === now ? [] : ['tools/import-things.ts has changed since it last ran: run it for all districts, and then the tools that pack its lists'];
  for (const [tool, lists] of Object.entries(PACKS)) { const off = lists.filter((l) => p[tool]?.[l] !== f.lists[l]); if (off.length) out.push(`tools/${tool}.ts packed another list than the importer's newest: ${off.join(', ')}`); }
  return out;
}

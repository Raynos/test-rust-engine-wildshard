// Is each zone still the clean room it was taken from, and nothing older? A merge can put a whole zone back to an older state without
// a conflict, and its tests stay green. So `tools/world/rooms.json` holds, for each zone, the room's commit and a sum over the room's
// files as they lie in the zone. Whoever takes a zone from a newer room, or cuts its files anew, writes the list again:
//
//   node tools/world/src/rooms.ts --write [zone ...]
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

export interface Room { /** The room's commit. */ commit: string; /** How many of the room's files lie in the zone, and a sum over them. */ files: number; sum: string }
export const LIST = resolve(import.meta.dirname, '../rooms.json');

function every(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((n) => n !== 'node_modules' && n !== 'out').flatMap((n) => { const p = join(folder, n); return statSync(p).isDirectory() ? every(p) : [p]; });
}

/** What the zone's folder says about its room. Without a source.json the commit stands in zone.ts. */
export function roomOf(zone: string): Room & { missing: string[] } {
  const at = join(zone, 'source.json'), source = existsSync(at) ? JSON.parse(readFileSync(at, 'utf8')) as { commit: string; files: string[] } : undefined;
  const commit = source?.commit ?? /@([0-9a-f]{40})\b/.exec(readFileSync(join(zone, 'zone.ts'), 'utf8'))?.[1] ?? '';
  const room = join(zone, 'src/room'), have = every(room).map((f) => relative(room, f).split('\\').join('/')).sort(), sum = createHash('sha256');
  for (const f of have) sum.update(`${f}\n`).update(readFileSync(join(room, f), 'utf8').replaceAll('\r\n', '\n')).update('\0');
  return { commit, files: have.length, sum: have.length ? sum.digest('hex').slice(0, 16) : '', missing: (source?.files ?? []).filter((f) => !have.includes(f)) };
}

/** What only a travel version has: files of that name, a question for it, and roads of the zone's own. (Every zone's roads are outside it, in zones/roads.) */
export function travels(zone: string): string[] {
  const found: string[] = [];
  for (const f of every(zone)) {
    const name = relative(zone, f).split('\\').join('/');
    if (/(^|\/)travel(\.[a-z]+)*\.(ts|js|json)$|(^|\/)assets\/travel\/|fingerprint\.travel\.json$/.test(name)) { found.push(name); continue; }
    if (name.startsWith('src/room/') || !/\.ts$/.test(name)) continue;
    const text = readFileSync(f, 'utf8'), said = /\bzone\.travel\b|\btravel\.on\b|\bzone\.road\(/.exec(text);
    if (said) found.push(`${name} says ${said[0]}`);
  }
  return found;
}

/** The zones in a folder, but for those that aren't taken from a room. */
export const zonesIn = (folder: string): string[] => readdirSync(folder).filter((z) => existsSync(join(folder, z, 'zone.ts')) && roomOf(join(folder, z)).commit !== '').sort();

if (import.meta.main) {
  const words = process.argv.slice(2), zones = resolve(import.meta.dirname, '../../../zones');
  if (words.shift() !== '--write') { console.log('node tools/world/src/rooms.ts --write [zone ...]'); process.exit(2); }
  const list = existsSync(LIST) ? JSON.parse(readFileSync(LIST, 'utf8')) as Record<string, Room> : {};
  for (const z of words.length ? words : zonesIn(zones)) { const { commit, files, sum } = roomOf(join(zones, z)); list[z] = { commit, files, sum }; console.log(z.padEnd(13), commit.slice(0, 8), files, sum); }
  writeFileSync(LIST, `${JSON.stringify(Object.fromEntries(Object.entries(list).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1)}\n`);
}

// How long the loop of each piece of music is. A zone says it of its own piece, `zone.music(seconds)` in its zone.ts, and the world of
// the roads', `music roads <seconds>` in tools/world/world.head. In a file a quarter of a second more stands before and after its loop.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '../..');
/** A zone that stands in no cell of the world: its piece is there, but nobody hears it. */
export const rests = (zone: string, zones = join(root, 'zones')): boolean => existsSync(join(zones, zone, 'not-in-the-world.txt'));
export function lengths(zones = join(root, 'zones'), head = join(root, 'tools/world/world.head')): [string, number][] {
  const own = readdirSync(zones).filter((z) => !rests(z, zones)).sort().map((z) => [z, join(zones, z, 'zone.ts')] as const).filter(([, file]) => existsSync(file)).flatMap(([z, file]): [string, number][] => {
    const m = /\bzone\.music\(([\d.]+)\)/.exec(readFileSync(file, 'utf8'));
    return m ? [[z, Number(m[1])]] : [];
  });
  const roads = /^music roads ([\d.]+)$/m.exec(readFileSync(head, 'utf8'));
  return [...own, ...(roads ? [['roads', Number(roads[1])] as [string, number]] : [])];
}

// The zones that the menu can show, for tests of the page that stand in for a server: every one in the world with a picture for its card, the
// world's home first.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lettersOf } from './online.ts';

const root = join(import.meta.dirname, '../..'), home = /^home (.+)$/m.exec(readFileSync(join(root, 'tools/world/world.head'), 'utf8'))![1]!;
const has = (zone: string, file: string): boolean => existsSync(join(root, 'zones', zone, file));
const shown = readdirSync(join(root, 'zones')).filter((zone) => has(zone, 'menu/card.webp') && !has(zone, 'not-in-the-world.txt')).sort();
if (!shown.includes(home)) throw new Error(`the world begins in ${home}, and zones/${home}/menu has no card.webp`);
export const KINDS = [home, ...shown.filter((zone) => zone !== home)];

/** Which kind stands in a cell of a square world, row after row, the home in the middle. Each row begins further on, by so much that no kind stands
 *  above or beside itself, however many there are. */
export function kindAt(i: number, side = 9, kinds = KINDS.length): number {
  const next = [1, 2, 3, 4, 5].find((n) => (side + n) % kinds > 1 && (side + n) % kinds < kinds - 1) ?? 1;
  const at = (cell: number): number => cell + Math.floor(cell / side) * next;
  return (at(i) - at((side * side - 1) / 2) + kinds * side * side) % kinds;
}
/** The world as `online.ts` writes it into the page: nine times nine cells. */
export const ZONES = JSON.stringify({ names: KINDS, sizes: KINDS.map(() => 1e6), cells: lettersOf([...Array(81)].map((_, i) => kindAt(i))) });

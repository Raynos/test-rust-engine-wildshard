// node tools/street-map.ts : run it after each new `map.txt`. The map sets people on foot down at the lowest open place near their click, and here that is the river, 187 m under the street, in every second square.
// This leaves only the places at the height of the four gates and the start, so whoever comes by the map stands where whoever comes from a neighbour stands.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FILE = join(import.meta.dirname, '../map.txt'), DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** m from the ground at the gates. The map knows heights in steps of 7 m, rounded up */
const FROM = -6, TO = 8;
/** The map's text with only the places on street level, and how many of how many are left */
export function streetOnly(map: string): { map: string; left: number; of: number } {
  const said = (word: string): string => { const line = map.split('\n').find((l) => l.startsWith(`${word} `)); if (!line) throw new Error(`map.txt has no line "${word}"`); return line.slice(word.length + 1); };
  const low = Number(said('low')), step = Number(said('step')), stands = said('stands'); let left = 0, of = 0;
  const kept = stands.replace(/../g, (two) => { if (two === '..') return two; of++; const y = low + DIGITS.indexOf(two[0]!) * step; if (y < FROM || y > TO) return '..'; left++; return two; });
  if (left < 100) throw new Error(`only ${left} places at street level are left: is the ground still at 0 m?`);
  return { map: map.replace(`stands ${stands}`, `stands ${kept}`), left, of };
}
if (import.meta.main) { const { map, left, of } = streetOnly(readFileSync(FILE, 'utf8')); writeFileSync(FILE, map); console.log(`${left} of ${of} places stand at street level and stay`); }

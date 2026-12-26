// Judges what two-hours.ts wrote down, by a rule that was fixed before anybody looked:
//
//   node tools/memory/judge.ts <folder for the numbers>
//
// GREEN  the line through the cleaned readings, minute 40 to 120, plus twice its uncertainty is at most 0.1 MB a minute
//        on every plain page, AND the page with the leak comes out at 0.2 or more. Without that the run sees nothing.
// OPEN   anything else, with its numbers.
// The engine keeps a table of its last 131,072 pictures, 200 bytes each. Until it is full it grows, and that isn't a
// leak: on the plain pages it has to be full by minute 40, on the leak's page its share is taken off.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROWS = 131_072, BYTES = 200, FROM = 40, TO = 120, BAR = 0.1, SEEN = 0.2;
type Point = [number, number];
/** The slope of a straight line through the points, and how far off it may be (one standard error). */
export function line(p: Point[]): { slope: number; off: number } {
  const n = p.length, x = p.reduce((a, q) => a + q[0], 0) / n, y = p.reduce((a, q) => a + q[1], 0) / n, wide = p.reduce((a, q) => a + (q[0] - x) ** 2, 0), slope = p.reduce((a, q) => a + (q[0] - x) * (q[1] - y), 0) / wide;
  return { slope, off: Math.sqrt(p.reduce((a, q) => a + (q[1] - y - slope * (q[0] - x)) ** 2, 0) / (n - 2) / wide) };
}
const table = (pictures: number): number => Math.min(pictures, ROWS) * BYTES / 1e6, middle = (l: number[]): number => [...l].sort((a, b) => a - b)[l.length >> 1]!;
interface Row { min?: number; page?: string; clean?: number[]; frames?: number; places?: number; same?: boolean; anew?: boolean; bad?: string; gone?: boolean; out?: Record<string, number> }

export function judge(rows: Row[]): { green: boolean; text: string[] } {
  const text: string[] = [], why: string[] = [], names = [...new Set(rows.flatMap((r) => (r.page ? [r.page] : [])))]; let plain = 0, leaks = 0;
  for (const name of names) {
    const all = rows.filter((r) => r.page === name), read = all.filter((r) => r.clean), late = read.filter((r) => r.min! >= FROM - 1 && r.min! <= TO + 2), leak = name.endsWith(' leak');
    if (all.some((r) => r.bad || r.gone || r.anew || r.same === false)) why.push(`${name}: a reading is missing, or the page began anew`);
    if (new Set(read.map((r) => r.places)).size > 1) why.push(`${name}: not cleaned in the same number of places each time`);
    if (late.length < 8) { why.push(`${name}: only ${late.length} cleaned readings from minute ${FROM} on`); continue; }
    if (!leak && late[0]!.frames! < ROWS) why.push(`${name}: the table of pictures wasn't full at minute ${FROM}`);
    const { slope, off } = line(late.map((r) => [r.min!, middle(r.clean!) - (leak ? table(r.frames!) : 0)])), o = rows.flatMap((r): Point[] => (r.out?.[name] !== undefined && r.min! >= FROM ? [[r.min!, r.out[name]!]] : [])), seen = o.length > 10 ? line(o) : null;
    text.push(`${name}: ${slope.toFixed(3)} MB a minute, off by ${off.toFixed(3)}, ${late.length} cleaned readings, ${late.at(-1)!.frames} pictures${seen ? `; from outside ${seen.slope.toFixed(3)}` : ''}`);
    if (leak) { leaks++; if (slope < SEEN) why.push(`${name}: the leak put in wasn't seen`); } else { plain++; if (slope + 2 * off > BAR) why.push(`${name}: ${(slope + 2 * off).toFixed(3)} is over ${BAR}`); }
  }
  if (!plain || !leaks) why.push('there has to be a plain page and one with a leak');
  return { green: !why.length, text: [...text, ...why.map((w) => `  ${w}`), why.length ? 'OPEN' : 'GREEN'] };
}
if (import.meta.main) {
  const dir = process.argv[2]; if (!dir) throw new Error('Usage: judge.ts <folder for the numbers>');
  const r = judge(readFileSync(join(dir, 'rows.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Row)); console.log(r.text.join('\n')); process.exit(r.green ? 0 : 1);
}

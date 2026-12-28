// The whole city is only cooked if all of it is there. A trial part of the props once passed for the whole: 347 of 4,938 things, and nothing said so.
import { readFileSync } from 'node:fs';
import { found, importer, packed, stale } from './lists.ts';

/** What the room itself sets out, district by district: tools/pack-things.ts wrote it from the full list, also when it packed only a part. */
interface Said { code: string; things: Record<string, number>; kinds: Stood }
/** By district and kind: how many, their triangles, and the lowest and highest place that they stand at (m). A number alone isn't enough: 80 railings once lay on top of one another at zero, and counted as 80. */
export type Stood = Record<string, Record<string, number[]>>;
/** m: places are written down so exactly */
const OFF = .11;
export function stands(all: Stood, district: string, kind: string, triangles: number, at: readonly number[]): void {
  const q = ((all[district] ??= {})[kind] ??= [0, 0, 1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); q[0]!++; q[1]! += triangles; for (let i = 0; i < 3; i++) { q[2 + i] = Math.min(q[2 + i]!, at[i]!); q[5 + i] = Math.max(q[5 + i]!, at[i]!); }
}
/** Everything in which two of them differ, one line for each district and kind. */
export function unlike(said: Stood, is: Stood): string[] {
  const out: string[] = [];
  for (const d of new Set([...Object.keys(said), ...Object.keys(is)])) for (const k of new Set([...Object.keys(said[d] ?? {}), ...Object.keys(is[d] ?? {})])) {
    const a = said[d]?.[k], b = is[d]?.[k]; if (!a || !b) { out.push(`${d} ${k}: ${b?.[0] ?? 0} of ${a?.[0] ?? 0} stand`); continue; }
    if (a[0] !== b[0] || a[1] !== b[1]) out.push(`${d} ${k}: ${b[0]} of ${a[0]} stand, with ${b[1]} of ${a[1]} triangles`); else if (a.slice(2).some((v, i) => Math.abs(v - b[i + 2]!) > OFF)) out.push(`${d} ${k}: they stand elsewhere, from ${b.slice(2, 5).map((v) => v.toFixed(1)).join(' ')} to ${b.slice(5).map((v) => v.toFixed(1)).join(' ')} and not from ${a.slice(2, 5).join(' ')} to ${a.slice(5).join(' ')}`);
  }
  return out;
}
/** The room itself draws nothing in these: their walls stand in the district that holds them, and what else they have are things (their shapes.ts) */
const BARE = new Set(['door-room', 'sparrow-town-steps']);
const FILE = new URL('../assets/things.count.json', import.meta.url);

/** `code`: which room this is (source.json). `drawn` districts of `districts`, and by district the things that stand. Stops the build unless NINE_PART=1 says that a part is meant. */
export function whole(code: string, districts: readonly string[], drawn: ReadonlySet<string>, stood: Stood): void {
  const said = JSON.parse(readFileSync(FILE, 'utf8')) as Said, wrong: string[] = [], sum = (r: Stood): number => Object.values(r).reduce((s, d) => s + Object.values(d).reduce((n, k) => n + k[0]!, 0), 0);
  if (said.code !== code) wrong.push('the things were counted in another version of the room: run tools/import-things.ts and tools/pack-things.ts again');
  const f = found(); wrong.push(...stale(f, packed(), importer())); /* (the importer counts no triangles) */ const less = unlike(f.things, Object.fromEntries(Object.entries(stood).map(([d, k]) => [d, Object.fromEntries(Object.entries(k).map(([n, q]) => [n, [q[0]!, 0, ...q.slice(2)]]))])));
  if (less.length) wrong.push(`${sum(stood)} things stand, and the importer found ${sum(f.things)}; ${less.length} kinds differ: ${less.slice(0, 8).join('; ')}`);
  const gone = districts.filter((d) => !drawn.has(d) && !BARE.has(d)); if (gone.length) wrong.push(`${gone.length} of ${districts.length} districts are not drawn: ${gone.slice(0, 8).join(', ')}`);
  const off = unlike(said.kinds, stood); if (off.length) wrong.push(`${sum(stood)} of ${sum(said.kinds)} things stand; ${off.length} kinds differ: ${off.slice(0, 8).join('; ')}`);
  console.log(`whole city: ${districts.length - gone.length} of ${districts.length} districts, ${sum(stood)} of ${sum(said.kinds)} things`);
  if (wrong.length && !process.env.NINE_PART) throw new Error(`This is not the whole city. ${wrong.join('. ')}. (NINE_PART=1 builds it all the same, as a part)`);
}

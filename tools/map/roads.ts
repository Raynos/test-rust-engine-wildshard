// The roads that the map draws in a zone, from the zone's own list `roads.txt`:
//
//   road <name> | <metres wide> | <x,z of each point, metres from the zone's middle>
//   none | <why this zone has no roads>
//
//   node tools/map/roads.ts [zone...]      puts them into each zone's `map.txt`, in a moment, without a cooked file
//
// `pictures.ts` does the same when it draws a map anew. Without `roads.txt` a map keeps the routes of the cooked file (`zone.route`).
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type P2 = [number, number];
export interface Way { name: string; wide: number; points: P2[] }
/** From here on the page draws the way in from the ring road itself (GATES in web/map.js). */
const EDGE = 250;

/** The pieces of a line that lie in the zone. */
export function inside(points: readonly P2[], edge = EDGE): P2[][] {
  const pieces: P2[][] = []; let now: P2[] = [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!], d = [b[0] - a[0], b[1] - a[1]]; let [t0, t1] = [0, 1];
    for (const k of [0, 1] as const) for (const s of [1, -1]) { const from = edge - s * a[k], by = s * d[k]!; if (by > 0) t1 = Math.min(t1, from / by); else if (by < 0) t0 = Math.max(t0, from / by); else if (from < 0) t1 = -1; }
    if (t0 >= t1) { if (now.length) pieces.push(now); now = []; continue; }
    const at = (t: number): P2 => [a[0] + d[0]! * t, a[1] + d[1]! * t];
    if (t0 > 0 && now.length) { pieces.push(now); now = []; }
    if (!now.length) now.push(at(t0));
    now.push(at(t1)); if (t1 < 1) { pieces.push(now); now = []; }
  }
  return now.length ? [...pieces, now] : pieces;
}
/** Leaves out points of a line that lie within `off` metres of what is left. */
export function plain(points: P2[], off: number): P2[] {
  if (points.length < 3) return points;
  const [a, b] = [points[0]!, points.at(-1)!], [dx, dz] = [b[0] - a[0], b[1] - a[1]], long = Math.hypot(dx, dz);
  let far = 0, at = 0;
  // (a road that ends where it began has no direction, so there it is how far away a point is)
  points.forEach((p, i) => { const d = long ? Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / long : Math.hypot(p[0] - a[0], p[1] - a[1]); if (d > far && i) [far, at] = [d, i]; });
  return far <= off ? [a, b] : [...plain(points.slice(0, at + 1), off).slice(0, -1), ...plain(points.slice(at), off)];
}

/** What a list says, or an error that names the line. */
export function read(text: string, who = 'roads.txt'): { none?: string; roads: Way[] } {
  const roads: Way[] = []; let none: string | undefined;
  text.split('\n').forEach((line, i) => {
    if (!line.trim() || line.startsWith('#')) return;
    const wrong = (what: string): never => { throw new Error(`${who}, line ${i + 1}: ${what}: ${line.slice(0, 80)}`); }, [head = '', wide = '', at = ''] = line.split('|').map((s) => s.trim());
    if (head === 'none') { if (!wide) wrong('say why this zone has no roads, as `none | <why>`'); none = wide; return; }
    if (!head.startsWith('road ')) wrong('a line is `road <name> | <metres wide> | <x,z ...>` or `none | <why>`');
    const points = at.split(/\s+/).map((p) => p.split(',').map(Number) as P2);
    if (!(Number(wide) > 0)) wrong('the width is no number over 0');
    if (points.length < 2 || points.some((p) => p.length !== 2 || !p.every(Number.isFinite))) wrong('a road needs two points or more, each as x,z');
    if (points.flat().some((v) => Math.abs(v) > EDGE)) wrong(`a point lies more than ${EDGE} m from the middle`);
    roads.push({ name: head.slice(5), wide: Number(wide), points });
  });
  if (none && roads.length) throw new Error(`${who} has roads and says that there are none`);
  if (!none && !roads.length) throw new Error(`${who} has no road. Without any, say so: none | <why>`);
  return { none, roads };
}

/** The map's lines for them: all in one, as wide as they are on the whole, for a reader that knows one width (the app). Then once more, one line for each
 *  width in whole metres, the widest first, for the page. */
export function lines(roads: Way[]): string {
  const by = new Map<number, string>(), long = (r: Way): number => r.points.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - r.points[i - 1]![0], p[1] - r.points[i - 1]![1]) : 0), 0);
  for (const r of [...roads].sort((a, b) => b.wide - a.wide)) { const w = Math.max(1, Math.round(r.wide)); by.set(w, (by.get(w) ?? '') + plain(r.points, .6).map(([x, z], i) => `${i ? 'L' : 'M'}${Math.round(x) + 0} ${Math.round(z) + 0}`).join('')); }
  const all = roads.reduce((sum, r) => sum + long(r), 0), wide = all ? roads.reduce((sum, r) => sum + long(r) * r.wide, 0) / all : 0;
  return `wide ${+wide.toFixed(1)}\nroads ${[...by.values()].join('')}\n${[...by].map(([w, path]) => `road ${w} ${path}\n`).join('')}`;
}
/** A map with the roads of the zone's own list, if it has one. */
export function withRoads(map: string, folder: string): string {
  const file = join(folder, 'roads.txt'); if (!existsSync(file)) return map;
  const now = lines(read(readFileSync(file, 'utf8'), file).roads), next = map.replace(/^wide .*\nroads.*\n(?:road .*\n)*/m, () => now);
  if (!next.includes(now)) throw new Error(`${folder}: its map has no lines \`wide\` and \`roads\``);
  return next;
}
/** What is wrong with a zone's roads on the map; nothing where all is well. */
export function wrongRoads(zone: string, map: string, list?: string): string[] {
  if (list === undefined) return /^roads M/m.test(map) ? [] : [`${zone} has no road on the map: write zones/${zone}/roads.txt, with its roads or with \`none | <why>\` (tools/map/README.md)`];
  const now = lines(read(list, `zones/${zone}/roads.txt`).roads);
  return map.includes(now) && (map.match(/^road /gm)?.length ?? 0) === (now.match(/^road /gm)?.length ?? 0) ? [] : [`${zone}: map.txt has other roads than roads.txt: node tools/map/roads.ts ${zone}`];
}

if (import.meta.main) {
  const zones = process.env.ZONES ?? join(import.meta.dirname, '../../zones');
  for (const zone of process.argv.length > 2 ? process.argv.slice(2) : readdirSync(zones).sort()) {
    const folder = join(zones, zone), file = join(folder, 'map.txt'); if (!existsSync(file) || !existsSync(join(folder, 'roads.txt'))) continue;
    const { none, roads } = read(readFileSync(join(folder, 'roads.txt'), 'utf8'), join(folder, 'roads.txt'));
    writeFileSync(file, withRoads(readFileSync(file, 'utf8'), folder)); console.log(`${zone}: ${none ? `none, ${none}` : `${roads.length} roads`}`);
  }
}

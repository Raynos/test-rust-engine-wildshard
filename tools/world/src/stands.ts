// Where our tools stand in a zone. A zone's own `stands.json` says it, with the places as the zone counts them; which cell of a world the
// zone stands in, only that world says. So nothing here changes when the world is shuffled or a zone comes.
//   views   name: x, y, z, turn, tilt, for `tools/still`
//   tabs    where two people meet, for `tools/people/two-tabs.ts`
//   sights  eyes that see each other and eyes with a wall between, for `tools/people/names.ts`
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inWorld } from '../../pages/online.ts';

export type V = [number, number, number];
export interface Tabs { flat: [V, V]; water?: V; way?: V; sea?: true; crate?: V; more?: V[]; lift?: { name: string; at: V; period: number; stops: [number, number][]; top: number; apart: V; long: number } }
/** Of each up to four, the next one if somebody can't stand at the first. A zone without such a wall says so with an empty list. */
export interface Sights { open: V[][]; wall: V[][] }
export interface Stands { views: Record<string, [number, number, number, number, number]>; tabs?: Tabs; sights?: Sights }

const ZONES = join(import.meta.dirname, '../../../zones');
/** All zones that say where one stands in them. */
export function stands(zones = ZONES): Record<string, Stands> {
  const files = readdirSync(zones).sort().map((slug) => [slug, join(zones, slug, 'stands.json')] as const).filter(([, file]) => existsSync(file));
  return Object.fromEntries(files.map(([slug, file]) => [slug, JSON.parse(readFileSync(file, 'utf8')) as Stands]));
}

/** The cell nearest to the start where a zone stands as it was built: the places know of no quarter turns. */
export function cellOf(world: Buffer, slug: string): [number, number] {
  const read = inWorld(world); if (!read) throw new Error('this is no file of a world');
  const kind = read.names.indexOf(slug), wide = Math.sqrt(read.stands.length), half = (wide - 1) / 2;
  const cells = read.stands.flatMap((k, i) => (k === kind && !read.turns[i] ? [[i % wide - half, Math.floor(i / wide) - half] as [number, number]] : []));
  if (kind < 0 || !cells.length) throw new Error(`${slug} stands nowhere in this world`);
  return cells.reduce((a, b) => (Math.hypot(...b) < Math.hypot(...a) ? b : a));
}

/** A view by its whole name, `<zone>-<view>`, as `engine2.pose` takes it in this world. `start`: the first view of the zone in the middle. */
export function poseOf(name: string, world: Buffer, all = stands()): number[] {
  if (name === 'start') {
    const read = inWorld(world), slug = read?.names[read.stands[(read.stands.length - 1) / 2]!] ?? '', first = Object.values(all[slug]?.views ?? {})[0];
    if (!first) throw new Error(`nobody says where to stand in ${slug || 'the middle of this world'}`);
    return [0, 0, 0, ...first];
  }
  const slug = Object.keys(all).find((s) => name.startsWith(`${s}-`) && all[s]!.views[name.slice(s.length + 1)]);
  if (!slug) throw new Error(`no zone's stands.json has ${name}. There are ${Object.entries(all).flatMap(([s, z]) => Object.keys(z.views).map((v) => `${s}-${v}`)).join(', ')}`);
  return [0, ...cellOf(world, slug), ...all[slug]!.views[name.slice(slug.length + 1)]!];
}

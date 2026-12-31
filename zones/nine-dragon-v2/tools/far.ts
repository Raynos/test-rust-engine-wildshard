// Takes the far shapes that the city online doesn't have out of a pack, so that the finished file fits.
//
//   NINE_BOTH=1 pnpm build                          # the pack has both forms of each house's far shape
//   node tools/far.ts <in.wspack> <out.wspack>      # keeps those that assets/far-kept.json names
//
// The list was read out of the pack that release 60.4 was cooked from. It was chosen by weight: houses left out were those
// whose far shape closed the fewest dots of gap for each KB, until the rest had room.
import { closeSync, constants, copyFileSync, openSync, readFileSync, readSync, writeSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

type Head = { meshes: { name: string }[]; instances: { mesh: number; starts?: number }[]; colliders: { mesh: number }[] };
const assets = (n: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../assets/${n}`, import.meta.url)), 'utf8'));
const bare = (name: string) => name.replace(/^world\/(plainer |calm )?/, '');

/** The pack's head without the far shapes that `kept` doesn't name, and those of `kept` that the pack doesn't have. */
export function without<H extends Head>(head: H, kept: ReadonlySet<string>, houses: ReadonlySet<string>): { head: H; out: string[]; missing: string[] } {
  const name = (i: { mesh: number }) => head.meshes[i.mesh]!.name;
  const out: string[] = [], had = new Set<string>();
  const instances = head.instances.filter((i) => {
    if (i.starts === undefined) return true;
    had.add(name(i));
    // (what starts far away and belongs to no house, as the skyline does, isn't judged here)
    if (!houses.has(bare(name(i))) || kept.has(name(i))) return true;
    out.push(name(i));
    return false;
  });
  const used = [...new Set([...instances, ...head.colliders].map((i) => i.mesh))].sort((a, b) => a - b), at = new Map(used.map((o, n) => [o, n]));
  const moved = <T extends { mesh: number }>(l: T[]) => l.map((i) => ({ ...i, mesh: at.get(i.mesh)! }));
  return { head: { ...head, meshes: used.map((m) => head.meshes[m]!), instances: moved(instances), colliders: moved(head.colliders) }, out, missing: [...kept].filter((k) => !had.has(k)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [from, to] = process.argv.slice(2);
  if (!from || !to) throw new Error('usage: node tools/far.ts <in.wspack> <out.wspack>');
  const kept = new Set<string>(assets('far-kept.json')), houses = new Set<string>(assets('calm.json').flatMap((h: { things: string[] }) => h.things));
  const f = openSync(from, 'r'), start = Buffer.alloc(16);
  readSync(f, start, 0, 16, 0);
  if (start.toString('latin1', 0, 4) !== 'WSPA') throw new Error(`${from} is no pack`);
  const room = start.readUInt32LE(8), text = Buffer.alloc(room);
  readSync(f, text, 0, room, 16);
  closeSync(f);
  const { head, out, missing } = without(JSON.parse(text.toString('utf8')) as Head, kept, houses);
  // What keeps its large pieces close by has no far shape any more, see `assets/large.json`.
  const large = JSON.stringify(assets('large.json')), lost = missing.filter((m) => !large.includes(JSON.stringify(bare(m))));
  if (lost.length) throw new Error(`the pack lacks ${lost.length} far shapes that are online: ${lost.join(', ')}`);
  const now = Buffer.from(JSON.stringify(head));
  if (now.length > room) throw new Error('the head grew');
  copyFileSync(from, to, constants.COPYFILE_FICLONE);
  const g = openSync(to, 'r+');
  writeSync(g, Buffer.concat([now, Buffer.alloc(room - now.length, ' ')]), 0, room, 16);
  closeSync(g);
  console.log(`${out.length} far shapes left out, ${kept.size - missing.length} kept${missing.length ? `, ${missing.length} not needed: their large pieces stay` : ''}`);
}

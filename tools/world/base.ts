// The base that next.ts starts from, made out of the world that is online. Players never load a zone's small side files (winds, water,
// carries, loose, shade, traits) or `world.json`, so `tools/pages/get-world.ts` can't bring them. They lie in `tools/world/sides/`.
//
//   node tools/pages/get-world.ts out/online
//   node tools/world/base.ts make out/online out/base      then: node tools/world/next.ts out/base ...
//   node tools/world/base.ts keep <new world>              after a release: its side files go into the repository
import { copyFileSync, constants, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname, sides = join(here, 'sides'), zones = join(here, '../../zones');
const KEPT = /^(?!world\.)[a-z0-9-]+\.(traits|carries|water|winds|loose|shade)$|^worlds?\.json$/;
const [what, from = '', to = ''] = process.argv.slice(2);
const stop = (why: string): never => { console.error(`RED: ${why}`); process.exit(1); };
const files = (dir: string): string[] => readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile()).sort();
const copy = (a: string, b: string): void => copyFileSync(a, b, constants.COPYFILE_FICLONE);
const all = (dir: string): string[] => (JSON.parse(readFileSync(join(dir, 'world.json'), 'utf8')) as { shards: string[] }).shards.map((s) => s.replace('.wshard', ''));

if (what === 'make' && from && to) {
  if (existsSync(to)) stop(`${to} is there already`);
  mkdirSync(join(to, 'lean'), { recursive: true });
  // The music goes into the page by itself.
  for (const f of files(from)) if (!f.endsWith('.m4a')) copy(join(from, f), f.startsWith('lean_') ? join(to, 'lean', f.slice(5)) : join(to, f));
  for (const f of files(sides)) copy(join(sides, f), join(to, f));
  copy(join(here, 'world.head'), join(to, 'world.head'));
  for (const z of all(to)) {
    if (!existsSync(join(to, `${z}.wshard`))) stop(`${from} has no ${z}.wshard`);
    copy(join(zones, z, 'map.txt'), join(to, `${z}.map`));
  }
  console.log(`${to} stands, ${all(to).length} zones`);
} else if (what === 'keep' && from) {
  const now = files(from).filter((f) => KEPT.test(f));
  if (!now.includes('world.json')) stop(`${from} has no world.json`);
  for (const f of files(sides)) if (!now.includes(f)) rmSync(join(sides, f));
  for (const f of now) copy(join(from, f), join(sides, f));
  for (const z of all(from)) {
    if (!readFileSync(join(from, `${z}.map`)).equals(readFileSync(join(zones, z, 'map.txt')))) stop(`zones/${z}/map.txt isn't the map of ${from}`);
  }
  console.log(`${now.length} side files kept`);
} else stop('usage: base.ts make <world from get-world.ts> <new folder> | base.ts keep <world>');

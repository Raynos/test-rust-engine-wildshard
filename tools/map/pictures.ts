// The map's pictures: each kind of zone from straight above, with light from the north-west, as on paper maps.
//
//   cargo run --release -p format --example above -- <folder> <zone.wshard>...
//   node tools/map/pictures.ts <folder> [--big <other folder>]
//
// The first line looks at the zones' files, without a graphics card. This one lights what that found, writes
// `menu/above.webp` in the zone's folder, 512 x 512, and `map.txt` beside it, which has what the map has to know before the pictures are
// there: a colour, the roads inside, how high things stand and where one can stand. `wshard traits` takes that along, and `tables` puts those of all zones together. `--big` leaves 1024 x 1024 PNGs for looking at.
// It needs `cwebp` (brew install webp). An author outside has `wshard map` for the same, with Chrome instead of it.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildOf, fromAbove, QUALITY, SIZE, type Told } from '../../packages/sdk/src/from-above.ts';
import { encodePng } from '../../packages/sdk/src/png.ts';
import { withRoads } from './roads.ts';

const [folder, ...more] = process.argv.slice(2), big = more[0] === '--big' ? more[1] : undefined;
if (!folder) throw new Error('Usage: pictures.ts <folder with *.above> [--big <folder>]');
const zones = process.env.ZONES ?? join(import.meta.dirname, '../../zones'), work = mkdtempSync(join(tmpdir(), 'above-'));
let bytes = 0;
try {
  if (big) mkdirSync(big, { recursive: true });
  for (const file of readdirSync(folder).filter((f) => f.endsWith('.above')).sort()) {
    const name = file.slice(0, -'.above'.length), one = fromAbove(name, readFileSync(join(folder, file)), JSON.parse(readFileSync(join(folder, `${name}.json`), 'utf8')) as Told), png = join(work, `${name}.png`), out = join(zones, name, 'menu', 'above.webp');
    mkdirSync(join(zones, name, 'menu'), { recursive: true });
    writeFileSync(png, encodePng({ data: one.picture, width: SIZE, height: SIZE }));
    if (big) writeFileSync(join(big, `${name}.png`), encodePng({ data: one.at(1024), width: 1024, height: 1024 }));
    const run = spawnSync('cwebp', ['-quiet', '-m', '6', '-sharp_yuv', '-q', String(QUALITY), png, '-o', out], { stdio: 'inherit' });
    if (run.status !== 0) throw new Error(`cwebp failed: ${run.error?.message ?? run.status}. It comes with: brew install webp`);
    writeFileSync(join(zones, name, 'map.txt'), withRoads(one.map, join(zones, name)) + buildOf(join(zones, name)));
    bytes += statSync(out).size;
    console.log(`${name}: ${(statSync(out).size / 1024).toFixed(0)} KB, ${one.low} m to ${one.high} m`);
  }
} finally { rmSync(work, { recursive: true, force: true }); }
console.log(`all: ${(bytes / 1024).toFixed(0)} KB`);
if (bytes > 1e6) throw new Error('The pictures are over 1 MB together. Lower QUALITY');

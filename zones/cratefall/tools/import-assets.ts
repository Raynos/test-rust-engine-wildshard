// Copies what the zone uses of the room's pictures and models into assets/, from the commit in source.json:
//   node tools/import-assets.ts [--check]
// Files whose origin isn't stated are left in the room. --check only compares.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromRoom, UNSTATED } from '../src/files.ts';

const HOME = fileURLToPath(new URL('../assets/', import.meta.url)), check = process.argv.includes('--check');
const tex = ['bark', 'brass', 'capitan-cover', 'cobble', 'concrete', 'crate', 'crate2', 'cumulus', 'foliage', 'freight-standard', 'grassground', 'leaflitter', 'meadow-stems', 'metal', 'panel', 'paver', 'plate', 'redbrick', 'sand', 'tile'];
const both = ['baled-straw', 'foundry-freestone', 'foundry-limewash', 'foundry-masonry', 'hewn-timber', 'quarry-loam', 'quarry-slates', 'quarry-trackbed', 'woven-linen', 'yard-concrete', 'yard-planks'];
const files = [
  'draco/draco_decoder.wasm', 'draco/draco_wasm_wrapper.js', 'models/board.glb', 'models/board.webp', 'models/preview/board.webp',
  ...['coastal-cliff-map.webp', 'coastal-cliff-normalMap.webp', 'coastal-cliff.glb', 'fieldstone-map.webp', 'fieldstone-normalMap.webp', 'fieldstone-roughnessMap.webp', 'fieldstone.glb'].map((n) => `models/world/${n}`),
  ...tex.map((n) => `tex/${n}.webp`), ...both.flatMap((n) => [`tex/${n}.webp`, `tex/${n}-surface.webp`]), ...['capitan-cover', 'cumulus', 'freight-standard', 'meadow-stems'].map((n) => `tex/preview/${n}.webp`),
];
let size = 0, wrong = 0;
for (const f of files) {
  if (UNSTATED.includes(f)) throw new Error(`${f}: its origin isn't stated`);
  const b = fromRoom(f); if (!b) throw new Error(`${f}: not in the room`); size += b.length;
  const same = existsSync(HOME + f) && readFileSync(HOME + f).equals(b); if (same) continue;
  if (check) { wrong++; console.log('differs from the room:', f); } else { mkdirSync(dirname(HOME + f), { recursive: true }); writeFileSync(HOME + f, b); }
}
console.log(`${files.length} files, ${(size / 1e6).toFixed(1)} MB${check ? `, ${wrong} differ` : ''}`); if (wrong) process.exit(1);

// Copies the room's own built files (trees, rocks, camp, bushes: all made by scripts in that room) from the pinned commit
// into assets/. It never overwrites: delete a file by hand first if it has to come again.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const zone = resolve(import.meta.dirname, '..'), { room, commit } = JSON.parse(readFileSync(join(zone, 'room.json'), 'utf8'));
const FILES = [
  'flora/trees-near.bin', 'flora/trees-mid.bin', 'flora/trees-far.bin',
  'flora/broadleaf_base.webp', 'flora/conifer_base.webp', 'flora/bark_poplar_base.webp', 'flora/bark_spruce_base.webp',
  'flora/broadleaf_nrm.webp', 'flora/conifer_nrm.webp', 'flora/bark_poplar_nrm.webp', 'flora/bark_spruce_nrm.webp',
  'rocks/cliffs.bin', 'rocks/crag-near.bin', 'rocks/crag.bin', 'rocks/rocks-near.bin', 'rocks/rocks.bin',
  'camp/camp-near.bin', 'camp/inside-near.bin', 'bushes/bushes.bin',
  'bodies/sheep-mid.glb', 'bodies/sheep/sheep-c-512.webp',
];
let bytes = 0, kept = 0;
for (const f of FILES) {
  const out = join(zone, 'assets', f);
  if (existsSync(out)) { kept++; continue; }
  const data = execFileSync('git', ['-C', resolve(zone, room), 'show', `${commit}:public/${f}`], { maxBuffer: 1 << 26 });
  mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, data, { flag: 'wx' }); bytes += data.length;
}
console.log(`${FILES.length - kept} files copied (${(bytes / 1e6).toFixed(1)} MB), ${kept} already there`);

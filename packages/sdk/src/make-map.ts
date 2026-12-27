// `wshard map <zone>`: what the world's map needs of a zone, from its cooked file: `menu/above.webp` and `map.txt` in the zone's folder.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { Chrome, SOFTWARE } from '../../shader/src/check/index.ts';
import { fromAbove, QUALITY, SIZE, type Told } from './from-above.ts';
import { program } from './kit.ts';
import { encodePng } from './png.ts';
import { findZone, repoRoot } from './run.ts';

/** Runs in the page. */
async function toWebp({ png, quality }: { png: string; quality: number }): Promise<string> {
  const picture = new Image(); picture.src = `data:image/png;base64,${png}`; await picture.decode();
  const canvas = document.createElement('canvas'); canvas.width = picture.width; canvas.height = picture.height; canvas.getContext('2d')!.drawImage(picture, 0, 0);
  return canvas.toDataURL('image/webp', quality / 100).split(',')[1]!;
}

/** Writes both files, and the map beside the built zone, so that nothing has to be built again for it. */
export async function makeMap(target: string): Promise<number> {
  // The files in out/ are called as the zone calls itself, which needn't be its folder's name.
  const { folder, file } = findZone(target), slug = /\bslug:\s*['"`]([a-z][a-z0-9-]*)['"`]/.exec(readFileSync(file, 'utf8'))?.[1] ?? basename(folder), root = repoRoot(folder), cooked = join(root, 'out', `${slug}.wshard`), above = program('above', root);
  if (!above.path) throw new Error(`The map is drawn from above by a program that isn't here: ${above.why}.\n  Fix: use a system that the kit has it for, or say where one is with WSHARD_ABOVE`);
  if (!existsSync(cooked)) throw new Error(`There is no ${cooked} to draw a map from.\n  Fix: npx wshard build ${target}`);
  const work = mkdtempSync(join(tmpdir(), 'above-'));
  try {
    const run = spawnSync(above.path, [work, cooked], { encoding: 'utf8' });
    if (run.status !== 0) throw new Error(`The map wasn't drawn: ${(run.stderr || String(run.error?.message ?? run.signal)).trim()}\n  Fix: build the zone again with this version of the kit`);
    const one = fromAbove(slug, readFileSync(join(work, `${slug}.above`)), JSON.parse(readFileSync(join(work, `${slug}.json`), 'utf8')) as Told);
    const chrome = await Chrome.start(SOFTWARE).catch((e: Error): never => { throw new Error(`The map's picture needs Chrome to become a WebP: ${e.message}.\n  Fix: install Chrome, or say where it is: CHROME=<its path>`); });
    let webp: string; try { webp = await chrome.run(toWebp, { png: encodePng({ data: one.picture, width: SIZE, height: SIZE }).toString('base64'), quality: QUALITY }); } finally { await chrome.stop(); }
    const bytes = Buffer.from(webp, 'base64');
    mkdirSync(join(folder, 'menu'), { recursive: true });
    writeFileSync(join(folder, 'menu', 'above.webp'), bytes); writeFileSync(join(folder, 'map.txt'), one.map); writeFileSync(join(root, 'out', `${slug}.map`), one.map);
    console.log(`${slug} from above: menu/above.webp, ${SIZE} x ${SIZE}, ${bytes.length.toLocaleString('en-US')} bytes, and map.txt. Heights ${one.low} m to ${one.high} m, roads ${one.roads} letters`);
    return 0;
  } finally { rmSync(work, { recursive: true, force: true }); }
}

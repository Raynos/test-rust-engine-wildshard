// The room's pictures and models. Those whose origin is stated are in assets/ (see assets/SOURCES.md). The rest stay in the room
// and are read from there, out of the commit in source.json, whatever its folder holds today.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ZONE = fileURLToPath(new URL('../', import.meta.url)), source = JSON.parse(readFileSync(`${ZONE}source.json`, 'utf8')) as { room: string; commit: string };
/** The room's folder: beside this repository, or wherever CRATEFALL_ROOM says. */
export const ROOM = process.env.CRATEFALL_ROOM ?? fileURLToPath(new URL(`../../${source.room}/`, new URL('../', import.meta.url)));
/** Files whose origin the room doesn't state. They are not copied into this repository. */
export const UNSTATED = ['models/world/kit.glb', ...['foundry-standards', 'highland-flags', 'highland-herbs', 'highland-tracery', 'quarry-limestone', 'quarry-pines'].flatMap((n) => [`tex/${n}.webp`, `tex/preview/${n}.webp`])];

/** The quarry behind the arena's windows, a picture the room took of itself (its tools/highland/bake-hall-horizon.mjs). Read from the room as well. */
export const OWN = ['tex/titan-yard-horizon.webp'];

/** One file of the room as it was in the pinned commit, or null if it had none by that name. */
export function fromRoom(path: string): Buffer | null {
  const git = (...a: string[]): Buffer => execFileSync('git', ['-C', ROOM, ...a], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
  try { git('cat-file', '-e', source.commit); } catch {
    throw new Error(`cratefall: ${path} is read from the clean room, and ${ROOM} doesn't hold its commit ${source.commit.slice(0, 7)}. Put the room there, or name its folder in CRATEFALL_ROOM. Its origin isn't stated, so it isn't copied into this repository: see zones/cratefall/assets/SOURCES.md.`);
  }
  try { return git('show', `${source.commit}:public/${path}`); } catch { return null; }
}
/** A file the room asks for, from assets/ or from the room. */
export function fileOf(path: string): Buffer | null {
  const here = `${ZONE}assets/${path}`; if (existsSync(here)) return readFileSync(here);
  return UNSTATED.includes(path) || OWN.includes(path) ? fromRoom(path) : null;
}

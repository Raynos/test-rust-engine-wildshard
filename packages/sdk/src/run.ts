// Runs a zone's code and writes its pack. The CLI and the tests both come through here.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Zone, type ZoneDefinition } from './author.ts';
import { isFingerprint } from './fingerprint.ts';
import { installGuards } from './guard.ts';
import { lower, type Lowering } from './lower.ts';
import { checkMissed, watchFiles } from './missing.ts';
import { encodePack, type Variant } from './pack.ts';
import { checkPack, openPack, type OpenPack } from './read.ts';
import { setZoneFolder } from './texture.ts';

export interface RunOptions { variant?: Variant; /** Shaders that aren't ported yet are drawn grey and listed as losses. */ rough?: boolean; source?: string }

/** Builds a zone that is already loaded. */
export async function runZone(zone: ZoneDefinition, options: RunOptions = {}): Promise<Lowering> {
  const { identity } = zone, author = new Zone(identity.slug, identity.seed ?? 1, options.variant ?? 'full'), restore = installGuards(), unwatch = watchFiles();
  author.traits.called = identity.name ?? '';
  try {
    await zone.build(author);
    author.losses.push(...checkMissed(author.absent));
    return lower(identity, author, identity.source ?? options.source ?? 'none', options.rough);
  } finally { unwatch(); restore(); }
}

/** A pack in memory, as if read from a file. */
export const reopen = ({ pack, data }: Lowering): OpenPack => openPack(Buffer.concat(encodePack(pack, data)));
/** Every fault the reader finds in a fresh build. */
export const faultsOf = (built: Lowering): string[] => checkPack(reopen(built));

/** The folder and the zone.ts in it, from a folder, a file or a slug such as `glowfen`. */
export function findZone(name: string): { folder: string; file: string } {
  const home = dirname(fileURLToPath(import.meta.url));     // so a slug works from any folder
  for (const guess of [resolve(name), join(repoRoot(process.cwd()), 'zones', name), join(repoRoot(home), 'zones', name)]) {
    const file = existsSync(guess) && statSync(guess).isDirectory() ? join(guess, 'zone.ts') : guess;
    if (existsSync(file) && statSync(file).isFile()) return { folder: dirname(file), file };
  }
  throw new Error(`There is no zone at ${name}.\n  Fix: give a folder that holds a zone.ts, such as mill, or make one with \`wshard new <slug>\``);
}

/** What a zone calls itself, which needn't be its folder's name: the files in out/ are called so. */
export const slugOf = (file: string): string => /\bslug:\s*['"`]([a-z][a-z0-9-]*)['"`]/.exec(readFileSync(file, 'utf8'))?.[1] ?? basename(dirname(file));

/** The top of the workspace; packs go in its out/ folder. */
export function repoRoot(from: string): string {
  for (let at = resolve(from); ; at = dirname(at)) {
    if (existsSync(join(at, 'pnpm-workspace.yaml')) || existsSync(join(at, '.git'))) return at;
    if (dirname(at) === at) return resolve(from);
  }
}

/** What lies with a zone for the page alone. The pack has none of it, so it is the same without. */
const PAGE = ['menu', 'map.txt', 'credits.txt'];
/** A hash of the zone's own files, for zones that don't name a commit. */
function sourceHash(folder: string): string {
  const hash = createHash('sha256'), skip = new Set(['node_modules', 'out', 'test', 'tmp', ...PAGE]);
  const walk = (at: string): void => {
    for (const entry of readdirSync(at, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (skip.has(entry.name) || entry.name.startsWith('.') || isFingerprint(entry.name)) continue;
      const path = join(at, entry.name);
      if (entry.isDirectory()) walk(path); else if (entry.isFile()) hash.update(`${relative(folder, path)}\0`).update(readFileSync(path));
    }
  };
  walk(folder);
  return `sha256:${hash.digest('hex').slice(0, 16)}`;
}

/** Loads zone.ts with the guards already on, because modules may do work as they load. */
export async function buildZone(file: string, options: RunOptions = {}): Promise<Lowering> {
  const folder = dirname(file), source = sourceHash(folder), restore = installGuards(), unwatch = watchFiles();
  setZoneFolder(folder);
  try {
    const module = await import(pathToFileURL(file).href) as { default?: ZoneDefinition };
    if (typeof module.default?.build !== 'function') throw new Error(`${file} does not export a zone.\n  Fix: export default defineZone({ slug: '...' }, (zone) => { ... })`);
    return await runZone(module.default, { source, ...options });
  } finally { unwatch(); restore(); }
}

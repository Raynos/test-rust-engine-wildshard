// Does a pack have its half of the roads? A zone's own build doesn't add them, `tools/world/world.ts ring` does, and nobody may
// cook a zone for the grid without them:
//   node tools/changed/roads.ts <pack> [<pack> ...]
// Ends with 1 if any piece is missing in any pack.
import { readPack } from '../../packages/sdk/src/read.ts';

const SIDES = ['north', 'east', 'south', 'west'], CORNERS = ['north-west corner', 'north-east corner', 'south-west corner', 'south-east corner'];
/** What every zone gets, whatever its land is like. Lips and cliffs depend on the land, so they aren't here. */
export const PIECES = [...SIDES.flatMap((s) => [`asphalt, ${s}`, `kerb, ${s}`, `verge, ${s}`]), ...CORNERS.flatMap((c) => [`ring, ${c}`, `kerb, ${c}`, `island, ${c}`, `verge, ${c}`])];
/** A verge also says how it lies: `verge low, east`, `verge north-west, south-east corner`. */
const plain = (name: string): string => name.replace(/^verge [a-z-]+, /, 'verge, ');
export const missing = (names: Iterable<string>): string[] => { const has = new Set([...names].map(plain)); return PIECES.filter((p) => !has.has(p)); };

/** Says what a pack lacks, or nothing. Only what is placed counts, not a mesh that nobody uses. */
export function lacks(file: string, { pack } = readPack(file)): string | undefined {
  const gone = missing(pack.instances.filter((g) => g.xf.n > 0).map((g) => pack.meshes[g.mesh].name));
  if (gone.length) return `NO ROADS: ${file} lacks ${gone.length} of ${PIECES.length} pieces (${gone.slice(0, 3).join('; ')}${gone.length > 3 ? '; ...' : ''}). Add them with tools/world/world.ts ring, before anything else.`;
}

if (import.meta.main) {
  const files = process.argv.slice(2); let bad = !files.length;
  if (bad) console.error('roads.ts <pack> [<pack> ...]');
  for (const file of files) { const said = lacks(file); if (said) bad = true; console.log(said ?? `roads: all ${PIECES.length} pieces, ${file}`); }
  process.exit(bad ? 1 : 0);
}

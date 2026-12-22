// Shows that the copied room makes the same shapes as the room itself: builds the world from both sources in Node with the
// same chance, and compares a hash of every mesh's points, and of where each copy stands.
//   node --experimental-transform-types tools/prove.ts <the clean room's folder>
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../src/node-world.ts';
import { rng } from '../src/chance.ts';
import { Physics } from '../src/cuts/solids.ts';

const theirs = process.argv[2]; if (!theirs) throw new Error('say where the clean room is');
// The room's imports leave out `.ts`, and three.js must be the one copy both sides share.
registerHooks({ resolve(name, context, next) {
  if (name.startsWith('.') && context.parentURL?.startsWith('file:')) { const at = new URL(name, context.parentURL), file = fileURLToPath(at); for (const end of ['.ts', '/index.ts']) if (!/\.[cm]?[jt]s$|\.json$/.test(file) && existsSync(file + end)) return next(at.href + end, context); }
  if (name === 'three') return next(name, { ...context, parentURL: import.meta.url });
  return next(name, context);
}, load(url, context, next) {
  const got = next(url, context); if (!url.includes(theirs) || !got.source) return got;
  return { ...got, source: String(got.source).replaceAll('import.meta.env.BASE_URL', "'room:/'").replaceAll('import.meta.env', '({})') };
} });
// Its baked rock comes from its own public folder.
const web = globalThis.fetch; globalThis.fetch = (async (at: any, o?: any) => (String(at).startsWith('room:/') ? new Response(readFileSync(`${theirs}/public/${String(at).slice(6).split('?')[0]}`)) : web(at, o))) as typeof fetch;

interface Made { copies: Map<string, string[]>; singles: Map<string, Set<number>> }
async function shapes(src: string): Promise<Made> {
  const from = (p: string): Promise<any> => import(pathToFileURL(`${src}/${p}`).href), [{ Terrain }, { buildWorld }] = [await from('world/terrain.ts'), await from('world/world.ts')];
  const chance = Math.random, quiet = console.info; Math.random = rng('brasscap'); console.info = () => {};
  const terrain = new Terrain(); await terrain.load(); const world = buildWorld(terrain, new Physics(), () => {}); Math.random = chance; console.info = quiet;
  const out = new Map<string, string[]>(), singles = new Map<string, Set<number>>();
  for (const root of [terrain.group, world.group]) root.traverse((o: any) => {
    if (!o.isMesh) return; const h = createHash('sha256'), P = o.geometry.attributes.position.array, I = o.geometry.index?.array;
    h.update(new Uint8Array(P.buffer, P.byteOffset, P.byteLength)); if (I) h.update(new Uint8Array(I.buffer, I.byteOffset, I.byteLength));
    const name = String(o.userData.cost ?? o.name ?? ''), shape = h.digest('hex').slice(0, 16), list = out.get(name) ?? []; out.set(name, list);
    if (!o.isInstancedMesh) {   // cut into other pieces on either side, so triangle by triangle
      const bits = new Uint32Array(P.buffer, P.byteOffset, P.length), n = I?.length ?? P.length / 3; let tris = singles.get(name); if (!tris) singles.set(name, (tris = new Set()));
      for (let t = 0; t < n; t += 3) { let a = 0x811c9dc5, b = 0x1234567; for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) { const v = bits[(I ? I[t + k] : t + k) * 3 + c]!; a = Math.imul(a ^ v, 0x01000193) ^ (a >>> 15); b = Math.imul(b + v, 0x85ebca6b) ^ (b >>> 13); } tris.add((a >>> 0) * 0x200000 + ((b >>> 0) & 0x1fffff)); }
      return;
    }
    for (let i = 0; i < o.count; i++) list.push(`${shape} ${createHash('sha256').update(new Uint8Array(o.instanceMatrix.array.slice(i * 16, i * 16 + 16).buffer)).digest('hex').slice(0, 16)}`);
  });
  return { copies: out, singles };
}
const mine = await shapes(fileURLToPath(new URL('../src/room', import.meta.url))), their = await shapes(`${theirs}/src`), ours = mine.copies, room = their.copies;
// The room keeps some copies again in lists of their own, for shadows and for far away: a copy counts once for each place.
let same = 0, only = 0, extra = 0; const all = createHash('sha256');
for (const name of [...new Set([...ours.keys(), ...room.keys()])].sort()) {
  const a = new Set(ours.get(name)), b = new Set(room.get(name)), place = (h: string): string => h.split(' ')[1] ?? h, here = new Set([...a].map(place));
  all.update([...a].sort().join()); const own = [...a].filter((h) => !b.has(h)).length, lacking = [...new Set([...b].map(place))].filter((h) => !here.has(h)).length;
  same += a.size - own; only += own; extra += lacking; if (own || lacking) console.log(`${name || '(no name)'}: ${own} only here, ${lacking} places only in the room`);
}
console.log(`${same} different copies are the same in both, ${only} are only here, ${extra} places are only in the room; ours together ${all.digest('hex').slice(0, 16)}`);
for (const [name, a] of mine.singles) {
  const b = their.singles.get(name) ?? new Set(), both = [...a].filter((t) => b.has(t)).length;
  console.log(`${name || '(no name)'}: ${both} different triangles are the same in both, ${a.size - both} are only here, ${b.size - both} only in the room`);
}

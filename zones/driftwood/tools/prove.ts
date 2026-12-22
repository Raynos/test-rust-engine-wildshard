// Shows that the copied room makes the same shapes as the room itself: builds the world from both sources in Node with the same chance, and
// compares every triangle and every scattered copy, number for number.
//   node --experimental-transform-types tools/prove.ts <the clean room's folder, at the commit in source.json>
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../src/node-world.ts';
import { DAY_PHASE, SEA } from '../shaders/common.ts';
import { rng } from '../src/chance.ts';

const theirs = process.argv[2]; if (!theirs) throw new Error('say where the clean room is');
// The room's imports leave out `.ts`, and three.js must be the one copy both sides share.
registerHooks({ resolve(name, context, next) {
  if (name.startsWith('.') && context.parentURL?.startsWith('file:')) { const at = new URL(name, context.parentURL), file = fileURLToPath(at); if (!/\.[cm]?[jt]s$|\.json$/.test(file)) for (const end of ['.ts', '/index.ts']) if (existsSync(file + end)) return next(pathToFileURL(file + end).href, context); }
  if (name === 'three' || name.startsWith('three/')) return next(name, { ...context, parentURL: import.meta.url });
  return next(name, context);
}, load(url, context, next) {
  const got = next(url, context); if (!fileURLToPath(url.startsWith('file:') ? url : 'file:///').startsWith(theirs) || !got.source) return got;
  let text = String(got.source).replaceAll('import.meta.env.BASE_URL', "'room:/'").replaceAll('import.meta.env', '({})');
  // the room forgets what it sowed once its batches are made: keep the lists, as the copy does
  if (url.endsWith('/scatter.ts')) { const before = text; text = text.replace('    const cullDeep = typeof location', '    (this as any).lists = lists;\n    const cullDeep = typeof location'); if (text === before) throw new Error('the room\'s sower has changed'); }
  return { ...got, source: text };
} });
(globalThis as any).ProgressEvent ??= class extends Event {};
const web = globalThis.fetch; globalThis.fetch = (async (at: any, o?: any) => { const url = String(at?.url ?? at); return url.startsWith('room:/') ? new Response(readFileSync(`${theirs}/public/${url.replace(/^room:\/+/, '').split('?')[0]}`)) : web(at, o); }) as typeof fetch;

type Made = Map<string, Map<string, number>>;
async function shapes(src: string): Promise<Made> {
  const from = (p: string): Promise<any> => import(pathToFileURL(`${src}/${p}`).href), clock = globalThis.setTimeout, chance = Math.random, out: Made = new Map();
  const [{ GameWorld }, { buildTerrainMeshes }, { loadKit }, { buildSites }, { Scatter }, { buildShore }, { buildCliffRocks }] = [await from('world/world.ts'), await from('render/terrainMesh.ts'), await from('render/kit/pieces.ts'), await from('render/sites.ts'), await from('render/scatter.ts'), await from('render/shore.ts'), await from('render/cliffRocks.ts')];
  Math.random = rng('driftwood'); const world = new GameWorld(), land = world.terrain, terrain = buildTerrainMeshes(land), env = world.env;
  env.dayPhase = DAY_PHASE; for (env.tidePhase = .2; env.tide > SEA && env.tidePhase < .6;) env.tidePhase += .0005;
  await loadKit(); (globalThis as any).setTimeout = () => 0;
  const sites = buildSites(land), scatter = new Scatter(land), shore = buildShore(land), cliffs = buildCliffRocks(land); globalThis.setTimeout = clock; Math.random = chance;
  const count = (what: string, key: string): void => { const m = out.get(what) ?? new Map(); out.set(what, m); m.set(key, (m.get(key) ?? 0) + 1); };
  const lay = (what: string, root: any): void => root.traverse((o: any) => {
    const g = o.geometry; if (!g?.attributes.position || o.isInstancedMesh || o.isBatchedMesh) return; const P = g.attributes.position.array as Float32Array, bits = new Uint32Array(P.buffer, P.byteOffset, P.length), I = g.index?.array, n = I?.length ?? P.length / 3;
    for (let t = 0; t < n; t += 3) { let a = 0x811c9dc5, b = 0x1234567; for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) { const v = bits[(I ? I[t + k] : t + k) * 3 + c]; a = Math.imul(a ^ v, 0x01000193) ^ (a >>> 13); b = Math.imul(b ^ (v >>> 7) ^ (v << 9), 0x5bd1e995) ^ (b >>> 15); } count(what, `${a >>> 0} ${b >>> 0}`); }
  });
  lay('land above', terrain.upper); lay('land below', terrain.lower); lay('roots', terrain.roots); for (const s of sites) lay('buildings and props', s.mesh); lay('shore', shore); lay('cliff rocks', cliffs);
  for (const L of scatter.lists.values()) L.m.forEach((m: any, i: number) => count('scattered copies', createHash('sha256').update(`${L.type} ${L.variant} ${L.layer} ${m.elements.join()} ${L.c[i]?.getHex() ?? ''}`).digest('hex').slice(0, 20)));
  return out;
}
const mine = await shapes(fileURLToPath(new URL('../src/room', import.meta.url))), room = await shapes(`${theirs}/src`); let bad = 0;
for (const [what, a] of mine) {
  const b = room.get(what) ?? new Map(), total = (m: Map<string, number>): number => [...m.values()].reduce((s, v) => s + v, 0); let same = 0; for (const [k, n] of a) same += Math.min(n, b.get(k) ?? 0);
  bad += total(a) + total(b) - 2 * same; console.log(`${what}: ${same} the same in both, ${total(a) - same} only here, ${total(b) - same} only in the room`);
}
if (bad) process.exitCode = 1;

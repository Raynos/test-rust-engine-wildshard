// The width test: how many of the material graphs live zones ship today fit the new language.
//   node tools/width.ts [--plots] [--chrome] [--list]
// Reads the old repo (WILDSHARD, never written). Exits 1 if a graph that converts doesn't pass naga.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Chrome, checkGroups, compareWithGpu, groupWgsl, naga } from '../src/check/index.ts';
import { groupShaders, type Shader } from '../src/index.ts';
import { fromOldGraph, type OldGraph } from '../src/port/old-graph.ts';

const W = process.env.WILDSHARD ?? '/Users/raynos/projects/games/wildshard', flag = (f: string) => process.argv.includes(`--${f}`);
registerHooks({ resolve: (id, ctx, next) => (id.startsWith('@wildshard/format/') ? next(pathToFileURL(join(W, 'shard-format/src/format', `${id.slice(18)}.ts`)).href, ctx) : next(id, ctx)) });
const load = (p: string): Promise<any> => import(pathToFileURL(join(W, p)).href);
const { toonGraph } = await load('engine/src/client/engine/render/graph/presets.ts'), { ToonLookSchema } = await load('shard-format/src/format/materialFamilies.ts');
const v = await import(pathToFileURL(join(W, 'shard-format/node_modules/valibot/dist/index.mjs')).href);
const toon = toonGraph({ family: 'toon', colour: [1, 1, 1], vertexColours: true, faceted: false, doubleSided: false, roughness: 0.9, metalness: 0 }, v.parse(ToonLookSchema, {})) as OldGraph;

const like = (x: any): boolean => x && typeof x === 'object' && ['material', 'post', 'fog'].includes(x.kind) && x.nodes && x.stages;
function graphsOf(dir: string): OldGraph[] {
  const seen = new Map<string, OldGraph>();
  const visit = (x: any): void => { if (like(x)) seen.set(JSON.stringify(x), x); else if (x && typeof x === 'object') for (const y of Object.values(x)) visit(y); };
  const walk = (d: string): void => { for (const f of readdirSync(d).sort()) { const p = join(d, f), st = statSync(p); if (st.isDirectory()) walk(p); else if (st.size < 30e6) { const b = readFileSync(p); if (b[0] === 123 || b[0] === 91) try { visit(JSON.parse(b.toString('utf8'))); } catch { /* not JSON after all */ } } } };
  walk(dir); return [...seen.values()];
}
const zones = readdirSync(W).filter((d) => d.startsWith('shard-') && existsSync(join(W, d, 'out'))).flatMap((s) => readdirSync(join(W, s, 'out')).sort().map((z) => [z, join(W, s, 'out', z)] as const))
  .filter(([z, p]) => !z.startsWith('.') && z !== 'tars' && z !== 'proof-stranger' && statSync(p).isDirectory() && (flag('plots') || !z.startsWith('open-plot')));

const tally = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1), needs = new Map<string, number>(), changes = new Map<string, number>(), ops = new Set<string>(), okOps = new Set<string>(), chrome = flag('chrome') ? await Chrome.start() : undefined;
let total = 0, good = 0, same = 0, bad = 0; const sizes: number[] = [], drift: { zone: string; close: number; max: number; name: string; worst: unknown }[] = [], compile: number[] = [];
for (const [zone, dir] of zones) {
  const list = graphsOf(dir), out: Shader[] = []; total += list.length;
  list.forEach((g, i) => {
    const name = `g${i}`, r = fromOldGraph(name, g, { toon }), used = [...JSON.stringify(g).matchAll(/"op":"(\w+)"/g)].map((m) => m[1]); used.forEach((o) => ops.add(o));
    for (const c of r.needs) tally(needs, c.replace(/^this shader needs .*/, 'more than 4 extra numbers a point, with no room in the colour or uv').replace(/"\w+" step/, (x) => x));
    if (flag('list')) console.log(`  ${zone} ${name} ${r.shader ? `${r.shader.module.nodes} steps, ${r.shader.module.textures} textures` : 'NO'} ${[...r.needs, ...(r.shader?.info.over ?? [])].join(' | ')}`);
    if (!r.shader) return;
    const err = naga(groupWgsl([r.shader])); if (err) { bad++; console.log(`${zone} ${name}: naga says ${err.slice(0, 600)}`); return; }
    used.forEach((o) => okOps.add(o)); good++; if (!r.changes.length) same++; for (const c of r.changes) tally(changes, c.replace(/^\d+ of/, 'Some of').replace(/\([a-zA-Z]+Colour\)|"[^"]+" /g, '')); sizes.push(r.shader.module.nodes); out.push(r.shader);
  });
  const pack = groupShaders(out); let line = '';
  if (chrome && out.length) {
    const c = await checkGroups(out, chrome); for (const x of c.groups) { if (x.chrome) { bad++; line += ` Chrome: ${x.chrome.slice(0, 200)}`; } else compile.push(x.compile!); }
    for (const a of await compareWithGpu(out, chrome, 128)) drift.push({ zone, name: a.name, close: a.close, max: a.max, worst: a.error ?? a.worst });
  }
  console.log(`${zone}: ${out.length} of ${list.length} convert, ${pack.groups.length} groups.${line}${pack.over.length ? ` Over: ${pack.over.length}` : ''}`);
  if (flag('list')) for (const x of pack.over) console.log(`    ${x.slice(0, 220)}`);
}
await chrome?.stop();
const show = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).forEach(([k, n]) => console.log(`  ${String(n).padStart(3)}  ${k}`)), q = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
console.log(`\n${good} of ${total} graphs convert (${same} with nothing changed); ${okOps.size} of ${ops.size} operations seen in ones that do. ${bad} failed a check.`);
console.log(`Steps: median ${q(sizes, 0.5)}, 90% ${q(sizes, 0.9)}, largest ${q(sizes, 1)}; over 600: ${sizes.filter((x) => x > 600).length}, over 1,200: ${sizes.filter((x) => x > 1200).length}.`);
console.log('What the rest need (a graph can need several):'); show(needs); console.log('What changes in the ones that convert:'); show(changes);
if (drift.length) { console.log(`CPU against GPU, 128 inputs each: ${drift.filter((d) => d.close === 1).length} of ${drift.length} always within 1/255; mean share within ${(100 * drift.reduce((s, d) => s + d.close, 0) / drift.length).toFixed(2)}%.`); for (const d of drift.filter((x) => x.close < 0.97).sort((a, b) => a.close - b.close).slice(0, 25)) console.log(`  ${d.zone} ${d.name} ${(d.close * 100).toFixed(0)}% ${JSON.stringify(d.worst)}`); console.log(`Group compile ms: median ${q(compile, 0.5)}, 90% ${q(compile, 0.9)}, largest ${q(compile, 1)}`); }
process.exitCode = bad ? 1 : 0;

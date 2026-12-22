// How the engine would group a pack's shaders: node tools/groups.ts [driftwood|driftwood.travel]
import { readFileSync } from 'node:fs';
const all = new Map<string, any>();
for (const f of ['land', 'things', 'water', 'sky']) for (const t of Object.values(await import(`../shaders/${f}.ts`)) as any[]) for (const s of t?.module ? [t] : Object.values(t ?? {}) as any[]) if (s?.module?.wgsl) all.set(s.module.name, s.module);
for (const m of all.values()) console.log(String(m.nodes).padStart(5), m.name);
const LIMIT = 1200, SIZE = 8, bytes = readFileSync(new URL(`../../../out/${process.argv[2] ?? 'driftwood'}.wspack`, import.meta.url)), pack = JSON.parse(bytes.subarray(16, 16 + bytes.readUInt32LE(8)).toString());
const states = new Map<string, Set<string>>();
for (const m of pack.materials) { const s = pack.shaders[m.surface.shader].name; if (s === 'sky') continue; const k = `${m.alpha ?? 'opaque'} ${m.side ?? 'front'}`; (states.get(k) ?? states.set(k, new Set()).get(k)!).add(s); }
let groups = 0;
for (const [k, set] of states) {
  const bins: { n: number; steps: number }[] = [];
  for (const s of [...set].sort((a, b) => all.get(b).nodes - all.get(a).nodes)) { const n = all.get(s).nodes; let g = bins.find((q) => q.n < SIZE && q.steps + n <= LIMIT); if (!g) bins.push((g = { n: 0, steps: 0 })); g.n++; g.steps += n; }
  groups += bins.length; console.log(k, [...set].join(', '), '->', bins.length, 'groups', bins.map((g) => g.steps).join(' + '), 'steps');
}
console.log(`${all.size} shaders, ${[...all.values()].reduce((a, m) => a + m.nodes, 0)} steps, ${groups} groups and the sky`);

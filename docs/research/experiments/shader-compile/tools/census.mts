import { validateGraph, MAX_GRAPH_BUDGET } from '/Users/raynos/projects/games/wildshard/shard-format/src/format/materialGraph.ts';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs'; import { join } from 'node:path';
const W = '/Users/raynos/projects/games/wildshard';
const like = (v: any) => v && typeof v === 'object' && ['material', 'post', 'fog'].includes(v.kind) && v.nodes && v.stages;
const q = (a: number[], p: number) => a.length ? a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))] : 0;
const allOps: Record<string, number> = {}; let grand = 0;
for (const s of readdirSync(W).filter((d) => d.startsWith('shard-') && existsSync(join(W, d, 'out')))) for (const z of readdirSync(join(W, s, 'out'))) {
  const dir = join(W, s, 'out', z); if (!statSync(dir).isDirectory() || z === 'tars') continue;
  const seen = new Map<string, any>(); 
  const visit = (v: any) => { if (like(v)) { seen.set(JSON.stringify(v), v); return; } if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v === 'object') Object.values(v).forEach(visit); };
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f), st = statSync(p); if (st.isDirectory()) walk(p); else if (st.size < 30e6) { const b = readFileSync(p); const c = b[0]; if (c !== 123 && c !== 91) continue; try { visit(JSON.parse(b.toString('utf8'))); } catch {} } } };
  walk(dir);
  const K: any = { material: 0, post: 0, fog: 0 }, n: number[] = [], i: number[] = [], sm: number[] = []; let bad = 0; const errs = new Set<string>(); let disp = 0, light = 0, loop = 0, tex = 0, bytes = 0, outline = 0;
  for (const [j, g] of seen) { K[g.kind]++; bytes += j.length; const r: any = validateGraph(g, { budget: MAX_GRAPH_BUDGET, declaredBudget: true } as any); if (!r.ok) { bad++; errs.add(String(r.errors[0]).slice(0, 80)); } else { n.push(r.cost.nodes); i.push(r.cost.instructions); sm.push(r.cost.samplers); }
    if (g.stages['vertex.offset'] || g.stages['vertex.position'] || g.stages['vertex.clip']) disp++; if (g.stages.lighting) light++; if (g.stages.outline) outline++; if (/"op":"loop"/.test(j)) loop++; if (/"op":"texture/.test(j)) tex++;
    for (const m of j.matchAll(/"op":"(\w+)"/g)) allOps[m[1]] = (allOps[m[1]] || 0) + 1; }
  grand += seen.size; console.log(z, 'graphs', seen.size, JSON.stringify(K), 'KB', Math.round(bytes / 1024), 'nodes med/max', q(n, .5), q(n, 1), 'instr med/p90/max', q(i, .5), q(i, .9), q(i, 1), 'samp max', q(sm, 1), 'disp', disp, 'light', light, 'outline', outline, 'loop', loop, 'tex', tex, 'bad', bad, [...errs].slice(0, 2)); }
console.log('total', grand); console.log(Object.entries(allOps).sort((a, b) => b[1] - a[1]).map((x) => x.join(':')).join(' '));

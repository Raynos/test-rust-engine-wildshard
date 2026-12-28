// Ports captured WebGL programs and reports what each still needs.
//   node tools/programs.ts [all.json or .gz] [--pick 385,387] [--room settings.ts] [--chrome] [--list] [--wgsl dir]
// `--room`: what the shared GLSL of these programs means in this engine. The file's default export gives it for a program's vertex text,
// as docs/research/experiments/shader-programs/room.ts does for the capture beside it.
// Without a file it reads the capture in docs/research/experiments/shader-programs. The file is a list of { zone, k, v, f, names, types, transparent }: v and f are the two GLSL texts.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { attribute, groupShaders, vec4, type Shader } from '../src/index.ts';
import { checkGroups, compareWithGpu } from '../src/check/index.ts';
import { Chrome } from '../src/check/chrome.ts';
import { groupWgsl } from '../src/check/engine.ts';
import { naga } from '../src/check/naga.ts';
import { fromGlsl, type GlslOptions } from '../src/port/index.ts';

const arg = (k: string) => { const i = process.argv.indexOf(k); return i < 0 ? undefined : process.argv[i + 1]; }, has = (k: string) => process.argv.includes(k);
const file = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : fileURLToPath(new URL('../../../docs/research/experiments/shader-programs/all.json.gz', import.meta.url));
const list = JSON.parse((file.endsWith('.gz') ? gunzipSync(readFileSync(file)) : readFileSync(file)).toString()) as { zone: string; k: string; v: string; f: string; names: string[]; types: string[]; transparent: boolean }[];
const pick = arg('--pick')?.split(',').map(Number) ?? list.map((_, i) => i), good: Shader[] = [], tally = new Map<string, number>();
const kind = (s: string) => s.replace(/"[^"]*"/g, '"…"').replace(/\d+/g, 'N').replace(/\(.*\)$/, '').trim();
const settings = arg('--room');
if (has('--room') && !settings?.endsWith('.ts')) { console.error('--room wants the file with the settings: --room settings.ts'); process.exit(2); }
const room: (vertex: string) => GlslOptions = settings ? (await import(pathToFileURL(resolve(settings)).href)).default : () => ({});
let own = 0;
for (const i of pick) {
  const p = list[i]; if (!p.types.some((t) => /ShaderMaterial/.test(t))) continue; own++;
  const r = fromGlsl(`p${i}`, p.v, p.f, { ...room(p.v), alpha: p.transparent ? 'blend' : undefined, side: /DOUBLE_SIDED/.test(p.f) ? 'double' : 'front', sky: /gl_Position\s*=[^;]*\.xyww|dome/.test(p.v + p.names.join()) });
  if (r.shader) good.push(r.shader); else for (const t of new Set(r.todo.map((q) => kind(q.what)))) tally.set(t, (tally.get(t) ?? 0) + 1);
  if (has('--list')) {
    console.log(`${i} ${p.names[0].slice(0, 60)}: ${r.shader ? `${r.shader.module.nodes} steps, ${r.shader.module.textures} textures, move ${r.shader.info.offset}, ${r.fill.length ? `to fill: ${r.fill.join(' ')}` : 'nothing to fill'}${r.shader.info.over.length ? ` OVER ${r.shader.info.over[0].slice(0, 60)}` : ''}` : 'NOT YET'}`);
    for (const t of r.todo) console.log(`    ${t.stage} ${t.line}: ${t.what.slice(0, 200)}`);
    if (r.shader) for (const c of r.changes) console.log(`    ~ ${c.slice(0, 160)}`);
  }
  const dir = arg('--wgsl'); if (dir && r.shader) { mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/p${i}.wgsl`, r.shader.module.wgsl); }
}
console.log(`\n${good.length} of ${own} programs port with nothing left to do.`);
for (const [k, n] of [...tally].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`${String(n).padStart(5)}  ${k}`);
// one shader for every kind of thing: fixing the number that picks the kind leaves a small shader for each
if (has('--split')) for (const i of pick) {
  const p = list[i]; if (!/attribute vec4 aMat;/.test(p.v)) continue;
  const sizes = new Map<string, number>(); let none = 0; const m = attribute('aMat_yzw', 'vec3');
  for (let b = 0; b < 256; b++) { const r = fromGlsl('kind', p.v, p.f, { ...room(p.v), attributes: { aMat: vec4(b / 255, m) } }); if (r.shader) sizes.set(r.shader.module.hash, r.shader.module.nodes); else none++; }
  const s = [...sizes.values()].sort((a, b) => a - b); console.log(`${i} split by aMat.x: ${s.length} different shaders for 256 kinds, middle ${s[s.length >> 1]} steps, largest ${s.at(-1)}, ${s.filter((x) => x > 600).length} over 600${none ? `, ${none} not ported` : ''}`);
}
const fit = good.filter((s) => s.module.nodes <= 1200), pack = groupShaders(fit); let bad = 0;
for (const s of good) { const e = naga(groupWgsl([s])); if (e) { bad++; console.log(`  ${s.module.name}: naga says ${e.slice(0, 500)}`); } }
console.log(`naga refuses ${bad}. ${good.filter((s) => s.info.over.length).length} are over a limit. ${pack.groups.length} groups.`);
if (has('--chrome') && good.length) {
  const chrome = await Chrome.start();
  try {
    for (const g of (await checkGroups(fit, chrome)).groups) console.log(`  group of ${g.shaders.length}: ${g.chrome ?? `compiled in ${g.compile} ms, first draw ${g.first} ms`}`);
    for (const d of await compareWithGpu(good, chrome, 128)) console.log(`  ${d.name}: ${d.error ?? `${(d.close * 100).toFixed(1)}% within 1/255${d.close < 1 ? ` ${JSON.stringify(d.worst)}` : ''}`}`);
  } finally { await chrome.stop(); }
}

// Bakes a pack into a coverage tree: node tools/fartrial/bake.ts village [pack name]
// THIN=1 bakes only trees and two-sided things, into <zone>-leaves; solid.ts makes triangles of the rest.
// ASK=1..4 places a cell, KEEP_ALL=1 keeps what nobody can see from outside, WAYS and GAP_CM set the rays that decide it.
import { execFileSync } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chrome } from '../flight/src/chrome.ts';
import { here, isThin, repo, serve, store } from './serve.ts';
const [zone = 'village', name = `${zone}.travel`] = process.argv.slice(2), thin = !!process.env.THIN, out = join(store, zone + (thin ? '-leaves' : '')), path = join(repo, 'out', `${name}.wspack`);
mkdirSync(out, { recursive: true });
const file = openSync(path, 'r'), read = (at: number, n: number): Buffer => { const b = Buffer.alloc(n); readSync(file, b, 0, n, at); return b; };
const n = read(0, 16).readUInt32LE(8), pack = JSON.parse(read(16, n).toString()), base = 16 + Math.ceil(n / 16) * 16;
const floats = (r: any, per: number): Float32Array => { const b = read(base + r.at, r.n * per * 4); return new Float32Array(b.buffer, b.byteOffset, r.n * per); };
const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], lines: string[] = [], left: Record<string, number> = {};
const sizes = pack.meshes.map((m: any) => { const p = floats(m.pos, 3), b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { b[i % 3] = Math.min(b[i % 3]!, p[i]!); b[i % 3 + 3] = Math.max(b[i % 3 + 3]!, p[i]!); } return b; });
for (const g of pack.instances) {
  const m = pack.materials[g.material], mesh = pack.meshes[g.mesh];
  // Movers stay triangles; small plants have faded long before; see-through things need a look of their own.
  const why = (g.mover ?? -1) >= 0 ? 'mover' : g.far === 'none' ? 'near only' : g.kind === 'plant' ? 'small plant' : m.alpha !== 'opaque' ? m.alpha : thin && !isThin(g, m) ? 'solid' : '';
  if (why) { left[why] = (left[why] ?? 0) + mesh.idx.n / 3 * g.xf.n; continue; }
  const xf = floats(g.xf, 12), b = sizes[g.mesh];
  for (let i = 0; i < g.xf.n; i++) for (let a = 0; a < 3; a++) { let lo = xf[i * 12 + a * 4 + 3]!, hi = lo; for (let k = 0; k < 3; k++) { const x = xf[i * 12 + a * 4 + k]!; lo += Math.min(x * b[k], x * b[k + 3]); hi += Math.max(x * b[k], x * b[k + 3]); } box[a] = Math.min(box[a]!, lo); box[a + 3] = Math.max(box[a + 3]!, hi); }
  const at = (r: any): number => r?.at ?? -1;
  lines.push([mesh.pos.at, mesh.pos.n, at(mesh.nrm), at(mesh.uv), at(mesh.col), mesh.idx.at, mesh.idx.n, g.xf.at, g.xf.n, at(g.tint), g.space ?? 0, g.material, +(m.side === 'double'), ...(mesh.extra ?? []).flatMap((e: any) => [e.data.at, e.size])].join('\t'));
}
closeSync(file);
writeFileSync(join(out, 'box.json'), JSON.stringify(box));
writeFileSync(join(out, 'manifest.txt'), [[path, base, ...box].join('\t'), pack.spaces.map((s: any) => (s.sun?.dir ?? [0, 1, 0]).join(',')).join('\t'), ...lines].join('\n'));
console.log(zone, 'box', box.map((v) => v.toFixed(1)).join(' '), 'left out', JSON.stringify(left));
const baker = join(store, 'bake');
execFileSync('/opt/homebrew/opt/rustup/bin/rustc', ['-O', '--edition', '2024', '-C', 'target-cpu=native', '-o', baker, join(here, 'bake.rs')], { stdio: 'inherit' });
execFileSync('nice', [baker, 'cells', join(out, 'manifest.txt'), out], { stdio: 'inherit' });
const { port, close } = await serve(), chrome = await Chrome.start({ headed: false, width: 320, height: 200, flags: ['--enable-unsafe-webgpu'] });
try {
  await chrome.goto(`http://127.0.0.1:${port}/?zone=${zone}&pack=${name}&still&time=10`);
  if (!await chrome.waitFor('!!window.__ready || !!window.__error', 300_000)) throw new Error('the viewer did not start: ' + JSON.stringify(chrome.console));
  const start = Date.now(), told = await chrome.evaluate(`(async () => { try { return String(await __bake('${zone}${thin ? '-leaves' : ''}')) + (window.__error ? ' ERROR ' + __error : ''); } catch (e) { return 'ERROR ' + (e?.stack ?? e); } })()`);
  console.log('asked the shaders:', told, `${((Date.now() - start) / 1000).toFixed(1)} s`); if (String(told).includes('ERROR')) process.exit(1);
} finally { await chrome.close(); close(); }
execFileSync('nice', [baker, 'tree', out], { stdio: 'inherit' });
console.log('pages', (statSync(join(out, 'pages.bin')).size / 1e6).toFixed(1), 'MB');

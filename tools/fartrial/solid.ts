// The solid part of a zone as plain triangles, at the engine's own error steps: node tools/fartrial/solid.ts village
// Everything that is neither a tree nor two-sided, merged and simplified as one mesh. Each point takes the colour of the
// 1 m cell it stands in, from an earlier full bake of the zone. Stands in for the cook's merged far mesh.
import { closeSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isThin, repo, store } from './serve.ts';
const [zone = 'village', name = `${zone}.travel`] = process.argv.slice(2), file = openSync(join(repo, 'out', `${name}.wspack`), 'r'), read = (at: number, n: number): Buffer => { const b = Buffer.alloc(n); readSync(file, b, 0, n, at); return b; };
const require = createRequire(join(repo, 'node_modules/.pnpm/node_modules/x.js')), { MeshoptSimplifier: simplifier } = await import(pathToFileURL(require.resolve('meshoptimizer')).href); await simplifier.ready;
const n = read(0, 16).readUInt32LE(8), pack = JSON.parse(read(16, n).toString()), base = 16 + Math.ceil(n / 16) * 16;
const bytes = (r: any, per: number): ArrayBuffer => { const b = read(base + r.at, r.n * per * 4); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
// Points that stand in the same place are one point, or no edge would have two sides.
const same = new Map<string, number>(), pos: number[] = [], idx: number[] = [];
for (const g of pack.instances) {
  const m = pack.materials[g.material], mesh = pack.meshes[g.mesh];
  if ((g.mover ?? -1) >= 0 || g.far === 'none' || g.kind === 'plant' || m.alpha !== 'opaque' || isThin(g, m)) continue;
  const p = new Float32Array(bytes(mesh.pos, 3)), t = new Uint32Array(bytes(mesh.idx, 1)), xf = new Float32Array(bytes(g.xf, 12));
  for (let c = 0; c < g.xf.n; c++) {
    const x = xf.subarray(c * 12, c * 12 + 12), id = new Uint32Array(mesh.pos.n);
    for (let i = 0; i < mesh.pos.n; i++) {
      const w = [0, 1, 2].map((a) => x[a * 4]! * p[i * 3]! + x[a * 4 + 1]! * p[i * 3 + 1]! + x[a * 4 + 2]! * p[i * 3 + 2]! + x[a * 4 + 3]!), k = w.map((v) => Math.round(v * 256)).join();
      let at = same.get(k); if (at === undefined) { at = pos.length / 3; pos.push(...w); same.set(k, at); }
      id[i] = at;
    }
    for (let i = 0; i < t.length; i += 3) { const [a, b, d] = [id[t[i]!]!, id[t[i + 1]!]!, id[t[i + 2]!]!]; if (a !== b && b !== d && a !== d) idx.push(a, b, d); }
  }
}
closeSync(file);
// Colours, by cell, from above.
const cells = readFileSync(join(store, zone, 'cells.bin')), owner = readFileSync(join(store, zone, 'owner.bin')), looks = readFileSync(join(store, zone, 'looks.bin')), sums = new Float64Array(cells.length / 20 * 4);
for (let i = 0; i < owner.length / 8; i++) { const cell = owner.readUInt32LE(i * 8) >> 1, w = owner.readFloatLE(i * 8 + 4); for (let k = 0; k < 3; k++) sums[cell * 4 + k]! += looks.readFloatLE(i * 16 + k * 4) * w; sums[cell * 4 + 3]! += w; }
const colour = new Map<string, number[]>(); for (let i = 0; i < cells.length / 20; i++) colour.set([0, 1, 2].map((a) => cells.readInt16LE(i * 20 + a * 2)).join(), [0, 1, 2].map((k) => sums[i * 4 + k]! / Math.max(1e-6, sums[i * 4 + 3]!)));
const points = Float32Array.from(pos), first = Uint32Array.from(idx), all: number[] = [], parts: { error: number; start: number; count: number }[] = [];
console.log(`${first.length / 3} solid triangles, ${points.length / 3} points`);
const used = new Map<number, number>(), out: number[] = [];
for (const error of [0.5, 1, 2, 4, 8, 16]) {
  const [less] = simplifier.simplify(first, points, 3, 0, error, ['ErrorAbsolute', 'Prune']) as [Uint32Array, number], start = all.length;
  for (const v of less) { let at = used.get(v); if (at === undefined) { at = out.length / 6; used.set(v, at); const p = [0, 1, 2].map((a) => points[v * 3 + a]!), c = p.map(Math.floor); out.push(...p, ...(colour.get(c.join()) ?? colour.get([c[0], c[1]! - 1, c[2]].join()) ?? colour.get([c[0], c[1]! + 1, c[2]].join()) ?? [.1, .12, .05])); } all.push(at); }
  parts.push({ error, start, count: less.length }); console.log(`within ${error} m: ${less.length / 3} triangles`);
}
writeFileSync(join(store, zone, 'solid.bin'), Buffer.concat([Buffer.from(Float32Array.from(out).buffer), Buffer.from(Uint32Array.from(all).buffer)]));
writeFileSync(join(store, zone, 'solid.json'), JSON.stringify({ points: out.length / 6, parts }));

// A map of the packed zone for laying roads: the height of the sand, and what stands on it at road height.
//   node tools/road-map.ts <pack slug> <out.json>    then tools/road-map.py draws it
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const [slug = 'signal-dunes', out = 'map.json'] = process.argv.slice(2);
const buf = readFileSync(fileURLToPath(new URL(`../../../out/${slug}.wspack`, import.meta.url))), size = buf.readUInt32LE(8), pack = JSON.parse(buf.subarray(16, 16 + size).toString()), base = 16 + Math.ceil(size / 16) * 16;
const f32 = (r: any, n: number): Float32Array => new Float32Array(buf.buffer.slice(buf.byteOffset + base + r.at, buf.byteOffset + base + r.at + r.n * n * 4)), u32 = (r: any): Uint32Array => new Uint32Array(buf.buffer.slice(buf.byteOffset + base + r.at, buf.byteOffset + base + r.at + r.n * 4));
const N = 501, land = new Float32Array(N * N).fill(-999), rock = new Uint8Array(N * N), thing = new Uint8Array(N * N), who = new Map<number, string>();
function triangles(g: any, each: (p: number[][]) => void): void {
  const m = pack.meshes[g.mesh], P = f32(m.pos, 3), I = u32(m.idx), X = f32(g.xf, 12);
  for (let c = 0; c < g.xf.n; c++) { const x = X.subarray(c * 12, c * 12 + 12), at = (i: number): number[] => [0, 4, 8].map((r) => x[r] * P[i * 3] + x[r + 1] * P[i * 3 + 1] + x[r + 2] * P[i * 3 + 2] + x[r + 3]); for (let t = 0; t < I.length; t += 3) each([at(I[t]), at(I[t + 1]), at(I[t + 2])]); }
}
/** Every whole metre under a triangle, and its height there; small ones count at their middle. */
function cells([a, b, c]: number[][], each: (x: number, z: number, y: number) => void): void {
  const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]); let any = false;
  if (Math.abs(d) > 1e-9) for (let z = Math.ceil(Math.min(a[2], b[2], c[2])); z <= Math.max(a[2], b[2], c[2]); z++) for (let x = Math.ceil(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
    const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / d, v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / d; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) { any = true; each(x, z, a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1])); }
  }
  if (!any) for (const p of [a, b, c]) each(Math.round(p[0]), Math.round(p[2]), p[1]);
}
const spot = (x: number, z: number): number => (Math.abs(x) > 250 || Math.abs(z) > 250 ? -1 : (z + 250) * N + x + 250);
for (const g of pack.instances) if (pack.materials[g.material].name === 'sand') triangles(g, (t) => cells(t, (x, z, y) => { const k = spot(x, z); if (k >= 0) land[k] = Math.max(land[k], y); }));
for (const g of pack.instances) { const m = pack.materials[g.material].name as string; if (m === 'sand' || m === 'pool') continue; const stone = /rock|stone|range/.test(m) && !/^stone/.test(m); triangles(g, (t) => cells(t, (x, z, y) => { const k = spot(x, z); if (k < 0) return; const h = y - land[k]; if (h > .3 && h < 4) { (stone ? rock : thing)[k] = 1; who.set(k, pack.meshes[g.mesh].name); } })); }
writeFileSync(out, JSON.stringify({ N, land: [...land].map((v) => +v.toFixed(2)), rock: [...rock], thing: [...thing], who: [...who] }));

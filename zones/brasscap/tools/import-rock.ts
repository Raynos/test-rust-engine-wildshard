// Packs what the room's own tools have made and its repository leaves out or holds beside the code: the baked rock (public/world, by its `npm run bake`)
// into assets/world, without the pieces that lie wholly past the zone's edge, and its packs of models (public/packs) into assets/packs,
// and the woodcuts of its bills into assets/.
// Usage: node tools/import-rock.ts [<the room's folder, if not the one in room.json>]
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

const zone = resolve(import.meta.dirname, '..'), room = process.argv[2] ? resolve(process.argv[2]) : resolve(zone, JSON.parse(readFileSync(join(zone, 'room.json'), 'utf8')).room), out = join(zone, 'assets/world'), packs = join(zone, 'assets/packs');
const read = (n: string): Buffer => readFileSync(join(room, 'public/world', n)), m = JSON.parse(read('manifest.json').toString());
/** Bytes a point, or a number of the index, takes in each file. */
const POINTS = { 'terrain.pos.bin': 12, 'terrain.att.bin': 4, 'terrain.west.bin': 1 }, all = Object.fromEntries([...Object.keys(POINTS), 'terrain.idx.bin'].map((n) => [n, { from: read(n), kept: [] as Buffer[] }])), chunks: unknown[] = [];
let vo = 0, io = 0;
for (const c of m.chunks) {
  if (c.max[0] < 0 || c.max[2] < 0 || c.min[0] > 500 || c.min[2] > 500) continue;
  for (const [n, size] of Object.entries(POINTS)) all[n]!.kept.push(all[n]!.from.subarray(c.vo * size, (c.vo + c.v) * size));
  all['terrain.idx.bin']!.kept.push(all['terrain.idx.bin']!.from.subarray(c.io * 2, (c.io + c.i) * 2));
  chunks.push({ ...c, vo, io }); vo += c.v; io += c.i;
}
const { stream: _stream, ...ground } = m;   // (the order it is streamed in is the room's own business)
const files: Record<string, Buffer> = { 'manifest.json': Buffer.from(JSON.stringify({ ...ground, verts: vo, indices: io, chunks })), ...Object.fromEntries(Object.entries(all).map(([n, a]) => [n, Buffer.concat(a.kept)])), 'height.bin': read('height.bin'), 'probe.bin': read('probe.bin'),
  // (the land past the edge, for the picture src/beyond.ts paints of it)
  ...Object.fromEntries(['far.pos.bin', 'far.att.bin', 'far.idx.bin', 'far.map.bin'].map((n) => [n, read(n)])) };
mkdirSync(out, { recursive: true }); mkdirSync(packs, { recursive: true });
for (const [name, b] of Object.entries(files)) writeFileSync(join(out, `${name}.br`), brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } }));
const names = readdirSync(join(room, 'public/packs')).filter((f) => /^[a-z]+\.pack$/.test(f)); for (const f of names) copyFileSync(join(room, 'public/packs', f), join(packs, f));
for (const f of ['wanted.png', 'cuts.webp']) copyFileSync(join(room, 'public', f), join(zone, 'assets', f));
console.log(`${chunks.length} of ${m.chunks.length} pieces, ${vo} points, ${io / 3} triangles; ${names.length} packs`);

// Packs the room's baked rock (its own tools/bake, about 12 MB) into assets/world, without the pieces that lie wholly past the zone's edge.
// Usage: node tools/import-rock.ts              Needs the room's public/world, which its `npm run bake` makes.
//        node tools/import-rock.ts <folder>     The travel version's rock, baked by `node tools/bake/bake.ts <folder> travel`:
//                                               only the pieces that differ go into assets/travel, for src/cuts/files.ts to put back.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';

const travel = process.argv[2], zone = resolve(import.meta.dirname, '..'), room = travel ? resolve(travel) : resolve(zone, JSON.parse(readFileSync(join(zone, 'room.json'), 'utf8')).room, 'public/world'), out = join(zone, travel ? 'assets/travel' : 'assets/world');
const read = (n: string): Buffer => readFileSync(join(room, n));
const m = JSON.parse(read('manifest.json').toString()), pos = read('terrain.pos.bin'), att = read('terrain.att.bin'), idx = read('terrain.idx.bin');
const kept: { pos: Buffer[]; att: Buffer[]; idx: Buffer[] } = { pos: [], att: [], idx: [] }, chunks: unknown[] = [];
let vo = 0, io = 0;
// The full version's pieces, to know which ones the travel version shares with it: `use` is the place in its list, -1 for one of its own.
const known = new Map<string, number>(), cut = (c: { v: number; i: number; vo: number; io: number }, p: Buffer, a: Buffer, x: Buffer): [Buffer, Buffer, Buffer] => [p.subarray(c.vo * 12, (c.vo + c.v) * 12), a.subarray(c.vo * 4, (c.vo + c.v) * 4), x.subarray(c.io * 2, (c.io + c.i) * 2)], name = (b: Buffer[]): string => b.reduce((h, q) => h.update(q), createHash('sha256')).digest('hex');
if (travel) { const old = (n: string): Buffer => brotliDecompressSync(readFileSync(join(zone, 'assets/world', `${n}.br`))), [p, a, x] = ['terrain.pos.bin', 'terrain.att.bin', 'terrain.idx.bin'].map(old); JSON.parse(old('manifest.json').toString()).chunks.forEach((c: any, k: number) => known.set(name(cut(c, p, a, x)), k)); }
for (const c of m.chunks) {
  if (c.max[0] < 0 || c.max[2] < 0 || c.min[0] > 500 || c.min[2] > 500) continue;
  const piece = cut(c, pos, att, idx), use = known.get(name(piece)) ?? -1;
  if (use < 0) { kept.pos.push(piece[0]); kept.att.push(piece[1]); kept.idx.push(piece[2]); }
  chunks.push({ ...c, vo, io, ...(travel && { use }) }); vo += c.v; io += c.i;
}
mkdirSync(out, { recursive: true });
const files: Record<string, Buffer> = { 'manifest.json': Buffer.from(JSON.stringify({ ...m, verts: vo, indices: io, chunks })), 'terrain.pos.bin': Buffer.concat(kept.pos), 'terrain.att.bin': Buffer.concat(kept.att), 'terrain.idx.bin': Buffer.concat(kept.idx), 'height.bin': read('height.bin'), 'probe.bin': read('probe.bin') };
for (const [name, b] of Object.entries(files)) { const z = brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } }); writeFileSync(join(out, `${name}.br`), z); console.log(name, b.length, z.length); }
console.log(`${chunks.length} of ${m.chunks.length} pieces, ${vo} points, ${io / 3} triangles${travel ? `; ${kept.pos.length} pieces of its own` : ''}`);

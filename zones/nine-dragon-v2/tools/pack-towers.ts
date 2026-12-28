// The blocks of houses that the room sets behind its districts (their towers.bin, and what two of them reckon on the spot: the import's `pack`), as one file of the zone's own: assets/towers.br, 12 whole numbers a block, and assets/towers.json, whose they are.
//   node tools/pack-towers.ts <room folder> <import-things' file>
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants, gunzipSync } from 'node:zlib';
import { newest, noted } from '../src/lists.ts';

/** what the numbers are, each for all blocks before the next: the middle, half sizes and turn in 1/64 m and 1/16384 of a turn, kind, seed, lamp + 1 (0: none), and the root of the colour */
const EACH = 12, STEP = 64, SPAN = 200, from = `${process.argv[2]}/src/districts/`, lists: { district: string; awake: boolean; round: boolean; n: number }[] = [], rows: number[][] = [], lamps: number[][] = [];
const newer = newest('pack-towers', process.argv[3]!);
type Pack = { n: number; span: number; wide: number; round: boolean };
const sources: { district: string; all: ArrayBuffer; said: Record<string, Pack[]> }[] = [];
for (const district of readdirSync(from).sort()) {
  if (!existsSync(`${from}${district}/towers.bin`)) continue;
  const b = gunzipSync(readFileSync(`${from}${district}/towers.bin`));
  sources.push({ district, all: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, said: JSON.parse(readFileSync(`${from}${district}/towers.json`, 'utf8')) as Record<string, Pack[]> });
}
// (those have no file: their lists are in the finished scene, in the same numbers)
{
  const raw = readFileSync(`${process.argv[3]}.own.bin`), own = JSON.parse(readFileSync(`${process.argv[3]}.own.json`, 'utf8')) as { district: string; name: string; pack?: Pack; shape: { numbers: Record<string, [number, number, string, number, number]> } }[]; let got = 0;
  for (const o of own) if (o.pack) { const parts = ([['iAt', 8], ['iSize', 8], ['iLamp', 8], ['iTurn', 4], ['iDye', 4], ['iTint', 4]] as const).map(([k, long]) => { const at = o.shape.numbers[k]![3]; return raw.subarray(at, at + o.pack!.n * long); }), b = Buffer.concat(parts); got++; sources.push({ district: o.district, all: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, said: { awake: [o.pack] } }); }
  if (!got) throw new Error('the import has no houses that a district reckons on the spot: West Market and Porters\' Row have some');
}
for (const { district, all, said } of sources) {
  let o = 0;
  for (const [name, packs] of Object.entries(said)) for (const p of packs) {
    if (name !== 'awake' && name !== 'asleep') throw new Error(`${district} has a list '${name}', and nobody said how many homes are lit there`);
    const { n } = p, S = 32767, at = new Int16Array(all, o, n * 4), size = new Uint16Array(all, o + n * 8, n * 4), by = new Int16Array(all, o + n * 16, n * 4), turn = new Int16Array(all, o + n * 24, n * 2), dye = new Uint8Array(all, o + n * 28, n * 4), tint = new Uint8Array(all, o + n * 32, n * 4); o += n * 36;
    lists.push({ district, awake: name === 'awake', round: p.round, n });
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [0, 1, 2].map((k) => at[i * 4 + k]! / S * p.span) as [number, number, number], c = turn[i * 2]! / S, s = turn[i * 2 + 1]! / S; let lamp = 0;
      if (dye[i * 4]! + dye[i * 4 + 1]! + dye[i * 4 + 2]!) { // (each has its lamp on its own axes; there are few lamps, so here each stands once)
        const [a, u, w, high] = [0, 1, 2, 3].map((k) => by[i * 4 + k]! / S * SPAN) as [number, number, number, number], l = [x + a * c - w * s, y + u, z + a * s + w * c, high, ...dye.slice(i * 4, i * 4 + 3)];
        lamp = lamps.findIndex((q) => q.every((v, k) => Math.abs(v - l[k]!) < .1)) + 1; if (!lamp) lamp = lamps.push(l.map((v) => Math.round(v * 1000) / 1000));
      }
      rows.push([...[x, y, z].map((v) => Math.round(v * STEP)), ...[0, 1, 2].map((k) => Math.max(1, Math.round(size[i * 4 + k]! / 65535 * p.wide * STEP))), Math.round(Math.atan2(s, c) / Math.PI * 8192), Math.round(size[i * 4 + 3]! / 65535 * 16) + lamp * 16, Math.round(Math.max(0, at[i * 4 + 3]! / S) * 9173), ...tint.slice(i * 4, i * 4 + 3)]);
    }
  }
  if (o !== all.byteLength) throw new Error(`${district}: ${all.byteLength - o} bytes of its towers are left over`);
}
const flat = new Int16Array(rows.length * EACH); rows.forEach((r, i) => r.forEach((v, k) => { if (v < -32768 || v > 32767) throw new Error(`block ${i}: number ${k} is ${v}`); flat[k * rows.length + i] = v; }));
const bytes = brotliCompressSync(new Uint8Array(flat.buffer), { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }), assets = new URL('../assets/', import.meta.url);
writeFileSync(new URL('towers.br', assets), bytes); writeFileSync(new URL('towers.json', assets), `${JSON.stringify({ lists, lamps })}\n`); noted('pack-towers', newer);
console.log(rows.length, 'blocks behind', new Set(lists.map((l) => l.district)).size, 'districts,', lamps.length, 'lamps,', bytes.length, 'bytes');

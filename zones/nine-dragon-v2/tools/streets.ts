// What the streets round a place shine with, for the haze before it: the plain city's light in blocks of 16 m, as the room has it (its pages/city/day.ts, `blocks`): the mean of every second
// cell of 4 m, the roots of the light in red, green and blue, and the share of open sky. assets/streets.br: 32 x 32 x 32 of each, x first, then z, then y.
//   node tools/streets.ts <the folder where tools/light.ts kept what it worked out>
import { openSync, readSync, closeSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
import { BRICK, HOUR } from '../shaders/common.ts';
import { STREETS } from '../src/streets.ts';

const { n, side } = STREETS, N = 512 / BRICK.cell, by = side / BRICK.cell, sums = new Float64Array(n ** 3 * 4), out = new Uint8Array(n ** 3 * 4);
/** floor by floor, for the files are large */
const floors = (file: string, planes: number, each: (row: Float32Array, j: number) => void): void => { const f = openSync(`${process.argv[2]}/${file}.bin`, 'r'), b = Buffer.alloc(N * N * planes * 4); for (let j = 0; j < N; j++) { readSync(f, b, 0, b.length, j * b.length); each(new Float32Array(b.buffer, b.byteOffset, N * N * planes), j); } closeSync(f); };
const cells = Array.from({ length: N / 2 }, () => new Float32Array((N / 2) ** 2 * 4)), H = N / 2;
for (const [file, planes] of [['light-0-lamps', 3], ['light-0-bounce', 3], ['light-0-sky', 1]] as const) floors(file, planes, (row, j) => { const to = cells[j >> 1]!; for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) for (let c = 0; c < planes; c++) to[((k >> 1) * H + (i >> 1)) * 4 + (planes === 1 ? 3 : c)]! += row[(k * N + i) * planes + c]! / 8; });
cells.forEach((all, j) => { if (j & 1) return; for (let k = 0; k < H; k += 2) for (let i = 0; i < H; i += 2) { const o = (k * H + i) * 4, to = ((Math.floor(j * 2 / by) * n + Math.floor(k * 2 / by)) * n + Math.floor(i * 2 / by)) * 4; for (let c = 0; c < 4; c++) sums[to + c]! += (c === 3 ? all[o + c]! : Math.min(1, all[o + c]! / HOUR.most)) / 8; } });
sums.forEach((v, o) => { out[(o & 3) * n ** 3 + (o >> 2)] = Math.round(255 * ((o & 3) === 3 ? Math.min(1, v) : Math.sqrt(v))); });
const file = brotliCompressSync(out, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }); writeFileSync(new URL('../assets/streets.br', import.meta.url), file);
const mean = [0, 1, 2, 3].map((c) => out.subarray(c * n ** 3, (c + 1) * n ** 3).reduce((s, v) => s + v, 0) / n ** 3); console.log(file.length, 'bytes; mean of red, green, blue and open', mean.map((v) => v.toFixed(1)).join(', '));

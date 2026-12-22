// Cut: the room fetched its baked rock over the network. Here it is files in assets/, packed by tools/import-rock.ts.
// The travel version keeps only the pieces of rock its roads change (assets/travel); the others come from the full version's.
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { travel } from '../travel.ts';

const read = (path: string): Buffer => brotliDecompressSync(readFileSync(new URL(`../../assets/${path}.br`, import.meta.url)));
interface Piece { v: number; i: number; vo: number; io: number; use: number }
const SIZE: Record<string, (c: Piece) => [from: number, bytes: number]> = { 'terrain.pos.bin': (c) => [c.vo * 12, c.v * 12], 'terrain.att.bin': (c) => [c.vo * 4, c.v * 4], 'terrain.idx.bin': (c) => [c.io * 2, c.i * 2] };
export async function fetch(path: string): Promise<Response> {
  const name = path.replace(/^\/+world\//, '');
  if (!travel.on) return new Response(new Uint8Array(read(`world/${name}`)));
  const own = read(`travel/${name}`), size = SIZE[name]; if (!size) return new Response(new Uint8Array(own));
  const pieces = (n: string): Piece[] => JSON.parse(read(`${n}/manifest.json`).toString()).chunks, shared = read(`world/${name}`), from = pieces('world'); let at = 0;
  return new Response(new Uint8Array(Buffer.concat(pieces('travel').map((c) => { if (c.use >= 0) { const [a, n] = size(from[c.use]); return shared.subarray(a, a + n); } const n = size(c)[1]; return own.subarray(at, (at += n)); }))));
}

// `world.grain`: how the ground of each zone looks from close by, one file for the world. `format::coder::grain` reads it.
//
// 8 bytes of its name, how many rows and how many tiles, then rows of 40 bytes: the sum of the zone's file (`root_hash`, 32 bytes), a
// material and its tile. Then the tiles, 16 KB each.
import { closeSync, openSync, readSync } from 'node:fs';

const ROW = 40, TILE = 16384;
/** What the card has room for. */
export const MOST_TILES = 24;
interface Grain { head: Buffer; rows: { of: Buffer; material: number; tile: number }[]; tiles: Buffer[] }

/** The sum that stands in the head of a zone's file. */
export function rootOf(shard: string): Buffer {
  const sum = Buffer.alloc(32), file = openSync(shard, 'r');
  try { if (readSync(file, sum, 0, 32, 224) !== 32) throw new Error(`${shard} is cut short`); } finally { closeSync(file); }
  return sum;
}
function read(file: Buffer): Grain {
  const rows = file.readUInt32LE(8), tiles = file.readUInt32LE(12), from = 16 + ROW * rows;
  if (file.length !== from + TILE * tiles) throw new Error('the grain has another length than it says');
  return {
    head: file.subarray(0, 8),
    rows: Array.from({ length: rows }, (_, i) => { const at = 16 + ROW * i; return { of: file.subarray(at, at + 32), material: file.readUInt32LE(at + 32), tile: file.readUInt32LE(at + 36) }; }),
    tiles: Array.from({ length: tiles }, (_, i) => file.subarray(from + TILE * i, from + TILE * (i + 1))),
  };
}
function write(g: Grain): Buffer {
  const used = [...new Set(g.rows.map((r) => r.tile))].sort((a, b) => a - b), head = Buffer.alloc(8);
  if (used.length > MOST_TILES) throw new Error(`${used.length} tiles of grain, and the card has room for ${MOST_TILES}`);
  head.writeUInt32LE(g.rows.length, 0); head.writeUInt32LE(used.length, 4);
  const rows = g.rows.map((r) => { const b = Buffer.alloc(8); b.writeUInt32LE(r.material, 0); b.writeUInt32LE(used.indexOf(r.tile), 4); return Buffer.concat([r.of, b]); });
  return Buffer.concat([g.head, head, ...rows, ...used.map((i) => g.tiles[i]!)]);
}
/** The rows of this file alone, or null if there is none. */
export function only(file: Buffer, root: Buffer): Buffer | null {
  const g = read(file), rows = g.rows.filter((r) => r.of.equals(root));
  return rows.length ? write({ ...g, rows }) : null;
}
/** The rows of one zone file alone, for a file that was made from it and has the same ground, or null if there is none. */
export function moved(file: Buffer, from: Buffer, to: Buffer): Buffer | null {
  const g = read(file), rows = g.rows.filter((r) => r.of.equals(from)).map((r) => ({ ...r, of: to }));
  return rows.length ? write({ ...g, rows }) : null;
}
/** One file of several, with the rows of these zone files and no others. */
export function join(files: Buffer[], roots: Buffer[]): Buffer {
  const all: Grain = { head: files[0]!.subarray(0, 8), rows: [], tiles: [] };
  for (const g of files.map(read)) {
    const known = all.rows.map((r) => r.of);
    all.rows.push(...g.rows.filter((r) => roots.some((x) => x.equals(r.of)) && !known.some((x) => x.equals(r.of))).map((r) => ({ ...r, tile: r.tile + all.tiles.length })));
    all.tiles.push(...g.tiles);
  }
  return write(all);
}

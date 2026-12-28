// The world's own files that hold a part for each zone, where one zone's part comes in or goes. They are not made anew as a whole: the ground's
// grain would need the packs of all zones, and the ways take three minutes a zone. It only reads and joins bytes.
import { closeSync, openSync, readFileSync, readSync } from 'node:fs';

/** The sum by which a world, a grain and the ways know a zone's file: 32 bytes from here on (docs/format.md, 12). */
const ROOT = 224;
export function rootOf(zone: string): Buffer {
  const to = Buffer.alloc(32), file = openSync(zone, 'r');
  try { if (readSync(file, to, 0, 32, ROOT) !== 32) throw new Error(`${zone} is no zone's file`); return to; } finally { closeSync(file); }
}

// ---- world.ways, as `all` in crates/bots/src/ways.rs writes it: the length of a name, the name, the length of its ways, the ways

export function readWays(file: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  for (let at = 0; at < file.length;) {
    const from = at + 5 + file[at]!, name = file.toString('utf8', at + 1, from - 4);
    if (from > file.length) throw new Error('the ways are cut off');
    const end = from + file.readUInt32LE(from - 4);
    if (end > file.length || out.has(name)) throw new Error(`the ways of ${name} aren't whole, or are there twice`);
    out.set(name, file.subarray(from, end)); at = end;
  }
  return out;
}
export function writeWays(ways: ReadonlyMap<string, Uint8Array>): Buffer {
  return Buffer.concat([...ways].flatMap(([name, own]) => { const long = Buffer.alloc(4), called = Buffer.from(name); long.writeUInt32LE(own.byteLength); return [Buffer.from([called.length]), called, long, own]; }));
}

// ---- world.grain, crates/format/src/coder/grain.rs: a head of 16 bytes, rows of 40 (a zone's sum, its material, its tile), tiles of 128 x 128

const ROW = 40, TILE = 128 * 128;
/** The card has room for so many tiles, and nobody reads a file with more. */
export const TILES = 24;
export interface Row { of: Buffer; material: number; tile: number }
export function readGrain(file: Buffer): { rows: Row[]; tiles: Buffer[] } {
  if (file.length < 16 || file.toString('latin1', 0, 4) !== 'WSGR' || file.readUInt32LE(4) !== 1) throw new Error('it is no list of grain that this program knows');
  const rows = file.readUInt32LE(8), tiles = file.readUInt32LE(12), from = 16 + rows * ROW;
  if (file.length !== from + tiles * TILE) throw new Error("the list of grain isn't whole");
  return {
    rows: Array.from({ length: rows }, (_, i) => { const at = 16 + i * ROW; return { of: file.subarray(at, at + 32), material: file.readUInt32LE(at + 32), tile: file.readUInt32LE(at + 36) }; }),
    tiles: Array.from({ length: tiles }, (_, i) => file.subarray(from + i * TILE, from + (i + 1) * TILE)),
  };
}
export function writeGrain(rows: readonly Row[], tiles: readonly Uint8Array[]): Buffer {
  const head = Buffer.alloc(16 + rows.length * ROW);
  head.write('WSGR', 'latin1'); head.writeUInt32LE(1, 4); head.writeUInt32LE(rows.length, 8); head.writeUInt32LE(tiles.length, 12);
  rows.forEach((r, i) => { r.of.copy(head, 16 + i * ROW); head.writeUInt32LE(r.material, 48 + i * ROW); head.writeUInt32LE(r.tile, 52 + i * ROW); });
  return Buffer.concat([head, ...tiles]);
}
/** The world's grain with that of one zone behind it. Rows of files that aren't in the world any more go, `roots` has those that are, and so do
 *  tiles that nobody wears then. Nothing, if there isn't room for the new ones. */
export function joinGrain(world: Buffer, own: Buffer, roots: readonly Buffer[]): Buffer | undefined {
  const rows: Row[] = [], tiles: Buffer[] = [];
  for (const from of [readGrain(world), readGrain(own)]) {
    const now = new Map<number, number>();
    for (const r of from.rows) {
      if (!roots.some((k) => k.equals(r.of))) continue;
      const tile = from.tiles[r.tile]; if (!tile) throw new Error('a row of the grain names a tile that is not there');
      if (!now.has(r.tile)) now.set(r.tile, tiles.push(tile) - 1);
      rows.push({ ...r, tile: now.get(r.tile)! });
    }
  }
  return tiles.length > TILES ? undefined : writeGrain(rows, tiles);
}

/** What a text of the whole world says of each zone: its lines behind `zone <name>`. A world may have no such text. */
export function partsOf(path: string): Map<string, string> {
  let text = ''; try { text = readFileSync(path, 'utf8'); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  return new Map(text.split(/^zone /m).slice(1).map((p) => { const [name, ...lines] = p.split('\n'); return [name!.trim(), lines.join('\n').trimEnd()]; }));
}

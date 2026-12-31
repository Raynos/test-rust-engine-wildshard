// Do the ways of the page's own inhabitants fit the zones that go online with them? The page leaves out those of any other
// file, `Life::open` in crates/bots/src/life.rs, and then nobody lives in that zone and nothing on the screen says why.
// `world.ways` holds them all: the length of a zone's name, the name, the length of its ways, its ways.
import { closeSync, existsSync, openSync, readFileSync, readSync } from 'node:fs';
import { join } from 'node:path';

const START = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const MIX = [2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8];
const [CHUNK_START, CHUNK_END, PARENT, ROOT] = [1, 2, 4, 8];
type Last = [from: ArrayLike<number>, block: ArrayLike<number>, count: number, len: number, flags: number];

function press([from, block, count, len, flags]: Last): Uint32Array {
  const v = Uint32Array.of(...Array.from(from).slice(0, 8), ...START.slice(0, 4), count, 0, len, flags);
  let m = Array.from(block);
  const turn = (x: number, by: number) => (x >>> by) | (x << (32 - by));
  const g = (a: number, b: number, c: number, d: number, x: number, y: number) => {
    v[a] = v[a]! + v[b]! + x; v[d] = turn(v[d]! ^ v[a]!, 16); v[c] = v[c]! + v[d]!; v[b] = turn(v[b]! ^ v[c]!, 12);
    v[a] = v[a]! + v[b]! + y; v[d] = turn(v[d]! ^ v[a]!, 8); v[c] = v[c]! + v[d]!; v[b] = turn(v[b]! ^ v[c]!, 7);
  };
  for (let round = 0; round < 7; round++, m = MIX.map((i) => m[i]!)) {
    for (let i = 0; i < 4; i++) g(i, 4 + i, 8 + i, 12 + i, m[2 * i]!, m[2 * i + 1]!);
    for (let i = 0; i < 4; i++) g(i, 4 + ((i + 1) % 4), 8 + ((i + 2) % 4), 12 + ((i + 3) % 4), m[8 + 2 * i]!, m[9 + 2 * i]!);
  }
  return v.slice(0, 8).map((x, i) => x ^ v[8 + i]!);
}
/** The first 16 bytes of BLAKE3, which Node doesn't have: `hash16` in crates/format. */
export function hash16(bytes: Buffer): Buffer {
  const words = (at: number) => { const b = Buffer.alloc(64); bytes.copy(b, 0, at, Math.min(at + 64, bytes.length)); return Array.from({ length: 16 }, (_, i) => b.readUInt32LE(4 * i)); };
  const chunk = (from: number, to: number): Last => {
    let value: ArrayLike<number> = START;
    for (let at = from; ; at += 64) {
      const last = at + 64 >= to, one: Last = [value, words(at), from / 1024, Math.min(64, to - at), (at === from ? CHUNK_START : 0) | (last ? CHUNK_END : 0)];
      if (last) return one;
      value = press(one);
    }
  };
  const tree = (from: number, to: number): Last => {
    if (to - from <= 1024) return chunk(from, to);
    // The left side has the most whole chunks that are a power of two and leave something for the right one.
    const middle = from + 1024 * 2 ** Math.floor(Math.log2((to - from - 1) / 1024));
    return [START, [...press(tree(from, middle)), ...press(tree(middle, to))], 0, 64, PARENT];
  };
  const last = tree(0, bytes.length), out = Buffer.alloc(16);
  last[4] |= ROOT;
  press(last).slice(0, 4).forEach((x, i) => out.writeUInt32LE(x, 4 * i));
  return out;
}

/** What one of the world's texts says of a zone: `part` in crates/bots/src/data.rs. */
function part(text: string, zone: string): string {
  if (!text.startsWith('zone ')) return '';
  for (const t of text.slice(5).split('\nzone ')) {
    const end = t.indexOf('\n');
    if (end >= 0 && t.slice(0, end).trim() === zone) return t.slice(end + 1);
  }
  return '';
}
/** The mark of a zone's ways: the first half of its file's `root_hash`, and what the world says of its winds, water and lifts. */
export const markOf = (root: Buffer, texts: string[], zone: string): Buffer => Buffer.concat([root, hash16(Buffer.from(texts.map((t) => `${part(t, zone).trimEnd()}\0`).join('')))]);

/** The marks in a file of ways, by the zones' names: `all` in crates/bots/src/ways.rs. */
export function marksIn(ways: Buffer): Map<string, Buffer> {
  const marks = new Map<string, Buffer>();
  for (let at = 0; at < ways.length;) {
    const from = at + 1 + ways[at]!, name = ways.toString('utf8', at + 1, from), len = from + 4 <= ways.length ? ways.readUInt32LE(from) : Infinity;
    if (from + 4 + len > ways.length || ways.toString('latin1', from + 4, from + 11) !== 'WSWAYS1') throw new Error('the file of ways is cut short, or is none');
    if (!marks.has(name)) marks.set(name, ways.subarray(from + 12, from + 44));
    at = from + 4 + len;
  }
  return marks;
}

/** Each zone whose ways are missing or were made for something else, and what for. */
export function lacksWays(data: string, zones: string[], world = 'world'): string[] {
  const read = (end: string) => (existsSync(join(data, `${world}.${end}`)) ? readFileSync(join(data, `${world}.${end}`)) : Buffer.alloc(0));
  const marks = marksIn(read('ways')), texts = ['winds', 'water', 'carries'].map((e) => read(e).toString('utf8'));
  return zones.flatMap((zone) => {
    const root = Buffer.alloc(16), file = openSync(join(data, `${zone}.wshard`), 'r');
    readSync(file, root, 0, 16, 224);
    closeSync(file);
    const has = marks.get(zone), wants = markOf(root, texts, zone);
    if (!has) return [`${zone} has none`];
    if (!has.subarray(0, 16).equals(root)) return [`${zone}: made for another ${zone}.wshard`];
    return has.equals(wants) ? [] : [`${zone}: made for other winds, water or carries`];
  });
}

/** The same file with these zones' ways, new or in place of what it had. */
export function laid(ways: Buffer, own: Map<string, Buffer>): Buffer {
  const out: Buffer[] = [], left = new Map(own);
  const put = (name: string, body: Buffer): void => { const len = Buffer.alloc(4); len.writeUInt32LE(body.length); out.push(Buffer.from([Buffer.byteLength(name)]), Buffer.from(name), len, body); };
  for (let at = 0; at < ways.length;) {
    const from = at + 1 + ways[at]!, name = ways.toString('utf8', at + 1, from), to = from + 4 + ways.readUInt32LE(from);
    put(name, own.get(name) ?? ways.subarray(from + 4, to)); left.delete(name); at = to;
  }
  for (const [name, body] of left) put(name, body);
  return Buffer.concat(out);
}

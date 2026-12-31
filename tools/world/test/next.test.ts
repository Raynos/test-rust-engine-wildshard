import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { MOST_TILES, join as joined, moved, only, rootOf } from '../src/grain.ts';
import { lacksWays, laid, markOf, marksIn } from '../src/ways.ts';

const root = (n: number): Buffer => Buffer.alloc(32, n);
/** A grain with these rows: the zone's sum, and the number that fills its tile. */
function grain(rows: [number, number][]): Buffer {
  const head = Buffer.alloc(16, 'WSGRAIN1'); head.writeUInt32LE(rows.length, 8); head.writeUInt32LE(rows.length, 12);
  return Buffer.concat([head, ...rows.map(([of], i) => { const b = Buffer.alloc(8); b.writeUInt32LE(7, 0); b.writeUInt32LE(i, 4); return Buffer.concat([root(of), b]); }), ...rows.map(([, tile]) => Buffer.alloc(16384, tile))]);
}
const said = (file: Buffer): [number, number][] => Array.from({ length: file.readUInt32LE(8) }, (_, i) => [file[16 + 40 * i]!, file[16 + 40 * file.readUInt32LE(8) + 16384 * file.readUInt32LE(16 + 40 * i + 36)]!]);

test('a file with the same ground takes the grain of the one that it was made from', () => {
  const base = grain([[1, 11], [2, 12], [2, 13]]), own = moved(base, root(2), root(7))!;
  assert.deepEqual(own, grain([[7, 12], [7, 13]]));
  assert.equal(moved(base, root(5), root(7)), null);
});

test('the grain of a new file takes the place of the old one, and no tile stays that nobody uses', () => {
  const base = grain([[1, 11], [2, 12], [3, 13]]), own = only(grain([[9, 19], [4, 14]]), root(4))!;
  assert.deepEqual(said(own), [[4, 14]]);
  const now = joined([base, own], [root(1), root(3), root(4)]);
  assert.deepEqual(said(now), [[1, 11], [3, 13], [4, 14]]);
  assert.equal(now.readUInt32LE(12), 3);
  assert.deepEqual(joined([base, only(base, root(2))!], [1, 2, 3].map(root)), base, 'a zone that stays as it is has its rows once');
  assert.equal(only(base, root(5)), null);
  assert.throws(() => joined([grain(Array.from({ length: MOST_TILES + 1 }, (_, i) => [1, i]))], [root(1)]), /room for 24/);
});

test('ways are laid for one zone, and those for another file are found', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ways-'));
  try {
    const own = (zone: string, of: number, winds = ''): Buffer => Buffer.concat([Buffer.from('WSWAYS1\0'), markOf(root(of).subarray(0, 16), [winds && `zone ${zone}\n${winds}\n`, '', ''], zone), Buffer.from(`ways of ${zone}`)]);
    const zone = (name: string, of: number): void => writeFileSync(join(dir, `${name}.wshard`), Buffer.concat([Buffer.alloc(224), root(of)]));
    zone('hill', 1); zone('lake', 2);
    assert.deepEqual(rootOf(join(dir, 'hill.wshard')), root(1));
    writeFileSync(join(dir, 'world.winds'), 'zone lake\nblows\n');
    const base = laid(Buffer.alloc(0), new Map([['hill', own('hill', 1)], ['lake', own('lake', 3, 'blows')]]));
    writeFileSync(join(dir, 'world.ways'), base);
    assert.deepEqual(lacksWays(dir, ['hill', 'lake']), ['lake: made for another lake.wshard']);
    writeFileSync(join(dir, 'world.ways'), laid(base, new Map([['lake', own('lake', 2)]])));
    assert.deepEqual(lacksWays(dir, ['hill', 'lake']), ['lake: made for other winds, water or carries']);
    const good = laid(base, new Map([['lake', own('lake', 2, 'blows')]]));
    writeFileSync(join(dir, 'world.ways'), good);
    assert.deepEqual(lacksWays(dir, ['hill', 'lake']), []);
    assert.deepEqual([...marksIn(good).keys()], ['hill', 'lake']);
    assert.deepEqual(laid(base, new Map()), base);
  } finally { rmSync(dir, { recursive: true }); }
});

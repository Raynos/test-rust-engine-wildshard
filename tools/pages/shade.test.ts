// Does `prepare.ts` stop at a zone that would be too bright in the shade?
//   node --test tools/pages/shade.test.ts
// With DATA=<folder of a world> it looks at the tables that lie there, too.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { darkOf, lacksShade, shaded } from './shade.ts';

/** Tables as `Links::to_bytes` writes them, with nothing in them but the head and the shade numbers. */
function tables(dark: number[], parts = 9): Buffer {
  const part = (words: number[]) => { const b = Buffer.alloc(4 + 4 * words.length); b.writeUInt32LE(4 * words.length); words.forEach((w, i) => b.writeUInt32LE(w, 4 + 4 * i)); return b; };
  const rest = Array.from({ length: parts - 2 }, (_, i) => part(Array(i).fill(7)));
  return Buffer.concat([Buffer.from('WSTABLE1'), Buffer.alloc(40, 1), part(Array(12).fill(3)), ...rest, part(dark)]);
}

test('a zone that needs shade numbers goes online only with them', () => {
  for (const zone of ['wood', 'four-woods']) {
    assert.equal(lacksShade(zone, tables([0, 0x80ff20, 0])), '');
    assert.match(lacksShade(zone, tables([])), /holds no shade numbers: make .*\.shade/);
    assert.match(lacksShade(zone, tables([0, 0, 0])), /nothing loses light/);
    assert.match(lacksShade(zone, null), /has no tables/);
  }
});
test('the others may do without', () => {
  const traits = 'world 1\nhero spirit\nzone wood\ntraits 1\nmust hides shade\nzone shade\ntraits 1\ncalled must shade\nzone town\ntraits 1\nmust hides\nzone isle\ntraits 1\nmust shade\n';
  assert.deepEqual(shaded(traits), ['wood', 'isle']);
});
test('tables of another form are no yes', () => {
  assert.deepEqual(darkOf(tables([5, 6])), [5, 6]);
  assert.throws(() => darkOf(tables([5], 8)), /8 parts/);
  assert.throws(() => darkOf(tables([5, 6]).subarray(0, -2)), /cut short/);
  assert.throws(() => darkOf(Buffer.from('something else')), /no tables/);
});
const data = process.env.DATA;
test('the tables of a real world', { skip: !data }, () => {
  const all = shaded(readFileSync(join(data!, 'world.traits'), 'utf8'));
  assert.ok(all.length, 'no zone says that it must have shade numbers');
  for (const zone of all) {
    const file = join(data!, `${zone}.tables`);
    assert.equal(lacksShade(zone, existsSync(file) ? readFileSync(file) : null), '');
  }
});

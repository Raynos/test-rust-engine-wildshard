import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROCK } from '../shaders/rock.ts';
import { buried } from '../src/buried.ts';

/** The skin of a block, looking outwards, or inwards for a cave. */
function block(from: number, to: number, cave = false): { positions: number[]; indices: number[] } {
  const positions = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? to : from, i & 2 ? to : from, i & 4 ? to : from]);
  const out = [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5];
  return { positions, indices: cave ? out.map((_, i) => out[i - (i % 3) + [0, 2, 1][i % 3]!]!) : out };
}
const small = (x: number, y: number, z: number) => [[x, y, z], [x + .4, y, z + .1], [x + .1, y + .3, z + .2]] as [number, number, number][];

test('only what lies wholly in the rock is left out', () => {
  const inRock = buried({ chunks: [block(10, 60), block(40, 50, true)] } as any);
  assert.equal(inRock(small(24.3, 25.1, 23.7)), true, 'deep in the rock');
  assert.equal(inRock(small(44.3, 45.1, 43.7)), false, 'in the cave');
  assert.equal(inRock(small(14.3, 25.1, 23.7)), false, 'too near the edge of the zone');
  assert.equal(inRock(small(65.3, 25.1, 23.7)), false, 'beside the rock');
  assert.equal(inRock(small(24.3, 59.9, 23.7)), false, 'it looks out at the top');
  assert.equal(inRock(small(24.3, 59.69, 23.7)), false, 'less than three centimetres under the top');
});

test('every kind of ground with beds holds them calm near the ground', () => {
  for (const [name, { textures, code }] of Object.entries(ROCK)) if (textures.includes('strata')) assert.match(code, /smoothstep\(0\.0, 1\.0, @loud\(m, wp, sn, p\.dist\)\)/, name);
});

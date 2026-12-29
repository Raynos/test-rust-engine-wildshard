import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSoft } from '../src/cuts/soft.ts';
import { MeshBuilder } from '../src/room/chars/build.ts';
import { HOUSES, LADDERS } from '../src/room/world/houses.ts';
import { washing } from '../src/room/world/props/bunting.ts';

type P = [number, number, number];

test('whoever climbs down from the front roof isn\'t held by the washing, only its posts are solid', () => {
  const m = new MeshBuilder(), y = HOUSES.floor + 2.15, ends: P[] = [[88.6, y, 279.1], [94.8, y, 279.3]];
  washing(m, ends[0]!, ends[1]!, 4); // (as places/won.ts hangs it out)
  const at = (i: number): P => [m.pos[i * 3]!, m.pos[i * 3 + 1]!, m.pos[i * 3 + 2]!];
  const l = LADDERS.find((l) => l.id === 'front_roof')!; let cloth = 0, posts = 0;
  for (let i = 0; i < m.idx.length; i += 3) {
    const t = [0, 1, 2].map((k) => at(m.idx[i + k]!));
    if (isSoft(t)) { cloth++; continue; }
    posts++;
    for (const [x, , z] of t) {
      assert.ok(ends.some((e) => Math.hypot(x - e[0], z - e[2]) < .1), `something solid hangs at ${x}, ${z}`);
      assert.ok(Math.hypot(x - l.x, z - l.z) > .7, 'a post stands in the way of the ladder');
    }
  }
  assert.ok(cloth > 40 && posts > 8, `${cloth} faces of cloth, ${posts} of posts`);
});

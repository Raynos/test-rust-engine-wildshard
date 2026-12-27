import assert from 'node:assert/strict';
import test from 'node:test';
import { uncrowded } from '../src/lamps.ts';

test('no more than eight lamps reach a place, none goes, and those that stand alone keep their reach', () => {
  const ring = Array.from({ length: 12 }, (_, i) => ({ x: Math.cos(i) * (11 + i), y: 0, z: Math.sin(i) * (11 + i), intensity: 20 + i, dist: 20 })), alone = { x: 200, y: 0, z: 0, intensity: 1, dist: 12 };
  const range = uncrowded([...ring, alone], 3);
  assert.equal(range[12], 12);
  assert.ok(range.every((r, i) => r >= [...ring, alone][i]!.dist * 0.4 - 0.02), String(range));
  for (const l of ring) assert.ok(ring.filter((o, i) => Math.hypot(o.x - l.x, o.z - l.z) < range[i]! + 3).length <= 8);
  assert.ok(range.some((r) => r < 20));
});

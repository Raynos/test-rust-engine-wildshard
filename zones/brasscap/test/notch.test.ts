import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { NOTCH, patch } from '../src/notch.ts';

const land = (points: readonly (readonly number[])[]): Mesh => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(points.flat()), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(points.length * 3), 3)); g.setAttribute('aTone', new BufferAttribute(Float32Array.from(points, (_, i) => i / 8), 1)); return new Mesh(g); };

test('the notch in the east cliff is closed from both sides, by points the land has', () => {
  const g = patch([land(NOTCH)]), p = g.attributes.position!, I = [...g.index!.array], side = [0, 0];
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t]!, I[t + 1]!, I[t + 2]!], x = (p.getY(b) - p.getY(a)) * (p.getZ(c) - p.getZ(a)) - (p.getZ(b) - p.getZ(a)) * (p.getY(c) - p.getY(a));
    assert.equal(Math.sign(x), g.attributes.normal!.getX(a), 'a face looks where its normal says'); side[x > 0 ? 0 : 1]! += Math.abs(x) / 2;
  }
  const whole = Math.abs(NOTCH.reduce((s, q, i) => { const r = NOTCH[(i + 1) % NOTCH.length]!; return s + q[1] * r[2] - q[2] * r[1]; }, 0)) / 2;
  for (const s of side) assert.ok(Math.abs(s - whole) < 1e-3, `${s} of ${whole} m2: no fold and no hole`);
  assert.ok(Math.abs(g.attributes.aTone!.getX(3) - 3 / 8) < 1e-6, 'it wears the tone of the rock');
  assert.throws(() => patch([land(NOTCH.slice(1))]), /look at the zone's east edge/);
});

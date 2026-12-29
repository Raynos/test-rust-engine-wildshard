// The slope under the mill's stair holds people instead of its treads: it has to be the right box, and take the treads and not the rail.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { Physics } from '../src/cuts/solids.ts';
import { slopeOf, stair } from '../src/stair.ts';

const RISE = 2.65, RUN = 3.7, long = Math.hypot(RISE, RUN), turn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.atan2(RISE, RUN));
function mill(): Physics { const p = new Physics(); p.label = 'mill:box'; p.addBox(0, RISE / 2 - 0.12, RUN / 2, 0.5, 0.1, long / 2, turn); p.addBox(3, 1, 0, 2, 0.1, 3); return p; }
test('the slope is found, looks outwards and lies just under the line of the stair', () => {
  const { ramp } = stair(slopeOf(mill().solids, 'mill')), at = ramp.geometry.getAttribute('position'), i = ramp.geometry.index!, [a, b, c] = [0, 1, 2].map(() => new Vector3()), mid = new Vector3(0, RISE / 2 - 0.12, RUN / 2);
  for (let t = 0; t < i.count; t += 3) { [a, b, c].forEach((v, k) => v.fromBufferAttribute(at, i.getX(t + k))); const n = b.clone().sub(a).cross(c.clone().sub(a)); assert.ok(n.dot(a.clone().sub(mid)) > 0, `face ${t / 3} looks inwards`); }
  assert.equal(ramp.visible, false);
});
test('treads and the beams under them belong to it, the rail and the floor above do not', () => {
  const { tread } = stair(slopeOf(mill().solids, 'mill')), line = (z: number): number => z / RUN * RISE;
  for (let k = 0; k < 13; k++) { const z = (k + 0.5) / 13 * RUN; assert.ok(tread(0.17, (k + 1) / 13 * RISE, z), `tread ${k}`); assert.ok(tread(-0.5, (k + 1) / 13 * RISE - 0.05, z), `end of tread ${k}`); }
  assert.ok(tread(0.54, line(1) - 0.12, 1)); assert.ok(!tread(0.5, line(1) + 0.95, 1)); assert.ok(!tread(0.5, line(RUN / 3) + 0.32, RUN / 3)); assert.ok(!tread(0, 2.65, 0.7 + 3.7));
});
test('a house without such a stair is not passed over in silence', () => { assert.throws(() => slopeOf(new Physics().solids, 'mill'), /0 steep stairs/); });

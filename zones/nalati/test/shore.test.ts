// What lies on the ground: the finds, and the river's stones for phones.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/node-world.ts';
import { MeshBasicMaterial, Vector3 } from 'three';
import { finds } from '../src/finds.ts';
import { rng } from '../src/chance.ts';
import { BARS, RINGS, drawn, over, patch, seated, stony } from '../src/gravel.ts';
import { getZone, newSurface } from '../src/room/world/layout.ts';

const land = getZone(), ground = (x: number, z: number): number => land.heightAt(x, z);

test('every find that the room shows at this hour stands on its ground, once', () => {
  const all = finds(ground), count: Record<string, number> = {}; let triangles = 0;
  for (const { kind, shape, at } of all) {
    count[kind] = (count[kind] ?? 0) + at.length; triangles += shape.index!.count / 3; shape.computeBoundingBox();
    const low = shape.boundingBox!.min.y, high = shape.boundingBox!.max.y, at0 = new Vector3(), size = new Vector3();
    for (const m of at) {
      at0.setFromMatrixPosition(m); size.setFromMatrixScale(m);
      assert.ok(Math.abs(at0.y - ground(at0.x, at0.z)) < 1e-6, `${kind} hangs at ${at0.x}, ${at0.z}`);
      assert.ok(low * size.y < .01 && low * size.y > -.2 && high * size.y > .4 && high * size.y < 1.6, `${kind} goes from ${low * size.y} to ${high * size.y} m`);
    }
  }
  assert.deepEqual(count, { ribbon: 10, petroglyph: 5, cache: 15, snow_lotus: 8, feather: 6, wall: 5, wormwood: 6, thyme: 6, buckthorn: 6, currant: 6, tune: 7 });
  assert.equal(triangles, 17686);
});

test('a patch of river stones looks up, and its rim is in the ground wherever it can lie', () => {
  const g = patch(new MeshBasicMaterial()).geometry, p = g.getAttribute('position'), v = [0, 1, 2].map(() => new Vector3());
  for (let t = 0; t < g.index!.count; t += 3) { v.forEach((o, k) => o.fromBufferAttribute(p, g.index!.getX(t + k))); assert.ok(v[1]!.clone().sub(v[0]!).cross(v[2]!.clone().sub(v[0]!)).y > 0); }
  // Laid out over every bar as the card does it, at 20 places a square metre: where the map lets one stand, no rim may be out of the land.
  const s = newSurface(), on = drawn(ground), sits = seated(on), r = rng('patches'); let bars = 0, kept = 0, laid = 0, off = 0, worst = -Infinity, step = -Infinity; 
  const thick = (x: number, z: number): number => { land.surfaceAt(x, z, s); return stony(s.gravel, 0, land.waterDepthAt(x, z)); };
  for (const [, { centre, size }] of BARS) for (let x = centre[0] - size[0] / 2 + 3; x < centre[0] + size[0] / 2 - 3; x++) for (let z = centre[1] - size[1] / 2; z < centre[1] + size[1] / 2 - 1; z++) {
    const at = [[x, z], [x + 1, z], [x, z + 1], [x + 1, z + 1]] as const, bar = thick(x + .5, z + .5) >= .5, there = at.map(([a, b]) => (thick(a, b) > 0 ? sits(a, b) : 0));
    if (bar) { bars++; kept += (there[0]! + there[1]! + there[2]! + there[3]!) / 4; }
    if (!there.some((v) => v)) continue;
    for (let k = 0; k < 20; k++) { const u = r(), v = r(), px = x + u, pz = z + v; laid++; const o = over(on, px, pz, RINGS[1]); worst = Math.max(worst, o); step = Math.max(step, over(on, px, pz, RINGS[0])); if (o > 0) off++; }
  }
  console.log(`${bars} m2 of bars, ${kept.toFixed(0)} with patches; ${off} of ${laid} patches have a corner in the air, the worst corner is ${worst.toFixed(3)} m over the land, the highest step ${step.toFixed(3)} m`);
  assert.ok(bars > 12000); assert.ok(kept > bars * .5); assert.equal(off, 0); assert.ok(step < .19);
});

test('every bar is in one of the fields', () => {
  const s = newSurface();
  for (let x = -247.5; x < 248; x++) for (let z = -247.5; z < 248; z++) {
    land.surfaceAt(x, z, s); if (stony(s.gravel, 0, land.waterDepthAt(x, z)) < .5) continue;
    assert.ok(BARS.some(([, { centre, size }]) => Math.abs(x - centre[0]) <= size[0] / 2 && Math.abs(z - centre[1]) <= size[1] / 2), `a bar at ${x}, ${z} is in no field`);
  }
});

test('no stones in the water, on a road or in the grass', () => {
  assert.equal(stony(1, 0, 0), 1); assert.equal(stony(1, 0, .2), 0); assert.equal(stony(1, .6, 0), 0); assert.equal(stony(.4, 0, 0), 0);
});

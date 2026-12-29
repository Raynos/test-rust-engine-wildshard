// What lies on the ground: the finds, and the river's stones for phones.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/node-world.ts';
import { MeshBasicMaterial, Vector3 } from 'three';
import { finds } from '../src/finds.ts';
import { BARS, MIDDLE, RINGS, drawn, even, patch, stony } from '../src/gravel.ts';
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
  // The field's map has a point each metre, the land is two triangles on 2 m: laid out over every bar as the card does it, big and at its widest.
  const s = newSurface(), on = drawn(ground), flat = even(ground), [reach, deep] = RINGS[1]; let bars = 0, kept = 0, rims = 0, over = 0; const middle: number[] = [];
  const size = 1.25, far = reach * size * 1.65;
  for (let x = -247.5; x < 248; x += 1) for (let z = -247.5; z < 248; z += 1) {
    land.surfaceAt(x, z, s); if (stony(s.gravel, 0, land.waterDepthAt(x, z)) < .5) continue;
    bars++; if (flat(x, z) < .5) continue; kept++;
    assert.ok(BARS.some(([, { centre, size: wide }]) => Math.abs(x - centre[0]) <= wide[0] / 2 && Math.abs(z - centre[1]) <= wide[1] / 2), `a bar at ${x}, ${z} is in no field`);
    const h = [on(x - .5, z - .5), on(x + .5, z - .5), on(x - .5, z + .5), on(x + .5, z + .5)] as const, mid = (h[0] + h[1] + h[2] + h[3]) / 4, sx = (h[1] + h[3] - h[0] - h[2]) / 2, sz = (h[2] + h[3] - h[0] - h[1]) / 2;
    middle.push(mid + MIDDLE * size - on(x, z));
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, dx = Math.sin(a) * far, dz = Math.cos(a) * far; rims++; if (mid + sx * dx + sz * dz + deep * size > on(x + dx, z + dz)) over++; }
  }
  middle.sort((a, b) => a - b);
  console.log(`${bars} m2 of bars, ${kept} of them even enough; middles ${middle[Math.floor(middle.length * .05)]!.toFixed(3)} to ${middle[Math.floor(middle.length * .95)]!.toFixed(3)} m over the land in 90 of 100; ${over} of ${rims} rims in the air`);
  assert.ok(kept > bars * .8); assert.ok(over < rims * .02); assert.ok(middle[Math.floor(middle.length * .1)]! > 0);
});

test('no stones in the water, on a road or in the grass', () => {
  assert.equal(stony(1, 0, 0), 1); assert.equal(stony(1, 0, .2), 0); assert.equal(stony(1, .6, 0), 0); assert.equal(stony(.4, 0, 0), 0);
});

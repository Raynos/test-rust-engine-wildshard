// What lies on the ground: the finds. How the land is split. And the mist where the fall strikes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/node-world.ts';
import { BufferAttribute, BufferGeometry, PlaneGeometry, Vector3 } from 'three';
import { finds } from '../src/finds.ts';
import { turnSplits } from '../src/grid.ts';
import { fallMist } from '../src/vapours.ts';
import { getZone } from '../src/room/world/layout.ts';
import { buildTerrain } from '../src/room/world/terrain.ts';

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

test('herbs, lotus, chests and feathers are flat all over, so the cook joins their points', () => {
  const [a, b, c, n, face] = Array.from({ length: 5 }, () => new Vector3());
  for (const { kind, shape } of finds(ground).filter((f) => ['wormwood', 'thyme', 'buckthorn', 'currant', 'snow_lotus', 'cache', 'feather'].includes(f.kind))) {
    const p = shape.getAttribute('position'), normal = shape.getAttribute('normal'), I = shape.index!, places = new Set<string>(); let least = 1;
    for (let t = 0; t < I.count; t += 3) {
      const at = [0, 1, 2].map((k) => I.getX(t + k)); [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, at[k]!));
      face.crossVectors(b.sub(a), c.sub(a)); if (face.length() < 1e-12) continue; face.normalize();
      for (const i of at) { least = Math.min(least, n.fromBufferAttribute(normal, i).dot(face)); places.add([p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(5)).join()); }
    }
    assert.ok(least > .9995, `${kind}: ${least}`); assert.ok(places.size < I.count / 4, `${kind}: ${places.size} places for ${I.count} corners`);
  }
});

test("the land is split into the room's own triangles, square by square, and all of them look up", () => {
  const p0 = new Set<string>(), key = (g: BufferGeometry, t: number): string => { const p = g.getAttribute('position'); return [0, 1, 2].map((k) => { const i = g.index!.getX(t + k); return `${p.getX(i)},${p.getZ(i)}`; }).sort().join('|'); };
  let own: BufferGeometry | undefined; const look = (o: any): void => { if (o?.isMesh && o.geometry.index?.count === (Math.sqrt(land.heights.length) - 1) ** 2 * 6) own ??= o.geometry; for (const c of o?.children ?? []) look(c); };
  for (const v of Object.values(buildTerrain(land, 60))) look(v);
  for (let t = 0; t < own!.index!.count; t += 3) p0.add(key(own!, t));
  const ours = new PlaneGeometry(500, 500, 250, 250).rotateX(-Math.PI / 2); turnSplits(ours); const p = ours.getAttribute('position'), n = ours.index!; let strange = 0, down = 0;
  for (let t = 0; t < n.count; t += 3) { if (!p0.has(key(ours, t))) strange++; const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, n.getX(t + k))); if (b!.sub(a!).cross(c!.sub(a!)).y <= 0) down++; }
  assert.deepEqual([strange, down, n.count / 3], [0, 0, 125000]);
});

test("the mist stands across the fall's foot, on the side the water runs to, and nowhere hangs over the ground", () => {
  // (lip and foot as the room's water has them, read from the pack of release 56)
  const top = { x: -144.1, y: 69.8, z: -158.4 }, foot = { x: -138.5, y: 0, z: -149 }; foot.y = ground(foot.x, foot.z) + .5;
  const run = Math.hypot(foot.x - top.x, foot.z - top.z), ux = (foot.x - top.x) / run, uz = (foot.z - top.z) / run, all = fallMist(foot, top);
  for (const r of all) {
    const dx = r.foot.x - foot.x, dz = r.foot.z - foot.z, on = dx * ux + dz * uz, side = dz * ux - dx * uz;
    assert.ok(on > .3 && on < 2.3 && Math.abs(side) < 3.3, `${on} m on, ${side} m aside`);
    const under = r.foot.y - ground(r.foot.x, r.foot.z); assert.ok(under < .5 && under > -1.5, `its foot is ${under} m over the ground`);
    assert.ok(r.foot.y + r.tall < top.y);
  }
  assert.equal(all.length, 9);
});

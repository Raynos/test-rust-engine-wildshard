// What lies on the ground: the finds, and the river's bars. And the mist where the fall strikes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/node-world.ts';
import { BufferAttribute, BufferGeometry, PlaneGeometry, Vector3 } from 'three';
import { finds } from '../src/finds.ts';
import { bars, turnSplits } from '../src/gravel.ts';
import { fallMist } from '../src/vapours.ts';
import { getZone, newSurface } from '../src/room/world/layout.ts';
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

test('the bars are a piece of the land: every triangle is there once, in one of the two, and no stone lies outside', () => {
  const step = 2, n = 250, at: number[] = [], index: number[] = [], s = newSurface(), gravel = (x: number, z: number): number => { land.surfaceAt(x, z, s); return s.gravel; };
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) at.push(i * step - 250, ground(i * step - 250, j * step - 250), j * step - 250);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; index.push(a, b, a + 1, b, b + 1, a + 1); }
  const whole = new BufferGeometry(); whole.setAttribute('position', new BufferAttribute(Float32Array.from(at), 3)); whole.setAttribute('uv', new BufferAttribute(new Float32Array(at.length / 3 * 2), 2)); whole.setIndex(index); turnSplits(whole); whole.computeVertexNormals();
  const list = (g: BufferGeometry): string[] => { const p = g.getAttribute('position'), nr = g.getAttribute('normal'), out: string[] = []; for (let t = 0; t < g.index!.count; t += 3) out.push([0, 1, 2].map((k) => { const i = g.index!.getX(t + k); return [p.getX(i), p.getY(i), p.getZ(i), nr.getX(i), nr.getY(i), nr.getZ(i)].join(' '); }).join('|')); return out; };
  const before = list(whole), own = bars(whole, gravel, (x, z) => land.waterDepthAt(x, z)), after = [...list(whole), ...list(own)];
  assert.deepEqual(after.sort(), before.sort());
  const p = own.getAttribute('position'), there = new Set<string>(); for (let t = 0; t < own.index!.count; t += 3) { const m = [0, 0]; for (let k = 0; k < 3; k++) { m[0]! += p.getX(own.index!.getX(t + k)) / 3; m[1]! += p.getZ(own.index!.getX(t + k)) / 3; } there.add(`${Math.round(m[0]! * 3)} ${Math.round(m[1]! * 3)}`); }
  let dry = 0, lost = 0; for (let x = -243.5; x < 244; x++) for (let z = -243.5; z < 244; z++) {
    if (gravel(x, z) < .45 || land.waterDepthAt(x, z) > .05) continue; dry++;
    const i = Math.floor(x / 2) * 2, j = Math.floor(z / 2) * 2, turned = !(((i + j) / 2) & 1), low = turned ? z - j > x - i : (x - i) + (z - j) <= 2, mx = i + (low ? 2 / 3 : 4 / 3), mz = j + (turned === low ? 4 / 3 : 2 / 3); if (!there.has(`${Math.round(mx * 3)} ${Math.round(mz * 3)}`)) lost++;
  }
  console.log(`${own.index!.count / 3} of ${before.length} triangles are bars; ${lost} of ${dry} m2 of dry stones lie outside them`);
  assert.ok(own.index!.count / 3 < 12000); assert.ok(lost < dry * .01);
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

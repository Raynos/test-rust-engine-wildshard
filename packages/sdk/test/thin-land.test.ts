// Fewer triangles, the same land: within its limits everywhere, whole, and with every edge where it was.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { thinLand, type ThinLand } from '../src/index.ts';

const height = (x: number, z: number): number => (x < -10 ? 0 : 1.5 * Math.sin(x * .2) * Math.cos(z * .13) + .1 * x);
/** A grid of `w` by `l` metres with a point each metre. */
function land(w: number, l: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, l, w, l).rotateX(-Math.PI / 2), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i); p.setY(i, height(x, z));
    v.set(height(x - 1, z) - height(x + 1, z), 2, height(x, z - 1) - height(x, z + 1)).normalize(); n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
const sideKey = (g: THREE.BufferGeometry, a: number, b: number): string => { const p = g.attributes.position, k = [a, b].map((i) => `${p.getX(i)} ${p.getY(i)} ${p.getZ(i)}`).sort(); return k.join(' | '); };
/** Sides that belong to one triangle only: the rim and the edges of holes. */
function edges(g: THREE.BufferGeometry): string[] {
  const seen = new Map<string, number>(), I = g.index!.array;
  for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const s = sideKey(g, I[t + k], I[t + (k + 1) % 3]); seen.set(s, (seen.get(s) ?? 0) + 1); }
  assert.ok([...seen.values()].every((n) => n <= 2), 'no side belongs to three triangles');
  return [...seen].filter(([, n]) => n === 1).map(([s]) => s).sort();
}
/** Every point of the old land, compared with the new land above or below it. Also: no triangle looks down. */
function furthest(old: THREE.BufferGeometry, g: THREE.BufferGeometry, name: string, c: number): number {
  const p = g.attributes.position, a = g.attributes[name], I = g.index!.array, q = old.attributes.position, b = old.attributes[name], used = new Set(old.index!.array); let most = 0;
  const found = new Set<number>();
  for (let t = 0; t < I.length; t += 3) {
    const [i, j, k] = [I[t], I[t + 1], I[t + 2]], [ax, az, bx, bz, cx, cz] = [i, j, k].flatMap((v) => [p.getX(v), p.getZ(v)]), area = (bz - az) * (cx - ax) - (bx - ax) * (cz - az); assert.ok(area > 1e-6, 'a triangle looks down or is flat');
    for (const s of used) {
      const x = q.getX(s), z = q.getZ(s); if (x < Math.min(ax, bx, cx) || x > Math.max(ax, bx, cx) || z < Math.min(az, bz, cz) || z > Math.max(az, bz, cz)) continue;
      const v = ((z - az) * (cx - ax) - (x - ax) * (cz - az)) / area, w = ((bz - az) * (x - ax) - (bx - ax) * (z - az)) / area, u = 1 - v - w; if (Math.min(u, v, w) < -1e-6) continue;
      found.add(s); most = Math.max(most, Math.abs(a.getComponent(i, c) * u + a.getComponent(j, c) * v + a.getComponent(k, c) * w - b.getComponent(s, c)));
    }
  }
  assert.equal(found.size, used.size, 'some land is gone'); return most;
}
const limits: ThinLand = { height: .03, facing: .06 };

test('a thinned land lies and faces as before, and its rim keeps every corner', () => {
  const old = land(48, 48), g = thinLand(old, limits);
  assert.ok(g.index!.count < old.index!.count * .7, `${g.index!.count / 3} of ${old.index!.count / 3} triangles`);
  assert.deepEqual(edges(g), edges(old)); assert.equal(edges(g).length, 4 * 48);
  assert.ok(furthest(old, g, 'position', 1) <= .03 + 1e-5); for (const c of [0, 2]) assert.ok(furthest(old, g, 'normal', c) <= .06 + 1e-5);
  assert.ok(furthest(old, g, 'uv', 0) < 1e-5);
});

test('a hole and the edge of another material stay corner for corner', () => {
  const old = land(48, 32), P = old.attributes.position, all = [...old.index!.array];
  // A slanting edge, and one half of a square inside.
  const kept = all.filter((_, i) => { const t = Math.floor(i / 3), a = all[t * 3], x = P.getX(a), z = P.getZ(a); return x + z < 20 && t !== 1501; });
  old.setIndex(kept); const g = thinLand(old, { ...limits, across: 49 });
  assert.deepEqual(edges(g), edges(old)); assert.ok(g.index!.count < kept.length); assert.ok(furthest(old, g, 'position', 1) <= .03 + 1e-5);
});

test('a path keeps its edge on flat land', () => {
  const old = land(48, 48), P = old.attributes.position, path = (x: number): number => (Math.abs(x + 18) < 2.5 ? .5 : .05);
  old.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: P.count }, (_, i) => [path(P.getX(i)), .2, .1]).flat(), 3));
  assert.ok(furthest(old, thinLand(old, limits), 'color', 0) < .05); assert.ok(furthest(old, thinLand(old, { ...limits, rest: 9 }), 'color', 0) > .2, 'without the limit it would not');
});

test('what can\'t be thinned says why', () => {
  assert.throws(() => thinLand(land(48, 32)), /no grid/); assert.throws(() => thinLand(thinLand(land(48, 48), limits)), /no grid|half a square/); assert.throws(() => thinLand(land(16, 16), { height: 0 }), /above zero/);
});

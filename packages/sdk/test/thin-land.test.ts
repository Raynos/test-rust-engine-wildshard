// Fewer triangles, the same land: within its limits everywhere, whole, and with every edge where it was.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { lightOn, thinLand, type ThinLand } from '../src/index.ts';
import { build } from './helpers.ts';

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
const limits: ThinLand = { light: false, height: .03, facing: .06 };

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
  assert.throws(() => thinLand(land(48, 32), { light: false }), /no grid/); assert.throws(() => thinLand(thinLand(land(48, 48), limits), limits), /no grid|half a square/); assert.throws(() => thinLand(land(16, 16), { light: false, height: 0 }), /above zero/);
});

/** The largest height between two lands over the same square, surface against surface: at every point of both, and at every crossing of their edges. */
function apart(a: THREE.BufferGeometry, b: THREE.BufferGeometry): number {
  type T = number[]; const C = 4, key = (x: number, z: number): number => (Math.floor(x / C) + 500) * 2000 + Math.floor(z / C) + 500;
  const read = (g: THREE.BufferGeometry): { all: T[]; near: (x: number, z: number) => number[] } => {
    const P = g.getAttribute('position'), I = g.index!.array, all: T[] = [], grid = new Map<number, number[]>();
    for (let t = 0; t < I.length; t += 3) { const q = [0, 1, 2].flatMap((k) => [P.getX(I[t + k]), P.getY(I[t + k]), P.getZ(I[t + k])]), id = all.push(q) - 1; for (let x = Math.floor(Math.min(q[0], q[3], q[6]) / C); x <= Math.max(q[0], q[3], q[6]) / C; x++) for (let z = Math.floor(Math.min(q[2], q[5], q[8]) / C); z <= Math.max(q[2], q[5], q[8]) / C; z++) { const k = key(x * C, z * C), l = grid.get(k); if (l) l.push(id); else grid.set(k, [id]); } }
    return { all, near: (x, z) => grid.get(key(x, z)) ?? [] };
  };
  const A = read(a), B = read(b); let most = 0;
  const height = (l: typeof A, x: number, z: number): number => { for (const i of l.near(x, z)) { const t = l.all[i], d = (t[5] - t[8]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[2] - t[8]), u = ((t[5] - t[8]) * (x - t[6]) + (t[6] - t[3]) * (z - t[8])) / d, v = ((t[8] - t[2]) * (x - t[6]) + (t[0] - t[6]) * (z - t[8])) / d; if (u > -1e-6 && v > -1e-6 && u + v < 1 + 1e-6) return u * t[1] + v * t[4] + (1 - u - v) * t[7]; } return NaN; };
  const look = (x: number, z: number): void => { const d = Math.abs(height(A, x, z) - height(B, x, z)); assert.ok(!Number.isNaN(d), `no land at ${x}, ${z}`); most = Math.max(most, d); };
  for (const l of [A, B]) for (const t of l.all) for (let k = 0; k < 9; k += 3) look(t[k], t[k + 2]);
  for (const t of B.all) for (let k = 0; k < 9; k += 3) {
    const x = t[k], z = t[k + 2], dx = t[(k + 3) % 9] - x, dz = t[(k + 3) % 9 + 2] - z, seen = new Set<number>(); for (let m = 0; m <= 1; m += 1 / 32) for (const i of A.near(x + dx * m, z + dz * m)) seen.add(i);
    for (const i of seen) { const q = A.all[i]; for (let h = 0; h < 9; h += 3) { const ex = q[(h + 3) % 9] - q[h], ez = q[(h + 3) % 9 + 2] - q[h + 2], d = dx * ez - dz * ex; if (Math.abs(d) < 1e-9) continue; const m = ((q[h] - x) * ez - (q[h + 2] - z) * ex) / d, s = ((q[h] - x) * dz - (q[h + 2] - z) * dx) / d; if (m >= 0 && m <= 1 && s >= 0 && s <= 1) look(x + dx * m, z + dz * m); } }
  }
  return most;
}

test('a steep ridge across the grid stays within the limit over all of its surface, whichever way the squares are cut', () => {
  const W = 65;
  for (const way of [0, 1, 2]) {
    const g = new THREE.PlaneGeometry(128, 128, W - 1, W - 1).rotateX(-Math.PI / 2), P = g.getAttribute('position'), index: number[] = [];
    // A ridge 40 m high that runs aslant, with steps like cliffs beside it, and gentle land all round.
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), off = x * .8 + z * .6; P.setY(i, 40 * Math.max(0, 1 - Math.abs(off) / 9) + (off > 25 ? 15 : 0) + .3 * Math.sin(x * .2)); }
    for (let y = 0; y < W - 1; y++) for (let x = 0; x < W - 1; x++) { const a = y * W + x, b = a + 1, c = a + W, d = c + 1; index.push(...(way === 0 || (way === 2 && (x + y) % 2) ? [a, d, b, a, c, d] : [a, c, b, b, c, d])); }
    g.setIndex(index); g.computeVertexNormals();
    for (const height of [.02, .1]) { const thin = thinLand(g, { light: false, height, facing: Infinity }), off = apart(g, thin); assert.ok(thin.index!.count < g.index!.count * .9, `${thin.index!.count} of ${g.index!.count}`); assert.ok(off <= height * 1.0001, `cut ${way}: the land moved by ${off} m where ${height} is allowed`); }
  }
});

test('on flat land a shadow keeps its edge, and nobody forgets the light', async () => {
  await build((zone) => {
    zone.sun({ towards: [-2, 1, .3], intensity: 3 }); zone.ambient('#ffffff', '#ffffff', .6);
    const mesh = zone.ground(() => 0, { step: 2, material: new THREE.MeshStandardMaterial() }), n = mesh.geometry.getAttribute('position').count, W = Math.round(Math.sqrt(n)), wall = new THREE.Mesh(new THREE.BoxGeometry(2, 10, 60).translate(0, 5, 0), new THREE.MeshStandardMaterial()); zone.add(wall);
    const light = lightOn(zone, mesh, W), blind = thinLand(mesh.geometry, { light: false }), thin = thinLand(mesh.geometry, { light, dark: .1 });
    assert.ok(blind.index!.count < thin.index!.count && thin.index!.count < mesh.geometry.index!.count / 4, `${blind.index!.count} ${thin.index!.count}`);
    const at = (x: number, z: number): number => Math.round((z + 250) / 2) * W + Math.round((x + 250) / 2);
    assert.ok(light.sun[at(-20, 0)] > .3 && light.sun[at(10, 0)] === 0 && light.sun[at(60, 0)] > .3, 'its shadow lies on the side away from the sun'); assert.ok(light.sky[at(4, 0)] < light.sky[at(100, 0)] * .8, 'and by the wall there is less sky');
    // Every old point: the light between the corners of the new triangle over it is what it was.
    const sun = (g: THREE.BufferGeometry): number => { const P = g.getAttribute('position'), I = g.index!.array; let most = 0;
      for (let t = 0; t < I.length; t += 3) { const p = [0, 1, 2].map((k) => [P.getX(I[t + k]), P.getZ(I[t + k])]), v = p.map(([x, z]) => light.sun[at(x, z)] + light.sky[at(x, z)]), all = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]);
        for (let z = Math.min(...p.map((q) => q[1])); z <= Math.max(...p.map((q) => q[1])); z += 2) for (let x = Math.min(...p.map((q) => q[0])); x <= Math.max(...p.map((q) => q[0])); x += 2) {
          const b = ((x - p[0][0]) * (p[2][1] - p[0][1]) - (z - p[0][1]) * (p[2][0] - p[0][0])) / all, c = ((p[1][0] - p[0][0]) * (z - p[0][1]) - (p[1][1] - p[0][1]) * (x - p[0][0])) / all; if (b < -1e-9 || c < -1e-9 || b + c > 1 + 1e-9) continue;
          most = Math.max(most, Math.abs(v[0] * (1 - b - c) + v[1] * b + v[2] * c - light.sun[at(x, z)] - light.sky[at(x, z)])); } }
      return most; };
    assert.ok(sun(blind) > .3 && sun(thin) <= .1 + 1e-6, `${sun(blind)} ${sun(thin)}`);
  });
  assert.throws(() => thinLand(land(48, 48), {} as never), /how the land is lit/); assert.throws(() => thinLand(land(48, 48), { light: { sun: new Float32Array(3), sky: new Float32Array(3) } }), /light for 3/);
});

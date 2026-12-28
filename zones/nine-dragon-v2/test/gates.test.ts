import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry } from 'three';
import { gates, OPENING } from '../src/gates.ts';

/** the area of what stands steep, and of what lies level, inside the opening and in all */
function areas(g: BufferGeometry) {
  const p = g.getAttribute('position').array, ix = g.index!.array, a = { steep: 0, level: 0, within: 0 };
  for (let i = 0; i < ix.length; i += 3) {
    const [q, r, s] = [0, 1, 2].map((k) => Array.from(p.slice(ix[i + k]! * 3, ix[i + k]! * 3 + 3))) as [number[], number[], number[]], u = r.map((v, k) => v - q[k]!), w = s.map((v, k) => v - q[k]!);
    const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], area = Math.hypot(...n) / 2, mid = q.map((v, k) => (v + r[k]! + s[k]!) / 3), level = Math.abs(n[1]!) > area;
    a[level ? 'level' : 'steep'] += area; if (!level && mid[1]! < 250 + OPENING.high && mid[2]! > OPENING.z[0] && mid[2]! < OPENING.z[1]) a.within += area;
  }
  return a;
}
test('a wall of rock across the road gets an opening of the road\'s own size, and the ground stays whole', () => {
  for (const x of [-203, 199]) {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([x, 249, -20, x, 249, 20, x, 290, 20, x, 290, -20, x - 20, 250, -20, x - 20, 250, 20, x + 20, 250, 20, x + 20, 250, -20]), 3)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    const was = areas(g), now = areas(gates(g)), hole = (OPENING.z[1] - OPENING.z[0]) * (OPENING.high + 1);
    assert.ok(Math.abs(was.steep - now.steep - hole) < .01, `${was.steep - now.steep} m2 of rock are gone, the opening has ${hole}`); assert.ok(Math.abs(was.level - now.level) < 1e-3); assert.ok(now.within < 1e-3);
  }
});
test('a lined opening has walls and a ceiling that look at the road, all the way to the border', () => {
  for (const x of [-203, 199]) {
    const s = Math.sign(x), wall = [x, 249, -20 * s, x, 249, 20 * s, x, 290, 20 * s, x, 290, -20 * s], g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(wall), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);   // (it looks at the city, as the rock does)
    const cut = gates(g, true), p = cut.getAttribute('position').array, ix = cut.index!.array, looks = { side: 0, top: 0, wrong: 0 }, mid = [0, 250 + OPENING.high / 2, (OPENING.z[0] + OPENING.z[1]) / 2];
    for (let i = 0; i < ix.length; i += 3) {
      const [q, r, w] = [0, 1, 2].map((k) => Array.from(p.slice(ix[i + k]! * 3, ix[i + k]! * 3 + 3))) as [number[], number[], number[]], u = r.map((v, k) => v - q[k]!), v = w.map((c, k) => c - q[k]!), n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]; if (Math.abs(n[0]!) > 1e-3) continue;
      const area = Math.hypot(...n) / 2, a = Math.abs(n[2]!) > Math.abs(n[1]!) ? 2 : 1; if ((mid[a]! - q[a]!) * n[a]! > 0) looks[a === 2 ? 'side' : 'top'] += area; else looks.wrong += area;
    }
    const long = OPENING.deep - Math.abs(x); assert.equal(looks.wrong, 0); assert.ok(Math.abs(looks.side - 2 * long * (OPENING.high + 1)) < .1, `${looks.side}`); assert.ok(Math.abs(looks.top - long * (OPENING.z[1] - OPENING.z[0])) < .1, `${looks.top}`);
  }
});
test('painted rock keeps its paint: a corner on the cut says what lies between its neighbours', () => {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-203, 249, -20, -203, 249, 20, -203, 289, 20]), 3)); g.setAttribute('aHow', new BufferAttribute(new Float32Array([249, -20, 249, 20, 289, 20]), 2)); g.setAttribute('aCode', new BufferAttribute(new Uint8Array([7, 7, 7]), 1)); g.setIndex([0, 1, 2]);
  const o = gates(g), p = o.getAttribute('position'), a = o.getAttribute('aHow'), c = o.getAttribute('aCode'); assert.ok(p.count > 6);
  for (let i = 0; i < p.count; i++) { assert.ok(Math.abs(a.getX(i) - p.getY(i)) < 1e-3 && Math.abs(a.getY(i) - p.getZ(i)) < 1e-3); assert.equal(c.getX(i), 7); }
});
test('rock elsewhere stays as it is', () => {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-203, 250, 4, -203, 250, 20, -203, 290, 20, 10, 250, 0, 10, 250, 3, 10, 260, 3]), 3)); g.setIndex([0, 1, 2, 3, 4, 5]);
  assert.deepEqual(Array.from(gates(g).index!.array), [0, 1, 2, 3, 4, 5]);
});

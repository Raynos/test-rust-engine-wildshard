import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix4, Mesh } from 'three';
import { BEAM, finer, pieces } from '../src/edges.ts';
import { DISTRICT } from '../shaders/common.ts';
import { HALL, HALL_SOLIDS, RAMP, cleared, gates, inPass, OPENING, ramped } from '../src/gates.ts';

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
const shape = (...at: number[][]): BufferGeometry => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at.flat()), 3)); g.setIndex([...Array(at.length).keys()]); return g; };
test('in the station only what shuts its hall goes: stair, dark wall, the block in its stead; walls, front, roof and paving stay', () => {
  const y = 250.12, world = new Group(), goes = [
    [[-199.88, y, -3], [-199.88, y + 5, -3], [-199.88, y + 5, 1.6]],                // the dark wall
    [[-199.9, y + .4, -3], [-199.9, y + .4, 1.6], [-197.5, y + .4, 1.6]],           // a step
    [[-198, y, -3], [-198, y + 5, -3], [-198, y + 5, 1.6]],                         // the block's face
    [[-199, y + 1, -2.8], [-197, y + 2.5, -2.8], [-197, y + 2.5, -2.75]] ], stays = [ // a handrail
    [[-199.9, y, -3], [-197, y, -3], [-197, y + 5.1, -3]],                          // a tiled wall
    [[-196.5, y + 3.5, -3], [-196.5, y + 6.6, -3], [-196.5, y + 6.6, 1.6]],         // over the door
    [[-199.9, y + 5.3, -3], [-197, y + 5.3, -3], [-197, y + 5.3, 1.6]],             // the roof
    [[-198, 250, -1], [-197, 250, -1], [-197, 250, 1]],                             // the ground
    [[-190, y + 2, 0], [-189, y + 2, 0], [-189, y + 2, 1]] ];
  const all = new Mesh(shape(...goes.flat(), ...stays.flat())), copies = new InstancedMesh(shape([0, 0, 0], [1, 0, 0], [0, 1, 0]), undefined, 3); [[-198, 251, 0], [-196.3, 251, 9], [30, 251, 0]].forEach((p, i) => copies.setMatrixAt(i, new Matrix4().setPosition(p[0]!, p[1]!, p[2]!)));
  world.add(all, copies); assert.deepEqual(cleared(world), { triangles: goes.length, copies: 1 }); assert.deepEqual(Array.from(all.geometry.index!.array), [...Array(stays.length * 3).keys()].map((i) => i + goes.length * 3)); assert.equal(copies.count, 2);
  // (a shape of rectangles stays whole: its list has to agree with its triangles)
  const flat = new Mesh(new BoxGeometry(1, 1, 1)); flat.position.set(-198, 252, 0); flat.userData.panels = true; const of = new Group(); of.add(flat); assert.deepEqual(cleared(of), { triangles: 0, copies: 0 }); assert.equal(flat.geometry.index!.count, 36);
});
test('the ramp joins the road and the paving without a step, looks like the paving, and faces up', () => {
  const g = shape([-190, 250.123, -9], [-196, 250.123, -9], [-196, 250.123, 9], [-190, 250.123, -9], [-196, 250.123, 9], [-190, 250.123, 9]); g.setAttribute('aTint', new BufferAttribute(new Uint8Array(24).fill(77), 4, true)); const o = new Mesh(g), w = new Group(); o.name = 'once stuff/1 0 0 0'; w.add(o);
  assert.equal(ramped(w), o.name); const p = o.geometry.getAttribute('position'), ix = o.geometry.index!.array, c = o.geometry.getAttribute('aTint'); assert.equal(p.count, 10); assert.equal(ix.length, 12); assert.ok(Array.from(c.array).every((v) => v === 77)); assert.ok(c.normalized);
  for (let i = 6; i < 12; i += 3) { const [a, b, d] = [0, 1, 2].map((k) => [p.getX(ix[i + k]!), p.getZ(ix[i + k]!)]) as [number[], number[], number[]]; assert.ok((b[1]! - a[1]!) * (d[0]! - a[0]!) - (b[0]! - a[0]!) * (d[1]! - a[1]!) > 0); }
  assert.ok(RAMP.from[0] < -201 && RAMP.to[0] > -196); assert.equal(ramped(new Group()), '');
});
test('the hall is as wide as its two solid walls leave it, and the ramp holds people at both ends', () => {
  const [low, high, ramp] = HALL_SOLIDS as [typeof HALL_SOLIDS[0], typeof HALL_SOLIDS[0], typeof HALL_SOLIDS[0]]; assert.ok(Math.abs(low.z + low.hz - HALL.z[0]) < 1e-6 && Math.abs(high.z - high.hz - HALL.z[1]) < 1e-6); assert.ok(HALL.z[0] > OPENING.z[0] && HALL.z[1] < OPENING.z[1]);
  const m = Math.asin(ramp.rot!.z) * 2; for (const [s, [x, y]] of [[-1, RAMP.from], [1, RAMP.to]] as const) { assert.ok(Math.abs(ramp.x + s * ramp.hx * Math.cos(m) - ramp.hy * Math.sin(m) - x) < 1e-3); assert.ok(Math.abs(ramp.y - 250 + s * ramp.hx * Math.sin(m) + ramp.hy * Math.cos(m) - y) < 1e-3); }
});
test('the wall on the border is as large as before in small faces, and looks the same way', () => {
  const was = pieces(), is = finer(was, 36), sum = ({ pos, nrm }: { pos: number[]; nrm: number[] }): { m2: number; most: number; wrong: number } => { let m2 = 0, most = 0, wrong = 0; for (let i = 0; i < pos.length; i += 9) { const [a, b, c] = [0, 3, 6].map((k) => pos.slice(i + k, i + k + 3)) as [number[], number[], number[]], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!), n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!]; m2 += Math.hypot(...n) / 2; most = Math.max(most, Math.hypot(...u), Math.hypot(...w)); if (n.reduce((s, v, k) => s + v * nrm[i + k]!, 0) < 0) wrong++; } return { m2, most, wrong }; };
  const a = sum(was), b = sum(is); assert.ok(Math.abs(a.m2 - b.m2) < 1, `${a.m2} ${b.m2}`); assert.ok(b.most <= 36 && a.most > 60); assert.equal(b.wrong, a.wrong); assert.ok(is.pos.length / 9 < 8000, `${is.pos.length / 9} faces`);
});
test('the evening sun does not shine through the western tunnel into the hall, and a rider fits under its beam', () => {
  const [x, y] = DISTRICT.towards as unknown as [number, number, number], up = y / -x, lit = (at: number): number => BEAM.y[0] - up * (at - BEAM.x[1]);   // how high at this place the light still comes in under the beam
  assert.ok(x < -.9 && lit(RAMP.from[0]) < RAMP.from[1] - .3, `${lit(RAMP.from[0])}`); assert.ok(OPENING.high - up * (HALL.x[0] + 250) > HALL.floor);   // (without it, it did)
  assert.ok(BEAM.y[0] > 5 && BEAM.y[1] > OPENING.high && BEAM.z[0] < OPENING.z[0] && BEAM.z[1] > OPENING.z[1]);
});
test('the roads from the south and the north are open: as wide as the road, and past the gatehouse on the dam', () => {
  // (the lengths as the room has them: origins of the copies, middles of the boxes)
  const railing = [-6.78, -4.83, -2.89, -.94, 1, 2.94, 4.89, 6.83].map((x) => [x, 250.22, 249.32] as const), stays = railing.filter((p) => !inPass(...p)).map(([x]) => x);
  assert.deepEqual(stays, [-6.78, 6.83]); assert.deepEqual([-6.78, -4.83, 4.89, 6.83].filter((x) => !inPass(x, 250.72, 249.32)), [-6.78, 6.83]);
  assert.ok(inPass(9.12, 250.49, -242.37) && inPass(8.99, 250.49, -242.38)); for (const [x, z] of [[16.35, -241.57], [-9.82, -232.66], [3.63, -232.45], [-1.4, -239.9]] as const) assert.ok(!inPass(x, 250.49, z), `${x} ${z} stays`);
  // (the kerb and the paving stay: they are the floor of the way)
  assert.ok(!inPass(1, 249.91, 249.71) && !inPass(1, 249.87, 247.6));
  const o = new InstancedMesh(new BoxGeometry(1.94, 1.2, .12), undefined, railing.length), of = new Group().add(o); railing.forEach((p, i) => o.setMatrixAt(i, new Matrix4().makeTranslation(...p))); assert.equal(cleared(of).copies, 6); assert.equal(o.count, 2);
});

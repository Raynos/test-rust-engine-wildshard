import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { encodePack, PackData, type Pack } from '../../../packages/sdk/src/pack.ts';
import { checkPack, openPack, readPack, type OpenPack } from '../../../packages/sdk/src/read.ts';
import { BANK, SIDE } from '../../../zones/roads/bend.ts';
import { addRing, gatesOf, HALF, landOf, lift, type Colours, type Pieces } from '../src/ring.ts';
import { GATE_STEP, SIDES } from '../src/solid.ts';
import { overRing } from '../src/over.ts';

const OUT = resolve(import.meta.dirname, '../../../out'), has = (f: string): boolean => existsSync(join(OUT, f));
const built = ['road-strip.wspack', 'road-round.wspack', 'road-cliff.wspack'].every(has), skip = built ? false : 'build zones/roads/strip, round and cliff first';
const pieces = (): Pieces => ({ strip: readPack(join(OUT, 'road-strip.wspack')), round: readPack(join(OUT, 'road-round.wspack')), cliff: readPack(join(OUT, 'road-cliff.wspack')) });
const colours = Object.fromEntries(SIDES.map((s, i) => [s, [0.1 * (i + 1), 0.2, 0.05]])) as unknown as Colours;
const reopen = (p: { pack: Pack; data: PackData }): OpenPack => openPack(new Uint8Array(Buffer.concat(encodePack(p.pack, p.data))));

/** A square of plain land, level at its gates, as a pack. */
function land(height: (x: number, z: number) => number, more: number[][] = []): OpenPack {
  const data = new PackData(), n = 101, pos: number[] = [], idx: number[] = [], at = (i: number): number => i * 5 - SIDE;
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) pos.push(at(x), height(at(x), at(z)), at(z));
  for (let z = 0; z + 1 < n; z++) for (let x = 0; x + 1 < n; x++) { const a = z * n + x; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
  for (const t of more) { idx.push(pos.length / 3, pos.length / 3 + 1, pos.length / 3 + 2); pos.push(...t); }
  const box: Pack['zone']['bounds'] = [-SIDE, -100, -SIDE, SIDE, 100, SIDE], grey: [number, number, number] = [0.2, 0.2, 0.2];
  const pack: Pack = {
    zone: { slug: 'land', name: 'Land', variant: 'travel', seed: 1, source: 'test', bounds: box, ground: 0 },
    meshes: [{ name: 'ground', pos: data.add(Float32Array.from(pos), 3), idx: data.add(Uint32Array.from(idx), 1) }], materials: [{ name: 'grey', side: 'front', alpha: 'opaque', standard: { color: grey, rough: 1, metal: 0, emissive: [0, 0, 0], vertexColor: false } }], textures: [], shaders: [],
    instances: [{ mesh: 0, material: 0, space: 0, xf: data.add(Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0), 12), kind: 'static' }],
    spaces: [{ name: 'outside', sun: null, sky: { zenith: grey, horizon: grey, ground: grey }, ambient: { up: grey, down: grey }, fog: { color: grey, density: 0, start: 0 }, halo: grey, exposure: 1, box }],
    openings: [], movers: [], lights: [], live: [], colliders: [{ mesh: 0, surface: 'grass' }], spawns: [], fields: [], rides: [], routes: [], losses: [],
  };
  return reopen({ pack, data });
}
const gated = (h: (x: number, z: number) => number) => (x: number, z: number): number => (Math.min(Math.abs(x), Math.abs(z)) < 12 ? 0 : h(x, z));
const LANDS = { rolling: land(gated((x, z) => 4 * Math.sin(x * 0.03) * Math.cos(z * 0.02))), high: land(gated(() => 60)), low: land(gated(() => -9)) };
/** Every triangle corner of the ring's own ground, by place. */
function ground(open: OpenPack, from: number): { name: string; p: number[] }[] {
  return open.pack.meshes.slice(from).flatMap((m) => { if (!/, /.test(m.name)) return []; const a = open.f32(m.pos, 3); return Array.from({ length: a.length / 3 }, (_, i) => ({ name: m.name, p: [...a.subarray(i * 3, i * 3 + 3)] })); });
}

test('any two zones meet point for point along the middle of the road, at height 0', { skip }, () => {
  const sets = Object.values(LANDS).map((l) => ground(reopen(addRing(l, pieces(), landOf(l), colours)), 1));
  // Along the outer border, by how far along it: a zone's own point must be there on the other side as well.
  const border = (pts: { p: number[] }[], axis: 0 | 2, sign: number): number[] => [...new Set(pts.filter(({ p }) => Math.abs(p[axis] - sign * HALF) < 1e-4).map(({ p }) => { assert.ok(Math.abs(p[1]) < 0.46, `${p}`); if (Math.hypot(HALF - Math.abs(p[0]), HALF - Math.abs(p[2])) > 6.01) assert.equal(p[1], 0); return Math.round(p[2 - axis] * 1000); }))].sort((a, b) => a - b);
  for (const a of sets) for (const b of sets) for (const axis of [0, 2] as const) { const [mine, theirs] = [border(a, axis, 1), border(b, axis, -1)]; assert.ok(mine.length > 50, `${mine.length} points`); assert.deepEqual(mine, theirs); }
});
test('every road end meets the gate of its zone', { skip }, () => {
  for (const l of Object.values(LANDS)) {
    const side = landOf(l), pts = ground(reopen(addRing(l, pieces(), side, colours)), 1);
    for (const s of SIDES) {
      const g = gatesOf(side)[s]; assert.ok(g.open); assert.equal(g.height, 0);
      const axis = s === 'east' || s === 'west' ? 0 : 2, sign = s === 'east' || s === 'south' ? 1 : -1, end = pts.filter(({ name, p }) => name.startsWith('asphalt') && Math.abs(p[axis] - sign * SIDE) < 1e-3 && Math.abs(p[2 - axis]) <= 4.01);
      assert.ok(end.length >= 3, s); for (const { p } of end) assert.ok(Math.abs(p[1] - g.height!) <= GATE_STEP);
    }
  }
  assert.ok(!gatesOf(landOf(land(() => 5))).north.open);
});
test('the verge meets the land, or a cliff goes between them; strips and corners share their seam', { skip }, () => {
  for (const [name, l] of Object.entries(LANDS)) {
    const side = landOf(l), { pack, notes } = addRing(l, pieces(), side, colours);
    assert.equal(notes.some((n) => n.startsWith('Cliffs')), pack.meshes.some((m) => m.name.startsWith('cliff')), name);
    if (name === 'high') assert.equal(pack.meshes.filter((m) => m.name.startsWith('cliff')).length, 4);
    for (let u = 250; u <= HALF; u += 1.25) for (const s of [-1, 1]) for (const t of [-1, 1]) { assert.ok(Math.abs(lift(side, s * u, t * 249.999) - lift(side, s * u, t * 250.001)) < 0.01); assert.ok(Math.abs(lift(side, t * 249.999, s * u) - lift(side, t * 250.001, s * u)) < 0.01); assert.ok(Math.abs(lift(side, s * u, t * 100)) <= BANK); }
  }
});
/** Whether a ray meets the front of a triangle. */
function hit(o: number[], d: number[], v: number[]): boolean {
  const e = [3, 4, 5].map((k) => v[k] - v[k - 3]), f = [6, 7, 8].map((k) => v[k] - v[k - 6]), cross = (a: number[], b: number[]): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: number[], b: number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const n = cross(e, f), det = -dot(n, d); if (det <= 1e-12) return false;
  const s = [0, 1, 2].map((k) => o[k] - v[k]), q = cross(s, d), t = dot(n, s) / det, u = dot(f, q) / det, w = -dot(e, q) / det;
  return t >= 0 && u >= 0 && w >= 0 && u + w <= 1;
}
test('no view from above sees between the land and the road, and the lip stays under the land', { skip }, () => {
  // Rough right up to the border, unlike the verge, which is smooth. It needs no cliffs to hide the difference.
  const rough = land((x, z) => 0.19 * Math.sin(x * 1.1 + z * 0.9) * Math.min(1, Math.max(0, (Math.min(Math.abs(x), Math.abs(z)) - 6) / 10)));
  for (const [name, l] of Object.entries({ ...LANDS, rough })) for (const lips of [true, false]) {
    const side = landOf(l), open = reopen(addRing(l, pieces(), side, colours)), tris: number[][] = [];
    for (const g of open.pack.instances) {
      const m = open.pack.meshes[g.mesh]; if (g.xf.n !== 1 || (!lips && m.name.startsWith('lip'))) continue;
      const p = open.f32(m.pos, 3), idx = open.u32(m.idx), both = open.pack.materials[g.material].side === 'double';
      for (let t = 0; t < idx.length; t += 3) {
        const v = [0, 1, 2].flatMap((k) => [...p.subarray(idx[t + k] * 3, idx[t + k] * 3 + 3)]);
        if (Math.min(v[0], v[3], v[6]) > 256 || Math.max(v[0], v[3], v[6]) < 244) continue;
        tris.push(v); if (both) tris.push([...v.slice(0, 3), ...v.slice(6, 9), ...v.slice(3, 6)]);
      }
      if (m.name === 'lip, east') for (let i = 0; i < p.length; i += 3) if (p[i] < 249.5) assert.ok(p[i + 1] <= side.ground(p[i], Math.max(-249.9, Math.min(249.9, p[i + 2])))! - 0.29, `${name}: the lip shows at ${p.subarray(i, i + 3)}`);
    }
    // From inside just over the land's edge, where the verge may be higher; from outside just under it, where it may be lower.
    let through = 0;
    for (let k = 0; k < 600; k++) {
      const z = -240 + k * 0.8009, out = k & 1 ? 1 : -1, dx = out * [0.1, 0.6, 1.5][k % 3], y = side.ground(249.98, z)! - out * [0.03, 0.1, 0.2, 0.3][(k >> 1) % 4], d = [-dx, -1, 0.05 * ((k % 5) - 2)];
      // These lands jump up to 60 m beside their gates, within one step of the readings. Real ones have walls there.
      if (Math.abs(z) < 17 && name !== 'rough') continue;
      if (out < 0 && name === 'high') continue; // over a cliff and far down, onto what this strip leaves out
      if (!tris.some((v) => hit([250 + dx * 20, y + 20, z - d[2] * 20], d, v))) through++;
    }
    if (lips) assert.equal(through, 0, `${name}: ${through} of 600 views go through`); else if (name === 'rough') assert.ok(through > 20, 'the test sees slits when there is no lip');
  }
});
test('nothing leaves the cell, nothing is lost, and every array survives', { skip }, () => {
  for (const l of Object.values(LANDS)) {
    const made = addRing(l, pieces(), landOf(l), colours), open = reopen(made); assert.deepEqual(checkPack(open), []);
    assert.deepEqual([0, 2, 3, 5].map((k) => open.pack.zone.bounds[k]), [-HALF, -HALF, HALF, HALF]);
    assert.deepEqual(open.f32(open.pack.meshes[0].pos, 3), l.f32(l.pack.meshes[0].pos, 3));
    let lamps = 0;
    for (const g of open.pack.instances) {
      const pos = open.f32(open.pack.meshes[g.mesh].pos, 3), xf = open.f32(g.xf, 12); if (open.pack.meshes[g.mesh].name === 'lamp post') lamps += g.xf.n;
      const box = [0, 1, 2].map((c) => { let lo = Infinity, hi = -Infinity; for (let i = c; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); } return [lo, hi]; });
      // The cook measures a copy by the corners of its box, and refuses neighbours that overlap at all.
      for (let k = 0; k < xf.length; k += 12) for (let c = 0; c < 8; c++) for (const r of [0, 8]) assert.ok(Math.abs(Math.fround(xf[k + r] * box[0][c & 1] + xf[k + r + 1] * box[1][(c >> 1) & 1] + xf[k + r + 2] * box[2][c >> 2] + xf[k + r + 3])) <= HALF, open.pack.meshes[g.mesh].name);
    }
    assert.equal(lamps, 4 * 10 + 4, 'half of every strip\'s twenty, and one arm of every roundabout');
  }
});
test('the ground is the floor nearest the road: not a rock overhead, not a cellar', () => {
  const flat = (y: number, up: boolean): number[] => { const t = [[-400, y, -400], [-400, y, 400], [400, y, 0]]; return (up ? t : [t[0], t[2], t[1]]).flat(); };
  const edge = landOf(land(() => 0, [flat(80, false), flat(85, true), flat(-54, true)])).edges.north; assert.ok(edge.every((y) => y === 0));
  const floating = landOf(land(() => -200, [flat(80, false), flat(85, true)])).edges.north; assert.ok(floating.every((y) => y === null));
  const hill = landOf(land(() => 60)).edges.north; assert.ok(hill.every((y) => y === 60));
});
test('the real zones\' gates are level with the road', { skip }, () => {
  for (const f of ['village', 'glowfen', 'sky-reach', 'nine-dragon'].map((n) => `${n}.travel.wspack`).filter(has)) { const g = gatesOf(landOf(readPack(join(OUT, f)))); for (const s of SIDES) assert.ok(g[s].open, `${f}, ${s}: ${g[s].height}`); }
});
test('what stands on a road is told from what hangs high over it or stays on the verge', () => {
  const wall = (x: number, y0: number, y1: number, z: number): number[] => [x, y0, z, x + 4, y0, z, x, y1, z];
  const list = (...more: number[][]): ReturnType<typeof overRing> => { const l = land(() => 0, more); return overRing(l, landOf(land(() => 0))); };
  assert.deepEqual(list(), []);
  const [trunk] = list(wall(275, 0.2, 9, 60)); assert.ok(trunk.bad && trunk.road < 1);
  const [bough] = list(wall(275, 12, 20, 60)); assert.ok(!bough.bad && bough.road > 11.9);
  const [bush] = list(wall(252, 0.2, 1, 60)); assert.ok(!bush.bad && bush.road === Infinity && bush.verge > 0.5);
  const [past] = list(wall(279, 12, 20, 60)); assert.ok(past.bad, 'reaches into the next cell');
  const [floor] = list([250, 0, -3, 251, 0, 3, 251, 0, -3]); assert.ok(floor.level && !floor.bad);
});

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { encodePack, PackData, type Pack } from '../../../packages/sdk/src/pack.ts';
import { checkPack, openPack, readPack, type OpenPack } from '../../../packages/sdk/src/read.ts';
import { BANK, SIDE, VOID } from '../../../zones/roads/bend.ts';
import { holes, LEEWAY, overlaps, sayFaults } from '../src/faults.ts';
import { addRing, BANKS, cliffsOf, DRESS, gatesOf, HALF, landOf, lift, type Colours, type Pieces } from '../src/ring.ts';
import { GATE_STEP, SIDES, type Side } from '../src/solid.ts';
import { overRing } from '../src/over.ts';
import { openBelow } from '../src/below.ts';
import { Rim } from '../src/rim.ts';
import { bankFor, crossing } from '../src/bank.ts';
import { Curtain } from '../src/curtain.ts';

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
    zone: { slug: 'land', name: 'Land', seed: 1, source: 'test', bounds: box, ground: 0 },
    meshes: [{ name: 'ground', pos: data.add(Float32Array.from(pos), 3), idx: data.add(Uint32Array.from(idx), 1) }], materials: [{ name: 'grey', side: 'front', alpha: 'opaque', standard: { color: grey, rough: 1, metal: 0, emissive: [0, 0, 0], vertexColor: false } }], textures: [], shaders: [],
    instances: [{ mesh: 0, material: 0, space: 0, xf: data.add(Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0), 12), kind: 'static' }],
    spaces: [{ name: 'outside', sun: null, sky: { zenith: grey, horizon: grey, ground: grey }, ambient: { up: grey, down: grey }, fog: { color: grey, density: 0, start: 0 }, halo: grey, exposure: 1, box }],
    openings: [], movers: [], lights: [], live: [], colliders: [{ mesh: 0, surface: 'grass' }], spawns: [], fields: [], rides: [], routes: [], losses: [],
  };
  return reopen({ pack, data });
}
const gated = (h: (x: number, z: number) => number) => (x: number, z: number): number => (Math.min(Math.abs(x), Math.abs(z)) < 12 ? 0 : h(x, z));
const LANDS = { rolling: land(gated((x, z) => 4 * Math.sin(x * 0.03) * Math.cos(z * 0.02))), high: land(gated(() => 60)), low: land(gated(() => -9)) };
/** For a ring that can't find the land's own edge, as where the land ends short of the border. */
const NO_RIM = Object.assign(Object.create(Rim.prototype) as Rim, { segs: { north: [], east: [], south: [], west: [] } });
/** Every triangle corner of the ring's own ground, by place. */
function ground(open: OpenPack, from: number): { name: string; p: number[] }[] {
  return open.pack.meshes.slice(from).flatMap((m) => { if (!/, /.test(m.name)) return []; const a = open.f32(m.pos, 3); return Array.from({ length: a.length / 3 }, (_, i) => ({ name: m.name, p: [...a.subarray(i * 3, i * 3 + 3)] })); });
}

test('any two zones meet point for point along the middle of the road, at height 0', { skip }, () => {
  const sets = Object.values(LANDS).map((l) => ground(reopen(addRing(l, pieces(), landOf(l), colours)), 1));
  // Along the outer border, by how far along it: a zone's own point must be there on the other side as well.
  const border = (pts: { p: number[] }[], axis: 0 | 2, sign: number): number[] => [...new Set(pts.filter(({ p }) => Math.abs(p[axis] - sign * HALF) < 1e-4).map(({ p }) => { assert.ok(Math.abs(p[1]) < 0.46, `${p}`); if (Math.hypot(HALF - Math.abs(p[0]), HALF - Math.abs(p[2])) > 6.2) assert.equal(p[1], 0); return Math.round(p[2 - axis] * 1000); }))].sort((a, b) => a - b);
  for (const a of sets) for (const b of sets) for (const axis of [0, 2] as const) { const [mine, theirs] = [border(a, axis, 1), border(b, axis, -1)]; assert.ok(mine.length > 50, `${mine.length} points`); assert.deepEqual(mine, theirs); }
});
test('verges and cliffs wear the land\'s own material if it asks for that by its name, and the road never does', { skip }, () => {
  const wears = (name: string): string[] => { const l = structuredClone(LANDS.high.pack); l.materials[0]!.name = name; const from = Object.assign(Object.create(Object.getPrototypeOf(LANDS.high)) as OpenPack, LANDS.high, { pack: l }), { pack, first } = addRing(from, pieces(), landOf(from), colours); return pack.instances.slice(first).filter((g) => { const m = pack.materials[g.material]!; assert.ok(g.material > 0 && m.name !== name, 'it keeps its own name'); return JSON.stringify(m.standard) === JSON.stringify(l.materials[0]!.standard); }).map((g) => pack.meshes[g.mesh]!.name.split(/[ ,]/)[0]!); };
  assert.deepEqual(wears('grey'), []);
  const own = new Set(wears(DRESS)); assert.ok(own.has('verge') && own.has('cliff'), [...own].join()); assert.ok(![...own].some((n) => !/^(verge|lip|cliff)/.test(n)), [...own].join());
  const banks = new Set(wears(BANKS)); assert.ok(banks.has('verge') && ![...banks].some((n) => !/^(verge|lip)/.test(n)), [...banks].join());
});
test('leaves and rectangles told as numbers come through the ring as they were', { skip }, () => {
  const l = LANDS.rolling, data = new PackData(), row = (n: number, by: number): Float32Array => Float32Array.from({ length: n }, (_, i) => i * by + 0.5), was = { corners: row(12, 3), rows: row(40, 5), walls: row(10, 7), panels: row(26, 9) };
  const pack = structuredClone(l.pack), ground = pack.meshes[0]!, corners = data.add(was.corners, 6);
  ground.pos = data.add(l.f32(ground.pos, 3), 3); ground.idx = data.add(l.u32(ground.idx), 1); pack.instances[0]!.xf = data.add(l.f32(l.pack.instances[0]!.xf, 12), 12);
  pack.meshes.push({ ...ground, name: 'bush', foliage: { fine: { corners } as never, plain: { corners } as never, rows: data.add(was.rows, 20) }, panels: { walls: data.add(was.walls, 5), rows: data.add(was.panels, 13), laws: [] } });
  const from = reopen({ pack, data }), made = reopen(addRing(from, pieces(), landOf(from), colours)), bush = made.pack.meshes.find((m) => m.name === 'bush')!;
  assert.deepEqual([bush.foliage!.fine.corners, bush.foliage!.plain.corners].map((r) => made.f32(r, 6)), [was.corners, was.corners]);
  assert.deepEqual([made.f32(bush.foliage!.rows, 20), made.f32(bush.panels!.walls, 5), made.f32(bush.panels!.rows, 13)], [was.rows, was.walls, was.panels]);
});
test('every road end meets the gate of its zone', { skip }, () => {
  for (const l of Object.values(LANDS)) {
    const side = landOf(l), pts = ground(reopen(addRing(l, pieces(), side, colours)), 1);
    for (const s of SIDES) {
      const g = gatesOf(side)[s]; assert.ok(g.open); assert.equal(g.height, 0);
      const axis = s === 'east' || s === 'west' ? 0 : 2, sign = s === 'east' || s === 'south' ? 1 : -1, end = pts.filter(({ name, p }) => name.startsWith('asphalt') && Math.abs(p[axis] - sign * SIDE) < 1e-3 && Math.abs(p[2 - axis]) <= 4.3);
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
  for (const [name, l] of Object.entries({ ...LANDS, rough })) for (const join of [true, false]) for (const lips of [true, false]) {
    const read = landOf(l), side = join ? read : { ...read, rim: NO_RIM }, open = reopen(addRing(l, pieces(), side, colours)), tris: number[][] = [];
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
    // Where the ring ends in the land's own points it needs no lip.
    if (lips || (join && name === 'rough')) assert.equal(through, 0, `${name}, ${join ? 'joined' : 'apart'}: ${through} of 600 views go through`); else if (name === 'rough') assert.ok(through > 5, `the test sees slits when there is no lip: ${through}`);
  }
});
test('nothing leaves the cell, nothing is lost, and every array survives', { skip }, () => {
  for (const l of Object.values(LANDS)) {
    const made = addRing(l, pieces(), landOf(l), colours), open = reopen(made); assert.deepEqual(checkPack(open), []);
    assert.deepEqual([0, 2, 3, 5].map((k) => open.pack.zone.bounds[k]), [-HALF, -HALF, HALF, HALF]);
    const own = l.f32(l.pack.meshes[0].pos, 3); assert.deepEqual(open.f32(open.pack.meshes[0].pos, 3).slice(0, own.length), own);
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
test('the ring is one joined surface along the land, and only its edge lies on the line', { skip }, () => {
  for (const [name, l] of Object.entries(LANDS)) {
    const made = addRing(l, pieces(), landOf(l), colours), open = reopen(made), flat = new Map<string, Set<number>>(), key = (v: number): number => Math.round(v * 1000);
    for (const g of open.pack.instances.slice(made.first)) {
      const m = open.pack.meshes[g.mesh]; if (g.xf.n > 12) continue;
      const p = open.f32(m.pos, 3), idx = open.u32(m.idx), kind = /^(lip|cliff)/.test(m.name) ? 'bank' : /kerb/.test(m.name) ? 'kerb' : 'road', on = (i: number): boolean => Math.abs(p[i * 3] - SIDE) < 1e-3 && Math.abs(p[i * 3 + 2]) <= SIDE;
      for (let t = 0; t < idx.length; t += 3) {
        const c = [0, 1, 2].map((k) => idx[t + k]); assert.ok(!c.every(on), `${name}: a triangle of ${m.name} lies flat on the line`);
        for (const i of c.filter(on)) { const s = flat.get(kind) ?? new Set(); s.add(key(p[i * 3 + 2])); flat.set(kind, s); }
      }
    }
    assert.ok(!flat.has('kerb')); const [bank, road] = [flat.get('bank') ?? new Set<number>(), flat.get('road')!]; assert.deepEqual([...bank].filter((s) => !road.has(s)), [], name);
  }
});
test('where the land ends on the border, its edge and the ring are the same points, height and all', { skip }, () => {
  const wavy = land(gated((x, z) => 4 * Math.sin(x * 0.03) * Math.cos(z * 0.02) + 0.2 * Math.sin(x * 1.3 + z)));
  // A corner of the land, whose one triangle has an edge on two sides, is cut from both.
  for (const l of [LANDS.rolling, wavy]) {
    const made = addRing(l, pieces(), landOf(l), colours), open = reopen(made), sets = { land: new Set<string>(), ring: new Set<string>() }; assert.deepEqual(checkPack(open), []);
    let size = 0;
    open.pack.instances.forEach((g, gi) => {
      const m = open.pack.meshes[g.mesh]; if (g.xf.n !== 1 || /^(lip|cliff)|kerb/.test(m.name)) return;
      const p = open.f32(m.pos, 3), idx = open.u32(m.idx), on = (i: number): boolean => Math.abs(Math.abs(p[i * 3]) - SIDE) < 1e-3 && Math.abs(p[i * 3 + 2]) <= SIDE || Math.abs(Math.abs(p[i * 3 + 2]) - SIDE) < 1e-3 && Math.abs(p[i * 3]) <= SIDE;
      for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const [a, b, c] = [idx[t + e], idx[t + (e + 1) % 3], idx[t + (e + 2) % 3]]; if (on(a) && on(b) && !on(c)) sets[gi < made.first ? 'land' : 'ring'].add([a, b].map((i) => [...p.subarray(i * 3, i * 3 + 3)].join()).sort().join('|')); }
      if (gi < made.first) for (let t = 0; t < idx.length; t += 3) { const q = [0, 1, 2].map((k) => idx[t + k] * 3); size += ((p[q[1] + 2] - p[q[0] + 2]) * (p[q[2]] - p[q[0]]) - (p[q[1]] - p[q[0]]) * (p[q[2] + 2] - p[q[0] + 2])) / 2; }
    });
    assert.ok(sets.ring.size >= 800, `${sets.ring.size} edges`); const apart = [...sets.ring].filter((e) => !sets.land.has(e));
    assert.deepEqual(apart.filter((e) => Math.min(...e.split('|')[0].split(',').map((v) => Math.abs(Number(v)))) > 20), [], 'only beside a gate, where this land jumps, may the two be apart');
    assert.ok(Math.abs(size - 250000) < 0.1, `cutting its edge leaves the land whole: ${size}`);
  }
});
/** An upright sheet along the east side, facing the road, in columns of 5 m; `skipped` leaves some out. */
const sheet = (x: number, y0: number, y1: number, skipped: (z: number) => boolean = () => false): number[][] => Array.from({ length: 100 }, (_, i) => i * 5 - SIDE).filter((z) => !skipped(z)).flatMap((z) => [[x, y0, z, x, y1, z, x, y0, z + 5], [x, y1, z, x, y1, z + 5, x, y0, z + 5]]);
/** The same without the ring's cliff beside the gate, where the land of a test jumps 60 m between two readings. */
const away = (o: OpenPack, first: number): OpenPack => {
  const cut = new Map(o.pack.instances.slice(first).map((g) => o.pack.meshes[g.mesh]).filter((m) => m.name.startsWith('cliff, ')).map((m) => {
    const p = o.f32(m.pos, 3), idx = Uint32Array.from(o.u32(m.idx)); for (let t = 0; t < idx.length; t += 3) if ([0, 1, 2].some((k) => Math.min(Math.abs(p[idx[t + k] * 3]), Math.abs(p[idx[t + k] * 3 + 2])) < 20)) idx.fill(idx[t], t, t + 3); return [m.idx, idx] as const; }));
  return { ...o, u32: (r) => cut.get(r) ?? o.u32(r) };
};
test('a zone with its own closed wall gets no cliff there, and one with half a wall gets it well behind', { skip }, () => {
  const on = (l: OpenPack): { cliff: number[] | null; faults: string; holes: string[] } => {
    const side = landOf(l), made = addRing(l, pieces(), side, colours), open = reopen(made), m = open.pack.meshes.find((m) => m.name === 'cliff, east'), p = m && open.f32(m.pos, 3);
    return { cliff: p ? Array.from({ length: p.length / 3 }, (_, i) => i).filter((i) => Math.abs(p[i * 3 + 2]) > 20).map((i) => SIDE - p[i * 3]) : null, faults: overlaps(away(open, made.first), made.first).filter((o) => o.ring === 'cliff, east' && o.patch > LEEWAY).map((o) => JSON.stringify(o)).join(), holes: holes(open, made.first, side.ground, made.verge).filter((h) => h.side === 'east' && Math.abs(h.from) > 20).map((h) => [h.from, h.to, h.low, h.high].map((v) => v.toFixed(1)).join(' ')) };
  };
  const high = gated(() => 60), gate = (z: number): boolean => Math.abs(z + 2.5) < 14, closed = on(land(high, sheet(249.98, -13, 60, gate))), half = on(land(high, sheet(249.98, -13, 40, gate))), none = on(land(high));
  assert.ok(!closed.cliff?.length); assert.equal(closed.faults, ''); assert.ok(half.cliff && Math.max(...half.cliff) > 0.3); assert.equal(half.faults, ''); assert.ok(none.cliff);
  // Not beside the gate, where the land of this test jumps 60 m between two readings.
  assert.deepEqual([closed.holes, half.holes, none.holes], [[], [], []]);
});
test('leaves are never a wall, and never the land', () => {
  const l = land(gated(() => 60), sheet(249.98, -13, 60)), as = (g: object, m: object): OpenPack => ({ ...l, pack: { ...l.pack, instances: l.pack.instances.map((i) => ({ ...i, ...g })), materials: l.pack.materials.map((x) => ({ ...x, ...m })) } });
  assert.ok(new Curtain(l).closed('east', 100, 12, 60)); assert.ok(new Rim(l).segs.east.length > 50);
  for (const leaves of [as({ kind: 'tree' }, {}), as({ kind: 'plant' }, {}), as({}, { alpha: 'mask' }), as({}, { name: 'Oak leaves' })]) { assert.ok(!new Curtain(leaves).closed('east', 100, 12, 60)); assert.equal(new Rim(leaves).segs.east.length, 0); }
});
test('a gorge deeper than the ring\'s cliff is open at its end, unless the zone shuts it', { skip }, () => {
  // 186 m deep and 80 m wide, out through the north side, as in the city that brought it.
  const deep = (x: number, z: number): number => (Math.abs(x - 100) < 40 && z < -100 ? -186 : 0), seen = (l: OpenPack): string[] => openBelow(reopen(addRing(l, pieces(), landOf(l), colours))).map((o) => `${o.side} ${o.from} ${o.to} ${o.low} ${o.wall.toFixed(2)}`);
  assert.deepEqual(seen(land(deep)), ['north 60.5 139.5 -186 Infinity']);
  const wall = (z: number): number[][] => [[55, -187, z, 145, -187, z, 145, 0, z], [55, -187, z, 145, 0, z, 55, 0, z]];
  assert.deepEqual(seen(land(deep, wall(-250.005))), []); assert.deepEqual(seen(land(deep, wall(-250.45))), ['north 60.5 139.5 -186 0.45'], 'a gap that somebody falls through');
  for (const l of Object.values(LANDS)) assert.deepEqual(seen(l), []);
});
test('a hole under the land and a cliff in the plane of a wall are both found', { skip }, () => {
  const l = land(gated(() => 60)), side = landOf(l), made = addRing(l, pieces(), side, colours), seen = (o: OpenPack, first: number): string[] => holes(o, first, side.ground, made.verge).filter((h) => Math.abs(h.from) > 20 && h.side === 'east').map((h) => `${h.from}`);
  assert.deepEqual(seen(reopen(made), made.first), []);
  // Take the cliff's triangles round 100 m out.
  const open = reopen(made), m = open.pack.meshes.find((x) => x.name === 'cliff, east')!, p = open.f32(m.pos, 3), idx = open.u32(m.idx);
  for (let t = 0; t < idx.length; t += 3) if ([0, 1, 2].some((k) => Math.abs(p[idx[t + k] * 3 + 2] - 100) < 2)) idx.fill(idx[t], t, t + 3);
  const cut = structuredClone(open.pack);
  assert.equal(holes({ ...open, pack: cut, u32: (r) => (r === cut.meshes[open.pack.meshes.indexOf(m)].idx ? idx : open.u32(r)) }, made.first, side.ground, made.verge).filter((h) => h.side === 'east' && Math.abs(h.from - 100) < 4).length, 1);
  // The same ring round a zone that has a wall after all.
  const walled = addRing(l, pieces(), side, colours), wall = land(gated(() => 60), sheet(249.98, 0, 60)), both = reopen(walled), z = wall.pack.meshes[0], n = both.pack.meshes.length;
  const joined: OpenPack = { ...both, pack: { ...both.pack, meshes: [...both.pack.meshes, z], instances: [{ ...both.pack.instances[0], mesh: n }, ...both.pack.instances] }, f32: (r, k) => (r === z.pos ? wall.f32(r, k) : both.f32(r, k)), u32: (r) => (r === z.idx ? wall.u32(r) : both.u32(r)) };
  assert.ok(overlaps(joined, walled.first + 1).some((o) => o.ring === 'cliff, east' && o.patch > LEEWAY));
});
test('the ground is the floor nearest the road: not a rock overhead, not a cellar', () => {
  const flat = (y: number, up: boolean): number[] => { const t = [[-400, y, -400], [-400, y, 400], [400, y, 0]]; return (up ? t : [t[0], t[2], t[1]]).flat(); };
  const edge = landOf(land(() => 0, [flat(80, false), flat(85, true), flat(-54, true)])).edges.north; assert.ok(edge.every((y) => y === 0));
  const floating = landOf(land(() => -200, [flat(80, false), flat(85, true)])).edges.north; assert.ok(floating.every((y) => y === null));
  const hill = landOf(land(() => 60)).edges.north; assert.ok(hill.every((y) => y === 60));
  const sunk = landOf(land(() => 60, [flat(40, false), flat(62, true)])).edges.north; assert.ok(sunk.every((y) => y !== null && y >= 60), 'a rock with its foot in the land is no roof');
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
test('a cliff that stands back behind a rock still ends in the land\'s own edge', { skip }, () => {
  // A rock face 10 cm behind the line, up to 40 m under land at 60 m, and 1 m wide.
  const l = land(gated(() => 60), [[249.9, -13, 102, 249.9, 40, 102, 249.9, -13, 103], [249.9, 40, 102, 249.9, 40, 103, 249.9, -13, 103]]), side = landOf(l), open = reopen(addRing(l, pieces(), side, colours)), m = open.pack.meshes.find((x) => x.name === 'cliff, east')!, p = open.f32(m.pos, 3);
  const all = Array.from({ length: p.length / 3 }, (_, i) => [...p.subarray(i * 3, i * 3 + 3)]).filter((v) => Math.abs(v[2]) > 30), tops = all.filter((v) => Math.abs(v[1] - 60) < 1e-3);
  assert.ok(tops.length > 50 && tops.every((v) => v[0] === SIDE)); const behind = all.filter((v) => v[2] >= 101 && v[2] <= 104 && v[1] > 12.1 && v[1] < 58.4);
  assert.ok(behind.length && behind.every((v) => SIDE - v[0] > 0.3));
});

test('A cliff that stands back leans out to the land\'s edge, and as steeply as the land behind it falls', () => {
  const edge = [-10, -7.5, -5].map((s): [number, number, number] => [s, 12, 60]);
  const lean = (neck?: number): number => {
    const bank = bankFor('east', edge, { ground: () => 60, cliff: () => ({ top: 60, back: 1, neck }), wall: () => false, below: () => null }, () => true), p = bank.cliff.pos;
    const rows = Array.from({ length: p.length / 3 }, (_, i) => [p[i * 3], p[i * 3 + 1]]);
    assert.ok(rows.some(([x, y]) => x === SIDE && y === 60), 'it ends in the land\'s own point');
    return 60 - Math.max(...rows.filter(([x]) => x === SIDE - 1).map(([, y]) => y));
  };
  assert.equal(lean(), 1.5);
  assert.equal(lean(6), 6);
});
test('two cliffs share the upright they meet in at a corner, also where one is taller, so no slit stays open between them', () => {
  // The last column of a side's cliff at the south-east corner: how far out along x and along z, and how high.
  const ends = (side: 'east' | 'south', top: number): number[][] => {
    const p = bankFor(side, Array.from({ length: 21 }, (_, i) => [200 + i * 2.5, 12] as const), { ground: () => null, cliff: () => ({ top, back: 0.02 }), wall: () => false, below: () => null }).cliff.pos;
    return Array.from({ length: p.length / 3 }, (_, i) => p.slice(i * 3, i * 3 + 3)).filter(([x, , z]) => x > SIDE - 0.1 && z > SIDE - 0.1).sort((a, b) => a[1] - b[1]);
  };
  for (const [a, b] of [[60, 60], [60, 31], [-60, -40]]) {
    const [east, south] = [ends('east', a), ends('south', b)], out = (l: number[][]): number[][] => l.filter(([x, , z]) => x > SIDE + 1e-3 || z > SIDE + 1e-3);
    for (const l of [east, south]) { assert.ok(out(l).length >= 3); for (const [x, , z] of out(l)) assert.ok(Math.abs(x - SIDE - 0.02) < 1e-6 && Math.abs(z - SIDE - 0.02) < 1e-6, `${x} ${z}`); }
    const first = (l: number[][]): number => (a > 0 ? Math.min : Math.max)(...out(l).map((v) => v[1])); assert.ok(Math.abs(first(east) - first(south)) < 1e-6);
  }
});

test('where rock hangs free on both sides of a gate, the wall goes on under it, and stays behind the sill', () => {
  const edge = Array.from({ length: 201 }, (_, i) => [i * 2.5 - 250, 0] as const), wide = 9.6, deep = 4;
  // How wide Sky Reach's own land is at each gate.
  for (const [side, a, b] of [['north', -22.5, 10], ['east', -12.5, 10], ['south', -7.5, 7.5], ['west', -10, 10]] as const) {
    const along = side === 'east' || side === 'west' ? 2 : 0, sign = side === 'east' || side === 'south' ? 1 : -1, on = (s: number): boolean => s > a && s < b;
    const wall = (free: boolean): number[][] => {
      const { pos, tris } = bankFor(side, edge, { ground: (x, z) => (on(along ? z : x) ? 0 : null), cliff: (s) => (on(s) || !free && s > 0 ? null : { top: VOID, back: 0.02 }), wall: () => false, below: () => null }).cliff;
      return Array.from({ length: tris.length / 3 }, (_, t) => [0, 1, 2].flatMap((k) => { const i = tris[t * 3 + k] * 3; return [pos[i + along], pos[i + 1], sign * pos[i + 2 - along] - SIDE]; })).filter((p) => Math.min(p[0], p[3], p[6]) < 40 && Math.max(p[0], p[3], p[6]) > -40);
    };
    const closed = (faces: number[][], s: number, y: number): boolean => faces.some((p) => { const c = (i: number, j: number): number => (p[j] - p[i]) * (y - p[i + 1]) - (p[j + 1] - p[i + 1]) * (s - p[i]), q = [c(0, 3), c(3, 6), c(6, 0)]; return q.every((v) => v >= 0) || q.every((v) => v <= 0); });
    const faces = wall(true); let open = 0;
    // Down to where its ragged foot may begin.
    for (let s = -39.87; s < 40; s += 0.5) for (let y = -0.27; y > -44; y -= 0.5) if (!closed(faces, s, y)) open++;
    assert.equal(open, 0, `${side}: ${open} looks go through under the road`);
    for (const p of faces) for (let i = 0; i <= 10; i++) for (let j = 0; i + j <= 10; j++) {
      const at = (k: number): number => (p[k] * i + p[3 + k] * j + p[6 + k] * (10 - i - j)) / 10;
      if (Math.abs(at(0)) < wide && at(1) > -deep) assert.ok(Math.abs(at(2) - 0.02) > 0.2, `${side}: the wall is within 20 cm of the sill at ${at(0).toFixed(1)}, ${at(1).toFixed(1)}`);
    }
    assert.ok(!closed(wall(false), 0, -20), `${side}: with free rock on one side only, nothing hangs under the gate`);
  }
});

/** The ring round a land, with every rock drawn from its front alone, as rock of a zone's own is. */
const oneSided = (l: OpenPack): { open: OpenPack; made: ReturnType<typeof addRing>; side: ReturnType<typeof landOf> } => { const side = landOf(l), made = addRing(l, pieces(), side, colours); for (const m of made.pack.materials) if (m.name !== 'grey') m.side = 'front'; return { open: reopen(made), made, side }; };
// The verge follows the land up to 12 m, and near a corner it goes to the height that both sides share. So it misses land that is steeper than that.
const gentle = (h: (along: number) => number) => (x: number, z: number): number => { const f = Math.min(1, Math.max(0, (Math.min(Math.abs(x), Math.abs(z)) - 10) / 60)); return h(Math.abs(x) > Math.abs(z) ? z : x) * f; };
const BORDERS: Record<string, (along: number) => number> = { above: () => 20, below: () => -20, crossing: (a) => (a > 0 ? 16 : 9) * Math.sin(a * 0.21), steep: (a) => (Math.abs(a) % 40 < 15 ? 62 : -20), level: () => 5 };
test('whether land stands over the verge, lies under it or crosses it, nobody sees through between the two, from either side', { skip }, () => {
  for (const [name, h] of Object.entries(BORDERS)) {
    const { open, made, side } = oneSided(land(gentle(h))), bins = new Map<string, number[][]>(); let looks = 0, over = 0, under = 0, turns = 0; const open1: string[] = [];
    // By side, in the same frame everywhere: how far out from the border, how high, how far along.
    for (const g of open.pack.instances) {
      // Only the land and the bank: where the verge climbs away from the border, a level look comes from under it.
      if (g.xf.n !== 1 || !/^(ground|cliff, |lip, )/.test(open.pack.meshes[g.mesh].name)) continue; const m = open.pack.meshes[g.mesh], p = open.f32(m.pos, 3), idx = open.u32(m.idx), both = open.pack.materials[g.material].side === 'double';
      for (let t = 0; t < idx.length; t += 3) for (const s of SIDES) {
        const wide = s === 'east' || s === 'west', sign = s === 'east' || s === 'south' ? 1 : -1, v = [0, 1, 2].map((k) => { const i = idx[t + k] * 3; return [sign * p[i + (wide ? 0 : 2)] - SIDE, p[i + 1], p[i + (wide ? 2 : 0)]]; });
        // West and south are mirrored by this, so their triangles turn round.
        const q = (sign > 0) === wide ? v : [v[0], v[2], v[1]]; if (Math.max(...q.map((c) => c[0])) < -6 || Math.min(...q.map((c) => c[0])) > 3) continue;
        for (let k = Math.floor(Math.min(...q.map((c) => c[2])) / 2); k <= Math.floor(Math.max(...q.map((c) => c[2])) / 2); k++) { const key = `${s} ${k}`, list = bins.get(key) ?? []; list.push(q.flat()); if (both) list.push([q[0], q[2], q[1]].flat()); bins.set(key, list); }
      }
    }
    const back = (v: number[]): number[] => [...v.slice(0, 3), ...v.slice(6, 9), ...v.slice(3, 6)];
    for (const s of SIDES) {
      let last = 0;
      for (let a = -249.37; a < 249.5; a += 0.31) {
        const wide = s === 'east' || s === 'west', sign = s === 'east' || s === 'south' ? 1 : -1, at = (e: number): number => (wide ? side.ground(sign * 249.99, a + e) : side.ground(a + e, sign * 249.99))!, foot = made.verge(s, a), top = at(0), tris = bins.get(`${s} ${Math.floor(a / 2)}`)!;
        const high = top > foot, [low, up] = high ? [foot + 0.04, Math.min(at(-0.02), at(0.02)) - 0.04] : [Math.max(at(-0.02), at(0.02)) + 0.04, foot - 0.04]; if (Math.abs(top - foot) > 0.1) { const now = Math.sign(top - foot); if (last && now !== last) turns++; last = now; } if (up <= low) continue;
        for (let k = 0; k <= 8; k++) {
          const y = low + (up - low) * k / 8; looks++; if (high) over++; else under++;
          // From the road the first face has to show its front. From the land there is nothing but the bank to stop the look.
          const o = high ? [2.5, y, a] : [-0.02, y, a], d = high ? [-1, 0, 0] : [1, 0, 0], first = (list: number[][]): number => { let t = Infinity; for (const v of list) if (hit(o, d, v)) { let lo = 0, hi = 9; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (hit([o[0] + d[0] * m, y, a], d, v)) lo = m; else hi = m; } t = Math.min(t, lo); } return t; };
          const front = first(tris); if (front > 8 || (high && first(tris.map(back)) < front - 1e-3)) open1.push(`${s} ${a.toFixed(2)} ${y.toFixed(2)}`);
        }
      }
    }
    assert.equal(open1.length, 0, `${name}: ${open1.length} of ${looks} looks go through, first at ${open1[0]}`);
    if (name === 'above') assert.ok(over > 5000 && !under, `${over} ${under}`); if (name === 'below') assert.ok(under > 5000, `${over} ${under}`); if (name === 'crossing') assert.ok(over > 1000 && under > 1000 && turns > 20, `${over} ${under} ${turns}`); if (name === 'steep') assert.ok(over > 1000 && under > 1000 && turns > 20, `${over} ${under} ${turns}`); if (name === 'level') assert.equal(looks, 0);
    assert.deepEqual(holes(open, made.first, side.ground, made.verge), [], `${name}: and the check says the same`);
    // What is solid is the same faces: none got lost where they turn.
    for (const g of open.pack.instances) { const m = open.pack.meshes[g.mesh]; if (m.name.startsWith('cliff, ')) assert.ok(open.pack.colliders.some((c) => c.mesh === g.mesh)); }
  }
});
test('a border that one sees through is named with its place, its length and its height, from the road and from the land; a smaller one is not', { skip }, () => {
  for (const [name, wrong] of [['above', 'land'], ['below', 'verge']] as const) {
    const { open, made, side } = oneSided(land(gentle(BORDERS[name]))), m = open.pack.meshes.find((x) => x.name === 'cliff, west')!, p = open.f32(m.pos, 3), idx = open.u32(m.idx);
    // Turn the faces round over a stretch, as they once were.
    const turned = (from: number, to: number): string[] => {
      const list = Uint32Array.from(idx); for (let t = 0; t < list.length; t += 3) if ([0, 1, 2].every((k) => { const z = p[list[t + k] * 3 + 2]; return z >= from - 1e-3 && z <= to + 1e-3; })) [list[t + 1], list[t + 2]] = [list[t + 2], list[t + 1]];
      return sayFaults(holes({ ...open, u32: (r) => (r === m.idx ? list : open.u32(r)) }, made.first, side.ground, made.verge), []);
    };
    const stops = [...new Set(Array.from({ length: p.length / 3 }, (_, i) => p[i * 3 + 2]))].filter((z) => z > 99 && z < 121).sort((a, b) => a - b), [a, b] = [stops[0], stops[stops.length - 1]]; assert.ok(b - a > 15);
    const [said, ...more] = turned(a, b); assert.deepEqual(more, []); assert.match(said, new RegExp(`^one sees through under the ${wrong} from the ${wrong === 'land' ? 'road' : 'land'}, on the west side from`)); assert.ok(Math.abs(Number(/: ([\d.]+) m long/.exec(said)![1]) - (b - a)) <= 0.3, said); assert.ok(Math.abs(Number(/up to ([\d.]+) m high/.exec(said)![1]) - 8) < 0.2, said);
    assert.deepEqual(turned(a, a + 0.01), []);
  }
});
test('a level step that closes a gap is no hole, the same gap without it is one, and so is one that a step only covers in part', { skip }, () => {
  // Land one metre under the verge. A wall on the line looks to the land all round, but in the west it stands 40 cm further in from 40 to 50: one looks over it.
  type P = [number, number, number]; const quad = (a: P, b: P, c: P, d: P, n: P): number[][] => { const u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]), up = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2]; return up > 0 ? [[...a, ...b, ...c], [...a, ...c, ...d]] : [[...a, ...c, ...b], [...a, ...d, ...c]]; };
  for (const side of SIDES) {
    const wide = side === 'east' || side === 'west', sign = side === 'east' || side === 'south' ? 1 : -1, at = (inwards: number, y: number, along: number): P => (wide ? [sign * (SIDE - inwards), y, along] : [along, y, sign * (SIDE - inwards)]), inside: P = wide ? [-sign, 0, 0] : [0, 0, -sign];
    const wall = (d: number, from: number, to: number): number[][] => quad(at(d, -3, from), at(d, 0, from), at(d, 0, to), at(d, -3, to), inside), step = (d0: number, d1: number, from: number, to: number, up = 1): number[][] => quad(at(d0, 0, from), at(d1, 0, from), at(d1, 0, to), at(d0, 0, to), [0, up, 0]);
    const seen = (...more: number[][][]): number[][] => { const open = land(() => -1, [...wall(0, -SIDE, 40), ...wall(0.4, 40, 50), ...wall(0, 50, SIDE), ...more.flat()]); return holes(open, 1, () => -1, () => 0).filter((h) => h.side === side).map((h) => { assert.equal(h.seen, 'land'); return [Math.round(h.from), Math.round(h.to)]; }); };
    assert.deepEqual(seen(), [[40, 50]]); assert.deepEqual(seen(step(0, 0.4, 40, 50)), [], `${side}: closed`);
    assert.deepEqual(seen(step(0, 0.4, 40, 50, -1)), [[40, 50]], `${side}: one sees no step from behind`);
    assert.deepEqual(seen(step(0, 0.4, 40, 45)), [[45, 50]], `${side}: half as long`);
    for (const [a, b] of [[0.2, 0.4], [0, 0.2], [0, 0.3]]) assert.deepEqual(seen(step(a, b, 40, 50)), [[40, 50]], `${side}: only from ${a} to ${b} m in`);
  }
  // Straight in nothing of it is met, and an upright line there is cut at one height.
  const l = land(() => -1, [[-250, 0, 40, -250, 0, 50, -249.6, 0, 40]]), c = new Curtain(l); assert.deepEqual(c.meets('west', 42, 0), []); const cut = c.column('west', 42).filter((f) => f.low === 0);
  assert.equal(cut.length, 1); assert.ok(cut[0].high === 0 && cut[0].in && !cut[0].out && cut[0].at[0] > cut[0].at[1]);
});
test('a small hole high up in a cliff is found, and so is one in the last metre under the land', { skip }, () => {
  // Land 80 m over the verge, a wall on the line all round, and in the west one opening of 1 m by 20 cm.
  const wall = (side: Side, from: number, to: number, low: number, high: number): number[][] => { const wide = side === 'east' || side === 'west', sign = side === 'east' || side === 'south' ? 1 : -1, at = (s: number, y: number): number[] => (wide ? [sign * SIDE, y, s] : [s, y, sign * SIDE]), [a, b, c, d] = [at(from, low), at(to, low), at(to, high), at(from, high)]; return wide === sign > 0 ? [[...a, ...d, ...c], [...a, ...c, ...b]] : [[...a, ...c, ...d], [...a, ...b, ...c]]; };
  for (const low of [3.4, 71.3, 79.6]) {
    const others = SIDES.filter((s) => s !== 'west').flatMap((s) => wall(s, -SIDE, SIDE, 0, 80)), seen = (...more: number[][][]): ReturnType<typeof holes> => holes(land(() => 80, [...others, ...wall('west', -SIDE, 40, 0, 80), ...wall('west', 41, SIDE, 0, 80), ...wall('west', 40, 41, 0, low), ...wall('west', 40, 41, low + 0.2, 80), ...more.flat()]), 1, () => 80, () => 0);
    const [hole, ...rest] = seen(); assert.deepEqual(rest, []); assert.ok(hole && hole.side === 'west' && hole.seen === 'road' && Math.abs(hole.from - 40) < 0.11 && Math.abs(hole.to - 41) < 0.11 && Math.abs(hole.tall - 0.2) < 0.01, JSON.stringify(hole));
    assert.deepEqual(seen(wall('west', 40, 41, low, low + 0.2)), []);
  }
});
test('a crack in the land\'s edge, a short slot, a cover that goes from afar and a stone cut open at the border are all found', { skip }, () => {
  // Land 1 m over the verge with a wall on the line all round, but for 40 cm in the west; the four are what the second reader found on Driftwood's ring.
  const quad = (a: number[], b: number[], c: number[], d: number[]): number[][] => [[...a, ...b, ...c], [...a, ...c, ...d]], west = (from: number, to: number, low: number, high: number): number[][] => quad([-SIDE, low, from], [-SIDE, low, to], [-SIDE, high, to], [-SIDE, high, from]);
  const all = (side: Side, from: number, to: number): number[][] => { const at = (s: number, y: number): number[] => (side === 'west' ? [-SIDE, y, s] : side === 'east' ? [SIDE, y, -s] : side === 'north' ? [-s, y, -SIDE] : [s, y, SIDE]); return quad(at(from, 0), at(to, 0), at(to, 1), at(from, 1)); };
  const others = SIDES.filter((s) => s !== 'west').flatMap((s) => all(s, -SIDE, SIDE)), gap = [...others, ...west(-SIDE, 40, 0, 1), ...west(40.4, SIDE, 0, 1)];
  // Behind the crack one looks at the back of a sheet: the ground under the land.
  const seen = (o: OpenPack, g = (_x: number, _z: number): number | null => 1): string[] => holes(o, 1e9, g, () => 0).map((h) => `${h.seen} ${h.side} ${h.from.toFixed(1)} ${h.to.toFixed(1)} ${h.tall.toFixed(1)}`), one = 'road west 40.0 40.3 1.0';
  assert.deepEqual(seen(land(() => 1, [...gap, ...west(40, 40.4, 0, 1)])), []); assert.deepEqual(seen(land(() => 1, gap)), [one]);
  // The look down at the edge falls through the very same crack.
  assert.deepEqual(seen(land(() => 1, gap), (x, z) => (x < -249.7 && z > 40 && z < 40.4 ? -210 : 1)), [one]);
  // The missing piece as a thing by itself: it shuts the crack, but not if it goes from afar. The rock under a sea stands in a space of its own and may say so.
  const piece = west(40, 40.4, 0, 1).flat(), covered = (more: object): OpenPack => { const { pack, f32, u32 } = land(() => 1, gap), data = new PackData(), g = pack.instances[0], m = pack.meshes[0], xf = data.add(f32(g.xf, 12), 12);
    const meshes = [{ ...m, pos: data.add(f32(m.pos, 3), 3), idx: data.add(u32(m.idx), 1) }, { ...m, name: 'cover', pos: data.add(Float32Array.from(piece), 3), idx: data.add(Uint32Array.from(piece.map((_, i) => i).slice(0, piece.length / 3)), 1) }];
    return reopen({ pack: { ...pack, meshes, instances: [{ ...g, xf }, { ...g, mesh: 1, xf, ...more }], spaces: [pack.spaces[0], { ...pack.spaces[0], name: 'sea' }] } as Pack, data }); };
  assert.deepEqual(seen(covered({})), []); assert.deepEqual(seen(covered({ far: 'none' })), [one]); assert.deepEqual(seen(covered({ far: 'none', space: 1 })), []);
  // Half a stone 1 m high on the land: its top runs out to the line, its cut side isn't there. With that side it is a stone. Under a sea nobody sees it.
  const [a, b, y, z] = [100, 102, 1, 2], half = [...quad([-SIDE, z, a], [-SIDE, z, b], [-249, z - 0.1, b], [-249, z - 0.1, a]), ...quad([-249, y, a], [-249, z - 0.1, a], [-249, z - 0.1, b], [-249, y, b])], round = [...others, ...west(-SIDE, SIDE, 0, 1)];
  const cut = seen(land(() => 1, [...round, ...half])); assert.equal(cut.length, 1, cut.join()); assert.match(cut[0], /^cut west 100\.\d 10[12]\.\d [01]\.\d$/);
  assert.deepEqual(seen(land(() => 1, [...round, ...half, ...west(a, b, 1, 2)])), []);
  assert.deepEqual(seen(land(() => 1, [...round, ...half, ...quad([-SIDE - 2, 3, 90], [-SIDE - 2, 3, 110], [-240, 3, 110], [-240, 3, 90])])), []);
});
test('the point where land crosses the verge lies between the two places, and one that they only touch in is none', () => {
  assert.equal(crossing([0, 0, 3], [4, 0, -1]), 3); assert.equal(crossing([0, 5, 2], [2, 1, 4]), 1); assert.equal(crossing([0, 0, 3], [4, 0, 0]), null); assert.equal(crossing([0, 0, 3], [4, 0, 1]), null); assert.equal(crossing([0, 0, 1], [1, 0, -1e-6]), null);
  // Between two places of opposite sign no face goes from over the verge to under it.
  const heights: Record<number, number> = { 0: 9, 5: -9, 10: 9 }, { pos, tris } = bankFor('east', [0, 5, 10].map((s) => [s, 0] as const), { ground: () => null, cliff: (s) => ({ top: heights[s], back: 0.02 }), wall: () => false, below: () => null }).cliff;
  for (let t = 0; t < tris.length; t += 3) { const y = [0, 1, 2].map((k) => pos[tris[t + k] * 3 + 1]); assert.ok(Math.min(...y) > -1e-9 || Math.max(...y) < 1e-9, `${y}`); }
});
test('a cliff that stands back has its step looking up on every side, under the verge it stands on the line, and walls stand only on what looks to the road', { skip }, () => {
  for (const side of SIDES) for (const top of [40, -40]) {
    const { cliff: { pos, tris }, road } = bankFor(side, [0, 2.5, 5].map((s) => [s, 0] as const), { ground: () => null, cliff: () => ({ top, back: 0.4 }), wall: () => false, below: () => null }); let steps = 0;
    for (let t = 0; t < tris.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => pos.slice(tris[t + k] * 3, tris[t + k] * 3 + 3)); if (Math.max(a[1], b[1], c[1]) > 1e-9 || Math.min(a[1], b[1], c[1]) < -1e-9) continue;
      steps++; assert.ok((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0, `${side}, ${top}`);
    }
    assert.ok(steps >= 4); assert.equal(road.length, top > 0 ? tris.length : 0);
  }
  // A wall of the zone's own that faces the land, from the border to half a metre in, and shuts the dip up to its middle only.
  const dip = land(gentle(() => -20), Array.from({ length: 20 }, (_, i) => 60 + i * 2.5).flatMap((z) => [[249.5, -20, z, 249.9, -15, z + 2.5, 249.9, -15, z], [249.5, -20, z, 249.5, -20, z + 2.5, 249.9, -15, z + 2.5]])), side = landOf(dip);
  assert.ok(cliffsOf(side, 'east').some(Boolean)); for (const c of cliffsOf(side, 'east')) if (c) assert.equal(c.back, 0.02);
  const { open, made, side: s2 } = oneSided(dip); assert.deepEqual(holes(open, made.first, s2.ground, made.verge), []);
});

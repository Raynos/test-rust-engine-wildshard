import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { encodePack, PackData, type Pack } from '../../../packages/sdk/src/pack.ts';
import { checkPack, openPack, readPack, type OpenPack } from '../../../packages/sdk/src/read.ts';
import { BANK, SIDE, VOID } from '../../../zones/roads/bend.ts';
import { holes, LEEWAY, overlaps } from '../src/faults.ts';
import { addRing, DRESS, gatesOf, HALF, landOf, lift, type Colours, type Pieces } from '../src/ring.ts';
import { GATE_STEP, SIDES } from '../src/solid.ts';
import { overRing } from '../src/over.ts';
import { Rim } from '../src/rim.ts';
import { bankFor } from '../src/bank.ts';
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

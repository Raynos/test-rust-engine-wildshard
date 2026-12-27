import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { encodePack, PackData, type Pack } from '../../../packages/sdk/src/pack.ts';
import { checkPack, openPack, readPack, type OpenPack } from '../../../packages/sdk/src/read.ts';
import { PITCH, SIDE } from '../../../zones/roads/bend.ts';
import { addRing, landOf, type Colours, type Pieces } from '../src/ring.ts';
import { SIDES } from '../src/solid.ts';

const OUT = resolve(import.meta.dirname, '../../../out'), built = ['road-strip.wspack', 'road-round.wspack', 'road-cliff.wspack'].every((f) => existsSync(join(OUT, f))), skip = built ? false : 'build zones/roads/strip, round and cliff first';
const pieces = (): Pieces => ({ strip: readPack(join(OUT, 'road-strip.wspack')), round: readPack(join(OUT, 'road-round.wspack')), cliff: readPack(join(OUT, 'road-cliff.wspack')) }), colours = Object.fromEntries(SIDES.map((s) => [s, [.1, .2, .05]])) as unknown as Colours;
const reopen = (p: { pack: Pack; data: PackData }): OpenPack => openPack(new Uint8Array(Buffer.concat(encodePack(p.pack, p.data))));

/** Four round islands in the air, one at each gate, that end so far out from the middle: a level top, a brink and a flank below. */
function islands(ends: Record<(typeof SIDES)[number], number>): OpenPack {
  const data = new PackData(), pos: number[] = [], nrm: number[] = [], uv: number[] = [], kind: number[] = [], idx: number[] = [], N = 48, R = 26;
  for (const s of SIDES) {
    const m = ends[s] - R, [x, z] = s === 'north' ? [0, -m] : s === 'south' ? [0, m] : s === 'east' ? [m, 0] : [-m, 0], rings: [number, number, number, number][] = [[0, .3, 1, 0], [R * .5, .2, 1, 0], [R, -.6, 1, 0], [R, -.6, 0, 1], [R * .8, -9, 0, 1], [R * .5, -20, -.8, 1]];
    let last = -1; for (const [r, y, up, rock] of rings) { const base = pos.length / 3; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, side = Math.sqrt(1 - up * up); pos.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r); nrm.push(Math.cos(a) * side, up, Math.sin(a) * side); uv.push(i / N, 1); kind.push(rock); }
      if (last >= 0 && !(up === 0 && pos[last * 3 + 1] === y)) for (let i = 0; i < N; i++) { const j = (i + 1) % N; idx.push(last + i, base + j, base + i, last + i, last + j, base + j); } last = base; }
  }
  const box: Pack['zone']['bounds'] = [-SIDE, -100, -SIDE, SIDE, 100, SIDE], grey: [number, number, number] = [.2, .2, .2];
  return reopen({ data, pack: {
    zone: { slug: 'isles', name: 'Isles', seed: 1, source: 'test', bounds: box, ground: 0 },
    meshes: [{ name: 'isle', pos: data.add(Float32Array.from(pos), 3), idx: data.add(Uint32Array.from(idx), 1), nrm: data.add(Float32Array.from(nrm), 3), uv: data.add(Float32Array.from(uv), 2), extra: [{ name: 'kind', size: 1, data: data.add(Float32Array.from(kind), 1) }] }],
    materials: [{ name: 'land', side: 'front', alpha: 'opaque', standard: { color: grey, rough: 1, metal: 0, emissive: [0, 0, 0], vertexColor: false } }], textures: [], shaders: [],
    instances: [{ mesh: 0, material: 0, space: 0, xf: data.add(Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0), 12), kind: 'static' }],
    spaces: [{ name: 'outside', sun: null, sky: { zenith: grey, horizon: grey, ground: grey }, ambient: { up: grey, down: grey }, fog: { color: grey, density: 0, start: 0 }, halo: grey, exposure: 1, box }],
    openings: [], movers: [], lights: [], live: [], colliders: [{ mesh: 0, surface: 'grass' }], spawns: [], fields: [], rides: [], routes: [], losses: [],
  } as unknown as Pack });
}
const ENDS = { north: 254, east: 253, south: 248.8, west: 250.6 }, HANGS = 13;

test('where bridges hang out of the gates, a tongue of the land leads in beside each, and nothing of the ring stands in the zone\'s square', { skip }, () => {
  const land = islands(ENDS), made = addRing(land, pieces(), landOf(land, undefined, HANGS), colours), open = reopen(made); assert.deepEqual(checkPack(open), []);
  for (const m of open.pack.meshes.slice(1)) { const p = open.f32(m.pos, 3); if (!/, /.test(m.name)) continue; /* a lamp post, in its own metres */ for (let i = 0; i < p.length; i += 3) { const far = Math.max(Math.abs(p[i]!), Math.abs(p[i + 2]!)); assert.ok(far > SIDE - .021 && far < PITCH / 2 + 1e-3, `${m.name} has a point at ${p.subarray(i, i + 3)}`); } }
  for (const s of SIDES) {
    const i = open.pack.meshes.findIndex((m) => m.name === `tongue, ${s}`), m = open.pack.meshes[i]!; assert.ok(m, s); assert.ok(open.pack.colliders.some((c) => c.mesh === i), 'it is solid');
    const p = open.f32(m.pos, 3), t = open.u32(m.idx), kind = open.f32(m.extra![0]!.data, 1), out = (k: number): number => Math.max(Math.abs(p[k * 3]!), Math.abs(p[k * 3 + 2]!)); let top = 0;
    // What wears grass is walked on: it looks up, and nowhere is it steeper than one walks.
    for (let k = 0; k < t.length; k += 3) { const [a, b, c] = [t[k]!, t[k + 1]!, t[k + 2]!]; if (kind[a]! + kind[b]! + kind[c]! > 0) continue; top++; const u = [0, 1, 2].map((r) => p[b * 3 + r]! - p[a * 3 + r]!), v = [0, 1, 2].map((r) => p[c * 3 + r]! - p[a * 3 + r]!), n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]; assert.ok(n[1]! / Math.hypot(...n) > .75, `${s}: a face of its top looks to ${n}`); }
    assert.ok(top > 100, `${top}`);
    // It ends in the land where that comes over the border, and else at the border, at most a step above the land's edge.
    const near = Math.min(...Array.from(kind, (_, k) => out(k))), ends = Array.from(kind, (_, k) => k).filter((k) => kind[k] === 0 && out(k) < near + .45), high = Math.max(...ends.map((k) => p[k * 3 + 1]!));
    if (ENDS[s] > SIDE + .3) assert.ok(near < ENDS[s] - .1, `${s}: ${near}`); else { assert.ok(near < SIDE + .06, `${s}: ${near}`); assert.ok(high > -.6 && high < -.1, `${s}: ${high}`); }
  }
  assert.equal(open.pack.meshes.filter((m) => m.name.startsWith('stairs')).length, 4);
});
test('a zone whose roads go in at its gates has none of it', { skip }, () => {
  const land = islands({ north: 254, east: 254, south: 254, west: 254 }), side = landOf(land), { pack } = addRing(land, pieces(), side, colours); assert.equal(side.barred, false);
  assert.ok(!pack.meshes.some((m) => /^(tongue|stairs|under|dark)/.test(m.name))); const banks = pack.instances.slice(1).filter((g) => /^(verge|lip|cliff)/.test(pack.meshes[g.mesh]!.name)); assert.ok(banks.length && banks.every((g) => pack.materials[g.material]!.name !== 'land' && g.tint));
});

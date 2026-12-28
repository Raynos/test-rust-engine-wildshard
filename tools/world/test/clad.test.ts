import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodePack, type Pack, PackData } from '../../../packages/sdk/src/pack.ts';
import { openPack } from '../../../packages/sdk/src/read.ts';
import { PITCH, SIDE } from '../../../zones/roads/bend.ts';
import { aside, clefts, faceOf, mayStand, type Plane, strata, wallsOn, type Piece, type Sheet } from '../src/clad.ts';
import { Room } from '../src/faults.ts';
import { SIDES, type Side } from '../src/solid.ts';

/** A flat face `tall` metres high on one side, `long` metres along it from the middle. */
function face(side: Side, long: number, tall: number): Sheet {
  const wide = side === 'west' || side === 'east', out = (side === 'east' || side === 'south' ? 1 : -1) * SIDE, at = (s: number, y: number): number[] => (wide ? [out, y, s] : [s, y, out]);
  return { pos: [at(-long, 0), at(long, 0), at(long, tall), at(-long, tall)].flat(), tris: [0, 1, 2, 0, 2, 3] };
}
const piece: Piece = { near: 0, far: null, low: [-4, -.5, -2.4], high: [4, 10, .4], ledges: [[0, 6, -.5]] };
/** Where a point of a piece comes to stand. */
const put = (m: readonly number[], p: readonly number[]): number[] => [0, 4, 8].map((r) => m[r]! * p[0]! + m[r + 1]! * p[1]! + m[r + 2]! * p[2]! + m[r + 3]!);
const outward = (side: Side, p: readonly number[]): number => (side === 'east' ? p[0]! : side === 'west' ? -p[0]! : side === 'south' ? p[2]! : -p[2]!);

test('walls stand upright on every side, their faces to the road and their backs in the sheet', () => {
  for (const side of SIDES) {
    const { walls, tufts } = wallsOn(side, face(side, 100, 40), [piece], 1); assert.ok(walls.length > 100, `${side}: ${walls.length}`); assert.ok(tufts.length > walls.length * 12 && tufts.length <= walls.length * 24, 'two on each of the first lot');
    for (const { xf } of walls) {
      const foot = put(xf, [0, 0, 0]), top = put(xf, [0, 8, 0]), front = put(xf, [0, 4, .4]), back = put(xf, [0, 4, -2.4]);
      assert.ok(top[1]! - foot[1]! > 7.9, 'upright'); assert.ok(outward(side, front) > SIDE + .5, 'its front is out of the sheet'); assert.ok(outward(side, back) < SIDE, 'and its back in it');
      const [a, b, c] = [0, 1, 2].map((k) => [xf[k]!, xf[k + 4]!, xf[k + 8]!]); assert.ok(a![0]! * (b![1]! * c![2]! - b![2]! * c![1]!) - a![1]! * (b![0]! * c![2]! - b![2]! * c![0]!) + a![2]! * (b![0]! * c![1]! - b![1]! * c![0]!) > 0, 'never a mirror image');
    }
  }
});

test('they cover the face, and none stands over the brink or past its ends', () => {
  const { walls } = wallsOn('north', face('north', 100, 40), [piece], 1);
  for (const { xf } of walls) { assert.ok(put(xf, [0, 10, 0])[1]! <= 40 + 1.2, `${put(xf, [0, 10, 0])}`); for (const x of [-4, 4]) assert.ok(Math.abs(put(xf, [x, 4, 0])[0]!) < 101); }
  // every place of the face lies behind a wall, but for a few gaps between them
  let bare = 0, all = 0; for (let s = -90; s <= 90; s += 2) for (let y = 3; y <= 37; y += 2) { all++; if (!walls.some(({ xf }) => { const [x, h] = put(xf, [0, 0, 0]) as [number, number]; const k = Math.hypot(xf[0]!, xf[4]!, xf[8]!); return Math.abs(s - x) < 4 * k && y > h - .5 && y < h + 10 * k; })) bare++; }
  assert.ok(bare / all < .02, `${bare} of ${all}`);
});

test('where a piece has holes, a second lot stands behind the first and hides most of them', () => {
  // A piece of which only every other half is there.
  const cover = new Set<number>(); for (let x = -3.75; x < 0; x += .5) for (let y = -.25; y < 10; y += .5) cover.add((Math.floor(x / .5) + 4096) * 8192 + Math.floor(y / .5) + 4096);
  const sheet = face('north', 100, 40), full = wallsOn('north', sheet, [piece], 1), half = wallsOn('north', sheet, [{ ...piece, cover }], 1);
  assert.ok(half.first > full.first && half.bare < half.first * .6, `${full.first}, ${half.first} and then ${half.bare} of ${half.face}`);
  const out = new Set(half.walls.map(({ xf }) => (outward('north', put(xf, [0, 0, 0])) - SIDE > .95 ? 'before' : 'behind'))); assert.equal(out.size, 2);
});

test('the corner where two cliffs meet does not stay bare', () => {
  const { walls } = wallsOn('west', face('west', SIDE, 40), [piece], 1), at = walls.map(({ xf }) => put(xf, [0, 4, 0])[2]!);
  assert.ok(Math.max(...at) > SIDE - 6 && Math.min(...at) < 6 - SIDE, `${Math.min(...at)} to ${Math.max(...at)}`);
});

test('a wall that the zone itself has there counts as standing, and one far behind the face does not', () => {
  const near = (own: [number, number, number][]): number => Math.min(...wallsOn('north', face('north', 100, 40), [piece], 1, {}, own).walls.map(({ xf }) => { const m = put(xf, [0, 4, 0]); return Math.hypot(m[0]!, m[1]! - 20); }));
  assert.ok(near([]) < 5 && near([[0, 20, -SIDE + 20]]) === near([]) && near([[0, 20, 1 - SIDE]]) > 5, `${near([])}, ${near([[0, 20, -SIDE + 20]])}, ${near([[0, 20, 1 - SIDE]])}`);
});

test('a low bank stays bare, and the same place gets the same walls again', () => {
  assert.equal(wallsOn('west', face('west', 100, 4), [piece], 1).walls.length, 0);
  assert.deepEqual(wallsOn('west', face('west', 60, 20), [piece], 7), wallsOn('west', face('west', 60, 20), [piece], 7));
});

test('the face is found where it stands, and nowhere else', () => {
  const at = faceOf('east', face('east', 10, 5)); assert.equal(at(0, 2), SIDE); assert.equal(at(11, 2), null); assert.equal(at(0, 6), null);
});

test('a wall that may not stand steps out of the way, and one that finds no place is left out', () => {
  const sheet = face('north', 100, 40), plain = wallsOn('north', sheet, [piece], 1), out = ({ xf }: { xf: number[] }): number => outward('north', put(xf, [0, 0, 0]));
  // Nothing may stand as far out as the rule wants it: all go a quarter of a metre farther.
  const least = Math.min(...plain.walls.map(out)), moved = wallsOn('north', sheet, [piece], 1, {}, [], (_, xf) => out({ xf: [...xf] }) > least + 1.8); assert.ok(moved.walls.length > 50 && moved.walls.every((w) => out(w) > least + 1.8));
  const none = wallsOn('north', sheet, [piece], 1, {}, [], () => false); assert.equal(none.walls.length, 0); assert.ok(none.gone.length > 100);
});

test('a wall steps aside only as far as nobody can look in behind it, and never over the border or into the zone', () => {
  const wall = { low: [-4, -.7, -2.4], high: [4.2, 11, .45] };
  assert.equal(mayStand(wall, SIDE + 2, SIDE + 2 + 1.3, 1), true);
  // (its open back would stand before the sheet)
  assert.equal(mayStand(wall, SIDE + 2, SIDE + 2 + 2.3, 1), false);
  assert.equal(mayStand(wall, PITCH / 2 - .5, PITCH / 2 - .2, 1), false);
  assert.equal(mayStand(wall, SIDE, SIDE - .5, 1), false);
});

test('a wall whose back would look out over the zone goes down by as much', () => {
  const sheet = face('north', 100, 40), plain = wallsOn('north', sheet, [piece], 1), sunk = wallsOn('north', sheet, [piece], 1, {}, [], () => true, (_, xf) => Math.max(0, xf[7]! - 20));
  assert.ok(plain.walls.some((w) => w.xf[7]! > 25)); assert.ok(sunk.walls.length > 50 && sunk.walls.every((w) => w.xf[7]! <= 20.05)); assert.ok(sunk.walls.length < plain.walls.length * 1.2, `${sunk.walls.length} for ${plain.walls.length}`);
});

test('where a wall of the zone\'s stands in the ring\'s cliff\'s plane, the cliff steps aside there alone, keeps its rim and stays whole; what a lasting wall hides for good is left out', () => {
  const quad = (s0: number, s1: number, y0: number, y1: number, x = -SIDE): number[] => [x, y0, s0, x, y0, s1, x, y1, s1, x, y0, s0, x, y1, s1, x, y1, s0];
  const zone = (pos: number[], more: object = {}): Room => { const data = new PackData(), grey: [number, number, number] = [.2, .2, .2], box: Pack['zone']['bounds'] = [-SIDE, -100, -SIDE, SIDE, 100, SIDE];
    return new Room(openPack(new Uint8Array(Buffer.concat(encodePack({ zone: { slug: 'land', name: 'Land', seed: 1, source: 'test', bounds: box, ground: 0 }, textures: [], shaders: [], openings: [], movers: [], lights: [], live: [], colliders: [], spawns: [], fields: [], rides: [], routes: [], losses: [],
      meshes: [{ name: 'wall', pos: data.add(Float32Array.from(pos), 3), idx: data.add(Uint32Array.from(pos.slice(0, pos.length / 3), (_, i) => i), 1) }], materials: [{ name: 'grey', side: 'front', alpha: 'opaque', standard: { color: grey, rough: 1, metal: 0, emissive: [0, 0, 0], vertexColor: false } }],
      instances: [{ mesh: 0, material: 0, space: 0, xf: data.add(Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0), 12), kind: 'static', ...more }], spaces: [{ name: 'outside', sun: null, sky: { zenith: grey, horizon: grey, ground: grey }, ambient: { up: grey, down: grey }, fog: { color: grey, density: 0, start: 0 }, halo: grey, exposure: 1, box }] } as Pack, data))))); };
  // A cliff of 60 m by 30 m on the line, in three rows, and the ways round a triangle that looks out to the west.
  const cliff = (): Plane => { const pos: number[] = [], uv: number[] = [], tris: number[] = []; for (let j = 0; j <= 3; j++) for (let i = 0; i <= 24; i++) { pos.push(-SIDE + .02, j * 10, i * 2.5); uv.push(i * 2.5, j / 3); } for (let j = 0; j < 3; j++) for (let i = 0; i < 24; i++) { const a = j * 25 + i; tris.push(a, a + 1, a + 26, a, a + 26, a + 25); } return { pos, uv, tris, road: tris.slice() }; };
  const area = ({ pos, tris }: Plane): number => { let sum = 0; for (let t = 0; t < tris.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => pos.slice(tris[t + k]! * 3 + 1, tris[t + k]! * 3 + 3)) as [number[], number[], number[]]; sum += Math.abs((b[0]! - a[0]!) * (c[1]! - a[1]!) - (c[0]! - a[0]!) * (b[1]! - a[1]!)) / 2; } return sum; };
  // Nothing beside it, or a wall that looks the other way: not a number of it changes.
  for (const room of [zone(quad(200, 210, 0, 9)), zone([...quad(20, 40, 5, 25)].reduce<number[]>((l, _, i, all) => (i % 9 ? l : [...l, ...all.slice(i, i + 3), ...all.slice(i + 6, i + 9), ...all.slice(i + 3, i + 6)]), []))]) { const c = cliff(); assert.deepEqual(aside('cliff, west', c, room, 0, -1), { gone: 0, moved: 0 }); assert.deepEqual(c, cliff()); }
  // A wall in its plane that isn't there from afar: the cliff stays whole and steps aside, right up to its rim.
  for (const [low, high] of [[5, 25], [0, 30]] as const) {
    const room = zone(quad(20, 40, low, high), { far: 'none' }), c = cliff(), was = cliff(); assert.ok(room.tight({ name: 'cliff, west', pos: c.pos, idx: c.tris, both: false }).length > 50);
    const { gone, moved } = aside('cliff, west', c, room, 0, -1); assert.equal(gone, 0); assert.ok(moved > 10); assert.equal(room.tight({ name: 'cliff, west', pos: c.pos, idx: c.tris, both: false }).length, 0); assert.ok(Math.abs(area(c) - 1800) < 1e-6); assert.deepEqual(c.road, c.tris); assert.equal(c.uv.length / 2, c.pos.length / 3);
    for (let i = 0; i < c.pos.length; i += 3) { const [x, y, z] = [c.pos[i]!, c.pos[i + 1]!, c.pos[i + 2]!], on = y === 0 || y === 30 || z === 0 || z === 60; assert.ok(on || z < 14 || z > 46 ? Math.abs(x - was.pos[0]!) < 1e-9 : x > -SIDE - .61 && x < -SIDE + 1.83, `${x} ${y} ${z}`); }
  }
  // One that lasts hides it: the middle is left out, and what stays reaches in behind it by the seam at least.
  const c = cliff(), { gone } = aside('cliff, west', c, zone(quad(10, 50, -1, 31)), 0, -1); assert.ok(gone > 60, `${gone}`); assert.ok(Math.abs(area(c) + gone * 12.5 - 1800) < 1e-6);
  for (let t = 0; t < c.tris.length; t += 3) { const z = [0, 1, 2].map((k) => c.pos[c.tris[t + k]! * 3 + 2]!); assert.ok(Math.min(...z) < 12.6 || Math.max(...z) > 47.4); }
});

test('ribs and beds change no zone that does not ask for them, and no wall leaves the ring', () => {
  const sheet = face('west', 80, 60), plain = wallsOn('west', sheet, [piece], 1), same = wallsOn('west', sheet, [piece], 1, { ribs: 0 }), ribbed = wallsOn('west', sheet, [piece], 1, { ribs: .8 });
  assert.deepEqual(same.walls, plain.walls); assert.ok(ribbed.walls.length < plain.walls.length, 'larger walls are fewer');
  for (const { xf } of ribbed.walls) { assert.ok(outward('west', put(xf, [0, 4, .4])) < PITCH / 2 - 15, 'far from the road'); assert.ok(outward('west', put(xf, [0, 4, -2.4])) < SIDE + .1, 'its back in the sheet'); }
  const tints = ribbed.walls.map(({ xf }) => strata(xf[3]!, xf[7]!, xf[11]!)); assert.ok(tints.flat().every((v) => v > .1 && v <= 1.01)); assert.ok(Math.max(...tints.map((t) => t[1])) > 2 * Math.min(...tints.map((t) => t[1])), 'light beds and dark ones');
  assert.ok(clefts('west', face('west', 80, 60).pos).every((v) => v < .4)); assert.ok(clefts('south', face('south', 80, 4).pos).every((v) => v === 1), 'a low bank stays as it is');
  // Beds go on past a corner of the zone.
  assert.deepEqual([strata(-250, 60, -250.001)[1].toFixed(1)], [strata(-250.001, 60, -250)[1].toFixed(1)]);
});

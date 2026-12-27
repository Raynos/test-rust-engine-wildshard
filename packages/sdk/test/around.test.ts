// A picture of what stands round a place, for still water to mirror or for a sky to end in.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { around, aroundWgsl, surface, wgsl, type Around, type AroundOptions, type Zone } from '../src/index.ts';
import { readTexture } from '../src/texture.ts';
import { build } from './helpers.ts';

const W = 64, H = 16;
/** Walls 10 m off: a red one in the east from 0 to 4 m, a green one in the south up to 8 m. Nothing stands west or north. */
function court(zone: Zone, more: THREE.Object3D[] = [], o: Partial<AroundOptions> = {}): Around {
  zone.sun({ towards: [0, 1, 0], intensity: 0 }); zone.ambient('#ffffff', '#ffffff', 1);
  const wall = (color: number, high: number, x: number, z: number): THREE.Mesh => { const m = new THREE.Mesh(new THREE.BoxGeometry(x ? .5 : 8, high, x ? 8 : .5).translate(x, high / 2, z), new THREE.MeshBasicMaterial({ color })); m.name = `wall ${color}`; return m; };
  const all = [wall(0xff0000, 4, 10, 0), wall(0x00ff00, 8, 0, 10), ...more]; zone.add(...all);
  return around(zone, all, { name: 'court', from: [0, 0, 0], radius: 10, low: 0, high: 16, width: W, height: H, air: false, ...o });
}
/** The pixel at a turn (0 east, a quarter south) and a height. */
function at(a: Around, turn: number, y: number): number[] {
  const { rgba, w, h } = readTexture(a.picture, 'test', () => {}), row = Math.min(h - 1, Math.floor((y - a.tall[0]) / (a.tall[1] - a.tall[0]) * h)), x = Math.floor((turn % 1) * w); // (row 0 is the lowest here)
  return [...rgba.slice((row * w + x) * 4, (row * w + x) * 4 + 4)];
}

test('what stands round a place is where its look-up will ask for it, the right way up', async () => {
  let a!: Around; await build((zone) => { a = court(zone); });
  const [east, south, west, over] = [at(a, .002, 1.5), at(a, .252, 6.5), at(a, .5, 1.5), at(a, .002, 6.5)];
  assert.ok(east[0] > 200 && east[1] < 20 && east[3] === 255, `east ${east}`); assert.ok(south[1] > 200 && south[0] < 20 && south[3] === 255, `south ${south}`);
  assert.equal(west[3], 0, 'nothing stands in the west'); assert.equal(over[3], 0, 'nor over the lower wall'); assert.deepEqual(a.wall.slice(0, 3), [0, 0, 10]); assert.deepEqual(a.tall.slice(0, 2), [0, 16]);
});

test('an outline keeps its place, and its alpha is half on it', async () => {
  let a!: Around; await build((zone) => { a = court(zone, [], { outline: true }); });
  // The wall's top is at 4 m, seen from 0 m at 9.75 m: on the round wall 10 m off that is 4.1 m. A metre a pixel.
  const column = [2.5, 3.5, 4.5, 5.5].map((y) => at(a, .002, y)[3]); assert.ok(a.tall[3] > 0);
  assert.ok(column[0] > column[1] && column[1] > 127 && column[2] < 127 && column[2] > column[3], `${column}`);
});

test('ground has no holes and nothing far shows under it, and what stands on it stays open', async () => {
  let a!: Around, b!: Around; const box = (name: string, color: number, x: number, y: number, high: number): THREE.Mesh => { const m = new THREE.Mesh(new THREE.BoxGeometry(.5, high, 8).translate(x, y, 0), new THREE.MeshBasicMaterial({ color })); m.name = name; return m; };
  // In the west: blue ground that ends 5 m up, far white hills whose foot shows under it, and high over both a beam of a crane.
  const west = (): THREE.Mesh[] => [box('ground', 0x0000ff, -10, 6, 2), box('ground', 0xffffff, -30, 6, 12), box('crane', 0xff00ff, -9, 14, 1)];
  await build((zone) => { a = court(zone, west()); }); await build((zone) => { b = court(zone, west(), { land: (m) => m.name === 'ground', outline: true }); });
  const was = at(a, .502, 2.5), now = at(b, .502, 2.5); assert.ok(was[0]! > 200, `the far hills' foot: ${was}`); assert.ok(now[0]! < 30 && now[2]! > 200 && now[3]! > 250, `the ground goes on down: ${now}`);
  assert.ok(at(b, .502, 11.5)[3]! < 5, 'the air under the beam stays open'); assert.equal(at(b, .25, 12.5)[3], 0);
});

test('a hill whose near side is left out still hides what stands behind it', async () => {
  // A slope that falls away from the eye: its crest is 8 m up and 10 m off, and all before the crest is cut away. A look under the crest meets its back.
  const slope = new THREE.BufferGeometry(); slope.setAttribute('position', new THREE.Float32BufferAttribute([-10, 8, -8, -10, 8, 8, -18, 0, -8, -18, 0, 8], 3)); slope.setIndex([0, 2, 1, 1, 2, 3]); slope.computeVertexNormals();
  if (slope.attributes.normal.getY(0) < 0) { slope.setIndex([0, 1, 2, 1, 3, 2]); slope.computeVertexNormals(); }
  const hill = new THREE.Mesh(slope, new THREE.MeshBasicMaterial({ color: 0x0000ff })), far = new THREE.Mesh(new THREE.BoxGeometry(.5, 60, 60).translate(-40, 30, 0), new THREE.MeshBasicMaterial({ color: 0xffffff })); hill.name = 'ground'; far.name = 'far';
  let a!: Around; await build((zone) => { a = court(zone, [hill, far], { land: (m) => m.name === 'ground', outline: true }); });
  for (const y of [3, 5, 7]) { const c = at(a, .502, y); assert.ok(c[0]! < 30 && c[2]! > 200 && c[3]! > 140, `${y} m up: ${c}`); }
  assert.ok(at(a, .502, 9.5)[0]! > 200, 'over the crest the far wall shows');
});

test('what is left out, and what stands where nobody asked, is not in it', async () => {
  let a!: Around, b!: Around;
  await build((zone) => { a = court(zone, [], { leave: (m) => m.name === 'wall 65280' }); });
  await build((zone) => { b = court(zone, [], { where: (p) => p.z > 5 }); });
  assert.equal(at(a, .252, 4.5)[3], 0); assert.ok(at(a, .002, 1.5)[3] > 250); assert.equal(at(b, .002, 1.5)[3], 0); assert.ok(at(b, .252, 4.5)[3] > 250);
});

test("a zone's own shader paints its part, with structs, lent values and long matrices", async () => {
  const own = wgsl({ name: 'own', params: { tint: [.2, .4, .8] }, code: `
struct own_two { a: f32, b: f32 }
fn own_add(v: f32, tilt: ptr<function, vec3f>) -> own_two { *tilt += vec3f(v); return own_two(v, v * 2.0); }
fn surface_own(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var tilt = vec3f(0.0); let two = own_add(.25, &tilt); let k = mat3x2f(vec2f(1.0, 0.0), vec2f(0.0, 1.0), vec2f(0.0)) * vec3f(two.a, two.b, 9.0);
  return Surface($tint * (tilt.x * 2.0 + k.y), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}` });
  let a!: Around; await build((zone) => { const m = new THREE.Mesh(new THREE.BoxGeometry(.5, 6, 8).translate(-10, 3, 0), surface(own, {})); a = court(zone, [m]); });
  // .25 * 2 + .5 is 1, so it is the tint itself; the red wall is the brightest thing, at 1.
  const [r, g, b] = at(a, .502, 2.5).map((v) => ((v / 255 + .055) / 1.055) ** 2.4 * a.wall[3]); assert.ok(Math.abs(r - .2) < .01 && Math.abs(g - .4) < .01 && Math.abs(b - .8) < .01, `${r} ${g} ${b}`);
});

test('a place with nothing round it says so', async () => {
  await assert.rejects(build((zone) => { court(zone, [], { where: () => false }); }), /nothing stands there/);
});

test('its look-up is one read of the picture', () => {
  const code = aroundWgsl('lake', 'bank'); assert.equal(code.split('ws_tex(').length, 2); assert.match(code, /fn lake_around\(/); assert.match(code, /\$bank/);
  // Node reads names that the browsers' own readers keep for themselves.
  const kept = new Set('become common compile concept demote do export extends extern external filter final finally from get goto handle impl import inline interface layout macro match meta mod module move mut namespace new null of operator package pass patch precise precision protected public ref register resource restrict self set shared sizeof smooth static super target template this throw trait try type typedef union unless use using varying virtual volatile where with yield'.split(' '));
  assert.deepEqual([...code.matchAll(/(?:let|var) (\w+)|(\w+):/g)].map((m) => m[1] ?? m[2]!).filter((n) => kept.has(n)), []);
});

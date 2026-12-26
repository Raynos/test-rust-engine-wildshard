// The forest floor's cover: the room's own dice decide where everything goes. Rocks, dead wood and cliffs become copies; ferns and
// grass become two fields, whose maps say how thick and how tall the room's plants stand at each place.
import { DataTexture, Group, Matrix4, Mesh, RepeatWrapping, Vector3, type BufferGeometry, type InstancedMesh, type MeshStandardMaterial, type Texture } from 'three';
import { far, solid as firm, throwsShade, type Zone } from '@engine2/sdk';
import { fernMaterial, grassMaterial, rockMaterial, scanMaterial } from '../shaders/cover.ts';
import type { Pixels } from './cuts/browser.ts';
import { askedOf, pending, tex, texPair } from './cuts/gfx.ts';
import { fit } from './pictures.ts';
import { groundHeight } from './room/world/layout.ts';
import { closeClefts, stone as laid, type Rock } from './clefts.ts';
import { plainRock } from './middle.ts';
import { Scatter, type Solid } from './room/world/scatter.ts';
import { solidHulls } from './room/world/solids.ts';

/** How far the zone's own square runs from the middle. */
const HALF = 250, STEP = 2, SIDE = HALF * 2 / STEP + 1;
/** Points of a cliff's plain far rock. */
const PLAIN = 110;
interface Kind { mesh: InstancedMesh<BufferGeometry, MeshStandardMaterial>; items: Float32Array; count: number }
interface Plants { x: number; z: number; s: number }

/** Bumps in red and green, roughness in blue: two of a scan's three pictures in one. */
function bumps(name: string, normal: Texture, rough: Texture): Texture {
  const at = (t: Texture): Pixels => { const p = t.image as Pixels; return fit(p, p.width > 512 ? 960 : 360); }, a = at(normal), b = at(rough);
  if (a.width !== b.width || a.height !== b.height) throw new Error(`${name}: its bumps and its roughness differ in size`);
  const data = new Uint8Array(a.width * a.height * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = a.data[i]; data[i + 1] = a.data[i + 1]; data[i + 2] = b.data[i + 1]; data[i + 3] = 255; }
  const out = new DataTexture(data, a.width, a.height); out.name = `${name} bumps`; out.wrapS = out.wrapT = RepeatWrapping; out.needsUpdate = true;
  return out;
}

/** A scan's colours, on whole tiles of the engine's (`pictures.ts`). */
function paint(name: string, map: Texture): Texture {
  const p = map.image as Pixels, { data, width, height } = fit(p, p.width > 512 ? 960 : 480), out = new DataTexture(new Uint8Array(data), width, height);
  out.name = map.name || name; out.colorSpace = map.colorSpace; out.flipY = map.flipY; out.wrapS = map.wrapS; out.wrapT = map.wrapT; out.needsUpdate = true; return out;
}

/** Spreads each plant over the map's nearest points as a tent `wide` metres across, so clumps stay clumps but no plant is a lone spike. */
function maps(plants: Plants[], wide: number): { perM2: number; density: (x: number, z: number) => number; size: [number, number]; tall: (x: number, z: number) => number } {
  const n = new Float64Array(SIDE * SIDE), s = new Float64Array(SIDE * SIDE), room = new Float64Array(SIDE * SIDE), r = Math.ceil(wide / STEP);
  const spread = (x: number, z: number, put: (at: number, w: number) => void): void => {
    const ci = Math.round((x + HALF) / STEP), cj = Math.round((z + HALF) / STEP);
    for (let j = Math.max(0, cj - r); j <= Math.min(SIDE - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(SIDE - 1, ci + r); i++) {
      const w = Math.max(0, 1 - Math.abs(i * STEP - HALF - x) / wide) * Math.max(0, 1 - Math.abs(j * STEP - HALF - z) / wide);
      if (w > 0) put(j * SIDE + i, w);
    }
  };
  for (const p of plants) spread(p.x, p.z, (at, w) => { n[at] += w; s[at] += w * p.s; });
  // The same spread over every square metre says how much ground each point stands for, so the edges aren't thin.
  for (let z = -HALF + 0.5; z < HALF; z++) for (let x = -HALF + 0.5; x < HALF; x++) spread(x, z, (at, w) => { room[at] += w; });
  const thick = n.map((v, i) => v / Math.max(room[i], 1e-9)), size: [number, number] = [Infinity, -Infinity];
  for (const p of plants) { size[0] = Math.min(size[0], p.s); size[1] = Math.max(size[1], p.s); }
  const perM2 = [...thick].reduce((a, b) => Math.max(a, b), 0), at = (x: number, z: number): number => Math.round((z + HALF) / STEP) * SIDE + Math.round((x + HALF) / STEP);
  return { perM2, size, density: (x, z) => thick[at(x, z)] / perM2, tall: (x, z) => { const i = at(x, z); return n[i] > 0 ? Math.min(1, Math.max(0, (s[i] / n[i] - size[0]) / (size[1] - size[0]))) : 0; } };
}

/** Lays the cover and says how much of it there is. */
export async function cover(zone: Zone, clear: (x: number, z: number, more?: number) => boolean = () => false, lift: (x: number, z: number) => number = () => 0, bare?: { at: (x: number, z: number) => boolean; near: (x: number, z: number) => boolean }): Promise<{ rocks: number; wood: number; cliffs: number; ferns: number; grass: number; past: number }> {
  const room = new Scatter(); await room.build(false); await Promise.all(pending);
  const fernMap = tex('tex/fern.webp', true, false), grassMap = tex('tex/grass.webp', true, false), rock = texPair('rock_mossy'), moss = texPair('ground_moss'), frond = fernMaterial(fernMap); await Promise.all(pending);
  const granite = rockMaterial(rock.map, rock.nra, moss.map), shell = rockMaterial(rock.map, rock.nra, moss.map, 1, 0.15, 'double'), scans = new Map<MeshStandardMaterial, ReturnType<typeof scanMaterial>>(), solids = Map.groupBy(room.solids as Solid[], (s) => s.part.geometry);
  const told = { rocks: 0, wood: 0, cliffs: 0, ferns: 0, grass: 0, past: 0 }, ferns: Plants[] = [], tufts: Plants[] = [], shapes: Mesh[] = [], rocks: Rock[] = []; let tuft: Mesh | null = null, number = 0;
  for (const kind of (room as unknown as { kinds: Kind[] }).kinds) {
    const { geometry: g, material: m } = kind.mesh, key = askedOf(m)?.key ?? '', plant = key.startsWith('fern') || key.startsWith('grass');
    g.computeBoundingBox(); const box = g.boundingBox!, corner = new Vector3(), list: number[] = [];
    for (let i = 0; i < kind.count; i++) {
      const o = i * 16, t = kind.items, x = t[o + 12], z = t[o + 14];
      if (Math.abs(x) >= HALF || Math.abs(z) >= HALF || clear(x, z, plant ? 0.4 : 0.6 + kind.mesh.geometry.boundingBox!.max.length() * Math.hypot(t[o], t[o + 1], t[o + 2]))) continue;
      if (bare?.at(x, z)) continue;
      if (plant) { (key.startsWith('fern') ? ferns : tufts).push({ x, z, s: Math.hypot(t[o], t[o + 1], t[o + 2]) }); continue; }
      let past = 0;
      for (let c = 0; c < 8; c++) { corner.set(c & 1 ? box.max.x : box.min.x, c & 2 ? box.max.y : box.min.y, c & 4 ? box.max.z : box.min.z); past = Math.max(past, Math.abs(t[o] * corner.x + t[o + 4] * corner.y + t[o + 8] * corner.z + x), Math.abs(t[o + 2] * corner.x + t[o + 6] * corner.y + t[o + 10] * corner.z + z)); }
      if (past > HALF) { told.past++; continue; }
      list.push(o);
    }
    if (key.startsWith('fern')) { const one = new Mesh(g, frond); one.name = `fern ${shapes.length}`; shapes.push(one); continue; }
    if (key.startsWith('grass')) { g.name = 'grass tuft'; tuft = new Mesh(g, grassMaterial(grassMap)); tuft.name = 'grass tuft'; continue; }
    const cliff = key.startsWith('rock'), model = key.replace('model:', ''), name = `${cliff ? 'cliff' : model} ${number++}`;
    let material = cliff ? shell : granite;
    if (!cliff) { material = scans.get(m)!; if (!material) scans.set(m, (material = scanMaterial(model, paint(model, m.map!), bumps(model, m.normalMap!, m.roughnessMap!)))); }
    g.name = name;
    // What stands under knee height is walked over, as in the room. Its cliff pieces are only pictures on the land; here they are solid too.
    const blocks = (o: number): boolean => cliff || !!solids.get(g) && [...solidHulls(solids.get(g)![o / 16])].length > 0, one = new Mesh(g, material);
    // Logs, stumps, roots and branches lie under closed crowns: from 500 m on nobody can see them.
    if (!cliff && !model.startsWith('rock')) far(one, 'none');
    // Loose rocks are 1 to 3 m wide.
    if (!cliff && model.startsWith('rock')) far(one, 'none', { thin: 300, gone: 700 });
    // A cliff leaves too, but a plain rock stays in its place.
    // The scans are a rock's face without a back. Both sides are rock and hold people, so nobody gets through from behind.
    // A drawn back stood out of the ground as a slab wherever a cliff leans.
    const whole = new Group(); whole.add(one);
    if (cliff) { const plain = await plainRock(g, PLAIN); plain.name = `${name} far`; firm(far(one, 'none'), { surface: 'stone' }); whole.add(throwsShade(new Mesh(plain, material), false)); }
    for (const solid of [true, false]) {
      const some = list.filter((o) => blocks(o) === solid);
      if (some.length) zone.scatter(`${name}${solid ? '' : ' low'}`, whole, some.length, (at, i) => { kind.mesh.matrix.fromArray(kind.items, some[i]).decompose(at.position, at.quaternion, at.scale); at.position.y += lift(at.position.x, at.position.z); }, solid && !cliff ? { solid: { surface: model.startsWith('rock') ? 'stone' : 'wood' } } : {});
    }
    if (cliff) for (const o of list) { const matrix = new Matrix4().fromArray(kind.items, o); matrix.elements[13] += lift(matrix.elements[12], matrix.elements[14]); rocks.push({ geometry: g, matrix }); }
    told[cliff ? 'cliffs' : model.startsWith('rock') ? 'rocks' : 'wood'] += list.length;
  }
  told.ferns = ferns.length; told.grass = tufts.length;
  const height = (x: number, z: number): number => groundHeight(x, z) + lift(x, z), off = (d: (x: number, z: number) => number) => (x: number, z: number): number => (clear(x, z, 0.2) || bare?.near(x, z) ? 0 : d(x, z)), fern = maps(ferns, 3), blade = maps(tufts, 2.5);
  zone.field('ferns', shapes, { height: (x, z) => height(x, z) - 0.02, step: STEP, perM2: fern.perM2, density: off(fern.density), size: fern.size, tall: fern.tall, upright: 0.4, reach: 200 });
  zone.field('grass', [tuft!], { height: (x, z) => height(x, z) - 0.02, step: STEP, perM2: blade.perM2, density: off(blade.density), size: blade.size, tall: blade.tall, upright: 0, reach: 160 });
  const { stone, gaps, boxes, lost, back, tight } = closeClefts(rocks, HALF, height); if (stone) zone.scene.add(stone);
  // In the mines a slanting beam at the height of one's head meets a post, and whoever slid along the beam stayed in the corner.
  zone.scene.add(laid('stone at the post', [[-97.35, -57.28], [-98.6, -56.55], [-98.6, -56.9]], -104.2, -102.45));
  console.log(`clefts: ${(['closed', 'filled', 'left', 'left alone', 'too large'] as const).map((how) => { const list = gaps.filter((o) => o.how === how); return `${list.length} ${how}, ${list.reduce((a, o) => a + o.m2, 0).toFixed(0)} m2`; }).join('; ')}; ${boxes} boxes; ${lost.toFixed(1)} m2 of floor that people came to and left are gone; ${back.toFixed(0)} m2 taken back; ${tight.toFixed(0)} m2 of cracks`);
  console.log(`cover: ferns up to ${fern.perM2.toFixed(2)} a square metre, grass ${blade.perM2.toFixed(2)}`);
  return told;
}

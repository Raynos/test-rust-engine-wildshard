// The room's built places on the forest floor: lodge, dock, camps, cabin, lookout, sawmill, watermill, bridges, falls, and the ways in: Brakkenhold Gate
// and the Maw down to the mines, and the door between the giant tree's roots. All of them as they stand once the room's story has been told
// (cuts/finished.ts): the wheel turns, the footbridge below the mill is up, timber waits at the gate.
import { BufferAttribute, BufferGeometry, Euler, Group, Matrix4, type MeshStandardMaterial, Mesh, PlaneGeometry, Quaternion, Vector3, type InstancedMesh, type Material, type SkinnedMesh } from 'three';
import { far, solid, throwsShade, type Zone } from '@engine2/sdk';
import { coatMaterial } from '../shaders/coat.ts';
import { chipMaterial, dropMaterial, runoffMaterial, SMOKE, smokeMaterial, washMaterial } from '../shaders/sites.ts';
import { convert } from './convert.ts';
import { pending, texPair } from './cuts/gfx.ts';
import { Physics } from './cuts/solids.ts';
import { flames, type Fire } from './flames.ts';
import { SHORE_TORCH } from './room/game/stillwater.ts';
import { prop } from './room/world/actors.ts';
import { washGeometry } from './room/world/bank.ts';
import { LIFT_PATH, placeCanopyLocs } from './room/world/canopy.ts';
import { locPos } from './room/world/locs.ts';
import { Heartpine, heartRoots } from './room/world/heartpine.ts';
import { HINGES, setHinge } from './room/world/hinges.ts';
import { ANCHORS, bakeLampLight, type Lamp } from './room/world/kit.ts';
import { groundHeight, waterLevel as riverAt } from './room/world/layout.ts';
import { footprints } from './room/world/plan.ts';
import { buildSites } from './room/world/sites.ts';
import { buildSites2, type Spinner } from './room/world/sites2.ts';
import { buildSites3 } from './room/world/sites3.ts';
import { SWING } from './room/world/swing.ts';
import { trackSketch } from './room/world/warden.ts';
import { WorldWorks } from './room/world/works.ts';
import { split, type Fineness } from './split.ts';
import { slopeOf, stair } from './stair.ts';
import { lampsOf } from './lamps.ts';
import { meshesIn } from './town.ts';
import { CRAG_HOLES, cutHoles, lineHoles } from './ways.ts';

type P3 = [number, number, number];
/** What is slim leaves where it is two pixels wide, as in the town; what furnishes a room leaves sooner, since only its windows and door show it. */
const FINE: readonly Fineness[] = [{ wide: 0.13, gone: 130 }, { wide: 0.5, gone: 330 }, { wide: 1, gone: 850, thin: 530, cell: 120 }, { wide: 2, gone: 1700, thin: 1060, cell: 120 }], ROOM: readonly Fineness[] = [{ wide: 0.13, gone: 60 }, { wide: Infinity, gone: 140 }];
/** What a foot hears, by the picture a thing is made of. */
const sound = (name: string): string => (/^(wood|bark|spar)/.test(name) ? 'wood' : /^metal/.test(name) ? 'metal' : 'stone');

/** Inside a building's walls and under its roof. */
const HOUSES = footprints();
const indoors = (x: number, y: number, z: number): boolean => HOUSES.some((h) => { const dx = x - h.x, dz = z - h.z, c = Math.cos(h.yaw), s = Math.sin(h.yaw), t = h.b.wall; return Math.abs(dx * c - dz * s) < h.hw - t && Math.abs(dx * s + dz * c) < h.hd - t && y > h.floors[0] - 0.05 && y < h.top; });
/** Whether a pane's face looks out of its house. */
function outward(g: BufferGeometry): void {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const h = HOUSES.reduce((a, b) => (Math.hypot(p.getX(i) - a.x, p.getZ(i) - a.z) < Math.hypot(p.getX(i) - b.x, p.getZ(i) - b.z) ? a : b)); out[i * 3] = n.getX(i) * (p.getX(i) - h.x) + n.getZ(i) * (p.getZ(i) - h.z) > 0 ? 1 : 0; }
  g.setAttribute('color', new BufferAttribute(out, 3));
}
/** Its shapes in the zone's own metres, each a mesh of its own. */
function loose(root: Group): Mesh[] {
  root.updateMatrixWorld(true);
  return meshesIn(root).filter((m) => m.visible && !(m as unknown as InstancedMesh).isInstancedMesh && !(m as unknown as SkinnedMesh).isSkinnedMesh).map((m) => { const one = new Mesh(m.geometry.clone().applyMatrix4(m.matrixWorld), m.material); one.name = m.name; if (!one.geometry.index) one.geometry.setIndex(Array.from({ length: one.geometry.getAttribute('position').count }, (_, i) => i)); return one; });
}

export async function sites(zone: Zone): Promise<{ triangles: number; pieces: number; lamps: number }> {
  const physics = new Physics() as never, lamps: Lamp[] = [], fires: Fire[] = [], smokes: Fire[] = [], spinners: Spinner[] = [];
  const add = { add: (l: Lamp[], f: Fire[] = [], s: Fire[] = []): void => { lamps.push(...l); fires.push(...f); smokes.push(...s); }, lamps } as never;
  const made = [buildSites(physics, add), buildSites2(physics, add, spinners), buildSites3(physics, add, Heartpine.last?.rootSamples ?? heartRoots())];
  // Nobody opens a door here, so every one stands open.
  for (const d of HINGES) setHinge(d, SWING.open);
  for (const g of made) { g.updateMatrixWorld(true); bakeLampLight(g, lamps); }
  // What the room's works change as its story goes on.
  const scene = new Group(), works = new WorldWorks({ physics, gfx: { scene, quality: { phone: false } }, spinners, lamps: add, ready: () => true } as never, {} as never, {} as never) as unknown as { cargo: Group; race: { drops: InstancedMesh; chips: InstancedMesh; sheet: Mesh }; owls: (t: number, dt: number, feet: Vector3, ...more: unknown[]) => void };
  placeCanopyLocs(); const top = LIFT_PATH.at(-1)!; works.cargo.position.set(top[0] + 2.1, top[1], top[2] - 2.9); works.cargo.visible = true;
  // The root on the pond's north shore has healed, and the warden's sketch of the tracks hangs in the lodge.
  const pond = locPos('pond_n')!, spot = { x: pond.x + 1.4, y: 0, z: pond.z + 3.6 }; spot.y = groundHeight(spot.x, spot.z);
  const root = prop('quiet-root', spot, ROOT_TURN); root.position.set(spot.x, spot.y, spot.z); root.rotation.y = ROOT_TURN;
  const pin = ANCHORS['sketch:warden'], drawn = new Group(); drawn.add(trackSketch(pin)); ((drawn.children[0] as Mesh).material as MeshStandardMaterial).map!.name = 'track sketch';
  await Promise.all(pending);

  const wheel = spinners.find((s) => s.id === 'mill_wheel')!.group as Group, holder = wheel.parent!; holder.updateMatrixWorld(true);
  const { sheet } = works.race; holder.remove(wheel); sheet.removeFromParent();
  const all = [...made, scene, root, drawn].flatMap((g) => loose(g)), crag = all.filter((m) => m.name.startsWith('gate-crag') || made[2].getObjectByName('gate-crag')?.getObjectByName(m.name));
  for (const m of crag) { const whole = m.geometry.clone(); cutHoles(m.geometry, CRAG_HOLES); if (!lineHoles(m.geometry, whole, CRAG_HOLES)) throw new Error('the stair no longer runs through the crag over the gate'); }
  // The room's many lanterns get their light from a handful of lamps and a quad of light on the wall behind each. Here every lamp is a lamp.
  const kept = all.filter((m) => !m.name.endsWith(':wash'));
  for (const m of kept) if (m.name.endsWith(':glass')) outward(m.geometry);
  convert(kept);
  const group = new Group(); group.name = 'sites';
  const inside: Mesh[] = [], outside: Mesh[] = [], steps: Mesh[] = [], { ramp, tread } = stair(slopeOf((physics as Physics).solids, 'mill'));
  // A house's own slates and boards are no furniture, though they lie under its top: the lodge stood without its roof 57 m away on phones, and from 152 m on everywhere.
  // What is 2 m wide of them stays for good, as outside.
  for (const m of kept) { if (/^(roof_slate|wood_planks)/.test((m.material as Material).name)) { const [a, b] = parted(m, tread); if (a) steps.push(a); if (b) outside.push(b); continue; } const [a, b] = parted(m, indoors); if (a) inside.push(a); if (b) outside.push(b); }
  group.add(...split(outside, { cell: 60, fine: FINE, name: 'sites' }), ...split(inside, { cell: 60, fine: ROOM, name: 'sites indoors' }));
  for (const m of group.children as Mesh[]) solid(m, { surface: sound((m.material as Material).name) });
  if (!steps.length) throw new Error('the stair in the mill has no treads');
  for (const m of split(steps, { cell: 60, fine: FINE, name: 'mill stair' })) group.add(solid(m, false));
  ramp.name = 'slope of the mill stair'; group.add(solid(ramp, { surface: 'wood', always: true }));
  zone.add(group);

  // The mill: its wheel, the water that spills off it, and chips from the saw that ride the river.
  const turning = new Group(); holder.matrixWorld.decompose(turning.position, turning.quaternion, turning.scale); turning.add(wheel); wheel.rotation.set(0, 0, 0); convert(meshesIn(turning));
  zone.mover('mill wheel', turning, { seconds: (Math.PI * 2) / 0.5, spin: { axis: [1, 0, 0], turns: 1 } });
  const spill = new Mesh(sheet.geometry.clone().applyMatrix4(holder.matrixWorld), runoffMaterial()); if (!spill.geometry.getAttribute('normal')) spill.geometry.computeVertexNormals(); spill.name = 'wheel water'; zone.add(throwsShade(far(spill, 'none', { gone: 200, from: 'own middle' }), false));
  zone.add(...race(works.race, holder.matrixWorld).map((m) => throwsShade(far(m, 'none', { gone: 90, from: 'own middle' }), false)));

  owls(zone, works.owls, scene);
  await wash(zone);
  const live = lamps.filter((l) => !l.only); lampsOf(zone, live, { join: 3, least: 8.1 });
  const y = groundHeight(SHORE_TORCH.x, SHORE_TORCH.z); zone.light({ at: [SHORE_TORCH.x, y + 0.674, SHORE_TORCH.z], colour: '#ff8033', intensity: 4.9, range: 4 });
  flames(zone, [...fires.filter((f) => f.size > 0), { x: SHORE_TORCH.x, y: y + 0.72, z: SHORE_TORCH.z, size: 0.36 }], 150);
  const puff = new Group(), look = smokeMaterial(), high = smokes.filter((f) => f.size > 0); for (const turn of [0, Math.PI / 2]) puff.add(new Mesh(new PlaneGeometry(SMOKE.wide, SMOKE.tall).translate(0, SMOKE.tall / 2, 0).rotateY(turn), look));
  zone.scatter('smoke', far(puff, 'none', { gone: 170 }), high.length, (at, i) => { const f = high[i]; at.position.set(f.x, f.y, f.z); at.rotation.y = i * 2.4; at.scale.setScalar(f.size); });
  return { triangles: kept.reduce((n, m) => n + m.geometry.index!.count / 3, 0), pieces: group.children.length, lamps: live.length };
}
/** It turns by its place in the room's list of things to use. */
const ROOT_TURN = 1.9;

/** The triangles of a mesh whose middle is inside a house, and the others. */
function parted(m: Mesh, within: (x: number, y: number, z: number) => boolean): [Mesh | null, Mesh | null] {
  const p = m.geometry.getAttribute('position'), idx = m.geometry.index!.array, lists: [number[], number[]] = [[], []];
  for (let t = 0; t < idx.length; t += 3) { const at = [0, 1, 2].map((k) => (p.getComponent(idx[t], k) + p.getComponent(idx[t + 1], k) + p.getComponent(idx[t + 2], k)) / 3) as P3; lists[within(...at) ? 0 : 1].push(idx[t], idx[t + 1], idx[t + 2]); }
  return lists.map((list) => { if (!list.length) return null; const g = m.geometry.clone(); g.setIndex(list); const one = new Mesh(g, m.material); one.name = m.name; return one; }) as [Mesh | null, Mesh | null];
}

/** Drops fall and chips drift each to the next one's place, over and over: a stream of them, though nothing here moves but by its shader. */
function race({ drops, chips }: { drops: InstancedMesh; chips: InstancedMesh }, mill: Matrix4): Mesh[] {
  const stream = (shape: BufferGeometry, rows: Matrix4[][], rate: number): BufferGeometry => {
    const pos: number[] = [], next: number[] = [], flat = shape.index ? shape.toNonIndexed() : shape, p = flat.getAttribute('position'), a = new Vector3(), b = new Vector3();
    for (const row of rows) for (let i = 0; i + 1 < row.length; i++) for (let v = 0; v < p.count; v++) { a.fromBufferAttribute(p, v).applyMatrix4(row[i]); b.fromBufferAttribute(p, v).applyMatrix4(row[i + 1]).sub(a); pos.push(...a.toArray()); next.push(...b.toArray(), rate); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aNext', new BufferAttribute(new Float32Array(next), 4)); g.setIndex(Array.from({ length: pos.length / 3 }, (_, i) => i)); g.computeVertexNormals(); return g;
  };
  const put = (at: P3, turn: P3, size: P3, on?: Matrix4): Matrix4 => { const m = new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...size)); return on ? m.premultiply(on) : m; };
  // The room's own numbers for 80 drops off the buckets and 26 from the headrace, but in ten and four threads.
  const falls = Array.from({ length: 10 }, (_, k) => Array.from({ length: 9 }, (_, i) => { const r = Math.sin(k * 27.43), f = i / 8, fall = 0.94 * f, s = i === 0 || i === 8 ? 0.01 : 1; return put([0.48 * Math.cos(k * 3.72) + 0.08 * r * f, -0.34 - 1.12 * fall - 4.9 * fall * fall, 2.42 + 0.14 * r + fall * (0.62 + 0.43 * r)], [-0.09 - 0.17 * (1 - f), 0, 0], [(0.013 + 0.006 * r) * s, (0.042 + 0.071 * f + 0.025 * r) * s, 0.016 * s], mill); }));
  const jets = Array.from({ length: 5 }, (_, k) => Array.from({ length: 6 }, (_, i) => { const r = Math.sin(k * 27.43 + 5), f = i / 5, s = i === 0 || i === 5 ? 0.01 : 1; return put([0.44 * r, 2.56 - 0.31 * f * f, -1.74 + 0.63 * f], [-Math.PI / 2 + 0.78 * f, 0, 0], [0.051 * s, 0.14 * s, 0.037 * s], mill); }));
  const water = new Mesh(stream(drops.geometry, [...falls, ...jets], 1.08 * 8), dropMaterial()); water.name = 'wheel drops';
  const ride = [Array.from({ length: 35 }, (_, i) => { const age = i / 34, z = 32 + 29 * age, x = 150 - ((z - 16) * 22) / 46 - 3 + 1.12 * Math.sin(2.1 * i) * 0.6 + 0.28 * Math.sin(z * 0.67), s = Math.max(0.01, Math.min(1, age * 25, (1 - age) * 25)); return put([x, riverAt(x, z) + 0.022, z], [0.05, i * 0.5, 0.04], [0.082 * s, 0.036 * s, (0.18 + 0.084 * Math.sin(i)) * s]); })];
  const wood = new Mesh(stream(chips.geometry, ride, 0.031 * 34), chipMaterial()); wood.name = 'wood chips on the river';
  return [water, wood];
}

/** Two young owls sit on the ropes of the Dawnward bridges; the third flies its round over them. */
function owls(zone: Zone, pose: (t: number, dt: number, feet: Vector3, ...more: unknown[]) => void, scene: Group): void {
  const feet = new Vector3(62, 131, 10), still = { enemies: [], scatterCamps: () => {} }, coat = coatMaterial(), birds = [0, 1, 2].map((i) => scene.getObjectByName(`aerie:fledgling${i}`) as SkinnedMesh);
  const set = (t: number): void => { pose(t, 5, feet, true, false, still); scene.updateMatrixWorld(true); for (const b of birds) b.skeleton.update(); };
  const cast = (b: SkinnedMesh): BufferGeometry => {
    const g = new BufferGeometry(), from = b.geometry, n = from.getAttribute('position').count, pos = new Float32Array(n * 3), v = new Vector3();
    for (let i = 0; i < n; i++) b.getVertexPosition(i, v).toArray(pos, i * 3);
    g.setAttribute('position', new BufferAttribute(pos, 3)); const c = from.getAttribute('color'); if (c) g.setAttribute('color', c.clone()); const rest = from.getAttribute('aRest'); if (rest) g.setAttribute('aRest', rest.clone());
    g.setIndex(from.index ? [...from.index.array] : Array.from({ length: n }, (_, i) => i)); g.computeVertexNormals(); return g;
  };
  set(0);
  for (const b of birds.slice(0, 2)) { const one = new Mesh(cast(b).applyMatrix4(b.matrixWorld), coat); one.name = 'young owl'; zone.add(far(one, 'none', { gone: 90, from: 'own middle' })); }
  const flying = birds[2], body = new Mesh(cast(flying), coat), round = (Math.PI * 2) / 0.53, at: P3[] = [], turns: [number, number, number, number][] = [], q = new Quaternion(), s = new Vector3(), p = new Vector3();
  for (let i = 0; i <= 48; i++) { set((round * i) / 48); flying.matrixWorld.decompose(p, q, s); if (turns.length && q.dot(new Quaternion(...turns.at(-1)!)) < 0) q.set(-q.x, -q.y, -q.z, -q.w); at.push(p.toArray() as P3); turns.push(q.toArray() as [number, number, number, number]); }
  body.geometry.scale(s.x, s.y, s.z); body.name = 'young owl on the wing'; const craft = new Group(); craft.add(far(body, 'none'));
  zone.mover('owl over Dawnward', craft, { seconds: round, keys: at.map((position, i) => ({ at: i / 48, position, rotation: new Quaternion(...turns[i]) })) });
}

/** Shingle, sedge, a burnt stake and what is left of the wolves' tracks on the pond's shore. Those that led on to the root are gone with it. */
async function wash(zone: Zone): Promise<void> {
  const g = washGeometry(), kind = g.getAttribute('aWind'), uv = g.getAttribute('uv'), c = g.getAttribute('color'), n = kind.count, more = new Float32Array(n * 4), loose_ = new Float32Array(n), gone = new Set<number>();
  for (let i = 0; i < n; i++) { const k = kind.getX(i), what = k < -1.5 ? 0 : k <= 0.00001 && k >= 0 ? 1 : k < 0 ? 2 : 3; if (what === 0 && uv.getX(i) > 2.3) gone.add(i); more.set([c.getX(i), c.getY(i), c.getZ(i), what / 3], i * 4); loose_[i] = Math.max(0, k); }
  const idx = [...g.index!.array], kept: number[] = []; for (let t = 0; t < idx.length; t += 3) if (![0, 1, 2].some((k) => gone.has(idx[t + k]))) kept.push(idx[t], idx[t + 1], idx[t + 2]);
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  g.setAttribute('color', new BufferAttribute(more, 4)); g.setAttribute('aLoose', new BufferAttribute(loose_, 1)); g.setIndex(kept);
  const stone = texPair('rock_mossy'), wood = texPair('wood_rough'); await Promise.all(pending);
  const all = split([new Mesh(g, washMaterial(stone.map, wood.map) as unknown as Material)], { cell: 12, fine: [{ wide: 0.13, gone: 70 }, { wide: Infinity, gone: 160 }], name: 'pond wash' });
  zone.add(...all);
}

// Silverbough, the elven town in the crowns: its decks round nine giants, the bridges between them, the plaza and the stair round
// the great tree, and the Whisper Lift that takes you up. All of it is the room's own building code.
import { Group, Mesh, Vector3, type Material, type MeshStandardMaterial } from 'three';
import { apart, far, solid, type Zone } from '@engine2/sdk';
import { marksOf } from '../../../packages/sdk/src/author.ts';
import { convert } from './convert.ts';
import { askedOf, pending } from './cuts/gfx.ts';
import { Physics } from './cuts/solids.ts';
import { SLIM, split } from './split.ts';
import { buildCanopy, LIFT_PATH } from './room/world/canopy.ts';
import { lampsOf } from './lamps.ts';
import { Kit, type Lamp } from './room/world/kit.ts';

/** Rails, ropes and beads are gone first, then posts, planks and beams. Decks, roofs and the dark undersides of the bridges stay.
 *  Nothing comes into the third by its width: `stays` puts there what a phone lacked. Its places are small, so that no eye loads one for a post at its far end.
 *  The first two are gone before a flight 400 m over the road, which is 230 to 270 m over the decks. */
const FINE = [{ wide: 0.13, gone: 120 }, { wide: 0.5, gone: 215 }, { wide: 0.5, gone: 850, thin: 530 }, ...SLIM, { wide: 0.5, gone: 380 }, { wide: 0.5, gone: 600 }];
/** The last two of FINE, for `stays` alone: two heaps of many triangles that the falls loaded for nothing at 850 m. From the plaza their edges are 55 and 91 m away, and a phone loads up to
 *  a sixth of a heap's own end: 71 and 105 m. They stand last, so that no other heap changes. */
const NEAR_PLAZA = 5, EAST_WOOD = 6;
/** The rope bridge in the east and the rail of the deck it hangs on, as seen from the plaza 120 m away: a phone loads what is gone at 120 m up to 20 m only, and what is gone
 *  at 215 up to 36. These go with the wider wood round them, which it loads up to 140. */
const EAST = { low: new Vector3(60, 130, 59), high: new Vector3(102, 142, 108) }, inEast = (low: Vector3, high: Vector3): boolean => low.x > EAST.low.x && low.y > EAST.low.y && low.z > EAST.low.z && high.x < EAST.high.x && high.y < EAST.high.y && high.z < EAST.high.z;
/** What a phone lacked from the plaza and the pond, by the 60 m squares it lies in (29 December): the pale posts and beams of three squares, and the ropes and spars of the whole town, which
 *  are few triangles. They stay as long as the wider wood, 850 m; the wide pale beams in the north-west and the ropes in the west, which the pond sees from 160 to 190 m, as long as the widest. Only `fits` of FINE counts:
 *  the thinnest go as before. */
const HOLES = new Set(['1,0', '-2,-1', '-1,-2']);
export function stays(name: string, low: Vector3, high: Vector3, fits: number): number {
  const x = (low.x + high.x) / 2, z = (low.z + high.z) / 2, west = x < 0 && x > -120, rope = /^(kitrope|spar)/.test(name), pale = /^wood_pale/.test(name);
  if (/^(wood_pale|kitrope)/.test(name) && inEast(low, high)) return pale && fits >= 0 && fits < 2 ? EAST_WOOD : 2;
  const square = `${Math.floor(x / 60)},${Math.floor(z / 60)}`;
  if (fits === 1) return rope ? (west && z > 0 && z < 60 ? 4 : 2) : pale && HOLES.has(square) ? (square === '1,0' ? NEAR_PLAZA : 2) : 0;
  return fits === 3 && pale && west && z < 0 && z > -120 ? 4 : 0;
}
/** Seven heaps load further than they are drawn: a phone loads a sixth of the metres given, a twelfth once its store is small, and across the plaza the town showed gaps where they
 *  hang (29 December, counted from 55 places). By the start of the heap's name, its middle on the map, and the metres at which it is gone. */
export const AFAR: readonly (readonly [name: string, x: number, z: number, gone: number, loads: number])[] = [
  ['town wood_old', -87.7, -29.3, 248, 900], ['town wood_old', -83.5, 72.6, 234, 870], ['town wood_old', 79.7, -76.1, 242, 920], ['town wood_pale', -30.8, 29.1, 263, 270],
  ['town wood_pale', 7.9, -9.5, 231, 620], ['town kitrope', -30.1, 30.1, 169, 315], ['town kitrope', 29.6, -96.8, 883, 1400]];
/** Gives them those metres. Whoever builds the town anew hears of it when a line fits no heap any more, or two. */
export function loadsAfar(heaps: readonly Mesh[]): void {
  for (const [name, x, z, gone, loads] of AFAR) {
    const fit = heaps.filter((m) => m.name.startsWith(name) && Math.hypot(m.position.x - x, m.position.z - z) < 3 && marksOf(m).leaving?.gone === gone);
    if (fit.length !== 1) throw new Error(`${name} at ${x}, ${z}, gone at ${gone} m: ${fit.length} heaps fit, one should. Look at its place in AFAR`);
    far(fit[0], 'none', { ...marksOf(fit[0]).leaving, loads });
  }
}
/** Seconds the lift stands at each end, and its speed. */
const WAIT = 7, SPEED = 7;

export const meshesIn = (g: Group): Mesh[] => { const out: Mesh[] = []; g.traverse((o) => { if ((o as Mesh).isMesh) out.push(o as Mesh); }); return out; };
const ropeLike = (m: Material): boolean => askedOf(m)?.key === 'kitrope';

export async function town(zone: Zone): Promise<{ triangles: number; lamps: number; solids: number; pieces: number }> {
  const physics = new Physics(), lamps: Lamp[] = [], made = buildCanopy(physics as never, { add: (l: Lamp[]) => lamps.push(...l) } as never); await Promise.all(pending);
  const meshes = meshesIn(made), triangles = meshes.reduce((n, m) => n + m.geometry.index!.count / 3, 0);
  convert(meshes);
  // What is drawn is solid. The ropes a deck hangs on would catch whoever walks along its rim, so those are not: the cook goes by the word in the name.
  const taut = new Map<Material, Material>(), hangs = (m: Material): Material => { let r = taut.get(m); if (!r) taut.set(m, (r = apart(m as MeshStandardMaterial, 'rope that gives way like leaves'))); return r; };
  const ropes = new Set(meshes.map((m) => m.material as Material).filter((m) => ropeLike(m)));
  const group = new Group(); group.name = 'silverbough'; zone.add(group);
  const heaps = split(meshes, { cell: 60, fine: FINE, least: (low, high, m, fits) => stays(m.name, low, high, fits), name: 'town', sort: (low, high, m) => (ropes.has(m) && high.y - low.y > 4 ? hangs(m) : m) });
  loadsAfar(heaps); group.add(...heaps);
  // No lamp light is baked in the town, so every lamp counts.
  lampsOf(zone, lamps, { join: 6 });
  await lift(zone);
  return { triangles, lamps: lamps.length, solids: physics.solids.length, pieces: group.children.length };
}

/** The room's platform. It starts in the clearing at (62, -48) and docks at the first deck, its open side towards the deck. */
async function lift(zone: Zone): Promise<void> {
  const k = new Kit(0, 0, 0, 0), P = LIFT_PATH;
  k.box('planks', 0, -0.08, 0, 3.4, 0.14, 3.4); for (const [z, w] of [[0, 0.3], [1.4, 0.24], [-1.4, 0.24]]) k.box('dark', 0, -0.22, z, 3.6, 0.14, w);
  for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
    k.log('pale', x, 0, z, x, 2.7, z, 0.07, { seg: 6 }); k.rope(x, 2.7, z, 0, 4.4, 0, 0.05, 0.03);
    k.log('bronze', x, 2.12, z, x, 2.18, z, 0.11, { seg: 6 }); k.log('moon', x, 2.18, z, x, 2.3, z, 0.085, { seg: 6, r2: 0.13 }); k.log('moon', x, 2.3, z, x, 2.46, z, 0.13, { seg: 6, r2: 0.08 }); k.log('bronze', x, 2.46, z, x, 2.5, z, 0.1, { seg: 6 });
  }
  k.fence('pale', [[-1.6, 0, 1.6], [-1.6, 0, -1.6], [1.6, 0, -1.6], [1.6, 0, 1.6]], 1.05);
  for (const s of [-1.6, 1.6]) { k.box('pale', 0, 2.7, s, 3.3, 0.08, 0.1); k.box('pale', s, 2.7, 0, 0.1, 0.08, 3.3); }
  const car = k.finish(null, 'whisper lift'); await Promise.all(pending); convert(meshesIn(car)); car.userData = {};
  const a = P[0], b = P.at(-1)!;
  car.position.set(...a); car.rotation.y = Math.atan2(b[0] - a[0], b[2] - a[2]);
  let long = 0; for (let i = 1; i < P.length; i++) long += new Vector3(...P[i]).distanceTo(new Vector3(...P[i - 1]));
  zone.mover('whisper lift', solid(car, { surface: 'wood' }), { seconds: 2 * (WAIT + long / SPEED), path: P, wait: WAIT, back: true });
}

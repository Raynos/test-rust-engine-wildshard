// The Rootvault's return cage, from the Heart of the Keel up to Anchorhold. The room starts it when somebody rides, and only once a quest
// is there (room/game/director/rootvaultLift.ts). Here nobody can call it, so it goes up and down by the clock, for everybody.
import { Quaternion, Vector3, type Object3D } from 'three';
import type { Zone } from '@engine2/sdk';
import type { Loop } from './motion.ts';
import type { Zone as RoomZone } from './room/world/zone.ts';

export const CAGE = 'Rootvault return cage';
/** Seconds that it stands at the top, as in the room. In the room it stands below until somebody rides; here as long as above. */
const WAIT = 6;
/** The drum over the shaft, from room/world/rootvault/lift.ts: its height over the upper stop, and its radius. */
const AXLE = 4.654, DRUM = .438;
/** The drum turns by less than half a round from one key to the next, or it would go the short way back. */
const STEP = Math.PI / 3;

/**
 * Call it before anything is taken out of the scene. `moves` marks what moves, and `loops` knows where it is, for the lamps.
 * The two ropes stay as long as they are while the cage is below: a mover can't grow shorter, so the cage runs up along them.
 */
export function returnCage(zone: Zone, scene: Object3D, built: RoomZone, moves: (o: Object3D) => Object3D, loops: Map<Object3D, Loop>): void {
  const cage = scene.getObjectByName(CAGE), way = built.ways.ways.find((w) => w.id === 'rootvault_return_lift');
  const pier = scene.children.find((o) => o.children.some((c) => Math.abs(c.position.y - AXLE) < 1e-6 && c.position.x === 0)), drum = pier?.children.find((c) => Math.abs(c.position.y - AXLE) < 1e-6);
  if (!cage || !way || !drum) throw new Error('sky-reach: the return cage, its way or its drum is not in the room any more: see src/cage.ts');
  const below = cage.position.clone(), above = below.clone().setY(way.path[1].y), high = above.y - below.y, ride = high / way.speed, seconds = 2 * (WAIT + ride);
  if (!(high > 1)) throw new Error(`sky-reach: the return cage goes up by ${high} m`);

  // Gentle at both ends, as in the room.
  const stops: [number, Vector3][] = [[0, below], [WAIT, below], [WAIT + ride, above], [2 * WAIT + ride, above], [seconds, below]], turn = cage.quaternion.clone();
  for (const part of cage.children) part.visible = true;      // its pale signs, which the room shows once the cage runs
  zone.mover(CAGE, moves(cage), { seconds, ease: 'smooth', keys: stops.map(([s, position]) => ({ at: s / seconds, position, rotation: turn })) });
  loops.set(cage, { path: '', name: CAGE, seconds, keys: stops.map(([s, p]) => [s / seconds, ...p.toArray(), ...turn.toArray()]), error: 0 });

  // The drum winds up just as much rope as the cage has risen.
  const n = Math.ceil(high * 1.5 / DRUM / STEP), first = drum.rotation.x, X = new Vector3(1, 0, 0), keys: { at: number; position: Vector3; rotation: Quaternion }[] = [], at = drum.position.clone();
  const key = (s: number, risen: number): void => { keys.push({ at: Math.min(1, s / seconds), position: at, rotation: new Quaternion().setFromAxisAngle(X, first + risen / DRUM) }); };
  const gentle = (t: number): number => t * t * (3 - 2 * t);
  key(0, 0);
  for (let i = 0; i <= n; i++) key(WAIT + i / n * ride, high * gentle(i / n));
  for (let i = 0; i <= n; i++) key(2 * WAIT + ride + i / n * ride, high * gentle(1 - i / n));
  zone.mover(`${CAGE} • drum`, moves(drum), { seconds, keys });
}

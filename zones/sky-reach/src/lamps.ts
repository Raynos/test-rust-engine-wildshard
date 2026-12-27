// The room's lamps. It has 499 and lights the ground with the four nearest to the player (room/render/lamps.ts).
//
// Here they light next to nothing: every shader of this zone hands over finished light (`lit` 1 in shaders/common.ts), and the engine gives such
// surfaces no lamps (`UNLIT` in cull.wgsl, `ws_shade` in shade.wgsl), nor whoever stands on them. The lanterns' own glow, their halos and the
// pools of light on floors are shapes with shaders of their own; they need no lamp. A zone may hand over 255 lamps and this one has more, so
// only those go in that reach something else: the ground of the road's ring, which takes lamps.
import { Matrix4, PointLight, Quaternion, Vector3, type Color, type Object3D } from 'three';
import { poseOf, type Loop } from './motion.ts';

/** The switch: true once the engine lights finished surfaces too. Then every lamp goes in, and nothing else here has to change. */
const FINISHED_TAKES_LAMPS: boolean = false;
/** Where the ring lies, in metres out from the zone's middle: from its border to the middle of the road. It is laid after the zone is built. */
const RING = { from: 250, to: 281.25 } as const;

interface RoomLamp { anchor?: Object3D; local: Vector3; color: Color; radius: number; fire: boolean }
const shown = (o: Object3D | null): boolean => !o || (o.visible && shown(o.parent));

/** Everywhere a lamp comes to, in the zone's metres: one place, or one for each key of the mover that carries it. */
function places(l: RoomLamp, root: Object3D, loops: ReadonlyMap<Object3D, Loop>): Vector3[] {
  const on = l.anchor ?? root, up: Object3D[] = []; for (let o: Object3D | null = on; o; o = o.parent) up.push(o);
  on.updateWorldMatrix(true, false);
  const deck = up.find((o) => loops.has(o)); if (!deck) return [l.local.clone().applyMatrix4(on.matrixWorld)];
  if (up.filter((o) => loops.has(o)).length > 1) throw new Error(`a lamp hangs on a mover on a mover (${deck.name}): src/lamps.ts looks at one only`);
  const loop = loops.get(deck)!, local = l.local.clone().applyMatrix4(on.matrixWorld).applyMatrix4(deck.matrixWorld.clone().invert()), pose = new Float64Array(7), to = new Matrix4();
  // Straight lines between keys never leave the places at the keys by more than a hand; a deck that spins is looked at all the way round.
  const times = loop.spin ? Array.from({ length: 64 }, (_, i) => i / 64) : loop.keys.map((k) => k[0]);
  return times.map((t) => { poseOf(loop, t * loop.seconds, pose); return local.clone().applyMatrix4(to.compose(new Vector3().fromArray(pose), new Quaternion().fromArray(pose, 3), deck.scale)).applyMatrix4(deck.parent!.matrixWorld); });
}
const onRing = (p: Vector3, reach: number): boolean => { const out = Math.max(Math.abs(p.x), Math.abs(p.z)); return out + reach > RING.from && out - reach < RING.to; };

/** Hands over the lamps that light something. `loops`: what moves. Lamps on hidden things don't count at all. */
export function lamps(all: readonly RoomLamp[], root: Object3D, loops: ReadonlyMap<Object3D, Loop>): { given: number; left: number; hidden: number } {
  const told = { given: 0, left: 0, hidden: 0 };
  for (const l of all) {
    if (l.anchor && !shown(l.anchor)) { told.hidden++; continue; }
    if (!FINISHED_TAKES_LAMPS && !places(l, root, loops).some((p) => onRing(p, l.radius))) { told.left++; continue; }
    const c = l.color, peak = Math.max(c.r, c.g, c.b), lamp = new PointLight(c.clone().multiplyScalar(1 / peak), (peak * Math.PI) / 1.16, l.radius, 2);
    lamp.position.copy(l.local); lamp.name = l.fire ? 'fire' : 'lamp';
    (l.anchor ?? root).add(lamp); told.given++;
  }
  return told;
}

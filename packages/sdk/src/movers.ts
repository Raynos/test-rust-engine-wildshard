// Things that move: what an author may write, and the keys it becomes.
import { Euler, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { ZoneError } from './errors.ts';
import type { Mover, Vec3 } from './pack.ts';

export type Point = readonly [number, number, number] | Vector3;
export type Turn = readonly [number, number, number] | Euler | Quaternion;
export interface Pose { position?: Point; rotation?: Turn }

interface Extras {
  /** Turns round `axis` in the object's own space, on top of the keys. */
  spin?: { axis: Point; turns: number };
  /** Adds a sine: `metres` each way along `axis`, `times` a loop. */
  wave?: { axis: Point; metres: number; times: number };
}
/** Runs by the clock for ever. Give one of `path`, `keys` or `pose`, or only a spin or wave. */
export interface Track extends Extras {
  kind?: 'track';
  /** Seconds for one whole loop, waits included. */
  seconds: number;
  /** Where in the loop it is at time 0, from 0 to 1. */
  phase?: number;
  /** 'smooth' starts and stops gently between each pair of keys. */
  ease?: 'linear' | 'smooth';
  /** Points to visit at an even speed. */
  path?: readonly Point[];
  /** Seconds to stand still at each end of the path. */
  wait?: number;
  /** Come back along the same path. */
  back?: boolean;
  /** Turn the object's front (-z) along the path. */
  face?: boolean;
  /** Poses at times from 0 to 1. */
  keys?: readonly ({ at: number } & Pose)[];
  /** Or work the pose out: set the object's position and rotation for `t`, 0 to 1. It is read `samples` times. */
  pose?: (t: number, object: Object3D) => void;
  samples?: number;
  /** It may start over somewhere else, such as a ship that left the view. */
  jump?: boolean;
}
/** Moves between stops when someone starts it. It stands at the first stop until then. */
export interface Switch extends Extras { kind: 'switch'; seconds: number; stops: readonly Pose[]; ease?: 'linear' | 'smooth' }
/** Steered by a player. It stands where it was built until then. */
export interface Craft { kind: 'craft' }
export type Motion = Track | Switch | Craft;

const vec = (p: Point): Vector3 => ('isVector3' in p ? p.clone() : new Vector3(p[0], p[1], p[2]));
const quat = (r: Turn): Quaternion => ('isQuaternion' in r ? r.clone() : new Quaternion().setFromEuler('isEuler' in r ? r : new Euler(r[0], r[1], r[2])));
const triple = (p: Point): Vec3 => { const v = vec(p); return [v.x, v.y, v.z]; };
interface Key { at: number; p: Vector3; q: Quaternion }

function pathKeys(object: Object3D, motion: Track, who: string): Key[] {
  const points = motion.path!.map(vec), wait = motion.wait ?? 0;
  if (points.length < 2) throw new ZoneError(who, 'its path has fewer than two points', 'give at least two');
  const lengths = points.slice(1).map((p, i) => p.distanceTo(points[i])), total = lengths.reduce((a, b) => a + b, 0);
  const legs = motion.back ? 2 : 1, moving = motion.seconds - wait * legs;
  if (!(total > 0) || !(moving > 0)) throw new ZoneError(who, total > 0 ? `it waits ${wait * legs} s in a ${motion.seconds} s loop` : 'its path has no length', 'leave time to travel, and points that differ');
  const heading = (i: number, sign: number): Quaternion => {
    if (!motion.face) return object.quaternion.clone();
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], d = b.clone().sub(a).multiplyScalar(sign);
    return new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(-d.x, -d.z));
  };
  const keys: Key[] = [];
  let time = 0;
  const visit = (order: number[], sign: number): void => {
    for (let k = 0; k < order.length; k++) {
      if (k > 0) time += (lengths[Math.min(order[k], order[k - 1])] / total) * (moving / legs);
      keys.push({ at: time / motion.seconds, p: points[order[k]].clone(), q: heading(order[k], sign) });
    }
  };
  const forward = points.map((_, i) => i);
  visit(forward, 1);
  if (motion.back) { time += wait; visit([...forward].reverse(), motion.face ? -1 : 1); }
  if (wait > 0) keys.push({ ...keys.at(-1)!, at: 1 });
  keys.at(-1)!.at = 1;
  if (motion.face && motion.back) {     // face forwards again: during the wait, or at once
    if (wait > 0) keys.at(-1)!.q = keys[0].q.clone(); else keys.push({ at: 1, p: keys[0].p.clone(), q: keys[0].q.clone() });
  }
  return keys;
}

function trackKeys(object: Object3D, motion: Track, who: string): Key[] {
  const own = (): Pick<Key, 'p' | 'q'> => ({ p: object.position.clone(), q: object.quaternion.clone() });
  if ([motion.path, motion.keys, motion.pose].filter(Boolean).length > 1) throw new ZoneError(who, 'it has more than one of path, keys and pose', 'keep one');
  if (motion.path) return pathKeys(object, motion, who);
  if (motion.keys) return motion.keys.map((k) => ({ at: k.at, p: k.position ? vec(k.position) : own().p, q: k.rotation ? quat(k.rotation) : own().q }));
  if (motion.pose) {
    const start = own(), scale = object.scale.clone(), n = motion.samples ?? 64, keys: Key[] = [];
    for (let i = 0; i <= n; i++) {
      object.position.copy(start.p); object.quaternion.copy(start.q);
      motion.pose(i / n, object);
      keys.push({ at: i / n, ...own() });
    }
    if (!object.scale.equals(scale)) throw new ZoneError(who, 'its pose changes its size, and movers only move and turn', 'change the size in a shader');
    object.position.copy(start.p); object.quaternion.copy(start.q);
    return keys;
  }
  if (!motion.spin && !motion.wave) throw new ZoneError(who, 'nothing says how it moves', 'give it a path, keys, pose, spin or wave');
  return [{ at: 0, ...own() }];
}

/** The mover record, with its keys in the frame `into` (the parent mover's frame, or the zone's). */
export function compileMotion(object: Object3D, motion: Motion, into: Matrix4, who: string): Omit<Mover, 'parent' | 'keys'> & { keys: Float32Array } {
  const kind = motion.kind ?? 'track', p = new Vector3(), q = new Quaternion(), s = new Vector3();
  into.decompose(p, q, s);
  const rebuilt = new Matrix4().compose(p, q, s), sheared = rebuilt.elements.some((v, i) => Math.abs(v - into.elements[i]) > 1e-6 * Math.max(1, Math.abs(v)));
  if (sheared || s.x <= 0 || Math.abs(s.x - s.y) > 1e-6 * s.x || Math.abs(s.x - s.z) > 1e-6 * s.x) {
    throw new ZoneError(who, 'it sits inside a group that is stretched or mirrored, so its path would bend', 'put it outside that group, or scale the meshes inside it instead');
  }
  let keys: Key[], period = 0, phase = 0;
  if (motion.kind === 'craft') keys = [{ at: 0, p: object.position.clone(), q: object.quaternion.clone() }];
  else {
    period = motion.seconds;
    if (!(period > 0) || !Number.isFinite(period)) throw new ZoneError(who, `its loop lasts ${period} seconds`, 'give seconds above 0');
    if (motion.kind === 'switch') {
      if (motion.stops.length < 2) throw new ZoneError(who, 'it has fewer than two stops', 'give at least two');
      keys = motion.stops.map((k, i) => ({ at: i / (motion.stops.length - 1), p: k.position ? vec(k.position) : object.position.clone(), q: k.rotation ? quat(k.rotation) : object.quaternion.clone() }));
    } else {
      phase = motion.phase ?? 0;
      keys = trackKeys(object, motion, who);
      const a = keys[0], b = keys.at(-1)!;
      if (!motion.jump && (a.p.distanceTo(b.p) > 1e-3 || Math.abs(a.q.dot(b.q)) < 1 - 1e-6)) {
        throw new ZoneError(who, 'it does not end its loop where it starts, so it would jump', 'end at the first point, add back: true, or say jump: true if nobody can see it');
      }
      for (const [name, turns] of [['spin.turns', motion.spin?.turns], ['wave.times', motion.wave?.times]] as const) {
        if (turns !== undefined && !Number.isInteger(turns)) throw new ZoneError(who, `${name} is ${turns}, so its loop would jump`, 'use a whole number and change seconds instead');
      }
    }
  }
  const out = new Float32Array(keys.length * 8);
  let last: Quaternion | null = null, before = -1;
  keys.forEach((k, i) => {
    if (!(k.at >= 0 && k.at <= 1) || k.at < before || (i === 0 && k.at !== 0)) throw new ZoneError(who, `key ${i} is at time ${k.at}`, 'times start at 0, never go back, and end by 1');
    before = k.at;
    const kp = k.p.clone().applyMatrix4(into), kq = q.clone().multiply(k.q).normalize();
    if (last && last.dot(kq) < 0) kq.set(-kq.x, -kq.y, -kq.z, -kq.w);     // the short way round
    last = kq;
    if (![kp.x, kp.y, kp.z, kq.x, kq.y, kq.z, kq.w].every(Number.isFinite)) throw new ZoneError(who, `key ${i} is not made of ordinary numbers`, 'check its path or pose for NaN');
    out.set([k.at, kp.x, kp.y, kp.z, kq.x, kq.y, kq.z, kq.w], i * 8);
  });
  const extras = motion.kind === 'craft' ? {} : motion as Extras;
  return {
    name: object.name, kind, period, phase, keys: out, ease: motion.kind === 'craft' ? 'linear' : motion.ease ?? 'linear',
    ...(extras.spin ? { spin: { axis: triple(vec(extras.spin.axis).normalize()), turnsPerPeriod: extras.spin.turns } } : {}),
    ...(extras.wave ? { wave: { axis: triple(vec(extras.wave.axis).normalize().applyQuaternion(q)), metres: extras.wave.metres * s.x, times: extras.wave.times } } : {}),
  };
}

export type RunningMover = Omit<Mover, 'keys'> & { keys: Float32Array };
/** Where a mover is `seconds` after time 0, in zone metres. Switches and crafts stand still. This is the reference for the engine. */
export function moverMatrix(movers: readonly RunningMover[], index: number, seconds: number): Matrix4 {
  const m = movers[index], k = m.keys, n = k.length / 8, p = new Vector3(), q = new Quaternion();
  const raw = m.kind === 'track' ? seconds / m.period + m.phase : 0, t = raw - Math.floor(raw);
  let i = 0;
  while (i < n - 1 && k[(i + 1) * 8] <= t) i++;
  const a = i * 8, b = Math.min(n - 1, i + 1) * 8, span = k[b] - k[a];
  let f = span > 0 ? (t - k[a]) / span : 0;
  if (m.ease === 'smooth') f = f * f * (3 - 2 * f);
  p.fromArray(k, a + 1).lerp(new Vector3().fromArray(k, b + 1), f);
  q.fromArray(k, a + 4).slerp(new Quaternion().fromArray(k, b + 4), f);
  if (m.kind === 'track' && m.wave) p.addScaledVector(new Vector3().fromArray(m.wave.axis), m.wave.metres * Math.sin(2 * Math.PI * m.wave.times * t));
  if (m.kind === 'track' && m.spin) q.multiply(new Quaternion().setFromAxisAngle(new Vector3().fromArray(m.spin.axis), 2 * Math.PI * m.spin.turnsPerPeriod * t));
  const own = new Matrix4().compose(p, q, new Vector3(1, 1, 1));
  return m.parent >= 0 ? moverMatrix(movers, m.parent, seconds).multiply(own) : own;
}

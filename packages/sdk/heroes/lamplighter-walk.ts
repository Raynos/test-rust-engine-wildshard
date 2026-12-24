// How the lamplighter's feet meet the ground, and how the cloth keeps clear of the limbs.
//
// Mossgate swings the legs from the hip by a sine, a stride of 6 m on legs of half a metre, so there the feet glide.
// Here they come down, stay where they are and roll off over the toes; the rest of the body moves as in the game.
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { HeroBone, HeroSurface, Joint, Shot } from '../src/hero-kit.ts';

export type Side = 'left' | 'right';
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0);
const about = (axis: Vector3, angle: number): Quaternion => new Quaternion().setFromAxisAngle(axis, angle);
const smooth = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Where each bone is and how it is turned, from the feet. No bone here has a scale. */
export function places(rest: readonly HeroBone[], shot: Readonly<Shot>): { at: Vector3; turn: Quaternion }[] {
  const out: { at: Vector3; turn: Quaternion }[] = [];
  rest.forEach((b, i) => {
    const up = out[b.parent], { move, turn } = shot[i]!;
    out.push(up ? { at: move.clone().applyQuaternion(up.turn).add(up.at), turn: up.turn.clone().multiply(turn) } : { at: move.clone(), turn: turn.clone() });
  });
  return out;
}
export const jointOf = (rest: readonly HeroBone[], j: Joint): number => { const i = rest.findIndex((b) => b.joint === j); if (i < 0) throw new Error(`No bone is the ${j}`); return i; };

/** Where an ankle should be, and how the foot is turned there. */
export interface Step { ankle: Vector3; foot: Quaternion }
/** Bends a leg so that its ankle gets there; the knee points where the toes do. Gives the metres it falls short. */
export function reach(rest: readonly HeroBone[], shot: Shot, side: Side, { ankle, foot }: Step): number {
  const [thigh, shin, end] = [jointOf(rest, `thigh ${side}`), jointOf(rest, `shin ${side}`), jointOf(rest, `foot ${side}`)], now = places(rest, shot), hip = now[thigh]!.at, up = now[rest[thigh]!.parent]!.turn;
  const upper = rest[shin]!.move, lower = rest[end]!.move, a = upper.length(), c = lower.length(), way = ankle.clone().sub(hip), far = way.length(), long = Math.max(Math.abs(a - c) + 1e-4, Math.min(a + c - 1e-4, far));
  way.normalize();
  // Level, and the same however far the foot tips.
  const ahead = new Vector3(1, 0, 0).applyQuaternion(foot).cross(Y).normalize(), bend = ahead.addScaledVector(way, -ahead.dot(way)).normalize();
  const along = (long * long + a * a - c * c) / (2 * long), knee = way.clone().multiplyScalar(along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along))), axle = new Vector3().crossVectors(bend, way).normalize();
  // From a resting bone that points `was`, with the knee's axle along X, to one that points `is`.
  const to = (was: Vector3, is: Vector3): Quaternion => { const frame = (down: Vector3, axis: Vector3): Matrix4 => { const d = down.clone().normalize(), x = axis.clone().addScaledVector(d, -axis.dot(d)).normalize(); return new Matrix4().makeBasis(x, d, new Vector3().crossVectors(x, d)); }; return new Quaternion().setFromRotationMatrix(frame(is, axle).multiply(frame(was, X).transpose())); };
  const high = to(upper, knee), low = to(lower, way.clone().multiplyScalar(long).sub(knee));
  shot[thigh]!.turn.copy(up).invert().multiply(high);
  shot[shin]!.turn.copy(high).invert().multiply(low);
  shot[end]!.turn.copy(low).invert().multiply(foot);
  return Math.abs(far - long);
}

/** A boot's sole: what of it is lowest when the foot tips, and how far it has rolled by then. */
export class Sole {
  readonly #table: { angle: number; up: number; ahead: number }[] = [];
  /** The ground lies so far below the ankle. */
  readonly high: number;
  /** `points` are the boot's corners at rest, from the ankle. */
  constructor(points: readonly Vector3[], high: number) {
    this.high = high;
    const outline = points.map((p) => [p.y, p.z] as const), tip = ([y, z]: readonly [number, number], a: number): [number, number] => [y * Math.cos(a) - z * Math.sin(a), z * Math.cos(a) + y * Math.sin(a)];
    const STEP = 0.01, lowest = (a: number): readonly [number, number] => outline.reduce((b, p) => (tip(p, a)[0] < tip(b, a)[0] ? p : b));
    for (const way of [1, -1]) {
      let ahead = 0;
      for (let k = 0; k <= 160; k++) {
        const angle = way * k * STEP, on = lowest(angle);
        this.#table.push({ angle, up: -tip(on, angle)[0], ahead });
        // The point that touches the ground stays where it is while the foot tips on.
        ahead += tip(on, angle)[1] - tip(on, angle + way * STEP)[1];
      }
    }
    this.#table.sort((a, b) => a.angle - b.angle);
  }
  /** The ankle above the ground, and how far it has come forward, with the toes tipped down by `angle`. */
  at(angle: number): { up: number; ahead: number } {
    const t = this.#table, i = Math.max(1, t.findIndex((r) => r.angle >= angle)), a = t[i - 1]!, b = t[i]!, u = Math.max(0, Math.min(1, (angle - a.angle) / (b.angle - a.angle || 1)));
    return { up: a.up + (b.up - a.up) * u, ahead: a.ahead + (b.ahead - a.ahead) * u };
  }
}

/** One way of going: metres in a stride, the part of it that a foot is down, how high it swings, and so on. */
export interface Gait {
  name: string; speed: number; stride: number; down: number;
  /** The ankle's height above its place on the ground when it swings through. */
  lift: number;
  /** The hips lie so much lower than at rest, and go so much up while a foot is down (a walk) or down (a run). */
  sink: number; bob: number;
  /** How far the feet stand from the middle. */
  apart: number;
  /** Radians that the toes point up when the foot comes down, down when it leaves, and at most on the way. */
  heel: number; toes: number; kick: number;
  /** The foot comes down so much further in front of the hips than it leaves behind them. */
  ahead: number;
}
/** Where a foot is, `u` strides after it came down. */
export function step(gait: Gait, sole: Sole, side: Side, u: number): Step {
  u -= Math.floor(u);
  const { stride, down, lift, apart, heel, toes, kick, ahead } = gait, x = side === 'left' ? apart : -apart, first = (stride * down) / 2 + ahead;
  const planted = (v: number): { y: number; z: number; tip: number } => {
    const w = v / down, tip = -heel * (1 - smooth(0, 0.3, w)) + toes * smooth(0.45, 1, w) ** 1.5, roll = sole.at(tip);
    return { y: roll.up, z: first - stride * v + roll.ahead, tip };
  };
  let at: { y: number; z: number; tip: number };
  if (u <= down) at = planted(u);
  else {
    // On from the ground as fast as it leaves it, through the kick and the knee, and down as fast as the ground comes.
    const d = 1e-3, long = 1 - down, w = (u - down) / long, off = planted(down), on = planted(0), before = planted(down - d), after = planted(d);
    const knots = [0, 0.3, 0.62, 1], go = (from: number, to: number, slopeA: number, slopeB: number, mid: readonly [number, number]): number => {
      const v = [from, mid[0], mid[1], to], s = [slopeA * long, (v[2]! - v[0]!) / (knots[2]! - knots[0]!), (v[3]! - v[1]!) / (knots[3]! - knots[1]!), slopeB * long], i = w < knots[1]! ? 0 : w < knots[2]! ? 1 : 2, h = knots[i + 1]! - knots[i]!, t = (w - knots[i]!) / h;
      return v[i]! * (1 + 2 * t) * (1 - t) ** 2 + s[i]! * h * t * (1 - t) ** 2 + v[i + 1]! * t * t * (3 - 2 * t) + s[i + 1]! * h * t * t * (t - 1);
    };
    const span = on.z - off.z;
    at = {
      z: go(off.z, on.z, (off.z - before.z) / d, (after.z - on.z) / d, [off.z + span * 0.2, off.z + span * 0.78]),
      y: go(off.y, on.y, Math.max(0, (off.y - before.y) / d), Math.min(0, -lift * 1.2), [sole.high + lift, sole.high + lift * 0.86]),
      tip: go(off.tip, on.tip, 0, 0, [kick, kick * 0.25 - heel * 0.6]),
    };
    // Whatever the curves do, no part of the boot goes under the ground.
    at.y = Math.max(at.y, sole.at(Math.max(-1.5, Math.min(1.5, at.tip))).up + 0.004 * Math.sin(Math.PI * w));
  }
  return { ankle: new Vector3(x, at.y, at.z), foot: about(Y, side === 'left' ? 0.06 : -0.06).multiply(about(X, at.tip)) };
}
/** The hips above their place at rest. */
export const bounce = (gait: Gait, u: number): number => -gait.sink + gait.bob * Math.cos(4 * Math.PI * (u - gait.down / 2));

// ---- cloth

/** A limb as a thick line, from one bone to a place on another. */
export interface Limb { from: number; to: number; end: Vector3; thick: readonly [number, number] }
/** A part of a cloth that hangs from a bone, and opens so far as the limbs under it ask for: towards where they point, a front never backwards. */
export interface Flap { bone: number; front: boolean; limbs: readonly Limb[]; most: number }

/** Its corners, from the bone at rest. Those of `cloth` that hang on it say how far it must open. */
export class Tailor {
  readonly #flaps: (Flap & { corners: Vector3[] })[];
  readonly #rest: readonly HeroBone[];
  constructor(rest: readonly HeroBone[], surface: HeroSurface, flaps: readonly Flap[], cloth: (corner: number) => boolean) {
    this.#rest = rest;
    this.#flaps = flaps.map((f) => {
      const corners: Vector3[] = [];
      for (let v = 0; v < surface.paint.length; v++) if (cloth(v)) for (let k = 0; k < 4; k++) if (surface.bones[v * 4 + k] === f.bone && surface.weights[v * 4 + k]! > 0.3) corners.push(new Vector3().fromArray(surface.position, v * 3).applyMatrix4(rest[f.bone]!.inverse));
      return { ...f, corners };
    });
  }
  /** Which way each flap opens in this shot, and how far it must. */
  #open(shot: Shot): { way: Vector3; angle: number }[] {
    const now = places(this.#rest, shot), p = new Vector3(), a = new Vector3(), along = new Vector3(), hung = new Quaternion();
    return this.#flaps.map((f) => {
      const limbs = f.limbs.map((l) => ({ a: now[l.from]!.at, b: l.end.clone().applyQuaternion(now[l.to]!.turn).add(now[l.to]!.at), thick: l.thick })), up = now[this.#rest[f.bone]!.parent]!, at = this.#rest[f.bone]!.move.clone().applyQuaternion(up.turn).add(up.at);
      const way = limbs[0]!.b.clone().sub(limbs[0]!.a).applyQuaternion(up.turn.clone().multiply(shot[f.bone]!.turn).invert()).setY(0);
      way.z = f.front ? Math.max(0, way.z) + 0.05 : Math.min(0, way.z) - 0.05;
      way.normalize();
      /** How deep its corners are in a limb, all together: one near the top that no angle frees doesn't hold up the rest. */
      const deep = (angle: number): number => {
        let sum = 0;
        hung.copy(up.turn).multiply(shot[f.bone]!.turn).multiply(opened(way, angle));
        for (const c of f.corners) {
          p.copy(c).applyQuaternion(hung).add(at);
          let most = 0;
          for (const l of limbs) { along.copy(l.b).sub(l.a); const t = Math.max(0, Math.min(1, a.copy(p).sub(l.a).dot(along) / along.lengthSq())); most = Math.max(most, l.thick[0] + (l.thick[1] - l.thick[0]) * t - a.copy(l.a).addScaledVector(along, t).distanceTo(p)); }
          sum += most;
        }
        return sum;
      };
      // The least that frees it, or that helps as much as anything can.
      const all: number[] = [];
      for (let angle = 0; angle < f.most && !(all.at(-1)! <= 0); angle += 0.02) all.push(deep(angle));
      const least = Math.min(...all) * 1.1 + 0.004;
      return { way, angle: all[0]! <= 0.004 ? 0 : all.findIndex((d) => d <= least) * 0.02 };
    });
  }
  /** Opens the flaps in all shots. They move softly: each opens a little before it must, and closes a little later. */
  fit(shots: Shot[], round: boolean, wide = 3): Shot[] {
    const n = shots.length, all = shots.map((s) => this.#open(s)), near = (i: number): number => (round ? (i + n) % n : Math.max(0, Math.min(n - 1, i)));
    const most = all.map((_, i) => this.#flaps.map((__, f) => { let m = 0; for (let k = -wide; k <= wide; k++) m = Math.max(m, all[near(i + k)]![f]!.angle); return m; }));
    shots.forEach((s, i) => this.#flaps.forEach((f, k) => {
      const way = new Vector3();
      let sum = 0, parts = 0;
      for (let d = -wide; d <= wide; d++) { const w = wide + 1 - Math.abs(d), o = near(i + d); sum += most[o]![k]! * w; parts += w; way.addScaledVector(all[o]![k]!.way, w); }
      s[f.bone] = { move: s[f.bone]!.move, turn: s[f.bone]!.turn.clone().multiply(opened(way.normalize(), sum / parts)) };
    }));
    return shots;
  }
}
/** Turns what hangs down towards `way`, which is level. */
const opened = (way: Vector3, angle: number): Quaternion => about(new Vector3(-way.z, 0, way.x), angle);

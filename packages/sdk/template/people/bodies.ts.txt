// Plain bodies out of rounded sticks, and how they stand and walk. All of it is yours to change.
// A body looks along +z and stands on height 0. Each stick hangs on one bone, and every bone turns about its joint.
import { Color, LatheGeometry, Matrix4, Quaternion, Vector2, Vector3 } from 'three';
import type { Bone, Corners, Move } from '@engine2/sdk/life';

export type At = readonly [number, number, number];
/** Bones by name, parents first: the parent's name, and the joint in the resting body. Legs hang straight down. */
export type Bones = Record<string, readonly [parent: string | undefined, joint: At]>;
export interface Stick { bone: string; from: At; to: At; /** Half its width at both ends. */ thick: readonly [number, number]; /** Less than 1: flatter from front to back. */ flat?: number; colour: string; rough?: number }

export const bonesOf = (bones: Bones): Bone[] => {
  const names = Object.keys(bones);
  return Object.entries(bones).map(([name, [parent, joint]]) => ({ joint, name, ...(parent ? { parent: names.indexOf(parent) } : {}) }));
};

/** The corners of all bodies, one behind the other. */
export class Bodies {
  private readonly rows = { position: [] as number[], normal: [] as number[], bones: [] as number[], colour: [] as number[] };

  /** One body at four levels, the finest first: the triangles of each. */
  add(bones: Bones, sticks: readonly Stick[]): Uint32Array[] {
    return [[14, 5], [9, 3], [6, 2], [4, 1]].map(([sides, steps]) => Uint32Array.from(sticks.flatMap((s) => this.stick(Object.keys(bones).indexOf(s.bone), s, sides!, steps!))));
  }
  private stick(bone: number, { from, to, thick: [a, b], flat = 1, colour, rough = 0.85 }: Stick, sides: number, steps: number): number[] {
    if (bone < 0) throw new Error('A stick hangs on a bone that there isn\'t');
    const start = new Vector3(...from), along = new Vector3(...to).sub(start), long = along.length(), round: Vector2[] = [];
    for (let i = 0; i <= steps; i++) { const t = (i / steps) * Math.PI / 2; round.push(new Vector2(a * Math.sin(t), -a * Math.cos(t))); }
    for (let i = 0; i <= steps; i++) { const t = (i / steps) * Math.PI / 2; round.push(new Vector2(b * Math.cos(t), long + b * Math.sin(t))); }
    const shape = new LatheGeometry(round, sides).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), long > 1e-6 ? along.divideScalar(long) : new Vector3(0, 1, 0))).scale(1, 1, flat).translate(...from);
    const first = this.rows.bones.length, { r, g, b: blue } = new Color(colour), { position, normal } = shape.attributes;
    this.rows.position.push(...position!.array); this.rows.normal.push(...normal!.array);
    for (let i = 0; i < position!.count; i++) { this.rows.bones.push(bone); this.rows.colour.push(Math.sqrt(r), Math.sqrt(g), Math.sqrt(blue), rough); }
    return [...shape.index!.array].map((i) => i + first);
  }
  get corners(): Corners {
    const n = this.rows.bones.length, only = (v: number): number[] => [v, 0, 0, 0];
    return {
      position: Float32Array.from(this.rows.position), normal: Float32Array.from(this.rows.normal), uv: new Float32Array(n * 2), bones: Uint8Array.from(this.rows.bones.flatMap(only)), weights: Float32Array.from(this.rows.bones.flatMap(() => only(1))),
      colour: Float32Array.from(this.rows.colour), stuff: new Float32Array(n * 3), kind: new Uint16Array(n),
    };
  }
}

/** How far a bone is turned from its rest, in radians about x, y and z, seen from the body. Who isn't named goes with its parent. */
export type Turns = Record<string, At>;
/** Every bone's place at one moment. `up`: how much higher the whole body is. */
export function pose(bones: Bones, turns: Turns, up = 0): Float32Array {
  const turned: Record<string, Quaternion> = {}, places: Record<string, Vector3> = {}, x = new Vector3(1, 0, 0), y = new Vector3(0, 1, 0), z = new Vector3(0, 0, 1), one = (axis: Vector3, by: number): Quaternion => new Quaternion().setFromAxisAngle(axis, by);
  return Float32Array.from(Object.entries(bones).flatMap(([name, [parent, joint]]) => {
    const own = turns[name], rest = new Vector3(...joint);
    const q = turned[name] = own ? one(y, own[1]).multiply(one(x, own[0])).multiply(one(z, own[2])) : parent ? turned[parent]! : new Quaternion();
    const p = places[name] = parent ? rest.clone().sub(new Vector3(...bones[parent]![1])).applyQuaternion(turned[parent]!).add(places[parent]!) : rest.clone().setY(rest.y + up);
    const e = new Matrix4().compose(p.clone().sub(rest.applyQuaternion(q)), q, new Vector3(1, 1, 1)).elements;
    return [0, 1, 2].flatMap((r) => [e[r]!, e[r + 4]!, e[r + 8]!, e[r + 12]!]);
  }));
}

/** A leg: hip, knee and ankle by their bones' names, when in a round it steps, and which way its knee bends. */
export interface Leg { hip: string; knee: string; ankle: string; begins: number; bends: 1 | -1 }
export interface Gait { speed: number; seconds: number; /** The part of a round that a foot stays on the ground. */ down: number; /** How high it is lifted, and how much lower than at rest the body goes. */ lift: number; sink: number; bob: number; /** In a round; 24 a second if left out. */ moments?: number }

/** A round of walking. A foot on the ground goes back exactly as fast as the body goes on, so it stays where it is. */
export function walk(name: string, bones: Bones, legs: readonly Leg[], gait: Gait, rest: (round: number) => Turns): Move {
  const many = gait.moments ?? Math.round(gait.seconds * 24), stride = gait.speed * gait.seconds * gait.down;
  return { name, seconds: gait.seconds, loops: true, speed: gait.speed, moments: Array.from({ length: many }, (_, i) => {
    const u = i / many, up = -gait.sink - gait.bob * Math.cos(4 * Math.PI * u), turns = rest(u);
    for (const { hip, knee, ankle, begins, bends } of legs) {
      const v = (u + begins) % 1, air = Math.max(0, (v - gait.down) / (1 - gait.down)), forth = air ? -0.5 + air * air * (3 - 2 * air) : 0.5 - v / gait.down;
      const [h, k, a] = [bones[hip]![1], bones[knee]![1], bones[ankle]![1]], upper = h[1] - k[1], lower = k[1] - a[1];
      // The way from the hip to where the ankle has to be, and how both bones reach it.
      const dz = forth * stride, dy = h[1] + up - a[1] - gait.lift * Math.sin(Math.PI * air), far = Math.min(Math.hypot(dz, dy), upper + lower - 1e-4), to = Math.atan2(dz, dy);
      const open = (p: number, q: number): number => Math.acos(Math.min(1, Math.max(-1, (p * p + far * far - q * q) / (2 * p * far))));
      turns[hip] = [-(to + bends * open(upper, lower)), 0, 0]; turns[knee] = [-(to - bends * open(lower, upper)), 0, 0]; turns[ankle] = [0.5 * Math.sin(Math.PI * air), 0, 0];
    }
    return pose(bones, turns, up);
  }) };
}
/** A movement on the spot, which goes round. */
export const still = (name: string, bones: Bones, seconds: number, at: (round: number) => Turns): Move => {
  const many = Math.round(seconds * 12); return { name, seconds, loops: true, speed: 0, moments: Array.from({ length: many }, (_, i) => pose(bones, at(i / many))) };
};

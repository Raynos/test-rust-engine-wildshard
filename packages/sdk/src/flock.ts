// Many of one kind on their way together, round and round: fish, birds, whales with their calves. The whole flock is one mover that turns
// round its middle, so it costs the game no more than a windmill. What its shader does, such as a beating tail, is the zone's own.
import { Group, InstancedMesh, Matrix4, Quaternion, Vector3, type Mesh } from 'three';
import type { Space } from './author.ts';
import { ZoneError } from './errors.ts';
import type { Random } from './random.ts';
import type { Point } from './movers.ts';

export interface FlockOptions {
  /** One of them, 1 m long or whatever `size` is to be multiplied with. Its front is -z, as everywhere. */
  shape: Mesh;
  /** How many. Not needed with `places`. */
  count?: number;
  /** The middle of their round, and how far from it they are. */
  at: Point; radius: number;
  /** Metres a second. Below 0 they go round the other way, clockwise as seen from above. */
  speed: number;
  /** They keep within so many metres of the flock's middle: along their way, to its sides, and up and down. */
  spread?: readonly [along: number, across: number, up: number];
  /** Or the place of each, for mantas in threes or a whale with her calf: so many metres ahead of the flock's middle, outwards and up, and its scale. */
  places?: readonly (readonly [ahead: number, outwards: number, up: number, size: number])[];
  /** The smallest and the largest, as a scale. */
  size?: readonly [least: number, most: number];
  /** The whole round slides so many metres to and fro in the time that one takes, so that it is never quite a circle. */
  strays?: number;
  /** What they keep to if it isn't level, such as hills or a sagging ceiling: metres above the height of `at`, by x and z. They lean with it. */
  height?: (x: number, z: number) => number;
}

/** Puts a flock into the zone or one of its spaces. `random` is one of the zone's own, such as zone.random('fish'), so that it is the same in every build. */
export function flock(space: Space, name: string, random: Random, o: FlockOptions): void {
  const who = `flock '${name}'`, [along, across, up] = o.spread ?? [0, 0, 0], [least, most] = o.size ?? [1, 1], count = o.places?.length ?? o.count ?? 0;
  if (!(count >= 1) || !Number.isInteger(count)) throw new ZoneError(who, `its count is ${count}`, 'give a whole number from 1 on');
  if (!(o.radius > 0) || !o.speed) throw new ZoneError(who, `its radius is ${o.radius} and its speed ${o.speed}`, 'give a radius above 0 and a speed that is not 0');
  if (across >= o.radius || along >= o.radius * Math.PI) throw new ZoneError(who, `it is wider than its round of ${o.radius} m`, 'make its spread smaller or its radius larger');
  const all = new InstancedMesh(o.shape.geometry, o.shape.material, count), way = Math.sign(o.speed), start = random.next() * Math.PI * 2;
  // Two tries added up: most are near its middle, and it frays towards its ends.
  const middle = 'isVector3' in o.at ? o.at : new Vector3(...o.at), up1 = new Vector3(0, 1, 0), { height } = o;
  const about = (far: number): number => (random.next() + random.next() - 1) * far;
  for (let i = 0; i < count; i++) {
    // (with a height they lie round the flock's own middle, and else round that of their round)
    const [on, out, high, s] = o.places?.[i] ?? [about(along), about(across), about(up), least + random.next() * (most - least)], angle = (height ? 0 : start) + way * on / o.radius, r = o.radius + out;
    all.setMatrixAt(i, new Matrix4().compose(new Vector3(Math.sin(angle) * r, high, Math.cos(angle) * r - (height ? o.radius : 0)), new Quaternion().setFromAxisAngle(up1, angle - way * Math.PI / 2), new Vector3(s, s, s)));
  }
  all.name = name;
  const object = new Group(); object.name = name; object.add(all); object.position.copy(middle);
  const seconds = Math.PI * 2 * o.radius / Math.abs(o.speed);
  if (height) {
    const lean = new Quaternion(), wide = 4;
    space.mover(name, object, { seconds, samples: 256, pose: (t, it) => {
      const angle = start + way * t * Math.PI * 2, off = (o.strays ?? 0) * Math.sin(t * Math.PI * 2), x = middle.x + Math.sin(angle) * o.radius + Math.sin(start) * off, z = middle.z + Math.cos(angle) * o.radius + Math.cos(start) * off;
      const up2 = new Vector3(height(x - wide, z) - height(x + wide, z), 2 * wide, height(x, z - wide) - height(x, z + wide)).normalize();
      it.position.set(x, middle.y + height(x, z), z); it.quaternion.setFromAxisAngle(up1, angle).premultiply(lean.setFromUnitVectors(up1, up2));
    } });
    return;
  }
  const strays = o.strays ? { wave: { axis: [Math.sin(start), 0, Math.cos(start)] as const, metres: o.strays, times: 1 } } : {};
  space.mover(name, object, { seconds, spin: { axis: [0, 1, 0], turns: way }, ...strays });
}

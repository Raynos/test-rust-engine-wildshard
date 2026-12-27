// Air that carries whoever gets into it, and the ground that nobody gets away from. It goes into a small text file of its own beside the zone's,
// `name.winds`, so a zone needn't be cooked again for it. What the lines mean is said at `Winds::read` in crates/physics/src/wind.rs.
import { ZoneError } from './errors.ts';
import { triple } from './author.ts';
import type { Point } from './movers.ts';

/** Carries somebody along a line. On foot one gets in with a jump or a fall, on the hoverboard always. */
export interface StreamOptions {
  /** Its middle, a point every few metres: it goes straight between them. If it ends where it begins, it goes round for ever. */
  along: readonly Point[];
  radius: number;
  /** Metres a second, and what it slows down to over its last fifth. */
  speed: number; lets?: number;
  /** Metres before its end in which it gets weaker. Left out, it holds until 7 m before. */
  fades?: number;
  /** Where two streams take hold at once, the one with the higher rank does. 0 if left out. */
  rank?: number;
}
/** A column of air that lifts somebody who walks into it, and holds them at its top. */
export interface LiftOptions {
  /** Its middle at the bottom. */
  at: Point; top: number; radius: number; speed: number;
  /** Where it puts somebody down who does nothing on top. */
  lands?: Point;
}
/** Throws somebody who steps on it in an arc that ends at a certain place. */
export interface BlastOptions { from: Point; to: Point; /** Metres that the arc is higher than the straight way. */ high: number; seconds: number; /** A place that it goes round, seen from above. */ round?: Point }
/** Ground without a way on. Somebody who falls there is back where they came from after 4 seconds; somebody who flew there stays. */
export interface LostOptions { at: Point; radius: number; /** Metres above and below that belong to it. */ high: number }
/** What somebody climbs hand over hand: a straight ladder, or a flat wall, where they go sideways too. */
export interface ClimbOptions {
  /** The middle of its foot and of its head, on the rungs or on the face of the wall. Its head is as high as the ground that it leads to. */
  foot: Point; head: Point;
  /** The way from the wall to whoever climbs it, x and z. */
  out: readonly [number, number];
  /** How wide somebody can climb it. 0.9 if left out. */
  width?: number;
}

/** A door that only moves somebody: E in front of it, a moment of darkness, and they stand somewhere else. */
export interface DoorOptions {
  /** Where one stands to use it, on the floor, and from how many metres. */
  at: Point; reach: number;
  /** Where one stands afterwards, on the floor, and which way one looks then, in radians: 0 looks to -z, and it grows to the left. */
  to: Point; facing: number;
  /** It leads out again: the hint says "Leave" and not "Enter". */
  out?: boolean;
}

/** A shaft through rock, from its middle at the bottom up to `top`. */
export interface DarkOptions { at: Point; top: number; radius: number }

/** The mounts that the engine knows, by the names of their files in `packages/sdk/heroes/`. */
export type MountName = 'horse' | 'camel' | 'boar' | 'elk' | 'boat' | 'ship' | 'manta';
const PLACES = ['land', 'water', 'under', 'air'] as const;
/** Where a mount comes to whoever calls it: on land, on top of water, under it, high in the air. */
export type MountPlace = typeof PLACES[number];

/** What a zone says of its air, of what can be climbed, and of its mounts: all go into the same file. `zone.winds` is one. */
export class Winds {
  private readonly lines: string[] = [];
  private readonly names = new Set<string>();
  private add(what: string, name: string, numbers: readonly number[]): void {
    const word = name.trim().replace(/\s+/g, '-');
    if (!word) throw new ZoneError(`a ${what}`, 'it has no name', 'give it one');
    if (this.names.has(`${what} ${word}`)) throw new ZoneError(`${what} '${word}'`, 'there is already one with this name', 'choose another');
    if (!numbers.every(Number.isFinite)) throw new ZoneError(`${what} '${word}'`, 'one of its numbers is missing', 'look at its places');
    this.names.add(`${what} ${word}`); this.lines.push([what, word, ...numbers.map((n) => `${Math.round(n * 100) / 100 || 0}`)].join(' '));
  }
  private above(what: string, name: string, numbers: Record<string, number>): void {
    for (const [k, n] of Object.entries(numbers)) if (!(n > 0)) throw new ZoneError(`${what} '${name}'`, `its ${k} is ${n}`, 'give one above 0');
  }
  stream(name: string, o: StreamOptions): void {
    this.above('stream', name, { radius: o.radius, speed: o.speed });
    const p = o.along.map((q) => triple(q)).filter((q, i, all) => !i || Math.hypot(...q.map((v, k) => v - all[i - 1]![k]!)) > .1);
    if (p.length < 2) throw new ZoneError(`stream '${name}'`, 'it has no length', 'give it two points or more');
    const round = p.length > 3 && Math.hypot(...p[0]!.map((v, k) => v - p.at(-1)![k]!)) < 1;
    this.add('stream', name, [o.radius, o.speed, o.lets ?? o.speed, o.fades ?? 0, o.rank ?? 0, round ? 1 : 0, ...p.flat()]);
  }
  lift(name: string, o: LiftOptions): void {
    const at = triple(o.at); this.above('lift', name, { radius: o.radius, speed: o.speed, height: o.top - at[1] });
    this.add('lift', name, [...at, o.top, o.radius, o.speed, ...(o.lands ? triple(o.lands) : [])]);
  }
  blast(name: string, o: BlastOptions): void {
    this.above('blast', name, { time: o.seconds });
    this.add('blast', name, [...triple(o.from), ...triple(o.to), o.high, o.seconds, ...(o.round ? triple(o.round) : [])]);
  }
  lost(name: string, o: LostOptions): void {
    this.above('lost ground', name, { radius: o.radius, height: o.high });
    this.add('lost', name, [...triple(o.at), o.radius, o.high]);
  }
  /** Ground that is hard to get away from: whoever falls there is back after 4 seconds, whoever gets there by a jump, by gliding or with the wind stays. */
  hard(name: string, o: LostOptions): void {
    this.above('hard ground', name, { radius: o.radius, height: o.high });
    this.add('hard', name, [...triple(o.at), o.radius, o.high]);
  }
  /** A fall ends at this height, and whoever fell is back where they came from. Without it that is 5 m below the lowest solid thing. */
  deep(y: number): void { this.add('deep', 'here', [y]); }
  /** Rock that a wind carries people through: the picture is black while they are in it. */
  dark(name: string, o: DarkOptions): void {
    const at = triple(o.at); this.above('dark', name, { radius: o.radius, height: o.top - at[1] });
    this.add('dark', name, [...at, o.top, o.radius]);
  }
  /** A door that only moves somebody. It works one way: a way back is a second one. */
  door(name: string, o: DoorOptions): void {
    this.above('door', name, { reach: o.reach });
    this.add('door', name, [...triple(o.at), o.reach, ...triple(o.to), o.facing, o.out ? 1 : 0]);
  }
  /** A straight ladder. */
  ladder(name: string, o: ClimbOptions): void { this.climb('ladder', name, o); }
  /** A wall that can be climbed. Low ones and ledges need no mark: whoever pushes against an edge below 2.2 m gets up on it anywhere. */
  wall(name: string, o: ClimbOptions): void { this.climb('wall', name, o); }
  private climb(what: string, name: string, o: ClimbOptions): void {
    const foot = triple(o.foot), head = triple(o.head), long = Math.hypot(...o.out), width = o.width ?? .9;
    this.above(what, name, { height: head[1] - foot[1] - .5, width, 'way out': long });
    this.add(what, name, [...foot, ...head, o.out[0] / long, o.out[1] / long, width / 2]);
  }
  /** See `Zone.mount`. */
  mount(name: MountName, where: readonly MountPlace[]): void {
    if (!where.length) throw new ZoneError(`mount '${name}'`, 'it comes nowhere', `say where: ${PLACES.join(', ')}`);
    this.add('mount', name, PLACES.map((p) => +where.includes(p)));
  }
  /** The text of `name.winds`, or nothing if there is nothing to say. */
  text(): string | undefined { return this.lines.length ? `winds 1\n${this.lines.join('\n')}\n` : undefined; }
}

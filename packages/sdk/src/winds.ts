// Air that carries whoever gets into it, and the ground that nobody gets away from. It goes into a small text file of its own beside the zone's,
// `name.winds`, so a zone needn't be cooked again for it. What the lines mean is said at `Winds::read` in crates/physics/src/wind.rs.
import { ZoneError } from './errors.ts';
import { triple } from './author.ts';
import { HEIGHTS } from './fits-world.ts';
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
export const MOUNTS = ['horse', 'camel', 'boar', 'elk', 'boat', 'ship', 'manta'] as const;
export type MountName = typeof MOUNTS[number];
/** What lies across the hull of a mount or along it: a wing, a mast laid down. Half its length to the side and along, how thick it is, and where its middle is. */
export interface MountSpar { across: number; along: number; radius: number; above: number; ahead: number }
/** What is different in a mount of the zone's own from the one that it is like. Metres, seconds and radians. What isn't said stays as it is there. */
export interface OwnMount {
  /** One that the engine knows. It says what the mount can do: a horse runs and jumps, a boat floats, a ship flies, a manta dives. */
  like: MountName;
  /** Metres a second at most: on a road, with all sails or with Shift, and otherwise. The board has 40, and nothing is faster. */
  speed?: readonly [number, number];
  /** Metres a second, each second: speeding up, letting go (at rest, and more for each metre a second), against the way it goes, back on slower ground, and where the ground isn't loaded yet. */
  speedsUp?: number; coasts?: readonly [number, number]; brakes?: number; easesOff?: number; stops?: number;
  /** Radians a second that it turns, slow and at full speed. */
  turns?: readonly [number, number];
  /** Parts of a slip to the side that go each second. */
  grips?: number;
  /** From the ground up to its rider's soles. */
  hovers?: number;
  /** Metres a second upwards. 7.6 is a leap of 1.3 m. */
  jump?: number;
  /** It reaches so far ahead of its rider. */
  nose?: number;
  /** The speeds of its four paces, where its feet don't slide in the clips of its body. */
  paces?: readonly [number, number, number, number];
  /** It goes so deep into water. */
  wades?: number;
  /** A capsule that lies along it, `long` from its middle to that of either end and with its middle `above` the ground, and what else of it is solid. */
  hull?: { long: number; radius: number; above: number; spars?: readonly MountSpar[] };
  /** What flies or dives: metres a second up or down for a key, and how far its bow goes up for each metre a second that it rises, and at most. */
  lifts?: number; bows?: readonly [number, number];
  /** The camera looks so much higher than at somebody on foot, and is as far off as on a board at this part of its speed: slow, and what full speed adds. */
  higher?: number; farther?: readonly [number, number];
  /** It leans so far into the sharpest curve at full speed, and away from the wind in its sail. */
  lean?: number; heel?: number;
  /** All of it and its rider is within so many metres of the ground under it. */
  round?: number;
  /** What of it is higher than so many metres over its feet never hides its rider. */
  clears?: number;
}
/** How each of these is called in the file, how many numbers it has, and between which they lie: the same list as in crates/client/src/steeds.rs. */
export const MOUNT_SAYS: Record<Exclude<keyof OwnMount, 'like' | 'hull'> | 'hull' | 'spar', readonly [string, number, number, number]> = {
  speed: ['speed', 2, 1, 40], speedsUp: ['speeds_up', 1, .5, 40], coasts: ['coasts', 2, 0, 20], brakes: ['brakes', 1, 1, 60], easesOff: ['eases_off', 1, 1, 60], stops: ['stops', 1, 1, 60],
  turns: ['turns', 2, .1, 8], grips: ['grips', 1, .5, 20], hovers: ['hovers', 1, .1, 3], jump: ['jump', 1, 0, 14], nose: ['nose', 1, .3, 6], paces: ['paces', 4, .5, 40], wades: ['wades', 1, .2, 2],
  hull: ['hull', 3, .1, 6], spar: ['spar', 5, -6, 6], lifts: ['lifts', 1, 1, 30], bows: ['bows', 2, 0, 1.5], higher: ['higher', 1, 0, 6], farther: ['farther', 2, 0, 4],
  lean: ['lean', 1, 0, 1], heel: ['heel', 1, 0, 1], round: ['round', 1, 1, 14], clears: ['clears', 1, 0, 6],
};
/** What only some of them have. */
const LEGS: readonly MountName[] = ['horse', 'camel', 'boar', 'elk'], HULLS: readonly MountName[] = ['boat', 'ship', 'manta'], RISE: readonly MountName[] = ['ship', 'manta'];
const ONLY: Partial<Record<keyof typeof MOUNT_SAYS, readonly MountName[]>> = { paces: LEGS, wades: LEGS, jump: LEGS, hull: HULLS, lifts: RISE, bows: RISE };
export const isKnownMount = (name: string): name is MountName => (MOUNTS as readonly string[]).includes(name);

/** The lines for the zone's traits that say what a mount of its own is like. */
export function ownMount(name: string, own: OwnMount): string[] {
  const who = `zone.mount('${name}')`, lines = [`mount ${name} like ${own.like}`];
  if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new ZoneError(who, 'it is the name of a file', 'use small letters, digits and dashes');
  if (isKnownMount(name)) throw new ZoneError(who, 'the engine has one of this name, and yours says what it is like', 'give yours another name, or leave `own` out');
  if (!isKnownMount(own.like)) throw new ZoneError(who, `it is like '${own.like as string}'`, `choose from ${MOUNTS.join(', ')}`);
  const put = (key: keyof typeof MOUNT_SAYS, given: readonly number[]): void => {
    const [word, many, least, most] = MOUNT_SAYS[key], only = ONLY[key];
    if (only && !only.includes(own.like)) throw new ZoneError(who, `it says ${key}, and a ${own.like} has none`, `that is for one like ${only.join(', ')}`);
    if (given.length !== many || !given.every((n) => n >= least && n <= most)) throw new ZoneError(who, `its ${key} is ${given.join(', ')}`, `give ${many === 1 ? 'a number' : `${many} numbers`} from ${least} to ${most}`);
    lines.push(`mount ${name} ${word} ${given.join(' ')}`);
  };
  for (const key of Object.keys(MOUNT_SAYS) as (keyof typeof MOUNT_SAYS)[]) {
    if (key === 'hull' || key === 'spar') continue;
    const said = own[key];
    if (said !== undefined) put(key, typeof said === 'number' ? [said] : said);
  }
  if (own.speed && own.speed[1] > own.speed[0]) throw new ZoneError(who, `its speed is ${own.speed.join(', ')}`, 'give the greatest one first');
  if (own.paces?.some((p, i, all) => i && p < all[i - 1]!)) throw new ZoneError(who, `its paces are ${own.paces.join(', ')}`, 'give them from slow to fast');
  if (own.hull) {
    const { long, radius, above, spars = [] } = own.hull;
    put('hull', [long, radius, above]);
    if (spars.length > 6) throw new ZoneError(who, `its hull has ${spars.length} spars`, 'give 6 at most');
    for (const s of spars) {
      if (s.across < 0 || s.along < 0 || !(s.radius >= .05)) throw new ZoneError(who, `a spar of its hull is ${s.across} by ${s.along}, ${s.radius} thick`, 'give lengths from 0 on and a radius from 0.05 on');
      put('spar', [s.across, s.along, s.radius, s.above, s.ahead]);
    }
  }
  return lines;
}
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
  /** The way that the wind goes in the sails of boats, along x and z. Without it that is `[0.8, 0.6]`. */
  wind(x: number, z: number): void {
    const long = Math.hypot(x, z);
    if (!(long > 0)) throw new ZoneError('zone.winds.wind', `it goes to ${x}, ${z}`, 'give the way that it goes, along x and z');
    this.add('wind', 'here', [x / long, z / long]);
  }
  /** Between these heights ships fly over the zone. Without it that is from -224 to 230: a zone with a higher tower gives more. */
  air(low: number, high: number): void {
    if (!(low < high)) throw new ZoneError('zone.winds.air', `it goes from ${low} to ${high}`, 'give the lower height first');
    if (low < HEIGHTS[0] || high > HEIGHTS[1]) throw new ZoneError('zone.winds.air', `it goes from ${low} to ${high}`, `stay between ${HEIGHTS[0]} and ${HEIGHTS[1]}: the others hear of no place beyond`);
    this.add('air', 'here', [low, high]);
  }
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
  mount(name: string, where: readonly MountPlace[]): void {
    if (!where.length) throw new ZoneError(`mount '${name}'`, 'it comes nowhere', `say where: ${PLACES.join(', ')}`);
    this.add('mount', name, PLACES.map((p) => +where.includes(p)));
  }
  /** The text of `name.winds`, or nothing if there is nothing to say. */
  text(): string | undefined { return this.lines.length ? `winds 1\n${this.lines.join('\n')}\n` : undefined; }
}

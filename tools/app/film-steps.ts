// The film of everything one can do in the world: places, keys, times, and what has to come out. `film.ts` plays this one list in the page and in the
// Mac app at the same time, so that the two can't drift apart. It is data only: whoever adds a step writes it here and nowhere else.
//
// Places are metres in their zone. Eyes are 1.7 m over the feet. Times are seconds.
export type V = [number, number, number];
/** From and to. Both ends count as good. */
export type Range = [number, number];
/** What is measured while keys are held: see `measure` in film.ts. */
export interface Measured {
  secs: number; /** Metres over the ground from the first place to the last, and that for each second. */ ahead: number; speed: number; /** Metres a second once it goes evenly. */ pace: number;
  /** Metres down from the first place to the last, and that for each second. */ down: number; sink: number;
  /** Metres that they rose over the first place, and the most that they were off its height. */ high: number; swing: number;
  /** 1 if it was so all the time. */ walks: number; rides: number; horse: number;
  /** 1 if they rode at any time. */ rode: number; /** How often they were put back. */ back: number; /** Metres that crates went. */ pushed: number;
  /** How far they turned, in radians. */ turned: number;
}
export type Must = Partial<Record<keyof Measured, Range>>;
/** How far app and page may be apart: a part of the page's number, or so much of its own unit, whichever is more. */
export type Same = Partial<Record<keyof Measured, [number, number]>>;
export type Act =
  | { do: 'go'; eye: V; yaw: number; pitch?: number }
  /** On foot, or flying. This isn't what is tried, so it happens in a run without keys, too. */
  | { do: 'foot'; on: boolean }
  /** Until the height stays as it is. */
  | { do: 'rest' }
  | { do: 'wait'; secs: number }
  /** `flies`: off the feet until the new body is there. */
  | { do: 'hero'; name: string; flies?: true; /** With pictures all the while, and on within so many seconds: a second and a half of them only make sure that it stays. */ watch?: true; within?: number }
  /** The mouse, in points. */
  | { do: 'look'; right: number; down: number }
  /** Pressed once. Then it has to be so within some seconds. */
  | { do: 'press'; code: string; as: string; until: 'horse' | 'board' | 'off'; within: number }
  /** Held for so long, with one picture in the middle. `keep`: they aren't let go at the end. `until`: over the ladder's head, or at its foot. */
  | { do: 'hold'; codes: string[]; secs: number; as?: string; must?: Must; same?: Same; keep?: true; until?: 'top' | 'foot' }
  /** Put on a lift out of the air, at the second of its round when it is at this height, and then so many rounds without a key. */
  | { do: 'lift'; at: V; period: number; phase: number; rounds: number; as: string; must: Must; same: Same }
  /** Walks into a crate from one of four sides, until it goes. */
  | { do: 'crate'; home: V; sides: number[]; secs: number; as: string; must: Must; same: Same };
export interface Ladder { foot: V; high: number; off: [number, number] }
export interface Take { name: string; zone: string; hero: string; acts: Act[]; ladder?: Ladder }

/** Which cell a zone lies in: the one nearest to the middle of the world. */
export const CELLS: Record<string, [number, number]> = { village: [0, 0], 'pine-hollow': [0, -1], mossgate: [1, -1], brasscap: [-1, 1], 'signal-dunes': [-1, 0], cratefall: [-1, -1], driftwood: [1, 1] };
export const HEROES = ['spirit', 'rook', 'rider', 'courier', 'castaway', 'lamplighter', 'drifter', 'windrider', 'hunter', 'ren-tao'];

const EYES = 1.7, ALWAYS: Range = [1, 1], NEVER: Range = [0, 0];
const between = (a: V, b: V, k: number): V => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * k) as V;
const yawTo = (a: V, b: V) => Math.atan2(a[0] - b[0], a[2] - b[2]);
// Where people start in Driftwood, high over it, and over its water.
const LAND: Act = { do: 'go', eye: [-70, 7, 103], yaw: 0 }, HIGH: Act = { do: 'go', eye: [-20, 55, 130], yaw: 1.824, pitch: -.2 }, WATER: Act = { do: 'go', eye: [-42, 8, 130], yaw: 1.1, pitch: -.2 };
// A stretch of beach with nothing on it for 25 m.
const BEACH: Act = { do: 'go', eye: [-146, 1.094 + EYES + .6, 223], yaw: yawTo([-146, 0, 223], [-127, 0, 242]) };
const FOOT: Act = { do: 'foot', on: true }, REST: Act = { do: 'rest' }, NEAR: [number, number] = [.1, .3];
const wait = (secs: number): Act => ({ do: 'wait', secs });

/** Calls what one rides here, rides on for 4 s and into a bend, and gets off. */
const mount = (name: string, zone: string, from: V, to: V, over: number, hero = 'rook'): Take => ({
  name, zone, hero, acts: [
    { do: 'go', eye: [from[0], from[1] + over, from[2]], yaw: yawTo(from, to), pitch: -.05 }, FOOT, wait(1.5), REST,
    { do: 'press', code: 'KeyH', as: 'comes', until: 'horse', within: 20 }, wait(2.5),
    { do: 'hold', codes: ['KeyW'], secs: 4, as: 'goes', must: { ahead: [6, 200], horse: ALWAYS, back: NEVER }, same: { speed: NEAR } },
    { do: 'hold', codes: ['KeyW', 'KeyA'], secs: 1.5, as: 'turns', must: { ahead: [2, 90], turned: [.2, 6], horse: ALWAYS, back: NEVER }, same: { turned: [.1, .15] } },
    wait(1.5), { do: 'press', code: 'KeyH', as: 'lets off', until: 'off', within: 5 },
  ],
});
const flat = (a: V, b: V): [V, V] => [between(a, b, .3), b];

export const TAKES: Take[] = [
  { name: 'glide', zone: 'driftwood', hero: 'spirit', acts: [
    HIGH, FOOT, wait(.25), { do: 'hold', codes: ['Space'], secs: .08 }, wait(.08), { do: 'hold', codes: ['Space'], secs: .5, keep: true },
    { do: 'hold', codes: ['Space'], secs: 2, as: 'glides', must: { speed: [6, 30], sink: [.5, 4], walks: ALWAYS }, same: { speed: NEAR, sink: [.1, .2] } },
  ] },
  { name: 'walk and jump', zone: 'driftwood', hero: 'spirit', acts: [
    BEACH, FOOT, REST, { do: 'hold', codes: ['KeyW'], secs: 2.4, as: 'walks', must: { ahead: [2, 15], walks: ALWAYS }, same: { pace: NEAR } },
    REST, { do: 'hold', codes: ['Space'], secs: .9, as: 'jumps', must: { high: [.6, 4], down: [-1.5, 1.5] }, same: { high: [.1, .1] } },
  ] },
  { name: 'swim and dive', zone: 'driftwood', hero: 'spirit', acts: [
    WATER, FOOT, wait(2.2), REST, { do: 'hold', codes: ['KeyW'], secs: 1.2, as: 'swims', must: { ahead: [2, 15], swing: [0, .8] }, same: { speed: NEAR } },
    { do: 'hold', codes: ['KeyQ'], secs: 1.6, as: 'dives', must: { down: [1, 6] }, same: { sink: [.1, .2] } },
    { do: 'hold', codes: ['Space'], secs: 2, as: 'comes up', must: { high: [1, 7] }, same: { high: [.1, .3] } },
  ] },
  { name: 'ladder', zone: 'brasscap', hero: 'spirit', ladder: { foot: [-164.01, -31.5, 23], high: 5.5, off: [1, 0] }, acts: [
    { do: 'go', eye: [-164.01 + 1.3, -31.5 + EYES + .3, 23], yaw: Math.PI / 2 }, FOOT, wait(1.5),
    { do: 'hold', codes: ['KeyW'], secs: 9, until: 'top', as: 'climbs up', must: { high: [4.8, 7], secs: [.5, 6] }, same: { secs: [.1, .2] } },
    wait(2), { do: 'hold', codes: [], secs: .6, as: 'stands on top', must: { walks: ALWAYS, ahead: [0, .2], swing: [0, .1] } },
    { do: 'hold', codes: ['KeyS'], secs: 9, until: 'foot', as: 'climbs down', must: { down: [4.7, 7], secs: [.5, 6] }, same: { secs: [.1, .2] } },
  ] },
  { name: 'lift', zone: 'cratefall', hero: 'spirit', acts: [
    { do: 'lift', at: [-78.9, 7.69, 99.6], period: 7.5, phase: 3.438, rounds: 2, as: 'round', must: { ahead: [0, .6], down: [-.6, .6], swing: [1, 60], walks: ALWAYS, back: NEVER }, same: { swing: [.1, .2] } },
  ] },
  { name: 'board', zone: 'driftwood', hero: 'spirit', acts: [
    LAND, FOOT, REST, { do: 'press', code: 'KeyB', as: 'comes', until: 'board', within: 10 }, wait(1.5),
    { do: 'hold', codes: ['KeyW'], secs: 3, as: 'goes', must: { ahead: [6, 120], rides: ALWAYS, horse: NEVER, back: NEVER }, same: { speed: NEAR } },
    wait(1.5), { do: 'press', code: 'KeyB', as: 'lets off', until: 'off', within: 5 },
  ] },
  // Off the feet between two of them: release 44 has three bodies at once, the spirit's among them. With somebody of a third kind near, whoever
  // stands gets a new one only when that somebody is gone (`among others` below shows it).
  ...[HEROES.slice(0, 5), HEROES.slice(5)].map((who, i): Take => ({ name: `heroes ${i + 1}`, zone: 'driftwood', hero: 'spirit', acts: [BEACH, FOOT, REST, ...who.map((name): Act => ({ do: 'hero', name, flies: true }))] })),
  // On foot, with the computer's players round one. Right from the commit on that keeps a seat free for the new one.
  { name: 'among others', zone: 'driftwood', hero: 'spirit', acts: [LAND, FOOT, wait(12), ...['courier', 'castaway', 'hunter'].map((name): Act => ({ do: 'hero', name, watch: true, within: 6 }))] },
  // The same with somebody of a third kind in the picture for long. They may be a spirit for a moment, once, and then are themselves again.
  { name: 'a neighbour', zone: 'driftwood', hero: 'spirit', acts: [BEACH, FOOT, wait(14), ...['courier', 'castaway', 'hunter', 'courier'].map((name): Act => ({ do: 'hero', name, watch: true, within: 6 }))] },
  // Whoever is whoever the zone makes of them, across its border on foot. On the road between two zones that is the spirit.
  ...([['signal-dunes', [285, 6, 0], [200, 6, 0]], ['pine-hollow', [0, 6, 285], [0, 6, 200]]] as [string, V, V][]).map(([zone, from, to]): Take => ({
    name: `into ${zone}`, zone, hero: 'auto', acts: [
      { do: 'go', eye: from, yaw: yawTo(from, to), pitch: -.05 }, FOOT, wait(10), { do: 'hold', codes: [], secs: .5, as: 'before' },
      { do: 'hold', codes: ['KeyW', 'ShiftLeft'], secs: 5, as: 'runs in', must: { ahead: [20, 70], walks: ALWAYS } },
      ...[1, 5, 10].flatMap((s): Act[] => [wait(s === 1 ? .5 : 3.5), { do: 'hold', codes: [], secs: 1, as: `${s} s later` }]),
    ],
  })),
  { name: 'elk', zone: 'pine-hollow', hero: 'rook', acts: [
    { do: 'go', eye: [-4.37, 3.9, 195.5], yaw: Math.PI, pitch: -.05 }, FOOT, wait(1.5), { do: 'press', code: 'KeyH', as: 'comes', until: 'horse', within: 20 }, wait(2.5),
    { do: 'hold', codes: ['KeyW'], secs: 4, as: 'trots', must: { ahead: [6, 90], horse: ALWAYS }, same: { speed: NEAR } },
    { do: 'hold', codes: ['KeyW', 'ShiftLeft'], secs: 5, as: 'gallops', must: { ahead: [20, 200], horse: ALWAYS }, same: { speed: NEAR } },
    { do: 'hold', codes: ['KeyW', 'KeyA'], secs: 3, as: 'turns', must: { ahead: [2, 90], turned: [.2, 6] }, same: { turned: [.1, .15] } },
    { do: 'look', right: 420, down: 0 }, { do: 'hold', codes: ['KeyW', 'ShiftLeft', 'Space'], secs: 2.5, as: 'jumps', must: { swing: [.5, 20] } },
    wait(1.5), { do: 'press', code: 'KeyH', as: 'lets off', until: 'off', within: 5 }, { do: 'hold', codes: [], secs: .5, as: 'stands again', must: { rides: NEVER, walks: ALWAYS, back: NEVER } },
  ] },
  mount('horse', 'village', ...flat([111, -1.906, -58], [92, -.836, -39]), EYES + .6),
  mount('camel', 'signal-dunes', ...flat([41, -11.305, 14], [60, -10.258, -5]), EYES + .6),
  mount('boar', 'mossgate', ...flat([42, 2.961, -111], [61, 2.094, -130]), EYES + .6),
  mount('sailboat', 'driftwood', [37, -2.602, 187], [18, -1.6, 205], 5),
  // A short push. A longer one (2.8 s) says nothing: the crate turns, slips past a shoulder, and from then on every hair's breadth counts.
  { name: 'crate', zone: 'brasscap', hero: 'rook', acts: [
    { do: 'crate', home: [62, -229.64, 208.9], sides: [.15, 1.15, .65, 1.65].map((k) => Math.PI * k), secs: 1.4, as: 'goes', must: { pushed: [.3, 30] }, same: { pushed: [.1, .15] } },
  ] },
];

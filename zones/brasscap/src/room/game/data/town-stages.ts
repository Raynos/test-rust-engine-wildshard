// The four stages the town, the Halt and Boot Hill go through as the story of The Count does, in one
// table: which quest brings a stage, and what stands where from which stage to which. Everything that
// changes reads it: the builders (world/places/street-stages.ts and its like, through `Dresser.staged`),
// the world that shows and hides what they built, the people, the doors, the shops.
//
// The stage is worked out from the quests and from nothing else, so a save from any day is right.
// Pure: no three.js, nothing of the world.

export type Stage = 1 | 2 | 3 | 4;

/** What each stage is called, and the quest whose hand-in brings it. */
export const STAGES: readonly { stage: Stage; name: string; after: string | null }[] = [
  { stage: 1, name: 'Held', after: null },
  { stage: 2, name: 'The bell is down', after: 'mq05' },
  { stage: 3, name: 'The line is ours', after: 'mq08' },
  { stage: 4, name: 'They come home', after: 'mq13' },
];

/** The stage a set of quests has brought. */
export function stageOf(quests: Readonly<Record<string, { state: string } | undefined>>): Stage {
  let at: Stage = 1;
  for (const { stage, after } of STAGES) if (after && quests[after]?.state === 'done') at = stage;
  return at;
}

/** Five places change, each by itself: one that is being looked at waits. */
export type StagePlace = 'street' | 'halt' | 'hill' | 'houses' | 'mission';

/**
 * The stage a place is due. The two strongholds know only whether the story has won them (2 and on) or not: the
 * Mission with the bell, as the town, and the Hanging Houses with a quest of their own.
 */
export function stageAt(place: StagePlace, quests: Parameters<typeof stageOf>[0]): Stage {
  const town = stageOf(quests);
  return place === 'houses' && quests.mq09?.state !== 'done' ? 1 : town;
}

/** Where each is, and how far off one must be for it to change unseen (metres; `y`: or so far over or under it). */
export const STAGE_PLACES: Readonly<Record<StagePlace, { x: number; z: number; y: number; far: number }>> = {
  street: { x: 228, z: 90, y: 250, far: 230 },
  halt: { x: 260, z: 208, y: 19, far: 190 },
  hill: { x: 140, z: 222, y: 250, far: 190 },
  houses: { x: 96, z: 305, y: 140, far: 190 },
  mission: { x: 100, z: 236, y: 300, far: 190 },
};
/** Seen across half the zone, on a cliff and on a butte: these wait until the eye is turned away as well. */
export const ALOFT: ReadonlySet<StagePlace> = new Set(['houses', 'mission']);
/** So far above or below a place, there is rock between. */
export const STOREYS = 90;

/** May `place` change while one stands at (x, y, z)? */
export function unseenFrom(place: StagePlace, x: number, y: number, z: number): boolean {
  const p = STAGE_PLACES[place];
  return Math.hypot(x - p.x, z - p.z) > p.far || (Math.abs(y - p.y) > STOREYS && place !== 'halt' && !ALOFT.has(place));
}

/** From which stage of a place to which something is there. */
export interface When {
  place: StagePlace;
  from: Stage;
  to: Stage;
}
export const during = (w: When, stage: Stage): boolean => stage >= w.from && stage <= w.to;

const span = (place: StagePlace) => <K extends string>(rows: Record<K, readonly [Stage, Stage]>): Record<K, When> =>
  Object.fromEntries(Object.entries<readonly [Stage, Stage]>(rows).map(([k, [from, to]]) => [k, { place, from, to }])) as Record<K, When>;

/** What stands when. A key is a thing somebody builds; what is always there is not in it. */
export const STANDS = {
  ...span('street')({
    // the fronts, as they are shut and as they are open again
    'hotel-shut': [1, 1],
    'hotel-open': [2, 4],
    'assay-shut': [1, 1],
    'assay-open': [2, 4],
    'bank-shut': [1, 2],
    'bank-open': [3, 4],
    'depot-shut': [1, 2],
    'depot-open': [3, 4],
    'doc-worn': [1, 1],
    'doc-fresh': [2, 4],
    'guns-half': [2, 2],
    'guns-fresh': [3, 4],
    // the three houses one can walk into that were held, as they are inside at each stage
    'hotel-1': [1, 1], 'hotel-2': [2, 2], 'hotel-3': [3, 3], 'hotel-4': [4, 4],
    'bank-1': [1, 1], 'bank-2': [2, 2], 'bank-3': [3, 3], 'bank-4': [4, 4],
    'assay-1': [1, 1], 'assay-2': [2, 2], 'assay-3': [3, 3], 'assay-4': [4, 4],
    // the five that were always open: what is laid over each as the town mends (old-rooms.ts)
    'rooms-1': [1, 1], 'rooms-2': [2, 2], 'rooms-3': [3, 3], 'rooms-4': [4, 4],
    'undertaker': [1, 3],
    'carpenter': [4, 4],
    // in the street itself
    'lamps-dark': [1, 1],
    'lamps-lit': [2, 4],
    'held': [1, 1],
    'mending': [2, 2],
    'line-flags': [3, 4],
    'line-cloth': [3, 3],
    'freight': [3, 4],
    'home': [4, 4],
    // the lots
    'lot-held': [1, 1],
    'lot-frame': [2, 2],
    'lot-house': [3, 4],
    'bakery': [4, 4],
    'bakery-lot': [3, 3],
    'school': [4, 4],
    'school-lot': [3, 3],
  }),
  ...span('halt')({
    'halt-lamps-dark': [1, 1],
    'halt-lamps-lit': [2, 4],
    'halt-held': [1, 1],
    'halt-signal-stop': [1, 2],
    'halt-signal-clear': [3, 4],
    'halt-roof-half': [2, 2],
    'halt-roof': [3, 4],
    'halt-camp': [2, 2],
    'halt-line': [3, 4],
    'halt-cloth': [3, 3],
    'halt-home': [4, 4],
  }),
  ...span('hill')({
    'hill-held': [1, 1],
    'hill-amos': [2, 4],
    'hill-hands': [2, 3],
    'hill-lamps': [3, 4],
    'hill-chapel-frame': [3, 3],
    'hill-chapel': [4, 4],
    'hill-crew': [4, 4],
  }),
  ...span('houses')({
    'houses-held': [1, 1],
    'houses-won': [2, 4],
  }),
  ...span('mission')({
    'mission-held': [1, 1],
    'mission-won': [2, 4],
  }),
} satisfies Record<string, When>;
export type StandKey = keyof typeof STANDS;

/**
 * The houses that can be walked into, of those that were held; one left out is what it was before it had a room: a
 * front, solid behind it, with nobody and nothing to use inside. 'old': the layers over the five old rooms (old-rooms.ts).
 */
export const WHOLE: Set<'hotel' | 'bank' | 'assay' | 'old'> = new Set(['hotel', 'bank', 'assay', 'old']);

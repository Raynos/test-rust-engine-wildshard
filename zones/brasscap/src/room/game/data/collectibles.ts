// Things to find: sets of secrets and collectibles from the high rim to the
// deepest mine. Each set has a count (its rows here), a reward for finding
// the lot, and a world object per row. Found ids go in SaveData.collected.
//
// y: mesa tops (and higher) omit it and stand on the highest ground; the
// canyon floor, benches and side canyons give it (the open-sky surface, read
// from the bake). `pending` rows wait for the world system named (the mines
// are being dug by others): they count toward their set but are not placed
// until that system exists. collectibles.test.ts vets every placed row
// against the baked ground.

/** A pay-out: money, XP (a fraction of a level, see questXp), items, a loot roll. */
export interface Reward {
  money?: number;
  /** Fraction of a level's XP at the player's level (rules/leveling questXp). */
  xp?: number;
  items?: { id: string; count: number }[];
  /** Loot table rolled at the player's level and burst out at their feet. */
  table?: string;
}

export type CollectKind = 'cap' | 'novel' | 'bone' | 'vista' | 'epitaph';

export interface CollectSet {
  id: string;
  name: string;
  kind: CollectKind;
  /** One of them, for the toast ("Brass Survey Cap 3 / 20"). */
  noun: string;
  desc: string;
  /** Pick-up reach (metres, horizontal); vistas are reached, not picked. */
  radius: number;
  /** Bag item handed over with each find (if it fits). */
  item?: string;
  /** XP per find (fraction of a level). */
  xpEach: number;
  reward: Reward;
}

export interface CollectSpot {
  id: string;
  set: string;
  x: number;
  z: number;
  y?: number;
  /** Facing (0 = +z). */
  yaw: number;
  /** Shown on pickup: a title, a place, an epitaph. */
  text: string;
  /** Not placed until game[pending] exists. */
  pending?: 'mines';
}

export const COLLECT_SETS: CollectSet[] = [
  {
    id: 'brass_cap',
    name: 'Brass Survey Caps',
    kind: 'cap',
    noun: 'Brass Survey Cap',
    desc: 'Twenty stamped benchmarks from the first survey of the mesa, from the high rim to the deepest mine.',
    radius: 1.7,
    item: 'brass_cap',
    xpEach: 0.03,
    reward: { money: 300, xp: 0.5, items: [{ id: 'saddlebag_cavalry', count: 1 }] },
  },
  {
    id: 'novel',
    name: 'Deadshot Dan',
    kind: 'novel',
    noun: 'Dime Novel',
    desc: 'Ten yellow-backed volumes of lies about a man nobody has met, left wherever folk sit and read.',
    radius: 1.7,
    item: 'dime_novel',
    xpEach: 0.02,
    reward: { money: 80, xp: 0.2, items: [{ id: 'hat_riverboat', count: 1 }] },
  },
  {
    id: 'bone',
    name: 'Old Bones',
    kind: 'bone',
    noun: 'Wyrm Fossil',
    desc: 'Stone ribs of wyrms older than the river, weathering out of the canyon. Jubal would pay to see them.',
    radius: 1.9,
    xpEach: 0.03,
    reward: { money: 150, xp: 0.3, table: 'chest_rich' },
  },
  {
    id: 'vista',
    name: 'Vistas',
    kind: 'vista',
    noun: 'Vista',
    desc: "Surveyor's tripods left on the best views in the zone. Stand at each and look.",
    radius: 4,
    xpEach: 0.05,
    reward: { money: 60, xp: 0.4, items: [{ id: 'saddlebag_tooled', count: 1 }] },
  },
  {
    id: 'epitaph',
    name: 'Boot Hill Epitaphs',
    kind: 'epitaph',
    noun: 'Epitaph',
    desc: 'Brass plates on the crosses ringing the Mission. Read them all; the dead like company.',
    radius: 2.2,
    xpEach: 0.01,
    reward: { money: 40, xp: 0.2, items: [{ id: 'charm_st_christopher', count: 1 }] },
  },
];

const S = 0;
const E = Math.PI / 2;
const W = -Math.PI / 2;
const N = Math.PI;

type Row = [x: number, z: number, y: number | undefined, yaw: number, text: string, pending?: 'mines'];

function rows(set: string, list: Row[]): CollectSpot[] {
  return list.map(([x, z, y, yaw, text, pending], i) => {
    const s: CollectSpot = { id: `${set}_${String(i + 1).padStart(2, '0')}`, set, x, z, yaw, text };
    if (y !== undefined) s.y = y;
    if (pending) s.pending = pending;
    return s;
  });
}

export const COLLECTIBLES: CollectSpot[] = [
  // ------------------------------------------------------------ brass survey caps (20)
  ...rows('brass_cap', [
    [240, 22, undefined, S, 'Stage Road'],
    [101.5, 55, undefined, E, 'Telegraph Hill'],
    [30, 70, 234, S, "Devil's Staircase"],
    [148, 140, undefined, N, 'Coach Bridge'],
    [425, 60, undefined, W, 'The Needles'],
    [355, 90, undefined, S, 'Longrope Rim'],
    [430, 335, undefined, N, 'The Sisters'],
    [160, 250, undefined, W, 'Boot Hill'],
    [50, 280, undefined, E, 'The Preacher'],
    [288.5, 444, undefined, N, 'Hollis Homestead'],
    [300, 486, undefined, S, 'The High Rim'],
    [289.5, 219.5, 17, W, 'Below the Halt'],
    [345, 305, 18.1, N, "Rosa's Crossing"],
    [130, 385, 18.1, E, 'Gate Rock Flats'],
    [195, 272, 123.2, S, 'Perdition'],
    [385, 372, 145.1, W, 'Rattlesnake Gulch'],
    [150, 60, 120, S, 'The Hollow', 'mines'],
    [300, 60, 60, W, 'The Pump House', 'mines'],
    [360, 440, 40, N, 'The Deep Workings', 'mines'],
    [390, 414, 6, E, 'The Mother Lode', 'mines'],
  ]),
  // ------------------------------------------------------------ dime novels (10)
  ...rows('novel', [
    [255, 84, undefined, W, 'Deadshot Dan, Terror of the Mesa'],
    [204, 93, undefined, E, 'Deadshot Dan and the Iron Horse'],
    [256, 14, undefined, S, 'Deadshot Dan Rides the Long Drop'],
    [272, 34, undefined, W, 'Deadshot Dan Among the Tin Men'],
    [150, 80, undefined, N, "Deadshot Dan's Last Dollar"],
    [440, 240, undefined, E, "Deadshot Dan and the Widow's Needle"],
    [306, 424, undefined, S, 'Deadshot Dan, Wyrm Hunter'],
    [186, 282, 122.4, W, 'Deadshot Dan and the Ghosts of Perdition'],
    [322, 298, 16.8, N, 'Deadshot Dan at Sundown'],
    [138, 220, undefined, E, 'Deadshot Dan Meets His Match'],
  ]),
  // ------------------------------------------------------------ wyrm fossils (10)
  ...rows('bone', [
    [371, 182, 17.8, S, 'A ring of stone vertebrae, each the size of a barrel'],
    [411, 175, 19.8, E, 'A fossil jaw, the teeth still sharp'],
    [470, 165, 18.1, W, 'Ribs like the frame of a church'],
    [300, 215, 16.9, N, 'A skull with an eye socket you could sit in'],
    [265, 255, 16.9, S, 'Scales pressed into the sandstone'],
    [300, 325, 16.9, E, 'A tail that winds into the rock'],
    [240, 355, 18.1, W, 'Fossil ribs half out of the river silt'],
    [173, 367, 18.2, N, 'A burrow turned to stone, still ringed'],
    [50, 425, 18.1, S, 'A fang as long as your arm'],
    [370, 345, 133.9, E, 'A wyrm curled round itself, asleep a million years'],
  ]),
  // ------------------------------------------------------------ vistas (8)
  ...rows('vista', [
    [266, 152, undefined, S, 'The Long Drop'],
    [125, 112, undefined, S, 'Staircase Rim'],
    [67.5, 278.5, undefined, S, 'Graveyard Rim'],
    [338, 105, undefined, S, 'Longrope Lookout'],
    [402, 305, undefined, W, 'Lazy K Rimrock'],
    [260, 408, undefined, N, 'Hollis Point'],
    [330, 476, undefined, N, 'Top of the High Rim'],
    [175, 285, 121.7, E, 'Perdition Ledge'],
  ]),
  // ------------------------------------------------------------ boot hill epitaphs (8)
  ...rows('epitaph', [
    [150, 236, undefined, W, 'Here lies Lester Moore. Four slugs from a forty-four. No Les, no more.'],
    [141, 204, undefined, W, "Jake Barnes. Called Ma Hobb's powder damp. It was not."],
    [109.5, 183, undefined, N, 'Here lies a horse thief. The horse is fine.'],
    [70, 180, undefined, N, 'Silas P. Grant. He drew second.'],
    [40, 205, undefined, E, 'Hattie Moss. She told them so.'],
    [36, 250, undefined, E, 'Unknown. He knew the way down. Not the way back up.'],
    [60, 285, undefined, N, 'Brother Ambrose. Rang the bell one time too many.'],
    [100, 174, undefined, N, 'The Tin Hand’s first recruit. The tin rusted. So did he.'],
  ]),
];

const SET_BY_ID = new Map(COLLECT_SETS.map((s) => [s.id, s]));
const SPOT_BY_ID = new Map(COLLECTIBLES.map((c) => [c.id, c]));

export function getCollectSet(id: string): CollectSet | undefined {
  return SET_BY_ID.get(id);
}

export function getCollectible(id: string): CollectSpot | undefined {
  return SPOT_BY_ID.get(id);
}

/** Every row of a set (its count is the length). */
export function collectiblesOf(setId: string): CollectSpot[] {
  return COLLECTIBLES.filter((c) => c.set === setId);
}

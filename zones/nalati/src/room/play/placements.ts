// Where things stand in the zone, as data: world pickups the quests count,
// vista viewpoints, eagle-markable balbals, NPC standing spots and the camp's
// archery butts. Pure data (no three.js); every spot is checked against the
// real baked Zone in tests/director.test.ts (bounds, water, slope, not inside
// a yurt).

// ------------------------------------------------------------ pickups

import { GATHER_SPOTS } from '../game/data/gathering.ts';

export interface Pickup {
  /** Unique id, passed to Logic as the 'world:pickup' id. */
  id: string;
  /** Pickup kind counted by quests: lamb, ribbon, petroglyph, cache, snow_lotus, feather; and wall, tune (5.9). */
  kind: string;
  x: number;
  z: number;
}

/** Which quest wants which kind (caches are open to everyone: they hold loot). */
export const PICKUP_QUEST: Record<string, string | undefined> = {
  lamb: 'sq_lambs',
  // V1's quests for these are folded into the finds (5.4a, quests-side.ts SIDE_FATES): open to everyone
  ribbon: undefined,
  petroglyph: undefined,
  // the cirque's lotus is anyone's since Flower of the Snow went into The Leopard and the Snow (8.6), whose flower is
  // on the crown of the Snow Crag
  snow_lotus: undefined,
  feather: undefined,
  cache: undefined,
  // order 5.9's two new kinds are open to everyone, as caches are
  wall: undefined,
  tune: undefined,
  // order 5.12a's herbs and berries, the healer's
  wormwood: undefined,
  thyme: undefined,
  buckthorn: undefined,
  currant: undefined,
};

export const PICKUP_TEXT: Record<string, { icon: 'hand' | 'pick' | 'eye'; text: string }> = {
  lamb: { icon: 'hand', text: 'Pick up the lost lamb' },
  ribbon: { icon: 'hand', text: 'Take the wish-ribbon' },
  petroglyph: { icon: 'hand', text: 'Copy the petroglyph' },
  cache: { icon: 'hand', text: 'Search the raider hoard' },
  snow_lotus: { icon: 'pick', text: 'Gather snow lotus' },
  feather: { icon: 'pick', text: 'Take the eagle feather' },
  wall: { icon: 'pick', text: 'Take it for your wall' },
  tune: { icon: 'eye', text: 'Listen to the tune' },
  wormwood: { icon: 'pick', text: 'Pick the wormwood' },
  thyme: { icon: 'pick', text: 'Pick the wild thyme' },
  buckthorn: { icon: 'pick', text: 'Strip the sea-buckthorn' },
  currant: { icon: 'pick', text: 'Pick the currants' },
};

const list = (kind: string, pts: Array<[number, number]>): Pickup[] =>
  pts.map(([x, z], i) => ({ id: `${kind}_${i + 1}`, kind, x, z }));

export const PICKUPS: Pickup[] = [
  // Marat's lambs: scattered round the valley floor by the dawn raid (need 5)
  ...list('lamb', [[-22, 122], [-44, 92], [12, 140], [64, 138], [90, 82], [-28, 70]]),
  // wish-ribbons blown downwind (south-east) of the ribbon pole (need 9)
  ...list('ribbon', [[44, 106], [50, 120], [62, 124], [76, 128], [86, 118], [94, 134], [58, 136], [104, 142], [72, 148], [112, 126]]),
  // petroglyph stones from the river to the crags (need 7)
  ...list('petroglyph', [[60, 150], [18, -12], [-22, -92], [-100, -118], [-109, -176], [-182, 58], [202, 20], [109, -95]]),
  // raider hoards in cairns and hollows all over the zone (need 12)
  ...list('cache', [
    [-200, 30], [-214, 128], [-90, 200], [30, 232], [200, 191], [230, 60], [224, -35],
    [199, -219], [120, -170], [40, -200], [-43, -143], [-200, -107], [-160, 140], [140, 40],
    [-139.7, -151.6], // behind the Veil of the Snow Maiden
  ]),
  // snow lotus round the cirque of the Lake of the Sleeping Sky, high in Snow Lotus Valley (need 6)
  ...list('snow_lotus', [[-133, -165], [-142, -168], [-160, -160], [-176, -161], [-199, -183], [-150, -200], [-130, -179], [-167, -205]]),
  // moulted flight feathers on the high rocks (need 5)
  ...list('feather', [[-96, -204], [-119, -189], [230, -82], [116, -87], [-226, -85], [-214, -155]]),
  // order 5.9's new kinds, placed where a ride along a road went longest with nothing to notice (tools/notice/roads.mjs):
  // things for the wall of your yurt, a few metres off the road in the grass (a bridle, a pot, a horn cup) ...
  ...list('wall', [[14, -40], [-18, -100], [-60, -9], [-170, 8], [70, 8], [170, 6], [-60, 80], [120, 60]]),
  // ... and tunes: a herder on a stone with a flute, at the far ends of the roads and up the climbs
  // order 5.12a: herbs and berries a few metres off the roads, picked from the saddle at a canter (data/gathering.ts)
  ...Object.entries(GATHER_SPOTS).flatMap(([kind, pts]) => list(kind, pts)),
  ...list('tune', [[10, -200], [-232, 6], [232, 8], [90, -90], [-104, -126], [199, -51], [172, -150]]),
];

// ------------------------------------------------------------ vistas

export interface Vista {
  /** The vista POI id ('poi:enter' for it is what sq_vistas counts). */
  poi: string;
  /** Standing spot (inside the POI radius, on dry walkable ground). */
  x: number;
  z: number;
}

export const VISTAS: Vista[] = [
  { poi: 'mound_crown', x: 168, z: 88 },
  { poi: 'sky_rim', x: 109, z: -81 },
  { poi: 'eagle_rock', x: 230, z: -78 },
  { poi: 'glacier_lake', x: -146, z: -166 }, // the POI centre is in the lake: a dry shelf on its rim
  { poi: 'ridge_cairn', x: -186, z: -78 },
];

// ------------------------------------------------------------ eagle marks

export interface EagleMark {
  id: string;
  /** The 'eagle:mark' tag ('waking_stones' for mq_eagle). */
  tag: string;
  x: number;
  z: number;
}

/** Balbals in the Field of Kings that have turned to face the Golden Mound (mq_eagle needs 3). */
export const MARKS: EagleMark[] = [
  { id: 'balbal_1', tag: 'waking_stones', x: 124, z: 74 },
  { id: 'balbal_2', tag: 'waking_stones', x: 146, z: 34 },
  { id: 'balbal_3', tag: 'waking_stones', x: 196, z: 62 },
  { id: 'balbal_4', tag: 'waking_stones', x: 202, z: 106 },
  { id: 'balbal_5', tag: 'waking_stones', x: 150, z: 120 },
];

// ------------------------------------------------------------ NPCs

export interface NpcSpot {
  npc: string;
  x: number;
  z: number;
  /** Idle facing (model yaw). */
  yaw: number;
}

const face = (x: number, z: number, tx: number, tz: number): number => Math.atan2(tx - x, tz - z);
const spot = (npc: string, x: number, z: number, tx: number, tz: number): NpcSpot => ({ npc, x, z, yaw: face(x, z, tx, tz) });

/** The camp's hub: buildings stand behind their POI, pushed away from here. */
export const CAMP_HUB = { x: 36, z: 96 };

/**
 * Where each NPC stands. The presentation puts each building's centre BEHIND
 * its npc POI (pushed away from the hub by radius + 1.8 m), so a keeper
 * stands within 1.5 m of the POI on the hub side, facing the hub. People
 * sharing a POI stand on an arc 2-3 m round it, >= 1.2 m apart, and keep 2 m
 * clear of the camp fire (38, 100) and the ribbon pole (34, 92).
 */
export const NPC_SPOTS: Record<string, NpcSpot> = Object.fromEntries([
  spot('elder', 45.26, 81.19, 36, 96), // Elder's Yurt (46, 80)
  spot('smith', 26.74, 110.81, 36, 96), // Tack & Blades (26, 112)
  spot('healer', 52.95, 111.07, 36, 96), // Healer's Yurt (54, 112)
  spot('hunter', 34.6, 96.3, 22, 96), // camp (36, 96), looking out at the shooting line and the butts
  spot('bard', 40.2, 98.6, 38, 100), // 2.5 m from the fire (38, 100), facing it
  spot('trader', 31.6, 91.0, 36, 96), // arc round the ribbon pole (34, 92)
  spot('child_aruzhan', 36.3, 90.9, 36, 96), // arc round the ribbon pole
  spot('shepherd', 67.64, 107.17, 36, 96), // arc round the corral (70, 108)
  spot('child_timur', 68.5, 110.0, 36, 96), // arc round the corral
  spot('kokpar_master', -72.8, 107.4, 36, 96), // kokpar field (-74, 108), facing the camp
  spot('race_steward', -10.3, 62, -9, 62), // Valley Sprint mark (-9, 62), facing the road
  spot('horsemaster', 149, -149, 148, -148), // yurt stands north-east of (150, -150): face south-west
  spot('eagle_hunter', -83, -107, -82, -106), // hut stands north-west of (-84, -108): face south-east
].map((s) => [s.npc, s]));

// ------------------------------------------------------------ fixed props

/** Where the camp fire burns (POI campfire). */
export const CAMPFIRE = { x: 38, z: 100 };
/**
 * The camp's mares on their tether line, milked once a day (order 5.12a): 10 m north-east of the corral at the river,
 * and as near the corral wherever the camp stands (order 6.4, site.ts onSite; flat at all three sites).
 */
export const MARE_LINE = { x: 78, z: 102, anchor: 'corral' };
/** The bounty board (POI bounty_board). */
export const BOARD = { x: 20, z: 90, yaw: face(20, 90, 36, 96) };
/** The ribbon pole (POI ribbon_pole). */
export const RIBBON_POLE = { x: 34, z: 92 };

/** Where the archer stands to shoot at the butts (west edge of camp). */
export const SHOOTING_LINE = { x: 22, z: 96 };

/** Three straw butts on the open strip west of camp, ~14 m from the shooting line, facing it. */
export const BUTTS: Array<{ x: number; z: number; yaw: number; r: number }> = [
  [8.2, 93.8], [8.8, 90.6], [10.0, 87.4],
].map(([x, z]) => ({ x, z, yaw: face(x, z, SHOOTING_LINE.x, SHOOTING_LINE.z), r: 0.6 }));
/** Height of the butt centre above the ground. */
export const BUTT_Y = 1.1;

/**
 * The long lane on the valley floor (order 4.5, chapter 4's third beat): 150 m of open, level grass from near
 * the Crossroads Cairn, north-north-east, no tree within 18 m and no water. Marks stand 9 m to its left, every
 * 14 m over its first 84 m (clear of the camp and the corral's drive beyond), facing the lane, to be shot at the gallop.
 */
export const LANE = { x: 10, z: -20, yaw: Math.PI / 8, length: 150 };
export const LANE_MARKS: Array<{ x: number; z: number; yaw: number; r: number }> = [0, 14, 28, 42, 56, 70, 84].map((s) => {
  const ux = Math.sin(LANE.yaw);
  const uz = Math.cos(LANE.yaw);
  const x = LANE.x + ux * s - uz * 9;
  const z = LANE.z + uz * s + ux * 9;
  return { x, z, yaw: face(x, z, x + uz * 9, z - ux * 9), r: 0.8 };
});

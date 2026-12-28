// Named places. Quests, the map, the compass and fast travel all refer to
// places by id; only this file knows where they are.
//
// y is the ground height where it is fixed by design (interiors, ledges);
// when omitted the runtime drops the point onto the terrain.

export type PoiKind =
  | 'town'
  | 'trailhead'
  | 'shop'
  | 'landmark'
  | 'camp'
  | 'dungeon'
  | 'mine'
  | 'vista'
  | 'ride'
  | 'activity'
  | 'travel'; // fast-travel hitching post

export interface Poi {
  id: string;
  name: string;
  kind: PoiKind;
  region: string;
  x: number;
  z: number;
  y?: number;
  /** Shown on the map from the start (else when discovered). */
  known?: boolean;
  /** A hitching post: fast travel once discovered. */
  travel?: boolean;
  /** Which way a traveller set down here faces (radians, 0 = south), where the first look matters. */
  yaw?: number;
}

export const POIS: Poi[] = [
  // ---- North Mesa
  // (a new game opens here: he faces down the stage road, the tank and Main Street ahead of him)
  { id: 'north_trailhead', name: 'North Trailhead', kind: 'trailhead', region: 'stage_road', x: 250, z: 8, known: true, yaw: -0.37 },
  { id: 'brasscap', name: 'Brasscap', kind: 'town', region: 'brasscap', x: 228, z: 84, known: true, travel: true },
  { id: 'sheriff_office', name: "Sheriff's Office", kind: 'shop', region: 'brasscap', x: 214, z: 62 },
  { id: 'bounty_board', name: 'Bounty Board', kind: 'shop', region: 'brasscap', x: 219, z: 66 },
  { id: 'saloon', name: 'The Brass Bell Saloon', kind: 'shop', region: 'brasscap', x: 242, z: 74 },
  { id: 'gunsmith', name: "Fitch's Guns", kind: 'shop', region: 'brasscap', x: 212, z: 86 },
  { id: 'general_store', name: 'Quint Mercantile', kind: 'shop', region: 'brasscap', x: 242, z: 98 },
  { id: 'stable', name: 'Reed Livery', kind: 'shop', region: 'brasscap', x: 200, z: 106 },
  { id: 'telegraph_office', name: 'Telegraph Office', kind: 'shop', region: 'brasscap', x: 246, z: 52 },
  { id: 'doc_office', name: "Doc Halloran's", kind: 'shop', region: 'brasscap', x: 210, z: 108 },
  { id: 'gallery', name: 'Shooting Gallery', kind: 'activity', region: 'brasscap', x: 186, z: 66 },
  { id: 'depot', name: 'Brasscap Depot', kind: 'landmark', region: 'brasscap', x: 236, z: 126 },
  { id: 'cliff_lift_top', name: 'The Long Drop', kind: 'ride', region: 'brasscap', x: 250, z: 150 },
  { id: 'consolidated_head', name: 'Consolidated No. 1 Shaft', kind: 'mine', region: 'brasscap', x: 186, z: 96 },
  { id: 'pruitt_homestead', name: 'Pruitt Homestead', kind: 'landmark', region: 'telegraph_hill', x: 142, z: 72 },
  { id: 'telegraph_hill', name: 'Telegraph Hill', kind: 'vista', region: 'telegraph_hill', x: 78, z: 32 },
  { id: 'needles', name: 'The Needles', kind: 'landmark', region: 'needles', x: 440, z: 44, travel: true },
  { id: 'longrope_north', name: 'The Longrope', kind: 'landmark', region: 'needles', x: 374, z: 75 },
  { id: 'draw_bridge', name: 'Coach Bridge', kind: 'landmark', region: 'draw', x: 138, z: 132 },
  { id: 'draw_head', name: "Devil's Staircase", kind: 'landmark', region: 'draw', x: 20, z: 52 },
  // ---- East Mesa
  { id: 'east_trailhead', name: 'East Trailhead', kind: 'trailhead', region: 'lazy_k', x: 492, z: 250, known: true },
  { id: 'lazy_k', name: 'The Lazy K', kind: 'landmark', region: 'lazy_k', x: 430, z: 250, travel: true },
  { id: 'race_start', name: 'Rim Race', kind: 'activity', region: 'lazy_k', x: 412, z: 262 },
  { id: 'anvil_butte', name: 'Anvil Butte', kind: 'vista', region: 'lazy_k', x: 466, z: 296 },
  { id: 'sisters', name: 'The Sisters', kind: 'landmark', region: 'lazy_k', x: 438, z: 352 },
  // ---- West Mesa
  { id: 'west_trailhead', name: 'West Trailhead', kind: 'trailhead', region: 'boot_hill', x: 8, z: 250, known: true },
  { id: 'boot_hill', name: 'Boot Hill', kind: 'landmark', region: 'boot_hill', x: 146, z: 232, travel: true },
  { id: 'mission_gate', name: 'Mission Gate', kind: 'dungeon', region: 'mission', x: 128, z: 238 },
  { id: 'mission', name: 'Mission of the Brass Bell', kind: 'dungeon', region: 'mission', x: 92, z: 236, y: 336 },
  { id: 'preacher', name: 'The Preacher', kind: 'landmark', region: 'boot_hill', x: 30, z: 296 },
  { id: 'houses_rim', name: 'The Hanging Houses', kind: 'dungeon', region: 'hanging_houses', x: 96, z: 276 },
  // ---- South Mesa
  { id: 'south_trailhead', name: 'South Trailhead', kind: 'trailhead', region: 'high_rim', x: 216, z: 494, known: true },
  { id: 'hollis_homestead', name: 'Hollis Homestead', kind: 'landmark', region: 'high_rim', x: 300, z: 432, travel: true },
  { id: 'high_rim', name: 'The High Rim', kind: 'vista', region: 'high_rim', x: 400, z: 478, y: 372 },
  { id: 'sentinels', name: 'The Sentinels', kind: 'landmark', region: 'high_rim', x: 468, z: 482 },
  { id: 'gulch_bridge', name: 'Gulch Bridge', kind: 'landmark', region: 'gulch', x: 394, z: 380 },
  // ---- The canyon
  { id: 'brasscap_halt', name: 'Brasscap Halt', kind: 'landmark', region: 'sorrow', x: 264, z: 206, y: 19, travel: true },
  { id: 'perdition', name: 'Perdition', kind: 'landmark', region: 'perdition', x: 196, z: 278, y: 123, travel: true },
  { id: 'gallows', name: 'Perdition Gallows', kind: 'landmark', region: 'perdition', x: 178, z: 279, y: 123 },
  { id: 'rosa_camp', name: "Rosa's Camp", kind: 'camp', region: 'sorrow', x: 330, z: 292, y: 19, travel: true },
  { id: 'tin_camp_east', name: 'Tin Camp: The Narrows', kind: 'camp', region: 'sorrow', x: 392, z: 186, y: 19 },
  { id: 'tin_camp_basin', name: 'Tin Camp: Widow\'s Bend', kind: 'camp', region: 'sorrow', x: 262, z: 262, y: 19 },
  { id: 'tin_camp_west', name: 'Tin Camp: Gate Rock', kind: 'camp', region: 'sorrow', x: 148, z: 364, y: 19 },
  // (on the flat between the Needle and the line, where the train is still slow from the Halt: quest 8 boards it here)
  { id: 'widow', name: "The Widow's Needle", kind: 'landmark', region: 'sorrow', x: 256, z: 247, y: 17.2 },
  { id: 'east_portal', name: 'East Portal', kind: 'landmark', region: 'sorrow', x: 447, z: 191, y: 20 },
  { id: 'west_portal', name: 'West Portal', kind: 'landmark', region: 'sorrow', x: 97, z: 396, y: 20 },
  { id: 'houses_river', name: 'Hanging Houses Landing', kind: 'dungeon', region: 'hanging_houses', x: 84, z: 338, y: 18.2 },
  { id: 'gulch_mouth', name: 'Rattlesnake Gulch', kind: 'landmark', region: 'gulch', x: 356, z: 332, y: 123 },
  { id: 'draw_mouth', name: 'Stagecoach Draw', kind: 'landmark', region: 'draw', x: 212, z: 211, y: 134 },
  // ---- Inside the mesas
  { id: 'hollow', name: 'The Hollow', kind: 'mine', region: 'hollow', x: 150, z: 60, y: 120 },
  { id: 'candlewick', name: 'Candlewick', kind: 'camp', region: 'hollow', x: 132, z: 52, y: 120, travel: true },
  { id: 'pump_house', name: 'The Pump House', kind: 'mine', region: 'consolidated', x: 300, z: 60, y: 60 },
  { id: 'sump', name: 'The Sump', kind: 'mine', region: 'hollow', x: 162, z: 76, y: 10.4 },
  { id: 'underhalt', name: 'Underhalt', kind: 'mine', region: 'underhalt', x: 330, z: 470, y: 20, travel: true },
  { id: 'deep_workings', name: 'The Deep Workings', kind: 'mine', region: 'deep_workings', x: 366, z: 434, y: 160 },
  { id: 'mother_lode', name: 'The Mother Lode', kind: 'dungeon', region: 'mother_lode', x: 394, z: 422, y: 6 },
];

const byId = new Map(POIS.map((p) => [p.id, p]));
export function poi(id: string): Poi {
  const p = byId.get(id);
  if (!p) throw new Error(`unknown poi ${id}`);
  return p;
}

/**
 * Places that are a summit nobody can climb, and the shelf under each from which it is seen: the map's path ends here,
 * and whoever stands here has found it. (The High Rim and the Sentinels could not be found at all.)
 */
export const LOOKOUTS: Record<string, { x: number; y: number; z: number }> = {
  needles: { x: 436, y: 251.94, z: 49 },
  anvil_butte: { x: 458, y: 258.56, z: 308 },
  sisters: { x: 421, y: 254.81, z: 370 },
  preacher: { x: 31, y: 267.13, z: 309 },
  high_rim: { x: 393, y: 252.19, z: 432 },
  sentinels: { x: 489, y: 260.31, z: 440 },
};

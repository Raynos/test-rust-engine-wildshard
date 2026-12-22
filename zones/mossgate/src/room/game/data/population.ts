// Who and what lives on the land above: enemy camps, elites, chests,
// collectibles, the folk out in the hills, places of interest, lookouts and
// the nine surface courses. Pure data: no three.js, no rendering.
//
// Map: x east, z south (north is -z), y up. Every point here is checked by
// population.test.ts against the baked surface (zone, slope, water, fires,
// roads, the Hollow's 62 m of peace and the spacing rules), so if the land
// changes, the tests say which placements need to move.
//
// The seven under-hill zones (and Old Hush, Moonmother, Nettle and the four
// under-hill courses) are placed elsewhere.
import type { CollectibleId, CourseId, NpcId, PoiId, ZoneId } from '../../data/roster.ts';
import type { Camp, EliteSpot } from '../../../cuts/types.ts';

// ------------------------------------------------------------------ camps
// ~10 camps per combat zone, packs of 3–6 (pairs and threes for the heavy
// cobbles), levels spread over the zone's band and rising with distance from
// the Hollow. Rares sit alone, at the top of their band, somewhere worth
// finding, and come back slowly.
const camp = (id: string, zone: ZoneId, kind: Camp['kind'], x: number, z: number, radius: number, count: number, level: number, respawn: number): Camp =>
  ({ id, zone, kind, x, z, radius, count, level, respawn });

export const CAMPS: Camp[] = [
  // ---- Dewfall Meadow (1–3): mossling packs in the long grass, burrbacks rolling down the lanes
  // starter camps keep a clear gap, so a first fight never wakes a second camp (combat/camps.ts)
  camp('meadow_mossling_1', 'meadow', 'mossling', 60, 48, 9, 4, 1, 45),
  camp('meadow_mossling_2', 'meadow', 'mossling', -33, 75, 9, 4, 1, 45),
  camp('meadow_mossling_3', 'meadow', 'mossling', -81, -24, 9, 5, 1, 60),
  camp('meadow_burrback_1', 'meadow', 'burrback', -16, -86, 8, 3, 1, 45),
  camp('meadow_burrback_2', 'meadow', 'burrback', 18, -99, 8, 4, 2, 60),
  camp('meadow_burrback_3', 'meadow', 'burrback', 60, -84, 8, 4, 2, 60),
  camp('meadow_burrback_4', 'meadow', 'burrback', 77, 82, 8, 4, 2, 60),
  camp('meadow_mossling_4', 'meadow', 'mossling', 120, -24, 9, 5, 3, 90),
  camp('meadow_burrback_5', 'meadow', 'burrback', 39, 128, 8, 3, 3, 75),
  camp('meadow_mossling_5', 'meadow', 'mossling', 168, 18, 9, 6, 3, 90),
  camp('meadow_rare_mossling_1', 'meadow', 'mossling', 42, -124, 5, 1, 3, 240), // Goldcap, in the longest grass under the High Pass
  camp('meadow_rare_mossling_2', 'meadow', 'mossling', 154, -15, 5, 1, 3, 240), // Goldcap, by the old hedge at the quarry fence
  camp('meadow_rare_burrback_1', 'meadow', 'burrback', 71, 137, 5, 1, 3, 240), // Silverquill, on the bank below the ford
  // ---- The Oldoak Thicket (4–6): snuffers near the braziers, thornhounds in the brambles
  camp('thicket_snuffer_1', 'thicket', 'snuffer', -93, 51, 9, 4, 4, 45),
  camp('thicket_snuffer_2', 'thicket', 'snuffer', -93, 84, 9, 4, 4, 45),
  camp('thicket_snuffer_3', 'thicket', 'snuffer', -126, 0, 9, 4, 4, 45),
  camp('thicket_snuffer_4', 'thicket', 'snuffer', -135, -30, 9, 4, 5, 60),
  camp('thicket_thornhound_1', 'thicket', 'thornhound', -150, 48, 9, 4, 5, 60),
  camp('thicket_thornhound_2', 'thicket', 'thornhound', -174, 15, 9, 3, 5, 60),
  camp('thicket_snuffer_5', 'thicket', 'snuffer', -204, -12, 9, 5, 6, 90),
  camp('thicket_thornhound_3', 'thicket', 'thornhound', -204, 21, 9, 3, 6, 75),
  camp('thicket_thornhound_4', 'thicket', 'thornhound', -225, -42, 9, 3, 6, 75),
  camp('thicket_rare_snuffer_1', 'thicket', 'snuffer', -210, -70, 5, 1, 6, 270), // Brass Snuffer, at the end of the far bramble path
  camp('thicket_rare_thornhound_1', 'thicket', 'thornhound', -104, 112, 5, 1, 6, 270), // Rosethorn, in the roses by the Toadstool Dell
  // ---- Sedgemere Bog (7–9): bogtoads at the water's edge, wisps over the hummocks
  // four toads a camp, not five: five at the hero's own level killed a level 8 playtester (camps.test.ts)
  camp('bog_bogtoad_1', 'bog', 'bogtoad', 147, 99, 7, 4, 7, 60),
  camp('bog_bogtoad_2', 'bog', 'bogtoad', 114, 171, 7, 4, 7, 45),
  camp('bog_wisp_1', 'bog', 'wisp', 213, 48, 6, 3, 7, 45),
  camp('bog_wisp_5', 'bog', 'wisp', 166, 61, 6, 3, 7, 45), // the first lights you see from the meadow lane
  camp('bog_bogtoad_3', 'bog', 'bogtoad', 102, 201, 7, 4, 8, 60),
  camp('bog_bogtoad_4', 'bog', 'bogtoad', 216, 108, 7, 4, 8, 75),
  camp('bog_wisp_2', 'bog', 'wisp', 198, 168, 6, 3, 8, 60),
  camp('bog_wisp_3', 'bog', 'wisp', 154, 212, 6, 4, 9, 75),
  // (on the tor's east shoulder, below the Tor path's turn)
  camp('bog_wisp_4', 'bog', 'wisp', 231, 199, 6, 3, 9, 75),
  camp('bog_rare_bogtoad_1', 'bog', 'bogtoad', 178, 100, 5, 1, 9, 300), // Jewelback, on the north pools
  camp('bog_rare_wisp_1', 'bog', 'wisp', 224, 152, 5, 1, 9, 300), // Blue Jenny, deep in the east reeds
  // ---- Giant's Quarry (10–12): cobbles on the pit floor and the approaches, pelters up on the rims
  camp('quarry_cobble_1', 'quarry', 'cobble', 75, -141, 7, 3, 10, 45),
  camp('quarry_cobble_2', 'quarry', 'cobble', 150, -63, 7, 2, 10, 45),
  camp('quarry_cobble_3', 'quarry', 'cobble', 108, -126, 6, 2, 10, 45),
  camp('quarry_cobble_4', 'quarry', 'cobble', 174, -39, 7, 3, 10, 45),
  camp('quarry_cobble_5', 'quarry', 'cobble', 156, -114, 6, 3, 11, 60),
  camp('quarry_pelter_1', 'quarry', 'pelter', 66, -183, 8, 4, 11, 60),
  camp('quarry_cobble_6', 'quarry', 'cobble', 135, -150, 6, 3, 11, 60),
  camp('quarry_cobble_7', 'quarry', 'cobble', 213, -36, 7, 2, 11, 60),
  camp('quarry_pelter_2', 'quarry', 'pelter', 204, -75, 8, 4, 12, 75),
  camp('quarry_pelter_3', 'quarry', 'pelter', 123, -219, 8, 4, 12, 75),
  camp('quarry_pelter_4', 'quarry', 'pelter', 162, -225, 8, 4, 12, 75),
  camp('quarry_pelter_5', 'quarry', 'pelter', 225, -222, 8, 4, 12, 75),
  camp('quarry_rare_cobble_1', 'quarry', 'cobble', 190, -126, 5, 1, 12, 330), // Geode Cobble, in the far corner of the pit floor (off the ramp road's bank)
  camp('quarry_rare_pelter_1', 'quarry', 'pelter', 222, -150, 5, 1, 12, 330), // Sure-shot Pelter, on the high east bench
  // ---- Beacon Ridge (13–15): tor rams on the shoulders, gale crows on the crags
  camp('ridge_torram_1', 'ridge', 'torram', -90, -72, 8, 3, 13, 45),
  camp('ridge_torram_2', 'ridge', 'torram', -30, -141, 8, 3, 13, 45),
  camp('ridge_galecrow_1', 'ridge', 'galecrow', -129, -90, 7, 4, 13, 45),
  camp('ridge_torram_3', 'ridge', 'torram', 39, -168, 8, 3, 13, 45),
  camp('ridge_galecrow_2', 'ridge', 'galecrow', -12, -186, 7, 3, 14, 60),
  camp('ridge_torram_6', 'ridge', 'torram', -98, -176, 7, 3, 14, 60), // the Tarn's rams, for Old Ashby's quest
  camp('ridge_torram_4', 'ridge', 'torram', 33, -210, 8, 3, 14, 60),
  camp('ridge_galecrow_3', 'ridge', 'galecrow', -87, -207, 7, 4, 14, 60),
  camp('ridge_torram_5', 'ridge', 'torram', -192, -120, 8, 3, 15, 75),
  camp('ridge_galecrow_4', 'ridge', 'galecrow', -180, -183, 7, 3, 15, 75),
  camp('ridge_galecrow_5', 'ridge', 'galecrow', -222, -222, 7, 4, 15, 75),
  camp('ridge_rare_galecrow_1', 'ridge', 'galecrow', -226, -150, 5, 1, 15, 360), // Whitewing, on the western crags
  camp('ridge_rare_torram_1', 'ridge', 'torram', -140, -118, 5, 1, 15, 360), // Old Goldhorn, on the shoulder above the Tarn
  // ---- The Barrow Downs (16–18): stone wardens by the standing stones, bogles round the Great Barrow
  camp('downs_stonewarden_1', 'downs', 'stonewarden', -72, 186, 8, 3, 16, 45),
  camp('downs_stonewarden_2', 'downs', 'stonewarden', -180, 90, 8, 3, 16, 45),
  camp('downs_bogle_1', 'downs', 'bogle', -168, 141, 9, 4, 16, 45),
  camp('downs_stonewarden_3', 'downs', 'stonewarden', -210, 66, 8, 3, 16, 45),
  camp('downs_stonewarden_4', 'downs', 'stonewarden', -66, 222, 8, 3, 17, 60),
  camp('downs_bogle_2', 'downs', 'bogle', -156, 180, 9, 4, 17, 60),
  camp('downs_bogle_3', 'downs', 'bogle', -210, 120, 9, 4, 17, 60),
  camp('downs_bogle_4', 'downs', 'bogle', -120, 225, 9, 4, 18, 75),
  camp('downs_stonewarden_5', 'downs', 'stonewarden', -216, 168, 8, 3, 18, 75),
  camp('downs_bogle_5', 'downs', 'bogle', -186, 225, 9, 4, 18, 75),
  camp('downs_rare_bogle_1', 'downs', 'bogle', -160, 210, 5, 1, 18, 420), // Pale Thane, behind the Great Barrow
  camp('downs_rare_stonewarden_1', 'downs', 'stonewarden', -128, 196, 5, 1, 18, 420), // Menhir Lord, among the lone stones
];

// ------------------------------------------------------------------ elites
// Gate elites stand on the road where their band's country gives onto the
// next one. Roaming elites hold memorable places. Bosses wait, scripted, at
// their dungeon doors and the Thornring.
export const ELITE_SPOTS: EliteSpot[] = [
  // band gates
  { elite: 'burrbeard', x: -66, z: 14, respawn: 600 }, // meadow→thicket: on the west road, the last of the meadow before the Thicket Edge
  { elite: 'brindle', x: -62, z: 97, respawn: 600 }, // thicket→bog: on the downs track where it leaves the thicket for the meadow lane, the ford and the bog
  // bog→quarry: squatting where the meadow lane fords the bog's open water, well past the meadow's ford and its brazier
  { elite: 'gulper', x: 150, z: 152, respawn: 600 },
  { elite: 'rubblejack', x: 167, z: -131, respawn: 600 }, // quarry→ridge: on the Giant's Boots (where the main quest sends you), the way up to the Crown
  { elite: 'bellwether', x: 14, z: -163, respawn: 600 }, // ridge→downs: holding the north road below the High Pass
  // roaming, at memorable places
  { elite: 'snipwick', x: -180, z: -38, respawn: 600 }, // in the Great Oak's clearing
  { elite: 'jennygreen', x: 187, z: 115, respawn: 600 }, // out among the open pools of the north bog, away from the lane
  { elite: 'crackshot', x: 96, z: -176, respawn: 600 }, // on the quarry's west rim, in pebble range of the road
  { elite: 'stormcaller', x: -96, z: -132, respawn: 600 }, // on the shoulder above Hob's Crag
  { elite: 'longman', x: -140, z: 220, respawn: 600 }, // striding the open downs east of the Great Barrow, clear of its door and the hill
  // scripted: dungeon doors and the arena
  { elite: 'grindle', x: 154, z: 190, respawn: 0, scripted: true }, // the Sinkhole, door to the Sunken Mill
  { elite: 'foreman', x: 172, z: -152, respawn: 0, scripted: true }, // the Giant's Boots, door into the Unfinished Giant
  { elite: 'sleeperking', x: -190, z: 176, respawn: 0, scripted: true }, // the Great Barrow's door
  { elite: 'thornqueen', x: -108, z: 166, respawn: 0, scripted: true }, // inside the Thornring, south of the heart
];

// ------------------------------------------------------------------ chests
export interface ChestSpot {
  id: string; zone: ZoneId; x: number; z: number; tier: 'coffer' | 'barrow'; yaw: number; hint: string;
  /** words scratched on the lid, read when you open it: a pointer on to somewhere near */
  note?: string;
}

export const CHESTS: ChestSpot[] = [
  { id: 'chest_meadow_archery_hill', zone: 'meadow', x: 98, z: -70, tier: 'coffer', yaw: -0.95, hint: 'Behind the top straw butt on the Archery Green hill.' },
  { id: 'chest_meadow_stile', zone: 'meadow', x: 48, z: 92, tier: 'coffer', yaw: -2.66, hint: 'In the hedge bottom past the stile, where the lane bends.' },
  { id: 'chest_meadow_weir', zone: 'meadow', x: 106, z: 86, tier: 'coffer', yaw: -2.25, hint: 'On the bank above the weir pool, under the alders.', note: 'Scratched on the lid: “Barrels at the mill flag. Up the path to the signpost, left, and over the sluice planks.”' },
  { id: 'chest_meadow_crag_foot', zone: 'meadow', x: -40, z: -66, tier: 'coffer', yaw: 0.54, hint: 'Tucked behind a boulder at the foot of the ridge, below Hob’s Crag.' },
  { id: 'chest_meadow_quarry_hedge', zone: 'meadow', x: 145, z: -33, tier: 'coffer', yaw: -1.35, hint: 'At the dead end of the old hedge line by the quarry fence, where the Goldcap sits.' },
  { id: 'chest_meadow_boar_bend', zone: 'meadow', x: 44, z: 160, tier: 'coffer', yaw: -2.87, hint: 'In the hay ricks inside the Boar Run’s far bend.' },
  { id: 'chest_thicket_oak_roots', zone: 'thicket', x: -185, z: -39, tier: 'coffer', yaw: 1.36, hint: 'Between the Great Oak’s roots, on the side away from the brazier.' },
  { id: 'chest_thicket_dell', zone: 'thicket', x: -130, z: 100, tier: 'coffer', yaw: 2.23, hint: 'Under the biggest cap in the Toadstool Dell.' },
  { id: 'chest_thicket_bramble_end', zone: 'thicket', x: -232, z: -64, tier: 'coffer', yaw: 1.3, hint: 'At the dead end of the bramble path, hard against the cliff.' },
  { id: 'chest_thicket_canopy_end', zone: 'thicket', x: -163, z: 63, tier: 'coffer', yaw: 1.94, hint: 'Under the last rope bridge of the Canopy Walk.' },
  { id: 'chest_thicket_west_gate', zone: 'thicket', x: -226, z: 22, tier: 'coffer', yaw: 1.67, hint: 'Behind the West Gate’s tumbled pier.' },
  { id: 'chest_thicket_north_ledge', zone: 'thicket', x: -181, z: -88, tier: 'coffer', yaw: 1.12, hint: 'On a mossy ledge above the north edge of the thicket.' },
  { id: 'chest_bog_island', zone: 'bog', x: 182, z: 128, tier: 'barrow', yaw: -2.18, hint: 'On a hummock island in the middle of the open pools: hop the stones, then jump.' },
  { id: 'chest_bog_north_island', zone: 'bog', x: 143, z: 113, tier: 'coffer', yaw: -2.24, hint: 'On a reedy island off the north shore, by the stepping-stone brazier.' },
  { id: 'chest_bog_sinkhole', zone: 'bog', x: 140, z: 194, tier: 'coffer', yaw: -2.52, hint: 'On the lip of the Sinkhole, behind the old mill stones.' },
  { id: 'chest_bog_reeds', zone: 'bog', x: 217, z: 126, tier: 'coffer', yaw: -2.1, hint: 'Deep in the east reedbed, where the ferryman hides his eel traps.' },
  { id: 'chest_bog_south_pools', zone: 'bog', x: 121, z: 219, tier: 'coffer', yaw: -2.64, hint: 'On a tussock among the south pools.' },
  { id: 'chest_bog_tor_foot', zone: 'bog', x: 164, z: 213, tier: 'coffer', yaw: -2.43, hint: 'Beside the Tor path, at the foot of Sedge Tor.' },
  { id: 'chest_quarry_north_ledge', zone: 'quarry', x: 196, z: -90, tier: 'coffer', yaw: -1.14, hint: 'On a bench ledge above the north wall of the pit, looking down on the floor.' },
  { id: 'chest_quarry_floor_corner', zone: 'quarry', x: 183, z: -105, tier: 'coffer', yaw: -1.05, hint: 'Behind the spoil heaps in the north-east corner of the pit floor.' },
  { id: 'chest_quarry_top', zone: 'quarry', x: 214, z: -216, tier: 'barrow', yaw: -0.78, hint: 'Behind the Giant’s Head beacon, at the very top of the quarry cliff.' },
  { id: 'chest_quarry_rim', zone: 'quarry', x: 96, z: -193, tier: 'coffer', yaw: -0.46, hint: 'On the west rim ledge where Crackshot likes to sit.' },
  { id: 'chest_quarry_east_gate', zone: 'quarry', x: 226, z: -18, tier: 'coffer', yaw: -1.49, hint: 'Behind the East Gate’s north pier.' },
  { id: 'chest_quarry_toes', zone: 'quarry', x: 158, z: -171, tier: 'coffer', yaw: -0.75, hint: 'Between the Giant’s stone toes on the pit floor.' },
  { id: 'chest_ridge_high_beacon', zone: 'ridge', x: -218, z: -214, tier: 'barrow', yaw: 0.79, hint: 'Behind the High Beacon, on the roof of the whole zone.' },
  { id: 'chest_ridge_crag_bench', zone: 'ridge', x: -78, z: -114, tier: 'barrow', yaw: 0.6, hint: 'Beside Hob’s lookout bench on top of the Crag: climb for it.' },
  { id: 'chest_ridge_tarn', zone: 'ridge', x: -138, z: -168, tier: 'coffer', yaw: 0.69, hint: 'On the Tarn’s far shore, under the scree.' },
  { id: 'chest_ridge_north_gate', zone: 'ridge', x: -12, z: -236, tier: 'coffer', yaw: 0.05, hint: 'Under the North Gate arch, tucked against the west pier.' },
  { id: 'chest_ridge_saddle', zone: 'ridge', x: -44, z: -194, tier: 'coffer', yaw: 0.22, hint: 'In the hollow of the Saddle, out of the wind.' },
  { id: 'chest_ridge_west_cairn', zone: 'ridge', x: -232, z: -102, tier: 'coffer', yaw: 1.16, hint: 'At a cairn on the western rim, at the end of a sheep track.' },
  { id: 'chest_downs_barrow_door', zone: 'downs', x: -200, z: 172, tier: 'barrow', yaw: 2.28, hint: 'Beside the door of the Great Barrow.' },
  { id: 'chest_downs_barrow_hill', zone: 'downs', x: -222, z: 226, tier: 'barrow', yaw: 2.37, hint: 'At the foot of the Barrow Hill beacon.' },
  { id: 'chest_downs_thornring', zone: 'downs', x: -140, z: 172, tier: 'barrow', yaw: 2.46, hint: 'Under a fallen stone just outside the Thornring’s third ring.' },
  { id: 'chest_downs_nine_wicks', zone: 'downs', x: -156, z: 110, tier: 'coffer', yaw: 2.18, hint: 'Behind the Nine Wicks, in the long grass.' },
  { id: 'chest_downs_sw_corner', zone: 'downs', x: -237, z: 237, tier: 'coffer', yaw: 2.36, hint: 'At a dead end against the south-west rim.' },
  { id: 'chest_downs_south_gate', zone: 'downs', x: -16, z: 230, tier: 'coffer', yaw: 3.07, hint: 'Behind the South Gate’s west pier.' },
];

// ------------------------------------------------------------------ collectibles
// The surface share: 22 of the 30 dewdrops, 6 of the 20 glowstones (in the
// dark corners) and 6 of the 9 songstones (one per combat zone, at a vista or
// a standing stone). `lift` is metres above the ground.
export interface CollectibleSpot { id: string; kind: CollectibleId; x: number; z: number; lift: number; hint: string; /** the floor it stands on, when that is not the land (up on the Giant) */ y?: number }

export const COLLECTIBLE_SPOTS: CollectibleSpot[] = [
  // songstones
  { id: 'song_meadow_archery_crown', kind: 'songstone', x: 86, z: -55, lift: 0.6, hint: 'On the crown of the Archery Green hill, looking back at the Hollow.' },
  { id: 'song_thicket_great_oak', kind: 'songstone', x: -178, z: -16, lift: 0.6, hint: 'In the Great Oak’s lap, where the trunk forks.' },
  { id: 'song_bog_sedge_tor', kind: 'songstone', x: 204, z: 214, lift: 0.6, hint: 'On top of Sedge Tor, beside the beacon.' },
  { id: 'song_quarry_giants_crown', kind: 'songstone', x: 179, z: -152, y: 280, lift: 0.6, hint: 'On the Giant’s Crown, with the whole pit below.' },
  { id: 'song_ridge_leap', kind: 'songstone', x: -156, z: -173, lift: 0.6, hint: 'At the Thistledown Leap, Hobb’s favourite lookout.' },
  { id: 'song_downs_thornring', kind: 'songstone', x: -108, z: 122, lift: 0.6, hint: 'Against the tallest stone of the Thornring’s outer ring.' },
  // glowstones
  { id: 'glow_quarry_pit_west', kind: 'glowstone', x: 116, z: -164, lift: 0.3, hint: 'In the dark under the west wall of the quarry pit.' },
  { id: 'glow_quarry_giant_shadow', kind: 'glowstone', x: 192, z: -146, lift: 0.3, hint: 'In the Giant’s shadow, where the sun never reaches the pit floor.' },
  { id: 'glow_bog_sinkhole', kind: 'glowstone', x: 156, z: 178, lift: 0.3, hint: 'On the Sinkhole’s rim, glowing up out of the dark.' },
  { id: 'glow_downs_barrow_door', kind: 'glowstone', x: -180, z: 168, lift: 0.3, hint: 'In the dark of the Great Barrow’s porch.' },
  { id: 'glow_thicket_dell', kind: 'glowstone', x: -110, z: 76, lift: 0.3, hint: 'Under the caps of the Toadstool Dell, where it is always dusk.' },
  { id: 'glow_ridge_crag_cave', kind: 'glowstone', x: -48, z: -110, lift: 0.3, hint: 'In the squeeze cave under the east face of Hob’s Crag.' },
  // dewdrops
  { id: 'dew_meadow_mill_reeds', kind: 'dewdrop', x: 96, z: 48, lift: 1.2, hint: 'Among the reeds on the mill pond’s west bank.' },
  { id: 'dew_meadow_weir_spray', kind: 'dewdrop', x: 132, z: 80, lift: 3.5, hint: 'In the spray over the mill race: jump from the high bank.' },
  { id: 'dew_meadow_hay', kind: 'dewdrop', x: 24, z: 166, lift: 2.6, hint: 'Over the hay bale inside the Boar Run: jump from the bale.' },
  { id: 'dew_meadow_north_lane', kind: 'dewdrop', x: 30, z: -70, lift: 1.1, hint: 'In the long grass beside the north lane.' },
  { id: 'dew_thicket_canopy', kind: 'dewdrop', x: -146, z: 26, lift: 6, hint: 'In the oak crowns over the Canopy Walk, 6 m up: climb to the rope bridge and jump for it.' },
  { id: 'dew_thicket_west_road', kind: 'dewdrop', x: -196, z: -2, lift: 1.2, hint: 'In a fern hollow just off the west road.' },
  { id: 'dew_thicket_hedge', kind: 'dewdrop', x: -100, z: 60, lift: 1.3, hint: 'On a spider’s web strung across the thicket edge.' },
  { id: 'dew_thicket_north', kind: 'dewdrop', x: -150, z: -64, lift: 1.1, hint: 'In the bracken under the north slope.' },
  { id: 'dew_bog_stones', kind: 'dewdrop', x: 165, z: 136, lift: 1.4, hint: 'Over the open water between the stepping stones.' },
  { id: 'dew_bog_east_rise', kind: 'dewdrop', x: 214, z: 58, lift: 1.2, hint: 'On the dry rise north-east of the bog, in the cotton grass.' },
  { id: 'dew_bog_south_reeds', kind: 'dewdrop', x: 140, z: 220, lift: 1.2, hint: 'In the south reeds beyond the Sinkhole.' },
  { id: 'dew_bog_tor_ledge', kind: 'dewdrop', x: 228, z: 186, lift: 4, hint: 'Above a ledge on Sedge Tor’s east side: glide down to it from the top.' },
  { id: 'dew_quarry_floor', kind: 'dewdrop', x: 172, z: -124, lift: 1.2, hint: 'In the middle of the pit floor, by the rope lift.' },
  { id: 'dew_quarry_west_heath', kind: 'dewdrop', x: 74, z: -212, lift: 1.2, hint: 'On the heath west of the quarry rim.' },
  { id: 'dew_quarry_east_bench', kind: 'dewdrop', x: 228, z: -110, lift: 5, hint: 'Hanging off the high east bench, 5 m up: glide to it from the rim above.' },
  { id: 'dew_ridge_tarn', kind: 'dewdrop', x: -102, z: -178, lift: 1.2, hint: 'In the rushes on the Tarn’s north shore.' },
  { id: 'dew_ridge_pass', kind: 'dewdrop', x: -2, z: -150, lift: 1.1, hint: 'Beside the ridge trail, below the High Pass.' },
  { id: 'dew_ridge_west_rim', kind: 'dewdrop', x: -196, z: -150, lift: 1.3, hint: 'On the western shoulder of the ridge, in the heather.' },
  { id: 'dew_ridge_north_slope', kind: 'dewdrop', x: -60, z: -232, lift: 3, hint: 'Above a boulder on the north slope: jump from its top.' },
  { id: 'dew_downs_tumble', kind: 'dewdrop', x: -86, z: 150, lift: 1.2, hint: 'In the grass between the Tumbledown and the Thornring.' },
  { id: 'dew_downs_west', kind: 'dewdrop', x: -232, z: 120, lift: 1.2, hint: 'At the western edge of the downs, by the rim stones.' },
  { id: 'dew_downs_south', kind: 'dewdrop', x: -150, z: 232, lift: 1.4, hint: 'In the long grass behind the Great Barrow.' },
];

// ------------------------------------------------------------------ folk out in the hills
/** [x, z, facing (radians, 0 = +z)], next to the place their job belongs. */
export const FIELD_NPCS: Partial<Record<NpcId, [x: number, z: number, facing: number]>> = {
  pip: [70, -8, 2.72], // at the Archery Green's shooting line, facing the butts
  hobb: [-50, -80, -2.61], // at the foot of Hob's Crag, looking up at his bench
  sedge: [132, 136, 1.49], // on the island where the Stepping Stones start
  flint: [114, -96, 2.38], // at the head of the quarry ramp, by the Quarry Run post
  miller: [138, 54, -2.36], // on the mill pond bank at the top of the Millrace
};

// ------------------------------------------------------------------ places
/** [x, z, trigger radius]. Every place on the surface, the Hollow's included. */
export const POI_AT: Partial<Record<PoiId, [x: number, z: number, radius: number]>> = {
  // the Hollow (matching the spots hollow.ts builds)
  hollow_yard: [0, 0, 16],
  inn: [-11.5, -17.6, 8],
  shrine: [-20.8, -11.5, 8],
  bounty_board: [5.0, 33.4, 8],
  stable: [19.9, 10.9, 8],
  // on the lift's deck (underhill.ts LIFT), where the ride up leaves you, not on the old root hollow.ts draws
  rootlift_top: [-36.5, 5.5, 8],
  // the four old gates (the trigger reaches under each arch)
  gate_north: [0, -236, 12],
  gate_south: [0, 236, 12],
  gate_east: [236, 0, 12],
  gate_west: [-236, 0, 12],
  // meadow
  archery_green: [78, -26, 14],
  mill_pond: [138, 50, 14],
  boar_paddock: [10, 150, 16],
  ford: [88, 121, 10],
  // the thistledown on the rise above the Stile (travel.ts plants it at 80, 80): Thistledown and Tusk's first glide
  thistle_hill: [80, 80, 9],
  // thicket
  great_oak: [-170, -28, 14],
  canopy_walk: [-146, 32, 12],
  toadstool_dell: [-122, 86, 12],
  // bog
  stepping_stones: [144, 136, 12],
  sinkhole: [150, 192, 12],
  sedge_tor: [204, 214, 13],
  // quarry
  quarry_floor: [160, -130, 16],
  giant_boots: [170, -136, 12],
  giant_crown: [172.7, -153.2, 11], // up on his head, 88 m over the pit floor (things.ts holds the height)
  // ridge
  hobs_crag: [-69, -112, 10],
  high_beacon: [-210, -197, 12],
  drift_start: [-152, -180, 10],
  tarn: [-100, -160, 14],
  // downs
  thornring: [-108, 140, 16],
  nine_wicks: [-142, 106, 12],
  tumbledown: [-70, 120, 12],
  barrow_door: [-188, 177, 12],
  barrow_hill: [-204, 208, 12],
};

// ------------------------------------------------------------------ lookouts
/** Hobb's three lookouts (quest `side_hobb_lookouts`): ids are the POIs it asks you to reach. */
export interface Vista { id: string; x: number; z: number; name: string }

export const VISTAS: Vista[] = [
  { id: 'hobs_crag', x: -69, z: -112, name: 'Hob’s Bench, on top of the Crag' },
  { id: 'drift_start', x: -152, z: -180, name: 'The Thistledown Leap' },
  { id: 'gate_north', x: 0, z: -238, name: 'Under the North Gate arch' },
];

// ------------------------------------------------------------------ courses
export interface CourseDef {
  id: CourseId;
  kind: 'glide' | 'ride' | 'archery' | 'run' | 'climb' | 'hop';
  start: [x: number, z: number, facing: number];
  /** gates/rings in order; y is metres above the ground at that point (0 for ground gates; rings in the air for glides); r is the pass radius */
  gates: { x: number; z: number; y: number; r: number }[];
  /** archery only: targets [x, z, heightAboveGround, radius, moving 0|1] */
  targets?: [number, number, number, number, number][];
  /** seconds the course lasts at most */
  limit: number;
  blurb: string; // one line shown at the start post
}

/**
 * The pace each par below was designed for (m/s). Runs and climbs add their
 * climbing time; a run leg steeper than 1:1 is a rope lift or a bucket.
 */
export const COURSE_PACE = {
  glide: 11, glideSink: 2.2, gravity: 9.81, leap: 3,
  boar: 12.5, boarStart: 2, laps: 3,
  barrel: 6.4, // the barrel on the race, as ridden: 5.8 m/s on the flat, quicker down the chute
  sprint: 6.5, runAscent: 3, lift: 6,
  climbAcross: 4.5, climbUp: 1.2,
  hop: 5,
} as const;

/** Archery scoring the green was laid out for: a target scores once. */
export const ARCHERY_SCORE = { still: 50, moving: 100, longBonus: 25, longFrom: 35 } as const;

/**
 * The par (seconds) each timed course was designed for: a clean run on the
 * ideal line at COURSE_PACE. Gold sits 10–25% above par, bronze at least 1.5×.
 */
export const COURSE_PAR: Partial<Record<CourseId, number>> = {
  drift: 41.5, // 365 m of rings at 11 m/s + the 131 m drop into the pond + the leap (gold 48)
  boarrun: 74, // 297 m loop × 3 laps at 12.5 m/s + the start (gold 85)
  millrace: 15.5, // 99 m of stream at 6.4 m/s (gold 16.5: steer into the bends; hands off is bronze)
  crag: 50.5, // 75 m across at 4.5 m/s + 41 m up at 1.2 m/s (gold 60)
  quarryrun: 71.6, // 226 m at 6.5 m/s + the climbs + 152 m of rope lift and bucket at 6 m/s (gold 80)
  tumbledown: 44.9, // 257 m at 6.5 m/s + the climbs at 3 m/s (gold 55)
  stones: 30.3, // 152 m of stones at 5 m/s (gold 34)
  canopy: 57.4, // 149 m of bridges at 4.5 m/s + 29 m of ladders (gold 65)
};

const g = (x: number, z: number, y = 0, r = 3) => ({ x, z, y, r });

export const COURSES_AT: Partial<Record<CourseId, CourseDef>> = {
  // Off the Leap, east down the ridge over the Tarn and Hob's Crag, a loop
  // over the Archery Green and the meadow, and a drop into the Hollow pond.
  // Rings descend 0.175 m per metre: a glider sinking 0.2 m/m arrives just
  // under each ring's centre, well inside its radius. The last gate is the
  // splash: let go of the seed over the pond.
  drift: {
    id: 'drift', kind: 'glide', start: [-152, -180, 0.84],
    gates: [
      g(-132, -162, 44.2, 5), g(-108, -146, 55.6, 5), g(-84, -128, 56.8, 5), g(-64, -110, 76.6, 5),
      g(-40, -96, 119.4, 5), g(-14, -84, 138.5, 5), g(12, -74, 148.8, 5), g(40, -68, 137.7, 5),
      g(64, -52, 119.2, 5), g(74, -24, 123.3, 5), g(62, 2, 131.2, 5), g(40, 22, 133.5, 5), g(18, 16, 131.0, 5),
      g(0, 7, 0, 9),
    ],
    limit: 120, blurb: 'Grab a seed head, leap, and ride the wind through every hoop down to a splash in the Hollow pond.',
  },
  // Three laps of a 297 m loop round the paddock, through hedges and over walls.
  boarrun: {
    id: 'boarrun', kind: 'ride', start: [6, 104, 1.95],
    gates: [g(16, 100), g(42, 104), g(60, 122), g(62, 148), g(58, 174), g(40, 194), g(12, 200), g(-12, 190), g(-22, 166), g(-22, 140), g(-14, 116)],
    limit: 180, blurb: 'Three laps on Bryony’s loaner boar: through the hedges, over the walls, and mind the hay.',
  },
  // A shooting line at the foot of the green; butts on the green and up the
  // hill lanes, wicker birds swinging on strings, hay wheels rolling down.
  // Scored with ARCHERY_SCORE: 1075 points on the green, gold at 800.
  archery: {
    id: 'archery', kind: 'archery', start: [76, -14, 3.14],
    gates: [],
    targets: [
      [71, -31, 1.2, 0.6, 0], [78, -32, 1.2, 0.6, 0], [86, -30, 1.2, 0.6, 0], [62, -32, 1.2, 0.6, 0],
      [66, -42, 1.2, 0.6, 0], [88, -42, 1.2, 0.6, 0],
      [72, -56, 1.2, 0.7, 0], [84, -55, 1.2, 0.7, 0], [60, -52, 1.2, 0.7, 0],
      [64, -36, 6, 0.5, 1], [80, -40, 5, 0.5, 1], [74, -44, 7, 0.5, 1],
      [70, -50, 0.9, 0.9, 1], [80, -52, 0.9, 0.9, 1],
    ],
    limit: 60, blurb: 'Sixty seconds: straw butts, wicker birds and rolling hay wheels. Moving targets score double.',
  },
  // Up the east face of Hob's Crag by root holds and ledges to the lookout bench.
  crag: {
    id: 'crag', kind: 'climb', start: [-56, -84, 2.62],
    gates: [g(-48, -98, 0, 2.5), g(-54, -112, 0, 2.5), g(-60, -126, 0, 2.5), g(-74, -124, 0, 2.5), g(-68, -111, 0, 2.5)],
    limit: 180, blurb: 'Root holds, ledges and the squeeze: race Hobb to his lookout bench.',
  },
  // Out along the broken ramp, down the rope lift, round the pit floor past the
  // Giant's toes, up the counterweight bucket on the west wall and home.
  quarryrun: {
    id: 'quarryrun', kind: 'run', start: [120, -94, 2.6],
    gates: [g(126, -104), g(148, -132), g(160, -148), g(182, -136), g(178, -108), g(156, -100), g(122, -120), g(104, -108), g(118, -92)],
    limit: 200, blurb: 'Down the face by rope lift, round the pit floor, and back up by bucket before the dust settles.',
  },
  // See-saw logs, the hollow-log ball run and the pressure stones, in a loop
  // round the south downs, ending at the little barrow door by the start.
  tumbledown: {
    id: 'tumbledown', kind: 'run', start: [-66, 120, 1.27],
    gates: [g(-40, 128), g(-38, 156), g(-40, 186), g(-64, 204), g(-92, 206), g(-100, 192), g(-76, 170), g(-58, 152), g(-50, 120)],
    limit: 150, blurb: 'See-saw logs, the hollow-log run and three pressure stones: open the barrow door before it shuts.',
  },
  // From Sedge's island across the open pools to the east reeds. Each gate is
  // a stone at the water line (y = the water's depth there).
  stones: {
    id: 'stones', kind: 'hop', start: [138, 134, 1.37],
    gates: [
      g(158, 138, 0.8, 2.5), g(172, 138, 1.0, 2.5), g(174, 122, 0.7, 2.5), g(166, 110, 0.5, 2.5), g(182, 112, 1.9, 2.5),
      g(198, 108, 2.0, 2.5), g(208, 118, 0.6, 2.5), g(196, 126, 1.4, 2.5), g(185, 133, 0, 2.5), g(184, 146, 0, 2.5),
    ],
    limit: 90, blurb: 'Don’t stop. The stones sink if you stand still.',
  },
  // Ladder up into the old oaks, rope bridges crown to crown, and down.
  canopy: {
    id: 'canopy', kind: 'climb', start: [-118, 50, -3.0],
    gates: [g(-120, 36, 10, 2.5), g(-136, 24, 14, 2.5), g(-156, 28, 16, 2.5), g(-172, 42, 14, 2.5), g(-158, 60, 12, 2.5), g(-146, 70, 14, 2.5), g(-128, 68, 10, 2.5), g(-112, 62, 0, 2.5)],
    limit: 160, blurb: 'Rope bridges and ladders through the crowns of the oldest oaks. Don’t look down.',
  },
  // A barrel from the mill pond down the race, over the weir and into the
  // ford pool, where the meadow lane crosses: a shallow, quiet place to climb
  // out, far from the bog's elites. Gates float on the water (y = depth there).
  millrace: {
    id: 'millrace', kind: 'ride', start: [134, 56, -1.42],
    gates: [g(121, 58, 1.6), g(125, 74, 1.5), g(124.6, 94, 1.3), g(112, 105, 1.3), g(97.5, 112.8, 0.6), g(87.5, 121, 1.1)],
    limit: 90, blurb: 'Into the barrel and over the weir. Lean into the bends, or the current puts you on the bank.',
  },
};

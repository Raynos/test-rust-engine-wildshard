// Every fixed interactable in the zone. The quest table is derived from the quest content
// (src/quests/content/*): each interact objective id with its `at` spot, plus the found-quest
// triggers that have no spot in the content (placed here from their journal text). A coverage
// check in the headless test asserts nothing in the content is missing from this table.
import { WRECK_WATER_CART } from '../world/wreckOpening.ts';

import { NPC } from '../world/cast.ts';
import { POI, MASSIFS, ERG_KEYWAY, LASTWATER_REST } from '../world/zone.ts';
import { UC_ROOMS } from '../quests/content/mainQuest.ts';
import { ROAD_CAMPS } from '../mounts/data.ts';
import { PULPIT_GATE } from '../world/climbs.ts';
import { PULPIT_HOIST } from '../world/pulpitHoist.ts';
import { ERG_ACCESS, MARROW_ACCESS, SPIRE_OUTER_KEY_REACH } from '../world/spireAccess.ts';

/** By the west shoulder of the south gate, beside Rahe’s evacuation count. */
export const UZUR_SCOUT = { x: -6.05, z: 50.3, radius: 2.3 };

export interface SiteDef {
  id: string;
  kind: string;
  prompt: string;
  x: number;
  z: number;
  y?: number;
  r?: number;
  /** Item the player must carry for the prompt to show. */
  item?: string;
  /** Quest whose step must want this id (default: any quest). 'none' = not quest gated. */
  gate?: 'quest' | 'none';
  /** Found quest this starts (enabled while that quest can start). */
  starts?: string;
  /** Search this radius for flat ground when the spot lands on a cliff face. */
  settle?: number;
  /** Story flag set when used (persistent world state, e.g. the gate standing open). */
  setFlag?: string;
}

const SPIRE = {
  glass: POI.spire_glass, high: POI.spire_redwall,
};
const PULPIT_TOP = MASSIFS.find((m) => m.id === 'mesa_pulpit')!.top;

const chimes = (room: 1 | 2 | 3, order: string[], at: { x: number; y: number; z: number }, step: number): SiteDef[] =>
  order.map((voice, i) => ({
    id: `uc_chime_${room}_${voice}`, kind: 'chime', r: 1.7,
    prompt: voice === 'fifth' ? 'Strike the empty socket' : `Strike the ${voice[0].toUpperCase()}${voice.slice(1)} chime`,
    x: at.x + (i - (order.length - 1) / 2) * step, z: at.z, y: at.y,
  }));

/** Quest interact objectives (main + side). Lost camels are the mount system's (G.camels). */
export const QUEST_SITES: SiteDef[] = [
  // I. Dead Air
  { id: 'wreck_watercart', kind: 'take', prompt: 'Take a waterskin from the water-cart', ...WRECK_WATER_CART, r: 2.6 },
  // II. Lastwater
  { id: 'nettle_load', kind: 'lash_load', prompt: 'Examine Nettle’s practice load', x: -27, z: -1, r: 2.5 },
  // III. The First Voice
  { id: 'erg_foundation', kind: 'foundation', prompt: 'Pry open the packed keyway', ...ERG_KEYWAY.pry, r: 3.65 },
  { id: 'spire_erg', kind: 'spire', prompt: 'Set the Voice-Key in the bronze socket',
    x: ERG_ACCESS.socket.x, z: ERG_ACCESS.socket.z, r: ERG_ACCESS.socket.radius, item: 'voice_key_erg' },
  // IV. What the Bones Know
  { id: 'spire_wormgrave', kind: 'spire', prompt: 'Set the Voice-Key in the bronze socket',
    x: MARROW_ACCESS.socket.x, z: MARROW_ACCESS.socket.z, r: MARROW_ACCESS.socket.radius, item: 'voice_key_marrow' },
  // V. Ride the Undertow
  { id: 'cradle_caller', kind: 'caller', prompt: 'Plant the Caller in the singing sand', x: -196, z: 30, r: 5, item: 'singer_caller' },
  // VI. The Third Voice
  { id: 'glass_conductor_1', kind: 'spire_conductor', prompt: 'Set a charged core in the west conductor', x: SPIRE.glass.x - 9, z: SPIRE.glass.z - 5, r: 2.4, item: 'fulgurite_core' },
  { id: 'glass_conductor_2', kind: 'spire_conductor', prompt: 'Set a charged core in the east conductor', x: SPIRE.glass.x + 9, z: SPIRE.glass.z - 5, r: 2.4, item: 'fulgurite_core' },
  { id: 'glass_conductor_3', kind: 'spire_conductor', prompt: 'Set a charged core in the south conductor', x: SPIRE.glass.x, z: SPIRE.glass.z + 10, r: 2.4, item: 'fulgurite_core' },
  { id: 'spire_glass', kind: 'spire', prompt: 'Set the Voice-Key', x: SPIRE.glass.x, z: SPIRE.glass.z, r: SPIRE_OUTER_KEY_REACH, item: 'voice_key_glass' },
  // VII. The Hollow Banner
  { id: 'pulpit_gate', kind: 'gate', prompt: 'Unlock the Pulpit gate', x: PULPIT_GATE.x, z: PULPIT_GATE.z, r: 3.2, item: 'pulpit_key', setFlag: 'pulpit_gate_open' },
  { id: 'spire_redwall', kind: 'spire', prompt: 'Set the Voice-Key', x: SPIRE.high.x, z: SPIRE.high.z, y: PULPIT_TOP, r: SPIRE_OUTER_KEY_REACH, item: 'voice_key_high' },
  // VIII. The Undercroft (the dungeon builder may re-add these at the real chime positions)
  ...chimes(1, ['erg', 'marrow', 'glass', 'high'], UC_ROOMS.hall, 4),
  ...chimes(2, ['high', 'glass', 'marrow', 'erg'], UC_ROOMS.stair, 4),
  ...chimes(3, ['erg', 'marrow', 'glass', 'high', 'fifth'], UC_ROOMS.loft, 4),
  { id: 'uc_mural', kind: 'read', prompt: 'Read the Great Mural', x: UC_ROOMS.cantor.x, z: UC_ROOMS.cantor.z + 8, y: UC_ROOMS.cantor.y, r: 3.5 },
  { id: 'uc_signal_heart', kind: 'take', prompt: 'Take the Signal Heart', x: UC_ROOMS.cantor.x, z: UC_ROOMS.cantor.z + 4, y: UC_ROOMS.cantor.y, r: 2.4 },
  // X. The Long Signal: the boss rig moves this onto the kneeling Sleeper's crown (G.interact.add).
  { id: 'sleeper_crown', kind: 'boss_crown', prompt: 'Drive the Signal Heart into its crown', x: 138, z: -178, r: 6, item: 'signal_heart' },

  // Side: Gut and Glass (three of four strands)
  { id: 'gut_strand_1', kind: 'cut', prompt: 'Cut a strand of Singer-gut', x: -156, z: -154, r: 2.4 },
  { id: 'gut_strand_2', kind: 'cut', prompt: 'Cut a strand of Singer-gut', x: -145, z: -157, r: 2.4 },
  { id: 'gut_strand_3', kind: 'cut', prompt: 'Cut a strand of Singer-gut', x: -142, z: -145, r: 2.4 },
  { id: 'gut_strand_4', kind: 'cut', prompt: 'Cut a strand of Singer-gut', x: -154, z: -142, r: 2.4 },
  // Side: Water Runs Downhill
  { id: 'hull_cistern', kind: 'cistern', prompt: 'Fill the cistern', x: -52, z: -110, r: 2.6, item: 'water_cask' },
  // Side: Count the Cutters
  { id: 'cutter_ilo', kind: 'search', prompt: 'Look for Ilo', x: 110, z: 204, r: 2.6 },
  { id: 'cutter_bram', kind: 'search', prompt: 'Help Bram up', x: 132, z: 180, r: 2.6 },
  { id: 'cutter_suni', kind: 'search', prompt: 'Help Suni up', x: 96, z: 170, r: 2.6 },
  // Side: A Hole in the Flag (on the roof of Kestrel Hold)
  { id: 'kestrel_banner', kind: 'burn', prompt: 'Burn the Hollow Banner', x: 208, z: 46, r: 3 },
  // Side: Kite Eggs
  { id: 'kite_egg_skull', kind: 'take', prompt: 'Take the kite egg', x: -178, z: -166, r: 2.4 },
  { id: 'kite_egg_ribs', kind: 'take', prompt: 'Take the kite egg', x: -146, z: -156, r: 2.4 },
  { id: 'kite_egg_hull', kind: 'take', prompt: 'Take the kite egg', x: -50, z: -108, r: 2.4 },
  { id: 'kite_egg_den', kind: 'take', prompt: 'Take the kite egg', x: -200, z: -200, r: 2.4 },
  // Side: The Vigil
  { id: 'listeners_vigil', kind: 'sit', prompt: 'Sit vigil among the stones', x: 62, z: -148, r: 3 },
  // Found: Stakes Do Not Walk
  { id: 'survey_stake_1', kind: 'stake', prompt: 'Read the survey stake', x: 66, z: -190, r: 2.4 },
  { id: 'survey_stake_2', kind: 'stake', prompt: 'Read the survey stake', x: 78, z: -138, r: 2.4 },
  { id: 'survey_stake_3', kind: 'stake', prompt: 'Read the survey stake', x: 90, z: -236, r: 2.4 },
  { id: 'survey_cache', kind: 'cache', prompt: 'Open the surveyor\'s cache', x: 58, z: -214, r: 2.4 },
];

/** Found-quest triggers: no spot in the content, so placed from the quest text. */
export const FOUND_SITES: SiteDef[] = [
  // "Half buried in the sand west of the Salt Road ... by the Younger Sister."
  { id: 'found_courier', kind: 'search', prompt: 'Search the courier\'s body', x: -40, z: 156, r: 2.6, gate: 'none', starts: 'found_sealed_letter' },
  // "A surveyor's pack lies in the scree under the Sleeper."
  { id: 'found_survey_pack', kind: 'search', prompt: 'Open the surveyor\'s pack', x: 64, z: -182, r: 2.6, gate: 'none', starts: 'found_survey' },
];

/** Shootable posts (Actors that emit the interact id when hit). */
export interface TargetDef {
  id: string;
  emit: string;
  x: number;
  z: number;
  /** Flying paper kite: circles at this height above the ground. */
  fly?: number;
  /** Quest + step during which the target is up. */
  quest: string;
  step: string;
  name: string;
}

export const TARGETS: TargetDef[] = [
  // II. Short, Stiff, Honest: practice posts and paper kites on Brask's east wall.
  { id: 'post_1', emit: 'practice_target_1', x: 21, z: 33, quest: 'main_02_lastwater', step: 'practice', name: 'Practice Post' },
  { id: 'post_2', emit: 'practice_target_2', x: 24, z: 35, quest: 'main_02_lastwater', step: 'practice', name: 'Practice Post' },
  { id: 'post_3', emit: 'practice_target_3', x: 27, z: 33, quest: 'main_02_lastwater', step: 'practice', name: 'Practice Post' },
  { id: 'kite_1', emit: 'practice_kite_1', x: 26, z: 41, fly: 9, quest: 'main_02_lastwater', step: 'practice', name: 'Paper Kite' },
  { id: 'kite_2', emit: 'practice_kite_2', x: 31, z: 39, fly: 12, quest: 'main_02_lastwater', step: 'practice', name: 'Paper Kite' },
  // The Proving Contract: Brask's painted marks, shot from the top of Farseer Rock.
  { id: 'mark_1', emit: 'proving_mark_1', x: 92, z: -96, quest: 'side_proving', step: 'marks', name: 'Near Mark' },
  { id: 'mark_2', emit: 'proving_mark_2', x: 16, z: -116, quest: 'side_proving', step: 'marks', name: 'Far Mark' },
  { id: 'mark_3', emit: 'proving_mark_3', x: 112, z: -24, quest: 'side_proving', step: 'marks', name: 'Farthest Mark' },
];

/** Rest points: resting refills hp + waterskin, saves, and becomes the respawn point. */
export const ERG_REST: SiteDef = { id: 'rest_erg_runout', kind: 'campfire', prompt: 'Rest at the Erg wayfarer’s fire',
  x: -150.4, z: 159.3, r: 2.6, gate: 'none' };
export const KESH_REST: SiteDef = { id: 'rest_kesh', kind: 'campfire', prompt: 'Rest at Kesh’s fire',
  x: 171.6, z: 86.7, r: 2.6, gate: 'none' };

export const REST_SITES: SiteDef[] = [
  { id: 'rest_lastwater', kind: 'bed', ...LASTWATER_REST, r: 2.6, gate: 'none' },
  { id: 'rest_broken_caravan', kind: 'campfire', prompt: 'Rest by the fire', x: 4, z: 216, r: 2.6, gate: 'none' },
  ...ROAD_CAMPS.map((c): SiteDef => ({ id: `rest_${c.id}`, kind: 'campfire', prompt: `Rest at the ${c.name}`, x: c.x - 3, z: c.z - 2, r: 2.6, gate: 'none', settle: 8 })), // the camp camel is tethered at +3,+2
  ERG_REST,
  { id: 'rest_saltcutters', kind: 'campfire', prompt: 'Rest at the Saltcutter Camp', x: 100, z: 132, r: 2.6, gate: 'none' },
  { id: 'rest_roost', kind: 'campfire', prompt: 'Rest at the Roost', x: -89, z: -195, r: 2.6, gate: 'none' },
  { id: PULPIT_HOIST.upperStop, kind: 'rest', prompt: 'Banner windlass', ...PULPIT_HOIST.board, r: 2.65, gate: 'none' },
  { id: PULPIT_HOIST.lowerStop, kind: 'rest', prompt: 'Windlass landing', ...PULPIT_HOIST.landing, r: 2.65, gate: 'none' },
  KESH_REST,
  { id: 'rest_listeners', kind: 'campfire', prompt: 'Rest with the Pilgrim', x: 62.8, z: -139, r: 2.6, gate: 'none' },
  { id: 'rest_hidden_pool', kind: 'campfire', prompt: 'Rest at the Hidden Pool', x: 204, z: -49, r: 2.6, gate: 'none' },
];

/** Shop counters beside each vendor (talking to the vendor also offers the shop). */
export const SHOP_SITES: { shop: string; npc: string; name: string }[] = [
  { shop: 'brask', npc: 'brask', name: 'Arms & Edge' },
  { shop: 'nettle', npc: 'nettle', name: 'Nettle\'s Lashes' },
  { shop: 'fenn', npc: 'fenn', name: 'Water & Salt' },
  { shop: 'hask', npc: 'hask', name: 'Hask\'s Stable' },
];

/** Dungeon hand-offs: these only emit; the dungeon owns the teleport (G.dungeon.enter/exit). */
export const DUNGEON_SITES: SiteDef[] = [
  { id: 'sink_descend', kind: 'dungeon_enter', prompt: 'Climb down into the Sink', x: POI.the_sink.x, z: POI.the_sink.z, r: 7, gate: 'none' },
  { id: 'uc_exit', kind: 'dungeon_exit', prompt: 'Climb the stair to the surface', x: 64, z: 102, y: -34, r: 3, gate: 'none' },
];

export const BOARD_SITE: SiteDef = {
  id: 'board', kind: 'board', prompt: 'Read the bounty board', x: NPC.board.x, z: NPC.board.z + 0.55, r: 3.6, gate: 'none',
};


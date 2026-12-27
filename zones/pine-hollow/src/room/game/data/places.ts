// Place names and level-band zones for every location id. Names for the clearings on the forest
// floor come from the world's POIS (src/world/layout.ts); this table names everything else.
// Zones: the forest floor takes the zone of the nearest forest location below; the realms below and
// above follow a rule (see Director): Brakkenhold = mines (the deep mine below the deep lift is the
// Hush), Silverbough = canopy, the Heartwood = the Hush.
import type { LocId, ZoneId } from '../../../cuts/types.ts';

export const PLACE_NAMES: Record<LocId, string> = {
  // forest floor (the POI clearings are named in layout.ts)
  track_s: 'The Birch Run',
  pond_n: 'Amber Shore',
  cabin_yard: 'The Ranger\'s Woodlot', // the cabin's wolf pack dens here, beside the cabin, not on it
  mill_yard: 'Millrace Meadow',          // and the mill's
  wolfden: 'Greyjaw Den',
  boarwallow: 'Bristle Wallow',
  beaverdam: 'Castor Weir',
  bearcave: 'Cinderden',
  blind: 'Hunters\' Blind',
  track_e: 'Stag Run',
  track_w: 'The West Road',
  track_n: 'Hushward Track',
  greywood_w: 'Greywood Edge',
  greywood_n: 'Greywood Deep',
  greywood_e: 'Greybark Stand',
  river_bend: 'Alder Bend',
  old_bridge: 'The Old Bridge',
  cragfoot: 'Foot of the Crag',
  rootdoor: 'The Root Door',
  lookout_l1: 'Cinder Lookout, First Landing',
  lookout_l2: 'Cinder Lookout, Second Landing',
  lookout_l3: 'Cinder Lookout, Third Landing',
  lookout_top: 'Cinder Lookout',
  // camps re-sited off the settlements and roads
  dock_reeds: 'Reedwater Shore',
  reed_turn: 'The Reed Turn',
  reed_pack: 'The West Reeds',
  amber_reeds: 'Amber Reeds',
  tanner_brake: 'Tanner\'s Brake',
  cabin_hollow: 'Lark Hollow',
  den_trail: 'Greyjaw Trail',
  wallow_n: 'Bristle Thicket',
  weir_bank: 'Weir Bank',
  weir_wood: 'Castor Wood',
  stag_glade: 'Stag Glade',
  alder_bank: 'Alder Bank',
  alder_wood: 'Alder Wood',
  mill_wood: 'Millrace Wood',
  birch_hollow: 'Birch Hollow',
  hound_hollow: 'Hound Hollow',
  ash_pens: 'Ashcloak Pens',
  bridge_wood: 'Old Bridge Wood',
  crag_scree: 'Cinder Scree',
  mossfall_pool: 'Mossfall Pool',
  gate_wood: 'Gatewood',
  maw_rim: 'Rim of the Maw',
  hush_track: 'Hushward Hollow',
  greywood_edge: 'Greywood Verge',
  greybark_walk: 'Greybark Walk',
  hart_glade: 'Hart\'s Glade',
  // Brakkenhold
  gatehall: 'The Gate Hall',
  market: 'The Market Hall',
  cartstation: 'Cobbleworth Station',
  forge: 'The Great Forge',
  glimmer: 'Glimmerdeep',
  undertarn: 'The Undertarn',
  tarn_approach: 'Undertarn Approach',
  crawlnest: 'The Crawl Nest',
  batroost: 'Dripwing Roost',
  foundry: 'The Foundry',
  deeplift: 'Deep Lift Head',
  deep_l1: 'The First Gallery',
  deep_l2: 'The Pump Halls',
  deep_arena: 'The Taproot Engine',
  north_drift: 'The North Drift',
  glimmer_drift: 'Glimmer Drift',
  shard_gallery: 'The Shard Gallery',
  forge_west: 'The Cinder Drift',
  stope_head: 'Stope Head',
  // Silverbough
  lifttop: 'Whisper Landing',
  plaza: 'Silverbough Plaza',
  archive: 'The Leaf Archive',
  moonwell: 'The Moonwell',
  aerie: 'The Aerie',
  highbough: 'Highbough',
  wardpost: 'The Wardpost',
  zip_top: 'Gale Perch',
  bridge_e: 'Dawnward Bridge',
  bridge_w: 'Duskward Bridge',
  crowngate: 'The Crown Gate',
  mossbough: 'Mossbough',
  lift_bridge: 'Whisper Bridge',
  ward_bridge: 'The Ward Bridge',
  ward_east: 'Ward Bridge · East Arch',
  ward_west: 'Ward Bridge · West Span',
  ward_end: 'Ward Bridge · West Arch',
  fernbough: 'Fernbough',
  // Heartwood
  roothall: 'The Root Hall',
  sapway: 'The Sapway',
  heartchamber: 'The Heartchamber',
  upper_rings: 'The Upper Rings',
  crown: 'Crown of the Heartpine',
};

/** Zone of every forest-floor location; the player's zone is that of the nearest one. */
export const FOREST_ZONES: Record<LocId, ZoneId> = {
  start: 'stillwater', track_s: 'stillwater', lodge: 'stillwater', dock: 'stillwater', camp1: 'stillwater',
  cabin: 'stillwater', mill: 'stillwater', cabin_yard: 'stillwater', mill_yard: 'stillwater', pond_n: 'stillwater', wolfden: 'stillwater', boarwallow: 'stillwater',
  beaverdam: 'stillwater', blind: 'stillwater', track_e: 'stillwater', river_bend: 'stillwater',
  sawmill: 'ashridge', poachers: 'ashridge', falls: 'ashridge', bearcave: 'ashridge', track_w: 'ashridge',
  old_bridge: 'ashridge', cragfoot: 'ashridge', lookout_l1: 'ashridge', lookout_l2: 'ashridge',
  lookout_l3: 'ashridge', lookout_top: 'ashridge',
  gate: 'brakkenhold', maw: 'brakkenhold',
  liftbase: 'silverbough',
  // Elk Meadow lost its Hush camp to Hart's Glade (lane D): the woods between the lodge and the
  // Heartpine read as Stillwater again
  camp2: 'stillwater',
  stones: 'hush', track_n: 'hush', greywood_w: 'hush', greywood_n: 'hush', greywood_e: 'hush',
  rootdoor: 'hush',
  // re-sited camps
  dock_reeds: 'stillwater', reed_turn: 'stillwater', reed_pack: 'stillwater', amber_reeds: 'stillwater', tanner_brake: 'stillwater', cabin_hollow: 'stillwater', den_trail: 'stillwater',
  wallow_n: 'stillwater', weir_bank: 'stillwater', weir_wood: 'stillwater', stag_glade: 'stillwater', alder_bank: 'stillwater',
  alder_wood: 'stillwater', mill_wood: 'stillwater', birch_hollow: 'stillwater', hound_hollow: 'ashridge', ash_pens: 'ashridge',
  bridge_wood: 'ashridge', crag_scree: 'ashridge', mossfall_pool: 'ashridge', gate_wood: 'brakkenhold', maw_rim: 'brakkenhold',
  hush_track: 'hush', greywood_edge: 'hush', greybark_walk: 'hush', hart_glade: 'hush',
};

/** Below this height (mines realm) the lost deep mine counts as the Hush. */
export const DEEP_MINE_Y = -140;
/** Radius of a named place for the HUD label, and the distance at which it is discovered. */
export const PLACE_RADIUS = 40;
export const DISCOVER_RADIUS = 18;

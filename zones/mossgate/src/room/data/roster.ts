// The shared roster: every id the rest of the game refers to.
// Pure data. No three.js, no DOM. World positions live in world/layout.ts.
//
// STORY BIBLE (short):
// Mossgate Hollow sits at first light that never quite becomes morning. A cold
// mist lies on the hills, and hooded "snuffers" creep out of it to pinch out
// every flame. The player is the new lamplighter's apprentice. Each brazier and
// beacon they light stays lit and pushes the mist back, and the land wakes up.
// Under the hills is a second land (root halls, glowworm caves, barrow roads,
// drowned places) where the root-folk keep the Lantern Market. At the very
// bottom is the Cold Hearth, the first fire the hills ever had, long gone out.
// Something sleeps on it: Old Hush, the last and greatest snuffer, who only
// wants the world quiet and dark so it can sleep. When the four beacons are
// lit Old Hush stirs and sends Mistfall over the zone. The player relights the
// beacons, goes down the Long Stair and fights Old Hush at the Cold Hearth.
// Beaten, Old Hush is tucked up asleep beside a relit hearth. Cosy, never grim.

export type Layer = 'over' | 'under';

// ---------------------------------------------------------------- zones
export const ZONES = {
  hollow: { name: 'Mossgate Hollow', layer: 'over', band: null, blurb: 'Home. No enemies.' },
  meadow: { name: 'Dewfall Meadow', layer: 'over', band: [1, 3] },
  thicket: { name: 'The Oldoak Thicket', layer: 'over', band: [4, 6] },
  bog: { name: 'Sedgemere Bog', layer: 'over', band: [7, 9] },
  quarry: { name: 'Giant’s Quarry', layer: 'over', band: [10, 12] },
  ridge: { name: 'Beacon Ridge', layer: 'over', band: [13, 15] },
  downs: { name: 'The Barrow Downs', layer: 'over', band: [16, 18] },
  roothalls: { name: 'The Root Halls', layer: 'under', band: [5, 8] },
  market: { name: 'The Lantern Market', layer: 'under', band: null, blurb: 'Root-folk town. No enemies.' },
  drowned: { name: 'The Drowned Places', layer: 'under', band: [8, 11] },
  glowworm: { name: 'The Glowworm Caves', layer: 'under', band: [12, 15] },
  barrowroads: { name: 'The Barrow Roads', layer: 'under', band: [15, 18] },
  deep: { name: 'The Long Stair', layer: 'under', band: [18, 20] },
  coldhearth: { name: 'The Cold Hearth', layer: 'under', band: [20, 20] },
} as const satisfies Record<string, { name: string; layer: Layer; band: readonly [number, number] | null; blurb?: string }>;
export type ZoneId = keyof typeof ZONES;

// ---------------------------------------------------------------- folk
export const NPCS = {
  // The Hollow
  wren: { name: 'Wren Tallow', role: 'Lamplighter', zone: 'hollow', job: 'mainquest' },
  teasel: { name: 'Granny Teasel', role: 'Quests · levels 1–6', zone: 'hollow', job: 'quests' },
  fennick: { name: 'Fennick', role: 'Drover · levels 7–12', zone: 'hollow', job: 'quests' },
  ashby: { name: 'Old Ashby', role: 'Stone-reader · levels 13–20', zone: 'hollow', job: 'quests' },
  marigold: { name: 'Marigold Quill', role: 'Pedlar · weapons', zone: 'hollow', job: 'shop_weapons' },
  maeve: { name: 'Cinder Maeve', role: 'Charcoal burner · upgrades', zone: 'hollow', job: 'shop_upgrades' },
  bryony: { name: 'Bryony', role: 'Boar stable', zone: 'hollow', job: 'stable' },
  osier: { name: 'Osier', role: 'Basket weaver · packs', zone: 'hollow', job: 'shop_packs' },
  dunmow: { name: 'Dunmow', role: 'Innkeeper, the Kettle and Wick', zone: 'hollow', job: 'inn' },
  tuft: { name: 'Tuft', role: 'Moss spirit · trinkets', zone: 'hollow', job: 'shop_trinkets' },
  // Out in the hills (course wardens and wanderers)
  pip: { name: 'Pip Fletcher', role: 'Archery Green warden', zone: 'meadow', job: 'course' },
  hobb: { name: 'Hobb', role: 'Hob of the Crag', zone: 'ridge', job: 'course' },
  sedge: { name: 'Sedge', role: 'Bog ferryman', zone: 'bog', job: 'quests' },
  flint: { name: 'Flint Harrow', role: 'Last quarryman', zone: 'quarry', job: 'quests' },
  miller: { name: 'Meal Tom', role: 'Miller', zone: 'meadow', job: 'course' },
  // Under the hills
  rootwhistle: { name: 'Elder Rootwhistle', role: 'Root-folk elder · quests', zone: 'market', job: 'quests' },
  glim: { name: 'Glim', role: 'Lantern seller', zone: 'market', job: 'shop_market' },
  burdock: { name: 'Burdock', role: 'Root lift keeper', zone: 'market', job: 'lift' },
  nettle: { name: 'Nettle', role: 'Raft wright', zone: 'drowned', job: 'course' },
  morel: { name: 'Morel', role: 'Glowworm herd', zone: 'glowworm', job: 'quests' },
} as const satisfies Record<string, { name: string; role: string; zone: ZoneId; job: string }>;
export type NpcId = keyof typeof NPCS;

// ---------------------------------------------------------------- enemies
// `shape` is the procedural model family. Palette swaps give under-hill kin.
export const ENEMIES = {
  mossling: { name: 'Mossling', rare: 'Goldcap Mossling', zone: 'meadow', band: [1, 3], shape: 'mossling', style: 'pack ambusher', drops: ['moss_tuft', 'acorn_cap'] },
  burrback: { name: 'Burrback', rare: 'Silverquill', zone: 'meadow', band: [1, 3], shape: 'burrback', style: 'curls up and rolls', drops: ['burr', 'acorn_cap'] },
  snuffer: { name: 'Snuffer', rare: 'Brass Snuffer', zone: 'thicket', band: [4, 6], shape: 'snuffer', style: 'steals your flame', drops: ['snuffer_wick', 'cold_wax'] },
  thornhound: { name: 'Thornhound', rare: 'Rosethorn', zone: 'thicket', band: [4, 6], shape: 'hound', style: 'lunging biter', drops: ['bramble_tooth', 'burr'] },
  gloomling: { name: 'Gloomling', rare: 'Pearlcap Gloomling', zone: 'roothalls', band: [5, 8], shape: 'mossling', style: 'pale cave mossling pack', drops: ['pale_moss', 'glow_spore'] },
  bogtoad: { name: 'Bogtoad', rare: 'Jewelback Toad', zone: 'bog', band: [7, 9], shape: 'toad', style: 'tongue lash, hop slam', drops: ['toad_wart', 'reed_bundle'] },
  wisp: { name: 'Marsh Wisp', rare: 'Blue Jenny', zone: 'bog', band: [7, 9], shape: 'wisp', style: 'floats, throws cold motes', drops: ['wisp_glass', 'cold_wax'] },
  mudlurk: { name: 'Mudlurk', rare: 'Old Silt', zone: 'drowned', band: [8, 11], shape: 'toad', style: 'drowned toad, belly flop', drops: ['toad_wart', 'river_pearl'] },
  cobble: { name: 'Cobble', rare: 'Geode Cobble', zone: 'quarry', band: [10, 12], shape: 'golem', style: 'slow heavy slam', drops: ['flint_chip', 'quarry_dust'] },
  pelter: { name: 'Pebble Pelter', rare: 'Sure-shot Pelter', zone: 'quarry', band: [10, 12], shape: 'imp', style: 'throws stones from range', drops: ['flint_chip', 'sling_cord'] },
  glowmoth: { name: 'Glowmoth', rare: 'Moonmoth', zone: 'glowworm', band: [12, 15], shape: 'moth', style: 'swooping flyer', drops: ['moth_dust', 'glow_spore'] },
  galecrow: { name: 'Gale Crow', rare: 'Whitewing', zone: 'ridge', band: [13, 15], shape: 'crow', style: 'dive bomber', drops: ['crow_feather', 'bright_button'] },
  torram: { name: 'Tor Ram', rare: 'Old Goldhorn', zone: 'ridge', band: [13, 15], shape: 'ram', style: 'long charge', drops: ['ram_horn', 'wool_tuft'] },
  bogle: { name: 'Barrow Bogle', rare: 'Pale Thane', zone: 'downs', band: [16, 18], shape: 'bogle', style: 'sheet ghost with a bronze blade', drops: ['grave_ribbon', 'bronze_bit'] },
  stonewarden: { name: 'Stone Warden', rare: 'Menhir Lord', zone: 'downs', band: [16, 18], shape: 'warden', style: 'walking standing stone, shield bash', drops: ['rune_chip', 'bronze_bit'] },
  roadbogle: { name: 'Road Bogle', rare: 'The Tollkeeper', zone: 'barrowroads', band: [15, 18], shape: 'bogle', style: 'barrow road haunter', drops: ['grave_ribbon', 'rune_chip'] },
  hushling: { name: 'Hushling', rare: 'Hushling Prior', zone: 'deep', band: [18, 20], shape: 'snuffer', style: 'deep snuffer, flame thief', drops: ['snuffer_wick', 'night_thread'] },
} as const satisfies Record<string, { name: string; rare: string; zone: ZoneId; band: readonly [number, number]; shape: string; style: string; drops: readonly string[] }>;
export type EnemyId = keyof typeof ENEMIES;

// Named elites and bosses. `kind` picks the model family and move set.
export const ELITES = {
  // band gates
  burrbeard: { name: 'Burrbeard', title: 'Eldest of the Mosslings', level: 4, kind: 'mossling', zone: 'meadow', role: 'gate', gate: 'meadow→thicket' },
  brindle: { name: 'Mother Brindle', title: 'the Bramble Bitch', level: 7, kind: 'thornhound', zone: 'thicket', role: 'gate', gate: 'thicket→bog' },
  gulper: { name: 'Old Gulper', title: 'Toad of the Ford', level: 10, kind: 'bogtoad', zone: 'bog', role: 'gate', gate: 'bog→quarry' },
  rubblejack: { name: 'Rubblejack', title: 'the Walking Spoil-heap', level: 13, kind: 'cobble', zone: 'quarry', role: 'gate', gate: 'quarry→ridge' },
  bellwether: { name: 'The Bellwether', title: 'Ram of the High Pass', level: 16, kind: 'torram', zone: 'ridge', role: 'gate', gate: 'ridge→downs' },
  // scattered
  snipwick: { name: 'Snipwick', title: 'Snuffer Captain', level: 6, kind: 'snuffer', zone: 'thicket', role: 'roaming' },
  jennygreen: { name: 'Jenny Greenlight', title: 'Queen of Wisps', level: 9, kind: 'wisp', zone: 'bog', role: 'roaming' },
  crackshot: { name: 'Crackshot', title: 'the Pelter Who Never Misses', level: 12, kind: 'pelter', zone: 'quarry', role: 'roaming' },
  stormcaller: { name: 'Stormcaller', title: 'Crow of the Thunderhead', level: 15, kind: 'galecrow', zone: 'ridge', role: 'roaming' },
  longman: { name: 'The Long Man', title: 'Tallest of the Wardens', level: 18, kind: 'stonewarden', zone: 'downs', role: 'roaming' },
  moonmother: { name: 'Moonmother', title: 'Great Moth of the Deep', level: 15, kind: 'glowmoth', zone: 'glowworm', role: 'roaming' },
  // dungeon bosses
  grindle: { name: 'Grindle', title: 'King of the Sunken Mill', level: 10, kind: 'mudlurk', zone: 'drowned', role: 'boss', dungeon: 'mill' },
  foreman: { name: 'The Foreman', title: 'Who Never Finished', level: 14, kind: 'cobble', zone: 'quarry', role: 'boss', dungeon: 'giant' },
  sleeperking: { name: 'The Sleeper King', title: 'Under the Downs', level: 18, kind: 'bogle', zone: 'barrowroads', role: 'boss', dungeon: 'barrow' },
  // endgame
  oldhush: { name: 'Old Hush', title: 'the Last Snuffer', level: 20, kind: 'hushling', zone: 'coldhearth', role: 'final' },
  thornqueen: { name: 'The Thorn Queen', title: 'Heart of the Thornring', level: 20, kind: 'thornhound', zone: 'downs', role: 'endgame' },
} as const satisfies Record<string, { name: string; title: string; level: number; kind: EnemyId; zone: ZoneId; role: 'gate' | 'roaming' | 'boss' | 'final' | 'endgame'; gate?: string; dungeon?: string }>;
export type EliteId = keyof typeof ELITES;

// ---------------------------------------------------------------- weapons
export const WEAPONS = {
  staff: { name: 'Lamplighter’s Staff', kind: 'melee', unlock: 1, blurb: 'Spins its flame in a burning arc.', skill: 'Burning Arc' },
  sling: { name: 'Ember Sling', kind: 'ranged', unlock: 2, blurb: 'Lobs live coals that burst in sparks.', skill: 'Coal Scatter' },
  axe: { name: 'Woodsman’s Axe', kind: 'melee', unlock: 4, blurb: 'Honest chops and a splitting overhead.', skill: 'Timber!' },
  longbow: { name: 'Thistle Longbow', kind: 'ranged', unlock: 6, blurb: 'Tall as you are. Hold to draw.', skill: 'Thistle Volley' },
  greatsword: { name: 'Barrow Greatsword', kind: 'melee', unlock: 9, blurb: 'Old bronze, green with moss, heavy as a gate.', skill: 'Gatecrash' },
  kettle: { name: 'Cinder Kettle', kind: 'ranged', unlock: 12, blurb: 'A tinker’s pepper-pot. Sprays hot cinders.', skill: 'Boil Over' },
  billhooks: { name: 'Hedger’s Billhooks', kind: 'melee', unlock: 15, blurb: 'A pair of quick hooks for quick work.', skill: 'Hedge Trim' },
} as const satisfies Record<string, { name: string; kind: 'melee' | 'ranged'; unlock: number; blurb: string; skill: string }>;
export type WeaponId = keyof typeof WEAPONS;

// ---------------------------------------------------------------- oddments & goods
export const ODDMENTS = {
  moss_tuft: 'Moss Tuft', acorn_cap: 'Acorn Cap', burr: 'Sticky Burr', snuffer_wick: 'Snuffer Wick', cold_wax: 'Cold Wax',
  bramble_tooth: 'Bramble Tooth', pale_moss: 'Pale Moss', glow_spore: 'Glow Spore', toad_wart: 'Toad Wart', reed_bundle: 'Reed Bundle',
  wisp_glass: 'Wisp Glass', river_pearl: 'River Pearl', flint_chip: 'Flint Chip', quarry_dust: 'Quarry Dust', sling_cord: 'Sling Cord',
  moth_dust: 'Moth Dust', crow_feather: 'Crow Feather', bright_button: 'Bright Button', ram_horn: 'Ram Horn', wool_tuft: 'Wool Tuft',
  grave_ribbon: 'Grave Ribbon', bronze_bit: 'Bronze Bit', rune_chip: 'Rune Chip', night_thread: 'Night Thread', boar_tusk: 'Boar Tusk',
} as const;
export type OddmentId = keyof typeof ODDMENTS;

// Collectibles traded to Tuft the moss spirit for trinkets.
export const COLLECTIBLES = {
  dewdrop: { name: 'Bottled Dewdrop', total: 30, blurb: 'Hidden all over the hills.' },
  glowstone: { name: 'Glowstone', total: 20, blurb: 'Hidden under the hills.' },
  songstone: { name: 'Songstone', total: 9, blurb: 'One at every vista.' },
} as const;
export type CollectibleId = keyof typeof COLLECTIBLES;

// ---------------------------------------------------------------- fires
// Every lightable fire. `ring` braziers are lit in one sweep (the Nine Wicks).
export type FireKind = 'brazier' | 'beacon' | 'lantern' | 'hearth';
const fire = (zone: ZoneId, kind: FireKind, name: string) => ({ zone, kind, name });
export const FIRES = {
  hollow_pond: fire('hollow', 'brazier', 'Pondside Brazier'),
  hollow_gate: fire('hollow', 'brazier', 'Gate Brazier'),
  hollow_shrine: fire('hollow', 'brazier', 'Shrine Brazier'),
  meadow_stile: fire('meadow', 'brazier', 'Stile Brazier'),
  meadow_green: fire('meadow', 'brazier', 'Archery Green Brazier'),
  meadow_mill: fire('meadow', 'brazier', 'Millpond Brazier'),
  meadow_ford: fire('meadow', 'brazier', 'Ford Brazier'),
  thicket_edge: fire('thicket', 'brazier', 'Thicket-edge Brazier'),
  thicket_oak: fire('thicket', 'brazier', 'Great Oak Brazier'),
  thicket_canopy: fire('thicket', 'brazier', 'Canopy Brazier'),
  thicket_dell: fire('thicket', 'brazier', 'Toadstool Dell Brazier'),
  bog_causeway: fire('bog', 'brazier', 'Causeway Brazier'),
  bog_stones: fire('bog', 'brazier', 'Stepping-stone Brazier'),
  bog_mill: fire('bog', 'brazier', 'Sinkhole Brazier'),
  bog_reeds: fire('bog', 'brazier', 'Reedbed Brazier'),
  quarry_road: fire('quarry', 'brazier', 'Quarry Road Brazier'),
  quarry_floor: fire('quarry', 'brazier', 'Quarry Floor Brazier'),
  quarry_boots: fire('quarry', 'brazier', 'Giant’s Boots Brazier'),
  giant_knee: fire('quarry', 'brazier', 'Giant’s Knee Bowl'),
  giant_palm: fire('quarry', 'brazier', 'Giant’s Palm Bowl'),
  giant_shoulder: fire('quarry', 'brazier', 'Giant’s Shoulder Bowl'),
  quarry_rim: fire('quarry', 'brazier', 'Rim Brazier'),
  ridge_pass: fire('ridge', 'brazier', 'High Pass Brazier'),
  ridge_crag: fire('ridge', 'brazier', 'Hob’s Crag Brazier'),
  ridge_saddle: fire('ridge', 'brazier', 'Saddle Brazier'),
  ridge_tarn: fire('ridge', 'brazier', 'Tarn Brazier'),
  downs_wall: fire('downs', 'brazier', 'Downs Wall Brazier'),
  downs_tumble: fire('downs', 'brazier', 'Tumbledown Brazier'),
  downs_ninewicks: fire('downs', 'brazier', 'The Nine Wicks'),
  downs_barrow: fire('downs', 'brazier', 'Barrow Door Brazier'),
  thornring: fire('downs', 'brazier', 'Thornring Heart'),
  beacon_bog: fire('bog', 'beacon', 'Sedge Tor Beacon'),
  beacon_quarry: fire('quarry', 'beacon', 'Giant’s Head Beacon'),
  beacon_downs: fire('downs', 'beacon', 'Barrow Hill Beacon'),
  beacon_ridge: fire('ridge', 'beacon', 'High Beacon'),
  root_fall: fire('roothalls', 'lantern', 'Fallen-star Lantern'),
  root_arch: fire('roothalls', 'lantern', 'Root Arch Lantern'),
  root_pool: fire('roothalls', 'lantern', 'Still Pool Lantern'),
  market_hearth: fire('market', 'hearth', 'Market Hearth'),
  drowned_steps: fire('drowned', 'lantern', 'Drowned Steps Lantern'),
  drowned_hall: fire('drowned', 'lantern', 'Flooded Hall Lantern'),
  drowned_wheel: fire('drowned', 'hearth', 'Mill Hearth'),
  glow_swings: fire('glowworm', 'lantern', 'Chasm Lantern'),
  glow_sky: fire('glowworm', 'lantern', 'Glowworm Sky Lantern'),
  glow_updraft: fire('glowworm', 'lantern', 'Updraft Lantern'),
  barrow_step1: fire('barrowroads', 'brazier', 'Threshold Brazier'),
  barrow_step2: fire('barrowroads', 'brazier', 'Turning Brazier'),
  barrow_road1: fire('barrowroads', 'lantern', 'First Road Lantern'),
  barrow_step3: fire('barrowroads', 'brazier', 'Low Stair Brazier'),
  barrow_road2: fire('barrowroads', 'lantern', 'Crossroads Lantern'),
  barrow_gate: fire('barrowroads', 'brazier', 'King’s Road Brazier'),
  barrow_king: fire('barrowroads', 'hearth', 'King’s Hall Hearth'),
  deep_stair1: fire('deep', 'lantern', 'Upper Stair Lantern'),
  deep_stair2: fire('deep', 'lantern', 'Lower Stair Lantern'),
  cold_hearth: fire('coldhearth', 'hearth', 'The Cold Hearth'),
  // the last warm place before Old Hush: lighting it, or taking its flame, makes you whole (combat/hush.ts)
  hush_rest: fire('coldhearth', 'brazier', 'Last Rest Brazier'),
} as const satisfies Record<string, { zone: ZoneId; kind: FireKind; name: string }>;
export type FireId = keyof typeof FIRES;
export const BEACONS: FireId[] = ['beacon_bog', 'beacon_quarry', 'beacon_downs', 'beacon_ridge'];

// ---------------------------------------------------------------- courses
export const COURSES = {
  drift: { name: 'The Thistledown Drift', zone: 'ridge', warden: null, blurb: 'Glide off the ridge through ribbon hoops, down to a splash in the Hollow pond.', medals: [75, 60, 48] },
  boarrun: { name: 'The Boar Run', zone: 'meadow', warden: 'bryony', blurb: 'Three laps on a loaner boar: hedges, walls and the ford.', medals: [120, 100, 85] },
  archery: { name: 'The Archery Green', zone: 'meadow', warden: 'pip', blurb: 'Butts, wicker birds and rolling hay wheels. Score in 60 seconds.', medals: [300, 550, 800], scored: true },
  crag: { name: 'Hob’s Crag', zone: 'ridge', warden: 'hobb', blurb: 'Climb root holds and ledges to the lookout bench.', medals: [110, 80, 60] },
  quarryrun: { name: 'The Quarry Run', zone: 'quarry', warden: 'flint', blurb: 'Down the face by rope lift and swing, and back up again.', medals: [130, 100, 80] },
  tumbledown: { name: 'The Tumbledown', zone: 'downs', warden: null, blurb: 'See-saw logs, a hollow-log ball run and pressure stones.', medals: [100, 75, 55] },
  stones: { name: 'The Stepping Stones', zone: 'bog', warden: 'sedge', blurb: 'Dash across the bog on stones that sink if you stand still.', medals: [60, 45, 34] },
  canopy: { name: 'The Canopy Walk', zone: 'thicket', warden: null, blurb: 'Rope bridges and ladders through the crowns of the oldest oaks.', medals: [110, 85, 65] },
  millrace: { name: 'The Millrace', zone: 'meadow', warden: 'miller', blurb: 'Ride a barrel from the mill pond, over the weir, into the pool.', medals: [24, 16.9, 16.5] },
  toadstool: { name: 'The Toadstool Drop', zone: 'roothalls', warden: null, blurb: 'Bounce down a deep shaft, cap to cap, as fast as you dare.', medals: [60, 42, 30] },
  updraft: { name: 'The Updraft Hall', zone: 'glowworm', warden: 'morel', blurb: 'Thistledown under the hills: ride the warm vents up and round.', medals: [95, 75, 58] },
  swings: { name: 'The Root Swings', zone: 'glowworm', warden: null, blurb: 'Swing root to root across the glowworm chasm.', medals: [80, 60, 45] },
  rafts: { name: 'The Drowned Steps', zone: 'drowned', warden: 'nettle', blurb: 'A reed-raft race through the flooded halls.', medals: [120, 95, 78] },
} as const satisfies Record<string, { name: string; zone: ZoneId; warden: NpcId | null; blurb: string; medals: readonly [number, number, number]; scored?: boolean }>;
export type CourseId = keyof typeof COURSES;
// medals = [bronze, silver, gold]. Timed courses: seconds, lower is better.
// Scored courses (`scored: true`): points, higher is better.

// ---------------------------------------------------------------- dungeons & arena
export const DUNGEONS = {
  mill: { name: 'The Sunken Mill', zone: 'drowned', level: 9, boss: 'grindle' },
  giant: { name: 'The Unfinished Giant', zone: 'quarry', level: 13, boss: 'foreman' },
  barrow: { name: 'The Great Barrow', zone: 'barrowroads', level: 17, boss: 'sleeperking' },
} as const satisfies Record<string, { name: string; zone: ZoneId; level: number; boss: EliteId }>;
export type DungeonId = keyof typeof DUNGEONS;

export const THORNRING = { rings: 3, waves: 5, levels: [12, 16, 20] } as const;

// ---------------------------------------------------------------- places (for quests / map)
export const POIS = {
  hollow_yard: { name: 'The Yard', zone: 'hollow' }, inn: { name: 'The Kettle and Wick', zone: 'hollow' }, shrine: { name: 'The Moss Shrine', zone: 'hollow' },
  bounty_board: { name: 'Bounty Board', zone: 'hollow' }, stable: { name: 'Bryony’s Stable', zone: 'hollow' }, rootlift_top: { name: 'Root Lift', zone: 'hollow' },
  gate_north: { name: 'North Gate', zone: 'ridge' }, gate_south: { name: 'South Gate', zone: 'meadow' }, gate_east: { name: 'East Gate', zone: 'quarry' }, gate_west: { name: 'West Gate', zone: 'thicket' },
  archery_green: { name: 'The Archery Green', zone: 'meadow' }, mill_pond: { name: 'The Mill Pond', zone: 'meadow' }, boar_paddock: { name: 'The Boar Run', zone: 'meadow' }, ford: { name: 'The Ford', zone: 'meadow' }, thistle_hill: { name: 'Thistle Hill', zone: 'meadow' },
  great_oak: { name: 'The Great Oak', zone: 'thicket' }, canopy_walk: { name: 'The Canopy Walk', zone: 'thicket' }, toadstool_dell: { name: 'Toadstool Dell', zone: 'thicket' },
  stepping_stones: { name: 'The Stepping Stones', zone: 'bog' }, sinkhole: { name: 'The Sinkhole', zone: 'bog' }, sedge_tor: { name: 'Sedge Tor', zone: 'bog' },
  quarry_floor: { name: 'The Quarry Floor', zone: 'quarry' }, giant_boots: { name: 'The Giant’s Boots', zone: 'quarry' }, giant_crown: { name: 'The Giant’s Crown', zone: 'quarry' },
  hobs_crag: { name: 'Hob’s Crag', zone: 'ridge' }, high_beacon: { name: 'The High Beacon', zone: 'ridge' }, drift_start: { name: 'Thistledown Leap', zone: 'ridge' }, tarn: { name: 'The Tarn', zone: 'ridge' },
  thornring: { name: 'The Thornring', zone: 'downs' }, nine_wicks: { name: 'The Nine Wicks', zone: 'downs' }, tumbledown: { name: 'The Tumbledown', zone: 'downs' }, barrow_door: { name: 'The Great Barrow', zone: 'downs' }, barrow_hill: { name: 'Barrow Hill', zone: 'downs' },
  root_fall: { name: 'Where the Roots Part', zone: 'roothalls' }, lantern_market: { name: 'The Lantern Market', zone: 'market' }, rootlift_bottom: { name: 'Root Lift', zone: 'market' },
  glowworm_sky: { name: 'The Glowworm Sky', zone: 'glowworm' }, root_swings: { name: 'The Root Swings', zone: 'glowworm' }, updraft_hall: { name: 'The Updraft Hall', zone: 'glowworm' },
  drowned_steps: { name: 'The Drowned Steps', zone: 'drowned' }, sunken_mill: { name: 'The Sunken Mill', zone: 'drowned' },
  barrow_crossroads: { name: 'The Crossroads', zone: 'barrowroads' }, kings_hall: { name: 'The King’s Hall', zone: 'barrowroads' },
  long_stair: { name: 'The Long Stair', zone: 'deep' }, cold_hearth: { name: 'The Cold Hearth', zone: 'coldhearth' },
} as const satisfies Record<string, { name: string; zone: ZoneId }>;
export type PoiId = keyof typeof POIS;

// Script flags the world sets when a set piece or first-time moment happens.
// Quests may wait on these with a `flag` objective.
export const FLAGS = [
  'got_first_flame', 'fell_the_way_down', 'rootlift_unlocked', 'first_glide', 'boar_tamed', 'rode_stampede',
  'glowworm_sky_seen', 'wheel_seen', 'burning_arc_done', 'morning_broke', 'mistfall_begun', 'mistfall_ended',
  'walking_hill_ridden', 'rain_at_shrine', 'old_hush_beaten',
] as const;
export type FlagId = (typeof FLAGS)[number];

export const MAX_LEVEL = 20;
export const CURRENCY = 'brass acorn';

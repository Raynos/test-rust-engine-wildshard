// Hobbies (lane V): gathering, the benches and what they make, hidden caches, one puzzle per realm.
// Pure tables, no three.js or DOM. Rules live beside them in this folder: ./gather.ts (where nodes
// stand), ./caches.ts (where caches hide), ./puzzles.ts (the puzzle state machines), ./hobby.ts (the
// saved state), ./shop.ts (what each vendor sells). The world view is ./view.ts.
import type { DialogueLine, Realm, WeaponId } from '../../../cuts/types.ts';

// ------------------------------------------------------------------------------------------------
// Gathering
export type NodeKind = 'herb' | 'resin' | 'ore' | 'crystal' | 'silverleaf' | 'sap' | 'amber';
export interface NodeKindDef {
  id: NodeKind; name: string; realm: Realm;
  /** what a harvest gives, and how many (min, max) */
  item: string; yield: [number, number];
  /** a rare extra now and then */
  bonus?: { item: string; chance: number };
  /** seconds of play before it can be picked again */
  respawn: number;
  verb: string;
}
/** Seconds a harvest takes; moving or being hit cancels it. */
export const HARVEST_TIME = 1.0;
/** How far the hunter may drift during a harvest before it stops (m). */
export const HARVEST_DRIFT = 0.45;
/** How close the hunter must stand to start one (m). */
export const HARVEST_REACH = 2.3;
/** A node shows its name plate within this many metres (the brief: visible at 15 m). */
export const NODE_SEE = 15;

export const NODE_KINDS: Record<NodeKind, NodeKindDef> = {
  herb: { id: 'herb', name: 'Hollow Sage', realm: 'forest', item: 'm_sage', yield: [1, 3], respawn: 240, verb: 'Pick the sage' },
  resin: { id: 'resin', name: 'Weeping Pine', realm: 'forest', item: 'm_resin', yield: [1, 2], bonus: { item: 'm_raw_amber', chance: 0.06 }, respawn: 240, verb: 'Scrape the resin' },
  ore: { id: 'ore', name: 'Ore Seam', realm: 'mines', item: 'm_ore', yield: [1, 3], bonus: { item: 'm_brass_gear', chance: 0.05 }, respawn: 300, verb: 'Break out the ore' },
  crystal: { id: 'crystal', name: 'Glimmer Crust', realm: 'mines', item: 'm_glimmer_raw', yield: [1, 2], bonus: { item: 'm_glimmer_shard', chance: 0.08 }, respawn: 300, verb: 'Knock off the crystal' },
  silverleaf: { id: 'silverleaf', name: 'Silverleaf Sprig', realm: 'canopy', item: 'm_silverleaf', yield: [1, 2], respawn: 300, verb: 'Pluck the silverleaf' },
  sap: { id: 'sap', name: 'Sap Weep', realm: 'canopy', item: 'm_bough_sap', yield: [1, 2], bonus: { item: 'm_sap_pearl', chance: 0.04 }, respawn: 300, verb: 'Tap the sap' },
  amber: { id: 'amber', name: 'Amber Bead', realm: 'heartwood', item: 'm_heart_resin', yield: [1, 2], bonus: { item: 'm_sap_pearl', chance: 0.06 }, respawn: 360, verb: 'Prise out the amber' },
};

/** XP for one harvest at level 1 (scales with levelScale, like a discovery). */
export const HARVEST_XP = 2;

// ------------------------------------------------------------------------------------------------
// Benches: a work place that already stands in the world, found by its kit anchor (src/world/kit.ts
// ANCHORS, set by the site builders).
export type BenchId = 'lodge' | 'forge' | 'archive';
export interface BenchDef { id: BenchId; name: string; anchor: string; realm: Realm; verb: string; blurb: string }
export const BENCHES: Record<BenchId, BenchDef> = {
  lodge: { id: 'lodge', name: 'Lodge Workbench', anchor: 'bench:lodge', realm: 'forest', verb: 'Work at the bench', blurb: 'The bench on the lodge porch: a vice, a pot of glue, Bess\'s good knife.' },
  forge: { id: 'forge', name: 'Dorrik\'s Anvil', anchor: 'bench:forge', realm: 'mines', verb: 'Work at the anvil', blurb: 'The far anvil of the Great Forge. Dorrik lets friends of the hold use it.' },
  archive: { id: 'archive', name: 'Archive Table', anchor: 'bench:archive', realm: 'canopy', verb: 'Work at the archive table', blurb: 'The silver table among the songleaves. Caelith asks only that you wipe it after.' },
};
export const BENCH_REACH = 2.6;

// ------------------------------------------------------------------------------------------------
// Loads: rounds (and arrows, and bolts) that hit harder for a number of shots. One load at a time.
export type LoadId = 'amber' | 'brakken' | 'moonsilver';
export interface LoadDef { id: LoadId; name: string; shots: number; mult: number; desc: string }
export const LOADS: Record<LoadId, LoadDef> = {
  amber: { id: 'amber', name: 'Amber-Tipped Loads', shots: 12, mult: 1.2, desc: 'Resin and raw amber packed into the tips. The next 12 shots hit 20% harder.' },
  brakken: { id: 'brakken', name: 'Brakken Slugs', shots: 16, mult: 1.3, desc: 'Hold-ore cores cast at the forge. The next 16 shots hit 30% harder.' },
  moonsilver: { id: 'moonsilver', name: 'Moonsilver Loads', shots: 20, mult: 1.4, desc: 'Silverleaf ash and sap, set in amber. The next 20 shots hit 40% harder.' },
};

// ------------------------------------------------------------------------------------------------
// Weapon upgrades: three steps per gun, each worth `mult` more damage, made at a bench.
export interface UpgradeDef { tier: number; name: string; benches: BenchId[]; needs: [string, number][]; coins: number; mult: number }
export const UPGRADES: UpgradeDef[] = [
  { tier: 1, name: 'Bedded and trued', benches: ['lodge', 'forge'], needs: [['m_resin', 4], ['m_ore', 2]], coins: 60, mult: 0.06 },
  { tier: 2, name: 'Forge-tempered', benches: ['forge'], needs: [['m_ore', 6], ['m_glimmer_raw', 3]], coins: 220, mult: 0.06 },
  { tier: 3, name: 'Moon-blessed', benches: ['archive'], needs: [['m_silverleaf', 4], ['m_bough_sap', 3], ['m_heart_resin', 2]], coins: 600, mult: 0.06 },
];
/** Damage multiplier for a weapon with `tier` upgrades. */
export const upgradeMult = (tier: number): number => { let m = 1; for (let i = 0; i < tier && i < UPGRADES.length; i++) m += UPGRADES[i].mult; return m; };

// ------------------------------------------------------------------------------------------------
// Recipes. `known`: in the book from the start; otherwise learned from a cache, a puzzle or a
// vendor's recipe page (src/game/hobby/shop.ts sells 'recipe:<id>').
export type Makes = { item: string; n: number } | { load: LoadId };
export interface RecipeDef {
  id: string; name: string; benches: BenchId[];
  needs: [string, number][]; coins?: number;
  makes: Makes;
  known?: boolean;
  /** where it is learned when not known (shown in the book) */
  learn?: string;
}
export const RECIPES: RecipeDef[] = [
  { id: 'r_tonic', name: 'Pine Tonic ×2', benches: ['lodge', 'forge', 'archive'], needs: [['m_sage', 2], ['m_resin', 1]], makes: { item: 'tonic', n: 2 }, known: true },
  { id: 'r_resin_draught', name: 'Resin Draught', benches: ['lodge', 'forge', 'archive'], needs: [['m_resin', 3], ['m_sage', 2]], makes: { item: 'tonic_resin', n: 1 }, known: true },
  { id: 'r_amber_loads', name: 'Amber-Tipped Loads', benches: ['lodge', 'forge'], needs: [['m_resin', 3], ['m_raw_amber', 1]], makes: { load: 'amber' }, known: true },
  { id: 'r_sage_sachet', name: 'Sage Sachet', benches: ['lodge'], needs: [['m_sage', 6], ['m_wolf_pelt', 1]], makes: { item: 'ch_sage_sachet', n: 1 }, learn: 'Sold by Bess Carrow at the lodge' },
  { id: 'r_stonebrew', name: 'Stonebrew', benches: ['forge'], needs: [['m_ore', 2], ['m_sage', 2], ['m_glimmer_raw', 1]], makes: { item: 'tonic_stonebrew', n: 1 }, known: true },
  { id: 'r_brakken_slugs', name: 'Brakken Slugs', benches: ['forge'], needs: [['m_ore', 4], ['m_glimmer_raw', 1]], makes: { load: 'brakken' }, learn: 'Sold by Garn Ironvein in the Market Hall' },
  { id: 'r_ore_band', name: 'Brakken Band', benches: ['forge'], needs: [['m_ore', 6], ['m_brass_gear', 1]], coins: 30, makes: { item: 'ch_ore_band', n: 1 }, learn: 'Hidden in a cache in the mines' },
  { id: 'r_thane_cog', name: 'Thane\'s Cog', benches: ['forge'], needs: [['m_ore', 8], ['m_brass_gear', 2], ['m_glimmer_shard', 1]], coins: 120, makes: { item: 'ch_thane_cog', n: 1 }, learn: 'The valves of the Forge Road' },
  { id: 'r_moonwell', name: 'Moonwell Draught', benches: ['archive'], needs: [['m_silverleaf', 2], ['m_bough_sap', 2]], makes: { item: 'tonic_moonwell', n: 1 }, known: true },
  { id: 'r_moonsilver', name: 'Moonsilver Loads', benches: ['archive'], needs: [['m_silverleaf', 3], ['m_bough_sap', 2], ['m_heart_resin', 1]], makes: { load: 'moonsilver' }, learn: 'Sold by Maevis Underbough on the plaza' },
  { id: 'r_bough_knot', name: 'Bough Knot', benches: ['archive'], needs: [['m_silverleaf', 5], ['m_bough_sap', 3]], coins: 80, makes: { item: 'ch_bough_knot', n: 1 }, learn: 'The lanterns of the high bough' },
  { id: 'r_amber_eye', name: 'Amber Eye', benches: ['archive'], needs: [['m_heart_resin', 6], ['m_silverleaf', 2], ['m_sap_pearl', 1]], coins: 200, makes: { item: 'ch_amber_eye', n: 1 }, learn: 'Hidden in a cache inside the Heartpine' },
  { id: 'r_heart_ring', name: 'Heartwood Ring', benches: ['archive'], needs: [['m_heart_resin', 8], ['m_heartbark', 1], ['m_sap_pearl', 2]], coins: 400, makes: { item: 'ch_heart_ring', n: 1 }, learn: 'The rings of the Root Hall' },
];
export const RECIPE_BY_ID: Record<string, RecipeDef> = Object.fromEntries(RECIPES.map((r) => [r.id, r]));
/** XP the first time each recipe is made, at level 1. */
export const CRAFT_FIRST_XP = 10;

// ------------------------------------------------------------------------------------------------
// Hidden caches: six to a realm, each off the road near a named place, each told of by someone
// (a rumour that goes into the journal when the hunter talks with them) and marked on the map once
// the hunter is within CACHE_SENSE metres.
export const CACHE_SENSE = 40;
export const CACHE_REACH = 2.2;
/** XP for opening a cache at level 1. */
export const CACHE_XP = 25;
export interface CacheDef {
  id: string; realm: Realm; name: string;
  /** where it hides: near a location (forest), or beside a route of the realm at a share of its length */
  near: { loc: string } | { route: string; t: number };
  rumour: { npc: string; text: string };
  coins: number;
  /** the one thing worth finding: an item id, or 'recipe:<id>' */
  item: string;
}
export const CACHES: CacheDef[] = [
  // ---- the forest floor
  { id: 'cache_bridge', realm: 'forest', name: 'Jory\'s Boot Box', near: { loc: 'old_bridge' }, coins: 30, item: 'ch_antler_tine',
    rumour: { npc: 'jory', text: 'I hid my good boots by the Old Bridge. In a box. Off the road, among the alders, where Uncle Aldo won\'t look.' } },
  { id: 'cache_amber_shore', realm: 'forest', name: 'Smuggler\'s Crate', near: { loc: 'pond_n' }, coins: 40, item: 'recipe:r_sage_sachet',
    rumour: { npc: 'quartermaster', text: 'A smuggler\'s crate came ashore on the Amber Shore last spring. Nobody I know has found it. North side of the pond, up from the water.' } },
  { id: 'cache_crag', realm: 'forest', name: 'Fire-Watch Stash', near: { loc: 'cragfoot' }, coins: 45, item: 'ch_ember_coin',
    rumour: { npc: 'huntmaster', text: 'The old fire-watch kept a stash at the foot of the crag, before the Ashcloaks came. Look where the trail turns up the rock.' } },
  { id: 'cache_mossfall', realm: 'forest', name: 'Trapper\'s Box', near: { loc: 'mossfall_pool' }, coins: 50, item: 'tonic_stonebrew',
    rumour: { npc: 'ranger', text: 'A trapper used to leave a box by the pool below Mossfall. Iron-bound. He never came back for the last one.' } },
  { id: 'cache_greywood', realm: 'forest', name: 'Tanner\'s Strongbox', near: { loc: 'greywood_e' }, coins: 50, item: 'ch_bristle_knot',
    rumour: { npc: 'tanner', text: 'My father buried a strongbox at the Greybark Stand when the first hollowed came. Said he\'d mark it with a split stone.' } },
  { id: 'cache_stag', realm: 'forest', name: 'Miller\'s Dowry Chest', near: { loc: 'stag_glade' }, coins: 60, item: 'ch_wolf_fang',
    rumour: { npc: 'miller', text: 'My mother\'s dowry chest went missing on the Stag Run. Out east, in the glade where the stags rut. I stopped looking.' } },
  // ---- Brakkenhold
  { id: 'cache_mossdrift', realm: 'mines', name: 'Miner\'s Lockbox', near: { route: 'crawl', t: 0.32 }, coins: 90, item: 'recipe:r_ore_band',
    rumour: { npc: 'oldminer', text: 'My crew kept a lockbox on the crawl road, down past the moss cave, before the crawlers. The pattern for a good band is in it.' } },
  { id: 'cache_tarn', realm: 'mines', name: 'Netter\'s Chest', near: { route: 'undertarn', t: 0.55 }, coins: 100, item: 'ch_ore_band',
    rumour: { npc: 'fishwife', text: 'My cousin netted the Undertarn before the Mother woke. Left his chest on the road down to the shore. Never went back.' } },
  { id: 'cache_roost', realm: 'mines', name: 'Guano-Crusted Crate', near: { route: 'batroost', t: 0.45 }, coins: 110, item: 'tonic_stonebrew',
    rumour: { npc: 'porter', text: 'A crate fell off a cart on the way to the bat roost. It\'s still there, I\'d wager, under a hand\'s depth of droppings.' } },
  { id: 'cache_glimmer', realm: 'mines', name: 'Lamp-Seller\'s Cache', near: { route: 'glimmer', t: 0.4 }, coins: 110, item: 'ch_glimmerstone',
    rumour: { npc: 'lampwright', text: 'I hid my best crystal on the road to Glimmerdeep, so the Factor wouldn\'t tax it. Halfway down, against the wall.' } },
  { id: 'cache_foundry', realm: 'mines', name: 'Prentice\'s Hoard', near: { route: 'foundry', t: 0.6 }, coins: 90, item: 'm_brass_gear',
    rumour: { npc: 'prentice', text: 'I keep my savings on the foundry road. Don\'t tell Dorrik. It\'s by the wall where the road drops.' } },
  { id: 'cache_forgeroad', realm: 'mines', name: 'Cart-Master\'s Spares', near: { route: 'forge_w', t: 0.35 }, coins: 120, item: 'ch_thane_cog',
    rumour: { npc: 'cartmaster', text: 'Spares for the carts, in a box on the Forge Road, west of the forge. If you find it, keep the cog. Call it a fee.' } },
  // ---- Silverbough
  { id: 'cache_silk', realm: 'canopy', name: 'Weaver\'s Hope Chest', near: { route: 'ring_g2c', t: 0.62 }, coins: 150, item: 'ch_moonleaf',
    rumour: { npc: 'weaver', text: 'I left a hope chest on one of the outer decks when I was young. I was going to be married. I was not.' } },
  { id: 'cache_herb', realm: 'canopy', name: 'Herbalist\'s Seed Box', near: { route: 'ring_g4c', t: 0.3 }, coins: 150, item: 'recipe:r_moonsilver',
    rumour: { npc: 'herbalist', text: 'My old seed box is out on a ring deck, under the leaf-fall. Inside is a way of setting silver into a shot.' } },
  { id: 'cache_song', realm: 'canopy', name: 'Songkeeper\'s Coffer', near: { route: 'ring_g6b', t: 0.7 }, coins: 170, item: 'tonic_moonwell',
    rumour: { npc: 'songkeeper', text: 'There is a coffer of unsung leaves on a far deck. We were saving it for a better year.' } },
  { id: 'cache_sentinel', realm: 'canopy', name: 'Watch Chest', near: { route: 'ring_g7b', t: 0.2 }, coins: 170, item: 'ch_bough_knot',
    rumour: { npc: 'sentinel', text: 'The night watch keeps a chest out on a ring deck for the long shifts. Bread, a blanket, a charm or two.' } },
  { id: 'cache_ward', realm: 'canopy', name: 'Ward Captain\'s Box', near: { route: 'ring_g8a', t: 0.5 }, coins: 190, item: 'ch_glimmerstone',
    rumour: { npc: 'sorrel', text: 'My predecessor hid her box out on a north-western deck, past the archive bridge. She said she kept a feather in it that never fell.' } },
  { id: 'cache_lift', realm: 'canopy', name: 'Lift-Tender\'s Tin', near: { route: 'ring_g3b', t: 0.45 }, coins: 150, item: 'ch_sage_sachet',
    rumour: { npc: 'lifttender', text: 'I left a tin on a deck near the top of the lift, for whoever rode up hungry. I don\'t think anyone has.' } },
  // ---- the Heartwood
  { id: 'cache_roothall', realm: 'heartwood', name: 'First Planter\'s Casket', near: { route: 'heartchamber', t: 0.85 }, coins: 220, item: 'recipe:r_amber_eye',
    rumour: { npc: 'speaker', text: 'The first planters left a casket in the heart chamber, near where the sap lifts you on. A way of setting amber so it watches.' } },
  { id: 'cache_sapway_low', realm: 'heartwood', name: 'Climber\'s Pack', near: { route: 'sapway', t: 0.2 }, coins: 220, item: 'tonic_moonwell',
    rumour: { npc: 'archivist', text: 'An elf climbed the sapway a century ago and left her pack on the first turns. The leaves remember her name, not where she fell.' } },
  { id: 'cache_sapway_high', realm: 'heartwood', name: 'Sap-Tapper\'s Chest', near: { route: 'sapway', t: 0.78 }, coins: 260, item: 'm_sap_pearl',
    rumour: { npc: 'archivist', text: 'The old sap-tappers worked the high turns of the sapway. Their chest will be up there still.' } },
  { id: 'cache_chamber', realm: 'heartwood', name: 'Cradle-Keeper\'s Box', near: { route: 'heartchamber', t: 0.45 }, coins: 260, item: 'ch_greybark_rune',
    rumour: { npc: 'speaker', text: 'The cradle\'s keepers kept a box in the heart chamber. Bark-runes, I think. Old ones.' } },
  { id: 'cache_rings', realm: 'heartwood', name: 'Ring-Counter\'s Chest', near: { route: 'upper', t: 0.25 }, coins: 280, item: 'ch_heart_ring',
    rumour: { npc: 'songkeeper', text: 'Someone counted the upper rings once. It took a lifetime. Their chest is on the first floor of the rings.' } },
  { id: 'cache_crownstair', realm: 'heartwood', name: 'Crown-Climber\'s Cache', near: { route: 'upper', t: 0.7 }, coins: 300, item: 'm_heart_amber',
    rumour: { npc: 'herbalist', text: 'Whoever climbs to the crown leaves something on the way, for luck. High in the rings. I left a bead of amber.' } },
];

// ------------------------------------------------------------------------------------------------
// Puzzles: one to a realm, with pieces that stand already in the game (the listening stone, the
// valve, the lantern, the rune tablet: src/world/actors.ts). A note beside each tells the answer.
// 'turn': every piece has `faces` sides; E turns one a side; solved when each shows its target.
// 'order': E sets a piece going; the right order (`target`) solves it, a wrong one resets them all.
export interface PuzzleDef {
  id: string; realm: Realm; name: string;
  kind: 'turn' | 'order';
  prop: 'stone' | 'valve' | 'lantern' | 'rune';
  pieces: string[];
  /** 'turn': the names of the faces, in turning order */
  faces?: string[];
  /** 'turn', on the forest floor: the world (x, z) each face looks toward (the landmark it names) */
  faceAt?: [number, number][];
  /** 'turn': the face index each piece must show; 'order': piece indices in the order to use them */
  target: number[];
  note: { title: string; lines: DialogueLine[] };
  reward: { coins: number; items: string[] };
  /** where it stands: beside a location (forest), or on a route of the realm at a share of its length */
  near: { loc: string } | { route: string; t: number };
}
/** XP for solving a puzzle at level 1. */
export const PUZZLE_XP = 80;
export const PUZZLE_REACH = 2.4;
export const PUZZLES: PuzzleDef[] = [
  {
    id: 'pz_stones', realm: 'forest', name: 'The Turning Stones', kind: 'turn', prop: 'stone',
    pieces: ['The Eldest Stone', 'The Middle Stone', 'The Youngest Stone'],
    faces: ['the Heartpine', 'Hollow Lodge', 'Cinder Lookout', 'Mossfall'],
    faceAt: [[0, 0], [-58, 116], [-152, -146], [150, -150]],   // (src/world/layout.ts MANA, POIS lodge, CRAG, POIS falls)
    target: [0, 1, 2],
    note: { title: 'A carving on a flat stone', lines: [
      { who: 'The carving', text: 'Three stones, three watchers. Turn them, and they will open the ground.' },
      { who: 'The carving', text: 'The eldest looks to the tree that is older than all of us.' },
      { who: 'The carving', text: 'The middle one to the hearth of the hunters.' },
      { who: 'The carving', text: 'The youngest to the high fire on the crag.' },
    ] },
    reward: { coins: 120, items: ['ch_ash_fletch', 'tonic_resin', 'tonic_resin'] },
    near: { loc: 'camp2' },
  },
  {
    id: 'pz_valves', realm: 'mines', name: 'The Forge Road Valves', kind: 'order', prop: 'valve',
    pieces: ['Bellows valve', 'Quench valve', 'Hearth valve', 'Drain valve'],
    target: [3, 1, 0, 2],
    note: { title: 'A pressure chart, nailed to the rock', lines: [
      { who: 'The chart', text: 'TO OPEN THE STORE: bleed the pipes in this order, or they lock.' },
      { who: 'The chart', text: 'First the drain. Then the quench. Then the bellows. Last of all the hearth.' },
      { who: 'The chart', text: 'Wrong order: they will spin shut. Start again. (Signed, D. E.)' },
    ] },
    reward: { coins: 300, items: ['recipe:r_thane_cog', 'tonic_stonebrew', 'tonic_stonebrew'] },
    near: { route: 'forge_w', t: 0.75 },
  },
  {
    id: 'pz_lanterns', realm: 'canopy', name: 'The Night Lanterns', kind: 'order', prop: 'lantern',
    pieces: ['Dusk lantern', 'Star lantern', 'Moon lantern', 'Owl lantern', 'Dawn lantern'],
    target: [0, 1, 2, 3, 4],
    note: { title: 'A songleaf pinned to a post', lines: [
      { who: 'The songleaf', text: 'Light the lanterns as the night is lived: dusk first, and the first star after.' },
      { who: 'The songleaf', text: 'Then the moon, then the hour of the owl, and dawn at the last.' },
      { who: 'The songleaf', text: 'Light one out of its hour and the wind will put them all out.' },
    ] },
    reward: { coins: 450, items: ['recipe:r_bough_knot', 'tonic_moonwell', 'tonic_moonwell'] },
    near: { route: 'ring_g1a', t: 0.4 },
  },
  {
    id: 'pz_rings', realm: 'heartwood', name: 'The Root Hall Runes', kind: 'turn', prop: 'rune',
    pieces: ['The rune of roots', 'The rune of rings', 'The rune of the crown'],
    faces: ['the seed', 'the root', 'the ring', 'the crown'],
    target: [1, 2, 3],
    note: { title: 'Lines cut in the Root Hall\'s wall', lines: [
      { who: 'The wall', text: 'From the seed, a root. From the root, a ring. From the ring, a crown.' },
      { who: 'The wall', text: 'Turn each rune to the thing it is named for, and the hall will open its keeping.' },
    ] },
    reward: { coins: 600, items: ['recipe:r_heart_ring', 'ch_amber_eye'] },
    near: { route: 'roothall', t: 0.3 },
  },
];
export const PUZZLE_BY_ID: Record<string, PuzzleDef> = Object.fromEntries(PUZZLES.map((p) => [p.id, p]));

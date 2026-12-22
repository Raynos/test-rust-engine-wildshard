// Hand-placed collectibles. (x,z) only; the world builder resolves y from the terrain (or from
// the massif / landmark the `place` names). Put them where exploring pays: crests, mesa tops,
// slide run-outs, pools, inside ruins.

import type { CollectibleDef, CollectMilestone } from '../../../cuts/types.ts';
import { milestoneXp } from '../xp.ts';
import { onTop } from '../runtime.ts';

type Row = [x: number, z: number, place: CollectibleDef['place'], biome: CollectibleDef['biome'], hint: string];

const SHARD_ROWS: Row[] = [
  // Great Erg (10)
  [-196, 104, 'ridge_crest', 'erg', 'High on the Razor\'s southern shoulder'],
  [-146, 160, 'ridge_crest', 'erg', 'On the Razor\'s crest, past the summit'],
  [-128, 188, 'ridge_crest', 'erg', 'Where the Razor starts to fall away south'],
  [-98, 84, 'ridge_crest', 'erg', 'Top of the Younger Sister'],
  [-112, 110, 'high', 'erg', 'On the crown of Threadneedle Arch. Whip up, or launch from the Razor'],
  [-84, 62, 'pool', 'erg', 'At the bottom of the Dry Sister\'s pool'],
  [-232, 176, 'ridge_crest', 'erg', 'Crest of the far western dune'],
  [-222, 120, 'ground', 'erg', 'In Old Clatter\'s scrape. Mind the owner'],
  [-90, 100, 'ground', 'erg', 'At the very end of the long slide off the Razor'],
  [-52, 216, 'ridge_crest', 'erg', 'Crest of the southern dune by the Salt Road'],
  // Wormgrave (8)
  [-182, -166.5, 'high', 'wormgrave', 'In the Skull\'s eye socket, where Mother Carrion nests'],
  [-148, -151, 'ground', 'wormgrave', 'Beside the broken spine under the tallest ribs of the Rib Walk'],
  [-212, -128, 'ridge_crest', 'wormgrave', 'Crest of the ash dune west of the Skull'],
  [-124, -62, 'ridge_crest', 'wormgrave', 'Crest of the low ash dune by the Bone Road'],
  [-92, -200, 'mesa_top', 'wormgrave', 'On the Kite-Mother\'s butte, behind her shelter'],
  [-52, -112, 'ruin', 'wormgrave', 'Inside the Hull, under the keel'],
  [-76, -216, 'ridge_crest', 'wormgrave', 'Crest of the northern ash dune'],
  [-206, -206, 'ground', 'wormgrave', 'In Marrowjaw\'s den'],
  // Glass Flats (6)
  [118, 188, 'ground', 'glass', 'Among the glass trees of the Fulgur Wood'],
  [150, 132, 'ground', 'glass', 'Dead centre of the Mirror'],
  [176, 172, 'ruin', 'glass', 'At the Glass Spire\'s foot'],
  [208, 210, 'ground', 'glass', 'In the Prism Tyrant\'s circle'],
  [236, 210, 'ridge_crest', 'glass', 'On the dune at the Flats\' far corner'],
  [102, 104, 'ridge_crest', 'glass', 'On the pale salt between the Sink and the Flats'],
  // Redwall (7)
  [130, -62, 'mesa_top', 'redwall', 'On the Pulpit, west edge'],
  [206, -62, 'mesa_top', 'redwall', 'On the northern mesa'],
  [172, 34, 'ground', 'redwall', 'Halfway along the Narrows'],
  [212, -54, 'pool', 'redwall', 'In the Hidden Pool'],
  [190, -20, 'high', 'redwall', 'On the butte above the Red Gate arch'],
  [236, -24, 'mesa_top', 'redwall', 'On the lone eastern butte'],
  [214, 40, 'mesa_top', 'redwall', 'On the roof of Kestrel Hold'],
  // The Sleeper's Shadow (4)
  [62, -148, 'ruin', 'sleeper', 'In the centre of the Listeners'],
  [48, -176, 'ridge_crest', 'sleeper', 'Crest of the dune under the mountain'],
  [100, -214, 'ground', 'sleeper', 'In the scree at the mountain\'s foot'],
  [92, -150, 'ground', 'sleeper', 'In the mountain\'s shadow, behind a fallen slab'],
  // Lastwater and the open sand (5)
  [-36, -14, 'high', 'oasis', 'At the watch-post on Lastwater Rock'],
  [-28, 25, 'pool', 'oasis', 'In the shallows along the southwest bank of the Well-Pool'],
  [6, 40, 'ruin', 'oasis', 'In the old wall behind Brask\'s forge'],
  [56, -66, 'high', 'road', 'On top of Farseer Rock'],
  [-118, 22, 'ground', 'road', 'Under the waymarker on the Bone Road'],
];

export const SHARDS: CollectibleDef[] = SHARD_ROWS.map(([x, z, place, biome, hint], i) => ({
  id: `shard_${String(i + 1).padStart(2, '0')}`, kind: 'shard', name: 'Signal Shard', x, z, place, biome, hint,
}));

const TABLET_ROWS: Row[] = [
  [-30, 26, 'ruin', 'oasis', 'In the old well-house ruin by the Well-Pool'],
  [20, 168, 'ruin', 'road', 'A roadside shrine below First Sight'],
  [-114, 116, 'ruin', 'erg', 'Under Threadneedle Arch'],
  [-182, 202, 'ruin', 'erg', 'Half buried at the Erg Spire\'s foot'],
  [-202, 24, 'ground', 'erg', 'At the bottom of Singer\'s Cradle'],
  [-178, -164, 'ruin', 'wormgrave', 'Inside the Skull, through the jaw'],
  [-134, -112, 'ruin', 'wormgrave', 'Between the ribs at the Marrow Spire'],
  [124, 196, 'ruin', 'glass', 'In the heart of the Fulgur Wood'],
  [148, -46, 'mesa_top', 'redwall', 'On the Pulpit, beside the High Spire'],
  [220, -48, 'pool', 'redwall', 'Behind the palms at the Hidden Pool'],
  [66, -152, 'ruin', 'sleeper', 'At the foot of the tallest Listener'],
  [74, 158, 'underground', 'road', 'In the Undercroft, on the Choir Loft parapet'],
];

export const TABLETS_PLACED: CollectibleDef[] = TABLET_ROWS.map(([x, z, place, biome, hint], i) => ({
  id: `tablet_${String(i + 1).padStart(2, '0')}`, kind: 'tablet', name: `Echo Tablet ${i + 1}`, x, z, place, biome, hint,
  ref: String(i + 1), ...(place === 'underground' ? { y: -68 } : {}),
}));

export const VISTAS: CollectibleDef[] = [
  { id: 'vista_first_sight', kind: 'vista', name: 'First Sight', x: 15, z: 186, place: 'ridge_crest', biome: 'road', ref: 'first_sight', hint: 'The saddle on the Salt Road' },
  { id: 'vista_razor_crest', kind: 'vista', name: 'The Razor\'s Edge', x: -168, z: 134, place: 'ridge_crest', biome: 'erg', ref: 'razor_crest', hint: 'The tallest crest in the zone' },
  { id: 'vista_mirror', kind: 'vista', name: 'The Mirror', x: 150, z: 132, place: 'ground', biome: 'glass', ref: 'mirror_heart', hint: 'The dead-flat heart of the Glass Flats' },
  { id: 'vista_pulpit', kind: 'vista', name: 'The Pulpit', x: 142, z: -52, place: 'mesa_top', biome: 'redwall', ref: 'pulpit', minY: onTop('mesa_pulpit'), hint: 'Top of the Pulpit mesa' },
  { id: 'vista_farseer', kind: 'vista', name: 'Farseer Rock', x: 56, z: -66, place: 'high', biome: 'road', ref: 'farseer', minY: onTop('farseer'), hint: 'The watch-post on the needle' },
  { id: 'vista_lastwater_rock', kind: 'vista', name: 'Lastwater Watch', x: -36, z: -14, place: 'high', biome: 'oasis', minY: onTop('lastwater_rock'), hint: 'The watch-post on Lastwater Rock' },
  { id: 'vista_skull_brow', kind: 'vista', name: 'The Skull\'s Brow', x: -182, z: -172, place: 'high', biome: 'wormgrave', minAbove: 10, hint: 'On top of the eldest Singer\'s skull' },
  { id: 'vista_kite_perch', kind: 'vista', name: 'Kite-Mother\'s Perch', x: -92, z: -200, place: 'mesa_top', biome: 'wormgrave', minY: onTop('kite_roost'), hint: 'Top of the Roost butte' },
];

const CACHE_ROWS: [number, number, CollectibleDef['place'], CollectibleDef['biome'], 1 | 2 | 3, string][] = [
  [-30, 150, 'ground', 'erg', 1, 'In the lee of a dune west of the Salt Road'],
  [-160, 100, 'ground', 'erg', 1, 'At the windward foot of the Razor'],
  [-236, 62, 'ridge_crest', 'erg', 2, 'On the crest above the western road gate'],
  [-120, 214, 'ground', 'erg', 2, 'Where the Razor\'s tail runs out'],
  [-60, 120, 'ground', 'erg', 1, 'Between the Younger Sister and the road'],
  [-220, -96, 'ridge_crest', 'wormgrave', 2, 'On the ash crest west of the Bone Road'],
  [-110, -150, 'ground', 'wormgrave', 2, 'Under a fallen rib east of the Rib Walk'],
  [-176, -160, 'underground', 'wormgrave', 3, 'Deep in the Skull, past the jaw'],
  [-70, -60, 'ground', 'wormgrave', 1, 'At the edge of the ash, north of the well'],
  [90, 170, 'ground', 'glass', 2, 'Under the salt crust west of the Fulgur Wood'],
  [200, 150, 'ground', 'glass', 2, 'Beside a lightning scar on the eastern Flats'],
  [160, 222, 'ground', 'glass', 3, 'Under a glass tree on the southern Flats'],
  [170, -90, 'ground', 'redwall', 2, 'On a slot-canyon floor north of the Pulpit'],
  [232, 72, 'ground', 'redwall', 3, 'Behind Kestrel Hold, where the raiders hide their pay'],
  [152, 40, 'mesa_top', 'redwall', 2, 'On top of the Narrows\' western wall'],
  [30, -200, 'ground', 'sleeper', 2, 'In a hollow beside the Pilgrim Road'],
  [90, -120, 'ground', 'sleeper', 3, 'Under the first scree fan below the mountain'],
  [60, 40, 'ground', 'road', 1, 'Halfway between the well and the Sink'],
  [-200, 0, 'ground', 'road', 1, 'By the Bone Road, near the western gate'],
  [44, -34, 'ground', 'road', 1, 'North-east of the well, in the lee of a dune'],
];

export const CACHES: CollectibleDef[] = CACHE_ROWS.map(([x, z, place, biome, tier, hint], i) => ({
  id: `cache_${String(i + 1).padStart(2, '0')}`, kind: 'cache', name: ['', 'Buried Cache', 'Sealed Cache', 'Banner Strongbox'][tier],
  x, z, place, biome, tier, hint, ...(place === 'underground' ? { y: -6 } : {}),
}));

export const COLLECTIBLES: CollectibleDef[] = [...SHARDS, ...TABLETS_PLACED, ...VISTAS, ...CACHES];

/** What a cache holds, by tier: gold range and a pool of items (one is picked per cache). */
export const CACHE_LOOT: Record<1 | 2 | 3, { gold: [number, number]; items: string[] }> = {
  1: { gold: [20, 45], items: ['date_bread', 'salt_cake', 'kite_jerky'] },
  2: { gold: [70, 120], items: ['bitter_coffee', 'grit_salve', 'fire_oil'] },
  3: { gold: [180, 260], items: ['charm_jackal_tooth', 'charm_kite_feather', 'charm_fulgurite', 'charm_sandglass'] },
};

export const COLLECT_MILESTONES: CollectMilestone[] = [
  { kind: 'shard', count: 10, title: 'Ten Shards', rewards: { xp: milestoneXp(5), gold: 100 } },
  { kind: 'shard', count: 20, title: 'Twenty Shards', rewards: { xp: milestoneXp(8), items: ['charm_singer_scale'] } },
  { kind: 'shard', count: 30, title: 'Thirty Shards', rewards: { xp: milestoneXp(11), gold: 400 } },
  { kind: 'shard', count: 40, title: 'Every Shard', rewards: { xp: milestoneXp(14), gold: 1000, flags: { all_shards: true } } },
  { kind: 'tablet', count: 12, title: 'The Whole Story', rewards: { xp: milestoneXp(12), gold: 300, flags: { all_tablets: true } } },
  { kind: 'vista', count: 8, title: 'Seen It All', rewards: { xp: milestoneXp(10), gold: 300, flags: { all_vistas: true } } },
  { kind: 'cache', count: 10, title: 'Half the Caches', rewards: { xp: milestoneXp(8), gold: 250 } },
  { kind: 'cache', count: 20, title: 'Every Cache', rewards: { xp: milestoneXp(13), gold: 800, flags: { all_caches: true } } },
];

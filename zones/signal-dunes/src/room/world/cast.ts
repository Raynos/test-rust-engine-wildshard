// The cast and the armoury: stable IDs + creative direction shared by every system.
// Pure data. Numbers for balance (hp, damage, prices, xp) live in src/rpg; visuals in src/entities.
// IDs here are a contract: do not rename them.

import type { BiomeId } from './zone.ts';
import { IMRA_WRECK } from './wreckOpening.ts';

// ---------------------------------------------------------------------------------------------
// Enemies
// ---------------------------------------------------------------------------------------------

export type EnemyArchetype =
  | 'crawler'   // low many-legged melee (skitter, glassling, torspawn)
  | 'hound'     // fast pack hunter that circles and lunges
  | 'burrower'  // travels under loose sand as a fin, erupts to bite; only on sand/ash
  | 'flyer'     // circles overhead, dives; best shot down or whipped out of the air
  | 'humanoid'  // melee fighter with blocks and combos
  | 'shooter'   // humanoid marksman: keeps range, telegraphed shots
  | 'rider'     // humanoid on a camel: charges with a lance; whip pulls the rider off
  | 'brute'     // big slow heavy hitter with a weak point
  | 'caster'    // floating ranged construct
  | 'charger';  // big horned beast: paws the sand, charges in a straight line; dodge and it overruns

export interface EnemyDef {
  id: string;
  name: string;
  archetype: EnemyArchetype;
  biomes: BiomeId[];
  levels: [number, number];
  /** Rare variant: same rig, palette swap + one extra trick. ~6% of spawns. */
  rare: { id: string; name: string; trick: string };
  blurb: string;
}

export const ENEMIES: EnemyDef[] = [
  { id: 'skitter', name: 'Sand Skitterer', archetype: 'crawler', biomes: ['erg', 'road'], levels: [1, 4],
    rare: { id: 'skitter_gilded', name: 'Gilded Skitterer', trick: 'drops double coin; kicks sand that blinds briefly' },
    blurb: 'Knee-high, six-legged, hungry. Burrows under loose sand and erupts in threes.' },
  { id: 'duneray', name: 'Dune Ray', archetype: 'flyer', biomes: ['erg', 'road', 'glass'], levels: [3, 8],
    rare: { id: 'duneray_sunback', name: 'Sunback Ray', trick: 'its swoop drags a wake of blinding sand' },
    blurb: 'Rides the crest-wind like a kite of skin. Swoops from the dune tops.' },
  { id: 'strider', name: 'Horned Strider', archetype: 'charger', biomes: ['erg', 'wormgrave', 'glass'], levels: [6, 11],
    rare: { id: 'strider_ironhorn', name: 'Ironhorn Strider', trick: 'does not stop after a charge: wheels round and comes again' },
    blurb: 'Stilt-legged, horned, short-tempered. It paws the sand once. Move.' },
  { id: 'jackal', name: 'Dust Jackal', archetype: 'hound', biomes: ['erg', 'wormgrave', 'road'], levels: [2, 6],
    rare: { id: 'jackal_pale', name: 'Pale Howler', trick: 'howl buffs the pack and calls two more' },
    blurb: 'Lean pack hunters. They circle until one of you gets tired.' },
  { id: 'burrower', name: 'Finback', archetype: 'burrower', biomes: ['erg'], levels: [4, 7],
    rare: { id: 'burrower_gilt', name: 'Gilt Finback', trick: 'double lunge' },
    blurb: 'A fin cutting the dune face. Stand on rock, or keep moving.' },
  { id: 'kite', name: 'Carrion Kite', archetype: 'flyer', biomes: ['wormgrave', 'sleeper'], levels: [5, 9],
    rare: { id: 'kite_storm', name: 'Stormwing Kite', trick: 'dive leaves a line of static that shocks' },
    blurb: 'Leather wings wide as a tent. Patient.' },
  { id: 'bonepicker', name: 'Bonepicker', archetype: 'humanoid', biomes: ['wormgrave'], levels: [5, 9],
    rare: { id: 'bonepicker_elder', name: 'Bonepicker Elder', trick: 'throws bone javelins; rallies others' },
    blurb: 'Scavengers who wear what the Singers left behind.' },
  { id: 'glassling', name: 'Glassling', archetype: 'crawler', biomes: ['glass'], levels: [8, 10],
    rare: { id: 'glassling_prism', name: 'Prism Glassling', trick: 'splits into two smaller ones on death' },
    blurb: 'Shards that learned to walk. They shatter beautifully.' },
  { id: 'golem', name: 'Fulgurite Golem', archetype: 'brute', biomes: ['glass'], levels: [9, 11],
    rare: { id: 'golem_stormheart', name: 'Stormheart Golem', trick: 'calls lightning on its slam' },
    blurb: 'Lightning-glass around a core that still crackles. Break the core.' },
  { id: 'raider', name: 'Hollow Banner Raider', archetype: 'humanoid', biomes: ['redwall', 'road'], levels: [9, 13],
    rare: { id: 'raider_duelist', name: 'Banner Duelist', trick: 'parries and ripostes; faster combo' },
    blurb: 'Road-takers under a flag with a hole cut out of it.' },
  { id: 'marksman', name: 'Hollow Banner Marksman', archetype: 'shooter', biomes: ['redwall'], levels: [10, 13],
    rare: { id: 'marksman_deadeye', name: 'Banner Deadeye', trick: 'shots pierce cover-less targets twice as hard; relocates' },
    blurb: 'Watch for the glint on the canyon rim.' },
  { id: 'rider', name: 'Banner Lancer', archetype: 'rider', biomes: ['redwall', 'road'], levels: [9, 13],
    rare: { id: 'rider_gilded', name: 'Gilded Lancer', trick: 'armoured camel: must be whipped off, cannot be shot off' },
    blurb: 'Camel cavalry. A good whip-arm turns them into infantry.' },
  { id: 'warden', name: 'Vault Warden', archetype: 'brute', biomes: [], levels: [11, 13],
    rare: { id: 'warden_gilded', name: 'Gilded Warden', trick: 'shield faces you; hit it from behind' },
    blurb: 'Undercroft sentinels. Still on duty.' },
  { id: 'echo', name: 'Echo', archetype: 'caster', biomes: [], levels: [11, 13],
    rare: { id: 'echo_discord', name: 'Discord', trick: 'its ring of sound reverses then expands again' },
    blurb: 'A sound that kept going after its source stopped.' },
  { id: 'torspawn', name: 'Torspawn', archetype: 'crawler', biomes: ['sleeper'], levels: [13, 15],
    rare: { id: 'torspawn_heart', name: 'Heartstone Torspawn', trick: 'explodes in shrapnel on death' },
    blurb: 'Rock that falls off the mountain and gets up again.' },
];

export interface EliteDef {
  id: string;
  name: string;
  title: string;
  base: string; // EnemyDef id
  level: number;
  x: number;
  z: number;
  blurb: string;
  /** Health as a share of an elite's usual. An elite the main quest makes you kill is not a
   *  ninety-blow duel for someone who came straight down the story a few levels short. */
  hp?: number;
}

/** Named elites, scattered. Each is a bounty target and drops a guaranteed rare. */
export const ELITES: EliteDef[] = [
  { id: 'old_clatter', name: 'Old Clatter', title: 'the Dune King', base: 'skitter', level: 5, x: -222, z: 128,
    blurb: 'A skitter the size of a cart, shell scarred white.' },
  { id: 'greyfin', name: 'Greyfin', title: 'Terror of the Salt Road', base: 'burrower', level: 7, x: -64, z: 196,
    blurb: 'It has taken three caravans. It likes camels.' },
  { id: 'marrowjaw', name: 'Marrowjaw', title: 'Alpha of the Grave', base: 'jackal', level: 8, x: -206, z: -206,
    blurb: 'Leads the biggest pack in the Wormgrave.' },
  { id: 'mother_carrion', name: 'Mother Carrion', title: 'Queen of Kites', base: 'kite', level: 9, x: -182, z: -172,
    blurb: 'Roosts in the eye socket of the Skull.' },
  { id: 'old_longhorn', name: 'Old Longhorn', title: 'the Dune Breaker', base: 'strider', level: 10, x: 118, z: 84,
    blurb: 'One horn, taller than a tent pole. Has never lost a charge.' },
  { id: 'prism_tyrant', name: 'The Prism Tyrant', title: 'Glass Sovereign', base: 'golem', level: 11, x: 208, z: 210,
    blurb: 'A golem grown around a whole lightning strike.' },
  { id: 'deadeye_vane', name: 'Deadeye Vane', title: 'the Rim-Watcher', base: 'marksman', level: 12, x: 214, z: 60,
    blurb: 'Has never missed twice.' },
  { id: 'captain_rusk', name: 'Captain Rusk', title: 'Lance of the Hollow Banner', base: 'rider', level: 10, x: 190, z: -2,
    blurb: 'Holds the Red Gate and the key to the Pulpit.', hp: 0.55 },
  { id: 'heartstone', name: 'Heartstone', title: 'First of the Fallen', base: 'torspawn', level: 14, x: 62, z: -148,
    blurb: 'It stands in the ring of Listeners, listening too.' },
];

/** Dungeon boss and the zone's final boss. */
export const BOSSES = {
  cantor: { id: 'cantor', name: 'The Cantor', title: 'Keeper of the Fifth Voice', level: 12,
    blurb: 'The Undercroft\'s conductor: a four-armed warden that fights in time to the Signal.' },
  sleeper: { id: 'sleeper', name: 'Uzur-Tor', title: 'the Mountain That Walks', level: 15,
    blurb: 'The mountain on every map of the Signal Dunes. The spires were its lullaby.' },
} as const;

// ---------------------------------------------------------------------------------------------
// NPCs
// ---------------------------------------------------------------------------------------------

export type NpcRole =
  | 'quest' | 'whipmaker' | 'weaponsmith' | 'provisioner' | 'drover' | 'bounty' | 'lore' | 'ambient';

export interface NpcDef {
  id: string;
  name: string;
  title: string;
  role: NpcRole;
  /** Home position and facing. */
  x: number;
  z: number;
  yaw: number;
  /** Look: used by the character builder. */
  look: 'caravaner' | 'warden' | 'crafter' | 'smith' | 'merchant' | 'drover' | 'hermit' | 'scholar' | 'saltcutter' | 'raider' | 'pilgrim' | 'villager';
  blurb: string;
}

export const NPCS: NpcDef[] = [
  { id: 'imra', name: 'Imra Voss', title: 'Caravan Master', role: 'quest', ...IMRA_WRECK, look: 'caravaner',
    blurb: 'Ran the Salt Road for twenty years. Lost her whole string of camels this morning.' },
  { id: 'rahe', name: 'Tamsin Rahe', title: 'Warden of Lastwater', role: 'quest', x: -4, z: 4, yaw: 3.0, look: 'warden',
    blurb: 'Keeps the well, the peace and the count of who does not come back.' },
  { id: 'nettle', name: 'Old Nettle', title: 'Whip-Maker', role: 'whipmaker', x: -24, z: 2, yaw: 1.9, look: 'crafter',
    blurb: 'Braids lashes from Singer-gut. Says a good whip is a rope that listens.' },
  { id: 'brask', name: 'Brask Irontongue', title: 'Arms & Edge', role: 'weaponsmith', x: 8, z: 22, yaw: -1.9, look: 'smith',
    blurb: 'Sells steel, strings and long guns. Never sells you the wrong one twice.' },
  { id: 'fenn', name: 'Dalia Fenn', title: 'Waterseller', role: 'provisioner', x: -12, z: 30, yaw: 0.2, look: 'merchant',
    blurb: 'Water, salt-cake, shot and arrows. Prices go up with the wind.' },
  { id: 'hask', name: 'Hask', title: 'Drover', role: 'drover', x: 16, z: 6, yaw: -2.4, look: 'drover',
    blurb: 'Breeds the only camels worth riding into the Erg.' },
  { id: 'onnoway', name: 'Per Onnoway', title: 'Archivist of the Spires', role: 'quest', x: -16, z: -6, yaw: 2.7, look: 'scholar',
    blurb: 'Has been translating one wall for eleven years.' },
  { id: 'ysolde', name: 'Kite-Mother Ysolde', title: 'Hermit of the Roost', role: 'quest', x: -92, z: -198, yaw: 0.6, look: 'hermit',
    blurb: 'The last person alive who has ridden a Singer and kept both legs.' },
  { id: 'jun', name: 'Jun Marrow', title: 'Saltcutter Foreman', role: 'quest', x: 104, z: 128, yaw: -0.8, look: 'saltcutter',
    blurb: 'Cuts salt between lightning strikes. Counts under his breath.' },
  { id: 'kesh', name: 'Kesh', title: 'Banner Deserter', role: 'quest', x: 172.3, z: 81.4, yaw: -2.9, look: 'raider',
    blurb: 'Cut the hole out of his own flag and walked.' },
  { id: 'pilgrim', name: 'The Listening Pilgrim', title: '', role: 'lore', x: 60, z: -133, yaw: -0.6, look: 'pilgrim',
    blurb: 'Sits with the standing stones. Says the mountain breathes once a year.' },
  { id: 'board', name: 'Bounty Board', title: 'Lastwater', role: 'bounty', x: 2, z: 12, yaw: 0, look: 'villager',
    blurb: 'Nailed notices, most of them old.' },
];

// ---------------------------------------------------------------------------------------------
// Weapons. Three equip slots: `melee`, `whip` (always on its own button), `ranged`.
// Drawing the ranged weapon puts the game in first person; holstering returns to third.
// ---------------------------------------------------------------------------------------------

export type WeaponClass =
  | 'scimitar' // balanced 3-hit combo, spin finisher
  | 'spear'    // long thrusts, lunge, sweep
  | 'daggers'  // very fast 5-hit, dash-through
  | 'maul'     // slow 2-hit, ground slam shockwave
  | 'whip'     // long reach crack; grapples rock lips; pulls riders off camels and flyers out of the air
  | 'bow'      // hold to draw, release to loose; arcing arrows
  | 'rifle'    // slow, hitscan, scoped, heavy recoil
  | 'repeater'; // hand crossbow: rapid bolts

export type WeaponSlot = 'melee' | 'whip' | 'ranged';

export const WEAPON_CLASS_SLOT: Record<WeaponClass, WeaponSlot> = {
  scimitar: 'melee', spear: 'melee', daggers: 'melee', maul: 'melee', whip: 'whip',
  bow: 'ranged', rifle: 'ranged', repeater: 'ranged',
};

export interface WeaponSeed {
  id: string;
  name: string;
  cls: WeaponClass;
  /** Level at which it is appropriate. */
  level: number;
  rarity: 'common' | 'fine' | 'rare' | 'epic' | 'legend';
  source: string;
  flavor: string;
}

export const WEAPONS: WeaponSeed[] = [
  // Scimitars
  { id: 'scimitar_worn', name: 'Worn Scimitar', cls: 'scimitar', level: 1, rarity: 'common', source: 'start', flavor: 'Notched, sand-scoured, yours.' },
  { id: 'scimitar_saltsteel', name: 'Saltsteel Scimitar', cls: 'scimitar', level: 5, rarity: 'fine', source: 'shop:brask', flavor: 'Quenched in brine. Holds an edge and a grudge.' },
  { id: 'scimitar_duskfang', name: 'Duskfang', cls: 'scimitar', level: 10, rarity: 'rare', source: 'elite:captain_rusk', flavor: 'Curved like the last light on a dune.' },
  { id: 'scimitar_longsignal', name: 'The Long Signal', cls: 'scimitar', level: 15, rarity: 'legend', source: 'boss:sleeper', flavor: 'It hums the fifth voice when drawn.' },
  // Spears
  { id: 'spear_reed', name: 'Reed Spear', cls: 'spear', level: 3, rarity: 'common', source: 'shop:brask', flavor: 'Light. Longer than the thing trying to bite you.' },
  { id: 'spear_ribbone', name: 'Ribbone Pike', cls: 'spear', level: 7, rarity: 'fine', source: 'quest:wormgrave', flavor: 'Cut from a Singer\'s smallest rib.' },
  { id: 'spear_stormglass', name: 'Stormglass Lance', cls: 'spear', level: 11, rarity: 'rare', source: 'elite:prism_tyrant', flavor: 'A single frozen lightning strike.' },
  // Daggers
  { id: 'daggers_sister', name: 'Sister Knives', cls: 'daggers', level: 4, rarity: 'common', source: 'shop:brask', flavor: 'One for the throat, one for the purse strings.' },
  { id: 'daggers_fulgur', name: 'Fulgur Fangs', cls: 'daggers', level: 9, rarity: 'rare', source: 'elite:marrowjaw', flavor: 'Glass teeth. Never dull, never quiet.' },
  // Mauls
  { id: 'maul_mason', name: "Mason's Maul", cls: 'maul', level: 6, rarity: 'fine', source: 'shop:brask', flavor: 'Built Lastwater. Can unbuild most things.' },
  { id: 'maul_torbreaker', name: 'Torbreaker', cls: 'maul', level: 13, rarity: 'epic', source: 'dungeon:cantor', flavor: 'Made for exactly one job.' },
  // Whips
  { id: 'whip_drover', name: "Drover's Lash", cls: 'whip', level: 2, rarity: 'common', source: 'quest:nettle', flavor: 'Camel-hide. Cracks like a dropped plate.' },
  { id: 'whip_ninebraid', name: 'Nine-Braid', cls: 'whip', level: 6, rarity: 'fine', source: 'shop:nettle', flavor: 'Nine strands, one opinion.' },
  { id: 'whip_singergut', name: 'Singergut Lash', cls: 'whip', level: 10, rarity: 'rare', source: 'shop:nettle', flavor: 'Longer than it looks. Much longer.' },
  { id: 'whip_thundercrack', name: 'Thundercrack', cls: 'whip', level: 13, rarity: 'epic', source: 'shop:nettle', flavor: 'Nettle wound storm-glass into the fall. Stand back.' },
  // Bows
  { id: 'bow_horn', name: 'Horn Bow', cls: 'bow', level: 3, rarity: 'common', source: 'quest:brask', flavor: 'Short, stiff, honest.' },
  { id: 'bow_kitewing', name: 'Kite-Wing Recurve', cls: 'bow', level: 8, rarity: 'fine', source: 'shop:brask', flavor: 'Limbs of carrion-kite spar.' },
  { id: 'bow_choirstring', name: 'Choirstring', cls: 'bow', level: 12, rarity: 'epic', source: 'dungeon:chest', flavor: 'Every arrow leaves on a note.' },
  // Rifles
  { id: 'rifle_jezail', name: 'Long Jezail', cls: 'rifle', level: 6, rarity: 'fine', source: 'shop:brask', flavor: 'Six feet of barrel. One opinion, loudly held.' },
  { id: 'rifle_glasseye', name: 'Glasseye Jezail', cls: 'rifle', level: 10, rarity: 'rare', source: 'elite:deadeye_vane', flavor: 'Vane ground the lens himself.' },
  { id: 'rifle_torkiller', name: 'Tor-Killer', cls: 'rifle', level: 14, rarity: 'epic', source: 'elite:heartstone', flavor: 'For when the target is the horizon.' },
  // Repeaters
  { id: 'repeater_scorpion', name: 'Scorpion Repeater', cls: 'repeater', level: 5, rarity: 'fine', source: 'shop:brask', flavor: 'Twelve stings to the drum.' },
  { id: 'repeater_hornet', name: 'Banner Hornet', cls: 'repeater', level: 11, rarity: 'rare', source: 'drop:raider', flavor: 'Raider-made. Rattles. Works.' },
];

export const WEAPON: Record<string, WeaponSeed> = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));
export const ENEMY: Record<string, EnemyDef> = Object.fromEntries(ENEMIES.map((e) => [e.id, e]));
export const NPC: Record<string, NpcDef> = Object.fromEntries(NPCS.map((n) => [n.id, n]));

/** Look up the base EnemyDef for a base id, rare id or elite id. */
export function enemyBase(id: string): EnemyDef | undefined {
  if (ENEMY[id]) return ENEMY[id];
  const byRare = ENEMIES.find((e) => e.rare.id === id);
  if (byRare) return byRare;
  const el = ELITES.find((e) => e.id === id);
  return el ? ENEMY[el.base] : undefined;
}

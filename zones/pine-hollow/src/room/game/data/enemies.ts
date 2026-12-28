// Creatures, elites, bosses and camps of Pine Hollow.
// Numbers are written at each enemy's levels[0]; combat scales them x1.13 per level above that.
// Reference curves used for tuning:
//   normal enemy hp  H(L)   = 100 * 1.13^(L-1)   (swarm ~0.5H, pack ~0.8H, brute 2-3H)
//   player hp        P(L)   = 100 + 12 * (L-1)   (a normal hit is 8-14% of P, a boss slam 25-35%)
//   kill xp          ~ xpToNext(L) / 28, with the main quest supplying a bit over half of all xp.
import type { AttackDef, BossDef, CampDef, EliteDef, EnemyDef } from '../../../cuts/types.ts';

type AtkExtra = Partial<Pick<AttackDef, 'projectileSpeed' | 'radius' | 'count' | 'spread' | 'telegraph' | 'sfx'>>;
/** id, kind, damage, [min,max] range, windup, active, recover, cooldown, extras */
function atk(
  id: string, kind: AttackDef['kind'], damage: number, range: [number, number],
  windup: number, active: number, recover: number, cooldown: number, extra: AtkExtra = {},
): AttackDef {
  return { id, kind, damage, range, windup, active, recover, cooldown, telegraph: 'none', ...extra };
}

const DISSOLVE = 'enemy_death_dissolve';

export const ENEMIES: Record<string, EnemyDef> = {
  // ---------------------------------------------------------------- Stillwater 1-3
  sw_wolf: {
    id: 'sw_wolf', name: 'Hollowed Wolf', rareName: 'Amber-Eyed Wolf', archetype: 'wolf', behavior: 'pack',
    zone: 'stillwater', levels: [1, 3], hp: 80, speed: 2.6, runSpeed: 7.5, aggro: 18, leash: 45,
    radius: 0.45, height: 0.95, weakPoint: { name: 'head', mult: 2, height: 0.75, radius: 0.18 },
    attacks: [
      atk('bite', 'melee', 10, [0, 2], 0.4, 0.15, 0.6, 1.2, { sfx: 'wolf_bite' }),
      atk('lunge', 'lunge', 13, [3, 8], 0.6, 0.35, 0.9, 4, { telegraph: 'line', sfx: 'wolf_growl' }),
    ],
    xp: 8, tint: 0x64666a, rareTint: 0xd9a441, loot: 'lt_sw_wolf',
    sfx: { alert: 'wolf_howl', attack: 'wolf_bite', hurt: 'wolf_growl', death: DISSOLVE },
    lore: 'Bark has crept up their flanks like lichen, and the light behind their eyes is not their own.',
  },
  sw_boar: {
    id: 'sw_boar', name: 'Bristle Boar', rareName: 'Ironbristle Boar', archetype: 'boar', behavior: 'charger',
    zone: 'stillwater', levels: [2, 3], hp: 125, speed: 2.2, runSpeed: 9, aggro: 15, leash: 40,
    radius: 0.6, height: 1.0, weakPoint: { name: 'head', mult: 1.8, height: 0.6, radius: 0.22 },
    attacks: [
      atk('gore', 'melee', 11, [0, 2.2], 0.45, 0.2, 0.7, 1.4, { sfx: 'boar_grunt' }),
      atk('charge', 'charge', 15, [5, 20], 0.9, 1.2, 1.4, 6, { telegraph: 'line', radius: 1, sfx: 'boar_charge' }),
    ],
    xp: 11, tint: 0x4a3c30, rareTint: 0x8c8f96, loot: 'lt_sw_boar',
    sfx: { alert: 'boar_grunt', attack: 'boar_charge', hurt: 'boar_grunt', death: DISSOLVE },
    lore: 'Roots grow through their bristles now. They charge at anything that moves, even the wind.',
  },
  sw_stag: {
    id: 'sw_stag', name: 'Hollowed Stag', rareName: 'Lantern-Antler Stag', archetype: 'stag', behavior: 'charger',
    zone: 'stillwater', levels: [3, 3], hp: 170, speed: 2.4, runSpeed: 9.5, aggro: 20, leash: 50,
    radius: 0.6, height: 1.9, weakPoint: { name: 'antler crown', mult: 2, height: 1.8, radius: 0.25 },
    attacks: [
      atk('antlers', 'melee', 13, [0, 2.6], 0.5, 0.25, 0.8, 1.6, { sfx: 'enemy_alert' }),
      atk('rush', 'charge', 17, [6, 24], 1.0, 1.3, 1.5, 7, { telegraph: 'line', radius: 1.2, sfx: 'boar_charge' }),
      atk('stomp', 'slam', 14, [0, 4], 0.8, 0.2, 1.0, 6, { telegraph: 'ground', radius: 3.5, sfx: 'boss_slam' }),
    ],
    xp: 25, scale: 1.05, tint: 0x6e5236, rareTint: 0xffc45a, loot: 'lt_sw_stag',
    sfx: { alert: 'enemy_alert', attack: 'boar_charge', hurt: 'enemy_alert', death: DISSOLVE },
    lore: 'Amber beads along its antlers like sap on a cut branch. It stands where the old herds used to graze.',
  },

  // ---------------------------------------------------------------- Ashridge 4-6
  ar_hound: {
    id: 'ar_hound', name: 'Ashcloak Hound', rareName: 'Brand-Collar Hound', archetype: 'wolf', behavior: 'pack',
    zone: 'ashridge', levels: [4, 5], hp: 100, speed: 2.8, runSpeed: 8, aggro: 22, leash: 50,
    radius: 0.42, height: 0.9, weakPoint: { name: 'head', mult: 2, height: 0.7, radius: 0.17 },
    attacks: [
      atk('bite', 'melee', 14, [0, 2], 0.4, 0.15, 0.6, 1.2, { sfx: 'wolf_bite' }),
      atk('lunge', 'lunge', 17, [3, 9], 0.6, 0.35, 0.9, 4, { telegraph: 'line', sfx: 'wolf_growl' }),
    ],
    xp: 22, scale: 0.95, tint: 0x3b3430, rareTint: 0xc8602a, loot: 'lt_ar_hound',
    sfx: { alert: 'wolf_growl', attack: 'wolf_bite', hurt: 'wolf_growl', death: DISSOLVE },
    lore: 'Hollowed dogs the Ashcloaks keep on chains. They sniff out amber the way a pig finds truffles.',
  },
  ar_gunner: {
    id: 'ar_gunner', name: 'Ashcloak Poacher', rareName: 'Ashcloak Marksman', archetype: 'human', behavior: 'gunner',
    zone: 'ashridge', levels: [4, 6], hp: 130, speed: 2.2, runSpeed: 5, aggro: 35, leash: 60,
    radius: 0.4, height: 1.8, weakPoint: { name: 'head', mult: 2.2, height: 1.65, radius: 0.14 },
    attacks: [
      atk('rifle', 'shot', 15, [6, 45], 0.8, 0.1, 0.6, 2.2, { telegraph: 'line', projectileSpeed: 80, sfx: 'lever_fire' }),
      atk('butt', 'melee', 12, [0, 2], 0.5, 0.2, 0.8, 2, { sfx: 'human_shout' }),
    ],
    xp: 30, tint: 0x5a5148, rareTint: 0x8a2f22, loot: 'lt_ar_poacher',
    sfx: { alert: 'human_shout', attack: 'lever_fire', hurt: 'human_shout', death: DISSOLVE },
    lore: 'Grey-cloaked men who cut amber from living things and sell it down the west road. Paid well, sleep badly.',
  },
  ar_skirm: {
    id: 'ar_skirm', name: 'Ashcloak Trapper', rareName: 'Ashcloak Firebrand', archetype: 'human', behavior: 'skirmisher',
    zone: 'ashridge', levels: [4, 6], hp: 115, speed: 2.8, runSpeed: 6, aggro: 30, leash: 55,
    radius: 0.4, height: 1.75, weakPoint: { name: 'head', mult: 2.2, height: 1.6, radius: 0.14 },
    attacks: [
      atk('firepot', 'lob', 16, [6, 25], 0.7, 0.1, 0.6, 4, { telegraph: 'ground', radius: 2.5, projectileSpeed: 18, sfx: 'human_shout' }),
      atk('pistols', 'burst', 6, [4, 22], 0.6, 0.4, 0.6, 3, { telegraph: 'glow', count: 3, spread: 3, projectileSpeed: 70, sfx: 'pistol_fire' }),
      atk('knife', 'melee', 14, [0, 2], 0.45, 0.2, 0.7, 1.6, { sfx: 'human_shout' }),
    ],
    xp: 28, tint: 0x4f4a3f, rareTint: 0xd8541f, loot: 'lt_ar_poacher',
    sfx: { alert: 'human_shout', attack: 'pistol_fire', hurt: 'human_shout', death: DISSOLVE },
    lore: 'They set snares along the game trails and keep pots of amber-oil that burn without smoke.',
  },
  ar_bear: {
    id: 'ar_bear', name: 'Ashridge Bear', rareName: 'Coal-Backed Bear', archetype: 'bear', behavior: 'brute',
    zone: 'ashridge', levels: [5, 6], hp: 360, speed: 2, runSpeed: 7.5, aggro: 18, leash: 40,
    radius: 0.9, height: 1.7, weakPoint: { name: 'head', mult: 1.8, height: 1.2, radius: 0.3 },
    attacks: [
      atk('swipe', 'melee', 18, [0, 2.8], 0.55, 0.25, 0.8, 1.6, { sfx: 'bear_roar' }),
      atk('maul', 'slam', 24, [0, 4], 1.0, 0.25, 1.2, 6, { telegraph: 'ground', radius: 3.5, sfx: 'boss_slam' }),
      atk('rush', 'charge', 20, [6, 18], 0.9, 1.0, 1.4, 7, { telegraph: 'line', radius: 1.3, sfx: 'bear_roar' }),
    ],
    xp: 60, scale: 1.1, tint: 0x3a2a1f, rareTint: 0x1c1a19, loot: 'lt_ar_bear',
    sfx: { alert: 'bear_roar', attack: 'bear_roar', hurt: 'bear_roar', death: DISSOLVE },
    lore: 'The crag bears wake hungry and stay hungry. Embers glow in the cracks along their spines.',
  },

  // ---------------------------------------------------------------- Brakkenhold 7-9
  bk_crawler: {
    id: 'bk_crawler', name: 'Cave Crawler', rareName: 'Glimmerback Crawler', archetype: 'crawler', behavior: 'swarm',
    zone: 'brakkenhold', levels: [7, 9], hp: 105, speed: 3, runSpeed: 7, aggro: 16, leash: 35,
    radius: 0.45, height: 0.6, weakPoint: { name: 'eye cluster', mult: 2, height: 0.45, radius: 0.15 },
    attacks: [
      atk('bite', 'melee', 15, [0, 1.8], 0.4, 0.15, 0.6, 1.2, { sfx: 'spider_hiss' }),
      atk('spit', 'lob', 14, [4, 16], 0.6, 0.1, 0.6, 4, { telegraph: 'ground', radius: 1.5, projectileSpeed: 14, sfx: 'spider_hiss' }),
    ],
    xp: 45, tint: 0x3c3a36, rareTint: 0x7fd6ff, loot: 'lt_bk_crawler',
    sfx: { alert: 'spider_skitter', attack: 'spider_hiss', hurt: 'spider_hiss', death: DISSOLVE },
    lore: 'Many-legged things from the deep seams, drawn up toward the forge-warmth and the glow of the crystal.',
  },
  bk_bat: {
    id: 'bk_bat', name: 'Deepwing Bat', rareName: 'Hollow-Eyed Bat', archetype: 'bat', behavior: 'diver',
    zone: 'brakkenhold', levels: [7, 8], hp: 125, speed: 4, runSpeed: 9, aggro: 20, leash: 40,
    radius: 0.45, height: 0.5, weakPoint: { name: 'head', mult: 2, height: 0.3, radius: 0.15 },
    attacks: [
      atk('dive', 'dive', 18, [3, 15], 0.7, 0.5, 1.0, 3.5, { telegraph: 'line', sfx: 'bat_screech' }),
      atk('screech', 'nova', 12, [0, 6], 0.8, 0.2, 0.8, 8, { telegraph: 'glow', radius: 5, sfx: 'bat_screech' }),
    ],
    xp: 50, flies: true, hover: 4, tint: 0x2c2826, rareTint: 0xe8b44a, loot: 'lt_bk_bat',
    sfx: { alert: 'bat_screech', attack: 'bat_screech', hurt: 'bat_screech', death: DISSOLVE },
    lore: 'They roost by the thousand under the market vaults. The hollowed ones no longer sleep by day.',
  },
  bk_auto: {
    id: 'bk_auto', name: 'Rogue Automaton', rareName: 'Brass-Hearted Automaton', archetype: 'automaton', behavior: 'gunner',
    zone: 'brakkenhold', levels: [8, 9], hp: 305, speed: 1.8, runSpeed: 3.5, aggro: 30, leash: 50,
    radius: 0.6, height: 2.1, weakPoint: { name: 'glowing core', mult: 2.5, height: 1.3, radius: 0.22 },
    attacks: [
      atk('rivets', 'burst', 8, [5, 35], 0.8, 0.5, 0.7, 3, { telegraph: 'line', count: 3, spread: 4, projectileSpeed: 60, sfx: 'construct_charge' }),
      atk('fist', 'slam', 22, [0, 3], 0.7, 0.2, 1.0, 3.5, { telegraph: 'ground', radius: 2.5, sfx: 'construct_clank' }),
    ],
    xp: 100, tint: 0x8a6a3a, rareTint: 0xd4a640, loot: 'lt_bk_auto',
    sfx: { alert: 'construct_charge', attack: 'construct_clank', hurt: 'bullet_hit_metal', death: DISSOLVE },
    lore: 'Brakkenhold built them to haul ore. The amber in their boilers taught them to want something else.',
  },
  bk_turret: {
    id: 'bk_turret', name: 'Bastion Automaton', rareName: 'Thane\'s-Guard Bastion', archetype: 'automaton', behavior: 'turret',
    zone: 'brakkenhold', levels: [8, 9], hp: 375, speed: 0, runSpeed: 0, aggro: 40, leash: 40,
    radius: 0.8, height: 1.6, weakPoint: { name: 'glowing core', mult: 2.5, height: 1.0, radius: 0.25 },
    attacks: [
      atk('volley', 'burst', 6, [6, 40], 0.9, 0.6, 0.7, 3.5, { telegraph: 'line', count: 4, spread: 6, projectileSpeed: 55, sfx: 'construct_charge' }),
      atk('shell', 'lob', 22, [10, 40], 1.1, 0.1, 0.8, 6, { telegraph: 'ground', radius: 3, projectileSpeed: 20, sfx: 'dwarven_fire' }),
      atk('steam', 'nova', 20, [0, 5], 1.0, 0.4, 0.8, 7, { telegraph: 'ground', radius: 5, sfx: 'dwarven_vent' }),
    ],
    xp: 105, tint: 0x6f5a3c, rareTint: 0xc9c2a8, loot: 'lt_bk_auto',
    sfx: { alert: 'construct_charge', attack: 'construct_clank', hurt: 'bullet_hit_metal', death: DISSOLVE },
    lore: 'Squat gun-housings that once guarded the cart lines. They still guard them, against everyone.',
  },

  // ---------------------------------------------------------------- Silverbough 10-12
  sb_gloom: {
    id: 'sb_gloom', name: 'Gloomwing', rareName: 'Moonblind Gloomwing', archetype: 'owl', behavior: 'diver',
    zone: 'silverbough', levels: [10, 12], hp: 210, speed: 4.5, runSpeed: 11, aggro: 28, leash: 55,
    radius: 0.5, height: 0.7, weakPoint: { name: 'head', mult: 2.2, height: 0.5, radius: 0.18 },
    attacks: [
      atk('talons', 'dive', 24, [4, 20], 0.8, 0.6, 1.0, 4, { telegraph: 'line', sfx: 'owl_screech' }),
      atk('feathers', 'burst', 8, [8, 30], 0.7, 0.4, 0.7, 3.5, { telegraph: 'glow', count: 3, spread: 8, projectileSpeed: 45, sfx: 'owl_screech' }),
    ],
    xp: 140, flies: true, hover: 6, tint: 0x5d5a55, rareTint: 0xbfd8ff, loot: 'lt_sb_gloom',
    sfx: { alert: 'owl_screech', attack: 'owl_screech', hurt: 'owl_screech', death: DISSOLVE },
    lore: 'Great grey owls the elves once fed by hand. Their feathers shed amber dust when they turn their heads.',
  },
  sb_sentinel: {
    id: 'sb_sentinel', name: 'Bough Sentinel', rareName: 'Elder Bough Sentinel', archetype: 'sentinel', behavior: 'skirmisher',
    zone: 'silverbough', levels: [10, 12], hp: 390, speed: 2.4, runSpeed: 5.5, aggro: 30, leash: 50,
    radius: 0.55, height: 2.4, weakPoint: { name: 'amber knot', mult: 2.3, height: 1.5, radius: 0.22 },
    attacks: [
      atk('thorns', 'shot', 22, [5, 35], 0.7, 0.1, 0.6, 2.4, { telegraph: 'line', projectileSpeed: 60, sfx: 'arrow_fly' }),
      atk('rootspike', 'slam', 28, [0, 4], 0.9, 0.3, 1.0, 5, { telegraph: 'ground', radius: 3, sfx: 'treant_groan' }),
      atk('leap', 'lunge', 24, [4, 10], 0.6, 0.4, 0.9, 5, { telegraph: 'line', sfx: 'rope_creak' }),
    ],
    xp: 160, tint: 0x8b7458, rareTint: 0xf2d27a, loot: 'lt_sb_sentinel',
    sfx: { alert: 'treant_groan', attack: 'construct_clank', hurt: 'arrow_hit_wood', death: DISSOLVE },
    lore: 'Living carvings of silverbark that walk the bridges at night. The rot has turned their vigil inward.',
  },
  sb_wisp: {
    id: 'sb_wisp', name: 'Hollow Wisp', rareName: 'Ember Wisp', archetype: 'wisp', behavior: 'caster',
    zone: 'silverbough', levels: [11, 12], hp: 270, speed: 2.5, runSpeed: 5, aggro: 30, leash: 45,
    radius: 0.4, height: 0.8, weakPoint: { name: 'heart-light', mult: 3, height: 0.4, radius: 0.15 },
    attacks: [
      atk('bolt', 'shot', 24, [5, 35], 0.7, 0.1, 0.6, 2.5, { telegraph: 'glow', projectileSpeed: 30, sfx: 'wisp_burst' }),
      atk('orbs', 'burst', 10, [6, 25], 0.9, 0.6, 0.8, 6, { telegraph: 'glow', count: 3, spread: 25, projectileSpeed: 22, sfx: 'wisp_hum' }),
      atk('flare', 'nova', 28, [0, 6], 1.1, 0.3, 0.9, 7, { telegraph: 'ground', radius: 5, sfx: 'wisp_burst' }),
    ],
    xp: 165, flies: true, hover: 2.5, tint: 0xbfe3ff, rareTint: 0xffa040, loot: 'lt_sb_wisp',
    sfx: { alert: 'wisp_hum', attack: 'wisp_burst', hurt: 'wisp_hum', death: DISSOLVE },
    lore: 'Mana leaking from the Heartpine gathers into these drifting lights. Some still hum the old songs.',
  },

  // ---------------------------------------------------------------- The Hush 13-15
  hu_stalker: {
    id: 'hu_stalker', name: 'Greywood Stalker', rareName: 'Rootfang Stalker', archetype: 'wolf', behavior: 'pack',
    zone: 'hush', levels: [13, 14], hp: 370, speed: 3, runSpeed: 8.5, aggro: 24, leash: 55,
    radius: 0.5, height: 1.1, weakPoint: { name: 'head', mult: 2, height: 0.85, radius: 0.2 },
    attacks: [
      atk('bite', 'melee', 26, [0, 2.2], 0.4, 0.15, 0.6, 1.2, { sfx: 'wolf_bite' }),
      atk('lunge', 'lunge', 31, [3, 10], 0.6, 0.35, 0.9, 4, { telegraph: 'line', sfx: 'wolf_growl' }),
    ],
    xp: 200, scale: 1.2, tint: 0x55524c, rareTint: 0xff9d2e, loot: 'lt_hu_stalker',
    sfx: { alert: 'wolf_howl', attack: 'wolf_bite', hurt: 'wolf_growl', death: DISSOLVE },
    lore: 'The old-growth wolves are the furthest gone: more root than fur, and they hunt in perfect silence.',
  },
  hu_rootcrawler: {
    id: 'hu_rootcrawler', name: 'Rootbound Crawler', rareName: 'Sapglow Crawler', archetype: 'crawler', behavior: 'swarm',
    zone: 'hush', levels: [13, 15], hp: 215, speed: 3, runSpeed: 7.5, aggro: 18, leash: 40,
    radius: 0.5, height: 0.65, weakPoint: { name: 'eye cluster', mult: 2, height: 0.5, radius: 0.16 },
    attacks: [
      atk('bite', 'melee', 22, [0, 1.8], 0.4, 0.15, 0.6, 1.2, { sfx: 'spider_hiss' }),
      atk('spit', 'lob', 24, [4, 16], 0.6, 0.1, 0.6, 4, { telegraph: 'ground', radius: 1.8, projectileSpeed: 15, sfx: 'spider_hiss' }),
    ],
    xp: 130, scale: 1.1, tint: 0x4b3a26, rareTint: 0xffb347, loot: 'lt_hu_crawler',
    sfx: { alert: 'spider_skitter', attack: 'spider_hiss', hurt: 'spider_hiss', death: DISSOLVE },
    lore: 'Crawlers that nested in the Heartpine\'s roots and came out wearing them.',
  },
  hu_deepauto: {
    id: 'hu_deepauto', name: 'Deepworks Automaton', rareName: 'Engine-Bound Warden', archetype: 'automaton', behavior: 'gunner',
    zone: 'hush', levels: [13, 14], hp: 520, speed: 1.9, runSpeed: 3.8, aggro: 32, leash: 50,
    radius: 0.7, height: 2.4, weakPoint: { name: 'glowing core', mult: 2.5, height: 1.5, radius: 0.24 },
    attacks: [
      atk('rivets', 'burst', 8, [5, 38], 0.8, 0.6, 0.7, 3, { telegraph: 'line', count: 4, spread: 4, projectileSpeed: 65, sfx: 'construct_charge' }),
      atk('fist', 'slam', 30, [0, 3.2], 0.75, 0.2, 1.0, 3.5, { telegraph: 'ground', radius: 2.8, sfx: 'construct_clank' }),
      atk('cutter', 'beam', 30, [4, 25], 1.2, 1.0, 1.0, 8, { telegraph: 'line', sfx: 'dwarven_vent' }),
    ],
    xp: 260, scale: 1.1, tint: 0x5c4a36, rareTint: 0xff7a2a, loot: 'lt_hu_deepauto',
    sfx: { alert: 'construct_charge', attack: 'construct_clank', hurt: 'bullet_hit_metal', death: DISSOLVE },
    lore: 'Older than the halls above. The undermasters made them to tend an engine nobody alive remembers.',
  },
  hu_treant: {
    id: 'hu_treant', name: 'Greywood Treant', rareName: 'Ironheart Treant', archetype: 'treant', behavior: 'brute',
    zone: 'hush', levels: [13, 15], hp: 700, speed: 1.6, runSpeed: 3.2, aggro: 22, leash: 40,
    radius: 1.2, height: 5, weakPoint: { name: 'amber heartknot', mult: 2.2, height: 3, radius: 0.4 },
    attacks: [
      atk('sweep', 'melee', 28, [0, 4.5], 0.8, 0.3, 1.0, 2.2, { sfx: 'treant_groan' }),
      atk('slam', 'slam', 34, [0, 5], 1.1, 0.3, 1.3, 6, { telegraph: 'ground', radius: 4.5, sfx: 'boss_slam' }),
      atk('boulder', 'lob', 30, [8, 35], 1.0, 0.1, 1.0, 6, { telegraph: 'ground', radius: 3, projectileSpeed: 22, sfx: 'treant_groan' }),
    ],
    xp: 380, tint: 0x5a5040, rareTint: 0x9a9fa6, loot: 'lt_hu_treant',
    sfx: { alert: 'treant_groan', attack: 'treant_groan', hurt: 'arrow_hit_wood', death: DISSOLVE },
    lore: 'Firs that pulled up their own roots to walk. Each step sounds like a winter tree splitting in the cold.',
  },
  hu_heartwisp: {
    id: 'hu_heartwisp', name: 'Heartwood Wisp', rareName: 'Crownfire Wisp', archetype: 'wisp', behavior: 'caster',
    zone: 'hush', levels: [14, 15], hp: 400, speed: 2.6, runSpeed: 5.5, aggro: 30, leash: 45,
    radius: 0.45, height: 0.9, weakPoint: { name: 'heart-light', mult: 3, height: 0.45, radius: 0.17 },
    attacks: [
      atk('bolt', 'shot', 28, [5, 35], 0.7, 0.1, 0.6, 2.4, { telegraph: 'glow', projectileSpeed: 32, sfx: 'wisp_burst' }),
      atk('ray', 'beam', 30, [6, 28], 1.1, 1.2, 0.9, 8, { telegraph: 'line', sfx: 'wisp_hum' }),
      atk('flare', 'nova', 34, [0, 6], 1.1, 0.3, 0.9, 7, { telegraph: 'ground', radius: 5.5, sfx: 'wisp_burst' }),
    ],
    xp: 240, flies: true, hover: 3, scale: 1.15, tint: 0xffd890, rareTint: 0xff6a3a, loot: 'lt_hu_wisp',
    sfx: { alert: 'wisp_hum', attack: 'wisp_burst', hurt: 'wisp_hum', death: DISSOLVE },
    lore: 'Born from the Heartpine\'s own sap. They burn brighter the closer they drift to the crown.',
  },

  // ---------------------------------------------------------------- Boss bases (behavior 'boss')
  b_chief: {
    id: 'b_chief', name: 'Garrick Vane', rareName: 'Garrick Vane', archetype: 'human', behavior: 'boss',
    zone: 'ashridge', levels: [6, 6], hp: 5200, speed: 2.4, runSpeed: 5.5, aggro: 40, leash: 30,
    radius: 0.45, height: 1.9, weakPoint: { name: 'head', mult: 2, height: 1.75, radius: 0.15 },
    attacks: [
      atk('vane_shot', 'shot', 20, [6, 50], 0.7, 0.1, 0.6, 1.8, { telegraph: 'line', projectileSpeed: 90, sfx: 'lever_fire' }),
      atk('vane_fan', 'burst', 9, [4, 25], 0.9, 0.3, 0.8, 5, { telegraph: 'line', count: 5, spread: 14, projectileSpeed: 70, sfx: 'revolver_fire' }),
      atk('vane_firepot', 'lob', 26, [6, 30], 0.8, 0.1, 0.8, 7, { telegraph: 'ground', radius: 3, count: 3, projectileSpeed: 18, sfx: 'human_shout' }),
      atk('vane_kick', 'melee', 22, [0, 2.5], 0.5, 0.2, 0.8, 3, { sfx: 'human_shout' }),
      atk('vane_barrel', 'slam', 48, [0, 6], 1.2, 0.3, 1.4, 14, { telegraph: 'ground', radius: 5, sfx: 'boss_slam' }),
    ],
    xp: 600, scale: 1.1, tint: 0x4a3f36, loot: 'lt_b_chief',
    sfx: { alert: 'human_shout', attack: 'lever_fire', hurt: 'human_shout', death: DISSOLVE },
    lore: 'He came up the west road with a ledger and a plan: the hollowing is a harvest, and he means to reap it.',
  },
  b_engine: {
    id: 'b_engine', name: 'The Taproot Engine', rareName: 'The Taproot Engine', archetype: 'engine', behavior: 'boss',
    zone: 'hush', levels: [13, 13], hp: 16000, speed: 1.2, runSpeed: 2, aggro: 50, leash: 40,
    radius: 3, height: 6, weakPoint: { name: 'heart-furnace', mult: 2.5, height: 3.2, radius: 0.6 },
    attacks: [
      atk('eng_rivets', 'burst', 10, [6, 45], 0.9, 0.6, 0.8, 3, { telegraph: 'line', count: 5, spread: 10, projectileSpeed: 60, sfx: 'construct_charge' }),
      atk('eng_piston', 'slam', 75, [0, 8], 1.2, 0.3, 1.5, 9, { telegraph: 'ground', radius: 6, sfx: 'boss_slam' }),
      atk('eng_shells', 'lob', 34, [10, 45], 1.0, 0.1, 1.0, 8, { telegraph: 'ground', radius: 3, count: 4, projectileSpeed: 20, sfx: 'dwarven_fire' }),
      atk('eng_cutter', 'beam', 40, [5, 40], 1.1, 2.0, 1.2, 10, { telegraph: 'line', sfx: 'construct_charge' }),
      atk('eng_vent', 'nova', 36, [0, 10], 1.0, 0.5, 1.0, 12, { telegraph: 'glow', radius: 9, sfx: 'dwarven_vent' }),
    ],
    xp: 2500, tint: 0x6b5235, loot: 'lt_b_engine',
    sfx: { alert: 'boss_roar', attack: 'construct_clank', hurt: 'bullet_hit_metal', death: 'boss_phase' },
    lore: 'A pump of brass and stone the size of a chapel, sunk onto the Heartpine\'s taproot to drink its mana.',
  },
  b_king: {
    id: 'b_king', name: 'The Hollow King', rareName: 'The Hollow King', archetype: 'king', behavior: 'boss',
    zone: 'hush', levels: [15, 15], hp: 46000, speed: 3, runSpeed: 9, aggro: 60, leash: 50,
    radius: 1.6, height: 5.8, weakPoint: { name: 'amber heart', mult: 2.5, height: 2.6, radius: 0.55 },
    attacks: [
      atk('king_antlers', 'melee', 34, [0, 4], 0.6, 0.3, 0.9, 2.2, { sfx: 'boss_roar' }),
      atk('king_charge', 'charge', 60, [8, 40], 1.1, 1.4, 1.6, 8, { telegraph: 'line', radius: 2, sfx: 'boar_charge' }),
      atk('king_stomp', 'slam', 85, [0, 7], 1.2, 0.3, 1.5, 10, { telegraph: 'ground', radius: 6, sfx: 'boss_slam' }),
      atk('king_roots', 'lob', 40, [6, 45], 1.0, 0.2, 1.0, 7, { telegraph: 'ground', radius: 2.5, count: 5, projectileSpeed: 24, sfx: 'treant_groan' }),
      atk('king_light', 'beam', 45, [6, 60], 1.2, 2.5, 1.2, 12, { telegraph: 'line', sfx: 'elven_charge' }),
      atk('king_bloom', 'nova', 60, [0, 12], 1.2, 0.6, 1.4, 16, { telegraph: 'glow', radius: 12, sfx: 'boss_phase' }),
    ],
    xp: 4000, scale: 2.2, tint: 0x6a5a44, loot: 'lt_b_king',
    sfx: { alert: 'boss_roar', attack: 'boss_slam', hurt: 'boss_roar', death: 'boss_phase' },
    lore: 'The antlered warden who has walked the Heartpine\'s crown since the first seed. The leak has hollowed him too.',
  },
  b_ashmantle: {
    id: 'b_ashmantle', name: 'Ashmantle', rareName: 'Ashmantle', archetype: 'bear', behavior: 'boss',
    zone: 'hush', levels: [15, 15], hp: 32000, speed: 2.4, runSpeed: 8, aggro: 40, leash: 45,
    radius: 1.8, height: 3.4, weakPoint: { name: 'head', mult: 2, height: 2.4, radius: 0.55 },
    attacks: [
      atk('swipe', 'melee', 36, [0, 4.5], 0.6, 0.3, 0.9, 2, { sfx: 'bear_roar' }),
      atk('maul', 'slam', 82, [0, 6], 1.2, 0.3, 1.4, 9, { telegraph: 'ground', radius: 5.5, sfx: 'boss_slam' }),
      atk('rush', 'charge', 60, [8, 35], 1.0, 1.4, 1.6, 8, { telegraph: 'line', radius: 2, sfx: 'bear_roar' }),
      atk('stones', 'lob', 44, [8, 40], 1.0, 0.1, 1.0, 7, { telegraph: 'ground', radius: 3, count: 3, projectileSpeed: 22, sfx: 'boss_slam' }),
      atk('roar', 'nova', 40, [0, 10], 1.1, 0.5, 1.0, 14, { telegraph: 'glow', radius: 10, sfx: 'boss_roar' }),
    ],
    xp: 3000, scale: 2.2, tint: 0x2e241d, loot: 'lt_b_ashmantle',   // (a bear the size of a cabin was drawn as any bear inside a 3.4 m body)
    sfx: { alert: 'bear_roar', attack: 'bear_roar', hurt: 'bear_roar', death: 'boss_phase' },
    lore: 'The oldest bear in the forest, grown huge on amber. The rangers say the Listening Stones went quiet for him.',
  },
  b_tarnmother: {
    id: 'b_tarnmother', name: 'The Tarnmother', rareName: 'The Tarnmother', archetype: 'crawler', behavior: 'boss',
    zone: 'hush', levels: [15, 15], hp: 32000, speed: 2.6, runSpeed: 6, aggro: 40, leash: 40,
    radius: 2.6, height: 2.6, weakPoint: { name: 'eye cluster', mult: 2.1, height: 1.9, radius: 0.5 },
    attacks: [
      atk('bite', 'melee', 36, [0, 4], 0.6, 0.25, 0.9, 2, { sfx: 'spider_hiss' }),
      atk('spit', 'lob', 42, [6, 40], 0.9, 0.1, 0.9, 6, { telegraph: 'ground', radius: 3, count: 3, projectileSpeed: 18, sfx: 'spider_hiss' }),
      atk('acid', 'beam', 44, [5, 30], 1.1, 1.6, 1.2, 10, { telegraph: 'line', sfx: 'spider_hiss' }),
      atk('burrow', 'slam', 78, [0, 8], 1.2, 0.4, 1.5, 12, { telegraph: 'ground', radius: 7, sfx: 'boss_slam' }),
      atk('lunge', 'lunge', 50, [4, 14], 0.7, 0.4, 1.0, 6, { telegraph: 'line', sfx: 'spider_skitter' }),
    ],
    xp: 3000, scale: 1, tint: 0x2f3a40, loot: 'lt_b_tarnmother',
    sfx: { alert: 'spider_hiss', attack: 'spider_skitter', hurt: 'spider_hiss', death: 'boss_phase' },
    lore: 'The mother of every crawler in the deep. She sleeps in the black water of the Undertarn and wakes to warmth.',
  },
  b_stormcrest: {
    id: 'b_stormcrest', name: 'Stormcrest', rareName: 'Stormcrest', archetype: 'owl', behavior: 'boss',
    zone: 'hush', levels: [15, 15], hp: 30000, speed: 5, runSpeed: 12, aggro: 50, leash: 50,
    radius: 1.6, height: 1.8, weakPoint: { name: 'head', mult: 2.2, height: 1.3, radius: 0.4 },
    attacks: [
      atk('talons', 'dive', 76, [5, 30], 1.0, 0.7, 1.4, 7, { telegraph: 'line', sfx: 'owl_screech' }),
      atk('feathers', 'burst', 10, [8, 40], 0.8, 0.6, 0.8, 4, { telegraph: 'glow', count: 6, spread: 18, projectileSpeed: 48, sfx: 'owl_screech' }),
      atk('gale', 'nova', 40, [0, 12], 1.1, 0.6, 1.0, 12, { telegraph: 'glow', radius: 12, sfx: 'boss_roar' }),
      atk('moonbeam', 'beam', 48, [8, 55], 1.2, 2.0, 1.2, 11, { telegraph: 'line', sfx: 'elven_charge' }),
    ],
    xp: 3000, flies: true, hover: 9, scale: 2.6, tint: 0x8d8a86, loot: 'lt_b_stormcrest',
    sfx: { alert: 'owl_screech', attack: 'owl_screech', hurt: 'owl_screech', death: 'boss_phase' },
    lore: 'The great owl of the highbough, older than the city. The elves name their children for her feathers.',
  },
};

// ------------------------------------------------------------------------------------------------
// Elites: the forest's legends. Unique, named, tied to one place; ~6-8x hp of their base creature.
export const ELITES: Record<string, EliteDef> = {
  el_whitemuzzle: {
    id: 'el_whitemuzzle', base: 'sw_wolf', name: 'Old Whitemuzzle', title: 'Alpha of the Wolfden', level: 3,
    hpMult: 7, dmgMult: 1.4, scale: 1.6, loc: 'wolfden', loot: 'lt_el_whitemuzzle', respawn: 600,
    lore: 'A wolf with a muzzle gone white as frost. Hunters at the lodge swear she was old when their fathers were young.',
  },
  el_cartbreaker: {
    id: 'el_cartbreaker', base: 'sw_boar', name: 'Cartbreaker', title: 'Terror of the Wallow', level: 3,
    hpMult: 7, dmgMult: 1.5, scale: 2.2, loc: 'boarwallow', loot: 'lt_el_cartbreaker', respawn: 600,
    lore: 'A boar the size of an ore cart. The splintered wagon by the wallow is the reason for the name.',
  },
  el_sootpaw: {
    id: 'el_sootpaw', base: 'ar_bear', name: 'Sootpaw', title: 'Keeper of the Bear Cave', level: 6,
    hpMult: 6.5, dmgMult: 1.4, scale: 1.5, loc: 'bearcave', loot: 'lt_el_sootpaw', respawn: 720,
    lore: 'She dragged herself out of the burned lookout fire forty years ago. The embers never left her fur.',
  },
  el_longshot: {
    id: 'el_longshot', base: 'ar_gunner', name: 'Rook Halloran', title: 'The Ashcloak Long Shot', level: 6,
    hpMult: 6, dmgMult: 1.5, scale: 1.08, loc: 'cragfoot', loot: 'lt_el_longshot', respawn: 720,
    // the foot of the crag is 37 m from the poachers' camp (main quest 3, level 4) and is itself a stop of
    // main quest 4 (level 5): he comes down to it once Vane's lookout has fallen (tests/firstwoods.test.mjs)
    after: 'mq4_lookout',
    lore: 'Vane\'s best rifle. He keeps a tally of rangers on his stock and has never had to carve a second notch.',
  },
  el_margit: {
    id: 'el_margit', base: 'bk_bat', name: 'Eyeless Margit', title: 'Queen of the Roost', level: 8,
    hpMult: 6, dmgMult: 1.4, scale: 2.4, loc: 'batroost', loot: 'lt_el_margit', respawn: 720,
    lore: 'Blind from birth, she hunts by the echo of a dwarf\'s heartbeat. The miners leave a lantern burning for her.',
  },
  el_unit_seven: {
    id: 'el_unit_seven', base: 'bk_auto', name: 'Unit Seven', title: 'The Rust Warden', level: 9,
    hpMult: 7, dmgMult: 1.4, scale: 1.5, loc: 'north_drift', loot: 'lt_el_unit_seven', respawn: 780,
    lore: 'The first hauler Brakkenhold ever built. It still walks the north drift above the cart station, and it no longer lets anyone pass.',
  },
  el_duskmantle: {
    id: 'el_duskmantle', base: 'sb_gloom', name: 'Duskmantle', title: 'The Silent Wing', level: 11,
    hpMult: 6.5, dmgMult: 1.4, scale: 2.2, loc: 'aerie', loot: 'lt_el_duskmantle', respawn: 780,
    lore: 'The aerie\'s matriarch. You never hear her coming; you only see the moonlight go out.',
  },
  el_thornwarden: {
    id: 'el_thornwarden', base: 'sb_sentinel', name: 'The Thornwarden', title: 'Guardian of the West Bridge', level: 12,
    hpMult: 7, dmgMult: 1.4, scale: 1.6, loc: 'bridge_w', loot: 'lt_el_thornwarden', respawn: 840,
    lore: 'Carved by the first Speaker to hold the west bridge. It still holds it, against the city it was made to guard.',
  },
  el_greybark: {
    id: 'el_greybark', base: 'hu_treant', name: 'Old Greybark', title: 'Eldest of the Greywood', level: 14,
    hpMult: 6, dmgMult: 1.3, scale: 1.5, loc: 'greybark_walk', loot: 'lt_el_greybark', respawn: 900,
    lore: 'A fir that was already ancient when the dwarves dug their first hall. It has started walking toward the Heartpine.',
  },
  el_amber_hart: {
    id: 'el_amber_hart', base: 'sw_stag', name: 'The Amber Hart', title: 'Lord of Elk Meadow', level: 15,
    hpMult: 6, dmgMult: 1.2, scale: 1.8, loc: 'hart_glade', loot: 'lt_el_amber_hart', respawn: 900,
    lore: 'A white stag whose antlers have become pure amber. Some say it is the Hollow King\'s herald.',
  },
};

// ------------------------------------------------------------------------------------------------
// Bosses. Phases reference attack ids on the base EnemyDef. hp is absolute at `level`.
export const BOSSES: Record<string, BossDef> = {
  bs_chief: {
    id: 'bs_chief', base: 'b_chief', name: 'Garrick Vane', title: 'Chief of the Ashcloaks', level: 6, hp: 4400,
    arena: 'lookout_top', arenaRadius: 14, loot: 'lt_b_chief', music: 'boss',
    // eight adds at most over the whole fight, the two waves and any Ashcloak from the landings who
    // climbs up to join it; the R4 review fought him in a crowd of about 18 (docs/REVIEW-R4-INTERIM.md W5)
    addBudget: 8,
    phases: [
      { at: 1, attacks: ['vane_shot', 'vane_kick', 'vane_firepot'], say: 'A Warden. Up all those stairs, just to die at the top.' },
      { at: 0.6, attacks: ['vane_shot', 'vane_fan', 'vane_firepot', 'vane_kick', 'vane_barrel'], summon: { enemy: 'ar_hound', count: 2 }, say: 'Hounds! Take its legs!' },
      { at: 0.3, attacks: ['vane_shot', 'vane_fan', 'vane_firepot', 'vane_kick', 'vane_barrel'], speedMult: 1.2, summon: { enemy: 'ar_gunner', count: 2 }, say: 'The whole forest is amber, ranger. You can\'t shoot all of it.' },
    ],
    lore: 'Chief of the Ashcloaks, holed up in the old fire lookout with his ledgers and a stolen dwarven seal.',
  },
  bs_engine: {
    id: 'bs_engine', base: 'b_engine', name: 'The Taproot Engine', title: 'Drinker of the Deep', level: 13, hp: 8000,
    arena: 'deep_arena', arenaRadius: 22, loot: 'lt_b_engine', music: 'boss',
    phases: [
      { at: 1, attacks: ['eng_rivets', 'eng_piston', 'eng_shells'], say: 'The engine shudders awake. Amber light floods its pipes.' },
      { at: 0.66, attacks: ['eng_rivets', 'eng_piston', 'eng_shells', 'eng_cutter'], summon: { enemy: 'hu_deepauto', count: 2 }, say: 'Its tenders unfold from the walls.' },
      { at: 0.33, attacks: ['eng_rivets', 'eng_piston', 'eng_shells', 'eng_cutter', 'eng_vent'], speedMult: 1.25, summon: { enemy: 'hu_rootcrawler', count: 4 }, say: 'Pressure screams in the pipes. The furnace door glows white.' },
    ],
    lore: 'Built by the undermasters to drink the Heartpine dry. Now the amber drives it, and it will not stop.',
  },
  bs_king: {
    id: 'bs_king', base: 'b_king', name: 'The Hollow King', title: 'Antlered Warden of the Heartpine', level: 15, hp: 12000,
    arena: 'crown', arenaRadius: 26, loot: 'lt_b_king', music: 'boss',
    phases: [
      { at: 1, attacks: ['king_antlers', 'king_charge', 'king_stomp', 'king_roots'], say: 'The crown is mine to keep. Go down, little hunter.' },
      { at: 0.75, attacks: ['king_antlers', 'king_charge', 'king_stomp', 'king_roots', 'king_light'], summon: { enemy: 'hu_heartwisp', count: 3 }, say: 'Lights of the tree, come to me.' },
      { at: 0.5, attacks: ['king_antlers', 'king_charge', 'king_stomp', 'king_roots', 'king_light', 'king_bloom'], speedMult: 1.15, summon: { enemy: 'hu_rootcrawler', count: 4 }, say: 'It hurts. The whole tree hurts.' },
      { at: 0.25, attacks: ['king_antlers', 'king_charge', 'king_stomp', 'king_roots', 'king_light', 'king_bloom'], speedMult: 1.3, say: 'Break the amber knots on my antlers. Set me free.' },
    ],
    lore: 'Not a monster but a guardian made sick. The heart-seed\'s light and a steady hand can draw the amber out.',
  },
  // Endgame world bosses: one per realm, unlocked after the main quest.
  bs_ashmantle: {
    id: 'bs_ashmantle', base: 'b_ashmantle', name: 'Ashmantle', title: 'The Mountain That Walks', level: 15, hp: 21500,
    arena: 'stones', arenaRadius: 24, loot: 'lt_b_ashmantle', music: 'boss',
    phases: [
      { at: 1, attacks: ['rush', 'swipe', 'maul'] },
      { at: 0.6, attacks: ['swipe', 'maul', 'rush', 'stones'], summon: { enemy: 'ar_bear', count: 2 } },
      { at: 0.3, attacks: ['swipe', 'maul', 'rush', 'stones', 'roar'], speedMult: 1.25 },
    ],
    lore: 'Forest realm. A bear the size of a cabin, sleeping among the Listening Stones.',
  },
  bs_tarnmother: {
    id: 'bs_tarnmother', base: 'b_tarnmother', name: 'The Tarnmother', title: 'Brood of the Black Water', level: 15, hp: 16700,
    arena: 'undertarn', arenaRadius: 22, loot: 'lt_b_tarnmother', music: 'boss',
    phases: [
      { at: 1, attacks: ['bite', 'spit', 'lunge'] },
      { at: 0.6, attacks: ['bite', 'spit', 'lunge', 'acid'], summon: { enemy: 'hu_rootcrawler', count: 5 } },
      { at: 0.3, attacks: ['bite', 'spit', 'lunge', 'acid', 'burrow'], speedMult: 1.25, summon: { enemy: 'bk_crawler', count: 6 } },
    ],
    lore: 'Mines realm. She rises from the Undertarn when the forge burns hot.',
  },
  bs_stormcrest: {
    id: 'bs_stormcrest', base: 'b_stormcrest', name: 'Stormcrest', title: 'Mother of the Highbough', level: 15, hp: 25500,
    arena: 'highbough', arenaRadius: 26, loot: 'lt_b_stormcrest', music: 'boss',
    phases: [
      { at: 1, attacks: ['talons', 'feathers'] },
      { at: 0.6, attacks: ['talons', 'feathers', 'moonbeam'], summon: { enemy: 'sb_gloom', count: 3 } },
      { at: 0.3, attacks: ['talons', 'feathers', 'moonbeam', 'gale'], speedMult: 1.3 },
    ],
    lore: 'Canopy realm. The great owl circles the highest bough on moonless nights.',
  },
};
/** World bosses that appear once the main quest is complete. */
export const WORLD_BOSSES: string[] = ['bs_ashmantle', 'bs_tarnmother', 'bs_stormcrest'];

// ------------------------------------------------------------------------------------------------
// Camps. Dense on purpose: the forest should never feel empty.
function camp(
  id: string, loc: string, zone: CampDef['zone'], radius: number, level: [number, number],
  enemies: [string, number][], respawn = 120, rareChance = 0.08, requires?: string,
): CampDef {
  const c: CampDef = { id, loc, radius, zone, level, respawn, rareChance, enemies: enemies.map(([def, count]) => ({ def, count })) };
  if (requires) c.requires = requires;
  return c;
}

export const CAMPS: CampDef[] = [
  // Stillwater 1-3
  camp('c_sw_start', 'track_s', 'stillwater', 10, [1, 1], [['sw_wolf', 1]], 90, 0),   // the first wolf is never a rare: two rifle shots, always
  // the new hunter's ground (the spawn, the South Track to the lodge, the first quest's stops): plain
  // wolves in ones and twos, never a rare (tests/firstwoods.test.mjs)
  camp('c_sw_birch', 'birch_hollow', 'stillwater', 8, [1, 2], [['sw_wolf', 1]], 90, 0),
  camp('c_sw_dock', 'dock_reeds', 'stillwater', 12, [1, 1], [['sw_wolf', 1]], 90, 0),   // with c_sw_start, the only wolves in the first 100 m
  // the first pack: two wolves held close (radius 6) where the first quest sends the hunter, so the first
  // fight is at about 15 m, not specks at 40 from the dock (docs/REVIEW-R3-INTERIM.md, W1); the Amber
  // Reeds pair 20 m on joins as the hunter presses in, and the quest asks for the four
  camp('c_sw_reeds', 'reed_pack', 'stillwater', 6, [1, 1], [['sw_wolf', 2]], 90, 0),
  camp('c_sw_pond_n', 'amber_reeds', 'stillwater', 16, [1, 2], [['sw_wolf', 2]], 90, 0),
  camp('c_sw_camp1', 'tanner_brake', 'stillwater', 12, [2, 2], [['sw_boar', 3]], 100),
  camp('c_sw_cabin', 'cabin_hollow', 'stillwater', 12, [2, 2], [['sw_wolf', 3]], 100),
  camp('c_sw_wolfden', 'wolfden', 'stillwater', 18, [2, 3], [['sw_wolf', 3]], 110),
  camp('c_sw_den_trail', 'den_trail', 'stillwater', 12, [2, 3], [['sw_wolf', 2]], 110),
  camp('c_sw_boarwallow', 'boarwallow', 'stillwater', 16, [2, 3], [['sw_boar', 2]], 110),
  camp('c_sw_wallow_n', 'wallow_n', 'stillwater', 12, [2, 2], [['sw_boar', 2]], 110, 0),   // level 2 and never a rare: 53 m from the first pack, a level-1 quest's place
  camp('c_sw_beaverdam', 'weir_bank', 'stillwater', 14, [3, 3], [['sw_wolf', 2]], 120),
  camp('c_sw_weir_boars', 'weir_wood', 'stillwater', 12, [3, 3], [['sw_boar', 2]], 120),
  camp('c_sw_blind', 'blind', 'stillwater', 18, [3, 3], [['sw_stag', 1], ['sw_boar', 2]], 120),
  camp('c_sw_track_e', 'stag_glade', 'stillwater', 18, [3, 3], [['sw_stag', 2]], 140),
  camp('c_sw_river_bend', 'alder_bank', 'stillwater', 14, [3, 4], [['sw_boar', 3]], 120),
  camp('c_sw_alder_wolves', 'alder_wood', 'stillwater', 12, [3, 4], [['sw_wolf', 2]], 120),
  camp('c_sw_mill', 'mill_wood', 'stillwater', 14, [3, 4], [['sw_wolf', 3]], 120),
  // Ashridge 4-6
  camp('c_ar_track_w', 'hound_hollow', 'ashridge', 16, [4, 4], [['ar_hound', 4]], 110),
  camp('c_ar_poachers', 'poachers', 'ashridge', 24, [4, 5], [['ar_gunner', 3], ['ar_skirm', 2]], 150, 0.1),
  camp('c_ar_poachers_pens', 'ash_pens', 'ashridge', 10, [4, 5], [['ar_hound', 3], ['ar_gunner', 1]], 150, 0.1),
  camp('c_ar_old_bridge', 'bridge_wood', 'ashridge', 14, [5, 5], [['ar_skirm', 3], ['ar_hound', 2]], 140),
  camp('c_ar_cragfoot', 'crag_scree', 'ashridge', 16, [5, 6], [['ar_bear', 2]], 150),
  camp('c_ar_cragfoot_watch', 'cragfoot', 'ashridge', 16, [5, 5], [['ar_gunner', 2], ['ar_skirm', 2]], 140),
  camp('c_ar_bearcave', 'bearcave', 'ashridge', 20, [6, 6], [['ar_bear', 3]], 160),
  camp('c_ar_falls', 'mossfall_pool', 'ashridge', 18, [6, 7], [['ar_bear', 1], ['ar_hound', 3]], 140),
  camp('c_ar_look1', 'lookout_l1', 'ashridge', 12, [5, 5], [['ar_gunner', 3], ['ar_hound', 2]], 180, 0.1, 'mq4_lookout:climb'),
  camp('c_ar_look2', 'lookout_l2', 'ashridge', 12, [5, 6], [['ar_gunner', 2], ['ar_skirm', 3]], 180, 0.1, 'mq4_lookout:climb'),
  camp('c_ar_look3', 'lookout_l3', 'ashridge', 12, [6, 6], [['ar_gunner', 3], ['ar_skirm', 2], ['ar_hound', 1]], 180, 0.12, 'mq4_lookout:climb'),
  // Brakkenhold 7-9
  camp('c_bk_gate', 'gate_wood', 'brakkenhold', 12, [7, 7], [['bk_crawler', 4]], 120),
  camp('c_bk_maw', 'maw_rim', 'brakkenhold', 18, [7, 7], [['bk_bat', 3], ['bk_crawler', 3]], 130),
  camp('c_bk_gatehall', 'gatehall', 'brakkenhold', 20, [7, 7], [['bk_crawler', 6]], 130, 0.08, 'mq5_seal:seal'),
  camp('c_bk_cartstation', 'north_drift', 'brakkenhold', 12, [8, 8], [['bk_auto', 2]], 150),
  camp('c_bk_glimmer', 'glimmer_drift', 'brakkenhold', 12, [8, 8], [['bk_crawler', 5]], 120),
  camp('c_bk_glimmer_high', 'shard_gallery', 'brakkenhold', 12, [8, 8], [['bk_bat', 3], ['bk_crawler', 2]], 130),
  camp('c_bk_undertarn', 'undertarn', 'brakkenhold', 22, [8, 9], [['bk_bat', 4]], 140),
  camp('c_bk_tarn_approach', 'tarn_approach', 'brakkenhold', 6, [8, 9], [['bk_bat', 2]], 140),
  camp('c_bk_crawlnest', 'crawlnest', 'brakkenhold', 22, [8, 8], [['bk_crawler', 6]], 110, 0.1),
  camp('c_bk_crawlnest_deep', 'crawlnest', 'brakkenhold', 16, [9, 9], [['bk_crawler', 4], ['bk_bat', 2]], 130, 0.1),
  camp('c_bk_batroost', 'batroost', 'brakkenhold', 20, [8, 8], [['bk_bat', 5]], 130),
  camp('c_bk_foundry', 'foundry', 'brakkenhold', 22, [9, 9], [['bk_auto', 3]], 160),
  camp('c_bk_foundry_guns', 'foundry', 'brakkenhold', 18, [9, 9], [['bk_turret', 2], ['bk_auto', 1]], 170),
  camp('c_bk_deeplift', 'forge_west', 'brakkenhold', 10, [9, 9], [['bk_turret', 1], ['bk_auto', 2]], 170),
  // Silverbough 10-12
  camp('c_sb_liftbase', 'mossbough', 'silverbough', 14, [10, 10], [['sb_gloom', 3]], 140),
  camp('c_sb_lifttop', 'lift_bridge', 'silverbough', 14, [10, 10], [['sb_sentinel', 2]], 150),
  camp('c_sb_stones', 'stones', 'silverbough', 20, [10, 11], [['sb_wisp', 3], ['sb_sentinel', 1]], 150),
  camp('c_sb_bridge_e', 'bridge_e', 'silverbough', 18, [10, 11], [['sb_gloom', 2], ['sb_sentinel', 2]], 150),
  camp('c_sb_aerie', 'aerie', 'silverbough', 24, [11, 11], [['sb_gloom', 4]], 140, 0.1),
  camp('c_sb_aerie_ledge', 'aerie', 'silverbough', 16, [11, 11], [['sb_gloom', 2], ['sb_wisp', 1]], 150),
  camp('c_sb_moonwell', 'moonwell', 'silverbough', 20, [11, 11], [['sb_wisp', 3]], 140),
  camp('c_sb_bridge_w', 'bridge_w', 'silverbough', 16, [11, 12], [['sb_sentinel', 3]], 160),
  camp('c_sb_highbough', 'highbough', 'silverbough', 22, [12, 12], [['sb_sentinel', 2], ['sb_gloom', 2]], 160),
  camp('c_sb_zip_top', 'zip_top', 'silverbough', 7, [12, 12], [['sb_gloom', 3]], 150),
  camp('c_sb_wardpost', 'ward_bridge', 'silverbough', 14, [12, 12], [['sb_sentinel', 3], ['sb_wisp', 2]], 160, 0.1),
  camp('c_sb_watch', 'ward_east', 'silverbough', 8, [11, 11], [['sb_sentinel', 1], ['sb_wisp', 2]], 160, 0, 'mq7_silverbough:wardpost'),
  camp('c_sb_crowngate', 'fernbough', 'silverbough', 14, [12, 12], [['sb_wisp', 3], ['sb_sentinel', 2]], 170),
  // The Hush 13-15
  camp('c_hu_track_n', 'hush_track', 'hush', 18, [13, 13], [['hu_stalker', 3]], 140),
  camp('c_hu_greywood_w', 'greywood_edge', 'hush', 20, [13, 13], [['hu_treant', 1], ['hu_stalker', 3]], 160),
  camp('c_hu_greywood_n', 'greywood_n', 'hush', 22, [14, 14], [['hu_stalker', 4]], 150, 0.1),
  camp('c_hu_greywood_e', 'greybark_walk', 'hush', 18, [14, 14], [['hu_treant', 2]], 170),
  camp('c_hu_camp2', 'hart_glade', 'hush', 18, [13, 14], [['hu_stalker', 2], ['hu_treant', 1]], 160),
  camp('c_hu_deep1', 'stope_head', 'hush', 10, [13, 13], [['hu_deepauto', 3], ['hu_rootcrawler', 3]], 180, 0.1, 'mq8_seed:descend'),
  camp('c_hu_deep2', 'deep_l2', 'hush', 18, [13, 14], [['hu_deepauto', 2], ['hu_rootcrawler', 4]], 180, 0.12, 'mq8_seed:descend'),
  camp('c_hu_roothall', 'roothall', 'hush', 18, [14, 14], [['hu_rootcrawler', 4], ['hu_heartwisp', 2]], 180, 0.1, 'mq9_king:open'),
  camp('c_hu_sapway', 'sapway', 'hush', 16, [14, 14], [['hu_heartwisp', 3], ['hu_rootcrawler', 3]], 180, 0.1, 'mq9_king:open'),
  camp('c_hu_heartchamber', 'heartchamber', 'hush', 20, [14, 15], [['hu_treant', 1], ['hu_heartwisp', 3]], 180, 0.12, 'mq9_king:open'),
  camp('c_hu_upper_rings', 'upper_rings', 'hush', 20, [15, 15], [['hu_heartwisp', 2], ['hu_rootcrawler', 3], ['hu_treant', 1]], 180, 0.12, 'mq9_king:open'),
];

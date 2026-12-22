// The item database. Every weapon seed from world/cast.ts gets full stats here, plus a few
// drop/shop-only fillers so each weapon class has something every 2-3 levels, plus garb, charms,
// consumables, materials, trophies, mount items and quest items.

import { WEAPONS, WEAPON_CLASS_SLOT } from '../world/cast.ts';
import type { WeaponClass, WeaponSeed, WeaponSlot } from '../world/cast.ts';
import type { DamageKind } from '../core/events.ts';
import { MOVESETS, comboDpsFactor } from './moves.ts';
import { levelAttackMult, nicePrice, weaponBase } from './curves.ts';

// ---------------------------------------------------------------------------------------------
// Rarity
// ---------------------------------------------------------------------------------------------

export type Rarity = 'common' | 'fine' | 'rare' | 'epic' | 'legend';
export const RARITIES: readonly Rarity[] = ['common', 'fine', 'rare', 'epic', 'legend'];
export const RARITY_RANK: Record<Rarity, number> = { common: 0, fine: 1, rare: 2, epic: 3, legend: 4 };
export const RARITY_NAME: Record<Rarity, string> = { common: 'Common', fine: 'Fine', rare: 'Rare', epic: 'Epic', legend: 'Legendary' };
/** UI colours: text/border colour per rarity, readable on dark panels. */
export const RARITY_COLOR: Record<Rarity, string> = {
  common: '#d8d0c0', fine: '#6ad46a', rare: '#4aa8ff', epic: '#c06bff', legend: '#ffb534',
};
/** Darker tint for slot backgrounds / beams. */
export const RARITY_BG: Record<Rarity, string> = {
  common: '#3a362f', fine: '#1f4424', rare: '#183a5e', epic: '#3f1f5c', legend: '#5c3a0c',
};
const RARITY_DMG: Record<Rarity, number> = { common: 1, fine: 1.06, rare: 1.12, epic: 1.18, legend: 1.25 };
const RARITY_PRICE: Record<Rarity, number> = { common: 1, fine: 1.5, rare: 2.3, epic: 3.4, legend: 5 };

// ---------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------

export type ItemKind = 'weapon' | 'garb' | 'charm' | 'consumable' | 'material' | 'trophy' | 'quest' | 'mount';
export type EquipSlot = 'melee' | 'whip' | 'ranged' | 'garb' | 'charm';
export const EQUIP_SLOTS: readonly EquipSlot[] = ['melee', 'whip', 'ranged', 'garb', 'charm'];

/** Additive stat modifiers (charms, garb, buffs). Percentages are fractions (0.1 = +10%). */
export interface StatMods {
  maxHp?: number;
  defence?: number;
  attackPct?: number;
  defencePct?: number;
  critChance?: number;
  critMult?: number;
  attackSpeed?: number;
  moveSpeed?: number;
  dodgeCooldownPct?: number;
  skillCooldownPct?: number;
  healPct?: number;
  goldFind?: number;
  xpPct?: number;
  whipRangePct?: number;
  staggerPct?: number;
  /** Extra waterskin charges. */
  waterskin?: number;
}

/** A weapon's on-hit property, read by the combat system. */
export interface WeaponProc {
  trigger: 'hit' | 'crit' | 'finisher' | 'kill' | 'every3';
  tag: 'bleed' | 'shock' | 'burn' | 'pierce' | 'heal' | 'ring' | 'slow';
  chance: number;
  /** Multiplier of weapon damage (dot per second, ring damage, chain damage) or heal fraction of max hp. */
  power: number;
  duration?: number;
  radius?: number;
}

export interface WeaponStats {
  cls: WeaponClass;
  slot: WeaponSlot;
  /** Base damage per hit at the weapon's level (before player level, rarity already applied). */
  damage: number;
  /** Animation-speed multiplier on top of the class timings. */
  speed: number;
  /** Melee reach (m) / effective range for ranged. */
  reach: number;
  crit: number;
  critMult: number;
  stagger: number;
  kind: DamageKind;
  /** Rough sustained damage per second (for tooltips/compare), at the weapon's level. */
  dps: number;
  /** Multiplier vs weak points / boss signal cores. */
  weakMult: number;
  procs: WeaponProc[];
  /** Whip */
  grappleRange?: number;
  pullRange?: number;
  /** Bow */
  drawTime?: number;
  /** Rifle / repeater */
  magSize?: number;
  reload?: number;
  fireInterval?: number;
  zoomFov?: number;
  /** Bonus added to the moveset headshot multiplier. */
  headshotBonus?: number;
  /** Rifle rounds pass through bodies. */
  pierce?: boolean;
}

export type ConsumableEffect =
  | { type: 'heal'; pct: number }
  | { type: 'regen'; pct: number; duration: number }
  | { type: 'buff'; buff: string; duration: number; mods: StatMods; tags?: string[] }
  | { type: 'mount'; action: 'hire' | 'feed' };

export interface ItemDef {
  id: string;
  name: string;
  kind: ItemKind;
  rarity: Rarity;
  /** Item level (gear) / tier level (loot). */
  level: number;
  /** Minimum player level to equip/use. */
  reqLevel: number;
  /** Icon key for the UI atlas. */
  icon: string;
  /** One-line tooltip text (what it does). */
  desc: string;
  flavor?: string;
  /** Buy price in marks (shops may override). 0 = cannot be bought. */
  price: number;
  /** Sell price in marks. 0 = cannot be sold (quest/key items). */
  sell: number;
  /** Max per bag slot. 1 for gear. */
  stack: number;
  /** Where it comes from (cast.ts convention: 'shop:brask', 'elite:<id>', 'drop:<enemy>', 'quest:<id>'...). */
  source: string;
  slot?: EquipSlot;
  weapon?: WeaponStats;
  garb?: { defence: number; maxHp: number; tier: number };
  mods?: StatMods;
  use?: ConsumableEffect;
  /** Special property line for the tooltip. */
  special?: string;
  /** Key items live in a separate pouch: no bag slot, cannot sell or drop. */
  key?: boolean;
  /** Can appear as random gear in drop tables / caches. */
  dropPool?: boolean;
}

export const ITEMS: Record<string, ItemDef> = {};

/** Add an item (quests may register their own quest items at boot). Re-registering replaces. */
export function registerItem(def: Omit<ItemDef, 'reqLevel' | 'stack' | 'sell' | 'price' | 'rarity' | 'level' | 'icon' | 'source'> & Partial<ItemDef>): ItemDef {
  const full: ItemDef = {
    rarity: 'common', level: 1, icon: def.kind, source: 'misc', price: 0, sell: 0,
    stack: def.kind === 'weapon' || def.kind === 'garb' || def.kind === 'charm' ? 1 : 99,
    ...def,
    reqLevel: def.reqLevel ?? 1,
  } as ItemDef;
  if (full.kind === 'quest') full.key = true;
  ITEMS[full.id] = full;
  return full;
}

export const item = (id: string): ItemDef | undefined => ITEMS[id];
export const itemName = (id: string): string => ITEMS[id]?.name ?? id;
export const isEquipment = (d: ItemDef | undefined): boolean => !!d?.slot;

// ---------------------------------------------------------------------------------------------
// Weapons
// ---------------------------------------------------------------------------------------------

/** Per-class damage factor (so a class's sustained DPS lands near the others) and defaults. */
const CLASS: Record<WeaponClass, {
  factor: number; reach: number; crit: number; critMult: number; stagger: number; kind: DamageKind; icon: string;
}> = {
  scimitar: { factor: 1.0, reach: 2.4, crit: 0.06, critMult: 1.7, stagger: 1.0, kind: 'slash', icon: 'w_scimitar' },
  spear: { factor: 1.0, reach: 3.6, crit: 0.05, critMult: 1.7, stagger: 1.0, kind: 'pierce', icon: 'w_spear' },
  daggers: { factor: 1.0, reach: 1.9, crit: 0.14, critMult: 1.8, stagger: 0.8, kind: 'slash', icon: 'w_daggers' },
  maul: { factor: 2.0, reach: 2.7, crit: 0.04, critMult: 1.7, stagger: 1.3, kind: 'blunt', icon: 'w_maul' },
  whip: { factor: 0.75, reach: 6.5, crit: 0.06, critMult: 1.7, stagger: 1.0, kind: 'whip', icon: 'w_whip' },
  bow: { factor: 2.2, reach: 70, crit: 0.06, critMult: 1.7, stagger: 1.0, kind: 'arrow', icon: 'w_bow' },
  rifle: { factor: 3.4, reach: 120, crit: 0.08, critMult: 1.85, stagger: 1.0, kind: 'bullet', icon: 'w_rifle' },
  repeater: { factor: 0.5, reach: 50, crit: 0.05, critMult: 1.7, stagger: 1.0, kind: 'arrow', icon: 'w_repeater' },
};

interface WeaponExtra {
  special?: string;
  procs?: WeaponProc[];
  over?: Partial<WeaponStats>;
  mods?: StatMods;
}

/** Hand-authored per-weapon properties (cast ids + fillers). */
const WEAPON_EXTRA: Record<string, WeaponExtra> = {
  scimitar_worn: {},
  scimitar_caravan: { special: 'Swings 6% faster.', over: { speed: 1.06 } },
  scimitar_saltsteel: { special: 'Combo finishers restore 2% of your health.', procs: [{ trigger: 'finisher', tag: 'heal', chance: 1, power: 0.02 }] },
  scimitar_tulwar: { special: '+4% crit chance.', over: { crit: 0.1 } },
  scimitar_duskfang: { special: 'Critical hits open a bleeding wound (4 s).', procs: [{ trigger: 'crit', tag: 'bleed', chance: 1, power: 0.25, duration: 4 }] },
  scimitar_shamshir: { special: 'Kills refresh 1 s of every skill cooldown.', procs: [{ trigger: 'kill', tag: 'ring', chance: 1, power: 0, duration: 1 }] },
  scimitar_longsignal: {
    special: 'Every third hit rings out the fifth voice: a 3 m shock wave. Skills recover 15% faster.',
    procs: [{ trigger: 'every3', tag: 'ring', chance: 1, power: 0.6, radius: 3 }], mods: { skillCooldownPct: -0.15 },
  },
  spear_reed: { special: '+0.4 m reach.', over: { reach: 4.0 } },
  spear_bonetip: { special: 'Thrusts slow the target by 20% for 2 s.', procs: [{ trigger: 'hit', tag: 'slow', chance: 0.35, power: 0.2, duration: 2 }] },
  spear_ribbone: { special: 'Thrusts pierce into a second target at full damage.', procs: [{ trigger: 'hit', tag: 'pierce', chance: 1, power: 1 }] },
  spear_saltcutter: { special: '+15% stagger.', over: { stagger: 1.15 } },
  spear_stormglass: { special: '30% of hits arc lightning into the target (shock, 2 s).', procs: [{ trigger: 'hit', tag: 'shock', chance: 0.3, power: 0.35, duration: 2 }] },
  spear_partisan: { special: '+0.5 m reach, +10% stagger.', over: { reach: 4.1, stagger: 1.1 } },
  daggers_sister: {},
  daggers_jackal: { special: 'Hits on bleeding targets deal +15%.', procs: [{ trigger: 'hit', tag: 'bleed', chance: 0.2, power: 0.2, duration: 3 }] },
  daggers_fulgur: { special: 'Critical hits jump as lightning to one nearby enemy.', procs: [{ trigger: 'crit', tag: 'shock', chance: 1, power: 0.6, radius: 5 }] },
  daggers_kris: { special: '+8% attack speed.', over: { speed: 1.08 } },
  maul_mallet: { special: 'Cheap, heavy, honest.' },
  maul_mason: { special: '+20% stagger: brutes buckle.', over: { stagger: 1.5 } },
  maul_glass: { special: 'Weak-point hits shatter for +25%.', over: { weakMult: 1.25 } },
  maul_dunebreaker: { special: 'Charged slams knock chargers and brutes flat (+40% stagger on heavies).', over: { stagger: 1.4 } },
  maul_torbreaker: { special: 'Double damage to weak points and signal cores.', over: { weakMult: 2.0, stagger: 1.6 } },
  whip_drover: { special: 'Grapple 14 m.' },
  whip_ninebraid: { special: 'Thunder Snap staggers 25% harder. Grapple 16 m.', over: { stagger: 1.25 } },
  whip_singergut: { special: 'Reaches 8 m. Grapple 20 m.', over: { reach: 8 } },
  whip_thundercrack: {
    special: 'Every crack shocks (2 s). Reaches 8 m. Grapple 22 m.', over: { reach: 8 },
    procs: [{ trigger: 'hit', tag: 'shock', chance: 1, power: 0.3, duration: 2 }],
  },
  bow_horn: {},
  bow_kitewing: { special: 'Draws 15% faster.', over: { drawTime: 0.64 } },
  bow_banner: { special: 'Heavy draw: +20% stagger.', over: { stagger: 1.2 } },
  bow_choirstring: {
    special: 'Perfect releases pierce and sing: a 2 m ring of sound where they land.', over: { drawTime: 0.68 },
    procs: [{ trigger: 'hit', tag: 'ring', chance: 1, power: 0.4, radius: 2 }],
  },
  rifle_jezail: { special: 'Single shot. Bolt reload 1.4 s.' },
  rifle_glasseye: { special: 'Ground lens: 16° zoom, headshots +0.5x.', over: { zoomFov: 16, headshotBonus: 0.5 } },
  rifle_torkiller: { special: 'Rounds pierce bodies; 1.5x vs signal cores.', over: { pierce: true, weakMult: 1.5, zoomFov: 18 } },
  repeater_scorpion: { special: '12-bolt drum.' },
  repeater_stinger: { special: 'Light: reloads 20% faster.', over: { reload: 1.28 } },
  repeater_hornet: { special: '18-bolt drum.', over: { magSize: 18 } },
};

/** Fillers: not in cast.ts (drop/shop only). Visuals key off `cls`. */
const FILLER_WEAPONS: WeaponSeed[] = [
  { id: 'scimitar_caravan', name: 'Caravan Sabre', cls: 'scimitar', level: 3, rarity: 'common', source: 'shop:brask', flavor: 'Issued to every guard on the Salt Road. Most of them still have theirs.' },
  { id: 'scimitar_tulwar', name: 'Banner Tulwar', cls: 'scimitar', level: 8, rarity: 'fine', source: 'drop', flavor: 'The hole in the flag is etched on the blade.' },
  { id: 'scimitar_shamshir', name: 'Redwall Shamshir', cls: 'scimitar', level: 12, rarity: 'fine', source: 'shop:brask', flavor: 'Brask\'s best work. He will tell you so.' },
  { id: 'spear_bonetip', name: 'Bonetip Spear', cls: 'spear', level: 5, rarity: 'common', source: 'drop', flavor: 'A jackal-shin point lashed to a tent pole.' },
  { id: 'spear_saltcutter', name: "Saltcutter's Pike", cls: 'spear', level: 9, rarity: 'common', source: 'shop:brask', flavor: 'For prying salt slabs. And other things.' },
  { id: 'spear_partisan', name: 'Banner Partisan', cls: 'spear', level: 13, rarity: 'fine', source: 'drop', flavor: 'Wide-bladed. Carried by Rusk\'s honour guard.' },
  { id: 'daggers_jackal', name: 'Jackal-Tooth Knives', cls: 'daggers', level: 7, rarity: 'fine', source: 'drop', flavor: 'Serrated with real teeth.' },
  { id: 'daggers_kris', name: 'Rimrunner Kris', cls: 'daggers', level: 12, rarity: 'fine', source: 'shop:brask', flavor: 'Wavy blades for the narrow places.' },
  { id: 'maul_mallet', name: 'Tent-Peg Mallet', cls: 'maul', level: 3, rarity: 'common', source: 'shop:brask', flavor: 'Drives pegs into hardpan. Drives skitters into it too.' },
  { id: 'maul_dunebreaker', name: 'Dunebreaker', cls: 'maul', level: 10, rarity: 'rare', source: 'elite:old_longhorn', flavor: 'Old Longhorn\'s horn, socketed on a strider\'s thighbone.' },
  { id: 'maul_glass', name: 'Glass-Knuckle Hammer', cls: 'maul', level: 9, rarity: 'fine', source: 'drop', flavor: 'Fulgurite studs on a saltcutter\'s sledge.' },
  { id: 'bow_banner', name: 'Banner Longbow', cls: 'bow', level: 10, rarity: 'fine', source: 'drop', flavor: 'Taller than its archer.' },
  { id: 'repeater_stinger', name: 'Saltcutter Stinger', cls: 'repeater', level: 8, rarity: 'common', source: 'shop:brask', flavor: 'Built for shooting kites off the salt stacks.' },
];

function weaponPrice(level: number, rarity: Rarity) {
  return nicePrice((30 + 18 * Math.pow(level, 1.55)) * RARITY_PRICE[rarity]);
}

function buildWeapon(seed: WeaponSeed) {
  const c = CLASS[seed.cls];
  const ex = WEAPON_EXTRA[seed.id] ?? {};
  const damage = Math.round(weaponBase(seed.level) * c.factor * RARITY_DMG[seed.rarity]);
  const ws: WeaponStats = {
    cls: seed.cls, slot: WEAPON_CLASS_SLOT[seed.cls], damage, speed: 1, reach: c.reach, crit: c.crit, critMult: c.critMult,
    stagger: c.stagger, kind: c.kind, dps: 0, weakMult: 1, procs: ex.procs ?? [],
  };
  const m = MOVESETS[seed.cls];
  if (m.cls === 'whip') {
    // Grapple/pull range grows with whip level: 14 m at L2 -> 22 m at L13.
    ws.grappleRange = Math.round(14 + (seed.level - 2) * 0.75);
    ws.pullRange = Math.round(9 + (seed.level - 2) * 0.45);
  } else if (m.cls === 'bow') {
    ws.drawTime = m.fire.drawTime;
    ws.zoomFov = m.zoomFov;
  } else if (m.cls === 'rifle') {
    ws.magSize = m.fire.magSize; ws.reload = m.fire.reload; ws.zoomFov = m.zoomFov;
  } else if (m.cls === 'repeater') {
    ws.magSize = m.fire.magSize; ws.reload = m.fire.reload; ws.fireInterval = m.fire.fireInterval; ws.zoomFov = m.zoomFov;
  }
  Object.assign(ws, ex.over);
  // Ranged DPS depends on draw / mag / reload overrides, so compute after.
  let f = comboDpsFactor(seed.cls) * ws.speed;
  if (m.cls === 'bow') f = m.fire.maxDmg / ((ws.drawTime ?? m.fire.drawTime) + m.fire.recovery + 0.1);
  if (m.cls === 'repeater') {
    const mag = ws.magSize ?? m.fire.magSize;
    f = mag / (mag * (ws.fireInterval ?? m.fire.fireInterval) + (ws.reload ?? m.fire.reload));
  }
  ws.dps = Math.round(damage * f * levelAttackMult(seed.level));
  const price = seed.source.startsWith('shop:') || seed.source === 'drop' || seed.source === 'start'
    ? weaponPrice(seed.level, seed.rarity) : 0;
  registerItem({
    id: seed.id, name: seed.name, kind: 'weapon', rarity: seed.rarity, level: seed.level,
    reqLevel: Math.max(1, seed.level - 2), icon: c.icon, flavor: seed.flavor,
    desc: `${m.style} ${seed.cls === 'daggers' ? 'paired daggers' : seed.cls}. ${MOVESETS[seed.cls].desc}`,
    special: ex.special, price, sell: Math.max(1, Math.floor(weaponPrice(seed.level, seed.rarity) * 0.25)),
    stack: 1, source: seed.source, slot: ws.slot, weapon: ws, mods: ex.mods,
    dropPool: (seed.source === 'drop' || seed.source.startsWith('shop:')) && seed.rarity !== 'epic' && seed.rarity !== 'legend',
  });
}

for (const w of WEAPONS) buildWeapon(w);
for (const w of FILLER_WEAPONS) buildWeapon(w);

// ---------------------------------------------------------------------------------------------
// Garb (single armour slot, 5 tiers)
// ---------------------------------------------------------------------------------------------

const GARB: [string, string, number, Rarity, number, number, string, string][] = [
  // id, name, level, rarity, defence, maxHp, source, flavor
  ['garb_wraps', "Traveller's Wraps", 1, 'common', 8, 20, 'start', 'Sun-bleached linen over a quilted vest. It has seen one road.'],
  ['garb_saltcutter', "Saltcutter's Layers", 4, 'common', 22, 40, 'shop:brask', 'Five layers of felt and salt-stiff hide. Breathes, somehow.'],
  ['garb_bonepicker', 'Bonepicker Harness', 7, 'fine', 40, 60, 'shop:brask', 'Singer-rib plates strapped over a leather jack.'],
  ['garb_bannerbreaker', "Banner-Breaker's Mail", 10, 'rare', 62, 85, 'shop:brask', 'Raider scale, re-riveted by someone who hated raiders.'],
  ['garb_signalkeeper', "Signal-Keeper's Mantle", 13, 'epic', 90, 110, 'dungeon:cantor', 'Woven by the first keepers. The hem still hums.'],
];
GARB.forEach(([id, name, level, rarity, defence, maxHp, source, flavor], i) => {
  const price = source.startsWith('shop:') ? nicePrice((40 + 20 * Math.pow(level, 1.55)) * RARITY_PRICE[rarity]) : 0;
  registerItem({
    id, name, kind: 'garb', rarity, level, reqLevel: Math.max(1, level - 1), icon: `garb_${i + 1}`, flavor,
    desc: `Desert garb. +${defence} defence, +${maxHp} health.`, price,
    sell: Math.floor(nicePrice((40 + 20 * Math.pow(level, 1.55)) * RARITY_PRICE[rarity]) * 0.25),
    stack: 1, source, slot: 'garb', garb: { defence, maxHp, tier: i + 1 }, dropPool: i >= 1 && i <= 3,
  });
});

// ---------------------------------------------------------------------------------------------
// Charms (one slot, small passives)
// ---------------------------------------------------------------------------------------------

const CHARMS: [string, string, number, Rarity, StatMods, string, string, string][] = [
  ['charm_caravan_coin', "Caravaner's Coin", 1, 'common', { goldFind: 0.15 }, '+15% marks from enemies and caches.', 'shop:fenn', 'Bitten so often it is barely round.'],
  ['charm_sandglass', 'Sandglass Bead', 2, 'common', { critChance: 0.04 }, '+4% critical chance.', 'shop:fenn', 'Lightning-glass, polished by a child.'],
  ['charm_drovers_knot', "Drover's Knot", 3, 'common', { whipRangePct: 0.15 }, 'Whip grapple and pull reach +15%.', 'shop:fenn', 'Hask ties one into every halter.'],
  ['charm_wellstone', 'Wellstone', 4, 'fine', { healPct: 0.25 }, 'Waterskin and food heal 25% more.', 'shop:fenn', 'A pebble from the bottom of the Lastwater well. Always cool.'],
  ['charm_jackal_tooth', 'Jackal-Tooth Cord', 5, 'fine', { attackSpeed: 0.08 }, '+8% attack speed.', 'drop', 'The fastest of the pack. Not fast enough.'],
  ['charm_dune_king', 'Crown of the Dune King', 5, 'rare', { defence: 12, maxHp: 30 }, '+12 defence, +30 health.', 'elite:old_clatter', 'The white-scarred crest plate of Old Clatter.'],
  ['charm_kite_feather', 'Kite-Feather Fetish', 6, 'fine', { dodgeCooldownPct: -0.25, moveSpeed: 0.04 }, 'Dodge recovers 25% faster, +4% move speed.', 'drop', 'Light as the wind that lifts it.'],
  ['charm_greyfin', "Greyfin's Tooth", 7, 'rare', { attackPct: 0.08, critChance: 0.03 }, '+8% damage, +3% critical chance.', 'elite:greyfin', 'Three caravans\' worth of grudge.'],
  ['charm_singer_scale', 'Singer Scale', 8, 'rare', { maxHp: 60 }, '+60 health.', 'collect', 'Shed from something that should not shed anything this small.'],
  ['charm_kite_mother', "Kite-Mother's Eye", 9, 'rare', { critChance: 0.05, staggerPct: 0.1 }, '+5% critical chance, +10% stagger.', 'elite:mother_carrion', 'It still tracks movement.'],
  ['charm_fulgurite', 'Fulgurite Heart', 10, 'rare', { critMult: 0.3 }, 'Critical hits deal +30% more.', 'drop', 'A golem\'s heart-core, gone quiet.'],
  ['charm_echo_bell', 'Echo Bell', 12, 'rare', { skillCooldownPct: -0.2 }, 'Skills recover 20% faster.', 'dungeon:chest', 'It rings a moment before you strike it.'],
  ['charm_listener', "Listener's Stone", 13, 'epic', { xpPct: 0.1, skillCooldownPct: -0.1, defence: 10 }, '+10% XP, skills 10% faster, +10 defence.', 'collect', 'Chipped from a standing stone that leans toward the mountain.'],
  ['charm_heartstone', 'Heartstone Chip', 14, 'epic', { attackPct: 0.1, defencePct: 0.1 }, '+10% damage, +10% defence.', 'drop:torspawn_heart', 'Warm. Beating, faintly.'],
  ['surveyors_glass', "Surveyor's Glass", 13, 'rare', { critMult: 0.15 }, 'Critical hits deal +15% more.', 'quest:found_survey', 'A brass sighting-glass. Stakes do not walk.'],
  ['listening_bell', 'Listening Bell', 13, 'epic', { maxHp: 60, xpPct: 0.05 }, '+60 health, +5% XP.', 'quest:side_vigil', 'Ring it near the mountain and listen to what comes back.'],
];
for (const [id, name, level, rarity, mods, desc, source, flavor] of CHARMS) {
  const base = nicePrice((25 + 14 * Math.pow(level, 1.5)) * RARITY_PRICE[rarity]);
  registerItem({
    id, name, kind: 'charm', rarity, level, reqLevel: 1, icon: 'charm', mods, desc, flavor, source,
    price: source.startsWith('shop:') ? base : 0, sell: Math.floor(base * 0.25), stack: 1, slot: 'charm',
    dropPool: source === 'drop',
  });
}

// ---------------------------------------------------------------------------------------------
// Consumables
// ---------------------------------------------------------------------------------------------

registerItem({ id: 'salt_cake', name: 'Salt-Cake', kind: 'consumable', rarity: 'common', level: 1, icon: 'food_saltcake', price: 15, sell: 3, stack: 20,
  source: 'shop:fenn', desc: '60 s: +15% damage and +8% attack speed.', flavor: 'Brine, dates and something crunchy. Wakes you right up.',
  use: { type: 'buff', buff: 'salt_cake', duration: 60, mods: { attackPct: 0.15, attackSpeed: 0.08 } } });
registerItem({ id: 'kite_jerky', name: 'Kite Jerky', kind: 'consumable', rarity: 'common', level: 1, icon: 'food_jerky', price: 12, sell: 3, stack: 20,
  source: 'shop:fenn', desc: 'Restores 30% health over 15 s. Works alongside the waterskin.', flavor: 'Tough as the bird. Tastes of smoke and regret.',
  use: { type: 'regen', pct: 0.3, duration: 15 } });
registerItem({ id: 'date_bread', name: 'Date Bread', kind: 'consumable', rarity: 'common', level: 1, icon: 'food_bread', price: 6, sell: 1, stack: 20,
  source: 'shop:fenn', desc: 'Instantly restores 20% health.', flavor: 'Lastwater\'s one recipe.',
  use: { type: 'heal', pct: 0.2 } });
registerItem({ id: 'bitter_coffee', name: 'Bitter Coffee', kind: 'consumable', rarity: 'fine', level: 4, icon: 'food_coffee', price: 20, sell: 5, stack: 20,
  source: 'shop:fenn', desc: '90 s: skills recover 25% faster.', flavor: 'Cardamom and grit. Mostly grit.',
  use: { type: 'buff', buff: 'bitter_coffee', duration: 90, mods: { skillCooldownPct: -0.25 } } });
registerItem({ id: 'grit_salve', name: 'Grit Salve', kind: 'consumable', rarity: 'fine', level: 6, icon: 'salve', price: 18, sell: 4, stack: 20,
  source: 'shop:fenn', desc: '90 s: +25% defence.', flavor: 'Rub it on. It stings. Then nothing does.',
  use: { type: 'buff', buff: 'grit_salve', duration: 90, mods: { defencePct: 0.25 } } });
registerItem({ id: 'fire_oil', name: 'Fire Oil', kind: 'consumable', rarity: 'fine', level: 8, icon: 'oil', price: 25, sell: 6, stack: 20,
  source: 'shop:fenn', desc: '60 s: melee and whip hits set enemies burning.', flavor: 'Pitch, salt-fat and a prayer.',
  use: { type: 'buff', buff: 'fire_oil', duration: 60, mods: {}, tags: ['burn'] } });

// ---------------------------------------------------------------------------------------------
// Mount items (Hask)
// ---------------------------------------------------------------------------------------------

registerItem({ id: 'camel_writ', name: 'Hire Writ', kind: 'mount', rarity: 'common', level: 1, icon: 'writ', price: 15, sell: 0, stack: 10,
  source: 'shop:hask', desc: 'Call a hired camel to your side once.', flavor: 'Stamped with Hask\'s thumb. The camel knows the thumb.',
  use: { type: 'mount', action: 'hire' } });
registerItem({ id: 'camel_feed', name: 'Camel Feed', kind: 'mount', rarity: 'common', level: 1, icon: 'feed', price: 5, sell: 1, stack: 20,
  source: 'shop:hask', desc: 'Restores your camel and gives it 20 s of fresh legs.', use: { type: 'mount', action: 'feed' } });
registerItem({ id: 'camel_whistle', name: 'Camel Whistle', kind: 'mount', rarity: 'fine', level: 3, icon: 'whistle', price: 220, sell: 0, stack: 1, key: true,
  source: 'shop:hask', desc: 'Your own camel. Whistle and it comes, anywhere it can walk.', flavor: 'Two notes. Hers are named Biscuit and Ash.' });
registerItem({ id: 'camel_saddle', name: 'Racing Saddle', kind: 'mount', rarity: 'rare', level: 8, icon: 'saddle', price: 600, sell: 0, stack: 1, key: true,
  source: 'shop:hask', desc: 'Your camel runs 15% faster and turns tighter.', flavor: 'Lighter than it has any right to be.' });

// ---------------------------------------------------------------------------------------------
// Materials and trophies
// ---------------------------------------------------------------------------------------------

const MATERIALS: [string, string, number, Rarity, number, string][] = [
  // id, name, level, rarity, sell, desc
  ['skitter_plate', 'Skitter Plate', 1, 'common', 3, 'A shell plate. Fenn buys them for roof tiles.'],
  ['gilded_plate', 'Gilded Plate', 2, 'fine', 30, 'Gold-veined shell. Worth a small fortune in Lastwater.'],
  ['ray_skin', 'Ray Skin', 4, 'common', 5, 'Thin, tough, sand-coloured. Tent-makers pay for it.'],
  ['sunback_skin', 'Sunback Skin', 5, 'fine', 45, 'Shimmers gold where the sun has touched it.'],
  ['strider_horn', 'Strider Horn', 8, 'common', 10, 'Ridged and heavy. Brask grinds them for hilts.'],
  ['ironhorn', 'Ironhorn', 9, 'fine', 70, 'Dense as metal. It rings when tapped.'],
  ['jackal_fang', 'Jackal Fang', 3, 'common', 4, 'Long, yellow, still sharp.'],
  ['pale_pelt', 'Pale Pelt', 4, 'fine', 38, 'White fur that never takes the sand.'],
  ['finback_fin', 'Finback Fin', 5, 'common', 6, 'Leathery and stiff. Drum skins.'],
  ['gilt_fin', 'Gilt Fin', 6, 'fine', 50, 'Catches the light from a dune away.'],
  ['kite_feather', 'Kite Feather', 6, 'common', 7, 'A flight feather as long as your arm.'],
  ['storm_feather', 'Stormwing Feather', 7, 'fine', 60, 'Crackles when you stroke it the wrong way.'],
  ['singer_barb', 'Singer-Barb', 7, 'common', 8, 'A hooked barb from a Singer\'s hide. Nettle wants these.'],
  ['elder_totem', 'Elder Totem', 8, 'fine', 65, 'Bone and teeth bound in gut. It rattles a warning.'],
  ['glass_shard', 'Glass Shard', 9, 'common', 9, 'Lightning-glass. Cuts the hand that carries it.'],
  ['prism_shard', 'Prism Shard', 9, 'fine', 75, 'Splits sunlight into seven arguments.'],
  ['fulgurite_core', 'Fulgurite Core', 10, 'common', 16, 'The heart of a golem, still warm with storm.'],
  ['stormheart_core', 'Stormheart Core', 10, 'fine', 100, 'It flickers. Do not hold it near water.'],
  ['banner_token', 'Banner Token', 11, 'common', 11, 'A brass disc stamped with the hollow flag. The board pays for these.'],
  ['black_powder', 'Black Powder', 11, 'common', 9, 'Marksman\'s powder. Keep dry, keep far.'],
  ['duelist_sash', "Duelist's Sash", 11, 'fine', 85, 'Red silk, nicked in a hundred places.'],
  ['deadeye_lens', 'Deadeye Lens', 12, 'fine', 90, 'Ground glass. Brask will want it.'],
  ['gilded_spur', 'Gilded Spur', 12, 'fine', 90, 'From an armoured camel\'s rider. Nobody misses it.'],
  ['warden_rivet', 'Warden Rivet', 12, 'common', 14, 'A bronze rivet the size of a fist.'],
  ['gilded_rivet', 'Gilded Rivet', 12, 'fine', 100, 'Even the rivets were gilded down there.'],
  ['echo_shard', 'Humming Shard', 12, 'common', 14, 'It hums a note you almost recognise.'],
  ['discord_shard', 'Discord Shard', 13, 'fine', 105, 'It hums every note at once.'],
  ['tor_stone', 'Tor-Stone', 14, 'common', 18, 'Mountain rock that still twitches.'],
  ['heartstone_shard', 'Heartstone Shard', 14, 'fine', 130, 'Red as a coal and twice as warm.'],
];
for (const [id, name, level, rarity, sell, desc] of MATERIALS) {
  registerItem({ id, name, kind: 'material', rarity, level, icon: 'mat_' + id, price: 0, sell, stack: 99, source: 'drop', desc: desc + ' Sell or turn in.' });
}

/** Elite and boss trophies: bounty turn-ins (they also sell). */
const TROPHIES: [string, string, number, string][] = [
  ['trophy_old_clatter', "Old Clatter's Crest", 5, 'The Dune King\'s crest-plate. The bounty board will pay for proof.'],
  ['trophy_greyfin', "Greyfin's Dorsal", 7, 'The grey fin that took three caravans.'],
  ['trophy_marrowjaw', "Marrowjaw's Jaw", 8, 'The alpha\'s lower jaw, rings of old bone in the teeth.'],
  ['trophy_mother_carrion', "Mother Carrion's Crest", 9, 'A crown of feathers from the Queen of Kites.'],
  ['trophy_old_longhorn', "Old Longhorn's Horn", 10, 'One horn, taller than a tent pole. Proof enough for the board.'],
  ['trophy_prism_tyrant', 'Tyrant Prism', 11, 'The core of the Glass Sovereign. Lightning still lives in it.'],
  ['trophy_deadeye_vane', "Vane's Spyglass", 12, 'He never missed twice. He did miss once.'],
  ['trophy_captain_rusk', "Rusk's Pennant", 13, 'The Hollow Banner\'s own flag, hole and all.'],
  ['trophy_heartstone', 'First Stone', 14, 'The first piece of the mountain to fall, and to get up again.'],
  ['trophy_cantor', "The Cantor's Baton", 12, 'It conducted the Undercroft for a thousand years.'],
  ['trophy_sleeper', 'Shard of Uzur-Tor', 15, 'A splinter of the mountain that walked. It is quiet now.'],
];
for (const [id, name, level, desc] of TROPHIES) {
  registerItem({ id, name, kind: 'trophy', rarity: 'rare', level, icon: 'trophy', price: 0, sell: 20 * level, stack: 9, source: 'elite', desc });
}

// ---------------------------------------------------------------------------------------------
// Quest items (key pouch)
// ---------------------------------------------------------------------------------------------

const QUEST_ITEMS: [string, string, Rarity, string][] = [
  ['voice_key_erg', 'First Voice-Key', 'rare', 'Wakes the Erg Spire. It hums against your palm.'],
  ['voice_key_marrow', 'Second Voice-Key', 'rare', 'Wakes the Marrow Spire. Cold as a buried bone.'],
  ['voice_key_glass', 'Third Voice-Key', 'rare', 'Wakes the Glass Spire. Sparks crawl on it.'],
  ['voice_key_high', 'Fourth Voice-Key', 'rare', 'Wakes the High Spire. It is heavier than it should be.'],
  ['singer_hook', 'Singer Hook', 'fine', 'A barbed iron hook on a braided line. For climbing something alive.'],
  ['singer_caller', 'The Caller', 'epic', 'A drum-stake that sings into the sand. Something answers.'],
  ['pulpit_key', 'Pulpit Key', 'rare', 'Captain Rusk\'s key to the stair up the Pulpit mesa.'],
  ['signal_heart', 'Signal Heart', 'legend', 'The fifth voice, taken from the Cantor. It is singing to the mountain.'],
  ['waterskin', "Imra's Waterskin", 'common', 'Goat-hide, patched twice. Drink to heal.'],
  ['kite_sinew', 'Kite Sinew', 'common', 'Long, dry, elastic. Nettle braids it into the fall of a whip.'],
  ['storm_filament', 'Storm-Filament', 'rare', 'A thread of storm-wire from a golem core. It twitches.'],
  ['water_cask', "Fenn's Water Cask", 'common', 'A cask for the Hull family. On credit. Do not tell anyone.'],
  ['brothers_knife', "Kesh's Brother's Knife", 'fine', 'Still sharp. He kept it sharp for nothing his whole life.'],
  ['sealed_letter', 'Sealed Letter', 'common', 'Lastwater wax. Addressed to Tamsin Rahe.'],
];
for (const [id, name, rarity, desc] of QUEST_ITEMS) {
  registerItem({ id, name, kind: 'quest', rarity, level: 1, icon: 'q_' + id, price: 0, sell: 0, stack: 99, source: 'quest', desc, key: true });
}

// ---------------------------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------------------------

export const ALL_ITEMS = (): ItemDef[] => Object.values(ITEMS);

/** Gear eligible as random loot near `level` with rarity in [minRarity, maxRarity]. */
export function gearPool(level: number, minRarity: Rarity = 'common', maxRarity: Rarity = 'rare', spread: [number, number] = [-3, 1]): ItemDef[] {
  const lo = RARITY_RANK[minRarity];
  const hi = RARITY_RANK[maxRarity];
  return Object.values(ITEMS).filter((d) => d.dropPool && d.level >= level + spread[0] && d.level <= level + spread[1]
    && RARITY_RANK[d.rarity] >= lo && RARITY_RANK[d.rarity] <= hi);
}

/** Short stat lines for a tooltip. */
export function tooltipLines(id: string): string[] {
  const d = ITEMS[id];
  if (!d) return [];
  const out: string[] = [];
  if (d.weapon) {
    const w = d.weapon;
    out.push(`Damage ${w.damage}`, `DPS ~${w.dps}`, `Crit ${Math.round(w.crit * 100)}%`);
    if (w.slot !== 'ranged') out.push(`Reach ${w.reach} m`);
    if (w.grappleRange) out.push(`Grapple ${w.grappleRange} m`);
    if (w.magSize) out.push(`Magazine ${w.magSize}`);
  }
  if (d.garb) out.push(`Defence ${d.garb.defence}`, `Health +${d.garb.maxHp}`);
  if (d.special) out.push(d.special);
  if (d.kind === 'charm' || d.kind === 'consumable') out.push(d.desc);
  if (d.reqLevel > 1) out.push(`Requires level ${d.reqLevel}`);
  return out;
}

// Level curve, the XP budget other systems pay out, and the player's derived stats.

import { ITEMS } from './items.ts';
import type { EquipSlot, StatMods } from './items.ts';
import { MAX_LEVEL, clampLevel, defenceReduction, killXpBase, levelAttackMult, playerBaseHp } from './curves.ts';

export { MAX_LEVEL };

/**
 * XP needed to go from level i to i+1 (index = current level). Campaign milestones alone earn
 * level 15 before the finale. Creature XP and optional routes bring individual levels forward.
 */
export const XP_TABLE: readonly number[] = [
  0, // (unused)
  250, 600, 1400, 1900, 2400, 3000, 3900, 4900, 6300, 7700, 9400, 11400, 13600, 15500,
  0, // L15 = cap
];

export const xpToNext = (level: number): number => (level >= MAX_LEVEL ? 0 : XP_TABLE[clampLevel(level)]);
export const totalXpForLevel = (level: number): number => {
  let t = 0;
  for (let l = 1; l < clampLevel(level); l++) t += XP_TABLE[l];
  return t;
};

// ---------------------------------------------------------------------------------------------
// XP budget for the quest / world designers (call G.rpg.grantXp(n, source) with these).
// Main-quest chapter rewards are totals per chapter: split them across the chapter's steps as
// you like (e.g. 30% on intermediate steps, 70% on the turn-in).
// ---------------------------------------------------------------------------------------------

export const QUEST_XP = {
  /**
   * Main quest, per chapter (1-based index 1..10). The first nine add up to 82,350 against
   * the cap's 82,250. The last 100 cover round-off across individual step rewards.
   */
  main: [0, 220, 610, 3370, 5900, 8450, 13500, 13800, 18500, 18000, 0] as readonly number[],
  /** Recommended chapter beats the numbers were tuned for (main quest + moderate side content). */
  chapters: [
    '',
    '1 Dead Air (Salt Road -> Lastwater; L1-2)',
    '2 Lastwater (whip from Nettle, bow from Brask, Onnoway; L2-3)',
    '3 The First Voice (camel, the Razor, Erg Spire; ends ~L5)',
    '4 What the Bones Know (Ysolde, barbs, hook + caller, Marrow Spire; L5-7)',
    '5 Ride the Undertow (first Singer ride to the Glass Flats; ends ~L9)',
    '6 The Third Voice (Jun, golem cores, Glass Spire; ends ~L11)',
    '7 The Hollow Banner (Kesh, Captain Rusk, the Pulpit, fourth Voice; L11-12)',
    '8 The Undercroft (the Sink, the Cantor, Signal Heart; ends ~L13)',
    '9 The Mountain Walks (Uzur-Tor wakes, call the Singer; ends at L15)',
    '10 The Long Signal (Uzur-Tor; L15 on entry)',
  ] as readonly string[],
} as const;

/** Side quest turn-in XP for a quest whose content is at `level` (~ 7 same-level kills). */
export const sideQuestXp = (level: number) => Math.round(killXpBase(level) * 7);
/** Bounty-board turn-in (on top of the kill XP of the target itself). */
export const bountyXp = (level: number) => Math.round(killXpBase(level) * 5);
/** Happening (dynamic world event) completion. */
export const happeningXp = (level: number) => Math.round(killXpBase(level) * 7);
/** First discovery of a POI (vistas pay more: they are the climb-to-earn ones). */
export const discoveryXp = (level: number, vista = false) => Math.round(killXpBase(level) * (vista ? 6 : 3.5));
/** Each collectible / cache found. */
export const collectibleXp = (level: number) => Math.round(killXpBase(level) * 2.5);

/** Suggested gold (marks) per reward, same shape as the XP helpers. */
export const QUEST_GOLD = {
  main: [0, 40, 60, 150, 180, 260, 340, 380, 420, 500, 800] as readonly number[],
  side: (level: number) => Math.round(25 + 12 * level),
  bounty: (level: number) => Math.round(40 + 20 * level),
  happening: (level: number) => Math.round(15 + 8 * level),
} as const;

// ---------------------------------------------------------------------------------------------
// Derived stats
// ---------------------------------------------------------------------------------------------

/** Dodge is free; it only has a cooldown. */
export const DODGE_COOLDOWN = 0.55;
export const WATERSKIN_BASE = 3;
export const WATERSKIN_MAX_UPGRADES = 3;
/** Each sip heals this fraction of max hp over WATERSKIN_TIME seconds. */
export const WATERSKIN_HEAL = 0.45;
export const WATERSKIN_TIME = 1.2;
/** Out-of-combat health regen (fraction of max per second) after this many seconds unhurt. */
export const REGEN_DELAY = 6;
export const REGEN_RATE = 0.04;

export interface PlayerStats {
  level: number;
  maxHp: number;
  /** Multiplier on weapon damage from level + mods. */
  attack: number;
  defence: number;
  /** Damage reduction vs a same-level attacker (for the character sheet). */
  damageReduction: number;
  /** Added to the weapon's crit chance. */
  critChance: number;
  /** Added to the weapon's crit multiplier. */
  critMult: number;
  attackSpeed: number;
  moveSpeed: number;
  dodgeCooldown: number;
  skillCooldownMult: number;
  healMult: number;
  goldFind: number;
  xpMult: number;
  whipRangeMult: number;
  staggerMult: number;
  waterskinMax: number;
  /** Active buff tags (e.g. 'burn' from Fire Oil) the combat system may apply on hit. */
  tags: string[];
}

export function sumMods(list: (StatMods | undefined)[]): Required<StatMods> {
  const m: Required<StatMods> = {
    maxHp: 0, defence: 0, attackPct: 0, defencePct: 0, critChance: 0, critMult: 0, attackSpeed: 0, moveSpeed: 0,
    dodgeCooldownPct: 0, skillCooldownPct: 0, healPct: 0, goldFind: 0, xpPct: 0, whipRangePct: 0, staggerPct: 0, waterskin: 0,
  };
  for (const s of list) {
    if (!s) continue;
    for (const k in s) (m as any)[k] += (s as any)[k] ?? 0;
  }
  return m;
}

export function computeStats(
  level: number,
  equipped: Partial<Record<EquipSlot, string | null>>,
  extraMods: (StatMods | undefined)[] = [],
  waterskinUpgrades = 0,
  tags: string[] = [],
): PlayerStats {
  const mods: (StatMods | undefined)[] = [...extraMods];
  let garbDef = 0;
  let garbHp = 0;
  for (const slot in equipped) {
    const id = equipped[slot as EquipSlot];
    const d = id ? ITEMS[id] : undefined;
    if (!d) continue;
    if (d.garb) {
      garbDef += d.garb.defence;
      garbHp += d.garb.maxHp;
    }
    // Every equipped piece counts (incl. the holstered weapon) so swapping stance never shifts stats.
    if (d.mods) mods.push(d.mods);
  }
  const m = sumMods(mods);
  const lvl = clampLevel(level);
  const defence = Math.round((garbDef + m.defence) * (1 + m.defencePct));
  return {
    level: lvl,
    maxHp: Math.round(playerBaseHp(lvl) + garbHp + m.maxHp),
    attack: levelAttackMult(lvl) * (1 + m.attackPct),
    defence,
    damageReduction: defenceReduction(defence, lvl),
    critChance: m.critChance,
    critMult: m.critMult,
    attackSpeed: 1 + m.attackSpeed,
    moveSpeed: 1 + m.moveSpeed,
    dodgeCooldown: DODGE_COOLDOWN * Math.max(0.4, 1 + m.dodgeCooldownPct),
    skillCooldownMult: Math.max(0.4, 1 + m.skillCooldownPct),
    healMult: 1 + m.healPct,
    goldFind: 1 + m.goldFind,
    xpMult: 1 + m.xpPct,
    whipRangeMult: 1 + m.whipRangePct,
    staggerMult: 1 + m.staggerPct,
    waterskinMax: WATERSKIN_BASE + Math.min(WATERSKIN_MAX_UPGRADES, waterskinUpgrades) + m.waterskin,
    tags,
  };
}

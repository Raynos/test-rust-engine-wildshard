// Shared balance curves. Every other rpg module derives its numbers from these few functions so
// that one tweak here re-balances weapons, enemies and rewards together. Pure, no imports.

export const MAX_LEVEL = 15;

/**
 * Reference "power": what a level-appropriate common weapon's basic hit does in the hands of a
 * player of the same level, before crits/defence. L1 = 15, L15 = 193. Enemy hp is expressed in
 * multiples of this so TTK stays constant across the zone.
 */
export const power = (level: number) => 15 * Math.pow(1.2, clampLevel(level) - 1);

/** Player-level share of damage: the rest comes from the weapon. L15 = 2.12x. */
export const levelAttackMult = (level: number) => 1 + 0.08 * (clampLevel(level) - 1);

/** Weapon base damage for a common weapon of a given item level (per basic hit, class factor 1). */
export const weaponBase = (itemLevel: number) => power(itemLevel) / levelAttackMult(itemLevel);

/** Player hp from level alone (garb and charms add on top). 100 at L1, 450 at L15. */
export const playerBaseHp = (level: number) => 100 + 25 * (clampLevel(level) - 1);

/** Garb tier the balance assumes a player of this level is wearing (1..5). */
export const expectedGarbTier = (level: number) => (level >= 14 ? 5 : level >= 10 ? 4 : level >= 7 ? 3 : level >= 4 ? 2 : 1);

/**
 * Fraction of incoming damage removed by `defence` against an attacker of `attackerLevel`.
 * Diminishing returns; higher-level attackers punch through more.
 */
export const defenceReduction = (defence: number, attackerLevel: number) => {
  const d = Math.max(0, defence);
  return Math.min(0.75, d / (d + 50 + 10 * clampLevel(attackerLevel)));
};

/**
 * Damage multiplier from level difference (attacker - defender). Over-levelled by 3 hits ~1.3x,
 * under-levelled by 3 hits ~0.7x. Combined with the hp curve this makes +-3 feel trivial/deadly.
 */
export function levelDeltaMult(attackerLevel: number, defenderLevel: number): number {
  const d = Math.max(-6, Math.min(6, attackerLevel - defenderLevel));
  return d >= 0 ? 1 + 0.1 * d : Math.max(0.4, 1 + 0.1 * d);
}

/** Kill XP multiplier by (enemyLevel - playerLevel). Grey mobs (5+ under) give a trickle. */
export function xpDeltaMult(enemyLevel: number, playerLevel: number): number {
  const d = Math.round(enemyLevel - playerLevel);
  if (d >= 4) return 1.3;
  if (d >= 0) return 1 + 0.075 * d;
  return [1, 0.9, 0.75, 0.5, 0.25, 0.1][Math.min(5, -d)];
}

/** Base xp a normal mob of factor 1 gives at a level. L1 = 11, L5 = 34, L10 = 73, L15 = 123 (x archetype). */
export const killXpBase = (level: number) => {
  const l = clampLevel(level);
  return Math.round(6 + 4.5 * l + 0.22 * l * l);
};

/** Sell-price-ish scale for loot at a level (materials, coin). */
export const coinBase = (level: number) => 2 + 1.6 * clampLevel(level);

export function clampLevel(l: number): number {
  return l < 1 ? 1 : l > MAX_LEVEL ? MAX_LEVEL : Math.floor(l);
}

/** Round to a "nice" shop number: 5s under 200, 10s under 1000, 25s above. */
export function nicePrice(v: number): number {
  const step = v < 50 ? 1 : v < 200 ? 5 : v < 1000 ? 10 : 25;
  return Math.max(1, Math.round(v / step) * step);
}

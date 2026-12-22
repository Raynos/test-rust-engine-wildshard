// Movesets per weapon class: pure DATA consumed by the combat system.
//
// How to read the numbers
//  - `dmg` is a multiplier on the equipped weapon's resolved damage (see rpg.getWeapon()). It is
//    the TOTAL for the step: with `hits: n` each tick deals dmg / n. For skills with
//    `projectiles`, dmg is per projectile.
//  - Timings are seconds at attackSpeed 1. Divide by `G.rpg.stats.attackSpeed * weapon.speed`.
//    windup -> active (hit window, test the shape every frame, each target once) -> recovery.
//    `cancel` is the time into recovery after which dodge / next combo input may interrupt.
//    `chain` is how long after recovery ends the next press still continues the combo.
//  - `lunge` metres of committed forward motion over windup+active (motor.lunge()).
//  - Shapes are in the attacker's local frame, origin at the feet, facing forward:
//      arc:    sector of `reach` metres and `arc` radians total, centred forward
//      line:   box `reach` long, `width` wide (thrusts, whip cracks)
//      circle: everything within `reach` (spins, slams)
//  - `stagger` is compared against the target's poise (enemyStats). `knockback` is m/s.
//  - `hitStopMs` real-time freeze on connect; `shake` camera shake amount (0..1).

import type { DamageKind } from '../core/events.ts';
import type { WeaponClass } from '../world/cast.ts';

export type EffectTag =
  | 'aoe' | 'dash' | 'pull' | 'pierce' | 'burn' | 'bleed' | 'shock' | 'knockdown' | 'launch'
  | 'iframes' | 'multi' | 'root' | 'buff' | 'armor' | 'projectile' | 'stun' | 'leap' | 'shockwave'
  | 'slow';

export interface HitShape {
  kind: 'arc' | 'line' | 'circle';
  reach: number;
  /** Total sector angle in radians ('arc'). */
  arc?: number;
  /** Width in metres ('line'). */
  width?: number;
  /** Vertical extent above the feet; flyers above this need a whip or a gun. */
  height?: number;
}

export interface MeleeStep {
  id: string;
  name: string;
  anim: string;
  dmg: number;
  windup: number;
  active: number;
  recovery: number;
  cancel: number;
  chain: number;
  lunge: number;
  shape: HitShape;
  stagger: number;
  knockback: number;
  hitStopMs: number;
  shake: number;
  kind: DamageKind;
  /** Ticks per active window (spins, double stabs). `dmg` is split across them. Default 1. */
  hits?: number;
  /** Combat may let the player move at this fraction of speed while swinging. */
  moveScale?: number;
  tags?: EffectTag[];
}

export interface HeavyMove extends MeleeStep {
  /** Hold time for a full charge. Release earlier for `minDmg`..`dmg` linearly. */
  charge: number;
  minDmg: number;
  /** Hyper-armour while charging (not staggered by trash). */
  armored?: boolean;
}

export interface SkillDef {
  id: string;
  name: string;
  desc: string;
  /** Which class grants it ('any' for the ultimate). */
  cls: WeaponClass | 'any';
  cooldown: number;
  dmg: number;
  anim: string;
  windup: number;
  active: number;
  recovery: number;
  shape: HitShape;
  tags: EffectTag[];
  stagger: number;
  knockback: number;
  hitStopMs: number;
  shake: number;
  kind: DamageKind;
  /** Ticks per target; `dmg` is the total, split across them. */
  hits?: number;
  /** 'shock' chains: number of extra targets the effect jumps to (each takes full dmg). */
  chain?: number;
  /** Forward travel for dash / leap / lunge skills. */
  distance?: number;
  /** Duration of a buff / dot / root, seconds. */
  duration?: number;
  /** Per-second dot damage as a multiplier of weapon damage (burn/bleed/shock). */
  dotDmg?: number;
  /** Buff numbers (e.g. { attackPct: 0.25 }). */
  buff?: Record<string, number>;
  /** Ranged skills: projectile count / spread (radians) / speed. */
  projectiles?: number;
  spread?: number;
  speed?: number;
  /** Pull strength (m/s toward the player) for 'pull'. */
  pull?: number;
}

export interface MeleeMoveset {
  cls: 'scimitar' | 'spear' | 'daggers' | 'maul';
  style: string;
  desc: string;
  combo: MeleeStep[];
  heavy: HeavyMove;
  skills: [SkillDef, SkillDef];
  /** Movement speed scale while in an attack. */
  attackMoveScale: number;
}

export interface WhipMoveset {
  cls: 'whip';
  style: string;
  desc: string;
  /** Crack combo on the `alt` button. Reach comes from the weapon (`weapon.reach`). */
  combo: MeleeStep[];
  heavy: HeavyMove;
  /** Pull an enemy (rider off a camel, flyer out of the air, small things to your feet). */
  pull: {
    anim: string; windup: number; travel: number; recovery: number; dmg: number;
    /** Range comes from the weapon (`weapon.pullRange`). */
    pullSpeed: number; stagger: number;
    /** Archetypes that get yanked to the player; heavier ones pull the player to them instead. */
    yanks: string[];
    cooldown: number;
  };
  /** Grapple a rock lip / hook point. Range comes from the weapon (`weapon.grappleRange`). */
  grapple: { anim: string; throwTime: number; speed: number; popUp: number; cooldown: number };
  attackMoveScale: number;
}

export interface RangedCommon {
  /** Hip-fire spread and ADS spread, radians (cone half-angle). */
  hipSpread: number;
  adsSpread: number;
  adsTime: number;
  /** Camera zoom FOV while aiming down sights (weapon may override). */
  zoomFov: number;
  /** Recoil kick in radians. */
  recoil: number;
  headshotMult: number;
  moveScaleAds: number;
  /** Infinite ammo: only magazine reloads. */
  infiniteAmmo: true;
}

export interface BowMoveset extends RangedCommon {
  cls: 'bow';
  style: string;
  desc: string;
  fire: {
    drawTime: number; minCharge: number; minDmg: number; maxDmg: number;
    minSpeed: number; maxSpeed: number; gravity: number; recovery: number;
    /** Perfect release window after full draw: bonus damage. */
    perfectWindow: number; perfectBonus: number;
    kind: DamageKind; stagger: number; hitStopMs: number;
  };
  skills: [SkillDef, SkillDef];
}

export interface RifleMoveset extends RangedCommon {
  cls: 'rifle';
  style: string;
  desc: string;
  fire: {
    hitscan: true; magSize: number; reload: number; dmg: number; range: number;
    kind: DamageKind; stagger: number; knockback: number; hitStopMs: number; shake: number;
    /** Falloff beyond `range` to 0.6x at 2x range. */
    falloffMin: number;
  };
  skills: [SkillDef, SkillDef];
}

export interface RepeaterMoveset extends RangedCommon {
  cls: 'repeater';
  style: string;
  desc: string;
  fire: {
    magSize: number; fireInterval: number; reload: number; dmg: number;
    boltSpeed: number; gravity: number; range: number;
    kind: DamageKind; stagger: number; hitStopMs: number; shake: number;
    /** Spread bloom per shot (radians) and recovery per second. */
    bloom: number; bloomRecover: number; maxBloom: number;
  };
  skills: [SkillDef, SkillDef];
}

export type RangedMoveset = BowMoveset | RifleMoveset | RepeaterMoveset;
export type Moveset = MeleeMoveset | WhipMoveset | RangedMoveset;

const DEG = Math.PI / 180;

const step = (s: Partial<MeleeStep> & Pick<MeleeStep, 'id' | 'name' | 'anim' | 'dmg' | 'windup' | 'active' | 'recovery' | 'shape'>): MeleeStep => ({
  cancel: 0.12, chain: 0.35, lunge: 0.5, stagger: 0.3, knockback: 1.5, hitStopMs: 50, shake: 0.08, kind: 'slash', ...s,
});

const skill = (s: Partial<SkillDef> & Pick<SkillDef, 'id' | 'name' | 'desc' | 'cls' | 'cooldown' | 'dmg' | 'anim' | 'shape' | 'tags'>): SkillDef => ({
  windup: 0.2, active: 0.15, recovery: 0.4, stagger: 0.6, knockback: 3, hitStopMs: 70, shake: 0.2, kind: 'slash', ...s,
});

// ---------------------------------------------------------------------------------------------
// Melee
// ---------------------------------------------------------------------------------------------

export const SCIMITAR: MeleeMoveset = {
  cls: 'scimitar',
  style: 'Balanced',
  desc: 'Three flowing cuts and a spinning finisher. Good at everything.',
  attackMoveScale: 0.35,
  combo: [
    step({ id: 'scim_1', name: 'Rising Cut', anim: 'scim_1', dmg: 1.0, windup: 0.13, active: 0.1, recovery: 0.22, lunge: 0.6,
      shape: { kind: 'arc', reach: 2.4, arc: 110 * DEG, height: 2.2 }, stagger: 0.25, hitStopMs: 45 }),
    step({ id: 'scim_2', name: 'Return Cut', anim: 'scim_2', dmg: 1.05, windup: 0.11, active: 0.1, recovery: 0.24, lunge: 0.5,
      shape: { kind: 'arc', reach: 2.4, arc: 120 * DEG, height: 2.2 }, stagger: 0.25, hitStopMs: 45 }),
    step({ id: 'scim_3', name: 'Crescent', anim: 'scim_3', dmg: 1.6, windup: 0.2, active: 0.12, recovery: 0.38, lunge: 1.0, cancel: 0.2,
      shape: { kind: 'arc', reach: 2.7, arc: 160 * DEG, height: 2.4 }, stagger: 0.6, knockback: 4, hitStopMs: 85, shake: 0.2 }),
  ],
  heavy: {
    ...step({ id: 'scim_heavy', name: 'Sandstorm Spin', anim: 'scim_spin', dmg: 2.4, windup: 0.12, active: 0.35, recovery: 0.45, lunge: 0.8,
      shape: { kind: 'circle', reach: 2.9, height: 2.4 }, stagger: 0.9, knockback: 6, hitStopMs: 90, shake: 0.3, hits: 2 }),
    charge: 0.6, minDmg: 1.5,
  },
  skills: [
    skill({ id: 'scim_dervish', name: 'Whirling Dervish', cls: 'scimitar', cooldown: 10, dmg: 3.0, hits: 4, anim: 'scim_dervish',
      desc: 'Spin through the crowd: four sweeping cuts that drag you forward.',
      windup: 0.1, active: 0.9, recovery: 0.35, distance: 3, shape: { kind: 'circle', reach: 3.2 }, tags: ['aoe', 'multi'],
      stagger: 0.5, knockback: 2, hitStopMs: 40, shake: 0.15 }),
    skill({ id: 'scim_mirage', name: 'Mirage Step', cls: 'scimitar', cooldown: 8, dmg: 2.2, anim: 'scim_mirage',
      desc: 'Vanish into heat-shimmer and reappear behind your target with a cut.',
      windup: 0.08, active: 0.18, recovery: 0.3, distance: 6, shape: { kind: 'line', reach: 6, width: 1.6 },
      tags: ['dash', 'pierce', 'iframes'], stagger: 0.7, hitStopMs: 110, shake: 0.25 }),
  ],
};

export const SPEAR: MeleeMoveset = {
  cls: 'spear',
  style: 'Reach',
  desc: 'Long thrusts and a broad sweep. Stand still and hold a heavy thrust to stop a charging Strider.',
  attackMoveScale: 0.3,
  combo: [
    step({ id: 'spear_1', name: 'Thrust', anim: 'spear_1', dmg: 1.0, windup: 0.15, active: 0.09, recovery: 0.24, lunge: 0.7, kind: 'pierce',
      shape: { kind: 'line', reach: 3.6, width: 0.8, height: 2.2 }, stagger: 0.3, knockback: 2, hitStopMs: 45, tags: ['pierce'] }),
    step({ id: 'spear_2', name: 'Second Thrust', anim: 'spear_2', dmg: 1.1, windup: 0.14, active: 0.09, recovery: 0.26, lunge: 0.7, kind: 'pierce',
      shape: { kind: 'line', reach: 3.6, width: 0.8, height: 2.2 }, stagger: 0.3, knockback: 2, hitStopMs: 45, tags: ['pierce'] }),
    step({ id: 'spear_3', name: 'Twin Fang', anim: 'spear_3', dmg: 1.75, windup: 0.22, active: 0.14, recovery: 0.4, lunge: 1.2, kind: 'pierce', hits: 2,
      shape: { kind: 'line', reach: 4.0, width: 0.9, height: 2.3 }, stagger: 0.65, knockback: 5, hitStopMs: 80, shake: 0.18, tags: ['pierce'] }),
  ],
  heavy: {
    ...step({ id: 'spear_heavy', name: 'Impaling Lunge', anim: 'spear_lunge', dmg: 2.6, windup: 0.1, active: 0.22, recovery: 0.5, lunge: 5,
      kind: 'pierce', shape: { kind: 'line', reach: 4.2, width: 1.1, height: 2.3 }, stagger: 1.0, knockback: 7, hitStopMs: 110, shake: 0.3,
      tags: ['pierce', 'dash'] }),
    charge: 0.7, minDmg: 1.6, armored: true,
  },
  skills: [
    skill({ id: 'spear_sweep', name: 'Dune Sweep', cls: 'spear', cooldown: 9, dmg: 1.6, anim: 'spear_sweep',
      desc: 'A full circle at arm-and-shaft length that knocks everything off its feet.',
      windup: 0.22, active: 0.2, recovery: 0.45, shape: { kind: 'circle', reach: 4.2 }, tags: ['aoe', 'knockdown'],
      stagger: 1.0, knockback: 6, kind: 'blunt', hitStopMs: 80, shake: 0.25 }),
    skill({ id: 'spear_vault', name: 'Skyfall Vault', cls: 'spear', cooldown: 12, dmg: 2.6, anim: 'spear_vault',
      desc: 'Vault up to 8 m past a guard and drive the spear down. The shockwave hits on landing.',
      windup: 0.15, active: 0.55, recovery: 0.45, distance: 8, shape: { kind: 'circle', reach: 3.4 },
      tags: ['leap', 'aoe', 'iframes', 'shockwave'], stagger: 1.2, knockback: 7, kind: 'pierce', hitStopMs: 120, shake: 0.45 }),
  ],
};

export const DAGGERS: MeleeMoveset = {
  cls: 'daggers',
  style: 'Fast',
  desc: 'Five quick strikes, a dash straight through the enemy, and crits that bleed.',
  attackMoveScale: 0.6,
  combo: [
    step({ id: 'dag_1', name: 'Flick', anim: 'dag_1', dmg: 0.55, windup: 0.06, active: 0.06, recovery: 0.12, lunge: 0.35, cancel: 0.04,
      shape: { kind: 'arc', reach: 1.9, arc: 90 * DEG, height: 2 }, stagger: 0.12, knockback: 0.5, hitStopMs: 25, shake: 0.04 }),
    step({ id: 'dag_2', name: 'Cross', anim: 'dag_2', dmg: 0.55, windup: 0.06, active: 0.06, recovery: 0.12, lunge: 0.35, cancel: 0.04,
      shape: { kind: 'arc', reach: 1.9, arc: 90 * DEG, height: 2 }, stagger: 0.12, knockback: 0.5, hitStopMs: 25, shake: 0.04 }),
    step({ id: 'dag_3', name: 'Low Rake', anim: 'dag_3', dmg: 0.6, windup: 0.07, active: 0.06, recovery: 0.13, lunge: 0.4, cancel: 0.04,
      shape: { kind: 'arc', reach: 1.9, arc: 100 * DEG, height: 2 }, stagger: 0.15, knockback: 0.5, hitStopMs: 25, shake: 0.04 }),
    step({ id: 'dag_4', name: 'Spinning Hook', anim: 'dag_4', dmg: 0.65, windup: 0.08, active: 0.08, recovery: 0.14, lunge: 0.5, cancel: 0.05,
      shape: { kind: 'arc', reach: 2.0, arc: 140 * DEG, height: 2 }, stagger: 0.18, knockback: 1, hitStopMs: 30, shake: 0.06 }),
    step({ id: 'dag_5', name: 'Twin Rend', anim: 'dag_5', dmg: 1.1, windup: 0.12, active: 0.08, recovery: 0.3, lunge: 0.8, hits: 2,
      shape: { kind: 'arc', reach: 2.1, arc: 120 * DEG, height: 2 }, stagger: 0.45, knockback: 3, hitStopMs: 70, shake: 0.15, tags: ['bleed'] }),
  ],
  heavy: {
    ...step({ id: 'dag_heavy', name: 'Throat Opener', anim: 'dag_heavy', dmg: 2.2, windup: 0.08, active: 0.1, recovery: 0.35, lunge: 2.2,
      shape: { kind: 'line', reach: 2.4, width: 1.0, height: 2 }, stagger: 0.6, knockback: 2, hitStopMs: 110, shake: 0.2, tags: ['bleed'] }),
    charge: 0.45, minDmg: 1.2,
  },
  skills: [
    skill({ id: 'dag_shadowcut', name: 'Shadow Cut', cls: 'daggers', cooldown: 6, dmg: 2.0, anim: 'dag_dash',
      desc: 'Dash straight through your target, cutting twice on the way. Untouchable while moving.',
      windup: 0.05, active: 0.2, recovery: 0.25, distance: 7, hits: 2, shape: { kind: 'line', reach: 7, width: 1.6 },
      tags: ['dash', 'pierce', 'iframes'], stagger: 0.5, knockback: 1, hitStopMs: 60, shake: 0.15 }),
    skill({ id: 'dag_fan', name: 'Fan of Knives', cls: 'daggers', cooldown: 11, dmg: 0.8, anim: 'dag_fan',
      desc: 'Hurl a fan of seven blades. Each one opens a bleeding wound.',
      windup: 0.12, active: 0.1, recovery: 0.3, projectiles: 7, spread: 70 * DEG, speed: 40,
      shape: { kind: 'arc', reach: 12, arc: 70 * DEG }, tags: ['projectile', 'bleed', 'aoe'], duration: 4, dotDmg: 0.25,
      stagger: 0.2, knockback: 0.5, kind: 'pierce', hitStopMs: 20, shake: 0.08 }),
  ],
};

export const MAUL: MeleeMoveset = {
  cls: 'maul',
  style: 'Heavy',
  desc: 'Two enormous blows and a ground slam whose shockwave knocks the desert flat.',
  attackMoveScale: 0.15,
  combo: [
    step({ id: 'maul_1', name: 'Overhead', anim: 'maul_1', dmg: 1.0, windup: 0.4, active: 0.14, recovery: 0.5, lunge: 0.7, cancel: 0.3, chain: 0.5,
      kind: 'blunt', shape: { kind: 'arc', reach: 2.7, arc: 70 * DEG, height: 2.6 }, stagger: 0.9, knockback: 5, hitStopMs: 110, shake: 0.35 }),
    step({ id: 'maul_2', name: 'Upheaval', anim: 'maul_2', dmg: 1.3, windup: 0.42, active: 0.16, recovery: 0.6, lunge: 0.9, cancel: 0.35,
      kind: 'blunt', shape: { kind: 'arc', reach: 2.8, arc: 140 * DEG, height: 2.8 }, stagger: 1.3, knockback: 6, hitStopMs: 140, shake: 0.45,
      tags: ['launch'] }),
  ],
  heavy: {
    ...step({ id: 'maul_heavy', name: 'Earthsplitter', anim: 'maul_heavy', dmg: 2.0, windup: 0.2, active: 0.18, recovery: 0.8, lunge: 0.6,
      kind: 'crush', shape: { kind: 'line', reach: 7, width: 2.4, height: 2 }, stagger: 1.8, knockback: 8, hitStopMs: 160, shake: 0.6,
      tags: ['shockwave', 'knockdown'] }),
    charge: 1.0, minDmg: 1.2, armored: true,
  },
  skills: [
    skill({ id: 'maul_slam', name: 'Ground Slam', cls: 'maul', cooldown: 10, dmg: 1.9, anim: 'maul_slam',
      desc: 'Leap into a crushing landing. Carry a slide into the leap to reach a distant plate.',
      windup: 0.35, active: 0.2, recovery: 0.7, distance: 3, shape: { kind: 'circle', reach: 5.5 },
      tags: ['aoe', 'shockwave', 'knockdown', 'leap'], stagger: 2.0, knockback: 9, kind: 'crush', hitStopMs: 180, shake: 0.7 }),
    skill({ id: 'maul_juggernaut', name: 'Juggernaut', cls: 'maul', cooldown: 18, dmg: 0, anim: 'maul_roar',
      desc: 'Plant your feet and roar. For 8 s nothing staggers you and you hit 25% harder.',
      windup: 0.3, active: 0.1, recovery: 0.3, duration: 8, buff: { attackPct: 0.25, defencePct: 0.15 },
      shape: { kind: 'circle', reach: 0 }, tags: ['buff', 'armor'], stagger: 0, knockback: 0, hitStopMs: 0, shake: 0.3 }),
  ],
};

// ---------------------------------------------------------------------------------------------
// Whip (alt button in melee stance)
// ---------------------------------------------------------------------------------------------

export const WHIP: WhipMoveset = {
  cls: 'whip',
  style: 'Lash',
  desc: 'Cracks at range, yanks riders off camels and kites out of the sky, and pulls you up cliffs.',
  attackMoveScale: 0.55,
  combo: [
    step({ id: 'whip_1', name: 'Crack', anim: 'whip_1', dmg: 1.0, windup: 0.16, active: 0.06, recovery: 0.24, lunge: 0, kind: 'whip',
      shape: { kind: 'line', reach: 6.5, width: 0.8, height: 3.5 }, stagger: 0.35, knockback: 1, hitStopMs: 55, shake: 0.1 }),
    step({ id: 'whip_2', name: 'Backcrack', anim: 'whip_2', dmg: 1.0, windup: 0.14, active: 0.06, recovery: 0.26, lunge: 0, kind: 'whip',
      shape: { kind: 'line', reach: 6.5, width: 0.8, height: 3.5 }, stagger: 0.35, knockback: 1, hitStopMs: 55, shake: 0.1 }),
    step({ id: 'whip_3', name: 'Thunder Snap', anim: 'whip_3', dmg: 1.5, windup: 0.24, active: 0.08, recovery: 0.4, lunge: 0.3, kind: 'whip',
      shape: { kind: 'arc', reach: 6.5, arc: 50 * DEG, height: 3.5 }, stagger: 0.8, knockback: 3, hitStopMs: 90, shake: 0.22 }),
  ],
  heavy: {
    ...step({ id: 'whip_heavy', name: 'Coil Lash', anim: 'whip_coil', dmg: 2.2, windup: 0.1, active: 0.4, recovery: 0.4, lunge: 0, kind: 'whip',
      shape: { kind: 'circle', reach: 6.5, height: 3 }, stagger: 1.0, knockback: 5, hitStopMs: 90, shake: 0.3, hits: 2, tags: ['aoe'] }),
    charge: 0.7, minDmg: 1.3,
  },
  pull: {
    anim: 'whip_pull', windup: 0.12, travel: 0.18, recovery: 0.35, dmg: 0.6, pullSpeed: 14, stagger: 1.5,
    yanks: ['crawler', 'hound', 'flyer', 'rider', 'humanoid', 'shooter', 'caster'],
    cooldown: 1.5,
  },
  grapple: { anim: 'whip_grapple', throwTime: 0.18, speed: 22, popUp: 1.6, cooldown: 0.6 },
};

// ---------------------------------------------------------------------------------------------
// Ranged (first person)
// ---------------------------------------------------------------------------------------------

export const BOW: BowMoveset = {
  cls: 'bow',
  style: 'Draw & loose',
  desc: 'Hold to draw, release to loose. Full draw arcs flat and hits hard; perfect releases sing.',
  hipSpread: 2.5 * DEG, adsSpread: 0.15 * DEG, adsTime: 0.22, zoomFov: 48, recoil: 0.015, headshotMult: 2.0,
  moveScaleAds: 0.55, infiniteAmmo: true,
  fire: {
    drawTime: 0.75, minCharge: 0.15, minDmg: 0.35, maxDmg: 1.0, minSpeed: 28, maxSpeed: 72, gravity: 9.8, recovery: 0.22,
    perfectWindow: 0.18, perfectBonus: 0.25, kind: 'arrow', stagger: 0.5, hitStopMs: 60,
  },
  skills: [
    skill({ id: 'bow_volley', name: 'Kite Volley', cls: 'bow', cooldown: 10, dmg: 0.7, anim: 'bow_volley',
      desc: 'Loose five arrows in a fan. Point-blank, all five find the same throat.',
      windup: 0.2, active: 0.05, recovery: 0.35, projectiles: 5, spread: 18 * DEG, speed: 60,
      shape: { kind: 'arc', reach: 60, arc: 18 * DEG }, tags: ['projectile', 'aoe'], stagger: 0.4, knockback: 1, kind: 'arrow',
      hitStopMs: 30, shake: 0.08 }),
    skill({ id: 'bow_firearrow', name: 'Pitch Arrow', cls: 'bow', cooldown: 8, dmg: 1.6, anim: 'bow_fire',
      desc: 'A pitch-soaked arrow that bursts in a 3 m blaze and sets the ground burning.',
      windup: 0.3, active: 0.05, recovery: 0.3, projectiles: 1, speed: 55, duration: 4, dotDmg: 0.3,
      shape: { kind: 'circle', reach: 3 }, tags: ['projectile', 'aoe', 'burn'], stagger: 0.8, knockback: 3, kind: 'fire',
      hitStopMs: 60, shake: 0.2 }),
  ],
};

export const RIFLE: RifleMoveset = {
  cls: 'rifle',
  style: 'Marksman',
  desc: 'One shot, then a slow bolt. Make it count: headshots from the jezail end conversations.',
  hipSpread: 3 * DEG, adsSpread: 0, adsTime: 0.28, zoomFov: 24, recoil: 0.11, headshotMult: 2.5,
  moveScaleAds: 0.4, infiniteAmmo: true,
  fire: {
    hitscan: true, magSize: 1, reload: 1.4, dmg: 1.0, range: 120, kind: 'bullet', stagger: 1.2, knockback: 4,
    hitStopMs: 90, shake: 0.35, falloffMin: 0.6,
  },
  skills: [
    skill({ id: 'rifle_pierce', name: 'Spire Round', cls: 'rifle', cooldown: 12, dmg: 1.8, anim: 'rifle_fire',
      desc: 'A hardened round that passes through every body in the line.',
      windup: 0.15, active: 0.02, recovery: 0.5, shape: { kind: 'line', reach: 150, width: 0.3 },
      tags: ['pierce'], stagger: 1.5, knockback: 5, kind: 'bullet', hitStopMs: 120, shake: 0.4 }),
    skill({ id: 'rifle_concuss', name: 'Concussion Charge', cls: 'rifle', cooldown: 14, dmg: 1.0, anim: 'rifle_fire',
      desc: 'A powder-packed shell that bursts on impact and stuns everything nearby for 2 s.',
      windup: 0.15, active: 0.02, recovery: 0.5, duration: 2, shape: { kind: 'circle', reach: 4 },
      tags: ['aoe', 'stun', 'knockdown'], stagger: 2.0, knockback: 8, kind: 'blunt', hitStopMs: 100, shake: 0.4 }),
  ],
};

export const REPEATER: RepeaterMoveset = {
  cls: 'repeater',
  style: 'Rapid fire',
  desc: 'Hold the trigger: a drum of twelve bolts in under two seconds, then a rattling reload.',
  hipSpread: 1.6 * DEG, adsSpread: 0.5 * DEG, adsTime: 0.18, zoomFov: 56, recoil: 0.012, headshotMult: 1.6,
  moveScaleAds: 0.7, infiniteAmmo: true,
  fire: {
    magSize: 12, fireInterval: 0.13, reload: 1.6, dmg: 1.0, boltSpeed: 85, gravity: 4, range: 50,
    kind: 'arrow', stagger: 0.15, hitStopMs: 15, shake: 0.04, bloom: 0.35 * DEG, bloomRecover: 6 * DEG, maxBloom: 3 * DEG,
  },
  skills: [
    skill({ id: 'rep_storm', name: 'Hornet Storm', cls: 'repeater', cooldown: 12, dmg: 0, anim: 'rep_storm',
      desc: 'For 5 s the drum never empties and fires twice as fast.',
      windup: 0.1, active: 0.05, recovery: 0.1, duration: 5, buff: { fireRate: 2, infiniteMag: 1 },
      shape: { kind: 'circle', reach: 0 }, tags: ['buff'], stagger: 0, knockback: 0, hitStopMs: 0, shake: 0.1 }),
    skill({ id: 'rep_shock', name: 'Static Bolt', cls: 'repeater', cooldown: 9, dmg: 1.4, anim: 'rep_fire',
      desc: 'A fulgurite-tipped bolt whose charge jumps to three more targets.',
      windup: 0.1, active: 0.02, recovery: 0.3, projectiles: 1, speed: 90, chain: 3, duration: 1.5,
      shape: { kind: 'circle', reach: 6 }, tags: ['projectile', 'shock', 'aoe', 'slow'], stagger: 0.6, knockback: 1, kind: 'shock',
      hitStopMs: 50, shake: 0.12 }),
  ],
};

// ---------------------------------------------------------------------------------------------
// Ultimate
// ---------------------------------------------------------------------------------------------

/** Index by number of spires lit (0..4). */
export const SIGNAL_BURST = {
  id: 'signal_burst',
  name: 'Signal Burst',
  desc: 'Sing back with the Signal itself: a ring of sound that breaks everything near you. Each lit spire adds a voice.',
  anim: 'signal_burst',
  cooldown: 90,
  windup: 0.55, active: 0.4, recovery: 0.6,
  dmg: [3.0, 4.5, 6.0, 8.0, 10.0],
  radius: [6, 8, 10, 12, 15],
  stagger: [1.5, 2, 2.5, 3, 4],
  knockback: 10,
  hitStopMs: 220,
  shake: 0.9,
  kind: 'shock' as DamageKind,
  tags: ['aoe', 'stun', 'iframes', 'shockwave'] as EffectTag[],
  /** Story flag that unlocks it (quest system sets this), or call G.rpg.unlockUltimate(). */
  unlockFlag: 'ult_signal_burst',
  /** Bonus against Uzur-Tor's signal cores. */
  coreMult: 1.5,
};

// ---------------------------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------------------------

export const MOVESETS: Record<WeaponClass, Moveset> = {
  scimitar: SCIMITAR, spear: SPEAR, daggers: DAGGERS, maul: MAUL, whip: WHIP, bow: BOW, rifle: RIFLE, repeater: REPEATER,
};

/** Every skill by id (incl. the ultimate as a pseudo-skill with its rank-0 numbers). */
export const SKILLS: Record<string, SkillDef> = {};
for (const m of Object.values(MOVESETS)) {
  if ('skills' in m) for (const s of m.skills) SKILLS[s.id] = s;
}
SKILLS[SIGNAL_BURST.id] = {
  id: SIGNAL_BURST.id, name: SIGNAL_BURST.name, desc: SIGNAL_BURST.desc, cls: 'any', cooldown: SIGNAL_BURST.cooldown,
  dmg: SIGNAL_BURST.dmg[0], anim: SIGNAL_BURST.anim, windup: SIGNAL_BURST.windup, active: SIGNAL_BURST.active,
  recovery: SIGNAL_BURST.recovery, shape: { kind: 'circle', reach: SIGNAL_BURST.radius[0] }, tags: SIGNAL_BURST.tags,
  stagger: SIGNAL_BURST.stagger[0], knockback: SIGNAL_BURST.knockback, hitStopMs: SIGNAL_BURST.hitStopMs,
  shake: SIGNAL_BURST.shake, kind: SIGNAL_BURST.kind,
};

/** Signal Burst numbers for a given number of lit spires. */
export function signalBurst(spiresLit: number) {
  const i = Math.max(0, Math.min(4, Math.floor(spiresLit)));
  return { dmg: SIGNAL_BURST.dmg[i], radius: SIGNAL_BURST.radius[i], stagger: SIGNAL_BURST.stagger[i] };
}

/**
 * Sustained basic-attack damage per second as a multiple of weapon damage (full combo loop at
 * attackSpeed 1, no misses). Used for tooltips/DPS compare and by the balance sim.
 */
export function comboDpsFactor(cls: WeaponClass): number {
  const m = MOVESETS[cls];
  if (m.cls === 'bow') return m.fire.maxDmg / (m.fire.drawTime + m.fire.recovery + 0.1);
  if (m.cls === 'rifle') return m.fire.dmg / (m.fire.reload + 0.15);
  if (m.cls === 'repeater') return (m.fire.dmg * m.fire.magSize) / (m.fire.magSize * m.fire.fireInterval + m.fire.reload);
  let dmg = 0;
  let t = 0;
  for (const s of m.combo) {
    dmg += s.dmg;
    t += s.windup + s.active + s.recovery;
  }
  return dmg / t;
}

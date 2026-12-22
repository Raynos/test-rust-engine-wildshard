// Ranged weapons. `damage` is per projectile at the weapon's own `level` (stats scale x1.13/level).
// Balance reference: a normal enemy has H(L) = 100 * 1.13^(L-1) hp. Every weapon lands near
// 0.45-0.75 H/s of burst DPS at its level; the rhythm is what differs.
//   weapon      lvl  dmg   hits/normal  cycle          burst DPS (H/s)
//   rifle        1    52   1.9          0.80 s         0.65  (5, one clip; flat and fast, the easy first gun)
//   bow          1    42   2.4          0.86 s draw    0.49  (no reload, silent, big crit)
//   revolver     2    45   2.5          0.50 s         0.80  (6 then a slow per-round reload)
//   lever        4    72   2.0          0.75 s         0.67  (8, per-round reload)
//   pistol       5    37   4.4          0.30 s         0.76  (14, fast mag)
//   crossbow     6   110   1.7          1.30 s         0.46  (pierces 2, huge stagger)
//   ar15         8    15   ~16          0.10 s         0.64  (30, kills in ~1.6 s)
//   thunderbore 10   225   1.3 + splash 1.10 s         0.68  (charge for more; 4-shot drum)
//   starstring  12   145   2.6          0.55 s         0.69  (fast draw, pierces 3)
import type { WeaponDef, WeaponId } from '../../../cuts/types.ts';

export const WEAPON_ORDER: WeaponId[] = ['rifle', 'bow', 'revolver', 'lever', 'pistol', 'crossbow', 'ar15', 'thunderbore', 'starstring'];

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  rifle: {
    id: 'rifle', name: 'Lodge Rifle', cls: 'rifle', mode: 'semi', rarity: 'common',
    desc: 'The short bolt-action the Lodge hands every hunter it signs on. Light, flat-shooting and easy to aim: set the bead in the ring and squeeze.',
    level: 1, damage: 52, rpm: 75, mag: 5, reload: 1.9,
    velocity: 640, gravity: 0.12, spreadHip: 1.3, spreadAds: 0.08,
    recoil: { kick: 3.0, rise: 1.5, side: 0.3, recover: 9 },
    adsZoom: 0.7, adsTime: 0.2, critMult: 2.0, stagger: 0.5,
    falloff: [50, 120],
    sfx: { fire: 'rifle_fire', reload: 'rifle_reload_close', cycle: 'rifle_bolt' },
  },
  bow: {
    id: 'bow', name: 'Ashwood Hunting Bow', cls: 'bow', mode: 'draw', rarity: 'common',
    desc: 'A plain ranger\'s longbow of seasoned ash. Quiet, honest, and deadly to anything that shows its head.',
    level: 1, damage: 42, rpm: 70, mag: 1, reload: 0.35, drawTime: 0.65,
    velocity: 72, gravity: 1, spreadHip: 2.2, spreadAds: 0.2,
    recoil: { kick: 0.6, rise: 0.2, side: 0.1, recover: 10 },
    adsZoom: 0.8, adsTime: 0.22, critMult: 2.2, stagger: 0.35,
    falloff: [45, 90],
    sfx: { fire: 'bow_release', draw: 'bow_draw' },
  },
  revolver: {
    id: 'revolver', name: 'Marshal\'s Six', cls: 'revolver', mode: 'semi', rarity: 'common',
    desc: 'A long-barrelled single-action revolver. Six heavy rounds, then a slow, deliberate reload.',
    level: 2, damage: 45, rpm: 120, mag: 6, reload: 3.0, reloadPerRound: true,
    velocity: 700, gravity: 0.15, spreadHip: 2.6, spreadAds: 0.45,
    recoil: { kick: 4.2, rise: 2.4, side: 0.8, recover: 7 },
    adsZoom: 0.85, adsTime: 0.18, critMult: 2.0, stagger: 0.45,
    falloff: [22, 55],
    sfx: { fire: 'revolver_fire', reload: 'reload_shell', cycle: 'revolver_cock' },
  },
  lever: {
    id: 'lever', name: 'Holt\'s Lever Rifle', cls: 'rifle', mode: 'semi', rarity: 'fine',
    desc: 'The warden\'s old lever-action. Each round levered home by hand; reach out and touch the far treeline.',
    level: 4, damage: 72, rpm: 80, mag: 8, reload: 3.6, reloadPerRound: true,
    velocity: 760, gravity: 0.15, spreadHip: 3.0, spreadAds: 0.15,
    recoil: { kick: 5.0, rise: 3.0, side: 0.6, recover: 6 },
    adsZoom: 0.6, adsTime: 0.26, critMult: 2.0, stagger: 0.55,
    falloff: [60, 140],
    sfx: { fire: 'lever_fire', reload: 'reload_shell', cycle: 'lever_cycle' },
  },
  pistol: {
    id: 'pistol', name: 'Barrow Service Pistol', cls: 'pistol', mode: 'semi', rarity: 'fine',
    desc: 'A blued sawmill-guard pistol with a deep magazine. Tap fast, keep moving.',
    level: 5, damage: 37, rpm: 200, mag: 14, reload: 1.5,
    velocity: 650, gravity: 0.15, spreadHip: 1.8, spreadAds: 0.5,
    recoil: { kick: 2.4, rise: 1.3, side: 0.7, recover: 11 },
    adsZoom: 0.85, adsTime: 0.14, critMult: 1.9, stagger: 0.25,
    falloff: [18, 45],
    sfx: { fire: 'pistol_fire', reload: 'reload_mag_in', cycle: 'reload_mag_out' },
  },
  crossbow: {
    id: 'crossbow', name: 'Vane\'s Windlass Crossbow', cls: 'crossbow', mode: 'semi', rarity: 'rare',
    desc: 'A steel-limbed poacher\'s crossbow, cranked by windlass. Its bolts go through one beast and into the next.',
    level: 6, damage: 110, rpm: 46, mag: 1, reload: 1.3,
    velocity: 95, gravity: 0.45, spreadHip: 2.0, spreadAds: 0.1,
    recoil: { kick: 6.0, rise: 1.8, side: 0.4, recover: 5 },
    adsZoom: 0.7, adsTime: 0.3, critMult: 2.4, stagger: 0.9, pierce: 2,
    falloff: [55, 110],
    sfx: { fire: 'crossbow_fire', reload: 'crossbow_crank' },
  },
  ar15: {
    id: 'ar15', name: 'Surveyor\'s Carbine', cls: 'auto', mode: 'auto', rarity: 'rare',
    desc: 'An AR-15 left by the last Warden surveyor sent below. Thirty rounds of steady, chattering thunder.',
    level: 8, damage: 15, rpm: 600, mag: 30, reload: 2.3,
    velocity: 900, gravity: 0.15, spreadHip: 3.4, spreadAds: 0.7,
    recoil: { kick: 1.2, rise: 0.55, side: 0.35, recover: 9 },
    adsZoom: 0.65, adsTime: 0.22, critMult: 1.8, stagger: 0.12,
    falloff: [35, 90],
    sfx: { fire: 'ar_fire', reload: 'reload_mag_in', cycle: 'reload_bolt' },
  },
  thunderbore: {
    id: 'thunderbore', name: 'Thunderbore', cls: 'dwarven', mode: 'charge', rarity: 'epic',
    desc: 'Forged at Brakkenhold\'s great forge. Hold to build pressure; it throws a glowing slug that bursts on impact.',
    level: 10, damage: 225, rpm: 55, mag: 4, reload: 2.8, drawTime: 0.6,
    velocity: 140, gravity: 0.35, spreadHip: 2.4, spreadAds: 0.6,
    recoil: { kick: 9.0, rise: 4.5, side: 1.2, recover: 4.5 },
    adsZoom: 0.85, adsTime: 0.3, critMult: 1.7, stagger: 1, splash: { radius: 3, mult: 0.5 },
    falloff: [25, 60],
    sfx: { fire: 'dwarven_fire', reload: 'reload_shell', cycle: 'dwarven_vent', draw: 'construct_charge' },
  },
  starstring: {
    id: 'starstring', name: 'Starstring', cls: 'elven', mode: 'draw', rarity: 'epic',
    desc: 'An elven bow strung with moonwell light. It draws in a breath and looses arrows that pass clean through.',
    level: 12, damage: 145, rpm: 110, mag: 1, reload: 0.2, drawTime: 0.35,
    velocity: 150, gravity: 0.25, spreadHip: 1.4, spreadAds: 0.1,
    recoil: { kick: 1.4, rise: 0.4, side: 0.2, recover: 10 },
    adsZoom: 0.7, adsTime: 0.18, critMult: 2.4, stagger: 0.5, pierce: 3,
    falloff: [70, 150],
    sfx: { fire: 'elven_fire', draw: 'elven_charge' },
  },
};

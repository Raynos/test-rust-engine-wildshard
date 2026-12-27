// Loot tables. Ids are items / weapons / gear, '$' for silver dollars, or a
// level-scaled equipment token resolved at roll time (rules/loot-roll.ts):
//
//   @weapon:<rarity>   a weapon of exactly that tier near the roll level
//   @gear:<rarity>     a hat / coat / boots / charm likewise
//   @equip:<rarity>    either
//   …:<rarity>+        that tier or better (never legendary unless named)
//
// `rolls` are each rolled independently; `oneOf` gives at most one entry,
// weighted by chance (a total under 1 leaves room for nothing).

import type { LevelBand, LootEntry, LootTable } from '../../../cuts/types.ts';

const e = (id: string, chance: number, min = 1, max = min): LootEntry => ({ id, chance, min, max });
const money = (chance: number, min: number, max: number) => e('$', chance, min, max);

/** Signature pieces that only drop from their owner (or are quest rewards). */
export const NO_RANDOM_DROP: ReadonlySet<string> = new Set([
  'knife_bowie',
  'rev_psalm_and_verse',
  'maul_firebox',
  'crank_safety_valve',
  'dyn_wedding_powder',
  'lariat_reata',
  'charm_bell_clapper',
  'charm_surveyor_brass',
]);

/** Money per standard kill of a humanoid in each band. */
const BAND_MONEY: Record<Exclude<LevelBand, '20'>, [number, number]> = {
  '1-3': [1, 3],
  '4-6': [2, 6],
  '7-9': [4, 10],
  '10-12': [6, 14],
  '13-15': [9, 20],
  '16-18': [12, 26],
};

function outlaw(band: Exclude<LevelBand, '20'>, extra: LootEntry[]): LootTable {
  const [lo, hi] = BAND_MONEY[band];
  const early = band === '1-3' || band === '4-6';
  return {
    id: `outlaw_${band}`,
    rolls: [
      money(0.75, lo, hi),
      e(early ? 'tonic_small' : band === '7-9' || band === '10-12' ? 'tonic' : 'tonic_strong', 0.08),
      ...extra,
    ],
    oneOf: [
      e('@equip:common', 0.06),
      e('@equip:fine', 0.03),
      ...(early ? [] : [e('@equip:rare', 0.008)]),
    ],
  };
}

function creature(id: string, rolls: LootEntry[]): LootTable {
  return { id, rolls };
}

function rareTable(band: Exclude<LevelBand, '20'>, mat: string): LootTable {
  const [lo, hi] = BAND_MONEY[band];
  return {
    id: `rare_${band}`,
    rolls: [money(1, lo * 3, hi * 3), e(mat, 0.4), e('silver_nugget', 0.2)],
    oneOf: [e('@equip:common', 0.3), e('@equip:fine', 0.4), e('@equip:rare', 0.15)],
  };
}

function eliteTable(band: Exclude<LevelBand, '20'>, tonic: string): LootTable {
  const [lo, hi] = BAND_MONEY[band];
  return {
    id: `elite_${band}`,
    rolls: [money(1, lo * 8, hi * 8), e(tonic, 1, 1, 2), e('silver_nugget', 0.5, 1, 2), e('wanted_scrap', 0.3)],
    oneOf: [e('@equip:fine', 0.3), e('@equip:rare', 0.55), e('@equip:epic', 0.15)],
  };
}

function chest(band: Exclude<LevelBand, '20'>, tonic: string, food: string): LootTable {
  const [lo, hi] = BAND_MONEY[band];
  return {
    id: `chest_${band}`,
    rolls: [
      money(1, lo * 5, hi * 6),
      e(tonic, 0.6, 1, 2),
      e(food, 0.4, 1, 3),
      e('dynamite_stick', band === '1-3' ? 0 : 0.25, 2, 4),
      e('silver_nugget', 0.15),
      e('dime_novel', 0.08),
    ],
    oneOf: [e('@equip:common', 0.4), e('@equip:fine', 0.35), e('@equip:rare', 0.08)],
  };
}

export const LOOT: LootTable[] = [
  // ------------------------------------------------------------ 1-3
  creature('beast_1-3', [e('coyote_pelt', 0.6)]),
  creature('snake_1-3', [e('rattler_skin', 0.55)]),
  outlaw('1-3', [e('jerky', 0.1), e('playing_cards', 0.12), e('whiskey', 0.06), e('wanted_scrap', 0.02)]),
  // ------------------------------------------------------------ 4-6
  outlaw('4-6', [e('tin_scrap', 0.4, 1, 2), e('tin_badge', 0.15), e('burial_locket', 0.06), e('pocket_watch', 0.04), e('jerky', 0.08)]),
  creature('flyer_4-6', [e('vulture_feather', 0.7, 1, 2)]),
  creature('wyrm_4-6', [e('wyrm_scale', 0.5, 1, 2), e('silver_nugget', 0.05)]),
  // ------------------------------------------------------------ 7-9
  outlaw('7-9', [e('tin_scrap', 0.45, 1, 3), e('tin_badge', 0.18), e('dynamite_stick', 0.12, 1, 2), e('gold_tooth', 0.05), e('coffee', 0.06)]),
  creature('beast_7-9', [e('cougar_pelt', 0.6)]),
  creature('wyrm_7-9', [e('wyrm_scale', 0.6, 1, 2), e('wyrm_tooth', 0.08), e('silver_nugget', 0.08)]),
  creature('crawler_7-9', [e('scorpion_stinger', 0.55)]),
  // ------------------------------------------------------------ 10-12
  outlaw('10-12', [e('tin_scrap', 0.5, 2, 3), e('tin_badge', 0.2), e('dynamite_stick', 0.1, 1, 2), e('whiskey_rye', 0.05), e('pocket_watch', 0.05)]),
  creature('wyrm_10-12', [e('wyrm_scale', 0.6, 1, 3), e('wyrm_tooth', 0.3), e('silver_nugget', 0.1)]),
  // ------------------------------------------------------------ 13-15
  outlaw('13-15', [e('blasting_cap', 0.25, 1, 2), e('silver_ore', 0.1), e('dynamite_stick', 0.15, 1, 3), e('canned_peaches', 0.04)]),
  creature('flyer_13-15', [e('bat_wing', 0.6)]),
  creature('crawler_13-15', [e('crawler_plate', 0.5), e('silver_nugget', 0.2)]),
  creature('wyrm_13-15', [e('wyrm_tooth', 0.4), e('wyrm_scale', 0.5, 1, 3), e('silver_ore', 0.15)]),
  // ------------------------------------------------------------ 16-18
  outlaw('16-18', [e('tin_scrap', 0.4, 2, 4), e('silver_ore', 0.15), e('gold_tooth', 0.1), e('canned_peaches', 0.05)]),
  creature('wyrm_16-18', [e('wyrm_tooth', 0.5, 1, 2), e('silver_ore', 0.3)]),
  creature('crawler_16-18', [e('crawler_plate', 0.6), e('silver_ore', 0.25)]),

  // ------------------------------------------------------------ rares
  rareTable('1-3', 'coyote_pelt'),
  rareTable('4-6', 'tin_badge'),
  rareTable('7-9', 'wyrm_tooth'),
  rareTable('10-12', 'wyrm_tooth'),
  rareTable('13-15', 'crawler_plate'),
  rareTable('16-18', 'silver_ore'),

  // ------------------------------------------------------------ elites
  eliteTable('1-3', 'tonic_small'),
  eliteTable('4-6', 'tonic'),
  eliteTable('7-9', 'tonic'),
  eliteTable('10-12', 'tonic_strong'),
  eliteTable('13-15', 'tonic_strong'),
  eliteTable('16-18', 'tonic_great'),

  // ------------------------------------------------------------ bosses (each guarantees a rare+ weapon)
  {
    id: 'boss_deacon',
    rolls: [
      money(1, 60, 90),
      e('rev_psalm_and_verse', 1),
      e('charm_bell_clapper', 0.6),
      e('deacons_ledger', 1),
      e('tonic', 1, 2, 3),
      e('@gear:fine+', 0.5),
    ],
  },
  {
    id: 'boss_bess',
    rolls: [money(1, 90, 130), e('maul_firebox', 1), e('throttle_key', 1), e('tonic_strong', 1, 1, 2), e('@equip:rare+', 0.5), e('crank_safety_valve', 0.35)],
  },
  {
    id: 'boss_ma_hobb',
    rolls: [
      money(1, 100, 150),
      e('dyn_wedding_powder', 1),
      e('dynamite_stick', 1, 6, 10),
      e('engineers_spectacles', 1),
      e('@gear:rare+', 0.5),
    ],
  },
  {
    id: 'boss_crowe',
    rolls: [
      money(1, 250, 350),
      e('switch_key', 1),
      e('crowe_survey', 1),
      e('coat_boiler_plate', 0.35),
      e('silver_ore', 1, 2, 4),
      e('@equip:epic', 0.6),
      e('coach_hopper', 0.25),
    ],
    oneOf: [e('maul_last_spike', 0.5), e('coach_boiler_double', 0.5)],
  },
  {
    id: 'boss_silver_queen',
    rolls: [
      money(1, 500, 700),
      e('lever_queensbane', 1),
      e('charm_queen_heart', 0.6),
      e('queen_scale', 1, 3, 5),
      e('silver_ore', 1, 4, 8),
    ],
  },
  {
    id: 'boss_old_thunder',
    rolls: [money(1, 180, 260), e('wyrm_tooth', 1, 3, 5), e('silver_ore', 1, 2, 4), e('@gear:epic', 0.35)],
    oneOf: [e('buffalo_thunderclap', 0.4), e('@weapon:epic', 0.6)],
  },
  {
    id: 'boss_hanged_judge',
    rolls: [money(1, 180, 260), e('boots_gallows', 0.3), e('wanted_scrap', 1, 2, 3), e('@gear:epic', 0.3)],
    oneOf: [e('knife_last_rites', 0.4), e('crank_twelve', 0.3), e('@weapon:epic', 0.3)],
  },
  {
    id: 'boss_gentleman_ash',
    rolls: [money(1, 200, 300), e('hat_ash_flatbrim', 0.4), e('playing_cards', 1), e('@gear:epic', 0.3)],
    oneOf: [e('rev_ash_and_ember', 0.4), e('@weapon:epic', 0.6)],
  },

  // ------------------------------------------------------------ chests
  chest('1-3', 'tonic_small', 'jerky'),
  chest('4-6', 'tonic_small', 'jerky'),
  chest('7-9', 'tonic', 'beans'),
  chest('10-12', 'tonic', 'beans'),
  chest('13-15', 'tonic_strong', 'canned_peaches'),
  chest('16-18', 'tonic_great', 'canned_peaches'),
  {
    id: 'chest_rich',
    rolls: [
      money(1, 80, 160),
      e('silver_nugget', 1, 2, 5),
      e('silver_ore', 0.3, 1, 2),
      e('oil_vigor', 0.3),
      e('oil_hawkeye', 0.3),
      e('saddlebag_cavalry', 0.05),
      e('dime_novel', 0.3),
    ],
    oneOf: [
      e('@equip:rare', 0.6),
      e('@equip:epic', 0.35),
      e('sabre_lightning', 0.025),
      e('maul_last_spike', 0.025),
    ],
  },
];

export const LOOT_BY_ID: ReadonlyMap<string, LootTable> = new Map(LOOT.map((t) => [t.id, t]));

export function getLootTable(id: string): LootTable | undefined {
  return LOOT_BY_ID.get(id);
}

/** Chest table for a level band (chest_rich is placed by hand). */
export function chestTableFor(band: LevelBand): string {
  return band === '20' ? 'chest_16-18' : `chest_${band}`;
}

/** Parsed equipment token, or null if `id` is not one. */
export interface EquipToken {
  kind: 'weapon' | 'gear' | 'equip';
  rarity: string;
  orBetter: boolean;
}

export function parseToken(id: string): EquipToken | null {
  const m = /^@(weapon|gear|equip):(common|fine|rare|epic|legendary)(\+?)$/.exec(id);
  if (!m) return null;
  return { kind: m[1] as EquipToken['kind'], rarity: m[2]!, orBetter: m[3] === '+' };
}

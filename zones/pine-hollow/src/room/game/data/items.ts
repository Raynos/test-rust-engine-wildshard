// Items and loot tables.
// Charm bonus units: damage / crit / reload / speed / xp / armor are fractions (0.05 = +5%,
// reload 0.08 = 8% faster, armor 0.06 = 6% less damage taken); hp is flat max hp.
// `value` is the sell price in coins; vendors sell at a markup.
import type { ItemDef, LootTable } from '../../../cuts/types.ts';

function mat(id: string, name: string, icon: string, value: number, desc: string, rarity: ItemDef['rarity'] = 'common'): ItemDef {
  return { id, name, kind: 'material', rarity, icon, value, stack: 99, desc };
}

export const ITEMS: Record<string, ItemDef> = {
  coin: { id: 'coin', name: 'Coin', kind: 'currency', rarity: 'common', icon: 'coin', desc: 'Lodge silver. Good at every counter in the forest, above and below.', stack: 999999, value: 1 },

  // ---------------------------------------------------------------- Weapons
  w_bow: { id: 'w_bow', name: 'Ashwood Hunting Bow', kind: 'weapon', weapon: 'bow', rarity: 'common', icon: 'bow', value: 20, desc: 'Your ranger\'s longbow. Quiet and true.' },
  w_revolver: { id: 'w_revolver', name: 'Marshal\'s Six', kind: 'weapon', weapon: 'revolver', rarity: 'common', icon: 'gun', value: 60, desc: 'Six heavy rounds and a slow, steady reload.' },
  w_rifle: { id: 'w_rifle', name: 'Lodge Rifle', kind: 'weapon', weapon: 'rifle', rarity: 'common', icon: 'rifle', value: 40, desc: 'The Lodge\'s bolt-action. Every hunter starts with one.' },
  w_lever: { id: 'w_lever', name: 'Holt\'s Lever Rifle', kind: 'weapon', weapon: 'lever', rarity: 'fine', icon: 'rifle', value: 140, desc: 'The warden\'s old lever-action. Long reach, honest kick.' },
  w_pistol: { id: 'w_pistol', name: 'Barrow Service Pistol', kind: 'weapon', weapon: 'pistol', rarity: 'fine', icon: 'pistol', value: 180, desc: 'Fourteen rounds, a fast magazine and a light trigger.' },
  w_crossbow: { id: 'w_crossbow', name: 'Vane\'s Windlass Crossbow', kind: 'weapon', weapon: 'crossbow', rarity: 'rare', icon: 'crossbow', value: 320, desc: 'Steel limbs and heavy bolts that pass through one beast into the next.' },
  w_ar15: { id: 'w_ar15', name: 'Surveyor\'s Carbine', kind: 'weapon', weapon: 'ar15', rarity: 'rare', icon: 'rifle', value: 520, desc: 'An AR-15 recovered from the crawl nest. Thirty rounds of steady thunder.' },
  w_thunderbore: { id: 'w_thunderbore', name: 'Thunderbore', kind: 'weapon', weapon: 'thunderbore', rarity: 'epic', icon: 'gun', value: 900, desc: 'Dwarven pressure-gun. Hold to charge; the slug bursts where it lands.' },
  w_starstring: { id: 'w_starstring', name: 'Starstring', kind: 'weapon', weapon: 'starstring', rarity: 'epic', icon: 'bow', value: 1400, desc: 'An elven bow strung with moonwell light. Its arrows pass clean through.' },

  // Tack uses the existing three equipment slots and works on any ridden mount.
  tack_saddle: { id: 'tack_saddle', name: 'Courier Saddle', kind: 'charm', rarity: 'rare', icon: 'charm', value: 500, tack: { stat: 'gallop', amount: .15 }, desc: 'A light seat for long relays. Equip in a charm slot.' },
  tack_reins: { id: 'tack_reins', name: 'Braided Signal Reins', kind: 'charm', rarity: 'rare', icon: 'charm', value: 800, tack: { stat: 'turn', amount: .25 }, desc: 'A short, supple rein for tight bends. Equip in a charm slot.' },
  tack_shoes: { id: 'tack_shoes', name: 'Surefoot Trail Shoes', kind: 'charm', rarity: 'rare', icon: 'gear', value: 1200, tack: { stat: 'accel', amount: .30 }, desc: 'A fitted set for a quick start on the trail. Equip in a charm slot.' },

  // ---------------------------------------------------------------- Charms
  ch_wolf_fang: { id: 'ch_wolf_fang', name: 'Wolf-Fang Charm', kind: 'charm', rarity: 'fine', icon: 'charm', value: 30, bonus: { crit: 0.04 }, desc: 'A fang on a leather thong. Hunters say it teaches the eye where to look.' },
  ch_bristle_knot: { id: 'ch_bristle_knot', name: 'Bristle Knot', kind: 'charm', rarity: 'fine', icon: 'charm', value: 30, bonus: { hp: 15 }, desc: 'Boar bristles braided tight. Stubborn things, boars.' },
  ch_antler_tine: { id: 'ch_antler_tine', name: 'Antler Tine', kind: 'charm', rarity: 'fine', icon: 'charm', value: 40, bonus: { speed: 0.05 }, desc: 'A polished stag tine. Light feet, long legs.' },
  ch_ash_fletch: { id: 'ch_ash_fletch', name: 'Ashcloak Fletch', kind: 'charm', rarity: 'fine', icon: 'feather', value: 60, bonus: { reload: 0.08 }, desc: 'Grey fletching the poachers tie to their bandoliers for quick hands.' },
  ch_ember_coin: { id: 'ch_ember_coin', name: 'Ember Coin', kind: 'charm', rarity: 'rare', icon: 'coin', value: 120, bonus: { damage: 0.05 }, desc: 'An old lookout token, scorched by the fire of \'41. It stays warm.' },
  ch_glimmerstone: { id: 'ch_glimmerstone', name: 'Glimmerstone', kind: 'charm', rarity: 'rare', icon: 'crystal', value: 180, bonus: { crit: 0.06, damage: 0.03 }, desc: 'A sliver of Glimmerdeep crystal. It brightens when you hold your breath.' },
  ch_thane_cog: { id: 'ch_thane_cog', name: 'Thane\'s Cog', kind: 'charm', rarity: 'rare', icon: 'gear', value: 200, bonus: { armor: 0.06 }, desc: 'A brass cog stamped with the Stonecask mark. Given to friends of the hold.' },
  ch_moonleaf: { id: 'ch_moonleaf', name: 'Moonleaf Pendant', kind: 'charm', rarity: 'rare', icon: 'charm', value: 260, bonus: { xp: 0.08 }, desc: 'A silver leaf from the moonwell. The elves wear them to remember.' },
  ch_greybark_rune: { id: 'ch_greybark_rune', name: 'Greybark Rune', kind: 'charm', rarity: 'epic', icon: 'relic', value: 420, bonus: { armor: 0.1, hp: 30 }, desc: 'A rune cut into old-growth bark. It feels like leaning on a very old tree.' },
  ch_heart_ring: { id: 'ch_heart_ring', name: 'Heartwood Ring', kind: 'charm', rarity: 'epic', icon: 'charm', value: 480, bonus: { hp: 40, armor: 0.05 }, desc: 'A ring grown, not carved, from the Heartpine\'s inner wood.' },
  ch_hollow_crown: { id: 'ch_hollow_crown', name: 'Tine of the Hollow King', kind: 'charm', rarity: 'legendary', icon: 'relic', value: 1500, bonus: { damage: 0.1, crit: 0.05 }, desc: 'A tine the King let fall when the amber left him. It hums like a struck bell.' },
  ch_ashmantle_tooth: { id: 'ch_ashmantle_tooth', name: 'Ashmantle\'s Tooth', kind: 'charm', rarity: 'legendary', icon: 'claw', value: 1200, bonus: { hp: 60, armor: 0.08 }, desc: 'As long as your hand and still warm.' },
  ch_tarn_pearl: { id: 'ch_tarn_pearl', name: 'Tarn Pearl', kind: 'charm', rarity: 'legendary', icon: 'crystal', value: 1200, bonus: { reload: 0.12, damage: 0.05 }, desc: 'A black pearl from the Undertarn. Your hands move faster near it.' },
  ch_storm_plume: { id: 'ch_storm_plume', name: 'Stormcrest Plume', kind: 'charm', rarity: 'legendary', icon: 'feather', value: 1200, bonus: { speed: 0.08, crit: 0.05 }, desc: 'A great grey feather that never touches the ground if you drop it.' },
  // made at a bench (src/game/hobby/data.ts RECIPES) or found in a hidden cache
  ch_sage_sachet: { id: 'ch_sage_sachet', name: 'Sage Sachet', kind: 'charm', rarity: 'fine', icon: 'charm', value: 25, bonus: { hp: 10, speed: 0.02 }, desc: 'Hollow sage sewn into a scrap of hide. The lodge hunters swear it keeps the legs fresh.' },
  ch_ore_band: { id: 'ch_ore_band', name: 'Brakken Band', kind: 'charm', rarity: 'fine', icon: 'gear', value: 70, bonus: { armor: 0.04, damage: 0.02 }, desc: 'A wristband beaten from hold ore. Dwarven children are given one at their first descent.' },
  ch_amber_eye: { id: 'ch_amber_eye', name: 'Amber Eye', kind: 'charm', rarity: 'rare', icon: 'crystal', value: 220, bonus: { crit: 0.05, xp: 0.04 }, desc: 'A bead of heartwood amber set in silver. Something in it looks back.' },
  ch_bough_knot: { id: 'ch_bough_knot', name: 'Bough Knot', kind: 'charm', rarity: 'rare', icon: 'seed', value: 160, bonus: { reload: 0.07, speed: 0.03 }, desc: 'Silverleaf plaited round a sap bead. Elven couriers wear them on the long bridges.' },

  // ---------------------------------------------------------------- Consumables
  tonic: { id: 'tonic', name: 'Pine Tonic', kind: 'consumable', rarity: 'common', icon: 'tonic', heal: 50, value: 5, stack: 20, desc: 'Lodge-brewed from pine tips and honey. Restores 50 health.' },
  tonic_resin: { id: 'tonic_resin', name: 'Resin Draught', kind: 'consumable', rarity: 'fine', icon: 'tonic', heal: 110, value: 15, stack: 20, desc: 'Thick, bitter and effective. Restores 110 health.' },
  tonic_stonebrew: { id: 'tonic_stonebrew', name: 'Stonebrew', kind: 'consumable', rarity: 'fine', icon: 'tonic', heal: 170, value: 30, stack: 20, desc: 'Dwarven forge-ale with something mineral in it. Restores 170 health.' },
  tonic_moonwell: { id: 'tonic_moonwell', name: 'Moonwell Draught', kind: 'consumable', rarity: 'rare', icon: 'tonic', heal: 240, value: 50, stack: 20, desc: 'Water from the moonwell, still faintly glowing. Restores 240 health.' },

  // ---------------------------------------------------------------- Keys (main quest)
  k_amber_sample: { id: 'k_amber_sample', name: 'Amber Root Sample', kind: 'key', rarity: 'fine', icon: 'crystal', desc: 'A finger of root from the pond shore, glowing faintly from inside.' },
  k_gate_seal: { id: 'k_gate_seal', name: 'Brakkenhold Gate Seal', kind: 'key', rarity: 'rare', icon: 'key', desc: 'A heavy rune-disc of black iron, stolen from the dwarves by the Ashcloaks.' },
  k_lift_token: { id: 'k_lift_token', name: 'Whisper Token', kind: 'key', rarity: 'rare', icon: 'key', desc: 'An elven leaf of silver the thane kept for forty years. The lift will answer it.' },
  k_heart_seed: { id: 'k_heart_seed', name: 'Heart-Seed', kind: 'key', rarity: 'legendary', icon: 'seed', desc: 'A seed from the first planting, warm as a sleeping animal.' },

  // ---------------------------------------------------------------- Materials
  m_wolf_pelt: mat('m_wolf_pelt', 'Bark-Flecked Pelt', 'pelt', 4, 'Wolf fur grown through with fine bark. The tanners still pay for it.'),
  m_boar_tusk: mat('m_boar_tusk', 'Bristle Boar Tusk', 'tusk', 5, 'Yellowed tusk, root-veined at the base.'),
  m_antler: mat('m_antler', 'Amber-Beaded Antler', 'tusk', 9, 'Stag antler with beads of hardened amber along the tines.'),
  m_brand_collar: mat('m_brand_collar', 'Brand Collar', 'relic', 8, 'A hound collar stamped with the Ashcloak brand.'),
  m_ash_cloth: mat('m_ash_cloth', 'Ashcloak Scrap', 'pelt', 7, 'Grey oilcloth. Smells of smoke that never was.'),
  m_raw_amber: mat('m_raw_amber', 'Raw Amber', 'crystal', 12, 'Amber cut from a hollowed creature. The poachers\' trade, and the forest\'s wound.'),
  m_bear_claw: mat('m_bear_claw', 'Ember Claw', 'claw', 14, 'A crag bear\'s claw, still warm at the root.'),
  m_chitin: mat('m_chitin', 'Crawler Chitin', 'claw', 15, 'Light, hard plates the dwarves use for lantern shades.'),
  m_bat_wing: mat('m_bat_wing', 'Deepwing Membrane', 'feather', 16, 'Thin as paper and tough as hide.'),
  m_brass_gear: mat('m_brass_gear', 'Brass Gear', 'gear', 22, 'A hauler gear, amber-stained. The smiths will want it back.'),
  m_glimmer_shard: mat('m_glimmer_shard', 'Glimmer Shard', 'crystal', 25, 'A sliver of Glimmerdeep crystal that holds light for an hour.'),
  m_owl_feather: mat('m_owl_feather', 'Gloomwing Feather', 'feather', 30, 'Soft as smoke, dusted with amber.'),
  m_silverbark: mat('m_silverbark', 'Silverbark Splinter', 'seed', 34, 'A shard of a sentinel\'s carved body. It still shines a little.'),
  m_wisp_ember: mat('m_wisp_ember', 'Wisp Ember', 'crystal', 36, 'What remains of a wisp: a cool coal that hums.'),
  m_rootfang: mat('m_rootfang', 'Rootfang', 'claw', 45, 'A stalker\'s fang grown half into root.'),
  m_deep_cog: mat('m_deep_cog', 'Undermaster Cog', 'gear', 55, 'Older than Brakkenhold. The teeth are cut in a pattern no dwarf uses now.'),
  m_heartbark: mat('m_heartbark', 'Heartbark', 'seed', 60, 'Bark from a treant, thick as a door and warm on the inside.'),
  m_sap_pearl: mat('m_sap_pearl', 'Sap Pearl', 'crystal', 70, 'A drop of the Heartpine\'s own sap, gone round and glowing.'),
  m_heart_amber: mat('m_heart_amber', 'Heart-Amber', 'crystal', 800, 'Amber from the oldest hollowing. Worth more than the lodge.', 'epic'),

  // ---------------------------------------------------------------- Gathered (src/game/hobby): picked by hand, worked at a bench
  m_sage: mat('m_sage', 'Hollow Sage', 'seed', 2, 'Grey-green leaves from the damp hollows. Crushed, they smell of rain on a hot stone.'),
  m_resin: mat('m_resin', 'Pine Resin', 'crystal', 2, 'Clear gum scraped from a wounded pine. It sets hard by morning.'),
  m_ore: mat('m_ore', 'Brakken Ore', 'relic', 4, 'Red-black ore from the hold\'s walls. Heavy for its size.'),
  m_glimmer_raw: mat('m_glimmer_raw', 'Raw Glimmer', 'crystal', 5, 'A crust of crystal knocked from the cave wall. It glows for an hour in the hand.'),
  m_silverleaf: mat('m_silverleaf', 'Silverleaf', 'feather', 6, 'A leaf from the high boughs, silver on its underside. The elves press it into tea.'),
  m_bough_sap: mat('m_bough_sap', 'Bough Sap', 'crystal', 6, 'Sap that weeps from the giants\' bark where the decks are pinned to it.'),
  m_heart_resin: mat('m_heart_resin', 'Heartwood Amber', 'crystal', 9, 'Amber beaded in the grain inside the Heartpine. Warm, and faintly humming.', 'fine'),

  // ---------------------------------------------------------------- Trophies (elites and bosses)
  t_whitemuzzle: mat('t_whitemuzzle', 'Whitemuzzle\'s Pelt', 'pelt', 60, 'A grey pelt with a frost-white muzzle. Every hunter at the lodge will want to see it.', 'rare'),
  t_cartbreaker: mat('t_cartbreaker', 'Cartbreaker Tusk', 'tusk', 60, 'A tusk as long as your forearm, splinters of wagon still in it.', 'rare'),
  t_sootpaw: mat('t_sootpaw', 'Sootpaw\'s Claw', 'claw', 120, 'Black with old fire and glowing at the quick.', 'rare'),
  t_longshot: mat('t_longshot', 'Halloran\'s Tally-Stock', 'relic', 120, 'A rifle stock with one long, lonely notch.', 'rare'),
  t_margit: mat('t_margit', 'Margit\'s Wing', 'feather', 180, 'Wide as a cloak. The miners will light a lantern for it.', 'rare'),
  t_unit_seven: mat('t_unit_seven', 'Unit Seven\'s Nameplate', 'gear', 200, 'A brass plate: VII. The cart-master will want it home.', 'rare'),
  t_duskmantle: mat('t_duskmantle', 'Duskmantle Feather', 'feather', 300, 'A matriarch\'s pinion. The aerie keepers will sing for it.', 'epic'),
  t_thornwarden: mat('t_thornwarden', 'Thornwarden Heartknot', 'seed', 340, 'A carved knot of silverbark, the first Speaker\'s mark still on it.', 'epic'),
  t_greybark: mat('t_greybark', 'Greybark\'s Ring', 'seed', 420, 'A cross-section of heartwood with more rings than you can count.', 'epic'),
  t_amber_hart: mat('t_amber_hart', 'Amber Hart Antler', 'tusk', 500, 'A whole antler of clear amber, light moving slowly inside it.', 'epic'),
  t_vane_ledger: mat('t_vane_ledger', 'Vane\'s Ledger', 'page', 150, 'Columns of names, prices and amber weights. Evidence enough for any court.', 'rare'),
  t_engine_valve: mat('t_engine_valve', 'Taproot Valve', 'gear', 500, 'A valve wheel from the engine, cold at last.', 'epic'),
};

// ------------------------------------------------------------------------------------------------
// Loot. coins are rolled at the enemy's base level; combat may scale them with level.
function lt(id: string, coins: [number, number], rolls: LootTable['rolls']): LootTable {
  return { id, coins, rolls };
}

export const LOOT: Record<string, LootTable> = {
  lt_sw_wolf: lt('lt_sw_wolf', [1, 3], [{ item: 'm_wolf_pelt', chance: 0.5 }, { item: 'tonic', chance: 0.12 }, { item: 'ch_wolf_fang', chance: 0.015 }]),
  lt_sw_boar: lt('lt_sw_boar', [1, 4], [{ item: 'm_boar_tusk', chance: 0.5 }, { item: 'tonic', chance: 0.15 }, { item: 'ch_bristle_knot', chance: 0.015 }]),
  lt_sw_stag: lt('lt_sw_stag', [3, 6], [{ item: 'm_antler', chance: 0.7 }, { item: 'tonic', chance: 0.25 }, { item: 'ch_antler_tine', chance: 0.03 }]),
  lt_ar_hound: lt('lt_ar_hound', [2, 5], [{ item: 'm_brand_collar', chance: 0.45 }, { item: 'tonic', chance: 0.15 }, { item: 'ch_wolf_fang', chance: 0.02 }]),
  lt_ar_poacher: lt('lt_ar_poacher', [4, 9], [
    { item: 'm_ash_cloth', chance: 0.45 }, { item: 'm_raw_amber', chance: 0.25 }, { item: 'tonic', chance: 0.2 },
    { item: 'tonic_resin', chance: 0.06 }, { item: 'ch_ash_fletch', chance: 0.02 }, { item: 'w_pistol', chance: 0.008 },
  ]),
  lt_ar_bear: lt('lt_ar_bear', [5, 10], [{ item: 'm_bear_claw', chance: 0.6 }, { item: 'tonic_resin', chance: 0.15 }, { item: 'ch_ember_coin', chance: 0.02 }]),
  lt_bk_crawler: lt('lt_bk_crawler', [4, 8], [{ item: 'm_chitin', chance: 0.45 }, { item: 'm_glimmer_shard', chance: 0.1 }, { item: 'tonic_resin', chance: 0.12 }]),
  lt_bk_bat: lt('lt_bk_bat', [4, 8], [{ item: 'm_bat_wing', chance: 0.45 }, { item: 'tonic_resin', chance: 0.12 }, { item: 'ch_glimmerstone', chance: 0.01 }]),
  lt_bk_auto: lt('lt_bk_auto', [8, 16], [
    { item: 'm_brass_gear', chance: 0.6, min: 1, max: 2 }, { item: 'tonic_stonebrew', chance: 0.12 },
    { item: 'ch_thane_cog', chance: 0.015 }, { item: 'w_ar15', chance: 0.004 },
  ]),
  lt_sb_gloom: lt('lt_sb_gloom', [10, 18], [{ item: 'm_owl_feather', chance: 0.55 }, { item: 'tonic_stonebrew', chance: 0.12 }, { item: 'ch_moonleaf', chance: 0.01 }]),
  lt_sb_sentinel: lt('lt_sb_sentinel', [12, 20], [{ item: 'm_silverbark', chance: 0.55 }, { item: 'tonic_stonebrew', chance: 0.14 }, { item: 'ch_glimmerstone', chance: 0.012 }]),
  lt_sb_wisp: lt('lt_sb_wisp', [12, 20], [{ item: 'm_wisp_ember', chance: 0.6 }, { item: 'tonic_moonwell', chance: 0.1 }, { item: 'ch_moonleaf', chance: 0.012 }]),
  lt_hu_stalker: lt('lt_hu_stalker', [16, 26], [{ item: 'm_rootfang', chance: 0.5 }, { item: 'tonic_moonwell', chance: 0.12 }, { item: 'ch_greybark_rune', chance: 0.008 }]),
  lt_hu_crawler: lt('lt_hu_crawler', [12, 20], [{ item: 'm_chitin', chance: 0.4, min: 1, max: 2 }, { item: 'm_sap_pearl', chance: 0.08 }, { item: 'tonic_moonwell', chance: 0.1 }]),
  lt_hu_deepauto: lt('lt_hu_deepauto', [20, 32], [{ item: 'm_deep_cog', chance: 0.55 }, { item: 'm_brass_gear', chance: 0.5, min: 1, max: 3 }, { item: 'tonic_moonwell', chance: 0.14 }, { item: 'ch_thane_cog', chance: 0.02 }]),
  lt_hu_treant: lt('lt_hu_treant', [24, 40], [{ item: 'm_heartbark', chance: 0.7 }, { item: 'tonic_moonwell', chance: 0.25 }, { item: 'ch_greybark_rune', chance: 0.02 }, { item: 'ch_heart_ring', chance: 0.01 }]),
  lt_hu_wisp: lt('lt_hu_wisp', [18, 30], [{ item: 'm_sap_pearl', chance: 0.4 }, { item: 'm_wisp_ember', chance: 0.4 }, { item: 'tonic_moonwell', chance: 0.14 }, { item: 'ch_heart_ring', chance: 0.012 }]),

  // Elites: guaranteed trophy, good odds on a charm.
  lt_el_whitemuzzle: lt('lt_el_whitemuzzle', [25, 40], [{ item: 't_whitemuzzle', chance: 1 }, { item: 'ch_wolf_fang', chance: 0.5 }, { item: 'tonic_resin', chance: 1, min: 1, max: 2 }]),
  lt_el_cartbreaker: lt('lt_el_cartbreaker', [25, 40], [{ item: 't_cartbreaker', chance: 1 }, { item: 'ch_bristle_knot', chance: 0.5 }, { item: 'tonic_resin', chance: 1, min: 1, max: 2 }]),
  lt_el_sootpaw: lt('lt_el_sootpaw', [50, 80], [{ item: 't_sootpaw', chance: 1 }, { item: 'ch_ember_coin', chance: 0.45 }, { item: 'tonic_resin', chance: 1, min: 2, max: 3 }]),
  lt_el_longshot: lt('lt_el_longshot', [50, 80], [{ item: 't_longshot', chance: 1 }, { item: 'ch_ash_fletch', chance: 0.5 }, { item: 'w_pistol', chance: 0.25 }]),
  lt_el_margit: lt('lt_el_margit', [80, 120], [{ item: 't_margit', chance: 1 }, { item: 'ch_glimmerstone', chance: 0.4 }, { item: 'tonic_stonebrew', chance: 1, min: 1, max: 2 }]),
  lt_el_unit_seven: lt('lt_el_unit_seven', [90, 140], [{ item: 't_unit_seven', chance: 1 }, { item: 'ch_thane_cog', chance: 0.45 }, { item: 'w_ar15', chance: 0.2 }]),
  lt_el_duskmantle: lt('lt_el_duskmantle', [120, 180], [{ item: 't_duskmantle', chance: 1 }, { item: 'ch_moonleaf', chance: 0.4 }, { item: 'tonic_moonwell', chance: 1, min: 1, max: 2 }]),
  lt_el_thornwarden: lt('lt_el_thornwarden', [130, 200], [{ item: 't_thornwarden', chance: 1 }, { item: 'ch_glimmerstone', chance: 0.4 }, { item: 'tonic_moonwell', chance: 1, min: 1, max: 2 }]),
  lt_el_greybark: lt('lt_el_greybark', [160, 240], [{ item: 't_greybark', chance: 1 }, { item: 'ch_greybark_rune', chance: 0.45 }, { item: 'tonic_moonwell', chance: 1, min: 2, max: 3 }]),
  lt_el_amber_hart: lt('lt_el_amber_hart', [200, 300], [{ item: 't_amber_hart', chance: 1 }, { item: 'ch_heart_ring', chance: 0.4 }, { item: 'm_heart_amber', chance: 0.15 }]),

  // Bosses
  lt_b_chief: lt('lt_b_chief', [120, 160], [{ item: 't_vane_ledger', chance: 1 }, { item: 'ch_ember_coin', chance: 0.6 }, { item: 'tonic_resin', chance: 1, min: 2, max: 3 }]),
  lt_b_engine: lt('lt_b_engine', [400, 550], [{ item: 't_engine_valve', chance: 1 }, { item: 'm_deep_cog', chance: 1, min: 2, max: 4 }, { item: 'ch_heart_ring', chance: 0.5 }, { item: 'tonic_moonwell', chance: 1, min: 2, max: 3 }]),
  lt_b_king: lt('lt_b_king', [1000, 1200], [{ item: 'ch_hollow_crown', chance: 1 }, { item: 'm_heart_amber', chance: 1 }, { item: 'tonic_moonwell', chance: 1, min: 3, max: 4 }]),
  // Endgame world bosses: their own legendary charm at good odds, so they are worth farming.
  lt_b_ashmantle: lt('lt_b_ashmantle', [600, 900], [{ item: 'ch_ashmantle_tooth', chance: 0.35 }, { item: 'm_heart_amber', chance: 0.6 }, { item: 'ch_greybark_rune', chance: 0.3 }, { item: 'tonic_moonwell', chance: 1, min: 2, max: 4 }]),
  lt_b_tarnmother: lt('lt_b_tarnmother', [600, 900], [{ item: 'ch_tarn_pearl', chance: 0.35 }, { item: 'm_heart_amber', chance: 0.6 }, { item: 'ch_glimmerstone', chance: 0.4 }, { item: 'tonic_moonwell', chance: 1, min: 2, max: 4 }]),
  lt_b_stormcrest: lt('lt_b_stormcrest', [600, 900], [{ item: 'ch_storm_plume', chance: 0.35 }, { item: 'm_heart_amber', chance: 0.6 }, { item: 'ch_moonleaf', chance: 0.4 }, { item: 'tonic_moonwell', chance: 1, min: 2, max: 4 }]),
};

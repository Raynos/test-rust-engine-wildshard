// Interact targets: every `interact` objective target in the quest data, with how it looks and where
// its instances stand by default. The renderer re-places them with Director.place() once real
// geometry exists. Instance count comes from the quest objective (e.g. mill_sluice x3); `at` lists
// one spot per instance as [loc, dx, dz] in metres from the loc (y from the floor at that spot).
import type { LocId } from '../../../cuts/types.ts';

export interface TargetDef {
  label: string;
  /** prompt verb: "Open the sluice" */
  verb: string;
  /** visual hint for the renderer */
  prop: string;
  at: [LocId, number, number][];
}

export const TARGETS: Record<string, TargetDef> = {
  mill_shutters: {label:'Millrace shutter',verb:'Bar the shutter',prop:'sluice',at:[['mill',-4,5],['mill',4,7],['mill',10,4]]},
  road_cart: {label:'Carter’s wagon',verb:'Walk beside the cart',prop:'roadcart',at:[['lodge',0,0]]},
  // ---- main quest
  amber_root: { label: 'Glowing root', verb: 'Cut a root sample', prop: 'root', at: [['pond_n', 1.4, 3.6]] },
  tanner_trail: {
    label: 'Limping tracks', verb: 'Read the trail', prop: 'tracks',
    at: [['camp1', 16, -10], ['camp1', 32, -24], ['blind', -9, 9]],
  },
  ashcloak_ledger: { label: 'Ashcloak ledger', verb: 'Search the command tent', prop: 'ledger', at: [['poachers', 5, -4]] },
  vane_strongbox: { label: 'Vane\'s strongbox', verb: 'Open the strongbox', prop: 'strongbox', at: [['lookout_top', -3, -2]] },
  gate_lock: { label: 'Great gate lock', verb: 'Set the seal in the gate', prop: 'lock', at: [['gate', 0, -5]] },
  surveyor_cache: { label: 'Surveyor\'s cache', verb: 'Search the cache', prop: 'cache', at: [['crawlnest', 6, 4]] },
  foundry_valve: {
    label: 'Amber valve', verb: 'Close the valve', prop: 'valve',
    at: [['foundry', 7, 0], ['foundry', -4, 6], ['foundry', -4, -6]],
  },
  forge_bellows: { label: 'Bellows chain', verb: 'Pull the bellows chain', prop: 'bellows', at: [['forge', -5, 3]] },
  moonwell_basin: { label: 'Moonwell', verb: 'Look into the moonwell', prop: 'well', at: [['moonwell', 7, 3]] },
  stone_song: {
    label: 'Humming stone', verb: 'Lay a hand on the stone', prop: 'stone',
    at: [['stones', 6, 0], ['stones', -3, 5], ['stones', -3, -5]],
  },
  heart_seed: { label: 'Planting vault', verb: 'Take a heart-seed', prop: 'vault', at: [['deep_arena', 0, -9]] },
  rootdoor_seal: { label: 'Root door', verb: 'Hold the heart-seed to the door', prop: 'seal', at: [['rootdoor', 0, -6]] },
  heart_cradle: { label: 'Heart cradle', verb: 'Plant the heart-seed', prop: 'cradle', at: [['heartchamber', 3, 0]] },

  // ---- side quests
  mill_sluice: {
    label: 'Sluice gate', verb: 'Cut the roots from the sluice', prop: 'sluice',
    at: [['mill', 8, -6], ['mill', 10, -2], ['mill', 9, 3]],
  },
  mill_wheel: { label: 'Wheel brake', verb: 'Release the wheel brake', prop: 'wheel', at: [['mill', 6, 6]] },
  dam_amber: {
    label: 'Amber log', verb: 'Pull the amber log', prop: 'log',
    at: [['beaverdam', 5, -3], ['beaverdam', -1, 5], ['beaverdam', -6, -2]],
  },
  jory_tracks: {
    label: 'Barefoot tracks', verb: 'Follow the tracks', prop: 'tracks',
    at: [['track_w', 30, 24], ['track_w', 18, 14], ['track_w', 7, 5]],
  },
  zip_anchor: { label: 'Zipline anchor', verb: 'Re-rig the anchor', prop: 'anchor', at: [['lookout_top', 3, 3]] },
  cart_switch: {
    label: 'Rail switch', verb: 'Throw the switch', prop: 'switch',
    at: [['cartstation', -8, 4], ['cartstation', -14, -2], ['cartstation', -20, -8]],
  },
  tarn_lantern: {
    label: 'Lake lantern', verb: 'Relight the lantern', prop: 'lantern',
    at: [['undertarn', 8, 0], ['undertarn', 0, 8], ['undertarn', -8, 0], ['undertarn', 0, -8]],
  },
  archive_loom: { label: 'Song-loom', verb: 'Set the embers in the loom', prop: 'loom', at: [['archive', 7, 2]] },
  aerie_nest: {
    label: 'Clean nest', verb: 'Settle a fledgling', prop: 'nest',
    at: [['aerie', -5, -1], ['aerie', 1, 2], ['aerie', 5, 2]],
  },
  listening_stone: {
    label: 'Loud stone', verb: 'Listen at the stone', prop: 'stone',
    at: [['stones', 8, 6], ['stones', -9, 2], ['stones', 2, -9]],
  },
  shift_tag: {
    label: 'Brass tag', verb: 'Recover the miner\'s tag', prop: 'tag',
    at: [['deep_l1', 6, 2], ['deep_l1', -5, 5], ['deep_l1', 1, -7], ['deep_l2', 6, -3], ['deep_l2', -6, 4]],
  },
};

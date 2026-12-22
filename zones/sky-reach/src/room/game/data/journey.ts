export const BOARD_PATCHES = [
  { id: 'orchard', label: 'Orchard green', line: 'Green like Dell’s apple leaves. That’ll show him I can hem in a straight line.' },
  { id: 'courier', label: 'Courier red', line: 'Brisa picked red on her first one. Something about making it easier to find when she drops it.' },
  { id: 'gull', label: 'Gull white', line: 'White like a gull’s wing. I’ll keep the offcut for a day when the wind needs cheering up.' },
] as const;

export type BoardPatch = typeof BOARD_PATCHES[number]['id'];

export const WINDGLASS_NEED = 5;
export const WINDGLASS_LINES = ['windglass_line_1', 'windglass_line_2'] as const;
export const KITE_RUN_ARRIVAL = 'kite_run_arrival';

/** The first crossing permanently clears the support packs. A later
 * attempt can call the volunteer flight without undoing that victory. */
export function signalLeg(rpg: { flag: (id: string) => number }): 'vane' | 'check' | 'finish' | 'spent' {
  if (rpg.flag('shrine_order:gale')) return 'spent';
  if (!rpg.flag('shrine_gale_ready')) {
    if (!rpg.flag('shrine_gale_aligned')) return 'vane';
    return rpg.flag('shrine_gale_check') ? 'finish' : 'check';
  }
  switch (rpg.flag('shrine_gale_recall')) {
    case 1: return 'vane';
    case 2: return 'check';
    case 3: return 'finish';
    default: return 'spent';
  }
}
export const STARTER_RAM_FLAG = 'starter_ram';
export const STARTER_RAM_XP = 40;
export const STARTER_RAM_MARKS = 6;

export const HEIGHTS_SHRINES = ['ember', 'gale', 'echo'] as const;
export type HeightsShrine = typeof HEIGHTS_SHRINES[number];

export const BOARD_FITTINGS = ['quick_turn', 'long_glide'] as const;
export type BoardFitting = typeof BOARD_FITTINGS[number];
export const OUTFITS = ['road', 'courier', 'warden'] as const;
export type Outfit = typeof OUTFITS[number];

export const SIDE_ENDINGS: Readonly<Record<string, string>> = {
  sq_chimes: 'ora_chimes_arranged',
  sq_goats: 'dell_bells_returned',
  sq_vistas: 'pim_vista_sketches',
  sq_lanterns: 'fenn_lantern_shortcut',
  sq_courier: 'brisa_post_delivered',
  sq_ferry: 'ferry_crew_rescued',
  sq_fence: 'quill_passage_open',
  sq_nets: 'nan_nets_rehung',
  sq_suli: 'suli_flock_repaired',
  sq_crows: 'hesk_home_light',
};

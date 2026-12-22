// The people of Pine Hollow: hunters and woodsfolk below, dwarves under the ground, elves in the crowns.
// Dialogue `who` fields across the data use the short display name given in NPC_SHORT (or 'You').
import type { NpcDef } from '../../../cuts/types.ts';
import { TOWNSFOLK_NPCS } from '../life/townsfolk.ts';

export const NPCS: Record<string, NpcDef> = {
  // ---------------------------------------------------------------- Humans
  warden: {
    id: 'warden', name: 'Maren Holt', title: 'Warden of Hollow Lodge', people: 'human', loc: 'lodge', look: 'ranger',
    barks: [
      'Thirty years I\'ve walked these woods. Never once seen a wolf glow.',
      'Keep your {dryGear} dry and your eyes on the treeline.',
      'The Heartpine was humming last night. You could feel it in the floorboards.',
      'Check the board before you go out. Aldo always has something that needs doing.',
    ],
  },
  huntmaster: {
    id: 'huntmaster', name: 'Aldo Fenn', title: 'Huntmaster', people: 'human', loc: 'lodge', look: 'hunter',
    barks: [
      'Board\'s fresh. Pick a notice, bring me proof.',
      'A clean shot is a kindness. Even to a hollowed thing.',
      'My nephew Jory thinks he\'s a tracker. He thinks a lot of things.',
      'Pelts are worth less with the bark in them, but they\'re worth something.',
    ],
  },
  quartermaster: {
    id: 'quartermaster', name: 'Bess Carrow', title: 'Lodge Quartermaster', people: 'human', loc: 'lodge', look: 'trader',
    vendor: ['tonic', 'tonic_resin', 'w_revolver', 'w_pistol', 'ch_bristle_knot', 'ch_wolf_fang'],
    barks: [
      'Tonics, rounds, a bit of luck on a string. Take your pick.',
      'Coin\'s coin, ranger. I don\'t ask where the pelts came from.',
      'Mind the stew. Aldo burned it again.',
    ],
  },
  ranger: {
    id: 'ranger', name: 'Ivo Lark', title: 'Ranger of the South Cabin', people: 'human', loc: 'cabin', look: 'ranger',
    barks: [
      'Roots are coming up through my floor. Amber in the cracks, like old honey.',
      'If you hear the Listening Stones hum, walk the other way.',
      'Kettle\'s on. It\'s always on.',
    ],
  },
  tanner: {
    id: 'tanner', name: 'Willem Tarr', title: 'Tanner', people: 'human', loc: 'camp1', look: 'hunter',
    barks: [
      'Leg\'s mending. Pride\'s taking longer.',
      'Hides used to smell of smoke and salt. Now they smell of sap.',
      'I owe you a drink, ranger. Maybe two.',
    ],
  },
  miller: {
    id: 'miller', name: 'Agnes Pell', title: 'Miller of Alder Watermill', people: 'human', loc: 'mill', look: 'miller',
    barks: [
      'When the wheel turns, the whole valley sounds right.',
      'The river\'s running gold at dawn. Pretty. I hate it.',
      'Flour\'s for the lodge, the sawmill and anyone who asks nicely.',
    ],
  },
  sawyer: {
    id: 'sawyer', name: 'Hamish Barrow', title: 'Sawyer of Barrow Sawmill', people: 'human', loc: 'sawmill', look: 'sawyer',
    vendor: ['tonic', 'tonic_resin', 'w_lever', 'ch_ash_fletch', 'ch_antler_tine'],
    barks: [
      'Four generations of Barrows have cut timber here. I won\'t be the last.',
      'Mind the blade. It doesn\'t care whose arm it is.',
      'The Ashcloaks pay double for amber logs. That\'s why they burn the ones we won\'t sell.',
      'Smell that? Fresh pine. Best smell in the world.',
    ],
  },
  jory: {
    id: 'jory', name: 'Jory Fenn', title: 'Young Tracker', people: 'human', loc: 'old_bridge', look: 'hunter',
    barks: [
      'I wasn\'t lost. I was tracking. Very carefully. For three days.',
      'River\'s fast under the old bridge. Good canoeing, if you don\'t mind getting wet.',
      'Don\'t tell my uncle about the boots.',
    ],
  },

  // ---------------------------------------------------------------- Dwarves
  thane: {
    id: 'thane', name: 'Halvra Stonecask', title: 'Thane of Brakkenhold', people: 'dwarf', loc: 'market', look: 'dwarf_thane',
    barks: [
      'Stone remembers. So do I.',
      'The hold has stood nine hundred years. It\'ll stand nine hundred more if I have a say.',
      'A cold forge is a dead hold. Remember that, surface-walker.',
      'Mind the carts. They don\'t stop for thanes either.',
    ],
  },
  smith: {
    id: 'smith', name: 'Dorrik Emberhand', title: 'Forgemaster', people: 'dwarf', loc: 'forge', look: 'dwarf_smith',
    vendor: ['tonic_stonebrew', 'ch_thane_cog', 'ch_glimmerstone', 'ch_ember_coin', 'w_thunderbore'],
    barks: [
      'Hand me that tongs. No, the other tongs.',
      'Every gun I make has a name before it has a barrel.',
      'Amber in the coal makes a pretty flame and a brittle blade.',
      'Hammer, breathe, hammer. That\'s the whole secret.',
    ],
  },
  cartmaster: {
    id: 'cartmaster', name: 'Nim Cobbleworth', title: 'Cart-Master', people: 'dwarf', loc: 'cartstation', look: 'dwarf_miner',
    barks: [
      'Keep your arms in the cart and your hat on your head.',
      'Glimmerdeep line is open. Mostly.',
      'I\'ve ridden every rail in this hold. Some of them twice on purpose.',
    ],
  },
  delver: {
    id: 'delver', name: 'Old Torvi', title: 'Deep-Delver', people: 'dwarf', loc: 'deeplift', look: 'dwarf_miner',
    barks: [
      'I went down with forty. I came up with three.',
      'The deep lift still runs. I oil it every week. Habit.',
      'Listen. Hear that thumping? That\'s not your heart.',
    ],
  },

  // ---------------------------------------------------------------- Elves
  lifttender: {
    id: 'lifttender', name: 'Lisse', title: 'Tender of the Whisper Lift', people: 'elf', loc: 'liftbase', look: 'elf_keeper',
    barks: [
      'The lift rises on a song. Hold still and it will hold you.',
      'Few from the ground come asking. Fewer still with a token.',
      'Look up. Then look up again.',
    ],
  },
  speaker: {
    id: 'speaker', name: 'Ilenne', title: 'Speaker of the Boughs', people: 'elf', loc: 'plaza', look: 'elf_speaker',
    barks: [
      'The Heartpine speaks in rings, not words. Lately it only speaks of pain.',
      'Silverbough was grown, not built. Walk gently.',
      'We should have come down sooner. We were afraid of what we\'d find.',
      'The King has not walked the crown in a season.',
    ],
  },
  archivist: {
    id: 'archivist', name: 'Caelith', title: 'Keeper of the Archive', people: 'elf', loc: 'archive', look: 'elf_keeper',
    vendor: ['tonic_moonwell', 'ch_moonleaf', 'ch_heart_ring', 'w_starstring'],
    barks: [
      'Every leaf here holds a song. Please do not sit on them.',
      'The oldest songs are the shortest. They had less to say, and meant all of it.',
      'Moonwell water, if you\'re wounded. It is better than it tastes.',
    ],
  },
  sorrel: {
    id: 'sorrel', name: 'Sorrel', title: 'Captain of the Wardpost', people: 'elf', loc: 'wardpost', look: 'elf_archer',
    barks: [
      'Hold the line, watch the wind, loose on the breath out.',
      'The sentinels were our friends. Shoot the knot. It is quicker for them.',
      'You shoot well for someone who lives on the ground.',
    ],
  },
  // ---------------------------------------------------------------- The Market Hall's own
  brewer: {
    id: 'brewer', name: 'Hilde Stoutcask', title: 'Brewer of the Deep Kettle', people: 'dwarf', loc: 'market', look: 'dwarf_keeper',
    vendor: ['tonic', 'tonic_resin', 'tonic_stonebrew', 'm_sage', 'tonic_moonwell'],   // lane V: full stock by level in src/game/hobby/shop.ts
    barks: [
      'Black loaf, hard cheese, small beer. A delver wants nothing else, and I sell nothing else.',
      'The amber got into a cask last spring. We poured it down the Long Drop and did not look.',
      'Eat before the Deep Lift, not after. Trust me on that.',
    ],
  },
  orefactor: {
    id: 'orefactor', name: 'Garn Ironvein', title: 'Ore Factor', people: 'dwarf', loc: 'market', look: 'dwarf_trader',
    vendor: ['m_ore', 'm_glimmer_raw', 'm_brass_gear', 'm_glimmer_shard'],   // lane V: full stock by level in src/game/hobby/shop.ts
    barks: [
      'Copper from the Gallery, tin from under the Tarn. Silver when the crawlers let us at it.',
      'Weigh it yourself if you doubt me. The scales were my grandmother\'s.',
      'With the forge cold I am selling stones to people who cannot melt them.',
    ],
  },
  lampwright: {
    id: 'lampwright', name: 'Tova Wickbright', title: 'Lampwright', people: 'dwarf', loc: 'market', look: 'dwarf_keeper',
    barks: [
      'A lamp is the only friend you take below. Buy a good one.',
      'The crystals in Glimmerdeep give light for nothing. Bad for trade, that cavern.',
      'If your flame leans with no wind, walk back the way you came.',
    ],
  },
  fishwife: {
    id: 'fishwife', name: 'Odda Tarnhand', title: 'Blindfish Seller', people: 'dwarf', loc: 'market', look: 'dwarf_trader',
    barks: [
      'Blindfish, smoked this morning. They never saw it coming.',
      'Nobody nets the Undertarn since the Mother woke. These are from the shallows.',
      'You surface folk salt everything. Taste it first.',
    ],
  },
  porter: {
    id: 'porter', name: 'Bram Cobbleback', title: 'Market Porter', people: 'dwarf', loc: 'market', look: 'dwarf_miner',
    barks: [
      'Forty years carrying other folk\'s goods up the Thanes\' Stair. My knees have opinions.',
      'The carts run to Glimmerdeep again. Thank whoever cleared the line.',
      'Warm yourself. The fire bowl has not gone out since my father was a boy.',
    ],
  },
  oldminer: {
    id: 'oldminer', name: 'Old Durn Halfpick', title: 'Delver, Retired', people: 'dwarf', loc: 'market', look: 'dwarf_miner',
    barks: [
      'I broke my pick on the seal door the day they shut the deep mine. Kept the half.',
      'You hear the pumps? No? That is the trouble. They used to sing.',
      'The engine down there was built to dig. Nobody told it to stop.',
    ],
  },
  // ---------------------------------------------------------------- The Great Forge's hands
  striker: {
    id: 'striker', name: 'Runa Coalhand', title: 'Striker', people: 'dwarf', loc: 'forge', look: 'dwarf_smith',
    barks: [
      'Dorrik calls the blow, I land it. Twenty years and I have not hit his thumb.',
      'Cold iron rings wrong. You can hear a bad heat before you see it.',
      'Mind the runs. Slag does not care whose boots those are.',
    ],
  },
  bellowshand: {
    id: 'bellowshand', name: 'Skeld Longbreath', title: 'Bellows-Hand', people: 'dwarf', loc: 'forge', look: 'dwarf_miner',
    barks: [
      'The great bellows takes two of us, or one of me.',
      'A furnace is a beast. Feed it air and it forgives you most things.',
      'When the chain sticks, do not pull harder. Pull straighter.',
    ],
  },
  prentice: {
    id: 'prentice', name: 'Ivo Clinker', title: 'Apprentice', people: 'dwarf', loc: 'forge', look: 'dwarf_miner',
    barks: [
      'I sort the charcoal. Big to the furnace, small to the hearth, dust to me.',
      'Dorrik says I can strike when my beard reaches my belt. I measure it most days.',
      'Is it true the trees up there are taller than the vault?',
    ],
  },
  // ---------------------------------------------------------------- Silverbough's plaza
  weaver: {
    id: 'weaver', name: 'Ielle Dawnthread', title: 'Silk Weaver', people: 'elf', loc: 'plaza', look: 'elf_keeper',
    barks: [
      'Spider silk, combed and twisted. It holds a bridge and it holds a dress.',
      'The Broodmothers spin faster than we can gather. That used to be a blessing.',
      'You climbed the whole lift in those boots? The boards will remember you.',
    ],
  },
  herbalist: {
    id: 'herbalist', name: 'Maevis Underbough', title: 'Herbalist', people: 'elf', loc: 'plaza', look: 'elf_keeper',
    vendor: ['tonic_moonwell', 'm_silverleaf', 'm_bough_sap', 'm_sage', 'm_heart_resin'],   // lane V: full stock by level in src/game/hobby/shop.ts
    barks: [
      'Moss from the north side of the bough, never the south. The south side dreams.',
      'Your tonics are resin and hope. I could show you better, if you had a century.',
      'The amber is not a poison. A poison wants you dead. This wants you kept.',
    ],
  },
  songkeeper: {
    id: 'songkeeper', name: 'Thaenor Lowvoice', title: 'Songkeeper', people: 'elf', loc: 'plaza', look: 'elf_speaker',
    barks: [
      'Each songleaf holds one voice. Some of them I knew.',
      'Listen at the Stones before you speak at them. They answer the quiet first.',
      'We sang the Heartpine up from a seed. It was a long song.',
    ],
  },
  sentinel: {
    id: 'sentinel', name: 'Caerwen Farsight', title: 'Plaza Sentinel', people: 'elf', loc: 'plaza', look: 'elf_archer',
    barks: [
      'From here I can count the lamps of your lodge. There are fewer each season.',
      'The Dawnward Bridge is sound. What crosses it at night is another matter.',
      'Keep to the lit boards after dusk.',
    ],
  },
  // ---------------------------------------------------------------- The hubs' townsfolk (lane R4-C)
  ...TOWNSFOLK_NPCS,
};

/** Short names used as `who` in dialogue lines. */
export const NPC_SHORT: Record<string, string> = Object.fromEntries(
  Object.values(NPCS).map((n) => [n.id, n.name.split(' ')[0] === 'Old' ? n.name : n.name.split(' ')[0]]),
);

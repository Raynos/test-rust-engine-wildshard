// Three collectible sets, eight pieces each, one per realm. The world layer offsets pieces that share a loc.
import type { CollectibleDef } from '../../../cuts/types.ts';

export const COLLECTIBLE_SETS: Record<string, { name: string; realm: string; reward: string }> = {
  journal: { name: 'Hesketh\'s Journal', realm: 'forest', reward: 'ch_ember_coin' },
  runes: { name: 'Brakken Rune-Stones', realm: 'mines', reward: 'ch_thane_cog' },
  songleaves: { name: 'Silverbough Songleaves', realm: 'canopy', reward: 'ch_moonleaf' },
  notes: { name: 'Notes Left Indoors', realm: 'forest', reward: 'tonic_resin' },
};

export const COLLECTIBLES: CollectibleDef[] = [
  // Ranger Hesketh's journal: the last Warden before Maren, forty years ago.
  { id: 'jn_1', set: 'journal', name: 'Journal, page 1', loc: 'cabin', text: 'Took the south cabin today. The roof leaks and the kettle is older than I am. Perfect.' },
  { id: 'jn_2', set: 'journal', name: 'Journal, page 2', loc: 'dock', text: 'Pond froze clear as glass. Saw the Heartpine reflected in it, top to bottom. Couldn\'t see its end.' },
  { id: 'jn_3', set: 'journal', name: 'Journal, page 3', loc: 'blind', text: 'Sat the blind all dawn. A white hart came to the meadow edge and looked straight at me. I didn\'t draw.' },
  { id: 'jn_4', set: 'journal', name: 'Journal, page 4', loc: 'beaverdam', text: 'The beavers have rebuilt in a night. I envy anything that knows exactly what it is for.' },
  { id: 'jn_5', set: 'journal', name: 'Journal, page 5', loc: 'wolfden', text: 'New litter at the den. One pup with a white muzzle already. She\'ll be trouble, that one.' },
  { id: 'jn_6', set: 'journal', name: 'Journal, page 6', loc: 'lookout_top', text: 'Fire in the lookout. We lost the top landings and a bear cub got singed. Nobody died. Lucky.' },
  { id: 'jn_7', set: 'journal', name: 'Journal, page 7', loc: 'falls', text: 'Heard a bell under Mossfall. The dwarves are down there, closer than anyone at the lodge believes.' },
  { id: 'jn_8', set: 'journal', name: 'Journal, page 8', loc: 'rootdoor', text: 'Put my hand on the Heartpine\'s roots. It was warm. Something inside it was breathing slow.' },

  // Notes left indoors: one in each of the forest floor's hub buildings (src/world/rooms.ts FINDS).
  { id: 'nt_lodge', set: 'notes', name: 'Torn ledger leaf', loc: 'lodge', text: 'Bunks for twelve, beds for four, hunters for none this winter. If the Warden asks, the stores are full. They are not.' },
  { id: 'nt_mill', set: 'notes', name: 'Miller\'s tally', loc: 'mill', text: 'Three sacks short again. Not rats. Rats do not shut the door behind them.' },
  { id: 'nt_saw', set: 'notes', name: 'Foreman\'s warning', loc: 'sawmill', text: 'Night crew walked off. Said the logs from the Hush hum when the blade bites. I told them wood does not hum. Then I heard it.' },

  // Brakken rune-stones: the hold's founding records, carved by the undermasters' heirs.
  { id: 'rn_1', set: 'runes', name: 'Rune-Stone of the Gate', loc: 'gatehall', text: 'Here we cut the first door. The stone said yes, so we kept cutting.' },
  { id: 'rn_2', set: 'runes', name: 'Rune-Stone of the Market', loc: 'market', text: 'A fair weight, a fair word, a fair cup. Break one and leave by the gate.' },
  { id: 'rn_3', set: 'runes', name: 'Rune-Stone of the Forge', loc: 'forge', text: 'The fire was lit with coal and patience. It goes out only when the hold does.' },
  { id: 'rn_4', set: 'runes', name: 'Rune-Stone of the Rails', loc: 'cartstation', text: 'Carts before legs. Legs before nothing.' },
  { id: 'rn_5', set: 'runes', name: 'Rune-Stone of the Crystal', loc: 'glimmer', text: 'We found light growing in the dark and named the deep after it.' },
  { id: 'rn_6', set: 'runes', name: 'Rune-Stone of the Lake', loc: 'undertarn', text: 'Black water, cold and still. Something sleeps in it. Let it.' },
  { id: 'rn_7', set: 'runes', name: 'Rune-Stone of the Foundry', loc: 'foundry', text: 'We built the haulers to carry. We did not build them to choose.' },
  { id: 'rn_8', set: 'runes', name: 'Rune-Stone of the Undermasters', loc: 'deep_l2', text: 'They sank a mouth onto the root of the great tree to drink. We sealed it. Do not open.' },

  // Silverbough songleaves: silver leaves that hum a line of song when touched.
  { id: 'sl_1', set: 'songleaves', name: 'Songleaf of Rising', loc: 'lifttop', text: 'Up from the moss, up from the dark, up where the light is a road.' },
  { id: 'sl_2', set: 'songleaves', name: 'Songleaf of the Plaza', loc: 'plaza', text: 'We did not build the city. We asked the trees, and they agreed.' },
  { id: 'sl_3', set: 'songleaves', name: 'Songleaf of Memory', loc: 'archive', text: 'A song kept is a life kept. A song lost is a door shut softly.' },
  { id: 'sl_4', set: 'songleaves', name: 'Songleaf of the Well', loc: 'moonwell', text: 'The moon falls into the well each night, and each night we lift it out.' },
  { id: 'sl_5', set: 'songleaves', name: 'Songleaf of Wings', loc: 'aerie', text: 'Feed the grey owls from your hand. One day they will feed you.' },
  { id: 'sl_6', set: 'songleaves', name: 'Songleaf of the Height', loc: 'highbough', text: 'From the highest bough you can see the whole forest, and it cannot see you.' },
  { id: 'sl_7', set: 'songleaves', name: 'Songleaf of Crossing', loc: 'bridge_e', text: 'Every bridge is a promise between two trees. Walk them kindly.' },
  { id: 'sl_8', set: 'songleaves', name: 'Songleaf of the Crown', loc: 'crowngate', text: 'He walks the crown with the morning. When he stops walking, sing him home.' },
];

// The hubs' own townsfolk (lane R4-C): the people who keep the lodge, the Market Hall and Silverbough's
// plaza busy between the named givers and traders. Each has a name, a trade, one line in the voice of
// the place and a home on the hub's floor. They are NPCs like the rest (src/game/data/npcs.ts spreads
// them in), so the player can walk up and talk to any of them. Pure data: no three.js.
// Where they go and what they do there: ./hubs.ts.
import type { NpcDef } from '../../../cuts/types.ts';

export interface TownsfolkDef {
  def: NpcDef;
  /** home: site-local on a forest site (`site`, turned with the site), else world x, z */
  at: [number, number];
  site?: 'lodge';
  /** the floor's height for a home off the forest floor (the hall's floor, the plaza's deck) */
  y?: number;
}

/** The Market Hall's floor (src/world/mineplan.ts Y_MKT) and Silverbough's plaza deck (src/world/canopy.ts PLAZA.y). */
export const MARKET_Y = -58, PLAZA_Y = 130.5;

const human = (id: string, name: string, title: string, line: string, look: string): NpcDef => ({ id, name, title, people: 'human', loc: 'lodge', look, barks: [line] });
const dwarf = (id: string, name: string, title: string, line: string, look: string): NpcDef => ({ id, name, title, people: 'dwarf', loc: 'market', look, barks: [line] });
const elf = (id: string, name: string, title: string, line: string, look: string): NpcDef => ({ id, name, title, people: 'elf', loc: 'plaza', look, barks: [line] });

export const TOWNSFOLK: TownsfolkDef[] = [
  // ---- Hollow Lodge (homes in the lodge's own frame: +x toward the trail, the yard fire at 11.5, 0)
  { site: 'lodge', at: [9.4, -1.4], def: human('cook', 'Nell Bracken', 'Lodge Cook', 'Stew again. If you want it different, bring me something that isn\'t wolf.', 'trader') },
  { site: 'lodge', at: [16.0, 3.6], def: human('skinner', 'Tobin Hale', 'Skinner', 'Bring them whole if you can. Holes let the cold in and the price out.', 'hunter') },
  { site: 'lodge', at: [13.4, 9.2], def: human('woodcutter', 'Abel Thorn', 'Woodcutter', 'Split, stack, burn. The woods give it back by spring.', 'sawyer') },
  { site: 'lodge', at: [15.4, -6.2], def: human('stablehand', 'Mira Quell', 'Stable Hand', 'The horses smell wolves before we hear them. Listen to the horses.', 'hunter') },
  { site: 'lodge', at: [6.8, -4.4], def: human('fletcher', 'Pip Arden', 'Fletcher\'s Boy', 'Goose for the lodge, turkey for the sawmill. Don\'t ask me why. Aldo knows.', 'hunter') },
  // ---- the Market Hall (world x, z on the hall's floor)
  { at: [70.5, -13.5], y: MARKET_Y, def: dwarf('carter', 'Hobb Ironwheel', 'Cart-Hand', 'Ore in at the east door, bread out at the west. The hall eats more than the forge.', 'dwarf_miner') },
  { at: [62.0, -25.0], y: MARKET_Y, def: dwarf('sweeper', 'Ketta Ashbroom', 'Hall Sweeper', 'Soot falls from the vault all day. I go round all day. We are even.', 'dwarf_keeper') },
  { at: [73.5, -19.5], y: MARKET_Y, def: dwarf('tinker', 'Bolli Tinpot', 'Tinker', 'Kettles, lamps, locks. If it bent, I can unbend it. If it broke, see Dorrik.', 'dwarf_smith') },
  { at: [50.5, -21.0], y: MARKET_Y, def: dwarf('runner', 'Pella Quickstep', 'Message-Runner', 'The thane\'s word to the forge, the forge\'s word to the carts. My boots never cool.', 'dwarf_trader') },
  // ---- Silverbough's plaza (world x, z on the deck)
  { at: [9.3, 25.4], y: PLAZA_Y, def: elf('silkgatherer', 'Aelin Threadfall', 'Silk Gatherer', 'The webs come in wet at dawn. By noon they sing when you pluck them.', 'elf_keeper') },
  { at: [-13.6, 22.2], y: PLAZA_Y, def: elf('lamptender', 'Ondrel Wickleaf', 'Lamp-Tender', 'Every lamp on the boards, every dusk, for ninety years. I have not missed one.', 'elf_keeper') },
  { at: [4.2, 15.6], y: PLAZA_Y, def: elf('acolyte', 'Nym', 'Song Acolyte', 'Thaenor says I sing like a bough in a gale. He means it kindly. I think.', 'elf_speaker') },
  { at: [-4.8, 23.5], y: PLAZA_Y, def: elf('boughwarden', 'Faelan Greybough', 'Bough-Warden', 'Walk on the inlay, not the leaves. The leaves are listening.', 'elf_archer') },
];

/** The townsfolk as NPC records, for src/game/data/npcs.ts. */
export const TOWNSFOLK_NPCS: Record<string, NpcDef> = Object.fromEntries(TOWNSFOLK.map((t) => [t.def.id, t.def]));

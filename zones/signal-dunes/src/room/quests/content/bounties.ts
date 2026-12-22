// The Lastwater bounty board: one notice per elite (one-time) and a rotating set of repeatable
// culling / gathering contracts. Notices are written by whoever nailed them up.

import type { Objective, QuestDrop, Rewards } from '../../../cuts/types.ts';
import { bountyGold, eliteBountyXp, repeatBountyXp } from '../xp.ts';

export interface BountyDef {
  id: string;
  kind: 'elite' | 'repeat';
  title: string;
  /** Poster text: 1–4 lines per page. */
  poster: string[][];
  level: number;
  /** Shown once the player is at least this level. */
  minLevel: number;
  objective: Objective;
  drops?: QuestDrop[];
  /** Items handed over at the board (gathering contracts). */
  turnIn?: { item: string; count: number };
  rewards: Rewards;
}

const elite = (
  id: string, title: string, level: number, poster: string[][], extra: Partial<Rewards> = {},
): BountyDef => ({
  id, kind: 'elite', title, level, minLevel: Math.max(1, level - 3), poster,
  objective: { type: 'kill', target: id, count: 1, text: `Kill ${title.replace(/^Wanted: /, '')}` },
  rewards: { xp: eliteBountyXp(level), gold: bountyGold(level), ...extra },
});

export const ELITE_BOUNTIES: BountyDef[] = [
  elite('old_clatter', 'Wanted: Old Clatter', 5, [
    ['WANTED. A skitterer the size of a cart, shell scarred white. West Erg, by the old dune-line.', 'It calls itself nothing. The drovers call it the Dune King.'],
    ['Paid on proof. Bring the crest-plate. — Hask'],
  ]),
  elite('greyfin', 'Wanted: Greyfin', 7, [
    ['GREYFIN. Three caravans on the Salt Road. It likes camels.', 'Grey fin, a long one. Do not stand on sand when you see it.'],
    ['The Salt Road caravaners pay together. Kill it and every one of us owes you. — I. Voss'],
  ]),
  elite('marrowjaw', 'Wanted: Marrowjaw', 8, [
    ['MARROWJAW leads the biggest pack in the Wormgrave. Den in the far north-west.', 'It is clever. It waits until you are tired.'],
    ['Bounty posted by the Warden. Do not go alone. You will go alone anyway. — T. Rahe'],
  ]),
  elite('mother_carrion', 'Wanted: Mother Carrion', 9, [
    ['MOTHER CARRION. Queen of the kites. Roosts in the eye of the Skull.', 'Every kite in the Wormgrave answers to her.'],
    ['Leave her eggs. Take her crest. — Y.'],
  ]),
  elite('old_longhorn', 'Wanted: Old Longhorn', 10, [
    ['OLD LONGHORN, the Dune Breaker. A strider bull with one horn taller than a tent pole.', 'Grazes the open sand between the Sink and the Flats.'],
    ['It has broken two wagons and one drover. When it paws the sand, be somewhere else. — Hask'],
  ]),
  elite('prism_tyrant', 'Wanted: The Prism Tyrant', 11, [
    ['THE PRISM TYRANT. A golem grown round a whole lightning strike. South-east corner of the Flats.', 'It does not wander. It does not need to.'],
    ['The saltcutters will pay in salt or coin. Your choice. — J. Marrow'],
  ]),
  elite('deadeye_vane', 'Wanted: Deadeye Vane', 12, [
    ['DEADEYE VANE. Banner marksman on the rim over Kestrel Hold.', 'He has never missed twice. Make sure he does not get a second shot.'],
    ['Posted by the Red Road posts. Payment guaranteed. Survival not.'],
  ]),
  elite('captain_rusk', 'Wanted: Captain Rusk', 10, [
    ['CAPTAIN RUSK. Lance of the Hollow Banner. Holds the Red Gate on camelback.', 'He takes a toll on every load and a hand from anyone who argues.'],
    ['Off the camel first. Then the rest. — Posted by the Warden of Lastwater'],
  ]),
  elite('heartstone', 'Wanted: Heartstone', 14, [
    ['HEARTSTONE. Stands in the ring of Listeners, under the mountain. It listens too.', 'It is the first stone that fell off the Sleeper and got up again.'],
    ['The Pilgrim asks that it be put down gently. Nobody else does. — Posted anonymously'],
  ]),
];

const repeat = (
  id: string, title: string, level: number, poster: string[][], objective: Objective,
  extra: { drops?: QuestDrop[]; turnIn?: { item: string; count: number } } = {},
): BountyDef => ({
  id, kind: 'repeat', title, level, minLevel: Math.max(1, level - 2), poster, objective, ...extra,
  rewards: { xp: repeatBountyXp(level), gold: bountyGold(level, true) },
});

export const REPEAT_BOUNTIES: BountyDef[] = [
  repeat('r_skitterers', 'Sand in the Stores', 2, [
    ['Skitterers under the south wall again. They chew through grain sacks from below.', 'Ten of them. Any ten. — Fenn'],
  ], { type: 'kill', target: 'skitter', count: 10, text: 'Kill Sand Skitterers' }),
  repeat('r_rays', 'Clear Skies', 4, [
    ['Dune Rays are swooping riders off the crests on the Salt Road. Six of them down. — Caravaners\' Guild'],
  ], { type: 'kill', target: 'duneray', count: 6, text: 'Bring down Dune Rays' }),
  repeat('r_striders', 'Horns for Brask', 8, [
    ['Horned Strider horn. Four good ones. I grind them for hilts.', 'They charge. Step aside and they run past. Usually. — Brask'],
  ], { type: 'collect', item: 'strider_horn', count: 4, text: 'Take horn from Horned Striders' }, {
    drops: [{ from: ['strider'], item: 'strider_horn', chance: 0.6, max: 4 }],
    turnIn: { item: 'strider_horn', count: 4 },
  }),
  repeat('r_bonepickers', 'Grave Robbers', 7, [
    ['Bonepickers raiding the Bone Road again. Six of them, and they will think twice. — T. Rahe'],
  ], { type: 'kill', target: 'bonepicker', count: 6, text: 'Kill Bonepickers' }),
  repeat('r_feathers', 'Fletcher\'s Order', 7, [
    ['Kite feathers, flight quality. Six. Not chewed. — Brask'],
  ], { type: 'collect', item: 'kite_feather', count: 6, text: 'Take Carrion Kite feathers' }, {
    drops: [{ from: ['kite'], item: 'kite_feather', chance: 0.6, max: 6 }],
    turnIn: { item: 'kite_feather', count: 6 },
  }),
  repeat('r_glass', 'Glass for the Glazier', 9, [
    ['Glass shards from glasslings. Eight. Wrap them, or bleed on the way home. — J. Marrow'],
  ], { type: 'collect', item: 'glass_shard', count: 8, text: 'Take shards from Glasslings' }, {
    drops: [{ from: ['glassling'], item: 'glass_shard', chance: 0.6, max: 8 }],
    turnIn: { item: 'glass_shard', count: 8 },
  }),
  repeat('r_banner', 'Brass for the Board', 11, [
    ['The Warden pays for Banner tokens. Six brass discs. Every one is a raider who will not be back.'],
  ], { type: 'collect', item: 'banner_token', count: 6, text: 'Take Banner tokens from the Hollow Banner' }, {
    drops: [{ from: ['raider', 'marksman', 'rider'], item: 'banner_token', chance: 0.6, max: 6 }],
    turnIn: { item: 'banner_token', count: 6 },
  }),
  repeat('r_torspawn', 'Stones That Walk', 13, [
    ['Torspawn coming down the north scree. Six. The Listeners say they are getting bolder. — Posted by the Pilgrim'],
  ], { type: 'kill', target: 'torspawn', count: 6, text: 'Break Torspawn' }),
];

/** How many repeatable notices hang at once, and how often the untaken ones are replaced. */
export const BOUNTY_SLOTS = 3;
export const BOUNTY_ROTATE_SECONDS = 20 * 60;

// The same eight thread colours appear on the lash and in the clerk's record.
export const THREADS:Readonly<Record<string,number>>={
  r_skitterers:0xf6b337, r_rays:0x81eaf4, r_striders:0xd45132, r_bonepickers:0xffebbd,
  r_feathers:0xab83dc, r_glass:0x55d9aa, r_banner:0xf47c94, r_torspawn:0x7396fc,
};

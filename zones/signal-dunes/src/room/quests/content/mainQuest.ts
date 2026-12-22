// THE LONG SIGNAL — the main quest, ten chapters. Each chapter is its own quest (kind 'main')
// chained with `next`, so every chapter gets its own banner, journal page and reward.

import { NPC } from '../../world/cast.ts';
import { DUNGEON, ERG_KEYWAY } from '../../world/zone.ts';
import { mainChapterGold, optionalXp } from '../xp.ts';
import { onTop } from '../runtime.ts';
import { PULPIT_GATE } from '../../world/climbs.ts';
import { ERG_ACCESS, MARROW_ACCESS } from '../../world/spireAccess.ts';
import { UNDERTOW_MARKS } from '../../world/undertow.ts';
import { WRECK_WATER_CART } from '../../world/wreckOpening.ts';
import type { Area, Objective, Page, QuestDef, ScriptChoice, TalkObj } from '../../../cuts/types.ts';

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

export function talk(npc: string, pages: Page[], opts: Partial<TalkObj> & { choices?: ScriptChoice[] } = {}): TalkObj {
  const { choices, ...rest } = opts;
  return { type: 'talk', npc, text: `Speak with ${NPC[npc]?.name ?? npc}`, say: { pages, choices }, ...rest };
}

export function interact(id: string, text: string, x: number, z: number, y?: number): Objective {
  return { type: 'interact', id, text, at: y === undefined ? { x, z } : { x, z, y } };
}

export const UNDERCROFT: Area = { box: { min: DUNGEON.min, max: DUNGEON.max } };

/**
 * Suggested Undercroft layout (the dungeon builder owns the real one; spawns use these as
 * anchors and pass `y`). Entrance stair from the Sink at (64,96) runs south and down.
 */
export const UC_ROOMS = {
  hall: { x: 64, y: -38, z: 112 },
  stair: { x: 58, y: -54, z: 134 },
  loft: { x: 70, y: -68, z: 152 },
  cantor: { x: 64, y: -86, z: 166 },
} as const;

// The north edge of the Loft is a stair. A radial scatter around
// the chimes can put a singer inside it, or even beyond the wall.
const loftPost = (enemy: string, x: number, z: number) => ({
  enemy, count: 1, level: 12, x, y: UC_ROOMS.loft.y, z, r: 0,
});
export const LOFT_GUARDS = [
  loftPost('warden', 78, 157),
  { ...loftPost('warden_gilded', 64, 157), rank: 'rare' as const },
  loftPost('echo', 70, 159.5),
  loftPost('echo', 56, 155.5),
  loftPost('echo', 84, 154.5),
];

/** Boss contract: core ids the Uzur-Tor fight emits on 'boss:core', and its phase numbers. */
export const SLEEPER_CORES = ['leg_fl', 'leg_fr', 'leg_bl', 'leg_br', 'chest_l', 'chest_r'] as const;
export const SLEEPER_PHASES = { stride: 1, heart: 2, kneel: 3 } as const;

const PULPIT_TOP = onTop('mesa_pulpit', 0);
const WATCH_POST = { x: -36, y: onTop('lastwater_rock', 0), z: -14, r: 9 };

const SPIRE = {
  erg: { x: -176, z: 196 },
  marrow: { x: -128, z: -118 },
  glass: { x: 176, z: 172 },
  high: { x: 142, z: -52 },
};

// ---------------------------------------------------------------------------------------------
// I. Dead Air
// ---------------------------------------------------------------------------------------------

const ch1: QuestDef = {
  id: 'main_01_dead_air', kind: 'main', chapter: 1, level: 1, region: 'road',
  title: 'Dead Air',
  summary: 'Your caravan was taken apart on the Salt Road this morning. Get the survivors moving, and get to Lastwater.',
  autoStart: true,
  next: 'main_02_lastwater',
  rewards: { gold: mainChapterGold(1) },
  steps: [
    {
      id: 'wreck', title: 'Skitters at the Wreck', setPiece: true,
      journal: 'Something huge came up under the lead camel. Now the skitterers are picking at what it left.',
      onStart: [
        { do: 'give', item: 'scimitar_worn', once: true },
        { do: 'cue', id: 'dead_air' },
        { do: 'spawn', enemy: 'skitter', count: 4, x: 9, z: 208, r: 9, level: 1, tag: 'ms01_skitters', aggro: false, near: 120 },
      ],
      objectives: [{ type: 'kill', target: 'skitter', tag: 'ms01_skitters', count: 4, area: { x: 9, z: 210, r: 45 }, text: 'Kill the Sand Skitterers at the wreck' }],
    },
    {
      id: 'imra', title: 'Imra Voss',
      journal: 'The caravan master is alive. The water-cart is on its side, but a skin might have survived.',
      objectives: [
        talk('imra', [
          { s: 'imra', t: ['Easy. They are done. So are we, nearly. Imra Voss. That was my string. Forty camels at dawn.'], gesture: 'steady_wreck' },
          { s: 'imra', t: ['Something came up under the lead camel. Take a skin from the cart. Lastwater is north, past the saddle.'], gesture: 'show_wreck_cart' },
        ]),
        interact('wreck_watercart', 'Take a waterskin from the water-cart', WRECK_WATER_CART.x, WRECK_WATER_CART.z),
      ],
      onComplete: [
        { do: 'give', item: 'waterskin', once: true },
      ],
    },
    {
      id: 'first_sight', title: 'First Sight', setPiece: true,
      journal: 'The Salt Road climbs to a saddle. Imra says the whole of the Signal Dunes shows from the top.',
      objectives: [{ type: 'discover', poi: 'first_sight', text: 'Follow the saddle road to First Sight' }],
      onComplete: [
        { do: 'cue', id: 'first_sight' },
      ],
    },
    {
      id: 'last_well', title: 'The Last Well',
      journal: 'Lastwater sits on the crossroads well. Every caravan that still dares the roads waters there.',
      objectives: [{ type: 'reach', at: { poi: 'lastwater', r: 34 }, text: 'Reach Lastwater' }],
      onComplete: [{ do: 'flag', flag: 'imra_at_lastwater', value: true }],
    },
  ],
};

// ---------------------------------------------------------------------------------------------
// II. Lastwater
// ---------------------------------------------------------------------------------------------

const ch2: QuestDef = {
  id: 'main_02_lastwater', kind: 'main', chapter: 2, level: 2, region: 'oasis',
  title: 'Lastwater',
  summary: 'The well-town on the crossroads. The Warden counts the dead, the whip-maker braids, and the Archivist waits.',
  next: 'main_03_first_voice',
  rewards: { gold: mainChapterGold(2) },
  steps: [
    {
      id: 'warden', title: 'The Warden',
      journal: 'Tamsin Rahe keeps the well, the peace and the count of who does not come back.',
      objectives: [
        talk('rahe', [
          ['You walked in off the Salt Road. That is one more than I counted on.', 'Tamsin Rahe. I keep the well, and the count. Fourth caravan this season.'],
          ['Go with Bayu to Old Nettle. She’ll have a lash for you. The Archivist has been blaming the spires for eleven years.'],
        ]),
      ],
      onComplete: [{ do: 'cue', id: 'rahe_counts' }, { do: 'flag', flag: 'warden_met' }],
    },
    {
      id: 'nettle', title: 'A Rope That Listens',
      journal: 'Old Nettle braids lashes from Singer-gut. Rahe says to let her talk.',
      objectives: [
        talk('nettle', [
          ['Rahe sent you. She thinks I bite. Here. Drover\'s Lash. Camel-hide, nothing fancy. A whip is a rope that listens.'],
          ['That load is coming loose. Aim the lash at its loop and catch it. Then I’ll show you where to climb.'],
        ]),
      ],
      onComplete: [
        { do: 'give', item: 'whip_drover', once: true },
      ],
    },
    {
      id: 'load', title: 'Take the Weight',
      journal: 'Nettle has set a loaded sling over the drying rack. Catch the slipping loop with the lash.',
      objectives: [interact('nettle_load', 'Catch the load with the Drover’s Lash', -27, -1)],
      onComplete: [{ do: 'cue', id: 'nettle_load_caught' }],
    },
    {
      id: 'rock', title: 'Lastwater Rock',
      journal: 'The watch-post on Lastwater Rock looks out over every road. The only way up is the lash.',
      objectives: [
        { type: 'event', on: { event: 'player:grapple', match: { phase: 'latch' } }, text: 'Crack the lash at a rock lip' },
        { type: 'reach', at: WATCH_POST, minY: onTop('lastwater_rock'), text: 'Climb to the watch-post on Lastwater Rock' },
      ],
      onComplete: [
        { do: 'cue', id: 'watchpost_view' },
        { do: 'toast', text: 'Four dark needles stand on the horizon. None of them sing.', kind: 'info' },
      ],
    },
    {
      id: 'brask', title: 'Arms & Edge',
      journal: 'Brask Irontongue sells steel, strings and long guns. He has something for things you cannot reach.',
      objectives: [
        talk('brask', [
          ['Nettle\'s lash on your hip. Good. Horn Bow. Short, stiff, honest.'],
          ['My boy is flying kites off the east wall. Hit the posts, then the kites. Not the boy.'],
        ]),
      ],
      onComplete: [
        { do: 'give', item: 'bow_horn', once: true },
      ],
    },
    {
      id: 'practice', title: 'Short, Stiff, Honest',
      journal: 'Practice posts and paper kites on the east wall. Brask is watching, and pretending not to.',
      objectives: [
        { type: 'interact', id: 'practice_target_*', count: 3, text: 'Hit the practice posts', at: { x: 24, z: 34 } },
        { type: 'interact', id: 'practice_kite_*', count: 2, text: 'Shoot down the paper kites', at: { x: 28, z: 40 } },
        talk('brask', [
          ['Fair shooting. My boy reeled one in. See that mark underneath? Show it to Per Onnoway, under the north awning.'],
        ]),
      ],
      onComplete: [{ do: 'flag', flag: 'kite_glyph_seen' }, { do: 'cue', id: 'brask_kite_glyph' }],
    },
    {
      id: 'archivist', title: 'The Archivist',
      journal: 'Per Onnoway has been translating one wall for eleven years. He thinks the spires are the answer.',
      objectives: [
        talk('onnoway', [
          { s: 'onnoway', t: ['Sit. No, stand. That mark on the kite is Erg. Four spires, four Voices: Erg, Marrow, Glass and High.'], gesture: 'show_stones' },
          { s: 'onnoway', t: ['The Singers hunt the roads now that the spires are silent. Here is a Voice-Key. Take it to the Erg Spire.'], gesture: 'give_voice_key' },
        ], {
          choices: [
            { text: 'Why me?', returnToChoices: true, pages: [['Because you lived. Most do not.']] },
            { text: 'What is the Sleeper?', returnToChoices: true, pages: [['A mountain. The oldest maps draw it with its eyes shut.', 'Mapmakers had a sense of humour, once.']] },
            { text: 'I will light it.', tag: 'quest' },
          ],
        }),
      ],
      onComplete: [
        { do: 'give', item: 'voice_key_erg', once: true },
        { do: 'flag', flag: 'met_onnoway' },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------------------------
// III. The First Voice
// ---------------------------------------------------------------------------------------------

const ch3: QuestDef = {
  id: 'main_03_first_voice', kind: 'main', chapter: 3, level: 3, region: 'erg',
  title: 'The First Voice',
  summary: 'The Erg Spire stands half drowned in the dune sea, past the Razor. Carry the Voice-Key to it.',
  next: 'main_04_bones',
  rewards: { gold: mainChapterGold(3), items: ['scimitar_saltsteel', 'garb_saltcutter'] },
  extras: [{
    type: 'reach', at: { x: -112, z: 110, r: 6 }, state: ['air','slide'], optional: true,
    text: 'Launch through the eye of the arch', bonus: { xp: optionalXp(4), text: 'Through the eye.' },
  }],
  steps: [
    {
      id: 'camel', title: 'A Camel from Hask',
      journal: 'The Erg eats walkers. Hask breeds the only camels worth riding into it.',
      objectives: [
        talk('hask', [
          ['Onnoway\'s errand. I heard. The whole well heard.'],
          ['You will want a camel. The Erg eats walkers.'],
          ['This is Patience. She bites, but only people. Bring her back with four legs.'],
        ]),
      ],
      onComplete: [
        { do: 'unlock', id: 'camel', text: 'Camels unlocked: mount one at Hask\'s pen, or whistle for Patience.' },
      ],
    },
    {
      id: 'mount', title: 'Patience',
      journal: 'Patience is waiting at the pen, chewing something that used to be a rope.',
      objectives: [{ type: 'ride', mount: 'camel', text: 'Mount a camel', marker: { x: 20, z: 4 } }],
    },
    {
      id: 'razor', title: 'The Razor',
      journal: 'Follow the Bone Road past the camp, then take the pale pennants around the low end of the dune. Dismount at the paired lamps and take the stone switchback up to the Razor’s Edge.',
      onStart: [
        { do: 'spawn', enemy: 'duneray', count: 3, x: -184, z: 123, r: 10, level: 3, tag: 'ms03_rays', near: 80, aggro: false },
      ],
      objectives: [
        { type: 'discover', poi: 'razor_crest', text: 'Climb to the Razor\'s Edge' },
        {
          type: 'kill', target: 'duneray', count: 2, optional: true, area: { poi: 'razor_crest', r: 90 },
          text: 'Shoot down the Dune Rays swooping off the crest', bonus: { xp: optionalXp(4) },
        },
      ],
    },
    {
      id: 'surf', title: 'Surf the Razor',
      journal: 'There is only one fast way down the Razor. Riders dare each other through the eye of Threadneedle Arch.',
      objectives: [
        { type: 'event', on: { event: 'player:slide', match: { active: true } }, text: 'Drop into a slide down the slip face' },
        { type: 'reach', at: { poi: 'threadneedle', r: 18 }, text: 'Slide to Threadneedle Arch' },
      ],
    },
    {
      id: 'spire_fight', title: 'The Erg Spire',
      journal: 'Follow the low cairns along the shallow runout. If you come through the eye, turn wide around the far pier and take the stone traverse. You can rest at the wayfarer’s fire after reaching the spire grounds and leaving combat. Draw a burrower across the sand-packed keyway, or clear it by hand once the dune is quiet.',
      onStart: [
        { do: 'spawn', enemy: 'skitter', count: 4, x: SPIRE.erg.x + 10, z: SPIRE.erg.z - 12, r: 10, level: 4, tag: 'ms03_guard', near: 90, aggro: false },
        { do: 'spawn', enemy: 'jackal', count: 3, x: SPIRE.erg.x - 12, z: SPIRE.erg.z - 6, r: 10, level: 4, tag: 'ms03_guard', near: 90, aggro: false },
        { do: 'spawn', enemy: 'burrower', count: 1, x: SPIRE.erg.x + 4, z: SPIRE.erg.z + 14, r: 6, level: 4, tag: 'ms03_guard', near: 90, aggro: false },
      ],
      objectives: [
        // Include the approach to the wayfarer's fire (44.7 m from
        // the spire). The guards still have to be clear to rest.
        { type: 'reach', at: { poi: 'spire_erg', r: 48 }, text: 'Reach the Erg Spire' },
        { type: 'kill', tag: 'ms03_guard', count: 6, area: { x: SPIRE.erg.x, z: SPIRE.erg.z, r: 60 }, text: 'Clear the spire grounds' },
        interact('erg_foundation', 'Expose the buried keyway', ERG_KEYWAY.pry.x, ERG_KEYWAY.pry.z),
      ],
    },
    {
      id: 'light', title: 'Light the First Voice', setPiece: true,
      journal: 'The Voice-Key fits a socket at the spire\'s foot, worn smooth by hands older than the road.',
      objectives: [interact('spire_erg', 'Set the Voice-Key in the Erg Spire', ERG_ACCESS.socket.x, ERG_ACCESS.socket.z)],
      onComplete: [
        { do: 'take', item: 'voice_key_erg' },
        { do: 'spire', id: 'spire_erg' },
        { do: 'cue', id: 'singer_first_breach', arg: 'spire_erg' },
        { do: 'music', state: 'singer' },
      ],
    },
    {
      id: 'report', title: 'It Heard',
      journal: 'The spire sang, and a Singer breached close enough to touch. Onnoway will want to know.',
      objectives: [
        talk('onnoway', [
          ['I felt it in the floor. The first Voice, singing again. Eleven years.'],
          { s: 'you', t: 'A Singer came up when it lit. Close enough to touch.' },
          ['Came to listen, I would wager. They always loved the spires. So the stories say.'],
          ['The Marrow Spire is in the Wormgrave. Find Kite-Mother Ysolde at her Roost.', 'She rode a Singer once and kept both legs.'],
        ], { choices: [{ text: 'Anything I should tell her?', returnToChoices: true, pages: [['Tell her I am sorry about the book.']] }, { text: 'I am going.', tag: 'quest' }] }),
      ],
      onComplete: [{ do: 'music', state: 'explore' }],
    },
  ],
};

// ---------------------------------------------------------------------------------------------
// IV. What the Bones Know
// ---------------------------------------------------------------------------------------------

const ch4: QuestDef = {
  id: 'main_04_bones', kind: 'main', chapter: 4, level: 6, region: 'wormgrave',
  title: 'What the Bones Know',
  summary: 'The Wormgrave is where the Singers came to die. The Kite-Mother lives above it, and she knows how to ride one.',
  next: 'main_05_undertow',
  rewards: { gold: mainChapterGold(4), items: ['whip_ninebraid'] },
  steps: [
    {
      id: 'roost', title: 'Kite-Mother\'s Roost',
      journal: 'Ysolde lives on top of a butte among the carrion kites. There are no stairs.',
      objectives: [{ type: 'reach', at: { x: -92, z: -198, r: 12 }, minY: onTop('kite_roost'), text: 'Whip-climb to the Roost' }],
    },
    {
      id: 'ysolde', title: 'The Kite-Mother',
      journal: 'The last person alive who has ridden a Singer.',
      objectives: [
        talk('ysolde', [
          { s: 'ysolde', t: ['Nobody climbs up here unless they want something. You do not look lost.'], gesture: 'check_hands' },
          ['Onnoway. Of course. Tell him the book is at the bottom of the well, where it belongs.'],
          { s: 'you', t: 'The Erg Spire sings again. A Singer came up to it.' },
          { s: 'ysolde', t: ['I felt it. Every kite on this rock went up at once.', 'You want to ride one. Then you want hooks, and hooks want barbs.'], gesture: 'watch_kites' },
          { s: 'ysolde', t: ['Barbs are on the Rib Walk, in the bonepickers\' bags and the kites\' bellies. Six.', 'Take the old hoist decks down the west face. Follow the yellow cloth.'], gesture: 'mend_kite_tether' },
        ]),
      ],
    },
    {
      id: 'barbs', title: 'Barbs on the Rib Walk',
      journal: 'Take the yellow-marked hoist decks down the west face of the Roost, a drop at a time. Bonepickers and kites carry Singer-barbs, and three nests along the Rib Walk hold more.',
      onStart: [
        { do: 'spawn', enemy: 'bonepicker', count: 4, x: -150, z: -150, r: 14, level: 6, tag: 'ms04_rib', near: 80, aggro: false },
        { do: 'spawn', enemy: 'kite', count: 3, x: -140, z: -160, r: 18, level: 6, tag: 'ms04_rib', near: 80, aggro: false },
      ],
      drops: [{ from: ['bonepicker', 'kite'], item: 'singer_barb', chance: 0.6, max: 6, area: { biome: 'wormgrave' } }],
      objectives: [
        { type: 'collect', item: 'singer_barb', count: 6, text: 'Collect barbs from nests or the defended Rib Walk', marker: { poi: 'rib_walk' } },
        talk('ysolde', [
          { s: 'ysolde', t: ['Six. Good barbs. Somebody\'s grandmother is lying out there.'], gesture: 'mend_kite_tether' },
          { s: 'ysolde', t: ['Hooks. Set them in the soft skin behind the crest plates. Never the plates.'], gesture: 'mend_kite_tether' },
          ['And a Caller. Plant it in singing sand and they come to see who is knocking.'],
          { s: 'ysolde', t: ['One more thing. A Voice-Key, for the Marrow. I kept it thirty years. Use it before I change my mind.'], gesture: 'give_voice_key' },
        ], {
          choices: [
            { text: 'Why keep it?', returnToChoices: true, pages: [{ s: 'ysolde', t: ['The night the spires went silent, I was on a Singer\'s back.', 'I felt it flinch. Not calm. Afraid. I wanted to know why.'], gesture: 'recall_singer' }] },
            { text: 'Thank you.', tag: 'quest' },
          ],
        }),
      ],
      onComplete: [
        { do: 'take', item: 'singer_barb', count: 6 },
        { do: 'give', item: 'singer_hook', once: true },
        { do: 'give', item: 'singer_caller', once: true },
        { do: 'give', item: 'voice_key_marrow', once: true },
      ],
    },
    {
      id: 'marrow', title: 'The Marrow Spire',
      journal: 'Follow the dry shoulder from the Roost hoist toward the tall ribs. The bronze key socket is above the spire’s lantern stair.',
      objectives: [
        { type: 'reach', at: { poi: 'spire_wormgrave', r: 26 }, text: 'Reach the Marrow Spire' },
        interact('spire_wormgrave', 'Set the Voice-Key in the Marrow Spire', MARROW_ACCESS.socket.x, MARROW_ACCESS.socket.z),
      ],
      onComplete: [
        { do: 'take', item: 'voice_key_marrow' },
        { do: 'cue', id: 'spire_charge:spire_wormgrave', arg: 'spire_wormgrave' },
      ],
    },
    {
      id: 'hold', title: 'Hold the Marrow', setPiece: true,
      journal: 'The spire is waking slowly. Circle it to keep the stone between you and the next wave. The western ribs break a charge, and the low notch to the east leaves room to watch the sky.',
      onStart: [{ do: 'toast', text: 'The spire is waking. Hold it.', kind: 'warn' }, { do: 'music', state: 'combat' }],
      objectives: [
        {
          type: 'defend', seconds: 75, at: { x: SPIRE.marrow.x, z: SPIRE.marrow.z, r: 24 }, text: 'Hold the Marrow Spire',
          waves: [
            { at: 0, enemy: 'bonepicker', count: 3, origin: { x: -152, z: -114 }, r: 5, cue: 'marrow_lee' },
            { at: 14, enemy: 'jackal', count: 3, origin: { x: -105, z: -105 }, r: 8, cue: 'marrow_notch' },
            { at: 30, enemy: 'kite', count: 2, origin: { x: -133, z: -142 }, r: 11, cue: 'marrow_wings' },
            { at: 36, enemy: 'strider', count: 1, origin: { x: -152, z: -102 }, r: 5, cue: 'marrow_lee' },
            { at: 44, enemy: 'bonepicker', count: 2, origin: { x: -109, z: -131 }, r: 5, cue: 'marrow_notch' },
            { at: 44, enemy: 'bonepicker_elder', count: 1, origin: { x: -108, z: -132 }, r: 4, rank: 'rare' },
            { at: 60, enemy: 'jackal', count: 3, origin: { x: -155, z: -113 }, r: 8, cue: 'marrow_lee' },
          ],
        },
      ],
      onComplete: [{ do: 'spire', id: 'spire_wormgrave' }, { do: 'music', state: 'explore' }],
    },
  ],
};

// ---------------------------------------------------------------------------------------------
// V. Ride the Undertow
// ---------------------------------------------------------------------------------------------

const ch5: QuestDef = {
  id: 'main_05_undertow', kind: 'main', chapter: 5, level: 7, region: 'erg',
  title: 'Ride the Undertow',
  summary: 'Two Voices sing. The third is across the whole zone, on the Glass Flats. Ysolde says ride.',
  next: 'main_06_third_voice',
  rewards: { gold: mainChapterGold(5), items: ['scimitar_tulwar', 'garb_bonepicker', 'bow_kitewing'] },
  steps: [
    {
      id: 'cradle', title: 'Singer\'s Cradle',
      journal: 'The great Singer surfaces in a bowl on the Erg’s western edge. Follow the shallow draw from Marrow, then turn west under the Cradle’s bank.',
      objectives: [{ type: 'reach', at: { poi: 'singers_cradle', r: 24 }, text: 'Go to Singer\'s Cradle' }],
    },
    {
      id: 'caller', title: 'Knock', setPiece: true,
      journal: 'Plant the Caller at the bottom of the bowl, then stand very still.',
      objectives: [interact('cradle_caller', 'Plant the Caller in the singing sand', -196, 30)],
      onComplete: [{ do: 'cue', id: 'singer_call', arg: 'singers_cradle' }, { do: 'music', state: 'singer' }],
    },
    {
      id: 'hook', title: 'Hook the Singer', setPiece: true,
      journal: 'Set the hook behind the crest plates, where the skin is soft. If the Singer passes you, hold Interact on loose sand to plant the Caller again.',
      objectives: [
        { type: 'event', on: { event: 'singer:hook', match: { phase: 'hooked' } }, text: 'Hook the Singer as it breaches', marker: { poi: 'singers_cradle' } },
        { type: 'ride', mount: 'singer', text: 'Climb onto its back' },
      ],
      onComplete: [{ do: 'toast', text: 'Lean to steer. Do not let go.', kind: 'info' }],
    },
    {
      id: 'ride', title: 'Ride the Undertow', setPiece: true,
      journal: 'Ride the marked channel across the Erg. If you lose the Singer, return to loose sand and hold Interact to plant the Caller. The chart keeps every crossing you earned.',
      objectives: [
        {
          type: 'ride', mount: 'singer', text: 'Ride the Singer to the Glass Flats',
          via: [...UNDERTOW_MARKS],
        },
      ],
    },
    {
      id: 'saltcutters', title: 'Landfall',
      journal: 'The Saltcutter Camp sits on the edge of the Flats. Somebody there will have seen you coming.',
      objectives: [{ type: 'reach', at: { poi: 'salt_camp', r: 34 }, text: 'Reach the Saltcutter Camp' }],
      onComplete: [
        { do: 'flag', flag: 'singer_rider' },
        { do: 'unlock', id: 'singer_call', text: 'Plant the Caller in open sand to call the Singer.' },
        { do: 'music', state: 'explore' },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------------------------
// VI. The Third Voice
// ---------------------------------------------------------------------------------------------

const ch6: QuestDef = {
  id: 'main_06_third_voice', kind: 'main', chapter: 6, level: 9, region: 'glass',
  title: 'The Third Voice',
  summary: 'The Glass Spire stands on a salt pan the sky strikes daily. It needs charge before it will take a Voice.',
  next: 'main_07_hollow_banner',
  rewards: { gold: mainChapterGold(6) },
  steps: [
    {
      id: 'jun', title: 'Saltcutters',
      journal: 'Jun Marrow cuts salt between lightning strikes and counts under his breath.',
      objectives: [
        talk('jun', [
          { s: 'jun', t: ['Nine, ten. Strike. You came in on a Singer. My cutters are still shouting about it.'], gesture: 'count_strikes' },
          ['Jun Marrow, foreman. You want the Glass Spire. Everyone with a key wants something.'],
          { s: 'jun', t: ['Spire\'s dead as a bone. Lightning won\'t take to cold glass. It needs charge.'], gesture: 'check_sky' },
          { s: 'jun', t: ['Golems in the Fulgur Wood carry live cores. Break three out. Storm\'s coming. Count the gaps.'], gesture: 'check_sky' },
        ]),
      ],
    },
    {
      id: 'cores', title: 'Charged Cores',
      journal: 'Count between the flash and the crack. Under three, lie flat.',
      onStart: [
        { do: 'cue', id: 'storm_start' },
        { do: 'weather', kind: 'lightning', intensity: 0.8 },
        { do: 'music', state: 'storm' },
        { do: 'spawn', enemy: 'golem', count: 3, x: 118, z: 188, r: 18, level: 9, tag: 'ms06_golems', near: 90, aggro: false },
        { do: 'spawn', enemy: 'glassling', count: 4, x: 112, z: 176, r: 14, level: 9, tag: 'ms06_golems', near: 90, aggro: false },
      ],
      drops: [{ from: ['golem'], item: 'fulgurite_core', chance: 1, max: 3 }],
      objectives: [
        { type: 'kill', target: 'golem', count: 3, text: 'Break Fulgurite Golems', area: { poi: 'fulgur_forest', r: 90 } },
        { type: 'collect', item: 'fulgurite_core', count: 3, text: 'Take their charged cores', marker: { poi: 'fulgur_forest' } },
      ],
    },
    {
      id: 'rig', title: 'Live Glass',
      journal: 'Three cores, still crackling. Jun knows where they go.',
      objectives: [
        talk('jun', [
          { s: 'jun', t: ['Three. Still warm. Don\'t lick them.'], gesture: 'count_strikes' },
          { s: 'jun', t: ['Something else. We cut this out of the salt two springs back. Onnoway says it is a key.'], gesture: 'give_voice_key' },
          ['Spire has three conductors round its foot. Give each a core, set the key, then ground a branch you can get away from.'],
        ]),
      ],
      onComplete: [{ do: 'give', item: 'voice_key_glass', once: true }],
    },
    {
      id: 'conductors', title: 'The Conductors',
      journal: 'Glasslings have come out of the salt to sit on the warm conductors.',
      onStart: [
        { do: 'spawn', enemy: 'glassling', count: 6, x: SPIRE.glass.x, z: SPIRE.glass.z, r: 16, level: 10, tag: 'ms06_spire', near: 80 },
      ],
      objectives: [
        interact('glass_conductor_1', 'Set a core in the west conductor', SPIRE.glass.x - 9, SPIRE.glass.z - 5),
        interact('glass_conductor_2', 'Set a core in the east conductor', SPIRE.glass.x + 9, SPIRE.glass.z - 5),
        interact('glass_conductor_3', 'Set a core in the south conductor', SPIRE.glass.x, SPIRE.glass.z + 10),
      ],
      onComplete: [{ do: 'take', item: 'fulgurite_core', count: 3 }],
    },
    {
      id: 'strike', title: 'The Third Voice', setPiece: true,
      journal: 'The lightning comes to the Glass Spire like a pilgrim. Set the key, then take hold of one conductor’s ground lever. The bright path shows where the charge will travel.',
      objectives: [
        interact('spire_glass', 'Set the Voice-Key in the Glass Spire', SPIRE.glass.x, SPIRE.glass.z),
        { type: 'flag', flag: 'glass_grounded', text: 'Ground a conductor and watch the charge cross the Flats' },
      ],
      onComplete: [
        { do: 'take', item: 'voice_key_glass' },
        { do: 'spire', id: 'spire_glass' },
        { do: 'weather', kind: 'wind', intensity: 0.3 },
        { do: 'music', state: 'explore' },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------------------------
// VII. The Hollow Banner
// ---------------------------------------------------------------------------------------------

const ch7: QuestDef = {
  id: 'main_07_hollow_banner', kind: 'main', chapter: 7, level: 11, region: 'redwall',
  title: 'The Hollow Banner',
  summary: 'The High Spire stands on the Pulpit, in Redwall, and the Hollow Banner holds the only gate up.',
  next: 'main_08_undercroft',
  rewards: { gold: mainChapterGold(7), items: ['garb_bannerbreaker', 'whip_singergut', 'bow_banner'] },
  extras: [
    { type: 'kill', target: 'deadeye_vane', count: 1, optional: true, text: 'Silence Deadeye Vane', bonus: { xp: optionalXp(12), gold: 80 } },
    {
      type: 'kill', target: ['raider', 'marksman', 'rider'], count: 8, area: { poi: 'kestrel_hold', r: 62 }, optional: true,
      text: 'Break Kestrel Hold', bonus: { xp: optionalXp(12), gold: 80 },
    },
  ],
  steps: [
    {
      id: 'kesh', title: 'The Deserter',
      journal: 'A man who cut the hole out of his own flag is hiding near the Narrows.',
      objectives: [
        talk('kesh', [
          { s: 'kesh', t: ['Stop there. Hands where I can see them.', '...You\'re not Banner.'], gesture: 'check_hands' },
          { s: 'kesh', t: ['Kesh. I was, once. I cut the hole out of my own flag and walked.'], gesture: 'fold_banner' },
          { s: 'kesh', t: ['The High Spire is on the Pulpit. Rusk holds the only gate up, and the key is on his belt.'], gesture: 'check_banner_rim' },
          ['He rides the Red Gate. Get him off that camel and he\'s a man with a long stick.'],
          { s: 'kesh', t: ['And take this. Their Voice-Key. I stole it on the way out. It\'s why they want me dead.'], gesture: 'give_voice_key' },
        ]),
      ],
      onComplete: [{ do: 'give', item: 'voice_key_high', once: true }, { do: 'flag', flag: 'redwall_open' }],
    },
    {
      id: 'rusk', title: 'The Red Gate',
      journal: 'Captain Rusk holds the Red Gate on camelback. A good whip-arm turns cavalry into infantry.',
      objectives: [
        {
          type: 'flag', optional: true, flag: 'rusk_unseated',
          text: 'Whip Captain Rusk off his camel', bonus: { xp: optionalXp(12) },
        },
        { type: 'kill', target: 'captain_rusk', count: 1, text: 'Defeat Captain Rusk' },
      ],
      onComplete: [
        { do: 'flag', flag: 'rusk_defeated' },
        { do: 'give', item: 'pulpit_key', once: true },
        { do: 'toast', text: 'Pulpit Key taken from Rusk\'s belt.', kind: 'loot' },
      ],
    },
    {
      id: 'gate', title: 'The Pulpit Gate',
      journal: 'A gate at the Pulpit\'s foot, and the Banner\'s climbing stages pinned to the rock above it.',
      objectives: [interact('pulpit_gate', 'Unlock the Pulpit gate', PULPIT_GATE.x, PULPIT_GATE.z)],
      onComplete: [{ do: 'take', item: 'pulpit_key' }, { do: 'cue', id: 'pulpit_gate_open' }],
    },
    {
      id: 'climb', title: 'Up the Pulpit',
      journal: 'Four throws of the whip, stage to stage, and a long drop under every one.',
      onStart: [
        { do: 'spawn', enemy: 'marksman', count: 2, x: 150, z: -46, r: 10, y: PULPIT_TOP, level: 11, tag: 'ms07_pulpit', near: 70 },
        { do: 'spawn', enemy: 'raider', count: 2, x: 136, z: -58, r: 8, y: PULPIT_TOP, level: 11, tag: 'ms07_pulpit', near: 70 },
      ],
      objectives: [{ type: 'reach', at: { x: SPIRE.high.x, z: SPIRE.high.z, r: 18 }, minY: onTop('mesa_pulpit'), text: 'Climb to the top of the Pulpit' }],
    },
    {
      id: 'light', title: 'The Fourth Voice', setPiece: true,
      journal: 'The last socket. Every Voice will be singing for the first time in a generation. Once it lights, the Banner windlass can lower you to the road.',
      objectives: [interact('spire_redwall', 'Set the Voice-Key in the High Spire', SPIRE.high.x, SPIRE.high.z, PULPIT_TOP)],
      onComplete: [
        { do: 'take', item: 'voice_key_high' },
        { do: 'spire', id: 'spire_redwall' },
        { do: 'cue', id: 'four_voices' },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------------------------
// VIII. The Undercroft
// ---------------------------------------------------------------------------------------------

const chime = (room: number, voice: string, text: string, at: { x: number; y: number; z: number }, dx: number): Objective =>
  interact(`uc_chime_${room}_${voice}`, text, at.x + dx, at.z, at.y);

const ch8: QuestDef = {
  id: 'main_08_undercroft', kind: 'main', chapter: 8, level: 12, region: 'road',
  title: 'The Undercroft',
  summary: 'Four Voices sang together, and the ground answered. Under the Sink there is a stair nobody has ever seen.',
  next: 'main_09_mountain_walks',
  rewards: { gold: mainChapterGold(8), items: ['scimitar_shamshir'] },
  steps: [
    {
      id: 'tremor', title: 'The Ground Gives',
      journal: 'The four spires sang together. Far to the south-east, the Sink fell in.',
      onStart: [
        { do: 'cue', id: 'sink_opens' },
        { do: 'flag', flag: 'sink_open' },
        { do: 'weather', kind: 'wind', intensity: 0.6 },
      ],
      objectives: [
        talk('onnoway', [
          ['Every instrument in the archive rang at once. Then the floor sang back. Then the Sink fell in.'],
          ['There is a stair under the sand at the Sink. A stair. Eleven years at that wall and it never said stair.'],
          ['They should. They are not. Hask lost two camels at the trough this morning.', 'Something is wrong with the chord.'],
          ['Go down. Read whatever is on the walls. Read it slowly.'],
        ]),
      ],
    },
    {
      id: 'sink', title: 'The Sink',
      journal: 'A pit where the sand drains away into the dark.',
      objectives: [{ type: 'reach', at: { poi: 'the_sink', r: 22 }, text: 'Go to the Sink' }],
    },
    {
      id: 'descend', title: 'Into the Undercroft', setPiece: true,
      journal: 'The stair goes down further than the dunes go up.',
      objectives: [{ type: 'reach', at: { x: 64, y: -38, z: 106, r: 30 }, maxY: -26, text: 'Descend the stair' }],
      onComplete: [{ do: 'banner', title: 'The Undercroft', sub: 'Under the dunes, still on duty', kind: 'area' }, { do: 'music', state: 'dungeon' }],
    },
    {
      id: 'hall', title: 'Hall of Wardens', setPiece: true,
      journal: 'Stone sentinels line the hall. Some of them turn their heads.',
      onStart: [{ do: 'spawn', enemy: 'warden', count: 3, ...UC_ROOMS.hall, r: 8, level: 11, tag: 'uc_hall' }],
      objectives: [{ type: 'kill', target: 'warden', count: 3, area: UNDERCROFT, text: 'Defeat the Vault Wardens', marker: UC_ROOMS.hall }],
    },
    {
      id: 'chord1', title: 'The First Chord', setPiece: true, ordered: true, wrongCue: 'uc_wrong_note',
      journal: 'Four chimes, one for each Voice. The door will not move. Strike them in the order you woke the spires.',
      objectives: [
        chime(1, 'erg', 'Strike the Erg chime', UC_ROOMS.hall, -6),
        chime(1, 'marrow', 'Strike the Marrow chime', UC_ROOMS.hall, -2),
        chime(1, 'glass', 'Strike the Glass chime', UC_ROOMS.hall, 2),
        chime(1, 'high', 'Strike the High chime', UC_ROOMS.hall, 6),
      ],
      onComplete: [{ do: 'cue', id: 'uc_door', arg: '1' }],
    },
    {
      id: 'stair', title: 'The Echoing Stair', setPiece: true,
      journal: 'Sounds that kept going after their sources stopped. They do not like company.',
      onStart: [
        { do: 'spawn', enemy: 'echo', count: 3, ...UC_ROOMS.stair, r: 8, level: 12, tag: 'uc_stair' },
        { do: 'spawn', enemy: 'echo_discord', count: 1, ...UC_ROOMS.stair, r: 4, level: 12, tag: 'uc_stair', rank: 'rare' },
      ],
      objectives: [{ type: 'kill', target: 'echo', count: 4, area: UNDERCROFT, text: 'Silence the Echoes', marker: UC_ROOMS.stair }],
    },
    {
      id: 'chord2', title: 'The Second Chord', setPiece: true, ordered: true, wrongCue: 'uc_wrong_note',
      journal: 'A carving over the door: the Voices descending a stair, the highest first.',
      objectives: [
        chime(2, 'high', 'Strike the High chime', UC_ROOMS.stair, -6),
        chime(2, 'glass', 'Strike the Glass chime', UC_ROOMS.stair, -2),
        chime(2, 'marrow', 'Strike the Marrow chime', UC_ROOMS.stair, 2),
        chime(2, 'erg', 'Strike the Erg chime', UC_ROOMS.stair, 6),
      ],
      onComplete: [{ do: 'cue', id: 'uc_door', arg: '2' }],
    },
    {
      id: 'loft', title: 'The Choir Loft', setPiece: true,
      journal: 'A gallery of stone singers. The gold guard turns slowly. Slip behind the leaves or wait for them to fold.',
      onStart: LOFT_GUARDS.map(guard => ({ do: 'spawn' as const, ...guard, tag: 'uc_loft' })),
      objectives: [{ type: 'kill', target: ['warden', 'echo'], count: 5, area: UNDERCROFT, text: 'Clear the Choir Loft', marker: UC_ROOMS.loft }],
    },
    {
      id: 'chord3', title: 'Five Sockets', setPiece: true, ordered: true, wrongCue: 'uc_wrong_note',
      journal: 'Five chimes here, not four. The fifth socket is empty, worn smooth by hands.',
      objectives: [
        chime(3, 'erg', 'Strike the Erg chime', UC_ROOMS.loft, -8),
        chime(3, 'marrow', 'Strike the Marrow chime', UC_ROOMS.loft, -4),
        chime(3, 'glass', 'Strike the Glass chime', UC_ROOMS.loft, 0),
        chime(3, 'high', 'Strike the High chime', UC_ROOMS.loft, 4),
        chime(3, 'fifth', 'Strike the empty fifth socket', UC_ROOMS.loft, 8),
      ],
      onComplete: [{ do: 'cue', id: 'uc_fifth_silence' }, { do: 'cue', id: 'uc_door', arg: '3' }],
    },
    {
      id: 'cantor', title: 'The Cantor', setPiece: true,
      journal: 'The Undercroft\'s conductor. Four arms, and it fights in time.',
      onStart: [{ do: 'cue', id: 'cantor_awakens' }, { do: 'music', state: 'boss' }],
      objectives: [{ type: 'kill', target: 'cantor', count: 1, text: 'Defeat the Cantor', marker: UC_ROOMS.cantor }],
      onComplete: [{ do: 'cue', id: 'cantor_falls' }, { do: 'music', state: 'dungeon' }],
    },
    {
      id: 'mural', title: 'The Great Mural', setPiece: true,
      journal: 'Behind the Cantor\'s dais, a wall painted floor to ceiling. Onnoway said to read slowly.',
      objectives: [interact('uc_mural', 'Read the Great Mural', UC_ROOMS.cantor.x, UC_ROOMS.cantor.z + 8, UC_ROOMS.cantor.y)],
      onComplete: [
        { do: 'cue', id: 'great_mural' },
        { do: 'flag', flag: 'truth_known' },
        { do: 'toast', text: 'The spires were never for the Singers.', kind: 'warn' },
      ],
    },
    {
      id: 'heart', title: 'The Signal Heart', setPiece: true,
      journal: 'The Fifth Voice was never a spire. It sits in a cradle under the mural, cracked, and still warm.',
      objectives: [interact('uc_signal_heart', 'Take the Signal Heart', UC_ROOMS.cantor.x, UC_ROOMS.cantor.z + 4, UC_ROOMS.cantor.y)],
      onComplete: [
        { do: 'give', item: 'signal_heart', once: true },
        { do: 'cue', id: 'heart_taken' },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------------------------
// IX. The Mountain Walks
// ---------------------------------------------------------------------------------------------

const ch9: QuestDef = {
  id: 'main_09_mountain_walks', kind: 'main', chapter: 9, level: 13, region: 'sleeper',
  title: 'The Mountain Walks',
  summary: 'Four Voices without the Fifth is the wrong chord. It does not soothe. It wakes.',
  next: 'main_10_long_signal',
  rewards: { gold: mainChapterGold(9), items: ['whip_thundercrack'] },
  steps: [
    {
      id: 'climb_out', title: 'Out of the Dark', setPiece: true,
      journal: 'The Undercroft is shaking itself apart. Take the keeper’s supply rope to the surface.',
      onStart: [{ do: 'cue', id: 'undercroft_quake' }, { do: 'flag', flag: 'lastwater_evacuating' }],
      objectives: [{ type: 'flag', flag: 'undercroft_escaped_with_heart', text: 'Climb out of the Sink' }],
      onComplete: [
        { do: 'cue', id: 'sleeper_wakes' },
        { do: 'flag', flag: 'sleeper_awake' },
        { do: 'music', state: 'boss_wake' },
        { do: 'weather', kind: 'storm', intensity: 0.5 },
        { do: 'mood', mood: 'dread' },
      ],
    },
    {
      id: 'it_walks', title: 'The Mountain Walks', setPiece: true,
      journal: 'The Sleeper stands up. It was never a mountain.',
      objectives: [{ type: 'wait', seconds: 10, text: 'Watch the Sleeper rise' }],
      onComplete: [{ do: 'banner', title: 'Uzur-Tor', sub: 'the Mountain That Walks', kind: 'boss' }],
    },
    {
      id: 'call', title: 'Call the Singer', setPiece: true,
      journal: 'It is walking toward Lastwater. Find open sand away from the Sink’s stone rim and hold Interact to plant the Caller. Give the Singer room to surface beside you.',
      objectives: [
        { type: 'flag', flag: 'singer_finale_called', text: 'Plant the Caller in open sand' },
        { type: 'ride', mount: 'singer', text: 'Climb onto the Singer' },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------------------------
// X. The Long Signal
// ---------------------------------------------------------------------------------------------

const toVictory = { event: 'boss:defeated' as const, to: 'victory' };

const ch10: QuestDef = {
  id: 'main_10_long_signal', kind: 'main', chapter: 10, level: 14, region: 'zone',
  title: 'The Long Signal',
  summary: 'Uzur-Tor walks on Lastwater. Break its stride, break its chest, climb it, and give it the Fifth Voice.',
  rewards: {
    gold: mainChapterGold(10),
    items: ['scimitar_longsignal'],
    flags: { game_complete: true },
    text: 'The Long Signal hums the fifth voice when drawn.',
  },
  steps: [
    {
      id: 'legs', title: 'Break Its Stride', setPiece: true,
      journal: 'Signal cores glow in its knees. Cut them from the Singer\'s back, or shoot them from a distance.',
      onStart: [
        { do: 'cue', id: 'boss_start' },
        { do: 'flag', flag: 'boss_active' },
        { do: 'music', state: 'boss' },
      ],
      objectives: [
        { type: 'event', on: { event: 'boss:core', match: { id: { prefix: 'leg' }, broken: true } }, count: 4, text: 'Break the cores in its legs' },
      ],
      jumps: [{ event: 'boss:phase', match: { phase: { gte: 2 } }, to: 'chest' }, toVictory],
    },
    {
      id: 'chest', title: 'The Heart of the Hill', setPiece: true,
      journal: 'It is limping now, and angry. Two more cores burn in its chest.',
      onStart: [{ do: 'music', state: 'boss_final' }],
      objectives: [
        { type: 'event', on: { event: 'boss:core', match: { id: { prefix: 'chest' }, broken: true } }, count: 2, text: 'Break the cores in its chest' },
      ],
      jumps: [{ event: 'boss:phase', match: { phase: { gte: 3 } }, to: 'crown' }, toVictory],
    },
    {
      id: 'crown', title: 'It Kneels', setPiece: true,
      journal: 'It has gone down on its broken knees. Whip-climb its back to the core in its crown.',
      objectives: [{ type: 'interact', id: 'sleeper_crown', text: 'Climb it and drive the Signal Heart into its crown' }],
      jumps: [toVictory],
      onComplete: [{ do: 'take', item: 'signal_heart' }, { do: 'cue', id: 'heart_driven' }],
    },
    {
      id: 'fall', title: 'The Fifth Voice', setPiece: true,
      journal: 'The Heart is singing inside it. Hold on.',
      objectives: [{ type: 'event', on: { event: 'boss:defeated' }, text: 'Hold on' }],
    },
    {
      id: 'victory', title: 'The Long Signal', setPiece: true,
      journal: 'Five Voices, in tune, for the first time in a generation. The mountain lies down.',
      onStart: [
        { do: 'take', item: 'signal_heart' },
        { do: 'flag', flag: 'boss_active', value: false },
        { do: 'flag', flag: 'sleeper_defeated' },
        { do: 'music', state: 'victory' },
        { do: 'weather', kind: 'clear', intensity: 0 },
        { do: 'mood', mood: 'dawn' },
      ],
      objectives: [{ type: 'wait', seconds: 8, text: 'Listen' }],
    },
    {
      id: 'epilogue', title: 'Lastwater',
      journal: 'The well is still sweet. People will want to see you.',
      onStart: [{ do: 'flag', flag: 'lastwater_evacuating', value: false }, { do: 'cue', id: 'epilogue' }],
      objectives: [
        talk('rahe', [
          ['You\'re alive. I had your name half-written in the count. I\'ll scratch it out.'],
          ['Lastwater is standing. The well is sweet. That is the whole job, in the end.'],
          ['Stay as long as you like. Leave when you like. The roads are yours.'],
        ]),
        talk('onnoway', [
          ['Eleven years on one wall, and I had it backwards the whole time.'],
          ['Five Voices, and none of them for the Singers. For the mountain. The Singers were singing along.'],
          { s: 'onnoway', t: ['I will start again. A new wall. You will come and tell me what I have got wrong.'], gesture: 'show_stones' },
        ]),
        talk('imra', [
          ['Heard the mountain lay down. Heard you were riding the thing that put it there.'],
          ['Caravans are loading at the south gate. First string out in a generation with nothing hunting it.'],
        ], { choices: [
          { text: 'Take Old Salt’s lead rope.', tag: 'quest', when: { flag: 'caravans_return' }, pages: [['Old Salt. No, give it to her. There you go.', 'Ride with us sometime. We could use someone who doesn’t fall off.']], effects: [{ do: 'cue', id: 'epilogue_old_salt' }] },
          { text: 'Take the other end of the rope.', tag: 'quest', when: { noFlag: 'caravans_return' }, pages: [['Hask lent me this one. Still waiting on Old Salt.', 'Ride with us sometime. We could use someone who doesn’t fall off.']], effects: [{ do: 'cue', id: 'epilogue_borrowed_camel' }] },
        ] }),
      ],
    },
  ],
};

export const MAIN_QUEST: QuestDef[] = [ch1, ch2, ch3, ch4, ch5, ch6, ch7, ch8, ch9, ch10];

// Quests: the main chain, side quests, the lodge hunting board and timed happenings.
// Dialogue `who` is a speaker's short display name (see NPC_SHORT) or 'You'.
// Kill objectives: `enemy` may name EnemyDef ids or EliteDef ids (an elite kill matches its elite id).
// Camp `requires` strings point at steps here as "questId:stepId".
import type { DialogueLine, HappeningDef, Objective, QuestDef, QuestStep, ZoneId } from '../../../cuts/types.ts';

type L = [string, string];
const lines = (ls: L[]): DialogueLine[] => ls.map(([who, text]) => ({ who, text }));
const talk = (npc: string, text: string, ls: L[]): Objective => ({ kind: 'talk', npc, text, lines: lines(ls) });
const kill = (enemy: string | string[], count: number, text: string, opt: { zone?: ZoneId; camp?: string } = {}): Objective =>
  ({ kind: 'kill', enemy, count, text, ...opt });
const reach = (loc: string, text: string, radius = 14): Objective => ({ kind: 'reach', loc, radius, text });
const use = (target: string, text: string, count?: number): Objective => (count ? { kind: 'interact', target, count, text } : { kind: 'interact', target, text });
const collect = (item: string, count: number, text: string): Objective => ({ kind: 'collect', item, count, text });
const ride = (r: string, text: string): Objective => ({ kind: 'ride', ride: r, text });
const boss = (b: string, text: string): Objective => ({ kind: 'boss', boss: b, text });
const defend = (loc: string, waves: [string, number, number][], text: string): Objective =>
  ({ kind: 'defend', loc, text, waves: waves.map(([enemy, count, level]) => ({ enemy, count, level })) });
function step(id: string, title: string, objectives: Objective[], opt: { marker?: string; huntMarkers?: string[]; onStart?: L[]; onDone?: L[] } = {}): QuestStep {
  const s: QuestStep = { id, title, objectives };
  if (opt.marker) s.marker = opt.marker;
  if (opt.huntMarkers) s.huntMarkers = opt.huntMarkers;
  if (opt.onStart) s.onStart = lines(opt.onStart);
  if (opt.onDone) s.onDone = lines(opt.onDone);
  return s;
}

// ================================================================================================
// MAIN QUEST: "The Hollowing" — nine chapters from the lodge to the crown.
// ================================================================================================
const MAIN: QuestDef[] = [
  {
    id: 'mq1_tracks', name: 'Amber in the Tracks', kind: 'main', giver: 'warden', level: 1, zone: 'stillwater',
    summary: 'Something is wrong with the wolves around Stillwater. Warden Holt wants a ranger\'s eyes on it.',
    steps: [
      step('arrive', 'Hollow Lodge', [reach('lodge', 'Follow the south track to Hollow Lodge', 16)], {
        marker: 'lodge', onStart: [['You', 'Smoke over the trees. That\'ll be the lodge.']],
      }),
      step('warden', 'The Warden', [talk('warden', 'Speak with Warden Maren Holt', [
        ['Maren', 'You\'re the ranger the Wardens sent? Good. You\'ve come to a forest that\'s going wrong.'],
        ['Maren', 'Wolves down at Stillwater with bark on their backs and light in their eyes.'],
        ['Maren', 'They don\'t run from fire anymore. They don\'t run from anything.'],
        ['You', 'Hollowed, then. I\'d heard the word on the road and hoped it was a story.'],
        ['Maren', 'Go down past the dock to the west reeds. Look, then shoot. In that order, if you can.'],
      ])], { marker: 'lodge' }),
      // the first fight at about 15 m: the step ends that far from the first pack (c_sw_reeds), out of
      // the lodge's safe ground, where the old dock stop let a hunter snipe specks at 40 m
      step('pond', 'Stillwater', [reach('reed_pack', 'Go down past the dock to the west reeds', 15)], { marker: 'reed_pack' }),
      step('wolves', 'Hollowed', [kill('sw_wolf', 4, 'Hunt the wolves · Aim for the amber seams', { zone: 'stillwater' })], {
        marker: 'reed_pack', huntMarkers: ['reed_pack', 'reed_pack', 'amber_reeds', 'amber_reeds'], onDone: [['You', 'They came apart into light. Not blood. Light.']],
      }),
      step('root', 'The Root', [use('amber_root', 'Cut a sample of the glowing root on the north shore')], {
        marker: 'pond_n', onDone: [['You', 'Root as thick as my arm, running north. Toward the Heartpine.']],
      }),
      step('report', 'Report', [talk('warden', 'Bring the root sample to Maren', [
        ['Maren', 'Amber. Running through the root like sap through a cut.'],
        ['Maren', 'It\'s coming from the Heartpine. It has to be. Nothing else in this forest is that old.'],
        ['Maren', 'Take this revolver. The Lodge rifle\'s a fine thing until there are six of them.'],
      ])], { marker: 'lodge' }),
    ],
    reward: { xp: 160, coins: 25, items: ['w_revolver', 'k_amber_sample', 'tonic', 'tonic'], unlock: ['revolver'] },
  },
  {
    id: 'mq2_tanner', name: 'The Tanner\'s Trail', kind: 'main', giver: 'warden', level: 2, zone: 'stillwater',
    requires: ['mq1_tracks'],
    summary: 'Willem the tanner has not come in from his camp. Aldo is worried, and Aldo is never worried.',
    steps: [
      step('board', 'The Huntmaster', [talk('huntmaster', 'Speak with Aldo at the hunting board', [
        ['Aldo', 'Maren says you shoot straight. Good, because I need a favour, not a notice.'],
        ['Aldo', 'Willem Tarr hasn\'t brought hides in for four days. Willem\'s never late. Never.'],
        ['Aldo', 'His camp\'s south-east. Take the trail past the birches.'],
      ])], { marker: 'lodge' }),
      step('camp', 'Tanner\'s Camp', [reach('camp1', 'Find Tanner\'s Camp', 18)], {
        marker: 'camp1', onDone: [['You', 'Racks knocked flat. Tusk marks in the mud. And no Willem.']],
      }),
      // three: the camp holds three, so the hunter is not left waiting for a respawn or sent across the woods
      // for a fourth (the walking bot spent 2:15 on this step; docs/REVIEW-R3-INTERIM.md, W9)
      step('boars', 'Bristle and Bark', [kill('sw_boar', 3, 'Drive off the bristle boars wrecking the camp', { zone: 'stillwater' })], { marker: 'tanner_brake' }),
      step('trail', 'A Limping Trail', [use('tanner_trail', 'Follow Willem\'s trail: blood-free, but limping', 3)], {
        marker: 'blind', onDone: [['You', 'The trail ends at the hunters\' blind. Something big has been circling it.']],
      }),
      step('stag', 'The Stag at the Blind', [kill('sw_stag', 1, 'Hunt the stag or crouch by the scent lure')], {
        marker: 'blind', onDone: [['Willem', 'Is it gone? Truly? I\'ll walk back on my own. Pride, you understand.']],
      }),
      step('willem', 'Willem', [talk('tanner', 'Check on Willem back at his camp', [
        ['Willem', 'Three days in that blind with a stag pacing round it like a sentry.'],
        ['Willem', 'Its antlers were dripping amber. Dripping. I\'ve skinned a thousand deer and never seen that.'],
        ['Willem', 'Tell Maren the hides aren\'t the problem. The whole forest is turning.'],
      ])], { marker: 'camp1' }),
      step('report', 'The Warden\'s Rifle', [talk('warden', 'Report to Maren at the lodge', [
        ['Maren', 'Wolves, boars, now the deer. It\'s climbing up the food chain.'],
        ['Maren', 'This was my rifle when I was your age. Lever it smooth and it won\'t let you down.'],
        ['Maren', 'And Willem sent this: his father\'s ash bow. Silent, and it hits hardest where the amber shows.'],
        ['Maren', 'Get some rest. I have a feeling tomorrow will be loud.'],
      ])], { marker: 'lodge' }),
    ],
    // the hand-in that brings a hunter to level 3: the bow is won here (a new hunter starts with the Lodge Rifle)
    reward: { xp: 520, coins: 50, items: ['w_bow', 'w_lever', 'tonic_resin'], unlock: ['bow', 'lever'] },
  },
  {
    id: 'mq3_barrow', name: 'Smoke over Barrow', kind: 'main', giver: 'warden', level: 4, zone: 'ashridge',
    requires: ['mq2_tanner'],
    summary: 'Smoke rises over the west woods. Barrow Sawmill is under attack by the Ashcloak poachers.',
    steps: [
      step('smoke', 'Smoke in the West', [talk('warden', 'Speak with Maren', [
        ['Maren', 'See that smoke? That\'s Barrow Sawmill. Hamish wouldn\'t burn his own slash on a dry day.'],
        ['Maren', 'Grey cloaks were seen on the west road last week. Ashcloaks. Poachers with ledgers.'],
        ['Maren', 'Go. I\'ll send whoever can hold a rifle after you.'],
      ])], { marker: 'lodge' }),
      step('road', 'The West Road', [reach('sawmill', 'Hurry west to Barrow Sawmill', 22)], { marker: 'sawmill' }),
      step('defend', 'Hold the Mill', [defend('sawmill', [['ar_hound', 3, 4], ['ar_gunner', 2, 4], ['ar_skirm', 3, 4], ['ar_gunner', 3, 5]],
        'Defend Barrow Sawmill from the Ashcloak raid')], {
        marker: 'sawmill', onStart: [['Hamish', 'Ranger! They\'re at the log deck! Keep them off the blade house!']],
      }),
      step('sawyer', 'Hamish Barrow', [talk('sawyer', 'Speak with Hamish', [
        ['Hamish', 'They didn\'t want the mill. They wanted the logs. The ones with amber in the grain.'],
        ['Hamish', 'I wouldn\'t sell. So they tried to take them and burn the rest.'],
        ['Hamish', 'Their camp\'s up the ridge. If you go, go quiet. They keep hounds.'],
      ])], { marker: 'sawmill' }),
      step('camp', 'Ashcloak Camp', [reach('poachers', 'Find the Ashcloak camp on the ridge', 22)], { marker: 'poachers' }),
      step('clear', 'Grey Cloaks', [kill(['ar_gunner', 'ar_skirm'], 6, 'Break the camp or sound the field horn', { zone: 'ashridge' })], { marker: 'poachers' }),
      step('ledger', 'The Ledger', [use('ashcloak_ledger', 'Search the command tent for their ledger')], {
        marker: 'poachers', onDone: [['You', 'Amber by the pound. Buyers down the west road. And a name: Garrick Vane.']],
      }),
      step('back', 'What the Ledger Says', [talk('sawyer', 'Bring the ledger to Hamish', [
        ['Hamish', 'Vane. Signs every page like he\'s proud of it.'],
        ['Hamish', 'Says here he\'s holed up in Cinder Lookout. The old fire tower on the crag.'],
        ['Hamish', 'And this: "Brakken seal, traded for amber." He\'s been dealing with the dwarves, or robbing them.'],
        ['Hamish', 'Take my service pistol. My grandfather carried it on the night shift. Bring it back dirty.'],
      ])], { marker: 'sawmill' }),
    ],
    reward: { xp: 1000, coins: 120, items: ['w_pistol', 'tonic_resin', 'tonic_resin'], unlock: ['pistol'] },
  },
  {
    id: 'mq4_lookout', name: 'Cinder Lookout', kind: 'main', giver: 'warden', level: 5, zone: 'ashridge',
    requires: ['mq3_barrow'],
    summary: 'Garrick Vane holds the old fire lookout on the high crag. Climb it, landing by landing.',
    steps: [
      step('warden', 'The Plan', [talk('warden', 'Tell Maren what the ledger says', [
        ['Maren', 'Cinder Lookout. Burned in \'41. We never rebuilt the top landings.'],
        ['Maren', 'He\'ll have men on every one. Take it slow. Use the stairs as cover.'],
        ['Maren', 'And ranger, if he has a dwarven seal, I want it. Somebody under us is missing it.'],
      ])], { marker: 'lodge' }),
      step('cragfoot', 'The Crag', [reach('cragfoot', 'Reach the foot of the crag', 22)], { marker: 'cragfoot' }),
      step('climb', 'The Spiral Trail', [reach('lookout_l1', 'Climb the crag trail to the lookout', 12)], {
        marker: 'lookout_l1', onStart: [['You', 'Hundred-foot drop on one side, poachers on the other. Lovely.']],
      }),
      step('l1', 'First Landing', [kill(['ar_gunner', 'ar_hound'], 4, 'Clear the first landing', { camp: 'c_ar_look1' })], { marker: 'lookout_l1' }),
      step('l2', 'Second Landing', [kill(['ar_gunner', 'ar_skirm'], 4, 'Clear the landing or drop the powder lift', { camp: 'c_ar_look2' })], { marker: 'lookout_l2' }),
      step('l3', 'Third Landing', [kill(['ar_gunner', 'ar_skirm', 'ar_hound'], 5, 'Clear the third landing', { camp: 'c_ar_look3' })], {
        marker: 'lookout_l3', onDone: [['You', 'One more stair. I can hear him pacing up there.']],
      }),
      step('chief', 'Garrick Vane', [boss('bs_chief', 'Defeat Garrick Vane at the top of the lookout')], { marker: 'lookout_top' }),
      step('seal', 'The Strongbox', [use('vane_strongbox', 'Open Vane\'s strongbox')], {
        marker: 'lookout_top', onDone: [['You', 'A black iron disc, carved with dwarf runes. And his crossbow. He won\'t need it.']],
      }),
      step('report', 'Down from the Crag', [talk('warden', 'Bring the seal to Maren', [
        ['Maren', 'That\'s the gate seal of Brakkenhold. The dwarves have been locked out of their own front door.'],
        ['Maren', 'Or locked in. Either way, the gate is by Mossfall, north-east.'],
        ['Maren', 'Whatever is hollowing the forest, the dwarves are closer to the roots than we are. Ask them.'],
      ])], { marker: 'lodge' }),
    ],
    reward: { xp: 700, coins: 200, items: ['w_crossbow', 'k_gate_seal'], unlock: ['crossbow'] },
  },
  {
    id: 'mq5_seal', name: 'The Brakkenhold Seal', kind: 'main', giver: 'warden', level: 7, zone: 'brakkenhold',
    requires: ['mq4_lookout'],
    summary: 'Return the stolen seal to the Brakkenhold Gate and find out what the dwarves know.',
    steps: [
      step('gate', 'The Gate', [reach('gate', 'Find the Brakkenhold Gate near Mossfall', 18)], { marker: 'gate' }),
      step('seal', 'Set the Seal', [use('gate_lock', 'Set the seal in the great gate')], {
        marker: 'gate', onDone: [['You', 'The whole cliff shudders. Somewhere far below, a bell answers.']],
      }),
      step('gatehall', 'The Gate Hall', [kill('bk_crawler', 5, 'Clear the crawlers or open the steam sluice', { camp: 'c_bk_gatehall' })], { marker: 'gatehall' }),
      step('thane', 'The Thane', [talk('thane', 'Speak with Thane Halvra in the market hall', [
        ['Halvra', 'Our seal. In a surface-walker\'s hand. I don\'t know whether to thank you or search you.'],
        ['Halvra', 'Thank you, then. We\'ve been cut off for a month. The crawlers came up from Glimmerdeep.'],
        ['Halvra', 'And the forge has gone cold. Its fire burns amber now. Pretty, useless, wrong.'],
        ['Halvra', 'A Warden surveyor came down before the gate shut. She went to Glimmerdeep and didn\'t come back.'],
      ])], { marker: 'market' }),
      step('carts', 'The Cart-Master', [talk('cartmaster', 'Find Nim at the cart station', [
        ['Nim', 'Glimmerdeep line? It\'s open. Mostly. The brakes are a matter of opinion.'],
        ['Nim', 'Hop in. Keep your hat on. Shoot anything with more than four legs.'],
      ])], { marker: 'cartstation' }),
      step('ride', 'The Glimmerdeep Line', [ride('cart_glimmer', 'Ride the mine cart down to Glimmerdeep')], { marker: 'cartstation' }),
      step('glimmer', 'Glimmerdeep', [kill(['bk_crawler', 'bk_bat'], 8, 'Shatter the two prisms or hunt the swarm', { zone: 'brakkenhold' })], {
        marker: 'shard_gallery', onStart: [['You', 'Crystal everywhere, lit from inside. It would be beautiful if it weren\'t crawling.']],
      }),
      step('nest', 'The Crawl Nest', [reach('crawlnest', 'Follow the scrape marks to the crawl nest', 16)], { marker: 'crawlnest' }),
      step('cache', 'The Surveyor', [use('surveyor_cache', 'Search the nest for the surveyor\'s cache')], {
        marker: 'crawlnest', onDone: [['You', 'Her pack, her notes, her carbine. No sign of her. Her last page says: "the engine".']],
      }),
      step('thane2', 'The Engine', [talk('thane', 'Bring the surveyor\'s notes to Halvra', [
        ['Halvra', '"The engine." She found the old songs, then. The undermasters\' pump under the deep mine.'],
        ['Halvra', 'Sealed before my grandmother\'s grandmother was born. Nobody goes down there.'],
        ['Halvra', 'Keep her rifle. She\'d want it used. Then go and see Dorrik about my forge.'],
      ])], { marker: 'market' }),
    ],
    reward: { xp: 1800, coins: 300, items: ['w_ar15', 'tonic_stonebrew', 'tonic_stonebrew'], unlock: ['ar15'] },
  },
  {
    id: 'mq6_forge', name: 'The Cold Forge', kind: 'main', giver: 'thane', level: 8, zone: 'brakkenhold',
    requires: ['mq5_seal'],
    summary: 'The great forge of Brakkenhold burns amber. Relight it with true fire.',
    steps: [
      step('smith', 'The Forgemaster', [talk('smith', 'Speak with Dorrik at the great forge', [
        ['Dorrik', 'Look at it. Burning gold and giving no heat. Like a painting of a fire.'],
        ['Dorrik', 'The foundry feeds it coal and air. The haulers down there have turned. Amber in their boilers.'],
        ['Dorrik', 'Shut the three amber valves, clear the haulers, and I\'ll pull the bellows.'],
      ])], { marker: 'forge' }),
      step('foundry', 'The Foundry', [reach('foundry', 'Go down to the foundry', 18)], { marker: 'foundry' }),
      step('automata', 'Rogue Haulers', [kill(['bk_auto', 'bk_turret'], 5, 'Break the haulers or bleed the return main', { zone: 'brakkenhold' })], { marker: 'foundry' }),
      step('valves', 'Amber Valves', [use('foundry_valve', 'Close the amber feed valves', 3)], { marker: 'foundry' }),
      step('relight', 'The Bellows', [use('forge_bellows', 'Pull the great bellows chain')], {
        marker: 'forge', onDone: [['Dorrik', 'There! Red fire! Real fire! Now hold the door, everything down here felt that.']],
      }),
      step('hold', 'Hold the Forge', [defend('forge', [['bk_crawler', 6, 9], ['bk_bat', 4, 9], ['bk_auto', 3, 9]], 'Hold the forge while it comes up to heat')], { marker: 'forge' }),
      step('forged', 'Thunderbore', [talk('smith', 'Return to Dorrik', [
        ['Dorrik', 'First thing forged in true fire in a month. I made it for you while you were busy.'],
        ['Dorrik', 'Thunderbore. Hold the trigger, let the pressure build, let go. Mind your shoulder.'],
        ['Dorrik', 'And don\'t name it anything silly. It already has a name.'],
      ])], { marker: 'forge' }),
      step('thane', 'The Token', [talk('thane', 'Speak with the thane', [
        ['Halvra', 'The forge is singing. I\'d forgotten what that sounds like.'],
        ['Halvra', 'Your surveyor was right. The engine wakes. But the leak is in the tree, and the tree is the elves\'.'],
        ['Halvra', 'Forty years ago an elf gave me this leaf. "If you ever need us, show it to the lift." Take it.'],
        ['Halvra', 'The Whisper Lift stands at the foot of the tallest firs. Go up. Ask them what they\'ve been hiding.'],
      ])], { marker: 'market' }),
    ],
    reward: { xp: 3000, coins: 400, items: ['w_thunderbore', 'k_lift_token'], unlock: ['thunderbore'] },
  },
  {
    id: 'mq7_silverbough', name: 'Above the Boughs', kind: 'main', giver: 'thane', level: 10, zone: 'silverbough',
    requires: ['mq6_forge'],
    summary: 'Ride the Whisper Lift to Silverbough and ask the elves what is happening to the Heartpine.',
    steps: [
      step('liftbase', 'The Whisper Lift', [reach('liftbase', 'Find the Whisper Lift at the foot of the giant firs', 16)], { marker: 'liftbase' }),
      step('call', 'The Tender', [talk('lifttender', 'Show the Whisper Token to the lift-tender', [
        ['Lisse', 'A token. From the ground. From a dwarf, by the scratches on it.'],
        ['Lisse', 'Then the old promise holds. Stand on the leaf and do not lean over the edge.'],
        ['Lisse', 'The ride is long. Look out, not down.'],
      ])], { marker: 'liftbase' }),
      step('ascent', 'Ascent', [ride('whisper_lift', 'Ride the Whisper Lift up into the canopy')], { marker: 'liftbase' }),
      step('speaker', 'Silverbough', [talk('speaker', 'Meet the Speaker of the Boughs in the plaza', [
        ['Ilenne', 'A ranger, in Silverbough. The last one who climbed this high was a story my mother told.'],
        ['Ilenne', 'You come about the amber. Yes. We know. We have known for a season and done nothing.'],
        ['Ilenne', 'The Heartpine has a guardian. We call him the King of the crown. He has not walked in months.'],
        ['Ilenne', 'Our gloomwings are sick and our sentinels turn on us. Help us, and we will tell you everything.'],
      ])], { marker: 'plaza' }),
      step('aerie', 'The Aerie', [kill('sb_gloom', 6, 'Clear the aerie or crouch at the hush chimes', { zone: 'silverbough' })], { marker: 'aerie' }),
      step('moonwell', 'The Moonwell', [use('moonwell_basin', 'Look into the moonwell')], {
        marker: 'moonwell', onDone: [['You', 'The water shows the tree from inside: rings of light, and at the root, something pumping.']],
      }),
      step('archive', 'The Archive', [talk('archivist', 'Tell Caelith what the moonwell showed', [
        ['Caelith', 'Something pumping at the root. Then the dwarven songs and ours tell the same story.'],
        ['Caelith', 'Long ago, undermasters sank an engine onto the taproot to drink its mana. We sang it to sleep.'],
        ['Caelith', 'The leak woke it. Now it drinks, the tree bleeds amber, and the King sickens.'],
        ['Caelith', 'The old planting song says one thing heals a hollowed heart: a heart-seed, carried home.'],
      ])], { marker: 'archive' }),
      step('wardpost', 'The Wardpost', [kill(['sb_sentinel', 'sb_wisp'], 8, 'Shoot the four ward knots or clear the guards', { zone: 'silverbough' })], {
        marker: 'ward_east', onStart: [['Sorrel', 'Ground-walker! Good timing. Shoot the knots, not the bark!']],
      }),
      step('sorrel', 'Sorrel', [talk('sorrel', 'Speak with Sorrel', [
        ['Sorrel', 'You fight like a hunter. No wasted {shots}. I like that.'],
        ['Sorrel', 'The crown gate has been shut since the King went quiet. Only the Speaker can open the way.'],
      ])], { marker: 'wardpost' }),
      step('speaker2', 'Starstring', [talk('speaker', 'Return to the Speaker', [
        ['Ilenne', 'The heart-seeds were kept with the first engine-song, below the deepest dwarven halls.'],
        ['Ilenne', 'You will go down, past the engine, and bring one back up. Then into the tree, to the crown.'],
        ['Ilenne', 'Take Starstring. Its light is moonwell light. It will remind the King what he is.'],
      ])], { marker: 'plaza' }),
    ],
    reward: { xp: 4800, coins: 600, items: ['w_starstring', 'tonic_moonwell', 'tonic_moonwell'], unlock: ['starstring'] },
  },
  {
    id: 'mq8_seed', name: 'The Heart-Seed', kind: 'main', giver: 'speaker', level: 12, zone: 'hush',
    requires: ['mq7_silverbough'],
    summary: 'Find a heart-seed in the lost deep mine, where the Taproot Engine drinks the Heartpine dry.',
    steps: [
      step('stones', 'The Listening Stones', [reach('stones', 'Go to the Listening Stones', 18)], { marker: 'stones' }),
      step('listen', 'What the Stones Hear', [use('stone_song', 'Lay a hand on the humming stones', 3)], {
        marker: 'stones', onDone: [['You', 'Through the stone: a deep, slow thump. North, then down. Very far down.']],
      }),
      step('greywood', 'The Greywood', [kill(['hu_stalker', 'hu_treant'], 6, 'Cross the Greywood', { zone: 'hush' })], { marker: 'greywood_edge' }),
      step('torvi', 'The Deep-Delver', [talk('delver', 'Find Old Torvi at the deep lift', [
        ['Old Torvi', 'The deep mine? Ha. I went down with forty. I came up with three.'],
        ['Old Torvi', 'Something down there thumps like a heart. The walls sweat amber.'],
        ['Old Torvi', 'Lift still runs. I oil it every week. Habit. Get in, I\'ll work the brake.'],
      ])], { marker: 'deeplift' }),
      step('descend', 'The Deep Lift', [ride('deep_lift', 'Ride the deep lift down into the lost mine')], { marker: 'deeplift' }),
      step('l1', 'The First Gallery', [kill(['hu_deepauto', 'hu_rootcrawler'], 5, 'Fight through the first gallery', { camp: 'c_hu_deep1' })], { marker: 'stope_head' }),
      step('l2', 'The Pump Halls', [kill(['hu_deepauto', 'hu_rootcrawler'], 5, 'Clear the pumps or reverse the regulator', { camp: 'c_hu_deep2' })], {
        marker: 'deep_l2', onDone: [['You', 'The thumping is so loud now my teeth ache with it.']],
      }),
      step('engine', 'The Taproot Engine', [boss('bs_engine', 'Shut down the Taproot Engine')], { marker: 'deep_arena' }),
      step('seed', 'The Heart-Seed', [use('heart_seed', 'Take a heart-seed from the old planting vault')], {
        marker: 'deep_arena', onDone: [['You', 'Warm as a sleeping animal. The amber in the walls dims as I lift it.']],
      }),
      step('torvi2', 'Back to the Light', [talk('delver', 'Return to Old Torvi', [
        ['Old Torvi', 'It stopped. The thumping. First time in forty years I can hear myself think.'],
        ['Old Torvi', 'Whatever you\'re carrying, carry it careful. And go finish this.'],
      ])], { marker: 'deeplift' }),
    ],
    reward: { xp: 2500, coins: 800, items: ['k_heart_seed', 'ch_thane_cog', 'tonic_moonwell'] },
  },
  {
    id: 'mq9_king', name: 'The Hollow King', kind: 'main', giver: 'speaker', level: 14, zone: 'hush',
    requires: ['mq8_seed'],
    summary: 'Carry the heart-seed into the Heartpine, climb to the crown and cleanse the Hollow King.',
    steps: [
      step('speaker', 'The Root Door', [talk('speaker', 'Bring the heart-seed to the Speaker', [
        ['Ilenne', 'You carried it up from the dark. I can feel it from here, like sun on a shut eyelid.'],
        ['Ilenne', 'There is a door in the roots that opens for a heart-seed. Go in. Plant it in the heartchamber.'],
        ['Ilenne', 'Then climb. The King waits at the crown. Do not kill him. Bring him back.'],
      ])], { marker: 'plaza' }),
      step('rootdoor', 'The Roots', [reach('rootdoor', 'Find the door in the Heartpine\'s roots', 14)], { marker: 'rootdoor' }),
      step('open', 'Open the Door', [use('rootdoor_seal', 'Hold the heart-seed to the root door')], {
        marker: 'rootdoor', onDone: [['You', 'The roots unknot themselves like slow fingers. Inside, everything glows.']],
      }),
      step('roothall', 'The Root Hall', [kill(['hu_rootcrawler', 'hu_heartwisp'], 4, 'Fight through the root hall', { camp: 'c_hu_roothall' })], { marker: 'roothall' }),
      step('sapway', 'The Sapway', [kill(['hu_rootcrawler', 'hu_heartwisp'], 4, 'Clear the sapway or tune the living root', { camp: 'c_hu_sapway' })], { marker: 'sapway' }),
      step('plant', 'The Heartchamber', [use('heart_cradle', 'Plant the heart-seed in the cradle of the heartchamber')], {
        marker: 'heartchamber', onDone: [['You', 'Light runs up the walls like water running the wrong way. Up. Toward him.']],
      }),
      step('rings', 'The Upper Rings', [kill(['hu_heartwisp', 'hu_rootcrawler', 'hu_treant'], 4, 'Climb through the upper rings', { camp: 'c_hu_upper_rings' })], { marker: 'upper_rings' }),
      step('crown', 'The Crown', [reach('crown', 'Climb out onto the crown of the Heartpine', 20)], {
        marker: 'crown', onDone: [['You', 'The whole forest below, all three of it. And him, waiting.']],
      }),
      step('king', 'The Hollow King', [boss('bs_king', 'Cleanse the Hollow King')], {
        marker: 'crown', onDone: [
          ['You', 'The amber pours out of him in a slow gold rain. He kneels. The antlers are bone again.'],
          ['You', 'He looks at me a long moment. Then he turns, and walks the crown like he always did.'],
        ],
      }),
      step('home', 'Home', [talk('warden', 'Go home to Hollow Lodge', [
        ['Maren', 'The wolves at the pond are just wolves again. Grey and scared of fire. I nearly cried.'],
        ['Maren', 'Dwarves at the market, elves on the lift. My lodge has never been so crowded.'],
        ['Maren', 'There are still old hollowed things out there. Big ones. The forest will need its ranger.'],
        ['Maren', 'Welcome home.'],
      ])], { marker: 'lodge' }),
    ],
    reward: { xp: 5000, coins: 1500, items: ['ch_heart_ring', 'tonic_moonwell', 'tonic_moonwell', 'tonic_moonwell'] },
  },
];

export const MAIN_QUEST_ORDER: string[] = MAIN.map((q) => q.id);

// ================================================================================================
// SIDE QUESTS
// ================================================================================================
const SIDE: QuestDef[] = [
  {
    id: 'sq_wheel', name: 'The Wheel Stands Still', kind: 'side', giver: 'miller', level: 3, zone: 'stillwater',
    summary: 'Roots have jammed the Alder Watermill\'s sluice. Agnes needs the wheel turning.',
    steps: [
      step('agnes', 'Agnes', [talk('miller', 'Speak with Agnes at the watermill', [
        ['Agnes', 'Hear that? Nothing. That\'s my wheel not turning.'],
        ['Agnes', 'Roots came up through the sluice overnight. Glowing ones. And the boars love to eat them.'],
      ])], { marker: 'mill' }),
      step('boars', 'Root-Eaters', [kill('sw_boar', 3, 'Chase the boars off the riverbank', { zone: 'stillwater' })], { marker: 'alder_bank' }),
      step('sluice', 'The Sluice', [use('mill_sluice', 'Cut the roots out of the sluice gates', 3)], { marker: 'mill' }),
      step('wheel', 'The Wheel', [use('mill_wheel', 'Release the wheel brake')], {
        marker: 'mill', onDone: [['Agnes', 'Listen to that. The whole valley sounds right again.']],
      }),
    ],
    reward: { xp: 45, coins: 40, items: ['tonic', 'tonic', 'tonic'] },
  },
  {
    id: 'sq_dam', name: 'Amber in the Dam', kind: 'side', giver: 'ranger', level: 3, zone: 'stillwater',
    summary: 'The beavers have built amber-laced wood into their dam, and the creek below is turning gold.',
    steps: [
      step('ivo', 'Ivo', [talk('ranger', 'Speak with Ivo at the ranger\'s cabin', [
        ['Ivo', 'The beavers have been dragging hollowed wood into their dam. The whole creek is glowing.'],
        ['Ivo', 'Pull the amber logs out. Leave the rest. The beavers were here first.'],
      ])], { marker: 'cabin' }),
      step('logs', 'The Dam', [use('dam_amber', 'Pull the amber-laced logs from the beaver dam', 3)], { marker: 'beaverdam' }),
      step('wolves', 'Drawn to the Light', [kill('sw_wolf', 4, 'Deal with the wolves drawn by the glow', { zone: 'stillwater' })], { marker: 'weir_bank' }),
      step('back', 'Back to Ivo', [talk('ranger', 'Tell Ivo the creek is clear', [
        ['Ivo', 'Good. Running clear by morning, I\'d guess. The beavers will sulk, but they\'ll rebuild.'],
      ])], { marker: 'cabin' }),
    ],
    reward: { xp: 50, coins: 35, items: ['ch_antler_tine'] },
  },
  {
    id: 'sq_jory', name: 'The Empty Blind', kind: 'side', giver: 'huntmaster', level: 4, zone: 'ashridge',
    requires: ['mq2_tanner'],
    summary: 'Aldo\'s nephew Jory went tracking three days ago. His boots were found at the hunters\' blind.',
    steps: [
      step('aldo', 'Aldo', [talk('huntmaster', 'Speak with Aldo', [
        ['Aldo', 'Jory went tracking. Three days ago. Willem found his boots at the blind. Just his boots.'],
        ['Aldo', 'He\'s a fool, but he\'s my sister\'s fool. Find him.'],
      ])], { marker: 'lodge' }),
      step('blind', 'The Blind', [reach('blind', 'Go to the hunters\' blind', 14)], { marker: 'blind' }),
      step('tracks', 'Barefoot Tracks', [use('jory_tracks', 'Follow the barefoot tracks west', 3)], { marker: 'track_w' }),
      step('hounds', 'Hounds on the Trail', [kill('ar_hound', 4, 'Put down the hounds tracking Jory', { zone: 'ashridge' })], { marker: 'hound_hollow' }),
      step('jory', 'Jory', [talk('jory', 'Find Jory at the old bridge', [
        ['Jory', 'Ranger! I wasn\'t lost. I was tracking. Very carefully. Up a tree. For three days.'],
        ['Jory', 'The hounds took my boots, if you must know. Don\'t tell my uncle about the boots.'],
      ])], { marker: 'old_bridge' }),
    ],
    reward: { xp: 115, coins: 60, items: ['ch_wolf_fang', 'tonic_resin'] },
  },
  {
    id: 'sq_canoe', name: 'Down the Alder', kind: 'side', giver: 'miller', level: 4, zone: 'stillwater',
    requires: ['sq_wheel', 'sq_jory'],
    summary: 'Agnes has flour for the old bridge camp and a canoe that wants paddling.',
    steps: [
      step('agnes', 'Flour Run', [talk('miller', 'Speak with Agnes', [
        ['Agnes', 'Wheel\'s turning, so there\'s flour. Jory\'s at the old bridge, starving, I\'d bet.'],
        ['Agnes', 'Take the canoe. The river does the work. You just keep it pointed and dry.'],
      ])], { marker: 'mill' }),
      step('canoe', 'The River', [ride('canoe_run', 'Paddle the canoe down the river to the old bridge')], { marker: 'mill' }),
      step('jory', 'Delivery', [talk('jory', 'Bring the flour to Jory', [
        ['Jory', 'Flour! And it\'s only a little wet. Tell Agnes she\'s my favourite.'],
      ])], { marker: 'old_bridge' }),
    ],
    reward: { xp: 90, coins: 70, items: ['tonic_resin', 'tonic_resin'] },
  },
  {
    id: 'sq_zipline', name: 'The Long Way Down', kind: 'side', giver: 'sawyer', level: 6, zone: 'ashridge',
    requires: ['mq4_lookout'],
    summary: 'The old fire-line from the lookout could get a sawyer down the crag in a minute. If it holds.',
    steps: [
      step('hamish', 'Hamish', [talk('sawyer', 'Speak with Hamish', [
        ['Hamish', 'The fire wardens strung a line off the crag, back when. Down to the sawmill road in a minute.'],
        ['Hamish', 'Re-rig the anchor and test it. If you survive, I\'ll use it.'],
      ])], { marker: 'sawmill' }),
      step('anchor', 'The Anchor', [use('zip_anchor', 'Re-rig the zipline anchor at the top of the lookout')], { marker: 'lookout_top' }),
      step('ride', 'Test Run', [ride('zip_crag', 'Ride the zipline off the crag')], { marker: 'lookout_top' }),
      step('back', 'Still Alive', [talk('sawyer', 'Tell Hamish it holds', [
        ['Hamish', 'You\'re alive! Excellent. I\'ll send the apprentice first anyway.'],
      ])], { marker: 'sawmill' }),
    ],
    reward: { xp: 180, coins: 110, items: ['ch_ash_fletch'] },
  },
  {
    id: 'sq_switches', name: 'Runaway Rails', kind: 'side', giver: 'cartmaster', level: 8, zone: 'brakkenhold',
    requires: ['mq5_seal'],
    summary: 'Nim\'s rail switches have been thrown by rogue haulers. Carts are ending up in the lake.',
    steps: [
      step('nim', 'Nim', [talk('cartmaster', 'Speak with Nim', [
        ['Nim', 'Third cart this week in the Undertarn. The haulers keep throwing my switches.'],
        ['Nim', 'Clear them off, set the switches right. Ride the line after, so I know it\'s true.'],
      ])], { marker: 'cartstation' }),
      step('haulers', 'Haulers', [kill('bk_auto', 3, 'Stop the rogue haulers in the north drift', { zone: 'brakkenhold' })], { marker: 'north_drift' }),
      step('switches', 'Switches', [use('cart_switch', 'Throw the rail switches back', 3)], { marker: 'cartstation' }),
      step('ride', 'Test Run', [ride('cart_glimmer', 'Ride the Glimmerdeep line end to end')], { marker: 'cartstation' }),
      step('back', 'Back to Nim', [talk('cartmaster', 'Report to Nim', [
        ['Nim', 'Didn\'t hear a splash. Best news all month.'],
      ])], { marker: 'cartstation' }),
    ],
    reward: { xp: 330, coins: 180, items: ['tonic_stonebrew', 'tonic_stonebrew'] },
  },
  {
    id: 'sq_lanterns', name: 'Lanterns of the Undertarn', kind: 'side', giver: 'smith', level: 9, zone: 'brakkenhold',
    requires: ['mq6_forge'],
    summary: 'The lake lanterns that guide boats across the Undertarn have gone dark.',
    steps: [
      step('dorrik', 'Dorrik', [talk('smith', 'Speak with Dorrik', [
        ['Dorrik', 'Forge is hot, so I can make lantern-coals again. Somebody has to carry them out to the lake.'],
        ['Dorrik', 'Bats knocked the old ones out. Mind them. They\'re grumpy when it\'s bright.'],
      ])], { marker: 'forge' }),
      step('lanterns', 'Lake Lanterns', [use('tarn_lantern', 'Relight the lanterns around the Undertarn', 4)], { marker: 'undertarn' }),
      step('bats', 'Grumpy Bats', [kill('bk_bat', 6, 'Drive off the bats around the lake', { zone: 'brakkenhold' })], { marker: 'undertarn' }),
      step('back', 'Lit', [talk('smith', 'Return to Dorrik', [
        ['Dorrik', 'Saw the glow from the forge door. The boatmen will drink to you tonight.'],
      ])], { marker: 'forge' }),
    ],
    reward: { xp: 390, coins: 220, items: ['ch_glimmerstone'] },
  },
  {
    id: 'sq_songleaf', name: 'The Unsung Leaves', kind: 'side', giver: 'archivist', level: 11, zone: 'silverbough',
    requires: ['mq7_silverbough'],
    summary: 'Caelith needs wisp embers to re-sing the archive\'s faded songleaves.',
    steps: [
      step('caelith', 'Caelith', [talk('archivist', 'Speak with Caelith', [
        ['Caelith', 'The archive\'s oldest leaves are fading. A wisp\'s ember holds the old songs a while longer.'],
        ['Caelith', 'Bring me five. I know what it costs them. They were lost long before you found them.'],
      ])], { marker: 'archive' }),
      step('embers', 'Embers', [collect('m_wisp_ember', 5, 'Gather wisp embers')], { marker: 'moonwell' }),
      step('loom', 'The Loom', [use('archive_loom', 'Set the embers in the song-loom')], { marker: 'archive' }),
      step('back', 'Sung', [talk('archivist', 'Speak with Caelith', [
        ['Caelith', 'Hear that? A planting song. Nobody has heard it in four hundred years.'],
      ])], { marker: 'archive' }),
    ],
    reward: { xp: 510, coins: 280, items: ['ch_moonleaf'] },
  },
  {
    id: 'sq_aerie', name: 'Fledglings', kind: 'side', giver: 'sorrel', level: 11, zone: 'silverbough',
    requires: ['mq7_silverbough'],
    summary: 'Unhollowed gloomwing fledglings are trapped in the aerie nests.',
    steps: [
      step('sorrel', 'Sorrel', [talk('sorrel', 'Speak with Sorrel', [
        ['Sorrel', 'Some of the aerie\'s young haven\'t turned. Yet. Their parents won\'t let anyone near.'],
        ['Sorrel', 'Clear the sick ones and move the fledglings to the clean nests on the high ledge.'],
      ])], { marker: 'wardpost' }),
      step('clear', 'The Sick Ones', [kill('sb_gloom', 5, 'Drive off the hollowed gloomwings', { zone: 'silverbough' })], { marker: 'aerie' }),
      step('nests', 'The Nests', [use('aerie_nest', 'Carry the fledglings to the clean nests', 3)], { marker: 'aerie' }),
      step('back', 'Safe', [talk('sorrel', 'Return to Sorrel', [
        ['Sorrel', 'They\'ll fly by midsummer. And they\'ll remember who carried them. Owls do.'],
      ])], { marker: 'wardpost' }),
    ],
    reward: { xp: 540, coins: 300, items: ['tonic_moonwell', 'tonic_moonwell', 'tonic_moonwell'] },
  },
  {
    id: 'sq_stones', name: 'What the Stones Hear', kind: 'side', giver: 'ranger', level: 13, zone: 'hush',
    requires: ['mq7_silverbough'],
    summary: 'Ivo has always heard humming from the Listening Stones. Lately it has turned into words.',
    steps: [
      step('ivo', 'Ivo', [talk('ranger', 'Speak with Ivo', [
        ['Ivo', 'The Stones are talking. Not humming. Talking. Names. Old ones.'],
        ['Ivo', 'Three of them are louder than the rest. Find out what they\'re saying.'],
      ])], { marker: 'cabin' }),
      step('stones', 'The Loud Stones', [use('listening_stone', 'Listen at the three loud stones', 3)], { marker: 'stones' }),
      step('stalkers', 'Silent Hunters', [kill('hu_stalker', 5, 'Deal with the stalkers drawn by the voices', { zone: 'hush' })], { marker: 'greywood_edge' }),
      step('back', 'The Names', [talk('ranger', 'Tell Ivo what you heard', [
        ['Ivo', 'Rangers. The names of rangers. Every one who ever walked this forest.'],
        ['Ivo', 'Did it say yours? No. Good. That means you\'re not done.'],
      ])], { marker: 'cabin' }),
    ],
    reward: { xp: 720, coins: 380, items: ['ch_greybark_rune'] },
  },
  {
    id: 'sq_lastshift', name: 'The Last Shift', kind: 'side', giver: 'delver', level: 13, zone: 'hush',
    requires: ['mq8_seed'],
    summary: 'Old Torvi wants the brass tags of the thirty-seven miners who never came up.',
    steps: [
      step('torvi', 'Old Torvi', [talk('delver', 'Speak with Old Torvi', [
        ['Old Torvi', 'Thirty-seven. Each wore a brass tag with a name. Their families want something to bury.'],
        ['Old Torvi', 'Tags will be in the galleries and the pump halls. Bring back what you can.'],
      ])], { marker: 'deeplift' }),
      step('tags', 'Brass Tags', [use('shift_tag', 'Recover miners\' tags in the deep galleries', 5)], { marker: 'deep_l1' }),
      step('back', 'Home', [talk('delver', 'Return the tags to Torvi', [
        ['Old Torvi', 'Brannoc. Hild. Little Edda. I\'ll read them all at the forge tonight. Thank you.'],
      ])], { marker: 'deeplift' }),
    ],
    reward: { xp: 780, coins: 420, items: ['tonic_moonwell', 'tonic_moonwell'] },
  },
];

// ================================================================================================
// HUNTING BOARD (lodge) — given by the huntmaster.
// ================================================================================================
function hunt(id: string, name: string, level: number, zone: QuestDef['zone'], summary: string, target: string | string[], count: number,
  text: string, marker: string, xp: number, coins: number, items: string[] = [], repeatable = true, requires?: string[]): QuestDef {
  const q: QuestDef = {
    id, name, kind: 'hunt', giver: 'huntmaster', level, zone, summary, repeatable,
    steps: [
      step('hunt', name, [kill(target, count, text, { zone })], { marker }),
      step('claim', 'Claim the Bounty', [talk('huntmaster', 'Collect the bounty from Aldo', [['Aldo', 'Clean work. Here\'s your bounty. Board will have more tomorrow.']])], { marker: 'lodge' }),
    ],
    reward: { xp, coins, items },
  };
  if (requires) q.requires = requires;
  return q;
}

const HUNTS: QuestDef[] = [
  hunt('hb_wolves', 'Thin the Pack', 2, 'stillwater', 'Hollowed wolves are circling the lodge at night. Thin them out.', 'sw_wolf', 8, 'Hunt hollowed wolves', 'wolfden', 35, 30),
  hunt('hb_boars', 'Bristle Season', 2, 'stillwater', 'The boars are tearing up every root in the south woods.', 'sw_boar', 6, 'Hunt bristle boars', 'boarwallow', 40, 30),
  hunt('hb_whitemuzzle', 'Old Whitemuzzle', 3, 'stillwater', 'The old alpha of the wolfden has turned. Somebody should do it properly.', 'el_whitemuzzle', 1, 'Hunt Old Whitemuzzle', 'wolfden', 80, 80, ['ch_wolf_fang']),
  hunt('hb_cartbreaker', 'The Cartbreaker', 3, 'stillwater', 'A boar the size of an ore cart. Bring a big gun, or a lot of small ones.', 'el_cartbreaker', 1, 'Hunt the Cartbreaker', 'boarwallow', 80, 80, ['ch_bristle_knot']),
  hunt('hb_ashcloaks', 'Ashcloak Bounty', 5, 'ashridge', 'The lodge pays for every Ashcloak sent running off the ridge.', ['ar_gunner', 'ar_skirm'], 10, 'Defeat Ashcloak poachers', 'poachers', 145, 90, [], true, ['mq3_barrow']),
  hunt('hb_sootpaw', 'Sootpaw', 6, 'ashridge', 'The ember-bear of the bear cave is raiding the sawmill road.', 'el_sootpaw', 1, 'Hunt Sootpaw', 'bearcave', 210, 150, ['ch_ember_coin']),
  hunt('hb_crawlers', 'Down the Hole', 8, 'brakkenhold', 'The dwarves pay the lodge for crawler work. The lodge pays you.', 'bk_crawler', 15, 'Clear cave crawlers', 'crawlnest', 300, 200, [], true, ['mq5_seal']),
  hunt('hb_duskmantle', 'The Silent Wing', 11, 'silverbough', 'The elves have posted a notice on our board. A first. They want Duskmantle brought down.', 'el_duskmantle', 1, 'Hunt Duskmantle', 'aerie', 570, 320, [], true, ['mq7_silverbough']),
  hunt('hb_greybark', 'Old Greybark', 14, 'hush', 'An ancient treant is walking toward the Heartpine and flattening everything in its path.', 'el_greybark', 1, 'Hunt Old Greybark', 'greybark_walk', 960, 500, []),
  hunt('hb_amber_hart', 'The Amber Hart', 15, 'hush', 'The white stag of Elk Meadow, antlers of solid amber. The hunt of a lifetime.', 'el_amber_hart', 1, 'Hunt the Amber Hart', 'hart_glade', 1200, 800, [], true, ['mq9_king']),
];

export const HUNT_BOARD: string[] = HUNTS.map((q) => q.id);

// ================================================================================================
// HAPPENINGS — timed open-world events. Each is backed by a 'happening' QuestDef.
// ================================================================================================
function happeningQuest(id: string, name: string, level: number, zone: QuestDef['zone'], summary: string, obj: Objective, marker: string, xp: number, coins: number): QuestDef {
  return { id, name, kind: 'happening', level, zone, summary, repeatable: true, steps: [step('event', name, [obj], { marker })], reward: { xp, coins } };
}

const HAPPENING_QUESTS: QuestDef[] = [
  happeningQuest('hq_mill_shutters','Bar the Mill',3,'stillwater','Something is coming along the millrace.',
    use('mill_shutters','Bar the three millrace shutters before the pack arrives',3),'mill',190,38),
  happeningQuest('hq_road_cart','The Wounded Carter',2,'stillwater','Walk beside the wounded carter until he reaches the South Track.',
    use('road_cart','Escort the cart from the lodge trail to the South Track'),'lodge',160,32),
  // lane F: the first happening, on the way from Hollow Lodge to the first hunt (src/game/life/herald.ts)
  happeningQuest('hq_first_howl', 'Wolves at the Reed Turn', 1, 'stillwater', 'A hollowed pack has come up from the reeds onto the lodge road.',
    defend('reed_turn', [['sw_wolf', 2, 1], ['sw_wolf', 3, 1]], 'Hold the reed turn with the lodge\'s hunters'), 'reed_turn', 25, 20),
  happeningQuest('hq_dock_howl', 'Howl over Stillwater', 2, 'stillwater', 'A hollowed pack is closing on the dock.',
    defend('dock', [['sw_wolf', 3, 2], ['sw_wolf', 4, 2], ['sw_wolf', 4, 3]], 'Hold the dock against the pack'), 'dock', 40, 30),
  happeningQuest('hq_tanner_raid', 'Tanner\'s Camp Raid', 3, 'stillwater', 'Boars and wolves are tearing through the drying racks.',
    defend('camp1', [['sw_boar', 3, 3], ['sw_wolf', 4, 3], ['sw_boar', 3, 3]], 'Defend Tanner\'s Camp'), 'camp1', 60, 40),
  happeningQuest('hq_sawmill_raid', 'Ashcloak Raid', 5, 'ashridge', 'The Ashcloaks are back at Barrow Sawmill.',
    defend('sawmill', [['ar_hound', 3, 5], ['ar_skirm', 3, 5], ['ar_gunner', 4, 5]], 'Drive the Ashcloaks from the sawmill'), 'sawmill', 155, 90),
  happeningQuest('hq_bear_surge', 'Bears on the Ridge', 6, 'ashridge', 'Hollowed bears are pouring down from the crag.',
    kill('ar_bear', 4, 'Turn back the bears at the crag foot', { zone: 'ashridge' }), 'crag_scree', 195, 110),
  happeningQuest('hq_glimmer_swarm', 'The Glimmer Swarm', 8, 'brakkenhold', 'The crawlers are swarming up out of the crystal.',
    kill('bk_crawler', 18, 'Break the swarm in Glimmerdeep', { zone: 'brakkenhold' }), 'glimmer_drift', 330, 200),
  happeningQuest('hq_cart_siege', 'Cart Station Siege', 9, 'brakkenhold', 'Rogue haulers are marching on Nim\'s cart station.',
    defend('cartstation', [['bk_auto', 2, 9], ['bk_crawler', 6, 9], ['bk_auto', 3, 9]], 'Hold the cart station'), 'cartstation', 420, 240),
  happeningQuest('hq_wisp_bloom', 'Wisp Bloom', 11, 'silverbough', 'Amber is boiling up through the moonwell, and the wisps are gathering.',
    defend('moonwell', [['sb_wisp', 3, 11], ['sb_sentinel', 2, 11], ['sb_wisp', 4, 12]], 'Guard the moonwell'), 'moonwell', 600, 340),
  happeningQuest('hq_greywood_stirs', 'The Greywood Stirs', 13, 'hush', 'The old trees are walking. Stalkers run ahead of them.',
    kill(['hu_treant', 'hu_stalker'], 10, 'Stop the Greywood\'s march', { zone: 'hush' }), 'greywood_n', 900, 500),
];

export const HAPPENINGS: HappeningDef[] = [
  { id: 'hp_first_howl', name: 'Wolves at the Reed Turn', zone: 'stillwater', loc: 'reed_turn', radius: 25, minLevel: 1, duration: 150, cooldown: 900, quest: 'hq_first_howl', announce: 'The pack is on the road at the reed turn. The lodge\'s hunters are coming.', scripted: true },
  { id: 'hp_dock_howl', name: 'Howl over Stillwater', zone: 'stillwater', loc: 'dock', radius: 30, minLevel: 2, duration: 150, cooldown: 600, quest: 'hq_dock_howl', announce: 'Howling on the pond! A hollowed pack is closing on the dock.' },
  { id: 'hp_tanner_raid', name: 'Tanner\'s Camp Raid', zone: 'stillwater', loc: 'camp1', radius: 30, minLevel: 3, duration: 180, cooldown: 700, quest: 'hq_tanner_raid', announce: 'Willem is shouting for help. Tanner\'s Camp is overrun!' },
  { id: 'hp_sawmill_raid', name: 'Ashcloak Raid', zone: 'ashridge', loc: 'sawmill', radius: 35, minLevel: 5, duration: 210, cooldown: 780, quest: 'hq_sawmill_raid', announce: 'Smoke at Barrow! The Ashcloaks are raiding the sawmill again.' },
  { id: 'hp_bear_surge', name: 'Bears on the Ridge', zone: 'ashridge', loc: 'cragfoot', radius: 40, minLevel: 6, duration: 180, cooldown: 780, quest: 'hq_bear_surge', announce: 'The crag bears are coming down. Turn them back before they reach the road.' },
  { id: 'hp_glimmer_swarm', name: 'The Glimmer Swarm', zone: 'brakkenhold', loc: 'glimmer', radius: 40, minLevel: 8, duration: 180, cooldown: 840, quest: 'hq_glimmer_swarm', announce: 'Bells in the deep! A crawler swarm is boiling up through Glimmerdeep.' },
  { id: 'hp_cart_siege', name: 'Cart Station Siege', zone: 'brakkenhold', loc: 'cartstation', radius: 32, minLevel: 9, duration: 210, cooldown: 840, quest: 'hq_cart_siege', announce: 'Rogue haulers are marching on the cart station. Nim needs every gun.' },
  { id: 'hp_wisp_bloom', name: 'Wisp Bloom', zone: 'silverbough', loc: 'moonwell', radius: 32, minLevel: 11, duration: 210, cooldown: 900, quest: 'hq_wisp_bloom', announce: 'The moonwell is boiling with amber. Guard it from the gathering wisps!' },
  { id:'hp_mill_shutters',name:'Bar the Mill',zone:'stillwater',loc:'mill',radius:38,minLevel:3,duration:75,cooldown:660,quest:'hq_mill_shutters',announce:'Three shutters along the millrace. Bar them before the pack gets here.' },
  { id:'hp_road_cart',name:'The Wounded Carter',zone:'stillwater',loc:'lodge',radius:48,minLevel:2,duration:125,cooldown:660,quest:'hq_road_cart',announce:'A wounded carter needs company from the lodge to the South Track.' },
  { id: 'hp_greywood_stirs', name: 'The Greywood Stirs', zone: 'hush', loc: 'greywood_n', radius: 45, minLevel: 13, duration: 240, cooldown: 900, quest: 'hq_greywood_stirs', announce: 'The Greywood is walking. Stop the old trees before they reach the Heartpine.' },
];

// ================================================================================================
export const QUESTS: Record<string, QuestDef> = Object.fromEntries(
  [...MAIN, ...SIDE, ...HUNTS, ...HAPPENING_QUESTS].map((q) => [q.id, q]),
);

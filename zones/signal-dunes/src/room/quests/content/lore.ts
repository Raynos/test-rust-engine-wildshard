// Lore text: the Echo Tablets (which tell the true history, slowly), loading-screen tips, area
// entry subtitles and extra place blurbs. The tablets are read in any order, but they are
// numbered and placed so a player following the main quest meets them roughly in sequence.

export interface Tablet {
  n: number;
  title: string;
  text: string;
}

/** The old builders called themselves the Hymnwrights. The Singers they call "deep-swimmers". */
export const TABLETS: Tablet[] = [
  {
    n: 1, title: 'The Quiet Crossing',
    text: 'We dug the well where the four roads cross, because here the ground is quiet. We built low, and spoke lower. '
      + 'The Hymnwrights taught us: raise nothing tall in sight of the hill.',
  },
  {
    n: 2, title: 'Five Were Cast',
    text: 'Five Voices were cast in the deep forge, each tuned to a note the deep-swimmers sing. '
      + 'Four were raised on high places, where the wind could carry them. The fifth was carried down, and the stair sealed behind it.',
  },
  {
    n: 3, title: 'Older Than Us',
    text: 'Do not fear the deep-swimmers. They sang before we came, all of them, the same long note under the sand. '
      + 'We did not teach them our song. We learned ours from theirs.',
  },
  {
    n: 4, title: 'Kin at the Hearth',
    text: 'The First Voice stands in the dune sea, where the swimmers rise to hear it. '
      + 'They do not come to be calmed. They come to sing with it, as kin come to a hearth on a cold night.',
  },
  {
    n: 5, title: 'The Year of Ash',
    text: 'In the year of ash the swimmers rose together and threw themselves at the north-east. Nine of them died against it. '
      + 'We did not understand what they were fighting until the hill moved.',
  },
  {
    n: 6, title: 'The Eldest',
    text: 'This one was the eldest. It died with its face to the hill, as they all do. '
      + 'Count the skulls in the grave if you doubt it. Every one of them is looking north-east.',
  },
  {
    n: 7, title: 'Never Four Without Five',
    text: 'Four Voices are a melody. The fifth is the ground it stands on. '
      + 'Raise the four alone and you do not sing it to sleep. You call its name.',
  },
  {
    n: 8, title: 'The Keepers\' Rule',
    text: 'Each season the keepers walk the stair and set the Heart in its cradle. While the Heart sings, the four may sing. '
      + 'If the Heart falls silent, the four fall silent with it. Better silence than the wrong chord.',
  },
  {
    n: 9, title: 'Its Name',
    text: 'In the old tongue it is Uzur-Tor, the Mountain That Walks. Our maps call it the Sleeper, so our children will not be afraid. '
      + 'Let them be afraid. Let them keep the Voices.',
  },
  {
    n: 10, title: 'If It Wakes',
    text: 'If it wakes, do not run. Call the swimmers: they hate it as the shore hates the sea. '
      + 'Ride them to it. Break its legs, break its chest, and climb.',
  },
  {
    n: 11, title: 'The Leaning Stones',
    text: 'We set these stones to lean toward the hill, so we would know if it moved. '
      + 'When the stones stand straight, it has gone somewhere. Pray you never see them stand straight.',
  },
  {
    n: 12, title: 'To Whoever Holds the Heart',
    text: 'The Heart is not a key; it is a voice. Put it where the hill can hear it, in the crown, and let it sing until the hill lies down. '
      + 'We were afraid to. Be braver than us.',
  },
];

export const LOADING_TIPS: string[] = [
  'Every big dune face is a slide. Hold Slide on a slip face and lean into it. Steeper is faster.',
  'Leave a crest at speed while sliding and you launch. Riders dare each other through Threadneedle Arch.',
  'Crack the whip at a lip of rock to pull yourself up. Most cliffs have a way up if you look for the lip.',
  'Crack the whip at a rider and they come off the camel. Cavalry on foot is just infantry.',
  'Drawing a ranged weapon puts you in first person. Holster it to go back to third.',
  'Drink from the waterskin to heal. Dalia Fenn can stitch you a bigger one.',
  'A fin cutting the sand means a Finback. Stand on rock, or keep moving.',
  'Horned Striders paw the sand before they charge. Step aside at the last moment and they overrun.',
  'Dune Rays swoop from the crests. Shoot them as they climb back up, when they are slow.',
  'Fulgurite Golems have a core that still crackles. Break the core, not the glass.',
  'In a lightning storm, count between flash and crack. Under three, the next strike is close.',
  'Rare variants look different and fight with an extra trick. They drop better things.',
  'Named elites hold their ground. The bounty board in Lastwater pays for them.',
  'Vistas reveal the land around them. Climb anything that looks hard to climb.',
  'Signal Shards hum when you are near. Turn your head and listen.',
  'Buried caches leave a ripple in the sand. Dig where the wind cannot explain the shape.',
  'Echo Tablets are written in the old script. Per Onnoway pays for rubbings.',
  'Happenings come and go across the zone. When a banner calls, it is worth the ride.',
  'The Hollow Banner\'s marksmen give themselves away with a glint on the rim.',
  'The mountain on the skyline has been there longer than the maps. It has always been there. Hasn\'t it?',
];

/** Subtitle under the area banner on entry. Keys are biome ids and POI ids. */
export const AREA_SUBTITLES: Record<string, string> = {
  oasis: 'The last well on the crossroads',
  erg: 'Dunes the size of mountains',
  wormgrave: 'Where the Singers came to die',
  glass: 'The sky strikes here daily',
  redwall: 'Hollow Banner country',
  sleeper: 'Scree and silence',
  road: 'The roads still run, for now',
  lastwater: 'Water, shade, and a count of the missing',
  broken_caravan: 'What is left of your caravan',
  first_sight: 'The whole of the Signal Dunes',
  spire_erg: 'The First Voice',
  spire_wormgrave: 'The Second Voice',
  spire_glass: 'The Third Voice',
  spire_redwall: 'The Fourth Voice',
  razor_crest: 'Only one fast way down',
  threadneedle: 'Riders go through the eye',
  dry_sister: 'Free water, if you can find it',
  singers_cradle: 'The sand hums here',
  the_skull: 'The eldest Singer',
  rib_walk: 'Ribs taller than towers',
  kite_roost: 'No stairs',
  the_hull: 'A ship that sailed on sand',
  fulgur_forest: 'Lightning grows trees here',
  mirror_heart: 'After rain, the sky lies down',
  salt_camp: 'Cut between strikes',
  red_gate: 'An arch the size of a cathedral',
  the_narrows: 'Two camels wide',
  kestrel_hold: 'The Banner\'s nest',
  mirror_pool: 'Nobody planted these palms',
  pulpit: 'The High Spire\'s mesa',
  farseer: 'A watch-post on a needle',
  the_sink: 'The sand drains into the dark',
  listeners: 'The stones lean toward the mountain',
  the_sleeper: 'Every map shows it with its eyes shut',
  undercroft: 'Under the dunes, still on duty',
};

/** Blurbs for places the zone file does not describe (map tooltips, vista cards). */
export const EXTRA_BLURBS: Record<string, string> = {
  lastwater_pool: 'The well-pool. The water is sweet, the price is not.',
  pulpit: 'A red mesa with a dead spire on top. The Hollow Banner preaches from it.',
  rib_walk: 'A path between a dead Singer\'s ribs. Bonepickers camp under the arches.',
  salt_camp: 'Felt tents, salt stacks and lightning rods. The saltcutters count between strikes.',
  lastwater_rock: 'A butte behind the well with a watch-post on top. You can see every road from up there.',
  skull_brow: 'The brow of the eldest Singer\'s skull, high above the Wormgrave. Kites do not like visitors.',
  kite_perch: 'The top of the Kite-Mother\'s butte. The wind never stops up here.',
};

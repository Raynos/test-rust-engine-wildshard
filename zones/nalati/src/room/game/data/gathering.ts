// Mending and gathering (order 5.12a). V1's kumis and food stay, drunk from the flask (7.16). Apa Gulzhan sells them
// and makes them: herbs, berries and feathers picked from the saddle with the snatch go into the bag, and when the
// rider next talks to her she takes them and makes draughts of them, so her stock grows with what he brings. The
// camp's mares are milked once a day for kumis.

/** The five kinds gathered from the saddle: the pickup kind, the item it puts in the bag, and what she makes of it. */
export const GATHER: Record<string, { item: string; name: string; makes: string; per: number }> = {
  wormwood: { item: 'herb_wormwood', name: 'wormwood', makes: 'draught', per: 3 },
  thyme: { item: 'herb_thyme', name: 'wild thyme', makes: 'draught', per: 2 },
  buckthorn: { item: 'berry_buckthorn', name: 'sea-buckthorn', makes: 'draught', per: 2 },
  currant: { item: 'berry_currant', name: 'black currant', makes: 'draught', per: 2 },
  feather: { item: 'eagle_feather', name: 'an eagle\'s feather', makes: 'draught', per: 2 },
};

/** The healer who takes them, and the camp's mares: milked once a day, this much kumis. */
export const HEALER = 'healer';
export const MILKING = { kumis: 2, perDay: 1 } as const;

/** Where the herbs and berries grow: along the roads and the meadow, a few metres off the way, in reach of a canter. */
export const GATHER_SPOTS: Record<string, Array<[number, number]>> = {
  wormwood: [[-12, 60], [2, -67], [-40, -4], [110, 2], [-150, -4], [60, 5]],
  thyme: [[-70, 77], [-113, 72], [-150, 92], [-31, 94], [95, -85], [177, -96]],
  buckthorn: [[-8, 150], [8, 180], [-9, -123], [1, -176], [150, 8], [-200, 6]],
  currant: [[118, 40], [127, 95], [-52, -50], [-90, -96], [191, -19], [-100, 8]],
};

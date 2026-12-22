// Where the mounts live. Pure data; the lead's world builder can read the camps to place tents,
// and the pen to place the fence. Coordinates x = east, z = south, metres.

/** Hask's pen, on the east side of the well (the quests put their marker at 20,4). */
export const PEN = {
  x: 23,
  z: 4,
  westGate: { x: 19.4, z: 4 },
  /** Tether slots [x, z, yaw]. Slot 0 is Patience, the player's camel once Hask hands her over. */
  slots: [
    [21, 3, -2.2],
    [25, 7.5, -1.9],
    [25.5, 0, -2.6],
    [28.5, 4, -2.0],
  ] as [number, number, number][],
};

/** Wild herds at the Erg fringes and outside the oasis: centre, wander radius, head count. */
export const CAMEL_HERDS: { id: string; x: number; z: number; r: number; n: number }[] = [
  { id: 'herd_sister', x: -66, z: 84, r: 12, n: 3 },
  { id: 'herd_saltwest', x: -34, z: 130, r: 14, n: 4 },
  { id: 'herd_bone', x: -128, z: 46, r: 14, n: 3 },
  { id: 'herd_well', x: 40, z: 58, r: 12, n: 3 },
];

/**
 * Road camps: where caravans rest between the gates and Lastwater, each with a tethered camel.
 * `road` is the road id the camp sits on; x,z is the camp (a few metres off the road).
 */
export const ROAD_CAMPS: { id: string; name: string; road: 'south' | 'north' | 'west' | 'east'; x: number; z: number; camelYaw: number }[] = [
  { id: 'camp_salt', name: 'Salt Road Camp', road: 'south', x: 31, z: 146, camelYaw: 1.2 },
  { id: 'camp_pilgrim', name: 'Pilgrim Camp', road: 'north', x: -41, z: -118, camelYaw: -1.4 },
  { id: 'camp_bone', name: 'Bone Road Camp', road: 'west', x: -116, z: 30, camelYaw: 0.4 },
  { id: 'camp_red', name: 'Red Road Camp', road: 'east', x: 104, z: 27, camelYaw: 2.8 },
];

/** Other tethered camels (camps that are not on a road). */
export const CAMP_CAMELS: { id: string; x: number; z: number; yaw: number }[] = [
  { id: 'saltcutters', x: 109, z: 122, yaw: 0.8 },
];

/** Imra's lost string (side quest "The Lost String"): interact ids and where they wait. */
export const LOST_CAMELS: { id: string; name: string; x: number; z: number }[] = [
  { id: 'lost_camel_thistle', name: 'Thistle', x: -58, z: 170 },
  { id: 'lost_camel_brine', name: 'Brine', x: -206, z: 70 },
  { id: 'lost_camel_ash', name: 'Ash', x: -104, z: -70 },
  { id: 'lost_camel_salteye', name: 'Salt-Eye', x: 126, z: 104 },
  { id: 'lost_camel_oldsalt', name: 'Old Salt', x: 219, z: -50 },
];

/** A few lines for the drovers who walk with the caravans (shown as toasts when talked to). */
export const DROVER_BARKS: string[] = [
  'Keep to the right of the road. The camels do.',
  'Water at Lastwater, then out again. That is the whole trade.',
  'If the sand starts humming, you walk. You do not run. Running sounds like food.',
  'The lead camel knows the road better than I do. I just hold the rope.',
  'We rest at the camps. Fires out before dark, or the jackals come and sit with you.',
  'Riders on the Red Road last week. Took the salt and left the camels. Strange men.',
  'You want a camel, you talk to Hask. Bring patience. Or Patience, if he likes you.',
  'Six camels, two drovers, one guard who sleeps. Best string on the roads.',
];

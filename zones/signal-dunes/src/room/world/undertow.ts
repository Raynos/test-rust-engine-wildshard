// The measured ride lane skirts the hard windward trail before swinging east.
export const UNDERTOW_MARKS = [
  { x:-174, z:72, r:24 },
  { x:-104, z:150, r:26 },
  { x:-36, z:196, r:26 },
  { x:26, z:170, r:26 },
] as const;

export const UNDERTOW_TURNS = [
  [[-183,94,'Follow the western sand channel']],
  [[-187,130,'Ride around the Razor’s north bank'],[-153,151,'Turn east beyond the Razor'],[-92,166,'Cross into the open Erg']],
  // Aim into the near edge so the trailing saddle can clear the mark
  // before a rider has to steer away from the southern ridge.
  [[-51,186,'Ride across the southern swells'],[-24,182,'Follow the lee of the crest']],
  [[25,163,'Ride toward the salt shore']],
] as const;

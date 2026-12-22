/** Surveyed stations on the south face below the Erg Spire. All heights are
 * above the same local ground used by the terrain collider. */
export const ERG_HAULWAY = {
  foot: { x: -197, z: 222.8 },
  shelf: { id: 'erg_haul_survey', x: -194.5, z: 210.4, lift: 3.1, pop: .45 },
  deck: { x: -184.27, z: 202.10, lift: 3.82, halfSpan: 1.52, halfDepth: 2.38 },
  transfer: { id: 'erg_haul_sling', back: 1.16, lift: .78, pop: .58 },
  // Carry the release across the bank. At z=204.08 a short arc
  // landed on the slip face and returned the courier to the wash.
  crest: { id: 'erg_haul_crown', x: -171.1, z: 203.63, lift: 2.8, pop: 2.15 },
  tally: { id: 'erg_haulers_tally', x: -164.65, z: 201.15 },
  // Each turn is on the open side of the survey rope, away from its spars.
  slide: [{ x: -170.5, z: 203.1 }, { x: -176.6, z: 212.8 }, { x: -186, z: 222.8 }],
} as const;

const { deck, shelf } = ERG_HAULWAY;
export const ERG_HAUL_YAW = Math.atan2(deck.x - shelf.x, deck.z - shelf.z);

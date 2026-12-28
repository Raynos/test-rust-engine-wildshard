// Beats and places the scenes (scenes.ts, data) and their sets (code) share.
// Numbers only: the tests read them in node.

/** The whistle cord in the cab, in the engine's own space: where a hand comes to it at the height of a chin. */
export const CORD = { x: -0.3, y: 3.02, z: -1.62 } as const;

/** 2. Up the wall, seconds from the lever: the lever, the cage from the side, the player's own look, the street (the ride takes 17.2: a test). */
export const LIFT = { side: 3.9, own: 7.8, crest: 15.7, top: 17.9, end: 23.9 } as const;

/** The iron of the cage and, later, the stone beneath the glove. */
export const KNOCK = { call: 2.4, reply: 7.7, hits: [0, 0.95, 1.35, 1.75, 2.7] } as const;

/** 6. Daylight: the lens at the rim, out over the river, round to the portal; the ride is the player's again. */
export const DAYLIGHT = { out: 3, train: 5, end: 8.6 } as const;

/** 8. The empty chain, seconds: the coach, the cab door, the cuff, the drifter, outside; then, after that cut, their call and the canyon's. */
export const EMPTY = { door: 3.0, cuff: 5.8, you: 9.1, out: 11.6, end: 18.0, call: 0.45, echo: 3.1 } as const;

/** 1. Thrown off the train: when each picture comes. */
export const HAND = { you: 2.9, sam: 4.1, bess: 5.5, blow: 7.5, drop: 8.5, black: 10.5 } as const;

/**
 * Down the aisle of the coach, seen three times: nine on one chain (1), the benches empty and the cuffs open (8),
 * full and nobody chained (13). One lens: high in the glass of the end door, and in until its frame has left the
 * picture. Long enough to count to nine.
 */
export const COACH = {
  laid: { in: 'coach', from: [0.08, 2.92, -5.95], look: [-0.03, 2.42, 0.6], to: [0.04, 2.92, -5.5], sway: 0.006 },
  fov: 38,
  tall: 72,
  secs: 4.6,
} as const;

// Sound reads the same clock as the picture. Events also fire on a skip.
export const DEACON = { hemp: 0.38, knot: 1.59, bell: 1.86, counting: 2.64, decay: 4.5 } as const;
export const BESS = { firebox: 0, shovel: 0.83, coal: 1.06, haft: 1.93, recognition: 2.35, maul: 3.34 } as const;
export const HOBB = { rocker: 0.51, cigar: 1.04, fuse: 2.09, hiss: 2.5, greeting: 3.24, cage: 4.5 } as const;
export const SCALES = { valve: 0.47, drain: 0.65, gulp: 3, bail: 3.36, water: 6.44, breath: 7.68, gasp: 8.11, skid: 8.94, still: 9.4, grit: 9.47 } as const;
export const CROWE = { picks: [0.62, 1.45, 2.36], valve: 3, boots: [3.75, 4.55, 5.36], pressure: 5.87, glass: 6.05, chain: 9.44, ratchet: 11 } as const;
export const WAKES = { knocks: [0.08, 1.03, 1.43, 1.83, 2.78], wicks: 3.83, thin: 5.38, seam: 6.32, plates: 7.12, seen: 8.68, glass: 10.82, mine: 13, breath: 14.2 } as const;
export const ABOARD = { throw: 0.58, wheels: 2, brake: 8.2, stop: 10.1, hands: 11, pull: 11.62, rear: 13, dust: 13.9, wait: 14.8, end: 16.4 } as const;
export const RISES = { brakes: 0, swell: 1.2, breach: 2.52, sheets: 3.5, growl: 5.1 } as const;
/** Nothing is heard until `notes`: the whistle. */
export const FALLS = { far: 4.2, notes: 7.4, end: 10.4 } as const;
/** After quest 13: where the drifter comes up on Main Street, down it from over their head, and in among them. */
export const HOMECOMING = { you: { x: 228, z: 110, yaw: Math.PI }, tolls: [0.5, 3.4, 6.3], among: 5.2, end: 9.6 } as const;

// Two things a scene puts hands on, and where they are: the winch in the Mother Lode that Sam works, and the rope of
// the mission's bell. Numbers only (no three.js). The hands are Motion's (chars/acting.ts, sam_winch and deacon_count):
// hands-on.test.ts plays both clips and holds the models to them.

/** The winch goes wherever whoever works it stands, and turns with them: this yaw is the one number to change. */
export const SAM_WINCH = { x: 390, y: 6, z: 425, yaw: Math.atan2(4, -3) };

export const WINCH = {
  /** From the feet of whoever works it: the shaft is this far ahead of them and this high. */
  ahead: 0.434,
  shaft: 1.071,
  /** The bar, off the shaft's middle, and the hands on it: this far either side of the middle of their hold. */
  bar: { y: 0.113, z: 0.018 },
  hand: 0.164,
  /** The middle of their hold is this far out from the middle of the drum. */
  hold: 1.037,
  /** How it stands, turned about the shaft: the bar a little towards whoever works it. */
  rest: -0.37,
} as const;

/** The middle of the winch's stand, on the floor. */
export function winchPlace(at = SAM_WINCH): { x: number; y: number; z: number; yaw: number } {
  const s = Math.sin(at.yaw);
  const c = Math.cos(at.yaw);
  return { x: at.x + WINCH.ahead * s + WINCH.hold * c, y: at.y, z: at.z + WINCH.ahead * c - WINCH.hold * s, yaw: at.yaw };
}

export const BELL_ROPE = {
  /** The hands, over and under the middle of the hold. */
  hand: 0.107,
  /** The middle of the hold over the floor when nobody is pulling. */
  rest: 1.365,
  /** The rope's end, and how far up it is modelled, from there; above that it is a plain line. */
  end: -0.85,
  top: 1.5,
} as const;

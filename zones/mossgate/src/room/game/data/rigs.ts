// Things in the world that move you: rope lifts, bouncy toadstools, rides on
// rails (a barrel down the millrace, a quarry bucket, a reed raft) and swings.
// Whoever builds the geometry registers the rig beside it; the course and
// traversal code (src/game/courses.ts) reads these lists and makes them work.

export type V3 = [x: number, y: number, z: number];

/** A rope you ride from one end to the other. Interact at `a` (and at `b` too when `twoWay`). */
export interface ZipLine {
  id: string;
  a: V3; b: V3;
  /** m/s along the rope */
  speed: number;
  twoWay?: boolean;
  /** prompt text, e.g. "Ride the rope lift" */
  label: string;
}

/** Land on it and it throws you up. `y` is the top of the cap. */
export interface Bouncer { x: number; y: number; z: number; r: number; /** launch speed m/s (8.6 is a normal jump) */ power: number }

/** A ride along a path. Interact at the first point to board; it ends at the last. */
export interface Rail {
  id: string;
  kind: 'barrel' | 'bucket' | 'raft';
  pts: V3[];
  /** m/s */
  speed: number;
  /** how far the rider may steer to either side of the line (m) */
  sway: number;
  label: string;
}

/** A hanging root or rope: jump into it to grab on, swing, jump to let go. */
export interface Swing { id: string; pivot: V3; length: number; /** the swing plane: yaw of the direction it swings along */ yaw: number }

export const ZIPLINES: ZipLine[] = [];
export const BOUNCERS: Bouncer[] = [];
export const RAILS: Rail[] = [];
export const SWINGS: Swing[] = [];

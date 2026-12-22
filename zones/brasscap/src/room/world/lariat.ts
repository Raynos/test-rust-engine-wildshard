// What a lariat can catch that is not alive: Rosa's snubbing posts, and the
// snags a loop can be thrown over to haul up a face (or let yourself down
// one). Pure data, read by the dresser (which plants the snags) and the game.

import type { P3 } from './spline.ts';

/** A post to practise on: the loop drops over its top. */
export interface LariatPost {
  id: string;
  x: number;
  z: number;
  /** Height of the post over the ground. */
  h: number;
}

/** A snag at the lip of a face: rope it from the foot and haul up, or rope down from the top. */
export interface LariatAnchor {
  id: string;
  /** Where the loop catches. */
  hook: P3;
  /** Where the climber ends up, on top. */
  top: P3;
  /** Where they stand to throw, below (and where they land coming down). */
  foot: P3;
}

/** The three posts on the flat below Rosa's Camp (dressed in places/camps.ts). */
export const LARIAT_POSTS: LariatPost[] = [
  { id: 'rosa_1', x: 325.2, z: 305.8, h: 1.7 },
  { id: 'rosa_2', x: 329.6, z: 308.4, h: 1.5 },
  { id: 'rosa_3', x: 322.4, z: 309.6, h: 1.9 },
];

export const LARIAT_ANCHORS: LariatAnchor[] = [
  // the bluff east of Rosa's Camp: twenty metres of red rock, a bench on top with the whole bend under it
  { id: 'rosa_bluff', hook: [358.1, 45.1, 310.6], top: [359.5, 45.0, 310.0], foot: [354.4, 20.6, 311.2] },
];

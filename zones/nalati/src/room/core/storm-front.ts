// The storm seen from far off (Gate 4, B10): where a storm stands and how far it has built, 0 to 1. The weather
// (src/play/skylife.ts) writes it and the sky (src/world/sky.ts) draws a shelf of cloud that way; nothing else
// reads it. With k at 0 no shelf is drawn.

export interface StormFront {
  /** the storm's middle on the ground (m) */
  x: number;
  z: number;
  /** how far it has built: 0 none, 1 a wall of weather */
  k: number;
}

export const stormFront: StormFront = { x: 0, z: 0, k: 0 };

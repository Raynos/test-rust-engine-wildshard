// Pockets between solid things from which nobody gets out on foot: an unseen block fills each, level with what lies round it. Found by chance walks (crates/physics/examples/stroll.rs), and to be looked at again when the solids change.
import type { Box } from './solids.ts';

/** In the room's metres, as the solids: 250 above the zone's. */
export const FILLED: readonly Box[] = [
  { x: 162.55, y: 192.65, z: -.45, hx: .85, hy: .7, hz: 1.1 }, // Red Door: the end of a low wall at the edge of the street
  { x: -236.72, y: 406.05, z: -81.22, hx: 1.7, hy: 6.15, hz: .55, yaw: .843 }, // the west cliff: a slit of 12 m between two houses
  { x: 128.25, y: 276.7, z: -91.1, hx: 1.35, hy: 26.7, hz: 1.8 }, // the foot of the east cliff: a slit between two houses and the rock, up to just under their roofs
];

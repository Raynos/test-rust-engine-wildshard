import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';

/** Ash cedar, dark manganese bands, ember-coloured copper and a rare
 * flash of sea green on the ship's working parts. */
export const tar: Paint = { color: [0x251c31, 0x513140], ao: [0.66, 0.94], grain: true };
export const chestnut: Paint = { color: [0x623238, 0x9c5544], ao: [0.72, 1], grain: true };
export const russet: Paint = { color: [0x813a31, 0xde7040], ao: [0.79, 1], grain: true };
export const iron: Paint = { color: [0x282236, 0x665369], kind: KIND.metal };
export const copper: Paint = { color: [0x8c4b39, 0xe49752], kind: KIND.metal, ao: [0.75, 1] };
export const ash: Paint = { color: [0xc39e7c, 0xffdea4], grain: true };
export const teal: Paint = { color: [0x27505b, 0x408484], grain: true };
export const furnace: Paint = { color: [0xf23c22, 0xffb643], kind: KIND.glow, emissive: 1.44 };
export const sun: Paint = { color: [0xff8728, 0xffe79c], kind: KIND.glow, emissive: 2.47 };
export const ice: Paint = { color: [0x70cae8, 0xe7ffc6], kind: KIND.glow, emissive: 1.051 };

// The clouds' shade on the land, as the trailer has it: a pattern of patches some 240 m wide that takes up to half the sun. It stands still, as the
// trailer's does, and so nearly do the clouds. The ground carries it in its picture's fourth channel, what grows on it in its own colour.
import { map, smooth } from './land.ts';

const part = (v: number): number => v - Math.floor(v);
function hash(x: number, y: number): number {
  let a = part(x * 0.1031), b = part(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d; return part((a + b) * c);
}
function noise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10), u = ease(x - i), v = ease(y - j), p = hash(i, j), q = hash(i + 1, j), r = hash(i, j + 1), s = hash(i + 1, j + 1);
  return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v;
}
/** How much of the sun is left here, 0.5 to 1. The trailer's own pattern, which ends before the zone does: the neighbours have none. */
export function cloudShade(x: number, z: number): number {
  let u = x * 0.0042 + 3.1, v = z * 0.0042 + 1.7, sum = 0, much = 0.5;
  for (let k = 0; k < 5; k++) { sum += much * noise(u, v); [u, v] = [1.616 * u - 1.212 * v + 7.3, 1.212 * u + 1.616 * v + 7.3]; much *= 0.5; }
  return 1 - 0.5 * smooth(0.53, 0.66, sum) * (1 - smooth(215, 247, Math.max(Math.abs(x), Math.abs(z))));
}
/** The same where corn grows, a third weaker: the corn is the brightest thing on the way in. It goes by the place, for the corn and the ground below it alike, so near and far agree. */
export const landShade = (x: number, z: number): number => 1 - (1 - cloudShade(x, z)) * (1 - smooth(0.35, 0.75, map('grows', 0, x, z)) / 3);
/** Half the sun and all of it, as the fourth channel says it. Never 0 or 255: the cook takes the channel of a colour picture for opacity, and those two for edges. */
export const CHANNEL = { half: 120, all: 250 } as const;
export const asChannel = (left: number): number => CHANNEL.half + (CHANNEL.all - CHANNEL.half) * (2 * left - 1);
/** The sun's part of the light on standing grass and through it, red, green and blue. The rest is the sky's, which no cloud here takes away. */
const SUNS = [0.9, 0.83, 0.66] as const;
/** What the shade leaves of the light on what grows here. */
export const grassLight = (x: number, z: number): number[] => { const gone = 1 - landShade(x, z); return SUNS.map((s) => 1 - s * gone); };

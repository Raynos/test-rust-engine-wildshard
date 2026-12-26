// The clouds' shade on the land, as the trailer has it: a pattern of patches some 240 m wide that takes up to half the sun. It stands still, as the
// trailer's does, and so nearly do the clouds. The ground carries it in its picture's fourth channel, what grows on it and what stands in many places in its
// own colour, a house in the fourth number of its points. All of them ask `cloudShade`.
import { BufferAttribute, type BufferGeometry } from 'three';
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
const lightLeft = (left: number): number[] => SUNS.map((s) => 1 - s * (1 - left));
/** What the shade leaves of the light on what grows here. */
export const grassLight = (x: number, z: number): number[] => lightLeft(landShade(x, z));
/** The same, in steps of a 64th, for what stands here in many places: a tree, a sheaf, a sheep. Each copy has one colour, so it can't tell its sunny side from the other. */
export const standLight = (x: number, z: number): number[] => lightLeft(cloudShade(x, z)).map((v) => Math.round(v * 64) / 64);
/** For what stands in one place only: how much of the sun is left goes into the fourth number of each point's colour, and the shader takes it from the sun alone (`shaded` in
 * shaders/index.ts). A wall out of the sun stays as it is. */
export function underClouds(g: BufferGeometry, x = 0, z = 0): void {
  const p = g.getAttribute('position'), c = g.getAttribute('color'); if (!c) return;
  g.setAttribute('color', new BufferAttribute(Float32Array.from({ length: p.count * 4 }, (_, i) => { const k = i >> 2, e = i & 3; return e < 3 ? c.getComponent(k, e) : Math.round(cloudShade(x + p.getX(k), z + p.getZ(k)) * 64) / 64; }), 4));
}

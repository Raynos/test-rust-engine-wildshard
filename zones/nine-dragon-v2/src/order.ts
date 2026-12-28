// Puts what the light's pictures hold in another order: what lies side by side in the city lies in the same tile of the picture. A part of the city loads the tiles that its places ask for (`placed`),
// and with this it asks for few of them. Nothing is reckoned anew: only the numbers by which the shaders find a brick are others. (The lamps' own numbers lie whole on the card: src/air.ts.)
import { exact, pixels } from '@engine2/sdk';
import type { Texture } from 'three';
import { BRICK } from '../shaders/common.ts';

type Image = { data: Uint8Array; width: number; height: number };
const of = (t: Texture): Image => t.image as unknown as Image;
/** along a curve that stays close to itself in all three directions */
const curve = (x: number, y: number, z: number): number => { let v = 0; for (let b = 9; b >= 0; b--) v = v * 8 + ((x >> b & 1) | (y >> b & 1) << 1 | (z >> b & 1) << 2); return v; };
/** number k of what lies in blocks of `w` x `h`, `across` of them in a row: where that is when all are counted row by row */
const spot = (k: number, w: number, h: number, across: number): number => { const b = Math.floor(k / (w * h)), i = k % (w * h); return (Math.floor(b / across) * h + Math.floor(i / w)) * w * across + b % across * w + i % w; };
const copy = (from: Image, x: number, y: number, to: Uint8Array, wide: number, u: number, v: number, w: number, h: number): void => { for (let r = 0; r < h; r++) to.set(from.data.subarray(((y + r) * from.width + x) * 4, ((y + r) * from.width + x + w) * 4), ((v + r) * wide + u) * 4); };
const made = (data: Uint8Array, wide: number, name: string, whole = false): Texture => { const t = pixels(data, wide, data.length / 4 / wide, { srgb: false, wrap: 'clamp', name }); t.flipY = false; return whole ? exact(t) : t; };
const number = ({ data, width }: Image, x: number, y: number): number => data[(y * width + x * 2) * 4]! + data[(y * width + x * 2 + 1) * 4]! * 256;
const write = (to: Uint8Array, width: number, x: number, y: number, v: number): void => { for (let c = 0; c < 3; c++) { to[(y * width + x * 2) * 4 + c] = v & 255; to[(y * width + x * 2 + 1) * 4 + c] = v >> 8; } };

/** The bricks of light: a tile of 120 texels holds nearly 4 x 8 of them. `planes`: how many pictures lie in one, one under the other */
export function bricks(where: Texture, name: string, pictures: readonly { texture: Texture; planes?: number }[]): { where: Texture; pictures: Texture[] } {
  const D = BRICK.n, index = of(where), kept: { no: number; x: number; y: number; at: number }[] = [];
  for (let j = 0; j < D; j++) for (let k = 0; k < D; k++) for (let i = 0; i < D; i++) { const x = (j % BRICK.across) * D + i, y = Math.floor(j / BRICK.across) * D + k, no = number(index, x, y); if (no) kept.push({ no, x, y, at: curve(i, j, k) }); }
  kept.sort((a, b) => a.at - b.at); const across = BRICK.wide / 4, rows = Math.ceil((kept.length + 1) / 32 / across) * 8, to = new Uint8Array(index.data), now = kept.map((_, n) => spot(n + 1, 4, 8, across));
  kept.forEach((q, n) => write(to, index.width, q.x, q.y, now[n]!));
  return { where: made(to, index.width, name, true), pictures: pictures.map(({ texture, planes = 1 }) => {
    const from = of(texture), W = from.width, tall = from.height / planes, high = rows * 16, data = new Uint8Array(W * high * planes * 4);
    for (let c = 0; c < planes; c++) { copy(from, 0, c * tall, data, W, 0, c * high, 32, 16); kept.forEach(({ no }, n) => copy(from, no % BRICK.wide * 32, Math.floor(no / BRICK.wide) * 16 + c * tall, data, W, now[n]! % BRICK.wide * 32, Math.floor(now[n]! / BRICK.wide) * 16 + c * high, 32, 16)); }
    return made(data, W, texture.name);
  }) };
}

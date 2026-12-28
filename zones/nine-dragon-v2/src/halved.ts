import { pixels } from '@engine2/sdk';
import type { Texture } from 'three';

/** A picture of numbers at half its size, each texel the mean of four: what is as smooth as a roughness loses next to nothing, and takes a quarter of the tiles on the card. */
export function halved(t: Texture): Texture {
  const { data, width: W, height: H } = t.image as { data: Uint8Array; width: number; height: number }, w = W / 2, h = H / 2, out = new Uint8Array(w * h * 4);
  if (!Number.isInteger(w) || !Number.isInteger(h)) throw new Error(`${t.name} is ${W} x ${H}, and both have to be even`);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) { const o = (y * 2 * W + x * 2) * 4 + c; out[(y * w + x) * 4 + c] = Math.round((data[o]! + data[o + 4]! + data[o + W * 4]! + data[o + W * 4 + 4]!) / 4); }
  return pixels(out, w, h, { srgb: false, name: t.name });
}

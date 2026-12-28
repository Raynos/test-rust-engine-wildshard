// The painted leaves, small: a leaf takes the colours of its picture at its corners, so that it needs no place on it.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { LeafPicture } from './convert.ts';

export async function leafPicture(): Promise<LeafPicture> {
  const p = await loadImage(new URL('../assets/leaves.png', import.meta.url).pathname), c = createCanvas(p.width, p.height), g = c.getContext('2d'); g.drawImage(p, 0, 0);
  const { data } = g.getImageData(0, 0, p.width, p.height), line = Float32Array.from({ length: 256 }, (_, v) => (v / 255 <= .04045 ? v / 255 / 12.92 : ((v / 255 + .055) / 1.055) ** 2.4));
  return { at(u, v) { const x = Math.min(p.width - 1, Math.max(0, Math.floor(u * p.width))), y = Math.min(p.height - 1, Math.max(0, Math.floor((1 - v) * p.height))), o = (y * p.width + x) * 4; return [line[data[o]!]!, line[data[o + 1]!]!, line[data[o + 2]!]!]; } };
}

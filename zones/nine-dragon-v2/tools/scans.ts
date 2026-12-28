// Lays the room's 24 scanned surfaces (Poly Haven, CC0) out in three pictures, each scan with a rim of itself round it, so that one material draws them all.
//   node tools/scans.ts <room folder>
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { ATLAS } from '../src/atlas.ts';
import { unpacker } from './unpack.ts';

const room = resolve(process.argv[2]!), here = new URL('..', import.meta.url).pathname, unpack = await unpacker(room), { size: S, rim: R, wide, tall } = ATLAS, C = S + 2 * R, W = wide * C, H = tall * C;
const sets = JSON.parse(readFileSync(`${room}/src/look/scans/sets.json`, 'utf8')).sets as { id: string; licence: string }[];
const colour = new Uint8ClampedArray(W * H * 4).fill(255), slope = colour.slice(), rough = colour.slice();
for (const [n, s] of sets.entries()) {
  if (s.licence !== 'CC0-1.0') throw new Error(`${s.id} is not CC0`);
  const a = unpack(`${room}/src/look/scans/files/${s.id}.colour.ktx2`, S), b = unpack(`${room}/src/look/scans/files/${s.id}.relief.ktx2`, S), x0 = (n % wide) * C, y0 = Math.floor(n / wide) * C;
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
    const i = (((y - R + S) % S) * S + ((x - R + S) % S)) * 4, o = ((y0 + y) * W + x0 + x) * 4;
    for (let k = 0; k < 3; k++) colour[o + k] = a[i + k]!;
    // (slope across and along, and the height)
    slope[o] = b[i]!; slope[o + 1] = b[i + 1]!; slope[o + 2] = a[i + 3]!;
    // (how rough it is, and how open to the light from all sides)
    rough[o] = b[i + 2]!; rough[o + 1] = b[i + 3]!; rough[o + 2] = 0;
  }
}
for (const [name, data] of [['colour', colour], ['slope', slope], ['rough', rough]] as const) {
  const c = createCanvas(W, H), g = c.getContext('2d'), p = g.createImageData(W, H); p.data.set(data); g.putImageData(p, 0, 0);
  const jpg = c.toBuffer('image/jpeg', 90); writeFileSync(`${here}assets/scans-${name}.jpg`, jpg); console.log(name, W, H, jpg.length);
}

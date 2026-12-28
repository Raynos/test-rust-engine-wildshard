// V2's own evening sun, cell by cell of 4 m (its city file's light: 1 in the sun, 0 in the shade of the city itself), as one picture for `@sun` in shaders/sun.ts.   node tools/suns.ts
import { writeFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { SUNS } from '../shaders/sun.ts';
import { plainCity } from '../src/room.ts';

const { light } = await plainCity(), { n: [nx, ny, nz], cell, low } = light, all = (typeof light.cells === 'string' ? Buffer.from(light.cells as unknown as string, 'base64') : light.cells) as Uint8Array, many = nx * ny * nz, W = nx * SUNS.across, H = Math.ceil(ny / SUNS.across) * nz;
if (nx !== SUNS.n || ny !== SUNS.n || nz !== SUNS.n || cell !== SUNS.cell || low.some((v, i) => v !== SUNS.low[i])) throw new Error(`the city's light is ${nx} x ${ny} x ${nz} cells of ${cell} m from ${low}`);
// (as the room lays it out: x runs fastest, then y, then z)
const c = createCanvas(W, H), g = c.getContext('2d'), d = g.createImageData(W, H); for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const v = all[many * 4 + (z * ny + y) * nx + x]!, o = ((Math.floor(y / SUNS.across) * nz + z) * W + (y % SUNS.across) * nx + x) * 4; d.data[o] = d.data[o + 1] = d.data[o + 2] = v; d.data[o + 3] = 255; }
g.putImageData(d, 0, 0); const file = c.toBuffer('image/png'); writeFileSync(new URL('../assets/suns.png', import.meta.url), file); console.log(W, 'x', H, file.length, 'bytes');

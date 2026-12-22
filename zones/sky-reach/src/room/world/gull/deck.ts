import { hexRgb, KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { SIDES, V, brass, hemp, stay } from '../kitewick/craft.ts';
import { ash, chestnut, copper, iron, russet, tar, teal } from './naval.ts';

export const PLANKS = [0xbb7856, 0xcd8962, 0xca7751, 0xc67b54, 0xc48a65, 0xd18c69, 0xaa6c53];
const burnt = [0xa76655, 0xb36949, 0xa7644f, 0x934c43, 0xa15a44, 0xac5945];

/** All four sides disappear into the caulk. Chamfer the rain-facing
 * shoulder and gutter instead of boxing in faces no one can see. */
function plank(b: MeshBuilder, x: number, z: number, y: number, width: number, length: number, tone: number): void {
  const [r, g, bl] = hexRgb(tone);
  const start = b.vertexCount;
  const point = (tx: number, dy: number, nx: number, ny: number, value: number) => {
    for (const tz of [z + 0.007, z + length - 0.007]) {
      b.rawVertex(tx + x, y + dy, tz, nx, ny, 0, r * value, g * value, bl * value, 1, KIND.plain, 0, 0, 0, 'z');
    }
  };
  point(0.003, -0.026, -0.934, 0.357, 0.625);
  point(0.022, 0, -0.112, 0.994, 1.025);
  point(width - 0.011, 0, 0.057, 0.998, 1);
  point(width - 0.004, -0.026, 0.913, 0.408, 0.692);
  for (let j = start; j < start + 6; j += 2) {
    b.rawTri(j, j + 1, j + 2);
    b.rawTri(j + 1, j + 3, j + 2);
  }
}

export function floor(k: Kit, x0: number, x1: number, z0: number, z1: number, y: number, dark = false, thick = 1): void {
  const b = k.b;
  const w = x1 - x0, d = z1 - z0;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  k.walk.box(w, thick, d, { color: 0 }, cx, y - thick / 2, cz);
  b.box(w, 0.375, d, tar, cx, y - 0.211, cz);
  const rng = new Rng(9613 + Math.abs(41 * Math.floor(x0) + z0 * 107));
  const cols = Math.round(w / 0.426);
  const width = w / cols;
  const close = detail(b, 'near');
  for (let j = 0; j < cols; j++) {
    const x = x0 + j * width;
    let z = z0;
    while (z < z1 - 0.002) {
      const len = z1 - z < 7.24 ? z1 - z : rng.range(z === z0 ? 0.82 : 3.41, 5.86);
      const dye = rng.pick(dark ? burnt : PLANKS);
      plank(b, x, z, y, width, len, dye);
      z += len;
    }
  }
  close();
  const far = detail(b, 'beyondNear');
  b.box(w, 0.083, d, { color: dark ? 0xa25f48 : 0xc6835a, grain: 'z' }, cx, y - 0.041, cz);
  far();
  const mid = detail(b, 'throughMid');
  for (const s of SIDES) {
    const x = cx + s * (w / 2 - 0.117);
    b.box(0.221, 0.088, d - 0.014, chestnut, x, y - 0.027, cz);
    b.box(0.045, 0.037, d - 0.014, copper, x - s * 0.126, y, cz);
  }
  mid();
}

/** Always build toward +Z. The underside sits 60 cm below the incline.
 * Keep the top of each board on the measured slope of the stairs. */
export function ramp(k: Kit, x: number, w: number, z0: number, y0: number, z1: number, y1: number, solidRails = false): void {
  if (z1 < z0) return ramp(k, x, w, z1, y1, z0, y0, solidRails);
  const len = Math.hypot(z1 - z0, y1 - y0);
  const pitch = -Math.atan2(y1 - y0, z1 - z0);
  for (const b of [k.b, k.walk]) b.push().translate(x, (y0 + y1) / 2, (z0 + z1) / 2).rotateX(pitch);
  k.walk.box(w, 0.6, len, { color: 0 }, 0, -0.3, 0);
  // The lower two flights have a deep drop beside the moving bulkhead.
  // Give the handrail and lashing the same bearing as the visible posts.
  if (solidRails) {
    for (const s of SIDES) k.walk.box(.16, 1.05, len - .3, { color: 0 }, s * (w / 2 + .019), .38, 0);
  }
  k.walk.pop();
  const b = k.b;
  b.box(w, 0.381, len, tar, 0, -0.271, 0);
  const close = detail(b, 'near');
  const n = Math.ceil(len / 0.472);
  for (let i = 0; i < n; i++) {
    const z = -len / 2 + (i + 0.5) * (len / n);
    b.box(w, 0.111, len / n - 0.019, { color: PLANKS[(i * 3) % PLANKS.length], grain: 'x' }, 0, -0.051, z);
    b.box(w - 0.287, 0.056, 0.073, i % 4 === 0 ? copper : chestnut, 0, 0.021, z - 0.149);
  }
  close();
  const far = detail(b, 'beyondNear');
  b.box(w, 0.108, len, russet, 0, -0.052, 0);
  far();
  const mid = detail(b, 'throughMid');
  for (const s of SIDES) {
    const x = s * (w / 2 + 0.019);
    b.box(0.176, 0.587, len + 0.033, chestnut, x, -0.167, 0);
    b.box(0.195, 0.061, len, w < 2.5 ? teal : copper, x, 0.147, 0);
    if (len < 4) continue;
    b.box(0.114, 0.118, len, russet, x, 0.869, 0);
    const parts = Math.ceil(len / 2.26);
    const step = (len - 0.311) / parts;
    for (let j = 0; j <= parts; j++) {
      const z = 0.155 - len / 2 + step * j;
      b.box(0.122, 0.917, 0.122, tar, x, 0.419, z);
      const lash = detail(b, 'near');
      b.box(0.151, 0.094, 0.175, iron, x, 0.236, z);
      b.box(0.139, 0.065, 0.141, brass, x, 0.794, z);
      if (j < parts && len < 16) stay(b, V(x, 0.639, z), V(x, 0.639, z + step), 0.092, 0.024, hemp, 3);
      lash();
    }
  }
  if (len > 5) {
    for (const s of SIDES) {
      for (const t of SIDES) {
        b.beam(V(0, 0.044, t * (len / 2 - 1.043) - 0.139), V(s * 0.401, 0.044, t * (len / 2 - 1.043) + 0.119), 0.086, ash);
      }
    }
  }
  mid();
  b.pop();
}

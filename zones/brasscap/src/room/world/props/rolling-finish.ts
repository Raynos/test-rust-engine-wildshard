import { shade } from '../../chars/build.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import { hash1 } from '../../core/noise.ts';

/** Exposed plane over a continuous dark backing. Keep only the top skin
 * of a board or folded seam, spending its blind faces on the worn edge. */
export function strip(m: MeshBuilder, x: number, y: number, z: number, w: number, length: number, left: Col, right: Col, gloss = 0) {
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - length / 2, z1 = z + length / 2;
  m.quadI(m.vert(x0, y, z0, left, gloss), m.vert(x0, y, z1, left, gloss),
    m.vert(x1, y, z1, right, gloss), m.vert(x1, y, z0, right, gloss));
}

/** The light catches a narrow lip. A few tapered strokes split off from
 * the end grain. Local +z runs along the plank, even on a transverse deck. */
export function plank(m: MeshBuilder, w: number, length: number, seed: number, oak: Col) {
  const c = shade(oak, 0.78 + 0.43 * hash1(seed));
  const r = w * 0.5, l = length * 0.5;
  strip(m, 0, 0, 0, w, length, shade(c, 0.67), shade(c, 1.17));
  strip(m, -r + 0.006, 0.001, 0, 0.012, length, shade(c, 1.54), shade(c, 1.05));
  for (let i = 0; i < 2; i++) {
    const a = hash1(seed + i * 3.87 + 1);
    const x = (a - 0.5) * w * 0.79;
    const z = (i === 1 ? l : -l);
    const end = z * (0.74 - 0.91 * hash1(seed - i * 5.8));
    const width = 0.006 + 0.015 * a;
    const dx = Math.sign(z) * width;
    m.poly([[x, 0.002, z], [x + dx, 0.002, z], [x + dx * 0.83, 0.002, end]], shade(c, i === 1 ? 1.48 : 0.47));
  }
}

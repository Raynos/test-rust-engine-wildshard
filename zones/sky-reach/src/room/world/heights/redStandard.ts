/** Ship's colours. A runner hoisted up the foremast, two guard ropes
 * and a swallowtail in strips, each tied to its own lacing eye. */
import type { Kit } from '../kit.ts';
import { beam, hemp, brass, redwood, SIDES, V, panel } from '../kitewick/craft.ts';
import { detail } from '../artDistance.ts';
import { iron, bone, ink } from '../camp/thread.ts';

export function standard(k: Kit, h: number, reverse = false) {
  const b = k.b,
    r = reverse ? -1 : 1;
  const t = h - 0.871;
  b.cyl(0.118, 0.251, h + 1.734, 9, beam, 0, -1.417, 0);
  k.solid(0, h * 0.5, 0, 0.214, h * 0.5 + 0.241, 0.214);
  b.cyl(0.184, 0.337, 1.091, 9, iron, 0, -0.361, 0);
  for (let j = 0; j < 5; j++) {
    const y = 0.797 + (j * (t - 0.717)) / 4;
    const rad = 0.258 - j * 0.024;
    b.cyl(rad, rad, 0.176, 9, iron, 0, y - 0.116, 0);
    b.ring(rad, 0.033, 5, 9, brass, 0, y, 0);
  }
  b.sphere(0.167, 9, 6, brass, 0, h + 0.339, 0);
  b.beam(V(-1.474 * r, t - 0.133, 0), V(1.574 * r, t + 0.133, 0.026), 0.146, redwood);
  for (const s of SIDES) {
    const x = 1.377 * r * s,
      y = t + 0.11 * s;
    b.pole(V(0, t - 1.067, 0), V(x, y, 0), 0.052, 6, redwood);
    b.pole(V(x, y, 0), V(0.271 * r * s, 1.077, 0.126 * s), 0.029, 5, hemp);
    b.beam(V(0, 1.77, 0), V(0.342 * s, 1.323, 0.046), 0.098, iron);
    b.torus(0.123, 0.033, 5, 11, brass, x, y - 0.107, 0);
  }
  const point = (u: number, v: number) =>
    V(
      r * (0.238 + 4.248 * u - 0.811 * u ** 5 * Math.sin(v * Math.PI)),
      t - 0.321 - 2.845 * v + u * (0.21 - 0.688 * v) + 0.093 * u * Math.sin(8 * v + 4 * u),
      0.12 + 0.422 * u * Math.cos(1.71 * v + 6 * u) + 0.269 * Math.sin(4 * v + 2.35 * u) * u,
    );
  for (let j = 0; j < 12; j++) {
    const a = j / 12;
    const mid = 1 - Math.abs(2 * a - 1);
    const len = j === 11 ? 0.734 : j === 10 ? 0.83 : j === 6 ? 0.923 : j === 4 ? 0.973 : 1;
    const stitch = Math.min(len - 0.231, 0.167 + 0.449 * mid);
    for (const [start, end, dye] of [
      [0, 0.066, 0xf1a141],
      [0.066, stitch, 0xbe2830],
      [stitch, stitch + 0.111, j < 6 ? ink : bone],
      [stitch + 0.111, len, j === 0 || j === 11 ? 0x83253d : 0xe84627],
    ]) {
      for (let i = 0; i < 5; i++) {
        const u = start + ((end - start) * i) / 5,
          v = start + ((end - start) * (i + 1)) / 5;
        panel(
          k.cloth,
          point(u, a),
          point(v, a),
          point(v, a + 0.0829),
          point(u, a + 0.0829),
          dye,
          0.01 + 0.511 * u * u,
          0.01 + 0.511 * v * v,
        );
      }
    }
    if (j % 2 === 1) b.torus(0.081, 0.023, 5, 8, brass, 0.173 * r, t - 0.333 - a * 2.845, 0.11);
  }
  const near = detail(b, 'near');
  for (let j = 0; j < 7; j++) {
    b.ring(0.224, 0.031, 5, 9, hemp, 0, 1.051 + j * 0.061, 0);
    b.ring(0.143, 0.03, 5, 9, hemp, 0, t - 0.243 + j * 0.062, 0);
  }
  b.push().translate(-0.361, 1.546, 0.095).rotateX(0.406);
  for (let i = 0; i < 4; i++) b.torus(0.168, 0.034, 5, 12, hemp, 0, i * 0.047, i * 0.022);
  b.pop();
  near();
}

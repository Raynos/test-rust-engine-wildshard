import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, V, beam, brass, hemp, redwood } from './craft.ts';
import { caption } from './lettering.ts';
import { foundation, limestone } from './masonry.ts';

/** Destination, displacement in the side yard, wood stain. */
export type Waymark = [string, number, number, number];

function finger(b: MeshBuilder, label: string, color: number): void {
  const wood: Paint = { color, grain: true, ao: [0.68, 1] };
  const a = -0.319, end = 1.668, tip = 1.939, h = 0.183, d = 0.056;
  b.box(end - a, 2 * h, d * 2, wood, (a + end) / 2, 0, 0);
  for (const s of SIDES) {
    b.tri(V(end, -h * s, d * s), V(tip, 0, d * s), V(end, h * s, d * s), wood);
    b.quad(V(end, s * h, s * d), V(tip, 0, s * d), V(tip, 0, -s * d), V(end, s * h, -s * d), wood);
  }
  const close = detail(b, 'near');
  b.box(0.072, 0.362, 0.139, brass, -0.216, 0, 0);
  for (const s of SIDES) {
    b.push().translate(0.904, 0, s * (d + 0.003)).rotateY(s > 0 ? 0 : PI);
    caption(b, label, 0.198, 1.328);
    b.pop();
    b.box(1.554, 0.016, 0.119, { color: P.sail }, 0.908, h * s * 0.85, 0);
    b.beam(V(1.694, s * 0.117, 0), V(1.842, 0, 0), 0.024, { color: P.ivory }, 0.125);
    b.blob(0.023, 0.034, 0.032, 0, brass, 0.141, 0, 0.059 * s);
  }
  close();
}

export function waymarks(k: Kit, signs: readonly Waymark[]): void {
  const b = k.b;
  b.cyl(0.078, 0.118, 3.135, 8, redwood, 0, -0.208, 0);
  b.cyl(0.161, 0.294, 0.457, 8, limestone, 0, -0.139, 0);
  b.cyl(0.199, 0.177, 0.083, 8, foundation, 0, 0.291, 0);
  b.blob(0.177, 0.226, 0.177, 0, brass, 0, 2.986, 0);
  signs.forEach(([label, dx, dz, color], i) => {
    const y = 2.557 - 0.497 * i;
    b.push().translate(0, y, 0).rotateY(Math.atan2(-dz, dx));
    finger(b, label, color);
    b.pop();
    b.cyl(0.11, 0.116, 0.391, 8, beam, 0, y - 0.196, 0);
    for (const s of SIDES) b.cyl(0.129, 0.126, 0.058, 8, brass, 0, y + 0.205 * s - 0.023, 0);
  });
  const close = detail(b, 'near');
  b.cyl(0.109, 0.133, 0.111, 8, brass, 0, 0.377, 0);
  for (let i = 0; i < 5; i++) b.ring(0.113, 0.02, 3, 9, hemp, 0, 1.05 + i * 0.039, 0);
  close();
  k.solid(0, 1.39, 0, 0.121, 1.44, 0.121);
}

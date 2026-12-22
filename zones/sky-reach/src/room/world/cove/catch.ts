import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { P, PI, SIDES, TAU, V, brass, hemp } from '../kitewick/craft.ts';
import { chalk, red, sea } from './jetty.ts';

const net: Paint = { color: [0x704937, 0xf2c28a] };
const fins: Paint = { color: [0xc86937, 0xffcc72], sss: 0.61 };

/** Cloud-fish seen through the knotted bag and split on the racks
 * ashore. Long paired fins sweep back into a narrow forked tail. */
export function fish(b: MeshBuilder, smoked = false): void {
  const flank: Paint = smoked ? { color: [0xb06041, 0xffc481] } : { color: [0xfce5b1, 0x397e91], kind: KIND.metal };
  b.blob(0.423, 0.141, 0.088, 1, flank, 0.042, 0, 0);
  b.pole(V(-0.481, 0.019, 0), V(-0.172, 0, 0), 0.041, 6, flank, 0.103);
  for (const s of SIDES) {
    b.tri(V(-0.393, 0, 0.004), V(-0.659, 0.162 * s, 0), V(-0.578, 0.006 * s, 0), fins, true);
    b.tri(V(0.09, 0.101 * s, 0), V(-0.193, 0.218 * s, 0.008), V(-0.179, 0.076 * s, 0.008), fins, true);
    b.tri(V(0.131, 0.027, 0.079 * s), V(-0.201, -0.07, 0.281 * s), V(-0.122, 0.04, 0.092 * s), fins, true);
    b.blob(0.037, 0.036, 0.021, 0, brass, 0.297, 0.034, 0.059 * s);
    b.blob(0.019, 0.021, 0.014, 0, { color: 0x372037 }, 0.306, 0.035, 0.076 * s);
  }
}

/** A red float with a broad milk-white stripe, used again at the
 * rescue net. The shoulder tapers up to a narrow line eye. */
export function float(b: MeshBuilder): void {
  b.lathe(
    [
      [0.009, -0.247],
      [0.126, -0.193],
      [0.176, -0.091],
      [0.174, 0.094],
      [0.102, 0.197],
      [0.082, 0.221],
      [0.001, 0.227],
    ],
    8,
    red,
  );
  b.cyl(0.181, 0.184, 0.089, 8, chalk, 0, -0.063, 0, true);
  b.torus(0.061, 0.014, 3, 8, brass, 0, 0.249, 0);
}

/** The bags hang by their upper eye. The four suspension lines go to
 * the same hoop as the net. Each twine strand trades sides at a knot. */
export function netBag(b: MeshBuilder): void {
  b.torus(0.127, 0.036, 6, 10, brass, 0, -0.099, 0);
  const point = (u: number, v: number) => {
    const t = v * PI * 0.5;
    const radius = 1.038 * Math.cos(t) + 0.277 * Math.sin(t * 2.13) + 0.05 * v;
    return V(radius * Math.cos(u * TAU), -1.737 - 1.933 * Math.sin(t), radius * Math.sin(u * TAU));
  };
  b.ring(1.061, 0.079, 6, 24, sea, 0, -1.737, 0);
  b.ring(1.059, 0.043, 4, 24, hemp, 0, -1.656, 0);
  for (let j = 0; j < 4; j++) {
    const c = point(j / 4, 0);
    b.pole(V(0, -0.171, 0), c, 0.039, 5, hemp);
    b.push()
      .translate(c.x, c.y + 0.047, c.z)
      .rotateY(-j * PI * 0.5)
      .rotateZ(0.361);
    float(b);
    b.pop();
  }
  const close = detail(b, 'near');
  for (let j = 0; j < 14; j++)
    for (let i = 0; i < 9; i++)
      for (const s of SIDES) {
        const a = (j + (i % 2) * 0.5) / 14;
        b.beam(point(a, i / 9), point(a + s / 28, (i + 1) / 9), 0.031, j === 0 && s === 1 ? chalk : net);
      }
  for (let j = 0; j < 8; j++) {
    b.push()
      .translate(0.449 * Math.cos(2.35 * j), -3.227 + j * 0.116, 0.231 * Math.sin(j * 5.25))
      .rotateY(j * 3.914)
      .rotateZ(0.097 * Math.sin(j));
    fish(b);
    b.pop();
  }
  close();
  const mesh = detail(b, 'beyondNear');
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 9; j++) {
      b.beam(point(j / 9, i / 5), point((j + 0.5) / 9, (i + 1) / 5), 0.056, hemp);
      if (i) b.beam(point(j / 9, i / 5), point((j + 1) / 9, i / 5), 0.048, hemp);
    }
  b.blob(0.766, 0.496, 0.714, 1, { color: [P.sail, 0x70a19b] }, 0, -2.91, 0);
  mesh();
  b.cyl(0.142, 0.085, 0.242, 6, hemp, 0, -3.827, 0);
  b.blob(0.166, 0.266, 0.161, 0, red, 0, -3.986, 0);
}

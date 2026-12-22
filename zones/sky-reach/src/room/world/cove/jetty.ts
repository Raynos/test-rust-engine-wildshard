import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, SIDES, V, beam, brass, redwood } from '../kitewick/craft.ts';

export const sea: Paint = { color: [0x284a59, 0x4f9c8e], kind: KIND.metal };
export const red: Paint = { color: [0x872337, 0xeb482e], grain: true };
export const chalk: Paint = { color: [0xc19967, P.ivory], grain: true };

/** Partial-stick approaches dip as the bank shelves away on the
 * right side. Continue the pier bed under the turf with a shallow
 * ramp. The walking mesh and the visible boards use the same line. */
export function apron(k: Kit): void {
  const b = k.b;
  const bank = -3.231,
    foot = 0.824,
    run = foot - bank;
  const h = (u: number) => -0.129 + u * 0.121;
  const w = 1.76;
  k.walk.quad(V(-w, h(0), bank), V(-w, h(1), foot), V(w, h(1), foot), V(w, h(0), bank), redwood);
  b.push().translate(0, h(0), bank).rotateX(-Math.atan2(0.121, run));
  for (let j = 0; j < 9; j++)
    b.box(2 * w, 0.149, run / 9 - 0.015, j % 3 === 0 ? beam : redwood, 0, -0.069, ((j + 0.5) * run) / 9);
  for (const s of SIDES) {
    b.box(0.191, 0.247, run, beam, s * (w - 0.163), -0.215, run / 2);
    b.box(0.092, 0.042, run, brass, s * (w - 0.247), -0.017, run / 2);
  }
  b.pop();
  for (const s of SIDES) {
    const x = 1.59 * s;
    b.beam(V(x, -0.742, -2.44), V(x, -2.17, 5.06), 0.337, beam);
    b.beam(V(x, -2.17, 5.06), V(x, -0.462, 10.54), 0.268, redwood);
    const bolts = detail(b, 'throughMid');
    b.box(0.41, 0.623, 0.347, sea, x, -1.971, 5.079);
    b.pole(V(x - 0.286, -1.857, 5.104), V(x + 0.286, -1.857, 5.104), 0.091, 6, brass);
    bolts();
  }
}

/** The lane bends across the end of the pier. Keep the flags on the
 * outer stanchions so the board and its follow camera can pass inside. */
export function signal(k: Kit): void {
  const b = k.b;
  for (const s of SIDES) {
    const x = s * 2.613;
    b.push().translate(x, 0, 1.764);
    b.cyl(0.114, 0.19, 7.865, 8, redwood, 0, -1.851, 0);
    b.box(2.387, 0.211, 0.246, beam, -s * 0.77, -0.449, 0);
    b.beam(V(0, -1.81, 0), V(-1.627 * s, -0.446, 0), 0.167, redwood);
    b.box(1.998, 0.111, 0.124, brass, s * 0.513, 5.797, 0);
    b.cyl(0.132, 0.147, 1.201, 8, red, 0, 4.255, 0);
    b.cyl(0.167, 0.17, 0.22, 8, brass, 0, 5.89, 0);
    b.blob(0.083, 0.253, 0.085, 0, { color: 0x8bfffd, kind: KIND.glow, emissive: 1.78 }, 0, 6.31, 0);
    for (let i = 0; i < 5; i++) {
      const y = 0.16 + i * 0.66;
      b.cyl(0.177, 0.194, 0.343, 8, i % 2 === 0 ? red : chalk, 0, y, 0);
    }
    const close = detail(b, 'throughMid');
    for (const h of [-0.465, 3.507, 3.776, 4.783, 5.123]) {
      b.cyl(0.182, 0.184, 0.115, 8, brass, 0, h, 0);
    }
    b.beam(V(0, 4.945, 0), V(s * 1.414, 5.798, 0), 0.052, brass);
    b.cyl(0.044, 0.044, 0.438, 6, beam, -0.402 * s, 5.409, 0);
    b.pole(V(-0.402 * s, 5.73, 0), V(0, 5.23, 0), 0.049, 5, beam);
    b.beam(V(0, 2.735, 0), V(-0.926 * s, 0.57, 1.781), 0.077, redwood);
    close();
    b.pop();
    k.banner(x + s * 0.836, 5.748, 1.764, 0.928, 2.314, 0x388390, 0xffefcf);
    k.lantern(x - s * 0.402, 5.093, 1.764, 1.421, 0x74efe5);
  }
}

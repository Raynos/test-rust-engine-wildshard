/** Handrails, sockets and a two-sided sign. Visitors approaching from
 * Echo see the way down to the bird. The old town name faces its beak. */
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { V, SIDES, PI } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import { marble, salt, night, slate, verde, gilt, bronze, ink, rose, enamel } from './palette.ts';
import { SIGNAL, westernRise } from './approach.ts';

export function crowGate(k: Kit, top: number) {
  const b = k.b;
  b.push().translate(0, top, SIGNAL.length);
  for (const s of SIDES) {
    const x = 2.31 * s;
    b.cyl(0.126, 0.203, 5.46, 10, bronze, x, -2.3, 0);
    b.cyl(0.19, 0.215, 0.327, 10, gilt, x, 2.793, 0);
    b.pole(V(x, 2.831, 0), V(x * 0.742, 3.912, 0), 0.132, 9, verde);
    b.pole(V(x, 3.114, 0), V(x * 1.216, 4.957, 0), 0.206, 8, gilt, 0.001);
    b.box(0.381, 0.381, 0.384, ink[2], x, 1.641, 0);
    b.cyl(0.248, 0.461, 1.975, 8, slate, x, -1.616, 0);
    b.cyl(0.273, 0.327, 0.217, 8, salt, x, 0.296, 0);
    b.cyl(0.238, 0.271, 0.781, 8, verde, x, 0.489, 0);
    b.cyl(0.269, 0.246, 0.143, 8, gilt, x, 1.254, 0);
    b.cyl(0.251, 0.196, 0.241, 8, bronze, x, 2.227, 0);
    for (let j = 0; j < 4; j++) b.ring(0.203, 0.036, 4, 8, j % 2 ? night : gilt, x, 2.026 + j * 0.181, 0);
    for (const f of SIDES) {
      b.torus(0.182, 0.037, 6, 11, gilt, x, 1.646, 0.181 * f);
      b.blob(0.147, 0.153, 0.061, 1, enamel[2], x, 1.646, 0.197 * f);
      for (let i = 0; i < 4; i++) {
        const u = V(x, 3.814 + i * 0.149, 0).add(V(s * 0.152, 0, 0));
        b.pole(u, V(x + s * (1.156 - 0.231 * i), 4.052 + i * 0.309, 0.116 * f), 0.109, 6, i % 2 ? night : verde, 0.018);
      }
    }
  }
  b.box(4.973, 0.172, 0.298, bronze, 0, 3.023, 0);
  b.box(3.73, 1.018, 0.172, gilt, 0, 3.579, 0);
  b.box(3.598, 0.939, 0.199, ink[2], 0, 3.579, 0);
  b.box(3.961, 0.126, 0.367, verde, 0, 4.141, 0);
  b.box(4.047, 0.042, 0.459, gilt, 0, 4.231, 0);
  for (const s of SIDES) {
    b.push()
      .translate(0, 3.592, 0.117 * s)
      .rotateY(s < 0 ? PI : 0);
    caption(b, s < 0 ? 'KITEWICK' : 'CROW’S PERCH', s < 0 ? 0.441 : 0.397, 3.173);
    b.pop();
  }
  b.pop();
}

/** The opposite face is a smaller flight of broken sandstone risers.
 * The top surface of each follows the slope of the actual ground,
 * including the place a traveller wakes. */
export function votiveSteps(k: Kit) {
  const { first, westEnd } = SIGNAL;
  const b = k.b,
    n = 17,
    span = westEnd - first;
  const at = (u: number, j: number, h = 0) => V(u, westernRise(j / n) + h, first + (j * span) / n);
  const seam = (u: number, j: number, y: number) => b.beam(at(u, j, y), at(u, j + 1, y), 0.094, gilt);
  const end = detail(b, 'throughMid');
  for (let j = 0; j < n; j++) {
    for (const s of SIDES) {
      seam(s * 1.174, j, 0.031);
      if (j % 3 === 1) b.beam(at(s * 0.25, j + 0.13, 0.093), at(s * 0.453, j + 0.52, 0.093), 0.034, verde);
    }
  }
  end();
  for (let j = 0; j < n; j++) {
    const t = at(0, j + 0.5);
    b.box(2.957, 0.461, 0.303, j % 4 === 0 ? rose : salt, 0, t.y - 0.166, t.z);
    b.box(2.429, 0.037, 0.054, j % 4 === 0 ? gilt : marble, 0, t.y + 0.048, t.z - 0.129);
    for (const s of SIDES) {
      b.box(0.273, 0.438, 0.299, marble, s * 1.348, t.y - 0.101, t.z);
      if (j % 4 !== 0) continue;
      const p = at(1.573 * s, j);
      b.cyl(0.186, 0.217, 0.924, 8, night, p.x, p.y - 0.601, p.z);
      b.ring(0.196, 0.031, 5, 9, bronze, p.x, p.y + 0.273, p.z);
      b.cone(0.18, 0.19, 8, verde, p.x, p.y + 0.31, p.z);
    }
  }
}

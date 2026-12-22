import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, P, V, beam, brass, hemp, laundry, redwood, stay } from '../kitewick/craft.ts';
import type { SIDES } from '../kitewick/craft.ts';
import type { Zone } from '../zone.ts';
import { fish, float } from './catch.ts';
import { chalk, red, sea } from './jetty.ts';

const twine: Paint = { color: 0xb68654 };
const algae: Paint = { color: [0x224847, 0x56927e], finish: 16 };

/** Nan has one small-scale repair in progress at the left. The
 * right-hand rack is for smoking the day's catch over salt. */
function mending(b: MeshBuilder): void {
  const sag = (u: number) => 0.113 * 4 * u * (1 - u);
  const p = (x: number, y: number) => {
    const u = x / 8,
      v = y / 7;
    return V(
      -2.082 + 2.116 * u - 0.072 * Math.sin(v * PI),
      2.648 - sag(u) - 1.438 * v,
      0.076 + 0.171 * Math.sin(u * PI) * Math.sin(v * PI),
    );
  };
  for (const y of [0, 7]) for (let x = 0; x < 8; x++) b.beam(p(x, y), p(x + 1, y), 0.046, hemp);
  for (const x of [0, 8]) for (let y = 0; y < 7; y++) b.beam(p(x, y), p(x, y + 1), 0.036, hemp);
  const near = detail(b, 'near');
  for (let x = 0; x < 8; x++)
    for (let y = 0; y < 7; y++) {
      const dye = x > 4 && y > 4 ? sea : twine;
      b.beam(p(x, y), p(x + 1, y + 1), 0.022, dye);
      b.beam(p(x + 1, y), p(x, y + 1), 0.023, dye);
    }
  near();
  const mid = detail(b, 'throughMid');
  for (let j = 0; j < 4; j++) {
    const c = p(j * 2 + 1, 0);
    b.push()
      .translate(c.x, c.y + 0.021, c.z)
      .rotateZ(0.2 * Math.sin(2.33 * j))
      .scale(0.57);
    float(b);
    b.pop();
  }
  mid();
  for (let i = 0; i < 3; i++) {
    const point = (j: number, v: number) =>
      V(-1.956 + 0.639 * i + j * 0.133, 1.06 - 0.831 * v, 0.045 + 0.116 * v + 0.048 * Math.sin(j * 3.14 + 0.637));
    b.box(0.041, 0.137, 0.044, brass, -1.737 + 0.639 * i, 1.078, 0.078);
    for (let j = 0; j < 3; j++) {
      laundry(b, point(j, 0), point(j, 0.883), point(j + 1, 0.883), point(j + 1, 0), i % 2 ? P.sail : 0x548e82, 0, 0.182);
      laundry(b, point(j, 0.883), point(j, 1), point(j + 1, 1), point(j + 1, 0.883), i % 2 ? P.red : P.ivory, 0.182, 0.244);
    }
  }
}

function creel(b: MeshBuilder, x: number, y: number, z: number, r: number): void {
  b.push().translate(x, y, z).scale(r);
  b.lathe(
    [
      [0.014, 0],
      [0.491, 0],
      [0.557, 0.319],
      [0.471, 0.62],
      [0.422, 0.654],
      [0.415, 0.527],
      [0.01, 0.407],
    ],
    10,
    { color: [0x794233, 0xd99865], ao: [0.57, 1] },
  );
  b.ring(0.459, 0.038, 4, 11, hemp, 0, 0.627, 0);
  const end = detail(b, 'near');
  for (let i = 0; i < 12; i++) {
    b.push().rotateY((i * PI) / 6);
    b.beam(V(0, 0.04, 0.481), V(0, 0.316, 0.546), 0.042, hemp);
    b.beam(V(0, 0.316, 0.546), V(0, 0.624, 0.464), 0.042, hemp);
    b.pop();
  }
  for (let i = 0; i < 4; i++) b.ring(0.421 - i * 0.038, 0.054, 4, 11, i === 2 ? twine : hemp, 0, 0.493 + i * 0.117, 0);
  b.push().translate(0.11, 0.883, -0.04).rotateZ(0.709);
  float(b);
  b.pop();
  end();
  b.pop();
}

function footing(z: Zone, k: Kit, x: number, depth: number): number {
  const pos = k.world(x, 0, depth);
  return (z.isl('fisher_cove').topY(pos.x, pos.z) ?? pos.y) - pos.y;
}

export function dryingRack(z: Zone, k: Kit): void {
  const b = k.b;
  for (const x of [-2.206, 0.147, 2.32]) {
    const ground = footing(z, k, x, 0),
      cap = 2.881 + (x > 1 ? 0.227 : 0);
    b.cyl(0.106, 0.142, cap - ground + 0.3, 8, redwood, x, ground - 0.3, 0);
    b.cyl(0.178, 0.22, 0.548, 8, sea, x, ground - 0.101, 0);
    b.cyl(0.125, 0.14, 0.247, 8, red, x, cap - 0.217, 0);
    b.cyl(0.132, 0.136, 0.141, 8, chalk, x, cap - 0.136, 0);
    b.beam(V(x, 0.17, 0.77), V(x, 1.13, 0), 0.105, beam);
    b.beam(V(x, -0.177, -0.82), V(x, 1.587, 0), 0.127, beam);
    b.box(0.119, 0.139, 1.642, redwood, x, ground + 0.069, 0);
    k.solid(x, ground + 1.297, 0, 0.124, 1.366, 0.136);
    const close = detail(b, 'near');
    for (let i = 0; i < 4; i++) b.ring(0.124, 0.029, 4, 9, hemp, x, 2.373 + 0.053 * i, 0);
    b.cyl(0.169, 0.175, 0.063, 8, brass, x, ground + 0.424, 0);
    close();
  }
  b.box(5.24, 0.154, 0.148, beam, 0.104, 2.739, 0);
  b.box(4.935, 0.116, 0.123, redwood, 0.079, 1.073, 0);
  stay(b, V(-2.2, 2.672, 0), V(0.148, 2.672, 0), 0.136, 0.04);
  mending(b);
  stay(b, V(0.148, 2.631, 0.023), V(2.309, 2.888, 0.024), 0.221, 0.032);
  const mid = detail(b, 'throughMid');
  for (let i = 0; i < 6; i++) {
    const u = (i + 0.5) / 6,
      x = 0.148 + 2.161 * u,
      y = 2.631 + 0.257 * u - 0.884 * u * (1 - u);
    const len = 0.264 + 0.064 * Math.sin(i * 5.07);
    b.beam(V(x, y, 0.025), V(x, y - len, 0.04), 0.027, hemp);
    b.push()
      .translate(x, y - len - 0.453, 0.077)
      .rotateY(0.311 * Math.sin(3.17 * i))
      .rotateZ(PI / 2 + 0.087 * Math.sin(i))
      .scale(0.934);
    fish(b, i % 3 !== 0);
    b.cyl(0.072, 0.069, 0.083, 6, algae, 0.421, -0.036, 0);
    b.pop();
  }
  mid();
  const left = footing(z, k, -2.253, 0.779);
  creel(b, -2.253, left - 0.054, 0.779, 0.934);
  k.solid(-2.253, left + 0.269, 0.779, 0.438, 0.297, 0.397);
  k.lantern(2.641, 2.391, 0.028, 1.363);
  b.cyl(0.022, 0.027, 0.291, 6, hemp, 2.641, 2.472, 0.028);
}

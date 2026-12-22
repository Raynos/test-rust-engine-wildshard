import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import type { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, TAU, V, bell } from '../kitewick/craft.ts';
import type { Zone } from '../zone.ts';
import { basalt, brass, cedar, chalk, cool, gold, jade, oxblood, steel, warm } from './palette.ts';
import { seedLamp } from './alcoves.ts';
import { frond } from './roots.ts';

const peacock: Paint = { color: [0x254e5c, 0x67b9b4], kind: KIND.metal };
const oxide: Paint = { color: [0x64303a, 0xcc6145], kind: KIND.metal };

function capstone(b: MeshBuilder, h: number, lit: boolean, color: Paint): void {
  b.cyl(0.414, 0.491, 0.369, 7, basalt, 0, -0.098, 0);
  b.cyl(0.381, 0.374, 0.096, 7, gold, 0, 0.226, 0);
  b.cyl(0.232, 0.346, h - 0.316, 7, chalk, 0, 0.311, 0);
  b.cyl(0.31, 0.228, 0.144, 7, jade, 0, h - 0.107, 0);
  b.cyl(0.321, 0.311, 0.068, 7, brass, 0, h + 0.037, 0);
  if (lit) {
    b.push().translate(0, h + 0.065, 0).scale(0.841);
    seedLamp(b, color);
    b.pop();
  } else {
    b.cyl(0.22, 0.329, 0.331, 7, basalt, 0, h + 0.06, 0);
    b.cyl(0.164, 0.185, 0.184, 6, oxide, 0, h + 0.382, 0);
  }
  const close = detail(b, 'near');
  for (const s of SIDES) {
    b.beam(V(s * 0.121, 0.287, 0.304), V(0, h - 0.069, 0.244), 0.068, brass);
  }
  if (!lit) {
    b.push().translate(0.024, h + 0.484, -0.213);
    frond(b, h * 0.837, -0.459, 5);
    b.pop();
  }
  close();
}

function perimeter(k: Kit, r: number, rng: Rng, stage: number, pools: Zone['pools']): void {
  const b = k.b;
  const glow = [0x5ee1dd, 0xffb860, 0xe77756][stage];
  const lens = stage === 1 ? warm : cool;
  pools.push({ pos: k.world(0, 0.1, 0), r: r * 0.95, color: glow, power: 0.3 });
  const gate = stage * 1.1 + stage * PI + 0.6;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.2;
    const d = Math.atan2(Math.sin(a - gate), Math.cos(a - gate));
    const theta = Math.abs(d) < 0.269 ? gate + Math.sign(d) * 0.273 : a;
    const x = Math.cos(theta) * (r - 0.252), z = Math.sin(theta) * (r - 0.252);
    const lit = i % 2 === 1, h = lit ? 1.064 : rng.range(0.639, 1.917);
    b.push().translate(x, 0, z).rotateY(-PI / 2 - theta);
    const mid = detail(b, 'throughMid');
    capstone(b, h, lit, lens);
    mid();
    b.pop();
    if (lit) {
      k.light(x, h + 0.689, z, 2.4, stage === 2 ? 0x68e2ea : glow);
      pools.push({ pos: k.world(x, 0.09, z), r: 5.5, color: glow, power: 0.5 });
    }
  }
}

/** The underside acts as the ceiling of the chamber below.
 * All hanging work stays well inside the three flight corridors. */
export function hangGallery(k: Kit, r: number, rng: Rng, stage: number, pools: Zone['pools']): void {
  perimeter(k, r, rng, stage, pools);
  const b = k.b, lamp = stage === 0 ? warm : cool;
  const trim = stage === 1 ? oxide : peacock;
  b.push().translate(0, -1.6, 0);
  b.lathe([[0.01, -1.239], [1.614, -1.236], [2.456, -0.824], [4.531, -0.431],
    [4.665, -0.133], [6.363, -0.173], [7.171, -0.077], [7.222, 0.139]], 26, trim);
  b.cyl(0.883, 0.674, 2.923, 10, steel, 0, -4.079, 0);
  b.cyl(0.919, 1.405, 0.337, 10, brass, 0, -3.734, 0);
  b.cyl(1.161, 0.881, 1.401, 10, lamp, 0, -5.094, 0);
  b.cyl(0.998, 0.572, 0.726, 10, trim, 0, -5.718, 0);
  const mid = detail(b, 'throughMid');
  b.ring(2.221, 0.169, 5, 24, brass, 0, -1.069, 0);
  b.ring(4.467, 0.109, 4, 32, lamp, 0, -0.426, 0);
  b.ring(8.046, 0.164, 4, 40, gold, 0, -0.266, 0);
  b.ring(9.531, 0.124, 4, 40, trim, 0, -0.202, 0);
  b.ring(11.548, 0.158, 5, 44, trim, 0, -0.044, 0);
  b.ring(0.956, 0.096, 4, 12, gold, 0, -4.958, 0);
  for (let j = 0; j < 12; j++) {
    b.push().rotateY(j * TAU / 12);
    b.beam(V(0, -0.821, 2.638), V(0, -0.142, 11.583), 0.297, jade);
    b.beam(V(0, -0.764, 2.852), V(0, -0.091, 7.815), 0.156, brass);
    b.beam(V(0, -3.532, 0.924), V(0, -0.263, 6.384), 0.21, trim);
    b.beam(V(0, -3.555, 1.294), V(0, -5.063, 0.994), 0.106, brass);
    b.beam(V(0, -0.413, 8.061), V(2.467, -0.281, 9.212), 0.164, oxblood);
    b.beam(V(0, -0.413, 8.061), V(-2.467, -0.281, 9.212), 0.164, cedar);
    b.pop();
  }
  mid();
  const close = detail(b, 'near');
  b.ring(6.163, 0.102, 5, 32, brass, 0, -2.217, 0);
  for (let j = 0; j < 8; j++) {
    const h = 4.137 + (j % 3) * 1.116;
    b.push().rotateY(TAU * (j + 0.25) / 8).translate(0, 0, 6.133);
    b.cyl(0.055, 0.041, h, 5, gold, 0, -h, 0);
    b.cyl(0.169, 0.181, 0.25, 6, jade, 0, -2.292, 0);
    if (stage === 0) {
      b.push().translate(0, -h - 1.866, 0).scale(1.673);
      seedLamp(b, warm);
      b.pop();
    } else if (stage === 1) {
      b.cyl(0.312, 0.374, 0.424, 7, brass, 0, -h - 0.254, 0);
      b.cyl(0.29, 0.19, 1.626, 7, steel, 0, -h - 1.817, 0);
      b.cyl(0.19, 0.241, 0.471, 7, lamp, 0, -h - 2.231, 0);
      b.cyl(0.231, 0.142, 0.377, 7, brass, 0, -h - 2.601, 0);
    } else {
      bell(b, 0, -h - 1.093, 0, 1.631);
    }
    b.pop();
  }
  b.pop();
  close();
}

import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, TAU, V, brass, bell } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import { ash, chestnut, copper, iron, sun, tar, teal } from './naval.ts';

function wash(b: MeshBuilder): void {
  b.push().translate(4.8, 0, 4.2);
  b.box(2.394, 0.731, 1.005, chestnut, 0, 0.363, 0);
  b.box(2.148, 0.068, 0.813, { color: [0x338883, 0x69ae98], kind: KIND.water }, 0, 0.715, 0);
  b.box(2.436, 0.139, 1.018, iron, 0, 0.111, 0);
  for (const s of SIDES) {
    b.box(2.426, 0.13, 0.116, copper, 0, 0.732, 0.458 * s);
    b.box(0.139, 0.126, 0.911, copper, 1.137 * s, 0.732, 0);
  }
  const near = detail(b, 'near');
  for (let i = -2; i <= 2; i++) {
    b.box(0.081, 0.677, 1.023, iron, i * 0.473, 0.427, 0);
    b.push().translate(i * 0.473, 0.529, 0.526).rotateX(PI / 2).cyl(0.029, 0.043, 0.039, 6, brass).pop();
  }
  b.push().translate(0.418, 0.74, 0.039).rotateX(0.337);
  b.torus(0.224, 0.032, 5, 13, brass);
  b.pop();
  near();
  b.pop();
}

function stamp(b: MeshBuilder): void {
  b.push().translate(-4.6, 0, 4.6);
  b.box(1.525, 0.728, 0.901, tar, 0, 0.371, 0);
  b.box(1.652, 0.179, 0.99, iron, 0, 0.104, 0);
  b.box(1.644, 0.158, 0.972, copper, 0, 0.734, 0);
  b.box(1.56, 0.167, 0.891, chestnut, 0, 0.894, 0);
  b.box(1.583, 0.065, 0.86, iron, 0, 1.003, 0);
  const close = detail(b, 'near');
  for (const s of SIDES) {
    b.box(0.186, 0.527, 0.942, chestnut, s * 0.591, 0.406, 0);
    b.box(0.173, 0.117, 0.294, copper, s * 0.558, 1.09, 0.066);
  }
  b.push().translate(0.259, 1.041, 0.128).rotateY(0.473);
  b.box(0.194, 0.118, 0.226, brass, 0, 0.072, 0);
  b.cyl(0.048, 0.084, 0.238, 8, chestnut, 0, 0.121, 0);
  b.blob(0.103, 0.068, 0.103, 1, copper, 0, 0.373, 0);
  b.pop();
  b.cyl(0.242, 0.247, 0.034, 16, copper, -0.193, 1.047, 0);
  b.ring(0.191, 0.019, 4, 15, brass, -0.193, 1.075, 0);
  close();
  b.pop();
}

function racks(b: MeshBuilder, s: number): void {
  b.push().translate(s * 7.697, 0, 0.577);
  b.box(4.81, 1.04, 1.014, tar, 0, 0.519, 0.491);
  for (const t of SIDES) {
    b.box(0.174, 4.741, 0.607, chestnut, t * 2.201, 2.37, 0.201);
    b.box(0.231, 0.321, 0.651, copper, t * 2.201, 3.896, 0.217);
    b.beam(V(t * 2.229, 2.537, 0.448), V(t * 1.684, 2.901, 0.688), 0.148, tar);
  }
  b.box(5.124, 0.224, 1.097, chestnut, 0, 1.064, 0.514);
  b.box(4.501, 0.167, 0.756, chestnut, 0, 2.919, 0.387);
  b.box(4.376, 0.133, 0.149, copper, 0, 4.073, 0.236);
  const close = detail(b, 'near');
  for (let i = -4; i <= 4; i++) {
    b.push().translate(i * 0.449, 0, 0);
    b.box(0.391, 0.647, 0.076, chestnut, 0, 0.535, 1.027);
    b.box(0.149, 0.044, 0.047, brass, 0, 0.663, 1.086);
    const h = (1 + (i + 5) % 3) * 0.124;
    b.cyl(0.169, 0.123, h, 8, iron, 0, 2.989, 0.404);
    b.cyl(0.171, 0.174, 0.056, 8, copper, 0, 2.971 + h, 0.404);
    b.pop();
  }
  // One of the workbenches is still occupied by a casting mould.
  if (s === -1) {
    bell(b, -0.817, 1.193, 0.534, 0.921);
    bell(b, 0.039, 1.193, 0.826, 0.604);
    b.torus(0.477, 0.081, 5, 12, copper, 1.051, 1.754, 0.424);
  } else {
    for (let i = -2; i <= 2; i++) {
      b.push().translate(i * 0.746, 2.08, 0.509);
      b.cyl(0.023, 0.03, 0.743, 5, iron);
      bell(b, 0, -0.486, 0, 0.646);
      b.pop();
    }
  }
  close();
  b.pop();
}

/** A full turn of the eight-point crest around the Chime of Gales. */
function dais(b: MeshBuilder): void {
  b.push().translate(0, 0, 5);
  b.lathe([[1.181, -0.008], [1.243, 0.037], [1.216, 0.171], [0.918, 0.327],
    [0.918, 0.62], [1.115, 0.719], [1.115, 0.892], [0.887, 0.976], [0.01, 0.976]], 24, iron);
  b.cyl(0.91, 0.914, 0.058, 24, { color: 0x223e51 }, 0, 0.976, 0);
  b.ring(1.086, 0.039, 5, 24, brass, 0, 0.728, 0);
  b.ring(1.063, 0.045, 5, 24, copper, 0, 0.906, 0);
  b.ring(0.882, 0.051, 5, 24, brass, 0, 1.014, 0);
  b.cyl(1.28, 1.289, 0.114, 28, copper, 0, 0.023, 0);
  const close = detail(b, 'near');
  for (let i = 0; i < 16; i++) {
    b.push().rotateY(i * TAU / 16);
    b.box(0.117, 0.416, 0.118, copper, 0, 0.466, 0.924);
    b.push().translate(0, 0.483, 0.981).rotateZ(PI / 4).box(0.161, 0.161, 0.05, i % 2 ? sun : brass).pop();
    b.tri(V(-0.058, 1.042, 0.739), V(0.058, 1.042, 0.739), V(0, 1.042, i % 2 ? 0.319 : 0.499), i % 2 ? brass : ash, true);
    b.pop();
  }
  b.box(0.886, 0.281, 0.083, teal, 0, 0.472, 1.04);
  b.push().translate(0, 0.471, 1.086);
  caption(b, 'GALES', 0.143, 0.698, { color: P.ivory });
  b.pop();
  close();
  b.pop();
}

/** The two bench footprints match the original raised landing solids. */
export function castingRoom(k: Kit): void {
  k.at(0, -11, -62);
  wash(k.b);
  stamp(k.b);
  dais(k.b);
  for (const s of SIDES) {
    racks(k.b, s);
    k.solid(s * 7.697, 0.578, 1.071, 2.521, 0.581, 0.522);
  }
  k.solid(-4.6, 0.6, 4.6, 0.8, 0.6, 0.5);
  k.solid(4.8, 0.35, 4.2, 1.2, 0.4, 0.5);
  k.at(0, 0, 0);
}

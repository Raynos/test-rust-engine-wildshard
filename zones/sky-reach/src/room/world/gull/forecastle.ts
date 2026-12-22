import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, TAU, V, brass, hemp } from '../kitewick/craft.ts';
import { ash, chestnut, copper, iron, russet, tar, teal } from './naval.ts';
import { floor } from './deck.ts';

/** The shroud carries the load forward of the boarding line. A rider
 * arrives over x = ±8.2, z = 25–29 when Kitewick is alongside. */
export const foreZ = 31.569;

function foremast(k: Kit, s: number): void {
  const b = k.b;
  const x = 8.2 * s;
  k.solid(x, 2.5, 27, 0.6, 2.6, 0.6);
  k.solid(x, 15.6, foreZ, 0.49, 2.6, 0.49);
  const foot = V(x, 7.36, 27), neck = V(x, 12.337, foreZ);
  b.pole(V(x, 0, 27), foot, 0.611, 9, chestnut, 0.507);
  b.pole(foot, neck, 0.523, 8, chestnut, 0.467);
  b.pole(neck, V(x, 26.173, foreZ), 0.502, 9, russet, 0.362);
  b.cone(0.457, 0.871, 7, brass, x, 26.078, foreZ);
  b.cyl(0.619, 0.633, 0.32, 9, copper, x, 12.917, foreZ);
  b.cyl(0.471, 0.537, 0.368, 9, copper, x, 23.47, foreZ);
  b.beam(V(x, 23.687, foreZ), V(0, 24.95, 32.86), 0.317, chestnut);
  b.beam(V(x, 23.687, foreZ), V(s * 9.21, 24.95, 32.86), 0.244, tar);
  b.box(0.983, 0.766, 0.819, iron, x, 23.64, foreZ);
  const mid = detail(b, 'throughMid');
  for (const y of [0.844, 2.461, 4.591, 7.118]) {
    b.cyl(0.623, 0.669, 0.217, 8, iron, x, y, 27);
    b.cyl(0.654, 0.66, 0.061, 8, copper, x, y + 0.213, 27);
  }
  for (const y of [12.289, 14.119, 18.289, 21.518, 25.44]) {
    const r = 0.602 - (y - 12) * 0.01;
    b.cyl(r, r, 0.223, 8, iron, x, y, foreZ);
    b.cyl(r + 0.02, r + 0.02, 0.071, 8, brass, x, y + 0.212, foreZ);
  }
  b.beam(V(x, 8.4, 27.98), V(s * 7.109, 12.488, 20.372), 0.393, chestnut);
  b.beam(V(x, 9.41, 28.829), V(s * 7.084, 12.421, 33.659), 0.281, russet);
  b.beam(V(x, 10.275, 29.24), V(s * 7.031, 12.486, 24.796), 0.351, russet);
  b.beam(V(x, 16.729, foreZ), V(s * 7.138, 13.352, 33.731), 0.177, tar);
  b.box(1.471, 0.228, 0.213, tar, x - s * 0.491, 18.127, foreZ);
  k.lantern(x - s * 1.141, 17.516, foreZ, 1.964);
  mid();
  // The climbing net closes to the foot of the angled spar.
  for (let i = 0; i < 7; i++) {
    b.beam(V(s * 7.4, 13, 21 + i * 2.1), V(s * 9.4, 1.2, 19 + i * 2.6), 0.061, hemp);
  }
  for (let i = 1; i < 6; i++) {
    b.beam(V(s * (7.4 + i * 0.33), 13 - i * 2, 20.5), V(s * (7.4 + i * 0.33), 13 - i * 2, 34.5), 0.05, hemp);
  }
}

function rail(b: MeshBuilder, width: number): void {
  b.box(width, 0.853, 0.25, tar, 0, 0.415, 0);
  b.box(width + 0.117, 0.113, 0.361, russet, 0, 0.851, 0);
  const mid = detail(b, 'throughMid');
  b.box(width, 0.114, 0.314, copper, 0, 0.122, 0);
  b.box(width, 0.362, 0.267, teal, 0, 0.519, 0);
  for (let i = 0; i <= 6; i++) {
    const x = (i / 6 - 0.5) * (width - 0.337);
    b.box(0.166, 0.824, 0.368, chestnut, x, 0.397, 0);
    b.box(0.224, 0.142, 0.394, copper, x, 0.872, 0);
    const close = detail(b, 'near');
    b.push().translate(x, 0.434, 0).rotateZ(PI / 4).box(0.166, 0.166, 0.438, brass).pop();
    close();
  }
  mid();
}

function compass(b: MeshBuilder): void {
  const mid = detail(b, 'throughMid');
  b.push().translate(0, 13.021, 27);
  b.ring(1.964, 0.043, 4, 28, brass);
  for (let i = 0; i < 12; i++) {
    b.push().rotateY(i * TAU / 12);
    const tip = V(0, 0.015, i % 3 === 0 ? 1.757 : 1.139);
    b.tri(V(0, 0.008, 0.184), V(-0.211, 0.008, 0.894), tip, ash);
    b.tri(V(0, 0.008, 0.184), tip, V(0.211, 0.008, 0.894), i % 3 === 0 ? teal : chestnut);
    b.pop();
  }
  b.cyl(0.369, 0.392, 0.034, 12, brass);
  b.cyl(0.241, 0.262, 0.033, 12, teal, 0, 0.019, 0);
  b.pop();
  mid();
}

export function forecastle(k: Kit): void {
  const b = k.b;
  floor(k, -7.4, 7.4, 20, 34, 13);
  b.pole(V(-8.2, 23.68, foreZ), V(8.2, 23.68, foreZ), 0.293, 8, chestnut);
  b.beam(V(0, 23.61, foreZ), V(0, 26.83, 32.47), 0.341, russet);
  for (const s of SIDES) {
    foremast(k, s);
    k.walk.box(0.3, 0.9, 14, { color: 0 }, s * 7.4, 13.45, 27);
    b.push().translate(s * 7.4, 13, 27).rotateY(-s * PI / 2);
    rail(b, 14);
    b.pop();
    b.box(0.338, 0.607, 14.061, chestnut, s * 7.334, 12.717, 27);
    b.box(0.374, 0.084, 14.079, copper, s * 7.334, 12.491, 27);
  }
  k.walk.box(14.8, 0.9, 0.3, { color: 0 }, 0, 13.45, 34);
  b.push().translate(0, 13, 34).rotateY(PI);
  rail(b, 14.8);
  b.pop();
  const mid = detail(b, 'throughMid');
  for (let j = 0; j < 6; j++) {
    const z = 20.157 + j * 2.729;
    b.box(14.78, 0.317, 0.279, chestnut, 0, 12.449, z);
    b.box(14.814, 0.098, 0.326, copper, 0, 12.294, z);
  }
  mid();
  compass(b);
}

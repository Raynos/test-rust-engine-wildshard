import { KIND } from '../../util/meshBuilder.ts';
import type { Paint, MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, P, V, beam, redwood, brass } from './craft.ts';
import { caption } from './lettering.ts';

const ink: Paint = { color: 0x50273a };
const ochre: Paint = { color: 0xae532b };
const ruby: Paint = { color: [0x922031, 0xe7462f] };
const sun: Paint = { color: 0xf7b946 };
const paper: Paint = { color: [0xdca369, 0xffe8b1] };

function disc(b: MeshBuilder, x: number, y: number, z: number, r: number, dye: Paint): void {
  b.push().translate(x, y, z).rotateX(PI / 2);
  b.cyl(r, r, 0.005, 11, dye);
  b.pop();
}

function butterhorn(b: MeshBuilder): void {
  disc(b, 0, 0.042, 0, 0.182, ruby);
  for (const s of SIDES) {
    b.torus(0.122, 0.039, 4, 13, ink, s * 0.197, 0.066, 0.021);
    disc(b, 0.211 * s, 0.063, 0.029, 0.068, ochre);
    b.tri(V(s * 0.081, 0.022, 0.039), V(s * 0.307, -0.05, 0.041), V(s * 0.147, -0.096, 0.042), ink, true);
    b.tri(V(0, -0.214, 0.05), V(s * 0.141, 0.123, 0.051), V(0, 0.164, 0.051), ink, true);
    b.box(0.061, 0.026, 0.006, sun, 0.076 * s, -0.007, 0.06);
    b.push().translate(s * 0.051, 0.149, 0.053).rotateZ(s * 0.21);
    b.box(0.096, 0.104, 0.005, ochre);
    b.pop();
  }
  disc(b, 0, -0.141, 0.053, 0.076, ink);
  b.box(0.074, 0.023, 0.006, ochre, 0, -0.141, 0.062);
}

function whistlingMeg(b: MeshBuilder): void {
  const plum: Paint = { color: 0x76325f };
  disc(b, 0, -0.017, 0, 0.18, plum);
  for (const s of SIDES) {
    b.tri(V(0, 0.071, 0.015), V(0.123 * s, 0.246, 0.014), V(0.129 * s, 0.06, 0.015), plum, true);
    b.tri(V(0.151 * s, 0.075, 0.007), V(0.259 * s, 0.101, 0.007), V(0.202 * s, -0.087, 0.007), ink, true);
    disc(b, 0.225 * s, -0.162, 0.021, 0.026, plum);
    disc(b, 0.203 * s, 0.154, 0.021, 0.018, plum);
  }
  disc(b, 0, -0.03, 0.013, 0.132, ink);
  for (const s of SIDES) b.box(0.028, 0.079, 0.006, sun, s * 0.053, -0.016, 0.024);
}

function sunscale(b: MeshBuilder): void {
  disc(b, 0, 0.018, 0, 0.187, ochre);
  disc(b, 0, 0.018, 0.006, 0.134, sun);
  for (const s of SIDES) {
    b.tri(V(0, 0.084, 0.012), V(0.292 * s, 0.185, 0.012), V(0.048 * s, -0.123, 0.012), ink, true);
    b.tri(V(0.077 * s, 0.064, 0.017), V(0.252 * s, 0.161, 0.017), V(0.081 * s, -0.027, 0.017), ochre, true);
    b.tri(V(0.04 * s, 0.054, 0.016), V(0.087 * s, 0.151, 0.016), V(0.096 * s, 0.047, 0.016), ink, true);
  }
  disc(b, 0, -0.009, 0.024, 0.079, ink);
  b.tri(V(0.019, -0.013, 0.031), V(-0.028, -0.024, 0.031), V(-0.021, -0.256, 0.031), ink);
  disc(b, 0, 0.033, 0.031, 0.028, sun);
}

function poster(b: MeshBuilder, label: string, tint: number, portrait: (b: MeshBuilder) => void): void {
  b.box(0.787, 1.072, 0.018, { color: [tint, P.ivory] });
  b.box(0.746, 0.029, 0.014, ink, 0, 0.481, 0.009);
  const close = detail(b, 'near');
  b.push().translate(0, 0.346, 0.015);
  caption(b, label, 0.094, 0.626, ink);
  b.pop();
  b.push().translate(0, -0.004, 0.016);
  portrait(b);
  b.pop();
  for (const s of SIDES) {
    b.box(0.709, 0.011, 0.004, ochre, 0, s * 0.265, 0.013);
    b.box(0.007, 0.994, 0.004, ochre, s * 0.364, -0.014, 0.013);
  }
  for (let i = 0; i < 4; i++) {
    const width = [0.496, 0.455, 0.483, 0.307][i];
    b.box(width, 0.013, 0.004, ink, width / 2 - 0.331, -0.319 - 0.044 * i, 0.015);
  }
  for (const s of SIDES) {
    b.push().translate(0.258 + s * 0.029, -0.479, 0.017).rotateZ(s * 0.193);
    b.box(0.052, 0.195, 0.008, ruby);
    b.pop();
  }
  disc(b, 0.259, -0.379, 0.026, 0.083, ruby);
  b.torus(0.052, 0.007, 3, 10, sun, 0.259, -0.379, 0.037);
  b.push().translate(0.259, -0.379, 0.039).rotateZ(PI / 4);
  b.box(0.036, 0.036, 0.009, sun);
  b.pop();
  b.blob(0.041, 0.041, 0.039, 0, brass, 0, 0.482, 0.035);
  close();
}

/** The contract counter is part of the flying village, facing
 * the street. Wick stands just beyond the left-hand post. */
export function contracts(k: Kit): void {
  const b = k.b;
  for (const s of SIDES) {
    b.boxOn(0.181, 2.917, 0.19, beam, s * 1.487, -0.123, 0);
    b.box(0.22, 0.192, 0.229, brass, s * 1.487, 0.287, 0);
    b.box(0.202, 0.187, 0.208, brass, s * 1.487, 2.526, 0);
    b.beam(V(s * 1.487, 2.323, 0), V(s * 1.735, 2.758, 0), 0.094, redwood);
    b.push().translate(0, 3.054, 0).rotateX(s * 0.5);
    b.box(3.632, 0.123, 0.59, { color: [P.brick, P.red] }, 0, 0, s * 0.295);
    b.box(3.733, 0.098, 0.064, brass, 0, -0.011, s * 0.599);
    b.pop();
  }
  b.box(2.928, 1.831, 0.142, beam, 0, 1.753, -0.021);
  b.box(3.591, 0.146, 0.306, redwood, 0, 2.743, 0);
  b.box(3.879, 0.12, 0.137, beam, 0, 3.061, 0);
  b.box(2.94, 0.366, 0.102, { color: [0x49273a, 0x83304a], grain: true }, 0, 2.484, 0.118);
  const mid = detail(b, 'throughMid');
  for (let i = 0; i < 7; i++) b.box(2.856, 0.201, 0.062, redwood, 0, 0.938 + i * 0.212, 0.062);
  b.box(3.21, 0.096, 0.436, beam, 0, 0.888, 0.108);
  b.box(3.22, 0.028, 0.451, brass, 0, 0.95, 0.11);
  for (const s of SIDES) {
    b.beam(V(s * 1.497, 0.486, 0), V(s * 1.497, 0.889, 0.281), 0.067, redwood);
    b.box(2.931, 0.029, 0.129, brass, 0, 2.484 + s * 0.166, 0.128);
  }
  b.push().translate(0, 2.483, 0.184);
  caption(b, 'BOUNTIES', 0.215, 1.916, { color: P.ivory }, true);
  b.pop();
  for (const s of SIDES) {
    b.push().translate(s * 1.079, 2.481, 0.179).rotateZ(PI / 4);
    b.box(0.139, 0.139, 0.064, brass);
    b.box(0.076, 0.076, 0.021, ruby, 0, 0, 0.036);
    b.pop();
  }
  const pinned = [
    ['MEG', 0xe5bc98, whistlingMeg], ['BUTTERHORN', 0xecb873, butterhorn], ['SUNSCALE', 0xeac890, sunscale],
  ] as const;
  pinned.forEach(([label, color, shape], i) => {
    b.push().translate(0.895 * (i - 1), i === 1 ? 1.653 : 1.631, 0.129).rotateZ((i - 1) * 0.061);
    poster(b, label, color, shape);
    b.pop();
  });
  mid();
  const close = detail(b, 'near');
  for (let i = 0; i < 3; i++) {
    b.push().translate(-0.895 + Math.sin(i * 33) * 0.081, 0.995 + i * 0.063, 0.236).rotateY(i * 0.089);
    b.box(0.488, 0.04, 0.187, paper);
    b.box(0.541, 0.016, 0.205, i % 2 ? ruby : ink, 0, 0.025, 0);
    b.pop();
  }
  for (const s of SIDES) {
    b.push().translate(0.883 + s * 0.072, 1.028, 0.197).rotateZ(s * 0.223);
    b.cyl(0.044, 0.042, 0.115, 7, brass);
    b.pop();
  }
  b.box(0.292, 0.123, 0.157, redwood, 0.883, 1.027, 0.2);
  close();
  b.beam(V(1.33, 2.685, 0), V(1.767, 2.685, 0.43), 0.072, redwood);
  b.pole(V(1.749, 2.649, 0.419), V(1.749, 2.435, 0.419), 0.021, 5, { color: P.iron, kind: KIND.metal });
  k.lantern(1.749, 2.073, 0.419, 1.105);
  k.solid(0, 1.4, 0, 1.6, 1.5, 0.14);
}

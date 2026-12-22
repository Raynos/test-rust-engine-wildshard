/** The Cinder Gull’s carriage guns. Short pieces come inboard when
 * shuttered. The two longer pairs clear the raised sheer on the open
 * deck. The black iron all bears the double pinion of the hill guns. */
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { PI, SIDES, V, brass, hemp, stay } from '../kitewick/craft.ts';
import type { Kit } from '../kit.ts';
import { chestnut, copper, furnace, iron, russet, tar, teal } from './naval.ts';

const steel: Paint = { color: [0x221c32, 0x44505d], kind: KIND.metal };
const black: Paint = { color: 0x150f20, ao: 0.625 };
const red: Paint = { color: [0x741e28, 0xbc3b26], grain: true };
export const DECK_GUNS = [14, 35.7] as const;
export const ROW = [-26, -21.5, -17, -12.5] as const;

function truck(b: MeshBuilder) {
  b.cyl(0.217, 0.204, 0.194, 9, chestnut, 0, -0.097, 0);
  b.cyl(0.229, 0.227, 0.12, 9, steel, 0, -0.061, 0, true);
  b.cyl(0.081, 0.106, 0.096, 6, copper, 0, 0.089, 0);
  b.box(0.033, 0.033, 0.154, iron, 0, 0.189, 0);
}

/** Origin is the axis of the trunnions. The bore continues behind the
 * copper lip so that its shadow reads from a moving board below. */
function piece(b: MeshBuilder, long: boolean, reach: number, angle: number, height: number) {
  b.push()
    .translate(0, height, 0.078)
    .rotateX(PI * 0.5 - angle);
  const belly = 0.354,
    sides = long ? 12 : 10;
  b.lathe(
    [
      [0.005, -0.763],
      [0.22, -0.733],
      [0.319, -0.624],
      [belly, -0.478],
      [0.307, 0.017],
      [0.291, 0.282],
      [0.207, reach - 0.196],
      [0.257, reach - 0.13],
      [0.259, reach],
      [0.172, reach],
      [0.171, reach - 0.538],
    ],
    sides,
    long ? steel : iron,
  );
  b.cyl(0.182, 0.182, 0.014, sides, black, 0, reach - 0.514, 0);
  for (const [h, r, l] of [
    [-0.574, 0.347, 0.064],
    [-0.399, 0.358, 0.052],
    [0.197, 0.301, 0.084],
    [reach - 0.204, 0.225, 0.091],
    [reach - 0.031, 0.274, 0.054],
  ]) {
    b.cyl(r, r, l, sides, h < 0 ? copper : brass, 0, h, 0, true);
  }
  b.cyl(0.265, 0.264, 0.031, sides, furnace, 0, reach - 0.094, 0, true);
  b.blob(0.104, 0.141, 0.102, 0, copper, 0, -0.786, 0);
  // Twin bronze fillets and the splayed brass feather over the breech.
  for (const s of SIDES) {
    b.beam(V(0.147 * s, -0.354, -0.309), V(0, 0.113, -0.301), 0.047, copper);
    b.beam(V(0.076 * s, -0.374, -0.346), V(0, -0.201, -0.351), 0.031, brass);
  }
  b.cyl(0.069, 0.093, 0.079, 7, steel, 0, -0.474, -0.351);
  b.box(0.039, 0.209, 0.061, brass, 0, -0.29, -0.349);
  b.box(0.039, 0.066, 0.061, brass, 0, reach - 0.131, -0.281);
  if (long)
    for (let i = 0; i < 5; i++) {
      b.push().rotateY(i * 0.628 - 0.24);
      b.beam(V(0.034, 0.421, -0.283), V(0, reach - 0.32, -0.219), 0.022, copper);
      b.pop();
    }
  b.pop();
}

/** Ship's guns face local +Z, with each breeching rope passing around
 * the cascabel at the rear and back through both ring bolts. */
export function carronade(k: Kit, s: number, y: number, z: number) {
  const b = k.b,
    long = y === 0,
    bow = z > 28;
  const x = s * (bow ? 5.955 : 7.8);
  const height = long ? 1.038 : 0.814;
  const angle = bow ? 0.588 : long ? 0.441 : 0.044;
  const reach = bow ? 2.558 : long ? 2.615 : 1.015;
  b.push()
    .translate(x, y, z)
    .rotateY(s * PI * 0.5);
  b.box(0.979, 0.168, 1.546, chestnut, 0, 0.327, -0.011);
  b.box(0.481, 0.169, 0.493, teal, 0, 0.467, -0.317);
  for (const t of SIDES) {
    b.pole(V(-0.741, 0.228, 0.496 * t), V(0.741, 0.228, 0.496 * t), 0.086, 5, iron);
    for (const u of SIDES) {
      b.push()
        .translate(t * 0.585, 0.229, u * 0.496)
        .rotateZ(-t * PI * 0.5);
      truck(b);
      b.pop();
    }
    const a = t * 0.406;
    b.box(0.166, height - 0.433, 1.416, red, a, (height + 0.263) * 0.5, 0.015);
    b.box(0.164, 0.114, 1.066, russet, a, height - 0.117, 0.121);
    b.box(0.168, 0.172, 0.646, red, a, height - 0.021, 0.122);
    b.pole(V(0, height, 0.079), V(t * 0.542, height, 0.079), 0.104, 7, copper);
    b.box(0.131, 0.066, 0.317, steel, a, height + 0.076, 0.079);
    for (const d of SIDES) {
      b.box(0.178, 0.304, 0.071, iron, a, 0.481, 0.592 * d);
      b.box(0.195, 0.079, 0.085, copper, a, 0.563, 0.592 * d);
    }
    b.box(0.177, 0.05, 1.407, tar, a, 0.442, 0.019);
    b.box(0.03, 0.247, 0.276, iron, 0.501 * t, height - 0.039, 0.079);
    b.box(0.021, 0.104, 0.037, steel, 0.547 * t, height, 0.079);
    b.box(0.185, 0.238, 0.065, copper, a, height - 0.19, -0.687);
    b.box(0.042, 0.04, 0.043, iron, a, height - 0.19, -0.724);
    const eye = V(0.762 * t, 0.132, 0.854);
    const loop = V(0.587 * t, height - 0.268, -0.237);
    const heelY = height - 0.771 * Math.sin(angle);
    const heel = V(0.539 * t, heelY, -0.791);
    b.box(0.089, 0.252, 0.157, steel, 0.48 * t, loop.y, loop.z);
    b.torus(0.083, 0.023, 3, 7, brass, loop.x, loop.y, loop.z);
    b.torus(0.112, 0.037, 4, 7, iron, eye.x, eye.y, eye.z);
    b.box(0.191, 0.036, 0.238, copper, eye.x, 0.029, eye.z);
    stay(b, eye, loop, 0.21, 0.036, hemp, 3);
    b.pole(loop, heel, 0.039, 4, hemp);
    const bend = V(t * 0.343, heelY, -0.797);
    b.pole(heel, bend, 0.039, 4, hemp);
    b.pole(bend, V(0, heelY, 0.078 - 0.839 * Math.cos(angle)), 0.039, 4, hemp);
  }
  piece(b, long, reach, angle, height);
  b.pop();
  k.solid(x, y + 0.5, z, 0.8, 0.6, 0.8);
}

/** A low rack holds each pyramid clear of the footway when the ship
 * heels. The four sunk balls bear the fifth in the hollow they make. */
export function roundShot(k: Kit, x: number, y: number, z: number) {
  const b = k.b;
  b.push().translate(x, y, z);
  b.box(0.873, 0.057, 0.875, tar, 0, 0.033, 0);
  for (const s of SIDES) {
    b.box(0.842, 0.144, 0.082, chestnut, 0, 0.109, 0.43 * s);
    b.box(0.086, 0.144, 0.918, russet, 0.428 * s, 0.109, 0);
    for (const t of SIDES) {
      b.box(0.148, 0.088, 0.137, copper, 0.4 * s, 0.118, 0.4 * t);
      b.sphere(0.194, 7, 4, iron, 0.195 * s, 0.218, 0.195 * t);
    }
  }
  b.sphere(0.194, 8, 5, steel, 0, 0.494, 0);
  b.pop();
}

export function shutPort(b: MeshBuilder, outside: boolean) {
  b.box(1.378, 1.059, 0.087, tar);
  for (let j = 0; j < 5; j++) b.box(0.226, 0.899, 0.109, j % 2 === 0 ? chestnut : russet, (j - 2) * 0.244, 0, 0.034);
  b.box(1.351, 0.097, 0.146, teal, 0, -0.492, 0.057);
  for (const t of SIDES) {
    b.box(0.099, 0.856, 0.068, iron, 0.434 * t, 0.107, 0.128);
    b.pole(V(0.434 * t - 0.184, 0.451, 0.151), V(0.434 * t + 0.184, 0.451, 0.151), 0.074, 6, copper);
    if (!outside) b.torus(0.092, 0.021, 3, 8, copper, 0.367 * t, -0.207, 0.164);
  }
}

export function powder(k: Kit, s: number) {
  const b = k.b;
  for (let i = 0; i < 3; i++) {
    b.push().translate(s * (8.509 - i * 0.168), -5.494, -10.115 - i * 0.635);
    b.lathe(
      [
        [0, 0],
        [0.231, 0],
        [0.299, 0.326],
        [0.238, 0.645],
        [0, 0.645],
      ],
      9,
      red,
    );
    for (const h of [0.093, 0.495]) b.cyl(0.287, 0.287, 0.069, 9, iron, 0, h, 0, true);
    b.cyl(0.196, 0.221, 0.036, 9, chestnut, 0, 0.629, 0);
    b.cyl(0.047, 0.051, 0.076, 6, copper, 0, 0.637, 0);
    b.pop();
  }
}

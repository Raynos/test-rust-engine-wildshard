import type { Group } from 'three';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { detail } from '../artDistance.ts';
import { P, V, PI, SIDES, beam, brass, hemp, redwood } from './craft.ts';
import { caption } from './lettering.ts';

const axleZ = -2.432;
const axleX = 3.792;
const axleY = 3.578;

const bells = new WeakMap<Group, () => void>();

/** Ring together with the sound. The clapper is touching the bronze at t=0. */
export function ringFerryBell(ferry: Group): void {
  bells.get(ferry)?.();
}

export function clapperAngle(t: number): number {
  if (t >= 3) return 0;
  return 0.493 * Math.exp(-1.279 * t) * Math.cos(PI * t / 0.547) * (1 - t * t / 9);
}

export function hangClapper(z: Zone, ferry: Group): void {
  const pendulum = z.piece(({ b }) => {
    b.cyl(0.029, 0.041, 0.892, 6, beam, 0, -0.89, 0);
    b.blob(0.112, 0.139, 0.112, 1, { color: [P.soot, P.iron], kind: 7 }, 0, -0.934, 0);
    const close = detail(b, 'throughMid');
    b.cyl(0.045, 0.062, 0.116, 6, brass, 0, -0.911, 0);
    b.torus(0.064, 0.02, 5, 9, brass, 0, -1.089, 0);
    b.cyl(0.015, 0.018, 0.315, 5, hemp, 0, -1.461, 0);
    b.blob(0.035, 0.046, 0.035, 0, hemp, 0, -1.467, 0);
    close();
  });
  pendulum.name = 'The crossing bell • clapper';
  pendulum.position.set(axleX, axleY, axleZ);
  ferry.add(pendulum);
  let age = 3, sign = -1;
  bells.set(ferry, () => {
    age = 0;
    sign *= -1;
    pendulum.rotation.x = sign * clapperAngle(age);
  });
  z.ticks.push(dt => {
    if (age >= 3) return;
    age += dt;
    pendulum.rotation.x = sign * clapperAngle(age);
  });
}

/** A ship's bell and actual route slate on the starboard rail. Every
 * fixture below head height lines up with the existing rail collider. */
export function bellShelter(k: Kit): void {
  const b = k.b;
  b.push().translate(axleX, 0, axleZ);
  const top = axleY + 0.155;
  for (const s of SIDES) {
    b.box(0.167, top, 0.156, redwood, 0.259, top / 2, s * 0.938);
    b.box(0.219, 0.232, 0.263, brass, 0.259, top - 0.134, s * 0.938);
    b.beam(V(0.259, top - 0.525, s * 0.938), V(0.227, top - 0.084, s * 0.677), 0.112, beam);
    b.beam(V(0.259, top - 0.554, s * 0.938), V(-0.506, top - 0.06, s * 0.938), 0.115, redwood);
    b.box(1.517, 0.187, 0.154, beam, 0, top, s * 0.938);
    b.push().translate(0, top + 0.253, 0.666 * s).rotateX(0.315 * s);
    b.box(1.701, 0.122, 1.416, { color: [0x3b535d, 0x487973] }, 0, 0, 0);
    const close = detail(b, 'near');
    for (let i = 0; i < 7; i++) {
      b.box(0.233, 0.062, 1.451, { color: [0x446468, 0x649e88] }, (i - 3) * 0.24, 0.084, 0);
    }
    b.box(1.757, 0.071, 0.043, brass, 0, 0.051, 0.707 * s);
    close();
    b.pop();
  }
  b.box(0.196, 0.155, 2.589, redwood, 0, top - 0.09, 0);
  b.box(1.911, 0.197, 0.188, brass, 0, top + 0.586, 0);
  b.lathe([[0.01, -0.028], [0.23, -0.179], [0.31, -0.496], [0.56, -0.867],
    [0.624, -0.866], [0.626, -0.823], [0.541, -0.714], [0.416, -0.53],
    [0.327, -0.183], [0.219, -0.078], [0.116, -0.037], [0.116, 0.103], [0.01, 0.103]],
    20, brass, 0, axleY, 0);
  const mid = detail(b, 'throughMid');
  b.ring(0.413, 0.021, 5, 21, { color: P.brick }, 0, axleY - 0.51, 0);
  b.ring(0.391, 0.019, 5, 21, brass, 0, axleY - 0.423, 0);
  b.box(0.14, 0.874, 1.72, beam, 0.256, 1.67, 0);
  b.box(0.156, 0.749, 1.599, { color: 0x244a52 }, 0.255, 1.67, 0);
  b.box(0.254, 0.114, 1.869, brass, 0.235, 2.14, 0);
  mid();
  const close = detail(b, 'near');
  for (const side of SIDES) {
    b.push().translate(0.255 + side * 0.082, 1.67, 0).rotateY(side * PI / 2);
    for (const [i, name] of ['KITEWICK', 'ANCHORHOLD', 'EASTGATE'].entries()) {
      b.push().translate(0.071, 0.232 * (1 - i), 0);
      caption(b, name, 0.117, 1.171);
      b.push().translate(-0.73, 0, 0).rotateZ(PI / 4).box(0.078, 0.078, 0.012, brass).pop();
      b.pop();
    }
    b.box(0.016, 0.478, 0.009, brass, -0.659, 0, -0.004);
    b.pop();
  }
  close();
  b.pop();
}

import { Group } from 'three';
import { detail } from '../artDistance.ts';
import { PI, SIDES, V, beam, brass, ease, hemp, redwood, stay } from '../kitewick/craft.ts';
import type { P } from '../kitewick/craft.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { netBag } from './catch.ts';
import { chalk, sea, red } from './jetty.ts';

const jibX = -7.819,
  jibY = 6.152,
  along = 10.487;

/** The line pays out quickly, sinks under the cloud edge and waits.
 * The slower return stroke tightens the bag under the outer block. */
export function payOut(t: number): number {
  const phase = (t % 17) / 17;
  return 1.404 + 7.24 * (ease(0.08, 0.347, phase) - ease(0.526, 0.934, phase));
}

/** On approach from the Heart the incoming current is 10 m north
 * of the pier. The Low Road bends across it to the south. Carry the
 * net well clear of both on a sideways cantilever near the third bay. */
export function davit(z: Zone, k: Kit, yaw: number): void {
  const b = k.b;
  b.push().translate(0, 0, along);
  b.box(2.21, 0.208, 2.57, beam, -2.193, -0.349, 0);
  b.box(1.61, 0.124, 2.281, redwood, -2.324, -0.199, 0);
  b.cyl(0.324, 0.387, 6.36, 10, redwood, -2.32, -1.152, 0);
  b.cyl(0.153, 0.164, 4.297, 8, beam, -2.32, 4.87, 0);
  b.pole(V(-2.231, 1.156, 0), V(jibX - 0.316, jibY + 0.144, 0), 0.284, 8, redwood, 0.147);
  b.beam(V(-2.23, 4.729, 0), V(-6.337, 4.729, 0), 0.199, beam);
  b.beam(V(-2.343, 3.916, 0), V(-4.914, 4.705, 0), 0.099, brass);
  for (const s of SIDES) {
    b.beam(V(-1.242, -1.776, s * 1.081), V(-3.146, -0.246, s * 1.081), 0.217, redwood);
    b.beam(V(-1.748, 0.131, s * 1.091), V(-2.32, 2.956, 0), 0.184, beam);
    stay(b, V(-2.32, 7.03, s * 0.142), V(jibX, jibY, s * 0.117), 0.26, 0.046);
    stay(b, V(-2.32, 7.042, s * 0.119), V(-1.56, 0.44, s * 3.37), 0.186, 0.043);
    b.push()
      .translate(jibX, jibY, s * 0.14)
      .rotateX(PI / 2);
    b.cyl(0.342, 0.342, 0.077, 8, sea, 0, -0.038, 0);
    b.cyl(0.086, 0.086, 0.121, 6, brass, 0, -0.062, 0);
    b.pop();
  }
  b.beam(V(-2.044, 2.783, 0.117), V(jibX, jibY + 0.205, 0.115), 0.067, hemp);
  b.beam(V(-2.062, 0.98, 0.108), V(-2.044, 2.811, 0.117), 0.062, hemp);
  for (const y of [0.16, 0.412, 1.031, 2.504, 3.649, 4.571, 5.068]) {
    b.cyl(0.389, 0.394, 0.147, 9, y === 0.412 || y === 4.571 ? brass : sea, -2.32, y, 0);
  }
  b.cyl(0.187, 0.188, 1.432, 8, red, -2.32, 5.486, 0);
  b.cyl(0.191, 0.19, 0.266, 8, chalk, -2.32, 6.012, 0);
  b.blob(0.176, 0.31, 0.176, 0, brass, -2.32, 7.197, 0);
  const rig = detail(b, 'near');
  for (let j = 0; j < 9; j++) b.ring(0.337, 0.037, 4, 10, hemp, -2.32, 1.364 + j * 0.088, 0);
  for (let j = 0; j < 4; j++) {
    b.push()
      .translate(-4.197 - j * 0.78, 2.913 + j * 0.681, 0)
      .rotateZ(0.845);
    b.cyl(0.276 - j * 0.022, 0.276 - j * 0.022, 0.089, 8, brass);
    b.pop();
  }
  rig();
  b.pop();
  k.lantern(-2.139, 3.354, along - 0.683, 1.871);
  b.beam(V(-2.32, 3.822, along), V(-2.139, 3.822, along - 0.691), 0.097, brass);

  const head = new Group();
  head.name = 'Fishers • dipping tackle';
  head.position.copy(k.world(jibX, jibY, along));
  z.h.scene.add(head);
  const line = z.piece((q) => q.b.cyl(0.044, 0.046, 1, 6, hemp, 0, -1, 0));
  const bag = z.piece((q) => netBag(q.b));
  head.add(line, bag);
  const wheel = z.piece(({ b }) => {
    b.push().rotateX(PI / 2);
    b.cyl(0.286, 0.286, 0.479, 9, hemp, 0, -0.24, 0);
    for (const s of SIDES) b.cyl(0.44, 0.44, 0.083, 10, red, 0, s * 0.24 - 0.044, 0);
    b.cyl(0.083, 0.083, 1.504, 7, brass, 0, -0.87, 0);
    b.pop();
    b.torus(0.446, 0.036, 5, 12, brass, 0, 0, -0.345);
    for (let i = 0; i < 3; i++)
      b.push()
        .rotateZ((i * PI) / 3)
        .box(1.079, 0.068, 0.081, beam, 0, 0, -0.339)
        .pop();
  });
  wheel.position.copy(k.world(-2.313, 1.021, along - 0.712));
  wheel.rotation.order = 'YXZ';
  wheel.rotation.y = yaw;
  let age = 0;
  const pose = (t: number) => {
    const drop = payOut(t);
    line.scale.y = drop;
    bag.position.y = -drop;
    bag.rotation.y = 0.09 * Math.sin(1.131 * t);
    head.rotation.set(0.103 * Math.sin(1.434 * t), yaw, -0.031 + 0.057 * Math.sin(1.411 * t + 0.475), 'YXZ');
    wheel.rotation.z = drop / 0.287;
  };
  pose(0);
  z.h.world.onView.push((p) => {
    head.visible = wheel.visible = p.distanceToSquared(head.position) < 158 * 158;
  });
  z.ticks.push((dt) => {
    age += dt;
    if (head.visible) pose(age);
  });
}

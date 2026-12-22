import type { Group, Vector3 } from 'three';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, TAU, V, boards, hemp, stay } from '../kitewick/craft.ts';
import { lineKnot } from '../kitewick/lashing.ts';
import { caption } from '../kitewick/lettering.ts';
import type { Zone } from '../zone.ts';
import { brass, cedar, cool, gold, jade, moss, oxblood, steel, warm } from './palette.ts';

const ropeX = 1.024, ropeY = 3.408;

export function liftCab(k: Kit): void {
  const b = k.b;
  // Two sides at x = ±1.1. Both ends are open, from the Heart to
  // the waiting bridge at the upper station.
  boards(b, 2.239, 2.314, 4416, true, 0.321);
  b.box(2.176, 0.118, 2.271, oxblood, 0, -0.187, 0);
  for (const s of SIDES) {
    const x = 1.101 * s;
    b.box(0.139, 0.422, 2.307, cedar, x, 0.147, 0);
    b.box(0.146, 0.132, 2.312, moss, x, 0.803, 0);
    b.box(0.171, 0.047, 2.321, brass, x, 0.855, 0);
    b.box(0.166, 0.132, 2.332, steel, x, -0.15, 0);
    b.box(2.26, 0.217, 0.091, oxblood, 0, -0.129, 1.124 * s);
    b.box(2.227, 0.041, 0.131, brass, 0, -0.032, 1.092 * s);
    for (const t of SIDES) {
      const z = 1.049 * t;
      b.box(0.138, 2.932, 0.137, oxblood, x, 1.319, z);
      b.box(0.175, 0.211, 0.186, steel, x, 0.113, z);
      b.box(0.184, 0.111, 0.187, gold, x, 0.823, z);
      b.beam(V(x, 2.669, z), V(s * ropeX, ropeY, 0), 0.149, cedar);
      b.beam(V(x, 2.154, z), V(x, 2.626, t * 0.612), 0.084, steel);
      b.beam(V(x, 0.769, z), V(x, 0.27, 0), 0.067, oxblood);
    }
    b.box(0.143, 0.138, 2.323, oxblood, x, 2.668, 0);
    b.box(0.148, 0.073, 2.362, jade, x, 2.783, 0);
    b.box(2.263, 0.117, 0.131, moss, 0, 2.675, 1.029 * s);
    b.box(0.179, 0.431, 0.153, steel, x, 0.563, 0);
    b.torus(0.11, 0.023, 5, 10, brass, ropeX * s, ropeY, 0);
    const close = detail(b, 'near');
    for (let j = 0; j < 3; j++) {
      b.box(0.153, 0.034, 2.32, j === 1 ? brass : moss, x, 0.126 + j * 0.067, 0);
      b.box(0.154, 0.027, 2.365, j === 1 ? brass : moss, x, 2.617 + j * 0.044, 0);
    }
    for (const t of SIDES) {
      const z = 1.049 * t;
      b.box(0.167, 0.11, 0.168, gold, x, 2.489, z);
      b.box(0.163, 0.136, 0.159, moss, x, 2.166, z);
      b.box(0.151, 0.064, 0.151, brass, x, 2.281, z);
      for (const q of SIDES) {
        b.box(0.168, 0.038, 0.038, brass, x, 2.16, z + 0.051 * q);
        b.box(0.168, 0.038, 0.038, brass, x, 0.134, z + 0.051 * q);
      }
      b.box(0.159, 0.051, 0.172, warm, x, 2.408, z);
      for (let i = 0; i < 3; i++) b.cyl(0.107, 0.107, 0.047, 8, hemp, x, 1.07 + i * 0.055, z);
    }
    b.push().translate(0, 2.642, 1.117 * s).scale(0.712);
    lineKnot(b);
    b.pop();
    close();
  }
  b.box(2.148, 0.146, 0.156, jade, 0, 3.365, 0);
  const trim = detail(b, 'throughMid');
  b.ring(0.641, 0.029, 4, 19, brass, 0, 0.003, 0);
  for (let i = 0; i < 8; i++) {
    b.push().rotateY(i * TAU / 8);
    b.quad(V(0, 0.016, 0.109), V(-0.089, 0.016, 0.302), V(0, 0.016, 0.592), V(0.089, 0.016, 0.302), i % 2 ? jade : gold);
    b.pop();
  }
  b.box(1.686, 0.018, 0.17, brass, 0, 0.009, 0.827);
  b.push().translate(0, 0.023, 0.827).rotateX(-PI / 2).rotateZ(PI);
  caption(b, 'ANCHORHOLD', 0.125, 1.393, oxblood);
  b.pop();
  trim();
}

function gangway(k: Kit, length: number): void {
  const b = k.b;
  b.push().translate(0, 0, length / 2);
  boards(b, 2.432, length, 1724, true, 0.352);
  b.box(2.391, 0.089, length, oxblood, 0, -0.164, 0);
  b.pop();
  for (const s of SIDES) {
    const x = s * 1.209;
    b.box(0.153, 0.29, length, oxblood, x, -0.127, length / 2);
    b.box(0.192, 0.041, length, brass, x, 0.019, length / 2);
    const n = Math.ceil(length / 2.264);
    const run = (length - 0.732) / n;
    for (let i = 0; i <= n; i++) {
      const z = 0.228 + i * run;
      b.box(0.136, 1.367, 0.137, cedar, x, 0.329, z);
      b.box(0.167, 0.157, 0.166, jade, x, 0.963, z);
      b.box(0.178, 0.034, 0.177, brass, x, 1.058, z);
      if (i < n) stay(b, V(x, 0.883, z), V(x, 0.883, z + run), 0.156, 0.031, hemp, 5);
    }
  }
}

const axle = 4.654, drumRadius = 0.438;

function engine(b: MeshBuilder): void {
  for (const s of SIDES) {
    const x = s * 1.439;
    b.box(0.283, 5.326, 0.312, oxblood, x, 2.305, drumRadius);
    b.box(0.26, 0.316, 3.546, moss, x, -0.209, 1.181);
    b.beam(V(x, -0.213, 0.388), V(x, -3.897, 5.872), 0.267, oxblood);
    b.beam(V(x, -1.587, 2.438), V(x, -0.214, 2.438), 0.212, moss);
    b.box(0.312, 0.336, 1.514, jade, x, -1.576, 3.115);
    b.box(0.362, 0.219, 0.354, steel, x, 1.046, drumRadius);
    b.box(0.392, 0.137, 0.382, brass, x, 1.141, drumRadius);
    b.box(0.358, 0.096, 0.354, brass, x, 4.042, drumRadius);
    b.box(0.343, 0.612, 0.358, moss, x, 4.629, drumRadius);
    b.box(0.361, 0.061, 0.374, gold, x, 4.917, drumRadius);
    b.beam(V(x, 3.966, drumRadius), V(x, 0, 2.526), 0.157, cedar);
    b.beam(V(x, 0.722, drumRadius), V(x, 0.722, 2.301), 0.118, moss);
    b.beam(V(x, 3.736, drumRadius), V(x, 3.736, 1.956), 0.132, moss);
    b.beam(V(x, 4.693, drumRadius), V(x, 3.736, 1.956), 0.114, cedar);
    b.box(0.209, 0.46, 0.203, steel, x, 3.588, 1.822);
    b.cyl(0.142, 0.183, 0.379, 6, warm, x, 3.023, 1.822);
    b.cyl(0.195, 0.172, 0.083, 6, brass, x, 2.948, 1.822);
    b.cyl(0.127, 0.274, 0.117, 6, jade, x, 3.372, 1.822);
    const close = detail(b, 'near');
    // Amber oil glass and six ribs of stamped copper.
    b.ring(0.171, 0.012, 4, 6, brass, x, 3.174, 1.822);
    for (let j = 0; j < 6; j++) {
      b.push().translate(x, 3.009, 1.822).rotateY(TAU * j / 6);
      b.beam(V(0, 0, 0.186), V(0, 0.39, 0.147), 0.022, jade);
      b.pop();
    }
    b.cyl(0.069, 0.027, 0.152, 7, jade, x, 2.804, 1.822);
    b.push().translate(x, axle, drumRadius).rotateZ(PI / 2);
    b.cyl(0.209, 0.209, 0.47, 9, steel, 0, -0.235, 0);
    b.cyl(0.138, 0.138, 0.522, 8, gold, 0, -0.261, 0);
    b.pop();
    for (let j = 0; j < 4; j++) b.cyl(0.229, 0.229, 0.059, 8, hemp, x, 1.222 + j * 0.077, drumRadius);
    close();
  }
  b.box(2.812, 0.292, 0.247, oxblood, 0, 3.722, 1.822);
  b.box(2.89, 0.057, 0.292, brass, 0, 3.901, 1.822);
  b.push().translate(0, 3.712, 1.968);
  caption(b, 'ROOTVAULT', 0.178, 2.059, brass);
  b.pop();
}

function drum({ b }: Kit): void {
  b.push().rotateZ(-PI / 2);
  b.cyl(0.139, 0.139, 3.12, 8, steel, 0, -1.56, 0);
  for (const s of SIDES) {
    b.cyl(drumRadius, drumRadius, 0.397, 13, hemp, 0, s * ropeX - 0.198, 0);
    for (const t of SIDES) {
      const y = s * ropeX + t * 0.201;
      b.cyl(0.573, 0.573, 0.058, 14, jade, 0, y - 0.029, 0);
      b.ring(0.547, 0.052, 4, 14, brass, 0, y, 0);
      for (let i = 0; i < 7; i++) {
        b.push().rotateY(TAU * i / 7);
        b.box(0.087, 0.107, 0.367, gold, 0, y, 0.318);
        b.pop();
      }
    }
  }
  b.pop();
}

export function dressLift(z: Zone, node: Group, top: Vector3, near: Vector3, far: Vector3,
  open: () => boolean = () => !!z.ctx?.rpg.flag('rootvault_lift_open')): void {
  node.add(z.piece(liftCab));
  // Follow the same brass-and-jade stair at the foot of the tower
  // and on its cage. Only the open end gets a painted approach.
  const foot = z.kit('rootvault_heart').at(node.position.x, node.position.y - .19, node.position.z, node.rotation.y).b;
  for (let i = 0; i < 5; ++i) {
    const y = .038 + (4 - i) * .024, t = -1.5 - i * .567;
    foot.box(2.2, y, .558, i % 2 ? moss : jade, 0, y / 2, t);
    foot.box(2.2, .024, .05, brass, 0, y, t + .233);
    for (const s of SIDES) {
      foot.box(.118, .033, .549, gold, s * .98, y, t);
      foot.push().translate(s * .254, y + .016, t).rotateY(s * .43);
      foot.box(.563, .02, .088, cool);
      foot.pop();
      foot.box(.072, .03, .073, steel, s * .97, y + .009, t + .03);
    }
  }
  const pier = z.piece((k) => {
    gangway(k, near.distanceTo(far));
    k.b.push().translate(0, 0, -1.08);
    engine(k.b);
    k.b.pop();
  });
  pier.position.copy(near);
  pier.rotation.y = node.rotation.y;
  const roller = z.piece(drum);
  roller.position.set(0, axle, drumRadius - 1.08);
  pier.add(roller);
  const cable = z.piece(({ b }) => {
    for (const s of SIDES) b.cyl(0.027, 0.027, 1, 6, hemp, s * ropeX, -1, 0);
  }, false);
  cable.position.copy(top);
  cable.position.y += axle;
  cable.rotation.y = node.rotation.y;
  const signal = z.piece(({ b }) => {
    b.ring(0.648, 0.031, 5, 23, cool, 0, 0.01, 0);
    for (const s of SIDES) {
      b.box(0.171, 0.047, 2.287, cool, s * 1.102, 0.788, 0);
      b.box(1.939, .038, .046, cool, 0, 2.555, 1.116*s);
      // The moving carriage can be recognised from either shore.
      for (let i=0;i<2;i++) for (const d of SIDES) {
        b.push().translate(.22*d,2.884+i*.334,1.183*s).rotateZ(-d*.611);
        b.box(.574,.102,.084,cool);
        b.pop();
      }
    }
  }, false);
  node.add(signal);
  const update = () => {
    const span = cable.position.y - (node.position.y + ropeY);
    cable.scale.y = span;
    roller.rotation.x = -span / drumRadius;
    signal.visible = open();
  };
  update();
  z.h.world.onView.push(update);
}

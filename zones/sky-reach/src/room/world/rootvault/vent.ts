import type { Vector3 } from 'three';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, TAU, V, boards, hemp, panel } from '../kitewick/craft.ts';
import type { WayOpts, Zone } from '../zone.ts';
import { band, crest } from './mosaic.ts';
import { basalt, brass, cedar, cool, gold, jade, moss, oxblood, steel } from './palette.ts';

export function ventPlanks({ b }: Kit): void {
  b.push().translate(0, 0, 1.5);
  boards(b, 2.59, 3.6, 854, true, 0.301);
  b.box(2.58, 0.19, 3.576, oxblood, 0, -0.248, 0);
  for (const s of SIDES) {
    b.box(0.134, 0.318, 3.62, moss, 1.27 * s, -0.19, 0);
    b.box(0.136, 0.034, 3.628, brass, 1.27 * s, -0.024, 0);
    b.box(0.25, 0.192, 3.535, cedar, 1.084 * s, -0.371, 0);
    b.box(2.721, 0.149, 0.126, jade, 0, -0.189, s * 1.746);
    b.beam(V(s * 1.087, -1.274, -1.551), V(s * 1.087, -0.394, 0.73), 0.184, oxblood);
  }
  b.pop();
}

function ribbon(b: MeshBuilder, color: number): void {
  const corner = (j: number, t: number) => {
    const x = j / 6;
    const puff = Math.sin(6.184 * x + 2.313 * t);
    return V(0.507 * x + 0.177 * t, -1.464 * t - 0.271 * t ** 6 * Math.abs(x - 0.5) * 2,
      0.061 * puff + 0.163 * t * t + 0.087 * Math.sin(7.141 * t));
  };
  for (let i = 0; i < 6; i++) for (let j = 0; j < 9; j++) {
    const u = j / 9, v = (j + 1) / 9;
    const seam = i === 0 || i === 5 || j === 8;
    const arrow = Math.abs(i - 2.5) + Math.abs(j - 4) < 2.131;
    panel(b, corner(i, u), corner(i, v), corner(i + 1, v), corner(i + 1, u),
      seam ? P.gold : arrow ? P.ivory : color, 0.687 * u, 0.687 * v, 0.54);
  }
}

function fork(k: Kit, side: number, color: number): void {
  const b = k.b;
  // Keep the pole, sail and lamp outside the 1.5 m trigger even when
  // the rider arrives on the very edge with a shoulder over the gap.
  b.push().translate(side * 2.182, 0, 0);
  b.box(1.364, 0.163, 0.352, oxblood, side * -0.612, -0.194, 0);
  b.beam(V(-side * 1.16, -0.413, 0), V(0, 0.348, 0), 0.153, moss);
  b.cyl(0.143, 0.227, 0.423, 7, jade, 0, -0.201, 0);
  b.cyl(0.082, 0.138, 2.41, 7, cedar, 0, 0.207, 0);
  b.cyl(0.164, 0.16, 0.167, 8, brass, 0, 0.178, 0);
  b.cyl(0.171, 0.13, 0.146, 6, gold, 0, 1.994, 0);
  b.cyl(0.147, 0.153, 0.247, 7, cool, 0, 2.127, 0);
  b.cyl(0.187, 0.217, 0.091, 6, jade, 0, 2.353, 0);
  b.cone(0.173, 0.358, 7, brass, 0, 2.404, 0);
  const mid = detail(b, 'throughMid');
  b.box(0.913, 0.069, 0.123, gold, side * 0.31, 1.931, 0);
  b.beam(V(0, 1.296, 0), V(side * 0.574, 1.93, 0), 0.039, brass);
  b.cyl(0.07, 0.062, 0.203, 6, gold, side * 0.741, 1.854, 0);
  b.cyl(0.097, 0.078, 0.218, 6, brass, 0, -0.463, 0);
  mid();
  const close = detail(b, 'near');
  for (let i = 0; i < 4; i++) b.cyl(0.151, 0.147, 0.043, 8, hemp, 0, 0.396 + i * 0.054, 0);
  for (let i = 0; i < 6; i++) {
    b.push().rotateY(i * PI / 3);
    b.box(0.027, 0.219, 0.029, steel, 0, 2.241, 0.149);
    b.pop();
  }
  close();
  b.pop();
  const cloth = detail(k.cloth, 'throughMid');
  k.cloth.push().translate(side * 2.349, 1.89, 0.019).rotateY(side > 0 ? 0 : PI);
  ribbon(k.cloth, color);
  k.cloth.pop();
  cloth();
}

function grille(b: MeshBuilder): void {
  b.cyl(1.284, 1.34, 0.403, 28, basalt, 0, -0.371, 0);
  b.cyl(1.182, 1.223, 0.053, 28, steel, 0, -0.019, 0);
  b.ring(1.206, 0.061, 5, 28, brass, 0, 0.038, 0);
  const mid = detail(b, 'throughMid');
  b.ring(1.307, 0.053, 5, 28, jade, 0, -0.212, 0);
  for (let i = 0; i < 28; i++) {
    b.push().rotateY(TAU * i / 28);
    b.box(0.12, 0.039, 0.129, i % 7 ? jade : brass, 0, 0.066, 1.069);
    b.pop();
  }
  mid();
}

export function fitVent(z: Zone, k: Kit, p: Vector3, to: Vector3, o: WayOpts): (dt: number, flowing: boolean) => void {
  const lead = o.bend ?? to;
  const yaw = Math.atan2(lead.x - p.x, lead.z - p.z);
  const stage = ['rootvault_g1', 'rootvault_g2', 'rootvault_g3'].indexOf(o.from ?? '');
  const color = [0x208083, P.red, P.plum][stage] ?? 0x288997;
  k.at(p.x, p.y, p.z, yaw);
  grille(k.b);
  for (const side of SIDES) fork(k, side, color);
  k.at(p.x, p.y, p.z);
  const wheel = z.piece((wheel) => {
    const b = wheel.b;
    wheel.light(0, 0.53, 0, 2.2, 0x8af4ff);
    b.cyl(0.964, 0.988, 0.044, 24, jade);
    b.push().translate(0, 0.042, 0).scale(0.493);
    crest(b, stage < 0 ? 0 : stage);
    b.pop();
    for (let j = 0; j < 18; j++) {
      b.push().rotateY(TAU * j / 18);
      b.quad(V(-0.238, 0.048, 0.874), V(-0.084, 0.048, 0.91),
        V(0.061, 0.048, 0.699), V(0.026, 0.048, 0.693), brass);
      b.pop();
    }
    band(b, 0.968, 0.065, 0.054, 28, gold);
    b.ring(0.996, 0.051, 5, 28, cool, 0, 0.071, 0);
    band(b, 0.797, 0.043, 0.045, 28, cool);
    for (let j = 0; j < 9; j++) {
      b.push().rotateY(TAU * j / 9);
      b.quad(V(-0.147, 0.052, 0.896), V(-0.082, 0.052, 0.909), V(0.04, 0.052, 0.712), V(0, 0.052, 0.724), cool);
      b.pop();
    }
  }, false);
  wheel.position.copy(p);
  wheel.position.y += 0.067;
  wheel.name = 'Vent • ' + o.from;
  const locked = o.open ? z.piece(({ b }) => {
    b.cyl(0.969, 0.984, 0.071, 24, oxblood, 0, 0.063, 0);
    b.ring(0.921, 0.048, 4, 24, gold, 0, 0.123, 0);
    for (const s of SIDES) {
      b.push().rotateY(s * PI / 4);
      b.box(0.232, 0.055, 2.03, steel, 0, 0.161, 0);
      b.box(0.143, 0.029, 2.087, { color: P.red }, 0, 0.201, 0);
      for (const t of SIDES) b.cyl(0.075, 0.107, 0.061, 6, brass, 0, 0.205, t * 0.914);
      b.pop();
    }
    b.cyl(0.172, 0.213, 0.127, 8, jade, 0, 0.138, 0);
    b.cyl(0.083, 0.12, 0.029, 8, gold, 0, 0.26, 0);
  }) : null;
  if (locked) {
    locked.position.copy(p);
    locked.rotation.y = yaw;
    locked.visible = false;
    locked.name = 'Brake • ' + o.from;
  }
  let speed = 0;
  return (dt, flowing) => {
    speed += ((flowing ? 1 : 0) - speed) * Math.min(1, 5.147 * dt);
    wheel.position.y = p.y + 0.039 + speed * 0.031;
    wheel.rotation.y = (wheel.rotation.y + speed * dt * 1.247) % TAU;
    wheel.visible = flowing;
    if (locked) locked.visible = !flowing;
  };
}

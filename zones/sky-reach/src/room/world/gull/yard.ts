import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, TAU, V, brass, hemp, stay } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import { ash, chestnut, copper, iron, russet, sun, tar, teal } from './naval.ts';

const drop = 13, run = 23, forward = 5.49;
export const hinge = V(-2.57, 13, 20);
export const yardPitch = -Math.atan2(drop, run);
const length = Math.hypot(run, drop);
const moving = forward * length / run;
const width = 2.514;

function tread(k: Kit, len: number): void {
  const b = k.b;
  k.walk.box(width, 0.36, len, { color: 0 }, 0, -0.18, -len / 2);
  b.box(width - 0.033, 0.247, len, tar, 0, -0.204, -len / 2);
  const n = Math.round(len / 0.411);
  const near = detail(b, 'near');
  for (let i = 0; i < n; i++) {
    const z = -(i + 0.5) * len / n;
    b.box(width - 0.12, 0.114, len / n - 0.012, i % 5 === 0 ? russet : chestnut, 0, -0.048, z);
    b.box(width - 0.154, 0.058, 0.051, i % 5 === 0 ? copper : tar, 0, 0.019, z - 0.149);
  }
  near();
  for (const s of SIDES) {
    b.box(0.149, 0.434, len, chestnut, s * 1.194, -0.162, -len / 2);
    b.box(0.111, 0.067, len, teal, s * 1.191, 0.067, -len / 2);
  }
  // Inlaid double chevrons point to the next landing.
  const mid = detail(b, 'throughMid');
  for (let i = 0.83; i < len - 0.62; i += 1.92) {
    for (const s of SIDES) {
      b.beam(V(0, 0.012, -i - 0.203), V(s * 0.431, 0.012, -i), 0.083, ash);
    }
  }
  mid();
}

export function lowerYard(k: Kit): void {
  const b = k.b;
  tread(k, moving);
  b.pole(V(-1.32, -0.145, -0.164), V(1.32, -0.145, -0.164), 0.173, 10, iron);
  b.box(2.609, 0.395, 0.219, copper, 0, -0.176, -moving + 0.114);
  for (const s of SIDES) {
    b.beam(V(1.027 * s, -0.361, 0), V(-1.027 * s, -0.361, -moving), 0.117, copper);
    const close = detail(b, 'near');
    for (let i = 0; i < 5; i++) {
      const z = -0.219 - i * (moving - 0.448) / 4;
      b.box(0.178, 0.447, 0.127, iron, 1.194 * s, -0.127, z);
      b.cyl(0.039, 0.039, 0.031, 6, brass, 1.194 * s, 0.092, z);
    }
    close();
  }
}

/** A low windlass on the yard site leaves the centre free to land. */
export function yardCatch(k: Kit): void {
  const b = k.b;
  // A separate central stair meets the hinged lower yard. The two
  // original stairs either side remain usable on every phase.
  for (const a of [k.b, k.walk]) a.push().translate(hinge.x, 13 - forward * drop / run, 20 - forward).rotateX(yardPitch);
  tread(k, length - moving);
  b.pop();
  k.walk.pop();

  b.push().translate(-1.8, 13, 24.5);
  b.cyl(0.632, 0.731, 0.073, 14, iron);
  b.cyl(0.555, 0.571, 0.064, 14, teal, 0, 0.064, 0);
  b.ring(0.59, 0.039, 5, 14, brass, 0, 0.121, 0);
  b.cyl(0.31, 0.414, 0.193, 8, chestnut, 0, 0.114, 0);
  b.pole(V(-0.584, 0.453, 0), V(0.584, 0.453, 0), 0.135, 10, copper);
  for (const s of SIDES) {
    b.box(0.134, 0.454, 0.24, iron, 0.398 * s, 0.346, 0);
    b.box(0.134, 0.073, 0.253, brass, 0.398 * s, 0.54, 0);
  }
  const close = detail(b, 'near');
  for (let i = -4; i <= 4; i++) {
    b.push().translate(i * 0.062, 0.453, 0).rotateY(PI / 2);
    b.torus(0.183, 0.036, 4, 10, hemp);
    b.pop();
  }
  b.cyl(0.457, 0.528, 0.031, 9, copper, 0, 0.118, 0);
  for (let i = 0; i < 10; i++) {
    b.push().rotateY(i * TAU / 10).box(0.042, 0.034, 0.078, sun, 0, 0.123, 0.531).pop();
  }
  b.push().translate(0, 0.018, 1.048).rotateX(-PI * 0.5);
  caption(b, 'YARD', 0.215, 1.24, ash);
  b.pop();
  b.pole(V(-0.522, 0.453, 0), V(-0.522, 0.856, 0.29), 0.041, 6, iron);
  b.pole(V(-0.522, 0.856, 0.29), V(-0.794, 0.856, 0.29), 0.051, 6, brass);
  close();
  b.pop();
  for (const s of SIDES) {
    const eye = V(hinge.x + s * 1.306, 13.173, hinge.z + 0.126);
    b.box(0.156, 0.266, 0.354, iron, eye.x, eye.y - 0.061, eye.z);
    b.torus(0.093, 0.034, 5, 8, brass, eye.x, eye.y + 0.146, eye.z);
    const pin = V(-1.8 + s * 0.21, 13.31, 24.46);
    const cord = detail(b, 'near');
    stay(b, pin, V(eye.x, eye.y + 0.145, eye.z), 0.267, 0.019, hemp, 7);
    cord();
  }
}

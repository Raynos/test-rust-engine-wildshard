import type { Vector3 } from 'three';
import { aqueduct, millRace, scoop } from './millRace.ts';
import { detail } from '../artDistance.ts';
import { orchardLaunchPost } from './primer.ts';
import { verge } from './verge.ts';
import { orchardEdge } from './orchardEdge.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { PI, TAU, SIDES, V, P, beam, brass, redwood, hemp, stay, bell } from './craft.ts';

/** The rescue crew sling the same red-and-gold web as the lift lines.
 * Keep the crossing surface within a handspan of the platform top. */
export function catchNet(k: Kit, recovery: Vector3, mark = true): void {
  const b = k.at(recovery.x, recovery.y, recovery.z).b;
  const w = 4.5, d = 3;
  for (const s of SIDES) {
    b.box(0.32, 0.27, 2 * d + 0.25, beam, s * (w - 0.16), -0.145, 0);
    b.box(w * 2 + 0.33, 0.27, 0.32, beam, 0, -0.145, s * (d - 0.16));
    b.box(w * 2 + 0.35, 0.13, 0.31, { color: P.red }, 0, -0.072, s * (d - 0.19));
    for (const t of SIDES) {
      const x = s * (w - 0.2), z = t * (d - 0.2);
      b.cyl(0.131, 0.18, 1.42, 7, beam, x, -0.57, z);
      b.cyl(0.18, 0.21, 0.23, 7, brass, x, 0.36, z);
      k.lantern(x, 0.92, z, 1.14);
    }
  }
  for (let i = 0; i < 18; i++) {
    const x = (i - 8.5) * 0.49;
    b.box(0.142, 0.048, 5.76, { color: i % 6 === 0 ? P.brick : P.sail }, x, -0.036, 0);
  }
  for (let j = 0; j < 12; j++) {
    const z = (j - 5.5) * 0.49;
    b.box(8.62, 0.055, 0.132, { color: j % 4 ? P.amber : P.red }, 0, -0.061, z);
    for (let i = j % 2; i < 18; i += 2) {
      const x = (i - 8.5) * 0.49;
      b.box(0.186, 0.061, 0.175, { color: P.ivory }, x, -0.024, z);
    }
  }
  if (!mark) return;
  b.ring(1.24, 0.093, 5, 18, brass, -2.4, 0.033, 0);
  b.ring(1.01, 0.054, 5, 18, { color: 0x83e9ea, kind: 4, emissive: 1.54 }, -2.4, 0.036, 0);
}

/** Crooked braces mirror the bend of apple boughs above the cutting.
 * Keep the shoulders high to allow a turning board through the underpass. */
function arcade(k: Kit, x: number, y: number, z: number, r: number, height: number, high: boolean): void {
  const b = k.at(x, y, z, PI / 2).b;
  const crown = height - (high ? 3.7 : 2.34);
  for (const s of SIDES) {
    const roots = [V(r * s, -1.6, 0), V(r * s, crown, 0),
      V(s * r * 0.79, crown + (height - crown) * 0.61, 0), V(s * r * (high ? 0.48 : 0.55), height - (high ? 0.26 : 0.088), 0), V(0, height, 0)];
    for (let j = 1; j < roots.length; j++) {
      const a = roots[j - 1], b1 = roots[j];
      b.beam(a, b1, high ? 0.47 : 0.28, redwood);
      for (const t of SIDES) {
        const offset = V(0, 0, t * (high ? 0.29 : 0.18));
        b.beam(a.clone().add(offset), b1.clone().add(offset), high ? 0.14 : 0.095, brass);
      }
      if (j < roots.length - 1) b.box(0.47, 0.38, 0.57, beam, b1.x, b1.y, b1.z);
    }
    b.beam(roots[1], V(r * s * 1.13, height + 0.13, 0), 0.18, redwood);
    b.beam(roots[2], V(r * s * 1.19, height + 0.18, 0), 0.13, beam);
    b.beam(roots[3], V(r * s * 0.69, height + 0.5, 0), 0.095, beam);
    if (high) {
      k.solid(r * s, crown / 2, 0, 0.25, crown / 2 + 1, 0.29);
      b.box(0.71, 1.24, 0.68, beam, r * s, 0.21, 0);
      b.box(0.79, 0.18, 0.76, brass, r * s, 0.87, 0);
      k.banner(s * r * 1.04, height - 0.1, -0.13, 1.38, 4.52, P.brick, P.ivory);
      stay(b, roots[4], V(s * r * 1.14, height + 0.16, 0), 0.44);
      k.lantern(s * r, 3.37, -0.49, 1.68);
    } else {
      b.box(0.43, 0.28, 0.44, brass, r * s, 1.04, 0);
      b.box(0.43, 0.17, 0.44, { color: P.sail }, r * s, 3.72, 0);
      k.banner(r * s, crown + 0.42, -0.3, 0.62, 1.93, P.red, P.ivory);
    }
    const hook = V(roots[2].x, roots[2].y, -0.32);
    b.beam(hook, hook.clone().add(V(0, -0.68, 0)), 0.052, beam);
    k.lantern(hook.x, hook.y - 0.89, hook.z, high ? 2.29 : 1.42);
  }
  b.box(r * 2.23, 0.18, 0.24, beam, 0, height + 0.12, 0);
  if (high) {
    b.torus(0.9, 0.14, 5, 18, brass, 0, height + 0.36, -0.09);
    bell(b, 0, height - 0.27, -0.21, 1.49);
    for (const s of SIDES) b.beam(V(0, height + 0.32, 0), V(s * 2.5, height + 1.33, 0), 0.16, redwood);
  }
}

/** A bucket wheel under the second bridge lifts spray into the apple
 * irrigation channels on top. The outboard brass race marks the turn. */
function orchardWheel(z: Zone): void {
  const x = -175.4, y = 249, depth = -2.16, yaw = -0.96;
  const k = z.kit('orchard1').at(x, y, depth, yaw);
  const b = k.b, radius = 5.03;
  const wheel = z.piece((m) => {
    const mb = m.b;
    mb.pole(V(0, 0, -1.39), V(0, 0, 1.39), 0.53, 12, redwood);
    for (const side of SIDES) {
      const w = side * 0.79;
      mb.torus(radius - 0.29, 0.19, 6, 30, beam, 0, 0, w);
      mb.torus(radius - 0.19, 0.077, 5, 30, brass, 0, 0, w * 1.17);
      mb.torus(radius - 0.98, 0.15, 5, 30, redwood, 0, 0, w);
      mb.torus(1.04, 0.125, 6, 16, brass, 0, 0, w);
    }
    for (let j = 0; j < 20; j++) {
      mb.push().rotateZ(TAU * j / 20);
      for (const side of SIDES) {
        const w = side * 0.79;
        if (j % 2 === 0) {
          mb.box(0.21, radius - 0.52, 0.18, redwood, 0, radius * 0.5, w);
          mb.beam(V(0, 2.95, w), V(-1.21, 3.93, w), 0.11, beam);
        }
        mb.box(0.14, 0.87, 0.26, { color: P.amber }, 0, radius - 0.61, w);
        mb.blob(0.12, 0.12, 0.066, 0, brass, 0, radius - 0.28, side * 0.98);
      }
      mb.push().translate(0, radius - 0.21, 0).rotateZ(-0.38);
      mb.box(0.13, 1.16, 1.74, redwood);
      mb.box(0.19, 0.22, 1.79, { color: j % 3 === 0 ? P.red : P.sail }, 0, 0.48, 0);
      mb.box(0.47, 0.11, 1.7, beam, -0.17, -0.53, 0);
      scoop(mb);
      mb.pop().pop();
    }
  });
  wheel.name = 'Orchard • rolling buckets';
  wheel.position.set(x, y, depth);
  wheel.rotation.order = 'YXZ';
  wheel.rotation.y = yaw;
  z.windmills.push(wheel);
  b.pole(V(0, 0, -3.64), V(0, 0, 3.1), 0.26, 10, beam);
  for (const s of SIDES) {
    b.box(1.05, 0.96, 0.62, beam, 0, 0, s * 1.88);
    b.torus(0.51, 0.13, 5, 12, brass, 0, 0, s * 2.21);
    for (const d of SIDES) {
      b.beam(V(0, -0.15, s * 1.88), V(d * 3.3, -6.9, s * 1.88), 0.28, redwood);
    }
    b.box(7.24, 0.33, 0.28, beam, 0, -7, s * 1.88);
    b.beam(V(0, -0.4, s * 1.92), V(0.85, -5.98, s * 1.92), 0.15, beam);
    b.box(0.41, 0.37, 4.1, beam, 3.33 * s, -7.01, 0);
  }
  aqueduct(b);
  millRace(z, wheel);
  // The lowest scoop travels 27 cm below the surface. The gutter and
  // the open end of the tank discharge at opposite ends of this race.
  b.box(7.78, 0.39, 3.55, beam, 0, -5.992, 0);
  b.box(7.771, 0.43, 3.13, { color: 0x77c6bf, kind: 5 }, 0, -5.354, 0);
  b.box(0.185, 0.913, 3.31, redwood, -3.767, -5.524, 0);
  b.box(0.186, 0.711, 3.304, redwood, 3.752, -5.552, 0);
  for (const s of SIDES) {
    b.box(7.81, 0.869, 0.22, redwood, 0, -5.513, s * 1.62);
    b.box(7.866, 0.078, 0.259, brass, 0, -5.068, s * 1.622);
    for (const t of SIDES) {
      b.box(0.339, 0.791, 0.296, redwood, s * 3.351, -6.519, t * 1.82);
      b.beam(V(s * 3.36, -6.95, t * 1.797), V(s * 2.455, -6.062, t * 1.65), 0.133, redwood);
    }
  }
  const trim = detail(b, 'throughMid');
  for (let i = -4; i <= 4; i++) {
    b.box(0.12, 0.113, 3.699, brass, i * 0.872, -6.195, 0);
    for (const s of SIDES) {
      b.box(0.12, 1.057, 0.136, beam, i * 0.872, -5.636, s * 1.743);
      b.box(0.146, 0.132, 0.223, brass, i * 0.872, -5.216, s * 1.74);
    }
  }
  trim();
  const axleFoot = k.world(0, -6.981, 1.89);
  const outerFoot = k.world(0, -6.981, -1.89);
  k.at(0, 0, 0);
  for (const s of SIDES) {
    const heel = s > 0 ? outerFoot : axleFoot;
    const tie = V(s > 0 ? -175.42 : -178.98, 241.9, s > 0 ? 2.77 : 0.33);
    b.beam(heel, tie, 0.331, beam);
    b.beam(heel, tie.clone().add(V(0, 1.681, 0)), 0.19, redwood);
    stay(b, z.pt('orchard1', 5.3, -2.08, 0.17), heel, 0.47, 0.115);
    stay(b, heel, z.pt('kitewick', -50, -18, 0.19), 0.56, 0.115);
  }
}

export function orchardWorks(z: Zone): void {
  const run = z.orchardRun;
  const k = z.kit('orchard1');
  const n = run.recovery;
  catchNet(k, n);
  // The descending board swings in from the wheel side of the bridge.
  // Widen the first arch asymmetrically and clear the rider's head.
  arcade(k, n.x - 3.98, n.y, n.z - 1.22, 5.65, 8.16, false);
  arcade(k, n.x - 0.42, n.y, n.z, 4.43, 7.96, false);
  k.at(n.x, n.y, n.z);
  const west = V(-3.98, 0, -6.87), inner = V(-0.42, 0, -4.43);
  k.b.beam(west, inner, 0.388, redwood);
  k.b.beam(west, V(-3.98, 0, -4.42), 0.368, beam);
  k.b.beam(V(-3.98, 1.77, -6.87), inner, 0.207, beam);
  k.b.beam(V(-3.98, 0.09, -6.87), V(-3.98, 1.45, -4.43), 0.228, redwood);
  for (const s of SIDES) {
    k.at(0, 0, 0);
    k.b.box(8.53, 0.34, 0.34, beam, n.x, n.y, n.z + s * 4.43);
    k.b.beam(V(n.x - 3.98, n.y + 1.76, n.z + s * 4.43), V(n.x - 0.42, n.y, n.z + s * 4.43), 0.2, redwood);
    k.b.beam(V(n.x - 0.42, n.y + 1.76, n.z + s * 4.43), V(n.x + 4.03, n.y, n.z + s * 4.43), 0.2, redwood);
    for (const d of SIDES) {
      k.at(0, 0, 0);
      k.b.beam(V(n.x + s * 4.03, n.y, n.z + d * 2.74), V(n.x + s * 4.03, n.y, n.z + d * 4.49), 0.31, beam);
      const toe = V(n.x + s * 4.03, n.y + 0.1, n.z + d * 4.45);
      const anchor = s > 0 ? z.pt('kitewick', -51, -13 + d * 5) : z.pt('orchard1', 3.9, 1.7 + d * 2.87);
      stay(k.b, toe, anchor, 0.62, 0.085);
    }
  }
  orchardLaunchPost(z);
  orchardWheel(z);
  orchardEdge(z);
  verge(z);
  const entry = z.pt('kitewick', -46, -10.5);
  const arch = z.kit('kitewick');
  arcade(arch, entry.x, entry.y, entry.z, 6.93, 13.46, true);
  for (const s of SIDES) {
    const foot = z.pt('kitewick', -46, -10.5 - s * 6.93);
    arch.b.cyl(0.64, 0.83, 0.84, 8, { color: [0x95544e, 0xe19b75], kind: 2 }, 6.93 * s, foot.y - entry.y - 0.22, 0);
    arch.b.beam(V(6.93 * s, 4.14, 0), V(7.56 * s, foot.y - entry.y - 0.24, 1.72), 0.24, redwood);
    arch.b.beam(V(6.93 * s, 3.96, 0), V(6.93 * s, 3.96, -0.53), 0.092, beam);
    arch.b.pole(V(6.93 * s, 3.96, -0.49), V(6.93 * s, 3.52, -0.49), 0.041, 6, hemp);
  }
}

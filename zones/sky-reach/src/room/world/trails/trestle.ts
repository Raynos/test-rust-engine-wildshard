import type { Vector3 } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Island } from '../island.ts';
import { V, SIDES, beam, brass, redwood } from '../kitewick/craft.ts';
import type { Kit } from '../kit.ts';
import { contact } from './contact.ts';

const pier: Paint = { color: [0x735054, 0xcaac91], kind: KIND.rock, ao: [.46, .948], jitter: .047 };
const jacket: Paint = { color: [0x323544, 0x388a82], kind: KIND.metal, ao: [.76, 1] };
const lacquer: Paint = { color: [0x782834, 0xc74534], grain: true };

/**
 * The old pier carries a king post truss over the Harrowmere cut.
 * Its lower chord rises to daylight beside the taller bank. On the
 * lower side the last two pairs of bents leave a walkable opening.
 */
export function trestle(k: Kit, at: (t: number) => Vector3, bank: Island) {
  const b = k.b, a = at(0), c = at(1);
  const offset = contact(bank);
  const axis = c.clone().sub(a).setY(0).normalize();
  const side = V(-axis.z, 0, axis.x);
  const yaw = Math.atan2(axis.x, axis.z);
  function point(t: number, s: number, up: number) {
    const p = at(t).addScaledVector(side, s);
    p.y += up;
    return p;
  }

  // Load paths go into actual rock. Leave the upper railing and plank
  // profile to the same builder as every other span.
  for (const t of [0, .205, .423]) {
    for (const s of SIDES) {
      const p = point(t, s * .907, -.31);
      const foot = offset(p.x - bank.def.x, p.z - bank.def.z);
      if (foot === null) continue;
      const h = p.y - foot;
      k.solid(p.x, foot + h * .5, p.z, .193, h * .5, .193, 'wood', yaw);
      b.push().translate(p.x, foot, p.z).rotateY(yaw);
      b.box(.349, h, .35, redwood, 0, h * .5, 0);
      b.cyl(.427, .63, 1.061, 7, pier, 0, -.457, 0);
      b.cyl(.426, .453, .117, 7, brass, 0, .576, 0);
      b.box(.392, .452, .396, jacket, 0, .819, 0);
      b.box(.423, .399, .429, jacket, 0, h - .199, 0);
      b.box(.492, .129, .504, brass, 0, h - .363, 0);
      for (const sign of SIDES) {
        b.beam(V(0, h - 1.486, 0), V(0, h - .093 + sign * .577, sign * 1.338), .147, beam);
        const close = detail(b, 'near');
        for (const y of [.851, h - .189]) {
          b.blob(.055, .061, .061, 0, brass, sign * .221, y, 0);
          b.blob(.061, .061, .055, 0, brass, 0, y, sign * .219);
        }
        close();
      }
      b.pop();
    }
    b.beam(point(t, -1.331, -.298), point(t, 1.331, -.298), .297, beam);
    if (t > .3) {
      for (const s of SIDES) {
        const p = point(t, s * 1.174, -1.005);
        k.lantern(p.x, p.y, p.z, 1.243);
        b.pole(p, point(t, s * 1.174, -.313), .034, 5, brass);
      }
    }
  }

  const bottom = (t: number) => -.32 - 1.412 * Math.sin(Math.min(1, t / .723) * Math.PI);
  for (const s of SIDES) {
    let lower = point(0, s, bottom(0)), upper = point(0, s, -.197);
    for (let j = 1; j <= 10; j++) {
      const t = j / 10;
      const low = point(t, s, bottom(t)), high = point(t, s, -.197);
      b.beam(upper, high, .188, redwood);
      if (j <= 7) {
        b.beam(lower, low, .197, lacquer);
        b.beam(low, high, .114, beam);
        b.beam(j % 2 ? lower : upper, j % 2 ? high : low, .096, redwood);
        const near = detail(b, 'near');
        b.push().translate(low.x, low.y, low.z).rotateY(yaw);
        b.box(.238, .287, .273, jacket);
        b.blob(.049, .078, .081, 0, brass, -s * .128, 0, 0);
        b.pop();
        b.beam(upper.clone().addScaledVector(side, s * .099), high.clone().addScaledVector(side, s * .099), .045, brass);
        near();
      }
      lower = low;
      upper = high;
    }
  }
}

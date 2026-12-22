import type { MeshBuilder } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { P, PI, SIDES, V, beam, brass, hemp, redwood, panel, stay } from './craft.ts';
import { envelope } from './envelope.ts';

type Point = ReturnType<typeof V>;

function tackle(b: MeshBuilder, lower: Point, upper: Point, color: number): void {
  const foot = lower.clone().lerp(upper, 0.162);
  const shoulder = lower.clone().lerp(upper, 0.221);
  const crown = lower.clone().lerp(upper, 0.911);
  b.pole(lower, foot, 0.063, 5, beam);
  b.pole(foot, shoulder, 0.107, 6, redwood);
  b.pole(shoulder, upper, 0.043, 5, hemp);
  const end = detail(b, 'throughMid');
  b.pole(crown, upper, 0.078, 6, { color });
  b.pole(foot, foot.clone().lerp(shoulder, 0.187), 0.134, 6, brass);
  b.pole(shoulder, shoulder.clone().lerp(foot, 0.187), 0.134, 6, brass);
  b.pole(lower, lower.clone().lerp(foot, 0.214), 0.119, 6, brass, 0.086);
  end();
}

/** The cargo yard and the opposite raised deck both use this lashing. */
function yards(k: Kit, s: number, t: number): Point {
  const b = k.b;
  const x = s * 4.059, z = t * 6.762;
  b.cyl(0.092, 0.156, 4.819, 7, redwood, x, 0, z);
  b.cyl(0.176, 0.193, 0.473, 7, beam, x, 0.904, z);
  b.cyl(0.126, 0.129, 0.213, 7, brass, x, 4.641, z);
  b.beam(V(x, 4.121, z), V(x, 4.132, z + t * 1.063), 0.112, beam);
  b.beam(V(x, 3.637, z), V(x, 4.127, z + t * 0.712), 0.098, redwood);
  b.cyl(0.033, 0.036, 0.483, 5, hemp, x, 3.648, z + t * 0.942);
  k.lantern(x, 3.183, z + t * 0.942, 1.376);
  const close = detail(b, 'near');
  for (let j = 0; j < 4; j++) {
    b.cyl(0.145, 0.145, 0.052, 7, j === 0 ? brass : hemp, x, 1.366 + j * 0.061, z);
  }
  b.cyl(0.116, 0.118, 0.052, 7, brass, x, 3.491, z);
  b.cyl(0.119, 0.119, 0.076, 7, brass, x, 4.231, z);
  b.blob(0.102, 0.162, 0.102, 0, brass, x, 4.933, z);
  close();
  return V(x, 4.663, z);
}

function pennants(k: Kit, a: Point, c: Point, s: number): void {
  const sag = 0.421;
  const cord = detail(k.b, 'near');
  stay(k.b, a, c, sag, 0.016, hemp, 9);
  cord();
  const flags = detail(k.cloth, 'near');
  const cloth = [P.red, P.sail, P.ivory, 0x448d7e, P.plum];
  for (let i = 0; i < 7; i++) {
    const start = (i + 0.331) / 7;
    const point = (f: number, h: number) => {
      const u = start + (0.075 * f * (1 - h * 0.681));
      const p = a.clone().lerp(c, u);
      p.y -= 4 * sag * u * (1 - u) + h * 0.494;
      p.z += 0.151 * h * h;
      p.x += s * h * (0.257 + 0.156 * Math.sin(i * 1.271));
      return p;
    };
    for (const [lo, hi] of [[0, 0.107], [0.107, 0.781], [0.781, 1]]) {
      panel(k.cloth, point(-0.5, lo), point(-0.5, hi), point(0.5, hi), point(0.5, lo),
        lo === 0 ? P.ivory : cloth[i % 5], lo * 0.257, hi * 0.257);
    }
  }
  flags();
}

/** Fore and aft slings meet structural tapes at real points on the bag.
 * Each triple branches above the two spars. Leave the centre aisle open
 * all the way to the undersurface of the lifting bag. */
export function airFrame(k: Kit): void {
  const b = k.b;
  const onSkin = envelope(k, 11.5, 4.6, 3.6, 8.6, 0xe8a23a, 0xc8482a, 'long');
  for (const s of SIDES) {
    const g = 12 + s * 2;
    const inner = V(3.974 * s, 3.048, 0);
    b.cyl(0.098, 0.143, 3.304, 7, redwood, inner.x, 0, 0);
    b.cyl(0.143, 0.146, 0.126, 7, brass, inner.x, 3.217, 0);
    b.cyl(0.172, 0.181, 0.199, 7, beam, inner.x, 1.076, 0);
    for (const t of SIDES) {
      const post = yards(k, s, t);
      const chain = onSkin(g, 0.49 * t);
      const central = onSkin(g + s, 0.024 * t);
      const limb = onSkin(g + s, 0.32 * t);
      const knee = V(4.182 * s, 5.737, 5.913 * t);
      const foot = V(4.019 * s, 3.248, 0.098 * t);
      tackle(b, V(4.081 * s, 1.094, 7.799 * t), chain, P.brick);
      b.pole(post, knee, 0.058, 5, hemp);
      b.pole(knee, limb, 0.043, 5, hemp);
      b.pole(knee, chain, 0.04, 5, hemp);
      b.pole(knee, knee.clone().lerp(post, 0.116), 0.113, 6, brass);
      const middle = detail(b, 'throughMid');
      b.pole(limb, limb.clone().lerp(knee, 0.173), 0.089, 6, { color: 0x31756d });
      b.pole(central, foot, 0.031, 5, hemp);
      b.pole(central, central.clone().lerp(foot, 0.206), 0.064, 5, { color: P.brick });
      b.pole(limb, foot, 0.032, 5, hemp);
      b.pole(V(4.067 * s, 1.077, 5.859 * t), post, 0.038, 5, hemp);
      b.push().translate(foot.x, foot.y, foot.z).rotateY(PI * 0.5);
      b.torus(0.114, 0.033, 4, 8, brass);
      b.pop();
      middle();
      pennants(k, V(4.089 * s, 2.532, 0), V(4.072 * s, 3.977, 6.773 * t), s);
    }
  }
}

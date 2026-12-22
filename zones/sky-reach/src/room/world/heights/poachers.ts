import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { V, SIDES, TAU, beam, brass, hemp, redwood, laundry } from '../kitewick/craft.ts';
import { stormEgg, quill } from './nest.ts';

const { sin, cos } = Math;

/** One egg is missing from its nest. In the raiders' camp the packing
 * rags and waxed rope are still scattered around the open basket. */
export function stolen(k: Kit) {
  const b = k.b,
    r = new Rng(51737);
  k.crate(0.9).crate(0.7, 1, 0, 0.2, 0.4);
  const red = { color: 0xda4737, grain: true };
  const linen = { color: 0xffd994, finish: 16, sss: 0.26 };
  for (const s of SIDES) b.box(0.942, 0.12, 0.875, beam, 0, -0.056, 0.319 * s);
  b.cyl(0.416, 0.376, 0.11, 11, redwood, 0, 0.9, 0);
  b.push().translate(-0.017, 1.436, -0.065).rotateZ(0.306).rotateX(-0.176);
  stormEgg(b, 171, 0.331, true);
  b.pop();
  k.light(0, 1.736, 0, 2.251, 0x94ddff);
  for (let j = 0; j < 4; j++) b.ring(0.412 + 0.018 * j, 0.034, 5, 17, j === 3 ? red : hemp, 0, 0.995 + 0.051 * j, 0);
  for (const s of SIDES) {
    b.box(0.087, 0.859, 0.113, beam, 0.458 * s, 1.311, -0.227);
    b.box(0.106, 0.068, 0.126, brass, 0.458 * s, 1.711, -0.227);
    b.beam(V(s * 0.458, 1.748, -0.227), V(s * 0.11, 2.132, -0.177), 0.081, hemp);
  }
  b.torus(0.096, 0.027, 5, 10, brass, 0, 2.138, -0.177);
  b.box(0.428, 0.227, 0.041, beam, 0, 1.218, 0.474);
  b.box(0.362, 0.148, 0.044, red, 0, 1.221, 0.487);
  const near = detail(b, 'near');
  for (let i = 0; i < 16; i++) {
    const a = (i * TAU) / 16;
    b.beam(V(0.397 * cos(a), 0.973, 0.397 * sin(a)), V(0.457 * cos(a), 1.189, 0.457 * sin(a)), 0.028, redwood);
    if (i % 2 === 1)
      b.beam(
        V(0.457 * cos(a), 1.188, 0.457 * sin(a)),
        V(0.441 * cos(a + 0.401), 1.068, 0.441 * sin(a + 0.401)),
        0.019,
        hemp,
      );
  }
  for (let j = 0; j < 27; j++) {
    const a = TAU * r.next(),
      dy = r.range(0.021, 0.103);
    b.beam(
      V(0.351 * cos(a), 1.042, 0.351 * sin(a)),
      V(0.497 * cos(a + 0.32), 1.156 + dy, 0.497 * sin(a + 0.32)),
      0.017,
      linen,
    );
  }
  for (const s of SIDES) {
    b.beam(V(-0.009, 1.167, 0.517), V(0.123 * s, 1.273, 0.517), 0.027, linen);
    b.beam(V(0.024 * s, 1.262, 0.517), V(0.093 * s, 1.307, 0.517), 0.015, linen);
  }
  near();
  for (let i = 0; i < 4; i++) b.ring(0.194 + i * 0.009, 0.034, 5, 16, hemp, 1.041, 0.739 + i * 0.053, 0.152);
  quill(b, V(0.741, 0.748, 0.026), V(1.231, 1.041, 0.289), V(1.558, 1.172, 0.273), 0.116, 0x305381, true);
  laundry(
    b,
    V(0.904, 0.709, 0.47),
    V(1.184, 0.709, 0.423),
    V(1.249, 0.119, 0.491),
    V(0.954, 0.047, 0.613),
    red.color,
    0.01,
    0.214,
  );
}

export function shedFeather(z: Zone, k: Kit, i: number) {
  const terrain = z.isl('aerie');
  const foot = k.world(0, 0, 0);
  const sample = (x: number, h: number, d: number) => {
    const p = k.world(x, 0, d);
    return V(x, (terrain.topY(p.x, p.z) ?? foot.y) - foot.y + h, d);
  };
  const a = sample(-0.474, -0.039, 0),
    u = sample(0.024, 0.286, 0.067),
    c = sample(0.643, 0.234, 0.144);
  k.b.pole(a.clone(), u.clone().lerp(c, 0.073), 0.012, 5, hemp, 0.006);
  const end = detail(k.b, 'throughMid');
  quill(k.b, a, u, c, 0.157, 0x324f92, i % 3 === 0);
  end();
}

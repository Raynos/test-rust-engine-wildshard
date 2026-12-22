/** The raiders stacked their powder on a raised shelf above the
 * damp meadow. Each cask is bound on its own, even the two lashed
 * against the false bottom above the first row. */
import { iron, oak, sew, ink, bone, honey } from '../camp/thread.ts';
import { SIDES, V, PI, hemp, beam, redwood, brass } from '../kitewick/craft.ts';
import { slope } from '../mill/pasture.ts';
import type { Zone } from '../zone.ts';
import { standard } from './redStandard.ts';

export function powderStore(z: Zone) {
  const k = z.put('skyfold', 14.6, 7.2, 0.5, 4),
    b = k.b;
  const ground = slope(k, z.isl('skyfold'));
  let deck = 0.19;
  for (const s of SIDES) for (const t of SIDES) deck = Math.max(deck, ground(s * 2.238, t * 1.214, 0.174).y);
  const rear = deck + 3.077,
    front = deck + 2.272;
  // Narrow hexagonal piers, surveyed separately across the bank.
  for (const s of SIDES) {
    for (const t of SIDES) {
      const p = ground(s * 2.311, t * 1.477, -0.52);
      const y = t < 0 ? rear : front;
      b.pole(p, V(p.x, y + 0.214, p.z), 0.108, 7, oak, 0.077);
      k.solid(p.x, (p.y + y) * 0.5, p.z, 0.088, (y - p.y) * 0.5, 0.09);
      b.cyl(0.147, 0.183, 1.013, 7, iron, p.x, p.y, p.z);
      b.cone(0.129, 0.21, 7, brass, p.x, y + 0.152, p.z);
      b.beam(V(p.x, y - 0.624, p.z), V(p.x * 0.726, y - 0.019, p.z), 0.089, oak);
      b.beam(V(p.x, deck - 0.311, p.z), V(p.x * 0.883, deck - 0.128, p.z * 0.629), 0.144, redwood);
      for (let j = 0; j < 6; j++) b.ring(0.108, 0.022, 4, 7, hemp, p.x, y - 0.031 - 0.038 * j, p.z);
    }
    const y = s < 0 ? rear : front;
    b.pole(V(-2.715, y - 0.012, s * 1.477), V(2.712, y - 0.012, s * 1.477), 0.074, 7, beam);
    b.pole(V(s * 2.312, rear - 0.084, -1.477), V(s * 2.312, front - 0.084, 1.477), 0.074, 7, redwood);
    b.pole(V(s * 2.611, front - 0.052, 1.477), V(s * 2.611, front - 0.314, 1.477), 0.021, 5, iron);
    k.lantern(s * 2.611, front - 0.532, 1.477, 1.091, 0xff6331);
    for (const x of [-1.97, 0, 1.97]) {
      const a = ground(x, s * 0.973, -0.391);
      b.beam(a, V(x, deck - 0.121, a.z), 0.271, beam);
    }
    b.box(4.629, 0.193, 0.229, redwood, 0, deck - 0.197, s * 0.957);
  }
  for (let j = 0; j < 12; j++) b.box(0.369, 0.119, 2.436, j % 5 === 3 ? beam : oak, (j - 5.5) * 0.377, deck - 0.063, 0);
  k.solid(0, deck - 0.373, 0, 2.233, 0.365, 1.245);
  const keg = (x: number, y: number, h: number, s: number) => {
    k.barrel(x, y, h, s);
    b.cyl(0.384 * s, 0.384 * s, 0.162 * s, 14, { color: 0xb73526, grain: true }, x, y + 0.342 * s, h, true);
    b.cyl(0.091, 0.081, 0.06, 7, brass, x, y + 0.849 * s, h);
  };
  for (let i = 0; i < 7; i++) keg(((i % 4) - 1.5) * 1.071, deck, -0.517 + Math.floor(i / 4) * 1.041, 1.152);
  k.crate(0.874, 1.619, deck, 0.502, -0.024);
  b.box(2.401, 0.094, 1.591, beam, 0, deck + 1.041, 0);
  for (const s of SIDES) {
    keg(0.542 * s, deck + 1.088, 0, 1.067);
    const a = V(1.162 * s, deck + 0.037, 1.223),
      p = V(0.592 * s, deck + 2.001, 0.311),
      q = V(0.592 * s, deck + 2.001, -0.309);
    b.pole(a, p, 0.036, 6, hemp);
    b.pole(p, q, 0.036, 6, hemp);
    b.pole(q, V(1.162 * s, deck + 0.037, -1.217), 0.036, 6, hemp);
    b.torus(0.1, 0.023, 5, 9, brass, a.x, deck - 0.017, a.z);
  }
  // Water runs down the striped bolts. Each sags between the two rails,
  // from a tied back corner to a loose pointed valance.
  const { sin } = Math;
  for (let j = 0; j < 7; j++) {
    const x = (u: number) => (j + u - 3.5) * 0.743;
    const run = (u: number, v: number) =>
      V(x(u), rear + 0.078 + (front - rear) * v - (0.142 + 0.044 * sin(PI * u)) * sin(PI * v), 2.954 * (v - 0.5));
    const dye = j === 1 || j === 5 ? ink : j === 3 ? 0x82223c : 0xc84929;
    sew(k.cloth, 5, 11, run, dye, 0.119, 0.937);
    const hem = (u: number, v: number) =>
      V(
        x(u),
        front + 0.079 - (0.204 + 0.211 * (1 - Math.abs(2 * u - 1))) * v,
        1.477 + v * (0.112 + 0.047 * sin(u * PI * 4)),
      );
    sew(k.cloth, 8, 3, hem, dye, 0.138, 0.854, true);
    sew(k.cloth, 8, 1, (u, v) => hem(u, 0.79 + v * 0.113).add(V(0, 0, 0.012)), j === 3 ? honey : bone, 0.018, 0.961, true);
    if (j !== 6) b.pole(run(1, 0), run(1, 0.034), 0.017, 4, hemp);
    if (j === 0 || j === 6)
      sew(
        k.cloth,
        6,
        7,
        (u, v) => V(x(u), rear + 0.076 - v * (1.944 + 0.301 * sin(u * PI)), -1.477 - 0.081 * sin(u * PI) * v),
        ink,
        0.177,
        0.622,
        true,
      );
  }
  standard(z.put('skyfold', 18.4, 9.5, 0.23, 1.5), 9, true);
}

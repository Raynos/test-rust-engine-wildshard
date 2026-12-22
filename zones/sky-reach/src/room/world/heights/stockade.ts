/** Driftwood stripped and bound in threes. The raiders left a narrow
 * gap between the ties to get to the edge of the island on foot. */
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { SIDES, V, brass, hemp, redwood } from '../kitewick/craft.ts';
import { bone, hide, ink, iron, oak, sew, wine } from '../camp/thread.ts';

const { sin, cos } = Math;

function colours(k: Kit, i: number, high: number, gate: boolean) {
  const b = k.b,
    c = k.cloth;
  const foot = high - 0.529,
    tip = gate ? high + 3.237 : high + 1.236;
  b.pole(V(0, foot, 0), V(0, tip, 0), 0.119, 6, oak, 0.072);
  b.pole(V(0.053, tip - 0.112, -0.89), V(0.053, tip - 0.112, 0.896), 0.054, 5, oak);
  b.cyl(0.103, 0.101, 0.236, 6, brass, 0, tip - 0.003);
  const work = detail(b, 'throughMid');
  for (const s of SIDES) {
    b.pole(V(0, foot, 0), V(0, tip - 0.11, 0.82 * s), 0.029, 4, hemp);
    b.pole(V(0.051, tip - 0.143, 0.721 * s), V(0.051, tip - 0.143, 0.869 * s), 0.088, 5, hemp);
  }
  work();
  const fabric = detail(c, 'throughMid');
  const len = gate ? 4.287 : 2.127;
  const at = (u: number, v: number) => {
    const a = 2 * u - 1;
    const drop = (len - 0.286 * (1 - Math.abs(a)) ** 3) * v;
    return V(
      0.167 + 0.194 * v + 0.107 * v * sin(i * 1.42 + v * 4.72 + u * 5),
      tip - 0.143 - drop,
      0.692 * a + 0.174 * v * v * cos(i * 2.41 + 3.765 * v),
    );
  };
  const cuts = [0, 0.072, 0.154, 0.65, 0.724, 0.891, 1];
  const cloth = [wine, 0xffad43, 0xd32d23, bone, ink, 0xcc3028];
  for (let j = 0; j < cuts.length - 1; j++) {
    const a = cuts[j],
      h = cuts[j + 1] - a;
    sew(c, 6, j === 2 ? 5 : 2, (u, t) => at(u, a + t * h), cloth[j], 0.076, 0.84);
  }
  for (const s of SIDES) {
    sew(
      c,
      2,
      6,
      (u, v) => {
        const p = at(0.5 + s * (0.053 + 0.31 * u) * (1 - 0.991 * v), 0.25 + 0.344 * v);
        p.x += 0.027;
        return p;
      },
      ink,
      0.062,
      0.91,
    );
  }
  fabric();
}

export function stakes(k: Kit, i: number, h: number) {
  const b = k.b;
  const gate = i === 0 || i === 21;
  const torn = !gate && (i === 8 || i === 16);
  const cap = h - 0.306;
  const boards = i % 4 === 0 ? redwood : oak;
  for (const j of [-1, 0, 1]) {
    const lean = (0.116 + 0.047 * sin(i * 0.55 + j)) * j;
    const top = cap + (j === 0 ? -h * 0.099 : 0.293 * cos(i * 1.05 + j)) - (torn && j === 1 ? 0.639 : 0);
    const x = 0.017 + 0.058 * cos(i * 2.11 + j * 3.02),
      z = j * 0.947;
    const seat = V(-x, -0.904, z);
    const point = V(x, top, z + lean);
    b.pole(seat, point, 0.358, 7, j === 0 ? oak : boards, 0.265);
    b.pole(
      point,
      V(x + 0.114, top + (j === 0 ? 0.172 : 0.611), z + lean * 1.131),
      0.268,
      6,
      { color: [0x996045, 0xe7ae69] },
      0.014,
    );
    const near = detail(b, 'near');
    const u = (top - 0.795) / (top + 0.904),
      v = (top + 0.508) / (top + 0.904);
    b.pole(seat.clone().lerp(point, u), seat.clone().lerp(point, u + 0.039), 0.351, 6, hide);
    b.pole(seat.clone().lerp(point, v), seat.clone().lerp(point, v + 0.025), 0.292, 6, iron);
    if (j !== 0) {
      const scar = V(0.301, top - 0.024, z + lean);
      b.beam(scar, V(0.309, top - 0.292, z + lean - 0.061 * (i % 2)), 0.019, hemp);
    }
    near();
  }
  const tie = torn ? 1.605 : cap - 0.923;
  b.beam(V(0.287, tie - 0.081, -1.493), V(0.301, tie + 0.081, 1.473), 0.173, redwood, 0.247);
  b.beam(V(-0.328, 0.673, -1.372), V(-0.331, 0.699, 1.389), 0.154, oak, 0.212);
  const near = detail(b, 'near');
  for (const s of SIDES) {
    const z = s * 1.013,
      t = tie + 0.054 * s;
    b.box(0.234, 0.329, 0.313, iron, 0.355, t, z);
    b.box(0.072, 0.104, 0.089, brass, 0.472, t, z);
    b.pole(V(-0.197, 0.451, z - 0.224), V(-0.442, 0.797, z + 0.143), 0.057, 4, hemp);
    b.pole(V(-0.438, 0.813, z - 0.197), V(-0.284, 0.411, z + 0.174), 0.054, 4, hemp);
  }
  b.beam(V(-0.352, 0.761, -0.948), V(-0.334, tie, 1.014), 0.102, redwood);
  near();
  if (gate || i % 6 === 4) colours(k, i, cap, gate);
  k.solid(0, 1.8, 0, 0.35, 2.2, 1.6);
}

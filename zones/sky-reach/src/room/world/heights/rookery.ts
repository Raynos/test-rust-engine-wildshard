import type { Vector3 } from 'three';
import { canopy } from '../../render/canopy.ts';
import { SPRIG } from '../../render/leafAtlas.ts';
import { Rng } from '../../util/rng.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import type { Zone } from '../zone.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { stem } from '../growth.ts';
import { V, TAU } from '../kitewick/craft.ts';
import { shell, basalt, salt, fault, flutes, rib, splinter } from './chalk.ts';
import { eyrie } from './nest.ts';

type P = Vector3;
const { cos, sin } = Math;
const round = (a: number, y: number, r: number) => V(cos(a) * r, y, sin(a) * r);

function root(b: MeshBuilder, points: P[], radius: number, limb = false) {
  stem(
    b,
    points.map((v) => v.clone().applyMatrix4(b.m)),
    {
      r: radius,
      end: radius * (limb ? 0.18 : 0.047),
      sides: limb ? 8 : 5,
      colour: limb ? 0x5e3836 : 0x754231,
      tip: limb ? 0xd39651 : 0x9f663d,
      twist: 1.21,
      grain: 8,
      rib: 0.17,
    },
  );
}

function bracket(b: MeshBuilder, r: Rng, at: P, len: number, w: number, a: number, pale = false) {
  const trail = [];
  const u = r.range(0.5, 1.22);
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const span = (1 - Math.exp(-t * 3)) * w * 2.11;
    const dx = span * cos(a) + w * 0.47 * sin(t * 6.2);
    trail.push(at.clone().add(V(dx + len * 0.11 * t * t, -t * len, span * sin(a) + w * 0.773 * sin(t * 4.8))));
  }
  const vines = canopy(b);
  const across = V(cos(a), 0.36, sin(a)).transformDirection(b.m);
  for (let i = 0; i < 6; i++) {
    const s = trail[i];
    const p = s.clone().add(round(a + (i % 2 ? -0.86 : 0.94), -w * (i + 2.74), u * w * 3.71));
    const tile = i > 3 ? SPRIG.willow : SPRIG.ivy;
    vines.spray(
      s.clone().applyMatrix4(b.m),
      p.applyMatrix4(b.m),
      w * r.range(4.37, 6.9),
      r.range(-1.2, 1.2),
      across,
      pale ? 0x9db9a2 : i % 2 ? 0xeab83d : 0xb99b35,
      0.913,
      tile,
      0.233,
      0,
      0.33,
    );
  }
  root(b, trail, w);
}

/** Five landward columns. The broken bases stay within the old nest
 * footprints. Heavy branches lock the wattle down into the limestone. */
export function highCradle(k: Kit, i: number, h: number) {
  const b = k.b,
    r = new Rng(i * 1787 + 173);
  const tone = i % 2 ? basalt : shell;
  const ice = r.range(-0.22, 0.19),
    t = h * r.range(0.36, 0.52);
  const wall = rib(
    b,
    r,
    [
      [0, -1.581, 0, 1.981, 1.791],
      [0.162, 0.644, 0.196, 1.753, 1.66],
      [ice, t - 0.831, -0.21, 1.426],
      [ice, t, 0.297, 1.611, 1.72],
      [ice, t + 0.381, 0.33, 1.473],
      [0.049, Math.max(t + 0.623, h - 1.67), -0.098, 1.471],
      [0, h - 1.126, 0, 1.681],
      [0, h - 0.877, 0, 1.764],
      [0, h - 0.553, 0, 1.46],
    ],
    tone,
    11,
  );
  flutes(b, r, wall, 0.327, 24, i % 2 ? salt : shell, 0);
  fault(b, r, wall, 3, shell, 0.251, 0.63);
  fault(b, r, wall, 7, tone, 0.263, 0.45);
  for (let j = 0; j < 3; j++) {
    const a = j * 1.927 + 0.663;
    const crown = round(a, h - 0.812, 1.914);
    root(
      b,
      [
        crown.clone(),
        round(a + 0.26, h * 0.793, 1.728),
        round(a - 0.155, h * 0.534, 1.827),
        round(a - 0.174, h * 0.357, 1.811),
        round(a + 0.061, h * 0.07, 1.639),
        round(a + 0.276, -0.461, 1.891),
      ],
      0.199,
      true,
    );
    const before = round(a + 0.081, h * 0.062, 1.794);
    root(b, [before, round(a + 0.41, 0.091, 2.166), round(a + 0.499, -0.541, 2.569)], 0.126);
    bracket(b, r, crown, h * r.range(0.271, 0.809), r.range(0.09, 0.142), a);
  }
  for (let j = 0; j < 5; j++) {
    const phase = 1.221 * j + 0.37;
    const head = round(phase, h - 0.127, r.range(2.175, 2.603));
    const p1 = round(phase - 0.27, h - 1.399, 1.831);
    root(b, [round(phase, h - 2.13, 1.207), p1, round(phase - 0.064, h - 0.682, 2.187), head], 0.228, true);
    if (j % 2 === 1) bracket(b, r, round(phase, h - 0.79, 1.906), h * r.range(0.368, 0.779), 0.117, phase);
  }
  const near = detail(b, 'throughMid');
  for (let j = 0; j < 9; j++) {
    const a = (TAU * j) / 9;
    const h1 = r.range(0.771, t * 1.44);
    splinter(b, r, round(a, -0.81, 1.494), round(a + ice, h1, 1.57), r.range(0.29, 0.501), j % 3 ? shell : salt);
  }
  near();
  b.push().translate(0, h, 0);
  // The central clutch opens in hatching.ts, facing the basket.
  eyrie(b, i, 1, i===0?0:3);
  b.pop();
  k.light(0, h + 0.3, 0, 2.6, 0x91efff);
  k.solid(0, h * 0.5 - 0.3, 0, 1.6, h * 0.5, 1.6, 'stone');
  k.walk.cyl(2.191, 1.722, 0.411, 12, { color: 0 }, 0, h - 0.695, 0);
}

function onCliff(k: Kit, centre: P, yaw: number, n: number, size: number, eggs: number) {
  k.b.push().translate(centre.x, centre.y, centre.z).rotateY(yaw);
  eyrie(k.b, n, size, eggs);
  k.b.pop();
  k.walk.cyl(size * 2.144, size * 1.582, 0.698 * size, 13, { color: 0 }, centre.x, centre.y - 0.952 * size, centre.z);
  if (eggs) k.light(centre.x, centre.y + 0.88, centre.z, 3.26, 0xb6eee7);
}

/** Through the arch a boarding hawk sees the Heights Dock. The air
 * coming from there is west of the outcrop, climbing by its lower nest. */
export function cliffNests(z: Zone) {
  const k = z.put('aerie', 0, 0),
    b = k.b,
    r = new Rng(451986);
  const bridge = rib(
    b,
    r,
    [
      [5.0, -30.0, -10.0, 3.74, 5.227],
      [9.2, -28.43, -15.31, 5.62, 5.64],
      [13.746, -25.156, -20.127, 5.477, 6.73],
      [19.156, -21.853, -24.355, 5.157, 6.8],
      [24.083, -18.381, -29.446, 5.55, 6.6],
      [26.599, -16.328, -32.297, 4.331, 4.773],
      [27.3, -14.12, -33.76, 3.571, 4.183],
      [27.0, -9.89, -34.06, 3.142, 3.337],
      [26.7, -9.12, -34.16, 3.961, 4.3],
      [26.76, -8.44, -34.16, 3.621, 3.831],
      [26.3, -5.13, -34.56, 2.819, 3.14],
      [27.01, -2.0, -35.24, 2.217, 2.381],
      [26.88, -0.11, -35.44, 2.583, 2.782],
      [26.88, 0.577, -35.44, 3.177, 3.047],
      [26.94, 1.04, -35.5, 2.781],
    ],
    basalt,
    14,
    k.walk,
  );
  for (const i of [2, 4, 8, 9, 13]) fault(b, r, bridge, i, i % 2 ? salt : shell, r.range(0.61, 0.956));
  flutes(b, r, bridge, 1.097, 74, salt);
  const far = V(26.94, 2.147, -35.5);
  onCliff(k, far, -2.081, 17, 1.44, 3);
  // Remnant of the cave roof. Keep the open face towards the wind.
  const shoulder = rib(
    b,
    r,
    [
      [18.67, -10.789, -21.411, 5.116, 4.959],
      [21.05, -7.95, -27.145, 4.478, 5.662],
      [22.432, -7.216, -29.612, 4.973, 4.41],
      [23.732, -6.05, -30.596, 4.181, 4.516],
      [24.773, -4.577, -32.202, 3.408, 3.781],
      [24.711, -3.271, -33.387, 2.94, 3.32],
    ],
    shell,
    10,
    k.walk,
  );
  fault(b, r, shoulder, 3, salt, 0.684);
  flutes(b, r, shoulder, 0.806, 27, basalt, 0);
  const toe = rib(
    b,
    r,
    [
      [15.89, -24.817, -22.072, 3.411, 4.591],
      [20.128, -20.873, -29.686, 4.821, 4.286],
      [21.017, -18.375, -32.494, 3.174, 4.031],
      [21.741, -17.657, -34.239, 3.764, 4.219],
      [21.612, -15.495, -36.16, 2.684, 3.31],
      [21.669, -12.36, -37.187, 2.31, 2.688],
      [22.241, -10.2, -38.187, 1.956, 2.109],
      [22.132, -9.307, -38.202, 2.317, 2.741],
      [22.288, -8.172, -38.532, 2.487],
    ],
    salt,
    11,
    k.walk,
  );
  flutes(b, r, toe, 0.713, 29, shell, 0);
  fault(b, r, toe, 3, shell, 0.831);
  fault(b, r, toe, 7, basalt, 0.539);
  onCliff(k, V(22.02, -7.008, -38.69), -1.369, 19, 1.21, 1);
  for (let i = 0; i < 10; i++) {
    const a = (TAU * i) / 10;
    const from = round(a, -3.371, 1.971).add(far);
    const to = round(a + 0.469, -0.451, 3.553).add(far);
    root(
      b,
      [from, round(a - 0.247, -2.323, 2.971).add(far), round(a + 0.137, -1.327, 3.947).add(far), to],
      r.range(0.23, 0.467),
      true,
    );
    if (i % 2 === 0) bracket(b, r, to.clone(), r.range(3.22, 9.31), 0.192, a, i % 3 === 1);
  }
  // Older chalk spikes on the sheer side of the arch.
  for (let j = 0; j < 8; j++) {
    const a = r.range(-1.48, 1.626),
      len = r.range(1.7, 3.56);
    const top = V(26.918 + cos(a) * len, 0.493 - r.range(2, 10), -35.479 + sin(a) * len);
    const low = V(23.341 + cos(a) * 3.16, top.y - r.range(8, 15), -29.225 + sin(a) * 3.2);
    splinter(b, r, low, top, r.range(0.839, 1.952), j % 3 === 1 ? shell : salt, 7);
  }
  // Pale hanging stone teeth give a ragged edge to the underside.
  for (let i = 0; i < 14; i++) {
    const j = r.int(1, 5),
      m = r.int(0, 13);
    const p = bridge[j][m];
    const tip = p.clone().add(V(-1.298, r.range(-6.2, -1.991), 1.83));
    const hero = r.range(0.538, 1.417);
    rib(
      b,
      r,
      [
        [tip.x, tip.y, tip.z, 0.11],
        [tip.x + 0.418, tip.y + 0.617, tip.z - 0.213, hero * 0.593],
        [p.x - 0.624, p.y - 0.82, p.z + 1.241, hero],
        [p.x, p.y, p.z, hero * 0.876],
        [p.x + 0.711, p.y + 0.53, p.z - 0.647, 0.21],
      ],
      i % 2 ? basalt : salt,
      7,
    );
    if (i % 4 === 0) bracket(b, r, p.clone(), r.range(2.437, 5.416), 0.238, -1.128);
  }
  // The splintered tree bearing the lower clutch grew right out of the cliff.
  for (let j = 0; j < 4; j++) {
    const x = 3.424 * j - 4.761;
    const ends = V(10.954 + j * 1.97, -10.661 + 1.11 * j, -32.624 - 0.334 * j);
    const tip = V(16.88 + j * 1.08, -11.11 + 1.411 * j, -37.235 - j * 0.817);
    root(
      b,
      [
        V(x, -17.746, -11.717),
        V(x - 0.759, -20.272, -18.886),
        V(x + 2.842, -18.553, -25.487),
        V(x + 5.06, -15.867, -29.6),
        ends,
        tip,
        V(21.631, -7.403, -39.03),
      ],
      1.124 - 0.11 * j,
      true,
    );
    bracket(b, r, ends.clone(), 3.31 + j, 0.224, -1.143 - j * 0.271, j % 3 === 0);
    bracket(b, r, tip.clone(), r.range(5.28, 9.144), 0.211, -1.7 + j * 0.21);
    root(
      b,
      [tip.clone(), tip.clone().add(V(-1.418, 0.362, -0.281)), tip.clone().add(V(-2.174, 0.797, -0.879))],
      0.451,
      true,
    );
  }
  // An empty shelf, lower and westward of the return.
  const spare = V(-7.391, -10.823, -25.227);
  onCliff(k, spare, 1.02, 20, 1.091, 0);
  for (let j = 0; j < 6; j++) {
    const p = round(j * 1.107, -0.423, 2.39).add(spare);
    const f = p.clone().add(V(-0.51, -1.018, 1.327));
    root(b, [V(-2.861, -20.028, -12.23), V(-5.381, -18.339, -18.33), f, p], r.range(0.38, 0.921), true);
    if (j % 2) bracket(b, r, p.clone(), r.range(4.77, 7.1), 0.166, -1.51, true);
  }
}

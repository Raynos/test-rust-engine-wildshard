import { stem } from '../growth.ts';
import { eyrie } from './nest.ts';
/** The organ at Galespine. The shafts stand on a fault from west to
 * east. Each has a brass sounding collar fed by a single harp wire. */
import type { Vector3 } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { brass, V, TAU, laundry } from '../kitewick/craft.ts';
import type { Kit } from '../kit.ts';
import { basalt, shell, rib, fault, splinter, flutes } from './chalk.ts';
import type { Chalk } from './chalk.ts';

export type Voice = { center: Vector3; r: number };
export const patina: Paint = { color: [0x23333e, 0x598081], kind: KIND.metal };
export const enamel: Paint = { color: [0x104254, 0x148998], kind: KIND.metal };
export const amber: Paint = { color: [0x8c4125, 0xd98132], kind: KIND.metal };

const blue: Chalk = { shade: 0x342b48, colour: 0x706679, light: 0xa29eae, white: 0xf4d7b2 };
const sun: Chalk = { shade: 0x604252, colour: 0xb78a74, light: 0xe8ceb1, white: 0xfff7d4 };
const { sin, cos } = Math;
const polar = (a: number, y: number, w: number) => V(w * cos(a), y, w * sin(a));

export function resonator(k: Kit, i: number, h: number, r: number, lean: number): Voice {
  const b = k.b,
    rng = new Rng(41227 + i * 7123);
  const stone = i % 3 === 1 ? blue : i % 3 === 2 ? basalt : shell;
  const a = lean * 8;
  const p = h * 0.613;
  const x = lean * h * 0.429,
    z = 0.22 * cos(i);
  // The fracture runs diagonally between alternating ledges. A few teeth
  // on the windward side rise as high as the main spine of each crag.
  const wave = rng.range(0.447, 1.061);
  const peak = i === 4 ? h * 1.35 : h * (0.964 + 0.127 * cos(i * 1.7));
  const cap = 0.421 + 0.197 * sin(i * 1.84);
  const rise = peak - p;
  const body = rib(
    b,
    rng,
    [
      [0, -4.084, 0, r * 1.082, r * 1.053],
      [0.168, 0.103, -0.106, r * 0.87, r * 0.931],
      [-0.014, h * 0.173, 0.117, r * 0.773, r * 0.722],
      [0.077, h * 0.197, 0.128, r * 0.924, r * 0.829],
      [0.04 + a * 0.173, h * 0.294, 0.03, r * 0.803, r * 0.737],
      [x - 0.117, h * 0.413, 0.02, r * 0.682, r * 0.721],
      [x - 0.199, h * 0.437, 0.061, r * 0.752, r * 0.734],
      [x + 0.176, p - 0.647, z - 0.081, r * 0.457, r * 0.424],
      [x, p - 0.289, z, r * 0.526, r * 0.565],
      [x, p + 0.278, z, r * 0.502, r * 0.521],
      [x + 0.174, p + 0.331 * rise, z - 0.142, r * 0.596, r * 0.433],
      [x + 0.177, p + 0.554 * rise, z + 0.114, r * 0.391],
      [x + 0.307, p + 0.647 * rise, z + 0.128, r * 0.423, r * 0.394],
      [x - 0.093, p + 0.91 * rise, z + 0.217, r * 0.244],
      [x - 0.273, peak, z + 0.21, r * 0.108, r * cap * 0.29],
    ],
    stone,
    9,
    k.walk,
  );
  for (const j of [3, 6, 10, 12]) fault(b, rng, body, j, j % 3 === 0 ? sun : blue, rng.range(0.33, 0.696), 0.413);
  flutes(b, rng, body, 0.438, 24, sun);
  for (let j = 0; j < 11; j++) {
    const u = j * 2.399 + 0.198 * i;
    const toe = polar(u, -2.57, r * 0.603);
    const head = polar(u + 0.096, h * rng.range(0.116, 0.53), r * rng.range(0.533, 0.864));
    splinter(b, rng, toe, head, r * rng.range(0.118, 0.344), j % 3 === 1 ? sun : stone);
  }
  for (let j = 0; j < 6; j++) {
    const theta = j * 2.287 + i;
    const root = polar(theta, h * 0.291, r * 0.215).add(V(x, 0, z));
    const head = polar(theta + 0.088, peak * (0.747 + 0.163 * cos(i + j * wave)), r * rng.range(0.311, 0.743)).add(
      V(x, 0, z),
    );
    const wall = splinter(b, rng, root, head, r * (j === 1 ? 0.303 : rng.range(0.098, 0.191)), j % 2 ? stone : sun);
    if (j % 2 === 1) fault(b, rng, wall, 2, sun, 0.15, 0.576);
  }
  if (i === 2 || i === 4 || i === 7) {
    const a = 1.11 + i;
    const prom = polar(a, peak + 0.262, r * 0.561).add(V(x, 0, z));
    splinter(b, rng, V(x, p + 0.539, z), prom, r * 0.398, blue, 8);
    for (let j = 0; j < 3; j++) {
      const point = prom.clone().add(V(j * 0.163 - 0.166, -j * 0.622 - 0.294, 0.126));
      splinter(b, rng, V(x + 0.321, p + 1.192, z), point, 0.383, sun, 6);
    }
    const per = V(prom.x, peak - 0.162, prom.z);
    b.pole(per, per.clone().add(V(-0.181, 2.224, 0.33)), 0.081, 7, amber, 0.036);
    for (let j = 0; j < 4; j++) {
      const p = per.clone().add(V(-0.113, 2.186 - j * 0.211, 0.289));
      const q = p.clone().add(V(2.851 - j * 0.378, 0.361, 0.623));
      laundry(
        b,
        p,
        q,
        q.clone().add(V(-0.423, -0.272, -0.047)),
        p.clone().add(V(0, -0.214, 0)),
        j === 1 ? 0xffd468 : j === 3 ? 0xd34538 : 0xffedce,
        0.02,
        0.661,
      );
    }
  }
  const radius = r * 0.873;
  b.push().translate(x, p, z);
  // Sounding aperture. The upper and lower rails sandwich a clear gap,
  // with fretted wings tied by stays to the iron around the stone.
  b.cyl(radius * 0.902, radius * 0.961, 0.691, 15, patina, 0, -0.357, 0);
  for (const s of [-1, 1]) {
    b.ring(radius, 0.095, 5, 19, amber, 0, s * 0.239, 0);
    b.ring(radius, 0.053, 5, 19, brass, 0, s * 0.148, 0);
  }
  const end = detail(b, 'throughMid');
  for (let j = 0; j < 10; j++) {
    const t = (TAU * j) / 10 + 0.22;
    const base = polar(t, -0.641, r * 0.423);
    const rim = polar(t, -0.171, radius * 1.011);
    b.pole(base, rim, 0.061, 5, amber);
    b.pole(rim, polar(t, 0.226, radius * 1.019), 0.047, 5, brass);
    const apex = polar(t, 0.904, r * 0.363);
    b.pole(rim, apex, 0.033, 4, patina);
    if (j % 2 === 1) {
      const tip = polar(t, -0.371, radius + 0.241);
      b.beam(rim, tip, 0.131, amber);
      b.pole(tip, tip.clone().add(V(0, -0.526, 0)), 0.033, 5, patina);
      b.cyl(0.067, 0.134, 0.364, 6, brass, tip.x, tip.y - 0.879, tip.z);
    }
  }
  end();
  b.pop();
  return { center: k.world(x, p, z), r: radius };
}

/** A white lightning scar in the old ash. The flock on patrol owns
 * the far side of the organ. A broken evening perch on this trunk
 * points up at their woven landing. */
export function stormRoost(k: Kit) {
  const b = k.b,
    r = new Rng(18217);
  const h = 15.7;
  const crown = V(-2.384, h - 0.641, -0.864);
  const limb = (path: Vector3[], size: number, end: number, colour = 0x4d303b) => {
    stem(
      b,
      path.map((p) => p.clone().applyMatrix4(b.m)),
      {
        r: size,
        end,
        sides: size > 0.35 ? 9 : 6,
        colour,
        tip: 0xe8a667,
        grain: 8,
        twist: 0.733,
        spiral: 0.081,
        rib: 0.136,
      },
    );
  };
  limb(
    [
      V(0, -3, 0),
      V(0.251, 0.719, -0.12),
      V(0.276, 3, -0.17),
      V(-1.318, 5.147, 0.39),
      V(-1.86, 7.574, 0.55),
      V(-1.141, 9.115, -0.087),
      V(-0.832, 11.142, -0.181),
      V(-1.571, 13.786, -0.54),
      crown,
    ],
    1.278,
    0.642,
  );
  k.solid(0, 1.274, 0, 1.081, 2.051, 0.881);
  k.solid(-1.213, 5.445, 0.143, 0.893, 2.976, 0.783);
  k.solid(-1.118, 11.202, -0.201, 0.681, 3.21, 0.666);
  for (let i = 0; i < 8; i++) {
    const t = (TAU * i) / 8;
    limb(
      [
        V(0.22, 2.841, -0.192),
        polar(t, 0.944, 0.958),
        polar(t - 0.112, 0.247, 1.569),
        polar(t + 0.165, -0.197, 2.31),
        polar(t + 0.444, -1.15, 2.852),
      ],
      0.49,
      0.142,
      0x603433,
    );
    const tine = polar(t, 0.317, 2.75).add(crown);
    limb(
      [
        V(-0.951, 10.391, -0.173),
        polar(t + 0.124, -1.669, 0.738).add(crown),
        polar(t - 0.311, -0.827, 1.924).add(crown),
        tine,
        tine.clone().add(V(0.157, 0.517, 0.328)),
      ],
      0.354,
      0.096,
    );
  }
  for (let j = 0; j < 4; j++) {
    const s = j % 2 === 0 ? 1 : -1;
    const mid = V(-1.21, 6.698 + j * 1.437, -0.166);
    const step = mid.clone().add(V(s * 1.602, 0.913, -1.184));
    const elbow = step.clone().add(V(s * 0.96, 0.185, -1.368));
    const tip = elbow.clone().add(V(2.762 * s, 1.588, -0.626));
    limb([mid, step, elbow, tip, tip.clone().add(V(0.611 * s, 1.786, -0.633))], 0.501, 0.054, 0x4a3442);
    limb(
      [elbow, elbow.clone().add(V(0.174 * s, 1.124, -1.47)), elbow.clone().add(V(-s, 1.873, -1.815))],
      0.216,
      0.054,
      0x875048,
    );
    for (let l = 0; l < 4; l++) {
      const bend = step.clone().lerp(elbow, l * 0.286);
      const tine = bend.clone().add(V(1.086 * s, 1.441, -0.774));
      limb([bend, tine, tine.clone().add(V(0.927 * s, r.range(0.663, 1.82), -1.03))], 0.094, 0.019);
    }
    if (j % 2 === 0) {
      const hook = elbow.clone().add(V(0, -1.024, 0));
      b.pole(elbow, hook, 0.03, 4, brass);
      b.torus(0.182, 0.049, 6, 11, amber, hook.x, hook.y, hook.z);
      b.cyl(0.096, 0.184, 0.357, 7, brass, hook.x, hook.y - 0.437, hook.z);
    }
  }
  limb(
    [
      V(0.035, 1.761, 0.842),
      V(0.047, 2.922, 0.655),
      V(-0.539, 3.743, 0.773),
      V(-1.535, 5.13, 1.17),
      V(-1.945, 6.361, 1.112),
    ],
    0.181,
    0.031,
    0xffd593,
  );
  b.push().translate(crown.x, h, crown.z);
  eyrie(b, 713, 1.289, 0);
  b.pop();
  k.walk.cyl(2.634, 2.222, 0.586, 13, { color: 0 }, crown.x, h - 0.913, crown.z);
}

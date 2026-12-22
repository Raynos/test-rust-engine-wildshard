import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { KITEWICK_HOME } from '../kitewickRoutes.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { P, PI, SIDES, V, beam, brass, hemp, redwood, stay } from './craft.ts';
import { foundation } from './masonry.ts';
import { caption } from './lettering.ts';

const blue: Paint = { color: [0x17354a, 0x267986], grain: 'x' };
const lacquer: Paint = { color: [0x84333b, 0xe75330], grain: 'y' };
const ink: Paint = { color: 0xffebb4, kind: KIND.glow, emissive: 0.39 };
const bronze: Paint = { color: [0x392d3c, 0x4c7275], kind: KIND.metal };

function departures(b: MeshBuilder): void {
  b.box(2.64, 0.696, 0.14, beam);
  for (const face of SIDES) {
    b.push().rotateX(face === 1 ? 0 : PI);
    b.box(2.602, 0.655, 0.038, face === 1 ? blue : lacquer, 0, 0, 0.079);
    for (const s of SIDES) b.box(2.56, 0.043, 0.064, brass, 0, s * 0.288, 0.083);
    b.push().translate(0.167, 0, 0.102);
    caption(b, face === 1 ? 'KITEWICK' : 'AWAY', 0.35, 1.97, ink);
    b.pop();
    if (face === 1) {
      for (const s of SIDES) b.beam(V(-1.04 + s * 0.122, -0.081, 0.114), V(-1.04, 0.101, 0.114), 0.062, ink);
      b.box(0.061, 0.211, 0.047, ink, -1.04, -0.071, 0.114);
    } else {
      b.push().translate(-1.04, 0, 0.115).rotateZ(0.785);
      b.box(0.371, 0.067, 0.032, ink).box(0.067, 0.371, 0.032, ink);
      b.pop();
    }
    b.pop();
  }
}

/** Flipping blind on the uphill side of the handrope. Its back is
 * screened by weatherboards so the reverse legend never points inland. */
export function semaphore(z: Zone, k: Kit, side: number, x: number, y: number, depth: number): void {
  const b = k.b;
  // Face down the slip. The frame reaches out over the verge.
  const offset = 0.46,
    center = x + offset,
    height = y + 3.58;
  b.push().translate(center, height, depth).rotateY(PI);
  b.box(0.232, 2.469, 0.243, lacquer, offset, -1.779, 0);
  for (const s of SIDES) b.beam(V(offset, -1.332, 0), V(1.286 * s, -0.553, 0), 0.127, redwood);
  b.box(0.273, 0.243, 0.284, bronze, offset, -1.281, 0);
  b.box(0.282, 0.045, 0.299, brass, offset, -1.19, 0);
  b.blob(0.056, 0.056, 0.038, 0, brass, offset, -1.3, 0.142);
  b.box(2.89, 1.061, 0.108, beam, 0, 0, -0.483);
  for (const s of SIDES) {
    b.box(0.16, 1.315, 0.476, redwood, s * 1.413, 0, -0.075);
    b.box(2.924, 0.144, 0.658, blue, 0, s * 0.55, -0.078);
    b.box(2.977, 0.047, 0.105, brass, 0, s * 0.578, 0.239);
    b.pole(V(1.318 * s, 0, 0), V(1.569 * s, 0, 0), 0.084, 7, brass);
  }
  const close = detail(b, 'throughMid');
  for (const s of SIDES) {
    b.box(0.194, 0.26, 0.517, bronze, s * 1.413, 0, -0.07);
    b.blob(0.069, 0.069, 0.056, 0, brass, s * 1.415, 0, 0.189);
    b.box(3.185, 0.041, 0.062, brass, 0, 0.567, s * 0.54 - 0.106);
    b.push()
      .translate(0, 0.687, s * 0.246 - 0.106)
      .rotateX(s * 0.338)
      .box(3.14, 0.1, 0.655, lacquer)
      .pop();
    b.box(2.3, 0.041, 0.072, redwood, 0, 0.228 * s, -0.543);
  }
  b.box(3.321, 0.114, 0.156, blue, 0, 0.826, -0.106);
  b.blob(0.164, 0.187, 0.161, 0, brass, 0, 0.961, -0.106);
  b.push()
    .translate(0, 1.166, -0.106)
    .rotateZ(PI / 4)
    .box(0.295, 0.295, 0.097, blue)
    .box(0.186, 0.186, 0.109, brass)
    .pop();
  b.pop();
  close();
  const blind = z.piece(({ b }) => departures(b), false);
  blind.name = 'Wharf • ' + (side < 0 ? 'west' : 'east') + ' departure blind';
  blind.position.copy(k.world(center, height, depth));
  blind.rotation.set(0, PI - (side * PI) / 2, 0, 'YXZ');
  function turn(dt: number) {
    const atHome = z.kitewick && z.kitewick.node.position.distanceToSquared(KITEWICK_HOME) < 0.64;
    const target = atHome ? 0 : PI;
    const a = blind.rotation.x;
    if (a !== target) blind.rotation.x = dt ? a + Math.max(-dt * 4.82, Math.min(dt * 4.82, target - a)) : target;
  }
  z.h.world.onView.push((eye) => {
    blind.visible = blind.position.distanceToSquared(eye) < 115 * 115;
  });
  z.onBind.push(() => turn(0));
  z.ticks.push(turn);
}

/** Low-profile punched heads. The lower half of each rivet is buried. */
function head(b: MeshBuilder, x: number, y: number, z: number, r: number, paint: Paint): void {
  const point = (i: number) => V(x + r * Math.sin((i * PI) / 3), y, z + r * Math.cos((i * PI) / 3));
  const top = V(x, y + 0.39 * r, z);
  for (let i = 0; i < 6; i++) b.tri(point(i), point(i + 1), top, paint);
}

/** Hollow oak stringers carry the ramp. Two differently worn strips of
 * planking mark the wheel gauge. Each cut ends over a bearer. */
export function treads(b: MeshBuilder, rise: number, run: number, w: number): void {
  const length = Math.hypot(rise, run);
  const n = Math.ceil(length / 0.374),
    dz = length / n;
  const oak = [0xa05337, 0xbb774f, 0xc47a55, 0x975039, 0xae6b40, 0xa96046, 0xbf794f];
  b.push().rotateX(-Math.atan2(rise, run));
  for (const s of SIDES) {
    b.box(0.266, 0.409, length, beam, s * (w - 0.236), -0.31, length / 2);
    b.box(0.162, 0.32, length, beam, 0.871 * s, -0.285, length / 2);
    b.box(0.206, 0.17, length, blue, s * (w - 0.146), 0.027, length / 2);
    b.box(0.099, 0.031, length, { color: P.sail }, s * (w - 0.14), 0.125, length / 2);
  }
  const far = detail(b, 'far');
  b.box(2 * w, 0.16, length, { color: 0xb57452, grain: 'x' }, 0, -0.08, length / 2);
  far();
  const mid = detail(b, 'throughMid');
  for (let i = 0; i < n; i++) {
    const z = dz * (i + 0.5);
    const split = i % 3 === 0 ? -0.87 : i % 3 === 1 ? 0.87 : w;
    const piece = (a: number, c: number, stain: number) => {
      b.box(
        c - a - 0.014,
        0.16,
        dz - 0.015,
        { color: oak[stain % oak.length], grain: true, ao: [0.57, 1] },
        (a + c) / 2,
        -0.08,
        z,
      );
    };
    piece(-w, split, i);
    if (split < w) piece(split, w, i + 4);
  }
  for (const s of SIDES) {
    const verge = (w - 0.401) * s;
    b.box(0.138, 0.027, length, lacquer, verge, 0.006, length / 2);
    b.box(0.042, 0.03, length, { color: P.chalk }, verge - s * 0.096, 0.007, length / 2);
    for (let i = 2; i < n; i += 4) {
      b.box(0.169, 0.037, dz, { color: P.gold }, verge, 0.008, (i + 0.5) * dz);
    }
    for (const i of [0, 1]) {
      const z = 0.142 + length * 0.984 * i;
      b.box(1.387, 0.045, 0.206, bronze, s * (w - 0.832), 0.006, z);
    }
  }
  mid();
  const fittings = detail(b, 'near');
  for (let i = 1; i < n; i++) {
    const z = dz * (i + 0.5);
    for (const s of SIDES) {
      const x = 0.868 * s;
      // The spoke wheels polish the timber along the grain.
      const polish = i % 3 === 1 && s > 0 ? oak[(i + 4) % oak.length] : oak[i % oak.length];
      for (let mark = 0; mark < 3; mark++) {
        const a = x + 0.059 * mark - 0.088 + 0.029 * Math.cos(i * 0.35 + s * 3.3 * mark),
          width = 0.047 + 0.009 * Math.sin(i * 1.2 + mark);
        const p = dz * (0.42 + 0.046 * Math.sin(i * 2.67 + mark));
        const strip: Paint = { color: polish + (mark === 1 ? 0x130f0c : 0x070503), grain: 'x' };
        if ((mark + i + 1) % 5 !== 1)
          b.quad(
            V(a, 0.004, z - p),
            V(a + 0.017, 0.004, z + p),
            V(a + width, 0.004, z + p),
            V(a + width + 0.01, 0.004, z - p),
            strip,
          );
      }
      if (i % 2 === 0) head(b, s * (w - 0.642), -0.001, z, 0.048, bronze);
    }
  }
  for (const s of SIDES) {
    for (const i of [0, 1]) {
      const z = 0.142 + length * 0.984 * i;
      for (const x of [0.26, 0.51, 1.37]) head(b, s * (w - x), 0.027, z, 0.061, brass);
    }
    for (const i of [3, 11, 24, 32]) {
      const x = s * (w - 0.145);
      b.box(0.232, 0.144, 0.162, bronze, x, 0.066, i * dz);
      head(b, x, 0.137, i * dz, 0.063, brass);
    }
  }
  fittings();
  b.pop();
}

/** Bronze and rope ferrules on the outer pilings. Backbraces run
 * along the verge and leave the passage below the planks clear. */
export function piling(
  b: MeshBuilder,
  x: number,
  y: number,
  z: number,
  j: number,
  rise: number,
  run: number,
  ground: number,
): void {
  const s = Math.sign(x);
  b.boxOn(0.234, y + 1.091 - ground, 0.234, redwood, x, ground, z);
  b.box(0.461, 0.748, 0.446, foundation, x, ground - 0.079, z);
  b.box(0.359, 0.136, 0.369, bronze, x, ground + 0.328, z);
  b.box(0.286, 0.172, 0.286, bronze, x, y + 0.888, z);
  b.box(0.291, 0.063, 0.291, brass, x, y + 0.99, z);
  b.box(0.266, 0.152, 0.266, lacquer, x, y + 0.191, z);
  if (j > 1) {
    stay(b, V(x, y + 0.89, z), V(x, y + 0.89 - rise / 4, z - run / 4), 0.195, 0.051, hemp, 5);
    b.beam(V(x, y - 0.35, z), V(x, y - 3, z - run / 4), 0.19, beam);
  }
  const trim = detail(b, 'throughMid');
  b.box(0.377, 0.371, 0.319, bronze, x, y - 0.299, z);
  b.box(0.396, 0.065, 0.334, brass, x, y - 0.188, z);
  b.pole(V(x + s * 0.17, y - 0.351, z), V(x + s * 0.224, y - 0.351, z), 0.091, 6, brass);
  if (j > 1) {
    b.beam(V(x, y - 3.47, z), V(x, y - 0.31 - rise / 4, z - run / 4), 0.142, redwood);
    const strap = (u: number) => V(x, y + 0.094 - (u * rise) / 4, z - (u * run) / 4);
    b.beam(strap(0.027), strap(0.973), 0.097, blue);
    for (const t of [0.293, 0.71])
      b.beam(strap(t), V(x, y + 0.89 - (t * rise) / 4 - 0.176, z - (t * run) / 4), 0.066, redwood);
  }
  trim();
  const near = detail(b, 'near');
  for (let q = 0; q < 2; q++) b.cyl(0.172, 0.183, 0.061, 6, hemp, x, y + 0.645 + 0.069 * q, z, true);
  b.push()
    .translate(x, y + 0.89, z - 0.144)
    .rotateX(-PI / 2);
  head(b, 0, 0, 0, 0.053, brass);
  b.pop();
  b.box(0.162, 0.155, 0.051, bronze, x, y + 0.387, z - 0.101);
  b.push()
    .translate(x, y + 0.389, z - 0.127)
    .rotateX(-PI / 2);
  head(b, 0, 0, 0, 0.062, brass);
  b.pop();
  near();
}

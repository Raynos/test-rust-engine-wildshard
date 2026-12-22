import { hexRgb, KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, TAU, V, beam, brass, redwood, hemp } from './craft.ts';

const steel: Paint = { color: [P.soot, 0x8c7078], ao: [0.82, 1], kind: KIND.metal };
const honey: Paint = { color: [P.oak, 0xe1a65c], grain: true, ao: [0.66, 1] };

export function lantern(b: MeshBuilder, x: number, y: number, z: number, s: number, color: number): void {
  b.push().translate(x, y, z).scale(s);
  b.cyl(0.129, 0.138, 0.046, 6, steel, 0, -0.166, 0);
  b.cyl(0.113, 0.119, 0.281, 6, { color: [0xff8d42, color], ao: [0.93, 1], kind: KIND.glow, emissive: 2.44 }, 0, -0.12, 0);
  b.cyl(0.068, 0.178, 0.134, 6, steel, 0, 0.143, 0);
  const end = detail(b, 'near');
  b.cyl(0.181, 0.183, 0.021, 6, brass, 0, 0.13, 0);
  b.cyl(0.077, 0.083, 0.044, 6, brass, 0, 0.257, 0);
  b.cyl(0.14, 0.058, 0.053, 6, brass, 0, -0.212, 0);
  for (let i = 0; i < 6; i++) {
    b.push().rotateY(i * PI / 3);
    b.box(0.019, 0.292, 0.021, steel, 0, 0.006, 0.116);
    b.pop();
  }
  b.torus(0.047, 0.011, 3, 7, brass, 0, 0.332, 0);
  end();
  b.pop();
}

export function lampPost(k: Kit, h: number): void {
  const b = k.b;
  b.cyl(0.082, 0.141, h + 0.21, 8, redwood, 0, -0.151, 0);
  b.cyl(0.213, 0.317, 0.63, 8, { color: [P.iron, 0xb78974], kind: KIND.rock }, 0, -0.241, 0);
  b.box(1.38, 0.129, 0.123, beam, 0.37, h - 0.076, 0);
  b.beam(V(0, h - 0.89, 0), V(0.637, h - 0.066, 0), 0.095, redwood);
  b.cyl(0.025, 0.026, 0.39, 6, steel, 0.8, h - 0.45, 0);
  k.lantern(0.8, h - 0.803, 0, 1.49);
  const end = detail(b, 'near');
  b.lathe([[0.229, 0.312], [0.24, 0.383], [0.21, 0.415], [0.17, 0.441], [0.163, 0.559], [0.189, 0.579],
    [0.19, 0.641], [0.133, 0.681]], 8, brass);
  b.cyl(0.14, 0.14, 0.102, 8, steel, 0, 0.694, 0);
  b.cyl(0.112, 0.133, 0.127, 8, brass, 0, h - 0.893, 0);
  b.cyl(0.104, 0.119, 0.088, 8, brass, 0, h - 0.284, 0);
  b.blob(0.163, 0.22, 0.163, 0, brass, 0, h + 0.066, 0);
  b.box(0.098, 0.173, 0.159, brass, 0.941, h - 0.076, 0);
  end();
}

function wheel(b: MeshBuilder): void {
  b.torus(0.486, 0.073, 5, 14, redwood);
  b.push().rotateX(PI / 2);
  b.cyl(0.134, 0.169, 0.28, 8, beam, 0, -0.15, 0);
  const end = detail(b, 'near');
  b.cyl(0.566, 0.566, 0.082, 18, steel, 0, -0.041, 0, true);
  b.cyl(0.108, 0.119, 0.05, 9, brass, 0, 0.131, 0);
  b.cyl(0.067, 0.067, 0.047, 6, steel, 0, 0.176, 0);
  b.pop();
  b.torus(0.431, 0.018, 3, 16, brass, 0, 0, 0.029);
  end();
  for (let i = 0; i < 5; i++) {
    b.push().rotateZ(i * PI / 5);
    b.box(0.055, 0.927, 0.049, honey);
    b.pop();
  }
}

/** The front shaft rides a crossbar above the axle. The cart stays
 * parked across slopes with two timber chocks beside the rear tires. */
export function hayCart(k: Kit): void {
  const b = k.b;
  b.box(1.49, 0.19, 2.67, redwood, 0, 0.737, 0);
  for (const s of SIDES) {
    b.pole(V(-1, 0.54, s * 0.81), V(1, 0.54, s * 0.81), 0.114, 6, beam);
    b.box(0.114, 0.27, 2.59, beam, s * 0.546, 0.639, 0);
    for (const t of SIDES) {
      b.push().translate(s * 0.926, 0.54, t * 0.81).rotateY(s * PI / 2);
      wheel(b);
      b.pop();
    }
    for (let j = 0; j < 3; j++) {
      b.box(0.092, 0.158, 2.64, j % 2 ? redwood : honey, s * 0.713, 0.93 + j * 0.217, 0);
      b.box(1.35, 0.161, 0.091, j % 2 ? honey : redwood, 0, 0.93 + j * 0.217, s * 1.23);
    }
    b.beam(V(s * 0.53, 0.757, 1.24), V(s * 0.38, 0.61, 2.426), 0.096, redwood);
    const end = detail(b, 'near');
    for (const z of [-1.203, 0, 1.203]) {
      b.box(0.118, 0.869, 0.115, beam, s * 0.77, 1.11, z);
      b.box(0.134, 0.117, 0.141, brass, s * 0.77, 1.432, z);
      b.blob(0.024, 0.045, 0.045, 0, steel, s * 0.839, 0.891, z);
    }
    b.box(0.247, 0.135, 0.246, honey, s * 0.926, 0.065, -1.25);
    b.pole(V(s * 0.406, 0.641, 2.194), V(s * 0.379, 0.61, 2.44), 0.079, 7, hemp);
    end();
  }
  b.box(1.13, 0.113, 0.143, beam, 0, 0.622, 2.31);
  b.blob(0.737, 0.546, 1.28, 1, { color: [0xc88339, 0xf6c45f], lump: [0.088, 2], ao: [0.59, 1] }, 0, 1.26, 0);
  const load = detail(b, 'near');
  const rng = new Rng(1887);
  for (let i = 0; i < 125; i++) {
    const a = rng.range(0, TAU), r = Math.sqrt(rng.next());
    const x = 0.566 * r * Math.cos(a), z = 1.01 * r * Math.sin(a);
    const y = 1.27 + 0.52 * Math.sqrt(1 - r * r);
    const dx = rng.range(-0.063, 0.063);
    const paint = { color: rng.pick([P.sail, P.amber, P.gleam, 0xc78238]), ao: [0.59, 1] } as Paint;
    b.tri(V(x - 0.026, y - 0.14, z), V(x + 0.026, y - 0.152, z),
      V(x * 1.1 + dx, y + rng.range(0.047, 0.21), z + rng.range(-0.18, 0.18)), paint, true);
  }
  for (const s of SIDES) {
    const pos = (u: number) => V(0.758 * Math.cos(u * PI), 1.194 + 0.546 * Math.sin(u * PI), s * 0.51);
    for (let i = 0; i < 10; i++) b.pole(pos(i / 10), pos((i + 1) / 10), 0.036, 4, hemp);
  }
  load();
  k.solid(0, 0.8, 0, 0.8, 0.8, 1.35);
}

/** A tongue has a pinned white root, a broad warm core and two bends.
 * Use the wind attribute for the strength of the curl at each ring. */
export function flame(b: MeshBuilder, x: number, y: number, z: number, height: number, radius: number, turn: number): void {
  const profile = [
    [0, 0.32, 0, 0xffbb54, 1.4], [0.16, 0.96, 0.21, 0xffeca5, 3.7],
    [0.46, 0.7, -0.23, 0xffab34, 2.86], [0.74, 0.37, 0.23, 0xff7528, 2.12], [1, 0.013, 0.57, 0xffc366, 1.81],
  ];
  const count = 6;
  for (let i = 0; i < profile.length; i++) {
    const [t, r, curve, rgb, emit] = profile[i];
    const [red, green, blue] = hexRgb(rgb);
    const base = b.vertexCount;
    for (let j = 0; j < count; j++) {
      const angle = TAU * j / count + 0.27 * i;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const p = V(x + (dx * r + Math.sin(turn) * curve) * radius, y + t * height,
        z + (dz * r + Math.cos(turn) * curve) * radius).applyMatrix4(b.m);
      const n = V(dx, 0.43, dz).transformDirection(b.m);
      b.rawVertex(p.x, p.y, p.z, n.x, n.y, n.z, red, green, blue, 1, KIND.glow, t * 0.34, emit, 0, undefined, 21);
      if (i) {
        const a = base + j, c = base + (j + 1) % count;
        b.rawTri(a - count, a, c);
        b.rawTri(a - count, c, c - count);
      }
    }
  }
}

/** A wire-bound case has four set-back sides, a diagonal carrying
 * brace, painted ownership mark and a separate lid that takes a stack. */
export function cargoCase(b: MeshBuilder): void {
  b.box(0.92, 0.936, 0.92, { color: [0x7d4437, 0xca7954], ao: [0.64, 1], grain: 'y' }, 0, 0.477, 0);
  for (const s of SIDES) for (const t of SIDES) b.boxOn(0.1, 0.99, 0.1, beam, 0.449 * s, 0, 0.449 * t);
  b.box(1.008, 0.096, 1.008, redwood, 0, 0.94, 0);
  const end = detail(b, 'near');
  b.box(1.011, 0.098, 1.011, redwood, 0, 0.086, 0);
  for (let i = 0; i < 4; i++) {
    b.push().rotateY(i * PI / 2);
    b.beam(V(-0.394, 0.137, 0.471), V(0.394, 0.891, 0.471), 0.099, honey, 0.051);
    for (const s of SIDES) {
      b.box(0.144, 0.086, 0.05, steel, s * 0.433, 0.798, 0.484);
      b.box(0.011, 0.79, 0.015, beam, s * 0.124, 0.504, 0.456);
    }
    b.pop();
  }
  for (const s of SIDES) {
    b.box(0.091, 0.036, 1.022, steel, s * 0.338, 0.986, 0);
    b.box(0.26, 0.148, 0.024, { color: P.ivory }, -0.231 * s, 0.686, 0.461 * s);
    b.push().translate(-0.231 * s, 0.686, 0.473 * s).rotateY(s > 0 ? 0 : PI);
    b.tri(V(-0.089, 0, 0.003), V(0, -0.067, 0.003), V(0.089, 0, 0.003), { color: P.brick });
    b.tri(V(-0.089, 0, 0.003), V(0.089, 0, 0.003), V(0, 0.064, 0.003), { color: P.red });
    b.pop();
  }
  end();
}

/** Hooped cask. Slightly flatter staves at each end avoid the look of
 * an inflated drum. The shared oak core remains beyond the detail range. */
export function cask(b: MeshBuilder): void {
  b.lathe([[0.001, 0], [0.299, 0], [0.36, 0.411], [0.295, 0.842], [0.001, 0.842]], 10,
    { color: [0x794337, 0xc58955], grain: 'y', ao: [0.53, 0.91] });
  b.cyl(0.347, 0.344, 0.057, 10, steel, 0, 0.164, 0, true);
  b.cyl(0.341, 0.345, 0.056, 10, steel, 0, 0.638, 0, true);
  const end = detail(b, 'near');
  for (let j = 0; j < 14; j++) {
    const x = TAU * j / 14;
    const y = TAU * (j + 1) / 14 - 0.013;
    const p = (a: number, h: number, r: number) => V(r * Math.cos(a), h, r * Math.sin(a));
    const oak = { color: [0xca8855, 0xb76943, 0xd08c57, 0xb3714f, 0xc0794b][j % 5], grain: 'y' } as const;
    const levels = [[0.003, 0.305], [0.211, 0.352], [0.427, 0.376], [0.646, 0.351], [0.867, 0.309]];
    for (let i = 1; i < levels.length; i++) {
      const [lo, a] = levels[i - 1], [hi, c] = levels[i];
      b.quad(p(x, lo, a), p(x, hi, c), p(y, hi, c), p(y, lo, a), oak);
    }
    b.quad(p(x, 0.867, 0.309), p(x, 0.867, 0.282), p(y, 0.867, 0.282), p(y, 0.867, 0.309), honey);
  }
  for (const [y, r] of [[0.043, 0.327], [0.174, 0.36], [0.621, 0.36], [0.777, 0.338]]) {
    b.cyl(r, r, 0.047, 14, steel, 0, y, 0, true);
  }
  b.cyl(0.292, 0.298, 0.014, 14, honey, 0, 0.838, 0);
  for (const s of SIDES) b.box(0.512, 0.005, 0.012, beam, 0, 0.852, 0.098 * s);
  b.cyl(0.044, 0.051, 0.026, 8, redwood, 0.175, 0.849, 0.129);
  end();
}

export function sack(b: MeshBuilder, size: number, color: number): void {
  b.push().scale(size);
  b.blob(0.319, 0.281, 0.269, 1, { color: [0xa37455, color], finish: 16, ao: [0.65, 1], lump: [0.039, 1.78] }, 0, 0.224, 0);
  const end = detail(b, 'near');
  b.push().translate(0, 0.432, 0).rotateZ(0.22);
  b.lathe([[0.177, -0.061], [0.079, 0.082], [0.164, 0.168], [0.142, 0.184], [0.005, 0.094]],
    9, { color: [0xa87756, color], ao: [0.63, 1], finish: 16 });
  b.cyl(0.094, 0.105, 0.047, 8, hemp, 0, 0.056, 0);
  b.pole(V(0, 0.077, 0.077), V(0.161, -0.037, 0.165), 0.014, 4, hemp);
  b.pop();
  end();
  b.pop();
}

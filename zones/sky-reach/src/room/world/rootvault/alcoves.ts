import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, TAU, V, panel } from '../kitewick/craft.ts';
import { voussoirs } from '../kitewick/masonry.ts';
import type { Zone } from '../zone.ts';
import { bark, basalt, brass, chalk, cool, gold, jade, stone, warm } from './palette.ts';
import type { steel } from './palette.ts';
import { turbine } from './controls.ts';
import { frond } from './roots.ts';
import type { Shaft } from './shaft.ts';

const bronze: Paint = { color: [0x692d2f, 0xb65133], kind: KIND.metal };
const blue: Paint = { color: [0x1f425d, 0x46adad], kind: KIND.glow, emissive: 0.714 };
const fire: Paint = { color: [0x8b2e39, 0xea712d], kind: KIND.glow, emissive: 1.14 };
const night: Paint = { color: 0x242239, kind: KIND.metal };
const glass = [blue, fire, blue];

/** A ribbed glass shade hangs from its cap, not from the peak. */
export function seedLamp(b: MeshBuilder, lamp: Paint): void {
  b.cyl(0.097, 0.146, 0.431, 7, brass, 0, -0.041, 0);
  b.cyl(0.416, 0.217, 0.172, 8, jade, 0, 0.151, 0);
  b.cyl(0.389, 0.42, 0.069, 8, gold, 0, 0.32, 0);
  b.cyl(0.254, 0.369, 0.722, 8, lamp, 0, 0.373, 0);
  b.cyl(0.154, 0.432, 0.221, 8, jade, 0, 1.084, 0);
  b.cone(0.136, 0.267, 8, brass, 0, 1.303, 0);
  const close = detail(b, 'near');
  for (let j = 0; j < 8; j++) {
    b.push().rotateY(j * PI / 4);
    b.beam(V(0, 0.369, 0.372), V(0, 1.091, 0.257), 0.052, jade);
    b.pop();
  }
  b.ring(0.344, 0.029, 4, 8, brass, 0, 0.641, 0);
  b.ring(0.42, 0.033, 4, 8, brass, 0, 1.087, 0);
  close();
}

function rail(b: MeshBuilder, length: number): void {
  b.box(length, 0.21, 0.174, jade, 0, 0.886, 0);
  b.box(length, 0.081, 0.239, brass, 0, 1.031, 0);
  const close = detail(b, 'near');
  const n = Math.round(length / 0.831);
  for (let j = 0; j <= n; j++) {
    b.box(0.094, 0.905, 0.141, jade, (j / n - 0.5) * length, 0.416, 0);
    if (j === n) break;
    const x = ((j + 0.5) / n - 0.5) * length;
    b.push().translate(x, 0.433, 0).rotateZ(PI / 4);
    b.box(0.358, 0.358, 0.086, brass);
    b.box(0.194, 0.194, 0.093, bronze);
    b.pop();
  }
  close();
}

function pennant(k: Kit, x: number, z: number, h: number, dye: number): void {
  const b = k.cloth;
  b.push().translate(x, 0, z);
  const edge = (u: number, v: number) => V((u - 0.5) * 1.531,
    -v * h - v ** 5 * (1 - Math.abs(u * 2 - 1)), 0.051 * Math.sin(u * 5 * PI) + 0.314 * Math.sin(3 * v));
  const trim = detail(b, 'throughMid');
  for (let i = 0; i < 10; i++) for (let j = 0; j < 8; j++) {
    const u = i / 10, v = j / 8;
    const border = i === 0 || i === 9 || j === 7;
    const seed = Math.abs(i - 4.5) + Math.abs(j - 4) < 2.816;
    panel(b, edge(u, v), edge(u, v + 0.125), edge(u + 0.1, v + 0.125), edge(u + 0.1, v),
      border ? P.amber : seed ? P.ivory : dye, v * 0.423, (v + 0.125) * 0.423, 0.378);
  }
  b.pop();
  trim();
}

function rose(b: MeshBuilder, pane: Paint, lamp: Paint, stage: number): void {
  b.push().rotateX(PI / 2);
  b.cyl(1.756, 1.787, 0.381, 22, night, 0, -0.367, 0);
  b.cyl(1.623, 1.623, 0.187, 22, pane, 0, -0.14, 0);
  b.pop();
  b.torus(1.722, 0.125, 6, 22, brass);
  if (stage === 2) {
    b.push().translate(0, 0, 0.317).scale(3.23, 3.23, 1.4);
    turbine(b, 8);
    b.pop();
    for (let i = 0; i < 16; i++) {
      b.push().rotateZ(TAU * i / 16);
      b.box(0.18, 0.417, 0.23, bronze, 0, 1.921, 0.163);
      b.pop();
    }
    return;
  }
  b.torus(0.632, 0.061, 5, 14, jade, 0, 0, 0.079);
  b.blob(0.455, 0.455, 0.227, 1, lamp, 0, 0, 0.086);
  const n = stage === 1 ? 12 : 5;
  for (let i = 0; i < n; i++) {
    b.push().rotateZ(i * TAU / n);
    if (!stage) {
      b.beam(V(0, 0.586, 0.092), V(-0.614, 0.829, 0.097), 0.089, brass);
      b.beam(V(-0.614, 0.829, 0.097), V(-0.422, 1.565, 0.124), 0.089, jade);
      b.beam(V(0, 0.586, 0.092), V(0.614, 0.829, 0.097), 0.089, brass);
      b.beam(V(0.614, 0.829, 0.097), V(0.422, 1.565, 0.124), 0.089, jade);
    }
    b.box(0.091, 1.161, 0.121, jade, 0, 1.133, 0.083);
    b.beam(V(0, 1.193, 0.124), V(0.405, 1.556, 0.124), 0.058, gold);
    b.beam(V(0, 1.193, 0.124), V(-0.405, 1.556, 0.124), 0.058, gold);
    b.pop();
  }
}

function alcove(k: Kit, stage: number, slot: number): void {
  const b = k.b;
  const pane = glass[stage], lamp = stage === 1 ? warm : cool;
  const tint = [0x2e8e82, P.red, P.plum][stage];
  const spring = 5.431;
  const casing = stage === 1 ? bronze : jade;
  b.box(6.42, 9.161, 3.427, basalt, 0, 3.016, -2.295);
  b.box(5.904, 9.284, 1.691, stone, 0, 3.272, -1.319);
  b.box(6.833, 0.612, 3.244, chalk, 0, -0.409, 0.521);
  b.box(6.797, 0.135, 3.463, gold, 0, -0.067, 0.524);
  b.box(4.859, 6.847, 0.431, night, 0, 3.289, -0.434);
  b.box(4.591, 2.679, 0.147, pane, 0, 1.397, -0.183);
  for (const s of SIDES) {
    const x = 2.761 * s;
    b.box(0.913, 6.569, 1.588, stone, x, 2.499, 0);
    b.cyl(0.414, 0.467, spring, 7, chalk, x, 0, 0.7);
    b.cyl(0.631, 0.679, 0.697, 8, casing, x, 0, 0.686);
    b.cyl(0.451, 0.604, 0.231, 8, brass, x, 0.696, 0.686);
    b.cyl(0.557, 0.429, 0.211, 8, brass, x, 4.621, 0.686);
    b.cyl(0.724, 0.583, 0.512, 8, casing, x, 4.807, 0.686);
    b.box(1.269, 0.183, 1.328, gold, x, 5.314, 0.657);
    b.beam(V(x, -3.853, -1.519), V(x, -0.538, 1.654), 0.444, basalt);
  }
  const mid = detail(b, 'throughMid');
  b.push().translate(0, 0, 0.079);
  voussoirs(b, 2.356, 2.564, 0.943, 2.126, spring, 11, stone, chalk);
  b.pop();
  b.push().translate(0, spring - 0.453, -0.151);
  rose(b, pane, lamp, stage);
  b.pop();
  b.torus(2.181, 0.16, 5, 13, casing, 0, spring - 0.343, 0.046);
  for (let i = -3; i <= 3; i++) b.box(0.159, 2.961, 0.286, casing, 0.659 * i, 1.398, 0);
  b.box(4.899, 0.19, 0.368, gold, 0, 2.721, 0);
  b.push().translate(0, 0, 2.037);
  rail(b, 6.28);
  b.pop();
  for (const s of SIDES) {
    b.push().translate(3.126 * s, 0, 1.956);
    seedLamp(b, lamp);
    b.pop();
    b.box(0.131, 0.36, 0.563, gold, 2.606 * s, -0.72, 1.962);
    if (stage === 1) {
      b.box(0.423, 2.957, 1.437, bronze, s * 3.428, 3.06, -0.46);
      b.push().translate(s * 3.428, 4.612, 0);
      seedLamp(b, lamp);
      b.pop();
    }
  }
  b.box(7.3, 0.144, 0.155, brass, 0, -0.684, 2.242);
  k.light(0, 4.997, 0.334, 4.25, stage === 1 ? 0xffab61 : 0x68d0de);
  for (const s of SIDES) {
    k.cloth.push().translate(0, -0.733, 0);
    pennant(k, s * 2.514, 2.27, 3.7 + ((slot + s + 2) % 3), tint);
    k.cloth.pop();
  }
  mid();
  const close = detail(b, 'near');
  b.box(1.143, 0.193, 0.622, casing, 0, 8.907, 0.593);
  b.push().translate(0, 8.932, 0.593);
  seedLamp(b, lamp);
  b.pop();
  for (let i = 0; i < 5; i++) {
    b.push().translate(-1.893 + i * 0.827, -0.119, 2.291).rotateY(PI);
    frond(b, 1.1 + (i * 7 % 4) * 0.497, i * 0.176, 5);
    b.pop();
  }
  close();
}

function hangingRoots(b: MeshBuilder, h: number): void {
  b.pole(V(0, 0.365, -0.913), V(0.067, -0.122 * h, 0.66), 0.367, 6, bark, 0.236);
  b.pole(V(0.067, -0.116 * h, 0.66), V(0.275, -0.676 * h, 1.068), 0.259, 6, bark, 0.106);
  b.pole(V(0.275, -0.659 * h, 1.068), V(-0.049, -h, 1.079), 0.121, 5, bark, 0.021);
  const near = detail(b, 'near');
  b.push().translate(0.224, -h * 0.564, 1.092).rotateY(PI);
  frond(b, 0.47 * h, -0.928, 7);
  b.pop();
  near();
}

/** The lit gills sit below the scalloped leading edge of a stone fungus. */
function shelf(b: MeshBuilder, size: number, tilt: number): void {
  b.push().rotateZ(tilt).scale(size, size * 0.814, size * 1.186);
  b.cyl(1.081, 0.721, 0.263, 9, warm, 0, -0.299, 0);
  b.cyl(1.143, 1.083, 0.15, 10, chalk, 0, -0.041, 0);
  b.cyl(0.354, 1.143, 0.277, 10, { color: [0xd46f4a, 0x932e47], sss: 0.63 }, 0, 0.109, 0);
  const near = detail(b, 'near');
  for (let j = -3; j <= 3; j++) {
    b.push().rotateY(j * 0.427);
    b.beam(V(0, -0.322, 0.572), V(0, -0.101, 1.078), 0.057, gold);
    b.blob(0.097, 0.046, 0.115, 0, { color: P.ivory }, 0, 0.246 + 0.059 * (j % 2), 0.732 - 0.11 * (j % 2));
    b.pop();
  }
  near();
  b.pop();
}

function vein(b: MeshBuilder, reach: number, r: number): void {
  b.cyl(r * 0.748, r, reach * 0.68, 5, { color: [0x216087, 0x6ceee6], kind: KIND.glow, emissive: 0.439 }, 0, -0.17 * reach, 0);
  b.cone(0.748 * r, reach * 0.32, 5, cool, 0, reach * 0.51, 0);
  const near = detail(b, 'near');
  b.cyl(r * 0.85, r * 1.041, 0.21 * reach, 5, jade, 0, -0.093 * reach, 0);
  b.box(0.117, reach * 0.475, 0.049, cool, 0, 0.262 * reach, r * 0.715);
  near();
}

export function wallRing(z: Zone, k: Kit, cx: number, y: number, cz: number, shaft: Shaft, stage: number): void {
  const rng = z.rng, b = k.b;
  for (let i = 0; i < 16; i++) {
    let a = (i / 16) * TAU + stage * 0.151 + rng.range(-0.074, 0.074);
    const kind = (i + stage) % 4;
    // No part of a balcony hangs into the hoist line. Clusters near
    // the vent go above it so their undersides don't mask the way out.
    if (Math.abs(a - 2.618) < 0.299) a = a < 2.618 ? 2.316 : 2.941;
    const exit = Math.abs(a - (stage % 2 ? PI : 0) - 0.6) < 0.289;
    const place = (angle: number, elevation: number, inset: number) => {
      const hy = Math.max(y + elevation, shaft.keel(angle) + 1.832);
      const r = shaft.radius(angle, hy) - inset;
      k.at(cx + r * Math.cos(angle), hy, cz + r * Math.sin(angle), -PI / 2 - angle);
    };
    if (kind === 0) {
      for (let j = 0; j < 4; j++) {
        const length = rng.range(4.3, 10.4);
        place(a + (j - 1.54) * 0.08, rng.range(14.838, 19.546), 0.487);
        const end = detail(b, 'throughMid');
        hangingRoots(b, length);
        end();
      }
    } else if (kind === 1) {
      for (let j = 0; j < 4; j++) {
        const hy = (exit ? 6.33 : 0.432) + j * 1.682 + rng.range(-0.411, 0.489);
        const da = (j % 2 ? 0.049 : -0.065) + rng.range(-0.044, 0.041);
        const size = rng.range(0.791, 1.33);
        place(a + da, hy, 0.22);
        const end = detail(b, 'throughMid');
        shelf(b, size, da);
        end();
        if (j === 1) k.light(0, -0.192, 0.716, 2.2, 0xffb060);
      }
    } else if (kind === 2) {
      const base = exit ? 6.871 : 0;
      for (let j = 0; j < 5; j++) {
        const hy = rng.range(0.44, 5.74);
        const bend = rng.range(-0.59, 0.59), pitch = rng.range(0.406, 1.045);
        const r = rng.range(0.33, 0.68), len = rng.range(1.13, 2.83);
        place(a + (j - 2) * 0.054, base + hy, 0.234);
        const end = detail(b, 'throughMid');
        b.blob(0.824, 1.078, 0.556, 0, stone);
        b.push().translate(0, 0.011, 0.297).rotateZ(bend).rotateX(pitch);
        vein(b, len, r);
        b.push().translate(0.314, 0.104, 0.067).rotateZ(-0.526);
        vein(b, len * 0.511, r * 0.481);
        b.pop();
        b.pop();
        end();
        if (j === 2) k.light(0, 0.662, 0.864, 2.6, 0x8af4ff);
      }
    } else {
      // Fit the bays between the structural branches of the floor.
      const bay = [1.602, 3.519, 4.889, 0.276][Math.floor(i / 4)];
      const landing = Math.abs(bay - (stage % 2 ? PI : 0) - 0.6) < 0.369 ? 11.037 : -2.413 + i % 5;
      place(bay + 0.026 * Math.sin(a * 9), landing, 1.836);
      alcove(k, stage, i);
    }
  }
}

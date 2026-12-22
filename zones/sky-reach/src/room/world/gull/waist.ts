/** Hardware along the waist and forward battery. The ironwork follows
 * the same brass pinion motif from the gun to the capstan head. */
import { BufferAttribute, BufferGeometry } from 'three';
import type { Vector3 } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { V, PI, SIDES, TAU, hemp, brass, panel, stay } from '../kitewick/craft.ts';
import { ash, tar, chestnut, russet, iron, copper, teal } from './naval.ts';
import { sew } from '../camp/thread.ts';

const { sin, cos } = Math;

/** Both the running end around the winch and the flat deck coils
 * wind towards +Z. Share the rings and only cap the very last turn. */
function winding(b: MeshBuilder, length: number, steps: number, at: (i: number) => Vector3) {
  const xyz: number[] = [],
    norm: number[] = [],
    faces: number[] = [];
  for (let i = 0; i <= length; i++) {
    const p = at(i);
    const a = (TAU * i) / steps;
    for (let j = 0; j < 4; j++) {
      const t = (TAU * j) / 4 + i * 0.075;
      const x = cos(a) * cos(t),
        y = sin(t),
        z = sin(a) * cos(t);
      norm.push(x, y, z);
      xyz.push(p.x + 0.072 * x, p.y + 0.072 * y, p.z + 0.072 * z);
      if (i === length) continue;
      const m = 4 * i + j,
        n = 4 * i + ((j + 1) % 4);
      faces.push(m, n, n + 4, m, n + 4, m + 4);
    }
  }
  const end = length * 4;
  faces.push(end, end + 1, end + 2, end, end + 2, end + 3);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(xyz), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(norm), 3));
  geo.setIndex(faces);
  b.add(geo, hemp);
  geo.dispose();
}

export function lineCoil(k: Kit, x: number, y: number, z: number, r: number) {
  const b = k.b;
  const end = detail(b, 'near');
  b.push()
    .translate(x, y, z)
    .rotateY(z * 0.782);
  const at = (j: number) => {
    const a = (j * TAU) / 13,
      w = r * (1 - j * 0.014);
    return V(cos(a) * w, 0.071 + sin(a + 0.217 * j) * 0.014 + (0.029 * j) / 13, sin(a) * w * 0.884);
  };
  b.pole(V(r * 1.29, 0.087, -r * 1.55), at(0), 0.067, 5, hemp);
  winding(b, 41, 13, at);
  for (let i = 0; i < 3; i++) b.box(0.493, 0.054, 0.038, tar, -r * 0.712, 0.161, 0.033 + i * 0.061);
  b.pop();
  end();
}

export function winch(k: Kit) {
  const b = k.b;
  b.push().translate(0, 0, 38.5);
  b.lathe(
    [
      [0.011, 0.015],
      [1.114, 0.015],
      [1.121, 0.161],
      [0.91, 0.212],
      [0.829, 0.402],
      [0.619, 0.471],
      [0.701, 1.182],
      [0.883, 1.391],
      [0.837, 1.66],
      [0.021, 1.66],
    ],
    16,
    tar,
  );
  b.cyl(0.869, 0.866, 0.173, 16, teal, 0, 1.456, 0);
  b.cyl(0.912, 0.913, 0.056, 16, brass, 0, 1.627, 0);
  b.cyl(0.817, 0.831, 0.047, 16, chestnut, 0, 1.684, 0);
  b.push().translate(0, 1.719, 0);
  b.cyl(0.236, 0.329, 0.184, 8, copper);
  b.blob(0.151, 0.14, 0.151, 1, iron, 0, 0.178, 0);
  b.pop();
  for (let j = 0; j < 6; j++) {
    b.push().rotateY((TAU * j) / 6);
    b.box(0.183, 0.139, 1.633, russet, 0, 1.299, 1.315);
    b.box(0.213, 0.187, 0.178, iron, 0, 1.299, 0.903);
    b.box(0.194, 0.152, 0.371, teal, 0, 1.299, 1.816);
    b.box(0.214, 0.179, 0.055, brass, 0, 1.299, 2.101);
    b.tri(V(0.117, 1.741, 0.213), V(-0.137, 1.741, 0.213), V(0.121, 1.741, 0.808), brass, true);
    b.pop();
  }
  const close = detail(b, 'near');
  for (let j = 0; j < 18; j++) {
    b.push().rotateY((TAU * j) / 18);
    b.box(0.118, 0.154, 0.173, iron, 0, 0.282, 0.923);
    b.box(0.141, 0.041, 0.111, copper, 0, 0.352, 0.961);
    b.box(0.076, 0.092, 0.043, ash, 0, 1.546, 0.878);
    b.pop();
  }
  const lay = (i: number) => {
    const a = (i * TAU) / 15;
    return V(cos(a) * 0.738, 0.462 + (0.126 * i) / 15, sin(a) * 0.738);
  };
  winding(b, 71, 15, lay);
  b.pole(lay(0), V(1.222, 0.124, 1.772), 0.074, 6, hemp);
  b.pole(V(1.222, 0.124, 1.772), V(3.15, 0.081, 2.391), 0.074, 6, hemp);
  close();
  b.pop();
  k.solid(0, 0.8, 38.5, 0.8, 0.8, 0.8);
}

export function belay(b: MeshBuilder, s: number) {
  b.push().translate(8.706 * s, 0, 3.662);
  for (const z of SIDES) {
    b.box(0.181, 1.131, 0.221, chestnut, 0, 0.482, z * 1.56);
    b.box(0.203, 0.205, 0.247, iron, 0, 0.134, z * 1.56);
    b.beam(V(0, 0.374, z * 1.56), V(0, 0.966, z * 1.077), 0.107, russet);
  }
  b.box(0.331, 0.131, 3.424, teal, 0, 0.936, 0);
  b.box(0.344, 0.032, 3.462, copper, 0, 1.015, 0);
  const end = detail(b, 'near');
  for (let j = 0; j < 6; j++) {
    const z = (j - 2.5) * 0.483;
    b.cyl(0.054, 0.039, 0.476, 6, ash, 0, 0.704, z);
    b.cyl(0.081, 0.065, 0.168, 7, russet, 0, 1.152, z);
    b.cyl(0.086, 0.087, 0.042, 7, brass, 0, 1.323, z);
    if (j % 3 === 0) continue;
    for (let i = 0; i < 3; i++) {
      b.push()
        .translate(-s * (0.209 + 0.043 * i), 0.682 + 0.044 * i, z)
        .rotateY(PI * 0.5)
        .scale(0.641, 1.521, 1);
      b.torus(0.229, 0.027, 4, 10, hemp);
      b.pop();
    }
    b.pole(V(0, 1.126, z), V(-s * 0.267, 1.063, z), 0.031, 5, hemp);
    b.pole(V(-s * 0.228, 0.728, z - 0.173), V(-s * 0.313, 0.724, z + 0.18), 0.046, 5, tar);
  }
  end();
  b.pop();
}

/** The empty sling is knotted to two deck knees, high enough for the
 * short guns below. Stitch its orange edges into the same wind field. */
export function hammock(k: Kit, s: number) {
  const at = (u: number, v: number) => {
    const tension = sin(PI * u);
    const fold = sin(PI * v * 11 + u * 0.49) * 0.044;
    const w = (v - 0.5) * (0.47 + tension * 0.704);
    return V((7.994 + w) * s, -1.849 - 0.994 * tension + fold - 0.203 * tension * sin(PI * v), -23.197 + 3.506 * u);
  };
  const tone = [0xbb3d29, 0xefaf58, 0xffe5b3, 0xd8a16c, 0xffe3ac, 0xc74329];
  for (let i = 0; i < 6; i++) sew(k.cloth, 11, 3, (u, v) => at(u, (i + v) / 6), tone[i], 0.067, 0.941);
  for (let i = 0; i < 2; i++) {
    const join = V(7.991 * s, -1.524, i ? -19.25 : -23.521);
    k.b.torus(0.103, 0.033, 5, 8, copper, join.x, join.y, join.z);
    k.b.beam(join, V(8.154 * s, -1.413, join.z), 0.088, iron);
    for (let j = 0; j < 7; j++) k.b.pole(join, at(i, j / 6), 0.021, 4, hemp);
  }
}

export function pennant(k: Kit, s: number, x: number, y: number, z: number) {
  const b = k.b;
  b.cyl(0.033, 0.061, 1.563, 6, iron, x, y + 0.99, z);
  b.blob(0.079, 0.182, 0.083, 1, brass, x, y + 2.548, z);
  b.cyl(0.092, 0.074, 0.218, 7, copper, x, y + 1.251, z);
  for (let j = 0; j < 7; j++) {
    const f = (t: number, v: number) => {
      const u = (j + t) / 7;
      const taper = 1 - u * 0.42;
      const notch = sin(PI * v) * u ** 5;
      return V(
        x + 0.111 * sin(u * 7.924 - 0.63 * v) * s,
        y + 2.352 - v * 0.872 * taper - 0.18 * u,
        z + 1.236 * u - 0.298 * notch,
      );
    };
    for (let i = 0; i < 4; i++) {
      const lo = i * 0.25,
        hi = lo + 0.25;
      const hue = j === 2 || j === 6 ? 0xffc053 : i === 0 ? 0x39172d : 0xde3a20;
      panel(k.cloth, f(0, lo), f(1, lo), f(1, hi), f(0, hi), hue, (0.246 * j) / 7, (0.246 * (j + 1)) / 7);
    }
  }
}

/** Copper-cornered hatch over the smelter. Through the iron ribs the
 * hottest strip should run across the middle of the hatch. */
export function grating(k: Kit, x: number, y: number, z: number, w: number, d: number) {
  const b = k.b;
  b.push().translate(x, y, z);
  const cols = Math.floor(w / 0.38),
    rows = Math.floor(d / 0.39);
  const rim = 0.146;
  b.box(w, 0.02, d, { color: 0x401a2c }, 0, 0.014, 0);
  for (let j = 0; j < cols; j++) {
    const p = (j + 0.5) / cols;
    const l = (j / cols - 0.5) * w + 0.01,
      r = l + w / cols - 0.02,
      t = d * 0.5 - 0.016;
    b.quad(V(l, 0.039, -t), V(l, 0.039, t), V(r, 0.039, t), V(r, 0.039, -t), {
      color: 0xe15420,
      kind: KIND.glow,
      emissive: 0.352 + 0.762 * sin(p * PI),
    });
  }
  for (let j = 0; j <= rows; j++) b.box(w, 0.041, 0.09, iron, 0, 0.064, (j / rows - 0.5) * d);
  for (let i = 0; i <= cols; i++) b.box(0.079, 0.076, d, tar, (i / cols - 0.5) * w, 0.089, 0);
  for (const s of SIDES) {
    b.box(0.298, 0.157, d + 0.6, chestnut, s * (w * 0.5 + rim), 0.074, 0);
    b.box(w, 0.157, 0.302, russet, 0, 0.074, s * (d * 0.5 + rim));
    b.box(0.058, 0.096, d, iron, s * w * 0.5, 0.128, 0);
    b.box(w, 0.092, 0.066, iron, 0, 0.128, s * d * 0.5);
  }
  const close = detail(b, 'near');
  for (const s of SIDES) {
    b.box(0.043, 0.028, d + 0.5, copper, s * (w * 0.5 + 0.235), 0.151, 0);
    for (const t of SIDES) {
      const u = s * (w * 0.5 + rim),
        v = t * (d * 0.5 + rim);
      b.box(0.594, 0.049, 0.159, iron, u - 0.129 * s, 0.168, v);
      b.box(0.153, 0.053, 0.572, iron, u, 0.169, v - 0.136 * t);
      b.cyl(0.067, 0.074, 0.028, 6, copper, u, 0.194, v);
      b.box(0.044, 0.022, 0.086, copper, u - 0.314 * s, 0.19, v);
      b.box(0.081, 0.023, 0.044, copper, u, 0.193, v - 0.298 * t);
    }
    b.box(0.484, 0.035, 0.155, iron, 0, 0.163, s * (d * 0.5 + rim));
    b.box(0.26, 0.065, 0.094, copper, 0, 0.18, s * (d * 0.5 + rim));
  }
  for (let j = 1; j < rows; j += 2) {
    for (let i = 1; i < cols; i += 2) b.box(0.058, 0.016, 0.133, copper, (0.5 - i / cols) * w, 0.126, (j / rows - 0.5) * d);
  }
  close();
  b.pop();
}

/** The deck crew follow the white wing on the planks to the jump. */
export function gangwayRail(k: Kit, s: number, y: number, z: number, out: number, d: number) {
  const b = k.b;
  const c = z - d * 0.5 + 0.1;
  const top = (x: number) => V(s * x, y + 0.958, z);
  const mid = detail(b, 'throughMid');
  const legs = [9.6, 11.3, out];
  for (let j = 0; j < legs.length; j++) {
    const x = legs[j];
    b.cyl(0.048, 0.069, 1.05, 6, iron, s * x, y, z);
    b.cyl(0.111, 0.125, 0.178, 6, copper, s * x, y - 0.007, z);
    b.cyl(0.086, 0.093, 0.131, 7, ash, s * x, y + 0.887, z);
    b.sphere(0.089, 6, 5, brass, s * x, y + 1.061, z);
    if (j > 0) stay(b, top(legs[j - 1]), top(x), 0.158, 0.037, hemp, 5);
  }
  pennant(k, s, s * out, y, z);
  mid();
  const near = detail(b, 'near');
  for (const t of SIDES) {
    const edge = c + t * (d / 2 - 0.12);
    b.box(5.79, 0.041, 0.109, iron, s * (out - 2.95), y, edge);
    for (let j = 0; j < 5; j++) {
      const x = out - 0.527 - j * 1.327;
      b.box(0.19, 0.379, 0.228, teal, s * x, y - 0.154, edge);
      b.box(0.134, 0.231, 0.242, copper, s * x, y - 0.175, edge);
      b.cyl(0.052, 0.058, 0.022, 6, brass, s * x, y + 0.036, edge);
    }
    for (const x of [out - 1.129, out - 1.674]) {
      const tip = (u: number, v: number) => V(s * (x - u), y + 0.008, c + t * v);
      b.quad(tip(0, 0), tip(0.468, 0.675), tip(0.622, 0.675), tip(0.154, 0), ash, true);
    }
  }
  near();
}

import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { P, PI, SIDES, TAU, V, brass, panel } from '../kitewick/craft.ts';
import { flame } from '../kitewick/fittings.ts';
import { chestnut, copper, furnace, iron, russet, sun, tar, teal } from './naval.ts';
import type { ash } from './naval.ts';

const brick: Paint = { color: [0x6d3942, 0xa15544], kind: KIND.rock, ao: [0.71, 0.97] };
const ashlar: Paint = { color: [0x543244, 0x835054], kind: KIND.rock, ao: [0.77, 1], jitter: 0.061 };
const coal: Paint = { color: [0x371f33, 0x743038], kind: KIND.rock, ao: [0.48, 1] };

/** Radial joints on the face and soffit, seen from the foot of the stairs. */
function arch(b: MeshBuilder, radius: number, reach: number, thick: number, count: number, y: number, z: number): void {
  const p = (a: number, t: number, d: number) => V(Math.cos(a) * t, y + Math.sin(a) * t, d);
  for (let i = 0; i < count; i++) {
    const a = (i + 0.014) * PI / count, c = (i + 0.986) * PI / count;
    const key = i === Math.floor(count / 2);
    const inside = radius - (key ? 0.115 : 0), outside = radius + thick + (key ? 0.192 : 0);
    const near = z + reach + (key ? 0.072 : 0.022 * Math.sin(7.114 * i));
    const paint = key ? copper : i % 3 ? brick : ashlar;
    const l = p(a, inside, near), r = p(c, inside, near);
    const u = p(a, outside, near), v = p(c, outside, near);
    b.quad(l, u, v, r, paint);
    b.quad(p(a, inside, z), l, r, p(c, inside, z), coal, true);
    b.quad(p(a, outside, z), p(c, outside, z), v, u, ashlar, true);
    b.quad(l, p(a, inside, z), p(a, outside, z), u, coal, true);
    b.quad(r, v, p(c, outside, z), p(c, inside, z), coal, true);
  }
}

function firebox(k: Kit): void {
  const b = k.b;
  b.box(7.86, 5.631, 0.437, coal, 0, 2.815, 0.194);
  b.box(5.23, 2.353, 0.189, furnace, 0, 1.264, 0.497);
  b.push().translate(0, 2.421, 0.584).rotateX(-PI / 2).cyl(2.575, 2.575, 0.093, 24,
    { color: [0xff652b, 0xa0271f], kind: KIND.glow, emissive: 0.721 }, 0, -0.049, 0).pop();
  b.box(5.84, 0.511, 1.41, coal, 0, 0.185, 0.996);
  b.box(5.414, 0.147, 0.949, sun, 0, 0.511, 0.974);
  b.box(7.911, 0.248, 0.521, iron, 0, 0.309, 1.641);
  arch(b, 2.603, 1.26, 0.719, 17, 2.447, 0.414);
  for (const s of SIDES) {
    for (let i = 0; i < 5; i++) b.box(0.811, 0.478, 1.477, i % 2 === 0 ? ashlar : brick, s * 3.002, (i + 0.5) * 0.489, 0.968);
    b.box(0.979, 0.19, 1.487, copper, s * 3.006, 2.42, 0.978);
    b.box(0.732, 5.296, 1.62, chestnut, s * 3.78, 2.654, 0.915);
    b.box(0.594, 5.613, 0.449, iron, s * 3.807, 2.806, 1.561);
    b.box(0.155, 4.643, 0.048, copper, s * 3.819, 2.531, 1.793);
    for (let i = 0; i < 3; i++) b.box(0.73, 0.184, 0.527, copper, s * 3.791, 0.936 + i * 1.92, 1.57);
  }
  const mid = detail(b, 'throughMid');
  for (let j = -6; j <= 6; j++) {
    const x = j * 0.391;
    const top = 2.535 + Math.sqrt(2.647 ** 2 - x * x);
    b.box(0.098, top - 0.246, 0.147, iron, x, (top + 0.246) / 2, 1.411);
    b.box(0.149, 0.151, 0.214, copper, x, 1.13, 1.411);
    b.box(0.142, 0.139, 0.181, copper, x, 2.316, 1.411);
  }
  b.box(5.431, 0.127, 0.115, iron, 0, 1.13, 1.472);
  b.box(5.442, 0.142, 0.113, iron, 0, 2.312, 1.472);
  mid();
  const near = detail(b, 'near');
  const rng = new Rng(8653);
  for (let i = 0; i < 15; i++) {
    const x = -2.34 + 0.331 * i;
    const h = rng.range(0.867, 2.004) * (1.66 - 0.28 * Math.abs(x));
    flame(b, x, 0.507, 0.968, h, rng.range(0.149, 0.439), i * 72.36);
    b.blob(0.363, 0.277, 0.316, 0, i % 4 === 3 ? { color: 0xfb4925, kind: 4, emissive: 0.68 } : coal, x, 0.517, 1.247);
  }
  near();
  k.light(0, 2.309, 2.395, 4.072, 0xff8239);
}

/** A hood of folded copper plates rises into the exhaust manifold. */
function hood(b: MeshBuilder): void {
  b.box(8.481, 0.484, 2.581, iron, 0, 5.973, 1.112);
  b.box(8.631, 0.171, 2.658, copper, 0, 6.177, 1.13);
  b.box(8.429, 0.082, 0.131, furnace, 0, 5.791, 2.419);
  const point = (i: number, f: number) => {
    const a = i * PI / 14;
    return V(Math.cos(a) * (4.153 - 2.91 * f), 6.265 + f * 3.368, Math.sin(a) * (2.392 - f * 1.227) + 0.088);
  };
  for (let i = 0; i < 14; i++) {
    b.quad(point(i, 0), point(i, 1), point(i + 1, 1), point(i + 1, 0), i % 3 ? russet : copper, true);
    b.beam(point(i, 0), point(i, 1), 0.101, iron);
  }
  b.cyl(1.48, 1.43, 0.326, 14, copper, 0, 9.613, 0.094);
  b.cyl(0.969, 1.216, 5.391, 12, iron, 0, 9.929, 0);
  for (let i = 0; i < 4; i++) b.cyl(1.146 - 0.053 * i, 1.264 - 0.053 * i, 0.16, 12, copper, 0, 10.863 + i * 1.22, 0);
  const close = detail(b, 'near');
  for (let j = -14; j <= 14; j++) b.blob(0.052, 0.052, 0.061, 0, brass, j * 0.282, 5.98, 2.41);
  close();
}

/** A pierced plum-and-gold window high above the workshop bay. */
function rose(b: MeshBuilder): void {
  b.push().translate(0, 9.662, 0.484);
  b.torus(2.066, 0.254, 6, 20, chestnut);
  b.push().rotateX(PI / 2).cyl(1.949, 1.949, 0.149, 20, { color: [0xff882d, P.plum], kind: KIND.glow, emissive: 0.602 }, 0, -0.149, 0).pop();
  b.torus(1.913, 0.074, 5, 24, copper, 0, 0, 0.09);
  b.torus(0.631, 0.065, 5, 16, iron, 0, 0, 0.083);
  const mid = detail(b, 'throughMid');
  for (let i = 0; i < 12; i++) {
    b.push().rotateZ(i * TAU / 12);
    b.box(0.091, 1.444, 0.097, iron, 0, 1.27, 0.039);
    b.quad(V(0, 0.641, 0.071), V(0.22, 1.148, 0.071), V(0, 1.798, 0.071), V(-0.22, 1.148, 0.071), i % 3 ? furnace : sun);
    b.pop();
  }
  b.push().rotateZ(PI / 4).box(0.691, 0.691, 0.162, copper).box(0.431, 0.431, 0.224, sun).pop();
  mid();
  b.pop();
}

function bays(k: Kit): void {
  const b = k.b;
  // The last rib of the round hull is wider than the castle. Tie the
  // infill walls under its eaves all the way out to the gunwales.
  for (const s of SIDES) k.walk.box(2.192, 15.382, 0.432, { color: 0 }, s * 12.096, 7.691, -0.149);
  b.box(26.396, 15.382, 0.432, tar, 0, 7.691, -0.149);
  for (let i = 0; i < 3; i++) b.box(26.479, 0.382, 0.387, chestnut, 0, 2.577 + i * 5.464, 0.153);
  for (const s of SIDES) {
    b.push().translate(s * 7.729, 0, 0);
    rose(b);
    b.box(6.914, 0.342, 1.654, chestnut, 0, 5.324, 0.863);
    b.box(6.889, 0.112, 1.762, copper, 0, 5.429, 0.866);
    b.box(6.887, 0.094, 0.151, copper, 0, 6.489, 1.597);
    for (let i = -5; i <= 5; i++) {
      b.box(0.093, 1.016, 0.094, iron, i * 0.619, 5.941, 1.591);
      b.push().translate(i * 0.619, 5.921, 1.579).rotateZ(PI / 4).box(0.264, 0.264, 0.126, copper).pop();
    }
    for (const t of SIDES) {
      const x = t * 2.795;
      b.box(0.418, 14.928, 0.563, chestnut, x, 7.461, 0.273);
      b.beam(V(0, 12.974, 0.406), V(x, 10.389, 0.406), 0.336, chestnut);
      b.beam(V(x, 4.039, 0.312), V(x, 5.223, 1.505), 0.221, tar);
      b.box(0.419, 0.741, 0.386, teal, x, 5.412, 1.558);
      b.box(0.531, 0.191, 0.419, copper, x, 5.451, 1.558);
    }
    b.pop();
    k.lantern(s * 4.934, 4.524, 1.583, 1.769);
    k.lantern(s * 10.471, 4.555, 1.607, 1.82);
    for (const x of [4.433, 10.673, 12.459]) {
      b.box(0.437, 14.977, 0.576, chestnut, x * s, 7.509, 0.418);
      b.box(0.493, 1.16, 0.629, iron, x * s, 0.581, 0.42);
      b.box(0.562, 0.131, 0.68, copper, x * s, 1.211, 0.421);
    }
    b.beam(V(2.207 * s, 13.277, 0.298), V(4.241 * s, 9.705, 0.298), 0.361, chestnut);
    for (let i = 0; i < 3; i++) {
      const x = s * (6.691 + 0.929 * i);
      b.push().translate(x, 5.884, 1.68).rotateZ(PI / 4);
      b.box(0.447, 0.447, 0.064, i === 1 ? brass : copper);
      b.pop();
    }
    // Old colours from each gallery. Ragged heels curl out from the wall.
    const c = k.cloth;
    for (let i = 0; i < 9; i++) {
      const p = (v: number, t: number) => V(s * (11.621 + t * 0.617),
        11.986 - (6.394 + 0.521 * Math.sin(t * 4 + s)) * v, 0.887 + v * v * 0.589 + t * 0.161 * Math.sin(v * PI * 3));
      const a = i / 9, d = (i + 1) / 9;
      panel(c, p(a, -1), p(d, -1), p(d, 1), p(a, 1),
        i === 1 || i === 7 ? P.gold : s > 0 ? P.brick : P.plum, a * 0.093, d * 0.093);
    }
    b.pole(V(10.493 * s, 12, 0.879), V(12.537 * s, 12, 0.879), 0.089, 6, copper);
  }
}

export function foundry(k: Kit): void {
  k.at(0, -11, -62);
  bays(k);
  firebox(k);
  hood(k.b);
  k.at(0, 0, 0);
}

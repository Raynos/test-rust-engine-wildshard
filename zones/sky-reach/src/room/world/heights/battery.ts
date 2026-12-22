/** Raised field pieces left on Highmeadow's south rim. The old red
 * carriages came up in sections. The crew wove their breastworks here. */
import { Rng } from '../../util/rng.ts';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { V, SIDES, TAU, brass, beam, hemp, redwood } from '../kitewick/craft.ts';
import { gilt, bronze, night, rose, white } from './palette.ts';

const { sin, cos } = Math;
const scarlet: Paint = { color: [0x702733, 0xc74128], grain: true };
const oak: Paint = { color: [0x814432, 0xda8546], grain: true };
const steel: Paint = { color: [0x211c2b, 0x5b5769], kind: KIND.metal, ao: [0.74, 0.961] };
const gunmetal: Paint = { color: [0x302438, 0x586279], kind: KIND.metal };
const braid: Paint = { color: [0x7e452f, 0xcf8243], grain: true };
const inner: Paint = { color: 0x181421, kind: KIND.metal, ao: 0.34 };

function gabion(k: Kit, s: number, r: Rng, base: number) {
  const x = s * 2.122,
    z = 0.491,
    b = k.b;
  b.push().translate(x, base, z);
  const h = r.range(1.194, 1.579);
  b.cyl(0.753, 0.816, h + 1.113, 13, braid, 0, -1.133, 0);
  b.cyl(0.782, 0.819, 0.209, 15, beam, 0, h - 0.183, 0);
  k.solid(x, base + h * 0.5 - 0.547, z, 0.801, h * 0.5 + 0.564, 0.801);
  for (let j = 0; j < 13; j++) {
    const span = r.range(0.224, 0.399);
    const a = (j * TAU) / 13;
    b.pole(
      V(0.818 * cos(a), -0.773, 0.818 * sin(a)),
      V(0.781 * cos(a), h + r.range(0.034, 0.218), 0.781 * sin(a)),
      0.061,
      5,
      redwood,
      0.042,
    );
    const w = r.range(0.31, 0.56);
    b.push()
      .translate(w * cos(a), h + 0.028, w * sin(a))
      .rotateY(a)
      .rotateZ(r.range(-0.53, 0.83));
    b.blob(span, 0.227, span * 0.891, j % 3 === 0 ? 1 : 0, j % 3 === 0 ? white : rose);
    b.pop();
  }
  const end = detail(b, 'throughMid');
  for (let j = -3; j < 12; j++) {
    const t = (j + 0.5) / 12;
    const ring = j === 1 || j === 10 ? hemp : j % 2 === 0 ? braid : oak;
    const point = (i: number) => {
      const a = (TAU * i) / 14;
      const radius = 0.839 - 0.04 * t + 0.042 * cos(7 * a + j * Math.PI);
      return V(radius * cos(a), t * h + 0.031 * sin(3 * a + j * 0.242), radius * sin(a));
    };
    for (let i = 0; i < 14; i++) b.beam(point(i), point(i + 1), 0.084, ring, 0.086);
  }
  b.ring(0.786, 0.052, 5, 15, beam, 0, h - 0.257, 0);
  b.ring(0.782, 0.04, 5, 15, hemp, 0, h - 0.119, 0);
  end();
  b.pop();
}

function wheel(b: MeshBuilder) {
  b.torus(0.489, 0.112, 5, 14, oak);
  b.torus(0.578, 0.054, 4, 14, steel);
  b.pole(V(0, 0, -0.191), V(0, 0, 0.176), 0.164, 9, beam);
  b.pole(V(0, 0, 0.169), V(0, 0, 0.223), 0.137, 10, bronze, 0.091);
  for (let j = 0; j < 10; j++) {
    b.push().rotateZ((TAU * j) / 10);
    b.box(0.073, 0.314, 0.093, j % 2 ? redwood : scarlet, 0, 0.287, 0);
    b.pop();
  }
  const near = detail(b, 'near');
  for (let j = 0; j < 10; j++) {
    b.push().rotateZ((TAU * (j + 0.5)) / 10);
    b.box(0.058, 0.139, 0.039, steel, 0, 0.494, 0.091);
    b.sphere(0.036, 5, 4, brass, 0, 0.478, 0.113);
    b.pop();
  }
  b.torus(0.173, 0.022, 4, 12, steel, 0, 0, 0.111);
  b.box(0.208, 0.038, 0.083, steel, 0, 0, 0.224);
  near();
}

/** Axis is +Z, the line of sight of the gun. A deep soot-black
 * opening survives at every distance and under the last sun. */
export function fieldPiece(b: MeshBuilder, elevation: number, shade = 0) {
  b.box(1.131, 0.243, 2.241, beam, 0, 0.496, -0.286);
  b.pole(V(-1.019, 0.615, 0.154), V(1.019, 0.615, 0.154), 0.114, 8, night);
  for (const s of SIDES) {
    b.push()
      .translate(0.743 * s, 0.617, 0.153)
      .rotateY((s * Math.PI) / 2);
    wheel(b);
    b.pop();
    b.push()
      .translate(s * 0.476, 0.72, -0.336)
      .rotateX(-0.181);
    b.box(0.211, 0.462, 1.872, scarlet);
    b.box(0.231, 0.123, 0.992, oak, 0, 0.251, 0.421);
    b.box(0.217, 0.109, 1.514, redwood, 0, -0.233, 0.052);
    for (const z of [-0.774, 0.319, 0.817]) {
      b.box(0.245, 0.541, 0.116, night, 0, 0, z);
      b.sphere(0.051, 6, 4, bronze, 0.136 * s, 0.117, z);
    }
    b.pop();
    b.pole(V(s * 0.311, 1.178, 0.174), V(s * 0.58, 1.178, 0.174), 0.138, 8, gilt);
    b.push()
      .translate(0.412 * s, 0.404, -1.164)
      .rotateX(-0.357);
    b.box(0.212, 0.279, 1.159, redwood);
    b.box(0.256, 0.445, 0.126, steel, 0, -0.055, -0.529);
    b.pop();
  }
  b.push()
    .translate(0, 1.194, 0.153)
    .rotateX(Math.PI / 2 - elevation);
  const metal = shade % 2 ? gunmetal : steel;
  b.lathe(
    [
      [0, -1.212],
      [0.186, -1.143],
      [0.361, -0.967],
      [0.407, -0.762],
      [0.391, -0.287],
      [0.374, -0.169],
      [0.363, 0.062],
      [0.326, 0.604],
      [0.283, 1.173],
      [0.263, 1.682],
      [0.316, 1.796],
      [0.322, 1.937],
      [0.206, 1.937],
      [0.203, 1.346],
      [0, 1.332],
    ],
    15,
    metal,
  );
  b.cyl(0.205, 0.205, 0.011, 15, inner, 0, 1.397, 0);
  b.sphere(0.148, 8, 5, bronze, 0, -1.21, 0);
  for (const [y, w] of [
    [-0.973, 0.366],
    [-0.618, 0.397],
    [-0.196, 0.372],
    [0.633, 0.326],
    [1.769, 0.317],
    [1.921, 0.327],
  ]) {
    b.cyl(w + 0.016, w + 0.029, 0.058, 13, y === -0.196 || y === 1.769 ? bronze : gilt, 0, y - 0.032, 0, true);
  }
  const close = detail(b, 'throughMid');
  b.ring(0.336, 0.024, 5, 16, steel, 0, 1.832, 0);
  b.ring(0.411, 0.041, 5, 16, bronze, 0, -0.722, 0);
  b.ring(0.409, 0.021, 5, 16, gilt, 0, -0.794, 0);
  for (let j = 0; j < 8; j++) {
    b.push().rotateY((TAU * j) / 8);
    // Paired pieces of chased brass from the Cinder Gull's feather mark.
    b.beam(V(-0.086, 0.27, 0.336), V(0, 0.522, 0.337), 0.043, bronze);
    b.beam(V(0.086, 0.27, 0.336), V(0, 0.522, 0.337), 0.043, brass);
    b.sphere(0.04, 5, 4, bronze, 0, -0.412, 0.392);
    b.pop();
  }
  b.box(0.126, 0.093, 0.151, bronze, 0, -0.796, -0.408);
  b.torus(0.089, 0.028, 5, 9, brass, 0, -0.944, -0.473);
  close();
  b.pop();
}

export function battery(z: Zone) {
  const id = 'highmeadow';
  for (let i = 0; i < 4; i++) {
    const a = 0.75 + i * 0.5;
    const x = cos(a) * 24,
      south = sin(a) * 24;
    const r = new Rng(3019 + 871 * i);
    const k = z.put(id, x, south, Math.PI / 2 - a, 4.038);
    const y = k.world(0, 0, 0).y;
    const depth = (u: number, v: number) => {
      const p = k.world(u, 0, v);
      return (z.isl(id).topY(p.x, p.z) ?? y) - y;
    };
    const b = k.b;
    const floor = Math.max(0.092, depth(0.834, 0.116), depth(-0.834, 0.116), depth(0.124, -1.42)) + 0.051;
    for (const s of SIDES) {
      gabion(k, s, r, depth(2.122 * s, 0.491));
      b.box(0.174, 0.269, 3.49, beam, 0.834 * s, floor - 0.261, 0.01);
      for (const v of [-1.349, 1.331]) {
        b.box(0.198, 1.358, 0.192, redwood, 0.831 * s, floor - 0.881, v);
        b.box(0.242, 0.171, 0.222, night, 0.831 * s, floor - 0.259, v);
      }
    }
    for (let j = 0; j < 12; j++)
      b.box(2.131, 0.145, 0.276, j % 3 === 1 ? oak : redwood, 0, floor - 0.076, (j - 5.5) * 0.288);
    k.solid(0, floor - 0.316, 0, 1.049, 0.316, 1.718);
    b.push().translate(0, floor, 0);
    fieldPiece(b, [0.147, 0.032, 0.233, -0.066][i], i);
    b.pop();
    k.solid(0, floor + 0.693, 0.062, 0.821, 0.71, 1.429);
    const y1 = depth(-1.524, -1.621),
      y2 = depth(1.466, -1.764);
    k.barrel(-1.524, y1, -1.621, 0.836).crate(0.667, 1.466, y2, -1.764, 0.327);
    const near = detail(b, 'near');
    for (let j = 0; j < 5; j++) {
      const p = k.world(-1.232, 0, j * 0.096);
      const h = (z.isl(id).topY(p.x, p.z) ?? y) - y;
      b.ring(0.294, 0.032, 5, 12, hemp, -1.281, h + 0.042 + j * 0.057, 0.091);
    }
    b.pole(V(-1.479, y1 + 0.074, -1.043), V(-1.53, y1 + 1.66, -1.849), 0.048, 6, oak);
    b.pole(V(-1.534, y1 + 1.578, -1.801), V(-1.546, y1 + 1.913, -1.975), 0.097, 7, beam, 0.118);
    b.box(0.594, 0.124, 0.537, beam, 1.468, y2 + 0.701, -1.757);
    for (const s of SIDES)
      for (const t of SIDES) b.sphere(0.128, 8, 5, night, 1.468 + s * 0.137, y2 + 0.882, -1.757 + t * 0.127);
    b.sphere(0.128, 8, 5, gunmetal, 1.468, y2 + 1.048, -1.757);
    near();
  }
}

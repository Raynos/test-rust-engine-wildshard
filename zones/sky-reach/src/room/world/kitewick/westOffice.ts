import { SPRIG } from '../../render/leafAtlas.ts';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { tuft } from '../crownGrowth.ts';
import { blade, stem } from '../growth.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, TAU, V, beam, brass, panel, redwood } from './craft.ts';

const iron: Paint = { color: [0x3c2e3c, 0x787471], kind: KIND.metal };
const teal: Paint = { color: [0x175567, 0x499896], grain: 'y' };
const bronze: Paint = { color: [0x9d523a, 0xb88b61], kind: KIND.metal };
const paper = { color: 0xfcd7a4 };

/** Two purposes for an overhanging eave. Spring rain drains into an open
 * barrel and the Warden can take a letter there without getting it wet. */
export function westernPorch(k: Kit) {
  sunShade(k);
  const b = k.b;
  b.push().translate(0, 2.814, 2.637);
  b.box(6.522, 0.128, 0.117, redwood, 0, -0.048, 0.012);
  b.cyl(0.093, 0.093, 0.283, 8, bronze, -3.011, -0.309, 0.021);
  const close = detail(b, 'near');
  b.pole(V(-3.214, 0, 0.083), V(3.19, 0, 0.083), 0.075, 7, bronze);
  for (let i = -4; i <= 4; i++) {
    b.box(0.071, 0.218, 0.063, brass, i * 0.75, 0.017, 0.131);
    b.beam(V(i * 0.75, -0.327, -0.499), V(i * 0.75, -0.056, 0.031), 0.088, redwood);
    b.blob(0.023, 0.032, 0.031, 0, iron, i * 0.75, 0.069, 0.162);
  }
  b.pop();
  rainChain(b);
  inbox(b);
  creeper(b);
  planter(b);
  close();
  k.solid(-3.011, 0.416, 2.671, 0.361, 0.42, 0.362);
}

function sunShade(k: Kit) {
  const b = k.b;
  b.push().translate(-0.715, 2.746, 2.389);
  const edge = (f: number, v: number) => {
    const t = Math.min(1, v),
      flap = Math.max(0, v - 1);
    const y = -0.309 * t - 0.086 * Math.sin(PI * t) - flap * (0.219 + 0.123 * Math.abs(Math.sin(7 * PI * f)));
    return V((f - 0.5) * 3.192, y, 0.898 * t + 0.106 * flap + 0.019 * Math.cos(f * TAU * 7) * flap);
  };
  const c = k.cloth;
  c.push().translate(-0.715, 2.746, 2.389);
  for (let j = 0; j < 7; j++) {
    const dye = j % 2 ? P.brick : 0xc85139;
    const seams = [0, 0.088, 0.916, 1];
    const v = [0, 0.479, 0.917, 1, 1.735, 1.849, 2];
    for (let i = 1; i < seams.length; i++) {
      const s = (j + seams[i - 1]) / 7,
        t = (j + seams[i]) / 7;
      for (let m = 0; m < v.length - 1; m++) {
        const u = v[m],
          w = v[m + 1];
        const colour = m === 4 || m === 2 ? P.sail : i === 2 ? dye : 0x772c40;
        if (m < 3 || i !== 2) {
          panel(
            c,
            edge(s, u),
            edge(s, w),
            edge(t, w),
            edge(t, u),
            colour,
            Math.max(0, u - 1) * 0.119,
            Math.max(0, w - 1) * 0.119,
          );
        } else {
          for (let n = 0; n < 4; n++) {
            const a = s + ((t - s) * n) / 4,
              h = s + ((t - s) * (n + 1)) / 4;
            panel(c, edge(a, u), edge(a, w), edge(h, w), edge(h, u), colour, (u - 1) * 0.119, (w - 1) * 0.119);
          }
        }
      }
    }
  }
  c.pop();
  b.pole(V(-1.644, -0.368, 0.858), V(1.644, -0.368, 0.858), 0.055, 8, redwood);
  const seam = detail(b, 'near');
  for (const s of SIDES) {
    b.pole(V(s * 1.536, 0, -0.19), V(s * 1.536, -0.384, 0.85), 0.042, 6, iron);
    b.pole(V(s * 1.536, -0.71, -0.19), V(s * 1.536, -0.382, 0.855), 0.029, 5, iron);
    b.box(0.107, 0.811, 0.063, beam, s * 1.536, -0.328, -0.168);
    b.push()
      .translate(s * 1.536, -0.427, 0.198)
      .rotateY(PI / 2);
    b.torus(0.157, 0.024, 4, 10, brass);
    b.pop();
    b.blob(0.084, 0.083, 0.083, 0, brass, s * 1.646, -0.368, 0.858);
  }
  seam();
  b.pop();
}

function rainChain(b: MeshBuilder) {
  b.push().translate(-3.011, 0, 2.671);
  b.lathe(
    [
      [0.247, -0.01],
      [0.358, 0.021],
      [0.399, 0.453],
      [0.373, 0.873],
      [0.342, 0.884],
      [0.322, 0.698],
    ],
    12,
    redwood,
  );
  for (let i = 0; i < 12; i++) {
    b.push().rotateY((i * TAU) / 12);
    b.box(0.122, 0.821, 0.036, i % 2 ? teal : redwood, 0, 0.44, 0.368);
    b.blob(0.024, 0.026, 0.029, 0, brass, 0, 0.762, 0.388);
    b.pop();
  }
  for (const y of [0.08, 0.447, 0.76, 0.861])
    b.ring(y === 0.447 ? 0.401 : 0.381, y === 0.861 ? 0.018 : 0.037, 4, 12, y === 0.861 ? brass : iron, 0, y, 0);
  b.cyl(0.339, 0.335, 0.011, 12, { color: 0x307d80, kind: KIND.metal }, 0, 0.746);
  b.ring(0.137, 0.008, 3, 13, { color: 0x80b2aa, kind: KIND.metal }, 0, 0.756, 0);
  for (let i = 0; i < 18; i++) {
    b.push()
      .translate(0, 0.826 + i * 0.096, 0)
      .rotateY((i * PI) / 2)
      .scale(0.814, 1, 1);
    b.torus(0.054, 0.013, 3, 6, iron);
    b.pop();
    if (i % 4 === 2) {
      b.lathe(
        [
          [0.017, 0],
          [0.067, 0.052],
          [0.091, 0.093],
          [0.022, 0.064],
        ],
        7,
        bronze,
        0,
        0.824 + i * 0.096,
        0,
      );
      b.ring(0.084, 0.012, 3, 7, brass, 0, 0.915 + i * 0.096, 0);
    }
  }
  b.pop();
}

function inbox(b: MeshBuilder) {
  b.push().translate(-2.119, 1.186, 2.229);
  b.box(0.687, 0.951, 0.112, redwood, 0, 0.042);
  for (let i = 0; i < 6; i++) b.box(0.093, 0.763, 0.131, teal, (i - 2.5) * 0.101, 0, 0.02);
  for (const s of SIDES) {
    b.box(0.694, 0.067, 0.178, bronze, 0, s * 0.399, 0.041);
    b.box(0.066, 0.538, 0.344, beam, s * 0.259, -0.116, 0.171);
    b.blob(0.021, 0.024, 0.021, 0, brass, s * 0.248, 0.397, 0.124);
  }
  b.box(0.626, 0.113, 0.384, redwood, 0, -0.342, 0.136);
  b.box(0.518, 0.263, 0.066, teal, 0, -0.153, 0.292);
  b.box(0.619, 0.039, 0.086, brass, 0, -0.03, 0.297);
  const rng = new Rng(6499);
  for (let j = 0; j < 5; j++) {
    b.push()
      .translate(rng.range(-0.078, 0.072), rng.range(0.019, 0.139), 0.131 + j * 0.034)
      .rotateZ(rng.range(-0.25, 0.28))
      .rotateX(0.089 * j);
    b.box(0.261, 0.218, 0.018, paper);
    for (const s of SIDES) b.beam(V(s * 0.121, 0.103, 0.012), V(0, -0.019, 0.012), 0.009, { color: 0xad734f });
    b.box(0.057, 0.057, 0.011, { color: j === 4 ? P.brick : P.green }, 0.078, 0.059, 0.013);
    b.blob(0.022, 0.023, 0.012, 0, { color: P.red }, 0, -0.026, 0.021);
    b.pop();
  }
  b.push()
    .translate(0, -0.162, 0.347)
    .rotateZ(PI / 4);
  b.box(0.156, 0.156, 0.032, brass);
  b.box(0.099, 0.099, 0.042, { color: P.red });
  b.pop();
  b.pop();
}

function creeper(b: MeshBuilder) {
  const r = new Rng(4818);
  const pt = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(b.m);
  const leaves = { lo: 0x293e2b, hi: 0xa1b841 };
  for (let i = 0; i < 3; i++) {
    const path =
      i === 0
        ? [
            pt(-2.815, -0.119, 1.629),
            pt(-2.839, 0.691, 1.489),
            pt(-2.772, 1.729, 1.683),
            pt(-2.762, 2.47, 1.404),
            pt(-3.167, 3.272, 2.479),
            pt(-3.213, 4.124, 1.517),
            pt(-3.144, 4.677, 0.976),
          ]
        : i === 1
          ? [
              pt(-2.791, 0.988, 1.546),
              pt(-2.724, 1.889, 2.062),
              pt(-2.658, 2.626, 2.31),
              pt(-2.714, 3.125, 2.653),
              pt(-2.014, 3.546, 2.226),
              pt(-1.363, 3.664, 2.068),
            ]
          : [pt(-2.948, 3.042, 2.584), pt(-2.714, 3.584, 2.061), pt(-2.812, 4.226, 1.417), pt(-2.105, 4.343, 1.245)];
    stem(b, path, { r: 0.071, end: 0.009, colour: 0x575031, twist: 1, sides: 5 });
    for (let j = 1; j < path.length; j++) {
      const a = path[j - 1],
        d = path[j];
      const s = d.y - a.y > 0.677 ? 5 : 3;
      for (let q = 0; q < s; q++) {
        const site = a.clone().lerp(d, (q + 0.367) / s);
        tuft(b, r, site, r.range(0.223, 0.412), leaves, 6, 0.761, 0.06, SPRIG.ivy);
        if (q === 2 && j > 2) tuft(b, r, site, 0.237, { lo: 0xc35b51, hi: 0xffc27f }, 5, 0.389, 0.12, SPRIG.blossom);
      }
    }
  }
}

function planter(b: MeshBuilder) {
  const r = new Rng(118);
  const pt = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(b.m);
  b.box(0.93, 0.054, 0.227, { color: 0x463536 }, 1.44, 1.279, 2.464);
  for (let i = 0; i < 12; i++) {
    const x = 1.04 + 0.074 * i;
    const p = pt(x, 1.296, r.range(2.378, 2.524));
    const top = pt(x + r.gauss() * 0.073, 1.425 + r.next() * 0.187, 2.599);
    stem(b, [p, top], { r: 0.012, end: 0.006, sides: 3, colour: 0x618235, flex: 0.059 });
    for (let j = 0; j < 6; j++) {
      const a = j * 2.4;
      const tip = pt(x + Math.cos(a) * 0.119, 1.356 + 0.102 * r.gauss(), 2.546 + 0.133 * Math.sin(a));
      blade(b, p, tip, 0.089, -0.14 + 0.44 * Math.sin(a), r.pick([0x82be3d, 0x47733a, 0x9ebd37]), 0.085);
    }
    const color = r.pick([0xf36053, 0xe34445, 0xffc47f, 0xffe2b0]);
    for (let j = 0; j < 6; j++) {
      const a = (j * TAU) / 6;
      const edge = top.clone().add(V(Math.cos(a) * 0.083, Math.sin(a) * 0.083, 0.031 - 0.064 * Math.sin(a)));
      blade(b, top, edge, 0.088, 1.12, color, 0.08, 1.1);
    }
    b.blob(
      0.028,
      0.036,
      0.028,
      0,
      { color: P.gold, sway: 0.058, kind: KIND.foliage },
      x + (top.x - p.x),
      1.308 + top.y - p.y,
      2.622,
    );
  }
}

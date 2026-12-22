/** Stormcrow nests carry the silver streak from a flight feather,
 * the kelp twisting round the outer stones, even stolen survey ribbon.
 * The outside is long, crossed splinters, the inside softer rushes. */
import type { Vector3 } from 'three';
import { feather, nacre, tint } from '../../entities/bestiary/form.ts';
import { plume } from '../../entities/bestiary/plume.ts';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { stem, vertex } from '../growth.ts';
import { TAU, V } from '../kitewick/craft.ts';

const { cos, sin } = Math;
const round = (angle: number, y: number, r: number) => V(r * cos(angle), y, r * sin(angle));
const bark = [0x4e2b32, 0x69322e, 0x844531, 0x8c5430, 0x9e6239, 0xbd8848];
const straw = [0xdc9561, 0xa67b4b, 0xfddc98, 0xf1d49d, 0xe1be86];
type P = Vector3;

export function quill(b: MeshBuilder, a: P, mid: P, c: P, r: number, shade: number, band: boolean) {
  const on = (p: P) => p.applyMatrix4(b.m);
  const n = V(0, 1, 0).transformDirection(b.m);
  plume(b, on(a), on(mid), on(c), r, 0x191633, shade, band ? 0x9fd8e4 : 0x6b7eba, n, true, band);
}

/** The mottling gathers at the round end. The shell is darker and
 * rougher there than the luminous narrow point. */
export function stormEgg(b: MeshBuilder, seed: number, radius: number, more = false) {
  const finish = (wide: number, rings: number) => {
    const base = b.vertexCount;
    const p = V(0, 0, 0),
      n = V(0, 0, 0);
    for (let j = 0; j <= rings; j++) {
      const t = j / rings;
      const angle = Math.PI * (t - 0.5);
      const w = cos(angle),
        y = sin(angle),
        r = radius * (1 - 0.16 * y);
      const dye = tint(0x385173, 0xacfff6, Math.max(0, 1.11 * t - 0.116));
      for (let i = 0; i < wide; i++) {
        const a = (TAU * i) / wide;
        p.set(w * r * cos(a), y * 1.41 * radius, w * r * sin(a)).applyMatrix4(b.m);
        n.set(w * cos(a), y * 0.699 + w * 0.08, w * sin(a)).transformDirection(b.m);
        const a1 = sin(9 * a + seed * 31 + 12 * t) * 0.52 + sin(a * 5 - 19 * t + seed) * 0.48;
        const blot = a1 > 0.738 && t < 0.743;
        const col = blot ? tint(dye, 0x28244b, 0.76) : dye;
        const fire = blot ? 0.08 : 0.184 + 0.688 * t * t;
        vertex(b, p, n, col, 0.447 + 0.531 * t, KIND.glow, 1, 0, fire, 0.36, nacre);
        if (j === 0) continue;
        const u = base + (j - 1) * wide + i,
          v = base + (j - 1) * wide + ((i + 1) % wide);
        if (j > 1) b.rawTri(u, u + wide, v);
        if (j < rings) b.rawTri(u + wide, v + wide, v);
      }
    }
  };
  const near = detail(b, 'throughMid');
  finish(more ? 24 : 14, more ? 16 : 9);
  near();
  const far = detail(b, 'far');
  finish(8, 6);
  far();
}

function fork(
  b: MeshBuilder,
  seed: Rng,
  size: number,
  points: P[],
  w: number,
  end: number,
  hue: number,
  tip?: number,
  n = 5,
) {
  stem(
    b,
    points.map((p) => p.clone().applyMatrix4(b.m)),
    {
      r: w * size,
      end: end * size,
      sides: n,
      colour: hue,
      tip,
      grain: 4,
      twist: seed.range(-1.083, 1.192),
      rib: 0.062,
    },
  );
}

function cradle(b: MeshBuilder, r: Rng, size: number) {
  const phi = r.next() * TAU;
  b.lathe(
    [
      [0, -0.939],
      [1.4, -0.886],
      [1.94, -0.653],
      [2.202, -0.217],
      [2.13, 0.118],
      [1.73, 0.283],
      [1.52, -0.16],
      [0.822, -0.284],
      [0, -0.251],
    ],
    16,
    { color: [0x4c2b2b, 0x976345], ao: [0.463, 0.821], grain: true },
  );
  b.blob(1.77, 0.235, 1.73, 1, { color: [0x8b6c61, 0xf9e4bb], ao: 0.921, finish: feather }, 0, -0.407, 0);
  // Thick intertwined branches. The start and end cross rather than
  // meeting tip to tip, and the dry end splays out over the next rib.
  for (let i = 0; i < 7; i++) {
    const angle = phi + i * 2.399;
    const y = -0.547 + 0.122 * i;
    const w = 1.98 + 0.17 * sin(i * 0.61);
    const arc = r.range(4.11, 6.17);
    const path = [];
    for (let j = 0; j <= 14; j++) {
      const t = j / 14,
        a = angle + arc * t;
      const fan = Math.pow(t, 9);
      const away = 0.413 * fan;
      path.push(
        round(
          a,
          y + 0.169 * sin(a * 3 + i * 1.746) + 0.293 * fan,
          w + 0.156 * sin(2 * a + phi) + 0.136 * cos(4 * a + phi + i) + away,
        ),
      );
    }
    const done = i % 2 === 0 ? detail(b, 'throughMid') : undefined;
    fork(b, r, size, path, r.range(0.135, 0.221), r.range(0.061, 0.135), bark[i % bark.length], straw[i % 3]);
    done?.();
  }
  const end = detail(b, 'throughMid');
  for (let i = 0; i < 17; i++) {
    const a = (i * TAU) / 17 + phi;
    const bough = round(a + r.range(-0.26, 0.29), r.range(-0.29, 0.16), 2.06);
    const tip = round(a + 0.21, r.range(-0.48, 0.611), r.range(2.416, 3.134));
    fork(b, r, size, [round(a, -0.713, 1.64), bough.clone(), tip.clone()], 0.12, 0.037, r.pick(bark), 0xf6d69b, 4);
    const peg = round(a + 0.39, r.range(-0.13, 0.491), r.range(2.464, 3.011));
    fork(b, r, size, [bough.lerp(tip, 0.47), peg], 0.047, 0.016, r.pick(bark), 0xffd895, 4);
  }
  end();
  const close = detail(b, 'near');
  for (let i = 0; i < 13; i++) {
    const a = phi + i * 2.41;
    const path = [];
    const radius = r.range(1.34, 2.229);
    const rise = 0.21 + 0.064 * sin(i * 1.812);
    for (let j = 0; j <= 12; j++) {
      const u = j / 12,
        t = a + u * 2.992;
      path.push(
        round(t, rise + 0.093 * sin(t * 5 + i) + 0.13 * sin(t), radius + 0.167 * sin(4 * t + i) + 0.122 * cos(2 * t - phi)),
      );
    }
    fork(b, r, size, path, 0.053, 0.021, r.pick(straw), undefined, 4);
  }

  for (let i = 0; i < 43; i++) {
    const a = r.range(0, TAU),
      angle = r.range(0.3, 0.96),
      h = r.range(0.044, 0.321);
    const w = r.range(1.391, 2.141);
    fork(
      b,
      r,
      size,
      [round(a, h - 0.1, w - 0.28), round(a + angle * 0.5, h + 0.089, w), round(a + angle, h - 0.022, w + 0.179)],
      0.022,
      0.006,
      r.pick(straw),
      undefined,
      3,
    );
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 2.399 + phi;
    quill(
      b,
      round(a, 0.023, 1.145),
      round(a + 0.213, 0.286, 1.832),
      round(a + 0.564, 0.381, 1.963),
      size * r.range(0.078, 0.151),
      0x31608b,
      i % 3 !== 0,
    );
  }
  close();
}

export function eyrie(b: MeshBuilder, id: number, size = 1, clutch = 3) {
  const r = new Rng(1631 + id * 1751);
  b.push().scale(size);
  cradle(b, r, size);
  for (let j = 0; j < clutch; j++) {
    const a = j * 2.092 + id * 0.66;
    const w = 0.641 + 0.132 * sin(a * 2.65);
    b.push()
      .translate(cos(a) * w, 0.285, sin(a) * w)
      .rotateZ(0.241 * cos(1.31 * a))
      .rotateX(-0.211 * sin(a));
    stormEgg(b, id * 31 + j, 0.367 + r.range(-0.049, 0.074), id === 0);
    b.pop();
  }
  b.pop();
}

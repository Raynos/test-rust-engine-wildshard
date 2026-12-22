import type { Vector3 } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { tuft } from '../crownGrowth.ts';
import { blade, stem, V, vertex } from '../growth.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { P, TAU, brass, hemp } from './craft.ts';

const petals = { lo: 0xd9768e, hi: 0xffdec9 };
const buds = { lo: 0x8f3857, hi: 0xe98386 };
const leaves = { lo: 0x3d542e, hi: 0x96b342 };
const bark = 0x683736;
const umber = 0x462638;
const offset = (p: Vector3, x: number, y: number, z: number) => p.clone().add(V(x, y, z));
const along = (p: Vector3, a: number, r: number, h: number) => offset(p, Math.cos(a) * r, h, Math.sin(a) * r);

/** The keeper's plum grows into the notch between the office roof and the cart.
 * Its southern limb is bent under a row of prayer slips. The blossoms along
 * the lowest sprays open first, in the sun just over the edge of the world. */
export function gatePlum(z: Zone) {
  const k = z.put('westgate', -0.67, -10.76, 0, 2.1);
  const ground = k.world(0, 0, 0);
  k.solid(-0.08, 1.28, 0.09, 0.437, 1.46, 0.431);
  const pt = (x: number, y: number, z: number) => offset(ground, x, y, z);
  const b = k.b.reset();
  k.cloth.reset();
  const rng = new Rng(36448);
  const trunk = [
    pt(0, -0.28, 0),
    pt(0.08, 0.49, -0.11),
    pt(-0.26, 1.36, 0.11),
    pt(-0.123, 2.069, 0.271),
    pt(0.412, 2.791, 0.309),
    pt(0.57, 3.46, 0.303),
    pt(0.466, 4.62, 0.514),
  ];
  stem(b, trunk, { r: 0.719, end: 0.177, colour: bark, tip: 0x9b5748, twist: 1.41, grain: 2, sides: 13, rib: 0.122 });
  const close = detail(b, 'near');
  for (let i = 0; i < 9; i++) {
    const a = ((i + 0.21) * TAU) / 9;
    const foot = along(ground, a + 0.31, rng.range(1.13, 1.56), -0.123);
    const r = ground.clone().lerp(foot, 0.54);
    r.y += rng.range(0.17, 0.28);
    stem(b, [along(trunk[1], a, 0.332, 0.248), along(ground, a, 0.501, 0.296), r, foot], {
      r: 0.223,
      end: 0.062,
      colour: i % 2 ? 0x764943 : 0x58333b,
      grain: 2,
      twist: 0.752,
      sides: 6,
    });
    const ridge = trunk.map((p, j) => along(p, a + 0.27 * j, [0.541, 0.493, 0.393, 0.35, 0.257, 0.203, 0.132][j], -0.04));
    stem(b, ridge, {
      r: 0.128,
      end: 0.043,
      colour: i % 2 ? 0x915146 : umber,
      twist: -0.81,
      sides: 6,
      grain: 2,
      spiral: 0.21,
    });
    if (i % 2 === 1) tuft(b, rng, r, 0.441, leaves, 9, 0.66, 0.14);
  }
  close();
  // The major limbs turn out to the east. Keep the low one over the hay,
  // leaving the wheel shafts and the office side window clear.
  const hook = pt(2.641, 4.063, 1.68);
  const crowns = [
    [trunk[3], pt(-0.754, 2.534, 0.36), pt(-1.262, 3.603, 0.1), pt(-0.961, 5.177, -0.921)],
    [trunk[4], pt(1.159, 3.18, 0.757), pt(1.742, 3.672, 1.431), hook, pt(4.21, 3.963, 1.992), pt(5.173, 4.611, 2.486)],
    [trunk[2], pt(0.576, 1.948, -0.261), pt(1.306, 3.174, -0.956), pt(1.872, 3.674, -1.732), pt(3.3, 4.91, -1.917)],
    [trunk[5], pt(0.277, 4.486, 0.768), pt(0.914, 5.672, 0.449), pt(1.973, 6.724, 0.641)],
    [trunk[5], pt(1.741, 4.16, -0.458), pt(2.833, 4.244, -0.194), pt(3.916, 5.16, 0.103)],
    [trunk[3], pt(-0.526, 2.844, 1.241), pt(-0.178, 3.243, 2.42), pt(-0.353, 3.908, 3.176)],
    [trunk[6], pt(0.514, 4.851, 1.439), pt(1.281, 5.322, 2.09), pt(2.278, 5.891, 2.571)],
  ];
  for (const [i, limb] of crowns.entries()) {
    const end = limb.length - 1,
      centre = limb[end];
    stem(b, limb, {
      r: i === 2 ? 0.282 : 0.236,
      end: 0.079,
      sides: 7,
      twist: 1.76,
      colour: i % 2 ? bark : 0x573038,
      grain: 2,
      rib: 0.145,
      tip: 0x95503c,
    });
    const mid = detail(b, 'throughMid');
    const angle = rng.range(0, TAU);
    for (let j = 0; j < 5; j++) {
      const dir = angle + j * 2.39996;
      const root = limb[end - 1].clone().lerp(centre, j * 0.243);
      const bud = along(centre, dir, rng.range(0.653, 1.278), rng.range(-0.257, 0.466));
      const crook = along(root.clone().lerp(bud, 0.6), dir + 0.688, 0.133, -0.137);
      const tip = along(bud, dir - 0.4, 0.41, 0.512);
      stem(b, [root, crook, bud, tip], {
        r: 0.074,
        end: 0.012,
        sides: 4,
        colour: umber,
        tip: 0xb96064,
        twist: 0.51,
        grain: 2,
        flex: 0.109,
      });
      tuft(b, rng, bud, rng.range(0.668, 1.137), petals, 13, 0.716, 0.26);
      if (j % 2 === 0) tuft(b, rng, crook, 0.524, buds, 11, 0.81, 0.27);
      if (i === 1 || i === 5) blossomSpray(b, rng, bud, dir);
    }
    mid();
    tuft(b, rng, centre, 1.48, petals, 17, 0.71, 0.31);
  }
  const end = detail(b, 'near');
  for (let j = 0; j < 7; j++) {
    const p = along(trunk[3], 0.421 + j * 0.192, 0.322, 0.756 - j * 0.061);
    b.blob(0.069, 0.059, 0.086, 0, { color: [0x8c6444, 0xe3c880], kind: KIND.foliage }, p.x, p.y, p.z);
  }
  windBell(k, crowns[1][2], 0.623, 0xac3847);
  windBell(k, crowns[1][4], 0.794, 0xf2a146);
  windBell(k, crowns[5][2], 0.813, 0x29666f);
  end();
}

function blossomSpray(b: MeshBuilder, r: Rng, p: Vector3, a: number) {
  const kink = along(p, a, 0.436, -0.339),
    tip = along(kink, a + 0.81, 0.257, -0.427);
  stem(b, [p, kink, tip], { r: 0.027, end: 0.01, sides: 3, colour: 0x693546, flex: 0.11 });
  for (let i = 0; i < 7; i++) {
    const j = i / 6,
      side = i % 2 ? -1 : 1;
    const point = j < 0.5 ? p.clone().lerp(kink, 2 * j) : kink.clone().lerp(tip, 2 * j - 1);
    blade(b, point, along(point, a + side * 1.3, r.range(0.24, 0.38), -0.122), 0.098, side * 0.64, 0x869c36, 0.157);
    if (i % 2) continue;
    const end = along(point, a + side, 0.112, -0.078);
    b.blob(0.052, 0.058, 0.05, 0, { color: P.gold, sway: 0.113, kind: KIND.foliage }, end.x, end.y, end.z);
    for (let m = 0; m < 5; m++) {
      const t = a + (m * TAU) / 5;
      const edge = along(end, t, 0.131, -0.051);
      blade(b, end, edge, 0.13, 0.052, r.pick([0xffd3c8, 0xff9797, 0xf6b9a8]), 0.148, 1.08);
    }
  }
}

function windBell(k: Kit, p: Vector3, length: number, tint: number) {
  const b = k.b;
  const end = offset(p, 0, -length, 0);
  b.pole(p, end, 0.022, 4, hemp);
  b.push().translate(end.x, end.y, end.z);
  b.blob(0.058, 0.065, 0.058, 0, { color: tint }, 0, 0.174);
  b.lathe(
    [
      [0.008, 0.14],
      [0.081, 0.111],
      [0.129, 0.04],
      [0.144, -0.042],
      [0.116, -0.047],
      [0.049, 0.045],
      [0.008, 0.063],
    ],
    8,
    brass,
  );
  b.ring(0.133, 0.016, 4, 9, { color: P.brick }, 0, -0.016, 0);
  b.blob(0.036, 0.048, 0.036, 0, { color: P.soot }, 0, -0.063, 0);
  b.pop();
  const edge = (f: number, s: number) =>
    offset(end, f * 0.199 + s * 0.052, -0.084 - 0.512 * f, 0.107 * Math.sin(f * 3.1) + s * 0.061 * (0.69 - f));
  const paper = k.cloth;
  for (let j = 0; j < 6; j++) {
    const t = j / 6,
      u = (j + 1) / 6;
    const l = edge(t, -1),
      r = edge(t, 1),
      a = edge(u, 1),
      d = edge(u, -1);
    const n = r.clone().sub(l).cross(d.clone().sub(l)).normalize();
    const ink = j === 4 ? P.chalk : tint;
    const v = (q: Vector3, f: number) => vertex(paper, q, n, ink, 0.98, KIND.foliage, 1, 0.34 * f, 0, 0.73, 16);
    const i = v(l, t);
    v(r, t);
    v(a, u);
    v(d, u);
    paper.rawTri(i, i + 1, i + 2);
    paper.rawTri(i, i + 2, i + 3);
  }
}

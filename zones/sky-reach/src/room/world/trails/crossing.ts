import type { Vector3 } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, P, SIDES, V, beam, brass, hemp, panel, redwood } from '../kitewick/craft.ts';

const copper: Paint = { color: [0x54454d, 0x488481], kind: KIND.metal, ao: [.64, 1] };
const cream: Paint = { color: [0xcd8753, 0xffecba] };
const rail: Paint = { color: [0x975132, 0xffcb7d], ao: [.69, 1], jitter: .11 };
const rope: Paint = { color: [0x674033, 0xb47a48], ao: [.66, 1] };
const grain = [0xc98046, 0xb46b43, 0xd19157, 0xe8a85d, 0xb97448, 0xb26038];
const flags = [P.red, 0x20867e, 0x904869, 0xce6b1a];

type Arc = (u: number) => Vector3;

/** Outboard forked ribbons. The hem and the cloth share every seam. */
function swallowtail(b: MeshBuilder, color: number) {
  const cut = (t: number, h: number) => {
    const notch = 1 - Math.abs(h - .5) * 2;
    return V(.139 + .899 * t - .31 * notch * t ** 6,
      1.816 - h * .453 - .36 * t - .062 * Math.sin(t * 4.67),
      .125 * Math.sin(t * 6.74) + .102 * t * h);
  };
  const seam = [0, .104, .5, .897, 1];
  for (let j = 0; j < 8; j++) {
    const u = j / 8, v = (j + 1) / 8;
    for (let i = 1; i < seam.length; i++) {
      const top = seam[i - 1], low = seam[i];
      const dye = i === 1 || i === 4 || j === 1 ? P.ivory : j === 0 ? P.amber : color;
      panel(b, cut(u, top), cut(v, top), cut(v, low), cut(u, low), dye, u * .32, v * .32);
    }
  }
}

/** +X points out over the water. A buried stone footing carries the
 * lower rope and an iron heart takes the weight of the handrope. */
function bollard(k: Kit, base: Vector3, yaw: number, end: number, side: number, lanterns: boolean, color: number) {
  const b = k.b;
  const y = yaw + (side > 0 ? PI : 0);
  const along = -end * side;
  const dye: Paint = { color, grain: 'y', ao: [.65, 1] };
  b.push().translate(base.x, base.y, base.z).rotateY(y);
  b.cyl(.248, .319, .609, 7, { color: [0x6e4950, 0xc59975], kind: KIND.rock }, 0, -.416, 0);
  b.cyl(.149, .211, 1.767, 8, redwood, 0, .186, 0);
  b.cyl(.21, .232, .34, 8, dye, 0, .317, 0);
  b.cyl(.186, .19, .372, 8, dye, 0, 1.383, 0);
  b.cyl(.236, .19, .121, 8, copper, 0, 1.769, 0);
  b.cone(.241, .226, 8, brass, 0, 1.884, 0);
  const mid = detail(b, 'throughMid');
  b.cyl(.238, .259, .122, 8, copper, 0, .184, 0);
  b.cyl(.238, .222, .076, 8, cream, 0, .587, 0);
  b.cyl(.189, .201, .228, 8, rope, 0, 1.189, 0);
  b.pole(V(.44, -.151, -along * .519), V(.09, 1.091, 0), .112, 6, beam, .085);
  b.box(.17, .229, .326, copper, 0, 1.451, along * .134);
  b.pole(V(-.14, 1.451, along * .214), V(.14, 1.451, along * .214), .071, 6, brass);
  b.blob(.085, .123, .085, 0, copper, 0, 2.112, 0);
  mid();
  const close = detail(b, 'near');
  for (let i = 0; i < 3; i++) {
    b.push().translate(0, 1.222 + .063 * i, 0).rotateZ(.051 * along);
    b.ring(.19, .037, 4, 8, i === 1 ? hemp : rail);
    b.pop();
  }
  b.cyl(.197, .194, .038, 8, cream, 0, 1.679, 0);
  b.cyl(.244, .236, .042, 8, brass, 0, .279, 0);
  b.cyl(.243, .249, .044, 8, brass, 0, 1.861, 0);
  for (const s of SIDES) {
    b.push().translate(0, .444, s * .214).rotateZ(PI / 4);
    b.box(.139, .139, .023, brass);
    b.box(.08, .08, .032, copper).pop();
  }
  close();
  if (lanterns && side > 0) {
    b.box(.849, .089, .134, beam, .351, 1.749, 0);
    b.beam(V(.127, 1.246, 0), V(.516, 1.734, 0), .066, redwood);
    b.box(.14, .111, .152, brass, .683, 1.74, 0);
    b.torus(.088, .023, 4, 7, copper, .677, 1.638, 0);
  }
  b.pop();
  if (lanterns && side > 0) {
    k.lantern(base.x + Math.cos(y) * .677, base.y + 1.24, base.z - Math.sin(y) * .677, 1.136);
  }
  if (lanterns && side < 0) {
    k.cloth.push().translate(base.x, base.y, base.z).rotateY(y);
    swallowtail(k.cloth, color);
    k.cloth.pop();
  }
}

/** Edge nails and keeper bands bind each group to the long load ropes.
 * Use each board's true run along the slope, including the uphill end. */
function planking(b: MeshBuilder, rng: Rng, w: number, n: number, yaw: number, at: Arc) {
  for (let i = 0; i < n; i++) {
    const a = at(i / n), c = at((i + 1) / n), p = a.clone().lerp(c, .5);
    const pitch = Math.atan2(c.y - a.y, Math.hypot(c.x - a.x, c.z - a.z));
    const end = i < 2 || i >= n - 2, group = i % 4 === 1;
    const d = a.distanceTo(c) - rng.range(.017, .037);
    const width = end ? w + .23 : w + rng.range(.039, .201);
    const stain = end ? 0x9b5440 : rng.pick(grain);
    b.push().translate(p.x, p.y, p.z).rotateY(yaw).rotateX(-pitch);
    b.box(width, .126, d, { color: [0x754138, stain], ao: [.54, 1], grain: true, jitter: .076 },
      rng.range(-.048, .048), -.067, 0);
    if (group || end) b.box(w + .446, .132, .162, beam, 0, -.187, 0);
    const near = detail(b, 'near');
    for (const s of SIDES) {
      const x = s * (w / 2 - .183);
      if (group || end) b.box(.139, .015, d * .99, end ? brass : copper, x, .003, 0);
      b.cyl(.032, .041, .023, 5, group || end ? brass : copper, x, group || end ? .008 : -.006, 0);
      if (group) {
        const cap = s * (w / 2 + .124);
        b.box(.081, .159, .177, copper, cap, -.187, 0);
      }
    }
    if (i % 3) {
      const sx = rng.pick(SIDES) * width / 2, z = rng.range(-.121, .12);
      b.tri(V(sx * .941, .001, z - .016), V(sx * .941, .001, z + .016),
        V(sx * rng.range(.47, .759), .001, z + .059), { color: 0x7a4032 }, true);
    }
    near();
    b.pop();
  }
}

function rigging(b: MeshBuilder, at: Arc, n: number, side: Vector3, w: number) {
  const line = (t: number) => at(t).addScaledVector(side, w * .5 + .02);
  let foot = line(0), railTop = foot.clone();
  railTop.y += 1.448;
  foot.y -= .125;
  for (let j = 1; j <= n; j++) {
    const t = j / n;
    const base = line(t), high = base.clone();
    base.y -= .125;
    high.y += 1.006 + .442 * (2 * t - 1) ** 2;
    b.pole(railTop, high, .039, 5, rail);
    b.pole(foot, base, .077, 5, rope);
    if (j < n) b.beam(base, high, .041, hemp);
    const mid = detail(b, 'throughMid');
    b.beam(foot.clone().lerp(railTop, .319), base.clone().lerp(high, .319), .038, rope);
    if (j > 1 && j < n) {
      const tie = foot.clone().lerp(base, .5);
      tie.y += .021;
      b.beam(railTop, tie, .027, rail);
      b.beam(tie, high, .027, rail);
    }
    mid();
    const near = detail(b, 'near');
    if (j < n) {
      b.blob(.071, .094, .071, 0, rope, high.x, high.y, high.z);
      b.cyl(.052, .048, .095, 5, j % 4 ? hemp : brass, high.x, high.y - .139, high.z);
      b.cyl(.041, .043, .129, 5, copper, base.x, base.y + .177, base.z);
    }
    near();
    foot = base;
    railTop = high;
  }
}

export function crossing(k: Kit, at: Arc, width: number, len: number, yaw: number, lanterns: boolean) {
  const a = at(0), c = at(1);
  const rng = new Rng(Math.round(197 * a.x - 151 * c.z));
  const color = rng.pick(flags);
  const flat = V(Math.sin(yaw), 0, Math.cos(yaw));
  planking(k.b, rng, width, Math.max(6, Math.round(len / .46)), yaw, at);
  for (const s of SIDES) {
    const side = V(-flat.z * s, 0, flat.x * s);
    rigging(k.b, at, Math.max(5, Math.round(len / 1.48)), side, width);
    for (const end of SIDES) {
      const base = (end > 0 ? a : c).clone().addScaledVector(side, width / 2 + .02).addScaledVector(flat, -.2 * end);
      bollard(k, base, yaw, end, s, lanterns, color);
    }
  }
}

/** Handrails start on splayed anchors on the grassy bank. Keep the
 * ropes above the knee so that the last few metres of cliff stay visible. */
export function handrail(k: Kit, start: Vector3, end: Vector3, yaw: number, sign: number) {
  const b = k.b;
  const color: Paint = { color: 0xb9352b, grain: 'y' };
  const ropeAt = (u: number, h: number) => {
    const p = start.clone().lerp(end, u);
    p.y += h - 0.113 * Math.sin(PI * (u < 0.48 ? u / 0.48 : (u - 0.48) / 0.52));
    return p;
  };
  const post = (t: number, scale: number) => {
    const p = start.clone().lerp(end, t);
    b.push().translate(p.x, p.y, p.z).rotateY(yaw).scale(scale, 1, scale);
    b.cyl(0.193, 0.245, 0.685, 7, { color: [0x754a44, 0xbb8460], kind: KIND.rock }, 0, -0.489);
    b.cyl(0.129, 0.16, 1.149, 8, redwood, 0, 0.18);
    b.cyl(0.163, 0.177, 0.237, 8, color, 0, 0.321);
    b.cyl(0.17, 0.173, 0.154, 8, rope, 0, 1.067);
    b.cyl(0.154, 0.191, 0.081, 8, copper, 0, 1.236);
    b.cone(0.185, 0.156, 8, brass, 0, 1.308);
    const near = detail(b, 'near');
    b.cyl(0.196, 0.207, 0.049, 8, brass, 0, 0.203);
    b.cyl(0.178, 0.182, 0.031, 8, cream, 0, 0.496);
    b.cyl(0.161, 0.158, 0.052, 8, copper, 0, 0.679);
    for (const y of [1.056, 1.149]) b.ring(0.163, 0.025, 4, 8, hemp, 0, y, 0);
    b.push()
      .translate(-sign * 0.154, 0.418, 0)
      .rotateX(0.785);
    b.box(0.043, 0.125, 0.125, cream);
    b.box(0.048, 0.073, 0.073, brass).pop();
    b.pole(V(0, 0.797, 0.05), V(sign * 0.429, -0.233, 0.121), 0.081, 5, beam);
    near();
    b.pop();
  };
  post(0.48, 0.81);
  post(1, 1.12);
  const near = detail(b, 'near');
  for (const [a, d] of [
    [0, 0.48],
    [0.48, 1],
  ]) {
    for (let i = 0; i < 6; i++) {
      const p = a + ((d - a) * i) / 6,
        q = a + ((d - a) * (i + 1)) / 6;
      b.pole(ropeAt(p, 1.126), ropeAt(q, 1.126), 0.054, 6, rail);
      b.pole(ropeAt(p, 0.567), ropeAt(q, 0.567), 0.032, 5, rope);
      if (i % 2 === 1) {
        b.pole(ropeAt(p, 1.149), ropeAt(p, 0.527), 0.021, 4, hemp);
        const knot = ropeAt(p, 1.119);
        b.cyl(0.069, 0.073, 0.121, 6, i === 3 ? color : rope, knot.x, knot.y - 0.064, knot.z);
      }
    }
  }
  near();
  const away = detail(b, 'beyondNear');
  for (const [a, d] of [
    [0, 0.48],
    [0.48, 1],
  ])
    b.beam(ropeAt(a, 1.144), ropeAt(d, 1.144), 0.08, rail);
  away();
}

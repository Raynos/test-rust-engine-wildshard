/** Rusty gates and courses of drystone following the pasture. The meadow
 * drops more than three metres along the ring. Set every upright into
 * the ground at its own foot and rake the rails between the stones. */
import type { Vector3 } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { V, TAU, SIDES, brass, beam, hemp, redwood } from '../kitewick/craft.ts';
import { slope } from '../mill/pasture.ts';
import type { Ground } from '../mill/pasture.ts';
import type { Zone } from '../zone.ts';
import type { Kit } from '../kit.ts';
import { bronze, white } from './palette.ts';
import { iron } from '../camp/thread.ts';

const moss: Paint = { color: [0x65504a, 0xb6ac73], kind: KIND.rock, jitter: 0.057 };
const whitewash: Paint = { color: [0xd48851, 0xffdfaa], grain: true };
const strata = [0x9c816c, 0x8d7668, 0xb09576, 0xb89272, 0x806566];
const { sin, cos } = Math;
const lift = (p: Vector3, y: number) => p.clone().add(V(0, y, 0));

/** A wall of dressed stones with a row of coping set on edge. */
function course(k: Kit, r: Rng, ground: Ground, a: Vector3, c: Vector3, posts: boolean) {
  const b = k.b;
  const dx = c.x - a.x,
    dz = c.z - a.z,
    yaw = Math.atan2(dx, dz);
  const len = Math.hypot(dx, dz);
  const at = (t: number) => ground(a.x + dx * t, a.z + dz * t);
  const n = Math.ceil(len / 1.31);
  for (let j = 0; j < n; j++) {
    const p = at((j + 0.5) / n);
    const h = posts ? 1.027 : 0.884;
    k.solid(
      p.x,
      p.y + h * 0.5 - 0.143,
      p.z,
      posts ? 0.098 : 0.253,
      h * 0.5 + 0.143,
      (len * 0.5) / n,
      posts ? 'wood' : 'stone',
      yaw,
    );
    if (posts) {
      for (const y of [0.371, 0.839]) {
        const u = lift(at(j / n), y),
          v = lift(at((j + 1) / n), y + r.range(-0.011, 0.024));
        b.beam(u, v, 0.091, y > 0.4 ? redwood : beam, 0.118);
      }
      if (j === 1 || j === n - 1) b.beam(lift(at(j / n), 0.141), lift(at((j + 1) / n), 0.939), 0.062, redwood);
      const thick = j === 1 ? 0.139 : 0.112;
      const foot = at(j / n);
      b.beam(lift(foot, -0.414), lift(foot, r.range(1.099, 1.173)), thick, beam);
      for (let i = 0; i < 3; i++) b.ring(0.09, 0.021, 3, 5, hemp, foot.x, foot.y + 0.819 + i * 0.049, foot.z);
    } else {
      b.push()
        .translate(p.x, p.y + 0.219, p.z)
        .rotateY(yaw);
      b.box(0.471, 0.901, len / n + 0.024, { color: [0x382f38, 0x7a6153], kind: KIND.rock });
      b.pop();
    }
  }
  if (posts) return;
  for (let y = 0; y < 4; y++) {
    const cap = y === 3,
      count = Math.max(2, Math.round(len / (cap ? 0.344 : 0.674)));
    const joints = [0];
    for (let j = 1; j < count; j++) joints.push((j + r.range(-0.221, 0.237)) / count);
    joints.push(1);
    for (let j = 0; j < count; j++) {
      const t = 0.5 * (joints[j] + joints[j + 1]);
      const w = len * (joints[j + 1] - joints[j]);
      const p = at(t);
      const h = cap ? r.range(0.227, 0.378) : 0.29;
      const low = y === 0 ? 0.358 : 0;
      const dye = r.pick(strata);
      const coat: Paint = { color: [0x61505a, dye], kind: KIND.rock, jitter: 0.067, ao: [0.711, 0.97] };
      b.push()
        .translate(p.x, p.y - 0.177 + y * 0.301 - low, p.z)
        .rotateY(yaw)
        .rotateZ(r.range(-0.073, 0.081));
      b.scale(r.range(0.617, 0.714), 1, w * 1.092);
      b.cyl(0.534, 0.578, h + 0.047 + low, cap ? 6 : 7, cap && (j + y) % 3 !== 2 ? moss : coat);
      b.pop();
      if (cap && j % 4 === 1) {
        b.push()
          .translate(p.x, p.y + 0.476, p.z)
          .rotateY(yaw);
        b.blob(0.174, 0.128, 0.185, 0, moss, 0.292, -0.331, 0);
        b.pop();
      }
    }
  }
}

function gate(k: Kit, at: Vector3, yaw: number, wicket: boolean) {
  const b = k.b;
  b.push().translate(at.x, at.y, at.z).rotateY(yaw);
  const h = wicket ? 1.61 : 2.284;
  b.box(0.231, h + 0.861, 0.224, redwood, 0, h * 0.5 - 0.421, 0);
  b.cyl(0.231, 0.334, 0.843, 7, white, 0, -0.414, 0);
  b.box(0.257, 0.194, 0.258, whitewash, 0, h - 0.151, 0);
  b.box(0.281, 0.053, 0.284, iron, 0, h - 0.263, 0);
  b.push()
    .translate(0, h, 0)
    .rotateY(Math.PI / 4);
  b.cone(0.189, 0.211, 4, bronze);
  b.pop();
  k.solid(at.x, at.y + 0.916, at.z, 0.147, 1.239, 0.147, 'wood', yaw);
  for (const y of [0.365, 0.869, 1.055]) b.box(0.249, 0.102, 0.243, iron, 0, y, 0);
  const end = detail(b, 'near');
  for (let j = 0; j < 6; j++) b.ring(0.159, 0.019, 4, 8, hemp, 0, h - 0.517 + 0.046 * j, 0);
  for (const s of SIDES) b.torus(0.123, 0.023, 5, 11, bronze, 0, 1.266, 0.169 * s);
  end();
  b.pop();
}

/** Two old openings remain. The uphill gate stands wide for boards
 * arriving from the southeast. The wicket leads to the cottage. */
export function foldWall(z: Zone) {
  const k = z.put('skyfold', -4, 2, 0, 11),
    ground = slope(k, z.isl('skyfold')),
    r = new Rng(225109);
  const point = (i: number) => ground(11 * cos((TAU * i) / 14), 11 * sin((TAU * i) / 14));
  for (let i = 0; i < 14; i++) {
    if (i === 3 || i === 0 || i === 1) continue;
    course(k, r, ground, point(i), point(i + 1), i === 2 || i === 5 || i === 8 || i === 9 || i === 13);
  }
  const gates = [0, 2, 3, 4, 5, 6, 8, 10, 13];
  for (const i of gates) gate(k, point(i), (-TAU * i) / 14, i !== 0 && i !== 2);
  // Hurdle swung right back and fastened against the pasture wall.
  const a = point(0),
    c = point(13);
  for (let j = 0; j < 6; j++) {
    const t = 0.087 + j * 0.119;
    const p = ground(a.x + (c.x - a.x) * t - 0.174, a.z + (c.z - a.z) * t);
    k.b.beam(lift(p, 0.157), lift(p, r.range(0.838, 1.228)), 0.083, j % 2 ? beam : redwood, 0.125);
  }
  const p = lift(a, 0.817).add(V(-0.15, 0, -0.163)),
    q = lift(c, 0.351).add(V(-0.119, 0, 0.492));
  k.b.beam(p, q, 0.089, whitewash);
  k.b.beam(lift(p, -0.361), lift(q, 0.432), 0.091, redwood);
  k.b.torus(0.118, 0.031, 6, 11, brass, a.x - 0.111, a.y + 1.16, a.z + 0.106);
}

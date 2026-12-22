import type { Vector3 } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import type { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { PI, SIDES, TAU, V } from '../kitewick/craft.ts';
import { bark, brass, cool, gold, warm } from './palette.ts';
import type { Shaft } from './shaft.ts';

const rind: Paint = { color: 0x9d5f47, grain: 'y', jitter: 0.061 };
const knot: Paint = { color: 0x784038, grain: 'y', jitter: 0.063 };
const furrow: Paint = { color: 0x503143, grain: 'y', jitter: 0.057 };
const olive: Paint = { color: [0x365457, 0x7dab60], sss: 0.33, kind: KIND.foliage };
const fern: Paint = { color: [0x5a7855, 0xc9b957], sss: 0.37, kind: KIND.foliage };

type Curve = (u: number) => Vector3;
function branch(a: Vector3, c: Vector3, d: Vector3, e: Vector3): Curve {
  return t => {
    const v = 1 - t;
    return a.clone().multiplyScalar(v ** 3).addScaledVector(c, 3 * t * v * v)
      .addScaledVector(d, 3 * t * t * v).addScaledVector(e, t ** 3);
  };
}

/** Lay contiguous helical strips along a curved root. The cross
 * section fattens at both shoulders where it enters the stone. */
function sweep(b: MeshBuilder, curve: Curve, radius: number, tip: number, twist: number,
  steps: number, n: number, glow?: Paint): void {
  const section = (i: number): Vector3[] => {
    const u = i / steps;
    const center = curve(u);
    const tangent = curve(u + 0.002).sub(curve(u - 0.002)).normalize();
    const normal = tangent.clone().cross(V(1, 0, 0)).normalize();
    const lateral = normal.clone().cross(tangent);
    const r = (radius + (tip - radius) * u) * (1 + 0.159 * Math.cos(2 * TAU * u) + 0.25 * (1 - u) ** 6);
    const ring: Vector3[] = [];
    for (let j = 0; j < n; j++) {
      const a = TAU * j / n + u * twist;
      const width = r * (j % 3 === 0 ? 1.09 : j % 3 === 1 ? 0.86 : 1);
      ring.push(center.clone().addScaledVector(lateral, Math.cos(a) * width)
        .addScaledVector(normal, Math.sin(a) * width));
    }
    return ring;
  };
  let previous = section(0);
  for (let i = 1; i <= steps; i++) {
    const next = section(i);
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      const streak = j === 1 && glow && i > 1 && i < steps;
      b.quad(previous[j], previous[k], next[k], next[j],
        streak ? glow : j % 3 === 0 ? furrow : j % 3 === 1 ? knot : rind);
    }
    previous = next;
  }
}

/** A hanging frond with pairs of folded leaves and hooked tips. */
export function frond(b: MeshBuilder, length: number, lean: number, count: number): void {
  const center = (u: number) => V(0.21 * Math.sin(u * 5) + lean * u,
    -length * u, -0.118 * Math.sin(u * 8) - 0.281 * u);
  let prev = center(0);
  for (let j = 1; j <= count; j++) {
    const next = center(j / count);
    const w = 0.021 * (1.31 - j / count);
    b.quad(prev.clone().add(V(-w, 0, 0)), next.clone().add(V(-w, 0, 0)),
      next.clone().add(V(w, 0, 0)), prev.clone().add(V(w, 0, 0)), olive, true);
    for (const s of SIDES) {
      const u = (j - (s < 0 ? 0.57 : 0.24)) / count;
      const a = center(u);
      const size = (0.233 + 0.067 * length) * (1.197 - u) * s;
      const ridge = a.clone().add(V(size * 0.54, -0.048, -0.181));
      const top = a.clone().add(V(size, -0.028 - u * 0.16, -0.197));
      const l = a.clone().add(V(0.32 * size, 0.073, -0.066));
      const r = a.clone().add(V(0.42 * size, -0.166, -0.02));
      b.quad(a, l, top, ridge, j % 3 ? olive : fern, true);
      b.quad(a, ridge, top, r, olive, true);
    }
    prev = next;
  }
}

function fruit(b: MeshBuilder, lamp: Paint): void {
  b.push().rotateX(0.139);
  b.cyl(0.031, 0.059, 0.366, 5, bark, 0, -0.346, 0);
  b.cyl(0.132, 0.274, 0.386, 8, lamp, 0, -0.701, 0);
  b.cyl(0.274, 0.152, 0.184, 8, lamp, 0, -0.885, 0);
  b.cyl(0.15, 0.043, 0.113, 6, gold, 0, -0.994, 0);
  for (let j = 0; j < 5; j++) {
    b.push().rotateY(TAU * j / 5);
    b.tri(V(-0.183, -0.366, 0.067), V(-0.167, -0.748, 0.293), V(0.131, -0.308, 0.075), olive, true);
    b.pop();
  }
  b.pop();
}

function bearer(k: Kit, shaft: Shaft, y: number, stage: number, floorR: number,
  a: number, hand: number, rise: number, reach: number): void {
  const heart = stage === 3;
  const b = k.b;
  const size = [1.094, 0.737, 0.798, 1.27][stage];
  const az = a - hand * 0.111;
  const h = Math.max(reach, shaft.keel(az) - y + 5.415);
  const r = shaft.radius(az, y + h);
  const shoulder = floorR + (r - floorR) * 0.83;
  const trunk = branch(V(0, -1.226, floorR - 2.272), V(-1.231 * hand, -0.983, floorR + 3.71),
    V(0.863 * hand, rise, shoulder - 0.905), V(r * hand * 0.11, h, r + 1.28));
  b.push().rotateY(PI / 2 - a);
  sweep(b, trunk, size, size * 0.79, hand * 2.937, heart ? 16 : 10, 9);
  const mid = detail(b, 'throughMid');
  const fork = branch(trunk(0.127), V(1.451 * hand, -0.963, floorR + 0.68),
    V(2.041 * hand, rise, shoulder - 2.108), trunk(0.822));
  sweep(b, fork, size * 0.427, size * 0.146, -hand * 1.382, 8, 6);
  const twig = branch(trunk(0.426), V(-2.339 * hand, rise + 0.384, shoulder - 0.883),
    V(-2.172 * hand, h * 0.7, r - 0.281), V(-3.027 * hand, h + 3.651, r + 3.51));
  sweep(b, twig, size * 0.516, size * 0.163, hand * 1.491, 6, 6);
  const lamp = stage === 0 ? cool : warm;
  const bud = fork(0.659);
  b.push().translate(bud.x, bud.y, bud.z).scale(heart ? 1.65 : 1.185);
  fruit(b, lamp);
  k.lights.push({ pos: V(0, -0.661, 0).applyMatrix4(b.m), size: heart ? 2.6 : 1.93,
    color: stage === 0 ? 0x76efce : 0xffb349 });
  b.pop();
  mid();
  const close = detail(b, 'near');
  // Two smaller runners weave over and under the main root.
  const runner = branch(trunk(0.2), V(-2.012 * hand, 0.862, floorR + 1.997),
    V(2.45 * hand, rise, shoulder - 2.723), trunk(0.726));
  sweep(b, runner, 0.18, 0.093, 1.284, 9, 5, lamp);
  for (const s of SIDES) {
    const p = (s < 0 ? fork : trunk)(heart ? 0.492 : 0.716);
    b.push().translate(p.x, p.y, p.z - 0.31);
    frond(b, 2.011 + 0.643 * s + stage * 0.43, 0.774 * s, 7);
    b.pop();
  }
  // Brass staples lock the roots to the edge of the floor.
  const skirt = (heart ? 2.4 : 1.6);
  for (const s of SIDES) {
    b.box(0.224, skirt - 0.103, 1.06, brass, s * 0.826, -skirt / 2, floorR - 0.336);
    b.beam(V(s * 0.826, -0.282, floorR - 0.253), V(s * 0.563, -0.463, floorR + 0.451), 0.181, gold);
  }
  b.pop();
  close();
}

export function tieGallery(k: Kit, shaft: Shaft, y: number, r: number, stage: number, rng: Rng): void {
  // The intervals at .60 and .60 + π are used by the diving currents,
  // and the one at 2.618 by the cage and its two cables.
  const bearings = [-0.212, 1.104, 2.056, 3.112, 4.393, 5.454];
  for (let j = 0; j < bearings.length; j++) {
    const a = bearings[j] + rng.range(-0.086, 0.086);
    const hand = j % 2 ? -1 : 1;
    bearer(k, shaft, y, stage, r, a, hand, rng.range(3.15, 6.87), rng.range(10.619, 17.642));
  }
}

/** The west root is rooted in the north standard of the Keel Current.
 * A perfectly regular octagon would run through its launch lane. */
export function heartAngle(i: number): number {
  return i * PI / 4 + (i === 4 ? 0.065 : -0.2);
}

export function tieHeart(k: Kit, shaft: Shaft, y: number, r: number): void {
  for (let i = 0; i < 8; i++) {
    const a = heartAngle(i);
    bearer(k, shaft, y, 3, r, a, i % 2 ? -1 : 1, 11.921, 20.386 + 2.115 * (i % 3));
  }
}

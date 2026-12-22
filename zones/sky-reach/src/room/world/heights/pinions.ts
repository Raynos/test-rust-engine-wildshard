/** Ruined screen on the ridge behind the bird. The brass feathers
 * continue the curve of the two arch heads. One bay has lost most
 * of its great quills and the opposite abutment stands alone. */
import type { Vector3 } from 'three';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { V, SIDES, PI } from '../kitewick/craft.ts';
import { slope } from '../mill/pasture.ts';
import type { Zone } from '../zone.ts';
import type { Kit } from '../kit.ts';
import { bronze, enamel, gilt, marble, night, rose, salt, slate, verde, white } from './palette.ts';

const { sin, cos } = Math;
const quills: Paint[] = [{ color: [0x1e1834, 0x454876], kind: 7 }, verde, { color: [0x361e4b, 0x6e4e66], kind: 7 }];

function plume(b: MeshBuilder, index: number, h: number, tilt: number, x: number, y: number) {
  b.push().translate(x, y, 0).rotateZ(tilt);
  const coat = quills[index % 3];
  const stem = (t: number) => V(-h * 0.159 * t * t, h * t, 0.09 * sin(PI * t));
  const p = (t: number, side: number, tip = 0) => {
    const r = (0.193 + 0.516 * sin(t * PI)) * (1 - t ** 4);
    return stem(t).add(V((r + tip) * side, 0.612 * sin(PI * t) * side, -0.106));
  };
  for (let i = 0; i < 7; i++) {
    const a = i / 7,
      c = (i + 1) / 7;
    const lo = stem(a),
      hi = stem(c);
    const skin = i === 5 ? gilt : i === 6 ? bronze : i === 0 ? night : coat;
    b.pole(lo, hi, 0.068 - 0.035 * a, 5, i === 0 ? night : gilt, 0.068 - 0.035 * c);
    for (const s of SIDES) {
      const P = p(a, s),
        Q = p(c, s);
      if (i === 2 && s === (index % 2 ? 1 : -1)) {
        const slash = p(c - 0.019, s, -0.236);
        b.quad(lo, P, slash, hi, skin, true);
        b.pole(P, slash, 0.027, 4, bronze, 0.014);
      } else b.quad(lo, P, Q, hi, skin, true);
      b.pole(P, Q, 0.017, 4, bronze, 0.016);
      if (i === 4 || i === 1) b.pole(lo, p(c - 0.043, s, -0.047), 0.021, 4, bronze, 0.009);
    }
  }
  b.blob(0.429, 0.58, 0.316, 1, bronze, 0, 0.598, 0);
  for (const s of SIDES) b.blob(0.25, 0.395, 0.095, 1, enamel[(index + 2) % 3], 0, 0.647, s * 0.256);
  b.pop();
}

function pier(k: Kit, i: number, low: Vector3, high: number) {
  const b = k.b,
    x = low.x,
    h = high - low.y;
  k.solid(x, low.y + h * 0.5 - 0.53, 0, 0.796, h * 0.5 + 0.53, 0.762, 'stone');
  b.push().translate(x, low.y, 0);
  const plinth = i === 0 ? marble : slate;
  b.cyl(0.885, 1.43, 3.41, 8, plinth, 0, -2.412, 0);
  b.cyl(1.069, 1.239, 0.458, 8, salt, 0, 0.782, 0);
  b.cyl(0.709, 0.958, h - 1.079, 8, plinth, 0, 1.1, 0);
  b.box(1.907, 0.619, 1.894, night, 0, h - 0.324, 0);
  b.box(1.994, 0.134, 1.955, gilt, 0, h - 0.63, 0);
  b.cyl(0.797, 0.836, 0.411, 8, verde, 0, h - 0.985, 0);
  const middle = detail(b, 'throughMid');
  for (let m = 0; m < 6; m++) {
    const t = m / 6;
    b.cyl(
      0.943 - 0.221 * t,
      0.985 - 0.22 * t,
      (h - 2.136) / 6 - 0.016,
      8,
      m === 1 ? rose : marble,
      0,
      1.181 + t * (h - 2.136),
      0,
    );
  }
  for (let j = 0; j < 8; j++) {
    b.push().rotateY((PI * (j + 0.5)) / 4);
    b.beam(V(0, 1.238, 0.912), V(0, h - 0.846, 0.748), 0.079, white);
    b.box(0.321, 0.311, 0.16, bronze, 0, h - 0.343, 0.969);
    b.blob(0.112, 0.132, 0.07, 0, verde, 0, h - 0.343, 1.061);
    b.pop();
  }
  middle();
  b.pop();
}

/** Individual wedge stones. The sloping outer edge and projecting
 * keystone are landable from above. */
function arch(k: Kit, x: number, y: number) {
  const b = k.b;
  const n = 13,
    r = 3.439;
  for (let i = 0; i < n; i++) {
    const key = i === 6;
    const a = (i * PI) / n,
      c = ((i + 1) * PI) / n;
    const edge = (t: number, d: number, f = 0) => V(x + cos(t) * d, y + sin(t) * d, f);
    const high = r + (key ? 1.264 : 0.958),
      low = r - (key ? 0.242 : 0),
      span = key ? 0.937 : 0.747;
    const coat = key ? night : i % 4 === 0 ? rose : i % 3 === 1 ? white : marble;
    for (const s of SIDES) {
      const z = span * s;
      const stone = [edge(a, low, z), edge(a, high, z), edge(c, high, z), edge(c, low, z)];
      if (s < 0) stone.reverse();
      b.quad(stone[0], stone[1], stone[2], stone[3], coat);
      k.walk.quad(stone[0], stone[1], stone[2], stone[3], coat);
      const knot = edge((a + c) * 0.5, r + 0.463, z);
      b.pole(edge(a, r + 0.176, z), edge(c, r + 0.176, z), 0.06, 5, gilt);
      if (i % 2 === 0) {
        b.push()
          .translate(knot.x, knot.y, knot.z)
          .rotateZ((a + c) * 0.5 + PI * 0.25);
        b.box(0.328, 0.328, 0.118, bronze);
        b.box(0.233, 0.233, 0.144, key ? enamel[2] : verde);
        b.pop();
      }
      const angle = s < 0 ? a : c;
      b.quad(edge(angle, low, z), edge(angle, high, z), edge(angle, high, -z), edge(angle, low, -z), coat);
    }
    for (const d of [high, low]) {
      const z = d === low ? span : -span;
      b.quad(edge(a, d, z), edge(c, d, z), edge(c, d, -z), edge(a, d, -z), coat, true);
      k.walk.quad(edge(a, d, z), edge(c, d, z), edge(c, d, -z), edge(a, d, -z), coat);
    }
    if (key) {
      b.torus(0.423, 0.097, 7, 15, bronze, x, y + low - 0.292, 0);
      b.pole(V(x, y + low - 0.723, 0), V(x, y + low - 1.291, 0), 0.072, 7, gilt);
      b.blob(0.217, 0.351, 0.243, 1, night, x, y + low - 1.342, 0);
    }
  }
}

export function pinions(z: Zone) {
  const k = z.put('crows_perch', -9.41, 12.104, 2.252, 2.25);
  const floor = slope(k, z.isl('crows_perch'));
  const deck = 8.891;
  const spacing = 7.895;
  for (let j = -1; j <= 1; j++) {
    const base = floor(j * spacing, 0),
      o = k.world(base.x, 0, base.z);
    z.h.world.addClearing('crows_perch', o.x, o.z, 2.76);
    pier(k, j + 1, base, deck);
    const b = k.b;
    b.cyl(0.911, 1.031, 0.701, 8, verde, base.x, deck, 0);
    b.ring(0.947, 0.071, 5, 8, gilt, base.x, deck + 0.641, 0);
    for (let i = 0; i < 3; i++)
      plume(
        b,
        i + (j + 1),
        j === 1 ? (i === 2 ? 4.5 : 2.751) : 5.2 + 2.126 * j + 1.931 * Math.cos(i - 1),
        0.268 * (i - 1) + 0.072,
        base.x,
        deck + 0.496,
      );
  }
  arch(k, -spacing * 0.5, deck);
  arch(k, spacing * 0.5, deck);
  for (let j = 0; j < 4; j++)
    plume(
      k.b,
      j,
      6.733 - 1.312 * j,
      0.223 * j,
      -spacing * 0.5 - 1.025 * j,
      deck + Math.sqrt(4.32 ** 2 - (1.025 * j) ** 2) - 0.192,
    );
  for (let j = 0; j < 3; j++) {
    const x = 1.598 + j * 0.919;
    plume(
      k.b,
      j + 3,
      3.723 - j * 0.881,
      j * 0.125 - 0.218,
      x,
      deck + Math.sqrt(4.32 ** 2 - (spacing * 0.5 - x) ** 2) - 0.192,
    );
  }
  const other = z.put('crows_perch', 14.322, 3.362, 2.884, 2.6);
  pier(other, 0, V(0, 0, 0), 4.717);
  plume(other.b, 2, 3.973, 0.113, 0, 4.612);
  plume(other.b, 0, 2.814, -0.43, 0, 4.611);
}

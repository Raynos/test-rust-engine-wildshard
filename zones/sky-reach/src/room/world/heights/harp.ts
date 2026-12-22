/** The string bed cuts right through the hollow. A board skimming along
 * the fault can brush each string in turn, from either end. */
import type { Vector3 } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { beam, redwood, brass, SIDES, V, laundry } from '../kitewick/craft.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { wingmarks } from './waymark.ts';
import { amber, enamel, patina } from './organ.ts';

const acacia: Paint = { color: [0xb64b25, 0xffc268], grain: true };
const { sin, cos } = Math;
const rise = (x: number) => 7.041 - 0.388 * x + 0.281 * cos(0.978 * x + 2) + 0.131 * x * x;
export const stringGap = 0.489;
export const cursor = (i: number) => (i - 4) * stringGap;
export interface StringSeat {
  low: Vector3;
  high: Vector3;
}

function foot(k: Kit, side: number) {
  const b = k.b,
    s = side,
    x = 2.774 * s,
    top = rise(x);
  const at = (dx: number, y: number, z = 0) => V(x + s * dx, y, z);
  k.solid(x, top / 2 - 0.6, 0, 0.3, top / 2 + 1.172, 0.29, 'wood');
  b.push().translate(x, 0, 0);
  b.lathe(
    [
      [0.623, -2.868],
      [0.673, 0.142],
      [0.614, 0.219],
      [0.571, 0.304],
      [0.471, 0.342],
      [0.391, 0.581],
      [0.334, 0.603],
      [0, 0.603],
    ],
    10,
    patina,
  );
  b.ring(0.568, 0.051, 5, 12, brass, 0, 0.279, 0);
  b.cyl(0.207, 0.322, top + 0.091, 9, redwood, 0, 0.296, 0);
  b.cyl(0.277, 0.207, 1.332, 9, beam, 0, top - 0.613, 0);
  for (const y of [0.673, 1.041, top * 0.413, top - 1.017, top - 0.52, top + 0.731]) {
    const r = 0.288 + 0.081 * (1 - y / top);
    b.cyl(r, r, 0.187, 9, patina, 0, y - 0.14, 0);
    b.ring(r, 0.036, 5, 9, brass, 0, y, 0);
  }
  for (const t of SIDES) {
    b.pole(V(0, 0.617, 0.289 * t), V(0.113 * s, top - 0.331, 0.233 * t), 0.054, 7, acacia, 0.031);
    b.push()
      .translate(0, top - 0.337, 0.334 * t)
      .rotateZ(-0.294 * s);
    b.box(0.447, 0.448, 0.099, amber);
    b.torus(0.183, 0.033, 6, 12, brass, 0, 0, 0.072 * t);
    b.sphere(0.122, 9, 6, { color: 0x50dec8, kind: KIND.glow, emissive: 0.873 }, 0, 0, 0.041 * t);
    b.pop();
  }
  b.ring(0.198, 0.046, 6, 11, enamel, 0, top + 0.792, 0);
  b.cyl(0.156, 0.211, 1.611, 8, amber, 0, top + 0.542, 0);
  b.sphere(0.194, 9, 6, brass, 0, top + 2.174, 0);
  b.pop();
  // Hollow cheek backed by sweeps of wood. Brass strips run proud of
  // the belly and the head carries the windward finial.
  const cheek = (t: number, o = 0, z = 0) =>
    at(0.153 + (0.664 + o) * sin(Math.PI * t) + 0.265 * Math.pow(t, 4), 0.647 + (top - 0.836) * t, z);
  for (let j = 0; j < 11; j++) {
    const t = j / 11,
      u = (j + 1) / 11;
    b.beam(cheek(t), cheek(u), 0.221, redwood, 0.268);
    b.beam(cheek(t, 0.214), cheek(u, 0.214), 0.09, brass);
    if (j % 2 === 1) b.beam(cheek(t), at(0.094, cheek(u).y), 0.11, patina);
  }
  const down = detail(b, 'throughMid');
  for (let j = 0; j < 5; j++) {
    const a = cheek(0.43 + j * 0.057, 0.067 + 0.164 * j);
    const c = at(1.181 + j * 0.2, top + (1.933 - 0.245 * j));
    const u = at(0.614 + 0.162 * j, top - 0.92);
    b.pole(a, u, 0.046, 5, amber, 0.071);
    b.pole(u, c, 0.128, 6, j % 2 ? enamel : acacia, 0.026);
    b.pole(u.clone().lerp(c, 0.292), u.clone().lerp(c, 0.372), 0.123, 5, brass, 0.117);
  }
  for (let j = 0; j < 8; j++) {
    const t = j / 8,
      length = 2.934 - 1.007 * t + 0.288 * sin(2.443 * j + s);
    const point = (u: number, v: number) => {
      const d = 0.276 + 0.059 * sin(3.222 * t + 2 * u);
      const g = 0.48 * sin(u * 2.18 + 3.112 * t + s * 0.25) - 0.09 * u;
      return at(
        0.071 + length * u - 0.876 * v * u ** 6,
        top + 1.866 - t * 2.42 + g - u * (0.161 + 0.277 * t) - d * v,
        0.113 + 0.374 * u + 0.238 * sin(u * 6.733 + t + s * 0.732) + 0.133 * u * v,
      );
    };
    const hue = j === 2 || j === 6 ? 0xffc45e : j === 3 ? 0xffedd1 : 0x147887;
    // A woven eye in each long feather, offset on alternate strips.
    for (let m = 0; m < 9; m++) {
      const a = m / 9,
        c = (m + 1) / 9;
      const color = m === 6 ? 0xffefb1 : m === 1 ? 0xbf5f2e : m === 5 && j % 2 === 0 ? 0x903b31 : hue;
      laundry(b, point(a, 0), point(c, 0), point(c, 1), point(a, 1), color, 0.012 + 0.407 * a, 0.012 + 0.407 * c);
    }
    const clasp = point(0, 0.5);
    b.pole(at(0, clasp.y), clasp, 0.041, 6, amber);
    b.sphere(0.066, 7, 5, brass, clasp.x, clasp.y, clasp.z + 0.011);
  }
  down();
}

export function harp(k: Kit, z: Zone) {
  const b = k.b,
    isle = z.isl('galespine'),
    hub = k.world(0, 0, 0);
  const cheek = b.vertexCount;
  for (const s of SIDES) foot(k, s);
  wingmarks(k,z);
  b.openSightline(cheek);
  for (let j = 0; j < 18; j++) {
    const x = -3.393 + (6.786 * j) / 18,
      y = x + 6.786 / 18;
    const peg = (u: number, h = 0, d = 0) => V(u, rise(u) + h, d);
    b.beam(peg(x, 0.062), peg(y, 0.062), 0.328, beam, 0.442);
    b.beam(peg(x, 0.443), peg(y, 0.443), 0.479, redwood, 0.513);
    for (const s of SIDES) {
      b.beam(peg(x, 0.274, 0.262 * s), peg(y, 0.274, 0.262 * s), 0.086, brass);
      b.beam(peg(x, 0.617, 0.261 * s), peg(y, 0.617, 0.261 * s), 0.137, acacia);
    }
    b.beam(peg(x, 0.797), peg(y, 0.797), 0.248, patina, 0.619);
  }
  const seats: StringSeat[] = [];
  for (let i = 0; i < 9; i++) {
    const x = cursor(i),
      y = rise(x);
    const p = k.world(x, 0, 0),
      foot = (isle.topY(p.x, p.z) ?? hub.y) - hub.y;
    // Each peg is flush to its own little patch of rock. A continuous
    // threshold here would catch the board at the uphill end.
    b.cyl(0.192, 0.187, 0.452, 8, patina, x, foot - 0.413, 0);
    b.cyl(0.107, 0.16, 0.044, 8, brass, x, foot + 0.039, 0);
    b.ring(0.096, 0.018, 5, 10, amber, x, foot + 0.084, 0);
    b.pole(V(x, y - 0.381, 0), V(x, y + 0.543, 0), 0.067, 7, amber);
    b.cyl(0.098, 0.153, 0.217, 8, brass, x, y - 0.414, 0);
    b.cyl(0.013, 0.071, 0.341, 8, patina, x, y - 0.756, 0);
    b.pole(V(x, y + 0.481, -0.406), V(x, y + 0.481, 0.406), 0.047, 7, brass);
    for (const s of SIDES) {
      b.torus(0.121, 0.029, 5, 10, patina, x, y + 0.459, 0.291 * s);
      b.sphere(0.059, 7, 5, brass, x, y + 0.482, 0.407 * s);
    }
    // A row of stopped pipes grows shorter with each successive note.
    const length = 2.386 - 0.19 * i;
    b.cyl(0.097, 0.131, length, 8, i % 3 ? amber : patina, x, y + 0.833, 0);
    b.cyl(0.137, 0.129, 0.103, 8, brass, x, y + 0.783 + length, 0);
    b.cyl(0.087, 0.087, 0.011, 8, beam, x, y + 0.885 + length, 0);
    b.cyl(0.114, 0.121, 0.068, 8, brass, x, y + 0.581 + length, 0);
    for (const s of SIDES) b.box(0.091, 0.184, 0.042, beam, x, y + length + 0.456, 0.092 * s);
    seats.push({ low: k.world(x, foot + 0.062, 0), high: k.world(x, y - 0.422, 0) });
  }
  return seats;
}

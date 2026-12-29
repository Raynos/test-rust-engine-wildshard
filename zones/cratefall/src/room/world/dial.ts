import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { Raw } from './props.ts';

/** The dry part of the Mainspring. A clock face set into the square, with
 * every third point cut away around a real water outlet. Only the tops are
 * visible. Keep the stone and brass flush enough to ride straight across. */
export function dialInlay(g: Geo) {
  const r = new Raw(g), ink = 0x30434c, gold = 0xe5b469, light = 0xf0d9a2;
  const turn = Math.PI / 30;
  for (let i = 0; i < 60; i++) {
    const a = i * turn, x = Math.cos(a), z = Math.sin(a);
    // Local coordinates along the radius and across the tangent. World
    // stone grain carries across the two halves of the compass needles.
    const pt = (d: number, s: number, y: number, k = 1) =>
      r.vp(x * d - z * s, y, z * d + x * s, 0, 1, 0, .62, k);
    function tick(from: number, to: number, w: number, y: number, color: number) {
      r.mat(color, T.FREESTONE);
      r.quad(pt(from, -w, y), pt(from, w, y), pt(to, w, y), pt(to, -w, y));
    }
    const hour = i % 5 === 0, outlet = i % 15 === 0;
    if (outlet) continue;
    tick(7.37, hour ? 7.76 : 7.58, hour ? .081 : .038, .064, hour ? light : gold);
    if (!hour) continue;

    // A two-tone point and matching heel, enclosed by a narrow dark joint.
    const point = (base: number, tip: number, heel: number, width: number, y: number, dark: number, bright: number) => {
      const sign = Math.sign(tip - heel);
      r.mat(dark, T.FREESTONE);
      r.tri(pt(tip, 0, y), pt(heel, 0, y), pt(base, sign * width, y));
      r.mat(bright, T.FREESTONE);
      r.tri(pt(tip, 0, y), pt(base, -sign * width, y), pt(heel, 0, y));
    };
    point(8.07, 9.71, 7.74, .405, .062, ink, ink);
    point(8.07, 9.41, 7.82, .306, .068, 0xb48148, light);
    point(11.78, 10.96, 12.14, .25, .063, ink, ink);
    point(11.78, 11.13, 12.06, .18, .069, 0x568083, light);

    // A matched pair of small hour strokes across the outer rim.
    for (const k of [-1, 1]) {
      const d = k * .107;
      r.mat(gold, T.FREESTONE);
      r.quad(pt(12.04, d - .034, .064), pt(12.04, d + .034, .064),
        pt(12.39, d + .034, .064), pt(12.39, d - .034, .064));
    }
  }
}

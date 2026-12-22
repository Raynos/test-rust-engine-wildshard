import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { PI, V, SIDES } from './craft.ts';

export const limestone: Paint = { color: [0xb47c66, 0xffd799], kind: KIND.rock, ao: [0.66, 1], jitter: 0.034 };
export const foundation: Paint = { color: [0x634253, 0xad7864], kind: KIND.rock, ao: [0.63, 1], jitter: 0.03 };
export const wash: Paint = { color: [0xa57261, 0xebc095], kind: KIND.rock, ao: [0.74, 0.96], jitter: 0.06 };

/** An elliptical span of tapered stones. Inner faces are visible from
 * below and the shoulders meet the abutments without a rectangular cap. */
export function voussoirs(b: MeshBuilder, rx: number, ry: number, width: number, depth: number,
  base: number, n: number, stone: Paint, key?: Paint, count = n): void {
  for (let i = 0; i < count; i++) {
    const center = key && 2 * i + 1 === n;
    const angle = PI / n, bevel = 0.012 / rx;
    const a = (n - i) * angle - bevel, c = a - angle + 2 * bevel;
    const x = center ? width * 1.18 : width;
    const inside = center ? -0.132 : 0;
    const d = depth / 2 + (center ? 0.14 : (i % 2) * 0.038);
    const corner = (u: number, h: number, f: number) => V(Math.cos(u) * (rx + h), base + Math.sin(u) * (ry + h), d * f);
    const paint = center ? key : stone;
    for (const s of SIDES) {
      const start = s > 0 ? a : c, end = s > 0 ? c : a;
      b.quad(corner(start, inside, s), corner(end, inside, s), corner(end, x, s), corner(start, x, s), paint);
      const u = s > 0 ? a : c;
      b.quad(corner(u, inside, s), corner(u, x, s), corner(u, x, -s), corner(u, inside, -s), paint);
    }
    b.quad(corner(a, x, 1), corner(c, x, 1), corner(c, x, -1), corner(a, x, -1), paint);
    b.quad(corner(c, inside, 1), corner(a, inside, 1), corner(a, inside, -1), corner(c, inside, -1), paint);
  }
}

/** A square pier on stepped ashlar. The inner core stays in every shot.
 * Each course turns a corner so joints on adjoining faces alternate. */
export function ashlar(b: MeshBuilder, w: number, h: number, d: number, seed: number, courses: number): void {
  const rng = new Rng(seed);
  b.boxOn(w - 0.107, h, d - 0.107, wash);
  const trim = detail(b, 'near');
  const step = h / courses;
  for (let j = 0; j < courses; j++) for (const s of SIDES) {
    const length = j % 2 === 0 ? w : d;
    const deep = j % 2 === 0 ? d : w;
    b.push().rotateY(PI * (s > 0 ? 0 : 1) + (j % 2) * PI / 2);
    const y = j * step + 0.014, height = step - 0.028;
    const n = Math.max(1, Math.round(length / 1.51));
    let x = -length / 2;
    const stone = (): Paint => rng.chance(0.13) ? limestone : wash;
    for (let i = 0; i < n; i++) {
      const to = i === n - 1 ? length / 2 : ((i + 1) / n - 0.5) * length + rng.range(-0.14, 0.14);
      b.boxOn(to - x - 0.028, height, 0.27, stone(), (to + x) / 2, y, deep / 2 - 0.13 + rng.range(-0.022, 0.024));
      x = to;
    }
    b.boxOn(0.24, height, deep - 0.57, stone(), length / 2 - 0.12 + rng.range(-0.02, 0.022), y, 0);
    b.pop();
  }
  trim();
}
